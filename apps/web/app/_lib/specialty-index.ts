/**
 * How the speciality index is arranged.
 *
 * The index holds two different kinds of thing: a speciality («أسنان», «باطنة») and a kind of place («صيدليات»,
 * «معامل التحاليل»). A visitor arrives with one of them in mind, so the index gives the specialities three human
 * groups a person can scan in a glance, and files the kinds of place under their own heading rather than mixing them in.
 *
 * Two rules keep the index honest as the data changes:
 * - the group order and the heading names are fixed, so the index does not shuffle under the reader's eye as places
 *   are added; inside a group the busiest comes first, because that is the one most thumbs are reaching for.
 * - a speciality the owner adds in the admin panel later is never dropped: whatever the groups above do not name lands
 *   in a last block, so the index always links every speciality the directory holds.
 */
export type SpecialtyItem = { key: string; nameAr: string; count: number };

/** One heading of the index and the specialities under it. */
export type IndexBlock = { title: string; items: SpecialtyItem[] };

/** The kinds of place: somewhere to go, not a speciality, so they are filed apart from the specialities. */
const PLACE_TYPES = ['labs', 'radiology', 'pharmacy', 'hospital', 'optics', 'supplies', 'homecare'];

/** The specialities, in the three groups a family in Mutubas actually looks for. */
const SPECIALITY_GROUPS: { title: string; keys: string[] }[] = [
  { title: 'أسنان وعظام وجراحة', keys: ['dental', 'ortho', 'rheuma', 'surgery', 'vascular', 'neurosurgery', 'plastic', 'sports'] },
  {
    title: 'باطنة وأطفال',
    keys: [
      'family',
      'children',
      'internal',
      'internal-gastro',
      'cardio',
      'neuro',
      'psych',
      'derma',
      'obgyn',
      'urology',
      'chest',
      'endocrine',
      'nephro',
      'blood',
      'oncology',
      'geriatrics',
    ],
  },
  { title: 'أنف وأذن وتخاطب وتأهيل', keys: ['ent', 'eyes', 'speech', 'audiology', 'physio', 'nutrition'] },
];

/** The block a speciality the groups do not name lands in, so a new speciality is never invisible. */
export const OTHER_BLOCK_TITLE = 'تخصصات أخرى';

/**
 * The index, block by block. Empty blocks are dropped: a heading with nothing under it is a promise the directory
 * cannot keep. Within a block the busiest speciality comes first, ties keeping the order the API sent.
 */
export function indexBlocks(items: SpecialtyItem[]): IndexBlock[] {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const taken = new Set<string>();
  const take = (keys: string[]): SpecialtyItem[] =>
    keys.flatMap((key) => {
      const item = byKey.get(key);
      if (!item) return [];
      taken.add(key);
      return [item];
    });
  const busiestFirst = (list: SpecialtyItem[]) => [...list].sort((a, b) => b.count - a.count);

  const blocks: IndexBlock[] = SPECIALITY_GROUPS.map((group) => ({ title: group.title, items: busiestFirst(take(group.keys)) })).filter(
    (block) => block.items.length > 0,
  );
  const placeTypes = busiestFirst(take(PLACE_TYPES));
  if (placeTypes.length) blocks.push({ title: 'أنواع الأماكن', items: placeTypes });
  const rest = items.filter((item) => !taken.has(item.key));
  if (rest.length) blocks.push({ title: OTHER_BLOCK_TITLE, items: busiestFirst(rest) });
  return blocks;
}
