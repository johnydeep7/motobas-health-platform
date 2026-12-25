'use client';

import { useCallback, useEffect, useState } from 'react';
import LoginForm from '../../_components/LoginForm';
import type { LoginResult } from '../../_components/LoginForm';
import { apiClient, setCsrfToken } from '../../_lib/api-client';
import { clinicPath } from '../../_lib/safe-links';
import SiteHeader from '../../_components/SiteHeader';

/**
 * «ظهورك على جوجل»: what the clinic's owner does outside the site so patients find it on Google.
 *
 * The site can write its own pages, but a patient searching for a clinic in a village mostly lands on Google's own
 * listing, on the clinic's Facebook page or on its WhatsApp. This screen gives the owner the words to paste there,
 * built from his own data, and the list of places to put them, in the order that matters. Nothing here promises a
 * ranking: it says what to fill in and what to keep the same everywhere, and that is all anyone can honestly promise.
 */

type Membership = { organizationId: string; branchId: string | null; role: string; organization: { name: string } };
type Profile = {
  organization: { id: string; name: string; description: string | null };
  branch: { id: string; name: string; addressLine: string; phone: string | null };
};

const api = apiClient('');

/** «١٠:٠٠ ص» from «10:00», so the text reads like the rest of the site. */
function clock(value: string): string {
  const [hours, minutes] = value.split(':').map((part) => Number(part));
  const suffix = hours < 12 ? 'ص' : 'م';
  const hour = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

/** The paragraph the owner pastes into Google, Facebook and anywhere else that asks who the place is. */
function readyText(profile: Profile, url: string): string {
  const name = profile.organization.name;
  const branch = profile.branch.name && profile.branch.name !== name ? ` (${profile.branch.name})` : '';
  const where = profile.branch.addressLine ? `، ${profile.branch.addressLine}` : '';
  const phone = profile.branch.phone ? ` تليفون: ${profile.branch.phone}.` : '';
  const about = profile.organization.description ? ` ${profile.organization.description.trim()}` : '';
  return `${name}${branch}${where}.${phone}${about} الحجز أونلاين من غير حساب: ${url}`;
}

export default function ClinicSeoPage() {
  const [checking, setChecking] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [scope, setScope] = useState<Membership | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async (membership: Membership) => {
    if (!membership.branchId) return;
    const r = await api(`/organizations/${membership.organizationId}/branches/${membership.branchId}/profile`);
    if (r.ok) setProfile(r.data as Profile);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const r = await api('/auth/me');
        if (alive && r.ok) {
          setCsrfToken((r.data as { csrfToken?: string | null }).csrfToken ?? '');
          const memberships = (r.data as { memberships?: Membership[] }).memberships ?? [];
          // A clinic owner or manager with a branch: the guide is about one place, so it opens on the first one.
          const mine = memberships.find((m) => m.branchId && ['OWNER', 'MANAGER'].includes(m.role)) ?? null;
          setSignedIn(true);
          setScope(mine);
          if (mine) await load(mine);
        }
      } catch {
        /* not signed in */
      }
      if (alive) setChecking(false);
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  /** After a door opens: who he is, which place he runs, and that place's own profile. */
  const afterLogin = useCallback(async () => {
    setSignedIn(true);
    const r = await api('/auth/me');
    if (!r.ok) return;
    setCsrfToken((r.data as { csrfToken?: string | null }).csrfToken ?? '');
    const memberships = (r.data as { memberships?: Membership[] }).memberships ?? [];
    const mine = memberships.find((m) => m.branchId && ['OWNER', 'MANAGER'].includes(m.role)) ?? null;
    setScope(mine);
    if (mine) await load(mine);
  }, [load]);

  async function login(identifier: string, password: string): Promise<LoginResult> {
    const r = await api('/auth/login', 'POST', { email: identifier, password });
    const data = r.data as { csrfToken?: string | null; totpChallenge?: string } | null;
    if (r.ok) {
      setCsrfToken(data?.csrfToken ?? '');
      await afterLogin();
    }
    return { ok: r.ok, status: r.status, totpChallenge: data?.totpChallenge };
  }

  async function copy(what: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 2500);
    } catch {
      setNote('المتصفح منع النسخ التلقائي. حدّد النص وانسخه بإيدك.');
    }
  }

  const url = scope?.branchId ? `${typeof window === 'undefined' ? '' : window.location.origin}${clinicPath(scope.branchId)}` : '';

  if (checking) return <main className="shell search-page">…</main>;
  if (!signedIn)
    return (
      <main className="shell search-page">
        <SiteHeader nav="none" cta={false} />
        <LoginForm
          title="ظهورك على جوجل"
          idLabel="البريد أو الموبايل"
          idKind="identifier"
          intro="سجّل دخولك بحساب العيادة عشان تشوف صفحتك والنص الجاهز اللي تنسخه."
          submit={login}
          checking={checking}
        />
      </main>
    );

  return (
    <main className="shell search-page">
      <SiteHeader extra={[{ href: '/staff', label: 'الحجوزات' }]} nav="none" cta={false} />
      <h1>ظهورك على جوجل</h1>
      <p className="hint" style={{ maxWidth: 760, lineHeight: 1.9 }}>
        الموقع بيعمل اللي عليه: صفحات مكتوبة بلغة الناس، وعناوين ومواعيد، وخريطة. اللي فاضل حاجتين بس: إن اسم المكان وتليفونه ومواعيده يبقوا{' '}
        <strong>نفس الحاجة بالحرف</strong> في كل مكان على النت، وإنك تسجّل المكان في الأماكن اللي الناس بتدوّر فيها. مفيش حد بيوعدك بترتيب
        معيّن في جوجل، بس دي الحاجات اللي في إيدك فعلاً.
      </p>

      {!scope || !profile ? (
        <p className="manage-message">الحساب ده مش مربوط بفرع. اطلب من إدارة ميعاد تربطه بفرع العيادة عشان تقدر تشوف صفحتك والنص الجاهز.</p>
      ) : (
        <>
          <h2>صفحتك على ميعاد</h2>
          <p style={{ direction: 'ltr', textAlign: 'start', fontSize: 14 }}>{url}</p>
          <button type="button" className="admin-submit" onClick={() => void copy('page', url)}>
            {copied === 'page' ? 'اتنسخ ✓' : 'انسخ الرابط'}
          </button>

          <h2>نص جاهز للنسخ</h2>
          <p className="hint">الكلام ده مبني على بياناتك إنت. حطّه زي ما هو في جوجل وفي فيسبوك وفي أي مكان بيسأل «مين إنت».</p>
          <textarea
            aria-label="نص جاهز"
            readOnly
            rows={5}
            value={readyText(profile, url)}
            style={{ width: '100%', padding: 10, fontFamily: 'inherit', lineHeight: 1.8 }}
          />
          <button type="button" className="admin-submit" onClick={() => void copy('text', readyText(profile, url))}>
            {copied === 'text' ? 'اتنسخ ✓' : 'انسخ النص'}
          </button>

          <h2>الأماكن اللي تسجّل فيها</h2>
          <ol style={{ lineHeight: 2, maxWidth: 800 }}>
            <li>
              <strong>Google Business Profile</strong> (نشاطي على خرائط جوجل): سجّل المكان، واختار التصنيف الأدق (عيادة أسنان، معمل تحاليل،
              صيدلية…)، وحط نفس الاسم والتليفون والعنوان اللي هنا، ومواعيد العمل، وصور حقيقية للمكان من برّه ومن جوّه. ده أهم مكان واحد: هو
              اللي بيظهر لما حد بيدوّر «عيادة قريبة مني».
            </li>
            <li>
              <strong>صفحة فيسبوك للمكان</strong>: نفس الاسم ونفس التليفون ونفس المواعيد، ورابط صفحتك على ميعاد في خانة «الموقع الإلكتروني»،
              والرابط في أول منشور مثبّت.
            </li>
            <li>
              <strong>WhatsApp Business</strong>: الاسم والتصنيف والوصف ونفس الرقم، والرسالة الترحيبية فيها رابط الحجز.
            </li>
            <li>
              <strong>دليل النقابة أو الجمعية الطبية</strong> لو التخصص له تسجيل، وأي دليل محلي معروف في مطوبس أو قرى كفر الشيخ بيعرض
              عيادات.
            </li>
          </ol>

          <h2>حاجتين بيفرقوا فعلاً</h2>
          <ul style={{ lineHeight: 2, maxWidth: 800 }}>
            <li>
              <strong>نفس البيانات في كل مكان.</strong> لو الاسم في جوجل «عيادة النور» وفي فيسبوك «النور للأسنان» وفي صفحتك هنا حاجة تالتة،
              جوجل مش بيتأكد إنهم نفس المكان. وحّدهم الأول.
            </li>
            <li>
              <strong>راجع على المكان كل شهر.</strong> المواعيد اللي فاتت، وتليفون اتغيّر، وصور قديمة: كل دي بتخلي اللي بيدوّر يفقد الثقة.
              حدّثها هنا وفي جوجل في نفس اليوم.
            </li>
          </ul>
          {note && <p className="manage-message">{note}</p>}
        </>
      )}
    </main>
  );
}
