import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getGeminiConfig } from './server/geminiService.ts';
import {
  getDispatchLogs,
  getHindsightStatus,
  listStoredMemories,
} from './server/hindsightService.ts';
import {
  DEMO_SCENARIOS,
  HttpError,
  SIMULATED_USERS,
  addAndClassifyDocument,
  analyzeIntent,
  apiRecallSecurityMemory,
  apiReflectSecurityMemory,
  apiRetainSecurityMemory,
  calculateTrustScore,
  checkPermission,
  createAuditLog,
  detectSemanticRisk,
  evaluatePolicyDecision,
  getAllLineage,
  getAnswerTraces,
  getDocumentForUser,
  getDocumentLineage,
  getStatistics,
  listApprovals,
  listAuditLogs,
  listDocuments,
  recordAnswerTrace,
  reviewApprovalRequest,
  runDemoScenario,
  runOrganisationChat,
  sanitizeResponseText,
  submitApprovalRequest,
} from './server/securityEngine.ts';
import { recallMemories } from './server/hindsightService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliArg(name: string): string | undefined {
  const args = process.argv.slice(2);
  const flag = `--${name}`;
  const prefix = `${flag}=`;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === flag && i + 1 < args.length && !args[i + 1].startsWith('--')) {
      return args[i + 1];
    }
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length);
    }
  }
  return undefined;
}

function resolvePort(): number {
  const raw = readCliArg('port') ?? process.env.PORT ?? '3000';
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : 3000;
}

const PORT = resolvePort();
const HOST = (readCliArg('host') ?? process.env.HOST ?? '0.0.0.0').trim() || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';
const DISABLE_HMR = process.env.DISABLE_HMR === 'true';

const NOOP_VITE_CLIENT_JS = [
  'import "/node_modules/vite/dist/client/env.mjs";',
  'const sheetsMap = new Map();',
  'const linkSheetsMap = new Map();',
  'if (typeof document !== "undefined") {',
  '  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {',
  '    const id = el.getAttribute("data-vite-dev-id");',
  '    if (id) sheetsMap.set(id, el);',
  '  });',
  '  document.querySelectorAll(\'link[rel="stylesheet"][data-vite-dev-id]\').forEach((el) => {',
  '    const id = el.getAttribute("data-vite-dev-id");',
  '    if (id) linkSheetsMap.set(id, el);',
  '  });',
  '}',
  'let lastInsertedStyle;',
  'export function updateStyle(id, content) {',
  '  if (typeof document === "undefined" || linkSheetsMap.has(id)) return;',
  '  let style = sheetsMap.get(id);',
  '  if (!style) {',
  '    style = document.createElement("style");',
  '    style.setAttribute("type", "text/css");',
  '    style.setAttribute("data-vite-dev-id", id);',
  '    style.textContent = content;',
  '    if (!lastInsertedStyle || !lastInsertedStyle.isConnected) {',
  '      document.head.appendChild(style);',
  '      setTimeout(() => { lastInsertedStyle = undefined; }, 0);',
  '    } else {',
  '      lastInsertedStyle.insertAdjacentElement("afterend", style);',
  '    }',
  '    lastInsertedStyle = style;',
  '  } else if (style.textContent !== content) {',
  '    style.textContent = content;',
  '  }',
  '  sheetsMap.set(id, style);',
  '}',
  'export function removeStyle(id) {',
  '  if (typeof document !== "undefined" && linkSheetsMap.has(id)) {',
  '    const escaped = typeof CSS !== "undefined" ? CSS.escape(id) : id;',
  '    document.querySelectorAll(`link[rel="stylesheet"][data-vite-dev-id="${escaped}"]`).forEach((el) => el.remove());',
  '    linkSheetsMap.delete(id);',
  '  }',
  '  const style = sheetsMap.get(id);',
  '  if (style) {',
  '    style.remove();',
  '    sheetsMap.delete(id);',
  '  }',
  '}',
  'const noop = () => {};',
  'export function createHotContext(ownerPath) {',
  '  return { ownerPath, data: {}, accept: noop, acceptExports: noop, dispose: noop, prune: noop, decline: noop, invalidate: noop, on: noop, off: noop, send: noop };',
  '}',
  'export function injectQuery(url, queryToInject) {',
  '  if (typeof url !== "string" || (url[0] !== "." && url[0] !== "/")) return url;',
  '  const pathname = url.replace(/[?#].*$/, "");',
  '  const { search, hash } = new URL(url, "http://vite.dev");',
  '  return `${pathname}?${queryToInject}${search ? "&" + search.slice(1) : ""}${hash || ""}`;',
  '}',
  'export class ErrorOverlay {}',
].join('\n');

