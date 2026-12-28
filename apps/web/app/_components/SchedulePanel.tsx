'use client';

import { useCallback, useEffect, useState } from 'react';
import { UndoToast, useDeferredDelete } from './UndoToast';
import { doctorName } from '../_lib/names';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Svc = { id: string; name: string; doctor: string | null; bookingMode: string; durationMinutes: number | null };
type Rule = { id: string; weekday: number; startTime: string; endTime: string; isActive: boolean };
type Branch = { id: string; name: string };
/** One service and the branch it is set up on: working hours are per service per branch, never for the whole place. */
type SvcAt = { branchId: string; branchName: string; svc: Svc };
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const todayCairo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const plusDays = (iso: string, n: number) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

/**
 * Clinic manager: set the weekly working hours of a service and publish bookable slots for the next 4 weeks.
 *
 * The screen also says what the chosen service does today, because the two booking modes need different things: a
 * direct service is invisible to patients until it has working hours, while a request-based one needs none. That is
 * the difference between a laboratory taking bookings on its first day and one that silently cannot be booked.
 *
 * A place with more than one branch lists the services of all of them, each with its branch beside it, and opens on the
 * branch that has services rather than the one the panel happened to pass in. A tab that answers «مفيش خدمات» to an
 * owner whose services are one branch over reads as an empty account, which is what this screen must never say.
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
  /** Every service of the place, each with its branch: what the picker offers and what the empty state names. */
  const [all, setAll] = useState<SvcAt[]>([]);
  const [branchNames, setBranchNames] = useState<Branch[]>([]);
  /** Whether the place's branch list came back, which is what decides between «no services on this branch» and «none
   * anywhere»: saying the whole place has no services when the list itself failed would be a guess. */
  const [branchesKnown, setBranchesKnown] = useState(false);
  /** The branch the hours on this screen belong to. It starts at the branch the panel passed in and moves to the one
   * that actually has services, so the tab opens on work rather than on an empty answer. */
  const [branch, setBranch] = useState(branchId);
  const [sid, setSid] = useState('');
  const [rules, setRules] = useState<Rule[]>([]);
  const [day, setDay] = useState(0);
  const [from, setFrom] = useState('10:00');
  const [to, setTo] = useState('14:00');
  const [msg, setMsg] = useState('');
  const base = `/organizations/${organizationId}/branches/${branch}`;
  const loadRules = useCallback(
    async (at: string, id: string, signal?: AbortSignal) => {
      if (!id) return;
      const r = await call(`/organizations/${organizationId}/branches/${at}/services/${id}/schedule/rules`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) setRules((r.data as Rule[]).filter((x) => x.isActive));
    },
    [call, organizationId],
  );
  // The panel opens with three reads of its own; the desk can be gone before the last one answers, so they all carry
  // one controller and nothing is written once it is aborted.
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const read = async (at: string): Promise<{ ok: boolean; svcs: Svc[] }> => {
        const r = await call(`/organizations/${organizationId}/branches/${at}/services`, 'GET', undefined, controller.signal);
        return { ok: r.ok, svcs: r.ok ? (r.data as Svc[]) : [] };
      };
      const branchesReply = await call(`/organizations/${organizationId}/branches`, 'GET', undefined, controller.signal);
      if (controller.signal.aborted) return;
      const listed = branchesReply.ok ? branchesReply.data : null;
      const branches = Array.isArray(listed) ? (listed as Branch[]) : [];
      // A place with one branch, or a call that could not list them, is read exactly as it always was.
      const list = branches.length ? branches : [{ id: branchId, name: '' }];
      const readAt = await Promise.all(list.map(async (b) => ({ branch: b, read: await read(b.id) })));
      const flat: SvcAt[] = readAt.flatMap(({ branch: b, read: got }) =>
        got.svcs.map((svc) => ({ branchId: b.id, branchName: b.name, svc })),
      );
      setBranchNames(branches);
      setBranchesKnown(branches.length > 0);
      setAll(flat);
      // The one case that is not «no services» is a call that never answered: then the screen says so instead of
      // telling the owner his place has nothing on it.
      if (!flat.length && readAt.every(({ read: got }) => !got.ok)) {
        setMsg('اختار فرع معين الأول.');
        return;
      }
      // The branch to work on: the one the panel passed in when it holds services, otherwise the first that does.
      const here = flat.filter((row) => row.branchId === branchId);
      const at = here.length ? branchId : (flat[0]?.branchId ?? branchId);
      setBranch(at);
      const mine = flat.filter((row) => row.branchId === at);
      if (mine[0]) {
        setSid(mine[0].svc.id);
        void loadRules(at, mine[0].svc.id, controller.signal);
      }
    })();
    return () => controller.abort();
  }, [call, organizationId, branchId, loadRules]);
  const mine = all.filter((row) => row.branchId === branch);
  const svc = mine.find((row) => row.svc.id === sid)?.svc;
  /**
   * The line that answers an owner whose services are one branch over: the branch the panel opened on holds nothing, and
   * the branches that do hold something are named. A place with one branch never sees it, because there is no other
   * branch to point at.
   */
  const elsewhere = [...new Set(all.map((row) => row.branchName).filter(Boolean))];
  const openedOnEmpty = !!elsewhere.length && !all.some((row) => row.branchId === branchId);
  const workingOn = all.find((row) => row.branchId === branch)?.branchName ?? '';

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
    void loadRules(branch, sid);
  }
  // A working day can be added back in seconds, so removing one asks with a toast: the day stays listed,
  // marked as waiting, and the request goes when the toast closes. The bookings already taken are untouched.
  const { pending, ask, undo } = useDeferredDelete<string>({
    onRun: async (id) => {
      const r = await call(`${base}/services/${sid}/schedule/rules/${id}`, 'DELETE');
      if (r.ok) {
        void loadRules(branch, sid);
        setMsg('اتحذف. المواعيد الفاضية القديمة ممكن تفضل ظاهرة لحد ما تنتهي.');
      }
      return r.ok;
    },
    onError: (message) => setMsg(message),
  });
  /** A direct service with no hours cannot be booked at all; turning it into a request is the one-click fix. */
  async function makeRequest() {
    if (
      !svc ||
      !window.confirm(
        'نحوّل الخدمة دي لـ«طلب حجز»؟ المريض مش هيشوف ميعاد: هيختار اليوم، والاستقبال لازم يأكد الميعاد. ولحد ما يتأكد، الحجز مش مؤكد. المواعيد المنشورة هتتشال.',
      )
    )
      return;
    setMsg('');
    const r = await call(`${base}/services/${svc.id}`, 'PATCH', { bookingMode: 'REQUEST' });
    if (!r.ok) {
      setMsg('مقدرناش نغيّر. جربه من «الخدمات والأسعار».');
      return;
    }
    setAll((cur) => cur.map((row) => (row.svc.id === svc.id ? { ...row, svc: { ...row.svc, bookingMode: 'REQUEST' } } : row)));
    setMsg('بقت «طلب حجز». المرضى هيقدروا يبعتوا طلب من صفحة المكان دلوقتي.');
  }

  // What the chosen service needs before a patient can book it, in the manager's words.
  const stateLine = !svc ? null : svc.bookingMode === 'CONTACT_ONLY' ? (
    <p className="hint">الخدمة دي «تواصل بس»، مش بتظهر للحجز خالص. لو عايز تستقبل حجوزات عليها، غيّر طريقة الحجز من «الخدمات والأسعار».</p>
  ) : svc.bookingMode === 'REQUEST' ? (
    <div className="hint">
      <p>
        الخدمة دي «طلب حجز»: المريض بيختار اليوم، والاستقبال بيأكد الميعاد. مش محتاجة مواعيد عمل، والمرضى بيقدروا يبعتوا طلب من دلوقتي. لو
        عايز تفتح مواعيد مباشرة، ضيف أيام العمل تحت.
      </p>
      <p className="mode-warning" data-request-warning="schedule">
        المريض مش هيشوف ميعاد في الوضع ده، وده معناه إن الحجز مش مؤكد: هيختار يوم بس، والحجز يفضل «قيد المراجعة» لحد ما الاستقبال يأكدله
        وقت. طلب مش بيتأكد في وقته بينتهي لوحده بعد ٤٨ ساعة.
      </p>
    </div>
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
      {!all.length ? (
        <p>
          {msg ||
            (branchesKnown ? 'مفيش خدمات على أي فرع من فروع المكان. ضيف خدمة من «الخدمات والأسعار» الأول.' : 'مفيش خدمات على الفرع ده.')}
        </p>
      ) : (
        <>
          {openedOnEmpty && (
            <p className="hint">
              مفيش خدمات على الفرع ده، عندك خدمات على: {elsewhere.join('، ')}.{workingOn ? ` بتشتغل دلوقتي على «${workingOn}».` : ''}
            </p>
          )}
          <select
            aria-label="الخدمة"
            value={`${branch}|${sid}`}
            onChange={(e) => {
              const [at, id] = e.target.value.split('|');
              setBranch(at);
              setSid(id);
              void loadRules(at, id);
            }}
          >
            {all.map((row) => (
              <option key={`${row.branchId}|${row.svc.id}`} value={`${row.branchId}|${row.svc.id}`}>
                {row.svc.name}
                {row.svc.doctor ? ` - د. ${doctorName(row.svc.doctor)}` : ''}
                {branchNames.length > 1 && row.branchName ? ` — ${row.branchName}` : ''}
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
