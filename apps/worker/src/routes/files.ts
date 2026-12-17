import { Hono } from "hono";
import type { AppEnv } from "../app";

export const files = new Hono<AppEnv>();

// Files are private: they are only reachable through the Worker, behind login.
files.get("/:key{.+}", async (c) => {
	const object = await c.env.FILES.get(c.req.param("key"));
	if (!object) return c.json({ error: "Not found" }, 404);
	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set("etag", object.httpEtag);
	headers.set("cache-control", "private, max-age=31536000, immutable");
	headers.set("x-content-type-options", "nosniff");
	return new Response(object.body, { headers });
});
