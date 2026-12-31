import io

import numpy as np
import pytest
from docx import Document
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfWriter

from qelvo.api import app, rates
from qelvo.parse import extract, ocr_binary, profile, quality
from qelvo.vectors import searcher
from qelvo.worker import tick
from tests.test_system import register


@pytest.mark.parametrize("metric", ["cosine", "euclidean", "manhattan"])
def test_vector_search(metric):
    rng = np.random.default_rng(4)
    vectors = rng.normal(size=(100, 384)).astype("float32")
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    a = searcher(vectors, "numpy", metric)
    b = searcher(vectors, "faiss", metric)
    for vector in vectors[:3]:
        np.testing.assert_allclose(a.scores(vector), b.scores(vector), atol=1e-5)
        assert np.argmax(b.scores(vector)) == np.argmax(a.scores(vector))


def test_document_layout():
    doc = Document()
    doc.core_properties.title = "Customer help"
    doc.add_heading("Shipping")
    doc.add_table(rows=1, cols=1).cell(0, 0).text = "Five days"
    doc.add_heading("Returns")
    image = io.BytesIO()
    Image.new("RGB", (4, 4)).save(image, format="PNG")
    doc.add_picture(image)
    buf = io.BytesIO()
    doc.save(buf)
    sections = extract("sample.docx", buf.getvalue())
    assert "Five days" in sections[0]["text"]
    assert sections[0]["metadata"]["title"] == "Customer help"
    stats = profile(sections)
    assert stats["tables"] == stats["images"] == 1
    assert stats["headings"] == 2 and quality(dict(stats, tokens=10))
    html = extract(
        "page.html", b"<title>Help</title><h1>Contact</h1><img src='none'><p>Phone</p>"
    )
    assert html[0]["heading"] == "# Contact" and profile(html)["images"] == 1


@pytest.mark.skipif(not ocr_binary(), reason="Requires local Tesseract")
def test_scanned_pdf():
    image = Image.new("RGB", (950, 240), "white")
    ImageDraw.Draw(image).text(
        (45, 75),
        "Delivery takes five days.",
        font=ImageFont.load_default(size=54),
        fill="black",
    )
    source = io.BytesIO()
    image.save(source, format="PDF", resolution=144)
    sections = extract("scan.pdf", source.getvalue())
    assert profile(sections)["ocr"] == 1
    assert "five days" in sections[0]["text"].lower()


def test_pdf_layout():
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    pdf = PdfWriter()
    pdf.add_metadata({"/Title": "Layout test"})
    page = pdf.add_blank_page(600, 800)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F"): font})}
    )
    stream = DecodedStreamObject()
    stream.set_data(
        b"BT /F 24 Tf 10 700 Td (Returns) Tj /F 12 Tf 0 -34 Td (Return products within 30 days.) Tj ET"
    )
    page[NameObject("/Contents")] = stream
    buf = io.BytesIO()
    pdf.write(buf)
    sections = extract("help.pdf", buf.getvalue())
    assert sections[0]["metadata"]["title"] == "Layout test"
    assert sections[0]["heading"] == "# Returns"


