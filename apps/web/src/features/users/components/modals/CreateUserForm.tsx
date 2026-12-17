import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	Input,
} from "@/components";
import { useUserGroups } from "@/hooks/useUserGroups";
import { usersApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { GroupTag } from "../shared/GroupTag";

type CreateUserRole = "Member" | "Visitor";

const ROLE_LABELS: Record<CreateUserRole, string> = {
	Member: "Member",
	Visitor: "Visitor",
};

interface CreateUserFormProps {
	onSuccess: () => void;
	onClose: () => void;
}

export function CreateUserForm({ onSuccess, onClose }: CreateUserFormProps) {
	const [firstName, setFirstName] = useState("");
	const [lastName, setLastName] = useState("");
	const [email, setEmail] = useState("");
	const [role, setRole] = useState<CreateUserRole>("Member");
	const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);

	// Fetch available groups
	const { userGroups: groups } = useUserGroups();

	const createMutation = useMutation({
		mutationFn: usersApi.create,
		onSuccess: () => {
			onSuccess();
			onClose();
			setFirstName("");
			setLastName("");
			setEmail("");
			setRole("Member");
			setSelectedGroupIds([]);
		},
		onError: (err: Error) => {
			setError(err.message);
		},
	});

	const toggleGroup = (groupId: string) => {
		setSelectedGroupIds((prev) =>
			prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
		);
	};

	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				setError(null);
				const name = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
				createMutation.mutate({
					name,
					firstName: firstName.trim(),
					lastName: lastName.trim(),
					email,
					role,
					groupIds: selectedGroupIds.length > 0 ? selectedGroupIds : undefined,
				});
			}}
			className="space-y-4"
		>
			{error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg">{error}</div>}
			<div className="flex gap-3">
				<div className="flex-1">
					<Input
						id="firstName"
						label="First Name"
						value={firstName}
						onChange={(e) => setFirstName(e.target.value)}
						placeholder="John"
						required
					/>
				</div>
				<div className="flex-1">
					<Input
						id="lastName"
						label="Last Name"
						value={lastName}
						onChange={(e) => setLastName(e.target.value)}
						placeholder="Doe"
						required
					/>
				</div>
			</div>
			<Input
				id="email"
				label="Email"
				type="email"
				value={email}
				onChange={(e) => setEmail(e.target.value)}
				placeholder="john@example.com"
				required
			/>
			<div className="space-y-1">
				<span className="block text-sm font-medium text-muted-foreground">Role</span>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<button
							type="button"
							className="flex items-center justify-between w-full px-3 py-2 border border-border bg-input text-foreground rounded-lg shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-brand-pop focus:border-brand-pop"
						>
							<span>{ROLE_LABELS[role || "Member"]}</span>
							<ChevronDown className="w-4 h-4 text-muted-foreground" />
						</button>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						align="start"
						className="w-[var(--radix-dropdown-menu-trigger-width)]"
					>
						<DropdownMenuRadioGroup
							value={role}
							onValueChange={(value) => setRole(value as CreateUserRole)}
						>
							<DropdownMenuRadioItem value="Member">Member</DropdownMenuRadioItem>
							<DropdownMenuRadioItem value="Visitor">Visitor</DropdownMenuRadioItem>
						</DropdownMenuRadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>

			{/* Group picker */}
			{groups.length > 0 && (
				<div className="space-y-2">
					<span className="block text-sm font-medium text-muted-foreground">Groups (optional)</span>
					<div className="flex flex-wrap gap-2">
						{groups.map((group) => {
							const isSelected = selectedGroupIds.includes(group._id);
							return (
								<button
									key={group._id}
									type="button"
									onClick={() => toggleGroup(group._id)}
									className={cn(
										"relative rounded-md transition-all",
										isSelected ? "scale-105" : "opacity-50 hover:opacity-80",
									)}
								>
									<GroupTag group={group} size="md" />
									{isSelected && (
										<span className="absolute -top-1 -right-1 w-4 h-4 bg-foreground rounded-full flex items-center justify-center">
											<Check className="w-2.5 h-2.5 text-background" />
										</span>
									)}
								</button>
							);
						})}
					</div>
					{selectedGroupIds.length > 0 && (
						<p className="text-xs text-muted-foreground">
							{selectedGroupIds.length} group
							{selectedGroupIds.length !== 1 ? "s" : ""} selected
						</p>
					)}
				</div>
			)}

			<div className="flex gap-3 pt-2">
				<Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
					Cancel
				</Button>
				<Button type="submit" className="flex-1" isLoading={createMutation.isPending}>
					Create
				</Button>
			</div>
		</form>
	);
}
