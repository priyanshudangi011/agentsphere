"""Round-trip a local AgentSphere database through an encrypted backup."""
import os
import subprocess
from tempfile import TemporaryDirectory
from pathlib import Path
from uuid import uuid4

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def docker(*args, data=None):
    return subprocess.run(
        ["docker", "exec", "-i", "agentsphere-postgres", *args],
        input=data, stdout=subprocess.PIPE, check=True,
    ).stdout


def counts(database):
    sql = ('SELECT (SELECT count(*) FROM "Tenant"), '
           '(SELECT count(*) FROM "KnowledgeDocument"), '
           '(SELECT count(*) FROM "Embedding"), (SELECT count(*) FROM "Execution")')
    return docker("psql", "-U", "agentsphere", "-d", database, "-At", "-c", sql)


def main():
    target = "agentsphere_restore_" + uuid4().hex[:12]
    key = AESGCM(AESGCM.generate_key(bit_length=256))
    nonce = os.urandom(12)
    dump = docker("pg_dump", "-U", "agentsphere", "-Fc", "agentsphere")
    expected = counts("agentsphere")
    with TemporaryDirectory(prefix="agentsphere-restore-") as directory:
        artifact = Path(directory) / "backup.aesgcm"
        artifact.write_bytes(nonce + key.encrypt(nonce, dump, b"agentsphere-restore-drill-v1"))
        del dump
        docker("createdb", "-U", "agentsphere", target)
        try:
            ciphertext = artifact.read_bytes()
            restored = key.decrypt(ciphertext[:12], ciphertext[12:], b"agentsphere-restore-drill-v1")
            docker("pg_restore", "-U", "agentsphere", "--exit-on-error", "-d", target, data=restored)
            actual = counts(target)
            if actual != expected:
                raise RuntimeError("Restored counts differ from source")
            print("Restored matching counts (tenants/documents/embeddings/executions):", actual.decode().strip())
            print("Encrypted backup bytes:", artifact.stat().st_size)
        finally:
            docker("dropdb", "-U", "agentsphere", target)


if __name__ == "__main__":
    main()
