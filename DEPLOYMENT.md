# Deployment

Backend (NestJS + Fastify) on Render, frontend (Angular) on Vercel, database on Supabase.

## 0. Before you push

- `frontend/` has its own nested `.git`. Pushing the root as a monorepo records `frontend` as an empty gitlink, and Vercel finds no files. Either remove `frontend/.git` (after copying anything you need from its history) or deploy `frontend/` from its own repo.
- `backend/.env` holds real secrets. The root `.gitignore` excludes it. Use `backend/.env.example` as the key list.

## 1. Backend on Render

One-time database setup, from your machine, against Supabase:

1. Run `supabase/schema.sql` and `supabase/seed.sql` in the Supabase SQL editor.
2. Ingest the policy documents: `cd backend && npm run ingest:policies` (reads `backend/.env` and `../policies`).

Deploy: Render dashboard → New → Blueprint → select the repo (it reads `render.yaml`), or create a Web Service manually with:

| Setting | Value |
|---|---|
| Root Directory | `backend` |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm run start:prod` |
| Health Check Path | `/api/health` |

`--include=dev` is required: Render sets `NODE_ENV=production` during the build, which would otherwise skip `@nestjs/cli` and `typescript`.

Environment variables:

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22` |
| `DATABASE_URL` | Supabase **Session Pooler** URI, port `5432` (SSL is enabled in code) |
| `GEMINI_API_KEY` | your key |
| `GEMINI_CHAT_MODEL` | `gemini-3.5-flash-lite` |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` |
| `GEMINI_EMBEDDING_DIMENSIONS` | optional, default `768` |
| `CORS_ORIGIN` | optional, comma-separated. Unset allows all origins. `http://localhost:4200` is always allowed. |

`PORT` is injected by Render. The app fails fast at boot if `DATABASE_URL` or `GEMINI_API_KEY` is missing.

## 2. Verify the backend

Replace the host with your service URL (the free plan cold-starts, so the first call can take ~30s):

```bash
curl https://<service>.onrender.com/api/health            # 200 {"status":"ok","database":"connected",...}
curl https://<service>.onrender.com/api/escalation/orders # 200 JSON array
curl https://<service>.onrender.com/api/escalation/logs   # 200 JSON array
```

`/api/health` queries the database only. It makes no Gemini call.

## 3. Frontend on Vercel

1. Set `apiBaseUrl` in `frontend/src/environments/environment.prod.ts` to `https://<service>.onrender.com/api` (keep `/api`).
2. Vercel → Add New Project → import the repo. Set **Root Directory** to `frontend`. `frontend/vercel.json` supplies the build command, output directory (`dist/frontend/browser`) and the SPA rewrite.
3. Deploy. Optionally set `CORS_ORIGIN` on Render to your Vercel URL(s), then redeploy the backend.

## 4. End-to-end smoke test

Open the Vercel URL and check:

1. The orders list loads (network calls go to `.onrender.com/api/escalation/orders`, no CORS errors in the console).
2. Submit an evaluation for a seeded order and confirm a decision and policy citations come back (exercises Gemini and RAG).
3. The audit log view shows the new row (exercises the Supabase write).
4. Refresh on a non-root route and confirm it does not 404.
