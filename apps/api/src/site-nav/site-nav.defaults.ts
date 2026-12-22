/**
 * The header's links, in the order the owner set them.
 *
 * Four, and the order is his: «اعرف دورك» first, because the queue is what a patient comes back for; then «سجل منشاتك»
 * for a clinic that is not on the site yet; then the staff door, which the person who works here opens every morning;
 * then «تواصل», which opens the ways to reach him.
 *
 * The label, the order and whether an item shows are his to change in the panel. The destination of each item is a page
 * on this site and stays in the code: a nav item that could point anywhere is a broken link waiting for a typo.
 *
 * The defaults below are what a fresh database and a rollback render, so the header is never empty.
 */
export const SITE_NAV_ID = 'nav';

/** The items the header can carry, and where each one goes. «تواصل» is the menu, not a page. */
export const NAV_TARGETS = {
  'know-your-turn': '/#know-your-turn',
  'register-clinic': '/register-clinic',
  staff: '/staff',
  'my-record': '/my-record',
  contact: '#contact',
} as const;

export type NavItemId = keyof typeof NAV_TARGETS;
export const NAV_ITEM_IDS = Object.keys(NAV_TARGETS) as NavItemId[];

/** What the panel reads and writes for one item: a word and whether it shows. */
export type NavItem = { id: NavItemId; label: string; enabled: boolean };

/** The order he asked for on 20 December, and the wording he used. «ملفي» is added off: it shows when he turns it on. */
export const DEFAULT_NAV: NavItem[] = [
  { id: 'know-your-turn', label: 'اعرف دورك', enabled: true },
  { id: 'register-clinic', label: 'سجل منشاتك', enabled: true },
  { id: 'staff', label: 'دخول الموظفين', enabled: true },
  { id: 'my-record', label: 'ملفي', enabled: false },
  { id: 'contact', label: 'تواصل', enabled: true },
];

/** What the panel calls each item when it lists it, so a row is recognisable without reading its label. */
export const NAV_ITEM_LABELS: Record<NavItemId, string> = {
  'know-your-turn': 'معرفة الدور',
  'register-clinic': 'تسجيل منشأة',
  staff: 'دخول الموظفين',
  'my-record': 'ملف المريض',
  contact: 'التواصل',
};

export const isNavItemId = (value: unknown): value is NavItemId =>
  typeof value === 'string' && (NAV_ITEM_IDS as string[]).includes(value);
