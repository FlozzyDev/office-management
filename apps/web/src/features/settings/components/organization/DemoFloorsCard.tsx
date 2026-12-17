import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components";
import { settingsApi } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

export function DemoFloorsCard() {
	const queryClient = useQueryClient();
	const [isLoading, setIsLoading] = useState(false);

	async function handleLoad() {
		setIsLoading(true);
		try {
			const result = await settingsApi.loadDemoFloors();
			const added = result.floors.filter((f) => f.imported).length;
			await queryClient.invalidateQueries();
			toast.success(
				added > 0
					? `Added ${added} demo floors under "${result.site.name}"`
					: `The demo floors are already in "${result.site.name}"`,
			);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Could not load the demo floors");
		} finally {
			setIsLoading(false);
		}
	}

	return (
		<Card className="h-full">
			<CardHeader>
				<CardTitle>Demo Floors</CardTitle>
			</CardHeader>
			<CardContent className="flex items-start justify-between gap-4">
				<p className="text-sm text-muted-foreground">
					Adds a demo site with eight sample floors, so you can try booking before drawing your own
					office. Delete the site when you are done.
				</p>
				<Button
					onClick={handleLoad}
					isLoading={isLoading}
					disabled={isLoading}
					className="flex-shrink-0"
				>
					Load
				</Button>
			</CardContent>
		</Card>
	);
}
