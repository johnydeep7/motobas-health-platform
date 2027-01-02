import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { clinicFeatureOpen } from '../common/clinic-feature';
import { invalidatePublicCache } from '../common/public-cache';

/**
 * The switches the owner flips in the admin panel. Every piece the platform grew beyond what is live ships behind one
 * of these and starts off, so the public pages keep looking and behaving exactly as they do today until he turns a
 * piece on. A key with no row reads as off, which is what keeps a fresh database quiet.
 */
export const FEATURE_KEYS = [
  'FACILITY_CARD',
  'FACILITY_CARD_PHOTO',
  'ADS_SEARCH_TOP',
  'ADS_HOME_BANNER',
  'ADS_HOME_CHIPS_BANNER',
  'FEATURED_PLACEMENT',
  'FACILITY_REVIEW',
  'SPECIALTY_BROWSE',
  'HOURLY_REPORTS',
  'DIRECTORY_FILTER_DAY',
  'DIRECTORY_BOOK_SHEET',
  'DIRECTORY_MAP',
  'VISIT_LOG',
  'PATIENT_ACCOUNT',
  'PATIENT_MEDICAL_RECORD',
  'VISIT_BIRTH_FACTS',
  'VISIT_DIAGNOSIS_TAG',
  'DOCTOR_VIDEOS',
  'BOOKING_WHATSAPP_CODE',
  'MODULE_DENTAL',
  'MODULE_PHYSIO',
  'LIVE_QUEUE',
  'VISIT_FOLLOW_UP',
  'VISIT_ATTACHMENTS',
  'SPECIALTY_VISIT_FORMS',
  // الخمسة دول كانوا شغالين على الموقع من غير أي مفتاح: بيقفلوا ويفتحوا من «المفاتيح والمساحات» زي أي مفتاح تاني.
  'LAB_QUEUES',
  'DIRECT_WHATSAPP',
  'ANNOUNCEMENTS',
  'PATIENT_RATINGS',
  'PLACE_OFFERS',
  'PRESCRIPTIONS',
  'PHARMACY_ORDERS',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureMap = Record<FeatureKey, boolean>;

/**
 * المفاتيح اللي بتشتغل من غير ما حد يفتحها: كل واحدة فيهم كانت شغالة على الموقع قبل ما يبقى لها مفتاح، فصف ناقص
 * فيها معناه «شغالة زي ما هي» مش «مقفولة». غير كده، أول نشر للكود ده كان هيقفل المعمل والواتساب والإعلانات على الحي
 * في نفس اللحظة. أي مفتاح جديد يتضاف بعد كده يفضل مقفول زي الأصل.
 */
export const FEATURE_DEFAULT_ON: readonly FeatureKey[] = [
  'LAB_QUEUES',
  'DIRECT_WHATSAPP',
  'ANNOUNCEMENTS',
  'PATIENT_RATINGS',
  'PLACE_OFFERS',
];

/** الحالة اللي بيقراها أي حد لما مفيش صف محفوظ للمفتاح. */
export const defaultOn = (key: FeatureKey): boolean => FEATURE_DEFAULT_ON.includes(key);

/** What each switch is called and does, in the owner's language. These are the words the panel shows, always. */
export const FEATURE_COPY: Record<FeatureKey, { labelAr: string; descriptionAr: string }> = {
  FACILITY_CARD: {
    labelAr: 'البطاقة الكبيرة للمنشأة',
    descriptionAr:
      'المنشأة تظهر في نتائج البحث والدليل ببطاقة كبيرة: صورة، والاسم والتخصص، والمنطقة، وحالة «مفتوح دلوقتي»، وأقرب ميعاد متاح، وزر «احجز». لو مقفول، النتائج تفضل زي ما هي دلوقتي بالظبط.',
  },
  FACILITY_CARD_PHOTO: {
    labelAr: 'صورة أو لوجو المنشأة على البطاقة',
    descriptionAr: 'تظهر الصورة اللي المنشأة رفعتها من صفحتها على البطاقة. لو مقفول، البطاقة تظهر من غير صورة.',
  },
  ADS_SEARCH_TOP: {
    labelAr: 'مساحة إعلان فوق نتائج البحث',
    descriptionAr:
      'مساحة واحدة فوق النتائج. مش بتظهر غير لما يكون فيه إعلان شغال في تواريخه، وبيتكتب عليها «إعلان». مفيش بيع ولا فاتورة، المساحة بس.',
  },
  ADS_HOME_BANNER: {
    labelAr: 'بانر إعلان داخل أقسام الصفحة الرئيسية',
    descriptionAr: 'بانر في الرئيسية داخل ترتيب الأقسام. نفس الشرط: إعلان شغال في تواريخه، ومكتوب عليه «إعلان».',
  },
  ADS_HOME_CHIPS_BANNER: {
    labelAr: 'بانر تحت الكلمات السريعة في الرئيسية',
    descriptionAr:
      'المساحة اللي تحت الكلمات السريعة تحت مربع البحث مباشرة: صورة جاهزة بتفتح على لينك، وليها تاريخ بداية ونهاية اختياريين، ومكتوب عليها «إعلان». بيتظبط من «الرئيسية» أو من هنا. لو مقفول، مكانه بيفضل فاضي.',
  },
  FEATURED_PLACEMENT: {
    labelAr: 'تثبيت منشأة في أول النتائج',
    descriptionAr:
      'المنشأة اللي عليها علامة «مثبتة» تطلع في أول نتائج البحث والدليل، وبيظهر عليها «إعلان». التثبيت بيتعمل من تبويب المنشآت أو الدليل.',
  },
  SPECIALTY_BROWSE: {
    labelAr: 'التصفح والتنسيق حسب التخصص',
    descriptionAr:
      'الدليل بيتجمّع في تخصصات واضحة («أطفال»، «أسنان»، «تحاليل»...) من التخصصات اللي الأماكن مسجّلة بيها، وكل تخصص ليه ترتيب مفهوم: المثبت الأول، وبعده اللي ينفع تحجز فيه، وبعده المفتوح دلوقتي. لو مقفول، الدليل زي ما هو.',
  },
  HOURLY_REPORTS: {
    labelAr: 'تقرير الحجوزات بالساعة',
    descriptionAr:
      'تقرير بالساعة بيجمّع الحجوزات اللي موجودة بالفعل على ساعات اليوم: للمنشأة في شاشتها، وللمنصة كلها عندك. المدة محدودة: أسبوع افتراضيًا وشهر كحد أقصى. لو مقفول، الشاشات زي ما هي.',
  },
  VISIT_BIRTH_FACTS: {
    labelAr: 'تسجيل تاريخ الميلاد والنوع على الزيارة',
    descriptionAr:
      'يفتح كتابة تاريخ الميلاد والنوع على الزيارة: من صفحة الحجز العامة، ومن شاشة اليوم عند الاستقبال. مقفول افتراضيًا لأن ده جمع بيانات صحية جديدة على ناس حقيقية، ومحتاج قرار الموافقة والاحتفاظ والمراجعة القانونية (قانون ١٥١/٢٠٢٠) الأول. وهو مقفول، السيرفر مش بيخزّن الحقلين ولا بيقبل كتابتهم، والتقارير بتعدّهم «غير محدد».',
  },
  DOCTOR_VIDEOS: {
    labelAr: 'فيديوهات الأطباء',
    descriptionAr:
      'فيديو قصير على صفحة الطبيب: الدكتور أو أنت بتحطوا لينك يوتيوب، والصفحة بتعرض صورة معاينة وزر تشغيل، ومش بتحمّل حاجة من يوتيوب غير لما المريض يدوس تشغيل. وفي نتائج البحث بيظهر على كارت الطبيب إن عنده فيديو. مقفول افتراضيًا: وهو مقفول، الصفحة والبحث زي ما هما بالظبط والفيديوهات المحفوظة تفضل مخفية.',
  },
  LIVE_QUEUE: {
    labelAr: 'الطابور الحي وحالة الدور',
    descriptionAr:
      'شاشة عند الاستقبال بحجوزات النهاردة كلها وحالتها: منتظر / جاري / تم / لم يحضر، والاستقبال بيحرّك الحالة بضغطة والترتيب بيتحدّث لوحده. والمريض في صفحة متابعة حجزه بيشوف ترتيبه في الطابور وكام واحد قبله، والصفحة بتتحدّث لوحدها. كل عيادة ليها مفتاحها لوحدها في تبويب المنشآت، ومقفول افتراضيًا: العيادة اللي مش شغالة بطابور ما بيتغيرش عندها أي حاجة. الشاشة بتعرض اسم المريض الأول وحرف من التاني بس، ومفيش أرقام موبايلات.',
  },
  VISIT_FOLLOW_UP: {
    labelAr: 'تذكير المتابعة',
    descriptionAr:
      'الدكتور بعد ما الزيارة تخلص بيحدد بعد كام يوم المريض يتابع، والتذكير بيتبعت للمريض على قناة إشعارات المتصفح المجانية اللي بتبعت تذكير المساء وقبل الميعاد بساعة: من غير SMS ولا واتساب مدفوع. المريض يشوف التذكير في صفحة متابعة الحجز ويقدر يلغيه، والعيادة تقدر تغيّر الميعاد أو تلغيه. المدة الافتراضية وأقصر وأطول مدة ونص التذكير بيتكتبوا في تبويب «متابعة المرضى». مقفول افتراضيًا، وكل عيادة ليها مفتاحها لوحدها في تبويب المنشآت («تذكير المتابعة»): المفتاح ده لوحده مش بيفتحها.',
  },
  VISIT_ATTACHMENTS: {
    labelAr: 'مرفقات الزيارة',
    descriptionAr:
      'الدكتور أو الاستقبال يرفعوا على الزيارة روشتة أو تحاليل أو أشعة، والملف بيتحفظ جوّه قاعدة البيانات زي صور المكان. النوع بيتحدد من أول بايتات الملف نفسه، والصورة بيتشال منها الـEXIF والـGPS والتعليقات قبل التخزين. مفيش لينك عام: العيادة اللي رفعته هي الوحيدة اللي تشوفه، والمريض يشوفه من صفحة متابعة الحجز برقم الحجز ورمز الإدارة. موافقة المريض على الحفظ مسجّلة بنسخة من النص ونصه وهاشه ووقته. مقفول افتراضيًا، وكل عيادة ليها مفتاحها لوحدها في تبويب المنشآت («مرفقات الزيارة»): المفتاح ده لوحده مش بيفتحها.',
  },
  SPECIALTY_VISIT_FORMS: {
    labelAr: 'نماذج التخصصات في شاشة الزيارة',
    descriptionAr:
      'لكل تخصص شاشة زيارة بحقولها: أطفال فيها الوزن والطول ومحيط الرأس والتطعيمات، أسنان فيها خريطة سنان وحالة كل سن، و١٣ تخصص تاني بقوالب جاهزة تبدأ منها. الحقول والأقسام بتتكتب وتتعدل وتترتب وتتخفي وتتحذف من تبويب «نماذج التخصصات»، من غير كود. ده المفتاح الرئيسي: لو مقفول مفيش نموذج بيظهر لأي دكتور مهما كان مفتوح في التخصص نفسه، والبيانات المحفوظة بتفضل مكانها. ومفتاح تاني لكل تخصص لوحده جوه التبويب.',
  },
  MODULE_DENTAL: {
    labelAr: 'وحدة عيادة الأسنان',
    descriptionAr:
      'مخزون المستهلكات (قفازات، حشو، بنج) بكميات وحد أدنى ينبهك، وقوالب الإجراءات بسعرها الافتراضي، وحساب مالي لكل حالة: السعر ناقص الخامات والمعمل والمصاريف، وده اللي فاضل. بتتفتح للعيادة من ملفها في تبويب المنشآت، ولازم نوع العيادة يكون «أسنان». مقفولة افتراضيًا: وهي مقفولة مفيش أي شاشة ولا بيانات جديدة.',
  },
  MODULE_PHYSIO: {
    labelAr: 'وحدة العلاج الطبيعي',
    descriptionAr:
      'باكدجات بجلسات وسعر، وخطة علاج لكل مريض بعدد الجلسات، وجلسات متسلسلة تتسجل حضورها، والخطة بتتقفل لوحدها لما جلساتها تخلص. بتتفتح للعيادة من ملفها، ولازم نوع العيادة يكون «علاج طبيعي». مقفولة افتراضيًا.',
  },
  BOOKING_WHATSAPP_CODE: {
    labelAr: 'كود واتساب قبل تأكيد الحجز',
    descriptionAr:
      'المريض لما يحجز يتولد له كود ٦ أرقام وزر واحد يفتح واتساب على رقم العيادة برسالة جاهزة فيها الكود ورقم الحجز، والعيادة تلاقي الحجز في «أكواد التحقق» في شاشة اليوم وتأكد الكود أو ترفضه. من غير WhatsApp Business API ومن غير أي رسائل مدفوعة: الرسالة بتخرج من موبايل المريض نفسه. مقفول افتراضيًا، وهو مقفول الحجز بيمشي زي ما هو بالظبط من غير كود ولا خطوة زيادة.',
  },
  VISIT_DIAGNOSIS_TAG: {
    labelAr: 'وسم التشخيص على الزيارة',
    descriptionAr:
      'يفتح إن الدكتور يحط وسم تشخيص عربي جنب ملاحظة الزيارة، والتقارير تعدّ بيه الحالات المتشابهة. مقفول افتراضيًا لنفس السبب: تشخيص المريض بيانات صحية، ومش بنجمعها قبل قرار الموافقة والمراجعة القانونية. وهو مقفول، الملاحظة بتتحفظ من غير وسم.',
  },
  DIRECTORY_FILTER_DAY: {
    labelAr: 'فلتر اليوم في الدليل',
    descriptionAr:
      'في الدليل، فلتر بيوم محدد جنب التخصص والقرية: بيعرض الأيام اللي فيها مواعيد مفتوحة فعلاً، والعدد اللي جنب كل يوم هو عدد الأماكن اللي فيها ميعاد في اليوم ده. لو مفيش أي يوم فيه مواعيد، الفلتر ما يظهرش خالص. لو مقفول، الدليل زي ما هو.',
  },
  DIRECTORY_BOOK_SHEET: {
    labelAr: 'الحجز من البطاقة مباشرة',
    descriptionAr:
      'لما المريض يدوس على ميعاد على بطاقة المكان، بتفتح ورقة صغيرة فيها المكان والخدمة واليوم والساعة، والسعر لو المكان يكون أكّده، وبعدها زر واحد يكمّل الحجز. مش بيحجز من غير ما يقرا اللي بيحجزه. لو مقفول، المواعيد بتنقل لصفحة الحجز زي دلوقتي.',
  },
  DIRECTORY_MAP: {
    labelAr: 'الخريطة في الدليل',
    descriptionAr:
      'زر يبدّل الدليل بين قائمة وخريطة. الخريطة بتحط دبوس على كل قرية فيه أماكن، وجنب الدبوس عدد الأماكن اللي فيها، والدبوس بيفلتر القائمة على القرية دي. الدبوس على القرية مش على باب العيادة، ولما صاحب المكان يحدد إحداثياته بيظهر دبوس للمكان نفسه.',
  },
  VISIT_LOG: {
    labelAr: 'سجل الزيارات وملاحظة الدكتور',
    descriptionAr:
      'المريض بيفتح زيارة الحجز اللي معاه من صفحة متابعة الحجز: رقم الحجز ورمز الإدارة بس، من غير حساب. السجل بيعرض الزيارة اللي الحجز ده بيفتحها لوحدها (التاريخ والعيادة والدكتور والخدمة والسعر وحالة الزيارة) وملاحظة الدكتور عليها بعد ما الزيارة تخلص، ومش بيعرض حجوزات تانية اتعملت بنفس رقم الموبايل. مش ملف طبي كامل. لو مقفول، السجل والملاحظة ما بيظهروش.',
  },
  PATIENT_ACCOUNT: {
    labelAr: 'حساب المريض وملف زياراته',
    descriptionAr:
      'المريض يعمل حساب اختياري برقمه وكلمة مرور، والعيادة تأكد الرقم وهو قدامها أول زيارة. بعد التأكيد يشوف ملف واحد فيه كل زياراته في كل العيادات: التاريخ والعيادة والدكتور والخدمة والسعر وملاحظة الدكتور. قبل التأكيد الحساب موجود والملف فاضي، فمفيش حد يقدر يشوف زيارات رقم مش بتاعه. كل عيادة تفضل شايفة زياراتها هي بس. لو مقفول، الحجز من غير حساب زي ما هو بالظبط.',
  },
  PATIENT_MEDICAL_RECORD: {
    labelAr: 'الملف الطبي للمريض',
    descriptionAr:
      'المريض بيكتب ملفه الطبي من صفحته: فصيلة الدم والحساسية والأمراض المزمنة والأدوية الحالية والعمليات السابقة والتطعيمات وملاحظات، ومفيش حقل إجباري. الحقول بتتكتب وتتعدل وتترتب وتتخفى وتتحذف من تبويب «الملف الطبي» من غير كود. الدكتور بيشوف الملف من شاشة الزيارة بتاعته هو بس، ولما رقم المريض يكون اتأكد من عيادة قدامه؛ الاستقبال مالوش وصول للتفاصيل، والإدارة بتدير الأسئلة ومش بتشوف الإجابات. مقفول افتراضيًا: وهو مقفول مفيش حقل بيظهر للجمهور ومفيش بيانات صحية جديدة بتتجمع، والملف مش بيفتح غير لما حساب المريض يكون شغال كمان.',
  },
  LAB_QUEUES: {
    labelAr: 'طوابير المعمل (طلبات واردة / شغال عليها / جاهزة للتسليم)',
    descriptionAr:
      'شاشة المعمل اللي بيدير منها طلبات التحاليل: الطلب بيوصل، والعينة بتتسحب، والنتيجة بتتسلم. لو مقفول، المعمل مش بيشوف الطوابير وصفحته مش بتستقبل طلبات تحليل جديدة، والطلبات اللي موجودة بتفضل في مكانها.',
  },
  DIRECT_WHATSAPP: {
    labelAr: 'واتساب مباشر من صفحة المكان',
    descriptionAr:
      'زر بيفتح واتساب المكان بالكلام اللي اتكتب في «واتساب مباشر» في اللوحة. لو مقفول، الزر مش بيظهر والكلام المحفوظ بيفضل زي ما هو.',
  },
  ANNOUNCEMENTS: {
    labelAr: 'الإعلانات اللي بتظهر على الموقع',
    descriptionAr:
      'الشريط اللي بيتكتب من «الإعلانات» في اللوحة وبيظهر للزوار. لو مقفول، مفيش إعلان بيظهر لحد، والإعلانات المحفوظة بتفضل في اللوحة ومش بتتمسح.',
  },
  PATIENT_RATINGS: {
    labelAr: 'تقييمات المرضى بعد الزيارة',
    descriptionAr:
      'المريض بيقيّم الزيارة من صفحة متابعة الحجز (نجوم + تعليق)، والتقييم بيظهر في صفحة الدكتور. لو مقفول، الفورم مش بيظهر ومفيش تقييم جديد بيتقبل، والتقييمات القديمة بتفضل زي ما هي.',
  },
  PRESCRIPTIONS: {
    labelAr: 'الروشتة الإلكترونية',
    descriptionAr:
      'الدكتور بيكتب روشتة على الزيارة: التشخيص، والأدوية بالجرعة والمدة، وملاحظاته. المريض بيلاقيها في حسابه — الجديدة والقديمة — مربوطة بالزيارة. لو مقفول، شاشة الروشتة مش بتظهر والمسارات بترجع «مش موجود»، والروشتات اللي اتكتبت قبل كده بتفضل محفوظة.',
  },
  PHARMACY_ORDERS: {
    labelAr: 'طلبات الصيدلية',
    descriptionAr:
      'المريض يطلب من كتالوج الصيدلية، والطلب يوصل لشاشة الصيدلية تمشي فيه: جاري التحضير، جاهز، اتسلم. لو مقفول، شاشة الطلبات مش بتفتح والطلبات الجديدة مش بتتقبل، والطلبات القديمة بتفضل محفوظة.',
  },
  PLACE_OFFERS: {
    labelAr: 'العروض والمنتجات على صفحة المكان',
    descriptionAr:
      'الصيدلية أو المعمل أو العيادة بيكتبوا منتجاتهم وأسعارهم وعروضهم من «صفحة المكان»، وبتظهر للزوار. لو مقفول، القسم مش بيظهر على الصفحة العامة، واللي مكتوب بيفضل محفوظ في اللوحة.',
  },
  FACILITY_REVIEW: {
    labelAr: 'مراجعة تعديلات المنشآت قبل النشر',
    descriptionAr:
      'لما يتفتح، أي تعديل من المنشأة على بياناتها بيتحول طلب مراجعة عندك. ما بيتنشرش حاجة غير لما توافق، وتقدر تعدّل قبل الموافقة. لو مقفول، الشاشات بتحفظ على طول زي دلوقتي.',
  },
};

const isKey = (value: string): value is FeatureKey => (FEATURE_KEYS as readonly string[]).includes(value);

@Injectable()
export class FeaturesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every switch, on or off. One query, so a public page can ask once per request. */
  async map(): Promise<FeatureMap> {
    const out = Object.fromEntries(FEATURE_KEYS.map((key) => [key, defaultOn(key)])) as FeatureMap;
    const rows = await this.prisma.featureSwitch.findMany({ select: { key: true, isEnabled: true } });
    for (const row of rows) if (isKey(row.key)) out[row.key] = row.isEnabled;
    return out;
  }

  async isOn(key: FeatureKey): Promise<boolean> {
    const row = await this.prisma.featureSwitch.findUnique({ where: { key }, select: { isEnabled: true } });
    return row ? row.isEnabled === true : defaultOn(key);
  }

  /**
   * Whether a feature is open for one clinic: the platform switch and the clinic's package, both. A feature that is not
   * sold per clinic, and a clinic whose stage cannot be read, answer `true` — the switch alone decides, as before.
   */
  async featureOpenForClinic(organizationId: string | null | undefined, key: FeatureKey): Promise<boolean> {
    if (!(await this.isOn(key))) return false;
    return clinicFeatureOpen(this.prisma, organizationId, key);
  }

  /**
   * The admin panel's list: every switch in a fixed order, with the words that explain it. The words come from
   * FEATURE_COPY every time, never from the stored row: a row written by an earlier release would otherwise keep its
   * old promise in the panel, and that sentence is what the owner reads before deciding to open the feature.
   */
  async list() {
    const rows = await this.prisma.featureSwitch.findMany({ select: { key: true, isEnabled: true, updatedAt: true } });
    const byKey = new Map(rows.map((row) => [row.key, row]));
    return FEATURE_KEYS.map((key) => {
      const row = byKey.get(key);
      const copy = FEATURE_COPY[key];
      return {
        key,
        labelAr: copy.labelAr,
        descriptionAr: copy.descriptionAr,
        isEnabled: row ? row.isEnabled === true : defaultOn(key),
        updatedAt: row?.updatedAt ?? null,
      };
    });
  }

  /**
   * Flip one switch. The row is rewritten with the current words as well as the new state, so a stored row can never
   * hold an explanation the code no longer says. The audit log keeps who did it and why, like every other admin change.
   */
  async set(adminId: string, key: string, enabled: boolean, reason?: string | null) {
    if (!isKey(key)) throw new NotFoundException({ code: 'GROWTH_UNKNOWN_SWITCH', message: 'Unknown switch' });
    const copy = FEATURE_COPY[key];
    const previous = await this.prisma.featureSwitch.findUnique({ where: { key }, select: { isEnabled: true } });
    const saved = await this.prisma.featureSwitch.upsert({
      where: { key },
      create: { key, labelAr: copy.labelAr, descriptionAr: copy.descriptionAr, isEnabled: enabled },
      update: { isEnabled: enabled, labelAr: copy.labelAr, descriptionAr: copy.descriptionAr },
      select: { key: true, labelAr: true, descriptionAr: true, isEnabled: true, updatedAt: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: enabled ? 'FEATURE_SWITCH_ON' : 'FEATURE_SWITCH_OFF',
        entityType: 'FeatureSwitch',
        entityId: key,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { platformAdminId: adminId, from: previous?.isEnabled === true, to: enabled },
      },
    });
    // The directory's public reads embed the switches (a pin leads only while its switch is on), so the cached copies
    // of those answers are stale the moment a switch moves.
    invalidatePublicCache();
    return saved;
  }

  /** The public answer: five booleans and nothing else. No admin ids, no reasons, no dates. */
  async publicMap(): Promise<FeatureMap> {
    return this.map();
  }

  /** Only the placements that are actually switched on, so a page can skip the ad request entirely. */
  async placementOn(placement: 'SEARCH_TOP' | 'HOME_BANNER' | 'HOME_CHIPS_BANNER'): Promise<boolean> {
    const key: FeatureKey =
      placement === 'SEARCH_TOP' ? 'ADS_SEARCH_TOP' : placement === 'HOME_BANNER' ? 'ADS_HOME_BANNER' : 'ADS_HOME_CHIPS_BANNER';
    return this.isOn(key);
  }

  assertPlacement(value: string): 'SEARCH_TOP' | 'HOME_BANNER' | 'HOME_CHIPS_BANNER' {
    if (value !== 'SEARCH_TOP' && value !== 'HOME_BANNER' && value !== 'HOME_CHIPS_BANNER') {
      throw new BadRequestException({
        code: 'GROWTH_PLACEMENT_MUST_BE_SEARCH_TOP_HOME',
        message: 'placement must be SEARCH_TOP, HOME_BANNER or HOME_CHIPS_BANNER',
      });
    }
    return value;
  }
}
