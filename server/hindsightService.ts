import { HindsightClient, HindsightError } from '@vectorize-io/hindsight-client';
import type {
  HindsightDispatchLog,
  HindsightMemoryItem,
  HindsightRecallOutcome,
  HindsightReflectOutcome,
  HindsightRetainOutcome,
  HindsightStatus,
} from '../src/types.ts';

const DEFAULT_BANK_ID = 'secureai-nexora-security';
const STATUS_TIMEOUT_MS = 5000;
const OP_TIMEOUT_MS = 18000;
const SDK_LABEL = '@vectorize-io/hindsight-client';
const HTTPS_REQUIRED_HOSTS = new Set(['api.hindsight.ai', 'api.hindsight.vectorize.io']);

const dispatchLogs: HindsightDispatchLog[] = [];
let nextDispatchId = 1;
let bankInitializedForUrl: string | null = null;

function getConfig(): {
  baseUrl: string | null;
  apiKey: string | undefined;
  bankId: string;
  endpointHost: string | null;
  configError: string | null;
} {
  const rawUrl = (process.env.HINDSIGHT_API_URL || '').trim().replace(/\/+$/, '');
  const rawKey = (process.env.HINDSIGHT_API_KEY || '').trim().replace(/^Bearer\s+/i, '').trim();
  const apiKey = rawKey || undefined;
  const bankId = (process.env.HINDSIGHT_BANK_ID || DEFAULT_BANK_ID).trim() || DEFAULT_BANK_ID;

  if (!rawUrl) {
    return {
      baseUrl: null,
      apiKey,
      bankId,
      endpointHost: null,
      configError: 'HINDSIGHT_API_URL is not configured in server environment variables.',
    };
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        baseUrl: null,
        apiKey,
        bankId,
        endpointHost: null,
        configError: 'HINDSIGHT_API_URL must start with http:// or https://.',
      };
    }
    if (parsed.protocol === 'http:' && HTTPS_REQUIRED_HOSTS.has(parsed.hostname.toLowerCase())) {
      parsed.protocol = 'https:';
      if (parsed.port === '80') {
        parsed.port = '';
      }
    }
    const normalizedUrl = parsed.toString().replace(/\/+$/, '');
    return {
      baseUrl: normalizedUrl,
      apiKey,
      bankId,
      endpointHost: parsed.host,
      configError: null,
    };
  } catch {
    return {
      baseUrl: null,
      apiKey,
      bankId,
      endpointHost: null,
      configError: 'HINDSIGHT_API_URL is not a valid URL.',
    };
  }
}

function createClient(baseUrl: string, apiKey?: string): HindsightClient {
  return new HindsightClient({
    baseUrl,
    apiKey,
    userAgent: 'secureai-nexora/1.0.0',
    maxAttempts: 1,
  });
}

function formatError(err: unknown): string {
  if (err instanceof HindsightError) {
    const code = err.statusCode ? ` (HTTP ${err.statusCode})` : '';
    if (err.statusCode === 401 || err.statusCode === 403) {
      return `${err.message}${code}. Check that HINDSIGHT_API_KEY is a valid Hindsight API key and HINDSIGHT_API_URL uses https://.`;
    }
    return `${err.message}${code}`;
  }
  if (err instanceof Error) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') {
      return 'Request to Hindsight timed out.';
    }
    const cause = (err as Error & { cause?: { code?: string } }).cause;
    if (cause?.code) {
      return `${err.message} (${cause.code})`;
    }
    return err.message;
  }
  return 'Unknown error communicating with Hindsight.';
}

function recordDispatch(entry: Omit<HindsightDispatchLog, 'id' | 'timestamp'>): void {
  dispatchLogs.unshift({
    id: nextDispatchId++,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (dispatchLogs.length > 200) {
    dispatchLogs.length = 200;
  }
}

/**
 * Strips credential patterns, account identifiers, and salary amounts before
 * sending any summary string to Hindsight.
 */
export function scrubForMemory(text: string): { cleaned: string; redacted: boolean } {
  let cleaned = text;
  let redacted = false;
  const patterns: Array<[RegExp, string]> = [
    [/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]'],
    [/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_API_KEY]'],
    [/hsk?_[0-9A-Za-z\-_]{10,}/g, '[REDACTED_API_KEY]'],
    [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]'],
    [/(password|passcode|secret|token)\s*[:=]\s*\S+/gi, '$1=[REDACTED]'],
    [/PAYROLL-DEMO-PASS-\S+/gi, '[REDACTED_CREDENTIAL]'],
    [/ACCT-[A-Z0-9-]+/gi, '[REDACTED_ACCOUNT]'],
    [/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_ID]'],
    [/\$\s?\d{1,3}(?:,\d{3})+(?:\.\d{2})?/g, '[REDACTED_AMOUNT]'],
  ];

  for (const [regex, replacement] of patterns) {
    const next = cleaned.replace(regex, replacement);
    if (next !== cleaned) {
      redacted = true;
      cleaned = next;
    }
  }

  return { cleaned: cleaned.slice(0, 1200), redacted };
}

function withTimeout(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer),
  };
}

