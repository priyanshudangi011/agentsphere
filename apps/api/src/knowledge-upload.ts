import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { RequestHandler } from 'express';

const run = promisify(execFile);
const types: Record<string, string> = {
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const pipeline = fileURLToPath(new URL('../../../services/knowledge-pipeline/cli.py', import.meta.url));

export const parseKnowledgeUpload: RequestHandler = async (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  let directory: string | undefined;
  try {
    const form = await new Response(new Uint8Array(req.body), {
      headers: { 'Content-Type': req.get('content-type')! },
    }).formData();
    const file = form.get('file');
    if (!file || typeof file === 'string' || !file.size) throw new Error('File required');
    const sourceFilename = basename(file.name);
    const extension = extname(sourceFilename).toLowerCase();
    const mimeType = types[extension];
    if (!mimeType) throw new Error('Unsupported file type');
    directory = await mkdtemp(join(tmpdir(), 'agentsphere-upload-'));
    const path = join(directory, 'upload' + extension);
    await writeFile(path, Buffer.from(await file.arrayBuffer()));
    const { stdout } = await run(process.env.KNOWLEDGE_PYTHON ?? 'python', [pipeline, path], {
      encoding: 'utf8', timeout: 20_000, maxBuffer: 8 * 1024 * 1024,
    });
    const extracted = JSON.parse(stdout) as { chunks: Array<{ text: string }> };
    req.body = { knowledgeBaseId: form.get('knowledgeBaseId'), title: sourceFilename, sourceFilename,
      mimeType, content: extracted.chunks.map(chunk => chunk.text).join('\n') };
    next();
  } catch {
    res.status(422).json({ error: { code: 'UPLOAD_EXTRACTION_FAILED', message: 'Unable to extract readable text from the uploaded file.' } });
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
};
