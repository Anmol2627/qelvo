"""Generate editable standalone Python and Jupyter versions of a saved pipeline."""

import ast
import json
import tomllib
from pathlib import Path
from pprint import pformat

from .engine import Config

ROOT = Path(__file__).resolve().parent.parent


def dependencies() -> list[str]:
    packages = {
        "pydantic",
        "fastapi",
        "httpx",
        "beautifulsoup4",
        "langdetect",
        "pypdf",
        "pypdfium2",
        "pillow",
        "pytesseract",
        "python-docx",
        "numpy",
        "onnxruntime",
        "tokenizers",
        "faiss-cpu",
    }
    lock = tomllib.loads((ROOT / "uv.lock").read_text(encoding="utf8"))
    return sorted(
        {
            p["name"] + "==" + p["version"]
            for p in lock["package"]
            if p["name"] in packages
        }
    )


class Inline(ast.NodeTransformer):
    def visit_ImportFrom(self, node: ast.ImportFrom) -> ast.ImportFrom | None:
        # The local modules are emitted once, in dependency order.
        return None if node.level or node.module == "models" else node


def module(path: str) -> str:
    tree = ast.parse((ROOT / path).read_text(encoding="utf8"))
    tree = Inline().visit(tree)
    if path == "models.py":
        tree.body = [
            n for n in tree.body if not isinstance(n, (ast.If, ast.FunctionDef))
        ]
    return ast.unparse(tree)


def generation() -> str:
    # Exclude all project storage, authentication and credential management.
    tree = ast.parse((ROOT / "qelvo/providers.py").read_text(encoding="utf8"))
    body = [
        ast.unparse(n)
        for n in tree.body
        if (isinstance(n, ast.FunctionDef) and n.name in ("call", "complete"))
        or (
            isinstance(n, ast.Assign)
            and any(isinstance(t, ast.Name) and t.id == "BASE" for t in n.targets)
        )
    ]
    return "import httpx\nfrom fastapi import HTTPException\n\n" + "\n\n".join(body)


UTILITIES = r"""
import hashlib


def read_sources(folder):
    sections = []
    folder = Path(folder).resolve()
    for name, digest in SOURCES.items():
        path = (folder / name).resolve()
        if path.parent != folder or path.name != name or ":" in name or "\\" in name:
            raise ValueError("Expected a plain source filename")
        if not path.is_file():
            raise FileNotFoundError(f"Place the original document at {path}")
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError(f"Content differs from the indexed version of {name}")
        for section in extract(name, raw):
            section.pop("metadata", None)
            sections.append(dict(section, document=name))
    return sections


def prepare_models(cfg):
    for model in [cfg.model] + (["CrossEncoder"] if cfg.cross_depth else []):
        repo, revision = MODELS[model]
        folder = ROOT / revision
        folder.mkdir(parents=True, exist_ok=True)
        for name in ("tokenizer.json", "onnx/model_quantized.onnx"):
            path = folder / Path(name).name
            if not path.exists():
                url = f"https://huggingface.co/{repo}/resolve/{revision}/{name}"
                tmp = path.with_suffix(".tmp")
                urlretrieve(url, tmp)
                tmp.replace(path)


def ask(index, cfg, question, allow_provider=False):
    if not question.strip():
        raise ValueError("Enter a question")
    result = index.query(question, cfg)
    if cfg.provider != "Extractive" and result["sources"]:
        if not allow_provider or not os.getenv("PROVIDER_KEY"):
            raise RuntimeError("This version uses " + cfg.provider +
                ". Supply PROVIDER_KEY and explicitly enable external generation. "
                "The question and retrieved text will leave this computer. Charges may apply.")
        complete(os.environ["PROVIDER_KEY"], cfg, result)
    return result
"""


CLI = """
if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Run the exported Qelvo pipeline")
    parser.add_argument("question")
    parser.add_argument("--documents", type=Path, default=Path("documents"))
    parser.add_argument("--allow-provider", action="store_true",
                        help="Send question and evidence to the selected provider. Charges may apply.")
    args = parser.parse_args()
    cfg = Config.model_validate(SETTINGS)
    sections = read_sources(args.documents)
    prepare_models(cfg)
    index = Index.build(sections, cfg)
    print(json.dumps(ask(index, cfg, args.question, args.allow_provider), ensure_ascii=False, indent=2))
"""