def test_versioned_experiment():
    rates.clear()
    with TestClient(app) as user, TestClient(app) as stranger:
        p = register(user, "replay@example.org")
        other = register(stranger, "isolation@example.org")

        def upload(raw):
            doc = user.post(p + "/upload", files={"file": ("policy.md", raw)}).json()
            assert tick()
            return doc

        first = upload(b"# Returns\n" + b"Refunds take ten days. " * 32)
        config = dict(
            backend="faiss", metric="euclidean", size=32, overlap=6, transform="expand"
        )
        assert user.post(p + "/validate", json={"metric": "invalid"}).status_code == 422
        assert user.post(p + "/validate", json=config).json()["backend"] == "faiss"
        assert (
            stranger.post(other + "/preview/" + first, json=config).status_code == 404
        )
        preview = user.post(p + "/preview/" + first, json=config).json()
        assert preview["chunks"][1]["overlap_end"] > 0
        assert not [i for i in user.get(p).json() if i["kind"] == "pipeline"]
        key = user.post(p + "/pipelines", json=dict(name="A", config=config)).json()
        assert tick()
        index = user.get(p + "/inspect/" + key).json()
        vector_path = "/vectors/" + key + "/0"
        assert stranger.get(other + vector_path).status_code == 404
        assert user.get(p + vector_path + "?compare=-1").status_code == 404
        pair = user.get(p + vector_path).json()
        assert len(pair["first"]) == len(pair["second"]) == 384
        assert pair["compare"] != 0
        assert (
            abs(
                sum(x * y for x, y in zip(pair["first"], pair["second"], strict=True))
                - pair["cosine"]
            )
            < 1e-5
        )
        assert user.get(p + vector_path + "?compare=1").json()["compare"] == 1
        assert index["dimensions"] == 384 and index["chunks"] == [
            dict(c, document=first) for c in preview["chunks"]
        ]
        passes = user.post(p + "/query/" + key, json={"query": "Refunds"}).json()[
            "passes"
        ]
        assert len(passes) == 2 and "days" in passes[1]["query"]
        csv = f"question,relevant,evidence,answerable,split\nHow long do refunds take?,{first},ten days,,dev"
        files = {"file": ("faq.csv", csv.encode())}
        assert (
            stranger.post(other + "/datasets/preview", files=files).status_code == 404
        )
        examples = user.post(p + "/datasets/preview", files=files).json()
        assert examples[0]["answerable"] and examples[0]["relevant"] == [first]
        assert (
            user.post(
                p + "/datasets",
                json={
                    "name": "wrong",
                    "examples": [dict(examples[0], evidence="never appears")],
                },
            ).status_code
            == 422
        )
        dataset = user.post(
            p + "/datasets", json=dict(name="FAQ", examples=examples)
        ).json()
        run = user.post(
            p + "/runs",
            json=dict(
                name="Sweep",
                dataset=dataset,
                configs=[config, dict(config, metric="cosine")],
            ),
        ).json()
        assert tick() and tick()
        upload(b"# Returns\nRefunds take twenty days.")
        assert stranger.post(other + "/runs/" + run + "/replay").status_code == 404
        replay = user.post(p + "/runs/" + run + "/replay").json()
        assert tick() and tick()
        report = user.get(p + "/items/" + replay).json()["data"]
        assert report["documents"] == [first] and report["sources"][0]["version"] == 1
        assert len(report["trials"]) == 2
        assert all("ten days" in t["rows"][0]["answer"] for t in report["trials"])
        assert user.delete(p + "/items/" + first).is_success
        assert user.get(p + "/items/" + replay).status_code == 404


def test_evidence_grade():
    from qelvo.metrics import Example, score

    example = Example(question="Where?", relevant=["file"], evidence="London Bridge")
    result = dict(
        answer="London [1]",
        latency_ms=3,
        context_tokens=10,
        sources=[
            dict(document="file", text="other words"),
            dict(document="file", text="LONDON   bridge"),
        ],
    )
    assert score(result, example, 1)["hit"] == 0
    assert score(result, example, 2)["mrr"] == 0.5
    assert score(result, example, 2)["citation_correctness"] == 0


def test_document_study():
    rates.clear()
    with TestClient(app) as a, TestClient(app) as b:
        p = register(a, "study@example.org")
        other = register(b, "other-study@example.org")
        passage = b"# Warranty\nHardware warranty is two years.\n# Delivery\nOrders ship in three weeks.\n# Refunds\nUnopened packages can be returned."
        eid = a.post(p + "/upload", files={"file": ("guide.md", passage)}).json()
        assert a.post(p + "/recommend/" + eid).status_code == 409
        assert tick()
        summary = a.get(p).json()[0]["data"]["overview"]
        assert "warranty" in summary["topics"] and len(summary["excerpts"]) == 3
        assert b.post(other + "/recommend/" + eid).status_code == 404
        draft = dict(
            documents=[eid], config={}, query="How long is the hardware warranty?"
        )
        assert b.post(other + "/try", json=draft).status_code == 404
        preview = a.post(p + "/try", json=draft)
        assert preview.is_success and "two years" in preview.json()["answer"]
        assert preview.json()["chunk_count"] >= 1
        assert (
            a.post(p + "/try", json=dict(draft, documents=[eid, eid])).status_code
            == 422
        )
        assert len(a.get(p).json()) == 1
        job = a.post(p + "/recommend/" + eid).json()
        assert job == a.post(p + "/recommend/" + eid).json()
        for _ in range(4):
            assert tick()
        result = a.get(p + "/items/" + job).json()
        assert result["state"] == "ready", result
        data = result["data"]
        assert len(data["trials"]) == 4 and data["best"] is not None
        assert len({t["config"]["model"] for t in data["trials"]}) == 2
        assert all(e["category"] == "synthetic" for e in data["dataset"])
        report = p + "/runs/" + job + "/ragas/1"
        assert b.get(other + "/runs/" + job + "/ragas/1").status_code == 404
        rows = a.get(report).json()
        assert len(rows) == len(data["dataset"])
        assert rows[0]["user_input"] == data["dataset"][0]["question"]
        assert rows[0]["response"] == data["trials"][0]["rows"][0]["answer"]
        assert rows[0]["reference_contexts"] == [data["dataset"][0]["evidence"]]
        assert rows[0]["retrieved_contexts"]
        assert a.get(p + "/runs/" + job + "/ragas/0").status_code == 404
        assert not any(i["kind"] == "pipeline" for i in a.get(p).json())
        assert a.delete(p + "/items/" + eid).is_success
        assert a.get(p + "/items/" + job).status_code == 404


