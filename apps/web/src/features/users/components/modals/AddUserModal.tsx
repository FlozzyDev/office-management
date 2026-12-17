import { Card, CardContent, CardHeader, CardTitle } from "@/components";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Link } from "react-router-dom";
import { CreateUserForm } from "./CreateUserForm";

interface AddUserModalProps {
	isOpen: boolean;
	onClose: () => void;
}

export function AddUserModal({ isOpen, onClose }: AddUserModalProps) {
	const queryClient = useQueryClient();

	if (!isOpen) return null;

	return (
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
			<Card className="w-full max-w-lg mx-4">
				<CardHeader className="flex flex-row items-center justify-between">
					<CardTitle>Add User</CardTitle>
					<button
						type="button"
						onClick={onClose}
						className="text-muted-foreground hover:text-foreground transition-colors"
					>
						<X className="w-5 h-5" aria-hidden="true" />
						<span className="sr-only">Close</span>
					</button>
				</CardHeader>
				<CardContent>
					<p className="text-sm text-muted-foreground mb-4">
						Anyone your sign-in policy lets in gets an account the first time they open the app. Add
						someone here to set their role and groups before that, or{" "}
						<Link to="/users/import" className="text-pop-700 hover:underline">
							import a CSV file
						</Link>
						.
					</p>
					<CreateUserForm
						onSuccess={() => queryClient.invalidateQueries({ queryKey: ["users"] })}
						onClose={onClose}
					/>
				</CardContent>
			</Card>
		</div>
	);
}
