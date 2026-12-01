import { Injectable, NotFoundException } from '@nestjs/common';
import { ChatMessage, ChatSession, SessionStatus } from './chat-session.model';
import { ChatSessionsService } from './chat-sessions.service';
import {
  EscalationEvaluationResult,
  PolicyDecision,
  PolicyEscalationAgentService,
} from './policy-escalation-agent.service';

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

export function deriveSessionStatus(decision: PolicyDecision): SessionStatus {
  if (decision.decision === 'needs_more_info') return 'OPEN';
  return decision.escalate || decision.decision === 'escalate_to_human'
    ? 'ESCALATED'
    : 'RESOLVED';
}

@Injectable()
export class ChatService {
  constructor(
    private readonly sessions: ChatSessionsService,
    private readonly escalationAgent: PolicyEscalationAgentService,
  ) {}

  private async requireSession(sessionId: string): Promise<ChatSession> {
    const session = await this.sessions.findById(sessionId);
    if (!session) {
      throw new NotFoundException(`Chat session not found: ${sessionId}`);
    }
    return session;
  }

  async getSession(sessionId: string): Promise<ChatSessionSnapshot> {
    const session = await this.requireSession(sessionId);
    return {
      sessionId: session.sessionId,
      sessionStatus: session.status,
      orderId: session.orderId,
      messages: session.messages,
    };
  }

  async handleMessage(params: {
    sessionId?: string;
    message: string;
    orderId?: string;
  }): Promise<ChatTurnResult> {
    const session = params.sessionId
      ? await this.requireSession(params.sessionId)
      : await this.sessions.create();

    const result = await this.escalationAgent.evaluate({
      message: params.message,
      orderId: params.orderId,
      history: session.messages,
      sessionOrderId: session.orderId,
    });

    const linkedOrderId = result.order?.orderId ?? null;
    const messages: ChatMessage[] = [
      ...session.messages,
      {
        role: 'user',
        content: params.message,
        timestamp: new Date().toISOString(),
      },
      {
        role: 'assistant',
        content: result.decision.customerReply,
        timestamp: new Date().toISOString(),
        decisionTag: result.decision.decision,
        orderId: linkedOrderId,
      },
    ];
    const sessionStatus = deriveSessionStatus(result.decision);

    await this.sessions.save({
      sessionId: session.sessionId,
      orderId: linkedOrderId ?? session.orderId,
      status: sessionStatus,
      messages,
    });

    return {
      ...result,
      sessionId: session.sessionId,
      sessionStatus,
      messages,
    };
  }
}
