'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CLINIC_WHATSAPP_TEXT_DEFAULTS,
  CLINIC_WHATSAPP_TEXT_TOKENS,
  renderWhatsappMessage,
  whatsappInternational,
  whatsappNumberProblem,
} from '@motobas/contracts';
import { WEEKDAYS_AR, formatClock, hoursForDay, phoneDisplay } from '../_lib/clinic';
import { siteUrl } from '../_lib/site';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

type BranchProfile = {
  organization: { id: string; name: string; description: string | null; logoUrl: string | null };
  branch: {
    id: string;
    name: string;
    addressLine: string;
    phone: string | null;
    hours: Array<{ weekday: number; opensAt: string; closesAt: string }>;
  };
};

type WhatsappState = {
  whatsappNumber: string | null;
  whatsappEnabled: boolean;
  resolved: string | null;
  phone: string | null;
  branchName: string;
};

/**
 * «واتساب» في لوحة العيادة: الرقم اللي المرضى بيكلموه، ومفتاح الزرار، والنصوص الجاهزة اللي تتنسخ في WhatsApp Business.
 *
 * Nothing here sends a message and nothing here needs a Business account: the number is what the site's own buttons
 * open, and the five texts are words the clinic pastes once into the app it already uses. The texts are templates in
 * the code with the clinic's own name, address, hours and link filled in, so a new branch or a new village needs no
 * new text — and the clinic can copy the sentence it wants and change its tone in its own app.
 */
