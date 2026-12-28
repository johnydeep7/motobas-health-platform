/**
 * The heading the staff panel puts over each of its screens.
 *
 * It is its own function because the panel's one bug of this kind was a missing case: three screens fell through to
 * the password screen's title and the owner read «كلمة المرور» over the report switches, the door code and the patient
 * reviews. As a switch with a case for every view, TypeScript fails the build when a new view is added without a
 * title, and a test covers each one.
 */
export type StaffView =
  | 'today'
  | 'list'
  | 'reports'
  | 'patientReports'
  | 'reportSettings'
  | 'reviews'
  | 'payments'
  | 'schedule'
  | 'phone'
  | 'services'
  | 'profile'
  | 'facility'
  | 'whatsapp'
  | 'queue'
  | 'modules'
  | 'clinicHome'
  | 'labInbox'
  | 'labWorking'
  | 'labReady'
  | 'labNew'
  | 'password';

/** The two words that follow the place: a lab, a pharmacy or a medical complex says its own name here. */
export type StaffWords = { place: string; services: string };

export function staffPageTitle(view: StaffView, words: StaffWords): string {
  switch (view) {
    case 'today':
      return 'مواعيد النهاردة';
    case 'list':
      return 'كل الحجوزات';
    case 'reports':
      return 'التقارير والإحصائيات';
    case 'patientReports':
      return 'تقارير المرضى';
    case 'reportSettings':
      return 'التقارير اللي تظهر ليا';
    case 'phone':
      return 'حجز بالتليفون';
    case 'services':
      return words.services;
    case 'schedule':
      return 'مواعيد العمل';
    case 'profile':
      return `بيانات ${words.place}`;
    case 'facility':
      return 'صفحة المكان';
    case 'whatsapp':
      return 'واتساب';
    case 'queue':
      return 'الطابور الحي';
    case 'modules':
      return 'وحدات العيادة';
    // The phone's «العيادة» tab opens this: the screens of the clinic itself, one tap each, instead of six buttons
    // stacked above the day.
    case 'clinicHome':
      return 'العيادة';
    // «المعمل»: the three queues a request moves through, and the one screen a walk-in is taken from. The titles are the
    // queue names, because the heading over a queue that says anything else is how a lab reads the wrong list.
    case 'labInbox':
      return 'طلبات واردة';
    case 'labWorking':
      return 'شغال عليها';
    case 'labReady':
      return 'جاهزة للتسليم';
    case 'labNew':
      return 'طلب تحليل جديد';
    case 'reviews':
      return 'تقييمات المرضى';
    case 'payments':
      return 'الدفع الأونلاين';
    case 'password':
      return 'كلمة المرور';
  }
}
