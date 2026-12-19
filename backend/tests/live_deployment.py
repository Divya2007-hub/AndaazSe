"""Opt-in, uses a synthetic WAV, one temporary private S3 object and one billed stream."""

import asyncio
import sys
import tempfile
import wave
from pathlib import Path
from uuid import uuid4

from botocore.exceptions import ClientError
from backend.app.integrations.cloud import Cloud, BUCKET, OptIn, reason
from backend.app.integrations.stream import stream


def storage(path):
    with tempfile.TemporaryDirectory() as tmp:
        cloud = Cloud(Path(tmp) / "probe.sqlite")
        sid, rid = str(uuid4()), str(uuid4())
        cloud.options[sid] = OptIn(storage=True)
        data = path.read_bytes()
        cloud.upload(sid, rid, "audio/wav", data)
        key = cloud.object_key(sid, rid)
        print("Temporary S3 key", key, flush=True)
        try:
            response = cloud.s3().get_object(Bucket=BUCKET, Key=key)
            if (
                response["Body"].read() != data
                or response.get("ServerSideEncryption") != "AES256"
            ):
                raise RuntimeError("S3 content or encryption mismatch")
        finally:
            cloud.delete(sid, rid)
        try:
            cloud.s3().head_object(Bucket=BUCKET, Key=key)
        except ClientError as exc:
            status = exc.response["ResponseMetadata"]["HTTPStatusCode"]
            if status not in (403, 404):
                raise
            print(
                "S3 encrypted upload, read and DELETE acknowledged. HEAD",
                status,
                "(absence unverified without ListBucket)"
                if status == 403
                else "(object absent)",
            )
            return
        raise RuntimeError("Object still visible after DELETE")


async def speech(path):
    with wave.open(str(path), "rb") as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (
            16000,
            1,
            2,
        ):
            raise ValueError("Expected 16 kHz mono signed 16-bit PCM")
        data = bytes(6400) + wav.readframes(96000) + bytes(32000)

    async def chunks():
        for i in range(0, len(data), 3200):
            yield data[i : i + 3200]
            await asyncio.sleep(0.1)

    events = []

    async def report(e):
        events.append(e)
        print(
            "Transcribe",
            e["type"],
            e.get("code", ""),
            e.get("text", "") if e["type"] == "final" else "",
        )

    await asyncio.wait_for(stream("en-IN", chunks(), report), 30)
    if (
        not any(e["type"] == "final" and e.get("text") for e in events)
        or events[-1]["type"] != "ended"
    ):
        raise RuntimeError("No completed transcription")


if __name__ == "__main__":
    path = Path(sys.argv[1])
    if not path.is_file() or path.stat().st_size > 400000:
        sys.exit("Supply a short synthetic test WAV")
    failed = False
    for name, check in [
        ("S3", storage),
        ("Transcribe", lambda p: asyncio.run(speech(p))),
    ]:
        try:
            check(path)
        except Exception as exc:
            print(name, reason(exc))
            failed = True
    sys.exit(int(failed))
