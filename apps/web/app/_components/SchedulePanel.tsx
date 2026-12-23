'use client';

import { useCallback, useEffect, useState } from 'react';
import { UndoToast, useDeferredDelete } from './UndoToast';
import { doctorName } from '../_lib/names';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Svc = { id: string; name: string; doctor: string | null; bookingMode: string; durationMinutes: number | null };
type Rule = { id: string; weekday: number; startTime: string; endTime: string; isActive: boolean };
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const todayCairo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const plusDays = (iso: string, n: number) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

/**
 * Clinic manager: set the weekly working hours of a service and publish bookable slots for the next 4 weeks.
 *
 * The screen also says what the chosen service does today, because the two booking modes need different things: a
 * direct service is invisible to patients until it has working hours, while a request-based one needs none. That is
 * the difference between a laboratory taking bookings on its first day and one that silently cannot be booked.
 */
export default function SchedulePanel({
  call,
  organizationId,
  branchId,
  placeWord = 'العيادة',
}: {
  call: Call;
  organizationId: string;
  branchId: string;
  placeWord?: string;
}) {
  const [svcs, setSvcs] = useState<Svc[]>([]);
  const [sid, setSid] = useState('');
  const [rules, setRules] = useState<Rule[]>([]);
  const [day, setDay] = useState(0);
  const [from, setFrom] = useState('10:00');
  const [to, setTo] = useState('14:00');
  const [msg, setMsg] = useState('');
  const base = `/organizations/${organizationId}/branches/${branchId}`;
  const loadRules = useCallback(
    async (id: string) => {
      if (!id) return;
      const r = await call(`${base}/services/${id}/schedule/rules`);
      if (r.ok) setRules((r.data as Rule[]).filter((x) => x.isActive));
    },
    [call, base],
  );
  useEffect(() => {
    void (async () => {
      const r = await call(`${base}/services`);
      if (r.ok) {
        const l = r.data as Svc[];
        setSvcs(l);
        if (l[0]) {
          setSid(l[0].id);
          void loadRules(l[0].id);
        }
      } else setMsg('اختار فرع معين الأول.');
    })();
  }, [call, base, loadRules]);
  const svc = svcs.find((s) => s.id === sid);

  async function publish() {
    const t = todayCairo();
    const r = await call(`${base}/services/${sid}/schedule/slots/generate`, 'POST', { fromDate: t, toDate: plusDays(t, 27) });
    setMsg(r.ok ? 'المواعيد اتحدثت لـ 4 أسابيع قدام.' : 'مقدرناش نحدّث المواعيد.');
    return r.ok;
  }
  async function add() {
    setMsg('');
    if (to <= from) {
      setMsg('وقت النهاية لازم يكون بعد البداية.');
      return;
    }
    const r = await call(`${base}/services/${sid}/schedule/rules`, 'POST', {
      weekday: day,
      startTime: from,
      endTime: to,
      effectiveFrom: todayCairo(),
    });
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الميعاد ده متسجل قبل كده.' : 'مقدرناش نحفظ. اتأكد إن مدة الخدمة متحددة.');
      return;
    }
    await publish();
    void loadRules(sid);
  }
  // A working day can be added back in seconds, so removing one asks with a toast: the day stays listed,
  // marked as waiting, and the request goes when the toast closes. The bookings already taken are untouched.
  const { pending, ask, undo } = useDeferredDelete<string>({
    onRun: async (id) => {
      const r = await call(`${base}/services/${sid}/schedule/rules/${id}`, 'DELETE');
      if (r.ok) {
        void loadRules(sid);
        setMsg('اتحذف. المواعيد الفاضية القديمة ممكن تفضل ظاهرة لحد ما تنتهي.');
      }
      return r.ok;
    },
    onError: (message) => setMsg(message),
  });
  /** A direct service with no hours cannot be booked at all; turning it into a request is the one-click fix. */
  async function makeRequest() {
    if (!svc || !window.confirm('نحوّل الخدمة دي لـ«طلب حجز»؟ المريض هيختار اليوم، والاستقبال هيأكد الميعاد. المواعيد المنشورة هتتشال.'))
      return;
    setMsg('');
    const r = await call(`${base}/services/${svc.id}`, 'PATCH', { bookingMode: 'REQUEST' });
    if (!r.ok) {
      setMsg('مقدرناش نغيّر. جربه من «الخدمات والأسعار».');
      return;
    }
    setSvcs((cur) => cur.map((s) => (s.id === svc.id ? { ...s, bookingMode: 'REQUEST' } : s)));
    setMsg('بقت «طلب حجز». المرضى هيقدروا يبعتوا طلب من صفحة المكان دلوقتي.');
  }

  // What the chosen service needs before a patient can book it, in the manager's words.
  const stateLine = !svc ? null : svc.bookingMode === 'CONTACT_ONLY' ? (
    <p className="hint">الخدمة دي «تواصل بس»، مش بتظهر للحجز خالص. لو عايز تستقبل حجوزات عليها، غيّر طريقة الحجز من «الخدمات والأسعار».</p>
  ) : svc.bookingMode === 'REQUEST' ? (
    <p className="hint">
      الخدمة دي «طلب حجز»: المريض بيختار اليوم، والاستقبال بيأكد الميعاد. مش محتاجة مواعيد عمل، والمرضى بيقدروا يبعتوا طلب من دلوقتي. لو
      عايز تفتح مواعيد مباشرة، ضيف أيام العمل تحت.
    </p>
  ) : rules.length ? (
    <p className="hint">«حجز مباشر»: المرضى بيشوفوا المواعيد المنشورة ويحجزوا واحد منها. أيام العمل تحت هي اللي بتظهر لهم.</p>
  ) : (
    <div className="hint">
      <p>
        <strong>الخدمة دي «حجز مباشر» ومفيش مواعيد عمل عليها، فمفيش ميعاد بيظهر للمرضى، ومحدش يقدر يحجزها أونلاين.</strong> ضيف أيام العمل
        تحت، أو لو المكان مش بيمشي بمواعيد (زي معمل) حوّلها لـ«طلب حجز».
      </p>
      <p>
        <button type="button" onClick={() => void makeRequest()}>
          حوّلها لـ«طلب حجز»
        </button>
      </p>
    </div>
  );

  return (
    <div className="manage-message">
      <h2>مواعيد العمل</h2>
      <p className="hint">مواعيد العمل بتتسجل لكل خدمة لوحدها، وهي اللي بتطلع منها المواعيد المتاحة للمرضى في {placeWord}.</p>
      {!svcs.length ? (
        <p>{msg || 'مفيش خدمات في الفرع ده.'}</p>
      ) : (
        <>
          <select
            aria-label="الخدمة"
            value={sid}
            onChange={(e) => {
              setSid(e.target.value);
              void loadRules(e.target.value);
            }}
          >
            {svcs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.doctor ? ` - د. ${doctorName(s.doctor)}` : ''}
              </option>
            ))}
          </select>
          {svc && <p>مدة الخدمة: {svc.durationMinutes ? `${svc.durationMinutes} دقيقة` : 'غير محددة (لازم تتحدد قبل ما تفتح مواعيد)'}</p>}
          {stateLine}
          {rules.length ? (
            <ul>
              {rules.map((r) => (
                <li key={r.id} className={pending?.item === r.id ? 'is-pending' : undefined}>
                  {DAYS[r.weekday]}: من {r.startTime} إلى {r.endTime}{' '}
                  {pending?.item === r.id ? <span className="cell-sub">هيتشال بعد لحظات</span> : null}{' '}
                  <button type="button" onClick={() => ask(r.id, `${DAYS[r.weekday]} من ${r.startTime}`)}>
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>لسه مفيش مواعيد عمل. ضيف أول يوم تحت.</p>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select aria-label="اليوم" value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {DAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            <label>
              من <input type="time" aria-label="من" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              إلى <input type="time" aria-label="إلى" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <button type="button" onClick={() => void add()}>
              إضافة يوم
            </button>
            <button type="button" onClick={() => void publish()}>
              تحديث المواعيد
            </button>
          </div>
          {msg && <p>{msg}</p>}
        </>
      )}
      <UndoToast pending={pending} onUndo={undo} />
    </div>
  );
}
