import { ProblemDetailsException } from '../exceptions/problem-details.exception';
import {
  buildPaginatedResponse,
  decodePaginationCursor,
  encodePaginationCursor,
  normalizePaginationLimit,
} from './cursor.util';

describe('cursor.util', () => {
  it('normalizes pagination limits', () => {
    expect(normalizePaginationLimit()).toBe(20);
    expect(normalizePaginationLimit(50)).toBe(50);
    expect(normalizePaginationLimit(500)).toBe(100);
  });

  it('rejects invalid limits', () => {
    expect(() => normalizePaginationLimit(0)).toThrow(ProblemDetailsException);
  });

  it('round-trips opaque cursors', () => {
    const payload = {
      id: '01900000-0000-7000-8000-000000000099',
      createdAt: '2026-07-22T00:00:00.000Z',
    };

    const encoded = encodePaginationCursor(payload);
    expect(decodePaginationCursor(encoded)).toEqual(payload);
  });

  it('builds paginated responses', () => {
    const response = buildPaginatedResponse([{ id: '1' }], {
      id: '1',
      createdAt: '2026-07-22T00:00:00.000Z',
    });

    expect(response.items).toHaveLength(1);
    expect(response.nextCursor).toEqual(
      encodePaginationCursor({
        id: '1',
        createdAt: '2026-07-22T00:00:00.000Z',
      }),
    );
  });

  it('rejects malformed cursors', () => {
    expect(() => decodePaginationCursor('not-a-cursor')).toThrow(
      ProblemDetailsException,
    );
  });
});
