/**
 * «النصوص»: every sentence a visitor reads on a page he can change, in one list with a fixed key each.
 *
 * The default lives here, in the code, and the database only carries what he changed. That is what makes a fresh
 * database, a rollback and a row nobody saved read the same page, and it is why the panel can grow a text without a
 * migration: a key that has no row simply reads the sentence below.
 *
 * A key is permanent. It is what an override is stored against and what the panel shows, so renaming one would orphan
 * the text he wrote — the panel edits the sentence, never the key.
 *
 * Only text that is the same for every visitor belongs here. Anything a clinic or a patient sees about their own record
 * is theirs, and anything that decides behaviour is a rule, not a sentence.
 */
export const SITE_TEXT_GROUPS = ['about', 'trust', 'privacy', 'terms', 'delete-account', 'partner', 'contact', 'home'] as const;

export type SiteTextGroup = (typeof SITE_TEXT_GROUPS)[number];

/** The name of each group in the panel: the page it belongs to, in his words. */
export const SITE_TEXT_GROUP_AR: Record<SiteTextGroup, string> = {
  about: 'عن ميعاد',
  trust: 'التوثيق',
  privacy: 'الخصوصية',
  terms: 'الشروط',
  'delete-account': 'حذف الحساب',
  partner: 'كن شريك',
  contact: 'التواصل',
  home: 'إطارات الرئيسية',
};

/** One line he can change: the key it is stored under, the page it lives on, what the panel calls it, and its words. */
export type SiteTextEntry = {
  key: string;
  group: SiteTextGroup;
  label: string;
  defaultAr: string;
};