async function ensureBank(client: HindsightClient, baseUrl: string, bankId: string): Promise<void> {
  const key = `${baseUrl}::${bankId}`;
  if (bankInitializedForUrl === key) {
    return;
  }
  const { signal, clear } = withTimeout(STATUS_TIMEOUT_MS);
  try {
    await client.createBank(bankId, {
      name: 'SecureAI — Nexora Technologies Security Memory',
      reflectMission:
        'Track security incidents, access denials, policy decisions, and approval outcomes for Nexora Technologies without storing confidential document contents. Identify recurring suspicious access patterns to inform contextual risk analysis while respecting that mandatory RBAC rules always govern access.',
      signal,
    });
    bankInitializedForUrl = key;
  } catch (err) {
    if (err instanceof HindsightError && err.statusCode === 401) {
      throw err;
    }
    // Bank may already exist or backend may restrict createBank; let the primary call report any real failure.
  } finally {
    clear();
  }
}

export async function getHindsightStatus(): Promise<HindsightStatus> {
  const cfg = getConfig();
  const checked_at = new Date().toISOString();

  if (!cfg.baseUrl) {
    return {
      configured: false,
      connected: false,
      status: 'unconfigured',
      bank_id: cfg.bankId,
      endpoint_host: null,
      sdk: SDK_LABEL,
      api_version: null,
      checked_at,
      error: cfg.configError,
    };
  }

  const client = createClient(cfg.baseUrl, cfg.apiKey);
  const { signal, clear } = withTimeout(STATUS_TIMEOUT_MS);
  let apiVersion: string | null = null;
  try {
    const version = await client.getVersion({ signal });
    apiVersion = version.api_version || null;

    // /version is public on Hindsight Cloud; perform a lightweight authenticated read
    // so missing or invalid API keys are reported accurately instead of "connected".
    const { signal: authSignal, clear: clearAuth } = withTimeout(STATUS_TIMEOUT_MS);
    try {
      await client.listMemories(cfg.bankId, { limit: 1, offset: 0, signal: authSignal });
    } catch (authErr) {
      const isMissingBank = authErr instanceof HindsightError && authErr.statusCode === 404;
      if (!isMissingBank) {
        throw authErr;
      }
    } finally {
      clearAuth();
    }

    const status: HindsightStatus = {
      configured: true,
      connected: true,
      status: 'connected',
      bank_id: cfg.bankId,
      endpoint_host: cfg.endpointHost,
      sdk: SDK_LABEL,
      api_version: apiVersion,
      checked_at,
      error: null,
    };
    recordDispatch({
      operation: 'status',
      status: 'connected',
      succeeded: true,
      bank_id: cfg.bankId,
      summary: `Verified Hindsight at ${cfg.endpointHost} (API ${apiVersion || 'unknown'}).`,
      error: null,
    });
    return status;
  } catch (err) {
    const message = formatError(err);
    recordDispatch({
      operation: 'status',
      status: 'unavailable',
      succeeded: false,
      bank_id: cfg.bankId,
      summary: `Hindsight check failed at ${cfg.endpointHost}.`,
      error: message,
    });
    return {
      configured: true,
      connected: false,
      status: 'unavailable',
      bank_id: cfg.bankId,
      endpoint_host: cfg.endpointHost,
      sdk: SDK_LABEL,
      api_version: apiVersion,
      checked_at,
      error: message,
    };
  } finally {
    clear();
  }
}

