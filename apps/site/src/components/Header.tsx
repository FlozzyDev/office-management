import { GitHubMark } from "@/components/GitHubMark";
import { PillLink } from "@/components/PillLink";
import { REPO_URL } from "@/lib/links";
import { cn } from "@/lib/utils";
import { Link, NavLink } from "react-router-dom";

const navLinks = [
	{ name: "Overview", href: "/" },
	{ name: "Features", href: "/features" },
	{ name: "Setup", href: "/setup" },
];

interface HeaderProps {
	/** "solid": sticky warm-white bar. "hero": transparent, for the green band on the overview. */
	variant?: "solid" | "hero";
}

export function Logo({ light = false }: { light?: boolean }) {
	return (
		<span className="inline-flex items-center gap-2.5">
			<img src="/mark.svg" alt="" width={28} height={28} className="rounded-[7px]" />
			<span
				className={cn(
					"font-display font-semibold text-[19px] tracking-tight",
					light ? "text-white" : "text-text",
				)}
			>
				Office Management
			</span>
		</span>
	);
}

export function Header({ variant = "solid" }: HeaderProps) {
	const onHero = variant === "hero";
	return (
		<header
			className={cn(
				onHero
					? "relative z-10 w-full bg-transparent"
					: "sticky top-0 z-50 w-full border-cream-border border-b bg-white",
			)}
		>
			<nav className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 px-5 sm:px-6">
				<Link
					to="/"
					className="flex shrink-0 items-center"
					aria-label="Office Management, overview"
				>
					<Logo light={onHero} />
				</Link>

				<div className="flex items-center gap-1 sm:gap-2">
					{navLinks.map((link) => (
						<NavLink
							key={link.href}
							to={link.href}
							end
							className={({ isActive }) =>
								cn(
									"rounded-full px-3 py-1.5 font-medium text-[14px] transition-colors sm:px-3.5 sm:text-[15px]",
									onHero ? "text-cream-muted hover:text-white" : "text-text-muted hover:text-text",
									isActive && (onHero ? "bg-white/15 text-white" : "bg-sage-light text-sage-dark"),
									link.href === "/" && "hidden sm:inline-flex",
								)
							}
						>
							{link.name}
						</NavLink>
					))}
					<PillLink to={REPO_URL} size="sm" className="ml-1 hidden md:inline-flex">
						<GitHubMark className="h-4 w-4" />
						GitHub
					</PillLink>
				</div>
			</nav>
		</header>
	);
}
