/** Shared helpers for directory places, so the list, the suggestions and the place page all word things the same way. */

export const KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب', CLINIC: 'عيادة', PHARMACY: 'صيدلية', LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة', HOSPITAL: 'مستشفى', FAMILY_HEALTH_UNIT: 'وحدة صحية', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

/** Local Egyptian numbers (01xxxxxxxxx) become +201xxxxxxxxx for the dialer; the number shown stays the stored one. */
export const telHref = (phone: string) => { const d = phone.replace(/[^\d+]/g, ''); return 'tel:' + (d.startsWith('0') ? '+20' + d.slice(1) : d); };
/** Mobile lines (010/011/012/015) can be reached on WhatsApp; landlines cannot. */
export const isMobile = (phone: string) => /^01[0125]\d{8}$/.test(phone.replace(/\D/g, ''));
export const waHref = (phone: string) => 'https://wa.me/20' + phone.replace(/\D/g, '').slice(1);
export const mapsHref = (name: string, address: string, village: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${name} ${address} ${village} مطوبس`);
/** The same public page the web shows for a place, so a shared link opens something real. */
export const placeWebUrl = (id: string) => `https://motobas-web.onrender.com/directory/place?id=${encodeURIComponent(id)}`;
