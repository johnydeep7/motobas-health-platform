// Thin client for the Motobas API (docs/MOBILE-CLIENT.md). Set EXPO_PUBLIC_API_BASE_URL for your server.
/**
 * Where the API lives. A release build must carry EXPO_PUBLIC_API_BASE_URL: eas.json sets it for every profile and
 * scripts/check-api-url.mjs fails the EAS build when it is missing, so a shipped app can never point at a dead host.
 * Only a development run falls back to the local server, and when a release build has nothing at all the app says so
 * on screen instead of looking broken.
 */
const CONFIGURED_BASE = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
const LOCAL_DEV_BASE = 'http://localhost:4000/api/v1';
/** True when this build has no usable API address: App.tsx shows that plainly rather than an empty directory. */
export const API_MISCONFIGURED = !CONFIGURED_BASE && !__DEV__;
export const API_BASE = CONFIGURED_BASE || LOCAL_DEV_BASE;

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; data: { message?: string | string[] } };

/** A request never hangs forever: after this many milliseconds it is aborted and the screen can offer a retry. */
const DEFAULT_TIMEOUT_MS = 20000;
/** The first call after the server has been idle can take a minute (free hosting sleeps); the first load waits longer. */
export const COLD_START_TIMEOUT_MS = 95000;

async function call<T>(
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...init.headers },
      body: init.body ? JSON.stringify(init.body) : init.method === 'POST' ? '{}' : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, status: res.status, data: data as T } : { ok: false, status: res.status, data };
  } catch {
    // status 0 with message 'timeout' means we gave up waiting; 'network' means the phone had no connection.
    return { ok: false, status: 0, data: { message: controller.signal.aborted ? 'timeout' : 'network' } };
  } finally {
    clearTimeout(timer);
  }
}

/** True when a call failed because it took too long (usually the server waking up), not because of the phone's network. */
export const isTimeout = (r: ApiResult<unknown>) => !r.ok && r.status === 0 && (r.data as { message?: string }).message === 'timeout';

/** Wakes the API in the background while the person is still reading the first screen. */
export const warmup = () => call<{ status?: string }>('/health', { timeoutMs: COLD_START_TIMEOUT_MS });

export type Service = {
  id: string;
  bookingMode: 'DIRECT' | 'REQUEST' | 'CONTACT_ONLY';
  medicalService: { nameAr: string; category: string };
  branch: {
    id: string;
    name: string;
    phone: string | null;
    organizationId?: string;
    village: { nameAr: string };
    organization: { name: string };
  };
  doctor: { fullName: string } | null;
  nextSlotAt?: string | null;
  onlinePaymentAvailable?: boolean;
  price?: string | number | null;
  /** What the API says a patient can do with it today: a slot, a request, or a phone call. */
  bookingState?: string;
  /** A paid or featured placement, when the API marks one: the row then carries «مميز», the same word the site uses. */
  featured?: boolean;
};
export type Slot = { id: string; startsAt: string; endsAt: string; remainingCapacity: number };
export type Created = {
  id: string;
  publicReference: string;
  status: string;
  mode: string;
  manageToken?: string;
  replayed: boolean;
  payment?: { checkoutUrl: string; amountCents: number; expiresAt: string };
};
export type Managed = {
  publicReference: string;
  status: string;
  mode: string;
  confirmedStartAt: string | null;
  preferredStartAt: string | null;
  cancellationReason: string | null;
};

export type Village = { id: string; nameAr: string; districtNameAr: string; serviceCount: number };
export const searchServices = (q: string, villageId?: string, timeoutMs?: number) =>
  call<{ items: Service[] }>(`/directory/services?q=${encodeURIComponent(q)}${villageId ? `&villageId=${villageId}` : ''}`, { timeoutMs });
