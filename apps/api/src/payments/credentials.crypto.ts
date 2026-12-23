import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** AES-256-GCM for clinic payment secrets stored in the database. Key: PAYMENT_CREDENTIALS_KEY, 32 bytes as base64 (openssl rand -base64 32). */
function key(): Buffer {
  const raw = process.env.PAYMENT_CREDENTIALS_KEY ?? '';
  const k = Buffer.from(raw, 'base64');
  if (k.length !== 32) throw new Error('PAYMENT_CREDENTIALS_KEY must be 32 bytes in base64');
  return k;
}
export const credentialsKeyConfigured = () => Buffer.from(process.env.PAYMENT_CREDENTIALS_KEY ?? '', 'base64').length === 32;
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${enc.toString('base64')}`;
}
export function decryptSecret(blob: string): string {
  const [v, iv, tag, enc] = blob.split('.');
  if (v !== 'v1' || !iv || !tag || !enc) throw new Error('Unsupported secret format');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
}
