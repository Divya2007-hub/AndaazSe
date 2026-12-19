import asyncio
import logging
import os
import time
from uuid import UUID

from fastapi import Request, APIRouter, HTTPException, Response, WebSocket, WebSocketDisconnect

from ..integrations.cloud import OptIn, reason
from ..integrations.stream import stream
from ..integrations.recording_budget import recording_budget, RecordingLimit


def stream_recording(cloud, clip, request):
    import re
    from contextlib import closing
    from fastapi.responses import StreamingResponse
    from ..integrations.cloud import BUCKET

    params = dict(Bucket=BUCKET, Key=clip[0])
    byte_range = request.headers.get("range")
    if byte_range:
        if not re.fullmatch(r"bytes=\d+-\d*", byte_range):
            raise HTTPException(416)
        params["Range"] = byte_range
    try:
        obj = cloud.s3().get_object(**params)
    except Exception:
        raise HTTPException(503, "Recording unavailable") from None
    headers = {"Accept-Ranges":"bytes", "Content-Length":str(obj["ContentLength"])}
    if "ContentRange" in obj:
        headers["Content-Range"] = obj["ContentRange"]

    def stream():
        with closing(obj["Body"]) as body:
            yield from body.iter_chunks(65536)
    return StreamingResponse(stream(), media_type=clip[1], headers=headers,
                             status_code=206 if "ContentRange" in obj else 200)




def cloud_routes(cloud, read):
    router = APIRouter(prefix="/sessions/{sid}")

    @router.get("/cloud")
    def info(sid: UUID):
        read(sid)
        return cloud.info(sid)

    @router.put("/cloud")
    def consent(sid: UUID, body: OptIn):
        if read(sid)["complete"] and any(body.model_dump().values()):
            raise HTTPException(409, "Session complete")
        cloud.options[str(sid)] = body
        return cloud.info(sid)

    @router.get("/private/{key}/audio")
    def audio_file(sid: UUID, key: UUID, request: Request):
        with cloud.db() as db:
            clip = db.execute(
                "SELECT object_key,mime FROM audio_objects WHERE session=? AND recording=?",
                (str(sid), str(key)),
            ).fetchone()
        if not clip:
            raise HTTPException(404, "No stored recording")
        return stream_recording(cloud, clip, request)

    @router.post("/private/{key}/link")
    def link(sid: UUID, key: UUID):
        from ..integrations.cloud import BUCKET

        obj = cloud.object_key(sid, key)
        if not obj:
            raise HTTPException(404, "No stored recording")
        try:
            return {
                "url": cloud.s3().generate_presigned_url(
                    "get_object", Params={"Bucket": BUCKET, "Key": obj}, ExpiresIn=60
                )
            }
        except Exception:
            raise HTTPException(503, "Media unavailable") from None

    @router.websocket("/audio/{rid}")
    async def audio(ws: WebSocket, sid: UUID, rid: UUID, language: str):
        origin = ws.headers.get("origin", "")
        if origin not in (
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8001",
        ) and not (
            (
                os.getenv("ANDAAZ_ENV") == "production"
                and origin == os.environ["APP_ORIGIN"]
            )
            or (
                ws.url.scheme == "wss"
                and origin == "https://" + ws.headers.get("host", "")
            )
        ):
            await ws.close(code=1008)
            return

        def enabled():
            if not cloud.consent(sid).audio:
                return False
            with cloud.db() as db:
                row = db.execute(
                    "SELECT status FROM recordings WHERE id=? AND session=?",
                    (str(rid), str(sid)),
                ).fetchone()
                return row and row[0] == "active"

        if (
            language not in ("en-IN", "hi-IN", "gu-IN", "multi")
            or not enabled()
            or read(sid)["complete"]
        ):
            await ws.close(code=1008)
            return
        # A broken connection can still be draining its final AWS results.
        if sid in cloud.active:
            await ws.accept()
            await ws.send_json({"type": "error", "code": "StreamBusy"})
            await ws.close()
            return
        cloud.active.add(sid)
        try:
            await ws.accept()
        except BaseException:
            cloud.active.discard(sid)
            raise
        count = 0
        started = time.monotonic()

        async def chunks():
            nonlocal count
            while enabled():
                msg = await asyncio.wait_for(ws.receive(), 8)
                if msg.get("text") == "finish" or msg["type"] == "websocket.disconnect":
                    return
                if msg.get("text") == "ping":
                    await ws.send_json({"type": "pong"})
                    continue
                data = msg.get("bytes", b"")
                if not enabled():
                    return
                if not data or len(data) > 6400 or len(data) % 2:
                    raise ValueError("Invalid PCM")
                if count + len(data) > int(duration * 32000):
                    raise ValueError("Recording limit reached")
                count += len(data)
                if count > 32000 * (time.monotonic() - started + 2):
                    raise ValueError("Excess audio")
                yield data

        log = logging.getLogger("uvicorn.error")

        async def send(event):
            kind = event["type"]
            if kind == "error":
                log.warning("Transcribe AWS error: %s", event["code"])
                cloud.flag(sid, "Transcribe", "Unavailable · " + event["code"])
            elif kind == "connected":
                cloud.flag(sid, "Transcribe", "Connected")
            elif kind == "ended":
                cloud.flag(sid, "Transcribe", "Successfully tested")
            await ws.send_json(event)

        try:
            duration = cloud.reserve(sid, "streams")
            cloud.flag(sid, "Transcribe", "Processing")
            with recording_budget(cloud.path, duration):
                await asyncio.wait_for(stream(language, chunks(), send), duration + 12)
        except WebSocketDisconnect:
            cloud.flag(sid, "Transcribe", "Disconnected")
        except Exception as exc:
            code = type(exc).__name__
            if isinstance(exc, RecordingLimit):
                code = "RecordingLimit"
            elif str(exc) in ("Session limit reached", "Recording limit reached"):
                code = "SessionLimit"
            elif isinstance(exc, ValueError):
                code = "InvalidAudio"
            elif isinstance(exc, TimeoutError):
                code = "StreamTimeout"
            log.warning("Transcribe transport stopped: %s", code)
            cloud.flag(sid, "Transcribe", reason(exc))
            try:
                await ws.send_json({"type": "error", "code": code})
            except (RuntimeError, WebSocketDisconnect):
                pass
        finally:
            cloud.active.discard(sid)
            with cloud.db() as db:
                db.execute(
                    "UPDATE usage_log SET audio_bytes=audio_bytes+? WHERE session=?",
                    (count, str(sid)),
                )
            try:
                await ws.close()
            except (RuntimeError, WebSocketDisconnect):
                pass

    return router