export type ListingHours = {
  note: string | null;
  checkedAt: string | null;
  days: Array<{ weekday: number; closed: boolean; windows: Array<{ opensAt: string; closesAt: string; endsNextDay?: boolean }> }>;
};
export type Listing = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone: string | null;
  verification: 'VERIFIED' | 'UNVERIFIED';
  /** A paid or featured placement, as the API decides it. The app labels it «مميز» and never reorders a list itself. */
  featured?: boolean;
  /** The API's own flag on a place it could not file under a speciality yet; it arrives in `unsorted`. */
  needsSpecialty?: boolean;
  hours?: ListingHours | null;
};
export type Listings = {
  count: number;
  verified: number;
  unverified: number;
  bySpecialty: Record<string, Listing[]>;
  /** Places the API holds outside the specialities (no speciality set yet), each flagged `needsSpecialty`. */
  unsorted?: Listing[];
};
/** Every place in one list, sorted and unsorted alike: the total is `count`, and a place the API has not filed under a
 *  speciality yet is still a real place a person can find and open. */
export const allListings = (d: Listings | null | undefined): Listing[] => [
  ...Object.values(d?.bySpecialty ?? {}).flat(),
  ...(d?.unsorted ?? []),
];
/** Browse-only directory of medical places (not bookable services). Unconfirmed places carry verification UNVERIFIED. */
export const getListings = (timeoutMs?: number) => call<Listings>('/directory/listings', { timeoutMs });
export const listVillages = () => call<{ items: Village[] }>('/directory/villages');

/**
 * Every sentence the owner can change, read once per app start. The API answers with the shipped sentence for every
 * key and the owner's text on top of it, so the app can show a complete screen even from a partial answer; a slow or
 * dead server is not worth waiting on, because the app already carries the same shipped sentences in code.
 */
export const getPublicTexts = () => call<{ texts: Record<string, string> }>('/public/texts', { timeoutMs: 8000 });
export type FacilityItem = {
  id: string;
  nameAr: string;
  description: string | null;
  categoryAr: string | null;
  price: number | null;
  currency: string;
  isAvailable: boolean;
};
export type FacilityOffer = { id: string; titleAr: string; details: string | null; startsOn: string | null; endsOn: string | null };
/** The place's own page content: catalogue, running offers, uploaded photos, and the hours its schedule adds up to. */
export type Facility = {
  shape: 'SERVICES' | 'TESTS' | 'PRODUCTS' | 'DEPARTMENTS';
  photos: Array<{ id: string; url: string }>;
  items: FacilityItem[];
  offers: FacilityOffer[];
  publishedHours: Array<{ weekday: number; opensAt: string; closesAt: string }>;
  hasPublishedSchedule: boolean;
};
export type Clinic = {
  id: string;
  name: string;
  addressLine: string;
  phone: string | null;
  directions: string | null;
  latitude: number | null;
  longitude: number | null;
  photoUrls: string[];
  village: { nameAr: string; district: { nameAr: string } };
  organization: { id: string; name: string; type: string; description: string | null; logoUrl: string | null; verifiedAt?: string | null };
  hours: Array<{ weekday: number; opensAt: string; closesAt: string }>;
  doctors: Array<{ id: string; fullName: string; professionalBio: string | null; specialties: string[] }>;
  services: Array<{
    id: string;
    bookingMode: string;
    durationMinutes: number | null;
    price: string | number | null;
    currency?: string | null;
    priceVerifiedAt?: string | null;
    nextSlotAt: string | null;
    onlinePaymentAvailable: boolean;
    bookingState?: string;
    medicalService: { nameAr: string; category: string; description: string | null };
    doctor: { id: string; fullName: string } | null;
  }>;
  facility?: Facility;
};
export const getClinic = (branchId: string) => call<Clinic>(`/directory/clinics/${branchId}`);
/** Everything the booking screen and the confirmation need about one service: who offers it, where, and what to do before the visit. */
export type ServiceDetail = {
  id: string;
  bookingMode: 'DIRECT' | 'REQUEST' | 'CONTACT_ONLY';
  durationMinutes: number | null;
  preparationInstructions: string | null;
  price: string | number | null;
  onlinePaymentAvailable: boolean;
  medicalService: { nameAr: string; category: string; description: string | null };
  branch: {
    id: string;
    name: string;
    addressLine: string;
    phone: string | null;
    village: { nameAr: string };
    organization: { name: string };
  };
  doctor: { fullName: string } | null;
};
export const getService = (serviceId: string) => call<ServiceDetail>(`/directory/services/${serviceId}`);
/** A directory place that is linked to an organisation: its bookable services and the open times in the next 14 days. */
export type ListingBooking = {
  linked: boolean;
  organization?: { id: string; name: string; verification: string };
  branches?: Array<{ id: string; name: string }>;
  services: Array<{
    id: string;
    name: string;
    doctor: string | null;
    branch: string;
    branchId?: string;
    bookingMode: string;
    price: number | null;
    currency: string;
    durationMinutes: number | null;
    bookingState?: string;
    slots: Array<{ id: string; startsAt: string; remaining: number }>;
  }>;
};
export const getListingBooking = (listingId: string) => call<ListingBooking>(`/directory/listings/${listingId}/booking`);
export const listSlots = (serviceId: string, date: string, timeoutMs?: number) =>
  call<{ items: Slot[] }>(`/directory/services/${serviceId}/slots?date=${date}`, { timeoutMs });