def portable(config: dict, sources: dict[str, str], notebook: bool) -> str:
    cfg = Config.model_validate(config)
    deps = dependencies()
    # Keep untrusted prompts and filenames inside Python string literals.
    settings = (
        "SETTINGS = "
        + pformat(cfg.model_dump(), sort_dicts=False)
        + "\n\nSOURCES = "
        + pformat(sources, sort_dicts=False)
    )
    blocks = [
        ("Saved configuration and source hashes", settings),
        ("Model revisions", module("models.py")),
        ("Document parsing and OCR", module("qelvo/parse.py")),
        ("Vector search", module("qelvo/vectors.py")),
        ("Optional cross-encoder", module("qelvo/rerank.py")),
        ("Chunking, embeddings and ranking", module("qelvo/engine.py")),
        ("Provider requests", generation()),
        ("Source verification and pipeline helpers", UTILITIES.strip()),
    ]
    if not notebook:
        meta = "\n".join(f'#   "{dep}",' for dep in deps)
        header = (
            '# /// script\n# requires-python = ">=3.12,<3.13"\n# dependencies = [\n'
            + meta
            + "\n# ]\n# ///\n# Put the original files under documents/ then run\n"
            '# uv run --script pipeline.py "Your question"\n'
            "# Scans require Tesseract. Model files download on first use.\n"
            "# For external generation set PROVIDER_KEY and pass --allow-provider only after reviewing costs and privacy.\n"
        )
        return (
            header
            + "\n\n"
            + "\n\n\n".join("# " + title + "\n" + code for title, code in blocks)
            + "\n\n"
            + CLI
        )
    cells: list[dict] = []

    def add(text: str, markdown: bool = False, hidden: bool = False) -> None:
        cell: dict = dict(
            id=f"qelvo-{len(cells)}",
            source=text.splitlines(keepends=True),
            metadata={},
            cell_type="markdown" if markdown else "code",
        )
        if not markdown:
            cell.update(outputs=[], execution_count=None)
            if hidden:
                cell["metadata"]["jupyter"] = {"source_hidden": True}
        cells.append(cell)

    add(
        "# Qelvo pipeline\n\nUse Python 3.12. Place the exact source files under **documents/** in the working directory. File contents and keys are excluded. Review the saved prompt before sharing. Scans need Tesseract. Model files download on first use.\n\nUncomment the install cell in a new environment, then restart the kernel. Expand any implementation cell to inspect the code.",
        True,
    )
    add("# %pip install " + " ".join(deps))
    for i, (title, code) in enumerate(blocks):
        add("## " + title, True)
        add(code, hidden=i != 0)
    add(
        "## Load the original files\n\nCheck the file hashes before building the index.",
        True,
    )
    add(
        'cfg = Config.model_validate(SETTINGS)\nsections = read_sources("documents")\nprint(len(sections), "sections from", len(SOURCES), "files")'
    )
    add("## Inspect chunks", True)
    add(
        'prepare_models(cfg)\nchunks = split(sections, cfg)\nprint(len(chunks), "chunks")\nprint(chunks[0]["text"][:400])'
    )
    add("## Build the vector index", True)
    add(
        'vectors = embed([chunk["text"] for chunk in chunks], cfg.model)\nindex = Index(chunks, vectors, cfg.model)\nprint(vectors.shape, cfg.model, cfg.backend, cfg.metric)'
    )
    add(
        "## Ask a question\n\nEdit the question and rerun this cell. For external generation set **PROVIDER_KEY** outside the notebook and opt in below. Your question and retrieved text are sent to the selected provider and charges may apply.",
        True,
    )
    add(
        'question = "What is the return policy?"\nallow_provider = False\nresult = ask(index, cfg, question, allow_provider)\nprint(result["answer"])'
    )
    add("## Check evidence and ranking", True)
    add(
        'for n, hit in enumerate(result["sources"], 1):\n    print(n, hit["name"], "page", hit["page"], round(hit["score"], 4))\n    print(hit["text"][:500])\nprint(result["passes"])\nprint(result["trace"])'
    )
    return json.dumps(
        dict(
            nbformat=4,
            nbformat_minor=5,
            cells=cells,
            metadata=dict(
                kernelspec=dict(
                    name="python3", language="python", display_name="Python 3"
                )
            ),
        ),
        indent=1,
    )
