#!/usr/bin/env node
// Reaches Cloudflare with the owner's token, which is read here and never printed:
// whoever runs this sees only Cloudflare's answer.
//
//   node cf-admin/cf.mjs status
//   node cf-admin/cf.mjs verify
//   node cf-admin/cf.mjs GET  accounts
//   node cf-admin/cf.mjs POST accounts/<id>/access/apps --data-file cf-admin/requests/app.json
//   node cf-admin/cf.mjs DELETE accounts/<id>/access/apps/<id> --allow-delete
//   node cf-admin/cf.mjs wrangler d1 create office
//   node cf-admin/cf.mjs wrangler secret put QR_SIGNING_SECRET --random
//   node cf-admin/cf.mjs wrangler secret put GOOGLE_SA_KEY --value-file ~/Downloads/key.json
//
// An API path has no leading slash (Git Bash on Windows rewrites one into a file
// path). A body is always a file, so what is sent can be read before it goes.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
	API,
	config,
	HERE,
	METHODS,
	READS,
	ROOT,
	readToken,
	tokenFile,
	WRANGLER_CONFIG,
	WRANGLER_REFUSED,
	wranglerKind,
} from "./lib.mjs";

function fail(message) {
	console.error(message);
	process.exit(1);
}

function log(entry) {
	appendFileSync(
		join(HERE, "log.jsonl"),
		`${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`,
	);
}

function needToken() {
	const token = readToken();
	if (!token) {
		fail(`No token at ${tokenFile()}. The owner puts it there for the session.`);
	}
	return token;
}

/** A token made under an account is checked at the account's address, a user's at the user's. */
function verifyPath() {
	const account = config().accountId;
	return account ? `accounts/${account}/tokens/verify` : "user/tokens/verify";
}

async function callApi(method, args) {
	const path = args.shift() ?? "";
	if (!path || path.includes("://")) {
		fail("Second word: the API path after /client/v4/, with no leading slash and no host.");
	}

	let dataFile = null;
	let allowDelete = false;
	while (args.length > 0) {
		const flag = args.shift();
		if (flag === "--data-file") {
			dataFile = args.shift() ?? fail("--data-file needs a file.");
		} else if (flag === "--allow-delete") {
			allowDelete = true;
		} else {
			fail(`Unknown: ${flag}`);
		}
	}
	if (method === "DELETE" && !allowDelete) {
		fail(
			"A delete needs --allow-delete, which is only added once the owner has approved that deletion.",
		);
	}
	if (READS.has(method) && dataFile) {
		fail("A GET takes no body.");
	}

	let body;
	if (dataFile) {
		if (!existsSync(dataFile)) {
			fail(`No such file: ${dataFile}`);
		}
		body = readFileSync(dataFile, "utf8");
		try {
			JSON.parse(body);
		} catch {
			fail(`${dataFile} is not JSON.`);
		}
	}

	const token = needToken();
	const response = await fetch(`${API}/${path.replace(/^\/+/, "")}`, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			...(body ? { "Content-Type": "application/json" } : {}),
		},
		body,
	});
	const text = (await response.text()).replaceAll(token, "[token]");
	if (!READS.has(method)) {
		log({ method, path, dataFile, status: response.status });
	}

	console.log(`${method} ${path} -> ${response.status}`);
	try {
		console.log(JSON.stringify(JSON.parse(text), null, 2));
	} catch {
		console.log(text);
	}
	// Not process.exit: on Windows that can cut off the connection's own closing.
	process.exitCode = response.ok ? 0 : 1;
}

function wranglerEntry() {
	const require = createRequire(join(ROOT, "apps", "worker", "package.json"));
	return join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
}

function runWrangler(given) {
	const args = [];
	let allowDelete = false;
	let random = false;
	let valueFile = null;
	while (given.length > 0) {
		const arg = given.shift();
		if (arg === "--allow-delete") {
			allowDelete = true;
		} else if (arg === "--random") {
			random = true;
		} else if (arg === "--value-file") {
			valueFile = given.shift() ?? fail("--value-file needs a file.");
		} else {
			args.push(arg);
		}
	}

	if (WRANGLER_REFUSED.has(args[0])) {
		fail(`wrangler ${args[0]} is not used here: wrangler signs in with the owner's token.`);
	}
	const kind = wranglerKind(args);
	if (kind === "delete" && !allowDelete) {
		fail(
			"This deletes or rolls back. It needs --allow-delete, added only once the owner has approved it.",
		);
	}

	let value = null;
	if (random || valueFile) {
		if (args[0] !== "secret" || args[1] !== "put" || (random && valueFile)) {
			fail("--random or --value-file (one of them) goes with `wrangler secret put NAME` only.");
		}
		if (random) {
			value = randomBytes(32).toString("hex");
		} else {
			const file = resolve(valueFile.replace(/^~(?=[\\/])/, homedir()));
			if (!existsSync(file)) {
				fail(`No such file: ${valueFile}`);
			}
			value = readFileSync(file, "utf8").trim();
		}
	}

	if (args[0] === "secret" && args[1] === "put" && value === null && !process.stdin.isTTY) {
		fail(
			"With no keyboard here, wrangler would store an empty secret. Add --random or --value-file, or run this in your own terminal.",
		);
	}

	const token = needToken();
	const withConfig = args.includes("--config") || args.includes("-c");
	const full = withConfig ? args : [...args, "--config", WRANGLER_CONFIG];
	const env = { ...process.env, CLOUDFLARE_API_TOKEN: token };
	if (config().accountId) {
		env.CLOUDFLARE_ACCOUNT_ID = config().accountId;
	}

	const child = spawn(process.execPath, [wranglerEntry(), ...full], {
		cwd: ROOT,
		env,
		stdio: [value === null ? "inherit" : "pipe", "pipe", "pipe"],
	});
	const hide = (chunk) => {
		const text = chunk.toString().replaceAll(token, "[token]");
		return value ? text.replaceAll(value, "[value]") : text;
	};
	child.stdout.on("data", (chunk) => process.stdout.write(hide(chunk)));
	child.stderr.on("data", (chunk) => process.stderr.write(hide(chunk)));
	if (value !== null) {
		child.stdin.end(value);
	}
	child.on("close", (code) => {
		if (kind !== "read") {
			log({ wrangler: args.join(" "), valueFile, random, status: code });
		}
		process.exitCode = code ?? 1;
	});
}

const args = process.argv.slice(2);
const command = args.shift() ?? "";

if (command.toLowerCase() === "status") {
	const present = readToken() !== null;
	console.log(`Token file: ${tokenFile()}`);
	console.log(present ? "A token is there." : "No token there. Nothing can be called.");
	console.log(`Account: ${config().accountId || "not set in cf-admin/config.json"}`);
} else if (command.toLowerCase() === "verify") {
	await callApi("GET", [verifyPath()]);
} else if (command.toLowerCase() === "wrangler") {
	runWrangler(args);
} else if (METHODS.has(command.toUpperCase())) {
	await callApi(command.toUpperCase(), args);
} else {
	fail("First word: status, verify, wrangler, GET, POST, PUT, PATCH or DELETE.");
}
