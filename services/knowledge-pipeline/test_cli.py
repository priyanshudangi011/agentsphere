from pathlib import Path
from cli import chunks, deterministic_embedding, ingest

def test_chunking_and_embedding_are_deterministic():
    assert chunks("one two three", size=2, overlap=0) == ["one two", "three"]
    assert deterministic_embedding("Tenant policy") == deterministic_embedding("Tenant policy")

def test_markdown_ingestion(tmp_path: Path):
    source = tmp_path / "policy.md"
    source.write_text("# Policy\nApproval is required.", encoding="utf-8")
    result = ingest(source)
    assert result["filename"] == "policy.md"
    assert result["chunks"][0]["embedding"]

def test_unsupported_type_is_rejected(tmp_path: Path):
    source = tmp_path / "payload.exe"
    source.write_bytes(b"MZ")
    try:
        ingest(source)
        assert False
    except ValueError as exc:
        assert "Supported types" in str(exc)
