import { PrismaClient } from '@prisma/client';
import * as crypto from 'node:crypto';

declare global {
  // eslint-disable-next-line no-var
  var __agentspherePrisma: PrismaClient | undefined;
}

export const prisma =
  globalThis.__agentspherePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__agentspherePrisma = prisma;
}

export * from '@prisma/client';

/**
 * Compute a deterministic 384-dimensional L2-normalized embedding vector
 * using SHA-256 token + character-trigram feature hashing.
 * Matches the Python knowledge-pipeline deterministic embedder byte-for-byte.
 */
export function computeDeterministicEmbedding(text: string, dimensions = 384): number[] {
  // Implemented via pure JS/Node crypto so seed and retrieval align identically
  const vec = new Float64Array(dimensions);
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    vec[0] = 1.0;
    return Array.from(vec);
  }

  const words = normalized.split(' ').filter(Boolean);
  const features: Array<{ token: string; weight: number }> = [];

  for (const w of words) {
    features.push({ token: `w:${w}`, weight: 2.0 });
    if (w.length >= 3) {
      for (let i = 0; i <= w.length - 3; i++) {
        features.push({ token: `g:${w.slice(i, i + 3)}`, weight: 0.75 });
      }
    }
  }

  for (const { token, weight } of features) {
    const digest = crypto.createHash('sha256').update(token, 'utf8').digest();
    const idx1 = digest.readUInt16BE(0) % dimensions;
    const sign1 = (digest[2] & 1) === 0 ? 1 : -1;
    const idx2 = digest.readUInt16BE(4) % dimensions;
    const sign2 = (digest[6] & 1) === 0 ? 1 : -1;
    vec[idx1] += sign1 * weight;
    vec[idx2] += sign2 * weight * 0.5;
  }

  let norm = 0;
  for (let i = 0; i < dimensions; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm) || 1;
  const out: number[] = new Array(dimensions);
  for (let i = 0; i < dimensions; i++) {
    out[i] = Number((vec[i] / norm).toFixed(6));
  }
  return out;
}

export function formatPgVector(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

