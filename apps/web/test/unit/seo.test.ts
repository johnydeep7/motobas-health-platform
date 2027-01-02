import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  SCHEMA_TYPE_BY_KIND,
  SCHEMA_TYPE_BY_ORG,
  clip,
  facilityDescription,
  facilityJsonLd,
  facilityMetadata,
  facilityTitle,
  jsonLdScript,
  placeDescription,
  placeJsonLd,
  placeMetadata,
  placeTitle,
  siteJsonLd,
  villageMetadata,
  typeLabelOf,
  SHARE_IMAGE,
} from '../../app/_lib/seo';
import { siteUrl } from '../../app/_lib/site';

const clinic = {
  id: 'b1',
  name: 'الفرع الرئيسي',
  addressLine: 'شارع الجمهورية',
  phone: '01004419520',
  latitude: 31.2456,
  longitude: 30.5234,
  village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
  organization: {
    id: 'o1',
    name: 'عيادة النور',
    type: 'CLINIC',
    description: 'عيادة باطنة وأطفال بفريق من ثلاثة أطباء ومعمل تحاليل داخل العيادة.',
    logoUrl: 'https://cdn.example/logo.png',
  },
  hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }],
  services: [
    { id: 's1', price: 150, currency: 'EGP', medicalService: { nameAr: 'كشف باطنة', description: null } },
    { id: 's2', price: null, currency: 'EGP', medicalService: { nameAr: 'استشارة', description: null } },
  ],
  facility: {
    photos: [{ id: 'p1', url: '/directory/branches/b1/photos/p1' }],
    items: [{ id: 'i1', nameAr: 'جهاز قياس ضغط', description: null, price: 250, currency: 'EGP', isAvailable: true }],
    publishedHours: [],
  },
};

const place = {
  id: 'l1',
  kind: 'PHARMACY',
  nameAr: 'صيدلية الشفا',
  specialtyAr: 'صيدلية',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: '01004419520',
  latitude: 31.2456,
  longitude: 30.5234,
  verification: 'VERIFIED' as const,
  hours: { note: null, checkedAt: '2026-12-01', days: [{ weekday: 2, closed: false, windows: [{ opensAt: '08:00', closesAt: '23:00' }] }] },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the site address', () => {
  it('uses the configured domain when there is one', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas.example/');
    expect(siteUrl()).toBe('https://motobas.example');
  });

  it('falls back to the deployed address so links are never relative', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    expect(siteUrl()).toBe('https://motobas-web.onrender.com');
  });
});

describe('facility page metadata', () => {
  it('titles the page with the place, its type and its village', () => {
    expect(facilityTitle(clinic)).toBe('عيادة النور · عيادة في مطوبس');
  });

  it('uses the introduction the facility wrote as the description', () => {
    expect(facilityDescription(clinic)).toBe(clinic.organization.description);
  });

  it('builds a description from the facts when the facility wrote no introduction', () => {
    const bare = { ...clinic, organization: { ...clinic.organization, description: null } };
    const text = facilityDescription(bare);
    expect(text).toContain('عيادة في مطوبس');
    expect(text).toContain('كشف باطنة');
    expect(text).toContain('01004419520');
  });

  it('points the canonical link at the facility page on this site, never anywhere else', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    const meta = facilityMetadata(clinic);
    expect(meta.alternates?.canonical).toBe('https://motobas-web.onrender.com/clinic/b1');
    expect(meta.openGraph?.url).toBe('https://motobas-web.onrender.com/clinic/b1');
    expect(meta.robots).toEqual({ index: true, follow: true });
  });

  it('falls back to the site card when the facility has no photo of its own', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    const bare = { ...clinic, organization: { ...clinic.organization, logoUrl: null }, facility: { ...clinic.facility, photos: [] } };
    const meta = facilityMetadata(bare);
    expect(meta.openGraph?.images).toEqual([SHARE_IMAGE]);
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image', images: ['/og.png'] });
  });

  it('shows the facility photo in the share card, made absolute', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    const meta = facilityMetadata(clinic);
    expect(meta.openGraph?.images).toEqual([
      { url: 'https://motobas-web.onrender.com/api/v1/directory/branches/b1/photos/p1', alt: 'عيادة النور' },
    ]);
  });
});

describe('every page shares with the site picture', () => {
  it('gives a place page the picture and the large card', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    const meta = placeMetadata(place);
    expect(meta.openGraph?.images).toEqual([SHARE_IMAGE]);
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image', images: ['/og.png'] });
  });
});

