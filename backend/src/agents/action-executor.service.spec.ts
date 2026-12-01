import { DbService } from '../db/db.service';
import { OrderRecord } from '../orders/orders.service';
import {
  ActionExecutorService,
  wasAlreadyExecuted,
} from './action-executor.service';
import { ChatMessage } from './chat-session.model';
import { IntentClassification } from './intent-classifier.service';
import { PolicyDecision } from './policy-escalation-agent.service';

const CLASSIFICATION: IntentClassification = {
  intent: 'damaged_or_wrong_item',
  sentiment: 'calm',
  urgency: 'low',
  orderId: 'ORD-1001',
  summary: 'Item arrived torn',
};

const ORDER: OrderRecord = {
  orderId: 'ORD-1001',
  customerId: null,
  itemName: 'Cotton Oxford Shirt',
  category: 'apparel',
  amountInr: 1299,
  status: 'DELIVERED',
  orderedAt: null,
  deliveredAt: null,
  priorRefundsCount: 0,
};

function buildDecision(overrides: Partial<PolicyDecision>): PolicyDecision {
  return {
    decision: 'approve_refund',
    escalate: false,
    escalationReason: null,
    refundAmountInr: 1299,
    citedPolicies: [],
    reasoning: 'reason',
    customerReply: 'reply',
    ...overrides,
  };
}

describe('ActionExecutorService', () => {
  const query = jest.fn();
  let executor: ActionExecutorService;

  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({
      rows: [{ log_id: 'log-1', created_at: new Date('2026-12-01T00:00:00Z') }],
    });
    executor = new ActionExecutorService({ query } as unknown as DbService);
  });

  it('does not touch the database when more information is needed', async () => {
    const summary = await executor.executeAndLog({
      message: 'hi',
      classification: CLASSIFICATION,
      order: null,
      decision: buildDecision({
        decision: 'needs_more_info',
        refundAmountInr: null,
      }),
    });

    expect(query).not.toHaveBeenCalled();
    expect(summary.logId).toBeNull();
    expect(summary.updatedOrderStatus).toBeNull();
    expect(summary.actionTaken).toBe(
      'Awaiting customer details (no database mutation)',
    );
  });

  it('does not touch the database when the decision was already executed', async () => {
    const summary = await executor.executeAndLog({
      message: 'how long will it take?',
      classification: CLASSIFICATION,
      order: ORDER,
      decision: buildDecision({}),
      alreadyExecuted: true,
    });

    expect(query).not.toHaveBeenCalled();
    expect(summary.logId).toBeNull();
  });

  it('updates the order and writes an audit log for a fresh terminal decision', async () => {
    const summary = await executor.executeAndLog({
      message: 'it arrived torn',
      classification: CLASSIFICATION,
      order: ORDER,
      decision: buildDecision({}),
    });

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][1]).toEqual(['REFUND_APPROVED', 'ORD-1001']);
    expect(summary.logId).toBe('log-1');
    expect(summary.updatedOrderStatus).toBe('REFUND_APPROVED');
  });
});

describe('wasAlreadyExecuted', () => {
  const history: ChatMessage[] = [
    { role: 'user', content: 'refund ORD-1001', timestamp: 't1' },
    {
      role: 'assistant',
      content: 'Refunded',
      timestamp: 't2',
      decisionTag: 'approve_refund',
      orderId: 'ORD-1001',
    },
  ];

  it('matches the same order and decision', () => {
    expect(wasAlreadyExecuted(history, 'ORD-1001', 'approve_refund')).toBe(
      true,
    );
  });

  it('does not match a different order or decision', () => {
    expect(wasAlreadyExecuted(history, 'ORD-1002', 'approve_refund')).toBe(
      false,
    );
    expect(wasAlreadyExecuted(history, 'ORD-1001', 'deny_refund')).toBe(false);
  });

  it('never matches without an order', () => {
    expect(wasAlreadyExecuted(history, null, 'approve_refund')).toBe(false);
  });
});
