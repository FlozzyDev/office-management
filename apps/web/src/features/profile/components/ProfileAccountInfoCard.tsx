import { LOGOUT_URL } from "@/lib/app";
import { ShieldCheck } from "lucide-react";

interface ProfileAccountInfoCardProps {
	email: string;
	createdAt?: string;
}

export function ProfileAccountInfoCard({ email, createdAt }: ProfileAccountInfoCardProps) {
	return (
		<div className="bg-card border border-gray-100 rounded-2xl p-6 shadow-sm">
			<div className="flex items-center gap-2 mb-4">
				<ShieldCheck className="w-5 h-5 text-gray-500" aria-hidden="true" />
				<h3 className="text-sm font-semibold text-foreground">Account Information</h3>
			</div>

			<div className="space-y-2.5">
				<div className="flex items-center justify-between text-sm">
					<span className="text-muted-foreground">Email</span>
					<span className="text-foreground">{email}</span>
				</div>
				<div className="flex items-center justify-between text-sm">
					<span className="text-muted-foreground">Sign-in</span>
					<a href={LOGOUT_URL} className="text-pop-700 hover:underline">
						Sign out
					</a>
				</div>
				{createdAt && (
					<div className="flex items-center justify-between text-sm">
						<span className="text-muted-foreground">Member since</span>
						<span className="text-foreground">
							{new Date(createdAt).toLocaleDateString("en-US", {
								year: "numeric",
								month: "short",
								day: "numeric",
							})}
						</span>
					</div>
				)}
			</div>
		</div>
	);
}
