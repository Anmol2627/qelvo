import logging
import time
from threading import Event

from sqlalchemy import select, update

from .db import Entry, Job, Session, migrate, uid
from .service import Config, build, process


def tick() -> bool:
    ticket = uid()
    with Session() as db:
        now = time.time()
        jid = db.scalar(
            select(Job.id).where(Job.lease < now).order_by(Job.created).limit(1)
        )
        if not jid:
            return False
        changed = db.scalar(
            update(Job)
            .where(Job.id == jid, Job.lease < now)
            .values(ticket=ticket, lease=now + 300, attempts=Job.attempts + 1)
            .returning(Job.entry)
        )
        if not changed:
            return False
        item = db.get(Entry, changed)
        if not item:
            return False
        item.state = "running"
        db.commit()
    with Session() as db:
        job = db.get(Job, jid)
        item = db.get(Entry, changed)
        if not job or not item:
            return True
        try:
            if job.attempts > 4:
                raise ValueError("Too many interrupted attempts")
            if item.kind == "document":
                process(item)
            elif item.kind == "pipeline":
                idx = build(
                    db,
                    item.project,
                    item.data["documents"],
                    Config(**item.data["config"]),
                )
                item.data = {**item.data, "index": idx.id}
            elif item.kind == "run":
                from .lab import step

                if not step(db, item):
                    job.lease = 0.0
                    job.attempts = 0
                    job.created = time.time()
                    if db.scalar(select(Job.ticket).where(Job.id == jid)) == ticket:
                        db.commit()
                    return True
            else:
                raise ValueError("Unknown job")
            item.state = "ready"
        except Exception as exc:
            db.rollback()
            item = db.get(Entry, changed)
            if not item:
                return True
            item.state = "failed"
            item.error = (
                str(exc)[:240]
                if type(exc) is ValueError
                else f"{type(exc).__name__}: check file, configuration and installed models"
            )
        if db.scalar(select(Job.ticket).where(Job.id == jid)) == ticket:
            db.delete(job)
            db.commit()
    return True


def work(stop: Event) -> None:
    delay = 0.75
    while not stop.is_set():
        try:
            if not tick():
                stop.wait(delay)
                delay = min(5.0, delay * 1.5)
            else:
                delay = 0.75
        except Exception as exc:
            logging.error("Worker transaction failed: %s", type(exc).__name__)
            stop.wait(2)


if __name__ == "__main__":
    migrate()
    work(Event())
