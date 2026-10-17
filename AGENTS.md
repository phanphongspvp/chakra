# Coding-agent instructions — AI Speaking Companion

Read `docs/product/PROJECT-BLUEPRINT.md`, `docs/architecture/ARCHITECTURE.md`, and the active `docs/issues/*.md` **before changing code**.

## Authority and scope

1. Treat approved blueprint decisions as constraints, not optional suggestions.
2. Implement **only the active issue**. Do not pre-build auth, PostgreSQL, voice APIs or production deployment in M1-001.
3. When the issue lacks a minor detail, make the smallest maintainable choice and document it. For consequential changes, propose an ADR; never silently rewrite approved decisions.
4. Do not merge PRs, deploy, alter billing, rotate secrets or run destructive database actions without explicit human approval.

## Architecture conventions

- TypeScript in strict mode. Keep layers and workspace imports one-directional.
- Web imports shared contracts, never backend code. API imports shared contracts, never UI code. Shared package must remain runtime-portable and side-effect-free.
- Prefer explicit request/response schemas and validated boundaries (Zod is the proposed default).
- Keep business logic outside HTTP handlers; provider SDK calls behind adapters in later issues.
- Prefer minimal dependencies and observable errors to abstract frameworks.
- Do not introduce queues, Redis, Kubernetes, vector DB or multi-agent runtime without a dedicated approved decision.

## Security and privacy

- Never embed or commit credentials, actual `.env`, cookies, access tokens, or user audio/transcripts in fixtures or logs.
- All future authenticated reads/writes must verify resource ownership.
- Do not assume transcript equals literal pronunciation; STT can misrecognize learner speech.
- Avoid automatic retry of non-idempotent or chargeable operations without a stable idempotency strategy.
- Never expose provider API calls directly from PWA client code.

## Testing and delivery

- Every change should be supported by tests appropriate to its risk. M1-001: health endpoint test and minimal web/API connectivity checks.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` must work from repository root and pass.
- Avoid paid live AI calls in ordinary CI; use mocks for deterministic tests.
- Update docs when interfaces or commands change; report exactly what was run and what was not verified.
- Keep PRs small and write a summary, screenshots only if UI materially changes, plus test evidence and known limitations.

## Definition of done for an issue

Acceptance criteria satisfied; no secret exposure; relevant checks pass; docs updated; human review requested. Never label tests as passed unless executed.
