import { GitHubMark } from "@/components/GitHubMark";
import { Header } from "@/components/Header";
import { HowItWorks } from "@/components/HowItWorks";
import { PillLink } from "@/components/PillLink";
import { SetupSandbox } from "@/components/SetupSandbox";
import { REPO_URL } from "@/lib/links";
import {
	BellRing,
	CalendarClock,
	CalendarRange,
	CalendarSync,
	QrCode,
	SlidersHorizontal,
	UsersRound,
	View,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";

/** Hand-drawn underline beneath a word of the headline. */
function Squiggle() {
	return (
		<svg
			viewBox="0 0 200 16"
			preserveAspectRatio="none"
			aria-hidden="true"
			className="absolute bottom-[-0.34em] left-[-2%] h-[0.42em] w-[104%] overflow-visible"
		>
			<path
				d="M3 9 C40 3, 80 14, 120 7 S180 4, 197 10"
				fill="none"
				stroke="#cfe0d3"
				strokeWidth="5"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function Hero() {
	return (
		<div className="bg-grove">
			<Header variant="hero" />
			<div className="relative z-[2] mx-auto max-w-[1180px] px-6 pb-[72px]">
				<div className="mx-auto mt-10 max-w-[800px] text-center sm:mt-14">
					<span className="eyebrow text-cream-muted">Free and open source</span>
					<h1 className="mt-4 font-semibold text-[clamp(38px,6vw,70px)] text-white leading-[1.02] tracking-[-0.015em]">
						Desk and room booking on your{" "}
						<span className="relative whitespace-nowrap">
							own
							<Squiggle />
						</span>{" "}
						floor plan
					</h1>
					<p className="mx-auto mt-10 max-w-[580px] text-[clamp(16px,1.5vw,19px)] text-cream-muted">
						An office booking app for one company that runs entirely on your own Cloudflare account.
						Clone it, deploy it, and your team signs in with the login they already use. No servers
						to look after and no bill per seat.
					</p>
					<div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
						<PillLink to={REPO_URL}>
							<GitHubMark className="h-[18px] w-[18px]" />
							Get the code
						</PillLink>
						<PillLink to="/setup" tone="cream">
							Read the setup guide
						</PillLink>
					</div>
					<p className="mt-4 text-[13px] text-cream-muted/80">
						MIT licensed · Fits Cloudflare's free plans for a small office
					</p>
				</div>

				<div className="mx-auto mt-12 max-w-[980px]">
					<div className="overflow-hidden rounded-[22px] leading-none shadow-[0_34px_64px_rgba(40,58,44,0.4),0_4px_12px_rgba(40,58,44,0.2),inset_0_1px_0_rgba(255,255,255,0.2)]">
						<img
							src="/media/map.jpg"
							alt="The app showing a floor of an office: desks with the people who booked them, free desks with a plus, a conference room, offices and a kitchen"
							width={1440}
							height={830}
							className="block h-auto w-full"
						/>
					</div>
				</div>
			</div>
		</div>
	);
}

interface Capability {
	label: string;
	detail: string;
	icon: LucideIcon;
}

const CAPABILITIES: Capability[] = [
	{ label: "Live floor map", detail: "See who sits where today", icon: View },
	{ label: "Hourly or all day", detail: "Desks, rooms and parking", icon: CalendarClock },
	{ label: "Several days at once", detail: "One booking, many dates", icon: CalendarRange },
	{ label: "QR check-in", detail: "No-shows are released", icon: QrCode },
	{ label: "Booking rules", detail: "Hours, length, how far ahead", icon: SlidersHorizontal },
	{ label: "Roles and groups", detail: "Decide who can do what", icon: UsersRound },
	{ label: "Calendar sync", detail: "Google Calendar for rooms", icon: CalendarSync },
	{ label: "Slack and email", detail: "Confirmations and reminders", icon: BellRing },
];

function Capabilities() {
	return (
		<section className="py-[90px]">
			<div className="relative z-[2] mx-auto max-w-[1180px] px-6">
				<div className="mx-auto mb-14 max-w-[620px] text-center">
					<span className="eyebrow mb-3 block">What is in it</span>
					<h2 className="text-[clamp(28px,3.6vw,42px)]">Everything a booking app needs</h2>
				</div>
				<div className="grid grid-cols-2 gap-[18px] lg:grid-cols-4">
					{CAPABILITIES.map((capability) => (
						<div
							key={capability.label}
							className="rounded-[14px] border border-cream-border bg-white p-[22px] text-center"
						>
							<div className="mx-auto mb-3.5 flex h-[54px] w-[54px] items-center justify-center rounded-full bg-sage/10">
								<capability.icon aria-hidden="true" className="h-6 w-6 text-sage-dark" />
							</div>
							<h3 className="font-sans font-semibold text-[15px] tracking-normal">
								{capability.label}
							</h3>
							<p className="mt-1 text-[13px] text-text-muted">{capability.detail}</p>
						</div>
					))}
				</div>
				<p className="mt-10 text-center">
					<Link
						to="/features"
						className="font-semibold text-[15px] text-sage-dark underline decoration-sage-mid decoration-2 underline-offset-4 hover:decoration-sage"
					>
						See each feature, with pictures →
					</Link>
				</p>
			</div>
		</section>
	);
}

const STACK = [
	{
		name: "Cloudflare Access",
		role: "Login with Google, Microsoft, Okta, GitHub or an emailed code",
	},
	{ name: "Worker", role: "Serves the web app and the API" },
	{ name: "D1", role: "All the data, in SQLite" },
	{ name: "Durable Object", role: "One per floor, so a desk is never booked twice" },
	{ name: "R2", role: "Floor plan pictures, avatars and logos" },
	{ name: "Queue and Cron", role: "Email, Slack, calendar sync, releasing no-shows" },
];

function RunsOn() {
	return (
		<section className="bg-forest py-[90px] text-cream-muted">
			<div className="relative z-[2] mx-auto grid max-w-[1180px] gap-12 px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-16">
				<div>
					<span className="eyebrow mb-3 block text-cream-muted">Where it runs</span>
					<h2 className="text-[clamp(28px,3.6vw,42px)] text-white">
						One Cloudflare account. Nothing else.
					</h2>
					<p className="mt-4 text-base text-cream-muted">
						There is no server to patch and no database to host. A small office fits inside
						Cloudflare's free plans: Workers and D1 on their free tiers, and Access is free for up
						to 50 people.
					</p>
					<p className="mt-3 text-base text-cream-muted">
						Until login is set up the app refuses to serve any data, so there is never a moment when
						it is open to the internet.
					</p>
				</div>
				<ol className="overflow-hidden rounded-2xl border border-white/10 bg-forest-soft">
					{STACK.map((piece, i) => (
						<li
							key={piece.name}
							className="flex items-baseline gap-4 border-white/10 px-5 py-4 [&:not(:first-child)]:border-t"
						>
							<span className="w-5 shrink-0 font-display text-[15px] text-cream-muted/60">
								{i + 1}
							</span>
							<span className="w-[150px] shrink-0 font-semibold text-[15px] text-cream-bright">
								{piece.name}
							</span>
							<span className="text-[14px] text-cream-muted/90">{piece.role}</span>
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}

function FinalCta() {
	return (
		<section className="bg-grove py-[80px]">
			<div className="relative z-[2] mx-auto max-w-[720px] px-6 text-center">
				<h2 className="text-[clamp(28px,3.6vw,42px)] text-white">Put it on your own account</h2>
				<p className="mx-auto mt-4 max-w-[520px] text-cream-muted">
					The setup guide goes from an empty Cloudflare account to your team signing in. Allow about
					half an hour.
				</p>
				<div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
					<PillLink to="/setup">Start the setup guide →</PillLink>
					<PillLink to={REPO_URL} tone="cream">
						<GitHubMark className="h-[18px] w-[18px]" />
						View on GitHub
					</PillLink>
				</div>
			</div>
		</section>
	);
}

export default function OverviewPage() {
	return (
		<>
			<Hero />
			<SetupSandbox />
			<HowItWorks />
			<Capabilities />
			<RunsOn />
			<FinalCta />
		</>
	);
}
