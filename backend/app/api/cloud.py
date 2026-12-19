import asyncio
import os
import time
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response, WebSocket, WebSocketDisconnect

from ..integrations.cloud import OptIn, reason
from ..integrations.stream import stream
from ..integrations.recording_budget import recording_budget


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
            sid in cloud.active
            or language not in ("en-IN", "hi-IN", "gu-IN", "multi")
            or not enabled()
            or read(sid)["complete"]
        ):
            await ws.close(code=1008)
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

        async def send(event):
            kind = event["type"]
            if kind == "error":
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
            cloud.flag(sid, "Transcribe", reason(exc))
            try:
                await ws.send_json({"type": "error", "code": type(exc).__name__})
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
