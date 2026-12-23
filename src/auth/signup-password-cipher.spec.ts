import {
  decryptSignupPassword,
  encryptSignupPassword,
} from './signup-password-cipher';

describe('signup-password-cipher', () => {
  const original = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  });

  afterAll(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = original;
  });

  it('round-trips and never stores the plaintext', () => {
    const password = 'P@ssw0rd-한글-123';
    const stored = encryptSignupPassword(password);
    expect(stored.startsWith('enc:v1:')).toBe(true);
    expect(stored).not.toContain(password);
    expect(decryptSignupPassword(stored)).toBe(password);
  });

  it('uses a fresh IV each time', () => {
    expect(encryptSignupPassword('same')).not.toBe(
      encryptSignupPassword('same'),
    );
  });

  it('rejects legacy plaintext, empty and tampered values', () => {
    expect(decryptSignupPassword('plain-password')).toBeNull();
    expect(decryptSignupPassword(null)).toBeNull();
    expect(decryptSignupPassword('')).toBeNull();
    const stored = encryptSignupPassword('secret');
    const tampered =
      stored.slice(0, -4) + (stored.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(decryptSignupPassword(tampered)).toBeNull();
  });

  it('fails to decrypt with a different key', () => {
    const stored = encryptSignupPassword('secret');
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'rotated-key';
    expect(decryptSignupPassword(stored)).toBeNull();
  });
});
