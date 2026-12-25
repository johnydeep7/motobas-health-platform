/**
 * The field marks the login and signup screens share: a person for the name you sign in with, a keyhole for the
 * password, a shield for the second factor, and the eye the reveal control turns over. Inline SVG at the field's own
 * 18px, in currentColor, so they take the muted colour of a placeholder and add nothing to fetch.
 */
/* ---------------------------------------------------------------------------
   The field marks. Drawn here, at the field's own 18px, in the muted colour of
   a placeholder: a person for the name you sign in with, a keyhole for the
   password, a shield for the second factor. Inline SVG, so nothing is fetched
   and nothing is added to the bundle but these three paths.
   --------------------------------------------------------------------------- */
const markProps = { width: 18, height: 18, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: 'false' } as const;

export function IdMark() {
  return (
    <svg {...markProps}>
      <circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.8 20c.6-3.7 3.6-6 7.2-6s6.6 2.3 7.2 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function LockMark() {
  return (
    <svg {...markProps}>
      <rect x="4.8" y="10.4" width="14.4" height="9.4" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.4 10.4V8.2a3.6 3.6 0 0 1 7.2 0v2.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="15" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function ShieldMark() {
  return (
    <svg {...markProps}>
      <path
        d="M12 3.6 5.4 6v5.6c0 4 2.8 7.2 6.6 8.8 3.8-1.6 6.6-4.8 6.6-8.8V6L12 3.6Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="m9.2 12.1 2 2 3.6-3.9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function EyeMark({ off = false }: { off?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M2.6 12S6 6.4 12 6.4 21.4 12 21.4 12 18 17.6 12 17.6 2.6 12 2.6 12Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.7" />
      {off && <path d="M4.2 20.2 19.8 3.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />}
    </svg>
  );
}