export const otpConfig = () => call<{ required: boolean }>('/bookings/otp/config');
// Privacy-safe usage counters: no patient data, just the event kind.
export const trackEvent = (event: {
  type: 'PAGE_VIEW' | 'PROVIDER_VIEW' | 'CONTACT_TAP' | 'ANNOUNCEMENT_VIEW' | 'ANNOUNCEMENT_DISMISS' | 'ANNOUNCEMENT_CLICK';
  contactKind?: 'CALL' | 'WHATSAPP' | 'DIRECTIONS';
  organizationId?: string;
  directoryListingId?: string;
  detail?: string;
}) =>
  call<{ recorded: number }>('/analytics/track', { body: { ...event, source: 'APP' } }).catch(() => ({
    ok: false as const,
    status: 0,
    data: {},
  }));

/**
 * The owner's announcements for the app. Same endpoint the site reads, with the app audience; the answer is empty when
 * nothing is live, which is the normal case and costs one small request.
 */
export type Announcement = {
  id: string;
  text: string;
  style: 'BAR' | 'MODAL';
  trigger: 'PAGE_LOAD' | 'AFTER_BOOKING';
  dismissible: boolean;
  button: { label: string; url: string } | null;
};
export const listAnnouncements = () => call<Announcement[]>('/announcements?audience=app', { timeoutMs: 15000 });
export const otpRequest = (phone: string) => call<{ sent: boolean }>('/bookings/otp/request', { body: { phone } });
export const otpVerify = (phone: string, code: string) =>
  call<{ verificationToken: string }>('/bookings/otp/verify', { body: { phone, code } });
/** The booking notice: the words the patient is asked to agree to, served by the API so the app and the stored record match. */
export type BookingNotice = {
  version: string;
  title: string;
  intro: string;
  points: string[];
  agreeLabel: string;
  privacyPath: string;
  privacyLabel: string;
};
export const bookingNotice = () => call<BookingNotice>('/bookings/consent');
/** The booking a public client sends says which client it is, so the clinic's reports can tell the app from the site. */
export const createBooking = (body: Record<string, unknown>, idempotencyKey: string) =>
  call<Created>('/bookings', { body, headers: { 'Idempotency-Key': idempotencyKey, 'X-Client-App': 'mobile' } });
export const lookupBooking = (publicReference: string, manageToken: string) =>
  call<Managed>('/bookings/manage/lookup', { body: { publicReference, manageToken } });
/**
 * «دورك دلوقتي»: where one booking stands in the clinic's live queue. Answered only while the clinic runs the queue;
 * `enabled: false` means this clinic does not, and the screen says nothing instead of showing an empty place.
 */
export type QueueTurn = {
  enabled: boolean;
  onBoard?: boolean;
  clinic?: { name: string; branch: string };
  status?: string;
  state?: 'WAITING' | 'NOW' | 'DONE' | 'NO_SHOW' | null;
  position?: number | null;
  ahead?: number | null;
  waiting?: number;
  updatedAt: string;
};
export const queueTurn = (publicReference: string, manageToken: string) =>
  call<QueueTurn>('/bookings/manage/queue', { body: { publicReference, manageToken } });
