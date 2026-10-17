# AI Speaking Companion

A mobile-first English speaking companion. This checkout implements **M1-001: the local walking skeleton**: a React page displaying the health of a Fastify API through a shared, validated contract.

## Prerequisites

- Node.js **24.7.0 or a newer 24.x release** (`.node-version` pins the tested baseline).
- pnpm **10.18.2** (`packageManager` pins the version).
- Network access to the public npm registry for the first install. No account, credentials or AI keys required.

With Corepack available, run `corepack enable` to make the pinned pnpm available. Otherwise install pnpm 10.18.2 using your usual Node tooling.

## Install and run

From the repository root:

```bash
pnpm install
pnpm dev
```

`pnpm dev` builds the shared contract, then runs its compiler watcher, the API watcher and Vite concurrently. Use Ctrl+C to stop them.

| Service | Local URL | Expected result |
| --- | --- | --- |
| Web | http://localhost:5173 | AI Speaking Companion; “API connected” |
| API | http://localhost:3000/health | HTTP 200, `{"status":"ok"}` |
| Development proxy | http://localhost:5173/api/health | The same health response |

The browser requests `/api/health`. Vite removes `/api` and forwards the request to `127.0.0.1:3000`. No CORS plugin or production domain is needed. The page validates the response with the shared Zod schema; network errors, HTTP errors, malformed responses and a five-second timeout display “API unavailable”. “Check again” performs a manual retry.

Configuration is optional: defaults work without an `.env`. To customize the API/web ports, copy `.env.example` to `.env` at the repository root and edit it, then restart `pnpm dev`. Both services read that file; environment variables in the shell take precedence. `API_HOST` defaults to loopback; keep the API reachable on `127.0.0.1` for the local proxy. Do not place secrets in variables prefixed with `VITE_`, which are public browser configuration. Actual `.env` files are ignored.

## Validate

Run all four required checks from the root:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

- Lint: ESLint on each workspace and the root ESLint config, including import boundary restrictions.
- Typecheck: strict TypeScript, including tests and Vite configuration.
- Test: shared contract validation, Fastify `inject` health test and DOM-based web connectivity tests. No listening ports or live AI requests needed.
- Build: shared ESM/declarations, backend JavaScript and static web assets in each workspace’s `dist/` directory. Test files are excluded from API/shared output.

Builds run in dependency order. `dev`, `typecheck` and `test` build shared exports first, so they work without a previous build. The shared package contains no app imports, platform APIs or initialization side effects.

To run the built API locally:

```bash
pnpm --filter @companion/api start
```

`pnpm --filter @companion/web preview` previews built static assets only; it does **not** provide the development API proxy. Use `pnpm dev` for end-to-end local development. Production routing belongs to a later issue.

Manual connectivity checks while `pnpm dev` is running:

```bash
curl -i http://localhost:3000/health
curl -i http://localhost:5173/api/health
```

Check the page at desktop and mobile widths. To verify failure/recovery, stop `pnpm dev`, then run only `pnpm --filter @companion/web dev`; reload and confirm “API unavailable”. In another terminal run `pnpm --filter @companion/api dev`, click “Check again”, and confirm “API connected”. The shared package must already have been built by the first root command.

## Workspace

```text
apps/
  api/src/          # app factory, health route, server bootstrap and inject test
  web/src/          # responsive placeholder, health fetch and UI tests
packages/
  shared/src/       # portable healthResponseSchema and inferred HealthResponse
docs/
  architecture/     # boundaries and future implementation phases
  decisions/        # foundation choices pending human review
  issues/           # active scope and implementation evidence
  product/          # approved product blueprint
```

Both apps import `@companion/shared` through `workspace:*`. Web and API must never import one another. Zod is the shared package’s only runtime dependency. Vite/React serve the web, Fastify serves HTTP, Vitest runs tests, and pnpm orchestrates the workspace without another task runner.

## Troubleshooting

- **pnpm unavailable / engine error:** check `node --version` and `pnpm --version` against the prerequisites. Activate the pinned pnpm with Corepack if available.
- **Install fails:** check npm registry/DNS access. Reproduce CI-style resolution with `pnpm install --frozen-lockfile`; do not delete the lockfile to resolve network problems.
- **Port in use:** stop the conflicting process or change `API_PORT` / `WEB_PORT` in root `.env`. Vite uses a strict port instead of silently switching URLs; the API logs startup errors.
- **API unavailable:** check API startup logs and both curl commands above. Restart after changing ports. There are no automatic retries; use “Check again”.
- **Shared package not found after running a workspace directly:** run `pnpm --filter @companion/shared build`, or use the root scripts, which prepare it automatically.
- **Cannot open a PR:** Git is initialized locally on `main`. Creating a PR also requires commits and a configured remote repository; inspect the current setup with `git status` and `git remote -v`.

## Scope and review

Authentication, database, voice/AI APIs, learning features, PWA installation, containers, CI and deployment remain separate issues. No deployment is configured by M1-001.

Read the [approved blueprint](docs/product/PROJECT-BLUEPRINT.md), [architecture](docs/architecture/ARCHITECTURE.md), [agent instructions](AGENTS.md), [active issue](docs/issues/M1-001.md) and [foundation ADR](docs/decisions/ADR-001-foundation.md) before extending the foundation. See [verification evidence](docs/issues/M1-001-verification.md) for executed checks and limitations.

Foundation choices and code require human review before merge. Never merge or deploy automatically.
