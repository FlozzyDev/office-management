import { useAppName } from "@/components/providers/ThemeProvider";
import { cn } from "@/lib/utils";

interface AppLogoProps {
	showWordmark?: boolean;
	size?: number;
	className?: string;
}

export function AppLogo({ showWordmark = false, size = 32, className }: AppLogoProps) {
	const name = useAppName();
	return (
		<span className={cn("inline-flex items-center gap-2", className)}>
			<img
				src="/logo/mark.svg"
				alt={showWordmark ? "" : name}
				width={size}
				height={size}
				aria-hidden={showWordmark ? true : undefined}
			/>
			{showWordmark && (
				<span
					className="font-semibold tracking-tight text-gray-900"
					style={{ fontSize: Math.round(size * 0.7) }}
				>
					{name}
				</span>
			)}
		</span>
	);
}
