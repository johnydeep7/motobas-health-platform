'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import ConfirmDialog from './ConfirmDialog';

/**
 * How visitors reach him, written by him.
 *
 * One ordered list of channels: WhatsApp, Telegram, a phone number, an email address or a link. He adds one, names it,
 * moves it up or down, and switches it off when it stops being right; the «تواصل» menu in the header, the footer and
 * /contact follow on the next visit. Nothing here is a number written into the code, and a channel that is off is not
 * rendered anywhere.
 *
 * The count at the top is the phones registered for alerts. Zero means the bell is set up nowhere yet, which is worth
 * seeing here rather than wondering why the phone is quiet.
 */
type ChannelType = 'whatsapp' | 'telegram' | 'phone' | 'email' | 'link';
type Channel = { id: string; type: ChannelType; label: string; value: string; enabled: boolean };
type Line = { label: string; value: string };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const TYPES: { value: ChannelType; label: string; hint: string; placeholder: string }[] = [
  { value: 'whatsapp', label: 'واتساب', hint: 'بالكود الدولي وأرقام بس، من غير + أو مسافات.', placeholder: '201012345678' },
  { value: 'telegram', label: 'تليجرام', hint: 'اكتب حساب التليجرام بالشكل @name أو رابط t.me.', placeholder: '@motobas' },
  { value: 'phone', label: 'اتصال', hint: 'الرقم اللي الزائر يقدر يتصل بيه.', placeholder: '01012345678' },
  { value: 'email', label: 'بريد إلكتروني', hint: 'بيفتح مراسلة على نفس العنوان.', placeholder: 'name@example.com' },
  { value: 'link', label: 'رابط', hint: 'أي رابط بيبدأ بـ https، زي صفحة فيسبوك أو نموذج.', placeholder: 'https://…' },
];

const typeOf = (value: ChannelType) => TYPES.find((t) => t.value === value) ?? TYPES[0];

