'use client';

import { Fragment, type ReactNode } from 'react';
import { arabicDigits, figure } from '../_lib/digits';

/**
 * The three blocks every report screen is built from.
 *
 * A report reads in one order everywhere: a figure the owner can compare, a card that says what it measures before it
 * draws it, and a bar that carries its own value. Writing them once means a new report cannot arrive in a different
 * shape from the one beside it, and a change to how a figure looks reaches every screen at the same time.
 *
 * Two rules are held here rather than left to each caller:
 *   * A figure standing on its own is written in Western digits with a thousands separator (`figure`), while prose keeps
 *     the site's Arabic-Indic digits. One class of number, one system.
 *   * A comparison is only drawn when the caller has a real one to draw. `delta` absent means no chip at all - never a
 *     zero, never a «—», and never a guess dressed as a figure.
 */

/** A figure with its label, and the comparison line under it when there is one to show. */
export function ReportStat({
  label,
  value,
  hint,
  delta,
}: {
  label: string;
  /** Already formatted: the caller owns what the number means, this block owns how it reads. */
  value: string;
  /** A short line under the figure that says what it counts, e.g. «من ١٢٠ حجز». */
  hint?: string;
  /** A real comparison with an earlier period. Omitted when there is nothing honest to compare against. */
  delta?: { text: string; direction: 'up' | 'down' | 'flat'; good?: boolean };
}) {
  return (
    <div className="rep-stat">
      <span className="rep-stat__label">{label}</span>
      <span className="rep-stat__value tnum">{value}</span>
      {delta ? <span className={`rep-delta is-${delta.direction}${delta.good === false ? ' is-bad' : ''}`}>{delta.text}</span> : null}
      {hint ? <span className="rep-stat__hint">{hint}</span> : null}
    </div>
  );
}

/** A row of figures. The grid is the same on every report, so two screens never disagree about how a total looks. */
export function ReportStats({ children }: { children: ReactNode }) {
  return <div className="rep-stats">{children}</div>;
}

/**
 * One block of a report: what it measures, the number it leads with, the drawing, and the note that says how it was
 * counted. The order is fixed on purpose - a card that draws before it says what it draws makes the reader guess.
 */
export function ReportCard({
  title,
  subtitle,
  headline,
  headlineNote,
  footer,
  children,
}: {
  title: string;
  /** One line saying what this measures and over which period. */
  subtitle?: string;
  /** The figure the card leads with, already formatted. */
  headline?: string;
  headlineNote?: string;
  /** How the number was counted, or what it leaves out. */
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="rep-card">
      <header className="rep-card__head">
        <h3 className="rep-card__title">{title}</h3>
        {subtitle ? <p className="rep-card__sub">{subtitle}</p> : null}
      </header>
      {headline ? (
        <p className="rep-card__big">
          <span className="tnum">{headline}</span>
          {headlineNote ? <span className="rep-card__big-note">{headlineNote}</span> : null}
        </p>
      ) : null}
      {children}
      {footer ? <footer className="rep-card__foot">{footer}</footer> : null}
    </section>
  );
}

export type ReportBarRow = { key: string; label: string; value: number };

/**
 * Rows of bars, each carrying its own value.
 *
 * The track behind every bar is the full width, so a small row still reads as a row and not as a gap; the bar itself is
 * drawn from the start edge, which in Arabic is the right edge, because the whole page is `dir="rtl"`.
 */
