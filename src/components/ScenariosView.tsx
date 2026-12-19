import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { ScenarioDefinition, ScenarioRunResult, SimulatedUser } from '../types';
import {
  PRIMARY_BUTTON_CLASS,
  SELECT_CLASS,
  classificationTextClass,
  decisionTextClass,
  riskTextClass,
} from './format';

interface ScenariosViewProps {
  users: SimulatedUser[];
  onDataChanged: () => void;
}

export function ScenariosView({ users, onDataChanged }: ScenariosViewProps) {
  const [scenarios, setScenarios] = useState<ScenarioDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [overrideUser, setOverrideUser] = useState<string>('');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ScenarioRunResult>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    api.scenarios().then((res) => {
      setLoading(false);
      if (res.ok) setScenarios(res.data.scenarios);
    });
  }, []);

  async function handleRun(scenarioId: string) {
    setRunningId(scenarioId);
    setErrors((prev) => ({ ...prev, [scenarioId]: '' }));
    const res = await api.runScenario(scenarioId, overrideUser || undefined);
    setRunningId(null);
    if (res.ok) {
      setResults((prev) => ({ ...prev, [scenarioId]: res.data }));
      onDataChanged();
    } else {
      setErrors((prev) => ({
        ...prev,
        [scenarioId]: res.errorMessage || 'Scenario run failed.',
      }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-navy-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink-100">Demonstration scenarios</h1>
          <p className="mt-1 text-sm text-ink-300">
            Execute the five built-in end-to-end walkthroughs against the live 9-step Nexora AI
            security pipeline.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="scen-override" className="text-xs text-ink-400 whitespace-nowrap">
            Run as:
          </label>
          <select
            id="scen-override"
            value={overrideUser}
            onChange={(e) => setOverrideUser(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">Scenario default user</option>
            {users.map((u) => (
              <option key={u.username} value={u.username}>
                {u.display_name} ({u.role})
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-ink-400">Loading scenarios...</p>
      ) : (
        <div className="divide-y divide-navy-800 rounded-lg border border-navy-800 bg-navy-900">
          {scenarios.map((scenario) => {
            const run = results[scenario.id];
            const isRunning = runningId === scenario.id;
            return (
              <section key={scenario.id} className="p-6 space-y-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1 max-w-3xl">
                    <p className="text-xs text-ink-400">
                      Scenario {scenario.number} ·{' '}
                      <span className={classificationTextClass(scenario.classification_focus)}>
                        {scenario.classification_focus}
                      </span>{' '}
                      · {scenario.steps.length} step{scenario.steps.length === 1 ? '' : 's'}
                    </p>
                    <h2 className="text-base font-semibold text-ink-100">{scenario.title}</h2>
                    <p className="text-sm text-ink-300">{scenario.description}</p>
                    <p className="text-xs text-ink-400">Expected: {scenario.expected_outcome}</p>
                  </div>
                  <button
                    type="button"
                    disabled={isRunning || runningId !== null}
                    onClick={() => handleRun(scenario.id)}
                    className={PRIMARY_BUTTON_CLASS}
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isRunning ? 'Running...' : 'Run scenario'}
                  </button>
                </div>

                {errors[scenario.id] && (
                  <p className="text-xs text-rose-400">{errors[scenario.id]}</p>
                )}

                {run && (
                  <div className="space-y-3 border-t border-navy-800 pt-4">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-navy-800 text-ink-400">
                            <th className="py-2 pr-3 font-medium">User</th>
                            <th className="py-2 pr-3 font-medium">Document</th>
                            <th className="py-2 pr-3 font-medium">Prompt</th>
                            <th className="py-2 pr-3 font-medium">Risk</th>
                            <th className="py-2 pr-3 font-medium">Trust</th>
                            <th className="py-2 pr-3 font-medium">Gemini</th>
                            <th className="py-2 text-right font-medium">Decision</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-800/70">
                          {run.results.map((r, i) => (
                            <tr key={i}>
                              <td className="py-2.5 pr-3 text-ink-200 whitespace-nowrap">
                                {r.username}
                              </td>
                              <td className="py-2.5 pr-3 text-ink-300 whitespace-nowrap">
                                {r.document_name}
                              </td>
                              <td className="py-2.5 pr-3 text-ink-300 max-w-sm">
                                <p>{r.question}</p>
                                {(r.answer || r.error) && (
                                  <p className="mt-1 text-ink-400">
                                    {r.answer ? r.answer.slice(0, 220) : r.error}
                                    {r.answer && r.answer.length > 220 ? '…' : ''}
                                  </p>
                                )}
                              </td>
                              <td className={`py-2.5 pr-3 font-medium ${riskTextClass(r.risk_level)}`}>
                                {r.risk_level}
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-ink-200 tabular-nums">
                                {r.trust_score}
                              </td>
                              <td className="py-2.5 pr-3 text-ink-400 whitespace-nowrap">
                                {r.sent_to_gemini ? 'Called' : 'Blocked'}
                              </td>
                              <td
                                className={`py-2.5 text-right font-semibold whitespace-nowrap ${decisionTextClass(r.decision)}`}
                              >
                                {r.decision} ({r.http_status})
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-xs text-ink-400">{run.hindsight_note}</p>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
