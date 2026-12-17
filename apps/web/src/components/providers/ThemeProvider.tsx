import { SETTINGS_QUERY_KEY, useSettings } from "@/hooks/useSettings";
import { APP_NAME } from "@/lib/app";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo } from "react";

interface ThemeContextValue {
	logoUrl: string | null;
	logomark: string | null;
	orgName: string;
	refreshBranding: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Organization name and logo for the app shell. */
export function ThemeProvider({ children }: { children: ReactNode }) {
	const queryClient = useQueryClient();
	const { data: settings } = useSettings();

	const refreshBranding = useCallback(
		() => queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY }),
		[queryClient],
	);

	const value = useMemo<ThemeContextValue>(
		() => ({
			logoUrl: settings?.logoUrl ?? null,
			logomark: settings?.logomarkUrl ?? null,
			orgName: settings?.name ?? APP_NAME,
			refreshBranding,
		}),
		[settings, refreshBranding],
	);

	useEffect(() => {
		document.title = value.orgName;
	}, [value.orgName]);

	return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The organization's name, which is also the app's name. Works outside the provider too. */
export function useAppName(): string {
	return useContext(ThemeContext)?.orgName ?? APP_NAME;
}

export function useThemeContext(): ThemeContextValue {
	const context = useContext(ThemeContext);
	if (!context) {
		throw new Error("useThemeContext must be used within a ThemeProvider");
	}
	return context;
}

export function OrgLogo({
	size = "md",
	className = "",
}: {
	size?: "sm" | "md" | "lg";
	className?: string;
}) {
	const { logoUrl, logomark, orgName } = useThemeContext();

	const sizeClasses = {
		sm: "w-8 h-8",
		md: "w-10 h-10",
		lg: "w-12 h-12",
	};

	return (
		<img
			src={logomark ?? logoUrl ?? "/logo/org_icon_default.png"}
			alt={orgName}
			className={`${sizeClasses[size]} rounded-xl object-contain ${className}`}
		/>
	);
}
