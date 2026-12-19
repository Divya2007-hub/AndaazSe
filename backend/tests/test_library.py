from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app.api.main import create_app


def test_private_to_public_and_back(tmp_path):
    app = create_app(tmp_path / "community.sqlite")
    design = dict(title="A family table", author="Pen name", color="olive", cover="poha")
    with TestClient(app) as cook, TestClient(app) as guest:
        assert guest.get("/library").json() == []
        assert guest.get("/library/mine").status_code == 401
        cook.post("/auth/register", json=dict(name="private-cook", password=str(uuid4()))).raise_for_status()
        sid = cook.post("/sessions").json()["session_id"]
        session = "/sessions/" + sid
        cook.post(session + "/events", json=dict(
            action="add", ingredient="dal", quantity=200, unit="g", transcript="private speech"
        )).raise_for_status()
        cook.post(session + "/complete", json=dict(transcript="done")).raise_for_status()
        path = "/recipes/" + sid
        cook.put(path, json=dict(title="Dal", family="hidden-name", version=2)).raise_for_status()
        assert guest.get("/library").json() == []

        def publish(ids):
            return cook.put("/library/mine", json=dict(design, selected=ids)).raise_for_status()

        publish([])
        assert guest.get("/library").json() == []
        slug = publish([sid]).json()["slug"]
        assert guest.get("/library/featured").json() == [dict(design, slug=slug)]
        url = "/library/book/" + slug
        book = guest.get(url).raise_for_status()
        for private in (sid, "private speech", "hidden-name", "private-cook", "transcript", "history", "photos"):
            assert private not in book.text
        assert book.json()["author"] == "Pen name"
        recipe = book.json()["recipes"][0]
        assert recipe["title"] == "Dal"
        updated = dict(design, cover="royal-thali", selected=[])
        saved = cook.put("/library/mine?design_only=true", json=updated).raise_for_status().json()
        assert saved["selected"] == [sid]
        assert guest.get(url).json()["cover"] == "royal-thali"
        assert guest.get(url).json()["recipes"][0] == recipe
        read = "/library/open/" + recipe["session_id"]
        cook.post(read).raise_for_status()
        assert guest.get("/library").json()[0]["recipes"][0]["reads"] == 0
        for _ in range(2):
            guest.post(read, headers={"X-Reader": "guest"}).raise_for_status()
        assert guest.get("/library").json()[0]["recipes"][0]["reads"] == 1
        guest.post("/auth/register", json=dict(name="other-cook", password=str(uuid4()))).raise_for_status()
        guest.get("/recipes").raise_for_status()
        heart = "/library/favorite/" + recipe["session_id"]
        assert cook.put(heart).status_code == 403
        for _ in range(2):
            assert guest.put(heart).raise_for_status().json()["count"] == 1
        assert cook.get("/library/profile").json()["top"] == [dict(id=sid, title="Dal", count=1)]
        assert guest.get("/library/profile").json()["favorites"][0]["title"] == "Dal"
        with TestClient(app) as reader:
            assert reader.put(heart).status_code == 401
            reader.post("/auth/register", json=dict(name="third-cook", password=str(uuid4()))).raise_for_status()
            assert reader.put(heart).json()["count"] == 2
            assert cook.get("/library/profile").json()["top"][0]["count"] == 2
            assert reader.delete(heart).json()["count"] == 1
        publish([sid])
        assert guest.get(heart).json()["saved"]
        assert guest.delete(heart).json()["count"] == 0
        assert not cook.get("/library/profile").json()["top"]
        guest.put(heart).raise_for_status()
        assert guest.put("/library/mine", json=dict(design, selected=[sid])).status_code == 404
        assert guest.get("/library/mine").json() is None
        publish([])
        assert guest.get("/library/featured").json() == []
        assert guest.get(url).status_code == 404
        assert not guest.get("/library/profile").json()["favorites"]
        publish([sid])
        cook.delete(path).raise_for_status()
        assert guest.get("/library/featured").json() == []
        assert guest.get(url).status_code == 404
        assert cook.get("/library/mine").json()["selected"] == []
