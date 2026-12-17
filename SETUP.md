# Setup

How to put this app on your own Cloudflare account. It is written for Claude Code to follow step by step, with you approving each change. Every command is for Git Bash or any POSIX shell.

The result: the app runs at `https://office.<your-subdomain>.workers.dev`, and only people your Cloudflare Access policy lets in can open it.

## What you need

- A Cloudflare account. Workers Free works for a small office; Workers Paid ($5/month) removes the 10 ms CPU limit if you ever hit it.
- Node 22+ and pnpm 10.
- Claude Code.
- For Google Calendar sync (optional): a Google Workspace admin.
- For Slack messages (optional): permission to add an app to your Slack workspace.
- For email (optional): a domain you can add DNS records to.

Cloudflare Access is free for up to 50 users, then $7 per user per month.

## Before the steps: prepare the account (person)

These are dashboard clicks only the account owner can make. Claude checks each one (the checks are reads) and stops with the one that is missing.

1. **`workers.dev` subdomain.** Workers & Pages asks for it the first time. It is part of the app's address and everyone sees it. Check: `node cf-admin/cf.mjs GET accounts/<account id>/workers/subdomain`.
2. **R2.** R2 Object Storage, Enable. Cloudflare asks for a payment method, even for the free allowance. Until then `r2 bucket create` fails with "Please enable R2 through the Cloudflare Dashboard".
3. **Zero Trust.** Open Zero Trust, choose a team name and the Free plan. Until then every Access call fails with "Access is not enabled". Check: `node cf-admin/cf.mjs GET accounts/<account id>/access/organizations` shows the team's `auth_domain`.
4. **API token.** As `cf-admin/README.md` describes.
5. **Budget alert** (recommended once there is a payment method). Manage Account, Billing, Billable Usage, Create budget alert. R2 is the only product here that is billed above its free allowance on the Workers Free plan; the others stop at their limits.

## Steps for Claude Code

Ask the person these questions first, then do the steps. Steps marked **(person)** need a browser click that only they can do.

1. What should the app be called? (people see it in the top bar, the browser tab, emails and Slack; it can be changed later in Settings)
2. Which login should people use? (Google, Microsoft, Okta, GitHub, or a one-time code sent by email)
3. Who is allowed in? (everyone with an `@company.com` address, a group in the login provider, or a list of emails)
4. Who is the owner? (one email address; this person gets full admin rights on first login)
5. What is the office's timezone? (for example `America/Denver`)
6. Google Calendar sync for meeting rooms: yes or no?
7. Slack messages: yes or no?
8. Email notifications: yes or no? (needs a sending domain)

### 1. Install and connect to Cloudflare

Claude never sees the Cloudflare token. Every call to Cloudflare goes through `cf-admin/cf.mjs`, which adds the token itself, and a hook in `.claude/settings.json` makes Claude ask before each change. `cf-admin/README.md` has the details.

**(person)** Create an API token as `cf-admin/README.md` describes, and save it alone on one line in `~/cloudflare-token.txt` (or anywhere else, with that path as `tokenFile` in `cf-admin/config.json`).

```bash
pnpm install
cp cf-admin/config.example.json cf-admin/config.json   # then fill in accountId (Workers & Pages, right-hand column)
node cf-admin/cf.mjs status
node cf-admin/cf.mjs verify
node cf-admin/cf.mjs wrangler whoami
```

Never run `wrangler login`, and never run `wrangler` by itself against the account: the hook refuses both.

### 2. Create the storage

**(person)** If R2 has never been used on this account, open R2 Object Storage in the dashboard once and turn it on; Cloudflare may ask for a payment method even for the free allowance. Until then `r2 bucket create` fails.

```bash
node cf-admin/cf.mjs wrangler d1 create office
node cf-admin/cf.mjs wrangler r2 bucket create office-files
node cf-admin/cf.mjs wrangler queues create office-jobs
```

Each command prints a configuration snippet. Claude's shell has no keyboard, so wrangler does not offer to edit the file: copy only the `database_id` from `d1 create` into `apps/worker/wrangler.jsonc` (replace the zeros). The bucket and queue names already match `wrangler.jsonc`. Durable Objects need no setup.

