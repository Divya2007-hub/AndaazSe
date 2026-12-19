import sqlite3
from contextlib import closing
from uuid import uuid4
from unittest.mock import MagicMock
from fastapi.testclient import TestClient
from backend.app.api.main import create_app
from backend.app.integrations.cloud import Cloud


def test_membership_and_voice(tmp_path, monkeypatch):
    path = tmp_path / "kitchen.sqlite"
    app = create_app(path)
    base = "/library/circles"
    with TestClient(app) as host, TestClient(app) as cook, TestClient(app) as stranger:
        assert stranger.get(base).status_code == 401
        for c, name in [(host,"host123"), (cook,"guest123"), (stranger,"visitor123")]:
            c.post("/auth/register", json=dict(name=name,password=str(uuid4()))).raise_for_status()
        cid = host.post(base, json=dict(alias="Host",code="Sunday")).raise_for_status().json()["id"]
        group = base + "/" + cid
        code = host.post(group+"/invite").raise_for_status().json()["code"]
        join = dict(alias="Cook",code=code)
        cook.post(base+"?join=true",json=join).raise_for_status()
        assert stranger.post(base+"?join=true",json=join).status_code == 404
        assert stranger.get(group).status_code == 404
        assert cook.post(group+"/invite").status_code == 403
        sid = cook.post("/sessions").json()["session_id"]
        session = "/sessions/"+sid
        cook.post(session+"/events",json=dict(action="add",ingredient="milk",quantity=200,unit="ml",transcript="private words")).raise_for_status()
        cook.post(session+"/complete",json=dict(transcript="done")).raise_for_status()
        cook.put("/recipes/"+sid,json=dict(title="Tea",version=2)).raise_for_status()
        directory = tmp_path / "kitchen.sqlite.accounts"
        with closing(sqlite3.connect(directory/"accounts.sqlite")) as db:
            uid = db.execute("SELECT id FROM users WHERE name='guest123'").fetchone()[0]
        rid = str(uuid4())
        with closing(sqlite3.connect(directory/(uid+".sqlite"))) as db, db:
            db.execute("INSERT INTO audio_objects VALUES(?,?,?,?)",(sid,rid,"private-key","audio/webm"))
        def share(voice):
            cook.put(group,json={"recipes":{sid:voice}}).raise_for_status()
        share(False)
        member = next(m for m in host.get(group).json()["members"] if not m["mine"])
        recipe = member["recipes"][0]
        url = group+"/voice/"+recipe["session_id"]+"/0"
        assert not recipe["voice"] and host.get(url).status_code == 404
        share(True)
        shelf = host.get(group)
        assert all(secret not in shelf.text for secret in (sid,rid,"private-key","private words"))
        assert stranger.get(url).status_code == 404
        s3 = MagicMock()
        body = MagicMock()
        body.iter_chunks.return_value = [b"test"]
        s3.get_object.return_value = dict(Body=body,ContentLength=4,ContentRange="bytes 0-3/4")
        monkeypatch.setattr(Cloud,"s3",lambda self:s3)
        clip = host.get(url,headers={"Range":"bytes=0-3"})
        assert clip.status_code == 206 and clip.content == b"test"
        assert "no-store" in clip.headers["cache-control"]
        slug = cook.put("/library/mine",json=dict(title="Tea",author="Cook",color="olive",cover="chai",selected=[sid])).json()["slug"]
        public = stranger.get("/library/book/"+slug).json()["recipes"][0]
        assert "voice" not in public and public["session_id"] != recipe["session_id"]
        share(False)
        assert host.get(url).status_code == 404
        share(True)
        host.delete(group+"/"+member["ref"]).raise_for_status()
        assert cook.get(group).status_code == host.get(url).status_code == 404
        assert s3.get_object.call_count == 1
        own = session + "/private/" + rid + "/audio"
        assert cook.get(own).content == b"test"
        assert host.get(own).status_code == stranger.get(own).status_code == 404