describe('facility structured data', () => {
  const ld = facilityJsonLd(clinic) as Record<string, any>;

  it('describes the place with the type that fits it', () => {
    expect(ld['@type']).toBe('MedicalClinic');
    expect(SCHEMA_TYPE_BY_ORG.PHARMACY).toBe('Pharmacy');
    expect(SCHEMA_TYPE_BY_ORG.HOSPITAL).toBe('Hospital');
    expect(SCHEMA_TYPE_BY_ORG.LABORATORY).toBe('DiagnosticLab');
  });

  it('carries the name, address, phone, map point and opening hours', () => {
    expect(ld.name).toBe('عيادة النور');
    expect(ld.telephone).toBe('01004419520');
    // The locality is the place's own village and the region is the governorate it sits in. The region used to be the
    // district («مطوبس»), which told Google the clinic was in a village and never named Kafr El Sheikh at all.
    expect(ld.address).toEqual({
      '@type': 'PostalAddress',
      streetAddress: 'شارع الجمهورية',
      addressLocality: 'مطوبس',
      addressRegion: 'كفر الشيخ',
      addressCountry: 'EG',
    });
    expect(ld.geo).toEqual({ '@type': 'GeoCoordinates', latitude: 31.2456, longitude: 30.5234 });
    expect(ld.openingHoursSpecification).toEqual([
      { '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/Sunday', opens: '10:00', closes: '14:00' },
    ]);
    expect(ld.url).toMatch(/\/clinic\/b1$/);
  });

  const postalAddress = (data: ReturnType<typeof facilityJsonLd>) => data.address as { addressLocality?: string; addressRegion?: string };

  it('keeps the village as the locality and names the governorate as the region', () => {
    const inVillage = {
      ...clinic,
      village: { nameAr: 'برمبال', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
    };
    const address = postalAddress(facilityJsonLd(inVillage));
    expect(address.addressLocality).toBe('برمبال');
    expect(address.addressRegion).toBe('كفر الشيخ');
  });

  it('still names the governorate when the record carries no governorate of its own', () => {
    const bare = { ...clinic, village: { nameAr: 'برمبال', district: { nameAr: 'مطوبس' } } };
    const address = postalAddress(facilityJsonLd(bare));
    expect(address.addressLocality).toBe('برمبال');
    expect(address.addressRegion).toBe('كفر الشيخ');
  });

  it('lists the services and products with their prices', () => {
    const offers = ld.hasOfferCatalog.itemListElement as Array<Record<string, any>>;
    expect(offers).toHaveLength(2);
    expect(offers[0]).toMatchObject({
      name: 'جهاز قياس ضغط',
      price: 250,
      priceCurrency: 'EGP',
      availability: 'https://schema.org/InStock',
    });
    expect(offers[1]).toMatchObject({ name: 'كشف باطنة', price: 150 });
    // A price the facility never confirmed stays out of the structured data.
    expect(offers.some((o) => o.name === 'استشارة')).toBe(false);
  });

  it('leaves out what the facility never filled in instead of inventing it', () => {
    const bare = facilityJsonLd({
      ...clinic,
      phone: null,
      latitude: null,
      longitude: null,
      hours: [],
      services: [],
      facility: undefined,
    }) as Record<string, any>;
    expect(bare.telephone).toBeUndefined();
    expect(bare.geo).toBeUndefined();
    expect(bare.openingHoursSpecification).toBeUndefined();
    expect(bare.hasOfferCatalog).toBeUndefined();
    expect(bare.address.addressLocality).toBe('مطوبس');
  });

  it('cannot be broken out of by a "<" in the data', () => {
    const html = jsonLdScript({ name: '</script><script>alert(1)</script>' });
    expect(html).not.toContain('</script>');
    expect(JSON.parse(html).name).toBe('</script><script>alert(1)</script>');
  });
});

describe('directory place structured data', () => {
  it('describes the place as the kind of business it is', () => {
    expect(SCHEMA_TYPE_BY_KIND.PHARMACY).toBe('Pharmacy');
    const ld = placeJsonLd(place) as Record<string, any>;
    expect(ld['@type']).toBe('Pharmacy');
    expect(ld.name).toBe('صيدلية الشفا');
    expect(ld.address.addressLocality).toBe('مطوبس');
    expect(ld.openingHoursSpecification).toEqual([
      { '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/Tuesday', opens: '08:00', closes: '23:00' },
    ]);
  });

  it('canonicalises to its own page and keeps the village in the title', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    expect(placeTitle(place)).toBe('صيدلية الشفا · صيدلية في مطوبس');
    expect(placeMetadata(place).alternates?.canonical).toBe('https://motobas-web.onrender.com/directory/place/l1');
  });

  it('says out loud when a place is not confirmed yet', () => {
    expect(placeDescription({ ...place, verification: 'UNVERIFIED' })).toContain('محتاجة تأكيد');
  });
});

