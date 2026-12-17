import type { Env } from "../env";
import {
	GoogleApiError,
	ROOMS_SCOPE,
	type ServiceAccountKey,
	getAccessToken,
	parseServiceAccountKey,
} from "./google-auth";
import { GoogleCalendarClient } from "./google-client";

export function calendarConfigured(env: Env): boolean {
	return Boolean(env.GOOGLE_SA_KEY && env.GOOGLE_BOT_USER);
}

export class CalendarNotConfigured extends Error {
	constructor(
		message = "Google Calendar is not configured: set GOOGLE_SA_KEY and GOOGLE_BOT_USER",
	) {
		super(message);
	}
}

function serviceAccount(env: Env): ServiceAccountKey {
	if (!env.GOOGLE_SA_KEY || !env.GOOGLE_BOT_USER) throw new CalendarNotConfigured();
	try {
		return parseServiceAccountKey(env.GOOGLE_SA_KEY);
	} catch (err) {
		throw new CalendarNotConfigured((err as Error).message);
	}
}

/** A Calendar client acting as the bot user. */
export function botCalendar(env: Env): GoogleCalendarClient {
	const key = serviceAccount(env);
	const subject = env.GOOGLE_BOT_USER as string;
	return new GoogleCalendarClient(() => getAccessToken(key, subject));
}

export interface ResourceCalendar {
	resourceId: string;
	calendarId: string;
	name: string;
	capacity: number | null;
	buildingId: string | null;
	floorName: string | null;
	resourceType: string | null;
}

interface DirectoryResource {
	resourceId?: string;
	resourceEmail?: string;
	resourceName?: string;
	generatedResourceName?: string;
	capacity?: number;
	buildingId?: string;
	floorName?: string;
	resourceType?: string;
}

const RESOURCES_URL =
	"https://admin.googleapis.com/admin/directory/v1/customer/my_customer/resources/calendars";

/** The Workspace room calendars, read from the Directory as the admin user. */
export async function listResourceCalendars(env: Env): Promise<ResourceCalendar[]> {
	const key = serviceAccount(env);
	const subject = env.GOOGLE_ADMIN_USER || (env.GOOGLE_BOT_USER as string);
	const token = await getAccessToken(key, subject, fetch, Date.now(), ROOMS_SCOPE);
	const out: ResourceCalendar[] = [];
	let pageToken: string | undefined;
	do {
		const url = new URL(RESOURCES_URL);
		url.searchParams.set("maxResults", "500");
		if (pageToken) url.searchParams.set("pageToken", pageToken);
		const res = await fetch(url.toString(), { headers: { authorization: `Bearer ${token}` } });
		if (!res.ok) throw new GoogleApiError(res.status, await res.text());
		const page = (await res.json()) as { items?: DirectoryResource[]; nextPageToken?: string };
		for (const r of page.items ?? []) {
			if (!r.resourceEmail) continue;
			out.push({
				resourceId: r.resourceId ?? "",
				calendarId: r.resourceEmail,
				name: r.resourceName ?? r.generatedResourceName ?? r.resourceEmail,
				capacity: r.capacity ?? null,
				buildingId: r.buildingId ?? null,
				floorName: r.floorName ?? null,
				resourceType: r.resourceType ?? null,
			});
		}
		pageToken = page.nextPageToken;
	} while (pageToken);
	return out;
}
