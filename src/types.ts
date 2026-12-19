export type Classification =
  | 'Public'
  | 'Internal'
  | 'Confidential'
  | 'Highly Confidential';

export type UserRole = 'Employee' | 'Manager' | 'Admin';

export type DocumentAction = 'Read' | 'Edit' | 'Delete';

export type RiskLevel = 'Low' | 'Medium' | 'High';

export type PolicyDecision = 'Allowed' | 'Human Review' | 'Denied';

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export type ApprovalRequestType = 'High-Risk Review' | 'Exceptional Access';

export interface SimulatedUser {
  username: string;
  display_name: string;
  title: string;
  role: UserRole;
  allowed_classifications: Classification[];
}

export interface DocumentRecord {
  id: number;
  document_name: string;
  content: string;
  owner: string;
  department?: string;
  source_system: string;
  source_location: string;
  classification: Classification;
  access_permissions: UserRole[];
  detected_keywords: string[];
  matched_by_tier: Partial<Record<Classification, string[]>>;
  reason: string;
  created_at: string;
}

export interface DocumentView {
  id: number;
  document_name: string;
  content: string | null;
  content_locked: boolean;
  content_notice?: string;
  owner: string;
  department?: string;
  source_system: string;
  source_location: string;
  classification: Classification;
  access_permissions: UserRole[];
  detected_keywords: string[];
  reason: string;
  created_at: string;
}

export interface LineageRecord {
  document_id: number;
  document_name: string;
  source_system: string;
  source_location: string;
  owner: string;
  department?: string;
  classification: Classification;
  access_permissions: UserRole[];
  created_at: string;
}

export interface AnswerTrace {
  trace_id: number;
  document_id: number;
  document_name: string;
  username: string;
  decision: PolicyDecision;
  answer_preview: string;
  was_sanitized: boolean;
  timestamp: string;
}

export interface PermissionResult {
  allowed: boolean;
  reason: string;
  username?: string;
  role?: UserRole;
  document_classification?: Classification;
}

export interface IntentResult {
  intent: string;
  intent_level: RiskLevel;
  signals: string[];
  reason: string;
}

export interface RiskResult {
  risk_level: RiskLevel;
  base_risk_level: RiskLevel;
  text_risk_level: RiskLevel;
  document_risk_level: RiskLevel;
  signals: string[];
  memory_escalated: boolean;
  memory_incident_count: number;
  memory_influence: string;
  reason: string;
}

export interface TrustScoreFactor {
  rule: string;
  delta: number;
  detail: string;
}

export interface TrustScoreResult {
  trust_score: number;
  risk_score: number;
  trust_level: 'Untrusted' | 'Low' | 'Medium' | 'High';
  decision: PolicyDecision;
  permission?: PermissionResult;
  intent?: IntentResult;
  risk?: RiskResult;
  breakdown: TrustScoreFactor[];
  hindsight_recall?: HindsightRecallOutcome;
  reason: string;
}

export interface PolicyResult {
  decision: PolicyDecision;
  reason: string;
  permission: PermissionResult;
  risk?: RiskResult;
  intent?: IntentResult;
  hindsight_recall?: HindsightRecallOutcome;
  approved_review_id?: number | null;
  requires_approval?: boolean;
}

export interface RedactionItem {
  rule: string;
  count: number;
}

export interface SanitizationResult {
  allowed: boolean;
  sanitized_response: string;
  was_modified: boolean;
  redactions_applied: RedactionItem[];
  reason: string;
}

export interface ApprovalRecord {
  approval_id: number;
  username: string;
  requester_role: UserRole;
  document_id: number;
  document_name: string;
  document_classification: Classification;
  request_text: string;
  action: DocumentAction;
  request_type: ApprovalRequestType;
  risk_level: RiskLevel;
  intent_level: RiskLevel;
  approval_status: ApprovalStatus;
  reviewer: string | null;
  reviewer_role: UserRole | null;
  remarks: string;
  created_at: string;
  reviewed_at: string | null;
  hindsight_retain?: HindsightRetainOutcome;
}

