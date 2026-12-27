'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { arValidity, arMsg } from '../_lib/ar-validate';
import { EyeMark, IdMark, LockMark, ShieldMark } from './field-icons';
import LoginHero from './LoginHero';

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

/**
 * What a door says when the password did not take. Four different facts used to share one voice: a wrong password, a
 * server that fell over, a request that never arrived, and too many attempts. Telling a person «الموقع بيصحى من النوم»
 * when their password was simply wrong sends them away to wait a minute and then type the same wrong password again —
 * which is exactly how a login comes to feel like it hangs. Each fact now gets its own sentence, and the one that is
 * about the person's own typing keeps what they typed.
 */
export function loginErrorText(r: LoginResult): string {
  if (r.networkError) return 'مفيش اتصال بالموقع دلوقتي. اتأكد من النت وجرّب تاني بعد شوية.';
  if (r.status === 429) return 'محاولات كتير. استنى حوالي ربع ساعة وجرّب تاني.';
  if (refusedCredentials(r)) return 'البريد/الموبايل أو كلمة المرور غلط. اتأكد وجرّب تاني.';
  if (r.status >= 500) return 'حصل خطأ في السيرفر. جرّب تاني بعد شوية، ولو اتكرر كلم إدارة ميعاد.';
  return 'حصلت مشكلة غير متوقعة. جرّب تاني بعد شوية.';
}

/** The API refused the credentials themselves (400/401/403), as opposed to failing to answer at all. */
export const refusedCredentials = (r: LoginResult): boolean => !r.networkError && [400, 401, 403].includes(r.status);

export function totpErrorText(r: LoginResult): string {
  if (r.networkError) return 'مفيش اتصال بالموقع دلوقتي. اتأكد من النت وجرّب تاني بعد شوية.';
  if (r.status === 429) return 'محاولات كتير على الكود. استنى ربع ساعة وجرّب تاني.';
  if (r.status === 401 || r.status === 400)
    return 'الكود مش مظبوط أو وقته خلص. جرّب الكود اللي في التطبيق دلوقتي، أو كود استرجاع، أو سجّل دخول من الأول.';
  if (r.status === 502 || r.status === 503 || r.status === 504) return 'الموقع بيصحى من النوم. استنى دقيقة وجرّب تاني.';
  return 'حصلت مشكلة غير متوقعة. جرّب تاني بعد شوية.';
}

/**
 * The one line under «نسيت كلمة المرور؟». It is only ever the truth about this account: the platform has no password
 * mail, so a form that offered to send a link would be a button that lies. `recovery` lets each door say who resets its
 * passwords; the default is the platform's support route, which is where every clinic and staff account ends up.
 */
export const PLATFORM_RECOVERY =
  'استرجاع كلمة المرور بيتم عن طريق إدارة ميعاد، مفيش رسالة استرجاع بتتبعت لوحدها. ابعت من صفحة «تواصل ودعم» البريد أو رقم الموبايل اللي بتدخل بيه واسم المكان، وهنبعتلك كلمة مرور مؤقتة تغيّرها أول ما تدخل.';

/** Who resets a clinic or staff password: the place's own manager, or the platform when the manager is not around. */
export const STAFF_RECOVERY =
  'كلمة المرور بتتغير عن طريق مدير المكان، أو عن طريق إدارة ميعاد لو المدير مش متاح. مفيش رسالة استرجاع بتتبعت لوحدها: ابعت من صفحة «تواصل ودعم» البريد أو رقم الموبايل اللي بتدخل بيه واسم المكان، وهنبعتلك كلمة مرور مؤقتة تغيّرها أول دخول.';

/** The platform admin's own door. Nobody inside the site can reset it, so the line says where it is really done. */
export const ADMIN_RECOVERY =
  'حساب الإدارة بيتعمل على سيرفر المنصة، ومفيش استرجاع من الشاشة دي. لو نسيت كلمة المرور، اطلب من مسؤول المنصة يعملها من جديد من السيرفر.';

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
  /** Who resets this door's passwords. The line is shown behind «نسيت كلمة المرور؟». */
  recovery?: ReactNode;
  /** A link that belongs under the recovery line, such as «سجّل عيادتك». */
  recoveryLink?: ReactNode;
};

