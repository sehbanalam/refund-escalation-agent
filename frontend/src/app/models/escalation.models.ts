export type Intent =
  | 'refund_request'
  | 'damaged_or_wrong_item'
  | 'return_eligibility_inquiry'
  | 'escalation_complaint'
  | 'order_status_or_other';

export type Sentiment = 'calm' | 'frustrated' | 'angry' | 'abusive_or_hostile';

export type Urgency = 'low' | 'medium' | 'high';

export type DecisionType =
  | 'needs_more_info'
  | 'approve_refund'
  | 'partial_refund_or_exchange'
  | 'deny_refund'
  | 'escalate_to_human';

export interface IntentClassification {
  intent: Intent;
  sentiment: Sentiment;
  urgency: Urgency;
  orderId: string | null;
  summary: string;
}

export interface OrderRecord {
  orderId: string;
  customerId: string | null;
  itemName: string | null;
  category: string | null;
  amountInr: number | null;
  status: string;
  orderedAt: string | null;
  deliveredAt: string | null;
  priorRefundsCount: number;
}

export interface RetrievedPolicySummary {
  docName: string;
  sectionTitle: string;
  similarity: number;
}

export interface PolicyDecision {
  decision: DecisionType;
  escalate: boolean;
  escalationReason: string | null;
  refundAmountInr: number | null;
  citedPolicies: string[];
  reasoning: string;
  customerReply: string;
}

export interface ExecutedActionSummary {
  logId: string | null;
  actionTaken: string;
  updatedOrderStatus: string | null;
  createdAt: string;
}

export interface EvaluateRequest {
  message: string;
  orderId?: string;
}

export interface EscalationEvaluationResult {
  classification: IntentClassification;
  order: OrderRecord | null;
  retrievedPolicies: RetrievedPolicySummary[];
  decision: PolicyDecision;
  execution: ExecutedActionSummary;
}

export interface AuditLogRow {
  log_id: string;
  order_id: string | null;
  customer_message: string;
  intent: string;
  sentiment: string;
  urgency: string;
  decision: string;
  escalated: boolean;
  escalation_reason: string | null;
  refund_amount_inr: string | number | null;
  cited_policies: string[];
  reasoning: string;
  customer_reply: string;
  action_taken: string;
  created_at: string;
}

export type SessionStatus = 'OPEN' | 'RESOLVED' | 'ESCALATED';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  decisionTag?: DecisionType;
  orderId?: string | null;
}

export interface ChatRequest {
  sessionId?: string;
  message: string;
  orderId?: string;
}

export interface ChatTurnResult extends EscalationEvaluationResult {
  sessionId: string;
  sessionStatus: SessionStatus;
  messages: ChatMessage[];
}

export interface ChatSessionSnapshot {
  sessionId: string;
  sessionStatus: SessionStatus;
  orderId: string | null;
  messages: ChatMessage[];
}
