import type {
  AnswerTrace,
  ApprovalRecord,
  AuditLogEntry,
  DocumentView,
  HealthResponse,
  HindsightDispatchLog,
  HindsightMemoryItem,
  HindsightRecallOutcome,
  HindsightReflectOutcome,
  HindsightRetainOutcome,
  HindsightStatus,
  IntentResult,
  LineageRecord,
  OrganisationChatResponse,
  PermissionResult,
  PolicyResult,
  RiskResult,
  SanitizationResult,
  ScenarioDefinition,
  ScenarioRunResult,
  SimulatedUser,
  TrustScoreResult,
} from '../types';

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === '0.0.0.0';
}

function resolveApiBase(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!configured) return '/api';
  if (typeof window !== 'undefined') {
    try {
      const parsed = new URL(configured, window.location.origin);
      const isPageLocal = isLoopbackHost(window.location.hostname);
      const isTargetLocal = isLoopbackHost(parsed.hostname);
      // A loopback API URL (e.g. http://127.0.0.1:8000) is unreachable from a hosted
      // preview/production origin, and http:// APIs are blocked on https:// pages.
      if ((!isPageLocal && isTargetLocal) || (window.location.protocol === 'https:' && parsed.protocol === 'http:')) {
        return '/api';
      }
    } catch {
      return '/api';
    }
  }
  return configured;
}

let activeApiBase = resolveApiBase();
export const API_BASE = activeApiBase;

export interface RawApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  statusText: string;
  durationMs: number;
  headers: Record<string, string>;
  data: T;
  errorMessage: string | null;
}

export function extractErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === 'string' && obj.error) return obj.error;
    if (typeof obj.detail === 'string' && obj.detail) return obj.detail;
    if (Array.isArray(obj.detail) && obj.detail.length > 0) {
      const first = obj.detail[0] as Record<string, unknown>;
      if (typeof first?.msg === 'string') return first.msg;
    }
    if (typeof obj.message === 'string' && obj.message) return obj.message;
  }
  return fallback;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function rawRequest<T = unknown>(
  method: 'GET' | 'POST',
  path: string,
  options?: {
    body?: unknown;
    username?: string;
    headers?: Record<string, string>;
  }
): Promise<RawApiResponse<T>> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options?.username ? { 'X-Nexora-User': options.username } : {}),
    ...(options?.headers || {}),
  };
  const body = options?.body !== undefined ? JSON.stringify(options.body) : undefined;
  const init: RequestInit = {
    method,
    headers,
    body,
    cache: 'no-store',
    credentials: 'same-origin',
  };

  const started = performance.now();
  let response: Response;
  let usedBase = activeApiBase;

  try {
    response = await fetch(`${usedBase}${normalizedPath}`, init);
  } catch (firstErr) {
    // If a configured external/loopback API base cannot be reached, fall back to the
    // built-in same-origin /api server. Otherwise retry once for brief restarts.
    try {
      if (usedBase !== '/api') {
        usedBase = '/api';
        response = await fetch(`/api${normalizedPath}`, init);
        activeApiBase = '/api';
      } else {
        await delay(400);
        response = await fetch(`/api${normalizedPath}`, init);
      }
    } catch {
      const durationMs = Math.round(performance.now() - started);
      const rawMessage = firstErr instanceof Error ? firstErr.message : 'Network error';
      const message = `Unable to reach the SecureAI backend (${rawMessage}). Reload the page and try again.`;
      return {
        ok: false,
        status: 0,
        statusText: 'Network Error',
        durationMs,
        headers: {},
        data: { error: message } as T,
        errorMessage: message,
      };
    }
  }

  const durationMs = Math.round(performance.now() - started);
  const responseHeaders: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    responseHeaders[key] = value;
  });

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const text = await response.text();
  let parsed: unknown = null;
  let isJson = false;
  if (text) {
    try {
      parsed = JSON.parse(text);
      isJson = true;
    } catch {
      parsed = { raw: text };
    }
  }

  // Guard against HTML proxy redirects (e.g. expired preview auth session or warmup page).
  if (response.ok && text && !isJson && contentType.includes('text/html')) {
    const message =
      response.redirected || response.url.includes('__cookie_check')
        ? 'Your preview session needs a refresh. Please reload the page.'
        : 'Received an unexpected HTML response from the backend. Please reload the page.';
    return {
      ok: false,
      status: response.status,
      statusText: 'Unexpected HTML Response',
      durationMs,
      headers: responseHeaders,
      data: { error: message } as T,
      errorMessage: message,
    };
  }

  const errorMessage = response.ok
    ? null
    : extractErrorMessage(parsed, `Request failed with HTTP ${response.status}`);

  return {
    ok: response.ok,
    status: response.status,
    statusText: response.statusText || String(response.status),
    durationMs,
    headers: responseHeaders,
    data: parsed as T,
    errorMessage,
  };
}

