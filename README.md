# Meridian — Content Strategy Agent

Meridian is a full-stack, multi-brand Content Strategy Agent powered by **Hindsight persistent memory** (`retain`, `recall`, `reflect`), **PostgreSQL on Cloud SQL**, and **Gemini (`gemini-helium`)**. It remembers published content, audience engagement, brand voice rules, and team feedback so future content strategies and topic recommendations measurably improve over repeated interactions.

## Architecture

- **Frontend**: React 19, Vite, Tailwind CSS v4, Recharts, TypeScript.
- **Backend**: Node.js + Express 4 (`server.ts`), Zod v4 validation, Helmet, origin-aware CORS, rate limiting, and structured request logging.
- **Database**: PostgreSQL (Cloud SQL) via Drizzle ORM (`src/db/schema.ts`) using parameterized queries and discrete `SQL_*` environment variables.
- **Authentication & RBAC**: Firebase Authentication (Google Sign-In) with cryptographic server-side ID token verification and workspace-level roles (`owner`, `editor`, `viewer`).
- **Persistent Memory (Hybrid Hindsight Adapter)**:
  - Connects to an external Hindsight REST server or Hindsight Cloud when `HINDSIGHT_API_URL` (and optional `HINDSIGHT_API_KEY`) is configured.
  - Automatically falls back to Meridian's built-in PostgreSQL-backed Hindsight-compatible engine implementing **Retain** (structured fact extraction & entity linking), **Recall** (hybrid keyword, trigram semantic, entity-graph, and temporal recency ranking), and **Reflect** (belief synthesis and superseding revision history).
- **AI Reasoning**: Server-side `@google/genai` Interactions API using `gemini-helium` with strict JSON `response_format` schemas.

## Environment Variables

Copy `.env.example` and configure your values:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes | Server-side Gemini API key (never exposed to browser). |
| `APP_URL` | Yes | Hosted application URL used for CORS allowlisting. |
| `SQL_HOST` | Yes | Cloud SQL Unix socket path or PostgreSQL host. |
| `SQL_USER` | Yes | Application database username. |
| `SQL_PASSWORD` | Yes | Application database password. |
| `SQL_DB_NAME` | Yes | PostgreSQL database name. |
| `SQL_ADMIN_USER` | Dev | Admin user for Drizzle schema pushes (`drizzle.config.ts`). |
| `SQL_ADMIN_PASSWORD` | Dev | Admin password for Drizzle schema pushes. |
| `HINDSIGHT_API_URL` | Optional | Base URL of external Hindsight server / Hindsight Cloud. |
| `HINDSIGHT_API_KEY` | Optional | Bearer token for external Hindsight API. |
| `CORS_ALLOWED_ORIGINS` | Optional | Additional comma-separated allowed origins. |

## Scripts

```bash
npm run dev      # Run Express + Vite dev server on port 3000
npm run lint     # TypeScript type-check (tsc --noEmit)
npm test         # Run unit tests (node:test via tsx)
npm run build    # Build production frontend bundle to dist/
npm start        # Run production Express server serving dist/ and /api/*
```

## Live Demo & Proof of Memory Improvement

1. Sign in with Google.
2. Create a brand workspace with **"Load Fieldnote Press sample data"** checked (seeds 12 published posts across Blog, LinkedIn, X, Newsletter, and YouTube, engagement snapshots, brand voice v1, and 7 retained Hindsight memories).
3. Open **Hindsight Memory → Recall Lab** and query `"Which LinkedIn formats drive the highest saves and conversions?"` to inspect hybrid scoring signals (`kw`, `sem`, `ent`, `rec`) and matched entities.
4. Open **Strategy Studio** and click **Compare Before vs. After Memory** to generate two strategies for the exact same goal:
   - **Before Memory (Cold Start)**: generic channel suggestions with zero citations.
   - **After Hindsight Recall (Memory-Grounded)**: concrete formats (e.g., 7-slide LinkedIn tactical carousels, blog teardown playbooks), voice alignment, explicit avoidance of underperforming predictions, and inline `#memoryId` citations.
5. Click **Accept**, **Note**, or **Reject** on any topic — feedback is immediately retained into Hindsight so subsequent runs adapt.
6. Run **Hindsight Memory → Reflect & Evolve** to synthesize updated performance beliefs and mark contradicted older assumptions as superseded.

## Deployment Guidance

- **Google Cloud Run** (recommended): Build with `npm run build`, run `npm start` on port `3000`, mount Cloud SQL socket, and inject `SQL_*` and `GEMINI_API_KEY` via Secret Manager.
- **Render / Railway**: Provision a managed PostgreSQL instance, map discrete `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` variables, push schema with `npx drizzle-kit push --config=src/db/drizzle.config.ts --force`, and optionally attach a self-hosted Hindsight Docker container via `HINDSIGHT_API_URL`.

## Manual QA Checklist

- [ ] Sign in with Google; verify unauthenticated API requests return `401`.
- [ ] Create two brand workspaces and verify content/memories never leak across them.
- [ ] Add a published post and confirm toast reports retained Hindsight memory count.
- [ ] Log engagement metrics (rejects negative numbers and open rates > 100%).
- [ ] Bulk import CSV preview validates malformed rows before submission.
- [ ] Update Brand Voice and verify a new version appears in history and memory bank.
- [ ] Run Recall Lab with keyword/entity queries and verify signal breakdown scores.
- [ ] Run Reflect & Evolve and verify superseded belief history toggle works.
- [ ] Run Before vs. After comparison and export a Markdown brief.
- [ ] Accept/Reject a topic with a feedback note and confirm it appears in Browse Bank.
- [ ] Verify mobile responsive drawer, loading skeletons, empty states, and error retry banners.

## Known Limitations & Future Improvements

- External social analytics (LinkedIn, X, YouTube Studio, ESPs) are ingested manually or via CSV/JSON rather than live OAuth polling.
- Built-in recall uses hybrid keyword, trigram, entity-graph, and recency scoring; attaching a dedicated Hindsight server (`HINDSIGHT_API_URL`) adds full vector embeddings and multi-hop graph consolidation.
- Team invitations currently add existing Meridian accounts by email; automated email invites can be added next.
- An interactive monthly calendar grid for scheduled `strategy_topics` is planned for the next release.
