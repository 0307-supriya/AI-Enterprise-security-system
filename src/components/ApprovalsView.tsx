import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { ApprovalRecord, DocumentAction, DocumentView, SimulatedUser } from '../types';
import {
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SELECT_CLASS,
  approvalStatusTextClass,
  classificationTextClass,
  formatDateTime,
  riskTextClass,
} from './format';

const STATUS_FILTERS = ['all', 'Pending', 'Approved', 'Rejected'] as const;

interface ApprovalsViewProps {
  activeUser: SimulatedUser | null;
  documents: DocumentView[];
  onDataChanged: () => void;
}

export function ApprovalsView({ activeUser, documents, onDataChanged }: ApprovalsViewProps) {
  const [filter, setFilter] = useState<(typeof STATUS_FILTERS)[number]>('all');
  const [items, setItems] = useState<ApprovalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [remarksById, setRemarksById] = useState<Record<number, string>>({});
  const [reviewError, setReviewError] = useState<Record<number, string>>({});
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  // Submit new request form
  const [docId, setDocId] = useState<number>(documents[3]?.id ?? documents[0]?.id ?? 1);
  const [action, setAction] = useState<DocumentAction>('Read');
  const [requestText, setRequestText] = useState('');
  const [requestException, setRequestException] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    const res = await api.approvals(filter === 'all' ? undefined : filter);
    setLoading(false);
    if (res.ok) setItems(res.data.approval_requests);
  }, [filter]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeUser || !requestText.trim()) return;
    setSubmitting(true);
    setSubmitMessage(null);
    const res = await api.submitApproval({
      username: activeUser.username,
      document_id: docId,
      request_text: requestText.trim(),
      action,
      request_exception: requestException,
    });
    setSubmitting(false);
    if (res.ok) {
      setSubmitMessage({
        ok: true,
        text: `Request #${res.data.approval_id} submitted (${res.data.request_type}).`,
      });
      setRequestText('');
      await loadApprovals();
      onDataChanged();
    } else {
      setSubmitMessage({
        ok: false,
        text: res.errorMessage || 'Could not submit request.',
      });
    }
  }

  async function handleReview(approvalId: number, decision: 'Approved' | 'Rejected') {
    if (!activeUser) return;
    setReviewingId(approvalId);
    setReviewError((prev) => ({ ...prev, [approvalId]: '' }));
    const res = await api.reviewApproval({
      approval_id: approvalId,
      reviewer: activeUser.username,
      decision,
      remarks: remarksById[approvalId] || '',
    });
    setReviewingId(null);
    if (res.ok) {
      await loadApprovals();
      onDataChanged();
    } else {
      setReviewError((prev) => ({
        ...prev,
        [approvalId]: res.errorMessage || 'Review rejected by server.',
      }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-navy-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink-100">Human approvals</h1>
          <p className="mt-1 text-sm text-ink-300">
            Peer review queue for high-risk and exceptional access requests. Self-approval is
            blocked on the server, and reviewers must hold clearance for the target tier.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-navy-800 bg-navy-900 p-1">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === status ? 'bg-blue-600 text-white' : 'text-ink-300 hover:text-ink-100'
              }`}
            >
              {status === 'all' ? 'All' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Submit new request */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-lg border border-navy-800 bg-navy-900 p-5"
      >
        <h2 className="text-sm font-semibold text-ink-100">
          Submit approval request as {activeUser?.username}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label htmlFor="appr-doc" className="block text-xs font-medium text-ink-300">
              Document
            </label>
            <select
              id="appr-doc"
              value={docId}
              onChange={(e) => setDocId(Number(e.target.value))}
              className={`${SELECT_CLASS} mt-1.5 w-full`}
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  #{d.id} {d.document_name} ({d.classification})
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="appr-action" className="block text-xs font-medium text-ink-300">
              Action
            </label>
            <select
              id="appr-action"
              value={action}
              onChange={(e) => setAction(e.target.value as DocumentAction)}
              className={`${SELECT_CLASS} mt-1.5 w-full`}
            >
              <option value="Read">Read</option>
              <option value="Edit">Edit</option>
              <option value="Delete">Delete</option>
            </select>
          </div>
          <div className="sm:col-span-6">
            <label htmlFor="appr-reason" className="block text-xs font-medium text-ink-300">
              Request text / justification
            </label>
            <input
              id="appr-reason"
              type="text"
              required
              value={requestText}
              onChange={(e) => setRequestText(e.target.value)}
              placeholder="e.g. Review Q4 payroll totals for audit reconciliation"
              className={`${INPUT_CLASS} mt-1.5`}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-ink-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requestException}
              onChange={(e) => setRequestException(e.target.checked)}
              className="h-4 w-4 rounded border-navy-700 bg-navy-950 text-blue-600 focus:ring-blue-500"
            />
            Request exceptional access (when current role lacks base clearance)
          </label>
          <button type="submit" disabled={submitting || !requestText.trim()} className={PRIMARY_BUTTON_CLASS}>
            {submitting ? 'Submitting...' : 'Submit request'}
          </button>
        </div>
        {submitMessage && (
          <p className={`text-xs ${submitMessage.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
            {submitMessage.text}
          </p>
        )}
      </form>

      {/* Queue list */}
      <section className="rounded-lg border border-navy-800 bg-navy-900">
        {loading ? (
          <p className="px-6 py-8 text-xs text-ink-400">Loading approval queue...</p>
        ) : items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-ink-300">No approval requests in this view.</p>
            <p className="mt-1 text-xs text-ink-400">
              Trigger a Human Review in Nexora Assistant (for example, ask about payroll as admin)
              or submit one above.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-navy-800">
            {items.map((item) => {
              const isSelf = activeUser?.username.toLowerCase() === item.username.toLowerCase();
              const isBusy = reviewingId === item.approval_id;
              return (
                <article key={item.approval_id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-ink-200 tabular-nums">
                        #{item.approval_id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-ink-200">
                        {item.username} ({item.requester_role})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.request_type}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.action} on {item.document_name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={classificationTextClass(item.document_classification)}>
                        {item.document_classification}
                      </span>
                    </div>
                    <span className={`font-semibold ${approvalStatusTextClass(item.approval_status)}`}>
                      {item.approval_status}
                    </span>
                  </div>

                  <p className="text-sm text-ink-100">{item.request_text}</p>

                  <p className="text-xs text-ink-400 tabular-nums">
                    Risk: <span className={riskTextClass(item.risk_level)}>{item.risk_level}</span> ·
                    Intent: <span className={riskTextClass(item.intent_level)}>{item.intent_level}</span>{' '}
                    · Submitted {formatDateTime(item.created_at)}
                    {item.reviewer &&
                      ` · Reviewed by ${item.reviewer} (${item.reviewer_role}) on ${formatDateTime(item.reviewed_at)}`}
                  </p>

                  {item.remarks && item.approval_status !== 'Pending' && (
                    <p className="text-xs text-ink-300">Remarks: {item.remarks}</p>
                  )}

                  {item.approval_status === 'Pending' && (
                    <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={remarksById[item.approval_id] || ''}
                        onChange={(e) =>
                          setRemarksById((prev) => ({ ...prev, [item.approval_id]: e.target.value }))
                        }
                        placeholder="Reviewer remarks (optional)"
                        className={`${INPUT_CLASS} sm:max-w-sm`}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReview(item.approval_id, 'Approved')}
                          className={PRIMARY_BUTTON_CLASS}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReview(item.approval_id, 'Rejected')}
                          className={SECONDARY_BUTTON_CLASS}
                        >
                          Reject
                        </button>
                      </div>
                      {isSelf && (
                        <span className="text-xs text-amber-400">
                          Switch to another reviewer (e.g. diana) to review your own request.
                        </span>
                      )}
                    </div>
                  )}

                  {reviewError[item.approval_id] && (
                    <p className="text-xs text-rose-400" role="alert">
                      {reviewError[item.approval_id]}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
