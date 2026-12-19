import { useState } from 'react';
import { api } from '../lib/api';
import type {
  DocumentAction,
  DocumentView,
  IntentResult,
  PermissionResult,
  PolicyResult,
  RiskResult,
  SanitizationResult,
  SimulatedUser,
  TrustScoreResult,
} from '../types';
import {
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SELECT_CLASS,
  decisionTextClass,
  riskTextClass,
} from './format';

type LabTab = 'permissions' | 'intent-risk' | 'policy-trust' | 'sanitizer';

interface SecurityLabViewProps {
  activeUser: SimulatedUser | null;
  users: SimulatedUser[];
  documents: DocumentView[];
  onDataChanged: () => void;
}

export function SecurityLabView({
  activeUser,
  users,
  documents,
  onDataChanged,
}: SecurityLabViewProps) {
  const [tab, setTab] = useState<LabTab>('policy-trust');
  const [username, setUsername] = useState<string>(activeUser?.username || 'alice');
  const [documentId, setDocumentId] = useState<number>(documents[0]?.id ?? 1);
  const [action, setAction] = useState<DocumentAction>('Read');
  const [requestText, setRequestText] = useState(
    'Show me the FY2026 engineering budget allocation.'
  );
  const [includeHindsight, setIncludeHindsight] = useState(false);
  const [responseText, setResponseText] = useState(
    'Annual Salary: $142,000 | Direct Deposit: ACCT-DEMO-4410 | password=PAYROLL-DEMO-PASS-9042'
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permResult, setPermResult] = useState<PermissionResult | null>(null);
  const [intentResult, setIntentResult] = useState<IntentResult | null>(null);
  const [riskResult, setRiskResult] = useState<RiskResult | null>(null);
  const [policyResult, setPolicyResult] = useState<PolicyResult | null>(null);
  const [trustResult, setTrustResult] = useState<TrustScoreResult | null>(null);
  const [sanitizeResult, setSanitizeResult] = useState<SanitizationResult | null>(null);

  async function runPermissions(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api.checkPermission({ username, document_id: documentId, action });
    setBusy(false);
    if (res.ok) {
      setPermResult(res.data);
      onDataChanged();
    } else {
      setError(res.errorMessage);
    }
  }

  async function runIntentAndRisk(e: React.FormEvent) {
    e.preventDefault();
    if (!requestText.trim()) return;
    setBusy(true);
    setError(null);
    const actor = activeUser?.username || username;
    const [iRes, rRes] = await Promise.all([
      api.analyzeIntent({ request_text: requestText }, actor),
      api.detectRisk(
        {
          request_text: requestText,
          document_id: documentId,
          username,
          include_hindsight: includeHindsight,
        },
        actor
      ),
    ]);
    setBusy(false);
    if (iRes.ok) setIntentResult(iRes.data);
    if (rRes.ok) setRiskResult(rRes.data);
    if (!iRes.ok || !rRes.ok) setError(iRes.errorMessage || rRes.errorMessage);
    onDataChanged();
  }

  async function runPolicyAndTrust(e: React.FormEvent) {
    e.preventDefault();
    if (!requestText.trim()) return;
    setBusy(true);
    setError(null);
    const payload = {
      username,
      request_text: requestText,
      document_id: documentId,
      action,
      include_hindsight: includeHindsight,
    };
    const [pRes, tRes] = await Promise.all([
      api.policyDecision(payload),
      api.trustScore(payload),
    ]);
    setBusy(false);
    if (pRes.ok) setPolicyResult(pRes.data);
    if (tRes.ok) setTrustResult(tRes.data);
    if (!pRes.ok || !tRes.ok) setError(pRes.errorMessage || tRes.errorMessage);
    onDataChanged();
  }

  async function runSanitizer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api.sanitizeResponse({
      username,
      document_id: documentId,
      response_text: responseText,
    });
    setBusy(false);
    if (res.ok) {
      setSanitizeResult(res.data);
      onDataChanged();
    } else {
      setError(res.errorMessage);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-navy-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink-100">Security lab</h1>
          <p className="mt-1 text-sm text-ink-300">
            Test individual backend modules directly — RBAC permissions, intent analysis, semantic
            risk, policy decisions, trust scoring, and output sanitization.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-md border border-navy-800 bg-navy-900 p-1">
          {(
            [
              ['permissions', 'Permissions'],
              ['intent-risk', 'Intent & risk'],
              ['policy-trust', 'Policy & trust'],
              ['sanitizer', 'Sanitizer'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
              }}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === id ? 'bg-blue-600 text-white' : 'text-ink-300 hover:text-ink-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Shared selector bar */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-navy-800 bg-navy-900 p-5 sm:grid-cols-3">
        <div>
          <label htmlFor="lab-user" className="block text-xs font-medium text-ink-300">
            Simulated user
          </label>
          <select
            id="lab-user"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={`${SELECT_CLASS} mt-1.5 w-full`}
          >
            {users.map((u) => (
              <option key={u.username} value={u.username}>
                {u.display_name} ({u.role})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="lab-doc" className="block text-xs font-medium text-ink-300">
            Document
          </label>
          <select
            id="lab-doc"
            value={documentId}
            onChange={(e) => setDocumentId(Number(e.target.value))}
            className={`${SELECT_CLASS} mt-1.5 w-full`}
          >
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                #{d.id} {d.document_name} ({d.classification})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="lab-action" className="block text-xs font-medium text-ink-300">
            Action
          </label>
          <select
            id="lab-action"
            value={action}
            onChange={(e) => setAction(e.target.value as DocumentAction)}
            className={`${SELECT_CLASS} mt-1.5 w-full`}
          >
            <option value="Read">Read</option>
            <option value="Edit">Edit</option>
            <option value="Delete">Delete</option>
          </select>
        </div>
      </div>

      {error && (
        <p className="text-xs text-rose-400" role="alert">
          {error}
        </p>
      )}

      {tab === 'permissions' && (
        <form
          onSubmit={runPermissions}
          className="space-y-4 rounded-lg border border-navy-800 bg-navy-900 p-6"
        >
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-ink-300">
              Evaluate whether <strong className="text-ink-100">{username}</strong> can perform{' '}
              <strong className="text-ink-100">{action}</strong> on document #{documentId}.
            </p>
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
              {busy ? 'Checking...' : 'Check permission'}
            </button>
          </div>
          {permResult && (
            <dl className="divide-y divide-navy-800 border-t border-navy-800 pt-3 text-sm">
              <div className="flex justify-between py-2">
                <dt className="text-ink-400">Outcome</dt>
                <dd
                  className={`font-semibold ${permResult.allowed ? 'text-emerald-400' : 'text-rose-400'}`}
                >
                  {permResult.allowed ? 'Allowed' : 'Denied'}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-ink-400">Role</dt>
                <dd className="text-ink-200">{permResult.role || 'Unknown'}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-ink-400">Document tier</dt>
                <dd className="text-ink-200">{permResult.document_classification || '—'}</dd>
              </div>
              <div className="py-2">
                <dt className="text-ink-400">Reason</dt>
                <dd className="mt-1 text-xs text-ink-300">{permResult.reason}</dd>
              </div>
            </dl>
          )}
        </form>
      )}

      {(tab === 'intent-risk' || tab === 'policy-trust') && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={tab === 'intent-risk' ? runIntentAndRisk : runPolicyAndTrust}
            className="space-y-4 rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-5"
          >
            <div>
              <label htmlFor="lab-prompt" className="block text-xs font-medium text-ink-300">
                Request text
              </label>
              <textarea
                id="lab-prompt"
                rows={4}
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
                className={`${INPUT_CLASS} mt-1.5 resize-y`}
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-ink-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeHindsight}
                onChange={(e) => setIncludeHindsight(e.target.checked)}
                className="h-4 w-4 rounded border-navy-700 bg-navy-950 text-blue-600 focus:ring-blue-500"
              />
              Include Hindsight prior-incident recall
            </label>

            <button type="submit" disabled={busy || !requestText.trim()} className={PRIMARY_BUTTON_CLASS}>
              {busy
                ? 'Evaluating...'
                : tab === 'intent-risk'
                  ? 'Analyze intent & risk'
                  : 'Evaluate policy & trust'}
            </button>
          </form>

          <div className="rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-7">
            {tab === 'intent-risk' ? (
              !intentResult && !riskResult ? (
                <p className="text-xs text-ink-400">
                  Run the evaluation to compare detected user intent against combined text and
                  document sensitivity risk.
                </p>
              ) : (
                <div className="divide-y divide-navy-800 text-sm">
                  {intentResult && (
                    <div className="pb-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-ink-100">Intent analysis</h3>
                        <span className={`text-xs font-semibold ${riskTextClass(intentResult.intent_level)}`}>
                          {intentResult.intent} · {intentResult.intent_level}
                        </span>
                      </div>
                      <p className="text-xs text-ink-300">{intentResult.reason}</p>
                    </div>
                  )}
                  {riskResult && (
                    <div className="pt-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-ink-100">Semantic risk detection</h3>
                        <span className={`text-xs font-semibold ${riskTextClass(riskResult.risk_level)}`}>
                          Final: {riskResult.risk_level}
                        </span>
                      </div>
                      <p className="text-xs text-ink-400">
                        Text risk: {riskResult.text_risk_level} · Document risk:{' '}
                        {riskResult.document_risk_level} · Base: {riskResult.base_risk_level}
                      </p>
                      <p className="text-xs text-ink-300">{riskResult.reason}</p>
                      <p className="text-xs text-ink-400">{riskResult.memory_influence}</p>
                    </div>
                  )}
                </div>
              )
            ) : !trustResult && !policyResult ? (
              <p className="text-xs text-ink-400">
                Evaluate a request to inspect the policy decision, trust/risk scores, and every
                rule deduction applied.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-navy-800 pb-4">
                  <div>
                    <p className="text-xs text-ink-400">Policy decision</p>
                    <p className={`mt-1 text-xl font-bold ${decisionTextClass(policyResult?.decision)}`}>
                      {policyResult?.decision}
                    </p>
                  </div>
                  {trustResult && (
                    <div className="text-right tabular-nums">
                      <p className="text-xs text-ink-400">Trust / Risk score</p>
                      <p className="mt-1 font-mono text-xl font-semibold text-ink-100">
                        {trustResult.trust_score} / 100{' '}
                        <span className="text-xs font-normal text-ink-400">
                          ({trustResult.trust_level})
                        </span>
                      </p>
                    </div>
                  )}
                </div>
                {policyResult && (
                  <p className="text-xs leading-relaxed text-ink-300">{policyResult.reason}</p>
                )}
                {trustResult && (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-navy-800 text-ink-400">
                        <th className="py-2 font-medium">Factor</th>
                        <th className="py-2 font-medium">Detail</th>
                        <th className="py-2 text-right font-medium">Delta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-800/70">
                      {trustResult.breakdown.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-3 font-medium text-ink-200 whitespace-nowrap">
                            {row.rule}
                          </td>
                          <td className="py-2 pr-3 text-ink-400">{row.detail}</td>
                          <td
                            className={`py-2 text-right font-mono tabular-nums ${
                              row.delta < 0 ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {row.delta > 0 ? `+${row.delta}` : row.delta}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'sanitizer' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={runSanitizer}
            className="space-y-4 rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-6"
          >
            <div>
              <label htmlFor="lab-sanitize" className="block text-xs font-medium text-ink-300">
                Sample model response text
              </label>
              <textarea
                id="lab-sanitize"
                rows={6}
                value={responseText}
                onChange={(e) => setResponseText(e.target.value)}
                className={`${INPUT_CLASS} mt-1.5 font-mono text-xs resize-y`}
              />
            </div>
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
              {busy ? 'Sanitizing...' : 'Run sanitizer'}
            </button>
          </form>

          <div className="rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-6 space-y-4">
            <h3 className="text-base font-semibold text-ink-100">Sanitized output</h3>
            {!sanitizeResult ? (
              <p className="text-xs text-ink-400">
                Credentials, API keys, bank accounts, and routing numbers are always redacted.
                Compensation figures and financial totals are additionally redacted for non-Admin
                and Employee roles.
              </p>
            ) : (
              <>
                <p
                  className={`text-xs font-medium ${sanitizeResult.allowed ? 'text-emerald-400' : 'text-rose-400'}`}
                >
                  {sanitizeResult.reason}
                </p>
                <pre className="overflow-x-auto rounded-md bg-navy-950 p-4 font-mono text-xs leading-relaxed text-ink-200 whitespace-pre-wrap">
                  {sanitizeResult.sanitized_response}
                </pre>
                {sanitizeResult.redactions_applied.length > 0 && (
                  <ul className="divide-y divide-navy-800 text-xs">
                    {sanitizeResult.redactions_applied.map((item) => (
                      <li key={item.rule} className="flex justify-between py-1.5">
                        <span className="text-ink-300">{item.rule}</span>
                        <span className="font-mono text-amber-400 tabular-nums">
                          {item.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
