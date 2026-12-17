import { Button } from "@/components";
import { FlipHorizontal2 } from "lucide-react";
import { toggleFlip } from "../../lib/draft-structure";
import { editDraft } from "../../store/map-draft-store";

/** Mirrors a placed desk or object left to right (M). */
export function FlipButton({ id, flipped }: { id: string; flipped: boolean }) {
	return (
		<Button
			variant={flipped ? "pop" : "secondary"}
			className="w-full mt-3"
			onClick={() => editDraft((draft) => toggleFlip(draft, [id]))}
			data-testid="flip-button"
		>
			<FlipHorizontal2 className="w-4 h-4 mr-2" />
			{flipped ? "Flipped" : "Flip"}
		</Button>
	);
}
