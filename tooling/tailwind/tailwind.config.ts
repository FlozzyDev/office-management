import type { Config } from "tailwindcss";

const config: Config = {
	content: [
		"./app/**/*.{js,ts,jsx,tsx,mdx}",
		"./modules/**/*.{js,ts,jsx,tsx,mdx}",
		"./components/**/*.{js,ts,jsx,tsx,mdx}",
		"./src/**/*.{js,ts,jsx,tsx,mdx}",
		"../../packages/ui/**/*.{js,ts,jsx,tsx,mdx}",
	],
	theme: {
		extend: {
			colors: {
				// Brand colors (sage green)
				brand: {
					primary: "var(--color-brand-primary)",
					secondary: "var(--color-brand-secondary)",
					accent: "var(--color-brand-accent)",
					pop: "var(--color-brand-pop)",
					neutral: "var(--color-brand-neutral)",
				},
				// Semantic colors
				background: "var(--color-background)",
				foreground: "var(--color-foreground)",
				card: {
					DEFAULT: "var(--color-card)",
					foreground: "var(--color-card-foreground)",
				},
				popover: {
					DEFAULT: "var(--color-popover)",
					foreground: "var(--color-popover-foreground)",
				},
				muted: {
					DEFAULT: "var(--color-muted)",
					foreground: "var(--color-muted-foreground)",
				},
				// Sidebar
				sidebar: {
					DEFAULT: "var(--color-sidebar)",
					foreground: "var(--color-sidebar-foreground)",
					muted: "var(--color-sidebar-muted)",
					accent: "var(--color-sidebar-accent)",
					hover: "var(--color-sidebar-hover)",
					"hover-foreground": "var(--color-sidebar-hover-foreground)",
				},
				// Grid/canvas
				grid: {
					DEFAULT: "var(--color-grid-bg)",
					line: "var(--color-grid-line)",
				},
				// Interactive
				border: "var(--color-border)",
				input: "var(--color-input)",
				ring: "var(--color-ring)",
				// Status
				success: {
					DEFAULT: "var(--color-success)",
					foreground: "var(--color-success-foreground)",
				},
				destructive: {
					DEFAULT: "var(--color-destructive)",
					foreground: "var(--color-destructive-foreground)",
				},
				warning: {
					DEFAULT: "var(--color-warning)",
					foreground: "var(--color-warning-foreground)",
				},
				// Toggle switches
				toggle: {
					knob: "var(--color-toggle-knob)",
					"track-off": "var(--color-toggle-track-off)",
				},
				// Neutral badges
				badge: {
					neutral: "var(--color-badge-neutral)",
					"neutral-foreground": "var(--color-badge-neutral-foreground)",
				},
				// Spinners
				spinner: {
					track: "var(--color-spinner-track)",
					indicator: "var(--color-spinner-indicator)",
				},
				// Pop contrast (light text on sage)
				"pop-contrast": "var(--color-pop-contrast)",
				// Pop color shades (sage green)
				pop: {
					50: "var(--color-pop-50)",
					100: "var(--color-pop-100)",
					200: "var(--color-pop-200)",
					300: "var(--color-pop-300)",
					400: "var(--color-pop-400)",
					500: "var(--color-pop-500)",
					600: "var(--color-pop-600)",
					700: "var(--color-pop-700)",
				},
				// COZY1.0 semantic aliases
				primary: {
					DEFAULT: "var(--color-brand-primary)",
					foreground: "#FFFFFF",
					50: "var(--color-pop-50)",
					100: "var(--color-pop-100)",
					200: "var(--color-pop-200)",
					300: "var(--color-pop-300)",
					400: "var(--color-pop-400)",
					500: "var(--color-pop-500)",
					600: "var(--color-pop-600)",
					700: "var(--color-pop-700)",
				},
				danger: {
					DEFAULT: "var(--color-destructive)",
					foreground: "var(--color-destructive-foreground)",
					50: "var(--color-red-50)",
					100: "var(--color-red-100)",
					200: "var(--color-red-200)",
					300: "var(--color-red-300)",
					400: "var(--color-red-400)",
					500: "var(--color-red-500)",
					600: "var(--color-red-600)",
					700: "var(--color-red-700)",
				},
				info: {
					DEFAULT: "#5B8FA8",
					foreground: "#FFFFFF",
					50: "var(--color-blue-50)",
					100: "var(--color-blue-100)",
					200: "var(--color-blue-200)",
					300: "var(--color-blue-300)",
					400: "var(--color-blue-400)",
					500: "var(--color-blue-500)",
					600: "var(--color-blue-600)",
					700: "var(--color-blue-700)",
				},
				accent: {
					DEFAULT: "var(--color-accent)",
					foreground: "var(--color-accent-foreground)",
				},
				surface: {
					DEFAULT: "var(--color-background)",
					raised: "var(--color-card)",
					muted: "var(--color-muted)",
				},
				text: {
					DEFAULT: "var(--color-foreground)",
					muted: "var(--color-muted-foreground)",
				},
			},
			borderRadius: {
				lg: "var(--radius-lg)",
				md: "var(--radius-md)",
				sm: "var(--radius-sm)",
				xl: "var(--radius-xl)",
				"2xl": "var(--radius-2xl)",
			},
			fontFamily: {
				sans: ["var(--font-sans)", "system-ui", "sans-serif"],
				mono: ["var(--font-mono)", "monospace"],
			},
			boxShadow: {
				"cozy-sm": "0 1px 2px rgba(42, 41, 37, 0.06)",
				"cozy-md": "0 2px 4px rgba(42, 41, 37, 0.06), 0 1px 2px rgba(42, 41, 37, 0.04)",
				"cozy-lg": "0 4px 12px rgba(42, 41, 37, 0.08), 0 2px 4px rgba(42, 41, 37, 0.04)",
				"cozy-xl": "0 8px 24px rgba(42, 41, 37, 0.10), 0 4px 8px rgba(42, 41, 37, 0.04)",
			},
		},
	},
	plugins: [],
};

export default config;
