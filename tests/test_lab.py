import io
import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from qelvo.api import app, rates
from qelvo.metrics import Example, score
from qelvo.worker import tick
from tests.test_system import register


def test_score():
    ex = Example(question="Where?", relevant=["a", "b"])
    s = score(
        dict(
            answer="test [2]",
            latency_ms=3,
            context_tokens=9,
            sources=[dict(document=i) for i in "caa"],
        ),
        ex,
        3,
    )
    assert (
        s["mrr"] == 0.5
        and s["precision"] == pytest.approx(1 / 3)
        and s["recall"] == 0.5
    )
    assert s["citation_correctness"] == 1 and "answer_f1" not in s


def test_lab_and_export(tmp_path: Path):
    rates.clear()
    with TestClient(app) as a, TestClient(app) as b:
        p = register(a, "lab@example.com")
        q = register(b, "other@example.com")
        raw = b"Customers can return a package within ten days."
        doc = a.post(p + "/upload", files={"file": ("test.txt", raw)}).json()
        assert tick()
        key = a.post(
            p + "/pipelines",
            json=dict(
                name="Baseline", config=dict(backend="faiss", metric="manhattan")
            ),
        ).json()
        assert tick()
        question = "How do customers return packages?"
        dataset = a.post(
            p + "/datasets",
            json=dict(
                name="FAQ",
                examples=[
                    dict(question=question, relevant=[doc], split=split)
                    for split in ["dev", "test"]
                ],
            ),
        ).json()
        run = a.post(
            p + "/runs",
            json=dict(
                name="Tune", dataset=dataset, configs=[{}], method="autopilot", trials=3
            ),
        ).json()
        assert tick()
        assert a.post(p + "/cancel/" + run).is_success
        assert not tick()
        assert a.post(p + "/retry/" + run).is_success
        for _ in range(3):
            tick()
        item = a.get(p + "/items/" + run).json()
        assert item["state"] == "ready", item
        assert (
            len(item["data"]["trials"]) == 2
            and item["data"]["held_out"]["metrics"]["n"] == 1
        )
        assert b.get(q + "/export/" + key).status_code == 404
        result = a.get(p + "/export/" + key)
        with zipfile.ZipFile(io.BytesIO(result.content)) as z:
            assert ".env" not in z.namelist()
            z.extractall(tmp_path)
        (tmp_path / "documents").mkdir()
        (tmp_path / "documents/test.txt").write_bytes(raw)
        env = dict(
            os.environ,
            MODEL_DIR=str(Path(".data/models").resolve()),
            SERVING_KEY="test-only",
        )
        for command in [["ingest.py"], ["smoke.py", question]]:
            out = subprocess.run(
                [sys.executable, *command],
                cwd=tmp_path,
                env=env,
                capture_output=True,
                text=True,
            )
            assert not out.returncode, out.stderr
        assert "ten days" in out.stdout
        isolated = tmp_path / "isolated"
        isolated.mkdir()
        (isolated / "documents").mkdir()
        (isolated / "documents/test.txt").write_bytes(raw)
        for ext in ("py", "ipynb"):
            path = "/export/" + key + "?format=" + ext
            assert b.get(q + path).status_code == 404
            response = a.get(p + path)
            assert response.status_code == 200 and raw not in response.content
            assert "from qelvo" not in response.text
            if ext == "py":
                code = response.text
                args = [question]
            else:
                cells = response.json()["cells"]
                assert all(not c.get("outputs") for c in cells)
                code = "\n\n".join(
                    "".join(c["source"]) for c in cells if c["cell_type"] == "code"
                )
                args = []
            (isolated / "pipeline.py").write_text(code, encoding="utf8")
            executed = subprocess.run(
                [sys.executable, "-I", "pipeline.py", *args],
                env=env,
                cwd=isolated,
                capture_output=True,
                text=True,
                timeout=90,
            )
            assert executed.returncode == 0, executed.stderr
            assert "ten days" in executed.stdout
            if ext == "py":
                assert json.loads(executed.stdout)["answer"] == out.stdout.strip()
                assert json.loads(executed.stdout)["backend"] == "faiss"
                (isolated / "documents/test.txt").write_bytes(b"Wrong version")
                mismatch = subprocess.run(
                    [sys.executable, "-I", "pipeline.py", question],
                    env=env,
                    cwd=isolated,
                    capture_output=True,
                    text=True,
                    timeout=60,
                )
                assert mismatch.returncode and "Content differs" in mismatch.stderr
                (isolated / "documents/test.txt").write_bytes(raw)
        assert a.get(p + "/export/" + key + "?format=exe").status_code == 422
        deployment = a.post(
            p + "/deployments", json=dict(pipeline=key, approved=True, quota=2)
        ).json()
        url = "/v1/deployments/" + deployment["id"] + "/query"
        headers = {"Authorization": "Bearer " + deployment["key"]}
        assert b.post(url, json={"query": question}).status_code == 401
        assert (
            a.post(url, json={"query": question}, headers=headers).json()["answer"]
            == out.stdout.strip()
        )
        usage = a.get(p + "/deployments").json()[0]
        assert usage["success"] == 1 and usage["daily"][-1]["requests"] == 1
        assert usage["versions"][0]["pipeline"] == key and question not in str(usage)
        assert (
            b.post(q + "/deployments/" + deployment["id"] + "/rotate").status_code
            == 404
        )
        assert a.post(p + "/deployments/" + deployment["id"] + "/revoke").is_success
        assert a.post(url, json={"query": question}, headers=headers).status_code == 401
