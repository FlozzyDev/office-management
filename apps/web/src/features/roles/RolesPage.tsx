import { Button, Card, CardContent, Spinner } from "@/components";
import { useRoles } from "@/hooks/useRoles";
import { rolesApi } from "@/lib/api";
import type { Role } from "@/lib/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { RoleFormModal } from "./components/RoleFormModal";

const PERMISSION_LABELS: Record<string, string> = {
	view_admin: "View Admin",
	manage_users: "Manage Users",
	manage_user_groups: "Manage Groups",
	manage_places: "Manage Places",
	manage_spaces: "Manage Spaces",
	manage_roles: "Manage Roles",
	manage_settings: "Manage Settings",
	book_spaces: "Book Spaces",
	view_maps: "View Maps",
};

function RoleRow({
	role,
	onEdit,
	onDelete,
	isDeleting,
}: {
	role: Role;
	onEdit: () => void;
	onDelete: () => void;
	isDeleting: boolean;
}) {
	return (
		<tr className="hover:bg-muted/50">
			<td className="px-6 py-4">
				<div className="flex items-center gap-3">
					<div>
						<div className="flex items-center gap-2">
							<span className="text-sm font-medium text-foreground">{role.name}</span>
							{role.isSystem && (
								<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-700">
									System
								</span>
							)}
							{role.isDefault && (
								<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
									Default
								</span>
							)}
						</div>
						{role.description && (
							<div className="text-sm text-muted-foreground mt-0.5">{role.description}</div>
						)}
					</div>
				</div>
			</td>
			<td className="px-6 py-4">
				<div className="flex flex-wrap gap-1.5 max-w-md">
					{role.permissions.slice(0, 4).map((permission) => (
						<span
							key={permission}
							className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-muted text-muted-foreground"
						>
							{PERMISSION_LABELS[permission] || permission}
						</span>
					))}
					{role.permissions.length > 4 && (
						<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-muted text-muted-foreground">
							+{role.permissions.length - 4} more
						</span>
					)}
				</div>
			</td>
			<td className="px-6 py-4 whitespace-nowrap text-right text-sm">
				<div className="flex items-center justify-end gap-2">
					<Button variant="outline" size="sm" onClick={onEdit}>
						Edit
					</Button>
					{!role.isSystem && (
						<Button
							variant="danger"
							size="sm"
							onClick={onDelete}
							isLoading={isDeleting}
							disabled={isDeleting}
						>
							Delete
						</Button>
					)}
				</div>
			</td>
		</tr>
	);
}

export function RolesPage() {
	const queryClient = useQueryClient();
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingRole, setEditingRole] = useState<Role | null>(null);
	const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);

	const { roles, isLoading, error } = useRoles();

	const deleteMutation = useMutation({
		mutationFn: rolesApi.delete,
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["roles"] });
			setDeletingRoleId(null);
		},
		onError: (err: Error) => {
			alert(`Failed to delete role: ${err.message}`);
			setDeletingRoleId(null);
		},
	});

	const handleEdit = (role: Role) => {
		setEditingRole(role);
		setIsModalOpen(true);
	};

	const handleCreate = useCallback(() => {
		setEditingRole(null);
		setIsModalOpen(true);
	}, []);

	const handleDelete = (role: Role) => {
		if (
			confirm(
				`Are you sure you want to delete the "${role.name}" role? Users with this role will need to be reassigned.`,
			)
		) {
			setDeletingRoleId(role._id);
			deleteMutation.mutate(role._id);
		}
	};

	const handleCloseModal = () => {
		setIsModalOpen(false);
		setEditingRole(null);
	};

	// Separate system roles and custom roles
	const systemRoles = roles.filter((r) => r.isSystem);
	const customRoles = roles.filter((r) => !r.isSystem);

	return (
		<main className="flex flex-col h-page">
			<div className="flex-1 overflow-auto p-6">
				<div className="space-y-6">
					<div className="flex items-center justify-between">
						<div>
							<h1 className="text-xl font-semibold">Roles</h1>
							<p className="text-sm text-muted-foreground">
								Manage roles and permissions ({roles.length} roles)
							</p>
						</div>
						<Button onClick={handleCreate}>Create Role</Button>
					</div>

					{/* System Roles */}
					<div>
						<h2 className="text-lg font-semibold mb-3">System Roles</h2>
						<Card>
							<CardContent className="p-0">
								{isLoading ? (
									<div className="flex items-center justify-center py-12">
										<Spinner />
									</div>
								) : error ? (
									<div className="text-center py-12 text-red-600">Failed to load roles</div>
								) : systemRoles.length === 0 ? (
									<div className="text-center py-12 text-muted-foreground">
										No system roles found
									</div>
								) : (
									<table className="w-full">
										<thead className="bg-muted border-b border-border">
											<tr>
												<th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
													Role
												</th>
												<th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
													Permissions
												</th>
												<th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
													Actions
												</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-border">
											{systemRoles.map((role) => (
												<RoleRow
													key={role._id}
													role={role}
													onEdit={() => handleEdit(role)}
													onDelete={() => handleDelete(role)}
													isDeleting={deletingRoleId === role._id}
												/>
											))}
										</tbody>
									</table>
								)}
							</CardContent>
						</Card>
					</div>

					{/* Custom Roles */}
					<div>
						<h2 className="text-lg font-semibold mb-3">Custom Roles</h2>
						<Card>
							<CardContent className="p-0">
								{isLoading ? (
									<div className="flex items-center justify-center py-12">
										<Spinner />
									</div>
								) : error ? (
									<div className="text-center py-12 text-red-600">Failed to load roles</div>
								) : customRoles.length === 0 ? (
									<div className="text-center py-12 text-muted-foreground">
										<p>No custom roles yet</p>
										<p className="text-sm mt-1">
											Create a custom role to define specific permissions for your team
										</p>
									</div>
								) : (
									<table className="w-full">
										<thead className="bg-muted border-b border-border">
											<tr>
												<th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
													Role
												</th>
												<th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
													Permissions
												</th>
												<th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
													Actions
												</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-border">
											{customRoles.map((role) => (
												<RoleRow
													key={role._id}
													role={role}
													onEdit={() => handleEdit(role)}
													onDelete={() => handleDelete(role)}
													isDeleting={deletingRoleId === role._id}
												/>
											))}
										</tbody>
									</table>
								)}
							</CardContent>
						</Card>
					</div>
				</div>
			</div>

			<RoleFormModal isOpen={isModalOpen} onClose={handleCloseModal} role={editingRole} />
		</main>
	);
}
