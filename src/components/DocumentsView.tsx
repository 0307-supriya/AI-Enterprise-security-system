import { Lock, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type {
  AnswerTrace,
  Classification,
  DocumentView,
  LineageRecord,
  SimulatedUser,
} from '../types';
import { PublicCalendarPanel, parsePublicCalendarEvents } from './PublicCalendarPanel';
import { TeamSchedulePanel, parseTeamSchedule } from './TeamSchedulePanel';
import {
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SELECT_CLASS,
  classificationTextClass,
  decisionTextClass,
  formatDateTime,
} from './format';

type DocSubTab = 'vault' | 'classify' | 'lineage';

const TIER_FILTERS: Array<'All' | Classification> = [
  'All',
  'Public',
  'Internal',
  'Confidential',
  'Highly Confidential',
];

interface DocumentsViewProps {
  activeUser: SimulatedUser | null;
  documents: DocumentView[];
  onDataChanged: () => void;
}

export function DocumentsView({ activeUser, documents, onDataChanged }: DocumentsViewProps) {
  const [subTab, setSubTab] = useState<DocSubTab>('vault');
  const [tierFilter, setTierFilter] = useState<'All' | Classification>('All');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(documents[0]?.id ?? null);
  const [fetchedDoc, setFetchedDoc] = useState<DocumentView | null>(null);
  const [fetchNotice, setFetchNotice] = useState<string | null>(null);
  const [fetchErrorStatus, setFetchErrorStatus] = useState<number | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [docReloadTick, setDocReloadTick] = useState(0);

  // Classify new document form
  const [docName, setDocName] = useState('');
  const [content, setContent] = useState('');
  const [owner, setOwner] = useState('');
  const [department, setDepartment] = useState('');
  const [sourceSystem, setSourceSystem] = useState('Manual Upload');
  const [sourceLocation, setSourceLocation] = useState('User-provided content');
  const [classifying, setClassifying] = useState(false);
  const [classifyResult, setClassifyResult] = useState<DocumentView | null>(null);
  const [classifyError, setClassifyError] = useState<string | null>(null);

  // Lineage & traces
  const [lineage, setLineage] = useState<LineageRecord[]>([]);
  const [traces, setTraces] = useState<AnswerTrace[]>([]);
  const [loadingLineage, setLoadingLineage] = useState(false);
  const [lineageError, setLineageError] = useState<string | null>(null);
  const [lineageReloadTick, setLineageReloadTick] = useState(0);

  useEffect(() => {
    if (selectedId === null && documents.length > 0) {
      setSelectedId(documents[0].id);
    }
  }, [selectedId, documents]);

  useEffect(() => {
    if (selectedId && activeUser) {
      let cancelled = false;
      setFetchedDoc(null);
      setLoadingDoc(true);
      setFetchNotice(null);
      setFetchErrorStatus(null);
      api.documentById(selectedId, activeUser.username).then((res) => {
        if (cancelled) return;
        setLoadingDoc(false);
        if (res.ok) {
          setFetchedDoc(res.data);
        } else {
          setFetchedDoc(null);
          setFetchErrorStatus(res.status);
          setFetchNotice(res.errorMessage || (res.status === 403 ? 'Access denied.' : 'Unable to load document.'));
        }
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [selectedId, activeUser?.username, docReloadTick]);

  useEffect(() => {
    if (subTab === 'lineage') {
      let cancelled = false;
      setLoadingLineage(true);
      setLineageError(null);
      Promise.all([api.lineage(), api.answerTraces()]).then(([linRes, trRes]) => {
        if (cancelled) return;
        setLoadingLineage(false);
        if (linRes.ok && Array.isArray(linRes.data?.lineage)) {
          setLineage(linRes.data.lineage);
        } else {
          setLineageError(linRes.errorMessage || 'Unable to load document lineage.');
        }
        if (trRes.ok && Array.isArray(trRes.data?.traces)) {
          setTraces(trRes.data.traces);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [subTab, documents.length, lineageReloadTick]);

  const departments = Array.from(
    new Set(documents.map((d) => d.department).filter((v): v is string => Boolean(v)))
  ).sort();

  const filteredDocs = documents.filter((doc) => {
    if (tierFilter !== 'All' && doc.classification !== tierFilter) return false;
    if (departmentFilter !== 'All' && (doc.department || '') !== departmentFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        doc.document_name.toLowerCase().includes(q) ||
        doc.owner.toLowerCase().includes(q) ||
        (doc.department || '').toLowerCase().includes(q) ||
        doc.source_system.toLowerCase().includes(q) ||
        doc.source_location.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedSummary = documents.find((d) => d.id === selectedId) ?? null;
  const visibleDoc =
    fetchedDoc && fetchedDoc.content !== null
      ? fetchedDoc
      : selectedSummary && !selectedSummary.content_locked && selectedSummary.content !== null
        ? selectedSummary
        : null;

  async function handleClassify(e: React.FormEvent) {
    e.preventDefault();
    if (!activeUser || !docName.trim() || !content.trim()) return;
    setClassifying(true);
    setClassifyError(null);
    setClassifyResult(null);
    const res = await api.classify(
      {
        document_name: docName.trim(),
        content: content.trim(),
        owner: owner.trim() || undefined,
        department: department.trim() || undefined,
        source_system: sourceSystem.trim() || 'Manual Upload',
        source_location: sourceLocation.trim() || 'User-provided content',
        username: activeUser.username,
      },
      activeUser.username
    );
    setClassifying(false);
    if (res.ok) {
      setClassifyResult(res.data);
      setDocName('');
      setContent('');
      setOwner('');
      setDepartment('');
      onDataChanged();
    } else {
      setClassifyError(res.errorMessage || 'Classification failed.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-navy-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink-100">Documents &amp; lineage</h1>
          <p className="mt-1 text-sm text-ink-300">
            Browse classified records with role-based content gating, ingest new documents, and
            review provenance traces.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-navy-800 bg-navy-900 p-1">
          {(
            [
              ['vault', 'Vault'],
              ['classify', 'Classify new'],
              ['lineage', 'Lineage & traces'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === id ? 'bg-blue-600 text-white' : 'text-ink-300 hover:text-ink-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'vault' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-7">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search documents, owners, departments..."
                    className={`${INPUT_CLASS} pl-9`}
                  />
                </div>
                <select
                  aria-label="Filter by department"
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className={`${SELECT_CLASS} sm:w-52`}
                >
                  <option value="All">All departments</option>
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-1 rounded-md border border-navy-800 bg-navy-900 p-1 w-fit">
                {TIER_FILTERS.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setTierFilter(tier)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      tierFilter === tier
                        ? 'bg-navy-700 text-ink-100'
                        : 'text-ink-400 hover:text-ink-200'
                    }`}
                  >
                    {tier === 'Highly Confidential' ? 'Highly Conf.' : tier}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-900">
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-navy-800 text-xs font-medium text-ink-400">
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Document</th>
                    <th className="px-4 py-3 font-medium">Classification</th>
                    <th className="px-4 py-3 font-medium">Allowed roles</th>
                    <th className="px-4 py-3 text-right font-medium">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-800/80">
                  {filteredDocs.map((doc) => {
                    const active = doc.id === selectedId;
                    return (
                      <tr
                        key={doc.id}
                        onClick={() => setSelectedId(doc.id)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-navy-800/80' : 'hover:bg-navy-850/70'
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-xs text-ink-400 tabular-nums">
                          #{doc.id}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-ink-100">{doc.document_name}</p>
                          <p className="text-xs text-ink-400">
                            {doc.department ? `${doc.department} · ` : ''}
                            {doc.owner}
                          </p>
                        </td>
                        <td
                          className={`px-4 py-3 text-xs font-medium ${classificationTextClass(doc.classification)}`}
                        >
                          {doc.classification}
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-300">
                          {doc.access_permissions.join(', ')}
                        </td>
                        <td className="px-4 py-3 text-right text-xs">
                          {doc.content_locked ? (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <Lock className="h-3 w-3" /> Restricted
                            </span>
                          ) : (
                            <span className="text-emerald-400">Readable</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDocs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-ink-400">
                        {documents.length === 0 ? (
                          <div className="space-y-2">
                            <p>No documents loaded yet.</p>
                            <button
                              type="button"
                              onClick={onDataChanged}
                              className={SECONDARY_BUTTON_CLASS}
                            >
                              Retry loading
                            </button>
                          </div>
                        ) : (
                          'No documents match the current filter.'
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <section className="rounded-lg border border-navy-800 bg-navy-900 p-5 xl:col-span-5">
            {!selectedSummary ? (
              <p className="text-xs text-ink-400">Select a document to inspect its metadata and content.</p>
            ) : (
              <div className="space-y-4">
                <div className="border-b border-navy-800 pb-4">
                  <p className="text-xs text-ink-400">
                    Document #{selectedSummary.id} ·{' '}
                    <span className={classificationTextClass(selectedSummary.classification)}>
                      {selectedSummary.classification}
                    </span>{' '}
                    · {formatDateTime(selectedSummary.created_at)}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-ink-100">
                    {selectedSummary.document_name}
                  </h2>
                  <p className="mt-1 text-xs text-ink-300">
                    {selectedSummary.department ? `Department: ${selectedSummary.department} · ` : ''}
                    Owner: {selectedSummary.owner}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    {selectedSummary.source_system} / {selectedSummary.source_location}
                  </p>
                </div>

                {visibleDoc ? (
                  <>
                    <div className="text-xs text-ink-300 space-y-1">
                      <p>{visibleDoc.reason}</p>
                      {visibleDoc.detected_keywords.length > 0 && (
                        <p className="text-ink-400">
                          Matched keywords:{' '}
                          <span className="font-mono text-ink-200">
                            {visibleDoc.detected_keywords.join(', ')}
                          </span>
                        </p>
                      )}
                    </div>
                    {visibleDoc.classification === 'Public' &&
                    /calendar/i.test(visibleDoc.document_name) &&
                    visibleDoc.content &&
                    parsePublicCalendarEvents(visibleDoc.content).length > 0 ? (
                      <PublicCalendarPanel content={visibleDoc.content} />
                    ) : visibleDoc.classification === 'Internal' &&
                      /team\s+schedule/i.test(visibleDoc.document_name) &&
                      visibleDoc.content &&
                      parseTeamSchedule(visibleDoc.content).length > 0 ? (
                      <TeamSchedulePanel content={visibleDoc.content} />
                    ) : (
                      <pre className="max-h-96 overflow-auto rounded-md bg-navy-950 p-4 font-mono text-xs leading-relaxed text-ink-200 whitespace-pre-wrap">
                        {visibleDoc.content}
                      </pre>
                    )}
                  </>
                ) : loadingDoc || (!activeUser && !selectedSummary.content_locked) ? (
                  <p className="text-xs text-ink-400">Checking permissions and loading content...</p>
                ) : fetchErrorStatus !== null && fetchErrorStatus !== 403 && !selectedSummary.content_locked ? (
                  <div className="rounded-md border border-rose-500/40 bg-rose-950/20 p-5 text-sm">
                    <p className="font-medium text-rose-300">Unable to load document</p>
                    <p className="mt-2 text-xs leading-relaxed text-ink-300">
                      {fetchNotice || 'The request failed. Please try again.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setDocReloadTick((n) => n + 1)}
                      className={`${SECONDARY_BUTTON_CLASS} mt-3`}
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <div className="rounded-md border border-navy-700/80 bg-navy-950 p-5 text-sm">
                    <p className="inline-flex items-center gap-2 font-medium text-amber-400">
                      <Lock className="h-4 w-4" /> Content restricted (HTTP 403)
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-ink-300">
                      {fetchNotice || selectedSummary.content_notice}
                    </p>
                    <p className="mt-2 text-xs text-ink-400">
                      Matched keywords and raw contents are hidden on the server for unauthorized
                      callers. This access attempt was recorded in the audit log.
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'classify' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleClassify}
            className="space-y-4 rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-7"
          >
            <div>
              <label htmlFor="doc-name" className="block text-xs font-medium text-ink-300">
                Document name
              </label>
              <input
                id="doc-name"
                type="text"
                required
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="e.g. Q4 Vendor Renewal Notes"
                className={`${INPUT_CLASS} mt-1.5`}
              />
            </div>

            <div>
              <label htmlFor="doc-content" className="block text-xs font-medium text-ink-300">
                Document content (synthetic/sample text)
              </label>
              <textarea
                id="doc-content"
                rows={7}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Paste text to classify automatically across Public, Internal, Confidential, and Highly Confidential rules..."
                className={`${INPUT_CLASS} mt-1.5 resize-y`}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="doc-owner" className="block text-xs font-medium text-ink-300">
                  Owner (optional)
                </label>
                <input
                  id="doc-owner"
                  type="text"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  placeholder={activeUser?.display_name || 'Auto'}
                  className={`${INPUT_CLASS} mt-1.5`}
                />
              </div>
              <div>
                <label htmlFor="doc-department" className="block text-xs font-medium text-ink-300">
                  Department (optional)
                </label>
                <input
                  id="doc-department"
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. Human Resources"
                  className={`${INPUT_CLASS} mt-1.5`}
                />
              </div>
              <div>
                <label htmlFor="doc-system" className="block text-xs font-medium text-ink-300">
                  Source system
                </label>
                <input
                  id="doc-system"
                  type="text"
                  value={sourceSystem}
                  onChange={(e) => setSourceSystem(e.target.value)}
                  className={`${INPUT_CLASS} mt-1.5`}
                />
              </div>
              <div>
                <label htmlFor="doc-location" className="block text-xs font-medium text-ink-300">
                  Source location
                </label>
                <input
                  id="doc-location"
                  type="text"
                  value={sourceLocation}
                  onChange={(e) => setSourceLocation(e.target.value)}
                  className={`${INPUT_CLASS} mt-1.5`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-2">
              <span className="text-xs text-ink-400">
                Logged under active user:{' '}
                <strong className="text-ink-200">{activeUser?.username}</strong>
              </span>
              <button
                type="submit"
                disabled={classifying || !docName.trim() || !content.trim()}
                className={PRIMARY_BUTTON_CLASS}
              >
                {classifying ? 'Classifying...' : 'Classify and store'}
              </button>
            </div>

            {classifyError && (
              <p className="text-xs text-rose-400" role="alert">
                {classifyError}
              </p>
            )}
          </form>

          <aside className="rounded-lg border border-navy-800 bg-navy-900 p-6 lg:col-span-5">
            <h2 className="text-base font-semibold text-ink-100">Classification result</h2>
            {!classifyResult ? (
              <p className="mt-2 text-xs leading-relaxed text-ink-400">
                The engine checks word-boundary rules across all four sensitivity tiers and assigns
                the highest matching tier. Documents without specific keywords default to Internal.
              </p>
            ) : (
              <dl className="mt-4 divide-y divide-navy-800 text-sm">
                <div className="flex justify-between py-2.5">
                  <dt className="text-ink-400">Assigned ID</dt>
                  <dd className="font-mono text-ink-100 tabular-nums">#{classifyResult.id}</dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-ink-400">Classification</dt>
                  <dd className={`font-semibold ${classificationTextClass(classifyResult.classification)}`}>
                    {classifyResult.classification}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-ink-400">Allowed roles</dt>
                  <dd className="text-ink-200">{classifyResult.access_permissions.join(', ')}</dd>
                </div>
                <div className="py-2.5">
                  <dt className="text-ink-400">Matched keywords</dt>
                  <dd className="mt-1 font-mono text-xs text-ink-200">
                    {classifyResult.detected_keywords.length > 0
                      ? classifyResult.detected_keywords.join(', ')
                      : 'None'}
                  </dd>
                </div>
                <div className="py-2.5">
                  <dt className="text-ink-400">Reason</dt>
                  <dd className="mt-1 text-xs leading-relaxed text-ink-300">
                    {classifyResult.reason}
                  </dd>
                </div>
              </dl>
            )}
          </aside>
        </div>
      )}

      {subTab === 'lineage' && (
        <div className="space-y-6">
          <section className="rounded-lg border border-navy-800 bg-navy-900">
            <div className="border-b border-navy-800 px-6 py-4">
              <h2 className="text-base font-semibold text-ink-100">Document lineage</h2>
              <p className="mt-0.5 text-xs text-ink-400">
                Origin system, storage location, owner, and assigned tier for each document.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-navy-800 text-xs font-medium text-ink-400">
                    <th className="px-6 py-3 font-medium">Doc ID</th>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Department</th>
                    <th className="px-4 py-3 font-medium">Owner</th>
                    <th className="px-4 py-3 font-medium">Source system</th>
                    <th className="px-4 py-3 font-medium">Location</th>
                    <th className="px-4 py-3 font-medium">Classification</th>
                    <th className="px-6 py-3 text-right font-medium">Recorded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-800/80">
                  {loadingLineage ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-6 text-xs text-ink-400">
                        Loading lineage...
                      </td>
                    </tr>
                  ) : lineageError ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-6 text-xs text-rose-300">
                        <span>{lineageError}</span>
                        <button
                          type="button"
                          onClick={() => setLineageReloadTick((n) => n + 1)}
                          className={`${SECONDARY_BUTTON_CLASS} ml-3`}
                        >
                          Retry
                        </button>
                      </td>
                    </tr>
                  ) : (
                    lineage.map((rec) => (
                      <tr key={rec.document_id} className="hover:bg-navy-850/70">
                        <td className="px-6 py-2.5 font-mono text-xs text-ink-400 tabular-nums">
                          #{rec.document_id}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-ink-100">{rec.document_name}</td>
                        <td className="px-4 py-2.5 text-ink-300">{rec.department || '—'}</td>
                        <td className="px-4 py-2.5 text-ink-300">{rec.owner}</td>
                        <td className="px-4 py-2.5 text-ink-300">{rec.source_system}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-ink-400">
                          {rec.source_location}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-xs font-medium ${classificationTextClass(rec.classification)}`}
                        >
                          {rec.classification}
                        </td>
                        <td className="px-6 py-2.5 text-right font-mono text-xs text-ink-400 tabular-nums">
                          {formatDateTime(rec.created_at)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg border border-navy-800 bg-navy-900">
            <div className="border-b border-navy-800 px-6 py-4">
              <h2 className="text-base font-semibold text-ink-100">Answer traces</h2>
              <p className="mt-0.5 text-xs text-ink-400">
                Scrubbed provenance previews created whenever Nexora Assistant returns an authorized
                answer.
              </p>
            </div>
            {traces.length === 0 ? (
              <p className="px-6 py-8 text-center text-xs text-ink-400">
                No answer traces recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-navy-800 text-xs font-medium text-ink-400">
                      <th className="px-6 py-3 font-medium">Trace</th>
                      <th className="px-4 py-3 font-medium">User</th>
                      <th className="px-4 py-3 font-medium">Document</th>
                      <th className="px-4 py-3 font-medium">Preview</th>
                      <th className="px-6 py-3 text-right font-medium">Sanitized</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-800/80">
                    {traces.map((tr) => (
                      <tr key={tr.trace_id} className="hover:bg-navy-850/70">
                        <td className="px-6 py-2.5 font-mono text-xs text-ink-400 tabular-nums">
                          #{tr.trace_id}
                        </td>
                        <td className="px-4 py-2.5 text-ink-200">{tr.username}</td>
                        <td className="px-4 py-2.5 text-ink-300">
                          {tr.document_name}{' '}
                          <span className={`text-xs ${decisionTextClass(tr.decision)}`}>
                            · {tr.decision}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 max-w-md truncate text-xs text-ink-300">
                          {tr.answer_preview}
                        </td>
                        <td className="px-6 py-2.5 text-right text-xs text-ink-300">
                          {tr.was_sanitized ? 'Yes' : 'No'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