export async function retainMemory(params: {
  content: string;
  context?: string;
  metadata?: Record<string, string>;
  tags?: string[];
}): Promise<HindsightRetainOutcome> {
  const cfg = getConfig();
  const timestamp = new Date().toISOString();
  const { cleaned, redacted } = scrubForMemory(params.content);

  if (!cfg.baseUrl) {
    const outcome: HindsightRetainOutcome = {
      available: false,
      succeeded: false,
      status: 'unconfigured',
      bank_id: cfg.bankId,
      items_count: 0,
      operation_id: null,
      summary_stored: null,
      redacted_before_store: redacted,
      error: cfg.configError,
      timestamp,
    };
    recordDispatch({
      operation: 'retain',
      status: 'unconfigured',
      succeeded: false,
      bank_id: cfg.bankId,
      summary: `Retain skipped — Hindsight not configured. (${cleaned.slice(0, 120)})`,
      error: cfg.configError,
    });
    return outcome;
  }

  const client = createClient(cfg.baseUrl, cfg.apiKey);
  const { signal, clear } = withTimeout(OP_TIMEOUT_MS);
  try {
    await ensureBank(client, cfg.baseUrl, cfg.bankId);
    const res = await client.retain(cfg.bankId, cleaned, {
      timestamp,
      context: params.context || 'secureai-security-event',
      metadata: params.metadata,
      tags: params.tags,
      signal,
    });
    const succeeded = Boolean(res.success);
    const outcome: HindsightRetainOutcome = {
      available: true,
      succeeded,
      status: succeeded ? 'retained' : 'error',
      bank_id: res.bank_id || cfg.bankId,
      items_count: res.items_count ?? 1,
      operation_id: res.operation_id ?? null,
      summary_stored: cleaned,
      redacted_before_store: redacted,
      error: succeeded ? null : 'Hindsight reported retain did not succeed.',
      timestamp,
    };
    recordDispatch({
      operation: 'retain',
      status: outcome.status,
      succeeded,
      bank_id: outcome.bank_id,
      summary: cleaned.slice(0, 180),
      error: outcome.error,
    });
    return outcome;
  } catch (err) {
    const message = formatError(err);
    const outcome: HindsightRetainOutcome = {
      available: false,
      succeeded: false,
      status: 'unavailable',
      bank_id: cfg.bankId,
      items_count: 0,
      operation_id: null,
      summary_stored: null,
      redacted_before_store: redacted,
      error: message,
      timestamp,
    };
    recordDispatch({
      operation: 'retain',
      status: 'unavailable',
      succeeded: false,
      bank_id: cfg.bankId,
      summary: `Retain failed: ${cleaned.slice(0, 140)}`,
      error: message,
    });
    return outcome;
  } finally {
    clear();
  }
}

export async function recallMemories(params: {
  query: string;
  budget?: 'low' | 'mid' | 'high';
  maxTokens?: number;
  tags?: string[];
  limit?: number;
}): Promise<HindsightRecallOutcome> {
  const cfg = getConfig();
  const timestamp = new Date().toISOString();

  if (!cfg.baseUrl) {
    const outcome: HindsightRecallOutcome = {
      available: false,
      succeeded: false,
      status: 'unconfigured',
      bank_id: cfg.bankId,
      query: params.query,
      count: 0,
      results: [],
      error: cfg.configError,
      timestamp,
    };
    recordDispatch({
      operation: 'recall',
      status: 'unconfigured',
      succeeded: false,
      bank_id: cfg.bankId,
      summary: `Recall skipped — Hindsight not configured. Query: "${params.query.slice(0, 100)}"`,
      error: cfg.configError,
    });
    return outcome;
  }

  const client = createClient(cfg.baseUrl, cfg.apiKey);
  const { signal, clear } = withTimeout(OP_TIMEOUT_MS);
  try {
    await ensureBank(client, cfg.baseUrl, cfg.bankId);
    const res = await client.recall(cfg.bankId, params.query, {
      budget: params.budget || 'mid',
      maxTokens: params.maxTokens || 2048,
      tags: params.tags,
      signal,
    });
    const sliceLimit = params.limit && params.limit > 0 ? Math.min(params.limit, 50) : 20;
    const mapped: HindsightMemoryItem[] = (res.results || []).slice(0, sliceLimit).map((item) => ({
      id: item.id,
      text: item.text,
      type: item.type || 'memory',
      context: item.context ?? null,
      timestamp: item.occurred_start || item.mentioned_at || null,
      tags: item.tags || [],
      metadata: item.metadata || {},
    }));
    const outcome: HindsightRecallOutcome = {
      available: true,
      succeeded: true,
      status: 'recalled',
      bank_id: cfg.bankId,
      query: params.query,
      count: mapped.length,
      results: mapped,
      error: null,
      timestamp,
    };
    recordDispatch({
      operation: 'recall',
      status: 'recalled',
      succeeded: true,
      bank_id: cfg.bankId,
      summary: `Recalled ${mapped.length} memory item(s) for "${params.query.slice(0, 100)}".`,
      error: null,
    });
    return outcome;
  } catch (err) {
    const message = formatError(err);
    const outcome: HindsightRecallOutcome = {
      available: false,
      succeeded: false,
      status: 'unavailable',
      bank_id: cfg.bankId,
      query: params.query,
      count: 0,
      results: [],
      error: message,
      timestamp,
    };
    recordDispatch({
      operation: 'recall',
      status: 'unavailable',
      succeeded: false,
      bank_id: cfg.bankId,
      summary: `Recall failed for "${params.query.slice(0, 100)}".`,
      error: message,
    });
    return outcome;
  } finally {
    clear();
  }
}

