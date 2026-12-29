"""Fetch public model files explicitly, never during a user query."""

import os
from pathlib import Path
from urllib.request import urlretrieve

ROOT = Path(os.getenv("MODEL_DIR", ".data/models"))
MODELS = {
    "CrossEncoder": (
        "Xenova/ms-marco-MiniLM-L-6-v2",
        "a09144355adeed5f58c8ed011d209bf8ee5a1fec",
    ),
    "MiniLM": ("Xenova/all-MiniLM-L6-v2", "751bff37182d3f1213fa05d7196b954e230abad9"),
    "BGE": ("Xenova/bge-small-en-v1.5", "ea104dacec62c0de699686887e3f920caeb4f3e3"),
}


def fetch():
    for repo, rev in MODELS.values():
        folder = ROOT / rev
        folder.mkdir(parents=True, exist_ok=True)
        for file in ["tokenizer.json", "onnx/model_quantized.onnx"]:
            dest = folder / Path(file).name
            if not dest.exists():
                print(repo, file, flush=True)
                tmp = dest.with_suffix(".tmp")
                urlretrieve(f"https://huggingface.co/{repo}/resolve/{rev}/{file}", tmp)
                tmp.replace(dest)


if __name__ == "__main__":
    fetch()
