# Architecture — Target boundaries and implementation phases

**Status:** High-level architecture approved; concrete tooling and schemas are implementation proposals.

## Target deployment (after M1)

```mermaid
flowchart TB
  User[Mobile/Desktop PWA] -->|HTTPS| Caddy[Caddy: static PWA + reverse proxy]
  CI[GitHub Actions] --> GHCR[GHCR: immutable commit-SHA images]
  GHCR -. manual SSH deployment .-> VPS[VPS: Docker Compose]
  subgraph VPS
    Caddy --> API[Fastify API]
    API --> DB[(PostgreSQL; internal Docker network)]
  end
  API -->|server-side credentials| STT[STT API]
  API --> LLM[LLM API]
  API --> TTS[TTS API]
  DB -. encrypted offsite backup .-> Store[External backup storage]
```

The CI runner builds containers off-server; Docker Compose on the VPS **pulls** images. A single VPS is not high availability.

## Repository structure (target)

```text
ai-speaking-companion/
├── apps/
│   ├── web/                 # React + Vite; static artifacts, PWA later
│   └── api/                 # Fastify; business logic + AI orchestration later
├── packages/
│   └── shared/              # contracts and schemas without side effects
├── infra/
│   ├── compose.yaml         # introduced by later M1 issue
│   ├── Caddyfile            # introduced by later M1 issue
│   └── scripts/             # deploy and backup scripts later
├── docs/
│   ├── product/
│   ├── architecture/
│   ├── decisions/
│   └── issues/
├── .github/
│   └── workflows/           # CI/build/deploy in later issues
├── AGENTS.md
├── pnpm-workspace.yaml
└── README.md
```

For **M1-001**, implement only `apps/web`, `apps/api`, `packages/shared`, root workspace tooling and foundation docs. Do not add placeholder infrastructure that claims working deployment.

## Dependency rules

- `apps/web` → `packages/shared`; never import `apps/api` or server-only modules.
- `apps/api` → `packages/shared`; never import `apps/web`.
- `packages/shared` → no app packages, database client, Node-only APIs or provider SDKs.
- Future provider adapters live inside the backend; core application logic refers to interfaces, not SDK types.
- Browser must never see API provider keys or database credentials.

## Voice session (future)

1. Authorized user submits bounded audio with stable `(sessionId, turnId)`.
2. Persist status and transcribe using STT adapter.
3. Build bounded context from recent turns, profile and relevant learning notes.
4. Produce a learner-appropriate response using LLM adapter.
5. Generate audio using TTS adapter; return text if TTS fails.
6. Save turn state, usage, progress as appropriate. Do not duplicate work on retries.

Suggested statuses (not finalized schema): `received`, `transcribed`, `replied`, `audio_ready`, `failed`. Durable recording and idempotency are handled in later milestones.

## Data/security boundaries (future)

- Every session, transcript and note scoped to authenticated `userId`.
- Do not store raw audio long-term by default; ephemeral upload cleanup even on failure.
- No public registration in MVP.
- HTTPS and secure session cookies; authz checks on every user-owned resource.
- PostgreSQL not published to Internet; secrets backend-only; avoid logs of transcripts and secrets.
- Backups encrypted, stored offsite, with periodic restore verification.

## Infrastructure constraints

- VPS memory 2 GB: avoid image builds and heavy E2E test runners on server.
- External APIs perform AI inference; no local models, Redis, vector DB or Kubernetes in MVP.
- Build and testing on GitHub-hosted runners; deploy only after explicit human approval.
- Test mobile microphone and speaker behavior under HTTPS on a real device.

## Decisions pending implementation

Exact versions, backend persistence and sessions, audio codec/upload sizing, STT/LLM/TTS model IDs, prompt contracts, token budgets and price limits, backup destination and retention, PWA service worker behavior, monitoring tool, detailed deployment/rollback sequence, database migrations.
