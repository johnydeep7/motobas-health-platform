'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * «واتساب» في لوحة الإدارة: نصوص الرسايل الأربعة اللي الروابط بتفتحها، ومعاينة كل واحدة بالبيانات الحقيقية.
 *
 * Nothing here sends anything and nothing here costs anything: a link opens WhatsApp on the sender's own phone with the
 * message written. What the panel decides is the words, so a line can change without a deploy, and a template left
 * alone keeps the sentence the code ships.
 */
type Message = {
  key: string;
  labelAr: string;
  descriptionAr: string;
  sender: 'patient' | 'clinic';
  tokens: { token: string; labelAr: string }[];
  changed: boolean;
};
type Settings = {
  templates: Record<string, string>;
  defaults: Record<string, string>;
  messages: Message[];
};
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

const errOf = (data: unknown): string => {
  const body = data as { message?: unknown } | null;
  const message = body?.message;
  if (Array.isArray(message)) return String(message[0] ?? 'الحفظ فشل.');
  return typeof message === 'string' && message ? message : 'الحفظ فشل. جرّب تاني.';
};

export default function WhatsappTemplatesPanel({ call }: { call: Call }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const r = await call('/manage/whatsapp');
    if (r.ok) {
      const data = r.data as Settings;
      setSettings(data);
      setDraft({ ...data.templates });
    }
  }, [call]);

  useEffect(() => {
    void load();
  }, [load]);

  async function preview(key: string) {
    const r = await call('/manage/whatsapp/preview', 'POST', { key, template: draft[key] ?? '' });
    if (r.ok) setPreviews((p) => ({ ...p, [key]: (r.data as { message: string }).message }));
  }

  async function save(key: string) {
    setBusy(key);
    setMsg('');
    const r = await call('/manage/whatsapp', 'PATCH', { [key]: draft[key] ?? '' });
    setBusy('');
    if (!r.ok) {
      setMsg(errOf(r.data));
      return;
    }
    const data = r.data as Settings;
    setSettings(data);
    setDraft({ ...data.templates });
    setMsg('اتحفظ.');
  }

  function reset(key: string) {
    setDraft((d) => ({ ...d, [key]: settings?.defaults[key] ?? '' }));
  }

  if (!settings)
    return (
      <p className="note" role="status">
        جارٍ تحميل نصوص الواتساب...
      </p>
    );

  return (
    <div className="stack">
      <section className="result-card stack-card">
        <h2>واتساب مباشر</h2>
        <p className="note">
          الروابط دي بتفتح واتساب على موبايل اللي داس، بالرسالة مكتوبة، وهو اللي بيبعت. مفيش API ولا حساب ولا تكلفة. الرقم بتاع كل مكان
          بيتحكم فيه من «المنشآت والفروع ← تعديل الفرع»، والنصوص هنا.
        </p>
        <p className="note">
          النصوص الخمسة الجاهزة اللي العيادة بتنسخها في WhatsApp Business (ترحيب، خارج المواعيد، رد سريع، تأكيد، تذكير) موجودة في كود
          المشروع كـtemplate واحد، وبتتقرا من شاشة «واتساب» جوه لوحة العيادة — مش محتاجة تعديل من هنا.
        </p>
      </section>

      {settings.messages.map((message) => (
        <section className="result-card stack-card" key={message.key}>
          <h3>{message.labelAr}</h3>
          <p className="note">{message.descriptionAr}</p>
          <p className="note">
            بيبعتها: {message.sender === 'patient' ? 'المريض من صفحة على الموقع' : 'الاستقبال من شاشة اليوم'}
            {message.changed ? ' · معدّل عن الافتراضي' : ' · زي الافتراضي'}
          </p>
          <textarea
            value={draft[message.key] ?? ''}
            onChange={(e) => setDraft((d) => ({ ...d, [message.key]: e.target.value }))}
            rows={6}
            maxLength={900}
            dir="rtl"
            style={{ width: '100%', font: 'inherit', padding: 10, border: '1px solid var(--line)', borderRadius: 8 }}
          />
          <p className="note">المتغيرات: {message.tokens.map((t) => `${t.token} (${t.labelAr})`).join(' · ')}</p>
          <div className="inline-actions">
            <button type="button" className="btn btn-brand" disabled={busy === message.key} onClick={() => void save(message.key)}>
              {busy === message.key ? 'جارٍ الحفظ...' : 'احفظ'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void preview(message.key)}>
              معاينة
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => reset(message.key)}>
              رجّع الافتراضي
            </button>
          </div>
          {previews[message.key] && (
            <div className="manage-message" role="status">
              <strong>المعاينة:</strong>
              <p style={{ whiteSpace: 'pre-line', margin: '6px 0 0' }}>{previews[message.key]}</p>
            </div>
          )}
        </section>
      ))}

      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