### 3. Set the owner

In `apps/worker/wrangler.jsonc` under `vars`, set `OWNER_EMAIL` to the owner's address. Leave `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `APP_URL` empty for now. The name and timezone are set in the app at the first login (step 6).

### 4. Build and deploy

**(person)** If the account has never had a Worker, open Workers & Pages in the dashboard once so the account gets its `workers.dev` subdomain.

```bash
pnpm --filter @app/web build
node cf-admin/cf.mjs wrangler d1 migrations apply DB --remote
node cf-admin/cf.mjs wrangler deploy
node cf-admin/cf.mjs wrangler secret put QR_SIGNING_SECRET --random
```

Note the `workers.dev` address `deploy` prints. The app is deployed but **refuses to serve any data** until Access is set up (it answers `setup_required`).

Set `APP_URL` in `wrangler.jsonc` to that address, for example `https://office.<your-subdomain>.workers.dev` (used for links in Slack, email and QR codes). It goes live with the next deploy, in step 5.

### 5. Turn on Cloudflare Access

Access goes in front of the whole `workers.dev` address. Claude does this through the API if the token has the two Access permissions (`cf-admin/README.md`); otherwise the person does it in the dashboard. Either way the result is the same two values for `wrangler.jsonc`.

**Through the API (Claude).** Each body is written to `cf-admin/requests/` first, so the person can read it before approving.

1. The login method from question 2. For a one-time code by email:
   `POST accounts/<account id>/access/identity_providers` with `{"name":"One-time PIN","type":"onetimepin","config":{}}`. Google, Microsoft, Okta and GitHub need a client id and secret from that provider; the person adds those in Zero Trust, Settings, Authentication.
2. The application and its allow policy from question 3:
   `POST accounts/<account id>/access/apps` with

   ```json
   {
     "name": "office",
     "type": "self_hosted",
     "domain": "office.<subdomain>.workers.dev",
     "session_duration": "24h",
     "policies": [
       { "name": "Allowed people", "decision": "allow",
         "include": [{ "email_domain": { "domain": "company.com" } }] }
     ]
   }
   ```

   For a list of addresses use `{ "email": { "email": "person@company.com" } }` entries instead. Make sure the owner's address from question 4 is included.
3. The response's `aud` is the audience tag. The team domain is the `auth_domain` from `GET accounts/<account id>/access/organizations`.

**In the dashboard (person).**

1. Workers & Pages, open the `office` Worker, Settings, Domains & Routes; next to the `workers.dev` route choose **Enable Cloudflare Access**. The dialog shows the audience tag (`AUD`) and the team's key address.
2. Zero Trust, Settings, Authentication: add the login method from question 2.
3. Zero Trust, Access, Applications: open the application and set the allow policy from question 3, with the owner's address included.

**Then, both ways.** In `apps/worker/wrangler.jsonc` under `vars`, set `ACCESS_TEAM_DOMAIN` (`<team>.cloudflareaccess.com`, or the key address the dialog shows) and `ACCESS_AUD`, and deploy again:

```bash
node cf-admin/cf.mjs wrangler deploy
```

Check from outside, without signing in: every address, including `/api/setup/status`, now redirects to `https://<team>.cloudflareaccess.com/...`.

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" https://office.<subdomain>.workers.dev/api/me
```

Preview URLs are off (`"preview_urls": false` in `wrangler.jsonc`). If you turn them on, protect them with Access too.

### 6. First login

The owner opens the `workers.dev` address, signs in through Access, and lands in the app as the Owner. The map art loads by itself on this first sign-in. Then:

1. The Welcome page asks for the organization name (the app's name from question 1), the timezone (question 5; it suggests the browser's) and the name of the first site. Afterwards, Settings, Organization changes them and adds a logo. The name and logo are what everyone sees.
2. To try the app before drawing your own office: Settings, Organization, Demo Floors, Load. It adds a demo site with eight floors; delete it when done.
3. Places: add a building and a floor under the site. Draw the floor in the Map Builder, or import a map file (floor settings, Map tab). To make a map file from a floor plan picture, use the floor map maker: Claude Code traces the picture into a `map.json` in this app's style. Importing replaces everything on the floor, and the new map is edited in the Map Builder like any other.
4. People: everyone the Access policy admits gets an account the first time they sign in. To set up people before they sign in, use Users, Import users (CSV).

### 7. Optional: Google Calendar for meeting rooms

The app is the source of truth. Bookings made in the app are written to the room's Google calendar; meetings booked in Google are pulled in every 5 minutes, and a meeting that clashes with an app booking is declined for the room.

**(person, Google Cloud console and Google Admin console)**

1. In a Google Cloud project, enable the **Google Calendar API** (and the **Admin SDK API** if you want the app to list your rooms).
2. Create a service account and a JSON key for it.
3. In the Google Admin console, Security, API controls, Domain-wide delegation: add the service account's client ID with these scopes:
   - `https://www.googleapis.com/auth/calendar`
   - `https://www.googleapis.com/auth/admin.directory.resource.calendar.readonly` (only for listing rooms)
