import { Hono } from "hono";
import { type Actor, accessConfigured, authenticate } from "./auth/middleware";
import type { Db } from "./db";
import type { Env } from "./env";
import { HttpError } from "./lib/errors";
import { registerRoutes } from "./routes";

export type AppEnv = {
	Bindings: Env;
	Variables: { db: Db; actor: Actor };
};

export function createApp() {
	const app = new Hono<AppEnv>();

	app.onError((err, c) => {
		if (err instanceof HttpError) {
			return c.json(
				err.details === undefined
					? { error: err.message }
					: { error: err.message, details: err.details },
				err.status,
			);
		}
		console.error(err);
		return c.json({ error: "Internal error" }, 500);
	});

	app.get("/api/health", (c) => c.json({ ok: true }));

	// Open before login so the setup page can show what is missing.
	app.get("/api/setup/status", (c) =>
		c.json({
			access: accessConfigured(c.env),
			owner: Boolean(c.env.OWNER_EMAIL),
			devAuth: Boolean(c.env.DEV_AUTH_EMAIL) && !accessConfigured(c.env),
			email: Boolean(c.env.RESEND_API_KEY),
			googleCalendar: Boolean(c.env.GOOGLE_SA_KEY && c.env.GOOGLE_BOT_USER),
			slack: Boolean(c.env.SLACK_BOT_TOKEN),
		}),
	);

	app.use("/api/*", authenticate);
	registerRoutes(app);
	app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

	return app;
}

export const app = createApp();
