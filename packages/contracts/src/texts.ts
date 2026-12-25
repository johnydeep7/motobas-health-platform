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
export const SITE_TEXT_GROUPS = ['about', 'trust', 'privacy', 'terms', 'delete-account', 'partner', 'contact', 'book', 'home'] as const;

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
  book: 'مسار الحجز',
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

  // ——— التوثيق والتقييمات
  { key: 'trust.meta.title', group: 'trust', label: 'عنوان الصفحة في جوجل', defaultAr: 'التوثيق والتقييمات | ميعاد' },
  { key: 'trust.kicker', group: 'trust', label: 'السطر الصغير فوق العنوان', defaultAr: 'ثقة وشفافية' },
  { key: 'trust.title', group: 'trust', label: 'عنوان الصفحة', defaultAr: 'كيف نوثّق مقدمي الخدمة' },
  {
    key: 'trust.sub',
    group: 'trust',
    label: 'السطر تحت العنوان',
    defaultAr:
      'يعرض ميعاد العيادات والأطباء الذين راجعتهم إدارة ميعاد واعتمدتهم فقط. وعلامة «موثّق» تعني أن الجهة والطبيب قد روجعا من الإدارة، ولا تعني ضمانًا لنتيجة العلاج.',
  },
  { key: 'trust.prices.title', group: 'trust', label: 'الأسعار — العنوان', defaultAr: 'الأسعار' },
  {
    key: 'trust.prices.body',
    group: 'trust',
    label: 'الأسعار — النص',
    defaultAr: 'لا نعرض سعرًا إلا بعد أن تؤكده العيادة معنا. وإذا لم يظهر سعر، فاسأل العيادة قبل الزيارة.',
  },
  { key: 'trust.payment.title', group: 'trust', label: 'الدفع — العنوان', defaultAr: 'الدفع' },
  {
    key: 'trust.payment.body',
    group: 'trust',
    label: 'الدفع — النص',
    defaultAr:
      'الحجز مجاني. ويكون الدفع نقدًا في العيادة، أو إلكترونيًا إذا فعّلته العيادة. ويتم الدفع الإلكتروني على صفحة شركة الدفع، ولا نرى بيانات بطاقتك. وإذا أُلغي الحجز بعد الدفع، ترد العيادة المبلغ.',
  },
  { key: 'trust.reviews.title', group: 'trust', label: 'التقييمات — العنوان', defaultAr: 'التقييمات' },
  {
    key: 'trust.reviews.body',
    group: 'trust',
    label: 'التقييمات — النص',
    defaultAr:
      'لا توجد تقييمات على الموقع حتى الآن. وعند إضافتها ستكون بهذه القواعد: تقييم واحد لكل زيارة فعلية، ولا تدفع العيادة مقابل ظهور تقييمات أفضل أو حذف تقييم سيئ، ويُحذف التقييم المزيف أو المسيء.',
  },
  { key: 'trust.report.title', group: 'trust', label: 'بلّغ عن مشكلة — العنوان', defaultAr: 'بلّغ عن مشكلة' },
  {
    key: 'trust.report.body',
    group: 'trust',
    label: 'بلّغ عن مشكلة — النص (بريد الدعم بيتحط مكان {email})',
    defaultAr: 'إذا وجدت معلومة غير صحيحة أو تعاملًا غير لائق، فاتصل بالعيادة، أو راسل إدارة ميعاد على {email} وسنراجع الشكوى.',
  },

  // ——— كن شريك
  { key: 'partner.meta.title', group: 'partner', label: 'عنوان الصفحة في جوجل', defaultAr: 'كن شريك نجاح' },
  {
    key: 'partner.meta.description',
    group: 'partner',
    label: 'وصف الصفحة في جوجل',
    defaultAr: 'عيادة، معمل، صيدلية، مركز أشعة أو شريك تسويقي: أرسل طلب شراكة مع ميعاد، وسنتصل بك على رقمك.',
  },
  { key: 'partner.kicker', group: 'partner', label: 'السطر الصغير فوق العنوان', defaultAr: 'شراكة' },
  { key: 'partner.title', group: 'partner', label: 'عنوان الصفحة', defaultAr: 'كن شريك نجاح' },
  {
    key: 'partner.sub',
    group: 'partner',
    label: 'السطر تحت العنوان',
    defaultAr: 'تصل المنصة المريض بأقرب مكان طبي في مطوبس وقراها. وإذا كان لديك مكان أو خدمة تقدمها لأهل المركز، فأرسل لنا وسنتصل بك.',
  },
  { key: 'partner.offer.title', group: 'partner', label: 'عنوان قسم المزايا', defaultAr: 'ما يحصل عليه الشريك' },
  { key: 'partner.offer.1.title', group: 'partner', label: 'ميزة ١ — العنوان', defaultAr: 'صفحة للمكان' },
  {
    key: 'partner.offer.1.body',
    group: 'partner',
    label: 'ميزة ١ — النص',
    defaultAr: 'خدماتك وأسعارك ومواعيدك وصور المكان، ويصل إليها الناس من البحث في جوجل ومن ميعاد.',
  },
  { key: 'partner.offer.2.title', group: 'partner', label: 'ميزة ٢ — العنوان', defaultAr: 'مواعيد وحجز' },
  {
    key: 'partner.offer.2.body',
    group: 'partner',
    label: 'ميزة ٢ — النص',
    defaultAr: 'استقبل حجوزات من الموقع والتطبيق، وأكدها أو غيّرها من شاشة موظفين واحدة.',
  },
  { key: 'partner.offer.3.title', group: 'partner', label: 'ميزة ٣ — العنوان', defaultAr: 'تقارير' },
  {
    key: 'partner.offer.3.body',
    group: 'partner',
    label: 'ميزة ٣ — النص',
    defaultAr: 'حجوزاتك وزيارات صفحتك وأوقات الذروة، بأرقام يمكنك بناء قرار عليها.',
  },
  { key: 'partner.form.submit', group: 'partner', label: 'زرار إرسال الطلب', defaultAr: 'أرسل طلب الشراكة' },
  { key: 'partner.form.successTitle', group: 'partner', label: 'عنوان رسالة النجاح', defaultAr: 'وصلنا طلب الشراكة' },
  {
    key: 'partner.form.success1',
    group: 'partner',
    label: 'رسالة النجاح — السطر ١',
    defaultAr: 'سنراجع الطلب ونتصل بك على رقم الموبايل الذي كتبته.',
  },
  {
    key: 'partner.form.success2',
    group: 'partner',
    label: 'رسالة النجاح — السطر ٢',
    defaultAr: 'إذا كان المكان عيادة أو معملًا، يمكنك تسجيله بنفسك من صفحة تسجيل العيادات وانتظار التفعيل بعد المراجعة.',
  },
  {
    key: 'partner.form.success3',
    group: 'partner',
    label: 'رسالة النجاح — السطر ٣',
    defaultAr: 'لا يلزم أن يكون المكان طبيًا: الشريك التسويقي وأي نوع آخر نقرأه بالطريقة نفسها.',
  },
  { key: 'partner.types.title', group: 'partner', label: 'عنوان قسم الأنواع', defaultAr: 'الأنواع التي نعمل معها' },
  { key: 'partner.types.aria', group: 'partner', label: 'وصف قائمة الأنواع لقارئ الشاشة', defaultAr: 'أنواع الشركاء' },
  {
    key: 'partner.types.hint',
    group: 'partner',
    label: 'ملاحظة تحت الأنواع',
    defaultAr: 'وإذا لم يكن نوعك في القائمة، فاختر «غير ذلك» واكتب نوعك في الملاحظات. لا نرفض أحدًا لأن نوعه غير موجود في الاختيارات.',
  },
  {
    key: 'partner.types.cta',
    group: 'partner',
    label: 'زرار تسجيل المكان',
    defaultAr: 'عيادة أو معمل أو صيدلية؟ سجّله بنفسك',
  },
  // ——— التواصل
  { key: 'contact.meta.title', group: 'contact', label: 'عنوان الصفحة في جوجل', defaultAr: 'تواصل ودعم' },
  {
    key: 'contact.meta.description',
    group: 'contact',
    label: 'وصف الصفحة في جوجل',
    defaultAr: 'أرسل رسالة إلى إدارة ميعاد: مشكلة في حجز، أو حساب عيادة، أو معلومة غير صحيحة عن مكان، أو دفع. نرد على الرقم الذي تكتبه.',
  },
  { key: 'contact.kicker', group: 'contact', label: 'السطر الصغير فوق العنوان', defaultAr: 'تواصل ودعم' },
  { key: 'contact.title', group: 'contact', label: 'عنوان الصفحة', defaultAr: 'أرسل لنا رسالة' },
  {
    key: 'contact.intro',
    group: 'contact',
    label: 'السطر تحت العنوان',
    defaultAr:
      'اكتب ما حدث بالتفصيل، وإذا كان لديك رقم حجز فاكتبه في الرسالة. يصل الرد إلى رقم الموبايل الذي ستكتبه، وإذا رغبت في متابعة رسالتك فأرسل رقم المتابعة.',
  },
  { key: 'contact.form.submit', group: 'contact', label: 'زرار إرسال الرسالة', defaultAr: 'أرسل الرسالة' },
  { key: 'contact.form.successTitle', group: 'contact', label: 'عنوان رسالة النجاح', defaultAr: 'وصلتنا رسالتك' },
  {
    key: 'contact.form.success1',
    group: 'contact',
    label: 'رسالة النجاح — السطر ١',
    defaultAr: 'سنراجع الرسالة ونرد عليك على رقم الموبايل الذي كتبته.',
  },
  {
    key: 'contact.form.success2',
    group: 'contact',
    label: 'رسالة النجاح — السطر ٢',
    defaultAr: 'إذا كانت المشكلة في حجز، فسيكون الرد أسرع إذا وضعت رقم الحجز في نص الرسالة.',
  },
  {
    key: 'contact.form.success3',
    group: 'contact',
    label: 'رسالة النجاح — السطر ٣',
    defaultAr: 'إذا رغبت في إرسال تفاصيل أكثر، أرسل رسالة أخرى واكتب فيها رقم المتابعة أعلاه.',
  },
  { key: 'contact.direct.title', group: 'contact', label: 'عنوان قسم الطرق الأخرى', defaultAr: 'طرق أخرى للتواصل' },
  { key: 'contact.direct.sub', group: 'contact', label: 'السطر الصغير جنب العنوان', defaultAr: 'دون إرسال رسالة' },
  { key: 'contact.route.manage.title', group: 'contact', label: 'كارت إدارة الحجز — العنوان', defaultAr: 'إدارة الحجز' },
  {
    key: 'contact.route.manage.text',
    group: 'contact',
    label: 'كارت إدارة الحجز — النص',
    defaultAr: 'إذا كان معك رقم الحجز ورمزه، يمكنك متابعة الحجز أو إلغاؤه بنفسك دون انتظار رد أحد.',
  },
  { key: 'contact.route.manage.link', group: 'contact', label: 'كارت إدارة الحجز — نص الرابط', defaultAr: 'افتح إدارة الحجز' },
  {
    key: 'contact.route.staff.title',
    group: 'contact',
    label: 'كارت دخول العيادات — العنوان',
    defaultAr: 'دخول العيادات والمعامل',
  },
  {
    key: 'contact.route.staff.text',
    group: 'contact',
    label: 'كارت دخول العيادات — النص',
    defaultAr: 'إذا كان لديك حساب مكان على ميعاد وكلمة المرور لا تعمل، فمدير المكان هو من يعيد ضبطها من صفحة الفريق.',
  },
  { key: 'contact.route.staff.link', group: 'contact', label: 'كارت دخول العيادات — نص الرابط', defaultAr: 'دخول الموظفين' },
  {
    key: 'contact.channel.whatsapp',
    group: 'contact',
    label: 'وصف قناة واتساب',
    defaultAr: 'الرقم نفسه على واتساب. أرسل رسالتك ومعه رقم المتابعة إن وُجد.',
  },
  { key: 'contact.channel.whatsapp.cta', group: 'contact', label: 'نص رابط واتساب', defaultAr: 'افتح واتساب' },
  {
    key: 'contact.channel.telegram',
    group: 'contact',
    label: 'وصف قناة تليجرام',
    defaultAr: 'راسلنا على تليجرام، واكتب رقم المتابعة إن كان لديك واحد.',
  },
  {
    key: 'contact.channel.phone',
    group: 'contact',
    label: 'وصف قناة التليفون',
    defaultAr: 'اتصل بنا في مواعيد العمل. وإذا لم يرد أحد، أرسل رسالة من النموذج وسنتصل بك على الرقم الذي تكتبه.',
  },
  {
    key: 'contact.channel.email',
    group: 'contact',
    label: 'وصف قناة الإيميل',
    defaultAr: 'لأي شكوى أو موضوع لا يندرج تحت الخيارات أعلاه. اكتب فيه رقم المتابعة إذا كنت قد أرسلت رسالة من هنا من قبل.',
  },
  { key: 'contact.channel.link', group: 'contact', label: 'وصف القناة من نوع رابط', defaultAr: 'صفحة أو حساب رسمي تابع لميعاد.' },
  // ——— الخصوصية
  { key: 'privacy.meta.title', group: 'privacy', label: 'عنوان الصفحة في جوجل', defaultAr: 'سياسة الخصوصية' },
  {
    key: 'privacy.meta.description',
    group: 'privacy',
    label: 'وصف الصفحة في جوجل',
    defaultAr: 'البيانات التي يجمعها ميعاد عند الحجز، ولماذا، ومن يطّلع عليها، والكوكيز، ومدة الاحتفاظ بها، وكيف تطلب حذفها. الإصدار ٢٫٠.',
  },
  { key: 'privacy.eyebrow', group: 'privacy', label: 'السطر الصغير فوق العنوان', defaultAr: 'الخصوصية وبياناتك' },
  { key: 'privacy.title', group: 'privacy', label: 'عنوان الصفحة', defaultAr: 'سياسة الخصوصية' },
  {
    key: 'privacy.intro',
    group: 'privacy',
    label: 'المقدمة تحت العنوان',
    defaultAr:
      'إيه البيانات اللي بناخدها عنك، وليه، ومين بيشوفها، وقد إيه بنحتفظ بيها، وإزاي تمسحها. بنتعامل مع بياناتك على أساس قانون حماية البيانات الشخصية المصري رقم ١٥١ لسنة ٢٠٢٠.',
  },
  {
    key: 'privacy.notice',
    group: 'privacy',
    label: 'سطر «إيه اللي اتغير» تحت التاريخ',
    defaultAr: 'النسخة ٢٫٠: نص جديد بالكامل بلغة أبسط، وفيه بند صريح عن الكوكيز والتخزين على جهازك، وحقوقك، ومدد الاحتفاظ.',
  },
  { key: 'privacy.other.label', group: 'privacy', label: 'نص رابط الصفحة التانية', defaultAr: 'اقرأ كمان شروط الاستخدام' },
  { key: 'privacy.b1.heading', group: 'privacy', label: '«مقدمة» — العنوان', defaultAr: 'مقدمة' },
  {
    key: 'privacy.b1.p1',
    group: 'privacy',
    label: '«مقدمة» — النص 1',
    defaultAr:
      'ميعاد منصة لحجز المواعيد في الأماكن الطبية بمطوبس والقرى اللي حواليها. الصفحة دي بتقولك بالظبط إيه البيانات اللي بناخدها عنك، وليه، ومين بيشوفها، وقد إيه بنحتفظ بيها، وإزاي تمسحها. بنتعامل مع بياناتك على أساس قانون حماية البيانات الشخصية المصري رقم ١٥١ لسنة ٢٠٢٠، وبنعتبر بيانات الحجز الصحية من البيانات الحساسة اللي لازم تتحمي أكتر.',
  },
  { key: 'privacy.b2.heading', group: 'privacy', label: '«١. مين إحنا» — العنوان', defaultAr: '١. مين إحنا' },
  {
    key: 'privacy.b2.p1',
    group: 'privacy',
    label: '«١. مين إحنا» — النص 1',
    defaultAr:
      'ميعاد مش عيادة ومش مستشفى. إحنا بنوصّلك بالعيادة وبنوصّل طلب حجزك لها، والخدمة الطبية نفسها بتقدمها العيادة. المسؤول عن بياناتك هو فريق ميعاد، مشغّل الموقع والتطبيق. التواصل معانا من صفحة «تواصل ودعم» على الموقع.',
  },
  {
    key: 'privacy.b3.heading',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — العنوان',
    defaultAr: '٢. البيانات اللي بناخدها لما تحجز',
  },
  {
    key: 'privacy.b3.p1',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — النص 1',
    defaultAr: 'بناخد أقل حاجة تخلّي الحجز يمشي:',
  },
  {
    key: 'privacy.b3.l1',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — سطر 1',
    defaultAr: 'اسمك.',
  },
  {
    key: 'privacy.b3.l2',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — سطر 2',
    defaultAr: 'رقم موبايلك.',
  },
  {
    key: 'privacy.b3.l3',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — سطر 3',
    defaultAr: 'الخدمة اللي اخترتها.',
  },
  {
    key: 'privacy.b3.l4',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — سطر 4',
    defaultAr: 'الميعاد اللي اخترته.',
  },
  {
    key: 'privacy.b3.l5',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — سطر 5',
    defaultAr: 'حالة الحجز (طلب، أو مؤكد، أو ملغي، أو تمت الزيارة).',
  },
  {
    key: 'privacy.b3.l6',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — سطر 6',
    defaultAr: 'ملاحظة قصيرة بيكتبها الاستقبال على الحجز، زي «محتاج كشف» أو «جاي مع والده».',
  },
  {
    key: 'privacy.b3.l7',
    group: 'privacy',
    label: '«٢. البيانات اللي بناخدها لما تحجز» — سطر 7',
    defaultAr: 'موافقتك على الحجز: النص اللي قرأته، وتاريخ موافقتك، والنسخة اللي وافقت عليها.',
  },
  {
    key: 'privacy.b4.heading',
    group: 'privacy',
    label: '«٣. حاجات اختيارية (مش مطلوبة والحجز بيكم» — العنوان',
    defaultAr: '٣. حاجات اختيارية (مش مطلوبة والحجز بيكمل من غيرها)',
  },
  {
    key: 'privacy.b4.p1',
    group: 'privacy',
    label: '«٣. حاجات اختيارية (مش مطلوبة والحجز بيكم» — النص 1',
    defaultAr:
      'لو حبيت، تقدر تكتب تاريخ ميلادك والنوع. بنستخدمهم في تقارير العيادة بس، عشان تعرف أعمار المرضى ونوعهم. مش مطلوبين، ومش بنرفض حجزك لو ماحبتش تكتبهم.',
  },
  {
    key: 'privacy.b5.heading',
    group: 'privacy',
    label: '«٤. حاجات بتتاخد لوحدها من غير ما تكتبها» — العنوان',
    defaultAr: '٤. حاجات بتتاخد لوحدها من غير ما تكتبها',
  },
  {
    key: 'privacy.b5.l1',
    group: 'privacy',
    label: '«٤. حاجات بتتاخد لوحدها من غير ما تكتبها» — سطر 1',
    defaultAr:
      'عنوان الشبكة (IP): بنستخدمه لمنع الحجز الوهمي والتكرار، وبنسجّل منه بصمة مشفّرة مش العنوان نفسه. عدّاد الطلبات بيتمسح بعد ربع ساعة.',
  },
  {
    key: 'privacy.b5.l2',
    group: 'privacy',
    label: '«٤. حاجات بتتاخد لوحدها من غير ما تكتبها» — سطر 2',
    defaultAr:
      'أرقام مجمعة: بنعدّ زيارات الصفحات العامة وعدد الضغطات على زرار الاتصال والواتساب والاتجاهات. دي أرقام مجمعة بس، ومفيهاش اسمك ولا رقمك، وبنجمعها بأداة إحصاء بدون كوكيز.',
  },
  {
    key: 'privacy.b5.l3',
    group: 'privacy',
    label: '«٤. حاجات بتتاخد لوحدها من غير ما تكتبها» — سطر 3',
    defaultAr: 'نماذج التواصل والشراكة وطلبات استلام الصفحات: الاسم، والموبايل، ونص الرسالة، عشان نرد عليك.',
  },
  { key: 'privacy.b6.heading', group: 'privacy', label: '«٥. حاجات مش بناخدها أبدًا» — العنوان', defaultAr: '٥. حاجات مش بناخدها أبدًا' },
  {
    key: 'privacy.b6.p1',
    group: 'privacy',
    label: '«٥. حاجات مش بناخدها أبدًا» — النص 1',
    defaultAr:
      'مفيش تشخيص، ولا تاريخ مرضي، ولا تحاليل، ولا أشعة، لأن المنصة بتحجز مواعيد بس ومش بتقدم خدمة طبية. ومش بنطلب الرقم القومي، ومفيش خانة في الحجز بتكتب فيها تفاصيل صحية. ومفيش تتبع إعلاني، ومفيش بيع بيانات، ومفيش مشاركة مع شركات إعلانات.',
  },
  { key: 'privacy.b7.heading', group: 'privacy', label: '«٦. بنستخدم بياناتك في إيه» — العنوان', defaultAr: '٦. بنستخدم بياناتك في إيه' },
  {
    key: 'privacy.b7.l1',
    group: 'privacy',
    label: '«٦. بنستخدم بياناتك في إيه» — سطر 1',
    defaultAr: 'نوصّل طلب الحجز للعيادة اللي اخترتها.',
  },
  {
    key: 'privacy.b7.l2',
    group: 'privacy',
    label: '«٦. بنستخدم بياناتك في إيه» — سطر 2',
    defaultAr: 'نأكد معاك الميعاد، ونبلغك لو اتغيّر أو اتلغى، ونفكّرك قبل الميعاد.',
  },
  {
    key: 'privacy.b7.l3',
    group: 'privacy',
    label: '«٦. بنستخدم بياناتك في إيه» — سطر 3',
    defaultAr: 'نعرّف العيادة مين جاي في الميعاد ده، عشان تستقبلك.',
  },
  {
    key: 'privacy.b7.l4',
    group: 'privacy',
    label: '«٦. بنستخدم بياناتك في إيه» — سطر 4',
    defaultAr: 'نحمي الموقع من الحجز الوهمي والإساءة، ونمنع حجز نفس الميعاد مرتين.',
  },
  {
    key: 'privacy.b7.l5',
    group: 'privacy',
    label: '«٦. بنستخدم بياناتك في إيه» — سطر 5',
    defaultAr: 'نحسب أرقام مجمعة عن استخدام الموقع عشان نطوّره.',
  },
  {
    key: 'privacy.b7.l6',
    group: 'privacy',
    label: '«٦. بنستخدم بياناتك في إيه» — سطر 6',
    defaultAr: 'نرد على طلباتك، وننفّذ أي التزام قانوني علينا.',
  },
  { key: 'privacy.b8.heading', group: 'privacy', label: '«٧. مين بيشوف بياناتك» — العنوان', defaultAr: '٧. مين بيشوف بياناتك' },
  {
    key: 'privacy.b8.l1',
    group: 'privacy',
    label: '«٧. مين بيشوف بياناتك» — سطر 1',
    defaultAr:
      'العيادة اللي حجزت عندها: بتشوف اسمك ورقم موبايلك والخدمة والميعاد، عشان تستقبلك وتكلمك لو حصل تغيير. موظف الاستقبال بيشوف حجوزات فرعه، والدكتور بيشوف حجوزات خدماته.',
  },
  {
    key: 'privacy.b8.l2',
    group: 'privacy',
    label: '«٧. مين بيشوف بياناتك» — سطر 2',
    defaultAr: 'إدارة ميعاد: بتوصل للبيانات للدعم وحل المشكلات بس، وكل دخول وكل تغيير بيتسجل في سجل تدقيق: مين، وإمتى، وإيه اللي اتغير.',
  },
  {
    key: 'privacy.b8.l3',
    group: 'privacy',
    label: '«٧. مين بيشوف بياناتك» — سطر 3',
    defaultAr:
      'مزوّدو الخدمة اللي بيشغّلوا الموقع: الاستضافة، وقاعدة البيانات، وأداة الإحصاءات، ومزوّد الدفع لو العيادة فعّلته، وخدمة تنبيهات المتصفح. دول بيتعاملوا مع البيانات لحسابنا وبضمانات حماية، ومش بيستخدموها لنفسهم.',
  },
  {
    key: 'privacy.b8.l4',
    group: 'privacy',
    label: '«٧. مين بيشوف بياناتك» — سطر 4',
    defaultAr: 'مفيش جهة تانية، إلا لو القانون أوجب علينا.',
  },
  {
    key: 'privacy.b9.heading',
    group: 'privacy',
    label: '«٨. عيادة تانية ما بتشوفش حاجة» — العنوان',
    defaultAr: '٨. عيادة تانية ما بتشوفش حاجة',
  },
  {
    key: 'privacy.b9.p1',
    group: 'privacy',
    label: '«٨. عيادة تانية ما بتشوفش حاجة» — النص 1',
    defaultAr:
      'عيادة ما تقدرش تشوف حجوزات عيادة تانية، ولا ملاحظات عيادة تانية. بيانات الحجز بتخص العيادة اللي حجزت عندها بس. والإحصائيات اللي بنعرضها للعيادة أرقام مجمعة، من غير أسماء ولا أرقام موبايل. ورقم موبايلك بيتقنّع في قوايم الإدارة (آخر ٣ أرقام)، وبيبان كامل في تفاصيل الحجز بس.',
  },
  { key: 'privacy.b10.heading', group: 'privacy', label: '«٩. التنبيهات والتذكير» — العنوان', defaultAr: '٩. التنبيهات والتذكير' },
  {
    key: 'privacy.b10.p1',
    group: 'privacy',
    label: '«٩. التنبيهات والتذكير» — النص 1',
    defaultAr:
      'بنبعتلك تنبيه على المتصفح أو التطبيق بتأكيد الحجز وللتذكير بالميعاد. التنبيهات دي ما بتحتويش على تفاصيل طبية، ولا على اسمك ولا رقمك في إشعار الجهاز. وتقدر توقف التنبيهات من جهازك في أي وقت.',
  },
  {
    key: 'privacy.b11.heading',
    group: 'privacy',
    label: '«١٠. سجل الزيارات وحساب المريض (مش مفعّلي» — العنوان',
    defaultAr: '١٠. سجل الزيارات وحساب المريض (مش مفعّلين حاليًا)',
  },
  {
    key: 'privacy.b11.p1',
    group: 'privacy',
    label: '«١٠. سجل الزيارات وحساب المريض (مش مفعّلي» — النص 1',
    defaultAr:
      'المنصة فيها إمكانية إن المريض يفتح سجل زياراته، وإن الدكتور يكتب ملاحظة قصيرة على الزيارة. الخدمتين دول مش مفعّلين دلوقتي. ولما يتفعّلوا، هيبقى لهم إشعار منفصل على صفحة الحجز، وملاحظة الدكتور هتتشوف من العيادة اللي كتبتها وإنت بس، وعيادة تانية ما هتشوفهاش أبدًا، والملاحظة بتتمسح مع الحجز.',
  },
  {
    key: 'privacy.b12.heading',
    group: 'privacy',
    label: '«١١. الكوكيز والتخزين على جهازك» — العنوان',
    defaultAr: '١١. الكوكيز والتخزين على جهازك',
  },
  {
    key: 'privacy.b12.p1',
    group: 'privacy',
    label: '«١١. الكوكيز والتخزين على جهازك» — النص 1',
    defaultAr: 'بنستخدم كوكيز ضرورية بس، مفيش كوكيز إعلانات ولا تتبع:',
  },
  {
    key: 'privacy.b12.l1',
    group: 'privacy',
    label: '«١١. الكوكيز والتخزين على جهازك» — سطر 1',
    defaultAr: 'كوكي الجلسة: بيخلّي دخولك شغال لو إنت من فريق عيادة أو عندك حساب مريض، وبيتشال لما تخرج.',
  },
  {
    key: 'privacy.b12.l2',
    group: 'privacy',
    label: '«١١. الكوكيز والتخزين على جهازك» — سطر 2',
    defaultAr: 'كوكي الحماية: بيمنع أي موقع تاني يبعت طلبات باسمك.',
  },
  {
    key: 'privacy.b12.l3',
    group: 'privacy',
    label: '«١١. الكوكيز والتخزين على جهازك» — سطر 3',
    defaultAr: 'كوكي الجهاز الموثوق: بيخلّي جهازك المفضّل يفتح ملفك من غير كود كل مرة، ومدته ٤٠٠ يوم، وتقدر تلغيه من ملفك في أي وقت.',
  },
  {
    key: 'privacy.b12.l4',
    group: 'privacy',
    label: '«١١. الكوكيز والتخزين على جهازك» — سطر 4',
    defaultAr:
      'وفيه كمان تخزين على جهازك (مش كوكي): اسمك ورقم موبايلك بيتحفظوا على جهازك عشان الحجز اللي بعده يبقى أسهل. تقدر تمسحهم من إعدادات المتصفح أو من «امسح بياناتي».',
  },
  {
    key: 'privacy.b13.heading',
    group: 'privacy',
    label: '«١٢. بنحتفظ بالبيانات قد إيه» — العنوان',
    defaultAr: '١٢. بنحتفظ بالبيانات قد إيه',
  },
  {
    key: 'privacy.b13.l1',
    group: 'privacy',
    label: '«١٢. بنحتفظ بالبيانات قد إيه» — سطر 1',
    defaultAr: 'بيانات الحجز: ٢٤ شهر من تاريخ الميعاد، وبعدها بتتمسح. المدة دي عشان نقدر نتابع أي شكوى أو خلاف أو نراجع سجل الحجوزات.',
  },
  {
    key: 'privacy.b13.l2',
    group: 'privacy',
    label: '«١٢. بنحتفظ بالبيانات قد إيه» — سطر 2',
    defaultAr: 'النسخ الاحتياطي اليومي: ٣٠ يوم، وبعدها بيتمسح تلقائيًا.',
  },
  {
    key: 'privacy.b13.l3',
    group: 'privacy',
    label: '«١٢. بنحتفظ بالبيانات قد إيه» — سطر 3',
    defaultAr: 'حساب العيادة أو الموظف: طول ما الحساب شغال، وبيتشال بعد ٩٠ يوم من إيقافه.',
  },
  {
    key: 'privacy.b13.l4',
    group: 'privacy',
    label: '«١٢. بنحتفظ بالبيانات قد إيه» — سطر 4',
    defaultAr: 'رسائل التواصل والشراكة وطلبات الاستلام: ١٢ شهر من آخر رد عليها، وبعدها بتتمسح.',
  },
  {
    key: 'privacy.b13.l5',
    group: 'privacy',
    label: '«١٢. بنحتفظ بالبيانات قد إيه» — سطر 5',
    defaultAr: 'أرقام الإحصاءات المجمعة اللي مفيهاش بيانات شخصية: ممكن تفضل محفوظة.',
  },
  { key: 'privacy.b14.heading', group: 'privacy', label: '«١٣. إزاي تمسح بياناتك» — العنوان', defaultAr: '١٣. إزاي تمسح بياناتك' },
  {
    key: 'privacy.b14.p1',
    group: 'privacy',
    label: '«١٣. إزاي تمسح بياناتك» — النص 1',
    defaultAr:
      'اللي بيتمسح: اسمك ورقم موبايلك من كل حجز. اللي بيفضل: الحجز نفسه في يوم العيادة من غير بياناتك، عشان أرقام العيادة تفضل صح. وبننفّذ الطلب ونرد عليك خلال ٣٠ يوم على الأكثر. ولو القانون بيلزمنا نحتفظ بسجل، بنقولك السبب.',
  },
  {
    key: 'privacy.b14.l1',
    group: 'privacy',
    label: '«١٣. إزاي تمسح بياناتك» — سطر 1',
    defaultAr: 'من التطبيق: «حجوزاتي»، وبعدها «الخصوصية وبياناتي»، وبعدها «امسح بياناتي».',
  },
  {
    key: 'privacy.b14.l2',
    group: 'privacy',
    label: '«١٣. إزاي تمسح بياناتك» — سطر 2',
    defaultAr: 'من الموقع: صفحة «حذف بياناتك» برقم الحجز ورمز الإدارة اللي وصلك، من غير ما تكلّم حد.',
  },
  {
    key: 'privacy.b14.l3',
    group: 'privacy',
    label: '«١٣. إزاي تمسح بياناتك» — سطر 3',
    defaultAr: 'لو مش معاك رقم الحجز أو الرمز: ابعت طلبك من صفحة «تواصل ودعم» على الموقع، واكتب اسمك ورقم الموبايل اللي حجزت بيه.',
  },
  { key: 'privacy.b15.heading', group: 'privacy', label: '«١٤. حقوقك» — العنوان', defaultAr: '١٤. حقوقك' },
  {
    key: 'privacy.b15.l1',
    group: 'privacy',
    label: '«١٤. حقوقك» — سطر 1',
    defaultAr: 'تعرف إيه البيانات المحفوظة عنك، وتاخد نسخة منها.',
  },
  {
    key: 'privacy.b15.l2',
    group: 'privacy',
    label: '«١٤. حقوقك» — سطر 2',
    defaultAr: 'تصحّح أي بيانات غلط أو ناقصة.',
  },
  {
    key: 'privacy.b15.l3',
    group: 'privacy',
    label: '«١٤. حقوقك» — سطر 3',
    defaultAr: 'تمسح بياناتك، أو تسحب موافقتك في أي وقت (مع ملاحظة إن سحبها معناه إننا مش هنقدر نكمّل حجز قائم).',
  },
  {
    key: 'privacy.b15.l4',
    group: 'privacy',
    label: '«١٤. حقوقك» — سطر 4',
    defaultAr: 'تعترض على معالجة معينة.',
  },
  {
    key: 'privacy.b15.l5',
    group: 'privacy',
    label: '«١٤. حقوقك» — سطر 5',
    defaultAr: 'تشتكي لمركز حماية البيانات الشخصية بوزارة الاتصالات وتكنولوجيا المعلومات لو حسيت إن حقك اتأذّى.',
  },
  {
    key: 'privacy.b15.l6',
    group: 'privacy',
    label: '«١٤. حقوقك» — سطر 6',
    defaultAr: 'بنرد على أي طلب من دول خلال ٣٠ يوم من التحقق من صاحب الطلب.',
  },
  { key: 'privacy.b16.heading', group: 'privacy', label: '«١٥. الأمان» — العنوان', defaultAr: '١٥. الأمان' },
  {
    key: 'privacy.b16.p1',
    group: 'privacy',
    label: '«١٥. الأمان» — النص 1',
    defaultAr:
      'الموقع شغال على HTTPS، وكلمات السر محفوظة مشفّرة، والوصول للبيانات محدود بالدور، وكل تغيير في الحجز بيتسجل في سجل تدقيق. مفيش نظام على الإنترنت آمن بنسبة ١٠٠٪، لكن لو حصل تسريب بيأثر على بياناتك، هنبلغك وهنبلغ الجهات المختصة زي ما القانون بيطلب.',
  },
  { key: 'privacy.b17.heading', group: 'privacy', label: '«١٦. وين بنخزّن البيانات» — العنوان', defaultAr: '١٦. وين بنخزّن البيانات' },
  {
    key: 'privacy.b17.p1',
    group: 'privacy',
    label: '«١٦. وين بنخزّن البيانات» — النص 1',
    defaultAr:
      'الموقع وقاعدة البيانات شغالين عند مزوّدين خارج مصر، فالبيانات بتتنقل وتتخزن خارج مصر لتشغيل الخدمة. بنختار مزوّدين عندهم ضمانات حماية، وبنقلّل الوصول لأقل عدد ممكن من الأشخاص.',
  },
  { key: 'privacy.b18.heading', group: 'privacy', label: '«١٧. الأطفال» — العنوان', defaultAr: '١٧. الأطفال' },
  {
    key: 'privacy.b18.p1',
    group: 'privacy',
    label: '«١٧. الأطفال» — النص 1',
    defaultAr: 'الخدمة مش موجّهة للأقل من ١٨ سنة. لو بتحجز لطفل، لازم تكون ولي أمره أو مفوّض من أهله.',
  },
  { key: 'privacy.b19.heading', group: 'privacy', label: '«١٨. تغييرات على السياسة» — العنوان', defaultAr: '١٨. تغييرات على السياسة' },
  {
    key: 'privacy.b19.p1',
    group: 'privacy',
    label: '«١٨. تغييرات على السياسة» — النص 1',
    defaultAr:
      'لو غيّرنا حاجة، بنحدّث الإصدار والتاريخ اللي فوق. ولو التغيير جوهري، بنكتب تنبيه واضح على الموقع قبل ما يسري، وبنحتفظ بالنسخة القديمة عشان أي حجز قديم يفضل مربوط بالنص اللي صاحبه قراه.',
  },
  { key: 'privacy.b20.heading', group: 'privacy', label: '«١٩. التواصل والشكاوى» — العنوان', defaultAr: '١٩. التواصل والشكاوى' },
  {
    key: 'privacy.b20.p1',
    group: 'privacy',
    label: '«١٩. التواصل والشكاوى» — النص 1',
    defaultAr:
      'التواصل معانا من صفحة «تواصل ودعم» على الموقع. وطلبات بياناتك (نسخة، تصحيح، مسح) بتمشي من صفحة «حذف بياناتك» أو من نفس النموذج. بنجاوب على أي سؤال عن بياناتك، وأي شكوى، خلال ٣٠ يوم.',
  },
  // ——— الشروط
  { key: 'terms.meta.title', group: 'terms', label: 'عنوان الصفحة في جوجل', defaultAr: 'شروط الاستخدام' },
  {
    key: 'terms.meta.description',
    group: 'terms',
    label: 'وصف الصفحة في جوجل',
    defaultAr:
      'شروط استخدام ميعاد: الحجز، والأسعار والدفع، ومعلومات الأماكن، ومسؤوليات العيادات، والتقييمات، والاستخدام الممنوع. الإصدار ٢٫٠.',
  },
  { key: 'terms.eyebrow', group: 'terms', label: 'السطر الصغير فوق العنوان', defaultAr: 'الشروط والأحكام' },
  { key: 'terms.title', group: 'terms', label: 'عنوان الصفحة', defaultAr: 'شروط الاستخدام' },
  {
    key: 'terms.intro',
    group: 'terms',
    label: 'المقدمة تحت العنوان',
    defaultAr:
      'إيه اللي بنقدمه، وإيه مسؤوليتنا ومسؤولية العيادة، والقواعد اللي بنعمل بيها في الحجز والدفع. ميعاد منصة حجز مواعيد، ومش مقدم خدمة طبية.',
  },
  {
    key: 'terms.notice',
    group: 'terms',
    label: 'سطر «إيه اللي اتغير» تحت التاريخ',
    defaultAr: 'النسخة ٢٫٠: نص جديد بالكامل بلغة أبسط، وفيه بند واضح عن التقييمات وحسابات العيادات وحدود المسؤولية.',
  },
  { key: 'terms.other.label', group: 'terms', label: 'نص رابط الصفحة التانية', defaultAr: 'اقرأ كمان سياسة الخصوصية' },
  { key: 'terms.b1.heading', group: 'terms', label: '«١. الخدمة اللي بنقدمها» — العنوان', defaultAr: '١. الخدمة اللي بنقدمها' },
  {
    key: 'terms.b1.p1',
    group: 'terms',
    label: '«١. الخدمة اللي بنقدمها» — النص 1',
    defaultAr:
      'ميعاد منصة إلكترونية للأماكن الطبية في مطوبس والقرى اللي حواليها: عيادات، ومعامل تحاليل، ومراكز أشعة، وصيدليات، ومستشفيات ووحدات صحية. بتقدر تبعت طلب حجز في العيادات اللي بتستقبل الحجز أونلاين، ومن غير ما تعمل حساب.',
  },
  {
    key: 'terms.b1.p2',
    group: 'terms',
    label: '«١. الخدمة اللي بنقدمها» — النص 2',
    defaultAr:
      'إحنا مش عيادة ومش مقدم خدمة طبية. الخدمة الطبية بتقدمها العيادة نفسها، وإحنا بنوصّلك بيها وبنوصّل طلبك لها. واستخدامك للموقع أو التطبيق أو إرسالك حجز معناه إنك موافق على الشروط دي وعلى سياسة الخصوصية.',
  },
  { key: 'terms.b2.heading', group: 'terms', label: '«٢. مش نصيحة طبية ومش طوارئ» — العنوان', defaultAr: '٢. مش نصيحة طبية ومش طوارئ' },
  {
    key: 'terms.b2.p1',
    group: 'terms',
    label: '«٢. مش نصيحة طبية ومش طوارئ» — النص 1',
    defaultAr: 'كل المعلومات في ميعاد، والمواعيد والأسعار والأوصاف، للاسترشاد بس، ومش بديل عن الكشف عند طبيب ولا عن رأي طبي متخصص.',
  },
  {
    key: 'terms.b2.p2',
    group: 'terms',
    label: '«٢. مش نصيحة طبية ومش طوارئ» — النص 2',
    defaultAr:
      'لو الحالة طارئة، اتصل بالإسعاف على ١٢٣ فورًا أو اتجه لأقرب مستشفى. الموقع مش وسيلة طوارئ، وإحنا مش بنتابع الرسائل على مدار الساعة.',
  },
  { key: 'terms.b3.heading', group: 'terms', label: '«٣. الحجز» — العنوان', defaultAr: '٣. الحجز' },
  {
    key: 'terms.b3.l1',
    group: 'terms',
    label: '«٣. الحجز» — سطر 1',
    defaultAr: 'الحجز مجاني للمريض، ومفيش أي مقابل على الحجز نفسه.',
  },
  {
    key: 'terms.b3.l2',
    group: 'terms',
    label: '«٣. الحجز» — سطر 2',
    defaultAr: 'الحجز بيفضل «طلب» لحد ما العيادة تأكده. الميعاد مش محجوز لك غير لما الحالة تبقى «الحجز مؤكد».',
  },
  {
    key: 'terms.b3.l3',
    group: 'terms',
    label: '«٣. الحجز» — سطر 3',
    defaultAr: 'اكتب اسمك ورقم موبايلك صح. الحجز باسم وهمي أو برقم غلط ممكن يتلغي، وهنبقى مش قادرين نبلغك لو حصل تغيير.',
  },
  {
    key: 'terms.b3.l4',
    group: 'terms',
    label: '«٣. الحجز» — سطر 4',
    defaultAr: 'ممنوع تعمل حجوزات وهمية أو تشغل مواعيد ومش ناوي تحضر. الحجوزات دي بتتلغي.',
  },
  {
    key: 'terms.b3.l5',
    group: 'terms',
    label: '«٣. الحجز» — سطر 5',
    defaultAr: 'احضر قبل الميعاد بقليل، وخد معاك اللي محتاجه للكشف.',
  },
  {
    key: 'terms.b3.l6',
    group: 'terms',
    label: '«٣. الحجز» — سطر 6',
    defaultAr: 'لو مش هتقدر تحضر، الغِ الحجز من رابط متابعة الحجز اللي وصلك، عشان الميعاد يتاح لغيرك.',
  },
  {
    key: 'terms.b3.l7',
    group: 'terms',
    label: '«٣. الحجز» — سطر 7',
    defaultAr: 'العيادة ممكن تغيّر الميعاد أو تلغيه لظرف طارئ، وهنبلغك على رقمك.',
  },
  { key: 'terms.b4.heading', group: 'terms', label: '«٤. الأسعار والدفع» — العنوان', defaultAr: '٤. الأسعار والدفع' },
  {
    key: 'terms.b4.p1',
    group: 'terms',
    label: '«٤. الأسعار والدفع» — النص 1',
    defaultAr: 'السعر اللي بيظهر هو اللي العيادة حددته، وممكن يتغير من غير إشعار. لو مفيش سعر ظاهر، اسأل العيادة قبل الزيارة.',
  },
  {
    key: 'terms.b4.p2',
    group: 'terms',
    label: '«٤. الأسعار والدفع» — النص 2',
    defaultAr:
      'الدفع كاش في العيادة، أو أونلاين لو العيادة فعّلت الخدمة دي. الدفع الأونلاين بيتم على صفحة شركة دفع مرخّصة، وإحنا مش بنشوف بيانات بطاقتك ولا بنخزّنها.',
  },
  {
    key: 'terms.b4.p3',
    group: 'terms',
    label: '«٤. الأسعار والدفع» — النص 3',
    defaultAr:
      'لو لغيت بعد الدفع الأونلاين، الاسترداد بيمشي حسب سياسة العيادة وقواعد شركة الدفع، وممكن ياخد كام يوم عمل لحد ما يظهر في حسابك.',
  },
  { key: 'terms.b5.heading', group: 'terms', label: '«٥. معلومات الأماكن» — العنوان', defaultAr: '٥. معلومات الأماكن' },
  {
    key: 'terms.b5.p1',
    group: 'terms',
    label: '«٥. معلومات الأماكن» — النص 1',
    defaultAr:
      'معلومات الأماكن (الأسماء والعناوين والتليفونات والمواعيد والتخصصات) اتجمعت من مصادر عامة ومن العيادات نفسها. بنحرص على دقتها وتحديثها، لكن ممكن تتغير من غير ما نعرف.',
  },
  {
    key: 'terms.b5.p2',
    group: 'terms',
    label: '«٥. معلومات الأماكن» — النص 2',
    defaultAr:
      'علامة «موثّق» معناها إن إدارة ميعاد راجعت الجهة، وهي مش ضمانة لنتيجة العلاج ولا لتوفر ميعاد. أكّد بالتليفون قبل ما تتوجه، خصوصًا في المواعيد والأسعار.',
  },
  { key: 'terms.b6.heading', group: 'terms', label: '«٦. مسؤوليات العيادة» — العنوان', defaultAr: '٦. مسؤوليات العيادة' },
  {
    key: 'terms.b6.l1',
    group: 'terms',
    label: '«٦. مسؤوليات العيادة» — سطر 1',
    defaultAr: 'صحة بياناتها: الاسم والعنوان والتليفون والمواعيد والخدمات والأسعار.',
  },
  {
    key: 'terms.b6.l2',
    group: 'terms',
    label: '«٦. مسؤوليات العيادة» — سطر 2',
    defaultAr: 'الالتزام بالمواعيد اللي بتأكدها، أو إبلاغ المريض لو حصل تغيير.',
  },
  {
    key: 'terms.b6.l3',
    group: 'terms',
    label: '«٦. مسؤوليات العيادة» — سطر 3',
    defaultAr: 'وجود التراخيص اللازمة لمزاولة النشاط، وصحة تراخيص الأطباء اللي فيها.',
  },
  {
    key: 'terms.b6.l4',
    group: 'terms',
    label: '«٦. مسؤوليات العيادة» — سطر 4',
    defaultAr: 'التعامل مع بيانات المرضى زي ما القانون بيطلب، وعدم استخدام بيانات الحجز في أي غرض تاني.',
  },
  { key: 'terms.b7.heading', group: 'terms', label: '«٧. التقييمات» — العنوان', defaultAr: '٧. التقييمات' },
  {
    key: 'terms.b7.p1',
    group: 'terms',
    label: '«٧. التقييمات» — النص 1',
    defaultAr:
      'مفيش تقييمات ظاهرة للزوار على الموقع دلوقتي، لا على صفحة المكان ولا على صفحة الدكتور. التقييمات موجودة جوه لوحة العيادة ولوحة الإدارة، وبتتكتب بعد زيارة فعلية.',
  },
  {
    key: 'terms.b7.p2',
    group: 'terms',
    label: '«٧. التقييمات» — النص 2',
    defaultAr:
      'ولما تظهر للزوار، هتكون بالقواعد دي: تقييم واحد لكل زيارة فعلية، وممنوع التقييم المزيف أو المسيء، ومفيش عيادة بتدفع مقابل ظهور تقييمات أحسن أو إزالة تقييم وحش. والإدارة تقدر تخفي تقييم مخالف، والقرار بيتسجل في سجل التدقيق.',
  },
  { key: 'terms.b8.heading', group: 'terms', label: '«٨. حسابات العيادات والموظفين» — العنوان', defaultAr: '٨. حسابات العيادات والموظفين' },
  {
    key: 'terms.b8.p1',
    group: 'terms',
    label: '«٨. حسابات العيادات والموظفين» — النص 1',
    defaultAr:
      'صاحب الحساب مسؤول عن سرية كلمة المرور وعن كل اللي بيتعمل من حسابه. أبلغنا فورًا لو حسيت إن حد تاني عرف كلمة المرور، وهنغيّرها. وإدارة ميعاد ممكن توقف أي حساب بيخالف الشروط دي أو بيستخدم البيانات في غير الغرض المسموح.',
  },
  { key: 'terms.b9.heading', group: 'terms', label: '«٩. الاستخدام الممنوع» — العنوان', defaultAr: '٩. الاستخدام الممنوع' },
  {
    key: 'terms.b9.l1',
    group: 'terms',
    label: '«٩. الاستخدام الممنوع» — سطر 1',
    defaultAr: 'حجوزات وهمية أو آلية، أو باسم ناس تانية من غير إذنهم.',
  },
  {
    key: 'terms.b9.l2',
    group: 'terms',
    label: '«٩. الاستخدام الممنوع» — سطر 2',
    defaultAr: 'سحب بيانات الموقع أو نسخها آليًا من غير إذن مكتوب مننا.',
  },
  {
    key: 'terms.b9.l3',
    group: 'terms',
    label: '«٩. الاستخدام الممنوع» — سطر 3',
    defaultAr: 'انتحال شخصية عيادة أو طبيب أو موظف، أو ادعاء ارتباط بميعاد على غير الحقيقة.',
  },
  {
    key: 'terms.b9.l4',
    group: 'terms',
    label: '«٩. الاستخدام الممنوع» — سطر 4',
    defaultAr: 'محاولة الدخول على حساب غيرك أو على جزء من الموقع مش مسموح لك بيه.',
  },
  {
    key: 'terms.b9.l5',
    group: 'terms',
    label: '«٩. الاستخدام الممنوع» — سطر 5',
    defaultAr: 'استخدام الموقع أو التطبيق في أي غرض مخالف للقانون المصري.',
  },
  { key: 'terms.b10.heading', group: 'terms', label: '«١٠. حدود المسؤولية» — العنوان', defaultAr: '١٠. حدود المسؤولية' },
  {
    key: 'terms.b10.p1',
    group: 'terms',
    label: '«١٠. حدود المسؤولية» — النص 1',
    defaultAr:
      'إحنا مسؤولين عن تشغيل الموقع والحجز نفسه. مش مسؤولين عن الخدمة الطبية، ولا عن نتيجة العلاج، ولا عن أي ضرر بيحصل جوه العيادة أو بسببها.',
  },
  {
    key: 'terms.b10.p2',
    group: 'terms',
    label: '«١٠. حدود المسؤولية» — النص 2',
    defaultAr: 'مسؤوليتنا في حدود القانون المصري، ومفيش بند في الشروط دي بيلغي حقوقك القانونية كمستهلك.',
  },
  { key: 'terms.b11.heading', group: 'terms', label: '«١١. تغييرات على الشروط» — العنوان', defaultAr: '١١. تغييرات على الشروط' },
  {
    key: 'terms.b11.p1',
    group: 'terms',
    label: '«١١. تغييرات على الشروط» — النص 1',
    defaultAr:
      'بنحدّث الشروط من وقت للتاني، وبنغيّر الإصدار والتاريخ اللي فوق. استمرارك في استخدام الموقع أو التطبيق بعد نشر التغيير معناه موافقتك على النسخة الجديدة.',
  },
  { key: 'terms.b12.heading', group: 'terms', label: '«١٢. القانون والمحاكم» — العنوان', defaultAr: '١٢. القانون والمحاكم' },
  {
    key: 'terms.b12.p1',
    group: 'terms',
    label: '«١٢. القانون والمحاكم» — النص 1',
    defaultAr:
      'الشروط دي خاضعة لقانون جمهورية مصر العربية، وأي نزاع بينا بيتحل قدام محاكم مصر. ولو بند من الشروط طلع باطل أو مش قابل للتطبيق، الباقي بيفضل ساري.',
  },
  { key: 'terms.b13.heading', group: 'terms', label: '«١٣. التواصل» — العنوان', defaultAr: '١٣. التواصل' },
  {
    key: 'terms.b13.p1',
    group: 'terms',
    label: '«١٣. التواصل» — النص 1',
    defaultAr: 'التواصل معانا من خلال صفحة «تواصل ودعم» على الموقع.',
  },
  // ——— حذف الحساب
  { key: 'delete.meta.title', group: 'delete-account', label: 'عنوان الصفحة في جوجل', defaultAr: 'حذف بياناتك' },
  {
    key: 'delete.meta.description',
    group: 'delete-account',
    label: 'وصف الصفحة في جوجل',
    defaultAr:
      'إزاي تمسح بياناتك من ميعاد: من التطبيق، أو من هنا برقم الحجز ورمز الإدارة، أو بطلب على الإيميل، وإيه اللي بيتمسح وإيه اللي بيفضل.',
  },
  { key: 'delete.eyebrow', group: 'delete-account', label: 'السطر الصغير فوق العنوان', defaultAr: 'الخصوصية وبياناتك' },
  { key: 'delete.title', group: 'delete-account', label: 'عنوان الصفحة', defaultAr: 'حذف بياناتك' },
  { key: 'delete.updated', group: 'delete-account', label: 'سطر آخر تحديث', defaultAr: 'آخر تحديث: 10 ديسمبر 2026' },
  {
    key: 'delete.intro',
    group: 'delete-account',
    label: 'المقدمة تحت العنوان',
    defaultAr:
      'الصفحة دي هي طريق حذف البيانات لتطبيق وموقع «ميعاد». تقدر تمسح بياناتك بنفسك في دقيقة من التطبيق أو من هنا، ولو مش معاك بيانات الحجز تبعت لنا طلب على الإيميل وبننفذه.',
  },
  { key: 'delete.s1.title', group: 'delete-account', label: '١) من جوه التطبيق — العنوان', defaultAr: '١) الأسرع: من جوه التطبيق' },
  { key: 'delete.s1.li1.label', group: 'delete-account', label: '١) أول سطر — الكلمة الغامقة', defaultAr: 'لو إنت مريض:' },
  {
    key: 'delete.s1.li1.text',
    group: 'delete-account',
    label: '١) أول سطر — النص',
    defaultAr:
      'افتح التطبيق ← «حجوزاتي» ← «الخصوصية وبياناتي» ← «امسح بياناتي». بيمسح اسمك ورقم موبايلك من كل حجز محفوظ على الموبايل ده، ويوقف أي رسالة تذكير لسه مابعتتش.',
  },
  { key: 'delete.s1.li2.label', group: 'delete-account', label: '١) تاني سطر — الكلمة الغامقة', defaultAr: 'لو إنت عيادة أو موظف:' },
  {
    key: 'delete.s1.li2.text',
    group: 'delete-account',
    label: '١) تاني سطر — النص',
    defaultAr: 'افتح التطبيق ← «الحساب» ← «حذف حسابي». بيتشال حسابك ودخولك وكل الجلسات المفتوحة، وبيانات العيادة وحجوزاتها بتفضل زي ما هي.',
  },
  { key: 'delete.s2.title', group: 'delete-account', label: '٢) امسح من هنا — العنوان', defaultAr: '٢) من غير التطبيق: امسح بنفسك من هنا' },
  {
    key: 'delete.s2.p1',
    group: 'delete-account',
    label: '٢) النص',
    defaultAr:
      'المريض مش بيعمل حساب عندنا، فإثبات إن البيانات بتاعتك هو رقم الحجز ورمز الإدارة اللي وصلك مع الحجز. لو معاك الاتنين، امسح بياناتك من هنا على طول، من غير ما تكلّم حد.',
  },
  { key: 'delete.s3.title', group: 'delete-account', label: '٣) مش معاك الرقم — العنوان', defaultAr: '٣) لو مش معاك رقم الحجز أو الرمز' },
  {
    key: 'delete.s3.p1',
    group: 'delete-account',
    label: '٣) النص',
    defaultAr:
      'ابعت لنا طلب على {email}، واكتب فيه اسمك ورقم الموبايل اللي حجزت بيه، ورقم الحجز لو معاك. بنتحقق من الطلب وبنمسح البيانات خلال ٣٠ يوم على الأكثر، وبنرد عليك على نفس الإيميل.',
  },
  { key: 'delete.s3.cta', group: 'delete-account', label: '٣) نص الزرار', defaultAr: 'افتح رسالة طلب الحذف جاهزة' },
  {
    key: 'delete.s3.note',
    group: 'delete-account',
    label: '٣) الملاحظة تحت الزرار',
    defaultAr: 'الرابط بيفتح برنامج الإيميل عندك برسالة مكتوبة، ومحتاج تبعت الرسالة بنفسك بعد ما تكمّل بياناتك.',
  },
  { key: 'delete.s4.title', group: 'delete-account', label: 'إيه اللي بيتمسح — العنوان', defaultAr: 'إيه اللي بيتمسح' },
  {
    key: 'delete.s4.li1',
    group: 'delete-account',
    label: 'إيه اللي بيتمسح — سطر ١',
    defaultAr: 'اسمك من الحجز (بيتحول لـ«محذوف») ورقم موبايلك (بيتشال ويستبدل برقم مش صالح، ومحدش يقدر يتصل بيه أو يبعتله).',
  },
  {
    key: 'delete.s4.li2',
    group: 'delete-account',
    label: 'إيه اللي بيتمسح — سطر ٢',
    defaultAr: 'ملف المريض اللي فيه اسمك ورقمك، لو مفيش حجز تاني بيشاور عليه.',
  },
  {
    key: 'delete.s4.li3',
    group: 'delete-account',
    label: 'إيه اللي بيتمسح — سطر ٣',
    defaultAr: 'اسمك من إشعارات العيادة، وعنوان الرسائل في سجل الرسائل، وأي رسالة تذكير لسه مابعتتش بتتلغي.',
  },
  {
    key: 'delete.s4.li4',
    group: 'delete-account',
    label: 'إيه اللي بيتمسح — سطر ٤',
    defaultAr: 'بيانات التحقق من الرقم (كود التحقق) والموافقة المرتبطة بالرقم.',
  },
  { key: 'delete.s5.title', group: 'delete-account', label: 'إيه اللي بيفضل — العنوان', defaultAr: 'إيه اللي بيفضل، وليه' },
  {
    key: 'delete.s5.li1',
    group: 'delete-account',
    label: 'إيه اللي بيفضل — سطر ١',
    defaultAr: 'الحجز نفسه بيفضل عند العيادة برقمه وميعاده وحالته، من غير اسمك ورقمك، عشان سجلات العيادة والمواعيد.',
  },
  {
    key: 'delete.s5.li2',
    group: 'delete-account',
    label: 'إيه اللي بيفضل — سطر ٢',
    defaultAr: 'سجل تدقيق بيقول إن البيانات اتمسحت، من غير أي بيانات شخصية فيه.',
  },
  {
    key: 'delete.s5.li3',
    group: 'delete-account',
    label: 'إيه اللي بيفضل — سطر ٣',
    defaultAr: 'مدة الاحتفاظ بحجوزات العيادة زي ما هي مكتوبة في {privacy}، وأقصاها ٢٤ شهر من تاريخ الميعاد.',
  },
  {
    key: 'delete.s5.li4',
    group: 'delete-account',
    label: 'إيه اللي بيفضل — سطر ٤',
    defaultAr: 'الحجز الجاي مش بيتلغي بمسح البيانات. لو مش هتروح، الغيه الأول من «حجوزاتي» أو من صفحة {booking}.',
  },
  { key: 'delete.s6.title', group: 'delete-account', label: 'حساب عيادة — العنوان', defaultAr: 'حساب عيادة أو موظف' },
  {
    key: 'delete.s6.p1',
    group: 'delete-account',
    label: 'حساب عيادة — النص ١',
    defaultAr:
      'الحذف من التطبيق بيشيل حسابك ودخولك وكل الجلسات المفتوحة على كل الأجهزة. ولو مش قادر تدخل، ابعت طلب من الإيميل اللي فوق وهنمسح الحساب بعد التحقق من إنه حسابك.',
  },
  {
    key: 'delete.s6.p2',
    group: 'delete-account',
    label: 'حساب عيادة — النص ٢',
    defaultAr:
      'استثناء واحد: لو إنت المالك الوحيد لعيادة فيها حجوزات جاية، الحذف بيتمنع لأن العيادة هتفضل من غير مالك. في الحالة دي بنقولك بالعربي إنك تنقل ملكية العيادة لحد تاني أو تكلمنا، ومفيش أي حاجة بتتمسح قبل كده.',
  },
  { key: 'delete.s7.title', group: 'delete-account', label: 'التواصل — العنوان', defaultAr: 'التواصل معانا' },
  {
    key: 'delete.s7.p1',
    group: 'delete-account',
    label: 'التواصل — النص',
    defaultAr: 'لأي سؤال عن البيانات أو عن الصفحة دي، ابعت على {email}. بنرد على كل رسالة.',
  },
  { key: 'delete.s7.privacy', group: 'delete-account', label: 'التواصل — نص رابط الخصوصية', defaultAr: 'اقرأ سياسة الخصوصية' },
  { key: 'delete.s7.terms', group: 'delete-account', label: 'التواصل — نص رابط الشروط', defaultAr: 'اقرأ شروط الاستخدام' },
  { key: 'delete.link.booking', group: 'delete-account', label: 'نص رابط إدارة الحجز', defaultAr: 'إدارة الحجز' },
  // ——— إطارات الرئيسية
  { key: 'home.slots.title.today', group: 'home', label: 'مواعيد النهاردة — العنوان', defaultAr: 'مواعيد متاحة النهاردة' },
  { key: 'home.slots.title.next', group: 'home', label: 'أقرب مواعيد — العنوان', defaultAr: 'أقرب مواعيد متاحة' },
  { key: 'home.slots.more', group: 'home', label: 'رابط «كل المواعيد»', defaultAr: 'كل المواعيد' },
  {
    key: 'home.slots.sub.today',
    group: 'home',
    label: 'مواعيد النهاردة — السطر تحت العنوان',
    defaultAr: 'المواعيد محسوبة من جدول كل عيادة وبتتحدّث لوحدها. اختار الوقت وهتكمل الحجز في خطوتين، برقم موبايلك بس.',
  },
  {
    key: 'home.slots.sub.next',
    group: 'home',
    label: 'أقرب مواعيد — السطر تحت العنوان',
    defaultAr: 'مفيش مواعيد فاضية النهاردة. دي أقرب المواعيد اللي عندنا، وبتتحدَّث لوحدها.',
  },
  {
    key: 'home.slots.note',
    group: 'home',
    label: 'مواعيد — الملاحظة تحت القايمة',
    defaultAr: 'العيادات اللي مش بتفتح الحجز أونلاين مش بتظهر هنا؛ مواعيدها في صفحتها في الدليل مع رقمها.',
  },
  { key: 'home.specialties.title', group: 'home', label: 'التخصصات — العنوان', defaultAr: 'التخصصات' },
  {
    key: 'home.specialties.sub',
    group: 'home',
    label: 'التخصصات — السطر تحت العنوان',
    defaultAr: 'اختر التخصص لعرض المنشآت المتاحة فيه داخل مطوبس وقُراها.',
  },
  { key: 'home.specialties.empty', group: 'home', label: 'التخصصات — كلمة التخصص الفاضي', defaultAr: 'مفيش دلوقتي' },
  { key: 'home.openNow.title.open', group: 'home', label: 'مفتوح الآن — العنوان وقت الفتح', defaultAr: 'مفتوح الآن' },
  { key: 'home.openNow.title.later', group: 'home', label: 'مفتوح الآن — العنوان بعد الإغلاق', defaultAr: 'تفتح لاحقًا اليوم' },
  {
    key: 'home.openNow.sub.open',
    group: 'home',
    label: 'مفتوح الآن — السطر تحت العنوان',
    defaultAr: '{count} مكانًا في الدليل مواعيد عملها منشورة عندنا. هذه المفتوح منها الآن.',
  },
  {
    key: 'home.openNow.sub.later',
    group: 'home',
    label: 'مفتوح الآن — السطر بعد الإغلاق',
    defaultAr: 'لا يوجد مكان منشور المواعيد مفتوح الآن. هذه أقرب الأماكن التي تفتح.',
  },
  {
    key: 'home.openNow.note',
    group: 'home',
    label: 'مفتوح الآن — الملاحظة تحت القايمة',
    defaultAr: 'المواعيد من مصادر منشورة. الأماكن التي لم تُنشر مواعيدها لا تظهر هنا. اتصل بالمكان قبل الذهاب.',
  },
  { key: 'home.offers.title', group: 'home', label: 'العروض — العنوان', defaultAr: 'عروض سارية' },
  {
    key: 'home.offers.sub',
    group: 'home',
    label: 'العروض — السطر تحت العنوان',
    defaultAr: 'عروض منشآت معلَّمة، بأسعار وتواريخ انتهاء معلنة.',
  },
  { key: 'home.offers.ends', group: 'home', label: 'كارت العرض — سطر الانتهاء', defaultAr: 'ينتهي في {date}' },
  { key: 'home.offers.book', group: 'home', label: 'كارت العرض — الزرار', defaultAr: 'احجز' },
  { key: 'home.partner.title', group: 'home', label: 'قسم الشراكة — العنوان الافتراضي', defaultAr: 'أضف منشأتك إلى الدليل' },
  { key: 'home.best.title', group: 'home', label: 'الأفضل عندنا — العنوان', defaultAr: 'الأفضل عندنا' },
  { key: 'home.best.rating', group: 'home', label: 'تقييم الرأي لقارئ الشاشة', defaultAr: '{rating} من ٥' },
  { key: 'home.featured.title', group: 'home', label: 'المتميزين — العنوان', defaultAr: 'المتميزين' },
  { key: 'home.featured.more', group: 'home', label: 'رابط «كل الأماكن»', defaultAr: 'كل الأماكن' },
  { key: 'home.stats.aria', group: 'home', label: 'الأرقام — الوصف لقارئ الشاشة', defaultAr: 'أرقام الدليل' },
  {
    key: 'home.stats.bookings',
    group: 'home',
    label: 'الأرقام — سطر الحجوزات',
    defaultAr: '{count} حجزًا مؤكدًا هذا الشهر. الرقم يُعرض بعد أن يتجاوز {min} حجوزات، ولا يُعرض أصغر من ذلك.',
  },
  // ——— مسار الحجز
  { key: 'book.empty.title', group: 'book', label: 'مفيش خدمة — العنوان', defaultAr: 'اختر الخدمة أولًا' },
  {
    key: 'book.empty.body',
    group: 'book',
    label: 'مفيش خدمة — النص',
    defaultAr: 'الحجز يبدأ من خدمة: ابحث عن التخصص أو اسم المكان، ثم اختر الخدمة والميعاد.',
  },
  { key: 'book.empty.cta', group: 'book', label: 'مفيش خدمة — الزرار', defaultAr: 'ابحث عن خدمة' },
  { key: 'book.receipt.confirmed', group: 'book', label: 'إيصال الحجز — العنوان لما يتأكد', defaultAr: 'تم تأكيد الحجز' },
  { key: 'book.receipt.requested', group: 'book', label: 'إيصال الحجز — العنوان لما يكون طلب', defaultAr: 'استلمنا طلب الحجز' },
  { key: 'book.receipt.visit', group: 'book', label: 'إيصال الحجز — سطر الميعاد', defaultAr: 'ميعاد الزيارة:' },
  { key: 'book.receipt.requestedDay', group: 'book', label: 'إيصال الحجز — سطر اليوم المطلوب', defaultAr: 'اليوم المطلوب (غير مؤكد بعد):' },
  {
    key: 'book.receipt.finalNote',
    group: 'book',
    label: 'إيصال الحجز — ملاحظة تأكيد العيادة',
    defaultAr: 'الميعاد النهائي بتأكده العيادة على رقمك.',
  },
  { key: 'book.receipt.mine', group: 'book', label: 'إيصال الحجز — زرار حجوزاتي', defaultAr: 'حجوزاتي · افتح الحجز دون رمز' },
  {
    key: 'book.receipt.saved',
    group: 'book',
    label: 'إيصال الحجز — سطر الحفظ على الجهاز',
    defaultAr: 'الحجز محفوظ على هذا الجهاز، ويمكنك فتحه من «إدارة الحجز» دون كتابة الرمز مرة أخرى.',
  },
  { key: 'book.receipt.copy', group: 'book', label: 'إيصال الحجز — زرار النسخ', defaultAr: 'انسخ بيانات الحجز' },
  {
    key: 'book.receipt.sharePrivate',
    group: 'book',
    label: 'إيصال الحجز — زرار المشاركة الخاصة',
    defaultAr: 'مشاركة بيانات الإدارة الخاصة',
  },
  {
    key: 'book.receipt.shareWarn',
    group: 'book',
    label: 'إيصال الحجز — تحذير المشاركة',
    defaultAr: 'المشاركة الخاصة تتضمن رمز الإدارة، وتتيح لمن يستلمها تغيير الحجز أو إلغاءه. شاركها مع شخص موثوق فقط.',
  },
  {
    key: 'book.receipt.manage',
    group: 'book',
    label: 'إيصال الحجز — زرار إدارة الحجز',
    defaultAr: 'افتح صفحة إدارة الحجز (لتغيير الميعاد أو الإلغاء)',
  },
  { key: 'book.receipt.whatsapp', group: 'book', label: 'إيصال الحجز — زرار واتساب', defaultAr: 'أرسل رقم الحجز على واتساب' },
  { key: 'book.receipt.pay', group: 'book', label: 'إيصال الحجز — زرار الدفع', defaultAr: 'ادفع {amount} جنيه الآن' },
  {
    key: 'book.receipt.payWindow',
    group: 'book',
    label: 'إيصال الحجز — مدة الدفع',
    defaultAr: 'يُلغى الحجز إذا لم يتم الدفع خلال {minutes} دقيقة. وإذا دفعت ثم أردت الإلغاء، ستتواصل معك العيادة لرد المبلغ.',
  },
  { key: 'book.receipt.cash', group: 'book', label: 'إيصال الحجز — الدفع في العيادة', defaultAr: 'الدفع نقدًا في العيادة.' },
  {
    key: 'book.receipt.waOnlyRef',
    group: 'book',
    label: 'إيصال الحجز — ملاحظة رسالة واتساب',
    defaultAr: 'رسالة واتساب تحمل رقم الحجز فقط. رمز الإدارة سري ولا يُرسل فيها.',
  },
  {
    key: 'book.receipt.keepNow',
    group: 'book',
    label: 'إيصال الحجز — ملاحظة حفظ الرمز',
    defaultAr:
      'احفظ الرقم والرمز الآن. يظهر الرمز مرة واحدة، وبه يمكنك إلغاء الحجز أو متابعته من صفحة إدارة الحجز. وإذا فُقد، تواصل مع العيادة.',
  },
  { key: 'book.share.title', group: 'book', label: 'نص المشاركة — عنوان البيانات', defaultAr: 'بيانات حجز خاصة' },
  { key: 'book.share.opened', group: 'book', label: 'رسالة بعد فتح المشاركة', defaultAr: 'تم فتح خيارات المشاركة.' },
  { key: 'book.share.copied', group: 'book', label: 'رسالة بعد النسخ', defaultAr: 'تم نسخ بيانات الحجز والرابط. احفظها في مكان خاص.' },
  {
    key: 'book.share.failed',
    group: 'book',
    label: 'رسالة فشل النسخ',
    defaultAr: 'لم نتمكن من النسخ أو المشاركة. احفظ الرقم والرمز في مكان خاص.',
  },
  // ——— مسار الحجز (الاستكمال)
  { key: 'book.phone.empty', group: 'book', label: 'رقم الموبايل — رسالة إنه فاضي', defaultAr: 'اكتب رقم الموبايل.' },
  {
    key: 'book.phone.invalid',
    group: 'book',
    label: 'رقم الموبايل — رسالة إنه ناقص',
    defaultAr: 'الرقم ده ناقص. اكتب رقم موبايل صحيح زي 01012345678.',
  },
  { key: 'book.code.sent', group: 'book', label: 'التحقق — بعتنا الرمز', defaultAr: 'أرسلنا رمزًا إلى رقمك. اكتبه هنا.' },
  {
    key: 'book.code.telegram',
    group: 'book',
    label: 'التحقق — خطوات تليجرام',
    defaultAr: 'افتح بوت تليجرام وشارك رقمك مرة واحدة، ثم عُد واطلب الرمز.',
  },
  { key: 'book.code.tooMany', group: 'book', label: 'التحقق — طلبات كثيرة', defaultAr: 'طلبات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.' },
  {
    key: 'book.code.sendFailed',
    group: 'book',
    label: 'التحقق — فشل الإرسال',
    defaultAr: 'لم نتمكن من إرسال الرمز. راجع الرقم وحاول مرة أخرى.',
  },
  { key: 'book.code.confirmed', group: 'book', label: 'التحقق — تم التأكيد', defaultAr: 'تم تأكيد الرقم.' },
  { key: 'book.code.wrong', group: 'book', label: 'التحقق — رمز غلط', defaultAr: 'الرمز غير صحيح أو منتهي الصلاحية.' },
  {
    key: 'book.error.consentUpdated',
    group: 'book',
    label: 'خطأ — نص الموافقة اتغيّر',
    defaultAr: 'تم تحديث نص الموافقة. اقرأ النص الجديد ووافق عليه من جديد.',
  },
  { key: 'book.error.consentRequired', group: 'book', label: 'خطأ — الموافقة مطلوبة', defaultAr: 'يجب الموافقة على الملخص قبل الحجز.' },
  { key: 'book.error.slotTaken', group: 'book', label: 'خطأ — الميعاد اتحجز', defaultAr: 'تم حجز هذا الميعاد. اختر ميعادًا آخر.' },
  {
    key: 'book.error.limit',
    group: 'book',
    label: 'خطأ — حد الحجوزات',
    defaultAr: 'بلغت الحد الأقصى من الحجوزات على هذا الرقم. تواصل مع العيادة.',
  },
  { key: 'book.error.verifyExpired', group: 'book', label: 'خطأ — التحقق انتهى', defaultAr: 'انتهت صلاحية التحقق. اطلب رمزًا جديدًا.' },
  { key: 'book.error.generic', group: 'book', label: 'خطأ — الحجز ما تمّ', defaultAr: 'لم نتمكن من إتمام الحجز. راجع البيانات.' },
  { key: 'book.other.label', group: 'book', label: 'بحجز لحد تاني — العنوان', defaultAr: 'بحجز لحد تاني (والدي، والدتي، ابني…)' },
  {
    key: 'book.other.hint',
    group: 'book',
    label: 'بحجز لحد تاني — الشرح',
    defaultAr: 'اكتب اسم ورقم اللي هيروح العيادة. التأكيد وكارت الحجز هيفضلوا معاك إنت، وتعرضهم هناك.',
  },
  { key: 'book.field.name', group: 'book', label: 'الاسم — العنوان', defaultAr: 'الاسم' },
  { key: 'book.field.nameOther', group: 'book', label: 'اسم اللي هيحضر — العنوان', defaultAr: 'اسم اللي هيحضر' },
  { key: 'book.field.birth', group: 'book', label: 'تاريخ الميلاد — العنوان', defaultAr: 'تاريخ الميلاد (اختياري)' },
  {
    key: 'book.field.birthHint',
    group: 'book',
    label: 'تاريخ الميلاد — الشرح',
    defaultAr: 'لو حبيت، اكتب تاريخ الميلاد والنوع — بيساعدوا العيادة في تقاريرها، والحجز بيكمل من غيرهم عادي.',
  },
  { key: 'book.field.gender', group: 'book', label: 'النوع — العنوان', defaultAr: 'النوع (اختياري)' },
  { key: 'book.gender.none', group: 'book', label: 'النوع — بدون تحديد', defaultAr: 'بدون تحديد' },
  { key: 'book.gender.female', group: 'book', label: 'النوع — أنثى', defaultAr: 'أنثى' },
  { key: 'book.gender.male', group: 'book', label: 'النوع — ذكر', defaultAr: 'ذكر' },
  { key: 'book.field.phone', group: 'book', label: 'رقم الموبايل — العنوان', defaultAr: 'رقم الموبايل' },
  { key: 'book.field.phoneOther', group: 'book', label: 'رقم موبايل اللي هيحضر — العنوان', defaultAr: 'رقم موبايل اللي هيحضر' },
  { key: 'book.sendCode', group: 'book', label: 'زرار إرسال رمز التحقق', defaultAr: 'أرسل رمز التحقق' },
  { key: 'book.field.code', group: 'book', label: 'رمز التحقق — العنوان', defaultAr: 'رمز التحقق (6 أرقام)' },
  { key: 'book.verify', group: 'book', label: 'زرار التحقق', defaultAr: 'تحقق' },
  { key: 'book.hint.serviceNotLoaded', group: 'book', label: 'تلميح — الخدمة مش محمّلة', defaultAr: 'الخدمة مش محمّلة. حدّث الصفحة.' },
  { key: 'book.hint.fillAndVerify', group: 'book', label: 'تلميح — اكتب وتحقق', defaultAr: 'اكتب اسمك ورقمك وتحقق منه لإكمال الحجز.' },
  { key: 'book.hint.pickSlot', group: 'book', label: 'تلميح — اختر ميعاد', defaultAr: 'اختر ميعادًا.' },
  { key: 'book.hint.consentNotLoaded', group: 'book', label: 'تلميح — نص الموافقة مش محمّل', defaultAr: 'نص الموافقة مش محمّل. حدّث الصفحة.' },
  { key: 'book.consent.title', group: 'book', label: 'الموافقة — العنوان الافتراضي', defaultAr: 'قبل تأكيد الحجز' },
  { key: 'book.consent.loading', group: 'book', label: 'الموافقة — جاري التحميل', defaultAr: 'جارٍ تحميل نص الموافقة...' },
  {
    key: 'book.consent.failed',
    group: 'book',
    label: 'الموافقة — فشل التحميل',
    defaultAr: 'لم نتمكن من تحميل نص الموافقة. حدّث الصفحة لإكمال الحجز.',
  },
  { key: 'book.submit.confirm', group: 'book', label: 'زرار الحجز — تأكيد', defaultAr: 'تأكيد الحجز' },
  { key: 'book.submit.request', group: 'book', label: 'زرار الحجز — طلب', defaultAr: 'أرسل طلب الحجز' },
  { key: 'book.openTelegram', group: 'book', label: 'زرار فتح تليجرام', defaultAr: 'افتح بوت تليجرام' },
  { key: 'book.page.title', group: 'book', label: 'عنوان الصفحة', defaultAr: 'احجز ميعادك' },
  { key: 'book.loading', group: 'book', label: 'سطر التحميل', defaultAr: 'جارٍ التحميل...' },
  // ——— مسار الحجز (الملخص والمواعيد والدفع)
  { key: 'book.unspecified', group: 'book', label: 'كلمة «غير محدد»', defaultAr: 'غير محدد' },
  { key: 'book.receipt.reference', group: 'book', label: 'إيصال الحجز — كلمة رقم الحجز', defaultAr: 'رقم الحجز:' },
  { key: 'book.receipt.manageCode', group: 'book', label: 'إيصال الحجز — كلمة رمز الإدارة', defaultAr: 'رمز الإدارة:' },
  { key: 'book.summary.aria', group: 'book', label: 'ملخص الحجز — الوصف لقارئ الشاشة', defaultAr: 'الخدمة والعيادة' },
  { key: 'book.summary.service', group: 'book', label: 'ملخص الحجز — الخدمة', defaultAr: 'الخدمة:' },
  { key: 'book.summary.clinic', group: 'book', label: 'ملخص الحجز — العيادة', defaultAr: 'العيادة:' },
  { key: 'book.summary.address', group: 'book', label: 'ملخص الحجز — العنوان', defaultAr: 'العنوان:' },
  { key: 'book.summary.directions', group: 'book', label: 'ملخص الحجز — رابط الاتجاهات', defaultAr: 'الاتجاهات على الخريطة' },
  { key: 'book.summary.before', group: 'book', label: 'ملخص الحجز — قبل الزيارة', defaultAr: 'قبل الزيارة:' },
  {
    key: 'book.missing.title',
    group: 'book',
    label: 'الخدمة غير متاحة — العنوان',
    defaultAr: 'هذه الخدمة غير موجودة أو غير متاحة للحجز الآن',
  },
  {
    key: 'book.missing.body',
    group: 'book',
    label: 'الخدمة غير متاحة — النص',
    defaultAr: 'قد يكون الرابط قديمًا أو أُزيلت الخدمة. حاول البحث عنها مرة أخرى.',
  },
  { key: 'book.missing.cta', group: 'book', label: 'الخدمة غير متاحة — الزرار', defaultAr: 'ابحث عن خدمة أخرى' },
  { key: 'book.phoneOnly.title', group: 'book', label: 'الحجز بالتليفون — العنوان', defaultAr: 'تُقدَّم هذه الخدمة بالتواصل مع المكان' },
  { key: 'book.phoneOnly.body', group: 'book', label: 'الحجز بالتليفون — النص', defaultAr: 'لا يوجد حجز إلكتروني لهذه الخدمة.' },
  { key: 'book.mode.direct', group: 'book', label: 'طريقة الحجز — مباشر', defaultAr: 'حجز مباشر: اختر اليوم والميعاد.' },
  {
    key: 'book.mode.request',
    group: 'book',
    label: 'طريقة الحجز — طلب',
    defaultAr: 'طلب حجز: اختر اليوم المناسب، وسيتصل بك المكان لتأكيد الوقت.',
  },
  { key: 'book.pickDay', group: 'book', label: 'سطر «اختر اليوم»', defaultAr: 'اختر اليوم' },
  { key: 'book.requestedTime', group: 'book', label: 'سطر الوقت المطلوب', defaultAr: 'الوقت المطلوب:' },
  {
    key: 'book.requestedNote',
    group: 'book',
    label: 'ملاحظة إن العيادة بتأكد الوقت',
    defaultAr: 'العيادة بتأكد الميعاد النهائي على رقمك.',
  },
  { key: 'book.slots.title', group: 'book', label: 'المواعيد المتاحة — العنوان', defaultAr: 'المواعيد المتاحة' },
  { key: 'book.slots.loading', group: 'book', label: 'المواعيد المتاحة — جاري التحميل', defaultAr: 'جارٍ تحميل المواعيد...' },
  {
    key: 'book.slots.empty',
    group: 'book',
    label: 'المواعيد المتاحة — مفيش مواعيد',
    defaultAr: 'لا توجد مواعيد متاحة في هذا اليوم. جرّب يومًا آخر',
  },
  { key: 'book.slots.emptyOr', group: 'book', label: 'المواعيد المتاحة — أو تواصل', defaultAr: 'أو تواصل مع المكان على' },
  { key: 'book.slot.chosen', group: 'book', label: 'سطر الميعاد المختار', defaultAr: 'الميعاد المختار:' },
  { key: 'book.payment.method', group: 'book', label: 'سطر طريقة الدفع', defaultAr: 'طريقة الدفع' },
  { key: 'book.payment.priceNote', group: 'book', label: 'سطر طريقة الدفع — سعر الخدمة', defaultAr: ' (سعر الخدمة {price})' },
  { key: 'book.payment.cash', group: 'book', label: 'طريقة الدفع — نقدًا', defaultAr: 'نقدًا في العيادة' },
  { key: 'book.payment.online', group: 'book', label: 'طريقة الدفع — أونلاين', defaultAr: 'دفع أونلاين' },
];

/** Every default as one lookup: what a page renders when the database holds nothing for that key. */
export const SITE_TEXT_DEFAULTS: Record<string, string> = Object.fromEntries(SITE_TEXTS.map((entry) => [entry.key, entry.defaultAr]));

/** Whether a key is one of the platform's own texts, which is what a save is allowed to write. */
export const isSiteTextKey = (key: string): boolean => Object.hasOwn(SITE_TEXT_DEFAULTS, key);