def test_collection_study_pins_one_version_and_checks_every_source():
    rates.clear()
    with TestClient(app) as a, TestClient(app) as b:
        p = register(a, "collection@example.org")
        other = register(b, "othercollection@example.org")

        def upload(name, passage):
            return a.post(p + "/upload", files={"file": (name, passage)}).json()

        old = upload("guide.md", b"# Policy\nOld products have a limited warranty.")
        first = upload(
            "guide.md",
            b"# Policy\nHardware warranty covers two years.\n# Shipping\nOrders ship within three weeks.",
        )
        second = upload(
            "refunds.md",
            b"# Policy\nUnopened products can be returned within ninety days.",
        )
        url = p + "/recommend"
        body = dict(documents=[first, second], objective="recall")
        assert a.post(url, json=body).status_code == 409
        for _ in range(3):
            assert tick()
        assert b.post(other + "/recommend", json=body).status_code == 404
        for ids in ([], [first, first], [old, first], [first] * 21):
            assert a.post(url, json=dict(documents=ids)).status_code == 422
        assert a.post(url, json=dict(body, objective="other")).status_code == 422
        job = a.post(url, json=body).json()
        assert a.post(url, json=dict(body, documents=[second, first])).json() == job
        for _ in range(4):
            assert tick()
        result = a.get(p + "/items/" + job).json()
        assert result["state"] == "ready", result
        data = result["data"]
        assert data["documents"] == sorted([first, second])
        assert {s["id"] for s in data["sources"]} == {first, second}
        assert data["settings"]["objective"] == "recall"
        assert data["probes"] == 3
        assert {row["relevant"][0] for row in data["dataset"][:2]} == {first, second}
        assert len({row["question"] for row in data["dataset"]}) == 3
        for trial in data["trials"]:
            assert trial["checks"][first]["tested"] == 2
            assert trial["checks"][second]["tested"] == 1
            assert sum(c["found"] for c in trial["checks"].values()) == sum(
                r["scores"]["hit"] for r in trial["rows"]
            )
            assert all(set(r["sources"]) <= {first, second} for r in trial["rows"])
        assert not any(i["kind"] == "pipeline" for i in a.get(p).json())
        assert a.delete(p + "/items/" + old).is_success
        assert a.get(p + "/items/" + job).is_success
        assert a.delete(p + "/items/" + second).is_success
        assert a.get(p + "/items/" + job).status_code == 404


def test_collection_study_balances_full_project():
    rates.clear()
    with TestClient(app) as client:
        p = register(client, "fullcollection@example.org")
        ids = []
        for i in range(20):
            passage = f"# Product {i}\nThe warranty is valid for {i + 1} years.\n# Returns {i}\nReturns accepted for {i + 5} days."
            doc = client.post(
                p + "/upload", files={"file": (f"product{i}.md", passage)}
            )
            assert doc.is_success, doc.text
            ids.append(doc.json())
            assert tick()
        result = client.post(p + "/recommend", json=dict(documents=ids))
        assert result.is_success, result.text
        job = result.json()
        data = client.get(p + "/items/" + job).json()["data"]
        assert data["probes"] == 24
        assert data["settings"]["objective"] == "mrr"
        assert {row["relevant"][0] for row in data["dataset"][:20]} == set(ids)
        assert client.post(p + "/cancel/" + job).is_success


