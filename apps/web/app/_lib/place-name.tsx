import type { ReactNode } from 'react';

/**
 * One place for a place name, because the same name is drawn in search results, the directory cards, the place page,
 * the clinic page, the booking summary and the admin lists, and fixing it surface by surface means the next surface
 * comes back broken.
 *
 * A name like «عيادة درغام لطب الأسنان (Dorgham dental clinic)» ends in a Latin parenthetical. In a right-to-left
 * heading the closing parenthesis flips to the far side and lands alone on the next line, so every parenthetical run is
 * isolated as its own left-to-right run and stays with the words it belongs to.
 */
export function placeNameParts(text: string): ReactNode[] {
  return text.split(/(\([^)]*\))/g).map((part, i) =>
    /^\([^)]*\)$/.test(part) ? (
      <bdi key={i} dir="ltr">
        {part}
      </bdi>
    ) : (
      part
    ),
  );
}

/** Draw a place name with its parentheticals isolated. Use this instead of printing the raw string. */
export function PlaceName({ name }: { name: string }) {
  return <>{placeNameParts(name)}</>;
}
