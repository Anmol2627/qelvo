import json
import os
import threading
import time
from unittest.mock import patch

import uvicorn
from cryptography.fernet import Fernet

from qelvo.worker import migrate, tick


def work() -> None:
    while True:
        if not tick():
            time.sleep(0.2)


def fixture_provider(name: str, key: str, body: dict | None = None) -> dict:
    """No live HTTP calls from isolated browser tests."""
    assert name == "Groq" and key == "fixture-model-key"
    if body is None:
        return {"data": [{"id": "test-model"}]}
    data = json.loads(body["messages"][1]["content"])
    if isinstance(data, list):
        row = next(item for item in data if "Standard shipping" in item["text"])
        answer = json.dumps(
            [
                dict(
                    id=row["id"],
                    question="How quickly will standard delivery arrive?",
                    answer="three to five business days",
                )
            ]
        )
    else:
        assert any("Standard shipping" in s for s in data["evidence"])
        answer = "Simulated shipping answer [1]."
    return {"choices": [{"message": {"content": answer}}]}


def fixture_stream(key, cfg, question, evidence, history):
    assert key == "fixture-model-key" and cfg.provider == "Groq"
    assert question.startswith("Summarize")
    assert any("Standard shipping" in s for s in evidence)
    yield "Support guide "
    yield "summary [1]."


if __name__ == "__main__":
    os.environ["QELVO_KEYS"] = Fernet.generate_key().decode()
    migrate()
    threading.Thread(target=work, daemon=True).start()
    with (
        patch("qelvo.providers.call", fixture_provider),
        patch("qelvo.providers.stream_answer", fixture_stream),
    ):
        uvicorn.run("qelvo.api:app", port=8012, log_level="warning")
