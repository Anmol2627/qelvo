import json
from contextlib import contextmanager

import httpx
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from qelvo import providers
from qelvo.api import app, rates
from qelvo.worker import tick
from tests.test_system import register


def setup(client, name):
    p = register(client, name + "@example.org")
    ids = []
    for file, content in [
        (
            "shipping.md",
            b"# Standard\nStandard shipping takes five days.\n# Express\nExpress shipping takes two days.",
        ),
        ("policy.txt", b"Returns are accepted within thirty days."),
    ]:
        ids.append(client.post(p + "/upload", files={"file": (file, content)}).json())
        assert tick()
    pipe = client.post(p + "/pipelines", json=dict(name="Handbook", config={})).json()
    assert tick()
    return p, ids, pipe


def test_private_history_and_citations():
    rates.clear()
    with TestClient(app) as a, TestClient(app) as b:
        p, ids, pipe = setup(a, "private")
        q = register(b, "coeditor@example.org")
        url = p + "/chats"
        body = dict(pipeline=pipe, question="How long does standard shipping take?")
        assert b.post(q + "/chats/ask", json=body).status_code == 404
        first = a.post(url + "/ask", json=body).json()
        assert "five days" in first["turn"]["answer"]
        assert first["turn"]["sources"][0]["document"] == ids[0]
        cid = first["chat"]["id"]
        sid = a.get("/api/me").json()["spaces"][0]["id"]
        assert a.post(
            f"/api/spaces/{sid}/members",
            params={"role": "editor", "email": "coeditor@example.org"},
        ).is_success
        assert b.get(url).json() == []
        assert b.get(url + "/" + cid).status_code == 404
        assert b.get(p + "/items/" + cid).status_code == 404
        assert b.delete(url + "/" + cid).status_code == 404
        follow = dict(
            pipeline=pipe, thread=cid, revision=1, question="What about express?"
        )
        assert b.post(url + "/ask", json=follow).status_code == 404
        second = a.post(url + "/ask", json=follow).json()
        assert "shipping" in second["turn"]["search"]
        assert "two days" in second["turn"]["answer"]
        assert a.post(url + "/ask", json=follow).status_code == 409
        rating = dict(turn=1, revision=2, feedback="unsupported")
        assert b.post(url + "/" + cid + "/feedback", json=rating).status_code == 404
        assert (
            a.post(url + "/" + cid + "/feedback", json=rating).json()["revision"] == 3
        )
        assert a.get(url + "/" + cid).json()["turns"][1]["feedback"] == "unsupported"
        assert (
            a.post(url + "/ask", json=dict(pipeline=pipe, summary="bad")).status_code
            == 422
        )
        summary = a.post(url + "/ask", json=dict(pipeline=pipe, summary="*")).json()
        assert {s["document"] for s in summary["turn"]["sources"]} == set(ids)
        assert a.delete(url + "/" + summary["chat"]["id"]).is_success
        assert a.delete(p + "/items/" + ids[0]).is_success
        assert a.get(url).json() == []


def test_streaming_consent_and_failure(monkeypatch):
    rates.clear()
    monkeypatch.setenv("QELVO_KEYS", Fernet.generate_key().decode())
    monkeypatch.setattr(
        providers, "call", lambda *args: {"data": [{"id": "test-model"}]}
    )
    sent = []

    @contextmanager
    def stream(method, url, **kw):
        assert kw["json"]["stream"]
        sent.append(json.loads(kw["json"]["messages"][1]["content"]))
        chunks = [
            json.dumps(dict(choices=[dict(delta=dict(content=t))]))
            for t in ("Two ", "days [1].")
        ]
        if len(sent) < 3:
            chunks.append("[DONE]")
        yield httpx.Response(
            200, text="".join("data: " + chunk + "\n\n" for chunk in chunks)
        )

    monkeypatch.setattr(providers.httpx, "stream", stream)
    with TestClient(app) as a:
        p, ids, pipe = setup(a, "streaming")
        assert a.post(
            p + "/connect", json=dict(name="Groq", key="test-only-key", consent=True)
        ).is_success
        url = p + "/chats/ask"
        body = dict(
            pipeline=pipe,
            question="How long does express shipping take?",
            provider="Groq",
            model="test-model",
        )
        assert a.post(url, json=body).status_code == 422 and not sent
        body["consent"] = True
        first = a.post(url, json=body)
        messages = [json.loads(line) for line in first.iter_lines()]
        assert (
            messages[0]["delta"] == "Two "
            and messages[-1]["turn"]["answer"] == "Two days [1]."
        )
        assert "test-only-key" not in first.text
        cid = messages[-1]["chat"]["id"]
        assert a.post(
            url, json=dict(body, thread=cid, revision=1, question="And standard?")
        ).is_success
        assert sent[1]["history"][0]["question"] == body["question"]
        response = a.post(
            url, json=dict(body, thread=cid, revision=2, context=False, summary=ids[0])
        )
        assert not sent[2]["history"] and "ended early" in response.text
        assert len(a.get(p + "/chats/" + cid).json()["turns"]) == 2
