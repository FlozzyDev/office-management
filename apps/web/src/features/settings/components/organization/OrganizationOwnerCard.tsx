import { Card, CardContent, CardHeader, CardTitle } from "@/components";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import { settingsApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";

function formatOwnerSince(iso?: string | null): string {
	if (!iso) return "—";
	return new Date(iso).toLocaleDateString("en-US", {
		year: "2-digit",
		month: "numeric",
		day: "numeric",
	});
}

export function OrganizationOwnerCard() {
	const { data, isLoading } = useQuery({
		queryKey: ["organization-owner"],
		queryFn: settingsApi.getOwner,
		staleTime: 5 * 60 * 1000,
	});

	const owner = data?.owner;

	return (
		<Card className="h-full flex flex-col">
			<CardHeader>
				<div className="flex items-baseline justify-between">
					<CardTitle>Account Owner</CardTitle>
					{owner?.joinedAt && (
						<span className="text-xs text-muted-foreground">
							Owner since: {formatOwnerSince(owner.joinedAt)}
						</span>
					)}
				</div>
			</CardHeader>
			<CardContent className="flex-1 flex flex-col">
				{isLoading ? (
					<div className="flex items-center gap-3 animate-pulse">
						<div className="w-16 h-16 rounded-full bg-gray-200" />
						<div className="space-y-2 flex-1">
							<div className="h-4 w-32 bg-gray-200 rounded" />
							<div className="h-3 w-40 bg-gray-200 rounded" />
						</div>
					</div>
				) : owner ? (
					<div className="flex items-center gap-3">
						<UserAvatar
							name={owner.name}
							email={owner.email}
							imageUrl={owner.profilePicture}
							avatar={owner.avatar}
							size="xl"
						/>
						<div className="min-w-0 flex-1">
							<p className="font-medium text-foreground truncate">{owner.name ?? owner.email}</p>
							<p className="text-sm text-muted-foreground truncate">{owner.email}</p>
						</div>
					</div>
				) : (
					<p className="text-sm text-muted-foreground">No owner found.</p>
				)}
			</CardContent>
		</Card>
	);
}
