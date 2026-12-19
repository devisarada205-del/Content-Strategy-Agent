# Meridian API Documentation

Base URL: `/api`

## Authentication & Authorization
All endpoints except `GET /api/health` require a valid Firebase ID token:
```
Authorization: Bearer <firebase_id_token>
```
Workspace endpoints enforce role-based access control:
- `viewer`: read access (`GET`, `POST /memory/recall`)
- `editor`: create/update/delete content, metrics, brand voice, memory retain/reflect, strategies, topic feedback
- `owner`: update/delete workspace, add/modify team members

## Response Envelope
Success:
```json
{ "data": { ... }, "meta": { "page": 1, "limit": 10, "total": 24, "totalPages": 3 } }
```
Error:
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Human readable message", "details": [...] } }
```

## Endpoints

### System & Account
- `GET /api/health` — Returns `{ status: "ok", memoryMode: "builtin" | "external", timestamp }`.
- `GET /api/me` — Current user profile and accessible workspaces with roles.

### Workspaces & Team
- `GET /api/workspaces` — List user's brand workspaces.
- `POST /api/workspaces` — Body: `{ name, industry, description?, seedDemo? }`. Returns `201`.
- `PATCH /api/workspaces/:wsId` — Owner only. Update workspace metadata.
- `DELETE /api/workspaces/:wsId` — Owner only. Cascade deletes workspace records.
- `POST /api/workspaces/:wsId/seed-demo` — Editor+. Loads Fieldnote Press demo data into an empty workspace (`409` if populated).
- `GET /api/workspaces/:wsId/members` — List workspace members.
- `POST /api/workspaces/:wsId/members` — Owner only. Body: `{ email, role }`. Adds an existing Meridian user.
- `PATCH /api/workspaces/:wsId/members/:memberId` — Owner only. Body: `{ role }`.

### Brand Voice
- `GET /api/workspaces/:wsId/voice` — Active voice profile and full version history.
- `PUT /api/workspaces/:wsId/voice` — Editor+. Creates a new active version and auto-retains a `voice_rule` memory.

### Overview, Content & Metrics
- `GET /api/workspaces/:wsId/overview` — Workspace KPIs, channel performance breakdown, top performers, active beliefs, recent strategy runs.
- `GET /api/workspaces/:wsId/content?page=1&limit=10&channel=&status=&q=` — Paginated content list with latest metrics and weighted engagement rate.
- `POST /api/workspaces/:wsId/content` — Editor+. Creates content item and auto-retains structured facts into Hindsight.
- `GET /api/workspaces/:wsId/content/:id` — Item detail, engagement snapshots, and linked memories.
- `PATCH /api/workspaces/:wsId/content/:id` — Editor+. Update content item.
- `DELETE /api/workspaces/:wsId/content/:id` — Editor+. Delete content item.
- `POST /api/workspaces/:wsId/content/:id/metrics` — Editor+. Log engagement snapshot and auto-retain performance experience.
- `POST /api/workspaces/:wsId/content/import` — Editor+. Batch import up to 100 validated rows (`{ rows: [...] }`).

### Hindsight Persistent Memory
- `GET /api/workspaces/:wsId/memory?page=1&limit=10&kind=&q=&includeSuperseded=false` — Paginated memory entries, tracked entities, and active engine mode.
- `POST /api/workspaces/:wsId/memory/retain` — Editor+. Extract and persist structured memory facts (`{ title, content, memoryKind, tags?, eventAt? }`).
- `POST /api/workspaces/:wsId/memory/recall` — Viewer+. Hybrid recall query (`{ query, limit?, kinds?, recencyDays?, includeSuperseded? }`) returning ranked memories with signal breakdown (`semantic`, `keyword`, `entity`, `recency`) and matched entities.
- `POST /api/workspaces/:wsId/memory/reflect` — Editor+. Synthesize active memories into updated `performance_belief` records and mark contradicted hypotheses as superseded.
- `DELETE /api/workspaces/:wsId/memory/:id` — Editor+. Delete a memory entry.

### Strategy Agent & Evolution Demo
- `GET /api/workspaces/:wsId/strategies?page=1&limit=20` — Paginated strategy runs and topics.
- `GET /api/workspaces/:wsId/strategies/:runId` — Full strategy run, recalled evidence, and topic recommendations.
- `POST /api/workspaces/:wsId/strategies/generate` — Editor+. Generate strategy (`{ goal, channels, timeframe, audienceFocus?, useMemory?, label? }`).
- `POST /api/workspaces/:wsId/strategies/demo-evolution` — Editor+. Generate paired Cold Start (no memory) vs. Memory-Grounded runs for live comparison.
- `PATCH /api/workspaces/:wsId/strategies/topics/:topicId` — Editor+. Update topic status/schedule/feedback note (`accepted`/`rejected`/notes are automatically retained to Hindsight memory).
