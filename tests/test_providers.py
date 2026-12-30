import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from qelvo import providers
from qelvo.api import app, rates
from qelvo.db import Session
from qelvo.service import entries
from qelvo.worker import tick
from tests.test_system import register


def test_byok_scope(monkeypatch: pytest.MonkeyPatch):
    rates.clear()
    monkeypatch.setenv("QELVO_KEYS", Fernet.generate_key().decode())
    monkeypatch.setattr(
        providers, "call", lambda name, key: {"data": [{"id": "models/gemini-example"}]}
    )
    with TestClient(app) as a, TestClient(app) as b:
        p = register(a, "owner@example.org")
        q = register(b, "editor@example.org")
        body = {"name": "Gemini", "key": "test-credential-123", "consent": True}
        assert (
            a.post(p + "/connect", json={**body, "consent": False}).status_code == 422
        )
        assert a.post(p + "/connect", json=body).json() == ["gemini-example"]
        response = a.get(p)
        assert "test-credential" not in response.text and "secret" not in response.text
        eid = response.json()[0]["id"]
        with Session() as db:
            encrypted = entries(db, p.split("/")[-1], "provider")[0].data["secret"]
            assert (
                encrypted != body["key"]
                and providers.vault().decrypt(encrypted).decode() == body["key"]
            )
        assert b.get(q + "/items/" + eid).status_code == 404
        sid = a.get("/api/me").json()["spaces"][0]["id"]
        assert a.post(
            f"/api/spaces/{sid}/members",
            params={"role": "editor", "email": "editor@example.org"},
        ).is_success
        assert b.post(p + "/connect", json=body).status_code == 403
        assert b.delete(p + "/items/" + eid).status_code == 403
        assert a.delete(p + "/items/" + eid).is_success
        assert not a.get(p).json()


def test_cross_encoder():
    from qelvo.rerank import cross_scores

    a, b = cross_scores(
        "How long do refunds take?",
        ["Our warehouse is in London.", "Refunds take up to seven days."],
    )
    assert b > a


def test_provider_generation_and_disconnect(monkeypatch: pytest.MonkeyPatch):
    rates.clear()
    monkeypatch.setenv("QELVO_KEYS", Fernet.generate_key().decode())
    requests = []

    def simulate(name, key, body=None):
        if body is None:
            return {"data": [{"id": "test-model"}]}
        requests.append(body)
        assert "Orders ship in five days" in body["messages"][1]["content"]
        return {
            "choices": [{"message": {"content": "Five days [1]"}}],
            "usage": {"total_tokens": 37},
        }

    monkeypatch.setattr(providers, "call", simulate)
    with TestClient(app) as client:
        p = register(client, "generation@example.org")
        assert client.post(
            p + "/connect", json=dict(name="Groq", key="test-only-key", consent=True)
        ).is_success
        credential = client.get(p).json()[0]["id"]
        client.post(
            p + "/upload", files={"file": ("guide.txt", b"Orders ship in five days.")}
        )
        assert tick()
        pipeline = client.post(
            p + "/pipelines",
            json=dict(name="Support", config=dict(provider="Groq", llm="test-model")),
        ).json()
        assert tick()
        url = p + "/query/" + pipeline
        for extension in ("py", "ipynb"):
            artifact = client.get(p + "/export/" + pipeline + "?format=" + extension)
            assert artifact.is_success
            assert "test-only-key" not in artifact.text
            assert "test-model" in artifact.text and "PROVIDER_KEY" in artifact.text
        assert not requests
        body = {"query": "When do orders ship?"}
        result = client.post(url, json=body).json()
        assert (
            result["answer"] == "Five days [1]"
            and result["usage"]["total_tokens"] == 37
        )
        assert client.delete(p + "/items/" + credential).is_success
        assert client.post(url, json=body).status_code == 409 and len(requests) == 1
