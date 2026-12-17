import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardContent, Button, Input } from "@/components";
import { userGroupsApi } from "@/lib/api";
import type { UserGroup, CreateUserGroupRequest } from "@/lib/api";

interface GroupFormModalProps {
	isOpen: boolean;
	onClose: () => void;
	group?: UserGroup | null;
}

export function GroupFormModal({ isOpen, onClose, group }: GroupFormModalProps) {
	const queryClient = useQueryClient();
	const isEditing = !!group;

	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [color, setColor] = useState("#7AAD85");
	const [useCustomColor, setUseCustomColor] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (group) {
			setName(group.name);
			setDescription(group.description || "");
			setColor(group.color || "#7AAD85");
			setUseCustomColor(true); // When editing, always show the color picker
		} else {
			setName("");
			setDescription("");
			setColor("#7AAD85");
			setUseCustomColor(false);
		}
		setError(null);
	}, [group]);

	const createMutation = useMutation({
		mutationFn: (data: CreateUserGroupRequest) => userGroupsApi.create(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			onClose();
		},
		onError: (err: Error) => {
			setError(err.message);
		},
	});

	const updateMutation = useMutation({
		mutationFn: (data: { id: string } & Partial<CreateUserGroupRequest>) =>
			userGroupsApi.update(data.id, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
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

		if (isEditing && group) {
			updateMutation.mutate({
				id: group._id,
				name: name.trim(),
				description: description.trim() || undefined,
				color: color,
			});
		} else {
			createMutation.mutate({
				name: name.trim(),
				description: description.trim() || undefined,
				color: useCustomColor ? color : undefined,
			});
		}
	};

	const isPending = createMutation.isPending || updateMutation.isPending;

	if (!isOpen) return null;

	return (
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
			<Card className="w-full max-w-md mx-4">
				<CardHeader>
					<CardTitle>{isEditing ? `Edit Group: ${group?.name}` : "Create Group"}</CardTitle>
				</CardHeader>
				<CardContent>
					<form onSubmit={handleSubmit} className="space-y-4">
						{error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg">{error}</div>}

						<Input
							id="name"
							label="Name"
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="e.g., Engineering, Marketing"
							required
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
								placeholder="Optional description of this group"
								rows={2}
								className="block w-full px-3 py-2 border border-border bg-input text-foreground rounded-lg shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-brand-pop focus:border-brand-pop"
							/>
						</div>

						<div className="space-y-1">
							<div className="flex items-center justify-between">
								<label htmlFor="color" className="block text-sm font-medium text-muted-foreground">
									Color
								</label>
								{!isEditing && (
									<label className="flex items-center gap-2 cursor-pointer">
										<input
											type="checkbox"
											checked={useCustomColor}
											onChange={(e) => {
												setUseCustomColor(e.target.checked);
												if (e.target.checked && !color) {
													setColor("#7AAD85");
												}
											}}
											className="w-4 h-4 rounded border-border"
										/>
										<span className="text-xs text-muted-foreground">Custom</span>
									</label>
								)}
							</div>
							{isEditing || useCustomColor ? (
								<div className="flex items-center gap-2">
									<input
										id="color"
										type="color"
										value={color}
										onChange={(e) => setColor(e.target.value)}
										className="w-10 h-10 rounded-lg border border-border cursor-pointer"
									/>
									<span className="text-sm text-muted-foreground">{color}</span>
								</div>
							) : (
								<p className="text-sm text-muted-foreground">
									A color will be automatically assigned
								</p>
							)}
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
								{isEditing ? "Save Changes" : "Create Group"}
							</Button>
						</div>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
