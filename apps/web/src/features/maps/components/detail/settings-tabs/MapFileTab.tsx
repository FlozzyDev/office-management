import { AlertBanner, Button } from "@/components";
import { AdminSettingsSection } from "@/components/layout/AdminSettingsPanel";
import { ConfirmModal } from "@/components/modals";
import { ApiError, type MapImportRefusedError, type Place, mapsApi, tracesApi } from "@/lib/api";
import type { MapCommitSummary } from "@app/core-domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

const MAX_BYTES = 5 * 1024 * 1024;

const MAP_QUERIES = [
	"trace",
	"layout",
	"spaces",
	"floorIcons",
	"floorObjects",
	"floorLabels",
	"reservations",
];

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

function counts(summary: MapCommitSummary, field: "created" | "deleted") {
	return [
		plural(summary.spaces[field], "space"),
		plural(summary.objects[field], "object"),
		plural(summary.icons[field], "icon"),
		...(field === "deleted" ? [plural(summary.labels.deleted, "label")] : []),
	].join(", ");
}

interface Failure {
	message: string;
	problems: string[];
}

/** Replaces a floor with a map.json drawn outside the app. */
export function MapFileTab({ place }: { place: Place }) {
	const queryClient = useQueryClient();
	const inputRef = useRef<HTMLInputElement>(null);
	const [file, setFile] = useState<File | null>(null);
	const [failure, setFailure] = useState<Failure | null>(null);
	const [confirming, setConfirming] = useState(false);

	const { data: trace } = useQuery({
		queryKey: ["trace", place._id],
		queryFn: () => tracesApi.getByPlaceId(place._id),
		retry: false,
	});
	const hasMap = !!trace?.foundation;

	const importMutation = useMutation({
		mutationFn: (map: unknown) => mapsApi.importFile(place._id, map),
		onSuccess: async () => {
			setFile(null);
			if (inputRef.current) inputRef.current.value = "";
			await Promise.all(
				MAP_QUERIES.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
			);
		},
		onError: (error: Error) => {
			const data = error instanceof ApiError ? error.getData<MapImportRefusedError>() : undefined;
			setFailure({
				message: error.message || "The import failed",
				problems: Array.isArray(data?.details) ? data.details : [],
			});
		},
	});

	const choose = (next: File | null) => {
		setFile(next);
		setFailure(null);
		importMutation.reset();
	};

	const runImport = async () => {
		setConfirming(false);
		if (!file) return;
		setFailure(null);
		if (file.size > MAX_BYTES) {
			setFailure({ message: "The map file is too large. Maximum size is 5MB.", problems: [] });
			return;
		}
		let map: unknown;
		try {
			map = JSON.parse(await file.text());
		} catch {
			setFailure({ message: `${file.name} is not a JSON file.`, problems: [] });
			return;
		}
		importMutation.mutate(map);
	};

	const summary = importMutation.data?.summary;
	const removedAnything =
		!!summary &&
		summary.spaces.deleted +
			summary.objects.deleted +
			summary.icons.deleted +
			summary.labels.deleted >
			0;

	return (
		<>
			<AdminSettingsSection
				title="Import map file"
				description="Replace this floor with a map.json drawn outside the app."
			>
				<p className="text-xs text-muted-foreground mb-3">
					Importing removes everything on this floor first: spaces, objects, icons, labels and the
					floor plan picture. Upcoming reservations on removed spaces are cancelled.
				</p>
				<label htmlFor="map-file" className="block text-sm font-medium text-foreground mb-1.5">
					Map file
				</label>
				<input
					ref={inputRef}
					id="map-file"
					type="file"
					accept=".json,application/json"
					disabled={importMutation.isPending}
					onChange={(e) => choose(e.target.files?.[0] ?? null)}
					className="block w-full text-sm text-foreground mb-4"
				/>
				<Button
					variant={hasMap ? "danger" : "pop"}
					className="w-full"
					disabled={!file}
					isLoading={importMutation.isPending}
					onClick={() => (hasMap ? setConfirming(true) : runImport())}
				>
					{hasMap ? "Replace floor" : "Import"}
				</Button>
			</AdminSettingsSection>

			{failure && (
				<div className="space-y-2">
					<AlertBanner variant="error" message={failure.message} className="rounded-xl" />
					{failure.problems.length > 0 && (
						<ul className="list-disc pl-5 text-sm text-destructive space-y-1">
							{failure.problems.map((problem) => (
								<li key={problem}>{problem}</li>
							))}
						</ul>
					)}
				</div>
			)}

			{summary && (
				<div className="space-y-2">
					<AlertBanner variant="success" message="Map imported." className="rounded-xl" />
					<p className="text-sm text-foreground">Created: {counts(summary, "created")}.</p>
					{removedAnything && (
						<p className="text-sm text-foreground">
							Removed: {counts(summary, "deleted")};{" "}
							{plural(summary.cancelledReservations, "reservation")} cancelled.
						</p>
					)}
				</div>
			)}

			<ConfirmModal
				isOpen={confirming}
				onClose={() => setConfirming(false)}
				onConfirm={runImport}
				title="Replace floor?"
				message={
					<p>
						Everything on <strong>{place.name}</strong> is replaced by {file?.name ?? "the file"}.
						Upcoming reservations on removed spaces are cancelled. This cannot be undone.
					</p>
				}
				confirmLabel="Replace floor"
				cancelLabel="Cancel"
				variant="danger"
			/>
		</>
	);
}
