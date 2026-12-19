import asyncio
import json
import os
import shutil
from pathlib import Path

WORKER = Path(__file__).resolve().parents[2] / "streaming" / "transcribe.mjs"


class TranscriptFilter:
    def __init__(self):
        self.ids = set()

    def accept(self, event):
        if event["type"] != "final":
            return True
        key = event.get("id")
        if not key or key in self.ids:
            return False
        self.ids.add(key)
        return True


async def stream(language, chunks, emit):
    if language not in ("hi-IN", "en-IN", "gu-IN", "multi"):
        raise ValueError("Unsupported language")
    process = await asyncio.create_subprocess_exec(
        shutil.which("node"),
        str(WORKER),
        language,
        env={
            k: v
            for k, v in os.environ.items()
            if k.upper().startswith("AWS_")
            or k.upper()
            in {
                "ANDAAZ_ENV",
                "ANDAAZ_AWS_ROLE_ARN",
                "PATH",
                "SYSTEMROOT",
                "HOME",
                "USERPROFILE",
                "TEMP",
                "TMP",
                "NODE_EXTRA_CA_CERTS",
            }
        },
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        creationflags=0x08000000 if os.name == "nt" else 0,
    )

    async def write():
        try:
            async for chunk in chunks:
                if not chunk or len(chunk) > 6400 or len(chunk) % 2:
                    raise ValueError("Invalid PCM")
                process.stdin.write(chunk)
                await process.stdin.drain()
        finally:
            process.stdin.close()

    async def listen():
        seen = TranscriptFilter()
        async for line in process.stdout:
            event = json.loads(line)
            if seen.accept(event):
                await emit(event)
            if event["type"] in ("error", "ended"):
                return
        raise RuntimeError("Stream interrupted")

    writer = asyncio.create_task(write())
    reader = asyncio.create_task(listen())
    try:
        await asyncio.wait([writer, reader], return_when=asyncio.FIRST_COMPLETED)
        if writer.done():
            await writer
        await asyncio.wait_for(reader, 12)
    finally:
        for t in (writer, reader):
            t.cancel()
        await asyncio.gather(writer, reader, return_exceptions=True)
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
        await process.wait()
