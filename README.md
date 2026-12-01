# Refund & Escalation Agent

A multi-turn customer support chatbot that decides refund requests from your own return policies. It classifies each message, looks up the order, retrieves the relevant policy text, and then asks for missing details, approves, denies, or escalates to a human. A split-screen console shows what the agent did on every turn.

- **Left panel:** live telemetry (pipeline steps, intent and sentiment, matched order, retrieved policy chunks with similarity, decision and reasoning, orders table, audit logs).
- **Right panel:** the chat thread, with starter prompts, an optional Order ID field and session persistence across reloads.

Live demo (free tiers, so the first request after idle can take ~50 s):

- Frontend: https://refund-escalation-agent.vercel.app
- API: https://refund-escalation-agent-api.onrender.com/api/health

## How it works

```
message ─► intent & sentiment (Gemini) ─► order lookup (Postgres)
        ─► policy retrieval (pgvector) ─► decision (Gemini) ─► action executor
```

| Decision | Meaning | Database effect |
|---|---|---|
| `needs_more_info` | Greeting, or Order ID / issue still missing | none |
| `approve_refund` | Policy clearly allows it | order status + audit log |
| `partial_refund_or_exchange` | Policy allows a partial outcome | order status + audit log |
| `deny_refund` | Policy clearly denies it | order status + audit log |
| `escalate_to_human` | Hostile customer, legal or manager demand, or a rule needs specialist review (for example order value above the auto-approval cap) | order status + audit log |

Each conversation is stored in `chat_sessions`. A follow-up question after a decision (for example "how many days will the refund take?") is answered without processing the refund twice.

## Stack

- **Backend:** NestJS 11 on Fastify, Zod, `pg`, Google Gemini (`@google/genai`)
- **Frontend:** Angular 22 (standalone components, signals)
- **Data:** Supabase Postgres with pgvector
- **Hosting:** Render (API), Vercel (frontend)

## Repository layout

```
backend/    NestJS API (src/agents, src/orders, src/rag, src/db, src/health)
frontend/   Angular app (chat-panel, telemetry-panel)
policies/   Markdown policy documents that the agent retrieves from
supabase/   schema.sql and seed.sql
render.yaml Render blueprint for the API
```

## API

All routes are under `/api`.

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Liveness and database check (no Gemini call) |
| POST | `/escalation/chat` | One chat turn: `{ sessionId?, message, orderId? }` |
| GET | `/escalation/chat/:sessionId` | Reload a stored conversation |
| POST | `/escalation/evaluate` | Single-shot evaluation (no session) |
| GET | `/escalation/orders` | Recent orders |
| GET | `/escalation/logs` | Recent audit logs |

## Run locally

Requirements: Node 22, a Supabase project, a Gemini API key.

1. **Database:** run `supabase/schema.sql` and `supabase/seed.sql` in the Supabase SQL editor.
2. **Backend:**
   ```bash
   cd backend
   cp .env.example .env        # then fill in DATABASE_URL and GEMINI_API_KEY
   npm install
   npm run ingest:policies     # embeds ../policies into pgvector (run once)
   npm run build && npm run start:prod   # http://localhost:3000/api/health
   ```
3. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm start                   # http://localhost:4200
   ```

### Environment variables (backend)

| Variable | Notes |
|---|---|
| `DATABASE_URL` | Supabase Session Pooler URI, port 5432 |
| `GEMINI_API_KEY` | Required |
| `GEMINI_CHAT_MODEL` | Default `gemini-3.5-flash-lite` |
| `GEMINI_EMBEDDING_MODEL` | Default `gemini-embedding-001` |
| `GEMINI_EMBEDDING_DIMENSIONS` | Default `768` |
| `CORS_ORIGIN` | Optional, comma-separated. Unset allows all origins |
| `PORT` | Default `3000` |

Never commit `.env`; `.gitignore` excludes it.

## Try it

1. Click **Hi, can you help me?** The agent asks for an Order ID and writes nothing to the database.
2. Send **Yes, order ORD-1001 arrived torn.** The order is picked up from the message, policies are retrieved, and a refund is approved or escalated per policy.
3. Click **New Chat** to start over, or reload the page to see the conversation restored.

## Deploy

See [DEPLOYMENT.md](DEPLOYMENT.md) for the Render and Vercel steps and the smoke test. The frontend reads the API URL from `frontend/src/environments/environment.prod.ts`.

## Tests

```bash
cd backend && npm test
cd frontend && npm test
```
