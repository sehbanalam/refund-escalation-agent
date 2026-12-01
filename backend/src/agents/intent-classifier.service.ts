import { Injectable } from '@nestjs/common';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import { z } from 'zod';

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
  ): Promise<IntentClassification> {
    const prompt = [
      'Classify the customer support message accurately for refund and escalation routing.',
      'Extract an order ID like ORD-1001 if present; otherwise set orderId to null.',
      'Keep summary under 25 words.',
      explicitOrderId ? `Context order ID hint: ${explicitOrderId}` : '',
      `Customer message:\n${message}`,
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
      orderId: validated.orderId ?? explicitOrderId ?? null,
    };
  }
}
