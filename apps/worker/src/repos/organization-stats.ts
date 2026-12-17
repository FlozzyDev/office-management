import { sql } from "drizzle-orm";
import type { Db } from "../db";
import { places, spaces, traces, users } from "../db/schema";

export interface OrganizationStats {
	sites: number;
	buildings: number;
	floorplans: number;
	spaces: number;
	activeUsers: number;
}

export async function organizationStats(db: Db): Promise<OrganizationStats> {
	const [row] = await db.all<OrganizationStats>(sql`
		SELECT
			(SELECT count(*) FROM ${places} WHERE type = 'Site' AND deleted_at IS NULL) AS sites,
			(SELECT count(*) FROM ${places} WHERE type = 'Building' AND deleted_at IS NULL) AS buildings,
			(SELECT count(*) FROM ${traces} WHERE foundation IS NOT NULL) AS floorplans,
			(SELECT count(*) FROM ${spaces} WHERE deleted_at IS NULL) AS spaces,
			(SELECT count(*) FROM ${users} WHERE status = 'active') AS activeUsers`);
	return row ?? { sites: 0, buildings: 0, floorplans: 0, spaces: 0, activeUsers: 0 };
}
