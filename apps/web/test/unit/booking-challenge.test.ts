import { describe, expect, it, vi, afterEach } from 'vitest';
import { answerBookingChallenge, hasLeadingZeroBits, CHALLENGE_HEADER, CHALLENGE_SOLUTION_HEADER } from '../../app/_lib/booking-challenge';

const solved = (token: string, solution: string, difficulty: number) => {
  // Recomputes the digest the API will check, in the test, without trusting the page's own answer.
  return crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(`${token}.${solution}`))
    .then((d) => hasLeadingZeroBits(new Uint8Array(d), difficulty));
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('booking challenge', () => {
  it('answers a challenge so the API accepts it', async () => {
    const token = 'v1.9999999999999.8.abcdefgh.zzzzzzzzzzzzzzzzzzzzzz';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ token, difficulty: 8 }) })),
    );
    const answer = await answerBookingChallenge('/api/v1');
    expect(answer[CHALLENGE_HEADER]).toBe(token);
    expect(await solved(token, answer[CHALLENGE_SOLUTION_HEADER], 8)).toBe(true);
  });

  it('sends nothing when the challenge cannot be fetched', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, json: async () => ({}) })),
    );
    expect(await answerBookingChallenge('/api/v1')).toEqual({});
  });

  it('sends nothing when the request throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    expect(await answerBookingChallenge('/api/v1')).toEqual({});
  });

  it('sends nothing when the browser has no Web Crypto', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ token: 'v1.1.16.x.y', difficulty: 16 }) })),
    );
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      expect(await answerBookingChallenge('/api/v1')).toEqual({});
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
    }
  });

  it('gives up inside the time budget instead of making the patient wait', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ token: 'v1.1.30.x.y', difficulty: 30 }) })),
    );
    const started = Date.now();
    expect(await answerBookingChallenge('/api/v1', 50)).toEqual({});
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('reads leading zero bits the same way the API does', () => {
    expect(hasLeadingZeroBits(new Uint8Array([0x00, 0xff]), 8)).toBe(true);
    expect(hasLeadingZeroBits(new Uint8Array([0x00, 0xff]), 9)).toBe(false);
    expect(hasLeadingZeroBits(new Uint8Array([0x40]), 1)).toBe(true); // 0100 0000
    expect(hasLeadingZeroBits(new Uint8Array([0x80]), 1)).toBe(false); // 1000 0000
    expect(hasLeadingZeroBits(new Uint8Array([0x7f]), 1)).toBe(true);
  });
});
