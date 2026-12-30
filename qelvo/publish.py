import io
import json
import secrets
import time
import zipfile
from pathlib import Path
from typing import Literal

import numpy as np
import yaml
from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .auth import access, digest, identity, project, session
from .db import Deployment, Entry, Project, Usage, User
from .portable import portable
from .service import execute, resource, save

router = APIRouter()
root = "/api/projects/{pid}"


class Approval(BaseModel):
    pipeline: str
    quota: int = Field(100, ge=1, le=10000)
    approved: Literal[True]


def ready(db: Session, p: Project, eid: str) -> Entry:
    e = resource(db, p.id, eid, "pipeline")
    if e.state != "ready":
        raise HTTPException(409, "Pipeline not ready")
    return e


@router.post(root + "/deployments")
def publish(
    body: Approval,
    p: Project = Depends(project),
    db: Session = Depends(session),
    user: User = Depends(identity),
) -> dict:
    access(db, user, p.space, owner=True)
    e = ready(db, p, body.pipeline)
    key = secrets.token_urlsafe(32)
    dep = Deployment(pipeline=e.id, key_hash=digest(key), quota=body.quota)
    db.add(dep)
    db.flush()
    save(db, p.id, "audit", "Published", dict(user=user.id, id=dep.id, pipeline=e.id))
    db.commit()
    return dict(id=dep.id, key=key)


