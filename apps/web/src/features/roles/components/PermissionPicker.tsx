import { cn } from "@/lib/utils";
import type { Permission } from "@/lib/api";

interface PermissionCategory {
	name: string;
	description: string;
	permissions: {
		key: Permission;
		label: string;
		description: string;
	}[];
}

const PERMISSION_CATEGORIES: PermissionCategory[] = [
	{
		name: "Administration",
		description: "Access to admin features and settings",
		permissions: [
			{
				key: "view_admin",
				label: "Access Admin Features",
				description: "Access the admin interface (reservations, settings)",
			},
			{
				key: "manage_settings",
				label: "Manage Settings",
				description: "Configure organization settings",
			},
		],
	},
	{
		name: "User Management",
		description: "Manage users, roles, and groups",
		permissions: [
			{
				key: "manage_users",
				label: "Manage Users",
				description: "Create, update, and delete users",
			},
			{
				key: "manage_roles",
				label: "Manage Roles",
				description: "Create and configure custom roles",
			},
			{
				key: "manage_user_groups",
				label: "Manage User Groups",
				description: "Create and manage user groups",
			},
		],
	},
	{
		name: "Space Management",
		description: "Manage places and spaces",
		permissions: [
			{
				key: "manage_places",
				label: "Manage Places",
				description: "Manage campuses, buildings, and floors",
			},
			{
				key: "manage_spaces",
				label: "Manage Spaces",
				description: "Manage desks, rooms, and other spaces",
			},
		],
	},
	{
		name: "End User",
		description: "Basic user capabilities",
		permissions: [
			{
				key: "book_spaces",
				label: "Book Spaces",
				description: "Make reservations for desks and rooms",
			},
			{
				key: "view_maps",
				label: "View Maps",
				description: "View floor plans and maps",
			},
		],
	},
];

interface PermissionPickerProps {
	selected: Permission[];
	onChange: (permissions: Permission[]) => void;
	disabled?: boolean;
}

export function PermissionPicker({ selected, onChange, disabled = false }: PermissionPickerProps) {
	const handleToggle = (permission: Permission) => {
		if (disabled) return;
		if (selected.includes(permission)) {
			onChange(selected.filter((p) => p !== permission));
		} else {
			onChange([...selected, permission]);
		}
	};

	const handleToggleCategory = (category: PermissionCategory) => {
		if (disabled) return;
		const categoryPermissions = category.permissions.map((p) => p.key);
		const allSelected = categoryPermissions.every((p) => selected.includes(p));

		if (allSelected) {
			onChange(selected.filter((p) => !categoryPermissions.includes(p)));
		} else {
			const newSelected = new Set([...selected, ...categoryPermissions]);
			onChange(Array.from(newSelected));
		}
	};

	const handleSelectAll = () => {
		if (disabled) return;
		const allPermissions = PERMISSION_CATEGORIES.flatMap((c) => c.permissions.map((p) => p.key));
		onChange(allPermissions);
	};

	const handleSelectNone = () => {
		if (disabled) return;
		onChange([]);
	};

	const allPermissions = PERMISSION_CATEGORIES.flatMap((c) => c.permissions.map((p) => p.key));
	const allSelected = allPermissions.every((p) => selected.includes(p));
	const noneSelected = selected.length === 0;

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between">
				<span className="text-sm text-muted-foreground">
					{selected.length} of {allPermissions.length} permissions selected
				</span>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={handleSelectAll}
						disabled={disabled || allSelected}
						className="text-sm text-brand-pop hover:underline disabled:text-muted-foreground disabled:no-underline"
					>
						Select All
					</button>
					<span className="text-muted-foreground">|</span>
					<button
						type="button"
						onClick={handleSelectNone}
						disabled={disabled || noneSelected}
						className="text-sm text-brand-pop hover:underline disabled:text-muted-foreground disabled:no-underline"
					>
						Clear All
					</button>
				</div>
			</div>

			<div className="space-y-6">
				{PERMISSION_CATEGORIES.map((category) => {
					const categoryPermissions = category.permissions.map((p) => p.key);
					const selectedCount = categoryPermissions.filter((p) => selected.includes(p)).length;
					const allCategorySelected = selectedCount === categoryPermissions.length;
					const someCategorySelected =
						selectedCount > 0 && selectedCount < categoryPermissions.length;

					return (
						<div key={category.name} className="space-y-3">
							<div className="flex items-center gap-3">
								<input
									type="checkbox"
									id={`category-${category.name}`}
									checked={allCategorySelected}
									ref={(el) => {
										if (el) el.indeterminate = someCategorySelected;
									}}
									onChange={() => handleToggleCategory(category)}
									disabled={disabled}
									className="h-4 w-4 rounded border-border text-brand-pop focus:ring-brand-pop disabled:opacity-50"
								/>
								<label
									htmlFor={`category-${category.name}`}
									className={cn("font-medium", disabled && "text-muted-foreground")}
								>
									{category.name}
								</label>
								<span className="text-sm text-muted-foreground">
									({selectedCount}/{categoryPermissions.length})
								</span>
							</div>
							<p className="text-sm text-muted-foreground pl-7">{category.description}</p>
							<div className="pl-7 grid gap-2">
								{category.permissions.map((permission) => (
									<label
										key={permission.key}
										className={cn(
											"flex items-start gap-3 p-2 rounded-lg hover:bg-muted/50 cursor-pointer",
											disabled && "cursor-not-allowed opacity-50",
										)}
									>
										<input
											type="checkbox"
											checked={selected.includes(permission.key)}
											onChange={() => handleToggle(permission.key)}
											disabled={disabled}
											className="mt-0.5 h-4 w-4 rounded border-border text-brand-pop focus:ring-brand-pop"
										/>
										<div>
											<div className="font-medium text-sm">{permission.label}</div>
											<div className="text-xs text-muted-foreground">{permission.description}</div>
										</div>
									</label>
								))}
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}
