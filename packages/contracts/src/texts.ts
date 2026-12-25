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
];

/** Every default as one lookup: what a page renders when the database holds nothing for that key. */
export const SITE_TEXT_DEFAULTS: Record<string, string> = Object.fromEntries(SITE_TEXTS.map((entry) => [entry.key, entry.defaultAr]));

/** Whether a key is one of the platform's own texts, which is what a save is allowed to write. */
export const isSiteTextKey = (key: string): boolean => Object.hasOwn(SITE_TEXT_DEFAULTS, key);
