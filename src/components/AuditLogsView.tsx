import { Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { AuditLogEntry, SimulatedUser } from '../types';
import {
  INPUT_CLASS,
  SECONDARY_BUTTON_CLASS,
  SELECT_CLASS,
  decisionTextClass,
  formatDateTime,
  riskTextClass,
} from './format';

interface AuditLogsViewProps {
  users: SimulatedUser[];
  refreshToken: number;
}

export function AuditLogsView({ users, refreshToken }: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [userFilter, setUserFilter] = useState('all');
  const [resultFilter, setResultFilter] = useState('all');
  const [search, setSearch] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const res = await api.auditLogs({
      username: userFilter,
      result: resultFilter,
      search: search.trim() || undefined,
      limit: 200,
    });
    setLoading(false);
    if (res.ok) setLogs(res.data.audit_logs);
  }, [userFilter, resultFilter, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, refreshToken]);

  return (
    <div className="space-y-6">
      <div className="border-b border-navy-800 pb-5">
        <h1 className="text-2xl font-bold text-ink-100">Audit logs</h1>
        <p className="mt-1 text-sm text-ink-300">
          Chronological record of classifications, document reads, permission checks, assistant
          queries, approvals, and Hindsight operations.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search activity, document, details..."
            className={`${INPUT_CLASS} pl-9`}
          />
        </div>
        <select
          aria-label="Filter by user"
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="all">All users</option>
          {users.map((u) => (
            <option key={u.username} value={u.username}>
              {u.username}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by result"
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="all">All results</option>
          <option value="Allowed">Allowed</option>
          <option value="Success">Success</option>
          <option value="Denied">Denied</option>
          <option value="Human Review">Human Review</option>
          <option value="Pending">Pending</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
          <option value="Sanitized">Sanitized</option>
        </select>
        <button type="button" onClick={loadLogs} className={SECONDARY_BUTTON_CLASS}>
          Refresh
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-900">
        {loading ? (
          <p className="px-6 py-8 text-xs text-ink-400">Loading audit logs...</p>
        ) : logs.length === 0 ? (
          <p className="px-6 py-10 text-center text-xs text-ink-400">
            No audit events match the active filters.
          </p>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-navy-800 text-ink-400">
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Activity</th>
                <th className="px-4 py-3 font-medium">Document</th>
                <th className="px-4 py-3 font-medium">Risk</th>
                <th className="px-4 py-3 font-medium">Result</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800/80">
              {logs.map((log) => (
                <tr key={log.log_id} className="hover:bg-navy-850/70 align-top">
                  <td className="px-4 py-2.5 font-mono text-ink-400 tabular-nums whitespace-nowrap">
                    #{log.log_id}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-ink-400 tabular-nums whitespace-nowrap">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className="px-4 py-2.5 text-ink-200 whitespace-nowrap">
                    {log.username} <span className="text-ink-500">· {log.role}</span>
                  </td>
                  <td className="px-4 py-2.5 text-ink-200 whitespace-nowrap">{log.activity}</td>
                  <td className="px-4 py-2.5 text-ink-300 whitespace-nowrap">
                    {log.document_name || '—'}
                  </td>
                  <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${riskTextClass(log.risk_level)}`}>
                    {log.risk_level}
                  </td>
                  <td
                    className={`px-4 py-2.5 font-semibold whitespace-nowrap ${decisionTextClass(log.result)}`}
                  >
                    {log.result}
                  </td>
                  <td className="px-4 py-2.5 text-ink-300 max-w-md">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
