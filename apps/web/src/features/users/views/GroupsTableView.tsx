import { useMemo } from "react";
import { DataTable } from "@/components/data-table";
import type { ColumnDef } from "@/components/data-table";
import type { UserGroup } from "@/lib/api";

/**
 * Source badge component for groups
 */
function GroupSourceBadge({ source }: { source?: string }) {
	const isGoogle = source === "google-group";
	return (
		<span
			className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
				isGoogle ? "bg-blue-100 text-blue-700" : "bg-badge-neutral text-badge-neutral-foreground"
			}`}
		>
			{isGoogle ? "Google Group" : "Manual"}
		</span>
	);
}

/**
 * Date cell component
 */
function DateCell({ date }: { date?: string }) {
	if (!date) return <span className="text-muted-foreground">-</span>;
	const d = new Date(date);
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

const groupColumns: ColumnDef<UserGroup>[] = [
	{
		id: "name",
		header: "Name",
		minWidth: "200px",
		cell: (group) => (
			<div className="flex items-center gap-2">
				<div
					className="w-3 h-3 rounded-full flex-shrink-0"
					style={{ backgroundColor: group.color || "#7AAD85" }}
				/>
				<span className="font-medium text-foreground">{group.name}</span>
			</div>
		),
	},
	{
		id: "email",
		header: "Email",
		minWidth: "200px",
		cell: (group) => (
			<span className={group.email ? "text-foreground" : "text-muted-foreground"}>
				{group.email || "-"}
			</span>
		),
	},
	{
		id: "source",
		header: "Source",
		width: "140px",
		cell: (group) => <GroupSourceBadge source={group.source} />,
	},
	{
		id: "members",
		header: "Members",
		width: "100px",
		cell: (group) => <span className="text-foreground">{group.memberCount}</span>,
	},
	{
		id: "createdAt",
		header: "Created",
		width: "130px",
		cell: (group) => <DateCell date={group.createdAt} />,
	},
];

interface GroupsTableViewProps {
	groups: UserGroup[];
	onRowClick?: (group: UserGroup) => void;
	isLoading?: boolean;
}

/**
 * Table view for groups list. Clicking a row opens GroupDetailPanel.
 */
export function GroupsTableView({ groups, onRowClick, isLoading = false }: GroupsTableViewProps) {
	const columns = useMemo(() => groupColumns, []);

	return (
		<div className="flex flex-col h-full bg-background">
			<div className="flex-1 min-h-0 overflow-auto">
				<DataTable
					data={groups}
					columns={columns}
					getRowId={(group) => group._id}
					onRowClick={onRowClick}
					isLoading={isLoading}
					emptyMessage="No groups found"
					showRowIndex
				/>
			</div>
		</div>
	);
}
