/**
 * A guard against a database key standing in for a name a patient reads.
 *
 * «تخصص am7b78d7aa» is what a section looks like when a key or a generated id was saved where its Arabic name belongs.
 * Nothing in the product should print one, and the surest place to stop it is where the name is written: a label with
 * no Arabic letters, no spaces and a digit or a dash in it is a key, not a name, and it is refused with a sentence the
 * admin can act on.
 *
 * It only rejects what is clearly a key: one word, Latin or digits, at least six characters, and carrying a digit or a
 * dash. A real Latin name such as "Dental" or "ICU" is left alone, because refusing a legitimate name is worse than
 * letting an odd one through.
 */
export function looksLikeCode(value: string | null | undefined): boolean {
  const text = (value ?? '').trim();
  if (!text) return false;
  if (/[\u0600-\u06FF]/.test(text)) return false;
  if (/\s/.test(text)) return false;
  if (text.length < 6) return false;
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(text)) return false;
  return /[0-9_-]/.test(text);
}
