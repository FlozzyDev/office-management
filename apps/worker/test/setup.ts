import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

const migrations = (env as unknown as { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] })
	.TEST_MIGRATIONS;

// Every test starts from an empty database, bucket and set of Durable Objects.
beforeEach(async () => {
	await reset();
	await applyD1Migrations(env.DB, migrations);
});
