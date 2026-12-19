import { Menu, MessageSquare, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { AuditLogEntry, DocumentView, HealthResponse, SimulatedUser } from '../types';
import { ApprovalsView } from './ApprovalsView';
import { AssistantView } from './AssistantView';
import { AuditLogsView } from './AuditLogsView';
import { DocumentsView } from './DocumentsView';
import { HindsightView } from './HindsightView';
import { type DashboardStats, OverviewView } from './OverviewView';
import { ScenariosView } from './ScenariosView';
import { SecurityLabView } from './SecurityLabView';
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, SELECT_CLASS } from './format';

type NavId =
  | 'overview'
  | 'assistant'
  | 'documents'
  | 'scenarios'
  | 'lab'
  | 'approvals'
  | 'hindsight'
  | 'audit';

const NAV_GROUPS: Array<{ label: string; items: Array<{ id: NavId; label: string }> }> = [
  {
    label: 'Workspace',
    items: [
      { id: 'overview', label: 'Overview' },
      { id: 'assistant', label: 'Nexora Assistant' },
      { id: 'documents', label: 'Documents' },
      { id: 'scenarios', label: 'Scenarios' },
    ],
  },
  {
    label: 'Governance',
    items: [
      { id: 'lab', label: 'Security Lab' },
      { id: 'approvals', label: 'Approvals' },
      { id: 'hindsight', label: 'Hindsight Memory' },
      { id: 'audit', label: 'Audit Logs' },
    ],
  },
];

const NAV_LABELS: Record<NavId, string> = {
  overview: 'Overview',
  assistant: 'Nexora Assistant',
  documents: 'Documents & lineage',
  scenarios: 'Demonstration scenarios',
  lab: 'Security lab',
  approvals: 'Human approvals',
  hindsight: 'Hindsight memory',
  audit: 'Audit logs',
};

interface SecureModeViewProps {
  syncVersion: number;
  onSwitchToUserMode: () => void;
}