/**
 * «الروشتة الإلكترونية»: the doctor's prescription on one visit, read with the same management pair the booking card
 * already holds. `null` means this visit has no prescription (or the clinic has not opened the feature).
 */
export type PatientPrescription = {
  id: string;
  diagnosis: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  doctorName: string | null;
  placeName: string | null;
  items: { id: string; name: string; dose: string | null; duration: string | null; instructions: string | null; dispensed: boolean }[];
};
export const managedPrescription = (publicReference: string, manageToken: string) =>
  call<{ prescription: PatientPrescription | null }>('/bookings/manage/prescription', {
    body: { publicReference, manageToken },
  });
export const cancelBooking = (publicReference: string, manageToken: string) =>
  call<{ status: string }>('/bookings/manage/cancel', { body: { publicReference, manageToken } });
/**
 * Erase the patient's details from one booking, using the same management token as the lookup. The appointment and its
 * reference stay for the clinic; the name and the phone go. See docs/MOBILE-CLIENT.md.
 */
export const eraseBooking = (publicReference: string, manageToken: string) =>
  call<{ erased: boolean; alreadyErased: boolean; publicReference: string; status: string }>('/bookings/manage/erase', {
    body: { publicReference, manageToken },
  });

// ---- staff (bearer token, no cookies, no CSRF) ----
export type Membership = {
  organizationId: string;
  branchId: string | null;
  role: string;
  organization: { name: string };
  branchName?: string | null;
};
/**
 * The branches of one clinic, for any active member of it. A membership with no branch covers the whole clinic, and
 * the staff screens land it on the first branch it returns.
 */
export type OrgBranches = {
  organizationId: string;
  role: string;
  clinicWide: boolean;
  branches: Array<{ id: string; name: string; addressLine: string; phone: string | null; isActive: boolean; villageNameAr: string }>;
};
export const orgBranches = (organizationId: string) => authed<OrgBranches>(`/organizations/${organizationId}/branches`);
export type StaffBooking = {
  paymentMethod?: string;
  payment?: { status: string; amountCents: number } | null;
  id: string;
  publicReference: string;
  patientNameSnapshot: string;
  patientPhoneSnapshot: string;
  status: string;
  mode: string;
  preferredStartAt: string | null;
  confirmedStartAt: string | null;
  branchServiceId: string;
};
export type StaffSlot = {
  id: string;
  startsAt: string;
  capacity: number;
  bookedCount: number;
  status: string;
  heldUntil?: string | null;
  holdBookingId?: string | null;
};
export type Tokens = { access: string; refresh?: string };
let tokens: Tokens | null = null;
let onRotate: ((t: Tokens) => void) | null = null;
let refreshing: Promise<boolean> | null = null;
/** Current bearer tokens. `rotate` is called when a refresh succeeds so the caller can persist the new pair. */
export function setTokens(t: Tokens | null, rotate?: (t: Tokens) => void) {
  tokens = t;
  onRotate = rotate ?? null;
}

async function doRefresh(): Promise<boolean> {
  if (!tokens?.refresh) return false;
  const r = await call<{ accessToken: string; refreshToken: string }>('/auth/refresh', { body: { refreshToken: tokens.refresh } });
  if (!r.ok) return false;
  tokens = { access: r.data.accessToken, refresh: r.data.refreshToken };
  onRotate?.(tokens);
  return true;
}
/** Authenticated call: on 401 it refreshes once (single flight) and retries. */
async function authed<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const go = () => call<T>(path, { ...init, headers: { Authorization: `Bearer ${tokens?.access ?? ''}` } });
  let r = await go();
  if (!r.ok && r.status === 401 && tokens?.refresh) {
    refreshing ??= doRefresh().finally(() => {
      refreshing = null;
    });
    if (await refreshing) r = await go();
  }
  return r;
}

