from typing import AsyncIterator, Protocol
from uuid import UUID

from ..models.events import Entry, Event


class Bedrock(Protocol):
    async def infer(self, transcript: str, frame: bytes | None) -> list[Event]: ...


class TranscribeStreaming(Protocol):
    def stream(self, audio: AsyncIterator[bytes]) -> AsyncIterator[str]: ...


class StrandsAgents(Protocol):
    async def propose(self, history: list[Entry]) -> list[Event]: ...


class S3(Protocol):
    async def put(self, key: str, content: bytes) -> str: ...


class DynamoDB(Protocol):
    async def create(self, session_id: UUID) -> None: ...
    async def history(self, session_id: UUID) -> list[Entry]: ...
    async def append(self, entry: Entry, expected_version: int) -> None: ...
