// Applies local D1 migrations, then loads the map library and the demo floors
// through the API. Uses the dev server on 8787 if it is running; otherwise
// starts one on a spare port for the duration of the script.
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const worker = path.join(root, "apps", "worker");

function run(command, args) {
	const result = spawnSync(`${command} ${args.join(" ")}`, {
		cwd: worker,
		stdio: "inherit",
		shell: true,
		env: { ...process.env, CI: "1" },
	});
	if (result.status !== 0) process.exit(result.status ?? 1);
}

async function healthy(base) {
	try {
		const res = await fetch(`${base}/api/health`);
		return res.ok;
	} catch {
		return false;
	}
}

async function post(base, route) {
	const res = await fetch(`${base}${route}`, { method: "POST" });
	const text = await res.text();
	if (!res.ok) throw new Error(`POST ${route}: ${res.status} ${text}`);
	return JSON.parse(text);
}

function stop(child) {
	if (!child || child.exitCode !== null) return;
	if (process.platform === "win32") {
		spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
	} else {
		child.kill("SIGTERM");
	}
}

run("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local"]);

let base = "http://localhost:8787";
let server;
if (!(await healthy(base))) {
	const port = 8799;
	base = `http://localhost:${port}`;
	server = spawn(`npx wrangler dev --port ${port}`, {
		cwd: worker,
		stdio: "ignore",
		shell: true,
	});
	const deadline = Date.now() + 90_000;
	while (!(await healthy(base))) {
		if (Date.now() > deadline) {
			stop(server);
			throw new Error("wrangler dev did not start");
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

try {
	const library = await post(base, "/api/setup/sync-library");
	console.log("Library:", library);
	const demo = await post(base, "/api/setup/demo");
	console.log(`Demo: ${demo.site.name} / ${demo.building.name}`);
	for (const floor of demo.floors) {
		console.log(`  ${floor.name} (${floor._id}) ${floor.imported ? "imported" : "kept"}`);
	}
} finally {
	stop(server);
}
