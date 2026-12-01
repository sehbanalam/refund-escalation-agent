import { Injectable, OnModuleInit } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { ChatMessage, ChatSession, SessionStatus } from './chat-session.model';

interface ChatSessionRow {
  session_id: string;
  order_id: string | null;
  status: SessionStatus;
  messages: ChatMessage[];
}

const SELECT_COLUMNS = 'session_id, order_id, status, messages';

@Injectable()
export class ChatSessionsService implements OnModuleInit {
  constructor(private readonly db: DbService) {}

  // Idempotent: also upgrades the older chat_sessions shape (session_id + active_case_id only).
  async onModuleInit(): Promise<void> {
    await this.db.query(
      `CREATE TABLE IF NOT EXISTS chat_sessions (
         session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
         order_id TEXT NULL,
         status TEXT NOT NULL DEFAULT 'OPEN',
         messages JSONB NOT NULL DEFAULT '[]'::jsonb,
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`,
    );
    await this.db.query(
      `ALTER TABLE chat_sessions
         ADD COLUMN IF NOT EXISTS order_id TEXT NULL,
         ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'OPEN',
         ADD COLUMN IF NOT EXISTS messages JSONB NOT NULL DEFAULT '[]'::jsonb`,
    );
  }

  private toSession(row: ChatSessionRow): ChatSession {
    return {
      sessionId: row.session_id,
      orderId: row.order_id,
      status: row.status,
      messages: row.messages,
    };
  }

  async create(): Promise<ChatSession> {
    const result = await this.db.query<ChatSessionRow>(
      `INSERT INTO chat_sessions DEFAULT VALUES RETURNING ${SELECT_COLUMNS}`,
    );
    return this.toSession(result.rows[0]);
  }

  async findById(sessionId: string): Promise<ChatSession | null> {
    const result = await this.db.query<ChatSessionRow>(
      `SELECT ${SELECT_COLUMNS} FROM chat_sessions WHERE session_id = $1`,
      [sessionId],
    );
    return result.rows[0] ? this.toSession(result.rows[0]) : null;
  }

  async save(session: ChatSession): Promise<void> {
    await this.db.query(
      `UPDATE chat_sessions
       SET order_id = $2, status = $3, messages = $4::jsonb, updated_at = NOW()
       WHERE session_id = $1`,
      [
        session.sessionId,
        session.orderId,
        session.status,
        JSON.stringify(session.messages),
      ],
    );
  }
}
