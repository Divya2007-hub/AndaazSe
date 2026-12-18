"""Run manually with both servers running. Creates one local session."""
import json
import secrets
import httpx
from websockets.sync.client import connect

host = "127.0.0.1:5173"
with httpx.Client(base_url="http://" + host, timeout=35,trust_env=False) as client:
    assert "Andaaz Se" in client.get("/").text

    assert client.get("/api/health").json()["status"] == "ok"
    client.post("/api/auth/register",json=dict(name=secrets.token_hex(8),password=secrets.token_hex(16))).raise_for_status()
    url = "/api/sessions/" + client.post("/api/sessions").raise_for_status().json()["session_id"]
    with connect("ws://" + host + url + "/ws", proxy=None,origin="http://"+host,additional_headers={"Cookie":"andaaz="+client.cookies["andaaz"]}) as ws:
        def snapshot():
            return json.loads(ws.recv(timeout=5))

        assert snapshot() == client.get(url).json()
        data = client.post(url+"/events", json=dict(action="add", ingredient="milk",
                           quantity=1, unit="litre", transcript="Add milk")).raise_for_status().json()
        assert snapshot() == data
        target = url+"/events/"+data["latest"]
        client.patch(target, json=dict(quantity=2, transcript="Two litres")).raise_for_status()
        change = snapshot()
        assert change["ingredients"][0]["quantity"] == "2000"
        client.post(url+"/events/"+change["latest"]+"/undo", json=dict(transcript="Undo")).raise_for_status()
        assert snapshot()["ingredients"] == data["ingredients"]
        client.post(url+"/complete", json=dict(transcript="Done")).raise_for_status()
        assert snapshot() == client.get(url+"/final").json() == client.get(url+"/state").json()
        print("HTTP and WebSocket smoke test passed", url)
