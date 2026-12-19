import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type {
  HindsightDispatchLog,
  HindsightMemoryItem,
  HindsightRecallOutcome,
  HindsightReflectOutcome,
  HindsightRetainOutcome,
  HindsightStatus,
  SimulatedUser,
} from '../types';
import {
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SELECT_CLASS,
  formatDateTime,
} from './format';

type MemTab = 'recall' | 'reflect' | 'retain' | 'stored' | 'dispatch';

interface HindsightViewProps {
  activeUser: SimulatedUser | null;
  onDataChanged: () => void;
}

export function HindsightView({ activeUser, onDataChanged }: HindsightViewProps) {
  const [tab, setTab] = useState<MemTab>('recall');
  const [status, setStatus] = useState<HindsightStatus | null>(null);
  const [checking, setChecking] = useState(true);

  const [query, setQuery] = useState('Repeated unauthorized access attempts by alice');
  const [budget, setBudget] = useState<'low' | 'mid' | 'high'>('mid');
  const [retainText, setRetainText] = useState('');
  const [retainContext, setRetainContext] = useState('manual-security-memory');
  const [busy, setBusy] = useState(false);

  const [recallRes, setRecallRes] = useState<HindsightRecallOutcome | null>(null);
  const [reflectRes, setReflectRes] = useState<HindsightReflectOutcome | null>(null);
  const [retainRes, setRetainRes] = useState<HindsightRetainOutcome | null>(null);
  const [stored, setStored] = useState<{ items: HindsightMemoryItem[]; error: string | null } | null>(
    null
  );
  const [dispatchLogs, setDispatchLogs] = useState<HindsightDispatchLog[]>([]);

  const loadStatus = useCallback(async () => {
    setChecking(true);
    const [st, dl] = await Promise.all([api.hindsightStatus(), api.hindsightDispatchLogs()]);
    setChecking(false);
    if (st.ok) setStatus(st.data);
    if (dl.ok) setDispatchLogs(dl.data.logs);
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (tab === 'stored') {
      api.hindsightMemories(30).then((res) => {
        setStored({
          items: res.data?.items || [],
          error: res.data?.available ? null : res.data?.error || res.errorMessage,
        });
      });
    } else if (tab === 'dispatch') {
      api.hindsightDispatchLogs().then((res) => {
        if (res.ok) setDispatchLogs(res.data.logs);
      });
    }
  }, [tab]);

  async function runRecall(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    const res = await api.hindsightRecall(
      { query: query.trim(), budget, limit: 10, username: activeUser?.username },
      activeUser?.username || 'admin'
    );
    setBusy(false);
    setRecallRes(res.data);
    loadStatus();
    onDataChanged();
  }

  async function runReflect(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    const res = await api.hindsightReflect(
      { query: query.trim(), budget, username: activeUser?.username },
      activeUser?.username || 'admin'
    );
    setBusy(false);
    setReflectRes(res.data);
    loadStatus();
    onDataChanged();
  }

  async function runRetain(e: React.FormEvent) {
    e.preventDefault();
    if (!retainText.trim()) return;
    setBusy(true);
    const res = await api.hindsightRetain(
      {
        content: retainText.trim(),
        context: retainContext.trim() || 'manual-security-memory',
        username: activeUser?.username,
      },
      activeUser?.username || 'admin'
    );
    setBusy(false);
    setRetainRes(res.data);
    if (res.ok) setRetainText('');
    loadStatus();
    onDataChanged();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-navy-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink-100">Hindsight memory</h1>
          <p className="mt-1 text-sm text-ink-300">
            Real SDK integration for retaining sanitized security outcomes, recalling prior
            incidents, and reflecting on risk patterns. Never stores confidential document contents.
          </p>
        </div>
        <button type="button" onClick={loadStatus} className={SECONDARY_BUTTON_CLASS}>
          {checking ? 'Checking...' : 'Check connection'}
        </button>
      </div>

      {/* Connection summary strip */}
      <section className="grid grid-cols-1 divide-y divide-navy-800 rounded-lg border border-navy-800 bg-navy-900 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <p className="text-xs text-ink-400">Connection state</p>
          <p
            className={`mt-1 text-sm font-semibold ${
              status?.connected
                ? 'text-emerald-400'
                : status?.status === 'unconfigured'
                  ? 'text-ink-200'
                  : 'text-amber-400'
            }`}
          >
            {status
              ? status.connected
                ? 'Connected'
                : status.status === 'unconfigured'
                  ? 'Unconfigured'
                  : 'Unavailable'
              : 'Checking...'}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-ink-400">Bank ID</p>
          <p className="mt-1 font-mono text-xs text-ink-200 truncate">{status?.bank_id || '—'}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-ink-400">Endpoint host</p>
          <p className="mt-1 font-mono text-xs text-ink-200 truncate">
            {status?.endpoint_host || 'Not set'}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-ink-400">Client SDK</p>
          <p className="mt-1 font-mono text-xs text-ink-200 truncate">
            {status?.sdk || '—'}
          </p>
        </div>
      </section>

      {status && !status.connected && (
        <p className="rounded-md border border-navy-800 bg-navy-900 px-4 py-3 text-xs leading-relaxed text-ink-300">
          <strong className="text-amber-400 font-medium">Fail-safe mode:</strong>{' '}
          {status.error || 'Hindsight server is not reachable.'} Configure{' '}
          <code className="text-ink-100">HINDSIGHT_API_URL</code> (and optionally{' '}
          <code className="text-ink-100">HINDSIGHT_API_KEY</code>) in server environment secrets to
          enable persistent memory. Core RBAC and risk rules continue enforcing normally without it.
        </p>
      )}

      <div className="inline-flex flex-wrap rounded-md border border-navy-800 bg-navy-900 p-1">
        {(
          [
            ['recall', 'Recall'],
            ['reflect', 'Reflect'],
            ['retain', 'Retain'],
            ['stored', 'Stored memories'],
            ['dispatch', 'Dispatch log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === id ? 'bg-blue-600 text-white' : 'text-ink-300 hover:text-ink-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {(tab === 'recall' || tab === 'reflect') && (
        <div className="space-y-4 rounded-lg border border-navy-800 bg-navy-900 p-6">
          <form onSubmit={tab === 'recall' ? runRecall : runReflect} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-9">
                <label htmlFor="mem-query" className="block text-xs font-medium text-ink-300">
                  {tab === 'recall' ? 'Recall query' : 'Reflection prompt'}
                </label>
                <input
                  id="mem-query"
                  type="text"
                  required
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={`${INPUT_CLASS} mt-1.5`}
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="mem-budget" className="block text-xs font-medium text-ink-300">
                  Budget
                </label>
                <select
                  id="mem-budget"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value as 'low' | 'mid' | 'high')}
                  className={`${SELECT_CLASS} mt-1.5 w-full`}
                >
                  <option value="low">Low</option>
                  <option value="mid">Mid</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>
            <button type="submit" disabled={busy || !query.trim()} className={PRIMARY_BUTTON_CLASS}>
              {busy ? 'Running...' : tab === 'recall' ? 'Recall memories' : 'Generate reflection'}
            </button>
          </form>

          {tab === 'recall' && recallRes && (
            <div className="border-t border-navy-800 pt-4 space-y-3">
              <p className="text-xs text-ink-400">
                Status:{' '}
                <span className={recallRes.succeeded ? 'text-emerald-400' : 'text-amber-400'}>
                  {recallRes.status || 'unavailable'}
                </span>{' '}
                · {recallRes.count ?? 0} item(s)
              </p>
              {recallRes.error && <p className="text-xs text-rose-400">{recallRes.error}</p>}
              {(recallRes.results?.length ?? 0) > 0 && (
                <ul className="divide-y divide-navy-800 text-sm">
                  {(recallRes.results || []).map((item) => (
                    <li key={item.id} className="py-3">
                      <p className="text-ink-200">{item.text}</p>
                      <p className="mt-1 text-xs text-ink-400">
                        {item.type} · {formatDateTime(item.timestamp)}
                        {(item.tags?.length ?? 0) > 0 ? ` · ${item.tags.join(', ')}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'reflect' && reflectRes && (
            <div className="border-t border-navy-800 pt-4 space-y-3">
              <p className="text-xs text-ink-400">
                Status:{' '}
                <span className={reflectRes.succeeded ? 'text-emerald-400' : 'text-amber-400'}>
                  {reflectRes.status || 'unavailable'}
                </span>
              </p>
              {reflectRes.error && <p className="text-xs text-rose-400">{reflectRes.error}</p>}
              {reflectRes.text && (
                <p className="text-sm leading-relaxed text-ink-200 whitespace-pre-wrap">
                  {reflectRes.text}
                </p>
              )}
              {(reflectRes.based_on_memories?.length ?? 0) > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-ink-400">Supporting memories</p>
                  <ul className="mt-1 space-y-1 text-xs text-ink-300">
                    {(reflectRes.based_on_memories || []).map((m, i) => (
                      <li key={m.id || i}>· {m.text}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'retain' && (
        <div className="space-y-4 rounded-lg border border-navy-800 bg-navy-900 p-6">
          <form onSubmit={runRetain} className="space-y-4">
            <div>
              <label htmlFor="mem-retain" className="block text-xs font-medium text-ink-300">
                Security event summary (automatically scrubbed for credentials)
              </label>
              <textarea
                id="mem-retain"
                rows={4}
                required
                value={retainText}
                onChange={(e) => setRetainText(e.target.value)}
                placeholder="Describe a non-confidential security observation to retain..."
                className={`${INPUT_CLASS} mt-1.5 resize-y`}
              />
            </div>
            <div className="max-w-xs">
              <label htmlFor="mem-context" className="block text-xs font-medium text-ink-300">
                Context label
              </label>
              <input
                id="mem-context"
                type="text"
                value={retainContext}
                onChange={(e) => setRetainContext(e.target.value)}
                className={`${INPUT_CLASS} mt-1.5`}
              />
            </div>
            <button type="submit" disabled={busy || !retainText.trim()} className={PRIMARY_BUTTON_CLASS}>
              {busy ? 'Retaining...' : 'Retain summary'}
            </button>
          </form>
          {retainRes && (
            <div className="border-t border-navy-800 pt-4 text-xs space-y-1">
              <p className="text-ink-400">
                Status:{' '}
                <span className={retainRes.succeeded ? 'text-emerald-400' : 'text-amber-400'}>
                  {retainRes.status || 'unavailable'}
                </span>{' '}
                · Redacted before store: {retainRes.redacted_before_store ? 'Yes' : 'No'}
              </p>
              {retainRes.error && <p className="text-rose-400">{retainRes.error}</p>}
              {retainRes.summary_stored && (
                <p className="text-ink-200">{retainRes.summary_stored}</p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'stored' && (
        <div className="rounded-lg border border-navy-800 bg-navy-900 p-6">
          {!stored ? (
            <p className="text-xs text-ink-400">Loading stored memories...</p>
          ) : stored.error ? (
            <p className="text-xs text-amber-400">{stored.error}</p>
          ) : stored.items.length === 0 ? (
            <p className="text-xs text-ink-400">No memories stored in this bank yet.</p>
          ) : (
            <ul className="divide-y divide-navy-800 text-sm">
              {stored.items.map((item) => (
                <li key={item.id} className="py-3">
                  <p className="text-ink-200">{item.text}</p>
                  <p className="mt-1 text-xs text-ink-400">
                    {item.type} · {formatDateTime(item.timestamp)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'dispatch' && (
        <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-900">
          {dispatchLogs.length === 0 ? (
            <p className="px-6 py-8 text-xs text-ink-400">No Hindsight operations logged yet.</p>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-navy-800 text-ink-400">
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Operation</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/80">
                {dispatchLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono text-ink-400 tabular-nums whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-ink-200">{log.operation}</td>
                    <td
                      className={`px-4 py-2.5 font-medium ${log.succeeded ? 'text-emerald-400' : 'text-amber-400'}`}
                    >
                      {log.status}
                    </td>
                    <td className="px-4 py-2.5 text-ink-300">
                      <p>{log.summary}</p>
                      {log.error && <p className="mt-0.5 text-rose-400">{log.error}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
