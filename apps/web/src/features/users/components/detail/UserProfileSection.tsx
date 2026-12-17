import { Button, Input } from "@/components";
import type { User } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AvatarUploader } from "../shared/AvatarUploader";

interface UserProfileSectionProps {
	user: User;
	userId: string;
	/** When true, all editing is disabled (non-admin viewers) */
	readOnly?: boolean;
	// Name editing
	isEditing: boolean;
	editedName: string;
	onEditedNameChange: (name: string) => void;
	onStartEdit: () => void;
	onSaveName: () => void;
	onCancelEdit: () => void;
	// Title editing
	isEditingTitle: boolean;
	editedTitle: string;
	onEditedTitleChange: (title: string) => void;
	onStartEditTitle: () => void;
	onSaveTitle: () => void;
	onCancelEditTitle: () => void;
	// Mutation states
	isUpdating: boolean;
}

export function UserProfileSection({
	user,
	userId,
	readOnly: isReadOnly = false,
	isEditing,
	editedName,
	onEditedNameChange,
	onStartEdit,
	onSaveName,
	onCancelEdit,
	isEditingTitle,
	editedTitle,
	onEditedTitleChange,
	onStartEditTitle,
	onSaveTitle,
	onCancelEditTitle,
	isUpdating,
}: UserProfileSectionProps) {
	return (
		<>
			{/* User Avatar & Name */}
			<div className="flex flex-col items-center text-center">
				<AvatarUploader
					userId={userId}
					userName={user.name || ""}
					userEmail={user.email || ""}
					currentAvatar={user.avatar}
					isReadOnly={isReadOnly}
				/>
				<div className="mt-3 w-full">
					{isEditing && !isReadOnly ? (
						<div className="space-y-2">
							<Input
								value={editedName}
								onChange={(e) => onEditedNameChange(e.target.value)}
								className="text-center w-full"
								autoFocus
							/>
							<div className="flex items-center justify-center gap-2">
								<Button size="sm" onClick={onSaveName} disabled={isUpdating}>
									Save
								</Button>
								<Button size="sm" variant="outline" onClick={onCancelEdit}>
									Cancel
								</Button>
							</div>
						</div>
					) : isReadOnly ? (
						<span className="font-semibold text-lg text-foreground">{user.name}</span>
					) : (
						<button
							type="button"
							onClick={onStartEdit}
							className="font-semibold text-lg text-foreground hover:text-brand-pop transition-colors cursor-pointer inline-flex items-center gap-1"
							title="Edit name"
						>
							{user.name}
							<EditPencilIcon size="sm" />
						</button>
					)}
				</div>

				{/* Title with edit button */}
				{isReadOnly ? (
					user.title && <p className="text-sm text-muted-foreground">{user.title}</p>
				) : isEditingTitle ? (
					<div className="mt-1 space-y-2 w-full">
						<Input
							value={editedTitle}
							onChange={(e) => onEditedTitleChange(e.target.value)}
							placeholder="Job Title"
							className="text-center text-sm w-full"
							autoFocus
						/>
						<div className="flex items-center justify-center gap-2">
							<Button size="sm" onClick={onSaveTitle} disabled={isUpdating}>
								Save
							</Button>
							<Button size="sm" variant="outline" onClick={onCancelEditTitle}>
								Cancel
							</Button>
						</div>
					</div>
				) : (
					<button
						type="button"
						onClick={onStartEditTitle}
						className={cn(
							"text-sm mt-1 transition-colors cursor-pointer inline-flex items-center gap-1",
							user.title
								? "text-muted-foreground hover:text-brand-pop"
								: "text-muted-foreground/50 hover:text-muted-foreground",
						)}
						title="Edit title"
					>
						{user.title || "Job Title"}
						<EditPencilIcon size="xs" />
					</button>
				)}

				<p className="text-sm text-muted-foreground mt-1">{user.email}</p>
			</div>
		</>
	);
}

/** Small inline pencil icon used for edit buttons */
function EditPencilIcon({ size }: { size: "sm" | "xs" }) {
	const cls = size === "sm" ? "w-3.5 h-3.5" : "w-3 h-3";
	return (
		<svg className={cls} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={2}
				d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
			/>
		</svg>
	);
}
