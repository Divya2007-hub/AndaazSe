"""Manual, opt-in smoke only. Never runs under pytest. Expects a synthetic 16 kHz WAV."""

import asyncio
import io
import sys
import wave
from datetime import datetime, timezone
from uuid import uuid4



from backend.app.integrations.cloud import Cloud, OptIn, reason
from backend.app.integrations.stream import stream


async def main(wav):
    import os

    cloud = Cloud(os.getenv("ANDAAZ_DB", "andaaz.sqlite"))
    sid, key = str(uuid4()), str(uuid4())
    cloud.options[sid]=OptIn(audio=True)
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
