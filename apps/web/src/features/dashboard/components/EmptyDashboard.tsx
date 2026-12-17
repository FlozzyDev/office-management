import { Button } from "@/components";
import { EmptyState } from "@/components/feedback/EmptyState";
import { Calendar } from "lucide-react";
import { useNavigate } from "react-router-dom";

/**
 * Empty state for the user dashboard when there are no reservations
 */
export function EmptyDashboard() {
	const navigate = useNavigate();

	return (
		<EmptyState
			icon={Calendar}
			title="No upcoming bookings"
			description="You don't have any reservations scheduled. Browse the map to find and book available spaces."
			action={<Button onClick={() => navigate("/maps")}>Browse Maps</Button>}
		/>
	);
}
