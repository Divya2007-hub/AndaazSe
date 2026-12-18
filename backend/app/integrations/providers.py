from typing import AsyncIterator, Protocol

from ..models.events import Entry, Event


class TranscribeStreaming(Protocol):
    def stream(self, audio: AsyncIterator[bytes]) -> AsyncIterator[str]: ...


class StrandsAgents(Protocol):
    async def propose(self, history: list[Entry]) -> list[Event]: ...


class S3(Protocol):
    async def put(self, key: str, content: bytes) -> str: ...
