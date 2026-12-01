-- Enable pgvector extension for policy document embeddings
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Orders table (source of truth for order status, delivery dates, and amounts)
CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  customer_email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  items JSONB NOT NULL, -- e.g. [{"sku":"SKU-1","name":"Cotton Shirt","category":"apparel","qty":1,"unit_price":1299}]
  total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL CHECK (status IN ('PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
  delivered_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Policy chunks table for grounded RAG over return/escalation policies
CREATE TABLE IF NOT EXISTS policy_chunks (
  chunk_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_name TEXT NOT NULL,
  section_title TEXT NOT NULL,
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding VECTOR(768) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_policy_chunks_embedding
  ON policy_chunks USING hnsw (embedding vector_cosine_ops);

-- 3. Chat sessions and messages
CREATE TABLE IF NOT EXISTS chat_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  active_case_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Multi-turn chatbot state (the backend also applies this on boot, so it is idempotent here).
ALTER TABLE chat_sessions
  ADD COLUMN IF NOT EXISTS order_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'OPEN',
  ADD COLUMN IF NOT EXISTS messages JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS chat_messages (
  message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES chat_sessions(session_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session_created
  ON chat_messages(session_id, created_at);

-- 4. Support cases (tracks intent, sentiment, escalation state, and idempotency)
CREATE TABLE IF NOT EXISTS support_cases (
  case_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES chat_sessions(session_id) ON DELETE CASCADE,
  order_id TEXT NULL REFERENCES orders(order_id),
  intent TEXT NOT NULL,
  sentiment TEXT NOT NULL,
  urgency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'OPEN',
      'NEEDS_INFO',
      'AUTO_RESOLVED',
      'AWAITING_APPROVAL',
      'ESCALATED_APPROVED',
      'REJECTED'
    )
  ),
  escalation_reason TEXT NULL,
  policy_citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add foreign key after support_cases exists
ALTER TABLE chat_sessions
  DROP CONSTRAINT IF EXISTS fk_chat_sessions_active_case;

ALTER TABLE chat_sessions
  ADD CONSTRAINT fk_chat_sessions_active_case
  FOREIGN KEY (active_case_id) REFERENCES support_cases(case_id) ON DELETE SET NULL;

-- 5. Refunds table (unique order_id & case_id prevent duplicate refunds at DB level)
CREATE TABLE IF NOT EXISTS refunds (
  refund_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL UNIQUE REFERENCES support_cases(case_id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(order_id),
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  approved_by TEXT NOT NULL CHECK (approved_by IN ('SYSTEM_AUTO', 'HUMAN_ADMIN')),
  status TEXT NOT NULL DEFAULT 'PROCESSED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Auditable step-by-step agent trace log
CREATE TABLE IF NOT EXISTS agent_traces (
  trace_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES chat_sessions(session_id) ON DELETE CASCADE,
  case_id UUID NULL REFERENCES support_cases(case_id) ON DELETE SET NULL,
  step_order INT NOT NULL,
  agent_name TEXT NOT NULL,
  input_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  guardrail_result JSONB NULL,
  latency_ms INT NOT NULL CHECK (latency_ms >= 0),
  tokens_used INT NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'BLOCKED', 'ESCALATED', 'ERROR')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_traces_case_step
  ON agent_traces(case_id, step_order);