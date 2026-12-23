import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Linking, ScrollView, View } from 'react-native';
import { API_BASE, Clinic, getClinic, Service, trackEvent } from '../api';
import {
  blockLabel,
  bookingState,
  catalogHeading,
  cairoWeekdayToday,
  FACILITY_TYPE_AR,
  facilityShape,
  formatPrice,
  groupItems,
  hoursToShow,
  offerValidity,
  servicePrice,
  servicesHeading,
  WEEKDAYS_AR,
} from '../facility';
import { BackLink, Btn, Card, Loading, Notice, T, arNum, colors, priceAr, shape as radii, space, type } from '../ui';
import { BOOKING_MODE_AR } from '../labels';

const CATEGORY: Record<string, string> = { CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' };
// The booking mode in the words the site uses, from the shared contracts package.
const MODE_AR = BOOKING_MODE_AR;
const slotFmt = (iso: string) =>
  new Date(iso).toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * One place's page on the phone, with the same content as the web page: the place's own catalogue (services for a
 * clinic, products for a pharmacy, departments for a complex), its prices and what is available, its running offers,
 * its photos, its hours and the services a patient can book from here.
 */
export default function ClinicScreen({ branchId, onBack, onBook }: { branchId: string; onBack: () => void; onBook: (s: Service) => void }) {
  const [c, setC] = useState<Clinic | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [today] = useState(() => cairoWeekdayToday());
  const load = useCallback(async () => {
    setState('loading');
    const r = await getClinic(branchId);
    if (r.ok) {
      setC(r.data);
      setState('ok');
      void trackEvent({ type: 'PROVIDER_VIEW', organizationId: r.data.organization.id });
    } else setState('error');
  }, [branchId]);
  useEffect(() => {
    void load();
  }, [load]);

  const facility = c?.facility;
  const shape = facilityShape(c?.organization.type);
  const shown = useMemo(() => hoursToShow(facility?.publishedHours, c?.hours), [facility, c]);
  const todayHours = useMemo(() => shown.rows.filter((h) => h.weekday === today), [shown, today]);
  /** Photos the place uploaded itself first, then the links it published: the same order the web page shows. */
  const gallery = useMemo(() => {
    if (!c) return [] as string[];
    return [...(c.facility?.photos ?? []).map((p) => `${API_BASE}${p.url}`), ...c.photoUrls];
  }, [c]);

  if (state === 'loading')
    return (
      <View style={{ padding: 16, gap: space.md }}>
        <BackLink onPress={onBack} />
        <Loading />
      </View>
    );
  if (state === 'error' || !c)
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: space.md }}>
        <BackLink onPress={onBack} />
        <Notice text="مقدرناش نحمّل بيانات المكان. لو الصفحة مش منشورة، الإدارة لسه ما وثّقتش المكان أو الفرع مش مفعّل." />
        <Btn label="إعادة المحاولة" onPress={() => void load()} />
      </ScrollView>
    );

  const mapUrl =
    c.latitude !== null && c.longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${c.latitude}%2C${c.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.organization.name} ${c.addressLine} ${c.village.nameAr} مطوبس`)}`;
  const asService = (s: Clinic['services'][number]): Service => ({
    id: s.id,
    bookingMode: s.bookingMode as Service['bookingMode'],
    medicalService: { nameAr: s.medicalService.nameAr, category: s.medicalService.category },
    branch: {
      id: c.id,
      name: c.name,
      phone: c.phone,
      organizationId: c.organization.id,
      village: { nameAr: c.village.nameAr },
      organization: { name: c.organization.name },
    },
    doctor: s.doctor ? { fullName: s.doctor.fullName } : null,
    nextSlotAt: s.nextSlotAt,
    onlinePaymentAvailable: s.onlinePaymentAvailable,
    price: s.price,
  });
  const items = facility?.items ?? [];
  const offers = facility?.offers ?? [];
  const typeLabel = FACILITY_TYPE_AR[c.organization.type] ?? 'منشأة صحية';
  const catalog = catalogHeading(shape);
  const servicesHead = servicesHeading(shape);
  const hasBookable = c.services.some((s) => ['BOOKABLE', 'REQUEST'].includes(bookingState(s)));

  const services = (
    <View style={{ gap: 12 }}>
      <View style={{ gap: space.xs }}>
        <T bold size={type.h2}>
          {servicesHead.title}
        </T>
        <T muted size={type.small}>
          {servicesHead.hint}
        </T>
      </View>
      {!c.services.length && (
        <Notice text="مفيش خدمات متاحة للحجز دلوقتي. المكان موجود في الدليل، لكن لسه ما ضافش خدمات أو الإدارة ما فعّلتهمش." />
      )}
      {c.services.map((s) => {
        // A direct service with no published slot cannot be booked, so the card offers the phone instead of a dead form.
        const state = bookingState(s);
        return (
          <Card key={s.id}>
            <T muted size={type.small}>
              {CATEGORY[s.medicalService.category] ?? 'خدمة'} · {MODE_AR[s.bookingMode] ?? s.bookingMode}
            </T>
            <T bold size={type.body}>
              {s.medicalService.nameAr}
              {s.doctor ? ` · د. ${s.doctor.fullName}` : ''}
            </T>
            {s.medicalService.description ? (
              <T muted size={type.small}>
                {s.medicalService.description}
              </T>
            ) : null}
            <T>السعر: {servicePrice(s.price, s.currency, Boolean(s.priceVerifiedAt))}</T>
            {s.durationMinutes ? (
              <T muted size={type.small}>
                الكشف حوالي {arNum(s.durationMinutes)} دقيقة
              </T>
            ) : null}
            {state === 'BOOKABLE' && s.nextSlotAt ? (
              <T muted size={type.small}>
                أقرب ميعاد: {slotFmt(s.nextSlotAt)}
              </T>
            ) : null}
            {state === 'NO_SLOTS' ? (
              <T muted size={type.small}>
                مفيش مواعيد للحجز دلوقتي. كلم المكان تحجز.
              </T>
            ) : null}
            <T muted size={type.micro}>
              {s.onlinePaymentAvailable ? 'الحجز مجاني، والدفع كاش أو أونلاين' : 'الحجز مجاني، والدفع كاش في المكان'}
            </T>
            {state === 'BOOKABLE' || state === 'REQUEST' ? (
              <Btn label={state === 'BOOKABLE' ? 'احجز ميعاد' : 'اطلب حجز'} onPress={() => onBook(asService(s))} />
            ) : c.phone ? (
              <Btn label="اتصال" kind="ghost" onPress={() => void Linking.openURL(`tel:${c.phone}`)} />
            ) : (
              <T muted>تواصل مباشر مع المكان</T>
            )}
          </Card>
        );
      })}
    </View>
  );

  const catalogBlock = items.length ? (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <T bold size={type.h2}>
          {catalog.title}
        </T>
        <T muted size={type.small}>
          {catalog.hint}
        </T>
      </View>
      <Card>
        {groupItems(items).map((group, gi) => (
          <View
            key={group.category ?? 'other'}
            style={{ gap: 8, borderTopWidth: gi ? 1 : 0, borderTopColor: colors.line, paddingTop: gi ? 12 : 0 }}
          >
            {group.category ? (
              <T bold size={type.body} style={{ color: colors.brand }}>
                {group.category}
              </T>
            ) : null}
            {group.items.map((item, idx) => (
              <View key={item.id} style={{ gap: 4, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.line, paddingTop: idx ? 8 : 0 }}>
                <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
                  <T bold size={type.body} style={{ flexShrink: 1 }}>
                    {item.nameAr}
                  </T>
                  <T size={type.small} bold style={{ color: colors.brand }}>
                    {priceAr(item.price, item.currency)}
                  </T>
                </View>
                {item.description ? (
                  <T muted size={type.small}>
                    {item.description}
                  </T>
                ) : null}
                <T
                  size={type.micro}
                  bold
                  style={{
                    alignSelf: 'flex-end',
                    paddingHorizontal: space.md,
                    paddingVertical: space.xs,
                    borderRadius: 999,
                    backgroundColor: item.isAvailable ? colors.soft : colors.dangerSoft,
                    color: item.isAvailable ? colors.brandDark : colors.danger,
                  }}
                >
                  {item.isAvailable ? 'متوفر' : 'غير متوفر'}
                </T>
              </View>
            ))}
          </View>
        ))}
      </Card>
    </View>
  ) : null;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <BackLink onPress={onBack} />

      <Card>
        <View style={{ flexDirection: 'row-reverse', gap: 12, alignItems: 'center' }}>
          {c.organization.logoUrl ? (
            <Image
              source={{ uri: c.organization.logoUrl }}
              accessibilityLabel={`شعار ${c.organization.name}`}
              style={{ width: 60, height: 60, borderRadius: 16, backgroundColor: colors.wash }}
            />
          ) : null}
          <View style={{ flex: 1 }}>
            <T muted size={type.small}>
              {typeLabel} · موثّق من الإدارة
            </T>
            <T bold size={type.display}>
              {c.organization.name}
            </T>
            <T muted>
              {c.name} · {c.village.nameAr}، مركز {c.village.district.nameAr}
            </T>
          </View>
        </View>
        {todayHours.length ? (
          <T bold size={type.small} style={{ color: colors.brand }}>
            النهاردة: {todayHours.map(blockLabel).join('، ')}
          </T>
        ) : (
          <T muted size={type.small}>
            {shown.source === 'none'
              ? 'مواعيد العمل النهاردة مش مسجلة. كلم المكان قبل ما تروح.'
              : 'النهاردة مش من ضمن أيام العمل المسجلة. كلم المكان قبل ما تروح.'}
          </T>
        )}
        <T>{c.addressLine}</T>
      </Card>

      {gallery.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {gallery.map((url) => (
            <Image
              key={url}
              source={{ uri: url }}
              accessibilityLabel={`صورة من ${c.organization.name}`}
              style={{ width: 220, height: 150, borderRadius: radii.rCard, backgroundColor: colors.wash }}
            />
          ))}
        </ScrollView>
      )}

      {offers.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {offers.map((offer) => (
            <View
              key={offer.id}
              style={{
                width: 260,
                gap: space.sm,
                backgroundColor: colors.warnSoft,
                borderWidth: 1,
                borderColor: '#f0d9a8',
                borderRadius: radii.rCard,
                padding: space.md,
              }}
            >
              <T
                size={type.micro}
                bold
                style={{
                  alignSelf: 'flex-end',
                  backgroundColor: colors.accent,
                  color: colors.warn,
                  paddingHorizontal: space.md,
                  paddingVertical: space.xs,
                  borderRadius: 999,
                }}
              >
                عرض
              </T>
              <T bold size={type.body}>
                {offer.titleAr}
              </T>
              {offer.details ? <T size={type.small}>{offer.details}</T> : null}
              {offerValidity(offer) ? (
                <T muted size={type.micro}>
                  {offerValidity(offer)}
                </T>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}

      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
        {c.phone ? <Btn label="اتصل" onPress={() => void Linking.openURL(`tel:${c.phone}`)} /> : null}
        <Btn label="الموقع على الخريطة" kind="ghost" onPress={() => void Linking.openURL(mapUrl)} />
      </View>

      <Card>
        <T bold>عن المكان</T>
        {c.organization.description ? (
          <T>{c.organization.description}</T>
        ) : (
          <T muted size={type.small}>
            المكان لسه ما كتبش تعريف بنفسه. البيانات اللي فوق مسجلة من الإدارة.
          </T>
        )}
        <T>
          <T bold size={type.small}>
            العنوان:{' '}
          </T>
          {c.addressLine}، {c.village.nameAr}، مركز {c.village.district.nameAr}
        </T>
        {c.directions ? (
          <T>
            <T bold size={type.small}>
              إزاي توصل:{' '}
            </T>
            {c.directions}
          </T>
        ) : null}
        {c.phone ? (
          <T>
            <T bold size={type.small}>
              التليفون:{' '}
            </T>
            {c.phone}
          </T>
        ) : null}
      </Card>

      <Card>
        <T bold>مواعيد العمل</T>
        {shown.rows.length ? (
          <>
            {WEEKDAYS_AR.map((day, idx) => {
              const blocks = shown.rows.filter((h) => h.weekday === idx);
              return (
                <View
                  key={day}
                  style={{
                    flexDirection: 'row-reverse',
                    justifyContent: 'space-between',
                    borderTopWidth: idx ? 1 : 0,
                    borderTopColor: colors.line,
                    paddingTop: space.sm,
                  }}
                >
                  <T size={type.small} bold={idx === today}>
                    {day}
                    {idx === today ? ' (النهاردة)' : ''}
                  </T>
                  <T size={type.small} bold={idx === today} muted={!blocks.length}>
                    {blocks.length ? blocks.map(blockLabel).join('، ') : 'مش مسجل'}
                  </T>
                </View>
              );
            })}
            <T muted size={type.micro}>
              {shown.source === 'published'
                ? 'المواعيد دي هي المواعيد المنشورة للحجز، وبتتحدّث لوحدها لما المكان يغيّر جدول العمل.'
                : 'المواعيد دي سجلها المكان. لو حصل تغيير في يوم عطلة أو عيد، كلمهم قبل ما تروح.'}
            </T>
          </>
        ) : (
          <T muted size={type.small}>
            المكان لسه ما سجلش مواعيد العمل. كلمه تعرف الميعاد.
          </T>
        )}
      </Card>

      {/* A pharmacy leads with its products and a complex with its departments; a clinic leads with its services. */}
      {shape === 'PRODUCTS' || shape === 'DEPARTMENTS' ? (
        <>
          {catalogBlock}
          {services}
        </>
      ) : (
        <>
          {services}
          {catalogBlock}
        </>
      )}

      {c.doctors.length > 0 && (
        <Card>
          <T bold>الأطباء</T>
          {c.doctors.map((d) => (
            <View key={d.id} style={{ gap: space.xs, marginTop: space.sm }}>
              <T bold>د. {d.fullName}</T>
              {d.specialties.length ? (
                <T muted size={type.small}>
                  {d.specialties.join('، ')}
                </T>
              ) : null}
              {d.professionalBio ? (
                <T size={type.small}>{d.professionalBio}</T>
              ) : (
                <T muted size={type.micro}>
                  الطبيب لسه ما كتبش نبذة عنه.
                </T>
              )}
            </View>
          ))}
        </Card>
      )}

      <T muted size={type.micro}>
        {hasBookable
          ? 'الحجز بيتم مع المكان نفسه، ولو الميعاد متاح بيتأكد على طول. المعلومات دي للاسترشاد ومش بديل عن استشارة طبيب.'
          : 'المعلومات دي للاسترشاد فقط ومش بديل عن استشارة طبيب. المواعيد والأسعار بتتأكد من المكان نفسه.'}
      </T>
    </ScrollView>
  );
}
