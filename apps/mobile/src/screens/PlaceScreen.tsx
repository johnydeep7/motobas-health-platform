import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, View } from 'react-native';
import { allListings, getListingBooking, getListings, isTimeout, Listing, ListingBooking, Service, trackEvent } from '../api';
import { Btn, Card, Featured, Notice, T, arNum, colors, priceAr, space, type } from '../ui';
import { servicePrice } from '../facility';
import { cairoWeekday, dayHoursText, isMobile, KIND_AR, mapsHref, placeWebUrl, readDate, telHref, waHref, WEEKDAYS_AR } from '../place';
import { bookingState } from '../facility';
import { useTexts } from '../texts';

const slotFmt = (iso: string) =>
  new Date(iso).toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * One directory place on the phone, worded like the web page: what we know, how to reach it, and — when the place is
 * linked to an organisation that has open times — the services the customer can book straight from here.
 */
export default function PlaceScreen({
  listingId,
  onBack,
  onBook,
  onOpenClinic,
}: {
  listingId: string;
  onBack: () => void;
  onBook: (service: Service, presetSlot?: { id: string; startsAt: string }) => void;
  onOpenClinic: (branchId: string) => void;
}) {
  // The two sentences this screen shares with «النصوص» come from the table; the rest of the page's wording is the
  // app's own and has no key in the table yet.
  const { t } = useTexts();
  const [l, setL] = useState<Listing | null>(null);
  const [booking, setBooking] = useState<ListingBooking | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setState('loading');
    const r = await getListings();
    if (!r.ok) {
      setMsg(
        isTimeout(r)
          ? 'الموقع مش بيرد دلوقتي. جرّب تاني بعد شوية.'
          : r.status === 0
            ? 'مفيش اتصال بالإنترنت.'
            : 'مقدرناش نحمّل بيانات المكان.',
      );
      setState('error');
      return;
    }
    const found = allListings(r.data).find((x) => x.id === listingId);
    if (!found) {
      setState('missing');
      return;
    }
    setL(found);
    setState('ok');
    void getListingBooking(listingId)
      .then((b) => {
        if (b.ok) setBooking(b.data);
      })
      .catch(() => undefined);
  }, [listingId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (state === 'loading')
    return (
      <View style={{ padding: 16, gap: space.md }}>
        <Btn label="رجوع" kind="ghost" onPress={onBack} />
        <T muted>جاري التحميل...</T>
      </View>
    );
  if (state === 'error')
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: space.md }}>
        <Btn label="رجوع" kind="ghost" onPress={onBack} />
        <Notice text={msg} />
        <Btn label="إعادة المحاولة" onPress={() => void load()} />
      </ScrollView>
    );
  if (state === 'missing' || !l)
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: space.md }}>
        <Btn label="رجوع" kind="ghost" onPress={onBack} />
        <Notice text="المكان ده مش موجود في الدليل أو اتشال." />
        <Btn label="ارجع لدليل الأماكن" onPress={onBack} />
      </ScrollView>
    );

  const unverified = l.verification !== 'VERIFIED';
  const open = (url: string) => void Linking.openURL(url);
  // A request-based service needs no slot, so the section appears for it too; a direct one without a slot does not
  // pretend to be bookable.
  const bookable = !!booking?.linked && booking.services.some((sv) => ['BOOKABLE', 'REQUEST'].includes(bookingState(sv)));
  const mapUrl =
    typeof l.latitude === 'number' && typeof l.longitude === 'number'
      ? `https://www.google.com/maps/dir/?api=1&destination=${l.latitude}%2C${l.longitude}`
      : mapsHref(l.nameAr, l.addressText ?? '', l.villageNameAr);
  /** Same words the web share uses: the place, its phone, and the public page link. */
  async function share() {
    const message = `${l!.nameAr} - ${l!.villageNameAr}${l!.phone ? `\nتليفون: ${l!.phone}` : ''}\n${placeWebUrl(l!.id)}`;
    try {
      await Share.share({ message });
    } catch {
      /* the person closed the share sheet */
    }
  }
  /** The place's bookable service, shaped like the services the search screen returns, so the booking screen is unchanged. */
  const asService = (sv: ListingBooking['services'][number]): Service => ({
    id: sv.id,
    bookingMode: sv.bookingMode === 'REQUEST' ? 'REQUEST' : sv.bookingMode === 'CONTACT_ONLY' ? 'CONTACT_ONLY' : 'DIRECT',
    medicalService: { nameAr: sv.name, category: 'CONSULTATION' },
    branch: {
      id: '',
      name: sv.branch,
      phone: l.phone,
      organizationId: booking?.organization?.id,
      village: { nameAr: l.villageNameAr },
      organization: { name: booking?.organization?.name ?? l.nameAr },
    },
    doctor: sv.doctor ? { fullName: sv.doctor } : null,
    nextSlotAt: sv.slots[0]?.startsAt ?? null,
    price: sv.price,
  });

  /**
   * One fact as the site's table draws it: the label in the muted column and the value beside it, with a hairline between
   * rows. A phone number is a left-to-right run inside a right-to-left line, so it is isolated or the digits come out
   * reversed.
   */
  const Fact = ({ label, value, ltr }: { label: string; value: string; ltr?: boolean }) => (
    <View
      style={{
        flexDirection: 'row-reverse',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
        borderTopWidth: 1,
        borderTopColor: colors.line,
        paddingTop: 8,
        marginTop: 8,
      }}
    >
      <T muted size={type.small}>
        {label}
      </T>
      <T size={type.small} style={[{ flexShrink: 1, textAlign: 'left' }, ltr ? { writingDirection: 'ltr' } : null]}>
        {ltr ? `\u2066${value}\u2069` : value}
      </T>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="رجوع"
        onPress={onBack}
        hitSlop={8}
        style={{ alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: 4, minHeight: 32 }}
      >
        <T size={type.h3} style={{ color: colors.brand }}>
          ‹
        </T>
        <T size={type.small} style={{ color: colors.brand }}>
          رجوع
        </T>
      </Pressable>
      <Card>
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <T muted size={type.small}>
            {KIND_AR[l.kind] ?? t('place.eyebrow.fallback')} · {l.specialtyAr}
          </T>
          {l.featured ? <Featured /> : null}
        </View>
        <T bold size={type.display}>
          {l.nameAr}
        </T>
        <T muted size={type.small}>
          {l.villageNameAr}
          {l.addressText ? ` · ${l.addressText}` : ''}
        </T>
        {unverified ? (
          <T
            size={type.micro}
            bold
            style={{
              alignSelf: 'flex-end',
              backgroundColor: colors.warnSoft,
              color: colors.warn,
              paddingHorizontal: 12,
              paddingVertical: space.xs,
              borderRadius: 999,
              overflow: 'hidden',
            }}
          >
            لسه بيتأكد
          </T>
        ) : null}
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
          {l.phone ? (
            <Btn
              label="اتصل"
              onPress={() => {
                void trackEvent({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id });
                open(telHref(l.phone as string));
              }}
            />
          ) : null}
          {l.phone && isMobile(l.phone) ? (
            <Btn
              label="واتساب"
              kind="ghost"
              onPress={() => {
                void trackEvent({ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id });
                open(waHref(l.phone as string));
              }}
            />
          ) : null}
          <Btn label="شارك" kind="ghost" onPress={() => void share()} />
        </View>
      </Card>

      <Card>
        <T bold size={type.h2}>
          البيانات
        </T>
        <Fact label="النوع" value={KIND_AR[l.kind] ?? t('place.facts.place')} />
        <Fact label="التخصص" value={l.specialtyAr} />
        <Fact label="القرية أو البلد" value={l.villageNameAr} />
        <Fact label="العنوان" value={l.addressText ?? 'مفيش عنوان منشور لحد دلوقتي'} />
        <Fact label="التليفون" value={l.phone ?? 'مفيش تليفون منشور'} ltr={!!l.phone} />
        {unverified ? (
          <T muted size={type.small} style={{ marginTop: 8 }}>
            البيانات دي اتجمعت من مصدر عام ولسه حدش أكدها بالتليفون. اتصل وأكد قبل ما تروح.
          </T>
        ) : null}
      </Card>

      <Card>
        <T bold size={type.h2}>
          مواعيد العمل
        </T>
        {l.hours ? (
          <>
            {WEEKDAYS_AR.map((day, idx) => {
              const value = dayHoursText(l.hours, idx);
              const today = idx === cairoWeekday();
              // The site tints today's row and bolds it, so the one line a person needs is the one that stands out.
              return (
                <View
                  key={day}
                  style={{
                    flexDirection: 'row-reverse',
                    justifyContent: 'space-between',
                    borderTopWidth: idx ? 1 : 0,
                    borderTopColor: colors.line,
                    paddingTop: 8,
                    paddingBottom: space.xs,
                    paddingHorizontal: today ? 8 : 0,
                    marginHorizontal: today ? -8 : 0,
                    borderRadius: today ? 8 : 0,
                    backgroundColor: today ? colors.brandSoft : 'transparent',
                  }}
                >
                  <T size={type.small} bold={today} style={today ? { color: colors.brandDark } : undefined}>
                    {day}
                    {today ? ' (النهاردة)' : ''}
                  </T>
                  <T
                    size={type.small}
                    bold={today}
                    muted={value === 'مش معروف' || value === 'مقفول'}
                    style={today ? { color: colors.brandDark } : undefined}
                  >
                    {value}
                  </T>
                </View>
              );
            })}
            {l.hours.note ? (
              <T muted size={type.micro}>
                {l.hours.note}
              </T>
            ) : null}
            <T muted size={type.micro}>
              المواعيد دي منشورة في مصدر عام{l.hours.checkedAt ? `، اتقرت آخر مرة ${readDate(l.hours.checkedAt)}` : ''}، وممكن تتغير في
              الأعياد أو الطوارئ. كلم المكان قبل ما تروح.
            </T>
          </>
        ) : (
          <T muted size={type.small}>
            مواعيد العمل مش منشورة للمكان ده. اتصل واسأل قبل ما تروح.
          </T>
        )}
      </Card>

      <Card>
        <T bold size={type.h2}>
          تعمل إيه لو محتاج خدمة أو ميعاد؟
        </T>
        <T size={type.small}>
          {l.phone
            ? `١. اتصل على ${'\u2066'}${l.phone}${'\u2069'} واسأل عن المواعيد والسعر.`
            : '١. مفيش رقم منشور للمكان ده. اسأل في المنطقة أو دوّر على العنوان في الخريطة.'}
        </T>
        <T size={type.small}>
          {bookable
            ? '٢. الحجز أونلاين متاح تحت في «الخدمات المتاحة للحجز»: اختار الميعاد وكمّل بياناتك.'
            : '٢. الحجز أونلاين مش متاح للمكان ده لسه. لو عايز حجز بميعاد، دوّر في البحث على خدمة متاحة في نفس التخصص.'}
        </T>
        <T size={type.small}>٣. قبل ما تروح تأكد إنه فاتح النهاردة، وخد معاك أي تحاليل أو أشعة قديمة.</T>
      </Card>

      {booking?.linked && (booking.branches?.length ?? 0) > 0 ? (
        <Card>
          <T bold size={18}>
            صفحة المكان
          </T>
          <T muted size={14}>
            شوف اللي المكان بينشره بنفسه: الكتالوج والأسعار والعروض والصور.
          </T>
          {booking!.branches!.map((b) => (
            <Btn
              key={b.id}
              label={booking!.branches!.length > 1 ? `افتح صفحة ${b.name}` : 'افتح صفحة المكان'}
              onPress={() => onOpenClinic(b.id)}
            />
          ))}
        </Card>
      ) : null}

      {bookable ? (
        <Card>
          <T bold size={18}>
            الخدمات المتاحة للحجز
          </T>
          <T muted size={14}>
            الحجز بيتم مع {booking?.organization?.name} نفسها، ولو الميعاد متاح بيتأكد على طول.
          </T>
          {booking!.services.map((sv) => {
            const state = bookingState(sv);
            return (
              <View key={sv.id} style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.md }}>
                <T bold>
                  {sv.name}
                  {sv.doctor ? ` · د. ${sv.doctor}` : ''}
                </T>
                <T muted size={14}>
                  {servicePrice(sv.price, sv.currency, sv.price !== null)}
                  {sv.durationMinutes ? ` · ${arNum(sv.durationMinutes)} دقيقة` : ''}
                </T>
                {sv.slots.length ? (
                  <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
                    {sv.slots.map((slot) => (
                      <Btn
                        key={slot.id}
                        label={slotFmt(slot.startsAt)}
                        kind="ghost"
                        onPress={() => onBook(asService(sv), { id: slot.id, startsAt: slot.startsAt })}
                      />
                    ))}
                  </View>
                ) : (
                  <T muted size={14}>
                    {state === 'REQUEST'
                      ? 'طلب حجز: المكان هيتواصل معاك يأكد الميعاد.'
                      : state === 'CONTACT_ONLY'
                        ? 'الخدمة دي بتتم بالتواصل مع المكان.'
                        : 'مفيش مواعيد فاضية في الـ14 يوم الجاية.'}
                  </T>
                )}
                {state === 'REQUEST' ? <Btn label="اطلب حجز" onPress={() => onBook(asService(sv))} /> : null}
                {(state === 'CONTACT_ONLY' || state === 'NO_SLOTS') && l.phone ? (
                  <Btn label="اتصال" kind="ghost" onPress={() => open(`tel:${l.phone}`)} />
                ) : null}
              </View>
            );
          })}
        </Card>
      ) : null}

      <Card>
        <T bold>المكان على الخريطة</T>
        {typeof l.latitude === 'number' && typeof l.longitude === 'number' ? (
          <T muted size={14}>
            الموقع مسجل على الخريطة.
          </T>
        ) : (
          <T muted size={14}>
            الموقع بالظبط لسه ما اتسجلش. ده بحث عن الاسم والقرية في الخرايط.
          </T>
        )}
        <Btn label="دوّر على المكان في الخرايط" kind="ghost" onPress={() => open(mapUrl)} />
      </Card>

      <T muted size={13}>
        المعلومات دي للاسترشاد فقط ومش بديل عن استشارة طبيب. المواعيد والأسعار بتتأكد من المكان نفسه.
      </T>
    </ScrollView>
  );
}
