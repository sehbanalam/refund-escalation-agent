import { NotFoundException } from '@nestjs/common';
import { ChatSession } from './chat-session.model';
import { ChatService, deriveSessionStatus } from './chat.service';
import { ChatSessionsService } from './chat-sessions.service';
import {
  EscalationEvaluationResult,
  PolicyDecision,
  PolicyEscalationAgentService,
} from './policy-escalation-agent.service';

function buildDecision(overrides: Partial<PolicyDecision>): PolicyDecision {
  return {
    decision: 'approve_refund',
    escalate: false,
    escalationReason: null,
    refundAmountInr: 1299,
    citedPolicies: [],
    reasoning: 'reason',
    customerReply: 'Your refund is approved.',
    ...overrides,
  };
}

function buildResult(
  decision: PolicyDecision,
  orderId: string | null,
): EscalationEvaluationResult {
  return {
    classification: {
      intent: 'damaged_or_wrong_item',
      sentiment: 'calm',
      urgency: 'low',
      orderId,
      summary: 'summary',
    },
    order: orderId
      ? {
          orderId,
          customerId: null,
          itemName: 'Shirt',
          category: 'apparel',
          amountInr: 1299,
          status: 'DELIVERED',
          orderedAt: null,
          deliveredAt: null,
          priorRefundsCount: 0,
        }
      : null,
    retrievedPolicies: [],
    decision,
    execution: {
      logId: null,
      actionTaken: 'x',
      updatedOrderStatus: null,
      createdAt: 't',
    },
  };
}

describe('deriveSessionStatus', () => {
  it('stays OPEN while more information is needed', () => {
    expect(
      deriveSessionStatus(buildDecision({ decision: 'needs_more_info' })),
    ).toBe('OPEN');
  });

  it('is RESOLVED for non-escalated terminal decisions', () => {
    expect(deriveSessionStatus(buildDecision({}))).toBe('RESOLVED');
    expect(
      deriveSessionStatus(buildDecision({ decision: 'deny_refund' })),
    ).toBe('RESOLVED');
  });

  it('is ESCALATED when the decision escalates', () => {
    expect(
      deriveSessionStatus(
        buildDecision({ decision: 'escalate_to_human', escalate: true }),
      ),
    ).toBe('ESCALATED');
  });
});

describe('ChatService', () => {
  const create = jest.fn();
  const findById = jest.fn();
  const save = jest.fn();
  const evaluate = jest.fn();
  let service: ChatService;

  const emptySession: ChatSession = {
    sessionId: 'session-1',
    orderId: null,
    status: 'OPEN',
    messages: [],
  };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new ChatService(
      { create, findById, save } as unknown as ChatSessionsService,
      { evaluate } as unknown as PolicyEscalationAgentService,
    );
  });

  it('creates a session, appends both turns and keeps the session OPEN', async () => {
    create.mockResolvedValue(emptySession);
    evaluate.mockResolvedValue(
      buildResult(
        buildDecision({
          decision: 'needs_more_info',
          customerReply: 'Which order?',
        }),
        null,
      ),
    );

    const turn = await service.handleMessage({ message: 'can you help' });

    expect(turn.sessionStatus).toBe('OPEN');
    expect(turn.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(turn.messages[1].decisionTag).toBe('needs_more_info');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: null, status: 'OPEN' }),
    );
  });

  it('passes history and the linked order to the agent and links the resolved order', async () => {
    const existing: ChatSession = {
      ...emptySession,
      messages: [{ role: 'user', content: 'hi', timestamp: 't' }],
    };
    findById.mockResolvedValue(existing);
    evaluate.mockResolvedValue(buildResult(buildDecision({}), 'ORD-1001'));

    const turn = await service.handleMessage({
      sessionId: 'session-1',
      message: 'ORD-1001 arrived torn',
    });

    expect(evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        history: existing.messages,
        sessionOrderId: null,
      }),
    );
    expect(turn.sessionStatus).toBe('RESOLVED');
    expect(turn.messages).toHaveLength(3);
    expect(turn.messages[2].orderId).toBe('ORD-1001');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'ORD-1001', status: 'RESOLVED' }),
    );
  });

  it('keeps the previously linked order when the turn resolves none', async () => {
    findById.mockResolvedValue({ ...emptySession, orderId: 'ORD-1001' });
    evaluate.mockResolvedValue(
      buildResult(buildDecision({ decision: 'needs_more_info' }), null),
    );

    await service.handleMessage({ sessionId: 'session-1', message: 'hello?' });

    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'ORD-1001' }),
    );
  });

  it('rejects an unknown session id', async () => {
    findById.mockResolvedValue(null);

    await expect(
      service.handleMessage({ sessionId: 'missing', message: 'hi' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('reloads a stored session', async () => {
    findById.mockResolvedValue({ ...emptySession, status: 'RESOLVED' });

    await expect(service.getSession('session-1')).resolves.toEqual({
      sessionId: 'session-1',
      sessionStatus: 'RESOLVED',
      orderId: null,
      messages: [],
    });
  });
});
