# Working in this repo

Office booking that runs on one Cloudflare account: a Worker (Hono API + the built React app), D1, one Durable Object class, R2, a Queue and a cron. Login is Cloudflare Access. One organization per install. `docs/architecture.md` describes the pieces.

## Layout
- `apps/worker`: the API. `src/routes` (HTTP), `src/repos` (all SQL), `src/services` (rules that span repos), `src/do` (Durable Objects), `src/jobs` (cron and queue), `src/lib` (helpers), `src/db` (Drizzle schema, ids, base data), `migrations/`, `test/`.
- `apps/web`: the React app.
- `packages/core-domain`: Zod schemas and types shared by both sides. `packages/map-core`: map geometry and time rules. `packages/ui`: shared components.
- `library/`: map art (manifest + SVGs) and sample floors.
- `cf-admin/`: the only way to reach Cloudflare. `node cf-admin/cf.mjs GET ...` or `node cf-admin/cf.mjs wrangler ...`; never `wrangler` by itself against an account, never `wrangler login`, never the token file. The hook in `.claude/settings.json` enforces it; `pnpm test:cf-admin` tests the hook.

## Commands
Git Bash only.
```bash
pnpm install
pnpm --filter @app/worker test        # Vitest inside the Workers runtime (Miniflare)
pnpm --filter @app/worker typecheck
pnpm format && pnpm lint
pnpm --filter @app/worker db:generate # after editing src/db/schema.ts: writes a NEW numbered migration
pnpm dev                              # build the web app and run everything locally (see docs/local-development.md)
pnpm e2e                              # Playwright smoke tests
```

## Migrations
`0000_init.sql` is frozen. Every schema change from now on is a new numbered migration made by `db:generate`; never edit or regenerate an existing one, because installs that already applied it would never get the change. Review generated SQL by hand: D1 always enforces foreign keys, so a table rebuild can cascade-delete child rows.

## Rules for the API
- **Shapes.** Routes return the entity shapes in `packages/core-domain` (`_id`, the original field names). Repos map table rows to those shapes; nothing outside `src/repos` and `src/db` writes SQL.
- **Repos** take `db` as the first argument. See `src/repos/places.ts`.
- **Permissions.** Every route names its permission with `can("...")`. No positional guards. A route open to every signed-in user says so in a comment. A route that acts on "my" records checks ownership in the handler. Each context lists its routes in `docs/permissions/<context>.md` and has a test that calls every write route as a plain member and expects 403.
- **Validation.** `body(c, schema)` and `query(c, schema)` from `src/lib/validate.ts`, with Zod schemas (reuse core-domain ones).
- **Errors.** Throw `HttpError` (or `notFound`, `badRequest`, `conflict`, `forbidden`). Responses are `{ error }` with an optional `details`.
- **No floating promises.** A promise that is not awaited is lost when the response is sent. Await it, or hand it to `c.executionCtx.waitUntil`, or put a message on the queue. Audit writes are awaited (`audit(c, ...)`).
- **Time.** The Worker runs in UTC. Never use `getHours`, `setHours`, `toLocale*` without a `timeZone`, or `toISOString().split("T")` for "today". Use `src/lib/time.ts` with the place's timezone.
- **D1.** About 100 bound parameters per statement: use `inList` for id lists and `chunk`/`rowsPerInsert` for bulk inserts (`src/lib/sql.ts`). Writes that must land together go in one `db.batch([...])`. Upserts need a unique index on the conflict target.
- **Ids** are 24 lowercase hex characters (`newId()`); the Map Builder mints the same format in the browser.
- **No Node APIs.** No `Buffer`, `node:*`, `process.env`. Read config from `c.env`.
- **Caching.** None for roles, permissions or bookings.

## Tests
`test/setup.ts` resets all storage and applies migrations before each test. `test/helpers.ts` has `api(path, { as, method, body })`, which calls the app as a user in dev-auth mode (the owner by default; `as: null` for signed out). Shared fixtures go in `test/fixtures.ts`.

## Style
Few comments, only where the code is not obvious. Plain names. No commentary about history in code.
