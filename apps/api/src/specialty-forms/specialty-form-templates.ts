/**
 * «قوالب نماذج التخصصات»: the starting point the owner applies to a specialty instead of writing its visit fields from
 * scratch. A template is data, never behaviour: applying one copies it into the specialty's own form rows, and from
 * that moment the owner edits, reorders, hides and deletes those rows in the panel like anything else he wrote himself.
 *
 * The same fifteen templates are written into the database by the migration `20261227150000_specialty_visit_forms`, so
 * a fresh database already has paediatrics and dentistry (and the other thirteen) waiting, switched off, the moment the
 * owner opens the switch. This file is what the panel's «ابدأ من قالب» button reads, so a specialty the owner adds
 * later still gets the same starting point.
 */

/** The six shapes a field can take. A shape is code; everything about it — its label, unit, list and place — is his. */
export type SpecialtyFieldType = 'NUMBER' | 'TEXT' | 'SELECT' | 'BOOLEAN' | 'DATE' | 'TOOTH_MAP' | 'DERIVED';

export const SPECIALTY_FIELD_TYPES: SpecialtyFieldType[] = ['NUMBER', 'TEXT', 'SELECT', 'BOOLEAN', 'DATE', 'TOOTH_MAP', 'DERIVED'];

/** What each shape is called in the panel, in his words. */
export const SPECIALTY_FIELD_TYPE_AR: Record<SpecialtyFieldType, string> = {
  NUMBER: 'رقم',
  TEXT: 'نص',
  SELECT: 'اختيار من قائمة',
  BOOLEAN: 'نعم/لا',
  DATE: 'تاريخ',
  TOOTH_MAP: 'خريطة أسنان',
  DERIVED: 'محسوب (حساب تلقائي)',
};

export type TemplateField = {
  labelAr: string;
  type: SpecialtyFieldType;
  unitAr?: string;
  /** The choices of a SELECT field, and the states of a TOOTH_MAP. */
  options?: string[];
  helpAr?: string;
  isRequired?: boolean;
  /** DERIVED only: the rule that works the value out and the field it reads. */
  ruleKey?: string;
  sourceFieldKey?: string;
};

export type TemplateSection = {
  titleAr: string;
  /** A section that holds a list — the visits of a pregnancy, one row per twin — instead of one set of answers. */
  isRepeatable?: boolean;
  fields: TemplateField[];
};

export type SpecialtyFormTemplate = {
  /** Stable name of the template. It never changes when the Arabic name is edited. */
  key: string;
  /** The specialty this template belongs to, by its stable key, and the Arabic name as a fallback for an older row. */
  specialtyKey: string;
  specialtyNameAr: string;
  sections: TemplateSection[];
};

/** The teeth a TOOTH_MAP field draws: the adult set in the international two-digit numbering, four quadrants. */
export const FDI_TEETH = [
  ['18', '17', '16', '15', '14', '13', '12', '11'],
  ['21', '22', '23', '24', '25', '26', '27', '28'],
  ['48', '47', '46', '45', '44', '43', '42', '41'],
  ['31', '32', '33', '34', '35', '36', '37', '38'],
] as const;

export const TOOTH_STATES_DEFAULT = ['سليم', 'تسوس', 'حشو', 'عصب', 'خلع', 'تلبيس', 'متابعة'];

