#!/usr/bin/env node
// A PreToolUse hook. It reads the tool call Claude is about to make and says
// allow, ask the owner, or deny:
//
//   - the token file is never read, by any tool or command          -> deny
//   - nothing but cf.mjs loads the token                             -> deny otherwise
//   - Cloudflare is reached only through cf.mjs                      -> deny otherwise
//   - cf.mjs is one plain call per command, nothing chained onto it  -> deny otherwise
//   - cf.mjs status / verify / GET / a wrangler read                 -> allow
//   - cf.mjs POST / PUT / PATCH / DELETE / any other wrangler        -> ask the owner
//   - a change to cf-admin's code or to .claude/settings             -> ask the owner
//
// It matches the text of a command, so it stops mistakes, not a determined
// attacker. Anything it does not recognise is left to the usual rules.
import { basename } from "node:path";
import { plain, READS, tokenFile, WRANGLER_REFUSED, wranglerKind } from "./lib.mjs";

function decide(permissionDecision, permissionDecisionReason) {
	console.log(
		JSON.stringify({
			hookSpecificOutput: {
				hookEventName: "PreToolUse",
				permissionDecision,
				permissionDecisionReason,
			},
		}),
	);
	process.exit(0);
}

const SCRIPT = String.raw`^\s*node\s+"?[\w./:\\\- ]*cf-admin[\\/]cf\.mjs"?`;
/** A path with no shell meaning in it, bare or in double quotes. */
const WORD = String.raw`(?:[\w./:\-?=%,~\[\]]+|"[\w./:\-?=%,~\[\]& ]+")`;
const API_CALL = new RegExp(
	String.raw`${SCRIPT}\s+(status|verify|GET|POST|PUT|PATCH|DELETE)(?:\s+${WORD})?(?:\s+--data-file\s+${WORD})?(?:\s+--allow-delete)?\s*$`,
	"i",
);
/** A wrangler argument: a plain word, or quoted text the shell does not expand. */
const ARG = String.raw`(?:[\w./:\-=%,~@+]+|"[^"$\x60\\]*"|'[^']*')`;
const WRANGLER_CALL = new RegExp(String.raw`${SCRIPT}\s+wrangler((?:\s+${ARG})+)\s*$`, "i");
const WRANGLER_REMOTE =
	/\bwrangler\b[^|;&]*(\b(deploy|delete|rollback|publish|login|secret|purge|queues|versions\s+(deploy|upload)|r2\s+(bucket|object))\b|(?<!migrations\s+)\bcreate\b|--remote\b)/i;
const LOADS_TOKEN = /cf-admin[\\/]lib\.mjs|\breadToken\b/;
const GUARDED_FILES = /(^|\/)(cf-admin\/[^/]+\.mjs|\.claude\/settings[^/]*\.json)$/;

function mentionsToken(text) {
	const file = plain(tokenFile());
	const where = plain(text);
	return where.includes(file) || where.includes(basename(file));
}

function splitArgs(text) {
	return [...text.matchAll(new RegExp(ARG, "g"))].map(([arg]) =>
		/^["']/.test(arg) ? arg.slice(1, -1) : arg,
	);
}

function checkWrangler(argText) {
	const args = splitArgs(argText).filter((arg) => !["--allow-delete", "--random"].includes(arg));
	if (WRANGLER_REFUSED.has(args[0])) {
		decide("deny", "wrangler signs in with the owner's token through cf.mjs, never by itself.");
	}
	const kind = wranglerKind(args);
	if (kind === "read") {
		decide("allow", "A wrangler read through cf.mjs.");
	}
	decide(
		"ask",
		`This wrangler command ${kind === "delete" ? "deletes or rolls back" : "changes"} something at Cloudflare. Check it against the agreed plan.`,
	);
}

function checkCommand(command) {
	if (mentionsToken(command)) {
		decide(
			"deny",
			"The Cloudflare token file is never read or touched from a command. Use cf-admin/cf.mjs.",
		);
	}
	if (LOADS_TOKEN.test(command)) {
		decide("deny", "Only cf-admin/cf.mjs loads the token.");
	}
	if (/cf\.mjs/i.test(command)) {
		const wrangler = WRANGLER_CALL.exec(command);
		if (wrangler) {
			checkWrangler(wrangler[1]);
		}
		const match = API_CALL.exec(command);
		if (!match) {
			decide(
				"deny",
				"cf.mjs is called alone: `node cf-admin/cf.mjs METHOD path [--data-file file] [--allow-delete]` or `node cf-admin/cf.mjs wrangler ...`, nothing chained or piped.",
			);
		}
		const method = match[1].toUpperCase();
		if (method === "STATUS" || method === "VERIFY" || READS.has(method)) {
			decide("allow", "A read of Cloudflare through cf.mjs.");
		}
		decide(
			"ask",
			`This changes something at Cloudflare (${method}). Check it against the agreed plan.`,
		);
	}
	if (/api\.cloudflare\.com/i.test(command)) {
		decide("deny", "Cloudflare's API is reached only through cf-admin/cf.mjs.");
	}
	if (WRANGLER_REMOTE.test(command)) {
		decide(
			"deny",
			"wrangler reaches Cloudflare only through `node cf-admin/cf.mjs wrangler ...`, which signs it in with the owner's token.",
		);
	}
}

const WRITES = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

function checkFile(tool, given) {
	const target = [given.file_path, given.path, given.pattern, given.notebook_path]
		.filter(Boolean)
		.join(" ");
	if (target && mentionsToken(target)) {
		decide("deny", "The Cloudflare token file is never opened. Use cf-admin/cf.mjs.");
	}
	const file = plain(given.file_path ?? given.notebook_path ?? "");
	if (!WRITES.has(tool) || !file) {
		return;
	}
	if (GUARDED_FILES.test(file)) {
		decide("ask", "This changes cf-admin's own code or the hook settings that guard it.");
	}
	const written = [given.content, given.new_string, given.new_source]
		.concat((given.edits ?? []).map((edit) => edit.new_string))
		.filter(Boolean)
		.join("\n");
	if (!file.includes("/cf-admin/") && LOADS_TOKEN.test(written)) {
		decide("deny", "Only cf-admin/cf.mjs loads the token.");
	}
}

let input = "";
for await (const chunk of process.stdin) {
	input += chunk;
}

try {
	const { tool_name: tool, tool_input: given = {} } = JSON.parse(input);
	if (tool === "Bash" || tool === "PowerShell") {
		checkCommand(String(given.command ?? ""));
	} else {
		checkFile(tool, given);
	}
} catch {
	// A hook that cannot read its input must not stop every other tool.
}
process.exit(0);
