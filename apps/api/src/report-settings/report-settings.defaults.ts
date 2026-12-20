/**
 * The reports a clinic sees on its own screen, and which of them the owner may switch off from «تحكم الموقع».
 *
 * The keys are the blocks the screen already draws, in the order it draws them. Nothing here decides what a report
 * says; it only decides whether the block is on the screen. Every key starts visible, so a fresh database and the live
 * site look exactly as they did before this row existed.
 */
export const REPORT_SETTINGS_ID = 'reports';

export const REPORT_KEYS = ['today', 'todayList', 'stats', 'rates', 'peak', 'services', 'forecast'] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export const REPORT_LABELS: Record<ReportKey, string> = {
  today: 'تقرير اليوم (أرقام اليوم)',
  todayList: 'قايمة حجوزات اليوم بالأسماء',
  stats: 'إحصائيات الفترة (الحجوزات والمرضى)',
  rates: 'نسب الإلغاء وعدم الحضور',
  peak: 'أوقات الزحمة (اليوم × الساعة)',
  services: 'الخدمات الأكثر حجزًا',
  forecast: 'توقع الأيام الجاية',
};

export const isReportKey = (value: unknown): value is ReportKey =>
  typeof value === 'string' && (REPORT_KEYS as readonly string[]).includes(value);
