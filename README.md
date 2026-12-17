# Office Management

Desk, room and parking booking for one company, running on your own Cloudflare account. Clone it, deploy it, and people sign in through Cloudflare Access with the login your company already uses.

- Interactive floor maps with a full map editor (walls, doors, desks, furniture, rooms), or import a map made from a floor plan picture with the floor map maker
- Book by the hour, all day, or several days at once; check in by QR code; no-shows are released automatically
- Booking rules per space type and building: allowed hours, length limits, how far ahead, daily limits per person
- Roles and permissions, groups, departments, "who's in" for any day
- Add people by signing in or by CSV import
- Optional Google Calendar sync for meeting rooms, Slack direct messages and email

No servers, no external database. Free for a small office: Workers and D1 free tiers, and Access is free up to 50 users.

**[See it in pictures, try the map editor demo and read the setup guide](https://office-management.flozzydev.workers.dev)**

![Floor map with today's bookings](docs/screenshots/floor-map.png)

| Booking a desk | Map Builder |
|---|---|
| ![Booking dialog for a desk](docs/screenshots/booking.png) | ![Map Builder editing a floor](docs/screenshots/map-builder.png) |

## How it works

More detail in [docs/architecture.md](docs/architecture.md).

```
Browser (React + PixiJS map)
   │
Cloudflare Access ── login with Google, Microsoft, Okta, GitHub or an emailed code
   │
Worker ── serves the web app and the API (Hono)
   ├── D1             all data (SQLite)
   ├── Durable Object one per floor; books one request at a time so a desk is never double-booked
   ├── R2             floor plan images, avatars, logos
   ├── Queue          email, Slack and Google Calendar work
   └── Cron           every 5 minutes: release no-shows, send check-in reminders, pull room calendars
```

A few of the decisions:

- **Double bookings.** Checking capacity and then writing is a race. Every write that takes capacity on a floor goes through that floor's Durable Object, which runs them one at a time. A Durable Object lets other requests in while it waits on the database, so it also keeps its own queue. Writes that only free capacity (cancel, check-in, release) are single conditional updates, so two of them can't both win. The tests fire 20 bookings at a one-seat desk at once and expect exactly one to succeed.
- **Login.** Access sits in front of the whole app and signs every request. The Worker checks that token on every call and creates the account on first sign-in. There are no passwords in the app.
- **Time.** Workers run in UTC. Every "today", booking window and message time is worked out in the office's timezone, with tests for offices in Los Angeles and Auckland.
- **No public endpoints.** On the default `workers.dev` address, Access covers everything, so Google Calendar changes are fetched every 5 minutes instead of pushed, and Slack messages carry links rather than buttons.
- **Permissions.** Every route names the permission it needs, and each area has a test that calls every write route as a plain member and expects to be refused. The tables are in `docs/permissions/`.

## Setup

You need a Cloudflare account, Node 22+, pnpm 10 and Claude Code. Allow about half an hour.

### 1. Prepare the Cloudflare account (you, in the dashboard)

Four things only the account owner can do. Do them once, before anything else:

| What | Where | Notes |
|---|---|---|
| Choose your `workers.dev` subdomain | Workers & Pages (it asks the first time) | It becomes part of the app's address, `office.<subdomain>.workers.dev`, and everyone who uses the app sees it. Pick a name you are happy to show. |
| Turn on R2 | R2 Object Storage, Enable | Cloudflare asks for a payment method even for the free allowance. The app stores only floor plan images, avatars and logos there. |
| Turn on Zero Trust | Zero Trust (it asks the first time) | Choose a team name and the **Free** plan (up to 50 users). The team name becomes `<team>.cloudflareaccess.com` and shows on the login page. |
| Create an API token | My Profile, API Tokens | The permissions are listed in [`cf-admin/README.md`](cf-admin/README.md). Save it in a file on your machine; Claude Code never reads it. |

Once the account has a payment method, set a budget alert as well (Manage Account, Billing, Billable Usage, Create budget alert). On the Workers Free plan Workers, D1, Queues and Durable Objects stop at their free limits and are not billed; R2 is the one product that is billed above its free allowance.

### 2. Let Claude Code do the rest

```bash
git clone <this repo> && cd <folder>
pnpm install
cp cf-admin/config.example.json cf-admin/config.json   # put your account id in it
```

Open Claude Code in the folder and ask it to follow [SETUP.md](SETUP.md). It asks you eight questions (the app's name, who may sign in, the owner's address, the timezone, and which optional parts you want), then creates the database, file bucket and queue, deploys the Worker, and puts Cloudflare Access in front of it with your login method and your allow list. It asks before every change.

Claude Code never holds your Cloudflare credentials. It reaches your account only through [`cf-admin`](cf-admin/README.md), which adds the token itself. A hook in `.claude/settings.json` lets reads through, asks you before every change, and refuses any other way in.

### 3. Sign in

Open `https://office.<subdomain>.workers.dev`. Access asks you to sign in; the owner's address lands on a Welcome page that sets the organization's name and timezone. Until Access is set up, the app answers `setup_required` and serves no data, so there is no moment when it is open to the internet.

Google Calendar, Slack and email are optional and each has its own section in [SETUP.md](SETUP.md).

## Running it locally

```bash
pnpm install
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
pnpm seed:local      # database, map art and eight demo floors
pnpm dev             # http://localhost:8787, signed in as owner@example.com
```

More in [docs/local-development.md](docs/local-development.md).

## Tests

```bash
pnpm --filter @app/worker test     # API, inside the Workers runtime with real D1, R2, Durable Objects and Queues
pnpm --filter @app/web test        # web app
pnpm e2e                           # Playwright, against two local Workers (owner and member)
pnpm test:cf-admin                 # what the cf-admin hook allows, asks about and refuses
```

`pnpm check` runs the format check, lint, types and every unit suite (including `packages/map-core` and `packages/core-domain`). The end-to-end tests need Playwright's Chromium once: `pnpm --filter @app/e2e exec playwright install chromium`.

## Layout

```
apps/worker     API, Durable Object, cron and queue jobs, migrations
apps/web        React app (the map viewer and editor are PixiJS)
packages/       shared types and map geometry
library/        map art and sample floors
docs/           architecture, permissions per area, API used by the web app, local development
apps/site       the project site: overview, features and setup guide (static; not needed to run the app)
cf-admin/       how Claude Code reaches Cloudflare during setup
```

## Limits

- One organization per install.
- No recurring bookings in the app; recurring meetings come in from Google Calendar one occurrence at a time.
- The map does not update live; it refreshes every 30 seconds. A custom domain would allow live updates, Slack buttons and instant calendar sync, and is not built yet.
- People are added by signing in or by CSV. Directory sync (Google Workspace, Entra, SCIM) is not built yet.

## Licence

MIT, including the map art. See [LICENSE](LICENSE).
