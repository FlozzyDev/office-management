import { Button } from "@/components/ui/Button";

interface SpaceInfo {
	spaceName: string;
	spaceType: string;
	floorName: string;
	buildingName?: string;
}

interface ConfirmationCardProps {
	spaceInfo: SpaceInfo;
	onConfirm: () => void;
	isLoading: boolean;
}

/**
 * Displays space information and a prominent "Confirm Check-In" button.
 * Used on the scan page after token verification.
 */
export function ConfirmationCard({ spaceInfo, onConfirm, isLoading }: ConfirmationCardProps) {
	const subtitle = spaceInfo.buildingName
		? `${spaceInfo.floorName} \u00B7 ${spaceInfo.buildingName}`
		: spaceInfo.floorName;

	return (
		<div className="w-full bg-card border border-border rounded-2xl p-6 text-center space-y-6">
			{/* Space icon */}
			<div className="w-16 h-16 mx-auto rounded-2xl bg-pop-50 flex items-center justify-center">
				<svg
					className="w-8 h-8 text-pop-600"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					strokeWidth={1.5}
					aria-hidden="true"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
					/>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z"
					/>
				</svg>
			</div>

			{/* Space details */}
			<div className="space-y-1">
				<h2 className="text-xl font-semibold text-foreground">{spaceInfo.spaceName}</h2>
				<p className="text-sm text-muted-foreground">{subtitle}</p>
				<p className="text-xs text-muted-foreground/70">{spaceInfo.spaceType}</p>
			</div>

			{/* Confirm button */}
			<Button
				size="lg"
				variant="primary"
				className="w-full"
				onClick={onConfirm}
				isLoading={isLoading}
				disabled={isLoading}
			>
				Confirm Check-In
			</Button>
		</div>
	);
}
