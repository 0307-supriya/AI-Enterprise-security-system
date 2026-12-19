import { Users } from 'lucide-react';
import { useMemo, useState } from 'react';

interface TeamMeeting {
  team: string;
  date: string;
  title: string;
  time: string;
  purpose: string;
}

const KNOWN_TEAMS = [
  'Development Team',
  'AI/ML Team',
  'HR Team',
  'Marketing Team',
  'Management Team',
] as const;

const TEAM_TEXT_CLASS: Record<string, string> = {
  'Development Team': 'text-sky-400',
  'AI/ML Team': 'text-violet-300',
  'HR Team': 'text-emerald-400',
  'Marketing Team': 'text-amber-300',
  'Management Team': 'text-rose-300',
};

const TEAM_SURFACE_CLASS: Record<string, string> = {
  'Development Team': 'border-sky-500/25 bg-sky-950/20',
  'AI/ML Team': 'border-violet-500/25 bg-violet-950/20',
  'HR Team': 'border-emerald-500/25 bg-emerald-950/20',
  'Marketing Team': 'border-amber-500/25 bg-amber-950/20',
  'Management Team': 'border-rose-500/25 bg-rose-950/20',
};

export function parseTeamSchedule(content: string): TeamMeeting[] {
  const meetings: TeamMeeting[] = [];
  let activeTeam: string | null = null;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (KNOWN_TEAMS.some((t) => t.toLowerCase() === line.toLowerCase())) {
      activeTeam = KNOWN_TEAMS.find((t) => t.toLowerCase() === line.toLowerCase()) ?? line;
      continue;
    }

    if (!activeTeam || !line.startsWith('-')) continue;

    const [mainPart, purposePart] = line.slice(1).split(/\s*\|\s*Purpose:\s*/i);
    const segments = mainPart.split(/\s+[–—-]\s+/).map((s) => s.trim());
    if (segments.length < 3) continue;

    const [date, title, time] = segments;
    meetings.push({
      team: activeTeam,
      date,
      title,
      time,
      purpose: (purposePart || '').trim(),
    });
  }

  return meetings;
}

interface TeamSchedulePanelProps {
  content: string;
}

export function TeamSchedulePanel({ content }: TeamSchedulePanelProps) {
  const meetings = useMemo(() => parseTeamSchedule(content), [content]);
  const [teamFilter, setTeamFilter] = useState<string>('All');
  const [showRaw, setShowRaw] = useState(false);

  const teams = useMemo(
    () => KNOWN_TEAMS.filter((t) => meetings.some((m) => m.team === t)),
    [meetings]
  );

  const grouped = useMemo(() => {
    const visibleTeams = teamFilter === 'All' ? teams : teams.filter((t) => t === teamFilter);
    return visibleTeams.map((team) => ({
      team,
      items: meetings.filter((m) => m.team === team),
    }));
  }, [meetings, teams, teamFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-400">
        <span className="inline-flex items-center gap-1.5 text-ink-300">
          <Users className="h-3.5 w-3.5 text-ink-300" aria-hidden="true" />
          2027 schedule · {teams.length} departments · {meetings.length} meetings
        </span>
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
        >
          {showRaw ? 'Show schedule view' : 'Show raw text'}
        </button>
      </div>

      {showRaw ? (
        <pre className="max-h-96 overflow-auto rounded-md bg-navy-950 p-4 font-mono text-xs leading-relaxed text-ink-200 whitespace-pre-wrap">
          {content}
        </pre>
      ) : (
        <>
          <div className="flex flex-wrap gap-1 rounded-md border border-navy-800 bg-navy-950 p-1">
            <button
              type="button"
              onClick={() => setTeamFilter('All')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                teamFilter === 'All'
                  ? 'bg-navy-800 text-ink-100'
                  : 'text-ink-400 hover:text-ink-200'
              }`}
            >
              All ({meetings.length})
            </button>
            {teams.map((team) => {
              const shortLabel = team.replace(/\s+Team$/, '');
              const active = teamFilter === team;
              return (
                <button
                  key={team}
                  type="button"
                  onClick={() => setTeamFilter(team)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-navy-800 text-ink-100'
                      : 'text-ink-400 hover:text-ink-200'
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>

          <div className="max-h-[460px] space-y-4 overflow-y-auto pr-1">
            {grouped.map(({ team, items }) => (
              <section
                key={team}
                className={`rounded-md border p-4 ${TEAM_SURFACE_CLASS[team] ?? 'border-navy-800 bg-navy-950'}`}
              >
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-navy-800/70 pb-2">
                  <h3 className={`text-sm font-semibold ${TEAM_TEXT_CLASS[team] ?? 'text-ink-100'}`}>
                    {team}
                  </h3>
                  <span className="text-xs text-ink-400 tabular-nums">
                    {items.length} meeting{items.length === 1 ? '' : 's'}
                  </span>
                </div>

                <ul className="divide-y divide-navy-800/60">
                  {items.map((meeting) => (
                    <li key={`${team}-${meeting.date}-${meeting.title}`} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                        <p className="text-sm font-medium text-ink-100">{meeting.title}</p>
                        <p className="font-mono text-xs text-ink-300 whitespace-nowrap tabular-nums">
                          {meeting.date} · {meeting.time}
                        </p>
                      </div>
                      {meeting.purpose && (
                        <p className="mt-1 text-xs leading-relaxed text-ink-300">
                          {meeting.purpose}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <p className="text-xs text-ink-500">
            All schedules are fictional demonstration data for Nexora Technologies.
          </p>
        </>
      )}
    </div>
  );
}
