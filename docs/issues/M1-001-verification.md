# M1-001 — Implementation and verification

**Date:** 2026-10-17  
**Status:** Implementation verified locally; human code/ADR review and PR pending.

## Delivered

- pnpm workspace with `apps/web` (React/Vite), `apps/api` (Fastify) and `packages/shared` (Zod contract).
- Strict TypeScript, ESLint, Vitest, exact direct dependency pins and a frozen lockfile.
- A responsive placeholder titled **AI Speaking Companion** fetching `/api/health` through the Vite proxy. Loading, healthy, unavailable, timeout and manual recovery are implemented.
- `GET /health` returns HTTP 200 with `{"status":"ok"}`. Both apps consume `healthResponseSchema` from `@companion/shared`; `HealthResponse` is inferred from the schema.
- Root development/check/build commands, optional nonsecret environment example and setup/troubleshooting documentation.

See [README](../../README.md) for the file tree and commands, and [ADR-001](../decisions/ADR-001-foundation.md) for implementation choices pending review. The approved blueprint and architecture constraints were retained.

## Executed checks

Environment: Linux, Node **24.7.0**, pnpm **10.18.2**.

| Command/check | Observed result |
| --- | --- |
| `pnpm install --store-dir /tmp/chakra-pnpm-store` | Passed; 243 packages installed from the public registry, no credentials |
| `pnpm lint` | Passed across all three workspaces and root ESLint config |
| `pnpm typecheck` | Passed, including test files and Vite config |
| `pnpm test` | Passed: shared 5, API 1, web 8; **14 passed, 0 failed** |
| `pnpm build` | Passed; shared ESM/types, API JavaScript and static web output produced |
| `pnpm dev` | Shared watcher, API watcher and Vite ran together; both local HTTP services responded |
| `curl -fi http://127.0.0.1:3000/health` | HTTP 200, JSON `{"status":"ok"}` |
| `curl -fi http://127.0.0.1:5173/api/health` | HTTP 200, JSON `{"status":"ok"}` through the real proxy |
| Inspect API/shared build output | API `app.js` / `server.js`; shared `index.js` / `index.d.ts`; test files excluded |
| Source credential-pattern check | No obvious provider token/private-key patterns found; no actual `.env` files present |

The test totals were additionally confirmed using Vitest JSON reports (`vitest run --reporter=json --outputFile=…`) for each workspace. Tests use Fastify injection and mocked fetch, without live provider requests.

A separate source copy at `/tmp/chakra-m1-001-clean-mzdfmten` excluded `node_modules`, `dist`, local `.env` and Git metadata. The following commands also passed there:

```bash
pnpm install --offline --frozen-lockfile --store-dir /tmp/chakra-pnpm-store
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

This verifies clean artifact/dependency setup with cached packages and the recorded lockfile. The first install downloaded packages from the registry.

The environment initially blocked npm DNS access, the tsx IPC socket and esbuild’s postinstall subprocess inside the sandbox. Installation and local runtime checks succeeded with execution outside that sandbox.

## Browser evidence

Chrome **152.0.7977.82**, controlled with an already available Playwright installation; no browser automation dependency was added to the repository.

| Viewport | Healthy API | Connection failure | Manual recovery | Layout/runtime |
| --- | --- | --- | --- | --- |
| Desktop 1440 × 900 | API connected | API unavailable | API connected after “Check again” | No horizontal overflow or page exception |
| Mobile 375 × 812 | API connected | API unavailable | API connected after “Check again” | No horizontal overflow or page exception |

The healthy state and recovery used the running API and Vite proxy. For failure, browser request interception aborted `/api/health` with `connectionrefused`; removing interception and clicking “Check again” restored connectivity. This emulates a network failure without terminating unrelated processes. Screenshots were visually inspected for both viewport sizes.

- [Desktop healthy state](evidence/M1-001-desktop.png)
- [Mobile healthy state](evidence/M1-001-mobile.png)
- [Mobile unavailable state](evidence/M1-001-unavailable.png)

The five-second timeout, HTTP errors, malformed JSON, invalid response schema and request cancellation on unmount were verified in automated DOM tests. Browser checks did not cover real mobile hardware, voice or installation as a PWA; those features are outside this issue.

## Review and remaining limitations

- Human review of M1-001 code and ADR-001 is requested. The issue is not marked fully done before that review.
- The original directory had no usable Git metadata. On the user's subsequent request, `git init --initial-branch=main` initialized a local repository. Git status, source files and ignore rules were verified. A remote and PR remain pending. No merge or deployment was attempted.
- No auth, database, provider API, audio feature, PWA installation, infrastructure or CI/deploy pipeline was introduced. Continue those only through their approved subsequent issues.
- Build artifacts are local and ignored. Static preview does not proxy the API; use `pnpm dev` for this issue’s end-to-end local workflow.
- Browser automation used the current environment’s cached tooling; the portable, repository-provided regression checks are the Vitest tests and documented manual browser procedure.

Please review the code, [foundation choices](../decisions/ADR-001-foundation.md) and screenshots before accepting M1-001. Deployment still requires separate explicit approval under the project rules.
