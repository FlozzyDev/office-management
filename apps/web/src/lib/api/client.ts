export const API_BASE = "";

export interface ApiOptions {
	method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
	body?: unknown;
}

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
		public data?: Record<string, unknown>,
	) {
		super(message);
		this.name = "ApiError";
	}

	getData<T>(): T | undefined {
		return this.data as T | undefined;
	}
}

export type SessionProblem = "setup_required" | "account_suspended";

let onSessionProblem: (problem: SessionProblem) => void = () => {};

export function setSessionProblemHandler(handler: (problem: SessionProblem) => void) {
	onSessionProblem = handler;
}

const RELOAD_KEY = "session-reload-at";
const RELOAD_INTERVAL_MS = 60_000;

/** Reloads so Cloudflare Access can sign the user in again, at most once a minute. */
function reloadForLogin() {
	try {
		const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
		if (Date.now() - last < RELOAD_INTERVAL_MS) return;
		sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
	} catch {
		return;
	}
	window.location.reload();
}

let probe: Promise<void> | null = null;

/**
 * An expired Access session answers with a cross-origin redirect, which fetch
 * reports as a network error. One request to /api/me tells that apart from a
 * request that just failed.
 */
function checkSession(): Promise<void> {
	if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve();
	probe ??= fetch(`${API_BASE}/api/me`, { credentials: "same-origin", redirect: "manual" })
		.then((response) => {
			if (response.type === "opaqueredirect" || response.status === 401) reloadForLogin();
		})
		.catch(() => reloadForLogin())
		.finally(() => {
			probe = null;
		});
	return probe;
}

/** fetch for the API: same-origin cookies plus the session checks. */
export async function apiFetch(endpoint: string, init: RequestInit = {}): Promise<Response> {
	let response: Response;
	try {
		response = await fetch(`${API_BASE}${endpoint}`, { credentials: "same-origin", ...init });
	} catch (err) {
		if (err instanceof TypeError) await checkSession();
		throw err;
	}
	if (response.type === "opaqueredirect") {
		await checkSession();
		throw new ApiError(0, "Session expired");
	}
	return response;
}

export async function toApiError(response: Response, fallback = "Request failed") {
	const data = await response.json().catch(() => ({ error: fallback }));
	const message = typeof data.error === "string" ? data.error : data.error?.message || fallback;

	if (response.status === 401) reloadForLogin();
	if (response.status === 503 && message === "setup_required") onSessionProblem("setup_required");
	if (response.status === 403 && message === "account_suspended") {
		onSessionProblem("account_suspended");
	}

	return new ApiError(response.status, message, data);
}

export async function fetchApi<T>(endpoint: string, options: ApiOptions = {}): Promise<T> {
	const response = await apiFetch(endpoint, {
		method: options.method || "GET",
		headers: { "Content-Type": "application/json" },
		body: options.body ? JSON.stringify(options.body) : undefined,
	});

	if (!response.ok) throw await toApiError(response);

	return response.json();
}
