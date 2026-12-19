import type { AuditLogEntry, Classification, HealthResponse, SimulatedUser } from '../types';
import {
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  classificationTextClass,
  decisionTextClass,
  formatShortTime,
  riskTextClass,
} from './format';

export interface DashboardStats {
  total_documents: number;
  classification_statistics: Record<string, number>;
  audit_summary: {
    total_logs: number;
    allowed: number;
    denied: number;
    human_review: number;
  };
  approvals_summary: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  };
}

const TIERS: Classification[] = ['Public', 'Internal', 'Confidential', 'Highly Confidential'];

interface OverviewViewProps {
  stats: DashboardStats | null;
  health: HealthResponse | null;
  recentLogs: AuditLogEntry[];
  activeUser: SimulatedUser | null;
  loading: boolean;
  onNavigate: (tab: string) => void;
}

export function OverviewView({
  stats,
  health,
  recentLogs,
  activeUser,
  loading,
  onNavigate,
}: OverviewViewProps) {
  const totalDocs = stats?.total_documents ?? 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-navy-800 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-2xl font-bold text-ink-100 text-balance sm:text-3xl">
            Enterprise data security workspace
          </h1>
          <p className="text-sm leading-relaxed text-ink-300">
            Simulated educational prototype for Nexora Technologies. Every request runs through
            role-based access checks, intent and semantic risk scoring, policy enforcement, response
            sanitization, audit logging, and optional Hindsight memory.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className={PRIMARY_BUTTON_CLASS}
          >
            Open assistant
          </button>
          <button
            type="button"
            onClick={() => onNavigate('scenarios')}
            className={SECONDARY_BUTTON_CLASS}
          >
            Run scenarios
          </button>
        </div>
      </div>

      {/* Primary KPI strip */}
      <section aria-label="Security summary metrics">
        <div className="grid grid-cols-2 divide-y divide-navy-800 rounded-lg border border-navy-800 bg-navy-900 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-5">
            <p className="text-xs text-ink-400">Classified documents</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-ink-100 tabular-nums">
              {loading && !stats ? '—' : totalDocs}
            </p>
            <p className="mt-1 text-xs text-ink-400">Across 4 sensitivity tiers</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-ink-400">Audit events</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-ink-100 tabular-nums">
              {loading && !stats ? '—' : (stats?.audit_summary.total_logs ?? 0)}
            </p>
            <p className="mt-1 text-xs text-ink-400 tabular-nums">
              {stats?.audit_summary.allowed ?? 0} allowed · {stats?.audit_summary.denied ?? 0} denied
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-ink-400">Pending approvals</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-amber-400 tabular-nums">
              {loading && !stats ? '—' : (stats?.approvals_summary.pending ?? 0)}
            </p>
            <p className="mt-1 text-xs text-ink-400 tabular-nums">
              {stats?.approvals_summary.approved ?? 0} approved ·{' '}
              {stats?.approvals_summary.rejected ?? 0} rejected
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-ink-400">Active profile</p>
            <p className="mt-2 truncate text-lg font-semibold text-ink-100">
              {activeUser ? activeUser.display_name : 'Loading...'}
            </p>
            <p className="mt-1 truncate text-xs text-ink-400">
              {activeUser
                ? `${activeUser.role} · ${activeUser.allowed_classifications.length} tiers`
                : 'Simulated user'}
            </p>
          </div>
        </div>
      </section>

      {/* Classification breakdown + Service connections */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-navy-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-ink-100">Classification distribution</h2>
              <p className="mt-0.5 text-xs text-ink-400">
                Highest sensitivity tier assigned to each stored document.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
            >
              Manage vault
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {TIERS.map((tier) => {
              const count = stats?.classification_statistics[tier] ?? 0;
              const pct = totalDocs > 0 ? Math.round((count / totalDocs) * 100) : 0;
              const canAccess = activeUser?.allowed_classifications.includes(tier) ?? false;
              return (
                <div key={tier} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`font-medium ${classificationTextClass(tier)}`}>{tier}</span>
                      <span className="text-ink-500" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-ink-400 truncate">
                        {canAccess ? 'Readable by active role' : 'Restricted for active role'}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-ink-300 tabular-nums shrink-0">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <svg
                    className="block h-2 w-full overflow-hidden rounded-sm bg-navy-950"
                    aria-hidden="true"
                  >
                    <rect
                      x="0"
                      y="0"
                      height="100%"
                      width={`${pct}%`}
                      className={
                        tier === 'Public'
                          ? 'fill-sky-500'
                          : tier === 'Internal'
                            ? 'fill-slate-400'
                            : tier === 'Confidential'
                              ? 'fill-amber-500'
                              : 'fill-rose-500'
                      }
                    />
                  </svg>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-4 border-b border-navy-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-ink-100">Connected services</h2>
              <p className="mt-0.5 text-xs text-ink-400">
                Live server configuration reported by the backend.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hindsight')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
            >
              Memory console
            </button>
          </div>

          <dl className="mt-4 divide-y divide-navy-800 text-sm">
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-ink-400">Nexora AI (Gemini)</dt>
              <dd className="text-right">
                <span
                  className={`font-medium ${health?.gemini.configured ? 'text-emerald-400' : 'text-amber-400'}`}
                >
                  {health ? (health.gemini.configured ? 'Configured' : 'Not configured') : 'Checking...'}
                </span>
                {health?.gemini.model && (
                  <p className="mt-0.5 font-mono text-xs text-ink-400">{health.gemini.model}</p>
                )}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-ink-400">Hindsight memory</dt>
              <dd className="text-right">
                <span
                  className={`font-medium ${
                    health?.hindsight.connected
                      ? 'text-emerald-400'
                      : health?.hindsight.status === 'unconfigured'
                        ? 'text-ink-300'
                        : 'text-amber-400'
                  }`}
                >
                  {health
                    ? health.hindsight.connected
                      ? 'Connected'
                      : health.hindsight.status === 'unconfigured'
                        ? 'Unconfigured'
                        : 'Unavailable'
                    : 'Checking...'}
                </span>
                {health?.hindsight.bank_id && (
                  <p className="mt-0.5 font-mono text-xs text-ink-400">
                    {health.hindsight.bank_id}
                  </p>
                )}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-ink-400">Security modules</dt>
              <dd className="font-mono text-xs text-ink-200 tabular-nums">10 active (in-memory)</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-ink-400">Data storage</dt>
              <dd className="text-xs text-ink-300 text-right">
                Session memory (resets on restart)
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Recent audit log table */}
      <section className="rounded-lg border border-navy-800 bg-navy-900">
        <div className="flex items-center justify-between gap-4 border-b border-navy-800 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink-100">Recent audit activity</h2>
            <p className="mt-0.5 text-xs text-ink-400">
              Latest permission checks, assistant queries, and review decisions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
          >
            View all logs
          </button>
        </div>

        {recentLogs.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-ink-300">No security events recorded yet.</p>
            <p className="mt-1 text-xs text-ink-400">
              Ask a question in Nexora Assistant or run a demonstration scenario to generate audit
              entries.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('scenarios')}
              className={`${SECONDARY_BUTTON_CLASS} mt-4`}
            >
              Explore scenarios
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-navy-800 text-xs font-medium text-ink-400">
                  <th className="px-6 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Activity</th>
                  <th className="px-4 py-3 font-medium">Document</th>
                  <th className="px-4 py-3 font-medium">Risk</th>
                  <th className="px-6 py-3 text-right font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/80">
                {recentLogs.slice(0, 8).map((log) => (
                  <tr key={log.log_id} className="hover:bg-navy-850/70">
                    <td className="px-6 py-2.5 font-mono text-xs text-ink-400 tabular-nums whitespace-nowrap">
                      {formatShortTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 text-ink-200 whitespace-nowrap">
                      {log.username}{' '}
                      <span className="text-xs text-ink-500">· {log.role}</span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-200">{log.activity}</td>
                    <td className="px-4 py-2.5 text-ink-300">{log.document_name || '—'}</td>
                    <td className={`px-4 py-2.5 text-xs font-medium ${riskTextClass(log.risk_level)}`}>
                      {log.risk_level}
                    </td>
                    <td
                      className={`px-6 py-2.5 text-right text-xs font-medium ${decisionTextClass(log.result)}`}
                    >
                      {log.result}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
