import { Injectable } from '@nestjs/common';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import { z } from 'zod';
import { ChatMessage } from './chat-session.model';

export const IntentClassificationSchema = z.object({
  intent: z.enum([
    'refund_request',
    'damaged_or_wrong_item',
    'return_eligibility_inquiry',
    'escalation_complaint',
    'order_status_or_other',
  ]),
  sentiment: z.enum(['calm', 'frustrated', 'angry', 'abusive_or_hostile']),
  urgency: z.enum(['low', 'medium', 'high']),
  orderId: z.string().nullable(),
  summary: z.string(),
});

export type IntentClassification = z.infer<typeof IntentClassificationSchema>;

const ORDER_ID_PATTERN = /\bORD-\d+\b/i;
export const MAX_TRANSCRIPT_MESSAGES = 20;

export function formatTranscript(history: ChatMessage[]): string {
  return history
    .slice(-MAX_TRANSCRIPT_MESSAGES)
    .map((m) => {
      const tag = m.decisionTag ? ` [${m.decisionTag}]` : '';
      return `${m.role}${tag}: ${m.content}`;
    })
    .join('\n');
}

// Priority: ID typed in the current message, then the UI-attached ID, then the model's extraction, then the session's.
export function resolveOrderId(params: {
  message: string;
  explicitOrderId?: string;
  llmOrderId: string | null;
  sessionOrderId?: string | null;
}): string | null {
  const resolved =
    params.message.match(ORDER_ID_PATTERN)?.[0] ??
    params.explicitOrderId ??
    params.llmOrderId ??
    params.sessionOrderId ??
    null;
  return resolved ? resolved.toUpperCase() : null;
}

@Injectable()
export class IntentClassifierService {
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  private readonly geminiResponseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      intent: {
        type: Type.STRING,
        enum: [
          'refund_request',
          'damaged_or_wrong_item',
          'return_eligibility_inquiry',
          'escalation_complaint',
          'order_status_or_other',
        ],
      },
      sentiment: {
        type: Type.STRING,
        enum: ['calm', 'frustrated', 'angry', 'abusive_or_hostile'],
      },
      urgency: {
        type: Type.STRING,
        enum: ['low', 'medium', 'high'],
      },
      orderId: {
        type: Type.STRING,
        nullable: true,
      },
      summary: {
        type: Type.STRING,
      },
    },
    required: ['intent', 'sentiment', 'urgency', 'orderId', 'summary'],
  };

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is missing');
    }

    this.ai = new GoogleGenAI({ apiKey });
    this.model = process.env.GEMINI_CHAT_MODEL ?? 'gemini-3.5-flash-lite';
  }

  async classify(
    message: string,
    explicitOrderId?: string,
    history: ChatMessage[] = [],
    sessionOrderId?: string | null,
  ): Promise<IntentClassification> {
    const prompt = [
      'Classify the latest customer support message accurately for refund and escalation routing.',
      'Use the conversation so far for context: a short reply such as "yes, it arrived torn" inherits the intent of the earlier turns.',
      'Extract an order ID like ORD-1001 if present in the message or conversation; otherwise set orderId to null.',
      'Greetings and general questions are intent order_status_or_other with calm sentiment and low urgency.',
      'Keep summary under 25 words.',
      explicitOrderId ? `Context order ID hint: ${explicitOrderId}` : '',
      sessionOrderId ? `Order already linked to this session: ${sessionOrderId}` : '',
      history.length > 0
        ? `Conversation so far:\n${formatTranscript(history)}`
        : '',
      `Latest customer message:\n${message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const response = await this.ai.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: this.geminiResponseSchema,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error('Empty response from Gemini intent classifier');
    }

    const parsedJson: unknown = JSON.parse(rawText);
    const validated = IntentClassificationSchema.parse(parsedJson);

    return {
      ...validated,
      orderId: resolveOrderId({
        message,
        explicitOrderId,
        llmOrderId: validated.orderId,
        sessionOrderId,
      }),
    };
  }
}
