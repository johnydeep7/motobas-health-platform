'use client';

// The change log: every recorded change on the platform, newest first, with what it touched and who did it.
//
// The rows already existed (deletions, approvals, verification decisions, the settings screens and the night's
// cleanup all write one); what was missing was a place to read them. This is that place: a filter by what changed
// and by who, a search that also matches the name of the thing, and one row openable to its own details.

import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared';
import { auditActionAr, auditEntityAr, auditFieldAr } from '../audit-labels';

type Entry = {
  id: string; action: string; actorType: string; actorKey: string; actorName: string; actorDetail: string | null;
  entityType: string; entityId: string; entityLabel: string | null; reason: string | null; createdAt: string;
};
type TypeFacet = { type: string; count: number };
type ActorFacet = { key: string; kind: string; name: string; detail: string | null; count: number };
type Log = { entries: Entry[]; total: number; page: number; pageSize: number; pages: number; filters: { types: TypeFacet[]; actors: ActorFacet[] } };
type Detail = Entry & { metadata: unknown };

const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
const when = (iso: string) => fmt.format(new Date(iso));

/** One value out of a row's metadata, whatever shape it arrived in. */
function MetaValue({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === '') return <span className="note">—</span>;
  if (typeof value === 'boolean') return <span>{value ? 'أيوه' : 'لأ'}</span>;
  if (typeof value === 'string' || typeof value === 'number') return <span>{String(value)}</span>;
  if (Array.isArray(value)) return <span>{value.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join('، ')}</span>;
  return <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}>{Object.entries(value as Record<string, unknown>).map(([k, v]) => <span key={k}><span className="note">{auditFieldAr(k)}: </span>{typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}</span>)}</span>;
}

