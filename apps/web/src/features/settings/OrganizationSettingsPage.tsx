import { AlertBanner } from "@/components";
import { usePermissions } from "@/hooks";
import { useSettings } from "@/hooks/useSettings";
import { SettingsPageLayout } from "./components/SettingsPageLayout";
import {
	DataRetentionCard,
	DemoFloorsCard,
	OrganizationLogoCard,
	OrganizationNameCard,
	OrganizationOwnerCard,
	OrganizationSnapshotSection,
} from "./components/organization";

export function OrganizationSettingsPage() {
	const { data: settings, isLoading, error } = useSettings();
	const { hasPermission } = usePermissions();

	if (isLoading) {
		return (
			<SettingsPageLayout>
				<div className="animate-pulse">Loading organization settings...</div>
			</SettingsPageLayout>
		);
	}

	if (!settings) {
		return (
			<SettingsPageLayout>
				<AlertBanner
					variant="error"
					message={error instanceof Error ? error.message : "Failed to load organization"}
					className="mb-4"
				/>
			</SettingsPageLayout>
		);
	}

	return (
		<SettingsPageLayout title="General Settings">
			<section className="mb-8">
				<h3 className="text-base font-semibold text-foreground mb-3">Organization Details</h3>
				<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
					<OrganizationLogoCard />
					<OrganizationNameCard settings={settings} />
					<OrganizationOwnerCard />
				</div>
			</section>

			<section className="mb-8">
				<OrganizationSnapshotSection />
			</section>

			<section>
				<h3 className="text-base font-semibold text-foreground mb-3">Data Policies</h3>
				<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
					<DataRetentionCard settings={settings} />
					{hasPermission("manage_organization") && <DemoFloorsCard />}
				</div>
			</section>
		</SettingsPageLayout>
	);
}