export default function LoginForm({ title, idLabel, idKind, submit, submitTotp, intro, footer, checking, recovery, recoveryLink }: Props) {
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
      } else if (r.totpChallenge) {
        // A door with no code step that is handed a challenge has to say so. Saying nothing looks like a button that
        // did not work, and the person is left on a form that will never take their password.
        setError('الحساب ده عليه تحقق بخطوتين، والشاشة دي مش بتسأل على الكود. كلم إدارة ميعاد عشان تدخل.');
        setPw('');
      } else if (!r.ok) {
        setError(loginErrorText(r));
        // A refused password stays in the field: the person is correcting a typo, not typing it again from memory.
        // Anything else (the server, the network) keeps it too — there was nothing wrong with what they wrote.
        if (!refusedCredentials(r) && !r.networkError) setPw('');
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
      <div className="login-screen" data-login-step="code">
        <LoginHero
          title="كود التحقق"
          intro="الحساب عليه تحقق بخطوتين. افتح تطبيق المصادقة واكتب الكود اللي ظاهر دلوقتي، أو اكتب واحد من أكواد الاسترجاع."
        />
        <div className="login-card">
          <form className="login-form" onSubmit={onCode} aria-busy={busy}>
            <div className={`field login-field${error ? ' is-error' : ''}`}>
              <label className="field-label" htmlFor="login-code">
                الكود
              </label>
              <div className="login-control">
                <span className="login-mark">
                  <ShieldMark />
                </span>
                <input
                  className="login-input tnum"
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
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'login-code-error' : undefined}
                />
              </div>
              {error && (
                <p className="field-error" id="login-code-error" role="alert">
                  {error}
                </p>
              )}
            </div>
            <button type="submit" className="btn btn-accent btn-block login-submit" disabled={busy || !code.trim()} aria-busy={busy}>
              {busy ? 'جاري التحقق...' : 'تأكيد الدخول'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm login-back"
              onClick={() => {
                setChallenge('');
                setCode('');
                setError('');
              }}
            >
              الرجوع لشاشة كلمة المرور
            </button>
          </form>
        </div>
      </div>
    );

  return (
    <div className="login-screen" data-login-screen>
      <LoginHero title={title} intro={intro} checking={checking} />
      <div className="login-card">
        <form className="login-form" onSubmit={onSubmit} noValidate={false} aria-busy={busy || checking}>
          <div className="field login-field">
            <label className="field-label" htmlFor="login-id">
              {idLabel}
            </label>
            <div className="login-control">
              <span className="login-mark">
                <IdMark />
              </span>
              <input
                className="login-input"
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
            </div>
          </div>

          <div className={`field login-field${error ? ' is-error' : ''}`}>
            <label className="field-label" htmlFor="login-pw">
              كلمة المرور
            </label>
            <div className="login-control">
              <span className="login-mark">
                <LockMark />
              </span>
              <input
                className="login-input login-input-pw"
                id="login-pw"
                dir="ltr"
                type={show ? 'text' : 'password'}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                required
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'login-pw-error' : undefined}
                {...arValidity(arMsg.password)}
              />
              {/* One control, two states, and the state is announced: the words are on the button for a screen reader
                  and the mark alone is what the eye needs beside the field. */}
              <button
                type="button"
                className="login-reveal"
                onClick={() => setShow((v) => !v)}
                aria-pressed={show}
                aria-label={show ? 'إخفاء' : 'إظهار'}
                title={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                <EyeMark off={show} />
              </button>
            </div>
            {/* The refusal sits under the field it is about, not at the foot of the card. */}
            {error && (
              <p className="field-error" id="login-pw-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <button type="submit" className="btn btn-accent btn-block login-submit" disabled={busy || !id || !pw} aria-busy={busy}>
            {busy ? 'جاري الدخول...' : 'دخول'}
          </button>
        </form>

        {slow && (
          <p className="login-note" role="status">
            الموقع بيصحى بعد فترة خمول، ممكن ياخد لحد دقيقة. استنى ومتقفلش الصفحة.
          </p>
        )}

        <details className="login-help">
          <summary>نسيت كلمة المرور؟</summary>
          <p>{recovery ?? PLATFORM_RECOVERY}</p>
          {recoveryLink}
        </details>

        {footer}
      </div>
    </div>
  );
}