export const SPECIALTY_FORM_TEMPLATES: SpecialtyFormTemplate[] = [
  {
    key: 'dental',
    specialtyKey: 'dental',
    specialtyNameAr: 'أسنان',
    sections: [
      {
        titleAr: 'فحص الفم',
        fields: [
          {
            labelAr: 'خريطة الأسنان',
            type: 'TOOTH_MAP',
            options: ['سليم', 'تسوس', 'حشو', 'عصب', 'خلع', 'تلبيس', 'متابعة'],
            helpAr: 'اختار الحالة من فوق وبعدين دوس على السن',
          },
          { labelAr: 'نظافة الفم', type: 'SELECT', options: ['جيدة', 'متوسطة', 'سيئة'] },
          { labelAr: 'نزيف اللثة', type: 'BOOLEAN' },
          { labelAr: 'ملاحظات الفم', type: 'TEXT' },
        ],
      },
      {
        titleAr: 'الخطة',
        fields: [
          { labelAr: 'الإجراء', type: 'TEXT' },
          { labelAr: 'جلسات متبقية', type: 'NUMBER', unitAr: 'جلسة' },
          { labelAr: 'تعليمات بعد الجلسة', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'children',
    specialtyKey: 'children',
    specialtyNameAr: 'أطفال',
    sections: [
      {
        titleAr: 'القياسات',
        fields: [
          { labelAr: 'الوزن', type: 'NUMBER', unitAr: 'كجم' },
          { labelAr: 'الطول', type: 'NUMBER', unitAr: 'سم' },
          { labelAr: 'محيط الرأس', type: 'NUMBER', unitAr: 'سم' },
          { labelAr: 'الحرارة', type: 'NUMBER', unitAr: '°م' },
        ],
      },
      {
        titleAr: 'التطعيمات والتغذية',
        fields: [
          { labelAr: 'التطعيم المستحق', type: 'TEXT' },
          { labelAr: 'تاريخ التطعيم', type: 'DATE' },
          { labelAr: 'الرضاعة والتغذية', type: 'SELECT', options: ['طبيعية', 'صناعية', 'مختلطة', 'أكل عادي'] },
          { labelAr: 'ملاحظات النمو', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'internal',
    specialtyKey: 'internal',
    specialtyNameAr: 'باطنة',
    sections: [
      {
        titleAr: 'الفحص',
        fields: [
          { labelAr: 'ضغط الدم', type: 'TEXT', helpAr: 'مثال: 120/80' },
          { labelAr: 'النبض', type: 'NUMBER', unitAr: '/دقيقة' },
          { labelAr: 'الحرارة', type: 'NUMBER', unitAr: '°م' },
          { labelAr: 'سكر عشوائي', type: 'NUMBER', unitAr: 'mg/dL' },
        ],
      },
      {
        titleAr: 'الشكوى والخطة',
        fields: [
          { labelAr: 'الشكوى الرئيسية', type: 'TEXT' },
          { labelAr: 'مدة الأعراض', type: 'TEXT' },
          { labelAr: 'فحص البطن', type: 'SELECT', options: ['طبيعي', 'ألم', 'انتفاخ'] },
          { labelAr: 'خطة العلاج', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'obgyn',
    specialtyKey: 'obgyn',
    specialtyNameAr: 'نساء وتوليد',
    sections: [
      {
        titleAr: 'المتابعة',
        fields: [
          { labelAr: 'آخر دورة (LMP)', type: 'DATE' },
          { labelAr: 'أسابيع الحمل', type: 'DERIVED', ruleKey: 'GESTATIONAL_AGE_FROM_LMP', sourceFieldKey: 'f1-1' },
          { labelAr: 'ضغط الدم', type: 'TEXT' },
          { labelAr: 'الوزن', type: 'NUMBER', unitAr: 'كجم' },
          { labelAr: 'حركة الجنين', type: 'SELECT', options: ['طبيعية', 'قليلة', 'غير محسوسة', 'لا ينطبق'] },
          {
            labelAr: 'موعد الولادة المتوقع',
            type: 'DERIVED',
            ruleKey: 'EDD_FROM_LMP',
            sourceFieldKey: 'f1-1',
            helpAr: 'بيتحسب من تاريخ آخر دورة',
          },
        ],
      },
      {
        titleAr: 'ملاحظات',
        fields: [
          { labelAr: 'فحص الحوض', type: 'TEXT' },
          { labelAr: 'ملاحظات الحمل', type: 'TEXT' },
        ],
      },
      {
        titleAr: 'السونار',
        fields: [
          { labelAr: 'قطر الرأس (BPD)', type: 'NUMBER', unitAr: 'مم' },
          { labelAr: 'الوزن التقديري للجنين (EFW)', type: 'NUMBER', unitAr: 'جرام' },
          { labelAr: 'نبض الجنين (FHR)', type: 'NUMBER', unitAr: 'نبضة/دقيقة' },
        ],
      },
      {
        titleAr: 'زيارات الحمل',
        isRepeatable: true,
        fields: [
          { labelAr: 'تاريخ الزيارة', type: 'DATE' },
          { labelAr: 'أسبوع الحمل', type: 'NUMBER', unitAr: 'أسبوع' },
          { labelAr: 'ملاحظة الزيارة', type: 'TEXT' },
        ],
      },
      {
        titleAr: 'التوأم',
        isRepeatable: true,
        fields: [
          { labelAr: 'الجنين', type: 'SELECT', options: ['جنين أ', 'جنين ب'] },
          { labelAr: 'الوزن التقديري', type: 'NUMBER', unitAr: 'جرام' },
          { labelAr: 'قطر الرأس (BPD)', type: 'NUMBER', unitAr: 'مم' },
          { labelAr: 'نبض الجنين', type: 'NUMBER', unitAr: 'نبضة/دقيقة' },
        ],
      },
    ],
  },
  {
    key: 'ortho',
    specialtyKey: 'ortho',
    specialtyNameAr: 'عظام',
    sections: [
      {
        titleAr: 'الفحص',
        fields: [
          { labelAr: 'مكان الألم', type: 'TEXT' },
          { labelAr: 'حركة المفصل', type: 'SELECT', options: ['كاملة', 'محدودة', 'مؤلمة'] },
          { labelAr: 'قوة العضلات', type: 'SELECT', options: ['طبيعية', 'ضعيفة', 'ضعيفة جدًا'] },
          { labelAr: 'تورم', type: 'BOOLEAN' },
        ],
      },
      {
        titleAr: 'الأشعة والخطة',
        fields: [
          { labelAr: 'نوع الأشعة', type: 'SELECT', options: ['أشعة عادية', 'رنين مغناطيسي', 'مقطعية', 'موجات صوتية', 'لا يوجد'] },
          { labelAr: 'نتيجة الأشعة', type: 'TEXT' },
          { labelAr: 'خطة العلاج', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'ent',
    specialtyKey: 'ent',
    specialtyNameAr: 'أنف وأذن وحنجرة',
    sections: [
      {
        titleAr: 'الفحص',
        fields: [
          { labelAr: 'الأذن اليمنى', type: 'SELECT', options: ['طبيعية', 'التهاب', 'انثقاب', 'شمع'] },
          { labelAr: 'الأذن اليسرى', type: 'SELECT', options: ['طبيعية', 'التهاب', 'انثقاب', 'شمع'] },
          { labelAr: 'الأنف', type: 'SELECT', options: ['طبيعي', 'انسداد', 'التهاب جيوب', 'حساسية'] },
          { labelAr: 'الحلق واللوزتين', type: 'SELECT', options: ['طبيعي', 'التهاب', 'تضخم'] },
        ],
      },
      {
        titleAr: 'الخطة',
        fields: [
          { labelAr: 'السمع', type: 'SELECT', options: ['طبيعي', 'ضعف بسيط', 'ضعف واضح'] },
          { labelAr: 'العلاج', type: 'TEXT' },
          { labelAr: 'متابعة بعد', type: 'NUMBER', unitAr: 'يوم' },
        ],
      },
    ],
  },
  {
    key: 'derma',
    specialtyKey: 'derma',
    specialtyNameAr: 'جلدية',
    sections: [
      {
        titleAr: 'الوصف',
        fields: [
          { labelAr: 'المنطقة المصابة', type: 'TEXT' },
          { labelAr: 'وصف الجلد', type: 'TEXT' },
          { labelAr: 'مدة المشكلة', type: 'TEXT' },
          { labelAr: 'حكة', type: 'BOOLEAN' },
        ],
      },
      {
        titleAr: 'الخطة',
        fields: [
          { labelAr: 'العلاج الموضعي', type: 'TEXT' },
          { labelAr: 'العلاج بالفم', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'cardio',
    specialtyKey: 'cardio',
    specialtyNameAr: 'قلب وأوعية دموية',
    sections: [
      {
        titleAr: 'الفحص',
        fields: [
          { labelAr: 'ضغط الدم', type: 'TEXT' },
          { labelAr: 'النبض', type: 'NUMBER', unitAr: '/دقيقة' },
          { labelAr: 'رسم القلب (ECG)', type: 'SELECT', options: ['طبيعي', 'تغيرات', 'لم يُعمل'] },
          { labelAr: 'تورم القدمين', type: 'BOOLEAN' },
        ],
      },
      {
        titleAr: 'الأدوية والخطة',
        fields: [
          { labelAr: 'الأدوية الحالية', type: 'TEXT' },
          { labelAr: 'خطة العلاج', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'internal-gastro',
    specialtyKey: 'internal-gastro',
    specialtyNameAr: 'جهاز هضمي وكبد',
    sections: [
      {
        titleAr: 'الشكوى',
        fields: [
          { labelAr: 'الأعراض', type: 'TEXT' },
          { labelAr: 'مدة الأعراض', type: 'TEXT' },
          { labelAr: 'فحص البطن', type: 'TEXT' },
        ],
      },
      {
        titleAr: 'الفحوص والخطة',
        fields: [
          { labelAr: 'إنزيمات الكبد', type: 'TEXT' },
          { labelAr: 'الموجات الصوتية', type: 'TEXT' },
          { labelAr: 'خطة العلاج', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'neuro',
    specialtyKey: 'neuro',
    specialtyNameAr: 'مخ وأعصاب',
    sections: [
      {
        titleAr: 'الفحص العصبي',
        fields: [
          { labelAr: 'الوعي', type: 'SELECT', options: ['واعٍ', 'مشوش', 'نعسان'] },
          { labelAr: 'قوة الأطراف', type: 'SELECT', options: ['طبيعية', 'ضعف بسيط', 'ضعف واضح'] },
          { labelAr: 'ردود الفعل', type: 'SELECT', options: ['طبيعية', 'زائدة', 'ضعيفة'] },
          { labelAr: 'صداع', type: 'BOOLEAN' },
        ],
      },
      {
        titleAr: 'الخطة',
        fields: [
          { labelAr: 'التشخيص المبدئي', type: 'TEXT' },
          { labelAr: 'أشعة مقطعية أو رنين', type: 'BOOLEAN' },
          { labelAr: 'العلاج', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'rheuma',
    specialtyKey: 'rheuma',
    specialtyNameAr: 'روماتيزم ومفاصل',
    sections: [
      {
        titleAr: 'الفحص',
        fields: [
          { labelAr: 'المفاصل المصابة', type: 'TEXT' },
          { labelAr: 'تيبس صباحي', type: 'NUMBER', unitAr: 'دقيقة' },
          { labelAr: 'شدة الألم', type: 'NUMBER', unitAr: 'من ١٠' },
          { labelAr: 'تورم', type: 'BOOLEAN' },
        ],
      },
      {
        titleAr: 'التحاليل والخطة',
        fields: [
          { labelAr: 'عامل الروماتويد', type: 'TEXT' },
          { labelAr: 'CRP', type: 'TEXT' },
          { labelAr: 'خطة العلاج', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'surgery',
    specialtyKey: 'surgery',
    specialtyNameAr: 'جراحة عامة',
    sections: [
      {
        titleAr: 'التقييم',
        fields: [
          { labelAr: 'الشكوى', type: 'TEXT' },
          { labelAr: 'فحص الجرح', type: 'TEXT' },
          { labelAr: 'علامات التهاب', type: 'BOOLEAN' },
        ],
      },
      {
        titleAr: 'الخطة',
        fields: [
          { labelAr: 'الإجراء', type: 'TEXT' },
          { labelAr: 'موعد العملية', type: 'DATE' },
          { labelAr: 'تعليمات بعد العملية', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'physio',
    specialtyKey: 'physio',
    specialtyNameAr: 'علاج طبيعي',
    sections: [
      {
        titleAr: 'التقييم',
        fields: [
          { labelAr: 'مدى الحركة', type: 'NUMBER', unitAr: 'درجة' },
          { labelAr: 'قوة العضلات', type: 'SELECT', options: ['طبيعية', 'ضعيفة', 'ضعيفة جدًا'] },
          { labelAr: 'شدة الألم', type: 'NUMBER', unitAr: 'من ١٠' },
        ],
      },
      {
        titleAr: 'الجلسة',
        fields: [
          { labelAr: 'نوع الجلسة', type: 'TEXT' },
          { labelAr: 'عدد الجلسات المقررة', type: 'NUMBER', unitAr: 'جلسة' },
          { labelAr: 'تمارين منزلية', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'speech',
    specialtyKey: 'speech',
    specialtyNameAr: 'تخاطب وتنمية مهارات',
    sections: [
      {
        titleAr: 'التقييم',
        fields: [
          { labelAr: 'مستوى الكلام', type: 'SELECT', options: ['مناسب للسن', 'متأخر بسيط', 'متأخر واضح'] },
          { labelAr: 'عدد الكلمات', type: 'NUMBER', unitAr: 'كلمة' },
          { labelAr: 'الفهم', type: 'SELECT', options: ['جيد', 'جزئي', 'ضعيف'] },
        ],
      },
      {
        titleAr: 'الجلسة',
        fields: [
          { labelAr: 'هدف الجلسة', type: 'TEXT' },
          { labelAr: 'خطة الجلسة', type: 'TEXT' },
          { labelAr: 'واجب منزلي', type: 'TEXT' },
        ],
      },
    ],
  },
  {
    key: 'family',
    specialtyKey: 'family',
    specialtyNameAr: 'طب الأسرة',
    sections: [
      {
        titleAr: 'الفحص',
        fields: [
          { labelAr: 'ضغط الدم', type: 'TEXT' },
          { labelAr: 'الوزن', type: 'NUMBER', unitAr: 'كجم' },
          { labelAr: 'الطول', type: 'NUMBER', unitAr: 'سم' },
          { labelAr: 'الحرارة', type: 'NUMBER', unitAr: '°م' },
          { labelAr: 'سكر صائم', type: 'NUMBER', unitAr: 'mg/dL' },
        ],
      },
      {
        titleAr: 'المتابعة',
        fields: [
          { labelAr: 'الشكوى', type: 'TEXT' },
          { labelAr: 'الأمراض المزمنة', type: 'TEXT' },
          { labelAr: 'خطة المتابعة', type: 'TEXT' },
        ],
      },
    ],
  },
];

/** The template that starts a specialty off, by its stable key or, for an older row, by its Arabic name. */
export function templateForSpecialty(specialtyKey: string, specialtyNameAr: string): SpecialtyFormTemplate | undefined {
  return SPECIALTY_FORM_TEMPLATES.find((t) => t.specialtyKey === specialtyKey || t.specialtyNameAr === specialtyNameAr);
}
