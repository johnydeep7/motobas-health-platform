import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Time-based one-time passwords (RFC 6238) for the platform administrator's second factor.
 *
 * Written against node:crypto instead of adding an authenticator library: the algorithm is a HMAC over a counter,
 * and the whole point of a second factor is to not widen the dependency surface of the process that checks it.
 * Google Authenticator, Authy, 1Password, Microsoft Authenticator and the iOS/Android system keychain all read the
 * standard otpauth:// URI this file builds, so the choice of client is the administrator's.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;

/** RFC 4648 base32, the encoding every authenticator app expects for a shared secret. */
export function base32Encode(input: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** 160 bits, the length RFC 4226 recommends for HMAC-SHA1 and the length every authenticator app accepts. */
export function generateSecret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

/** The counter the current instant belongs to; TOTP is HOTP with a clock instead of a sequence number. */
export function counterAt(epochMs: number = Date.now(), stepSeconds = TOTP_STEP_SECONDS): number {
  return Math.floor(epochMs / 1000 / stepSeconds);
}

export function hotp(secret: string, counter: number, digits = TOTP_DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  message.writeUInt32BE(counter % 0x100000000, 4);
  const mac = createHmac('sha1', base32Decode(secret)).update(message).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export interface VerifyResult {
  ok: boolean;
  counter?: number;
}

/**
 * Checks a code against the current step and its immediate neighbours, which absorbs a phone clock that is a few
 * seconds off and a person who types the code as it is about to roll over.
 *
 * `lastCounter` makes a code single-use: an attacker who reads a code over someone's shoulder cannot present it
 * again inside the same 30-second window, because the accepted counter is remembered and only higher ones count.
 */
export function verifyTotp(
  secret: string,
  code: string,
  options: { at?: number; window?: number; lastCounter?: number; stepSeconds?: number } = {},
): VerifyResult {
  const digitsOnly = String(code ?? '').replace(/\D/g, '');
  if (digitsOnly.length !== TOTP_DIGITS) return { ok: false };
  const step = options.stepSeconds ?? TOTP_STEP_SECONDS;
  const window = options.window ?? 1;
  const current = counterAt(options.at ?? Date.now(), step);
  const lastCounter = options.lastCounter ?? 0;
  let matched: number | undefined;
  for (let delta = -window; delta <= window; delta++) {
    const counter = current + delta;
    if (counter <= lastCounter) continue;
    const expected = hotp(secret, counter);
    // Constant-time compare on equal-length buffers; both are digits so lengths already match.
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(digitsOnly))) {
      // Keep scanning so the answer does not depend on which neighbour matched first.
      if (matched === undefined || counter > matched) matched = counter;
    }
  }
  return matched === undefined ? { ok: false } : { ok: true, counter: matched };
}

/** What an authenticator app needs, as a URI it can also render as a QR code. */
export function otpauthUri(
  secret: string,
  account: string,
  issuer = 'Motobas',
  digits = TOTP_DIGITS,
  stepSeconds = TOTP_STEP_SECONDS,
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(digits), period: String(stepSeconds) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/**
 * Recovery codes: the way back in when the phone is lost, wiped or replaced.
 *
 * Ten codes of 50 random bits each, written in groups of five so they can be read off paper. They are stored hashed
 * and single use; 50 bits is far beyond guessing, so a fast hash is enough and a slow one would only make the login
 * path easier to stall.
 */
export function generateRecoveryCodes(count = 10): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    const raw = base32Encode(randomBytes(7)).slice(0, 10);
    codes.add(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return [...codes];
}

/** People type recovery codes with or without the dash, in lower case, sometimes with spaces. */
export function normalizeRecoveryCode(code: string): string {
  const clean = String(code ?? '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  return clean.length === 10 ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean;
}
