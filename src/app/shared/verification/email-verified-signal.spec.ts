import {
  EMAIL_VERIFIED_KEY,
  announceEmailVerified,
  readEmailVerified,
  wasVerifiedSince
} from './email-verified-signal';

describe('email verified signal', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('stores only the lowercase address and the time, never a token', () => {
    announceEmailVerified('  Ana@Test.com ');

    const mark = readEmailVerified();
    expect(mark?.email).toBe('ana@test.com');
    expect(typeof mark?.at).toBe('number');
    expect(Object.keys(JSON.parse(localStorage.getItem(EMAIL_VERIFIED_KEY)!)).sort()).toEqual(['at', 'email']);
  });

  it('does nothing without an address', () => {
    announceEmailVerified(undefined);
    announceEmailVerified('');

    expect(readEmailVerified()).toBeNull();
  });

  it('matches only the same account and only confirmations after the given time', () => {
    announceEmailVerified('ana@test.com');
    const now = readEmailVerified()!.at;

    expect(wasVerifiedSince('ANA@test.com', now)).toBe(true);
    expect(wasVerifiedSince('ana@test.com', now + 1)).toBe(false);
    expect(wasVerifiedSince('otra@test.com', now)).toBe(false);
  });

  it('survives a corrupt value and unavailable storage', () => {
    localStorage.setItem(EMAIL_VERIFIED_KEY, '{no es json');
    expect(readEmailVerified()).toBeNull();
    expect(wasVerifiedSince('ana@test.com', 0)).toBe(false);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => announceEmailVerified('ana@test.com')).not.toThrow();
  });
});
