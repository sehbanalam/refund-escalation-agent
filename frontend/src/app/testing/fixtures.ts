import { AuditLogRow, EscalationEvaluationResult, OrderRecord } from '../models/escalation.models';

export const TEST_ORDER: OrderRecord = {
  orderId: 'ORD-1001',
  customerId: null,
  itemName: 'Cotton Oxford Shirt',
  category: 'apparel',
  amountInr: 1299,
  status: 'DELIVERED',
  orderedAt: '2026-11-23T07:02:53.744Z',
  deliveredAt: '2026-11-27T07:02:53.744Z',
  priorRefundsCount: 0,
};

export const TEST_EVALUATION: EscalationEvaluationResult = {
  classification: {
    intent: 'damaged_or_wrong_item',
    sentiment: 'frustrated',
    urgency: 'high',
    orderId: 'ORD-1001',
    summary: 'Customer received a damaged order and wants a full refund.',
  },
  order: TEST_ORDER,
  retrievedPolicies: [
    {
      docName: 'damaged-and-wrong-items.md',
      sectionTitle: 'Verification and Resolution',
      similarity: 0.727045,
    },
  ],
  decision: {
    decision: 'approve_refund',
    escalate: false,
    escalationReason: null,
    refundAmountInr: 1299,
    citedPolicies: ['damaged-and-wrong-items.md — Verification and Resolution'],
    reasoning: 'Delivered order below the auto-approval threshold.',
    customerReply: 'We apologize for the damaged item and have issued a refund.',
  },
  execution: {
    logId: 'log-1',
    actionTaken: 'Dispatched automated refund of ₹1299 for ORD-1001',
    updatedOrderStatus: 'REFUND_APPROVED',
    createdAt: '2026-12-01T04:00:00.000Z',
  },
};

export const TEST_AUDIT_LOG: AuditLogRow = {
  log_id: 'log-1',
  order_id: 'ORD-1001',
  customer_message: 'My order arrived damaged and I want a full refund',
  intent: 'damaged_or_wrong_item',
  sentiment: 'frustrated',
  urgency: 'high',
  decision: 'approve_refund',
  escalated: false,
  escalation_reason: null,
  refund_amount_inr: '1299.00',
  cited_policies: ['damaged-and-wrong-items.md — Verification and Resolution'],
  reasoning: 'Delivered order below the auto-approval threshold.',
  customer_reply: 'We apologize for the damaged item and have issued a refund.',
  action_taken: 'Dispatched automated refund of ₹1299 for ORD-1001',
  created_at: '2026-12-01T04:00:00.000Z',
};