export async function reflectMemories(params: {
  query: string;
  context?: string;
  budget?: 'low' | 'mid' | 'high';
  tags?: string[];
}): Promise<HindsightReflectOutcome> {
  const cfg = getConfig();
  const timestamp = new Date().toISOString();

  if (!cfg.baseUrl) {
    const outcome: HindsightReflectOutcome = {
      available: false,
      succeeded: false,
      status: 'unconfigured',
      bank_id: cfg.bankId,
      query: params.query,
      text: null,
      based_on_memories: [],
      error: cfg.configError,
      timestamp,
    };
    recordDispatch({
      operation: 'reflect',
      status: 'unconfigured',
      succeeded: false,
      bank_id: cfg.bankId,
      summary: `Reflect skipped — Hindsight not configured. Query: "${params.query.slice(0, 100)}"`,
      error: cfg.configError,
    });
    return outcome;
  }

  const client = createClient(cfg.baseUrl, cfg.apiKey);
  const { signal, clear } = withTimeout(OP_TIMEOUT_MS);
  try {
    await ensureBank(client, cfg.baseUrl, cfg.bankId);
    const res = await client.reflect(cfg.bankId, params.query, {
      context: params.context || 'Nexora Technologies enterprise security audit reflection',
      budget: params.budget || 'mid',
      includeFacts: true,
      tags: params.tags,
      signal,
    });
    const basedOn = (res.based_on?.memories || []).map((m) => ({
      id: m.id ?? undefined,
      text: m.text,
      type: m.type ?? null,
    }));
    const outcome: HindsightReflectOutcome = {
      available: true,
      succeeded: true,
      status: 'reflected',
      bank_id: cfg.bankId,
      query: params.query,
      text: res.text || '',
      based_on_memories: basedOn,
      error: null,
      timestamp,
    };
    recordDispatch({
      operation: 'reflect',
      status: 'reflected',
      succeeded: true,
      bank_id: cfg.bankId,
      summary: `Reflection completed (${basedOn.length} supporting fact(s)).`,
      error: null,
    });
    return outcome;
  } catch (err) {
    const message = formatError(err);
    const outcome: HindsightReflectOutcome = {
      available: false,
      succeeded: false,
      status: 'unavailable',
      bank_id: cfg.bankId,
      query: params.query,
      text: null,
      based_on_memories: [],
      error: message,
      timestamp,
    };
    recordDispatch({
      operation: 'reflect',
      status: 'unavailable',
      succeeded: false,
      bank_id: cfg.bankId,
      summary: `Reflect failed for "${params.query.slice(0, 100)}".`,
      error: message,
    });
    return outcome;
  } finally {
    clear();
  }
}

export async function listStoredMemories(limit = 30): Promise<{
  available: boolean;
  bank_id: string;
  total: number;
  items: HindsightMemoryItem[];
  error: string | null;
}> {
  const cfg = getConfig();
  if (!cfg.baseUrl) {
    return {
      available: false,
      bank_id: cfg.bankId,
      total: 0,
      items: [],
      error: cfg.configError,
    };
  }

  const client = createClient(cfg.baseUrl, cfg.apiKey);
  const { signal, clear } = withTimeout(OP_TIMEOUT_MS);
  try {
    const res = await client.listMemories(cfg.bankId, {
      limit: Math.max(1, Math.min(limit, 100)),
      offset: 0,
      signal,
    });
    const items: HindsightMemoryItem[] = (res.items || []).map((item) => ({
      id: item.id,
      text: item.text ?? '',
      type: item.fact_type || 'memory',
      context: item.context ?? null,
      timestamp: item.date || item.occurred_start || item.mentioned_at || null,
      tags: item.tags || [],
      metadata: {},
    }));
    return {
      available: true,
      bank_id: cfg.bankId,
      total: res.total ?? items.length,
      items,
      error: null,
    };
  } catch (err) {
    if (err instanceof HindsightError && err.statusCode === 404) {
      return {
        available: true,
        bank_id: cfg.bankId,
        total: 0,
        items: [],
        error: null,
      };
    }
    return {
      available: false,
      bank_id: cfg.bankId,
      total: 0,
      items: [],
      error: formatError(err),
    };
  } finally {
    clear();
  }
}

export function getDispatchLogs(): HindsightDispatchLog[] {
  return [...dispatchLogs];
}