export function AuditTab() {
  const [log, setLog] = useState<Log | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [type, setType] = useState('');
  const [actor, setActor] = useState('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState('');
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const [detailErr, setDetailErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ limit: '25', page: String(page) });
    if (type) qs.set('type', type);
    if (actor) qs.set('actor', actor);
    if (search) qs.set('q', search);
    const r = await api(`/audit-log?${qs.toString()}`);
    if (r.ok) { setLog(r.data as Log); setErr(''); }
    else setErr(r.status === 401 ? 'الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.' : `تعذّر تحميل السجل (${r.status}). جرّب تاني.`);
    setLoading(false);
  }, [type, actor, search, page]);
  useEffect(() => { void load(); }, [load]);

  // One row at a time: the list never carries the metadata, so opening a row is the only request that reads it.
  const toggle = useCallback(async (id: string) => {
    if (openId === id) { setOpenId(''); return; }
    setOpenId(id); setDetailErr('');
    if (details[id]) return;
    const r = await api(`/audit-log/${id}`);
    if (r.ok) setDetails((d) => ({ ...d, [id]: r.data as Detail }));
    else setDetailErr(r.status === 401 ? 'الجلسة انتهت.' : `تعذّر تحميل تفاصيل العملية (${r.status}).`);
  }, [openId, details]);

  const filtered = Boolean(type || actor || search);
  const clear = () => { setType(''); setActor(''); setSearch(''); setTyped(''); setPage(1); };
  const pickType = (value: string) => { setType(value); setPage(1); };
  const pickActor = (value: string) => { setActor(value); setPage(1); };

  return <>
    <h2>سجل الإدارة</h2>
    <p className="hint">
      كل تغيير مسجّل هنا: مين عمله، إمتى، وإيه اللي اتغيّر فيه. الحذف والتوثيق وقرارات المراجعة وتعديل الإعدادات
      كلهم بيسيبوا سطر، والسطر مش بيتعدل ولا بيتمسح، فالسجل هو اللي بيقول حصل إيه بالظبط.
    </p>

    <form className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
      onSubmit={(e) => { e.preventDefault(); setSearch(typed.trim()); setPage(1); }}>
      <input aria-label="ابحث في السجل" placeholder="ابحث باسم منشأة أو طبيب أو سبب..." value={typed}
        onChange={(e) => setTyped(e.target.value)} style={{ padding: 8, flex: '1 1 200px', minWidth: 0 }} />
      <select aria-label="نوع التغيير" value={type} onChange={(e) => pickType(e.target.value)} style={{ padding: 8 }}>
        <option value="">كل الأنواع</option>
        {(log?.filters.types ?? []).map((t) => <option key={t.type} value={t.type}>{auditEntityAr(t.type)} ({t.count})</option>)}
      </select>
      <select aria-label="اللي عمل التغيير" value={actor} onChange={(e) => pickActor(e.target.value)} style={{ padding: 8 }}>
        <option value="">كل الأشخاص</option>
        {(log?.filters.actors ?? []).map((a) => <option key={a.key} value={a.key}>{a.name} ({a.count})</option>)}
      </select>
      <button type="submit">بحث</button>
      {filtered && <button type="button" onClick={clear}>امسح الفلتر</button>}
    </form>

    {loading && <p className="manage-message" role="status">جاري تحميل السجل...</p>}
    {!loading && err && <div className="manage-panel" role="alert">
      <p style={{ color: '#b00', margin: 0 }}>{err}</p>
      <button type="button" onClick={() => void load()}>جرّب تاني</button>
    </div>}

    {!loading && !err && log && (log.entries.length ? <>
      {filtered && <p className="note">بيوريك {log.entries.length} من {log.total} عملية بالفلتر ده.</p>}
      <div className="results-list">{log.entries.map((e) => <article className="result-card" key={e.id}>
        <h2>{auditActionAr(e.action)} <span className="result-type">{auditEntityAr(e.entityType)}{e.entityLabel ? ` · ${e.entityLabel}` : ''}</span></h2>
        <p className="note">عملها <strong>{e.actorName}</strong>{e.actorDetail ? ` (${e.actorDetail})` : ''} · {when(e.createdAt)}</p>
        {e.reason && <p>السبب: {e.reason}</p>}
        <div className="result-meta">
          <button type="button" onClick={() => void toggle(e.id)} aria-expanded={openId === e.id}>
            {openId === e.id ? 'اقفل التفاصيل' : 'التفاصيل'}
          </button>
        </div>
        {openId === e.id && <div className="manage-panel" style={{ marginTop: 8 }}>
          {detailErr && <p role="alert" style={{ color: '#b00', margin: 0 }}>{detailErr}</p>}
          {!details[e.id] && !detailErr && <p className="note">جاري التحميل...</p>}
          {details[e.id] && <>
            <p className="note">الوقت: {when(details[e.id].createdAt)} · اللي عملها: {details[e.id].actorName}
              {details[e.id].actorDetail ? ` (${details[e.id].actorDetail})` : ''}</p>
            <p className="note">اللي اتغيّر فيه: {auditEntityAr(details[e.id].entityType)}{details[e.id].entityLabel ? ` · ${details[e.id].entityLabel}` : ''}
              {' '}<code dir="ltr" style={{ fontSize: 11 }}>{details[e.id].entityId}</code></p>
            {details[e.id].reason && <p>السبب: {details[e.id].reason}</p>}
            {details[e.id].metadata && typeof details[e.id].metadata === 'object' && Object.keys(details[e.id].metadata as Record<string, unknown>).length
              ? <table className="clinic-hours"><tbody>
                {Object.entries(details[e.id].metadata as Record<string, unknown>).map(([k, v]) => <tr key={k}>
                  <th scope="row">{auditFieldAr(k)}</th><td><MetaValue value={v} /></td>
                </tr>)}
              </tbody></table>
              : <p className="note">العملية دي مسجّلة من غير تفاصيل زيادة.</p>}
            <p className="note">كود العملية في النظام: <code dir="ltr" style={{ fontSize: 11 }}>{details[e.id].action}</code></p>
          </>}
        </div>}
      </article>)}</div>
      {log.pages > 1 && <div className="manage-panel" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={page <= 1} onClick={() => { setPage((p) => Math.max(1, p - 1)); setOpenId(''); }}>الأحدث</button>
        <span className="note tnum">صفحة {log.page} من {log.pages}</span>
        <button type="button" disabled={page >= log.pages} onClick={() => { setPage((p) => p + 1); setOpenId(''); }}>الأقدم</button>
      </div>}
    </> : <div className="empty-state">
      <p>{filtered ? 'مفيش عمليات بالفلتر ده.' : 'مفيش دلوقتي.'}</p>
      <p className="note">{filtered ? 'جرّب فلتر تاني أو امسح الفلتر.' : 'أول ما يحصل تغيير في اللوحة هيظهر هنا بسطره.'}</p>
    </div>)}
  </>;
}
