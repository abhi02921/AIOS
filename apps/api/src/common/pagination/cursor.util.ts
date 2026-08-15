import type { PaginatedResponse } from '@aios/shared';
import {
  PAGINATION_DEFAULT_LIMIT,
  PAGINATION_MAX_LIMIT,
  ProblemType,
} from '../constants/app.constants';
import { ProblemDetailsException } from '../exceptions/problem-details.exception';

export interface PaginationCursorPayload {
  id: string;
  createdAt: string;
}

export interface PaginationQuery {
  limit?: number;
  cursor?: string;
}

export function normalizePaginationLimit(limit?: number): number {
  if (limit === undefined) {
    return PAGINATION_DEFAULT_LIMIT;
  }

  if (!Number.isFinite(limit) || limit < 1) {
    throw new ProblemDetailsException({
      type: ProblemType.VALIDATION,
      title: 'Invalid pagination limit',
      status: 422,
      detail: `limit must be a positive integer between 1 and ${PAGINATION_MAX_LIMIT}.`,
      errors: [{ field: 'limit', message: 'Invalid limit value.' }],
    });
  }

  return Math.min(Math.floor(limit), PAGINATION_MAX_LIMIT);
}

export function encodePaginationCursor(
  payload: PaginationCursorPayload,
): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodePaginationCursor(
  cursor: string,
): PaginationCursorPayload {
  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as unknown;

    if (!isPaginationCursorPayload(parsed)) {
      throw new Error('Invalid cursor payload shape.');
    }

    return parsed;
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : 'Unable to decode cursor.';

    throw new ProblemDetailsException({
      type: ProblemType.VALIDATION,
      title: 'Invalid pagination cursor',
      status: 422,
      detail,
      errors: [{ field: 'cursor', message: 'Cursor is malformed or expired.' }],
    });
  }
}

export function buildPaginatedResponse<T>(
  items: T[],
  nextCursorPayload: PaginationCursorPayload | null,
): PaginatedResponse<T> {
  return {
    items,
    nextCursor: nextCursorPayload
      ? encodePaginationCursor(nextCursorPayload)
      : null,
  };
}

function isPaginationCursorPayload(
  value: unknown,
): value is PaginationCursorPayload {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.createdAt === 'string' &&
    record.createdAt.length > 0
  );
}
