import { fetchApi } from "./client";
import type { Permission } from "./types";
import type { UserAvatar } from "./users";

/** GET /api/me */
export interface MeResponse {
	user: {
		_id: string;
		email: string;
		name?: string | null;
		firstName?: string | null;
		lastName?: string | null;
		status: "active" | "suspended";
		avatar?: UserAvatar | null;
		profilePicture?: string | null;
		weekStartDay?: "sunday" | "monday" | null;
		assignedSiteId?: string | null;
		assignedBuildingId?: string | null;
		createdAt?: string;
	};
	role: { _id: string; name: string; isOwner: boolean } | null;
	permissions: Permission[];
}

/** The signed-in user as the app uses it. */
export interface CurrentUser {
	id: string;
	email: string;
	name?: string;
	firstName?: string;
	lastName?: string;
	avatar?: UserAvatar | null;
	profilePicture?: string | null;
	roleId?: string;
	roleName?: string;
	isOwner: boolean;
	permissions: Permission[];
	weekStartDay?: "sunday" | "monday";
	assignedSiteId?: string;
	assignedBuildingId?: string;
	createdAt?: string;
}

export function toCurrentUser({ user, role, permissions }: MeResponse): CurrentUser {
	return {
		id: user._id,
		email: user.email,
		name: user.name ?? undefined,
		firstName: user.firstName ?? undefined,
		lastName: user.lastName ?? undefined,
		avatar: user.avatar,
		profilePicture: user.profilePicture,
		roleId: role?._id,
		roleName: role?.name,
		isOwner: role?.isOwner ?? false,
		permissions,
		weekStartDay: user.weekStartDay ?? undefined,
		assignedSiteId: user.assignedSiteId ?? undefined,
		assignedBuildingId: user.assignedBuildingId ?? undefined,
		createdAt: user.createdAt,
	};
}

export interface SetupStatus {
	access: boolean;
	owner: boolean;
	devAuth: boolean;
	email: boolean;
	googleCalendar: boolean;
	slack: boolean;
}

export const meApi = {
	get: async () => toCurrentUser(await fetchApi<MeResponse>("/api/me")),
	getSetupStatus: () => fetchApi<SetupStatus>("/api/setup/status"),
};
