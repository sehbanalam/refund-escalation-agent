import { Injectable } from '@nestjs/common';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import { z } from 'zod';
import { OrdersService, OrderRecord } from '../orders/orders.service';
import {
  PolicyRetrieverService,
  RetrievedPolicyChunk,
} from '../rag/policy-retriever.service';
import {
  IntentClassifierService,
  IntentClassification,
  formatTranscript,
} from './intent-classifier.service';
import {
  ActionExecutorService,
  ExecutedActionSummary,
  wasAlreadyExecuted,
} from './action-executor.service';
import { ChatMessage } from './chat-session.model';

export const DECISION_VALUES = [
  'needs_more_info',
  'approve_refund',
  'partial_refund_or_exchange',
  'deny_refund',
  'escalate_to_human',
] as const;

export const PolicyDecisionSchema = z.object({
  decision: z.enum(DECISION_VALUES),
  escalate: z.boolean(),
  escalationReason: z.string().nullable(),
  refundAmountInr: z.number().nullable(),
  citedPolicies: z.array(z.string()),
  reasoning: z.string(),
  customerReply: z.string(),
});

export type PolicyDecision = z.infer<typeof PolicyDecisionSchema>;

export interface EscalationEvaluationResult {
  classification: IntentClassification;
  order: OrderRecord | null;
  retrievedPolicies: Array<{
    docName: string;
    sectionTitle: string;
    similarity: number;
  }>;
  decision: PolicyDecision;
  execution: ExecutedActionSummary;
}

@Injectable()
export class PolicyEscalationAgentService {
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  private readonly decisionResponseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      decision: {
        type: Type.STRING,
        enum: [...DECISION_VALUES],
      },
      escalate: {
        type: Type.BOOLEAN,
      },
      escalationReason: {
        type: Type.STRING,
        nullable: true,
      },
      refundAmountInr: {
        type: Type.NUMBER,
        nullable: true,
      },
      citedPolicies: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      reasoning: {
        type: Type.STRING,
      },
      customerReply: {
        type: Type.STRING,
      },
    },
    required: [
      'decision',
      'escalate',
      'escalationReason',
      'refundAmountInr',
      'citedPolicies',
      'reasoning',
      'customerReply',
    ],
  };

  constructor(
    private readonly intentClassifier: IntentClassifierService,
    private readonly ordersService: OrdersService,
    private readonly policyRetriever: PolicyRetrieverService,
    private readonly actionExecutor: ActionExecutorService,
  ) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is missing');
    }

    this.ai = new GoogleGenAI({ apiKey });
    this.model = process.env.GEMINI_CHAT_MODEL ?? 'gemini-3.5-flash-lite';
  }

  private buildPolicyQuery(
    message: string,
    classification: IntentClassification,
    order: OrderRecord | null,
  ): string {
    const parts = [
      `Intent: ${classification.intent}`,
      `Sentiment: ${classification.sentiment}`,
      message,
    ];
    if (order) {
      parts.push(
        `Category: ${order.category}, Status: ${order.status}, Amount INR: ${order.amountInr}, Prior refunds: ${order.priorRefundsCount}`,
      );
    }
    return parts.join(' | ');
  }

  private formatPoliciesForPrompt(chunks: RetrievedPolicyChunk[]): string {
    if (chunks.length === 0) {
      return 'No matching policy chunks found in database.';
    }

    return chunks
      .map(
        (c, idx) =>
          `[${idx + 1}] ${c.docName} — ${c.sectionTitle} (similarity: ${c.similarity.toFixed(3)})\n${c.content}`,
      )
      .join('\n\n---\n\n');
  }

  async evaluate(params: {
    message: string;
    orderId?: string;
    history?: ChatMessage[];
    sessionOrderId?: string | null;
  }): Promise<EscalationEvaluationResult> {
    const history = params.history ?? [];

    const classification = await this.intentClassifier.classify(
      params.message,
      params.orderId,
      history,
      params.sessionOrderId,
    );

    const order = classification.orderId
      ? await this.ordersService.findByOrderId(classification.orderId)
      : null;

    // Short follow-ups ("it arrived torn") carry no policy keywords, so retrieve on the recent customer turns together.
    const recentCustomerText = [
      ...history.filter((m) => m.role === 'user').map((m) => m.content),
      params.message,
    ]
      .slice(-3)
      .join(' ');
    const policyQuery = this.buildPolicyQuery(
      recentCustomerText,
      classification,
      order,
    );
    const chunks = await this.policyRetriever.retrieveRelevantChunks(
      policyQuery,
      { topK: 5, minSimilarity: 0.3 },
    );

    const prompt = [
      'You are an enterprise refund and customer support agent talking with a customer over several turns.',
      'Evaluate the conversation, order record, and retrieved policy excerpts strictly against the stated policy rules. Write customerReply as a short, warm, direct message to the customer.',
      'Choose "needs_more_info" (escalate: false, refundAmountInr: null) when the customer only greets you, asks a general question, or has not yet given the facts needed to apply the refund rules: an Order ID (when none appears in the conversation or the order was not found) or what went wrong with the item. In customerReply ask specifically for the missing detail(s), for example the Order ID like ORD-1001 and what went wrong.',
      'Choose "escalate_to_human" (escalate: true) ONLY when (1) sentiment is abusive_or_hostile, or (2) the customer explicitly demands a human manager or supervisor or threatens legal or chargeback action, or (3) all required facts are known and a specific policy rule requires specialist review (for example order value above the auto-approval cap, repeat refund abuse, conflicting policy rules, or a disputed or undelivered order). Never escalate merely because information is missing.',
      'Choose "approve_refund", "partial_refund_or_exchange" or "deny_refund" once the Order ID and the issue are established across the conversation and the policy rules clearly determine the outcome.',
      'If a decision was already made earlier in the conversation (see the decision tags in the transcript) and the customer asks a follow-up such as how long a refund takes or why it was denied, answer it from the policies and repeat that same decision so nothing is processed twice.',
      'Use INR (₹) for any refundAmountInr.',
      `Current Date: ${new Date().toISOString()}`,
      history.length > 0
        ? `Conversation so far:\n${formatTranscript(history)}`
        : '',
      `Intent & Sentiment Classification of the latest message:\n${JSON.stringify(classification, null, 2)}`,
      `Order Record:\n${order ? JSON.stringify(order, null, 2) : 'Not found / not provided'}`,
      `Retrieved Policy Rules:\n${this.formatPoliciesForPrompt(chunks)}`,
      `Latest Customer Message:\n${params.message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const response = await this.ai.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: this.decisionResponseSchema,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error('Empty response from Gemini policy escalation agent');
    }

    const parsedJson: unknown = JSON.parse(rawText);
    const decision = PolicyDecisionSchema.parse(parsedJson);

    const execution = await this.actionExecutor.executeAndLog({
      message: params.message,
      classification,
      order,
      decision,
      alreadyExecuted: wasAlreadyExecuted(
        history,
        order?.orderId ?? null,
        decision.decision,
      ),
    });

    return {
      classification,
      order,
      retrievedPolicies: chunks.map((c) => ({
        docName: c.docName,
        sectionTitle: c.sectionTitle,
        similarity: c.similarity,
      })),
      decision,
      execution,
    };
  }
}
