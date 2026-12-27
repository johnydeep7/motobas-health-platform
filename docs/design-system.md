# The design system

One page. Everything a page needs to look like the product, and nothing it may invent.
Files: `apps/web/app/tokens.css` (the values), `apps/web/app/components.css` (the components and every state).

## Type

Six steps. Each is a fixed size with a fixed line height. No clamp anywhere: a phone must not scale text with the viewport.

| Step | Token | Size / line height | Weight | Used for |
| --- | --- | --- | --- | --- |
| display | `--fs-display` / `--lh-display` | 30 / 38 on a phone, 36 / 44 at 900px and up | 800 | The page's own headline. Once per page, never for anything else. Class: `.page-title`. |
| h1 | `--fs-h1` / `--lh-h1` | 26 / 32 | 800 | The page title on a phone, and any single-screen title. |
| h2 | `--fs-h2` / `--lh-h2` | 21 / 28 | 700 | Section heads inside a page. |
| h3 | `--fs-h3` / `--lh-h3` | 19 / 26 | 700 | Card titles, list item names. |
| body | `--fs-body` / `--lh-body-17` | 17 / 26 | 400 | All running text, field values, buttons. |
| small | `--fs-small` / `--lh-small` | 15 / 22 | 400 | Secondary lines, meta under a title, chip labels. |
| micro | `--fs-micro` / `--lh-micro` | 13 / 20 | 400, 700 for labels | Field labels, help and error text, counts, timestamps. |

Weights: `--fw-semi` 700, `--fw-bold` 800. Nothing else.
Nothing on any page may sit outside these steps. If a size is not in the table, it is a bug.

## Spacing

Eight values, nothing between them: `--sp-1` 4, `--sp-2` 8, `--sp-3` 12, `--sp-4` 16, `--sp-5` 24, `--sp-6` 32, `--sp-7` 48, `--sp-8` 64.

Vertical rhythm inside a card: 4 between a label and its control, 8 between rows, 12 between groups, 16 around a card's content, 24 between cards, 32 between sections, 48 between a section and the next page block, 64 above a page head on desktop.

## Shape

| Token | Value | Used for |
| --- | --- | --- |
| `--r-badge` | 8 | A small mark or count badge |
| `--r-field` | 12 | Inputs, selects, textareas |
| `--r-btn` | 12 | Buttons |
| `--r-card` | 16 | Cards, panels, sheets |
| `--r-pill` | 999 | Chips, tabs, status pills |

The field radius is its own token even though it equals the button radius today, so one can move without the other.

## Shadows

Three, and only three.

| Token | Used for |
| --- | --- |
| `--shadow-sm` | A raised control: a chip on hover, a sticky row |
| `--shadow-card` | A card. This is the card shadow. |
| `--shadow-float` | An overlay only: a sticky message bar, a menu, a dialog. Never a card. |

## Colour

Roles, not hexes: `--c-brand-900` (headings), `--c-brand-700` (primary, links), `--c-brand-600` (hover), `--c-brand-50` (soft fill), `--c-accent` + `--c-accent-ink` (the one primary action, amber, never white on amber), `--c-ink` (text), `--c-muted` (secondary text), `--c-line` / `--c-line-strong` (dividers, field borders), `--c-surface` / `--c-surface-2` / `--c-page` (card, inset, page), `--c-danger` / `--c-danger-soft`, `--c-success` / `--c-success-soft`, `--c-warn` / `--c-warn-soft`.
Contrast is measured in `tokens.css`; white on amber fails and is never used.

## Buttons