export function SecureModeView({ syncVersion, onSwitchToUserMode }: SecureModeViewProps) {
  const [activeNav, setActiveNav] = useState<NavId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [users, setUsers] = useState<SimulatedUser[]>([]);
  const [activeUsername, setActiveUsername] = useState<string>('admin');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [documents, setDocuments] = useState<DocumentView[]>([]);
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const usersLoadedRef = useRef(false);
  const requestIdRef = useRef(0);
  const activeUser = users.find((u) => u.username === activeUsername) ?? users[0] ?? null;

  const refreshCoreData = useCallback(async (viewer: string) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    api.health().then((healthRes) => {
      if (healthRes.ok && healthRes.data && typeof healthRes.data.status === 'string') {
        setHealth(healthRes.data);
      }
    });

    const usersPromise = usersLoadedRef.current ? Promise.resolve(null) : api.users();
    const [usersRes, statsRes, docsRes, logsRes] = await Promise.all([
      usersPromise,
      api.statistics(),
      api.documents(viewer),
      api.auditLogs({ limit: 12 }),
    ]);
    if (reqId !== requestIdRef.current) return;
    setLoading(false);

    if (usersRes?.ok && Array.isArray(usersRes.data?.users) && usersRes.data.users.length > 0) {
      usersLoadedRef.current = true;
      setUsers(usersRes.data.users);
    }

    const docsValid = docsRes.ok && Array.isArray(docsRes.data?.documents);
    if (!docsValid) {
      setLoadError(docsRes.errorMessage || 'Unable to load documents from the SecureAI backend.');
    } else if (!statsRes.ok && !logsRes.ok) {
      setLoadError(statsRes.errorMessage || 'Unable to connect to the SecureAI backend.');
    } else {
      setLoadError(null);
    }

    if (statsRes.ok && statsRes.data?.classification_statistics) setStats(statsRes.data);
    if (docsValid) setDocuments(docsRes.data.documents);
    if (logsRes.ok && Array.isArray(logsRes.data?.audit_logs)) setRecentLogs(logsRes.data.audit_logs);
    setRefreshToken((n) => n + 1);
  }, []);

  useEffect(() => {
    refreshCoreData(activeUsername);
  }, [activeUsername, syncVersion, refreshCoreData]);

  function handleNavigate(tab: string) {
    setActiveNav(tab as NavId);
    setMobileMenuOpen(false);
  }

  const pendingApprovals = stats?.approvals_summary.pending ?? 0;

  return (
    <div className="flex min-h-screen bg-navy-950 text-ink-100">
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-navy-800 bg-navy-900 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-navy-800 px-5">
          <span className="font-display text-lg font-bold tracking-tight text-ink-100 whitespace-nowrap">
            SecureAI
          </span>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1.5 text-ink-400 hover:bg-navy-800 hover:text-ink-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-navy-800 p-4">
          <label htmlFor="active-user-select" className="block text-xs text-ink-400">
            Simulated user
          </label>
          <select
            id="active-user-select"
            value={activeUsername}
            onChange={(e) => setActiveUsername(e.target.value)}
            className={`${SELECT_CLASS} mt-1.5 w-full`}
          >
            {users.length === 0 ? (
              <option value="admin">Alex Morgan (admin)</option>
            ) : (
              users.map((u) => (
                <option key={u.username} value={u.username}>
                  {u.display_name}
                </option>
              ))
            )}
          </select>
          {activeUser && (
            <p className="mt-2 truncate text-xs text-ink-400">
              {activeUser.role} · {activeUser.title}
            </p>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-2.5 pb-1.5 text-xs font-medium text-ink-500">{group.label}</p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activeNav === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-navy-800 text-ink-100'
                            : 'text-ink-300 hover:bg-navy-850 hover:text-ink-100'
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.id === 'approvals' && pendingApprovals > 0 && (
                          <span className="font-mono text-xs text-amber-400 tabular-nums">
                            {pendingApprovals}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-navy-800 p-3">
          <button
            type="button"
            onClick={onSwitchToUserMode}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-navy-700 bg-navy-850 px-3 py-2 text-xs font-medium text-ink-100 transition-colors hover:bg-navy-800 whitespace-nowrap"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Switch to User Mode
          </button>
          <p className="mt-2.5 text-center text-xs text-ink-500">Nexora Technologies</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-navy-800 bg-navy-950/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-ink-300 hover:bg-navy-850 hover:text-ink-100 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-ink-400 hidden sm:inline whitespace-nowrap">
                Secure Mode
              </span>
              <span className="text-ink-500 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-ink-100 truncate">{NAV_LABELS[activeNav]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => refreshCoreData(activeUsername)}
              disabled={loading}
              className={SECONDARY_BUTTON_CLASS}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToUserMode}
              className={PRIMARY_BUTTON_CLASS}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="whitespace-nowrap">User Mode</span>
            </button>
          </div>
        </header>

        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {loadError && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded border border-rose-400/40 px-2.5 py-1 text-xs font-medium text-rose-100 hover:bg-rose-900/40"
              >
                Reload page
              </button>
            </div>
          )}

          {activeNav === 'overview' && (
            <OverviewView
              stats={stats}
              health={health}
              recentLogs={recentLogs}
              activeUser={activeUser}
              loading={loading}
              onNavigate={handleNavigate}
            />
          )}

          {activeNav === 'assistant' && (
            <AssistantView
              activeUser={activeUser}
              documents={documents}
              onDataChanged={() => refreshCoreData(activeUsername)}
              onNavigate={handleNavigate}
            />
          )}

          {activeNav === 'documents' && (
            <DocumentsView
              activeUser={activeUser}
              documents={documents}
              onDataChanged={() => refreshCoreData(activeUsername)}
            />
          )}

          {activeNav === 'lab' && (
            <SecurityLabView
              activeUser={activeUser}
              users={users}
              documents={documents}
              onDataChanged={() => refreshCoreData(activeUsername)}
            />
          )}

          {activeNav === 'approvals' && (
            <ApprovalsView
              activeUser={activeUser}
              documents={documents}
              onDataChanged={() => refreshCoreData(activeUsername)}
            />
          )}

          {activeNav === 'hindsight' && (
            <HindsightView
              activeUser={activeUser}
              onDataChanged={() => refreshCoreData(activeUsername)}
            />
          )}

          {activeNav === 'scenarios' && (
            <ScenariosView
              users={users}
              onDataChanged={() => refreshCoreData(activeUsername)}
            />
          )}

          {activeNav === 'audit' && (
            <AuditLogsView users={users} refreshToken={refreshToken} />
          )}
        </main>
      </div>
    </div>
  );
}
