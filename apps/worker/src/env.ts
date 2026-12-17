import type { FloorRoom } from "./do/floor-room";

export interface Env {
	DB: D1Database;
	FILES: R2Bucket;
	FLOOR_ROOM: DurableObjectNamespace<FloorRoom>;
	JOBS: Queue;
	ASSETS: Fetcher;
	ACCESS_TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	OWNER_EMAIL: string;
	APP_URL: string;
	DEV_AUTH_EMAIL?: string;
	QR_SIGNING_SECRET?: string;
	RESEND_API_KEY?: string;
	EMAIL_FROM?: string;
	GOOGLE_SA_KEY?: string;
	GOOGLE_BOT_USER?: string;
	/** Who lists the Workspace room calendars; defaults to GOOGLE_BOT_USER. */
	GOOGLE_ADMIN_USER?: string;
	SLACK_BOT_TOKEN?: string;
}