export default function ClinicWhatsappPanel({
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
  const [state, setState] = useState<WhatsappState | null>(null);
  const [profile, setProfile] = useState<BranchProfile | null>(null);
  const [number, setNumber] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [wa, pr] = await Promise.all([
      call(`/organizations/${organizationId}/branches/${branchId}/whatsapp`),
      call(`/organizations/${organizationId}/branches/${branchId}/profile`),
    ]);
    if (wa.ok) {
      const data = wa.data as unknown as WhatsappState;
      setState(data);
      setNumber(data.whatsappNumber ?? '');
      setEnabled(data.whatsappEnabled !== false);
    }
    if (pr.ok) setProfile(pr.data as unknown as BranchProfile);
    setLoading(false);
  }, [call, organizationId, branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    const problem = number.trim() ? whatsappNumberProblem(number) : null;
    if (problem) {
      setMsg(problem);
      return;
    }
    setBusy(true);
    setMsg('');
    const r = await call(`/organizations/${organizationId}/branches/${branchId}/whatsapp`, 'PATCH', {
      whatsappNumber: number.trim() === '' ? null : number.trim(),
      whatsappEnabled: enabled,
    });
    setBusy(false);
    if (!r.ok) {
      const body = r.data as { message?: unknown } | null;
      setMsg(typeof body?.message === 'string' && body.message ? body.message : 'مقدرناش نحفظ. جرّب تاني.');
      return;
    }
    setState(r.data as unknown as WhatsappState);
    setMsg('اتحفظ. الأزرار على الموقع هتظهر بالرقم ده.');
  }

  const hours = useMemo(() => {
    const rows = profile?.branch.hours ?? [];
    if (!rows.length) return 'مش مسجلة';
    return WEEKDAYS_AR.map((day, idx) => {
      const blocks = hoursForDay(rows, idx);
      return `${day}: ${blocks.length ? blocks.map((b) => `${formatClock(b.opensAt)}–${formatClock(b.closesAt)}`).join('، ') : 'مقفول'}`;
    }).join('\n');
  }, [profile]);

  const values = useMemo(
    () => ({
      clinic: profile?.organization.name ?? state?.branchName ?? '',
      address: profile?.branch.addressLine ?? '',
      hours,
      phone: profile?.branch.phone ? phoneDisplay(profile.branch.phone) : '',
      link: `${siteUrl()}/clinic/${branchId}`,
      // The two values only a real booking has: the clinic fills them when it sends the message.
      reference: '[رقم الحجز]',
      when: '[الميعاد]',
    }),
    [profile, state, hours, branchId],
  );

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(''), 2500);
    } catch {
      setMsg('المتصفح مش سامح بالنسخ. حدد النص وانسخه بإيدك.');
    }
  }

  if (loading && !state)
    return (
      <p className="note" role="status">
        جارٍ تحميل بيانات الواتساب...
      </p>
    );

  return (
    <div className="stack">
      <section className="result-card stack-card">
        <h2>رقم واتساب {placeWord}</h2>
        <p className="note">
          الرقم ده هو اللي زرار «واتساب» بيفتحه على صفحة المكان، وصفحة تأكيد الحجز، وصفحة متابعة الحجز. المرضى بيبعتوا منه برسالة جاهزة،
          والاستقبال بيبعت تأكيد الحجز من شاشة اليوم بنفس الرقم. مجاني بالكامل: مفيش حساب ولا API.
        </p>
        <label className="field-label" htmlFor="wa-number">
          رقم الواتساب
        </label>
        <input
          id="wa-number"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          inputMode="tel"
          dir="ltr"
          placeholder="01001234567"
          className="cp-full"
        />
        <p className="hint">
          الزرار بيظهر بس لما تحط رقم هنا، ولازم يكون موبايل: واتساب مابيفتحش على أرقام أرضية. سيبها فاضية ومفيش زرار واتساب هيظهر على صفحة
          المكان.
        </p>
        <label className="inline-actions" htmlFor="wa-enabled">
          <input id="wa-enabled" type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>أظهر أزرار واتساب على صفحة المكان</span>
        </label>
        <p className="note">
          {state?.resolved
            ? `الزرار دلوقتي بيفتح: ${state.resolved.startsWith('20') ? `+${state.resolved}` : `+${whatsappInternational(state.resolved)}`}`
            : 'مفيش رقم مسجّل دلوقتي، فالزرار مش هيظهر على صفحة المكان.'}
        </p>
        <div className="inline-actions">
          <button type="button" className="btn btn-brand" disabled={busy} onClick={() => void save()}>
            {busy ? 'جارٍ الحفظ...' : 'احفظ'}
          </button>
        </div>
        {msg && (
          <p className="manage-message" role="status">
            {msg}
          </p>
        )}
      </section>

      <section className="result-card stack-card">
        <h2>نصوص جاهزة تحطها في واتساب المكان</h2>
        <p className="note">
          انسخ النص اللي تحبه وحطه مرة واحدة في تطبيق واتساب بيزنس بتاع المكان. النصوص فيها اسم المكان وعنوانه ومواعيده ولينكه على ميعاد،
          فمش محتاج تكتب حاجة من أول وجديد. الحاجات اللي بين قوسين مربعة بتتكتب وقت الإرسال.
        </p>
        <div className="results-list">
          {CLINIC_WHATSAPP_TEXT_DEFAULTS.map((text) => {
            const filled = renderWhatsappMessage(text.template, values);
            return (
              <article className="result-card" key={text.key}>
                <h3>{text.labelAr}</h3>
                <p className="note">مكانها في واتساب: {text.whereAr}</p>
                <p className="wa-text" dir="rtl" style={{ whiteSpace: 'pre-line' }}>
                  {filled}
                </p>
                <div className="result-meta">
                  <span>{text.template.includes('{reference}') ? 'بيتكتب فيها رقم الحجز والميعاد' : 'جاهزة للنسخ زي ما هي'}</span>
                  <button type="button" className="chip" onClick={() => void copy(text.key, filled)}>
                    {copied === text.key ? 'اتنسخ' : 'انسخ النص'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <p className="note">الحقول اللي بتتغير: {CLINIC_WHATSAPP_TEXT_TOKENS.map((t) => t.labelAr).join(' · ')}.</p>
      </section>
    </div>
  );
}