def test_evaluation_agent(monkeypatch):
    import json

    from cryptography.fernet import Fernet

    from qelvo import providers

    rates.clear()
    calls = []

    def simulate(name, key, body=None):
        if body is None:
            return {"data": [{"id": "demo-model"}]}
        calls.append(body)
        if body["messages"][0]["content"].startswith("Answer briefly."):
            data = json.loads(body["messages"][1]["content"])
            assert data["question"] == "How long does shipping take?"
            assert len(data["evidence"]) == 1 and "shipping" in data["evidence"][0]
            return {"choices": [{"message": {"content": "Three business days [1]."}}]}
        excerpts = json.loads(body["messages"][1]["content"])
        assert all(set(row) == {"id", "text"} for row in excerpts)
        rows = [
            dict(
                id=0,
                question="What duration does the policy specify?",
                answer=excerpts[0]["text"],
            ),
            dict(id=1, question="Which date was announced?", answer="invented answer"),
            dict(id=-1, question="What else?", answer="fabricated"),
        ]
        return {"choices": [{"message": {"content": json.dumps(rows)}}]}

    monkeypatch.setenv("QELVO_KEYS", Fernet.generate_key().decode())
    monkeypatch.setattr(providers, "call", simulate)
    with TestClient(app) as a, TestClient(app) as b:
        p = register(a, "generate@example.org")
        other = register(b, "alt-generate@example.org")
        passage = b"# Warranty\nThe warranty covers electrical failures for two years.\n# Shipping\nStandard shipping takes three business days.\n# Returns\nUnused products can be returned within 30 days."
        eid = a.post(p + "/upload", files={"file": ("sample.md", passage)}).json()
        args = dict(document=eid, count=6)
        path = p + "/datasets/draft"
        assert a.post(path, json=args).status_code == 409
        assert tick()
        assert b.post(other + "/datasets/draft", json=args).status_code == 404
        assert a.post(path, json=dict(args, count=13)).status_code == 422
        local = a.post(path, json=args).json()
        assert local["sections"] == 3 and len(local["rows"]) == 3
        assert not calls
        assert all(
            r["example"]["evidence"] in passage.decode()
            and r["example"]["relevant"] == [eid]
            for r in local["rows"]
        )
        assert a.post(
            p + "/connect", json=dict(name="Groq", key="simulated-only", consent=True)
        ).is_success
        options = dict(args, provider="Groq", model="demo-model")
        assert a.post(path, json=options).status_code == 422
        assert (
            a.post(path, json=dict(options, model="foreign", consent=True)).status_code
            == 409
        )
        assert (
            b.post(
                other + "/datasets/draft", json=dict(options, consent=True)
            ).status_code
            == 404
        )
        assert not calls
        result = a.post(path, json=dict(options, consent=True)).json()
        assert len(calls) == 1 and result["rows"][0]["source"] == "Groq"
        assert result["rows"][1]["source"] == "Local"
        assert "invented answer" not in str(result)
        preview = dict(
            documents=[eid],
            config=dict(provider="Groq", llm="demo-model", k=1),
            query="How long does shipping take?",
        )
        assert a.post(p + "/try", json=preview).status_code == 422
        assert (
            b.post(other + "/try", json=dict(preview, consent=True)).status_code == 404
        )
        assert len(calls) == 1
        answer = a.post(p + "/try", json=dict(preview, consent=True)).json()
        assert (
            answer["answer"] == "Three business days [1]."
            and answer["generation_ms"] >= 0
        )
        assert len(calls) == 2
        no_hits = dict(
            preview, consent=True, config=dict(preview["config"], threshold=1)
        )
        assert a.post(p + "/try", json=no_hits).json()["sources"] == []
        assert len(calls) == 2
        assert not any(i["kind"] == "dataset" for i in a.get(p).json())
        examples = [row["example"] for row in result["rows"]]
        assert a.post(
            p + "/datasets", json=dict(name="Reviewed", examples=examples)
        ).is_success
