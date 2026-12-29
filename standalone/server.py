import json
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from qelvo.engine import Config, Index

load_dotenv()
app = FastAPI()
cfg = Config.model_validate_json(Path("pipeline.json").read_text())
index = Index.build(json.loads(Path("sections.json").read_text()), cfg)


class Question(BaseModel):
    query: str = Field(min_length=1, max_length=800)


@app.post("/query")
def query(body: Question, authorization: str = Header("")) -> dict:
    secret = os.getenv("SERVING_KEY")
    if not secret or not secrets.compare_digest("Bearer " + secret, authorization):
        raise HTTPException(401, "Invalid serving key")
    result = index.query(body.query, cfg)
    if cfg.provider != "Extractive":
        from qelvo.providers import complete

        complete(os.environ["PROVIDER_KEY"], cfg, result)
    return result
