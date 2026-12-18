from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from backend.app.api.main import create_workspace as create_app


@pytest.fixture
def api(tmp_path):
    path = tmp_path / "test.sqlite"
    with TestClient(create_app(path)) as client:
        assert client.get("/health").status_code == 200
        url = "/sessions/" + client.post("/sessions").json()["session_id"]
        yield client, url, path


def send(api, action="add", **fields):
    c, url, _ = api
    r = c.post(url + "/events", json=dict(action=action, transcript=action, **fields))
    assert r.status_code == 200, r.text
    return r.json()


def add(api, quantity=1, ingredient="carrots", unit="g", **kw):
    return send(api, ingredient=ingredient, quantity=quantity, unit=unit, **kw)


def test_add(api):
    assert add(api)["ingredients"][0]["quantity"] == "1"


def test_accumulate(api):
    add(api, "0.1")
    assert add(api, "0.2")["ingredients"][0]["quantity"] == "0.3"


def test_convert(api):
    assert add(api, 1, "milk", "litre")["ingredients"][0]["quantity"] == "1000"


def test_correct(api):
    c, url, _ = api
    target = add(api, 2)["latest"]
    add(api, 3)
    for n in (5, 7):
        data = c.patch(url + "/events/" + target, json=dict(quantity=n, transcript="fix")).json()
        assert data["ingredients"][0]["quantity"] == str(n + 3)


def test_duplicate(api):
    c, url, _ = api
    event = dict(id=str(uuid4()), action="instruction", transcript="stir")
    assert c.post(url+"/events", json=event).is_success
    assert c.post(url+"/events", json=event).status_code == 409
    assert c.get(url).json()["instructions"] == ["stir"]


def test_undo(api):
    c, url, _ = api
    target = add(api)["latest"]
    state = c.post(url+"/events/"+target+"/undo", json={"transcript":"undo"}).json()
    assert not state["ingredients"] and len(state["history"]) == 2


def test_plan(api):
    state = add(api, action="plan")
    assert not state["ingredients"]
    confirmed = send(api, "confirm", target=state["latest"])
    assert confirmed["ingredients"] and not confirmed["planned"]


def test_estimate(api):
    assert add(api, estimated=True)["ingredients"][0]["estimated"]
    assert not add(api, ingredient="salt")["ingredients"][1]["estimated"]


def test_final(api):
    c, url, _ = api
    assert c.get(url+"/final").status_code == 409
    add(api, 1, unit="kg")
    add(api, 180, "sugar", estimated=True)
    add(api, 220, "sugar", action="suggest")
    assert add(api, 200)["ingredients"][1]["quantity"] == "180"
    add(api, 30, "sugar")
    add(api, 1, "milk", "litre")
    add(api, 20, "ghee")
    add(api, 10, "ghee")
    assert c.post(url+"/complete", json={"transcript":"done"}).is_success
    data = c.get(url+"/final").json()
    assert data["suggested"][0]["quantity"] == "220"
    assert [(x["ingredient"], x["quantity"], x["unit"], x["estimated"])
            for x in data["ingredients"]] == [
        ("carrots","1200","g",False), ("sugar","210","g",True),
        ("milk","1000","ml",False), ("ghee","30","g",False)]


def test_restart(api):
    _, url, path = api
    state = add(api)
    with TestClient(create_app(path)) as client:
        assert client.get(url+"/state").json() == state


def test_replace_remove(api):
    add(api)
    assert add(api, action="replace", replacement="beet")["ingredients"][0]["ingredient"] == "beet"
    assert not send(api, "remove", ingredient="beet")["ingredients"]


def test_socket(api):
    c, url, _ = api
    with c.websocket_connect(url+"/ws") as ws:
        assert ws.receive_json()["history"] == []
        assert send(api, "cue", source="speech") == ws.receive_json()
