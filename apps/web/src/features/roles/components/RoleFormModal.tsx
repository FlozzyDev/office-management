import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardContent, Button, Input } from "@/components";
import { rolesApi } from "@/lib/api";
import { PermissionPicker } from "./PermissionPicker";
import type { Role, Permission, CreateRoleRequest } from "@/lib/api";

interface RoleFormModalProps {
	isOpen: boolean;
	onClose: () => void;
	role?: Role | null;
}

export function RoleFormModal({ isOpen, onClose, role }: RoleFormModalProps) {
	const queryClient = useQueryClient();
	const isEditing = !!role;
	const isSystem = role?.isSystem ?? false;

	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [permissions, setPermissions] = useState<Permission[]>([]);
	const [isDefault, setIsDefault] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (role) {
			setName(role.name);
			setDescription(role.description || "");
			setPermissions(role.permissions);
			setIsDefault(role.isDefault);
		} else {
			setName("");
			setDescription("");
			setPermissions([]);
			setIsDefault(false);
		}
		setError(null);
	}, [role]);

	const createMutation = useMutation({
		mutationFn: (data: CreateRoleRequest) => rolesApi.create(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["roles"] });
			onClose();
		},
		onError: (err: Error) => {
			setError(err.message);
		},
	});

	const updateMutation = useMutation({
		mutationFn: (data: { id: string } & Partial<CreateRoleRequest>) =>
			rolesApi.update(data.id, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["roles"] });
			onClose();
		},
		onError: (err: Error) => {
			setError(err.message);
		},
	});

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);

		if (!name.trim()) {
			setError("Name is required");
			return;
		}

		if (permissions.length === 0) {
			setError("At least one permission is required");
			return;
		}

		if (isEditing && role) {
			updateMutation.mutate({
				id: role._id,
				name: name.trim(),
				description: description.trim() || undefined,
				permissions,
				isDefault,
			});
		} else {
			createMutation.mutate({
				name: name.trim(),
				description: description.trim() || undefined,
				permissions,
				isDefault,
			});
		}
	};

	const isPending = createMutation.isPending || updateMutation.isPending;

	if (!isOpen) return null;

	return (
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
			<Card className="w-full max-w-2xl mx-4 max-h-[90vh] overflow-hidden flex flex-col">
				<CardHeader>
					<CardTitle>{isEditing ? `Edit Role: ${role?.name}` : "Create Role"}</CardTitle>
				</CardHeader>
				<CardContent className="overflow-y-auto">
					<form onSubmit={handleSubmit} className="space-y-6">
						{error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg">{error}</div>}

						{isSystem && (
							<div className="bg-orange-50 text-orange-600 text-sm p-3 rounded-lg">
								This is a system role. Only permissions can be modified.
							</div>
						)}

						<Input
							id="name"
							label="Name"
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="e.g., Team Lead"
							required
							disabled={isSystem}
						/>

						<div className="space-y-1">
							<label
								htmlFor="description"
								className="block text-sm font-medium text-muted-foreground"
							>
								Description
							</label>
							<textarea
								id="description"
								value={description}
								onChange={(e) => setDescription(e.target.value)}
								placeholder="Optional description of this role's purpose"
								rows={2}
								disabled={isSystem}
								className="block w-full px-3 py-2 border border-border bg-input text-foreground rounded-lg shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-brand-pop focus:border-brand-pop disabled:opacity-50"
							/>
						</div>

						<div className="flex items-center gap-3">
							<input
								type="checkbox"
								id="isDefault"
								checked={isDefault}
								onChange={(e) => setIsDefault(e.target.checked)}
								disabled={isSystem}
								className="h-4 w-4 rounded border-border text-brand-pop focus:ring-brand-pop"
							/>
							<label htmlFor="isDefault" className="text-sm">
								Set as default role for new users
							</label>
						</div>

						<div className="space-y-2">
							<span className="block text-sm font-medium text-muted-foreground">Permissions</span>
							<div className="border border-border rounded-lg p-4">
								<PermissionPicker selected={permissions} onChange={setPermissions} />
							</div>
						</div>

						<div className="flex gap-3 pt-2">
							<Button
								type="button"
								variant="secondary"
								className="flex-1"
								onClick={onClose}
								disabled={isPending}
							>
								Cancel
							</Button>
							<Button type="submit" className="flex-1" isLoading={isPending}>
								{isEditing ? "Save Changes" : "Create Role"}
							</Button>
						</div>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
