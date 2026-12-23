'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, setCsrfToken } from '../_lib/api-client';
import { normalizeDigits } from '../_lib/digits';

/**
 * «ملفك عند ميعاد»: the door to the patient's own file.
 *
 * One phone number and «كمّل». A device that has already been verified for that number goes straight in. Anything else
 * sees **one** screen, the same for everybody:
 *
 *   1. «أكد بجوجل»
 *   2. «كود على الإيميل»
 *   3. «كود من العيادة»
 *
 * The screen never says «مفيش حساب بالرقم ده», and it never changes shape by whether the number has a file: that is the
 * whole point of it. The first time a number opens is with a code from the clinic, because a clinic is the only place a
 * person who can see the patient confirms that the number is theirs; Google and an email prove an address, and are
 * linked from inside the file for the next device.
 *
 * The page is not called «تسجيل الدخول» or «حساب جديد» on purpose: it is the patient's file, and booking without any of
 * this is untouched.
 */
const api = apiClient();

type Step = 'phone' | 'methods' | 'email-code' | 'clinic-code';

export default function EntryScreen({ onOpened }: { onOpened: () => void }) {
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<Step>('phone');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  // Off until the server says the mailer is configured: a button that offers a code nobody can send is worse than no button.
  const [emailOn, setEmailOn] = useState(false);
  const googleSlot = useRef<HTMLDivElement | null>(null);

  const open = useCallback(
    (data: { csrfToken?: string }) => {
      if (data.csrfToken) setCsrfToken(data.csrfToken);
      onOpened();
    },
    [onOpened],
  );

  useEffect(() => {
    void (async () => {
      const r = await api('/patient/status');
      if (!r.ok) return;
      const data = r.data as { googleClientId?: string | null; googleEnabled?: boolean; emailEnabled?: boolean };
      if (data.googleEnabled && data.googleClientId) setGoogleClientId(data.googleClientId);
      setEmailOn(data.emailEnabled !== false);
    })();
  }, []);

  /** Google Identity: the button Google draws itself, which hands the page a signed ID token. */
  useEffect(() => {
    if (!googleClientId || step !== 'methods' || !googleSlot.current) return;
    const target = googleSlot.current;
    let cancelled = false;
    const render = () => {
      if (cancelled || !target || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response: { credential?: string }) => {
          if (response.credential) void sendGoogle(response.credential);
        },
      });
      window.google.accounts.id.renderButton(target, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        locale: 'ar',
        width: 260,
      });
    };
    if (window.google?.accounts?.id) {
      render();
      return () => {
        cancelled = true;
      };
    }
    const existing = document.getElementById('gsi-script');
    if (existing) {
      existing.addEventListener('load', render);
      return () => {
        cancelled = true;
        existing.removeEventListener('load', render);
      };
    }
    const script = document.createElement('script');
    script.id = 'gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.addEventListener('load', render);
    document.head.appendChild(script);
    return () => {
      cancelled = true;
      script.removeEventListener('load', render);
    };
    // sendGoogle is stable for the life of the screen; re-running this on every render would draw a second button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleClientId, step]);

  const digits = () => normalizeDigits(phone).replace(/[\s()-]/g, '');

  async function start() {
    setMsg('');
    if (digits().length < 10) {
      setMsg('اكتب رقم موبايل صحيح، مثال 01012345678.');
      return;
    }
    setBusy(true);
    const r = await api('/patient/entry', 'POST', { phone: digits() });
    setBusy(false);
    if (!r.ok) {
      setMsg('حصلت مشكلة في الاتصال. جرّب تاني.');
      return;
    }
    const data = r.data as { opened?: boolean; csrfToken?: string; messageAr?: string };
    if (data.opened) {
      open(data);
      return;
    }
    setStep('methods');
    if (data.messageAr) setMsg(data.messageAr);
  }

  async function sendGoogle(credential: string) {
    setBusy(true);
    const r = await api('/patient/verify/google', 'POST', { phone: digits(), credential });
    setBusy(false);
    const data = (r.data ?? {}) as { opened?: boolean; csrfToken?: string; messageAr?: string };
    if (r.ok && data.opened) {
      open(data);
      return;
    }
    setMsg(data.messageAr ?? 'مش قادرين نفتح الملف بالطريقة دي دلوقتي.');
  }

  async function startEmail() {
    setBusy(true);
    const r = await api('/patient/verify/email/start', 'POST', { phone: digits() });
    setBusy(false);
    const data = (r.data ?? {}) as { messageAr?: string };
    setStep('email-code');
    setCode('');
    setMsg(data.messageAr ?? 'لو فيه إيميل مربوط بالرقم ده، هيوصلك كود من ٦ أرقام دلوقتي.');
  }

  async function confirmCode(kind: 'email' | 'clinic') {
    setBusy(true);
    const r = await api(`/patient/verify/${kind}/confirm`, 'POST', { phone: digits(), code: normalizeDigits(code).trim() });
    setBusy(false);
    const data = (r.data ?? {}) as { opened?: boolean; csrfToken?: string; messageAr?: string; message?: string };
    if (r.ok && data.opened) {
      open(data);
      return;
    }
    setMsg(data.messageAr ?? data.message ?? 'الكود مش صح أو انتهت مدته. جرّب كود جديد.');
  }

  const codeBox = (kind: 'email' | 'clinic') => (
    <form
      className="manage-message"
      onSubmit={(event) => {
        event.preventDefault();
        void confirmCode(kind);
      }}
    >
      <input
        className="field-inline"
        aria-label="الكود"
        placeholder="٦ أرقام"
        inputMode="numeric"
        autoComplete="one-time-code"
        dir="ltr"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <button type="submit" disabled={busy}>
        {busy ? 'لحظة...' : 'افتح ملفي'}
      </button>
      <p>
        <button type="button" className="chip" onClick={() => setStep('methods')}>
          طريقة تانية
        </button>
      </p>
    </form>
  );

  return (
    <main className="shell">
      <section className="results-head page-head">
        <h1>ملفك عند ميعاد</h1>
        <p>كل زياراتك وملاحظات الدكتور في مكان واحد. الحجز من غير ملف فاضل زي ما هو، والملف ما بيتفتحش غير لما نتأكد إن الرقم بتاعك.</p>
      </section>

      {step === 'phone' && (
        <form
          className="manage-message"
          onSubmit={(event) => {
            event.preventDefault();
            void start();
          }}
        >
          <input
            className="field-inline"
            aria-label="رقم الموبايل"
            placeholder="رقم الموبايل اللي بتحجز بيه"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <button type="submit" disabled={busy}>
            {busy ? 'لحظة...' : 'كمّل'}
          </button>
        </form>
      )}

      {step !== 'phone' && (
        <>
          <p className="manage-message">
            الرقم: <span dir="ltr">{phone}</span>{' '}
            <button
              type="button"
              className="chip"
              onClick={() => {
                setStep('phone');
                setMsg('');
                setCode('');
              }}
            >
              غيّر الرقم
            </button>
          </p>

          {step === 'methods' && (
            <div className="manage-message" aria-label="طرق التأكيد">
              <p>اختار طريقة نتأكد بيها إن الرقم بتاعك:</p>
              {googleClientId && <div ref={googleSlot} data-google-button />}
              <p>
                {/* Rendered only when a code can actually be sent: `hidden` loses to the chip's own `display`, so a
                    hidden button still showed — and a button that offers a code nobody can send is worse than none. */}
                {emailOn && (
                  <>
                    <button type="button" className="chip" disabled={busy} onClick={() => void startEmail()}>
                      كود على الإيميل
                    </button>{' '}
                  </>
                )}
                <button type="button" className="chip" disabled={busy} onClick={() => setStep('clinic-code')}>
                  كود من العيادة
                </button>
              </p>
              <p className="note">
                أول مرة بيفتح الملف بكود من العيادة، لأن العيادة هي اللي بتشوفك وتأكد إن الرقم بتاعك. بعد كده تقدر تدخل بجوجل أو بالإيميل من
                أي جهاز.
              </p>
            </div>
          )}

          {step === 'email-code' && codeBox('email')}
          {step === 'clinic-code' && codeBox('clinic')}
        </>
      )}

      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
    </main>
  );
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (options: { client_id: string; callback: (response: { credential?: string }) => void }) => void;
          renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}
