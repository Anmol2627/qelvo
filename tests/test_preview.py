import time

from fastapi.testclient import TestClient

from qelvo.api import app, rates
from tests.test_system import register


def test_single_service_worker(monkeypatch):
    rates.clear()
    monkeypatch.setenv("QELVO_EMBED_WORKER", "1")
    with TestClient(app) as client:
        p = register(client, "preview-worker@example.org")
        doc = client.post(
            p + "/upload", files={"file": ("policy.txt", b"Orders ship in four days.")}
        ).json()
        for _ in range(80):
            item = client.get(p + "/items/" + doc).json()
            if item["state"] == "ready":
                break
            time.sleep(0.1)
        assert item["state"] == "ready", item
