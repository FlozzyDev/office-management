import { AlertBanner, Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components";
import { TimezoneSelect } from "@/components/ui/TimezoneSelect";
import { placesApi } from "@/lib/api";
import type { CreatePlaceRequest, Place } from "@/lib/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

const DEFAULT_SCHEDULE = {
	monday: { isOpen: true, start: "09:00", end: "17:00" },
	tuesday: { isOpen: true, start: "09:00", end: "17:00" },
	wednesday: { isOpen: true, start: "09:00", end: "17:00" },
	thursday: { isOpen: true, start: "09:00", end: "17:00" },
	friday: { isOpen: true, start: "09:00", end: "17:00" },
	saturday: { isOpen: false },
	sunday: { isOpen: false },
};

interface CreatePlaceModalProps {
	isOpen: boolean;
	onClose: () => void;
	places: Place[];
	type: CreatePlaceRequest["type"];
	parentId: string | null;
}

/**
 * CreatePlaceModal - Modal dialog for creating a Site, Building, or Floor.
 *
 * The type and parent are fixed by the caller — the user can only edit the
 * name (and timezone, for Sites). Building/Floor display their locked parent.
 */
export function CreatePlaceModal({
	isOpen,
	onClose,
	places,
	type,
	parentId,
}: CreatePlaceModalProps) {
	const queryClient = useQueryClient();
	const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const [name, setName] = useState("");
	const [timezone, setTimezone] = useState(browserTimezone);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (isOpen) {
			setName("");
			setTimezone(browserTimezone);
			setError(null);
		}
	}, [isOpen, browserTimezone]);

	const createMutation = useMutation({
		mutationFn: placesApi.create,
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["places"] });
			onClose();
		},
		onError: (err: Error) => {
			setError(err.message);
		},
	});

	if (!isOpen) return null;

	const parent = parentId ? places.find((p) => p._id === parentId) : null;
	const parentLabel = type === "Building" ? "Site" : "Building";

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);

		if (type === "Site") {
			createMutation.mutate({
				name,
				type: "Site",
				parent_id: null,
				working_hours_config: {
					timezone,
					inherits: false,
					schedule: DEFAULT_SCHEDULE,
				},
			});
			return;
		}

		createMutation.mutate({
			name,
			type,
			parent_id: parentId,
		});
	};

	return (
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
			<Card className="w-full max-w-md mx-4">
				<CardHeader>
					<CardTitle>Create {type}</CardTitle>
				</CardHeader>
				<CardContent>
					<form onSubmit={handleSubmit} className="space-y-4">
						{error && <AlertBanner variant="error" message={error} />}

						{type !== "Site" && parent && (
							<div className="space-y-1">
								<div className="block text-sm font-medium text-muted-foreground">{parentLabel}</div>
								<div className="block w-full px-3 py-2 border border-border rounded-lg text-sm bg-muted text-foreground">
									{parent.name}
								</div>
							</div>
						)}

						<Input
							id="name"
							label="Name"
							value={name}
							onChange={(e) => setName(e.target.value)}
							required
							autoFocus
						/>

						{type === "Site" && (
							<div className="space-y-1">
								<label
									htmlFor="site-timezone"
									className="block text-sm font-medium text-muted-foreground"
								>
									Site Timezone
								</label>
								<TimezoneSelect value={timezone} onChange={setTimezone} />
							</div>
						)}

						<div className="flex gap-3 pt-2">
							<Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
								Cancel
							</Button>
							<Button type="submit" className="flex-1" isLoading={createMutation.isPending}>
								Create
							</Button>
						</div>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
