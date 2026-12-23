import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';
import { normalizeEnvValue } from '../supabase/supabase.client';

const PREFIX = 'enc:v1:';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * 가입 인증 대기 중인 비밀번호를 DB(email_verifications)에 평문으로 두지 않기 위한 암호화.
 * 인증 후 Supabase Auth 계정을 만들 때 원문이 필요하므로 단방향 해시 대신 AES-256-GCM을 쓴다.
 * 키는 서버에만 있는 SUPABASE_SERVICE_ROLE_KEY에서 유도한다(새 환경변수 없이 배포 가능).
 * 키가 바뀌면 진행 중인 가입 대기 건(10분 유효)만 다시 인증하면 된다.
 */
function getKey(): Buffer {
  const secret = normalizeEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY || '');
  if (!secret) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is required to encrypt signup passwords.',
    );
  }
  return createHash('sha256')
    .update(`lucent:signup-password:v1:${secret}`)
    .digest();
}

export function encryptSignupPassword(password: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(password, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, encrypted]).toString('base64');
}

/** 복호화 실패(형식이 다르거나 키가 바뀐 경우)면 null */
export function decryptSignupPassword(
  stored: string | null | undefined,
): string | null {
  if (!stored || !stored.startsWith(PREFIX)) {
    return null;
  }
  try {
    const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
    if (raw.length <= IV_BYTES + TAG_BYTES) {
      return null;
    }
    const iv = raw.subarray(0, IV_BYTES);
    const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const data = raw.subarray(IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', getKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    return null;
  }
}
