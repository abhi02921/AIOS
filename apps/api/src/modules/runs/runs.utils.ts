import { createHash } from 'node:crypto';
import type { JsonObject, RunJobEnvelope } from '@aios/shared';
import { createUuidV7 } from '../../common/uuid/uuid.factory';

export function newUuidV7(): string {
  return createUuidV7();
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortKeys(item));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortKeys(record[key]);
        return acc;
      }, {});
  }
  return value;
}

export function hashPayload(payload: RunJobEnvelope | JsonObject): string {
  return createHash('sha256').update(canonicalJson(payload)).digest('hex');
}

export function encodeCursor(id: string, createdAt: Date): string {
  return Buffer.from(
    JSON.stringify({ id, createdAt: createdAt.toISOString() }),
    'utf8',
  ).toString('base64url');
}

export function decodeCursor(cursor: string): { id: string; createdAt: Date } {
  const parsed = JSON.parse(
    Buffer.from(cursor, 'base64url').toString('utf8'),
  ) as {
    id: string;
    createdAt: string;
  };
  return { id: parsed.id, createdAt: new Date(parsed.createdAt) };
}
