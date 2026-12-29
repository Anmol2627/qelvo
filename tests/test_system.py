from fastapi.testclient import TestClient
from sqlalchemy import select

from qelvo.api import app, rates
from qelvo.db import Job, Session
from qelvo.worker import tick


def register(client: TestClient, email: str) -> str:
    assert client.post(
        "/api/session",
        json={"email": email, "password": "private-test-password", "register": True},
    ).is_success
    sid = client.post("/api/spaces", json={"name": "Lab"}).json()
    return (
        "/api/projects/"
        + client.post(f"/api/spaces/{sid}/projects", json={"name": "Docs"}).json()
    )


def test_journey():
    rates.clear()
    with TestClient(app) as a, TestClient(app) as b:
        path = register(a, "alpha@example.org")
        register(b, "beta@example.org")
        assert b.get(path).status_code == 404
        file = {"file": ("guide.md", b"# Delivery\nOrders ship in five business days.")}
        doc = a.post(path + "/upload", files=file).json()
        assert a.post(path + "/upload", files=file).status_code == 409
        with Session() as db:
            job = db.scalar(select(Job).where(Job.entry == doc))
            assert job
            job.attempts = 1
            job.lease = 1
            db.commit()
        assert tick()
        assert a.get(path + "/items/" + doc).json()["state"] == "ready"
        for model in ("MiniLM", "BGE"):
            pid = a.post(
                path + "/pipelines",
                json={"name": "Shipping", "config": {"model": model}},
            ).json()
            assert tick()
            query = {"query": "When do orders ship?"}
            assert b.post(path + "/query/" + pid, json=query).status_code == 404
            result = a.post(path + "/query/" + pid, json=query).json()
            assert (
                "five business days" in result["answer"] and "[1]" in result["answer"]
            )
            assert result["sources"][0]["document"] == doc
        assert a.delete(path).is_success
        assert a.get(path).status_code == 404
