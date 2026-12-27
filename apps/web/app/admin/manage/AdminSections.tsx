'use client';

import { useState } from 'react';
import NavIcon from '../../_components/NavIcon';
import { filterGroups, pendingSections, sectionCountLabel, SECTIONS } from './groups';
import type { AdminTab, SectionCounts } from './groups';

/**
 * The admin panel as a phone sees it: a screen of sections, not a drawer and not a strip of tabs.
 *
 * Thirty-seven sections in one strip is a wall. This screen answers the two questions a phone actually has: what is
 * waiting for me (only the sections with a real count, each its own card), and where is that section (every section, in
 * the panel's own groups and order, with a search that filters as he types). Every section is one tap from here, and the
 * section itself carries the way back.
 *
 * `counts` is null until the API answers, and the waiting block is simply absent then: a block of zeros that turns into
 * numbers would tell him he had nothing to do.
 */
export default function AdminSections({
  counts,
  onSelect,
}: {
  counts: SectionCounts | null;
  onSelect: (key: AdminTab) => void;
}) {
  const [query, setQuery] = useState('');
  const pending = pendingSections(counts);
  const groups = filterGroups(query);
  const matches = groups.reduce((n, g) => n + g.tabs.length, 0);

  return (
    <div className="admin-sections">
      <p className="admin-sections-kicker">لوحة الإدارة</p>
      <label className="admin-search">
        <span className="sr-only">دوّر على قسم</span>
        <input
          type="search"
          value={query}
          placeholder="دوّر على قسم"
          aria-label="دوّر على قسم"
          onChange={(e) => setQuery(e.target.value)}
        />
        <NavIcon name="search" size={20} />
      </label>

      {/* The search is a filter over everything below it, so the waiting block steps aside while he is looking for one
          section by name: two lists answering the same question is how the wrong one gets tapped. */}
      {!query && pending.length > 0 && (
        <>
          <div className="admin-sections-head">
            <h2>مستني شغلك</h2>
            <span>{sectionCountLabel(pending.length)}</span>
          </div>
          <div className="admin-pending">
            {pending.map((section) => (
              <a
                key={section.key}
                className="admin-pending-row"
                href={`#${section.key}`}
                data-section={section.key}
                onClick={(e) => {
                  e.preventDefault();
                  onSelect(section.key);
                }}
              >
                <span className="admin-pending-icon">
                  <NavIcon name={section.icon} size={22} />
                </span>
                <span className="admin-pending-label">{section.label}</span>
                <span className="admin-count">{section.count}</span>
                <NavIcon name="chevron" size={18} className="admin-row-chevron" />
              </a>
            ))}
          </div>
        </>
      )}

      <div className="admin-sections-head">
        <h2>{query ? 'نتايج البحث' : 'كل الأقسام'}</h2>
        <span>{sectionCountLabel(query ? matches : SECTIONS.length)}</span>
      </div>
      {groups.length === 0 ? (
        <p className="admin-sections-empty" role="status">
          مفيش قسم بالاسم ده. جرّب كلمة تانية، أو امسح البحث عشان تشوف كل الأقسام.
        </p>
      ) : (
        groups.map((group) => (
          <div className="admin-group-card" key={group.title}>
            <div className="admin-group-head">
              <h3>{group.title}</h3>
              <span>{group.tabs.length}</span>
            </div>
            {group.tabs.map(([key, label]) => (
              <a
                key={key}
                className="admin-row"
                href={`#${key}`}
                data-section={key}
                onClick={(e) => {
                  e.preventDefault();
                  onSelect(key);
                }}
              >
                <span className="admin-row-label">{label}</span>
                <NavIcon name="chevron" size={18} className="admin-row-chevron" />
              </a>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
