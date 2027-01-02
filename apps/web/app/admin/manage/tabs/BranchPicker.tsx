'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ORG_TYPES } from '../labels';
import { api } from '../shared';
import { normalizeSearch } from '../groups';
import type { Org } from '../types';

/** A branch, named with the place it belongs to: two labs can both call a branch «الفرع الرئيسي». */
export type PickedBranch = { id: string; name: string; organizationId: string; organizationName: string; type: string };

/**
 * «أي فرع؟»: the one question the catalogue sections start with.
 *
 * The panel's sections each own one thing (the catalogue, the lab's queues), and both need a branch before they can
 * say anything. The search filters the list by the place or the branch, and the picker says which kind of place each
 * one is, because a laboratory's catalogue is its tests and a pharmacy's is what it sells.
 *
 * `types` narrows the list to the kinds a section can work with, so the lab's queues never offer a clinic's branch and
 * a screen cannot send an address the API will refuse.
 */
export default function BranchPicker({
  label,
  types,
  value,
  onPick,
  hint,
}: {
  label: string;
  types?: string[];
  value: string;
  onPick: (branch: PickedBranch | null) => void;
  hint?: string;
}) {
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const r = await api('/manage/organizations');
    if (!r.ok) {
      setOrgs([]);
      setErr('مقدرناش نحمّل المنشآت. جرّب تحديث الصفحة.');
      return;
    }
    setOrgs(Array.isArray(r.data) ? (r.data as Org[]) : []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const branches = useMemo(() => {
    const term = normalizeSearch(q);
    const rows: { org: Org; branch: PickedBranch }[] = [];
    for (const org of orgs ?? []) {
      if (types && !types.includes(org.type)) continue;
      for (const branch of org.branches ?? []) {
        if (term) {
          const haystack = normalizeSearch(`${org.name} ${branch.name} ${branch.village?.nameAr ?? ''}`);
          if (!haystack.includes(term)) continue;
        }
        rows.push({
          org,
          branch: { id: branch.id, name: branch.name, organizationId: org.id, organizationName: org.name, type: org.type },
        });
      }
    }
    return rows;
  }, [orgs, q, types]);

  const current = branches.find((row) => row.branch.id === value)?.branch ?? null;
  const only = types && types.length === 1 ? (ORG_TYPES[types[0]] ?? types[0]) : '';

  return (
    <div className="manage-panel" data-branch-picker>
      <div style={{ display: 'block', marginBottom: 6 }}>
        <span className="note">{label}</span>{' '}
        <input
          type="search"
          aria-label="دوّر على منشأة أو فرع"
          placeholder="دوّر باسم المنشأة أو الفرع"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ padding: 8 }}
        />
      </div>
      <select
        aria-label={label}
        value={current?.id ?? ''}
        onChange={(e) => {
          const next = branches.find((row) => row.branch.id === e.target.value)?.branch ?? null;
          onPick(next);
        }}
        style={{ padding: 8, maxWidth: '100%' }}
      >
        <option value="">{orgs === null ? 'بيحمّل…' : `اختار ${only || 'فرع'}`}</option>
        {branches.map(({ org, branch }) => (
          <option key={branch.id} value={branch.id}>
            {org.name} · {branch.name}
          </option>
        ))}
      </select>
      {hint && <p className="note">{hint}</p>}
      {err && <p className="manage-message">{err}</p>}
      {orgs !== null && branches.length === 0 && <p className="note">{only ? `مفيش ${only} بالاسم ده.` : 'مفيش فرع بالاسم ده.'}</p>}
    </div>
  );
}