4. Create a user for the app to act as, for example `office-bot@company.com`. It does not need a licence beyond calendar access. Give it access to the room calendars (Calendar settings for each room, or a group).

Then:

Ask the person where they saved the JSON key, and for the two email addresses. `cf.mjs` reads the key file itself; there is no need to open it.

```bash
node cf-admin/cf.mjs wrangler secret put GOOGLE_SA_KEY --value-file ~/Downloads/<key>.json
node cf-admin/cf.mjs wrangler secret put GOOGLE_BOT_USER --value-file cf-admin/requests/google-bot-user.txt
node cf-admin/cf.mjs wrangler secret put GOOGLE_ADMIN_USER --value-file cf-admin/requests/google-admin-user.txt
```

The two email addresses are not secret, so Claude writes each to its file first. `GOOGLE_ADMIN_USER` is optional: an admin used to list rooms, defaulting to the bot user. The key file can be deleted once it is stored.

Claude's shell has no keyboard, so `cf.mjs` refuses `secret put` there without `--random` or `--value-file`. Without them, it works only in your own terminal.

In the app: open a meeting room, Google Calendar, pick the room's calendar. Upcoming bookings are uploaded and the first sync runs.

### 8. Optional: Slack messages

People get a direct message when a booking is confirmed, when it is time to check in, and when a booking is released.

**(person, at api.slack.com/apps)**

1. Create New App, From a manifest, pick your workspace, paste the contents of `slack-manifest.json` from this repo. Claude first changes the app name and bot name in the manifest to the app's name from question 1.
2. Install to Workspace.
3. Copy the Bot User OAuth Token (`xoxb-...`).

**(person)** In your own terminal, so the token stays out of the chat:

```bash
node cf-admin/cf.mjs wrangler secret put SLACK_BOT_TOKEN
```

People are matched to Slack by email address.

### 9. Optional: email

Needs a domain whose DNS you control.

1. Create an account at resend.com, add and verify the sending domain (DNS records).
2. Create an API key.

**(person)** In your own terminal:

```bash
node cf-admin/cf.mjs wrangler secret put RESEND_API_KEY
```

Set `EMAIL_FROM` in `wrangler.jsonc` vars, for example `Office <office@company.com>`, with an address on the verified domain, and deploy:

```bash
node cf-admin/cf.mjs wrangler deploy
```

### 10. Check

Open `https://<your address>/api/setup/status` while signed in. It lists `access`, `owner`, `email`, `googleCalendar` and `slack`: `access` and `owner` must be `true`, and each optional item you set up should be `true`. `devAuth` must be `false`. The app's Settings pages show the same.

## Updating

```bash
git pull
pnpm install
pnpm --filter @app/web build
node cf-admin/cf.mjs wrangler d1 migrations apply DB --remote
node cf-admin/cf.mjs wrangler deploy
```

## Backups

D1 keeps a point-in-time history (7 days on Free, 30 on Paid):

```bash
node cf-admin/cf.mjs wrangler d1 time-travel info DB
node cf-admin/cf.mjs wrangler d1 export DB --remote --output backup.sql
```

## When setup is done

Delete `~/cloudflare-token.txt`, or let the token expire. Put a new one there for the next update.