export function ReportBars({
  rows,
  max,
  emptyLabel = 'مفيش بيانات في المدة دي.',
  labelWidth,
}: {
  rows: ReportBarRow[];
  /** The value the bar is drawn against. The caller decides whether that is the max or a fixed target. */
  max: number;
  emptyLabel?: string;
  /** Width of the label column; keep it the same across the cards of one screen. */
  labelWidth?: number;
}) {
  if (rows.length === 0) return <p className="rep-empty-inline">{emptyLabel}</p>;
  return (
    <ul className="rep-bars">
      {rows.map((row) => {
        const pct = max > 0 ? Math.min(100, (row.value / max) * 100) : 0;
        return (
          <li className="rep-bar" key={row.key}>
            <span className="rep-bar__label" style={labelWidth ? { minWidth: labelWidth } : undefined}>
              {row.label}
            </span>
            <span className="rep-bar__track">
              <span className="rep-bar__fill" style={{ width: `${row.value > 0 ? Math.max(pct, 2) : 0}%` }} />
            </span>
            <span className="rep-bar__value tnum">{figure(row.value)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export type FunnelRow = { key: string; label: string; count: number; pct: number };

/**
 * «مسار الحجز»: four rows that read as one story, from «حجز بدأ» to «ما جاش».
 *
 * Every row carries its own count and its share of the bookings that started, so the reader sees the drop without
 * doing the division. The last row is drawn in the danger colour because it is a loss, not a stage, and the label says
 * so in words as well.
 */
export function ReportFunnel({ rows, started }: { rows: FunnelRow[]; started: number }) {
  return (
    <div className="rep-funnel">
      <ul className="rep-funnel__list">
        {rows.map((row) => (
          <li className={`rep-funnel__row${row.key === 'noShow' ? ' is-loss' : ''}`} key={row.key}>
            <span className="rep-funnel__label">{row.label}</span>
            <span className="rep-funnel__track">
              <span className="rep-funnel__fill" style={{ width: `${Math.min(100, Math.max(row.pct, row.count > 0 ? 2 : 0))}%` }} />
            </span>
            <span className="rep-funnel__count tnum">{figure(row.count)}</span>
            <span className="rep-funnel__pct tnum">{figure(row.pct)}%</span>
          </li>
        ))}
      </ul>
      <p className="rep-funnel__base">من {figure(started)} حجز في نفس المدة ونفس الفلاتر.</p>
    </div>
  );
}

/** A block that is still loading: the shape of what is coming, not a spinner that hides it. */
export function ReportSkeleton({ blocks = 2 }: { blocks?: number }) {
  return (
    <div className="rep-skel" aria-hidden="true">
      <div className="rep-skel__row">
        {Array.from({ length: 4 }, (_, i) => (
          <div className="rep-skel__stat" key={i} />
        ))}
      </div>
      {Array.from({ length: blocks }, (_, i) => (
        <div className="rep-skel__block" key={i} />
      ))}
    </div>
  );
}

/** Nothing to report yet, said plainly: one line of what is missing and one of what to do about it. */
export function ReportEmpty({ title, body }: { title: string; body?: string }) {
  return (
    <div className="rep-empty">
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M4 19V9m5 10V5m5 14v-7m5 7V8" strokeLinecap="round" />
      </svg>
      <p className="rep-empty__title">{title}</p>
      {body ? <p className="rep-empty__body">{body}</p> : null}
    </div>
  );
}

export type HeatCell = { weekday: number; hour: number; n: number };

/**
 * «أوقات الزحمة»: the week against the clock, one square per hour.
 *
 * Drawn as a grid rather than a table because a table wide enough for 24 hours scrolls sideways on a phone, and a report
 * that has to be dragged to be read is not read. The grid keeps only the hours that carry bookings, plus one either
 * side, so a clinic that opens 9 to 5 gets eight columns instead of twenty-four empty ones.
 *
 * Empty hours are blank, never zero: a square with no bookings says nothing about the hour, and shading it would claim
 * the hour was quiet when it may simply have been closed. The darkest square is the busiest hour and it is named in
 * words under the grid, so the reader does not have to hunt for it.
 */
export function ReportHeat({ weekdays, cells, max }: { weekdays: string[]; cells: HeatCell[]; max: number }) {
  const filled = cells.filter((c) => c.n > 0);
  if (filled.length === 0) return <p className="rep-empty-inline">مفيش حجوزات في المدة دي.</p>;

  const minHour = Math.min(...filled.map((c) => c.hour));
  const maxHour = Math.max(...filled.map((c) => c.hour));
  const from = Math.max(0, minHour - 1);
  const to = Math.min(23, maxHour + 1);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const top = filled.reduce((best, cell) => (cell.n > best.n ? cell : best), filled[0]);
  const ceiling = Math.max(1, max);
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, 1 + Math.floor((n / ceiling) * 3.999)));
  const hourLabel = (hour: number) => arabicDigits(String(hour).padStart(2, '0'));

  return (
    <div className="rep-heat-block">
      <div
        className="rep-heat"
        style={{ ['--heat-cols' as string]: String(hours.length) }}
        role="img"
        aria-label={`أوقات الزحمة من الساعة ${hourLabel(from)} إلى ${hourLabel(to)}، والأكتر زحمة ${weekdays[top.weekday] ?? ''} الساعة ${hourLabel(top.hour)}`}
      >
        <span className="rep-heat__corner" />
        {hours.map((hour) => (
          <span className="rep-heat__hour" key={`h${hour}`}>
            {hour % 2 === 0 ? hourLabel(hour) : ''}
          </span>
        ))}
        {weekdays.map((name, weekday) => (
          <Fragment key={name}>
            <span className="rep-heat__day">{name}</span>
            {hours.map((hour) => {
              const n = cells.find((c) => c.weekday === weekday && c.hour === hour)?.n ?? 0;
              return (
                <span
                  key={`${weekday}-${hour}`}
                  className={`rep-heat__cell l${level(n)}${n > 0 && n === top.n && hour === top.hour && weekday === top.weekday ? ' is-peak' : ''}`}
                  title={`${name} ${hourLabel(hour)}:00 — ${n === 0 ? 'مفيش حجوزات' : `${arabicDigits(n)} حجز`}`}
                />
              );
            })}
          </Fragment>
        ))}
      </div>
      <div className="rep-heat__foot">
        <span>
          الأكتر: {weekdays[top.weekday] ?? ''} الساعة {hourLabel(top.hour)} · {arabicDigits(top.n)} حجز
        </span>
        <span className="rep-heat__legend" aria-hidden="true">
          أقل
          <i className="rep-heat__cell l1" />
          <i className="rep-heat__cell l2" />
          <i className="rep-heat__cell l3" />
          <i className="rep-heat__cell l4" />
          أكثر
        </span>
      </div>
    </div>
  );
}