describe('the site itself', () => {
  it('names the site and points Google at its search box', () => {
    const ld = siteJsonLd() as Record<string, any>;
    const site = ld['@graph'][0];
    expect(site['@type']).toBe('WebSite');
    expect(site.inLanguage).toBe('ar-EG');
    expect(site.potentialAction.target.urlTemplate).toContain('/search?q={search_term_string}');
  });

  it('clips long text at a word boundary', () => {
    const text = clip('كلمة '.repeat(60), 40);
    expect(text.length).toBeLessThanOrEqual(41);
    expect(text.endsWith('…')).toBe(true);
    expect(text).not.toContain('  ');
  });

  it('falls back to a plain label for an unknown place type', () => {
    expect(typeLabelOf('SOMETHING_NEW')).toBe('منشأة صحية');
  });
});

describe('the trail a page hands Google', () => {
  type Step = { '@type': string; position: number; name: string; item: string };
  type Trail = { breadcrumb: { '@type': string; itemListElement: Step[] } };

  it('names every step from the front page to one pharmacy in a village', () => {
    const ld = placeJsonLd(place) as Trail & { areaServed: { name: string }; isPartOf: { '@type': string } };
    expect(ld.breadcrumb['@type']).toBe('BreadcrumbList');
    expect(ld.breadcrumb.itemListElement.map((step) => step.name)).toEqual(['الرئيسية', 'ميعادك', 'مطوبس', 'صيدلية الشفا']);
    expect(ld.breadcrumb.itemListElement[2].item).toContain(`/directory/village/${encodeURIComponent('مطوبس')}`);
    // Where the place serves, in the words a person would use, so a result can be placed in a governorate.
    expect(ld.areaServed.name).toContain('كفر الشيخ');
    expect(ld.isPartOf['@type']).toBe('WebSite');
  });

  it('gives a facility page the same trail, ending at the facility', () => {
    const ld = facilityJsonLd(clinic) as Trail;
    expect(ld.breadcrumb['@type']).toBe('BreadcrumbList');
    expect(ld.breadcrumb.itemListElement.at(-1)?.name).toBe('عيادة النور');
    expect(ld.breadcrumb.itemListElement.at(-1)?.item).toMatch(/\/clinic\/b1$/);
  });

  it('says a place can be booked only when it really can', () => {
    const bookable = { services: [{ id: 's1', name: 'كشف', price: 100, currency: 'EGP' }] } as unknown as Parameters<
      typeof placeDescription
    >[1];
    expect(placeDescription(place, bookable)).toContain('تحجز ميعاد');
    expect(placeDescription(place)).not.toContain('تحجز ميعاد');
  });
});

describe('a village page in the directory', () => {
  it('names the sections the village really holds and the nearest appointment it can offer', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    const meta = villageMetadata('برمبال', 8, { specialties: ['أسنان', 'صيدلية', 'معامل التحاليل'], nextSlot: 'النهاردة ٦:٣٠ م' });
    expect(meta.title).toBe('دكاترة وعيادات وصيدليات برمبال (مطوبس)');
    expect(String(meta.description)).toContain('8 مكان طبي في برمبال');
    expect(String(meta.description)).toContain('أسنان، صيدلية، معامل التحاليل');
    expect(String(meta.description)).toContain('وأقرب ميعاد متاح للحجز النهاردة ٦:٣٠ م');
    expect(meta.alternates?.canonical).toContain(`/directory/village/${encodeURIComponent('برمبال')}`);
    expect(meta.robots).toEqual({ index: true, follow: true });
  });

  it('says nothing it does not know: no sections and no appointment still read as a page', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    const meta = villageMetadata('الروس', 0);
    expect(String(meta.description)).toContain('الروس');
    expect(String(meta.description)).not.toContain('أقرب ميعاد');
  });
});
