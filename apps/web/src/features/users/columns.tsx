import type { ColumnDef } from "@/components/data-table";
import type { User, UserGroup, Role, Place, UserDepartment } from "@/lib/api";
import { UserAvatar, RoleBadge, GroupTagList, WorkingDaysBubbles } from "./components";
import { cn } from "@/lib/utils";

/**
 * Status badge component for user status
 */
function StatusBadge({ status }: { status?: string }) {
	const statusConfig = {
		active: {
			label: "Active",
			className: "bg-green-100 text-green-800",
		},
		suspended: {
			label: "Suspended",
			className: "bg-red-100 text-red-800",
		},
	};

	const config = statusConfig[status as keyof typeof statusConfig] ?? {
		label: status ?? "Unknown",
		className: "bg-badge-neutral text-badge-neutral-foreground",
	};

	return (
		<span
			className={cn(
				"inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium",
				config.className,
			)}
		>
			{config.label}
		</span>
	);
}

/**
 * User cell component (avatar + name + email)
 */
function UserCell({ user }: { user: User }) {
	const displayName =
		user.name || [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;

	return (
		<div className="flex items-center gap-3">
			<UserAvatar
				name={user.name}
				email={user.email}
				avatar={user.avatar}
				size="sm"
				className="flex-shrink-0"
			/>
			<div className="min-w-0">
				<div className="font-medium text-foreground truncate">{displayName}</div>
				{user.email && displayName !== user.email && (
					<div className="text-sm text-muted-foreground truncate">{user.email}</div>
				)}
			</div>
		</div>
	);
}

/**
 * Date cell component
 */
function DateCell({ date }: { date?: Date | string }) {
	if (!date) return <span className="text-muted-foreground">-</span>;
	const d = typeof date === "string" ? new Date(date) : date;
	return (
		<span className="text-muted-foreground">
			{d.toLocaleDateString(undefined, {
				year: "numeric",
				month: "short",
				day: "numeric",
			})}
		</span>
	);
}

interface ColumnContext {
	roles: Role[];
	groups: UserGroup[];
	sites?: Place[];
	departments?: UserDepartment[];
}

/**
 * Create user table columns with context data (roles, groups)
 */
export function createUserColumns(context: ColumnContext): ColumnDef<User>[] {
	const { roles, groups, sites = [], departments = [] } = context;

	// Create role lookup map
	const roleMap = new Map(roles.map((r) => [r._id, r]));
	// Create group lookup map
	const groupMap = new Map(groups.map((g) => [g._id, g]));
	// Create site lookup map
	const siteMap = new Map(sites.map((s) => [s._id, s]));
	// Create department lookup map
	const departmentMap = new Map(departments.map((d) => [d._id, d]));

	return [
		{
			id: "user",
			header: "User",
			sortable: true,
			sortKey: "name",
			minWidth: "160px",
			cell: (user) => <UserCell user={user} />,
		},
		{
			id: "title",
			header: "Title",
			sortable: true,
			sortKey: "title",
			width: "150px",
			cell: (user) => (
				<span className={user.title ? "text-foreground" : "text-muted-foreground"}>
					{user.title || "-"}
				</span>
			),
		},
		{
			id: "department",
			header: "Department",
			width: "150px",
			cell: (user) => {
				const dept = user.departmentId ? departmentMap.get(user.departmentId) : null;
				if (!dept) return <span className="text-muted-foreground">-</span>;
				return <span className="text-foreground">{dept.name}</span>;
			},
		},
		{
			id: "role",
			header: "Assigned Role",
			sortable: true,
			sortKey: "roleId",
			filterable: true,
			width: "180px",
			cell: (user) => {
				const role = user.roleId ? roleMap.get(user.roleId) : null;
				if (!role) return <span className="text-muted-foreground">-</span>;
				return <RoleBadge role={role} size="sm" />;
			},
		},
		{
			id: "groups",
			header: "Assigned Groups",
			sortable: false,
			filterable: true,
			minWidth: "180px",
			cell: (user) => {
				const userGroups =
					user.groupIds?.map((id) => groupMap.get(id)).filter((g): g is UserGroup => !!g) ?? [];
				if (userGroups.length === 0) {
					return <span className="text-muted-foreground">-</span>;
				}
				return <GroupTagList groups={userGroups} maxVisible={2} size="sm" />;
			},
		},
		{
			id: "site",
			header: "Assigned Site",
			sortable: true,
			sortKey: "assignedSiteId",
			filterable: true,
			width: "200px",
			cell: (user) => {
				const site = user.assignedSiteId ? siteMap.get(user.assignedSiteId) : null;
				if (!site) return <span className="text-muted-foreground">-</span>;
				return <span className="text-foreground">{site.name}</span>;
			},
		},
		{
			id: "schedule",
			header: "Schedule",
			width: "180px",
			cell: (user) => <WorkingDaysBubbles statusDefaults={user.statusDefaults} size="sm" />,
		},
		{
			id: "status",
			header: "Status",
			sortable: true,
			filterable: true,
			width: "100px",
			cell: (user) => <StatusBadge status={user.status} />,
		},
		{
			id: "createdAt",
			header: "Created",
			sortable: true,
			defaultHidden: true,
			width: "120px",
			cell: (user) => <DateCell date={user.createdAt} />,
		},
	];
}
