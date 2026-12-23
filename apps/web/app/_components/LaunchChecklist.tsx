/** Pre-launch checklist for the platform admin, computed from data the admin page already loads. */
type Item = { ok: boolean; label: string; hint: string };

export type LaunchInput = {
  organizationsVerified: number;
  organizationsPending: number;
  doctorsPending: number;
  activeBranches: number;
  activeServices: number;
};

export function buildLaunchItems(i: LaunchInput): Item[] {
  return [
    { ok: i.organizationsVerified > 0, label: 'في منشأة موثقة واحدة على الأقل', hint: 'وثّق أول عيادة من قائمة المنشآت تحت.' },
    { ok: i.activeBranches > 0, label: 'في فرع مفعّل', hint: 'فعّل الفرع من "الفروع والخدمات" بعد توثيق المنشأة.' },
    {
      ok: i.activeServices > 0,
      label: 'في خدمة مفعّلة يقدر المريض يحجزها',
      hint: 'فعّل خدمة من الفرع المفعّل. من غيرها البحث العام بيطلع فاضي.',
    },
    {
      ok: i.organizationsPending === 0 && i.doctorsPending === 0,
      label: 'مفيش طلبات مراجعة متأخرة',
      hint: `${i.organizationsPending} منشأة و${i.doctorsPending} طبيب مستنيين قرارك.`,
    },
  ];
}

export default function LaunchChecklist(props: LaunchInput) {
  const items = buildLaunchItems(props);
  const done = items.filter((x) => x.ok).length;
  return (
    <section className="result-card" aria-label="قايمة قبل الإطلاق">
      <h2>
        قايمة قبل الإطلاق{' '}
        <span className="result-type">
          {done} من {items.length}
        </span>
      </h2>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {items.map((x) => (
          <li key={x.label} style={{ padding: '6px 0' }}>
            <span aria-hidden="true">{x.ok ? '✅' : '⬜'}</span> <strong>{x.label}</strong>
            {!x.ok && <p>{x.hint}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
