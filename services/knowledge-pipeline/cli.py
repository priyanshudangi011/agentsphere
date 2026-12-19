from pathlib import Path
import argparse, hashlib, json, re

def chunks(text: str, size: int = 800, overlap: int = 100) -> list[str]:
    if size < 1 or overlap < 0 or overlap >= size: raise ValueError("Require size > overlap >= 0")
    words=re.findall(r"\S+", text)
    step=size-overlap
    return [" ".join(words[i:i+size]) for i in range(0,len(words),step)]

def extract_text(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix in {".txt", ".md", ".csv"}: return path.read_bytes().decode("utf-8-sig")
    if suffix == ".pdf":
        try:
            from pypdf import PdfReader
        except ImportError as exc: raise ValueError("PDF support requires pypdf") from exc
        return "\n".join(page.extract_text() or "" for page in PdfReader(str(path)).pages)
    if suffix == ".docx":
        try:
            from docx import Document
        except ImportError as exc: raise ValueError("DOCX support requires python-docx") from exc
        doc = Document(str(path))
        return "\n".join(p.text for p in doc.paragraphs)
    raise ValueError("Supported types: PDF, DOCX, TXT, Markdown, CSV")

def deterministic_embedding(text: str, dimensions: int = 384) -> list[float]:
    values = [0.0] * dimensions
    for token in re.findall(r"\w+", text.lower()):
        digest = hashlib.sha256(token.encode()).digest()
        index = int.from_bytes(digest[:2], "big") % dimensions
        values[index] += 1.0 if digest[2] % 2 else -1.0
    norm = sum(v * v for v in values) ** 0.5 or 1.0
    return [round(v / norm, 6) for v in values]

def ingest(path: Path) -> dict:
    data=path.read_bytes()
    if len(data)>10*1024*1024: raise ValueError("File exceeds 10 MiB limit")
    text=extract_text(path)
    parts=chunks(text)
    return {"filename":path.name,"sha256":hashlib.sha256(data).hexdigest(),"chunks":[{"text":part,"embedding":deterministic_embedding(part)} for part in parts],"character_count":len(text)}

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("file",type=Path); parser.add_argument("--output",type=Path); args=parser.parse_args(); result=ingest(args.file); print(json.dumps(result, ensure_ascii=False)); args.output and args.output.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
if __name__ == "__main__": main()
