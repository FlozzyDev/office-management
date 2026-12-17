import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button, Input, Spinner, DetailPanel } from "@/components";
import { Shield } from "lucide-react";
import { rolesApi, usersApi } from "@/lib/api";
import type { Role, Permission } from "@/lib/api";

// Permission definitions - these could come from a config or API
const PERMISSIONS: { key: Permission; label: string; group: string }[] = [
	{ key: "view_admin", label: "Access Admin Features", group: "Admin" },
	{ key: "manage_users", label: "Manage Users", group: "Users" },
	{ key: "manage_user_groups", label: "Manage User Groups", group: "Users" },
	{ key: "manage_roles", label: "Manage Roles", group: "Roles" },
	{ key: "manage_places", label: "Manage Places", group: "Spaces" },
	{ key: "manage_spaces", label: "Manage Spaces", group: "Spaces" },
	{ key: "book_spaces", label: "Book Spaces", group: "Spaces" },
	{ key: "manage_settings", label: "Manage Settings", group: "Settings" },
	{ key: "view_maps", label: "View Maps", group: "Maps" },
];

interface RoleDetailPanelProps {
	roleId: string;
	onClose: () => void;
}

export function RoleDetailPanel({ roleId, onClose }: RoleDetailPanelProps) {
	const queryClient = useQueryClient();
	const [isEditing, setIsEditing] = useState(false);
	const [editedName, setEditedName] = useState("");
	const [localPermissions, setLocalPermissions] = useState<Permission[]>([]);

	// Fetch role details
	const { data: role, isLoading } = useQuery({
		queryKey: ["role", roleId],
		queryFn: () => rolesApi.getById(roleId),
	});

	// Fetch users with this role for count
	const { data: users = [] } = useQuery({
		queryKey: ["users"],
		queryFn: usersApi.list,
	});

	// Initialize local permissions when role loads
	useEffect(() => {
		if (role?.permissions) {
			setLocalPermissions(role.permissions);
		}
	}, [role]);

	// Update role mutation
	const updateRoleMutation = useMutation({
		mutationFn: (data: Partial<Role>) => rolesApi.update(roleId, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["roles"] });
			queryClient.invalidateQueries({ queryKey: ["role", roleId] });
			setIsEditing(false);
		},
	});

	// Delete role mutation
	const deleteRoleMutation = useMutation({
		mutationFn: () => rolesApi.delete(roleId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["roles"] });
			queryClient.invalidateQueries({ queryKey: ["users"] });
			onClose();
		},
	});

	const handleStartEdit = () => {
		setEditedName(role?.name || "");
		setIsEditing(true);
	};

	const handleSaveName = () => {
		if (editedName.trim()) {
			updateRoleMutation.mutate({ name: editedName.trim() });
		}
	};

	const handleTogglePermission = (permissionKey: Permission) => {
		const newPermissions = localPermissions.includes(permissionKey)
			? localPermissions.filter((p) => p !== permissionKey)
			: [...localPermissions, permissionKey];

		setLocalPermissions(newPermissions);

		// Optimistic update - save immediately
		updateRoleMutation.mutate({ permissions: newPermissions });
	};

	const handleDelete = () => {
		const userCount = users.filter((u) => u.roleId === roleId).length;
		const message =
			userCount > 0
				? `This role has ${userCount} user(s). They will be reassigned to Member role. Continue?`
				: `Are you sure you want to delete the "${role?.name}" role?`;

		if (confirm(message)) {
			deleteRoleMutation.mutate();
		}
	};

	// Count users with this role
	const roleUserCount = users.filter((u) => u.roleId === roleId).length;

	// Group permissions by category
	const permissionsByGroup = PERMISSIONS.reduce(
		(acc, perm) => {
			if (!acc[perm.group]) {
				acc[perm.group] = [];
			}
			acc[perm.group].push(perm);
			return acc;
		},
		{} as Record<string, (typeof PERMISSIONS)[number][]>,
	);

	// Title icon
	const titleIcon = <Shield className="w-4 h-4 text-muted-foreground" />;

	if (isLoading) {
		return (
			<DetailPanel title="Role Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8">
					<Spinner />
				</div>
			</DetailPanel>
		);
	}

	if (!role) {
		return (
			<DetailPanel title="Role Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8 text-muted-foreground">
					Role not found
				</div>
			</DetailPanel>
		);
	}

	return (
		<DetailPanel title="Role Details" titleIcon={titleIcon} onClose={onClose}>
			<div className="space-y-6">
				{/* Role Name */}
				<div>
					{isEditing ? (
						<div className="flex items-center gap-2">
							<Input value={editedName} onChange={(e) => setEditedName(e.target.value)} autoFocus />
							<Button size="sm" onClick={handleSaveName} disabled={updateRoleMutation.isPending}>
								Save
							</Button>
							<Button size="sm" variant="outline" onClick={() => setIsEditing(false)}>
								Cancel
							</Button>
						</div>
					) : (
						<div className="flex items-center justify-between">
							<h3 className="text-xl font-semibold text-foreground">{role.name}</h3>
							<button
								type="button"
								onClick={handleStartEdit}
								className="p-1 hover:bg-muted rounded transition-colors"
								aria-label="Edit name"
							>
								<svg
									className="w-4 h-4 text-muted-foreground"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									aria-hidden="true"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
									/>
								</svg>
							</button>
						</div>
					)}
					<p className="text-sm text-muted-foreground mt-1">
						{roleUserCount} user{roleUserCount !== 1 ? "s" : ""} with this role
					</p>
				</div>

				{/* Description */}
				{role.description && (
					<div>
						<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
							Description
						</h4>
						<p className="text-sm text-foreground">{role.description}</p>
					</div>
				)}

				{/* Permissions */}
				<div>
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
						Permissions
					</h4>
					<div className="space-y-4">
						{Object.entries(permissionsByGroup).map(([group, perms]) => (
							<div key={group}>
								<h5 className="text-xs font-medium text-muted-foreground mb-2">{group}</h5>
								<div className="space-y-2">
									{perms.map((perm) => (
										<label
											key={perm.key}
											className={cn(
												"flex items-center gap-3 px-3 py-2 rounded-lg",
												"hover:bg-muted/50 transition-colors cursor-pointer",
												updateRoleMutation.isPending && "opacity-50 pointer-events-none",
											)}
										>
											<input
												type="checkbox"
												checked={localPermissions.includes(perm.key)}
												onChange={() => handleTogglePermission(perm.key)}
												className="w-4 h-4 rounded border-border text-brand-pop focus:ring-brand-pop/30"
											/>
											<span className="text-sm text-foreground">{perm.label}</span>
										</label>
									))}
								</div>
							</div>
						))}
					</div>
				</div>

				{/* Footer Actions */}
				<div className="pt-4 border-t border-border">
					<Button
						variant="danger-outline"
						className="w-full"
						onClick={handleDelete}
						disabled={deleteRoleMutation.isPending || role.name === "Admin"}
					>
						{deleteRoleMutation.isPending ? "Deleting..." : "Delete Role"}
					</Button>
					{role.name === "Admin" && (
						<p className="text-xs text-muted-foreground mt-2 text-center">
							The Admin role cannot be deleted
						</p>
					)}
				</div>
			</div>
		</DetailPanel>
	);
}

