'use client';

import { useCallback, useEffect, useState } from 'react';
import { ROLES } from '../labels';
import { DeleteBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, UserRow } from '../types';
import PasswordAction from '../../../_components/PasswordAction';

export function UsersTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<UserRow[]>([]);
  const [rs, setRs] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const r = await api('/manage/users');
    if (r.ok) setItems(r.data as UserRow[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <>
      <h2>المستخدمين ({items.length})</h2>
      <div className="results-list">
        {items.map((u) => (
          <article className="result-card" key={u.id}>
            <h2>
              {u.displayName}{' '}
              <span className="result-type">{u.status === 'ACTIVE' ? 'نشط' : u.status === 'SUSPENDED' ? 'موقوف' : 'مدعو'}</span>
            </h2>
            <p dir="ltr" style={{ textAlign: 'right' }}>
              {u.email ?? ''} {u.phone ?? ''}
            </p>
            <p>
              {u.memberships
                .map((m) => `${m.organization.name} (${ROLES[m.role] ?? m.role}${m.status === 'REVOKED' ? ' - موقوف' : ''})`)
                .join('، ') || 'بدون عضويات'}
              {u.patientProfile ? ' · لديه ملف مريض' : ''}
              {u.doctorProfile ? ' · لديه ملف طبيب' : ''}
            </p>
            {u.memberships
              .filter((m) => m.status !== 'REVOKED')
              .map((m) => (
                <p key={m.id} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span>
                    عضوية: {m.organization.name} ({ROLES[m.role] ?? m.role})
                  </span>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={async () => {
                      const reason = (rs[u.id] ?? '').trim();
                      if (reason.length < 5) {
                        setMsg('اكتب سبب 5 حروف على الأقل قبل فك العضوية.');
                        return;
                      }
                      const r = await api(`/manage/organizations/${m.organization.id}/members/${m.id}/status`, 'POST', {
                        status: 'REVOKED',
                        reason,
                      });
                      setMsg(r.ok ? 'اتفكت العضوية وخرج المستخدم من الأجهزة.' : errOf(r.data as Json));
                      void load();
                    }}
                  >
                    فك العضوية
                  </button>
                </p>
              ))}
            <div className="user-actions">
              <input
                aria-label="سبب إجراء المستخدم"
                placeholder="سبب القرار (5 حروف+)"
                value={rs[u.id] ?? ''}
                onChange={(e) => setRs({ ...rs, [u.id]: e.target.value })}
                style={{ padding: 6 }}
              />
              <button
                type="button"
                className={u.status === 'ACTIVE' ? 'danger-button' : undefined}
                onClick={async () => {
                  const reason = (rs[u.id] ?? '').trim();
                  if (reason.length < 5) {
                    setMsg('اكتب سبب 5 حروف على الأقل.');
                    return;
                  }
                  const r = await api(`/manage/users/${u.id}/status`, 'POST', {
                    status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                    reason,
                  });
                  setMsg(r.ok ? (u.status === 'ACTIVE' ? 'اتوقف الحساب وخرج من كل الأجهزة.' : 'اتفعل الحساب.') : errOf(r.data as Json));
                  void load();
                }}
              >
                {u.status === 'ACTIVE' ? 'إيقاف الحساب' : 'تفعيل الحساب'}
              </button>
              <PasswordAction
                account={u.email ?? u.phone ?? u.displayName}
                onSubmit={async (body) => {
                  const r = await api(`/manage/users/${u.id}/password`, 'POST', body);
                  if (!r.ok) return { ok: false, message: errOf(r.data as Json) };
                  return { ok: true, password: (r.data as { password?: string }).password };
                }}
              />
              <EditBtn
                needReason
                fields={[
                  { key: 'displayName', label: 'الاسم', value: u.displayName },
                  { key: 'email', label: 'الإيميل', value: u.email },
                  { key: 'phone', label: 'الموبايل', value: u.phone },
                ]}
                clearable={u.email ? ['phone'] : []}
                onSave={async (c, reason) => {
                  // The email is the other way in, so it is never clearable. The phone can be emptied only when an email
                  // exists; the API refuses it otherwise, and this is the same rule on the screen that offers the box.
                  const body = { ...c, ...(c.phone === '' ? { phone: null } : {}) };
                  const r = await api(`/manage/users/${u.id}`, 'PATCH', { ...body, reason });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحفظ التعديل.');
                  void load();
                  return '';
                }}
              />{' '}
              <DeleteBtn
                name={u.email ?? u.phone ?? u.displayName}
                accepts={[u.displayName, u.email ?? '', u.phone ?? '']}
                onDelete={async (reason) => {
                  const r = await api(`/manage/users/${u.id}`, 'DELETE', { reason, confirmName: u.email ?? u.phone ?? u.displayName });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحذف المستخدم.');
                  void load();
                  return '';
                }}
              />
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
