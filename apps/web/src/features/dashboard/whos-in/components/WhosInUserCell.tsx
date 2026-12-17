import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { UserAvatar } from "@/features/users/components/shared";
import type { WhosInUser } from "@/lib/api";
import { Building2 } from "lucide-react";

/**
 * Left cell of a Who's In row: avatar, name (+"You"), and a small office
 * building icon whose tooltip shows the user's assigned building · site.
 */
export function WhosInUserCell({ user }: { user: WhosInUser }) {
	const office = [user.buildingName, user.siteName].filter(Boolean).join(" · ");

	return (
		<div className="flex items-center gap-2.5 min-w-0 pr-3">
			<UserAvatar name={user.name} email={user.email} avatar={user.avatar} size="md" />
			<span className="truncate text-sm font-medium text-foreground" data-testid="whos-in-name">
				{user.name}
				{user.isSelf && (
					<span className="ml-1.5 text-xs font-normal text-muted-foreground">(You)</span>
				)}
			</span>
			{office && (
				<Tooltip>
					<TooltipTrigger asChild>
						<span
							className="shrink-0 text-muted-foreground/50 hover:text-muted-foreground transition-colors cursor-default"
							aria-label={`Office: ${office}`}
						>
							<Building2 className="w-3.5 h-3.5" aria-hidden="true" />
						</span>
					</TooltipTrigger>
					<TooltipContent>{office}</TooltipContent>
				</Tooltip>
			)}
		</div>
	);
}
