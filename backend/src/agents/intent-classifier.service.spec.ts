import { formatTranscript, resolveOrderId } from './intent-classifier.service';
import { PolicyDecisionSchema } from './policy-escalation-agent.service';

describe('resolveOrderId', () => {
  it('prefers an order id typed in the current message', () => {
    expect(
      resolveOrderId({
        message: 'actually it is ord-1002',
        explicitOrderId: 'ORD-1001',
        llmOrderId: 'ORD-1003',
        sessionOrderId: 'ORD-1004',
      }),
    ).toBe('ORD-1002');
  });

  it('falls back from explicit to model to session order id', () => {
    const base = { message: 'it arrived torn' };
    expect(
      resolveOrderId({
        ...base,
        explicitOrderId: 'ORD-1001',
        llmOrderId: 'ORD-1003',
        sessionOrderId: 'ORD-1004',
      }),
    ).toBe('ORD-1001');
    expect(
      resolveOrderId({
        ...base,
        llmOrderId: 'ORD-1003',
        sessionOrderId: 'ORD-1004',
      }),
    ).toBe('ORD-1003');
    expect(
      resolveOrderId({ ...base, llmOrderId: null, sessionOrderId: 'ORD-1004' }),
    ).toBe('ORD-1004');
  });

  it('returns null when nothing identifies an order', () => {
    expect(resolveOrderId({ message: 'hi', llmOrderId: null })).toBeNull();
  });
});

describe('formatTranscript', () => {
  it('labels roles and decision tags', () => {
    expect(
      formatTranscript([
        { role: 'user', content: 'hi', timestamp: 't' },
        {
          role: 'assistant',
          content: 'Which order?',
          timestamp: 't',
          decisionTag: 'needs_more_info',
        },
      ]),
    ).toBe('user: hi\nassistant [needs_more_info]: Which order?');
  });

  it('keeps only the latest messages', () => {
    const history = Array.from({ length: 25 }, (_, i) => ({
      role: 'user' as const,
      content: `m${i}`,
      timestamp: 't',
    }));

    const lines = formatTranscript(history).split('\n');

    expect(lines).toHaveLength(20);
    expect(lines[0]).toBe('user: m5');
  });
});

describe('PolicyDecisionSchema', () => {
  it('accepts the needs_more_info decision', () => {
    const parsed = PolicyDecisionSchema.parse({
      decision: 'needs_more_info',
      escalate: false,
      escalationReason: null,
      refundAmountInr: null,
      citedPolicies: [],
      reasoning: 'No order id yet',
      customerReply: 'Which order is this about?',
    });

    expect(parsed.decision).toBe('needs_more_info');
  });
});
