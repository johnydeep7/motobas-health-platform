import { createHmac, timingSafeEqual } from 'node:crypto';

export type CheckoutInput = {
  paymentId: string;
  amountCents: number;
  currency: string;
  description: string;
  patientName: string;
  patientPhone: string;
};
export type CheckoutResult = { providerRef: string; checkoutUrl: string };
/** What a provider webhook tells us, after the provider's own signature was verified. */
export type PaymentEvent = {
  paymentId: string;
  providerRef?: string;
  amountCents: number;
  currency: string;
  outcome: 'PAID' | 'FAILED' | 'PENDING';
};

export interface PaymentProvider {
  readonly name: string;
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  /** Returns null when the signature or shape is invalid. Never trusts unsigned data. */
  parseWebhook(
    body: any,
    query: Record<string, string | undefined>,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentEvent | null;
}

const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Local sandbox. The "checkout" is a tiny page served by this API. Only works when PAYMENT_PROVIDER=mock. */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  constructor(
    private readonly publicApiBase: string,
    private readonly secret: string,
  ) {}
  async createCheckout(i: CheckoutInput): Promise<CheckoutResult> {
    return { providerRef: `mock_${i.paymentId}`, checkoutUrl: `${this.publicApiBase}/payments/mock/${i.paymentId}` };
  }
  parseWebhook(
    body: any,
    _q: Record<string, string | undefined>,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentEvent | null {
    const sig = String(headers['x-mock-signature'] ?? '');
    if (!body || typeof body.paymentId !== 'string') return null;
    const expected = createHmac('sha256', this.secret).update(`${body.paymentId}:${body.amountCents}:${body.outcome}`).digest('hex');
    if (!safeEq(sig, expected)) return null;
    return {
      paymentId: body.paymentId,
      amountCents: Number(body.amountCents),
      currency: String(body.currency ?? 'EGP'),
      outcome: body.outcome === 'PAID' ? 'PAID' : 'FAILED',
    };
  }
  sign(paymentId: string, amountCents: number, outcome: string) {
    return createHmac('sha256', this.secret).update(`${paymentId}:${amountCents}:${outcome}`).digest('hex');
  }
}

/** Paymob Accept (Egypt). Written from the public docs; NOT yet run against a real Paymob account. */
export const PAYMOB_HMAC_KEYS = [
  'amount_cents',
  'created_at',
  'currency',
  'error_occured',
  'has_parent_transaction',
  'obj.id',
  'integration_id',
  'is_3d_secure',
  'is_auth',
  'is_capture',
  'is_refunded',
  'is_standalone_payment',
  'is_voided',
  'order.id',
  'owner',
  'pending',
  'source_data.pan',
  'source_data.sub_type',
  'source_data.type',
  'success',
] as const;
const dig = (o: any, path: string) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
export function paymobHmac(obj: any, secret: string): string {
  const concat = PAYMOB_HMAC_KEYS.map((k) => {
    // In the processed (POST) callback the transaction is the "obj" object; "obj.id" is its id.
    const v = k.startsWith('obj.') ? dig({ obj }, k) : dig(obj, k);
    return v === undefined || v === null ? '' : String(v);
  }).join('');
  return createHmac('sha512', secret).update(concat).digest('hex');
}

export class PaymobPaymentProvider implements PaymentProvider {
  readonly name = 'paymob';
  constructor(
    private readonly cfg: {
      baseUrl: string;
      secretKey: string;
      publicKey: string;
      integrationIds: Array<number | string>;
      hmacSecret: string;
      notificationUrl: string;
      redirectionUrl?: string;
      timeoutMs?: number;
    },
  ) {}
  async createCheckout(i: CheckoutInput): Promise<CheckoutResult> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.cfg.timeoutMs ?? 10_000);
    try {
      const res = await fetch(`${this.cfg.baseUrl}/v1/intention/`, {
        method: 'POST',
        signal: ctl.signal,
        headers: { Authorization: `Token ${this.cfg.secretKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: i.amountCents,
          currency: i.currency,
          payment_methods: this.cfg.integrationIds,
          items: [{ name: i.description.slice(0, 50), amount: i.amountCents, quantity: 1 }],
          billing_data: {
            first_name: i.patientName.split(' ')[0] || 'NA',
            last_name: i.patientName.split(' ').slice(1).join(' ') || 'NA',
            phone_number: i.patientPhone,
            email: 'na@example.com',
          },
          special_reference: i.paymentId,
          notification_url: this.cfg.notificationUrl,
          redirection_url: this.cfg.redirectionUrl,
        }),
      });
      if (!res.ok) throw new Error(`Paymob intention failed with HTTP ${res.status}`);
      const data = (await res.json()) as { client_secret?: string; intention_order_id?: number | string };
      if (!data.client_secret) throw new Error('Paymob response had no client_secret');
      return {
        providerRef: String(data.intention_order_id ?? ''),
        checkoutUrl: `${this.cfg.baseUrl}/unifiedcheckout/?publicKey=${encodeURIComponent(this.cfg.publicKey)}&clientSecret=${encodeURIComponent(data.client_secret)}`,
      };
    } finally {
      clearTimeout(t);
    }
  }
  parseWebhook(body: any, query: Record<string, string | undefined>): PaymentEvent | null {
    const obj = body?.obj;
    const received = query.hmac;
    if (!obj || typeof received !== 'string') return null;
    if (!safeEq(paymobHmac(obj, this.cfg.hmacSecret), received.toLowerCase())) return null;
    const paymentId = obj.order?.merchant_order_id ?? obj.payment_key_claims?.extra?.paymentId;
    if (typeof paymentId !== 'string') return null;
    if (obj.is_refunded || obj.is_voided) return null; // refunds are handled by the clinic in Paymob's dashboard
    return {
      paymentId,
      providerRef: obj.order?.id != null ? String(obj.order.id) : undefined,
      amountCents: Number(obj.amount_cents),
      currency: String(obj.currency ?? ''),
      outcome: obj.pending ? 'PENDING' : obj.success ? 'PAID' : 'FAILED',
    };
  }
}

/** Provider mode from the environment. `paymob` means each clinic uses its own Paymob account (see PaymentsService.providerFor). */
export const paymentMode = (env = process.env): 'none' | 'mock' | 'paymob' =>
  env.PAYMENT_PROVIDER === 'mock' ? 'mock' : env.PAYMENT_PROVIDER === 'paymob' ? 'paymob' : 'none';
export const apiPublicBase = (env = process.env) => env.PUBLIC_API_BASE_URL ?? `http://localhost:${env.API_PORT ?? 4000}/api/v1`;

export function mockProviderFromEnv(env = process.env): MockPaymentProvider | null {
  if (paymentMode(env) !== 'mock') return null;
  if (env.NODE_ENV === 'production') throw new Error('PAYMENT_PROVIDER=mock is not allowed in production');
  return new MockPaymentProvider(apiPublicBase(env), env.MOCK_PAYMENT_SECRET ?? 'mock-secret-local-only');
}

export function paymobForClinic(
  c: { organizationId: string; publicKey: string; secretKey: string; hmacSecret: string; integrationIds: Array<number | string> },
  env = process.env,
): PaymentProvider {
  return new PaymobPaymentProvider({
    baseUrl: env.PAYMOB_BASE_URL ?? 'https://accept.paymob.com',
    secretKey: c.secretKey,
    publicKey: c.publicKey,
    integrationIds: c.integrationIds,
    hmacSecret: c.hmacSecret,
    notificationUrl: `${apiPublicBase(env)}/payments/webhook/paymob/${c.organizationId}`,
    redirectionUrl: env.PAYMENT_RETURN_URL,
  });
}

/** The platform owner's own Paymob account, from the environment. Used only for clinics an administrator switched to PLATFORM. */
export function paymobForPlatform(env = process.env): PaymentProvider | null {
  const secretKey = env.PAYMOB_SECRET_KEY,
    publicKey = env.PAYMOB_PUBLIC_KEY,
    hmacSecret = env.PAYMOB_HMAC_SECRET;
  const ids = (env.PAYMOB_INTEGRATION_IDS ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  if (!secretKey || !publicKey || !hmacSecret || !ids.length) return null;
  return new PaymobPaymentProvider({
    baseUrl: env.PAYMOB_BASE_URL ?? 'https://accept.paymob.com',
    secretKey,
    publicKey,
    integrationIds: ids,
    hmacSecret,
    notificationUrl: `${apiPublicBase(env)}/payments/webhook/paymob-platform`,
    redirectionUrl: env.PAYMENT_RETURN_URL,
  });
}
