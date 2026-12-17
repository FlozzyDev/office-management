import { SettingsNav } from "../SettingsNav";

interface SettingsPageLayoutProps {
	title?: string;
	children: React.ReactNode;
}

export function SettingsPageLayout({ title, children }: SettingsPageLayoutProps) {
	return (
		<div className="p-6">
			<h1 className="text-2xl font-bold mb-4">Settings</h1>
			<SettingsNav />
			{title && <h2 className="text-lg font-semibold mb-4">{title}</h2>}
			{children}
		</div>
	);
}
