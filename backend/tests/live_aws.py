"""Manual, opt-in smoke only. Never runs under pytest. Expects a synthetic 16 kHz WAV."""

import asyncio
import io
import sys
import wave
from datetime import datetime, timezone
from uuid import uuid4

from PIL import Image, ImageDraw

from backend.app.integrations.cloud import Cloud, OptIn, reason
from backend.app.integrations.stream import stream


async def main(wav):
    import os

    cloud = Cloud(os.getenv("ANDAAZ_DB", "andaaz.sqlite"))
    sid, key = str(uuid4()), str(uuid4())
    cloud.options[sid] = OptIn(storage=True, text=True, vision=True, audio=True)
    image = Image.new("RGB", (128, 96), "white")
    draw = ImageDraw.Draw(image)
    draw.ellipse((10, 10, 70, 70), fill="orange")
    buffer = io.BytesIO()
    image.save(buffer, "JPEG")
    jpeg = buffer.getvalue()
    try:
        cloud.upload(sid, key, datetime.now(timezone.utc).isoformat(), jpeg)
        print("S3 upload OK")
        print("S3 bytes equal", cloud.retrieve(sid, key) == jpeg)
    except Exception as error:
        print("S3", reason(error))
    finally:
        if cloud.object_key(sid, key):
            cloud.delete(sid, key)
            print("S3 delete OK")
    try:
        text = cloud.converse(
            sid,
            "Extract the ingredient and amount only.",
            [{"text": "Ek kilo gajar daal di."}],
        )
        print("Bedrock text", text[:80])
        result = cloud.converse(
            sid,
            "Describe only visible shapes. No weights.",
            [
                {"image": {"format": "jpeg", "source": {"bytes": jpeg}}},
                {"text": "What is visible?"},
            ],
            True,
        )
        print("Bedrock image", result[:120])
    except Exception as error:
        print("Bedrock", reason(error))

    async def chunks():
        with wave.open(wav, "rb") as file:
            assert (file.getframerate(), file.getnchannels(), file.getsampwidth()) == (
                16000,
                1,
                2,
            )
            data = bytes(6400) + file.readframes(64000) + bytes(32000)
        for start in range(0, len(data), 3200):
            yield data[start : start + 3200]
            await asyncio.sleep(0.1)

    async def report(e):
        print(
            "Transcribe",
            e["type"],
            e.get("code", ""),
            e.get("text", "") if e["type"] == "final" else "",
        )

    await asyncio.wait_for(stream("en-IN", chunks(), report), 25)
    print(cloud.info(sid)["usage"])


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1]))
