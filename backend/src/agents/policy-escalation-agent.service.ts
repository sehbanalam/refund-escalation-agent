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
} from './intent-classifier.service';
import {
  ActionExecutorService,
  ExecutedActionSummary,
} from './action-executor.service';

export const PolicyDecisionSchema = z.object({
  decision: z.enum([
    'approve_refund',
    'partial_refund_or_exchange',
    'deny_refund',
    'escalate_to_human',
  ]),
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
        enum: [
          'approve_refund',
          'partial_refund_or_exchange',
          'deny_refund',
          'escalate_to_human',
        ],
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
  }): Promise<EscalationEvaluationResult> {
    const classification = await this.intentClassifier.classify(
      params.message,
      params.orderId,
    );

    const targetOrderId = classification.orderId ?? params.orderId ?? null;
    const order = targetOrderId
      ? await this.ordersService.findByOrderId(targetOrderId)
      : null;

    const policyQuery = this.buildPolicyQuery(
      params.message,
      classification,
      order,
    );
    const chunks = await this.policyRetriever.retrieveRelevantChunks(
      policyQuery,
      { topK: 5, minSimilarity: 0.3 },
    );

    const prompt = [
      'You are a deterministic enterprise refund and customer support escalation decision agent.',
      'Evaluate the customer message, order record, and retrieved policy excerpts strictly against the stated policy rules.',
      'Escalate (escalate: true, decision: "escalate_to_human") whenever policies conflict, sentiment is abusive_or_hostile, order details are ambiguous/missing when required for a refund decision, or a rule explicitly requires human review.',
      'Use INR (₹) for any refundAmountInr.',
      `Current Date: ${new Date().toISOString()}`,
      `Intent & Sentiment Classification:\n${JSON.stringify(classification, null, 2)}`,
      `Order Record:\n${order ? JSON.stringify(order, null, 2) : 'Not found / not provided'}`,
      `Retrieved Policy Rules:\n${this.formatPoliciesForPrompt(chunks)}`,
      `Customer Message:\n${params.message}`,
    ].join('\n\n');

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