export const api = {
  health: () => rawRequest<HealthResponse>('GET', '/health'),
  users: () => rawRequest<{ users: SimulatedUser[] }>('GET', '/users'),
  documents: (username: string) =>
    rawRequest<{
      total_documents: number;
      viewer: string | null;
      viewer_role: string | null;
      documents: DocumentView[];
    }>('GET', `/documents?username=${encodeURIComponent(username)}`, { username }),
  documentById: (id: number, username: string) =>
    rawRequest<DocumentView>('GET', `/documents/${id}?username=${encodeURIComponent(username)}`, {
      username,
    }),
  classify: (
    payload: {
      document_name: string;
      content: string;
      owner?: string;
      department?: string;
      source_system?: string;
      source_location?: string;
      username: string;
    },
    username: string
  ) => rawRequest<DocumentView>('POST', '/classify', { body: payload, username }),
  statistics: () =>
    rawRequest<{
      total_documents: number;
      classification_statistics: Record<string, number>;
      audit_summary: { total_logs: number; allowed: number; denied: number; human_review: number };
      approvals_summary: { total: number; pending: number; approved: number; rejected: number };
    }>('GET', '/statistics'),
  lineage: () => rawRequest<{ total_records: number; lineage: LineageRecord[] }>('GET', '/lineage'),
  lineageById: (id: number) => rawRequest<LineageRecord>('GET', `/lineage/${id}`),
  answerTraces: () =>
    rawRequest<{ total_traces: number; traces: AnswerTrace[] }>('GET', '/answer-traces'),
  traceAnswer: (
    payload: { document_id: number; answer: string; username: string; was_sanitized?: boolean },
    username: string
  ) => rawRequest<AnswerTrace>('POST', '/trace-answer', { body: payload, username }),
  checkPermission: (payload: { username: string; document_id: number; action: string }) =>
    rawRequest<PermissionResult>('POST', '/check-permission', { body: payload }),
  analyzeIntent: (payload: { request_text: string }, username: string) =>
    rawRequest<IntentResult>('POST', '/analyze-intent', { body: payload, username }),
  detectRisk: (
    payload: {
      request_text: string;
      document_id?: number | null;
      username?: string;
      include_hindsight?: boolean;
    },
    username: string
  ) => rawRequest<RiskResult & { hindsight_recall?: HindsightRecallOutcome }>('POST', '/detect-risk', { body: payload, username }),
  policyDecision: (payload: {
    username: string;
    request_text: string;
    document_id: number;
    action: string;
    include_hindsight?: boolean;
  }) => rawRequest<PolicyResult>('POST', '/policy-decision', { body: payload }),
  sanitizeResponse: (payload: {
    username: string;
    document_id: number;
    response_text: string;
  }) => rawRequest<SanitizationResult>('POST', '/sanitize-response', { body: payload }),
  submitApproval: (payload: {
    username: string;
    document_id: number;
    request_text: string;
    action: string;
    request_exception?: boolean;
  }) => rawRequest<ApprovalRecord>('POST', '/submit-approval', { body: payload }),
  approvals: (status?: string) =>
    rawRequest<{ total_requests: number; approval_requests: ApprovalRecord[] }>(
      'GET',
      status && status !== 'all' ? `/approval-requests?status=${encodeURIComponent(status)}` : '/approval-requests'
    ),
  reviewApproval: (payload: {
    approval_id: number;
    reviewer: string;
    decision: 'Approved' | 'Rejected';
    remarks: string;
  }) => rawRequest<ApprovalRecord>('POST', '/review-approval', { body: payload }),
  auditLogs: (params?: { username?: string; result?: string; search?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.username && params.username !== 'all') qs.set('username', params.username);
    if (params?.result && params.result !== 'all') qs.set('result', params.result);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return rawRequest<{ total_logs: number; audit_logs: AuditLogEntry[] }>('GET', `/audit-logs${suffix}`);
  },
  trustScore: (payload: {
    username: string;
    request_text: string;
    document_id: number;
    action: string;
    include_hindsight?: boolean;
  }) => rawRequest<TrustScoreResult>('POST', '/trust-score', { body: payload }),
  organisationChat: (payload: { username: string; document_id: number; question: string }) =>
    rawRequest<OrganisationChatResponse>('POST', '/organisation-chat', {
      body: payload,
      username: payload.username,
    }),
  hindsightStatus: () => rawRequest<HindsightStatus>('GET', '/hindsight/status'),
  hindsightDispatchLogs: () =>
    rawRequest<{ total: number; logs: HindsightDispatchLog[] }>('GET', '/hindsight/dispatch-logs'),
  hindsightMemories: (limit = 30) =>
    rawRequest<{
      available: boolean;
      bank_id: string;
      total: number;
      items: HindsightMemoryItem[];
      error: string | null;
    }>('GET', `/hindsight/memories?limit=${limit}`),
  hindsightRetain: (
    payload: {
      content: string;
      context?: string;
      username?: string;
      document_id?: number;
      tags?: string[];
    },
    username: string
  ) => rawRequest<HindsightRetainOutcome>('POST', '/hindsight/retain', { body: payload, username }),
  hindsightRecall: (
    payload: { query: string; budget?: 'low' | 'mid' | 'high'; limit?: number; username?: string },
    username: string
  ) => rawRequest<HindsightRecallOutcome>('POST', '/hindsight/recall', { body: payload, username }),
  hindsightReflect: (
    payload: {
      query: string;
      context?: string;
      budget?: 'low' | 'mid' | 'high';
      username?: string;
    },
    username: string
  ) => rawRequest<HindsightReflectOutcome>('POST', '/hindsight/reflect', { body: payload, username }),
  scenarios: () => rawRequest<{ scenarios: ScenarioDefinition[] }>('GET', '/scenarios'),
  runScenario: (scenarioId: string, username?: string) =>
    rawRequest<ScenarioRunResult>('POST', `/scenarios/${encodeURIComponent(scenarioId)}/run`, {
      body: username ? { username } : {},
    }),
};