export const staffLogin = (identifier: string, password: string) =>
  call<{ accessToken: string; refreshToken?: string; user: { displayName: string; memberships: Membership[] } }>('/auth/login', {
    body: { identifier, password },
    headers: { 'X-Client-Type': 'mobile' },
  });
export const staffLogout = (refreshToken?: string) =>
  authed('/auth/logout', { method: 'POST', body: refreshToken ? { refreshToken } : undefined });
export const staffChangePassword = (currentPassword: string, newPassword: string) =>
  authed('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
/** What deleting this account would do, in the words the screen shows before anything happens. */
export type DeletionImpact = {
  canDelete: boolean;
  blockers: Array<{ code: string; organizationName: string; message: string }>;
  memberships: Array<{ organizationName: string; role: string }>;
};
export const accountDeletionImpact = () => authed<DeletionImpact>('/auth/account/deletion-impact');
/** Delete the signed-in staff account. Refused with 409 and an Arabic reason when the clinic would be left without an owner. */
export const deleteStaffAccount = () => authed<{ deleted: boolean }>('/auth/account', { method: 'DELETE' });
const scope = (org: string, branch: string) => `/bookings/organizations/${org}/branches/${branch}`;
export const staffList = (_t: string, org: string, branch: string, status?: string) =>
  authed<{ bookings: StaffBooking[] }>(`${scope(org, branch)}${status ? `?status=${status}` : ''}`);
export const staffReport = (path: string) => authed<unknown>(path);
export const staffAction = (
  _t: string,
  org: string,
  branch: string,
  id: string,
  action: 'cancel' | 'reissue-token' | 'confirm' | 'check-in' | 'reschedule' | 'complete' | 'no-show',
  body?: unknown,
) => authed<{ manageToken?: string; publicReference?: string }>(`${scope(org, branch)}/${id}/${action}`, { method: 'POST', body });
export const staffSlots = (_t: string, org: string, branch: string, serviceId: string, date: string) =>
  authed<StaffSlot[]>(`/organizations/${org}/branches/${branch}/services/${serviceId}/schedule/slots?from=${date}&to=${date}`);

// ---- the clinic's notification bell (docs/NOTIFICATIONS.md) ----
export type StaffNotification = {
  id: string;
  type: 'BOOKING_CREATED' | 'BOOKING_CANCELLED' | 'BOOKING_RESCHEDULED' | 'BOOKING_REMINDER' | 'MESSAGE_UNDELIVERED' | string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  bookingId: string | null;
  publicReference: string | null;
  organizationId: string;
  branchId: string | null;
  data: Record<string, unknown>;
};
export type NotificationPage = { unreadCount: number; items: StaffNotification[]; nextBefore: string | null };
/** The bell's list, newest first, with the unread count the badge shows. `before` pages to older items. */
export const staffNotifications = (organizationId?: string, opts: { unreadOnly?: boolean; limit?: number; before?: string } = {}) => {
  // Built by hand: React Native's URLSearchParams does not implement toString().
  const parts: string[] = [];
  if (organizationId) parts.push(`organizationId=${encodeURIComponent(organizationId)}`);
  if (opts.unreadOnly) parts.push('unreadOnly=true');
  if (opts.limit) parts.push(`limit=${opts.limit}`);
  if (opts.before) parts.push(`before=${encodeURIComponent(opts.before)}`);
  return authed<NotificationPage>(`/staff/notifications${parts.length ? `?${parts.join('&')}` : ''}`);
};
/** Cheap enough to poll: the badge only needs the number. */
export const staffNotificationCount = (organizationId?: string) =>
  authed<{ unread: number }>(`/staff/notifications/count${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}`);
export const staffNotificationRead = (id: string) =>
  authed<{ id: string; read: boolean; unreadCount: number }>(`/staff/notifications/${id}/read`, { method: 'POST' });
export const staffNotificationsReadAll = (scope: { organizationId?: string; branchId?: string } = {}) =>
  authed<{ marked: number; unreadCount: number }>('/staff/notifications/read-all', { method: 'POST', body: scope });

// ---- push registration (staff devices) ----
export const registerDevice = (token: string, platform: 'android' | 'ios') =>
  authed('/devices', { method: 'POST', body: { token, platform } });

// ---- platform admin (bearer, 4h session, no refresh) ----
export type AdminOrg = {
  id: string;
  name: string;
  type: string;
  verificationStatus: string;
  branches: Array<{ id: string; name: string; addressLine: string; village: { nameAr: string } }>;
};
export type AdminDoctor = {
  id: string;
  fullName: string;
  verification: string;
  credentialRef: string | null;
  specialties: Array<{ specialty: { nameAr: string } }>;
};
export type AdminDashboard = {
  organizationsPending: number;
  organizationsVerified: number;
  doctorsPending: number;
  branchesInactive: number;
  servicesInactive: number;
};
let adminToken = '';
export const setAdminToken = (t: string) => {
  adminToken = t;
};
const adminCall = <T>(path: string, init: { method?: string; body?: unknown } = {}) =>
  call<T>(`/platform-admin${path}`, { ...init, headers: { Authorization: `Bearer ${adminToken}` } });
export const adminLogin = (email: string, password: string) =>
  call<{ accessToken: string; admin: { displayName: string } }>('/platform-admin/login', {
    body: { email, password },
    headers: { 'X-Client-Type': 'mobile' },
  });
export const adminReport = (path: string) => adminCall<unknown>(path);
export const adminLogout = () => adminCall('/logout', { method: 'DELETE' });
export const adminDashboard = () => adminCall<AdminDashboard>('/dashboard');
export const adminQueues = () => adminCall<{ organizations: AdminOrg[]; doctors: AdminDoctor[] }>('/review-queues');
export const adminReview = (kind: 'organizations' | 'doctors', id: string, decision: 'VERIFIED' | 'REJECTED', reason: string) =>
  adminCall(`/${kind}/${id}/review`, { method: 'POST', body: { decision, reason } });
/** The owner's phone, registered for the "a message arrived" bell. Uses the administrator session, not a clinic one. */
export const registerAdminDevice = (token: string, platform: 'android' | 'ios') =>
  adminCall('/devices', { method: 'POST', body: { token, platform } });

// ---- doctor self-service (staff login with a doctor account) ----
export type DoctorMe = {
  id: string;
  fullName: string;
  professionalBio: string | null;
  verification: string;
  specialties: Array<{ specialty: { nameAr: string } }>;
  services: Array<{
    id: string;
    isActive: boolean;
    bookingMode: string;
    durationMinutes: number | null;
    capacity: number;
    medicalService: { nameAr: string };
    branch: { id: string; name: string; isActive: boolean; organization: { name: string } };
    schedules: Array<{ id: string; weekday: number; startTime: string; endTime: string }>;
  }>;
  upcomingSlots: Array<{ id: string; branchServiceId: string; startsAt: string; endsAt: string; capacity: number; bookedCount: number }>;
};
export const doctorMe = () => authed<DoctorMe>('/me/doctor');
export const doctorUpdateBio = (professionalBio: string) =>
  authed<{ ok: boolean }>('/me/doctor', { method: 'PATCH', body: { professionalBio } });

/**
 * The doctor's own page in the app: his day, his numbers, the patients who come back to him and what they said. The
 * same two reads the web page makes, so the two surfaces cannot disagree about a visit or an income figure.
 */
export type DoctorSummary = {
  date: string;
  doctor: {
    id: string;
    fullName: string;
    photoUrl: string | null;
    verification: string;
    specialties: string[];
    branches: Array<{ id: string; name: string; clinic: string; organizationId: string }>;
  };
  today: {
    bookings: number;
    completed: number;
    remaining: number;
    items: Array<{
      id: string;
      publicReference: string;
      patientName: string;
      phoneTail: string;
      time: string | null;
      status: string;
      mode: string;
      checkedIn: boolean;
      service: string;
      branch: string;
      branchId: string;
      organizationId: string;
    }>;
  };
  numbers: {
    windowDays: number;
    today: { booked: number; completed: number };
    week: { completed: number; revenue: number };
    month: {
      booked: number;
      completed: number;
      cancelled: number;
      noShow: number;
      distinctPatients: number;
      returningPatients: number;
      revenue: number;
    };
    income: {
      basis: 'PER_VISIT' | 'SHARE';
      sharePercent: number | null;
      completedVisits: number;
      revenue: number;
      amount: number;
      unitPrice: number | null;
      averagePrice: number | null;
    };
  };
  patients: Array<{ name: string; phoneTail: string; visits: number; lastVisit: string | null }>;
  reviews: {
    count: number;
    average: number | null;
    items: Array<{
      id: string;
      rating: number;
      comment: string | null;
      patientLabel: string;
      createdAt: string;
      replyText: string | null;
      repliedAt: string | null;
    }>;
  };
};
export const doctorSummary = () => authed<DoctorSummary>('/me/doctor/summary');
export const doctorReply = (reviewId: string, text: string) =>
  authed<{ id: string; replyText: string | null }>(`/me/doctor/reviews/${reviewId}/reply`, { method: 'PATCH', body: { text } });

// ---- admin: branches and services activation ----
export type AdminBranch = {
  id: string;
  name: string;
  addressLine: string;
  isActive: boolean;
  canActivate: boolean;
  village: { nameAr: string };
  organization: { id: string; name: string; verificationStatus: string };
  services: Array<{
    id: string;
    isActive: boolean;
    canActivate: boolean;
    bookingMode: string;
    medicalService: { nameAr: string };
    doctor: { fullName: string; verification: string } | null;
  }>;
};
export const adminBranches = (filter: 'all' | 'inactive') => adminCall<{ branches: AdminBranch[] }>(`/branches?filter=${filter}`);
export const adminActivation = (orgId: string, branchId: string, serviceId: string | null, active: boolean, reason: string) =>
  adminCall(`/organizations/${orgId}/branches/${branchId}${serviceId ? `/services/${serviceId}` : ''}/activation`, {
    method: 'POST',
    body: { active, reason },
  });

// ---- online payments: clinic owner (bearer) and platform admin ----
export type PaymentOverview = {
  providerMode: string;
  destination: 'CLINIC' | 'PLATFORM';
  platformAccountAvailable: boolean;
  configured: boolean;
  canTakeOnline: boolean;
  account: { publicKeyHint: string } | null;
  services: Array<{
    id: string;
    branchId: string;
    branch: string;
    name: string;
    price: string | number | null;
    priceVerified: boolean;
    acceptsOnlinePayment: boolean;
  }>;
};
export const ownerPaymentOverview = (org: string) => authed<PaymentOverview>(`/payments/organizations/${org}/overview`);
export const ownerSaveAccount = (
  org: string,
  b: { publicKey: string; secretKey: string; hmacSecret: string; integrationIds: Array<number | string> },
) => authed(`/payments/organizations/${org}/account`, { method: 'PUT', body: b });
export const ownerDeleteAccount = (org: string) => authed(`/payments/organizations/${org}/account`, { method: 'DELETE' });
export const ownerBackToClinic = (org: string) =>
  authed(`/payments/organizations/${org}/destination`, { method: 'PUT', body: { destination: 'CLINIC' } });
export const ownerTogglePayment = (org: string, branch: string, service: string, enabled: boolean) =>
  authed(`/bookings/organizations/${org}/branches/${branch}/services/${service}/online-payment`, { method: 'POST', body: { enabled } });
export type AdminDestinations = {
  platformAccountAvailable: boolean;
  organizations: Array<{ id: string; name: string; destination: 'CLINIC' | 'PLATFORM'; hasOwnAccount: boolean }>;
};
export const adminPaymentDestinations = () => adminCall<AdminDestinations>('/payment-destinations');
export const adminSetDestination = (org: string, destination: 'CLINIC' | 'PLATFORM') =>
  adminCall(`/organizations/${org}/payment-destination`, { method: 'PUT', body: { destination } });

// ---- generic authenticated call for staff management screens (schedule, phone booking, services) ----
export const staffCall = (path: string, method = 'GET', body?: unknown) => authed<unknown>(path, { method, body });
