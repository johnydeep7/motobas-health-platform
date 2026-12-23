// Idempotent import of public-source directory data. Everything lands UNVERIFIED.
// Re-running refreshes source data of UNVERIFIED rows only. It never changes a verification decision.
const KINDS = new Set(['HOSPITAL', 'CLINIC', 'DOCTOR', 'PHARMACY', 'FAMILY_HEALTH_UNIT', 'LAB', 'RADIOLOGY', 'OPTICS', 'MEDICAL_SUPPLIES']);
const host = (u) => new URL(u).hostname.replace(/^www\./, '');

/** The same specialty or village written two ways by different sources. One canonical label keeps the public
 *  filter from splitting into near-duplicates. Only labels are normalized here; names, phones and addresses
 *  are always stored exactly as the source gave them. */
const SPECIALTY_VARIANTS = { 'أطفال وحديثي ولادة': 'أطفال وحديثي الولادة' };
const VILLAGE_VARIANTS = { أبيانه: 'إبيانة' };

/** Pure and idempotent: canonicalLabels(canonicalLabels(x)) === canonicalLabels(x). */
export function canonicalLabels(e) {
  return {
    specialtyAr: SPECIALTY_VARIANTS[e.specialtyAr] ?? e.specialtyAr,
    villageNameAr: VILLAGE_VARIANTS[e.villageNameAr] ?? e.villageNameAr,
  };
}

/** Per-field status. CORROBORATED only when two different publishers give the same value (the evidence list names them).
 *  CONFLICT when sources disagree, MISSING when nothing is stored. Listing sites can copy each other, so this is a screen, not proof. */
export function computeFieldStatus(e) {
  const conflicted = new Set((e.conflicts ?? []).map((c) => c.field));
  const ev = e.fieldEvidence ?? {};
  const one = (field) => {
    if (e[field] == null || e[field] === '') return conflicted.has(field) ? 'CONFLICT' : 'MISSING';
    if (conflicted.has(field)) return 'CONFLICT';
    return new Set((ev[field] ?? []).map(host)).size >= 2 ? 'CORROBORATED' : 'SINGLE';
  };
  const existence = conflicted.has('village')
    ? 'CONFLICT'
    : new Set(e.sources.map((s) => host(s.url))).size >= 2
      ? 'CORROBORATED'
      : 'SINGLE';
  return { existence, addressText: one('addressText'), phone: one('phone') };
}

export function validateEntries(entries) {
  const seen = new Set();
  for (const e of entries) {
    if (!e.key || seen.has(e.key)) throw new Error(`duplicate or missing key: ${e.key}`);
    seen.add(e.key);
    if (!KINDS.has(e.kind)) throw new Error(`bad kind for ${e.key}`);
    if (!e.nameAr || !e.specialtyAr || !e.villageNameAr) throw new Error(`missing name/specialty/village for ${e.key}`);
    if (!Array.isArray(e.sources) || e.sources.length === 0 || e.sources.some((s) => !/^https?:\/\//.test(s.url))) {
      throw new Error(`entry ${e.key} needs at least one source URL`);
    }
    const urls = new Set(e.sources.map((s) => s.url));
    for (const f of ['addressText', 'phone'])
      for (const u of e.fieldEvidence?.[f] ?? []) {
        if (!urls.has(u)) throw new Error(`entry ${e.key}: evidence for ${f} is not among its sources`);
      }
    if (e.fieldEvidence?.phone?.length && !e.phone) throw new Error(`entry ${e.key}: phone evidence without a phone`);
    if ('verificationStatus' in e) throw new Error(`entry ${e.key} must not set verificationStatus`);
  }
}

export async function importDirectory(prisma, data) {
  validateEntries(data.entries);
  let created = 0,
    updated = 0,
    skippedDecided = 0;
  for (const e of data.entries) {
    const labels = canonicalLabels(e);
    const fields = {
      kind: e.kind,
      nameAr: e.nameAr,
      specialtyAr: labels.specialtyAr,
      villageNameAr: labels.villageNameAr,
      addressText: e.addressText ?? null,
      phone: e.phone ?? null,
      notes: e.notes ?? null,
      sources: e.sources.map((s) => ({ ...s, retrievedAt: data.retrievedAt })),
      fieldStatus: computeFieldStatus(e),
      conflicts: e.conflicts ?? [],
    };
    const existing = await prisma.directoryListing.findUnique({ where: { key: e.key }, select: { id: true, verificationStatus: true } });
    if (!existing) {
      await prisma.directoryListing.create({ data: { key: e.key, ...fields } });
      created++;
    } else if (existing.verificationStatus === 'UNVERIFIED') {
      await prisma.directoryListing.update({ where: { key: e.key }, data: fields });
      updated++;
    } else skippedDecided++;
  }
  return { created, updated, skippedDecided, total: data.entries.length };
}