`.btn` with one size and one kind class. Sizes: `.btn-sm` 36, default 48 (the tap minimum), `.btn-lg` 56.
Kinds: `.btn-accent` (amber, the single primary action on a screen), `.btn-brand` (teal fill, a secondary action that still carries weight), `.btn-ghost` (outline, the default for anything that is not primary), `.btn-danger` (destructive only: delete, cancel, remove).
Every state is drawn in `components.css`: hover, pressed, focus, disabled, and loading (`aria-busy="true"` shows a spinner and keeps the button's width).

## Card, chip row, field

`.card` is the one card: surface, 1px line, 16 radius, card shadow, 16 padding.
`.chips` holds `.chip`s. A chip is a filter or a choice, never a submit. Selected is `.on`, `aria-checked="true"` or `aria-pressed="true"`, and it is the only filled chip in its row.
`.field` wraps label, control, help and error: `.field-label`, then the `input`/`select`/`textarea`, then `.field-help`, then `.field-error`. Add `.is-error` to the wrapper; the help stays visible under the error.

## Focus and numbers

Focus is part of the system on every device, phone included: `outline: 2px solid var(--ring-color)` with `2px` offset plus a `3px` halo at 25%. It is the only place a colour outside the palette may appear, and it is never removed.
Numbers use `.tnum` (tabular figures) so counts, prices and times do not shift. Arabic-Indic digits everywhere the copy is Arabic.

### A figure that stands alone

Arabic-Indic «٠» is a dot and «٥» is a circle. Inside a sentence that is fine: «خمس حجوزات» reads as five. On its own, in a big tile or a report figure, a dot reads as an empty placeholder and a circle reads as a zero — a five star average came back from a walkthrough as "the average shows 0". So a figure that stands alone follows three rules:

- **Zero is said in words.** «مفيش» where the figure counts something that could have happened (`arabicFigure`), «صفر» where it measures something. A bare «٠» is never a figure.
- **A rating average is said in words** for a whole or a half (`ratingWords`: «خمسة»، «أربعة ونصف»), and in digits only when it is neither, beside its stars and its scale.
- **Everything else stays Arabic-Indic.** A count of two digits or more is unambiguous; the site does not switch to Latin digits.

Digits inside a sentence are not a figure: they keep Arabic-Indic and their words around them.

## Rules for a page

1. Read tokens. Never write a hex, a px font size, a radius or a shadow.
2. Use `.btn`, `.card`, `.chip`, `.field`. Do not draw a control that looks like one of these.
3. Every control does something. If it looks like a control and has no job, it is removed, not left.
4. The home page keeps its own classes until its owner converts it to these tokens.

## The door

Every login and signup screen is one shape, so a member of staff who signs in on the site and on the app reads one
design and not two. Files: `apps/web/app/_components/LoginHero.tsx`, `LoginForm.tsx`, `field-icons.tsx`, the `.login-*`
block at the end of `components.css`, and `apps/mobile/src/login.tsx`.

- **Head.** `.login-hero` is the brand gradient (`--c-grad`), the mark and the tagline, then the screen's own `h1`. It is
  the only place the gradient carries a form.
- **Wave.** `.login-wave` is one SVG path filled with `--c-surface`, so the band and the card read as one panel and the
  edge between them is a soft curve at 320 and at 1280. No picture, nothing to fetch.
- **Fields.** `.login-mark` sits at the leading edge at 18px in `--c-muted`; a password also carries `.login-reveal`, a
  48px control whose accessible name is «إظهار»/«إخفاء» and whose state is `aria-pressed`.
- **Refusals.** `.field-error` under the field it is about, with `aria-invalid` and `aria-describedby` on the input.
  Never at the foot of the card.
- **Submit.** `.btn .btn-accent .btn-block` with `aria-busy="true"` while it works: disabled, and the system's spinner in
  place of the label.
- **«نسيت كلمة المرور؟»** is a `<details>` disclosure, never a button that pretends to send a mail. The platform has no
  password mail, so the line says who really resets that door's passwords: `STAFF_RECOVERY` (the place's manager, then
  the platform), `ADMIN_RECOVERY` (the platform's server), or `PLATFORM_RECOVERY` as the default.
- **Motion.** One 180ms rise on the card and a 150ms turn on the disclosure's chevron. Both are removed under
  `prefers-reduced-motion`, and nothing loops.
