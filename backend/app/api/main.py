import asyncio
import os
import sqlite3
from collections import defaultdict
from decimal import Decimal
from uuid import UUID
from weakref import WeakValueDictionary

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder

from ..database.store import Store
from ..integrations.cloud import Cloud
from ..models.events import Change, Event, Input
from .accounts import gateway
from .capture import capture
from .cloud import cloud_routes
from .cookbook import cookbook
from .estimates import estimates


def create_app(path):
    return gateway(path, create_workspace)


def create_workspace(path, published=None):
    app = FastAPI(title="Andaaz Se", docs_url=None, redoc_url=None, openapi_url=None)
    cloud = Cloud(path)
    app.state.cloud = cloud
    store = Store(path, published)
    sockets = defaultdict(set)

    def read(sid, event=None, persist=True):
        try:
            return jsonable_encoder(
                store.state(sid, event, persist), custom_encoder={Decimal: str}
            )
        except LookupError as exc:
            raise HTTPException(404, str(exc))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Duplicate event ID")
        except ValueError as exc:
            raise HTTPException(422, str(exc))

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/food-image")
    def food_image(name: str, dish: bool = False):
        from ..integrations.food_images import resolve
        return resolve(path, name, dish)

    @app.get("/sessions")
    def sessions():
        from contextlib import closing

        with closing(sqlite3.connect(path)) as db:
            return [
                row[0]
                for row in db.execute("SELECT id FROM sessions ORDER BY rowid DESC")
            ]

    @app.post("/sessions", status_code=201)
    def create():
        return store.create()

    @app.get("/sessions/{sid}")
    @app.get("/sessions/{sid}/state")
    async def state(sid: UUID):
        return read(sid)

    @app.get("/sessions/{sid}/final")
    async def final(sid: UUID):
        data = read(sid)
        if not data["complete"]:
            raise HTTPException(409, "Session still cooking")
        return data

    @app.post("/sessions/{sid}/events")
    async def append(sid: UUID, event: Event):
        if event.action == "complete" and cloud.consent(sid).text:
            from ..agents.whole_recipe import prepare
            await asyncio.to_thread(prepare, cloud, sid)
        data = read(sid, event)
        if data["complete"]:
            cloud.options.pop(str(sid), None)
        return await broadcast(sid, data)

    async def broadcast(sid, data):
        for ws in tuple(sockets[sid]):
            try:
                await asyncio.wait_for(ws.send_json(data), 2)
            except (TimeoutError, WebSocketDisconnect, RuntimeError, OSError):
                sockets[sid].discard(ws)
        return data

    @app.patch("/sessions/{sid}/events/{target}")
    async def correct(sid: UUID, target: UUID, change: Change):
        return await append(
            sid, Event(action="correct", target=target, **change.model_dump())
        )

    @app.post("/sessions/{sid}/events/{target}/undo")
    async def undo(sid: UUID, target: UUID, body: Input):
        return await append(
            sid, Event(action="undo", target=target, **body.model_dump())
        )

    # Retrying after a dropped HTTP response must not start a second model
    # request or append a second completion. Different sessions stay independent.
    completion_locks = WeakValueDictionary()

    @app.post("/sessions/{sid}/complete")
    async def complete(sid: UUID, body: Input):
        async with completion_locks.setdefault(sid, asyncio.Lock()):
            current = read(sid, persist=False)
            if current["complete"]:
                return current
            return await append(sid, Event(action="complete", **body.model_dump()))

    @app.websocket("/sessions/{sid}/ws")
    async def stream(ws: WebSocket, sid: UUID):
        try:
            data = read(sid)
        except HTTPException:
            await ws.close(code=1008)
            return
        await ws.accept()
        sockets[sid].add(ws)
        try:
            await ws.send_json(data)
            while True:
                message = await ws.receive()
                if message["type"] == "websocket.disconnect":
                    break
                await ws.close(code=1008)
                break
        except WebSocketDisconnect:
            pass
        finally:
            sockets[sid].discard(ws)

    app.include_router(cloud_routes(cloud, read))
    app.include_router(capture(path, read, broadcast, cloud))
    app.include_router(estimates(path, read, broadcast))
    app.include_router(cookbook(path, read,cloud))
    return app


app = create_app(os.getenv("ANDAAZ_DB", "andaaz.sqlite"))
