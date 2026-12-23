'use client';

import { useEffect, useState } from 'react';
import BookingAlerts from '../../../_components/BookingAlerts';
import { errOf } from '../shared';
import { api } from '../shared';
import type { Json } from '../types';

export function AccountTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [me, setMe] = useState<{ displayName: string; email: string } | null>(null);
  const [pf, setPf] = useState({ displayName: '', email: '', currentPassword: '' });
  const [pnote, setPnote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pbusy, setPbusy] = useState(false);
  useEffect(() => {
    void (async () => {
      const r = await api('/health');
      if (r.ok) {
        const a = (r.data as { admin?: { displayName: string; email: string } }).admin;
        if (a) {
          setMe(a);
          setPf((x) => ({ ...x, displayName: a.displayName, email: a.email }));
        }
      }
    })();
  }, []);
  async function submit() {
    setMsg('');
    setNote(null);
    if (!cur) {
      setNote({ ok: false, text: 'اكتب كلمة المرور الحالي.' });
      return;
    }
    if (nw.length < 16) {
      setNote({ ok: false, text: `كلمة المرور الجديدة لازم تكون 16 حرف على الأقل (انت كاتب ${nw.length}).` });
      return;
    }
    if (nw !== again) {
      setNote({ ok: false, text: 'كلمة المرور الجديدة وتأكيدها مش متطابقين.' });
      return;
    }
    if (nw === cur) {
      setNote({ ok: false, text: 'كلمة المرور الجديدة لازم تختلف عن القديمة.' });
      return;
    }
    setBusy(true);
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await api('/manage/change-password', 'POST', { currentPassword: cur, newPassword: nw });
    } catch {
      setBusy(false);
      setNote({ ok: false, text: 'مفيش اتصال بالسيرفر. جرّب تاني.' });
      return;
    }
    setBusy(false);
    if (!r.ok) {
      setNote({
        ok: false,
        text: r.status === 401 ? 'كلمة المرور الحالي غلط.' : r.status === 403 ? 'الجلسة انتهت. سجل دخول تاني وجرب.' : errOf(r.data as Json),
      });
      return;
    }
    setCur('');
    setNw('');
    setAgain('');
    setNote({ ok: true, text: 'اتغير كلمة المرور بنجاح. استخدم الجديد في الدخول المرة الجاية.' });
  }
  async function saveProfile() {
    setPnote(null);
    const changes: Record<string, string> = {};
    if (me && pf.displayName.trim() !== me.displayName) changes.displayName = pf.displayName.trim();
    if (me && pf.email.trim().toLowerCase() !== me.email) changes.email = pf.email.trim().toLowerCase();
    if (!Object.keys(changes).length) {
      setPnote({ ok: false, text: 'مفيش تغيير.' });
      return;
    }
    if (!pf.currentPassword) {
      setPnote({ ok: false, text: 'اكتب كلمة المرور الحالي لتأكيد التعديل.' });
      return;
    }
    setPbusy(true);
    const r = await api('/manage/profile', 'PATCH', { ...changes, currentPassword: pf.currentPassword });
    setPbusy(false);
    if (!r.ok) {
      setPnote({ ok: false, text: r.status === 401 ? 'كلمة المرور الحالي غلط.' : errOf(r.data as Json) });
      return;
    }
    const a = r.data as { displayName: string; email: string };
    setMe(a);
    setPf({ displayName: a.displayName, email: a.email, currentPassword: '' });
    setPnote({ ok: true, text: 'اتحفظت بيانات حسابك.' });
  }
  const noteBox = (n: { ok: boolean; text: string } | null) =>
    n ? (
      <p
        role="alert"
        style={{
          margin: '8px 0',
          padding: '10px 12px',
          borderRadius: 10,
          background: n.ok ? '#e4f6ec' : '#fde8e8',
          color: n.ok ? '#0d6b3c' : '#a11',
          fontWeight: 600,
        }}
      >
        {n.text}
      </p>
    ) : null;
  return (
    <>
      <h2>تغيير كلمة مرور الإدارة</h2>
      <p>كلمة المرور الجديدة 16 حرف على الأقل. بعد التغيير بتتقفل أي جلسات تانية مفتوحة بكلمة المرور القديمة.</p>
      <form
        className="manage-panel admin-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          كلمة المرور الحالي
          <input type={show ? 'text' : 'password'} autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
        </label>
        <label>
          كلمة المرور الجديدة (16 حرف على الأقل)
          <input type={show ? 'text' : 'password'} autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} />
        </label>
        <label>
          اكتب الجديد تاني
          <input type={show ? 'text' : 'password'} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        <label className="admin-check">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> إظهار كلمة المرور
        </label>
        {noteBox(note)}
        <button type="submit" className="admin-submit" disabled={busy}>
          {busy ? 'جاري التغيير...' : 'تغيير كلمة المرور'}
        </button>
      </form>
      <h2>بيانات حسابي (الاسم والإيميل)</h2>
      <p>تغيير الإيميل بيغير إيميل دخولك. لازم تكتب كلمة المرور الحالي للتأكيد.</p>
      <form
        className="manage-panel admin-form"
        onSubmit={(e) => {
          e.preventDefault();
          void saveProfile();
        }}
      >
        <label>
          الاسم
          <input value={pf.displayName} onChange={(e) => setPf({ ...pf, displayName: e.target.value })} />
        </label>
        <label>
          الإيميل
          <input type="email" dir="ltr" value={pf.email} onChange={(e) => setPf({ ...pf, email: e.target.value })} />
        </label>
        <label>
          كلمة المرور الحالي
          <input
            type="password"
            autoComplete="current-password"
            value={pf.currentPassword}
            onChange={(e) => setPf({ ...pf, currentPassword: e.target.value })}
          />
        </label>
        {noteBox(pnote)}
        <button type="submit" className="admin-submit" disabled={pbusy}>
          {pbusy ? 'جاري الحفظ...' : 'حفظ بياناتي'}
        </button>
      </form>
      <BookingAlerts api={api} />
    </>
  );
}