// Create Role Panel
interface CreateRolePanelProps {
	onClose: () => void;
	onSuccess?: () => void;
}

export function CreateRolePanel({ onClose, onSuccess }: CreateRolePanelProps) {
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [permissions, setPermissions] = useState<Permission[]>([]);

	const createRoleMutation = useMutation({
		mutationFn: (data: {
			name: string;
			description?: string;
			permissions: Permission[];
		}) => rolesApi.create(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["roles"] });
			onSuccess?.();
			onClose();
		},
	});

	const handleTogglePermission = (permissionKey: Permission) => {
		setPermissions((prev) =>
			prev.includes(permissionKey)
				? prev.filter((p) => p !== permissionKey)
				: [...prev, permissionKey],
		);
	};

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (name.trim()) {
			createRoleMutation.mutate({
				name: name.trim(),
				description: description.trim() || undefined,
				permissions,
			});
		}
	};

	// Group permissions by category
	const permissionsByGroup = PERMISSIONS.reduce(
		(acc, perm) => {
			if (!acc[perm.group]) {
				acc[perm.group] = [];
			}
			acc[perm.group].push(perm);
			return acc;
		},
		{} as Record<string, (typeof PERMISSIONS)[number][]>,
	);

	// Title icon
	const titleIcon = <Shield className="w-4 h-4 text-muted-foreground" />;

	return (
		<DetailPanel title="Create Role" titleIcon={titleIcon} onClose={onClose}>
			<form onSubmit={handleSubmit} className="space-y-6">
				{/* Name */}
				<div>
					<label htmlFor="role-name" className="block text-sm font-medium text-foreground mb-1">
						Role Name
					</label>
					<Input
						id="role-name"
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="e.g., Team Lead"
						required
					/>
				</div>

				{/* Description */}
				<div>
					<label
						htmlFor="role-description"
						className="block text-sm font-medium text-foreground mb-1"
					>
						Description (optional)
					</label>
					<textarea
						id="role-description"
						value={description}
						onChange={(e) => setDescription(e.target.value)}
						placeholder="Describe what this role is for..."
						rows={3}
						className={cn(
							"w-full px-3 py-2 rounded-lg border border-border bg-background",
							"focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
							"transition-colors resize-none",
						)}
					/>
				</div>

				{/* Permissions */}
				<div>
					<h4 className="text-sm font-medium text-foreground mb-3">Permissions</h4>
					<div className="space-y-4">
						{Object.entries(permissionsByGroup).map(([group, perms]) => (
							<div key={group}>
								<h5 className="text-xs font-medium text-muted-foreground mb-2">{group}</h5>
								<div className="space-y-2">
									{perms.map((perm) => (
										<label
											key={perm.key}
											className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer"
										>
											<input
												type="checkbox"
												checked={permissions.includes(perm.key)}
												onChange={() => handleTogglePermission(perm.key)}
												className="w-4 h-4 rounded border-border text-brand-pop focus:ring-brand-pop/30"
											/>
											<span className="text-sm text-foreground">{perm.label}</span>
										</label>
									))}
								</div>
							</div>
						))}
					</div>
				</div>

				{/* Submit */}
				<div className="pt-4">
					<Button
						type="submit"
						className="w-full"
						disabled={!name.trim() || createRoleMutation.isPending}
					>
						{createRoleMutation.isPending ? "Creating..." : "Create Role"}
					</Button>
				</div>
			</form>
		</DetailPanel>
	);
}