export const SITE_TEXTS: readonly SiteTextEntry[] = [
  // ——— عن ميعاد
  { key: 'about.meta.title', group: 'about', label: 'عنوان الصفحة في جوجل', defaultAr: 'عن ميعاد' },
  {
    key: 'about.meta.description',
    group: 'about',
    label: 'وصف الصفحة في جوجل',
    defaultAr: 'ميعاد: عيادات ومعامل وصيدليات ومراكز أشعة في مدينة مطوبس وقرى المركز، بحث وحجز من غير حساب، ومنصة لأصحاب الأماكن.',
  },
  { key: 'about.kicker', group: 'about', label: 'السطر الصغير فوق العنوان', defaultAr: 'عن ميعاد' },
  { key: 'about.title', group: 'about', label: 'عنوان الصفحة', defaultAr: 'مطوبس كلها في مكان واحد' },
  {
    key: 'about.sub',
    group: 'about',
    label: 'السطر تحت العنوان',
    defaultAr:
      'يجمع ميعاد العيادات والمعامل والصيدليات ومراكز الأشعة في مدينة مطوبس وقرى مركز مطوبس في كفر الشيخ، ويتيح لك حجز ميعادك دون حساب.',
  },
  { key: 'about.note', group: 'about', label: 'ملاحظة تحت السطر', defaultAr: 'مجاني للمريض، ودون رسوم على الحجز.' },
  { key: 'about.stats.aria', group: 'about', label: 'وصف شريط الأرقام لقارئ الشاشة', defaultAr: 'أرقام ميعادك' },
  { key: 'about.stats.places', group: 'about', label: 'تسمية رقم: الأماكن', defaultAr: 'مكان طبي في ميعادك' },
  { key: 'about.stats.clinics', group: 'about', label: 'تسمية رقم: العيادات', defaultAr: 'عيادة ومعمل بصفحة على المنصة' },
  { key: 'about.stats.specialties', group: 'about', label: 'تسمية رقم: التخصصات', defaultAr: 'تخصص طبي' },
  { key: 'about.stats.villages', group: 'about', label: 'تسمية رقم: القرى', defaultAr: 'قرية ومدينة فيها أماكن' },
  { key: 'about.what.title', group: 'about', label: 'عنوان قسم «ما نقدمه»', defaultAr: 'ما نقدمه' },
  { key: 'about.what.local.title', group: 'about', label: 'كارت: محلي، لا شامل — العنوان', defaultAr: 'محلي، لا شامل' },
  {
    key: 'about.what.local.body',
    group: 'about',
    label: 'كارت: محلي، لا شامل — النص',
    defaultAr:
      'الأماكن هنا كلها داخل مركز مطوبس وقراه، بأسمائها المحلية وعناوينها وتليفوناتها ومواعيد العمل. المكان الذي يقع خارج المركز غير مدرج، وهذا ما يجعل البحث مفيدًا.',
  },
  { key: 'about.what.booking.title', group: 'about', label: 'كارت: حجز يصل إلى المكان — العنوان', defaultAr: 'حجز يصل إلى المكان' },
  {
    key: 'about.what.booking.body',
    group: 'about',
    label: 'كارت: حجز يصل إلى المكان — النص',
    defaultAr:
      'يُرسل الحجز إلى المكان نفسه، وهو من يؤكده أو يقترح ميعادًا آخر. ويرى المريض حالة حجزه في أي وقت برقم الحجز والرمز، دون حاجة إلى حساب أو تطبيق.',
  },
  { key: 'about.who.title', group: 'about', label: 'عنوان قسم «لمن»', defaultAr: 'لمن' },
  { key: 'about.who.patient.title', group: 'about', label: 'لمن: المريض — العنوان', defaultAr: 'للمريض' },
  {
    key: 'about.who.patient.body',
    group: 'about',
    label: 'لمن: المريض — النص',
    defaultAr: 'يبحث عن مكان قريب، ويطّلع على مواعيده وتليفونه، ويحجز دون حساب ودون رسوم.',
  },
  { key: 'about.who.owner.title', group: 'about', label: 'لمن: صاحب المكان — العنوان', defaultAr: 'لصاحب المكان' },
  {
    key: 'about.who.owner.body',
    group: 'about',
    label: 'لمن: صاحب المكان — النص',
    defaultAr: 'صفحة كاملة بخدماته وأسعاره ومواعيده، وحجوزات تصل إليه في شاشة واحدة، وتقارير بالأرقام.',
  },
  { key: 'about.who.partner.title', group: 'about', label: 'لمن: الشريك — العنوان', defaultAr: 'للشريك' },
  {
    key: 'about.who.partner.body',
    group: 'about',
    label: 'لمن: الشريك — النص',
    defaultAr: 'معمل أو صيدلية أو مركز أشعة أو شريك تسويقي: الشراكة متاحة لكل الأنواع، ويُرسل الطلب من صفحة واحدة.',
  },
  { key: 'about.steps.title', group: 'about', label: 'عنوان قسم الخطوات', defaultAr: 'الحجز في ٣ خطوات' },
  { key: 'about.steps.1.title', group: 'about', label: 'خطوة ١ — العنوان', defaultAr: 'ابحث' },
  {
    key: 'about.steps.1.body',
    group: 'about',
    label: 'خطوة ١ — النص',
    defaultAr: 'اكتب التخصص أو اسم الطبيب أو نوع التحليل، أو استعرض الأماكن حسب القرية.',
  },
  { key: 'about.steps.2.title', group: 'about', label: 'خطوة ٢ — العنوان', defaultAr: 'اختر الميعاد' },
  {
    key: 'about.steps.2.body',
    group: 'about',
    label: 'خطوة ٢ — النص',
    defaultAr: 'المواعيد المتاحة أمامك، وإذا كان المكان يؤكد الطلبات بنفسه فسترى حالة الطلب أولًا بأول.',
  },
  { key: 'about.steps.3.title', group: 'about', label: 'خطوة ٣ — العنوان', defaultAr: 'احجز دون حساب' },
  {
    key: 'about.steps.3.body',
    group: 'about',
    label: 'خطوة ٣ — النص',
    defaultAr: 'تحصل على رقم حجز ورمز، وبهما يمكنك متابعة الحجز أو إلغاؤه دون إنشاء حساب.',
  },
  { key: 'about.honest.title', group: 'about', label: 'عنوان قسم «ما لا نفعله»', defaultAr: 'ما لا نفعله' },
  { key: 'about.honest.doctor.title', group: 'about', label: 'ما لا نفعله: الطبيب — العنوان', defaultAr: 'ليس بديلًا عن الطبيب' },
  {
    key: 'about.honest.doctor.body',
    group: 'about',
    label: 'ما لا نفعله: الطبيب — النص',
    defaultAr: 'المنصة توصلك بالمكان فقط. التشخيص والعلاج مسؤولية الطبيب، وأي معلومة هنا للاسترشاد.',
  },
  { key: 'about.honest.data.title', group: 'about', label: 'ما لا نفعله: البيانات — العنوان', defaultAr: 'لا نبيع بيانات المرضى' },
  {
    key: 'about.honest.data.body',
    group: 'about',
    label: 'ما لا نفعله: البيانات — النص',
    defaultAr: 'البيانات التي تُطلب للحجز هي الاسم والموبايل، وتُرسل إلى المكان الذي حجزت عنده. لا بيع ولا مشاركة مع أي طرف ثالث.',
  },
  { key: 'about.cta.title', group: 'about', label: 'قسم الختام — العنوان', defaultAr: 'ابدأ من هنا' },
  {
    key: 'about.cta.body',
    group: 'about',
    label: 'قسم الختام — النص',
    defaultAr: 'ابحث عن المكان الذي تحتاجه واحجز ميعادك، أو أرسل طلب شراكة إذا كان لديك مكان أو خدمة تقدمها لأهل مطوبس.',
  },
  { key: 'about.cta.search', group: 'about', label: 'زرار البحث', defaultAr: 'ابحث عن مكان' },
  { key: 'about.cta.partner', group: 'about', label: 'زرار الشراكة', defaultAr: 'كن شريك نجاح' },
];

/** Every default as one lookup: what a page renders when the database holds nothing for that key. */
export const SITE_TEXT_DEFAULTS: Record<string, string> = Object.fromEntries(SITE_TEXTS.map((entry) => [entry.key, entry.defaultAr]));

/** Whether a key is one of the platform's own texts, which is what a save is allowed to write. */
export const isSiteTextKey = (key: string): boolean => Object.hasOwn(SITE_TEXT_DEFAULTS, key);
