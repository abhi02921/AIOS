import { createUuidV7, isUuidV7 } from './uuid.factory';

describe('uuid.factory', () => {
  it('creates UUID v7 identifiers', () => {
    const id = createUuidV7();

    expect(isUuidV7(id)).toBe(true);
  });

  it('creates unique identifiers', () => {
    const first = createUuidV7();
    const second = createUuidV7();

    expect(second).not.toBe(first);
    expect(isUuidV7(second)).toBe(true);
  });

  it('rejects non-v7 identifiers', () => {
    expect(isUuidV7('550e8400-e29b-41d4-a716-446655440000')).toBe(false);
  });
});
