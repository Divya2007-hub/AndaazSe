from fastapi.testclient import TestClient
from backend.app.api.main import create_workspace as create_app


def test_cookbook(tmp_path):
    path = tmp_path / "recipes.sqlite"
    with TestClient(create_app(path)) as c:
        sid = c.post("/sessions").json()["session_id"]
        url = "/recipes/" + sid
        session = "/sessions/" + sid
        body = dict(title="Dal", family="Ma", category="Main", version=2)
        assert c.put(url, json=body).status_code == 409
        c.post(session+"/events", json=dict(action="add", ingredient="dal", quantity=2,
                                            unit="g", transcript="dal"))
        c.post(session+"/complete", json=dict(transcript="done"))
        assert c.put(url, json=body).json()["title"] == "Dal"
        assert c.patch(url, json={"favorite": True}).is_success
    with TestClient(create_app(path)) as c:
        assert c.get("/recipes").json()[0]["favorite"]
        assert c.get(url).json()["family"] == "Ma"
        assert c.delete(url).is_success
        assert c.get(url).status_code == 404
