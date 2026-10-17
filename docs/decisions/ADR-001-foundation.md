# ADR-001 — Monorepo foundation defaults

**Status:** Proposed implementation defaults, pending confirmation by first PR review.  
**Context:** The product decisions are approved, while tool-level setup has not yet been validated.

## Proposal

- Single TypeScript monorepo, pnpm workspaces.
- React + Vite for web, Fastify for API, shared package for portable contracts.
- Zod for boundary validation, Vitest for tests, ESLint for linting.
- Root scripts for `dev`, `lint`, `typecheck`, `test`, `build`.
- No heavy monorepo orchestrator initially; add one only if measurable build/developer friction warrants it.

## Rationale

Keeps agent changes reviewable, maximizes shared TypeScript tooling, supports the planned PWA/API split, and stays lightweight for early development. No need to run Node frontend server on the 2GB VPS when deployed.

## Consequences

- Shared types must not leak server dependencies into the browser.
- Local health integration needs a proxy/base URL convention.
- Future authentication, database and container deployment will be separate issues.

## M1-001 implementation choices (pending review)

- Node 24.x (minimum and tested baseline 24.7.0); pnpm 10.18.2. Exact direct dependency versions are in workspace manifests; transitive resolution is recorded in `pnpm-lock.yaml`.
- React 19.3.1, Vite 8.3.4 / React plugin 6.1.2, Fastify 5.12.7, Zod 4.6.7, TypeScript 6.0.3, ESLint 10.13.0 / typescript-eslint 8.71.2 and Vitest 5.0.5. TypeScript stays below 6.1 to match the selected typescript-eslint peer range; jsdom 27.4.0 supports the Node baseline.
- API on loopback port 3000; web on loopback port 5173 with a strict port. Vite proxies `/api/*` to the API, stripping `/api`. Optional root `.env` supplies ports; no credentials are required.
- Native pnpm recursive/parallel scripts orchestrate work. Shared ESM and declarations compile before dependent checks/startup; `tsc --watch`, `tsx watch` and Vite provide development updates. No extra task-runner dependency.
- Shared exports resolve to compiled `dist` for both apps. This keeps built backend code runnable by Node without TypeScript source aliases or a bundler. Root commands prepare shared output automatically.
- API app construction is separate from listening and signal handling, so Fastify `inject` tests need no network port. Web tests use jsdom and mocked fetch; ordinary tests make no live network or paid AI calls.
- Health UI has an explicit loading/success/unavailable state, schema validation, five-second request timeout and manual retry. This applies only to the idempotent health check, with no generalized provider retry mechanism.
- Production routing, hosting, CI, authentication, persistence and voice remain out of scope. No automatic approval of future toolchain major-version changes.
