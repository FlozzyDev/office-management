import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { DetailPanel, TabButtons, Button } from "@/components";
import { spacesApi } from "@/lib/api";
import { SpaceDetailsContent } from "./SpaceDetailsContent";
import { SpaceOwnershipContent } from "@/features/shared";

type SpaceTab = "details" | "assignments";

interface SpaceDetailPanelProps {
	spaceId: string;
	floorId: string;
	onClose: () => void;
	onDelete: (spaceId: string) => void;
	isDeleting: boolean;
}

const TAB_OPTIONS: { value: SpaceTab; label: string }[] = [
	{ value: "details", label: "Details" },
	{ value: "assignments", label: "Assignments" },
];

/**
 * SpaceDetailPanel - Shows details for a selected space with tab navigation
 *
 * Note: Booking policies are configured at the Floor level, not per-space.
 * See FloorPolicyEditor for policy configuration.
 */
export function SpaceDetailPanel({
	spaceId,
	floorId,
	onClose,
	onDelete,
	isDeleting,
}: SpaceDetailPanelProps) {
	const navigate = useNavigate();
	const [activeTab, setActiveTab] = useState<SpaceTab>("details");

	// Fetch space data
	const { data: space, isLoading } = useQuery({
		queryKey: ["space", spaceId],
		queryFn: () => spacesApi.getById(spaceId),
	});

	if (isLoading || !space) {
		return (
			<DetailPanel title="Loading..." onClose={onClose}>
				<div className="flex items-center justify-center py-8">
					<div className="animate-pulse text-muted-foreground">Loading space...</div>
				</div>
			</DetailPanel>
		);
	}

	const titleIcon = <span className="w-4 h-4 rounded-sm bg-teal-500" />;

	return (
		<DetailPanel
			title={space.label || "Space Details"}
			titleIcon={titleIcon}
			onClose={onClose}
			scrollable={false}
		>
			{/* Tab Navigation */}
			<div className="px-4 pt-4">
				<TabButtons<SpaceTab> options={TAB_OPTIONS} activeTab={activeTab} onChange={setActiveTab} />
			</div>

			{/* Tab Content */}
			{activeTab === "details" && (
				<SpaceDetailsContent
					spaceId={spaceId}
					floorId={floorId}
					space={space}
					onDelete={onDelete}
					isDeleting={isDeleting}
				/>
			)}

			{activeTab === "assignments" && (
				<SpaceOwnershipContent spaceId={spaceId} spaceOwner={space.space_owner} />
			)}

			{/* View On Map button */}
			<div className="p-4 border-t border-border mt-auto">
				<Button
					variant="outline"
					className="w-full"
					onClick={() => navigate(`/maps/${floorId}?spaceId=${spaceId}`)}
				>
					View On Map
				</Button>
			</div>
		</DetailPanel>
	);
}
