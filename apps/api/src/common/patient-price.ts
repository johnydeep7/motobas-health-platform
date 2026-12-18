import type { Prisma } from '../generated/prisma/client';

/**
 * One rule, in one place: a price reaches a patient only after the clinic confirmed it.
 *
 * The same condition used to be written four times — the booking response, the home page's slot card, the
 * online-payment switch and the directory's service reads — and four copies of one rule is how the same 100 EGP came
 * to be printed as a number on the place page and as "not confirmed" on the clinic page. Everything that shows a
 * price to a patient, or acts on one, asks this file instead of re-deriving the answer.
 */
export type PriceSource = {
  price: Prisma.Decimal | number | string | null;
  /** When the clinic last confirmed this price. Null means the number is not a promise yet. */
  priceVerifiedAt: Date | null | undefined;
};

/**
 * The number a patient may read, or null when the clinic has not confirmed it. A number the clinic typed but never
 * verified is not a price yet, so no page hands it out.
 */
export function priceForPatient(source: PriceSource): number | null {
  if (source.price === null || source.price === undefined || !source.priceVerifiedAt) return null;
  const value = Number(source.price);
  return Number.isFinite(value) ? value : null;
}

/** True when the clinic set a price and nobody confirmed it: the page says so instead of printing a number. */
export function priceIsUnverified(source: PriceSource): boolean {
  return source.price !== null && source.price !== undefined && !source.priceVerifiedAt;
}

/**
 * True when a price is confirmed and worth charging: the condition online payment needs before it can be switched on
 * for a service. A confirmed price of zero is not a payable one.
 */
export function priceIsPayable(source: PriceSource): boolean {
  const value = priceForPatient(source);
  return value !== null && value > 0;
}
