# cf-admin

Lets Claude Code set up and run this app on your Cloudflare account with an API token it never sees.

`SETUP.md` uses it for every step that reaches Cloudflare. Reads run on their own. Every change stops and asks you first.

## What is in it

| File                  | What it does                                                                         |
| --------------------- | ------------------------------------------------------------------------------------ |
| `cf.mjs`              | Reaches Cloudflare: one API call, or one `wrangler` command, with the token added    |
| `guard.mjs`           | A Claude Code hook: allows reads, asks you before a change, denies the rest          |
| `lib.mjs`             | What the two share                                                                   |
| `guard.test.mjs`      | The calls the hook must judge, and its answer to each (`pnpm test:cf-admin`)         |
| `config.example.json` | Copy to `config.json`: where your token file is, and your account id (not a secret) |

Created as you go, and kept out of git:

| File          | What it holds                                                    |
| ------------- | ---------------------------------------------------------------- |
| `config.json` | Your settings                                                    |
| `requests/`   | The body of each API change, written as a file before it is sent |
| `log.jsonl`   | One line per change made: when, what, and the result             |

The hook is switched on in the repo's `.claude/settings.json`, so it runs in every Claude Code session opened in this folder. Needs Node 22 or later. Nothing to install beyond the repo's own `pnpm install`.

## The token

Create it in the Cloudflare dashboard, under My Profile, API Tokens, Create Token. Start from the **Edit Cloudflare Workers** template and change it:

- Account resources: only the account this app goes on.
- Add **D1: Edit** and **Queues: Edit**.
- Add **Workers R2 Storage: Edit** if the template does not include it.
- Add **Access: Apps and Policies: Edit** if Claude should set up the Access application and policy for you, and **Access: Organizations, Identity Providers, and Groups: Edit** if it should also add the login method.
- Add **Notifications: Edit** and **Billing: Read** only if Claude should create the budget alert.
- Set an expiry date a few days away, and an IP filter if your address is fixed.

If `wrangler` reports a missing permission during setup, add that one and carry on.

Put the token alone on one line in the token file (by default `~/cloudflare-token.txt`). Delete the file when the session is over.

## A session

1. Copy `config.example.json` to `config.json` and fill in your account id (Workers & Pages, right-hand column of the dashboard).
2. Put the token in the token file.
3. Agree the plan with Claude: what is to change, in what order.
4. Claude looks first (`GET`, `wrangler whoami`, `wrangler d1 list`), which runs without asking.
5. Each change stops and asks you. An API change sends a body file from `requests/` that you can open before saying yes.
6. Delete the token file.

## The rules the hook keeps

- The token file is never read by Claude, not with a file tool and not from a command. Only `cf.mjs` loads the token.
- Cloudflare is reached only through `cf.mjs`. A direct `curl` to the API, or a `wrangler` command that would reach your account by itself, is denied. `wrangler login` is denied too, since it signs wrangler in with far wider rights than the token.
- `cf.mjs` is called alone, one call per command, with nothing chained or piped onto it.
- `status`, `verify`, `GET` and wrangler commands that only look are allowed. Everything else asks you.
- A delete or rollback also needs `--allow-delete`, added only once you have approved it.
- A change to `cf-admin`'s own code, or to `.claude/settings`, asks you.
- Local work (`pnpm dev`, the tests, local migrations) is left alone.

The hook matches the text of a command. It stops mistakes, not something set on getting round it. The token's own limits (one account, an expiry date, an IP filter) are the real protection.

## Secrets

A secret's value never goes through the chat:

- `--random` makes a long random value inside `cf.mjs` and hands it to wrangler. Used for `QR_SIGNING_SECRET`.
- `--value-file <path>` reads the value from a file you saved, such as the Google service account key. `cf.mjs` reads the file, so Claude does not open it.
- For a token you would rather paste yourself, run the command in your own terminal and wrangler asks for it.

## Commands

```
node cf-admin/cf.mjs status
node cf-admin/cf.mjs verify
node cf-admin/cf.mjs GET accounts
node cf-admin/cf.mjs POST accounts/<id>/access/apps --data-file cf-admin/requests/app.json
node cf-admin/cf.mjs DELETE accounts/<id>/access/apps/<id> --allow-delete
node cf-admin/cf.mjs wrangler d1 create office
node cf-admin/cf.mjs wrangler deploy
node cf-admin/cf.mjs wrangler secret put QR_SIGNING_SECRET --random
node cf-admin/cf.mjs wrangler secret put GOOGLE_SA_KEY --value-file ~/Downloads/key.json
```

An API path is what follows `/client/v4/` in Cloudflare's API reference, with no leading slash. A `wrangler` command runs from the repo root against `apps/worker/wrangler.jsonc`.
