'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * How visitors reach him, written by him.
 *
 * The email, the phone, the WhatsApp number and any extra line are stored on the platform, not in the code: he adds a
 * number when he has one and clears it when it stops being right, and /contact and the footer follow on the next
 * visit. A field left empty simply does not appear on the site.
 *
 * The count at the top is the phones registered for alerts. Zero means the bell is set up nowhere yet, which is worth
 * seeing here rather than wondering why the phone is quiet.
 */
type Line = { label: string; value: string };
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

export default function SiteContactSettingsPanel({ call }: { call: Call }) {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [devices, setDevices] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    const r = await call('/manage/site-contact');
    setBusy(false);
    if (!r.ok) { setErr('مقدرتش أجيب بيانات التواصل. جرّب تحديث الصفحة.'); return; }
    const data = r.data as { publicEmail?: string | null; publicPhone?: string | null; publicWhatsapp?: string | null; extraLines?: Line[]; devices?: number };
    setEmail(data.publicEmail ?? '');
    setPhone(data.publicPhone ?? '');
    setWhatsapp(data.publicWhatsapp ?? '');
    setLines(Array.isArray(data.extraLines) ? data.extraLines : []);
    setDevices(typeof data.devices === 'number' ? data.devices : null);
  }, [call]);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    setMsg(''); setErr(''); setSaving(true);
    const r = await call('/manage/site-contact', 'PATCH', {
      publicEmail: email.trim(),
      publicPhone: phone.trim(),
      publicWhatsapp: whatsapp.trim(),
      extraLines: lines.map((l) => ({ label: l.label.trim(), value: l.value.trim() })).filter((l) => l.label && l.value),
    });
    setSaving(false);
    if (!r.ok) {
      setErr(r.status === 400 ? 'فيه خانة مش مظبوطة. راجع البريد ورقم التليفون والواتساب.' : 'الحفظ فشل. جرّب تاني.');
      return;
    }
    const saved = r.data as { publicEmail?: string | null; publicPhone?: string | null; publicWhatsapp?: string | null; extraLines?: Line[] };
    setEmail(saved.publicEmail ?? ''); setPhone(saved.publicPhone ?? ''); setWhatsapp(saved.publicWhatsapp ?? '');
    setLines(Array.isArray(saved.extraLines) ? saved.extraLines : []);
    setMsg('اتحفظ. البيانات ظاهرة على صفحة التواصل وفي فوتر الموقع.');
  }

  const setLine = (i: number, patch: Partial<Line>) => setLines((rows) => rows.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));

  return <div>
    <div className="section-heading">
      <h2>بيانات التواصل</h2>
      <span>اللي بيتكتب هنا هو اللي الزائر بيشوفه في صفحة «تواصل ودعم» وفي فوتر الموقع</span>
    </div>

    {devices !== null && <p className="hint">
      {devices > 0
        ? `التنبيهات شغالة على ${devices} موبايل: أول ما رسالة توصل، الجرس بيوصلك عليه.`
        : 'مفيش موبايل مسجل للتنبيهات لسه. سجّل من تطبيق الإدارة (نسخة الإدارة) وهتوصلك رسالة على الموبايل مع كل رسالة جديدة.'}
    </p>}
    {err && <p className="error">{err}</p>}
    {msg && <p className="ok">{msg}</p>}

    {busy ? <p>بنحمّل…</p> : <div className="manage-form">
      <label htmlFor="contact-email">البريد الإلكتروني</label>
      <input id="contact-email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
      <p className="hint">سيبه فاضي لو مش عايزه يظهر. البريد مش بيتحفظ في الكود، هو محفوظ في قاعدة البيانات.</p>

      <label htmlFor="contact-phone">رقم التليفون</label>
      <input id="contact-phone" type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01012345678" />
      <p className="hint">يظهر كزرار اتصال. سيبه فاضي لحد ما يكون عندك رقم ترد عليه فعلاً.</p>

      <label htmlFor="contact-whatsapp">رقم الواتساب</label>
      <input id="contact-whatsapp" type="tel" dir="ltr" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="201012345678" />
      <p className="hint">بالكود الدولي وأرقام بس، من غير + أو مسافات. بيظهر كزرار «افتح واتساب».</p>

      <label>سطور إضافية</label>
      {lines.map((line, i) => <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input aria-label={`اسم السطر ${i + 1}`} value={line.label} onChange={(e) => setLine(i, { label: e.target.value })} placeholder="الاسم (مثال: تليجرام)" style={{ flex: '1 1 140px' }} />
        <input aria-label={`قيمة السطر ${i + 1}`} dir="ltr" value={line.value} onChange={(e) => setLine(i, { value: e.target.value })} placeholder="رابط أو رقم أو بريد" style={{ flex: '2 1 220px' }} />
        <button type="button" onClick={() => setLines((rows) => rows.filter((_, idx) => idx !== i))}>امسح</button>
      </div>)}
      {lines.length < 6 && <button type="button" onClick={() => setLines((rows) => [...rows, { label: '', value: '' }])}>+ سطر جديد</button>}
      <p className="hint">لو كتبت رابط بيبدأ بـ https بيظهر كرابط، ولو كتبت بريد بيبقى زرار مراسلة.</p>

      <button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'بيتحفظ…' : 'احفظ البيانات'}</button>
    </div>}
  </div>;
}
