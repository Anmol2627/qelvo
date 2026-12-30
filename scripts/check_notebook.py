"""Optional real-kernel verification with a generated public test passage."""

import hashlib
import os
import subprocess
import tempfile
from pathlib import Path

import nbformat
from nbclient import NotebookClient

from qelvo.portable import portable


def main() -> None:
    raw = b"Customers may return a product within ten days."
    manifest = {"policy.txt": hashlib.sha256(raw).hexdigest()}
    cfg = dict(
        model="BGE",
        backend="faiss",
        metric="euclidean",
        cross_depth=1,
        transform="expand",
    )
    os.environ["MODEL_DIR"] = str(Path(".data/models").resolve())
    with tempfile.TemporaryDirectory() as folder:
        directory = Path(folder)
        documents = directory / "documents"
        documents.mkdir()
        (documents / "policy.txt").write_bytes(raw)
        notebook = nbformat.reads(portable(cfg, manifest, True), as_version=4)
        nbformat.validate(notebook)
        client = NotebookClient(
            notebook,
            kernel_name="python3",
            timeout=120,
            resources={"metadata": {"path": folder}},
        )
        client.execute()
        assert "ten days" in notebook.cells[-3].outputs[0].text
        assert "policy.txt" in notebook.cells[-1].outputs[0].text
        print("Notebook validated and executed in a fresh Python kernel", flush=True)
        script = directory / "pipeline.py"
        script.write_text(portable(cfg, manifest, False), encoding="utf-8")
        result = subprocess.run(
            ["uv", "run", "--script", "pipeline.py", "What is the return policy?"],
            cwd=folder,
            stdout=subprocess.PIPE,
            text=True,
            timeout=180,
            check=True,
        )
        assert "ten days" in result.stdout
        print("Script executed with inline dependencies", flush=True)


if __name__ == "__main__":
    main()
