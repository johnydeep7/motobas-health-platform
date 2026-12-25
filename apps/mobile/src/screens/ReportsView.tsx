import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ApiResult } from '../api';
import { Card, Chip, Notice, T, colors, fmtDateTime, nextDays, shape, space, statusAr, type } from '../ui';
import { formatPrice } from '../facility';

type Day = {
  totals: { bookings: number; activeBookings: number; distinctPatients: number; byStatus: Record<string, number> };
  truncated: boolean;
  bookings: Array<{
    id: string;
    publicReference: string;
    patientNameSnapshot: string;
    patientPhoneSnapshot: string;
    status: string;
    confirmedStartAt: string | null;
    preferredStartAt: string | null;
    operationalNote: string | null;
    cancellationReason: string | null;
    createdAt: string;
    paymentMethod: string;
    service: string;
    doctor: string | null;
    clinic: { name: string };
    branch: { name: string };
    price: string | number | null;
    payment: { status: string } | null;
  }>;
};
type Stats = {
  totals: { activeBookings: number; distinctPatients: number; returningPatients: number; newPatients: number };
  rates: { cancelPct: number | null; noShowPct: number | null };
  daily: Array<{ date: string; bookings: number }>;
  weekdays: Array<{ name: string; avgBookings: number }>;
  hours: Array<{ hour: number; bookings: number }>;
  services: Array<{ name: string; bookings: number; pct: number | null }>;
  trendPct: number | null;
  forecast: {
    method: string;
    confidence: 'insufficient' | 'low' | 'medium';
    items: Array<{ date: string; weekday: string; alreadyBooked: number; expected: number | null; low: number; high: number }>;
  };
  insights: string[];
};