@router.get(root + "/deployments")
def deployments(p: Project = Depends(project), db: Session = Depends(session)) -> list:
    result = []
    for dep in db.scalars(
        select(Deployment)
        .join(Entry, Entry.id == Deployment.pipeline)
        .where(Entry.project == p.id)
    ):
        events = list(db.scalars(select(Usage).where(Usage.deployment == dep.id)))
        times = [u.ms for u in events]
        by_version = []
        for pid in sorted({e.pipeline for e in events}):
            group = [e for e in events if e.pipeline == pid]
            by_version.append(
                dict(
                    pipeline=pid,
                    requests=len(group),
                    failed=sum(not e.ok for e in group),
                    p95=float(np.percentile([e.ms for e in group], 95)),
                    tokens=sum(e.tokens for e in group),
                )
            )
        today = int(time.time() // 86400)
        days = [
            dict(
                day=time.strftime("%d %b", time.gmtime(day * 86400)),
                requests=sum(int(e.created // 86400) == day for e in events),
                failed=sum(int(e.created // 86400) == day and not e.ok for e in events),
            )
            for day in range(today - 6, today + 1)
        ]
        result.append(
            dict(
                id=dep.id,
                pipeline=dep.pipeline,
                active=dep.active,
                revoked=not dep.key_hash,
                used=dep.used,
                quota=dep.quota,
                success=sum(u.ok for u in events),
                failed=sum(not u.ok for u in events),
                p50=float(np.percentile(times, 50)) if times else None,
                p95=float(np.percentile(times, 95)) if times else None,
                context_tokens=sum(u.tokens for u in events),
                versions=by_version,
                daily=days,
            )
        )
    return result


@router.post(root + "/deployments/{did}/{action}")
def manage(
    did: str,
    action: Literal["pause", "resume", "rotate", "revoke", "rollback", "delete"],
    pipeline: str = "",
    p: Project = Depends(project),
    db: Session = Depends(session),
    user: User = Depends(identity),
) -> dict:
    access(db, user, p.space, owner=True)
    dep = db.get(Deployment, did)
    if not dep:
        raise HTTPException(404, "Unknown deployment")
    ready(db, p, dep.pipeline)
    result = {}
    if action == "rotate":
        result["key"] = secrets.token_urlsafe(32)
        dep.key_hash = digest(result["key"])
    elif action == "revoke":
        dep.key_hash = None
    elif action == "delete":
        db.delete(dep)
    elif action == "rollback":
        dep.pipeline = ready(db, p, pipeline).id
    else:
        dep.active = action == "resume"
    save(
        db, p.id, "audit", action, dict(user=user.id, id=dep.id, pipeline=dep.pipeline)
    )
    db.commit()
    return result


class RequestBody(BaseModel):
    query: str = Field(min_length=1, max_length=800)
    include_sources: bool = True


@router.post("/v1/deployments/{did}/query")
def serve(
    did: str,
    body: RequestBody,
    authorization: str = Header(""),
    db: Session = Depends(session),
) -> dict:
    key = digest(authorization.removeprefix("Bearer "))
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Bearer key required")
    pipeline = db.scalar(
        update(Deployment)
        .where(
            Deployment.id == did,
            Deployment.active.is_(True),
            Deployment.key_hash == key,
            Deployment.used < Deployment.quota,
        )
        .values(used=Deployment.used + 1)
        .returning(Deployment.pipeline)
    )
    if not pipeline:
        existing = db.get(Deployment, did)
        if existing and existing.active and existing.key_hash == key:
            raise HTTPException(429, "Request quota exhausted")
        raise HTTPException(401, "Invalid key or inactive endpoint")
    db.commit()
    started = time.perf_counter()
    tokens = 0
    ok = False
    try:
        e = db.get(Entry, pipeline)
        if not e:
            raise HTTPException(404, "Version deleted")
        r = execute(db, e, body.query)
        tokens = r["context_tokens"]
        ok = True
        return dict(
            answer=r["answer"],
            pipeline_version=e.id,
            sources=r["sources"] if body.include_sources else [],
            usage=dict(context_tokens=tokens, provider=r.get("usage"), cost=r["cost"]),
            latency_ms=(time.perf_counter() - started) * 1000,
        )
    finally:
        db.add(
            Usage(
                deployment=did,
                pipeline=pipeline,
                tokens=tokens,
                ok=ok,
                ms=(time.perf_counter() - started) * 1000,
            )
        )
        db.commit()


@router.get(root + "/export/{eid}")
def export(
    eid: str,
    p: Project = Depends(project),
    db: Session = Depends(session),
    format: Literal["zip", "py", "ipynb"] = "zip",
) -> Response:
    pipeline = ready(db, p, eid)
    cfg = pipeline.data["config"]
    if format != "zip":
        docs = [resource(db, p.id, i, "document") for i in pipeline.data["documents"]]
        sources = {d.name: d.fingerprint for d in docs if d.fingerprint}
        if len(sources) != len(docs):
            raise HTTPException(
                409, "Use one distinct, verifiable version per filename"
            )
        return Response(
            portable(cfg, sources, format == "ipynb"),
            media_type="application/x-ipynb+json"
            if format == "ipynb"
            else "text/x-python",
            headers={
                "Content-Disposition": f'attachment; filename="qelvo-v{pipeline.data["version"]}.{format}"'
            },
        )
    buffer = io.BytesIO()
    rootdir = Path(__file__).resolve().parent.parent
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as z:
        for file in [
            "models.py",
            "pyproject.toml",
            "uv.lock",
            "qelvo/__init__.py",
            "qelvo/engine.py",
            "qelvo/insights.py",
            "qelvo/metrics.py",
            "qelvo/vectors.py",
            "qelvo/rerank.py",
            "qelvo/parse.py",
            "qelvo/providers.py",
            "qelvo/auth.py",
            "qelvo/db.py",
            "qelvo/service.py",
        ]:
            z.write(rootdir / file, file)
        for file in ["server.py", "ingest.py", "README.md", "Dockerfile", "smoke.py"]:
            z.write(rootdir / "standalone" / file, file)
        z.writestr("pipeline.json", json.dumps(cfg, indent=2))
        z.writestr("pipeline.yaml", yaml.safe_dump(cfg))
        z.writestr(
            "sources.json",
            json.dumps(
                [
                    resource(db, p.id, i, "document").name
                    for i in pipeline.data["documents"]
                ]
            ),
        )
        z.writestr(".env.example", "PROVIDER_KEY=\nSERVING_KEY=\n")
    return Response(
        buffer.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=qelvo.zip"},
    )
