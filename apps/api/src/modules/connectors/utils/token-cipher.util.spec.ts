import { decryptSecret, encryptSecret } from './token-cipher.util';

describe('token-cipher', () => {
  it('round-trips secrets', () => {
    const encrypted = encryptSecret('ghp_example', 'test-key');
    expect(encrypted.startsWith('v1.')).toBe(true);
    expect(decryptSecret(encrypted, 'test-key')).toBe('ghp_example');
  });
});