function getActingUsername(req: Request): string {
  const fromQuery = typeof req.query.username === 'string' ? req.query.username : '';
  const fromHeader = typeof req.header('x-nexora-user') === 'string' ? req.header('x-nexora-user') || '' : '';
  const fromBody =
    req.body && typeof req.body === 'object' && typeof req.body.username === 'string'
      ? req.body.username
      : '';
  return (fromBody || fromQuery || fromHeader).trim();
}

function parseIntId(raw: string, label = 'ID'): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new HttpError(400, `Invalid ${label}: must be a positive integer.`);
  }
  return value;
}

function asyncRoute(handler: (req: Request, res: Response) => Promise<void> | void) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic JSON syntax error handler
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  const api = express.Router();
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Health & Users
  api.get(
    '/health',
    asyncRoute(async (_req, res) => {
      const hindsight = await getHindsightStatus();
      res.json({
        status: 'Healthy',
        service: 'SecureAI — Nexora Technologies',
        prototype_notice:
          'Simulated educational prototype — not a production-ready enterprise security product.',
        runtime: 'express-node',
        timestamp: new Date().toISOString(),
        gemini: getGeminiConfig(),
        hindsight,
      });
    })
  );

  api.get(
    '/users',
    asyncRoute((_req, res) => {
      res.json({ users: SIMULATED_USERS });
    })
  );

  // Module 1: Documents & Classification
  api.get(
    '/documents',
    asyncRoute((req, res) => {
      const username = getActingUsername(req);
      res.json(listDocuments(username));
    })
  );

  api.get(
    '/documents/:documentId',
    asyncRoute((req, res) => {
      const id = parseIntId(String(req.params.documentId), 'document_id');
      const username = getActingUsername(req);
      res.json(getDocumentForUser(id, username));
    })
  );

  api.post(
    '/classify',
    asyncRoute((req, res) => {
      const body = req.body || {};
      if (typeof body.document_name !== 'string' || typeof body.content !== 'string') {
        throw new HttpError(400, 'document_name and content must be strings.');
      }
      const created = addAndClassifyDocument({
        document_name: body.document_name,
        content: body.content,
        owner: typeof body.owner === 'string' ? body.owner : undefined,
        department: typeof body.department === 'string' ? body.department : undefined,
        source_system: typeof body.source_system === 'string' ? body.source_system : undefined,
        source_location: typeof body.source_location === 'string' ? body.source_location : undefined,
        username: getActingUsername(req),
      });
      res.status(201).json(created);
    })
  );

  api.get(
    '/statistics',
    asyncRoute((_req, res) => {
      res.json(getStatistics());
    })
  );

  // Module 2: Data Lineage & Answer Traces
  api.get(
    '/lineage',
    asyncRoute((_req, res) => {
      res.json(getAllLineage());
    })
  );

  api.get(
    '/lineage/:documentId',
    asyncRoute((req, res) => {
      const id = parseIntId(String(req.params.documentId), 'document_id');
      res.json(getDocumentLineage(id));
    })
  );

  api.post(
    '/trace-answer',
    asyncRoute((req, res) => {
      const body = req.body || {};
      if (typeof body.document_id !== 'number' || typeof body.answer !== 'string' || !body.answer.trim()) {
        throw new HttpError(400, 'JSON body requires integer document_id and non-empty answer string.');
      }
      const trace = recordAnswerTrace({
        document_id: body.document_id,
        username: getActingUsername(req) || 'unknown',
        answer: body.answer,
        was_sanitized: Boolean(body.was_sanitized),
      });
      createAuditLog({
        username: getActingUsername(req) || 'unknown',
        activity: 'Answer Trace Recorded',
        document_id: body.document_id,
        result: 'Success',
        risk_level: 'None',
        details: `Trace #${trace.trace_id} recorded.`,
      });
      res.status(201).json(trace);
    })
  );

  api.get(
    '/answer-traces',
    asyncRoute((_req, res) => {
      res.json(getAnswerTraces());
    })
  );

  // Module 3: Permission Checking
  api.post(
    '/check-permission',
    asyncRoute((req, res) => {
      const body = req.body || {};
      if (typeof body.username !== 'string' || typeof body.document_id !== 'number') {
        throw new HttpError(400, 'username (string) and document_id (integer) are required.');
      }
      const action = typeof body.action === 'string' ? body.action : 'Read';
      const result = checkPermission(body.username, body.document_id, action);
      createAuditLog({
        username: body.username,
        activity: 'Permission Check',
        document_id: body.document_id,
        result: result.allowed ? 'Allowed' : 'Denied',
        risk_level: result.allowed ? 'Low' : 'Medium',
        details: `${action}: ${result.reason}`,
      });
      res.json(result);
    })
  );

  // Module 4: Intent Analysis
  api.post(
    '/analyze-intent',
    asyncRoute((req, res) => {
      const body = req.body || {};
      if (typeof body.request_text !== 'string' || !body.request_text.trim()) {
        throw new HttpError(400, 'Non-empty request_text is required.');
      }
      const result = analyzeIntent(body.request_text);
      createAuditLog({
        username: getActingUsername(req) || 'analyst',
        activity: 'Intent Analysis',
        result: result.intent,
        risk_level: result.intent_level,
        details: result.reason,
      });
      res.json(result);
    })
  );

  // Module 5: Semantic Risk Detection
  api.post(
    '/detect-risk',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (typeof body.request_text !== 'string' || !body.request_text.trim()) {
        throw new HttpError(400, 'Non-empty request_text is required.');
      }
      const documentId =
        body.document_id === undefined || body.document_id === null
          ? null
          : Number(body.document_id);
      if (documentId !== null && (!Number.isInteger(documentId) || documentId <= 0)) {
        throw new HttpError(400, 'document_id must be a positive integer when provided.');
      }
      const username = typeof body.username === 'string' ? body.username : undefined;
      const includeHindsight = Boolean(body.include_hindsight);

      let recallOutcome = undefined;
      if (includeHindsight) {
        recallOutcome = await recallMemories({
          query: `Prior security incidents for ${username || 'any user'}: ${body.request_text.slice(0, 140)}`,
          budget: 'low',
          limit: 8,
        });
      }

      const result = detectSemanticRisk({
        requestText: body.request_text,
        documentId,
        username,
        recalledMemories: recallOutcome?.results,
        hindsightAvailable: recallOutcome ? recallOutcome.available : undefined,
      });
      createAuditLog({
        username: username || getActingUsername(req) || 'analyst',
        activity: 'Risk Detection',
        document_id: documentId,
        result: result.risk_level,
        risk_level: result.risk_level,
        details: result.reason,
      });
      res.json({
        ...result,
        ...(recallOutcome ? { hindsight_recall: recallOutcome } : {}),
      });
    })
  );

  // Module 6: Policy Decision Engine
  api.post(
    '/policy-decision',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (
        typeof body.username !== 'string' ||
        typeof body.request_text !== 'string' ||
        typeof body.document_id !== 'number'
      ) {
        throw new HttpError(400, 'username, request_text, and document_id are required.');
      }
      const action = typeof body.action === 'string' ? body.action : 'Read';
      const includeHindsight = Boolean(body.include_hindsight);
      const recallOutcome = includeHindsight
        ? await recallMemories({
            query: `Prior security incidents for ${body.username} on document ${body.document_id}`,
            budget: 'low',
            limit: 8,
          })
        : undefined;

      const result = evaluatePolicyDecision({
        username: body.username,
        requestText: body.request_text,
        documentId: body.document_id,
        action,
        recalledMemories: recallOutcome?.results,
        hindsightAvailable: recallOutcome ? recallOutcome.available : undefined,
        hindsightRecall: recallOutcome,
      });

      createAuditLog({
        username: body.username,
        activity: 'Policy Decision',
        document_id: body.document_id,
        result: result.decision,
        risk_level: result.risk?.risk_level || 'None',
        details: result.reason,
      });
      res.json(result);
    })
  );

  // Module 7: Response Sanitization
  api.post(
    '/sanitize-response',
    asyncRoute((req, res) => {
      const body = req.body || {};
      if (
        typeof body.username !== 'string' ||
        typeof body.document_id !== 'number' ||
        typeof body.response_text !== 'string'
      ) {
        throw new HttpError(400, 'username, document_id, and response_text are required.');
      }
      const result = sanitizeResponseText({
        username: body.username,
        documentId: body.document_id,
        responseText: body.response_text,
      });
      createAuditLog({
        username: body.username,
        activity: 'Response Sanitization',
        document_id: body.document_id,
        result: result.allowed ? (result.was_modified ? 'Sanitized' : 'Success') : 'Denied',
        risk_level: result.allowed ? (result.was_modified ? 'Medium' : 'Low') : 'High',
        details: result.reason,
      });
      res.json(result);
    })
  );

  // Module 8: Human Approval Workflow
  api.post(
    '/submit-approval',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (
        typeof body.username !== 'string' ||
        typeof body.document_id !== 'number' ||
        typeof body.request_text !== 'string'
      ) {
        throw new HttpError(400, 'username, document_id, and request_text are required.');
      }
      const approval = await submitApprovalRequest({
        username: body.username,
        document_id: body.document_id,
        request_text: body.request_text,
        action: typeof body.action === 'string' ? body.action : 'Read',
        request_exception: Boolean(body.request_exception),
      });
      res.status(201).json(approval);
    })
  );

  api.get(
    '/approval-requests',
    asyncRoute((req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      res.json(listApprovals(status));
    })
  );

  api.post(
    '/review-approval',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (
        typeof body.approval_id !== 'number' ||
        typeof body.reviewer !== 'string' ||
        typeof body.decision !== 'string'
      ) {
        throw new HttpError(400, 'approval_id, reviewer, and decision are required.');
      }
      const updated = await reviewApprovalRequest({
        approval_id: body.approval_id,
        reviewer: body.reviewer,
        decision: body.decision,
        remarks: typeof body.remarks === 'string' ? body.remarks : '',
      });
      res.json(updated);
    })
  );

  // Module 9: Audit Logs
  api.get(
    '/audit-logs',
    asyncRoute((req, res) => {
      res.json(
        listAuditLogs({
          username: typeof req.query.username === 'string' ? req.query.username : undefined,
          result: typeof req.query.result === 'string' ? req.query.result : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
        })
      );
    })
  );

  // Module 10: AI Trust and Risk Scoring
  api.post(
    '/trust-score',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (
        typeof body.username !== 'string' ||
        typeof body.request_text !== 'string' ||
        typeof body.document_id !== 'number'
      ) {
        throw new HttpError(400, 'username, request_text, and document_id are required.');
      }
      const action = typeof body.action === 'string' ? body.action : 'Read';
      const includeHindsight = Boolean(body.include_hindsight);
      const recallOutcome = includeHindsight
        ? await recallMemories({
            query: `Prior security incidents for ${body.username} accessing document ${body.document_id}`,
            budget: 'low',
            limit: 8,
          })
        : undefined;

      const result = calculateTrustScore({
        username: body.username,
        requestText: body.request_text,
        documentId: body.document_id,
        action,
        recalledMemories: recallOutcome?.results,
        hindsightAvailable: recallOutcome ? recallOutcome.available : undefined,
        hindsightRecall: recallOutcome,
      });

      createAuditLog({
        username: body.username,
        activity: 'Trust Score Calculation',
        document_id: body.document_id,
        result: result.decision,
        risk_level: result.risk?.risk_level || 'High',
        details: `Trust=${result.trust_score}/100, Risk=${result.risk_score}/100 (${result.trust_level}).`,
      });
      res.json(result);
    })
  );

  // Nexora AI Organisation Assistant
  api.post(
    '/organisation-chat',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (
        typeof body.username !== 'string' ||
        typeof body.document_id !== 'number' ||
        typeof body.question !== 'string'
      ) {
        throw new HttpError(400, 'username (string), document_id (integer), and question (string) are required.');
      }
      const result = await runOrganisationChat({
        username: body.username,
        document_id: body.document_id,
        question: body.question,
      });
      res.status(result.http_status).json(result);
    })
  );

  // Hindsight Memory Endpoints (Official SDK — 503 when unconfigured/unavailable)
  api.get(
    '/hindsight/status',
    asyncRoute(async (_req, res) => {
      const status = await getHindsightStatus();
      res.json(status);
    })
  );

  api.get(
    '/hindsight/dispatch-logs',
    asyncRoute((_req, res) => {
      const logs = getDispatchLogs();
      res.json({ total: logs.length, logs });
    })
  );

  api.get(
    '/hindsight/memories',
    asyncRoute(async (req, res) => {
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
      const result = await listStoredMemories(Number.isFinite(limit) ? limit : 30);
      if (!result.available) {
        res.status(503).json(result);
        return;
      }
      res.json(result);
    })
  );

  api.post(
    '/hindsight/retain',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (typeof body.content !== 'string' || !body.content.trim()) {
        throw new HttpError(400, 'Non-empty content string is required.');
      }
      const outcome = await apiRetainSecurityMemory({
        content: body.content,
        context: typeof body.context === 'string' ? body.context : undefined,
        username: typeof body.username === 'string' ? body.username : getActingUsername(req),
        document_id: typeof body.document_id === 'number' ? body.document_id : undefined,
        tags: Array.isArray(body.tags) ? body.tags.filter((t: unknown) => typeof t === 'string') : undefined,
      });
      res.status(outcome.succeeded ? 200 : 503).json(outcome);
    })
  );

  api.post(
    '/hindsight/recall',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (typeof body.query !== 'string' || !body.query.trim()) {
        throw new HttpError(400, 'Non-empty query string is required.');
      }
      const budget =
        body.budget === 'low' || body.budget === 'mid' || body.budget === 'high'
          ? body.budget
          : 'mid';
      const outcome = await apiRecallSecurityMemory({
        query: body.query,
        budget,
        limit: typeof body.limit === 'number' ? body.limit : 10,
        username: typeof body.username === 'string' ? body.username : getActingUsername(req),
      });
      res.status(outcome.succeeded ? 200 : 503).json(outcome);
    })
  );

  api.post(
    '/hindsight/reflect',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      if (typeof body.query !== 'string' || !body.query.trim()) {
        throw new HttpError(400, 'Non-empty query string is required.');
      }
      const budget =
        body.budget === 'low' || body.budget === 'mid' || body.budget === 'high'
          ? body.budget
          : 'mid';
      const outcome = await apiReflectSecurityMemory({
        query: body.query,
        context: typeof body.context === 'string' ? body.context : undefined,
        budget,
        username: typeof body.username === 'string' ? body.username : getActingUsername(req),
      });
      res.status(outcome.succeeded ? 200 : 503).json(outcome);
    })
  );

  // Interactive Demonstration Scenarios
  api.get(
    '/scenarios',
    asyncRoute((_req, res) => {
      res.json({ scenarios: DEMO_SCENARIOS });
    })
  );

  api.post(
    '/scenarios/:scenarioId/run',
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const override = typeof body.username === 'string' ? body.username : undefined;
      const result = await runDemoScenario(String(req.params.scenarioId), override);
      res.json(result);
    })
  );

  // API 404 handler
  api.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use('/api', api);

  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  // Frontend serving (Vite dev middleware in dev, static dist in prod).
  // Bind the HTTP port immediately in dev and queue non-API requests until Vite is ready
  // so reverse proxies do not receive transient 502 responses during startup.
  let shuttingDown = false;
  let viteServer: { close: () => Promise<void> } | null = null;
  let viteMiddleware: RequestHandler | null = null;
  let viteInitError: Error | null = null;
  let viteReady: Promise<void> | null = null;

  if (!IS_PROD) {
    if (DISABLE_HMR) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(NOOP_VITE_CLIENT_JS);
      });
    }

    viteReady = (async () => {
      // server.ts already serves the built-in /api backend on this same origin.
      // Ignore a lingering loopback VITE_API_BASE_URL (e.g. http://127.0.0.1:8000)
      // so the browser never attempts to reach an unstarted external local port.
      const envApiBase = (process.env.VITE_API_BASE_URL || '').trim();
      if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(envApiBase)) {
        delete process.env.VITE_API_BASE_URL;
      }
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          ...(DISABLE_HMR ? { hmr: false, ws: false, watch: null } : {}),
        },
        appType: 'spa',
      });
      if (shuttingDown) {
        await vite.close().catch(() => undefined);
        return;
      }
      viteServer = vite;
      viteMiddleware = vite.middlewares as unknown as RequestHandler;
    })().catch((err: unknown) => {
      viteInitError = err instanceof Error ? err : new Error(String(err));
      console.error('Failed to initialize Vite dev middleware:', viteInitError);
      process.exit(1);
    });

    app.use((req, res, next) => {
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
        return;
      }
      if (viteInitError) {
        next(viteInitError);
        return;
      }
      if (!viteReady) {
        next();
        return;
      }
      viteReady.then(() => {
        if (viteMiddleware) {
          viteMiddleware(req, res, next);
        } else {
          next(viteInitError || new Error('Vite dev middleware is unavailable.'));
        }
      }, next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  // Central error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({
        error: err.message,
        ...(err.payload || {}),
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error.';
    console.error('[SecureAI API Error]', message);
    res.status(500).json({ error: 'Internal server error.' });
  });

  const httpServer = app.listen(PORT, HOST, () => {
    const gemini = getGeminiConfig();
    const hindsightConfigured = Boolean((process.env.HINDSIGHT_API_URL || '').trim());
    console.log(
      `SecureAI server listening on http://${HOST}:${PORT} | Gemini configured: ${gemini.configured} (${gemini.model}) | Hindsight configured: ${hindsightConfigured}`
    );
  });

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`Failed to bind SecureAI server on ${HOST}:${PORT}:`, err.message);
    process.exit(1);
  });

  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExitTimer = setTimeout(() => {
      process.exit(0);
    }, 3000);
    forceExitTimer.unref();

    httpServer.close(() => {
      const cleanup = viteServer ? viteServer.close() : Promise.resolve();
      cleanup
        .catch(() => undefined)
        .finally(() => {
          clearTimeout(forceExitTimer);
          process.exit(0);
        });
    });

    if (typeof httpServer.closeAllConnections === 'function') {
      httpServer.closeAllConnections();
    }
    console.log(`Received ${signal}; shutting down SecureAI server.`);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start SecureAI server:', err);
  process.exit(1);
});
