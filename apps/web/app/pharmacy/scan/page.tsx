'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiClient } from '../../_lib/api-client';
import { serverErrorText } from '../../_lib/server-error';
import SiteHeader from '../../_components/SiteHeader';

/**
 * «الصيدلي»: the screen a pharmacist opens from the code on the patient's phone. No account and no login: the code is
 * the whole permission, and the API answers with the first name and the medicines only.
 */

const api = apiClient();

type PharmacistView = {
  firstName: string;
  doctorName: string | null;
  expiresAt: string | null;
  items: { id: string; name: string; dose: string | null; duration: string | null; instructions: string | null; dispensed: boolean }[];
};

export default function PharmacyScanPage() {
  const [token, setToken] = useState('');
  const [view, setView] = useState<PharmacistView | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setBusy(true);
    setErr('');
    const r = await api(`/public/prescription/${encodeURIComponent(clean)}`);
    setBusy(false);
    if (!r.ok) {
      setView(null);
      setErr(
        r.status === 410
          ? 'الكود ده انتهت صلاحيته. اطلب من المريض أو الدكتور كود جديد.'
          : r.status === 404
            ? 'مفيش روشتة بالكود ده.'
            : serverErrorText(r.data),
      );
      return;
    }
    setView(r.data as PharmacistView);
  }, []);

  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get('t');
    if (fromLink) {
      setToken(fromLink);
      void load(fromLink);
    }
  }, [load]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void load(token);
  };

  const dispense = async (itemId: string) => {
    setBusy(true);
    const r = await api(`/pharmacy/prescriptions/${encodeURIComponent(token.trim())}/dispense`, 'POST', { itemId });
    setBusy(false);
    if (!r.ok) {
      setErr(serverErrorText(r.data));
      return;
    }
    setView(r.data as PharmacistView);
  };

  return (
    <>
      <SiteHeader />
      <main className="wrap" style={{ paddingBlock: 24 }}>
        <h1>الروشتة الإلكترونية</h1>
        <p className="note">اكتب الكود اللي على موبايل المريض، أو امسح الكود بكاميرا الموبايل عشان الصفحة تفتح لوحدها.</p>
        <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            aria-label="كود الروشتة"
            dir="ltr"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="الكود (٣٢ حرف)"
            style={{ flex: 1, minWidth: 240 }}
          />
          <button type="submit" className="btn btn-accent" disabled={busy || !token.trim()}>
            {busy ? 'بيفتح…' : 'افتح الروشتة'}
          </button>
        </form>
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
        {view && (
          <section style={{ marginTop: 20 }}>
            <p>
              <strong>{view.firstName}</strong>
              {view.doctorName ? ` · د. ${view.doctorName}` : ''}
            </p>
            <ul>
              {view.items.map((item) => (
                <li key={item.id} style={{ marginBottom: 10 }}>
                  <strong>{item.name}</strong>
                  {item.dose ? ` · ${item.dose}` : ''}
                  {item.duration ? ` · ${item.duration}` : ''}
                  {item.instructions ? ` · ${item.instructions}` : ''}
                  {item.dispensed ? (
                    <span> · ✓ اتصرفت</span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-accent"
                      disabled={busy}
                      onClick={() => void dispense(item.id)}
                      style={{ marginInlineStart: 8 }}
                    >
                      اتصرفت
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
