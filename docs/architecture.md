# Architecture

One Worker serves both the web app and the API. Everything it stores lives in the same Cloudflare account.

## Pieces

| Piece | Where | What it does |
|---|---|---|
| Worker | `apps/worker/src/index.ts` | `fetch` (Hono app: `/api/*` first, everything else from the built web app), `scheduled` (cron), `queue` (job consumer) |
| D1 | binding `DB` | All data. Drizzle schema in `src/db/schema.ts`, migrations in `apps/worker/migrations` |
| Durable Object `FloorRoom` | binding `FLOOR_ROOM`, `src/do/floor-room.ts` | One per floor. Runs every write that can take capacity on that floor one at a time |
| R2 | binding `FILES` | Floor plan images, avatars, logos, space and place pictures (`src/routes/files.ts` serves them) |
| Queue | binding `JOBS`, `src/jobs/queue.ts` | Notification delivery (email, Slack) and Google Calendar push and pull |
| Cron | `*/5 * * * *`, `src/jobs/cron.ts` | One trigger; each tick runs the tasks that are due and records the run in `job_runs` |
| Web app | `apps/web` | React and TanStack Query; the map viewer and Map Builder draw with PixiJS |
| Shared packages | `packages/` | `core-domain` (Zod schemas and types for both sides), `map-core` (map geometry, availability and time rules, no DOM), `ui` (a few base components) |
| Map art | `library/` | SVG desks, objects and icons plus eight sample floors, bundled into the Worker by `pnpm build:library` |
| cf-admin | `cf-admin/` | Setup tooling: reaches the Cloudflare account with a token the coding agent never sees (see its README) |

## A request

1. Cloudflare Access signs the user in and adds `Cf-Access-Jwt-Assertion`.
2. `src/auth/middleware.ts` verifies that token against the team's keys and the application's audience, then finds the user by email or creates them on first sign-in. `OWNER_EMAIL` gets the Owner role. Until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set, every API call except `/api/health` and `/api/setup/status` answers `503 setup_required`. Locally, `DEV_AUTH_EMAIL` signs in requests to `localhost` only.
3. The route checks its permission with `can("...")`, validates input with Zod and calls repos (`src/repos`, the only code that writes SQL) and services (`src/services`, rules that span repos).
4. Side effects that should not hold up the response go on the queue.

## Bookings and capacity

Checking capacity and then inserting is a race between two requests. Every write that adds load to a floor (create, multi-day, move, extend, a meeting pulled in from Google, a map save or import that changes spaces) is sent to that floor's `FloorRoom`, which checks and writes one request at a time. A Durable Object lets other requests in while it waits on D1, so `FloorRoom` also chains requests on its own promise queue. The data stays in D1; the object holds nothing of its own.

Writes that only free capacity (cancel, check-out, auto-release) are single conditional `UPDATE`s in D1 and skip the object.

Daily limits per person are counted across every floor inside the same `book` call.

## Time

Workers run in UTC. `src/lib/time.ts` and `packages/map-core/time.ts` work out "today", booking windows, working hours and message times in the timezone of the place involved. Tests cover offices in Los Angeles and Auckland.

## Background work

| Task | How often | File |
|---|---|---|
| Release no-shows | 5 min | `src/jobs/reservations.ts` |
| Check-in reminders | 5 min | `src/jobs/reservations.ts` |
| Pull room calendars from Google | 5 min (enqueues one pull per room) | `src/jobs/calendar.ts` |
| Sync map art from the bundle | daily | `src/jobs/library.ts` |
| Purge old notifications, audit entries, CSV import previews | daily | `src/jobs/purge.ts` |

Queue jobs: `notification.deliver` (email through Resend, Slack direct messages), Google Calendar push (app booking to room calendar) and pull (room calendar changes into the app, through the floor's `FloorRoom`). Failed deliveries are retried by the queue.

## Why no live updates

On the default `workers.dev` address, Access covers every path, so nothing outside can call in and the browser cannot hold an Access-protected WebSocket. The map polls the open floor every 30 seconds and the notification bell every 60 seconds while the tab is visible; Google Calendar changes are pulled, not pushed; Slack messages carry links instead of buttons.

## Tests

- `apps/worker/test`: Vitest inside the Workers runtime (`@cloudflare/vitest-plugin`), with real local D1, R2, Durable Objects and Queues. `test/setup.ts` resets storage and applies migrations before each test.
- `apps/web`: Vitest and Testing Library.
- `packages/*`: plain Vitest in Node.
- `e2e/`: Playwright against two local Workers, one signed in as the owner and one as a member.
- `cf-admin/guard.test.mjs`: what the Claude Code hook allows, asks about and refuses.
