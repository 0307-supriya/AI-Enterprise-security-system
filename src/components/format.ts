import type {
  ApprovalStatus,
  Classification,
  PipelineStepStatus,
  PolicyDecision,
  RiskLevel,
} from '../types';

export function classificationTextClass(classification: Classification | string | null): string {
  switch (classification) {
    case 'Public':
      return 'text-sky-400';
    case 'Internal':
      return 'text-ink-300';
    case 'Confidential':
      return 'text-amber-400';
    case 'Highly Confidential':
      return 'text-rose-400';
    default:
      return 'text-ink-400';
  }
}

export function classificationBarClass(classification: Classification | string): string {
  switch (classification) {
    case 'Public':
      return 'bg-sky-500';
    case 'Internal':
      return 'bg-slate-400';
    case 'Confidential':
      return 'bg-amber-500';
    case 'Highly Confidential':
      return 'bg-rose-500';
    default:
      return 'bg-navy-600';
  }
}

export function riskTextClass(level: RiskLevel | 'None' | string | undefined): string {
  switch (level) {
    case 'High':
      return 'text-rose-400';
    case 'Medium':
      return 'text-amber-400';
    case 'Low':
      return 'text-emerald-400';
    default:
      return 'text-ink-400';
  }
}

export function decisionTextClass(decision: PolicyDecision | string | undefined): string {
  switch (decision) {
    case 'Allowed':
    case 'Success':
    case 'Approved':
      return 'text-emerald-400';
    case 'Human Review':
    case 'Pending':
    case 'Sanitized':
      return 'text-amber-400';
    case 'Denied':
    case 'Rejected':
    case 'Error':
      return 'text-rose-400';
    case 'Unavailable':
      return 'text-ink-400';
    default:
      return 'text-ink-300';
  }
}

export function approvalStatusTextClass(status: ApprovalStatus): string {
  if (status === 'Approved') return 'text-emerald-400';
  if (status === 'Rejected') return 'text-rose-400';
  return 'text-amber-400';
}

export function stepStatusMeta(status: PipelineStepStatus): { label: string; className: string } {
  switch (status) {
    case 'passed':
      return { label: 'Passed', className: 'text-emerald-400' };
    case 'blocked':
      return { label: 'Blocked', className: 'text-rose-400' };
    case 'review':
      return { label: 'Review', className: 'text-amber-400' };
    case 'warning':
      return { label: 'Flagged', className: 'text-amber-400' };
    case 'unavailable':
      return { label: 'Unavailable', className: 'text-ink-400' };
    case 'error':
      return { label: 'Error', className: 'text-rose-400' };
    case 'skipped':
    default:
      return { label: 'Skipped', className: 'text-ink-500' };
  }
}

export function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const INPUT_CLASS =
  'w-full rounded-md border border-navy-700 bg-navy-950 px-3 py-2 text-sm text-ink-100 placeholder:text-ink-500 focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40';

export const SELECT_CLASS =
  'rounded-md border border-navy-700 bg-navy-950 px-3 py-2 text-sm text-ink-100 focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40';

export const PRIMARY_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';

export const SECONDARY_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-md border border-navy-700 bg-navy-900 px-4 py-2 text-sm font-medium text-ink-100 transition-colors duration-150 hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';
