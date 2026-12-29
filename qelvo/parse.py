import csv
import io
import json
import re
import unicodedata
import zipfile
from pathlib import Path

from bs4 import BeautifulSoup
from docx import Document
from langdetect import DetectorFactory, LangDetectException, detect
from pypdf import PdfReader

DetectorFactory.seed = 0
EXTENSIONS = ["txt", "md", "csv", "json", "html", "docx", "pdf"]


def extract(name: str, raw: bytes) -> list[dict]:
    ext = Path(name).suffix.lower()[1:]
    if ext not in EXTENSIONS or not raw:
        raise ValueError("Empty file or unsupported format")
    pages = []
    tables = 0
    scanned = set()
    if ext == "pdf":
        if not raw.startswith(b"%PDF-"):
            raise ValueError("Expected a PDF")
        pdf = PdfReader(io.BytesIO(raw))
        if pdf.is_encrypted or len(pdf.pages) > 80:
            raise ValueError("Provide an unlocked PDF of up to 80 pages")
        for n, page in enumerate(pdf.pages):
            text = page.extract_text()
            if not text.strip():
                import pypdfium2 as pdfium
                import pytesseract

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
            pages.append(text)
    elif ext == "docx":
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if (
                sum(i.file_size for i in archive.infolist()) > 20000000
                or "word/document.xml" not in archive.namelist()
            ):
                raise ValueError("Invalid or oversized DOCX")
        doc = Document(io.BytesIO(raw))
        tables = len(doc.tables)
        pages = [
            "\n".join(
                [
                    ("# " if p.style and p.style.name.startswith("Heading") else "")
                    + p.text
                    for p in doc.paragraphs
                ]
                + [
                    " | ".join(c.text for c in r.cells)
                    for t in doc.tables
                    for r in t.rows
                ]
            )
        ]
    else:
        text = raw.decode("utf-8-sig")
        if re.search(r"[\x00-\x08\x0e-\x1f]", text) or raw.startswith(b"%PDF"):
            raise ValueError("Expected UTF-8 text")
        if ext == "html":
            soup = BeautifulSoup(text, "html.parser")
            tables = len(soup.find_all("table"))
            for h in soup.select("h1,h2,h3,h4,h5,h6"):
                h.insert_before("\n# ")
            text = soup.get_text(" ", strip=False)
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
                        "heading": part.splitlines()[0][:100]
                        if part.startswith("#")
                        else "",
                        "text": part,
                        "ocr": n in scanned,
                        "tables": tables,
                    }
                )
    if not sections:
        raise ValueError("No text found")
    return sections


def profile(sections: list[dict]) -> dict:
    try:
        lang = detect(" ".join(s["text"] for s in sections)[:5000])
    except LangDetectException:
        lang = "unknown"
    return {
        "pages": len({s["page"] for s in sections}),
        "sections": len(sections),
        "language": lang,
        "tables": sections[0]["tables"],
        "ocr": sum(s["ocr"] for s in sections),
        "mean_chars": sum(len(s["text"]) for s in sections) // len(sections),
        "duplicates": len(sections) - len({s["text"] for s in sections}),
    }
