import type { PaginatedResponse } from '@aios/shared';
import {
  decodePaginationCursor,
  encodePaginationCursor,
  normalizePaginationLimit,
} from '../../../common/pagination/cursor.util';

export type CursorPayload = {
  id: string;
  createdAt: string;
};

export { normalizePaginationLimit };

export function encodeCursor(payload: CursorPayload): string {
  return encodePaginationCursor(payload);
}

export function decodeCursor(cursor: string): CursorPayload {
  return decodePaginationCursor(cursor);
}

export function buildPaginatedResponse<TItem>(
  items: TItem[],
  limit: number,
  toCursor: (item: TItem) => CursorPayload,
): PaginatedResponse<TItem> {
  const hasMore = items.length > limit;
  const pageItems = hasMore ? items.slice(0, limit) : items;
  const last = pageItems.at(-1);

  return {
    items: pageItems,
    nextCursor: hasMore && last ? encodeCursor(toCursor(last)) : null,
  };
}
