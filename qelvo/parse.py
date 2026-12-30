import csv
import io
import json
import re
import shutil
import unicodedata
import zipfile
from collections import Counter
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup
from docx import Document
from docx.table import Table
from langdetect import DetectorFactory, LangDetectException, detect
from pypdf import PdfReader

DetectorFactory.seed = 0
EXTENSIONS = ["txt", "md", "csv", "json", "html", "docx", "pdf"]


def ocr_binary() -> str | None:
    binary = shutil.which("tesseract")
    if binary:
        return binary
    default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    return str(default) if default.is_file() else None


def pdf_text(page: Any) -> str:
    """Mark short standalone lines set larger than the predominant body size."""
    sizes: Counter[float] = Counter()
    fragments: list[tuple[str, float]] = []

    def collect(value: str, cm: list, tm: list, font: dict | None, size: float) -> None:
        value = value.strip()
        if value:
            sizes[size] += len(value)
            fragments.append((value, size))

    text: str = page.extract_text(visitor_text=collect)
    if not sizes:
        return text
    body = sizes.most_common(1)[0][0]
    titles = {
        line
        for line, size in fragments
        if 2 <= len(line) <= 100 and size >= 1.2 * body and not line.endswith(".")
    }
    return "\n".join(
        "# " + s.strip() if s.strip() in titles else s for s in text.splitlines()
    )


def extract(name: str, raw: bytes) -> list[dict]:
    ext = Path(name).suffix.lower()[1:]
    if ext not in EXTENSIONS or not raw:
        raise ValueError("Empty file or unsupported format")
    pages = []
    tables = 0
    images = 0
    title = ""
    author = ""
    scanned = set()
    if ext == "pdf":
        if not raw.startswith(b"%PDF-"):
            raise ValueError("Expected a PDF")
        pdf = PdfReader(io.BytesIO(raw))
        if pdf.is_encrypted or len(pdf.pages) > 80:
            raise ValueError("Provide an unlocked PDF of up to 80 pages")
        if pdf.metadata:
            title = str(pdf.metadata.title or "")
            author = str(pdf.metadata.author or "")
        for n, page in enumerate(pdf.pages):
            images += len(page.images.keys())
            text = pdf_text(page)
            if not text.strip():
                import pypdfium2 as pdfium
                import pytesseract

                binary = ocr_binary()
                if not binary:
                    raise ValueError("Install Tesseract to read scanned pages")
                pytesseract.pytesseract.tesseract_cmd = binary
                with pdfium.PdfDocument(raw) as source:
                    p = source[n]
                    if max(p.get_size()) > 2400:
                        raise ValueError("Page too large for OCR")
                    try:
                        text = pytesseract.image_to_string(
                            p.render(scale=2).to_pil(), timeout=20
                        )
                    except pytesseract.TesseractNotFoundError:
                        raise ValueError(
                            "Install Tesseract to read scanned pages"
                        ) from None
                scanned.add(n)
            rows = [
                bool(re.search(r"\S(?:\t+| {3,})\S", line))
                for line in text.splitlines()
            ]
            tables += sum(
                value and rows[i + 1] and (not i or not rows[i - 1])
                for i, value in enumerate(rows[:-1])
            )
            pages.append(text)
    elif ext == "docx":
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if (
                sum(i.file_size for i in archive.infolist()) > 20000000
                or "word/document.xml" not in archive.namelist()
            ):
                raise ValueError("Invalid or oversized DOCX")
        doc = Document(io.BytesIO(raw))
        title = doc.core_properties.title or ""
        author = doc.core_properties.author or ""
        images = len(doc.inline_shapes)
        tables = len(doc.tables)
        blocks: list[str] = []
        for block in doc.iter_inner_content():
            if isinstance(block, Table):
                blocks.extend(" | ".join(c.text for c in r.cells) for r in block.rows)
            else:
                heading = block.style and block.style.name.startswith(
                    ("Heading", "Title")
                )
                blocks.append(("# " if heading else "") + block.text)
        pages = ["\n".join(blocks)]
    else:
        text = raw.decode("utf-8-sig")
        if re.search(r"[\x00-\x08\x0e-\x1f]", text) or raw.startswith(b"%PDF"):
            raise ValueError("Expected UTF-8 text")
        if ext == "html":
            soup = BeautifulSoup(text, "html.parser")
            tables = len(soup.find_all("table"))
            images = len(soup.find_all("img"))
            if soup.title:
                title = soup.title.get_text(strip=True)
                soup.title.decompose()
            for tag in soup.select("head,script,style,noscript"):
                tag.decompose()
            for h in soup.select("h1,h2,h3,h4,h5,h6"):
                h.insert_before("\n#")
                h.insert_after("\n")
            text = soup.get_text(" ", strip=False)
        if ext == "md":
            images = len(re.findall(r"!\[[^\]]*\]\(", text))
            tables = len(re.findall(r"(?m)^ *\|? *:?-{3,}:? *\| *:?-{3,}", text))
        if ext == "json":
            text = json.dumps(json.loads(text), indent=2, ensure_ascii=False)
        if ext == "csv":
            tables = 1
            text = "\n".join(
                " | ".join(row) for row in csv.reader(io.StringIO(text), strict=True)
            )
        pages = [text]
    if sum(map(len, pages)) > 400000:
        raise ValueError("Extracted content exceeds 400,000 characters")
    sections = []
    for n, page_text in enumerate(pages):
        for part in re.split(
            r"(?m)(?=^#{1,6}\s)",
            unicodedata.normalize("NFC", page_text.replace("\r\n", "\n")),
        ):
            part = part.strip()
            if part:
                sections.append(
                    {
                        "name": name,
                        "page": n + 1,
                        "heading": part.splitlines()[0][:100].strip()
                        if part.startswith("#")
                        else "",
                        "text": part,
                        "ocr": n in scanned,
                        "tables": tables,
                    }
                )
    if not sections:
        raise ValueError("No text found")
    sections[0]["metadata"] = dict(
        title=title[:160],
        author=author[:120],
        images=images,
        pages=len(pages),
        format=ext,
    )
    return sections


def profile(sections: list[dict]) -> dict:
    meta = sections[0].get("metadata", {})
    text = "\n".join(s["text"] for s in sections)
    try:
        lang = detect(" ".join(s["text"] for s in sections)[:5000])
    except LangDetectException:
        lang = "unknown"
    return {
        "pages": meta.get("pages", len({s["page"] for s in sections})),
        "images": meta.get("images", 0),
        "headings": sum(bool(s["heading"]) for s in sections),
        "replacement_chars": text.count("\ufffd"),
        "sections": len(sections),
        "language": lang,
        "tables": sections[0]["tables"],
        "ocr": len({s["page"] for s in sections if s["ocr"]}),
        "mean_chars": sum(len(s["text"]) for s in sections) // len(sections),
        "duplicates": len(sections) - len({s["text"] for s in sections}),
    }


def quality(stats: dict) -> list[str]:
    notes = []
    if stats["ocr"]:
        notes.append("Check names and numbers on OCR pages before indexing.")
    if stats["replacement_chars"]:
        notes.append("Some characters could not be decoded. Check the text encoding.")
    if stats["duplicates"]:
        notes.append("Repeated sections can crowd out distinct results.")
    if stats["tokens"] < 25 * stats["pages"]:
        notes.append(
            "Little text was extracted per page. Check the source for missing content."
        )
    if stats["images"]:
        notes.append(
            "Check diagrams and captions. Images are counted but not embedded."
        )
    return notes
