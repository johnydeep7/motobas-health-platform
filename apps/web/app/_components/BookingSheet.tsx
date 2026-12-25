'use client';

import { useEffect, useRef } from 'react';
import { PlaceName } from '../_lib/place-name';
import { currencyAr } from '../_lib/labels';

/**
 * The small sheet a patient reads before a booking starts: the place, the service, the day and the time, and the price
 * when the clinic has verified one. It confirms nothing by itself — «كمّل الحجز» carries the patient to the booking page
 * with that exact time already chosen, where the name and the phone are asked and the booking is actually made.
 *
 * Nothing here is invented. A time with no service name shows no service line, and a service with no verified price
 * shows no price line at all: an unverified price is a number nobody promised.
 */
export type BookingSheetSlot = {
  id: string;
  startsAt: string;
  serviceId: string;
  serviceNameAr?: string | null;
  price?: number | null;
  currency?: string | null;
};

/** The booking page, opened on that exact time: the slot's own id, the service, and the day it falls on. */
export function bookingHref(slot: BookingSheetSlot, mode: 'DIRECT' | 'REQUEST', day: string): string {
  const params = new URLSearchParams();
  params.set('service', slot.serviceId);
  params.set('mode', mode);
  params.set('slot', slot.id);
  params.set('at', slot.startsAt);
  if (day) params.set('date', day);
  return `/book?${params.toString()}`;
}

/** «١٠٠ جنيه», or nothing at all when no verified price was published. */
export function priceLabel(price: number | null | undefined, currency?: string | null): string | null {
  if (price === null || price === undefined || !Number.isFinite(price)) return null;
  const amount = price.toLocaleString('ar-EG', { maximumFractionDigits: 2 });
  const unit = currencyAr(currency);
  return `${amount} ${unit}`;
}

export default function BookingSheet({
  placeNameAr,
  villageNameAr,
  slot,
  whenLabel,
  mode,
  day,
  onClose,
}: {
  placeNameAr: string;
  villageNameAr: string;
  slot: BookingSheetSlot;
  /** «اليوم ٤:٣٠ م», in Cairo's clock. */
  whenLabel: string;
  mode: 'DIRECT' | 'REQUEST';
  /** The day the sheet was opened for, kept in the booking link so the page lands on the same day. */
  day: string;
  onClose: () => void;
}) {
  const confirm = useRef<HTMLAnchorElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  // Focus moves to the button that moves the booking on, so a keyboard or a screen reader is where the sheet is, and
  // Escape closes it.
  useEffect(() => {
    confirm.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const price = priceLabel(slot.price, slot.currency);
  const href = bookingHref(slot, mode, day);

  return (
    <div className="sheet-backdrop" data-booking-sheet>
      {/* The dimmed area behind the sheet is a real button, so a tap outside it closes the sheet for a mouse, a finger
        and a screen reader alike — a click handler on a plain div is invisible to two of the three. */}
      <button type="button" className="sheet-backdrop-close" aria-label="إغلاق" onClick={onClose} />
      {/* A native <dialog>, open: the browser already knows it is a dialog, so nothing has to be bolted onto a div to
        say so, and focus goes to the button that moves the booking on. */}
      <dialog open className="sheet" aria-labelledby="sheet-title" ref={sheet}>
        <div className="sheet-head">
          <h2 id="sheet-title">
            <PlaceName name={placeNameAr} />
          </h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="إغلاق">
            ×
          </button>
        </div>
        <p className="sheet-where">{villageNameAr}</p>
        <dl className="sheet-facts">
          {slot.serviceNameAr && (
            <>
              <dt>الخدمة</dt>
              <dd>{slot.serviceNameAr}</dd>
            </>
          )}
          <dt>الميعاد</dt>
          <dd>{whenLabel}</dd>
          {price && (
            <>
              <dt>السعر</dt>
              <dd data-sheet-price>{price}</dd>
            </>
          )}
        </dl>
        <p className="sheet-note">
          {mode === 'REQUEST'
            ? 'الطلب بيتبعت للعيادة وهي تأكد الساعة معاك. الخطوة الجاية اسمك وتليفونك.'
            : 'الخطوة الجاية اسمك وتليفونك، والميعاد بيتحجزلك على طول.'}
        </p>
        <div className="sheet-actions">
          <a className="btn btn-brand" href={href} data-sheet-confirm ref={confirm}>
            كمّل الحجز
          </a>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            رجوع
          </button>
        </div>
      </dialog>
    </div>
  );
}
