import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { cairoDayKey } from '../directory/directory.constants';
import { sqlTable } from '../common/db-schema';
import { liveHold } from '../common/slot-holds';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

/** One offer as it was just written: the row's id, whose turn it is, and the secret their link carries. */
export type CreatedOffer = { offerId: string; entryId: string; token: string; expiresAt: Date };

/** A patient's own secret, long enough to be unguessable and short enough to sit in a link. */
const newToken = () => randomBytes(24).toString('base64url');

/**
 * «العرض»: a time that just came free, offered to the first few people waiting for that day, in the same transaction
 * that freed it.
 *
 * The time is kept by one `SlotHold` for the whole window, and the offers are rows beside it. Two rules keep it honest:
 * the hold is written first, so a slot another hold is already keeping produces no offer at all (one live hold per slot
 * is a unique index), and each entry is moved out of WAITING with a conditional update, so two cancellations running at
 * the same moment can never offer the same time to the same person twice.
 *
 * Returns the offers with their plaintext secrets, because the caller is the only place they ever exist: the table keeps
 * a hash, and the push carries the link.
 */
export async function createOffersForFreedSlot(
  tx: Prisma.TransactionClient,
  input: {
    slotId: string;
    branchServiceId: string;
    doctorId: string | null;
    startsAt: Date;
    notifyCount: number;
    holdMinutes: number;
    now?: Date;
  },
): Promise<{ offers: CreatedOffer[]; heldUntil: Date } | null> {
  const now = input.now ?? new Date();
  const dayKey = cairoDayKey(input.startsAt);
  // «أي دكتور» matches any doctor; a patient who named one hears only about a time with that doctor.
  const doctorScope: Prisma.SlotWaitlistEntryWhereInput[] = input.doctorId
    ? [{ doctorId: null }, { doctorId: input.doctorId }]
    : [{ doctorId: null }];
  const want = Math.max(input.notifyCount, 1);
  const candidates = await tx.slotWaitlistEntry.findMany({
    where: { branchServiceId: input.branchServiceId, dayKey, status: 'WAITING', OR: doctorScope },
    orderBy: { createdAt: 'asc' },
    // A little past the number wanted, because the same patient can stand in this line twice (two links, two days of
    // trying) and the second entry must not cost the line a place.
    take: want * 5,
    select: { id: true, patientPhone: true },
  });
  // One patient, one offer for one time: the same phone standing in the line twice hears about a freed time once, on the
  // earlier of its two entries. Anything else would put two links for one seat in the same pocket.
  const phones = new Set<string>();
  const line = candidates
    .filter((candidate) => (phones.has(candidate.patientPhone) ? false : (phones.add(candidate.patientPhone), true)))
    .slice(0, want);
  if (!line.length) return null;

  const heldUntil = new Date(now.getTime() + input.holdMinutes * 60_000);
  const hold = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    INSERT INTO ${Prisma.raw(sqlTable('slot_holds'))} (id, slot_id, booking_id, waitlist_entry_id, expires_at)
    VALUES (${randomUUID()}::uuid, ${input.slotId}::uuid, NULL, NULL, ${heldUntil})
    ON CONFLICT DO NOTHING
    RETURNING id`);
  if (hold.length !== 1) return null;

  const offers: CreatedOffer[] = [];
  for (const candidate of line) {
    const moved = await tx.slotWaitlistEntry.updateMany({
      where: { id: candidate.id, status: 'WAITING' },
      data: { status: 'OFFERED', offeredAt: now },
    });
    if (moved.count !== 1) continue;
    const token = newToken();
    const offer = await tx.waitlistOffer.create({
      data: { entryId: candidate.id, slotId: input.slotId, tokenHash: hash(token), expiresAt: heldUntil },
      select: { id: true },
    });
    offers.push({ offerId: offer.id, entryId: candidate.id, token, expiresAt: heldUntil });
  }
  if (!offers.length) {
    // Nobody was actually in line by the time we wrote (a concurrent cancellation took them): give the hold back.
    await tx.slotHold.updateMany({ where: { id: hold[0].id, releasedAt: null }, data: { releasedAt: now, releaseReason: 'REPLACED' } });
    return null;
  }
  await tx.auditLog.create({
    data: {
      action: 'WAITLIST_OFFER_SENT',
      entityType: 'SLOT',
      entityId: input.slotId,
      actorType: 'SYSTEM',
      metadata: { offers: offers.length, heldUntil: heldUntil.toISOString(), dayKey },
    },
  });
  return { offers, heldUntil };
}

/**
 * The same offer for a time that is still free, read from the slot itself: used by the sweep when a window ran out and
 * the next person in line should hear about the time before it goes back to everyone.
 *
 * Everything that could have changed since the offers expired is checked here and not by the caller: the slot still has
 * a seat, no live hold is keeping it, and somebody is still waiting for that day.
 */
export async function offerNextForSlot(
  tx: Prisma.TransactionClient,
  input: { slotId: string; notifyCount: number; holdMinutes: number; now?: Date },
): Promise<{ offers: CreatedOffer[]; heldUntil: Date } | null> {
  const now = input.now ?? new Date();
  const slot = await tx.availabilitySlot.findUnique({
    where: { id: input.slotId },
    select: {
      id: true,
      branchServiceId: true,
      doctorId: true,
      startsAt: true,
      capacity: true,
      bookedCount: true,
      status: true,
      holds: { where: liveHold(now), select: { id: true } },
    },
  });
  if (!slot || slot.status !== 'OPEN') return null;
  if (slot.bookedCount >= slot.capacity) return null;
  if (slot.holds.length) return null;
  return createOffersForFreedSlot(tx, {
    slotId: slot.id,
    branchServiceId: slot.branchServiceId,
    doctorId: slot.doctorId,
    startsAt: slot.startsAt,
    notifyCount: input.notifyCount,
    holdMinutes: input.holdMinutes,
    now,
  });
}
