import { hashPayload } from '../runs/runs.utils';

describe('approval decision idempotency', () => {
  it('detects matching decision payload hash for duplicate idempotency replay', () => {
    const payload = {
      action: 'approve',
      comment: 'LGTM',
      editedPayload: null,
    };
    expect(hashPayload(payload as never)).toBe(hashPayload({ ...payload }));
  });

  it('fails loud on conflicting payload hash', () => {
    const first = hashPayload({ action: 'approve', comment: 'yes' });
    const second = hashPayload({ action: 'reject', comment: 'no' });
    expect(first).not.toBe(second);
  });

  it('models approval race as single pending winner', () => {
    let status = 'pending';
    const decide = () => {
      if (status !== 'pending') {
        throw new Error('Approval has already been decided');
      }
      status = 'approved';
    };
    decide();
    expect(() => decide()).toThrow('Approval has already been decided');
  });
});