export default function SiteContactSettingsPanel({ call }: { call: Call }) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [devices, setDevices] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  // Which row a delete is waiting on. Both lists used to carry a bare «امسح» and they sit next to each other, so a press
  // meant for a text line could remove the email channel instead. The button now says what it removes, and the removal
  // waits for a confirmation that names the row.
  const [removing, setRemoving] = useState<{ kind: 'channel' | 'line'; index: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const r = await call('/manage/site-contact', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب بيانات التواصل. جرّب تحديث الصفحة.');
        return;
      }
      const data = r.data as { channels?: Channel[]; devices?: number; extraLines?: Line[] };
      setChannels(Array.isArray(data.channels) ? data.channels : []);
      setLines(Array.isArray(data.extraLines) ? data.extraLines : []);
      setDevices(typeof data.devices === 'number' ? data.devices : null);
    },
    [call],
  );

  useCancelledRead(load);

  const setChannel = (i: number, patch: Partial<Channel>) =>
    setChannels((rows) => rows.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));

  const move = (index: number, delta: number) =>
    setChannels((rows) => {
      const next = [...rows];
      const target = index + delta;
      if (target < 0 || target >= next.length) return rows;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    const r = await call('/manage/site-contact', 'PATCH', {
      channels: channels
        .map((channel, i) => ({
          id: channel.id || `${channel.type}-${i}`,
          type: channel.type,
          label: channel.label.trim(),
          value: channel.value.trim(),
          enabled: channel.enabled,
        }))
        .filter((channel) => channel.label && channel.value),
      extraLines: lines.map((line) => ({ label: line.label.trim(), value: line.value.trim() })).filter((line) => line.label && line.value),
    });
    setSaving(false);
    if (!r.ok) {
      const detail = (r.data as { message?: string | string[] })?.message;
      setErr(Array.isArray(detail) ? detail[0] : detail || 'فيه خانة مش مظبوطة. راجع الرقم أو الرابط.');
      return;
    }
    const saved = r.data as { channels?: Channel[]; extraLines?: Line[] };
    if (Array.isArray(saved.channels)) setChannels(saved.channels);
    if (Array.isArray(saved.extraLines)) setLines(saved.extraLines);
    setMsg('اتحفظ. القنوات ظاهرة في قائمة «تواصل» وفي فوتر الموقع وفي صفحة التواصل.');
  }

  // Narrowed once, so the dialog below never reads a row that is no longer there.
  const target = removing;
  const targetName = target
    ? target.kind === 'channel'
      ? channels[target.index]?.label || channels[target.index]?.value || 'قناة بدون اسم'
      : lines[target.index]?.label || 'سطر بدون اسم'
    : '';

  return (
    <div>
      <div className="section-heading">
        <h2>قنوات التواصل</h2>
        <span>اللي بيتكتب هنا هو اللي الزائر بيشوفه في «تواصل» وفي الفوتر وفي صفحة التواصل</span>
      </div>

      {devices !== null && (
        <p className="hint">
          {devices > 0
            ? `التنبيهات شغالة على ${devices} موبايل: أول ما رسالة توصل، الجرس بيوصلك عليه.`
            : 'مفيش موبايل مسجل للتنبيهات لسه. سجّل من تطبيق الإدارة (نسخة الإدارة) وهتوصلك رسالة على الموبايل مع كل رسالة جديدة.'}
        </p>
      )}
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}

      {busy ? (
        <p>بنحمّل…</p>
      ) : (
        <div className="manage-form">
          {channels.map((channel, i) => {
            const meta = typeOf(channel.type);
            return (
              <div
                key={channel.id || i}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-end',
                  flexWrap: 'wrap',
                  paddingBlock: 8,
                  borderBlockEnd: '1px solid var(--c-line)',
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--fs-micro)' }}>
                  النوع
                  <select
                    aria-label={`نوع القناة ${i + 1}`}
                    value={channel.type}
                    onChange={(e) => setChannel(i, { type: e.target.value as ChannelType })}
                  >
                    {TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--fs-micro)', flex: '1 1 120px' }}>
                  الاسم
                  <input
                    aria-label={`اسم القناة ${i + 1}`}
                    value={channel.label}
                    maxLength={40}
                    onChange={(e) => setChannel(i, { label: e.target.value })}
                    placeholder={meta.label}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--fs-micro)', flex: '2 1 200px' }}>
                  القيمة
                  <input
                    aria-label={`قيمة القناة ${i + 1}`}
                    dir="ltr"
                    value={channel.value}
                    maxLength={200}
                    onChange={(e) => setChannel(i, { value: e.target.value })}
                    placeholder={meta.placeholder}
                  />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-small)', minHeight: 44 }}>
                  <input type="checkbox" checked={channel.enabled} onChange={(e) => setChannel(i, { enabled: e.target.checked })} />
                  ظاهرة
                </label>
                <button type="button" aria-label={`قدّم القناة ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button type="button" aria-label={`أخّر القناة ${i + 1}`} disabled={i === channels.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button type="button" aria-label={`امسح القناة ${i + 1}`} onClick={() => setRemoving({ kind: 'channel', index: i })}>
                  امسح القناة
                </button>
                <p className="hint" style={{ flexBasis: '100%', margin: 0 }}>
                  {meta.hint}
                </p>
              </div>
            );
          })}
          {channels.length < 8 && (
            <button
              type="button"
              onClick={() =>
                setChannels((rows) => [...rows, { id: `new-${Date.now()}`, type: 'whatsapp', label: '', value: '', enabled: true }])
              }
            >
              + قناة جديدة
            </button>
          )}
          <p className="hint">
            القناة اللي مش مفعّلة بتفضل محفوظة ومش بتظهر للزائر، تقدر ترجّعها في أي وقت. أول قناة مفعّلة من كل نوع هي اللي بتظهر في الفوتر.
          </p>

          <p className="hint" style={{ marginBlockStart: 12 }}>
            سطور نصية في صفحة التواصل (مش قنوات، زي مواعيد الرد):
          </p>
          {lines.map((line, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                aria-label={`اسم السطر ${i + 1}`}
                value={line.label}
                onChange={(e) => setLines((rows) => rows.map((row, idx) => (idx === i ? { ...row, label: e.target.value } : row)))}
                placeholder="الاسم (مثال: مواعيد الرد)"
                style={{ flex: '1 1 140px' }}
              />
              <input
                aria-label={`قيمة السطر ${i + 1}`}
                dir="ltr"
                value={line.value}
                onChange={(e) => setLines((rows) => rows.map((row, idx) => (idx === i ? { ...row, value: e.target.value } : row)))}
                placeholder="نص أو رابط أو بريد"
                style={{ flex: '2 1 220px' }}
              />
              <button type="button" aria-label={`امسح السطر ${i + 1}`} onClick={() => setRemoving({ kind: 'line', index: i })}>
                امسح السطر
              </button>
            </div>
          ))}
          {lines.length < 6 && (
            <button type="button" onClick={() => setLines((rows) => [...rows, { label: '', value: '' }])}>
              + سطر جديد
            </button>
          )}

          <button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? 'بيتحفظ…' : 'احفظ القنوات'}
          </button>
          <ConfirmDialog
            open={target !== null}
            danger
            title={target?.kind === 'channel' ? 'تحذف القناة دي؟' : 'تحذف السطر ده؟'}
            description={
              targetName
                ? `«${targetName}» ${target?.kind === 'channel' ? 'هتتشال من قائمة «تواصل» ومن الفوتر ومن صفحة التواصل' : 'هيتشال من صفحة التواصل'} بعد ما تحفظ.`
                : undefined
            }
            confirmLabel="امسح"
            cancelLabel="سيبها"
            onConfirm={() => {
              if (!target) return;
              const at = target.index;
              if (target.kind === 'channel') setChannels((rows) => rows.filter((_, idx) => idx !== at));
              else setLines((rows) => rows.filter((_, idx) => idx !== at));
              setRemoving(null);
            }}
            onCancel={() => setRemoving(null)}
          />
        </div>
      )}
    </div>
  );
}
