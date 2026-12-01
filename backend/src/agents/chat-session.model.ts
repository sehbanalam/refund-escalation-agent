export type SessionStatus = 'OPEN' | 'RESOLVED' | 'ESCALATED';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  decisionTag?: string;
  // Beyond the base spec: lets duplicate-mutation checks stay correct when a session switches orders.
  orderId?: string | null;
}

export interface ChatSession {
  sessionId: string;
  orderId: string | null;
  status: SessionStatus;
  messages: ChatMessage[];
}
