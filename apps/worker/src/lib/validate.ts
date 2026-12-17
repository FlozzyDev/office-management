import type { Context } from "hono";
import type { ZodTypeAny, z } from "zod";
import type { AppEnv } from "../app";
import { badRequest } from "./errors";

function check<S extends ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
	const result = schema.safeParse(value);
	if (!result.success) {
		throw badRequest(
			"Validation failed",
			result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
		);
	}
	return result.data;
}

export async function body<S extends ZodTypeAny>(
	c: Context<AppEnv>,
	schema: S,
): Promise<z.infer<S>> {
	let raw: unknown;
	try {
		raw = await c.req.json();
	} catch {
		throw badRequest("Body must be JSON");
	}
	return check(schema, raw);
}

export function query<S extends ZodTypeAny>(c: Context<AppEnv>, schema: S): z.infer<S> {
	return check(schema, c.req.query());
}
