// The shapes the platform-admin endpoints return, as the panel reads them.

export type Json = Record<string, unknown>;
export type Village = { id: string; nameAr: string; _count?: { branches: number } };
export type District = { id: string; nameAr: string; villages: Village[] };
export type Gov = { id: string; nameAr: string; districts: District[] };
export type BranchSvc = {
  id: string;
  isActive: boolean;
  bookingMode: string;
  price: string | number | null;
  priceVerifiedAt: string | null;
  currency: string;
  durationMinutes: number | null;
  capacity: number;
  bufferMinutes: number;
  homeCollectionAvailable: boolean;
  acceptsOnlinePayment: boolean;
  preparationInstructions: string | null;
  medicalService: { id: string; nameAr: string };
  doctor: { id: string; fullName: string; verification: string } | null;
  _count: { bookings: number };
};
export type Branch = {
  id: string;
  name: string;
  addressLine: string;
  isActive: boolean;
  phone: string | null;
  /** «واتساب»: the number this branch's buttons open, and the switch that shows them. */
  whatsappNumber?: string | null;
  whatsappEnabled?: boolean;
  directions: string | null;
  village: { id: string; nameAr: string; district: { id: string; nameAr: string } };
  services: BranchSvc[];
};
export type Org = {
  id: string;
  name: string;
  type: string;
  /** When the facility was added: the list's default order and the «تاريخ الإضافة» on its file. */
  createdAt?: string;
  specialtyAr?: string | null;
  verificationStatus: string;
  /** «خطة العيادة»: FREE keeps the clinic listed, TIER_1 opens its reports and data. */
  plan?: string;
  paymentDestination: string;
  paymentAccount: { id: string } | null;
  /** The clinic's own cancel window in hours; null means it never chose one and the platform default (2) applies. */
  cancelCutoffHours?: number | null;
  /** «وحدات العيادة»: what kind of clinic this is, and which modules the owner opened for it. */
  clinicKind?: 'DENTAL' | 'PHYSIO' | null;
  moduleDental?: boolean;
  modulePhysio?: boolean;
  /** «الطابور الحي»: the clinic's own switch, off until the owner opens it here. */
  queueEnabled?: boolean;
  /** «تذكير المتابعة»: the clinic's own switch, off until the owner opens it here. */
  followUpsEnabled?: boolean;
  /** «مرفقات الزيارة»: the clinic's own switch, off until the owner opens it here. */
  attachmentsEnabled?: boolean;
  branches: Branch[];
  _count: { memberships: number };
  isFeatured?: boolean;
};
export type MedSvc = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  category: string;
  description: string | null;
  isActive: boolean;
  _count: { offerings: number };
};
export type Doctor = {
  id: string;
  fullName: string;
  professionalBio: string | null;
  credentialRef: string | null;
  photoUrl: string | null;
  incomeBasis: string;
  incomeSharePercent: number | null;
  userId: string | null;
  user: { id: string; email: string | null; displayName: string; status: string } | null;
  verification: string;
  specialties: { specialty: { id: string; nameAr: string } }[];
  organizationLinks: { isActive: boolean; branch: { id: string; name: string; organization: { id: string; name: string } } }[];
  _count: { services: number };
};
/** A section of the town's medical ground, as the panel edits it: order, visibility, aliases and what kind it is. */
export type Specialty = {
  id: string;
  key: string;
  nameAr: string;
  nameEn: string | null;
  aliases: string[];
  kind: string;
  sortOrder: number;
  isActive: boolean;
  _count: { doctors: number };
};
export type DayHours = { weekday: number; closed: boolean; windows: Array<{ opensAt: string; closesAt: string; endsNextDay?: boolean }> };
export type Listing = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  notes: string | null;
  verificationStatus: string;
  /** The owner's online switch. A row without it is visible, which is how every place starts. */ isPublished?: boolean;
  organizationId: string | null;
  /** The branch this place is, when an admin named one: what the place page answers with for a facility that has more
   * than one address. Null on a single-place facility, which is complete without it. */
  branchId?: string | null;
  isFeatured?: boolean;
  featuredRank?: number | null;
  organization: { id: string; name: string } | null;
  branch?: { id: string; name: string } | null;
  hours: { note: string | null; checkedAt: string | null; days: DayHours[] } | null;
  sources: Array<{ url?: string | null; label?: string | null }> | null;
};
export type Claim = {
  id: string;
  status: string;
  contactName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  submittedPlacePhone: string | null;
  specialtyAr: string | null;
  message: string | null;
  createdAt: string;
  decidedAt: string | null;
  listing: { id: string; nameAr: string; kind: string; villageNameAr: string; phone: string | null; organizationId: string | null };
  organization: { id: string; name: string; verificationStatus: string } | null;
  user: { id: string; displayName: string; email: string | null; phone: string | null } | null;
};
export type UserRow = {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string;
  status: string;
  createdAt: string;
  memberships: { id: string; role: string; status: string; organization: { id: string; name: string } }[];
  doctorProfile: { id: string } | null;
  patientProfile: { id: string } | null;
};
export type Member = {
  id: string;
  role: string;
  status: string;
  branchName: string | null;
  userId: string;
  displayName: string;
  email: string | null;
  userStatus: string;
};
export type Payment = {
  id: string;
  status: string;
  amountCents: number;
  currency: string;
  provider: string;
  destination: string;
  paidAt: string | null;
  createdAt: string;
  bookingReference: string;
  bookingStatus: string;
  serviceName: string;
  branchName: string;
  organizationName: string;
};
export type AdminBooking = {
  id: string;
  publicReference: string;
  patientNameSnapshot: string;
  patientPhoneSnapshot: string;
  status: string;
  mode: string;
  source: string;
  preferredStartAt: string | null;
  confirmedStartAt: string | null;
  confirmedEndAt: string | null;
  operationalNote: string | null;
  cancellationReason: string | null;
  createdAt: string;
  paymentMethod: string;
  payment: { status: string; amountCents: number; currency: string; destination: string } | null;
  branch: { id: string; name: string; phone: string | null };
  clinic: { id: string; name: string };
  service: string;
  doctor: string | null;
  price: string | number | null;
  currency: string;
};
export type FunnelRow = { channel: string; searches: number; placeViews: number; bookingStarted: number; bookingConfirmed: number };
export type Analytics = {
  days: number;
  totals: {
    pageViews: Record<string, number>;
    providerViews: Record<string, number>;
    contactTaps: Record<string, number>;
    bookings: { bySourceStatus: { source: string; status: string; count: number }[] };
  };
  perOrganization: { organizationId: string; name: string; views: number; contactTaps: Record<string, number> }[];
  perListing: { directoryListingId: string; name: string; events: number }[];
  bookingsPerOrganization: { organizationId: string; name: string; bookings: number; confirmed: number }[];
  funnel?: { searches: number; placeViews: number; bookingStarted: number; bookingConfirmed: number };
  channels?: FunnelRow[];
  topSearches?: { words: string; count: number }[];
};
export type EField = {
  key: string;
  label: string;
  value: string | number | null | undefined;
  type?: 'text' | 'number' | 'select';
  options?: [string, string][];
};

/** One «الأفضل» line above the categories, as the panel edits it. */
export type HomeBlockHighlight = {
  id: string;
  titleAr: string;
  bodyAr: string | null;
  imageUrl: string | null;
  linkUrl: string | null;
  paidLabelAr: string | null;
  sortOrder: number;
  isActive: boolean;
};
/** One customer's own words beside «الأفضل». */
export type HomeBlockTestimonial = {
  id: string;
  nameAr: string;
  quoteAr: string;
  sourceAr: string | null;
  rating: number | null;
  sortOrder: number;
  isActive: boolean;
};
