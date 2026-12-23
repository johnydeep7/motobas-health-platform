'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { arValidity, arMsg } from '../_lib/ar-validate';

/**
 * `totpChallenge` is not a failure: it means the password was right and the account has a second factor, so the form
 * moves to the code step with the challenge the API returned.
 */
export type LoginResult = { ok: boolean; status: number; networkError?: boolean; totpChallenge?: string };

// People type Arabic-Indic digits and stray spaces on phones. A phone number gets cleaned, an email only trimmed.
export function cleanIdentifier(raw: string): string {
  const latin = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const t = latin.trim();
  if (t.includes('@')) return t;
  const digits = t.replace(/[\s\-().]/g, '');
  return /^\+?\d{8,15}$/.test(digits) ? digits : t;
}

export function loginErrorText(r: LoginResult): string {
  if (r.networkError) return 'مفيش اتصال بالموقع دلوقتي. اتأكد من النت وجرّب تاني بعد شوية.';
  if (r.status === 429) return 'محاولات كتير. استنى حوالي ربع ساعة وجرّب تاني.';
  if (r.status === 401 || r.status === 400) return 'البريد/الموبايل أو كلمة المرور غلط. اتأكد وجرّب تاني.';
  if (r.status === 502 || r.status === 503 || r.status === 504) return 'الموقع بيصحى من النوم. استنى دقيقة وجرّب تاني.';
  return 'حصلت مشكلة غير متوقعة. جرّب تاني بعد شوية.';
}

export function totpErrorText(r: LoginResult): string {
  if (r.networkError) return 'مفيش اتصال بالموقع دلوقتي. اتأكد من النت وجرّب تاني.';
  if (r.status === 429) return 'محاولات كتير على الكود. استنى ربع ساعة وجرّب تاني.';
  if (r.status === 401 || r.status === 400)
    return 'الكود مش مظبوط أو وقته خلص. جرّب الكود اللي في التطبيق دلوقتي، أو كود استرجاع، أو سجّل دخول من الأول.';
  if (r.status === 502 || r.status === 503 || r.status === 504) return 'الموقع بيصحى من النوم. استنى دقيقة وجرّب تاني.';
  return 'حصلت مشكلة غير متوقعة. جرّب تاني بعد شوية.';
}

type Props = {
  title: string;
  idLabel: string;
  idKind: 'identifier' | 'email';
  submit: (identifier: string, password: string) => Promise<LoginResult>;
  /** The second step, for an account with two-step verification. Without it the form stops at the password. */
  submitTotp?: (challenge: string, code: string) => Promise<LoginResult>;
  intro?: string;
  footer?: React.ReactNode;
  checking?: boolean;
};

export default function LoginForm({ title, idLabel, idKind, submit, submitTotp, intro, footer, checking }: Props) {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const idRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    idRef.current?.focus();
  }, []);
  useEffect(() => {
    if (challenge) codeRef.current?.focus();
  }, [challenge]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 4000);
    try {
      const r = await submit(idKind === 'email' ? id.trim() : cleanIdentifier(id), pw);
      if (r.totpChallenge && submitTotp) {
        setChallenge(r.totpChallenge);
        setPw('');
      } else if (!r.ok) {
        setError(loginErrorText(r));
        setPw('');
      }
    } catch {
      setError(loginErrorText({ ok: false, status: 0, networkError: true }));
    } finally {
      clearTimeout(timer);
      setBusy(false);
      setSlow(false);
    }
  }

  async function onCode(e: FormEvent) {
    e.preventDefault();
    if (busy || !submitTotp) return;
    setError('');
    setBusy(true);
    try {
      const r = await submitTotp(challenge, code.trim());
      if (!r.ok) {
        setError(totpErrorText(r));
        setCode('');
      }
    } catch {
      setError(totpErrorText({ ok: false, status: 0, networkError: true }));
    } finally {
      setBusy(false);
    }
  }

  // The password was accepted; what is missing is the code. Nothing else on the page is shown in this state.
  if (challenge)
    return (
      <section className="manage-panel" aria-busy={busy}>
        <h1>كود التحقق</h1>
        <p className="intro">
          الحساب عليه تحقق بخطوتين. افتح تطبيق المصادقة واكتب الكود اللي ظاهر دلوقتي، أو اكتب واحد من أكواد الاسترجاع.
        </p>
        <form className="manage-form" onSubmit={onCode}>
          <label htmlFor="login-code">الكود</label>
          <input
            id="login-code"
            ref={codeRef}
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            inputMode="text"
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={20}
          />
          <button type="submit" disabled={busy || !code.trim()}>
            {busy ? 'جاري التحقق...' : 'تأكيد الدخول'}
          </button>
          <button
            type="button"
            className="chip"
            style={{ marginTop: 8 }}
            onClick={() => {
              setChallenge('');
              setCode('');
              setError('');
            }}
          >
            الرجوع لشاشة كلمة المرور
          </button>
        </form>
        {error && (
          <p className="manage-message" role="alert" style={{ borderColor: '#a83232' }}>
            {error}
          </p>
        )}
      </section>
    );

  return (
    <section className="manage-panel" aria-busy={busy || checking}>
      <h1>{title}</h1>
      {intro && <p className="intro">{intro}</p>}
      {checking ? (
        <p className="manage-message" role="status">
          لحظة، بنشوف لو إنت داخل بالفعل...
        </p>
      ) : null}
      <form className="manage-form" onSubmit={onSubmit} noValidate={false}>
        <label htmlFor="login-id">{idLabel}</label>
        <input
          id="login-id"
          ref={idRef}
          dir="ltr"
          value={id}
          onChange={(e) => setId(e.target.value)}
          required
          type={idKind === 'email' ? 'email' : 'text'}
          inputMode={idKind === 'email' ? 'email' : 'text'}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          {...arValidity(idKind === 'email' ? arMsg.email : arMsg.required)}
        />
        <label htmlFor="login-pw">كلمة المرور</label>
        <div className="pw-row" style={{ display: 'flex', gap: 8 }}>
          <input
            id="login-pw"
            dir="ltr"
            style={{ flex: 1 }}
            type={show ? 'text' : 'password'}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            required
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            {...arValidity(arMsg.password)}
          />
          <button
            type="button"
            className="chip"
            style={{ marginTop: 0, minWidth: 84 }}
            onClick={() => setShow((v) => !v)}
            aria-pressed={show}
          >
            {show ? 'إخفاء' : 'إظهار'}
          </button>
        </div>
        <button type="submit" disabled={busy || !id || !pw}>
          {busy ? 'جاري الدخول...' : 'دخول'}
        </button>
      </form>
      {slow && (
        <p className="manage-message" role="status">
          الموقع بيصحى بعد فترة خمول، ممكن ياخد لحد دقيقة. استنى ومتقفلش الصفحة.
        </p>
      )}
      {error && (
        <p className="manage-message" role="alert" style={{ borderColor: '#a83232' }}>
          {error}
        </p>
      )}
      {footer}
    </section>
  );
}
