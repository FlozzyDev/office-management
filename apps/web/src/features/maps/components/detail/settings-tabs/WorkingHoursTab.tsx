import { Button } from "@/components";
import { useWorkingHours } from "@/hooks";
import type { DateException, Place, WorkingHoursConfig } from "@/lib/api";
import { placesApi } from "@/lib/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ExceptionsEditor } from "../../settings/ExceptionsEditor";
import { WorkingHoursEditor } from "../../settings/WorkingHoursEditor";

interface WorkingHoursTabProps {
	place: Place;
}

/**
 * WorkingHoursTab - Working hours schedule and date exceptions.
 * Batches all changes locally, sends a single save on "Save Changes".
 * A floor only shows the hours it gets from its building: nothing to edit or save.
 */
export function WorkingHoursTab({ place }: WorkingHoursTabProps) {
	const queryClient = useQueryClient();

	// Get effective working hours for this place
	const { config, inheritedFrom, isLoading } = useWorkingHours(place._id);

	// Local draft state — cloned from server data
	const [draftConfig, setDraftConfig] = useState<WorkingHoursConfig | undefined>(undefined);

	// Sync draft from server data on load or when server data changes
	useEffect(() => {
		if (config) {
			setDraftConfig(structuredClone(config));
		}
	}, [config]);

	// Track whether local draft differs from server config
	const hasChanges = useMemo(() => {
		if (!config || !draftConfig) return false;
		return JSON.stringify(config) !== JSON.stringify(draftConfig);
	}, [config, draftConfig]);

	// What this place gets when it inherits: its parent's effective hours.
	const { config: parentConfig } = useWorkingHours(place.parent_id ?? undefined);

	// Single save mutation — sends the entire config
	const saveMutation = useMutation({
		mutationFn: (configToSave: Partial<WorkingHoursConfig>) =>
			placesApi.updateWorkingHours(place._id, configToSave),
		onSuccess: () => {
			// Places below this one resolve their hours through it.
			queryClient.invalidateQueries({ queryKey: ["working-hours"] });
			queryClient.invalidateQueries({ queryKey: ["places"] });
			queryClient.invalidateQueries({ queryKey: ["place", place._id] });
			toast.success("Working hours saved");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to save working hours");
		},
	});

	const isSaving = saveMutation.isPending;

	const handleSave = () => {
		if (!draftConfig) return;
		// Only Sites can change timezone — strip it for other place types
		if (place.type !== "Site") {
			const { timezone: _tz, ...rest } = draftConfig;
			saveMutation.mutate(rest);
		} else {
			saveMutation.mutate(draftConfig);
		}
	};

	const handleDiscard = () => {
		if (config) {
			setDraftConfig(structuredClone(config));
		}
	};

	// Handle config changes from WorkingHoursEditor
	const handleConfigChange = (configUpdate: Partial<WorkingHoursConfig>) => {
		setDraftConfig((prev) => {
			if (!prev) return prev;
			return { ...prev, ...configUpdate };
		});
	};

	// Handle adding an exception
	const handleAddException = (exception: DateException) => {
		setDraftConfig((prev) => {
			if (!prev) return prev;
			const exceptions = (prev.exceptions ?? []).filter((e) => e.date !== exception.date);
			exceptions.push(exception);
			exceptions.sort((a, b) => a.date.localeCompare(b.date));
			return { ...prev, exceptions };
		});
	};

	// Handle removing an exception
	const handleRemoveException = (date: string) => {
		setDraftConfig((prev) => {
			if (!prev) return prev;
			const exceptions = (prev.exceptions ?? []).filter((e) => e.date !== date);
			return { ...prev, exceptions };
		});
	};

	if (isLoading) {
		return (
			<div className="flex items-center justify-center py-12">
				<div className="w-6 h-6 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
			</div>
		);
	}

	if (place.type === "Floor") {
		return (
			<div className="space-y-6">
				<WorkingHoursEditor
					config={config}
					inheritedFrom={inheritedFrom}
					parentConfig={parentConfig}
					alwaysInherits
					onChange={() => {}}
				/>
				<ExceptionsEditor
					exceptions={config?.exceptions ?? []}
					onAdd={() => {}}
					onRemove={() => {}}
					readOnly
				/>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			{/* Schedule editor */}
			<WorkingHoursEditor
				config={draftConfig}
				inheritedFrom={inheritedFrom}
				parentConfig={parentConfig}
				isSite={place.type === "Site"}
				onChange={handleConfigChange}
				isSaving={isSaving}
			/>

			{/* Exceptions editor */}
			<ExceptionsEditor
				exceptions={draftConfig?.exceptions ?? []}
				onAdd={handleAddException}
				onRemove={handleRemoveException}
				isLoading={isSaving}
			/>

			{/* Save/Discard Footer */}
			{hasChanges && (
				<div className="border-t border-border bg-background px-6 py-4 -mx-6 -mb-6 mt-6">
					<div className="max-w-3xl mx-auto flex items-center justify-end gap-3">
						<Button variant="outline" onClick={handleDiscard} disabled={isSaving}>
							Discard
						</Button>
						<Button variant="pop" onClick={handleSave} disabled={isSaving} isLoading={isSaving}>
							Save Changes
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}
