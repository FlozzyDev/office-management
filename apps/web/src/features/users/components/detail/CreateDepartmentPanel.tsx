import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button, Input, DetailPanel } from "@/components";
import { Building2 } from "lucide-react";
import { userDepartmentsApi } from "@/lib/api";

interface CreateDepartmentPanelProps {
	onClose: () => void;
	onSuccess?: () => void;
}

export function CreateDepartmentPanel({ onClose, onSuccess }: CreateDepartmentPanelProps) {
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");

	const createDeptMutation = useMutation({
		mutationFn: (data: { name: string; description?: string }) => userDepartmentsApi.create(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-departments"] });
			onSuccess?.();
			onClose();
		},
	});

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (name.trim()) {
			createDeptMutation.mutate({
				name: name.trim(),
				description: description.trim() || undefined,
			});
		}
	};

	const titleIcon = <Building2 className="w-4 h-4 text-muted-foreground" />;

	return (
		<DetailPanel title="Create Department" titleIcon={titleIcon} onClose={onClose}>
			<form onSubmit={handleSubmit} className="space-y-6">
				{/* Name */}
				<div>
					<label htmlFor="dept-name" className="block text-sm font-medium text-foreground mb-1">
						Department Name
					</label>
					<Input
						id="dept-name"
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="e.g., Engineering"
						required
					/>
				</div>

				{/* Description */}
				<div>
					<label
						htmlFor="dept-description"
						className="block text-sm font-medium text-foreground mb-1"
					>
						Description (optional)
					</label>
					<textarea
						id="dept-description"
						value={description}
						onChange={(e) => setDescription(e.target.value)}
						placeholder="Describe this department..."
						rows={3}
						className={cn(
							"w-full px-3 py-2 rounded-lg border border-border bg-background",
							"focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
							"transition-colors resize-none",
						)}
					/>
				</div>

				{/* Submit */}
				<div className="pt-4">
					<Button
						type="submit"
						className="w-full"
						disabled={!name.trim() || createDeptMutation.isPending}
					>
						{createDeptMutation.isPending ? "Creating..." : "Create Department"}
					</Button>
				</div>
			</form>
		</DetailPanel>
	);
}
