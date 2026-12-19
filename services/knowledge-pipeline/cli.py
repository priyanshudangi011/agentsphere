from pathlib import Path
import argparse, hashlib, re

def chunks(text: str, size: int = 800, overlap: int = 100) -> list[str]:
    if size < 1 or overlap < 0 or overlap >= size: raise ValueError("Require size > overlap >= 0")
    words=re.findall(r"\S+", text)
    step=size-overlap
    return [" ".join(words[i:i+size]) for i in range(0,len(words),step)]

def ingest(path: Path) -> dict:
    if path.suffix.lower() not in {".txt", ".md", ".csv"}: raise ValueError("Supported types: TXT, Markdown, CSV")
    data=path.read_bytes()
    if len(data)>10*1024*1024: raise ValueError("File exceeds 10 MiB limit")
    text=data.decode("utf-8-sig")
    return {"filename":path.name,"sha256":hashlib.sha256(data).hexdigest(),"chunks":chunks(text)}

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("file",type=Path); args=parser.parse_args(); print(ingest(args.file))
if __name__ == "__main__": main()
