# Local development

Everything runs on your machine with `wrangler dev`: local D1, R2, Durable Objects and Queues. Nothing here talks to a Cloudflare account. Commands are for Git Bash.

## First run

```bash
pnpm install
cp apps/worker/.dev.vars.example apps/worker/.dev.vars   # then edit if you like
pnpm seed:local
pnpm dev
```

Open http://localhost:8787. You are signed in as `DEV_AUTH_EMAIL` (`owner@example.com` by default), which is also `OWNER_EMAIL`, so you get the Owner role. The first visit shows the first-run page; finish it, or skip it with:

```bash
curl -X PATCH localhost:8787/api/settings -H 'content-type: application/json' -d '{"setupCompleted":true}'
```

Dev sign-in only works while `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` are empty and the request is to `localhost` or `127.0.0.1`.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Builds the web app, then runs `wrangler dev` on 8787, serving the app and the API. |
| `pnpm dev:worker` | `wrangler dev` only (uses whatever is in `apps/web/dist`). |
| `pnpm dev:web` | Vite on 5173 with hot reload; `/api` is proxied to 8787, so run `pnpm dev:worker` next to it. |
| `pnpm db:migrate:local` | Applies the D1 migrations to the local database. |
| `pnpm seed:local` | Applies migrations, loads the map library and the demo site (8 floors). Uses the server on 8787 if it is up, otherwise starts one for the duration. Safe to run again. |
| `pnpm e2e` | Playwright smoke tests (below). |
| `pnpm --filter @app/worker cpu` | Times the hot routes in the local Workers runtime (below). |

Local data lives in `apps/worker/.wrangler/state`. To start over (also needed when a migration file was changed in place):

```bash
rm -rf apps/worker/.wrangler/state && pnpm seed:local
```

To sign in as someone else, change `DEV_AUTH_EMAIL` in `apps/worker/.dev.vars` and restart `wrangler dev`. A new email gets an account with the default Member role.

## E2E tests

```bash
pnpm --filter @app/e2e exec playwright install chromium   # once
pnpm e2e
```

The config (`e2e/playwright.config.ts`) builds the web app and starts two `wrangler dev` instances, each with an empty database of its own under `e2e/.state`:

- 8790 as the owner (`e2e/owner.env`). Global setup loads the demo floors, marks setup done and opens the demo site around the clock, so booking and check-in work at any hour.
- 8791 as a member (`e2e/member.env`), for the permission checks.

The browser runs in UTC, like the demo site. The tests cover the dashboard, the organization name, a demo floor map, booking a desk from the map, finding it in My reservations, checking in, the CSV import preview, and a member being kept out of admin pages. Failed runs keep a trace in `e2e/test-results`; open it with `cd e2e && npx playwright show-trace <path>`.

## CPU check

The Free plan allows 10 ms CPU per request. `wrangler dev` does not report CPU, so `apps/worker/bench/cpu.test.ts` calls the app in-process and prints the mean time of each hot route. These are wall times in Miniflare that include local D1 and Durable Object round trips (about 1 ms per query here), so they are an upper bound, not CPU time. The lines marked "pure CPU" have no I/O. For a real figure, deploy and read CPU time per invocation in the Workers dashboard.