export interface AuditLogEntry {
  log_id: number;
  username: string;
  role: string;
  activity: string;
  document_id: number | null;
  document_name: string | null;
  result: string;
  risk_level: RiskLevel | 'None';
  details: string;
  timestamp: string;
}

export type HindsightConnectionState = 'connected' | 'unconfigured' | 'unavailable';

export interface HindsightStatus {
  configured: boolean;
  connected: boolean;
  status: HindsightConnectionState;
  bank_id: string;
  endpoint_host: string | null;
  sdk: string;
  api_version: string | null;
  checked_at: string;
  error: string | null;
}

export interface HindsightMemoryItem {
  id: string;
  text: string;
  type: string;
  context: string | null;
  timestamp: string | null;
  tags: string[];
  metadata: Record<string, string>;
}

export interface HindsightRetainOutcome {
  available: boolean;
  succeeded: boolean;
  status: 'retained' | 'unconfigured' | 'unavailable' | 'error';
  bank_id: string;
  items_count: number;
  operation_id: string | null;
  summary_stored: string | null;
  redacted_before_store: boolean;
  error: string | null;
  timestamp: string;
}

export interface HindsightRecallOutcome {
  available: boolean;
  succeeded: boolean;
  status: 'recalled' | 'unconfigured' | 'unavailable' | 'error';
  bank_id: string;
  query: string;
  count: number;
  results: HindsightMemoryItem[];
  error: string | null;
  timestamp: string;
}

export interface HindsightReflectOutcome {
  available: boolean;
  succeeded: boolean;
  status: 'reflected' | 'unconfigured' | 'unavailable' | 'error';
  bank_id: string;
  query: string;
  text: string | null;
  based_on_memories: Array<{ id?: string; text: string; type?: string | null }>;
  error: string | null;
  timestamp: string;
}

export interface HindsightDispatchLog {
  id: number;
  operation: 'retain' | 'recall' | 'reflect' | 'status' | 'list';
  status: string;
  succeeded: boolean;
  bank_id: string;
  summary: string;
  error: string | null;
  timestamp: string;
}

export type PipelineStepStatus =
  | 'passed'
  | 'blocked'
  | 'review'
  | 'warning'
  | 'unavailable'
  | 'skipped'
  | 'error';

export interface PipelineStep {
  step: number;
  name: string;
  status: PipelineStepStatus;
  summary: string;
  detail?: unknown;
}

export interface OrganisationChatResponse {
  allowed: boolean;
  decision: PolicyDecision;
  http_status: number;
  username: string;
  role: string;
  document_id: number;
  document_name: string | null;
  document_classification: Classification | null;
  question: string;
  answer: string | null;
  error: string | null;
  security_explanation: string;
  sent_to_gemini: boolean;
  model: string | null;
  trust_score: number;
  risk_score: number;
  trust_level: string;
  risk_level: RiskLevel;
  intent: IntentResult | null;
  risk: RiskResult | null;
  sanitization: SanitizationResult | null;
  hindsight: {
    recall: HindsightRecallOutcome | null;
    retain: HindsightRetainOutcome | null;
  };
  trace_id: number | null;
  approval_eligible: boolean;
  approval_type: ApprovalRequestType | null;
  approved_review_id: number | null;
  pipeline_steps: PipelineStep[];
  timestamp: string;
}

export interface ScenarioDefinition {
  id: string;
  number: number;
  title: string;
  classification_focus: string;
  description: string;
  expected_outcome: string;
  steps: Array<{
    username: string;
    document_id: number;
    document_name: string;
    question: string;
  }>;
}

export interface ScenarioRunResult {
  scenario: ScenarioDefinition;
  executed_at: string;
  results: OrganisationChatResponse[];
  hindsight_note: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  prototype_notice: string;
  runtime: string;
  timestamp: string;
  gemini: {
    configured: boolean;
    model: string;
  };
  hindsight: HindsightStatus;
}