/** Plain View bars (no chart library): height is relative to the largest value, so it also works on small phones. */
function Bars({
  title,
  data,
  color = colors.brand,
  labelEvery = 1,
}: {
  title: string;
  data: Array<{ k: string; v: number }>;
  color?: string;
  labelEvery?: number;
}) {
  const max = Math.max(1, ...data.map((d) => d.v));
  return (
    <View accessible accessibilityLabel={`${title}: ${data.map((d) => `${d.k} ${d.v}`).join('، ')}`} style={{ gap: 4 }}>
      <T bold>{title}</T>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: space.xs, direction: 'ltr' }}>
        {data.map((d) => (
          <View key={d.k} style={{ flex: 1, height: Math.max(2, (d.v / max) * 90), backgroundColor: color, borderRadius: shape.rPill }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', direction: 'ltr' }}>
        {data.map((d, i) => (
          <View key={d.k} style={{ flex: 1 }}>
            {i % labelEvery === 0 ? (
              <T muted size={type.micro}>
                {d.k}
              </T>
            ) : null}
          </View>
        ))}
      </View>
      <T muted size={type.micro}>
        أعلى قيمة {max}
      </T>
    </View>
  );
}

export default function ReportsView({
  fetcher,
  base,
  extra,
  onExpired,
}: {
  fetcher: (path: string) => Promise<ApiResult<unknown>>;
  base: string;
  extra?: string;
  onExpired?: () => void;
}) {
  const days7 = nextDays(1)[0];
  const [date, setDate] = useState(days7);
  const [span, setSpan] = useState(30);
  const [day, setDay] = useState<Day | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [msg, setMsg] = useState('');
  const q = (o: string) => `${base}/${o}${extra ? (o.includes('?') ? '&' : '?') + extra : ''}`;
  const run = useCallback(async () => {
    setMsg('');
    const [d, s] = await Promise.all([fetcher(q(`day?date=${date}`)), fetcher(q(`analytics?days=${span}`))]);
    if (d.status === 401) {
      onExpired?.();
      return;
    }
    if (d.ok) setDay(d.data as Day);
    else {
      setDay(null);
      setMsg('مقدرناش نحمّل التقرير (أو دورك مش بيسمح).');
    }
    setStats(s.ok ? (s.data as Stats) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, span, base, extra]);
  useEffect(() => {
    void run();
  }, [run]);
  const past = Array.from({ length: 14 }, (_, i) =>
    new Date(Date.now() - i * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }),
  );
  const kpi = (n: string | number, l: string) => (
    <View style={{ flex: 1, minWidth: 100 }}>
      <T bold size={type.h1} tnum>
        {n}
      </T>
      <T muted size={type.micro}>
        {l}
      </T>
    </View>
  );
  return (
    <View style={{ gap: 12, padding: 16 }}>
      <T bold size={type.h2}>
        تقرير اليوم
      </T>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: space.sm }}>
        {past.map((d) => (
          <Chip key={d} label={d.slice(5)} active={d === date} onPress={() => setDate(d)} />
        ))}
      </View>
      <Notice text={msg} />
      {day && (
        <>
          <Card>
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              {kpi(day.totals.distinctPatients, 'مريض')}
              {kpi(day.totals.activeBookings, 'حجز فعّال')}
              {kpi(day.totals.bookings, 'كل الحجوزات')}
            </View>
            <T muted>
              {Object.entries(day.totals.byStatus)
                .map(([k, v]) => `${statusAr[k] ?? k}: ${v}`)
                .join(' · ') || 'مفيش حجوزات في اليوم ده.'}
            </T>
          </Card>
          {day.bookings.map((b) => (
            <Card key={b.id}>
              <T bold>
                {b.patientNameSnapshot} · {statusAr[b.status] ?? 'حالة غير معروفة'}
              </T>
              <T muted>
                {b.confirmedStartAt
                  ? fmtDateTime(b.confirmedStartAt)
                  : b.preferredStartAt
                    ? `الوقت المفضل: ${fmtDateTime(b.preferredStartAt)}`
                    : ''}
              </T>
              <T muted>
                {b.service}
                {b.doctor ? ` · د. ${b.doctor}` : ''} · {b.clinic.name} / {b.branch.name}
              </T>
              <T muted>
                {b.patientPhoneSnapshot} · {b.publicReference}
              </T>
              <T muted>
                {b.paymentMethod === 'ONLINE' ? `أونلاين: ${b.payment?.status ?? 'لسه'}` : 'كاش في العيادة'}
                {b.price !== null ? ` · السعر ${formatPrice(b.price, 'EGP')}` : ''} · اتحجز {fmtDateTime(b.createdAt)}
              </T>
              {b.operationalNote ? <T muted>ملاحظة: {b.operationalNote}</T> : null}
              {b.cancellationReason ? <T muted>سبب الإلغاء: {b.cancellationReason}</T> : null}
            </Card>
          ))}
        </>
      )}
      <T bold size={type.h2}>
        إحصائيات وتوقعات
      </T>
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        {[14, 30, 90].map((n) => (
          <Chip key={n} label={`${n} يوم`} active={span === n} onPress={() => setSpan(n)} />
        ))}
      </View>
      {stats && (
        <>
          <Card>
            <T bold>ملاحظات</T>
            {stats.insights.map((t) => (
              <T key={t}>• {t}</T>
            ))}
          </Card>
          <Card>
            <View style={{ flexDirection: 'row-reverse', gap: 8, flexWrap: 'wrap' }}>
              {kpi(stats.totals.activeBookings, 'حجز')}
              {kpi(stats.totals.distinctPatients, `مريض (${stats.totals.newPatients} جديد)`)}
              {kpi(stats.rates.noShowPct === null ? '-' : `${stats.rates.noShowPct}%`, 'عدم حضور')}
              {kpi(stats.rates.cancelPct === null ? '-' : `${stats.rates.cancelPct}%`, 'إلغاء')}
              {stats.trendPct !== null ? kpi(`${stats.trendPct > 0 ? '+' : ''}${stats.trendPct}%`, 'الاتجاه') : null}
            </View>
          </Card>
          <Card>
            <Bars
              title="الحجوزات كل يوم"
              data={stats.daily.map((d) => ({ k: d.date.slice(8), v: d.bookings }))}
              labelEvery={Math.ceil(stats.daily.length / 8)}
            />
          </Card>
          <Card>
            <Bars
              title="حسب يوم الأسبوع (متوسط)"
              color="#1d4ed8"
              data={stats.weekdays.map((d) => ({ k: d.name.slice(0, 3), v: d.avgBookings }))}
            />
          </Card>
          <Card>
            <Bars
              title="حسب الساعة (القاهرة)"
              color="#7c3aed"
              data={stats.hours.map((h) => ({ k: String(h.hour), v: h.bookings }))}
              labelEvery={2}
            />
          </Card>
          <Card>
            <T bold>الخدمات الأكثر حجزا</T>
            {stats.services.map((s) => (
              <View key={s.name} style={{ gap: space.xs }}>
                <T>
                  {s.name}: {s.bookings} ({s.pct}%)
                </T>
                <View style={{ backgroundColor: colors.line, borderRadius: shape.rBadge }}>
                  <View style={{ width: `${s.pct ?? 0}%`, height: 8, backgroundColor: colors.brand, borderRadius: shape.rBadge }} />
                </View>
              </View>
            ))}
          </Card>
          <Card>
            <T bold>توقع الأيام الجاية</T>
            <T muted size={type.micro}>
              {stats.forecast.method}.{' '}
              {stats.forecast.confidence === 'insufficient'
                ? 'البيانات قليلة، مفيش توقع دلوقتي.'
                : stats.forecast.confidence === 'low'
                  ? 'ثقة منخفضة.'
                  : 'ثقة متوسطة، تقدير مش ضمان.'}
            </T>
            {stats.forecast.items.map((f) => (
              <T key={f.date}>
                {f.weekday} {f.date.slice(5)}: محجوز {f.alreadyBooked} · متوقع{' '}
                {f.expected === null ? '-' : `${f.expected} (${f.low}-${f.high})`}
              </T>
            ))}
          </Card>
        </>
      )}
    </View>
  );
}
