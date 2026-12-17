import { useMemo } from "react";
import { DataTable } from "@/components/data-table";
import type { ColumnDef } from "@/components/data-table";
import type { UserDepartment } from "@/lib/api";

/**
 * Source badge component
 */
function SourceBadge({ source }: { source: string }) {
	const isGoogle = source === "google";
	return (
		<span
			className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
				isGoogle ? "bg-blue-100 text-blue-700" : "bg-badge-neutral text-badge-neutral-foreground"
			}`}
		>
			{isGoogle ? "Google Sync" : "Manual"}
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

const departmentColumns: ColumnDef<UserDepartment>[] = [
	{
		id: "name",
		header: "Name",
		minWidth: "200px",
		cell: (dept) => <span className="font-medium text-foreground">{dept.name}</span>,
	},
	{
		id: "path",
		header: "Path",
		minWidth: "200px",
		cell: (dept) => {
			if (dept.depth === 0 || !dept.path) {
				return <span className="text-muted-foreground">-</span>;
			}
			return <span className="text-muted-foreground">{dept.path}</span>;
		},
	},
	{
		id: "source",
		header: "Source",
		width: "130px",
		cell: (dept) => <SourceBadge source={dept.syncSource} />,
	},
	{
		id: "members",
		header: "Members",
		width: "100px",
		cell: (dept) => <span className="text-foreground">{dept.memberCount}</span>,
	},
	{
		id: "createdAt",
		header: "Created",
		width: "130px",
		cell: (dept) => <DateCell date={dept.createdAt} />,
	},
];

interface DepartmentsTableViewProps {
	departments: UserDepartment[];
	isLoading?: boolean;
	onRowClick?: (department: UserDepartment) => void;
}

/**
 * Table view for departments list.
 */
export function DepartmentsTableView({
	departments,
	isLoading = false,
	onRowClick,
}: DepartmentsTableViewProps) {
	const columns = useMemo(() => departmentColumns, []);

	return (
		<div className="flex flex-col h-full bg-background">
			<div className="flex-1 min-h-0 overflow-auto">
				<DataTable
					data={departments}
					columns={columns}
					getRowId={(dept) => dept._id}
					isLoading={isLoading}
					emptyMessage="No departments found"
					onRowClick={onRowClick}
					showRowIndex
				/>
			</div>
		</div>
	);
}
