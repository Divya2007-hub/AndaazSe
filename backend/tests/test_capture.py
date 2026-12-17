from datetime import datetime, timezone
from io import BytesIO
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api.main import create_app
from backend.app.services.parser import parse


@pytest.mark.parametrize("text,quantity,food", [
    ("Ek kilo gajar.", "1", "carrots"), ("Add 500 grams of carrots.", "500", "carrots"),
    ("Do sau gram cheeni.", "200", "sugar"), ("One litre milk.", "1", "milk"),
    ("20 gram ghee aur daal do.", "20", "ghee"), ("Aadha kilo gajar.", "0.5", "carrots"),
    ("दो सौ ग्राम चीनी", "200", "sugar"), ("आधा किलो गाजर", "0.5", "carrots")])
def test_proposals(text, quantity, food):
    p = parse(text)
    assert (p["kind"], p["quantity"], p["ingredient"]) == ("proposal", quantity, food)


@pytest.mark.parametrize("text", ["Thodi si cheeni", "Ek chutki elaichi", "थोड़ी सी चीनी"])
def test_unknown(text):
    assert parse(text)["kind"] == "unresolved" and "quantity" not in parse(text)


@pytest.mark.parametrize("text", ["Hamara halwa ban gaya.", "Hamara khana taiyar hai.",
                                   "Recipe complete.", "Ready to serve.", "Cooking finished.",
                                   "हमारा हलवा बन गया।", "हमारा खाना तैयार है।"])
def test_done(text):
    assert parse(text)["kind"] == "completion"
    assert parse("maybe "+text)["kind"] != "completion"


def submit(c, url, text):
    body = dict(id=str(uuid4()), timestamp=datetime.now(timezone.utc).isoformat(),
                text=text, source="speech")
    for _ in range(2):
        result = c.post(url+"/segments", json=body)
        assert result.is_success, result.text
    return result.json()


def test_sequence(tmp_path):
    path = tmp_path / "capture.sqlite"
    with TestClient(create_app(path)) as c:
        url = "/sessions/"+c.post("/sessions").json()["session_id"]
        other = "/sessions/"+c.post("/sessions").json()["session_id"]
        for text in ["Ek kilo gajar daal di.", "100 gram cheeni daal di.",
                     "200 gram gajar aur daal di.", "50 gram cheeni aur daal di.",
                     "Ek litre doodh daal diya.", "20 gram ghee daal diya.",
                     "10 gram ghee aur daal diya."]:
            assert submit(c, url, text)["processed"]
        state = c.get(url).json()
        assert len(state["history"]) == 7
        assert {r["ingredient"]: r["quantity"] for r in state["ingredients"]} == {
            "carrots": "1200", "sugar": "150", "milk": "1000", "ghee": "30"}
        submit(c, url, "I will add 10 grams of sugar")
        assert c.get(url).json()["planned"]
        seg = submit(c, url, "Add 20 grams of sugar")
        assert not seg["processed"]
        assert c.get(url).json()["ingredients"] == state["ingredients"]
        key = "/segments/"+seg["id"]
        assert c.patch(other+key, json={"text":"no"}).status_code == 404
        c.patch(url+key, json={"text":"Add 30 grams sugar"})
        for _ in range(2):
            assert c.post(url+key+"/confirm").json()["processed"]
        assert c.get(url).json()["ingredients"][1]["quantity"] == "180"
        submit(c, url, "Recipe complete")
        assert not c.get(url).json()["complete"]
    with TestClient(create_app(path)) as c:
        assert not c.get(other+"/capture").json()["segments"]
        rows = c.get(url+"/capture").json()["segments"]
        assert len(rows) == 10 and rows[-2]["text"] != rows[-2]["original"]


def test_frames(tmp_path):
    with TestClient(create_app(tmp_path/"cam.sqlite")) as c:
        url = "/sessions/"+c.post("/sessions").json()["session_id"]
        rid = str(uuid4())
        rec = url+"/recordings/"+rid
        assert c.put(rec, json=dict(status="active", consent=False)).status_code == 422
        c.put(rec, json=dict(status="active", consent=True))
        def post(buf):
            return c.post(url+"/frames/"+rid, content=buf, headers={"Content-Type":"image/jpeg"},
                          params={"timestamp":datetime.now(timezone.utc).isoformat()})
        assert post(b"bad").status_code == 415
        assert post(bytes(200001)).status_code == 413
        buf = BytesIO()
        Image.new("RGB", (80, 60)).save(buf, "JPEG")
        image = url+"/frames/"+post(buf.getvalue()).json()["id"]
        assert c.get(image).headers["content-type"] == "image/jpeg"
        c.delete(image)
        assert c.get(image).status_code == 404
        c.put(rec, json=dict(status="finished", consent=True))
        assert post(buf.getvalue()).status_code == 409
