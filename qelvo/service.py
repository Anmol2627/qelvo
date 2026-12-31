import hashlib
import json
import time

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from models import MODELS

from .db import Entry, Job, Project
from .engine import Config, Index, np, tokenizer
from .insights import overview
from .parse import extract, profile, quality


def resource(db: Session, pid: str, eid: str, kind: str = "") -> Entry:
    item = db.get(Entry, eid)
    if not item or item.project != pid or (kind and item.kind != kind):
        raise HTTPException(404, "Resource unavailable")
    return item


def entries(db: Session, pid: str, kind: str) -> list[Entry]:
    return list(
        db.scalars(
            select(Entry)
            .where(Entry.project == pid, Entry.kind == kind)
            .order_by(Entry.created.desc())
        )
    )


def save(
    db: Session,
    pid: str,
    kind: str,
    name: str,
    data: dict,
    raw: bytes | None = None,
    queue: bool = False,
    fingerprint: str | None = None,
) -> Entry:
    item = Entry(
        project=pid,
        kind=kind,
        name=name,
        data=data,
        raw=raw,
        state="queued" if queue else "ready",
        fingerprint=fingerprint,
    )
    db.add(item)
    db.flush()
    if queue:
        db.add(Job(entry=item.id))
    return item


def selected_documents(
    ids: list[str], cfg: Config, p: Project, db: Session
) -> list[Entry]:
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "Choose each version once")
    names: set[str] = set()
    docs = []
    for eid in ids:
        doc = resource(db, p.id, eid, "document")
        if doc.name in names:
            raise HTTPException(422, "Choose only one version per file")
        names.add(doc.name)
        if doc.state != "ready":
            raise HTTPException(409, "Document not ready")
        docs.append(doc)
    if cfg.source and cfg.source not in names:
        raise HTTPException(422, "The source filter must match a selected document")
    return docs


def corpus(db: Session, pid: str) -> list[str]:
    current: dict[str, str] = {}
    for d in entries(db, pid, "document"):
        if d.state == "ready":
            current.setdefault(d.name, d.id)
    if not current:
        raise HTTPException(409, "Wait for at least one document to finish processing")
    return sorted(current.values())


def process(item: Entry) -> None:
    sections = extract(item.name, item.raw or b"")
    count = sum(
        len(tokenizer("MiniLM").encode(s["text"], add_special_tokens=False).ids)
        for s in sections
    )
    if count > 60000:
        raise ValueError("Document exceeds 60,000 tokens")
    stats = dict(profile(sections), tokens=count)
    item.data = {
        **item.data,
        "sections": sections,
        "profile": stats,
        "overview": overview(sections),
        "metadata": sections[0].pop("metadata", {}),
        "quality": quality(stats),
    }


def build(db: Session, pid: str, ids: list[str], cfg: Config) -> Entry:
    fingerprint = hashlib.sha256(
        json.dumps(
            [ids, cfg.chunk, cfg.size, cfg.overlap, cfg.semantic, MODELS[cfg.model], 1]
        ).encode()
    ).hexdigest()
    existing = db.scalar(
        select(Entry).where(
            Entry.project == pid,
            Entry.kind == "index",
            Entry.fingerprint == fingerprint,
        )
    )
    if existing:
        return existing
    sections = [
        dict(s, document=eid)
        for eid in ids
        for s in resource(db, pid, eid, "document").data["sections"]
    ]
    t = time.perf_counter()
    index = Index.build(sections, cfg)
    return save(
        db,
        pid,
        "index",
        cfg.model,
        dict(
            chunks=index.chunks,
            documents=ids,
            revision=MODELS[cfg.model][1],
            index_ms=(time.perf_counter() - t) * 1000,
        ),
        raw=index.vectors.tobytes(),
        fingerprint=fingerprint,
    )


def load_index(item: Entry) -> Index:
    if item.data["revision"] != MODELS[item.name][1]:
        raise ValueError("Rebuild this index for the installed model revision")
    return Index(
        item.data["chunks"],
        np.frombuffer(item.raw or b"", dtype="float32").reshape(-1, 384),
        item.name,
    )


def execute(db: Session, pipeline: Entry, q: str) -> dict:
    if pipeline.state != "ready":
        raise HTTPException(409, "Pipeline is not ready")
    cfg = Config(**pipeline.data["config"])
    result = load_index(
        resource(db, pipeline.project, pipeline.data["index"], "index")
    ).query(q, cfg)
    if cfg.provider != "Extractive":
        from .providers import generate

        generate(db, pipeline.project, cfg, result)
    return result
