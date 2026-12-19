import { Calendar } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SELECT_CLASS } from './format';

type EventCategory = 'Public Holiday' | 'Company Event';

interface CalendarEvent {
  date: string;
  month: string;
  day: number;
  name: string;
  category: EventCategory;
}

const MONTH_ORDER = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function parsePublicCalendarEvents(content: string): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  let activeCategory: EventCategory | null = null;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^public\s+holidays\b/i.test(line)) {
      activeCategory = 'Public Holiday';
      continue;
    }
    if (/^company\s+events\b/i.test(line)) {
      activeCategory = 'Company Event';
      continue;
    }

    const match = line.match(
      /^-\s*(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?\s+[–—-]\s+(.+?)(?:\s+\((Public Holiday|Company Event)\))?$/
    );
    if (!match) continue;

    const day = Number(match[1]);
    const month = match[2];
    const year = match[3] || '';
    const name = match[4].trim();
    const explicitCategory = match[5] as EventCategory | undefined;
    const category = explicitCategory ?? activeCategory ?? 'Company Event';

    events.push({
      date: year ? `${day} ${month} ${year}` : `${day} ${month}`,
      month,
      day,
      name,
      category,
    });
  }

  return events.sort((a, b) => {
    const monthDiff = MONTH_ORDER.indexOf(a.month) - MONTH_ORDER.indexOf(b.month);
    return monthDiff !== 0 ? monthDiff : a.day - b.day;
  });
}

interface PublicCalendarPanelProps {
  content: string;
}

export function PublicCalendarPanel({ content }: PublicCalendarPanelProps) {
  const events = useMemo(() => parsePublicCalendarEvents(content), [content]);
  const [categoryFilter, setCategoryFilter] = useState<'All' | EventCategory>('All');
  const [monthFilter, setMonthFilter] = useState<string>('All');
  const [showRaw, setShowRaw] = useState(false);

  const months = useMemo(
    () => MONTH_ORDER.filter((m) => events.some((e) => e.month === m)),
    [events]
  );

  const filtered = useMemo(
    () =>
      events.filter((e) => {
        if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
        if (monthFilter !== 'All' && e.month !== monthFilter) return false;
        return true;
      }),
    [events, categoryFilter, monthFilter]
  );

  const holidayCount = events.filter((e) => e.category === 'Public Holiday').length;
  const companyCount = events.filter((e) => e.category === 'Company Event').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-400">
        <span className="inline-flex items-center gap-1.5 text-ink-300">
          <Calendar className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          2027 schedule · {events.length} entries
        </span>
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
        >
          {showRaw ? 'Show event list' : 'Show raw text'}
        </button>
      </div>

      {showRaw ? (
        <pre className="max-h-96 overflow-auto rounded-md bg-navy-950 p-4 font-mono text-xs leading-relaxed text-ink-200 whitespace-pre-wrap">
          {content}
        </pre>
      ) : (
        <>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex flex-wrap rounded-md border border-navy-800 bg-navy-950 p-1">
              {(
                [
                  ['All', `All (${events.length})`],
                  ['Public Holiday', `Public Holiday (${holidayCount})`],
                  ['Company Event', `Company Event (${companyCount})`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setCategoryFilter(value)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                    categoryFilter === value
                      ? 'bg-navy-800 text-ink-100'
                      : 'text-ink-400 hover:text-ink-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter calendar by month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className={`${SELECT_CLASS} py-1.5 text-xs`}
            >
              <option value="All">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-[420px] overflow-auto rounded-md border border-navy-800 bg-navy-950">
            <table className="w-full min-w-[420px] border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-navy-800 bg-navy-900 text-ink-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Event name</th>
                  <th className="px-4 py-2.5 text-right font-medium">Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/70">
                {filtered.map((ev) => (
                  <tr key={`${ev.date}-${ev.name}`} className="hover:bg-navy-900/70">
                    <td className="px-4 py-2.5 font-mono text-ink-300 whitespace-nowrap tabular-nums">
                      {ev.date}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-ink-100">{ev.name}</td>
                    <td
                      className={`px-4 py-2.5 text-right whitespace-nowrap font-medium ${
                        ev.category === 'Public Holiday' ? 'text-sky-400' : 'text-amber-300'
                      }`}
                    >
                      {ev.category}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-ink-400">
                      No events match the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-ink-500">
            Fictional demo events for Nexora Technologies, not verified company announcements.
          </p>
        </>
      )}
    </div>
  );
}
