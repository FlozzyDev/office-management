import { Header } from "@/components/Header";
import { Clip, Shot } from "@/components/Media";
import { PillLink } from "@/components/PillLink";
import { MAP_MAKER_URL, repoFile } from "@/lib/links";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

interface FeatureProps {
	id: string;
	eyebrow: string;
	title: string;
	children: ReactNode;
	points: string[];
	media: ReactNode;
	/** Put the picture on the left on wide screens. */
	flip?: boolean;
	tinted?: boolean;
}

function Feature({ id, eyebrow, title, children, points, media, flip, tinted }: FeatureProps) {
	return (
		<section id={id} className={cn("scroll-mt-20 py-[72px]", tinted && "bg-cream-dark")}>
			<div
				className={cn(
					"relative z-[2] mx-auto grid max-w-[1180px] items-center gap-10 px-6 lg:gap-14",
					flip ? "lg:grid-cols-[1.2fr_0.8fr]" : "lg:grid-cols-[0.8fr_1.2fr]",
				)}
			>
				<div className={cn(flip && "lg:order-2")}>
					<span className="eyebrow mb-3 block">{eyebrow}</span>
					<h2 className="mb-3.5 text-[clamp(26px,3.2vw,38px)]">{title}</h2>
					<div className="space-y-3 text-base text-text-muted">{children}</div>
					<ul className="mt-5 space-y-2.5">
						{points.map((point) => (
							<li key={point} className="flex gap-2.5 text-[15px] text-text">
								<Check aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0 text-sage" />
								{point}
							</li>
						))}
					</ul>
				</div>
				<div className={cn(flip && "lg:order-1")}>{media}</div>
			</div>
		</section>
	);
}

const CONTENTS = [
	{ href: "#map", label: "Floor map" },
	{ href: "#booking", label: "Booking" },
	{ href: "#week", label: "My week" },
	{ href: "#builder", label: "Map Builder" },
	{ href: "#places", label: "Places" },
	{ href: "#people", label: "People and roles" },
	{ href: "#admin", label: "Admin" },
	{ href: "#integrations", label: "Integrations" },
];

const INTEGRATIONS = [
	{
		name: "Google Calendar",
		copy: "Meeting rooms sync both ways. Bookings made here are written to the room's calendar; meetings booked in Google are pulled in every five minutes, and one that clashes with a booking is declined for the room.",
	},
	{
		name: "Slack",
		copy: "Confirmations, changes and check-in reminders arrive as direct messages, with a link back to the booking.",
	},
	{
		name: "Email",
		copy: "The same messages by email, from an address on your own domain. Each person chooses which notices they get.",
	},
];

const LIMITS = [
	"One organization per install.",
	"No recurring bookings in the app. Recurring meetings come in from Google Calendar one occurrence at a time.",
	"The map refreshes every 30 seconds; it does not update live.",
	"People are added by signing in or by CSV. Directory sync is not built.",
];

export default function FeaturesPage() {
	return (
		<>
			<Header />
			<div className="bg-hero-gradient">
				<div className="relative z-[2] mx-auto max-w-[1180px] px-6 pt-16 pb-10 text-center">
					<span className="eyebrow mb-3 block">Features</span>
					<h1 className="mx-auto max-w-[760px] text-[clamp(34px,5vw,56px)] leading-[1.05]">
						What you get when you deploy it
					</h1>
					<p className="mx-auto mt-5 max-w-[600px] text-[17px] text-text-muted">
						Every picture and recording on this page is the app itself, running with its demo
						floors.
					</p>
					<nav aria-label="On this page" className="mt-8 flex flex-wrap justify-center gap-2">
						{CONTENTS.map((item) => (
							<a
								key={item.href}
								href={item.href}
								className="rounded-full border border-cream-border bg-white px-3.5 py-1.5 font-medium text-[13px] text-text-muted transition-colors hover:border-sage hover:text-sage-dark"
							>
								{item.label}
							</a>
						))}
					</nav>
				</div>
			</div>

			<Feature
				id="map"
				eyebrow="Floor map"
				title="The office, as it is today"
				points={[
					"Free desks show a plus; taken ones show who booked them",
					"Pick any date and time range to see what is open then",
					"Favourite the desks you like and follow the people you sit with",
				]}
				media={
					<Shot
						eager
						src="/media/map.jpg"
						height={830}
						alt="A floor map with twenty desks, eight of them showing the avatar of the person who booked, plus offices, a conference room and a kitchen"
					/>
				}
			>
				<p>
					People book from a drawing of their real office, so "the desk by the window next to Maya"
					is something you can click on. Rooms, private offices and parking spaces sit on the same
					map.
				</p>
			</Feature>

			<Feature
				id="booking"
				eyebrow="Booking"
				title="Three clicks to a desk"
				tinted
				flip
				points={[
					"By the hour, all day, or several days in one go",
					"Book for a colleague if your role allows it",
					"Check in from the app or by scanning the QR code on the desk",
					"A booking nobody checks in to is released for someone else",
				]}
				media={
					<Clip
						src="/media/booking.webm"
						poster="/media/booking.jpg"
						start={4.6}
						visibleHeight={728}
						label="Recording: clicking a free desk on the map, pressing Reserve Space, confirming, and the desk showing as booked"
					/>
				}
			>
				<p>
					Click a space to see its day, press Reserve, and it is yours. Admins set the rules per
					space type and building: which hours can be booked, the shortest and longest booking, how
					far ahead, and how many a person may hold in a day.
				</p>
				<p>
					Two people can never get the same desk. Every booking on a floor goes through one queue,
					and the tests fire twenty bookings at a one-seat desk at once and expect exactly one to
					win.
				</p>
			</Feature>

			<Feature
				id="week"
				eyebrow="My week"
				title="Your bookings, and who else is in"
				points={[
					"A week or month view of everything you have booked",
					"Who's In shows which teammates plan to be in on each day",
					"Filter to your groups or the people you follow",
				]}
				media={
					<Shot
						src="/media/dashboard.jpg"
						alt="The dashboard: a check-in banner, this week's bookings by day, and a table of teammates with the days they are in the office"
					/>
				}
			>
				<p>
					The first page after sign-in answers the two questions people actually have: where am I
					sitting, and is it worth going in on Thursday.
				</p>
			</Feature>

			<Feature
				id="builder"
				eyebrow="Map Builder"
				title="Draw the office yourself"
				tinted
				flip
				points={[
					"Exterior and interior walls, doors and windows",
					"Floor patterns, named areas and rooms",
					"Desks, parking spaces and space groups",
					"Furniture, counters, stairs, icons and labels",
					"Undo and redo; nothing changes for anyone until you save",
				]}
				media={
					<Clip
						src="/media/builder.webm"
						poster="/media/builder.jpg"
						start={4.6}
						label="Recording: opening the Map Builder, placing two desks on the floor, then switching to the furniture and wall tools"
					/>
				}
			>
				<p>
					Upload a picture of your floor plan as a background and trace over it, or start from a
					blank grid. The editor runs in the browser on the same map everyone books from.
				</p>
				<p>
					Already have a floor plan picture and would rather not trace it? The{" "}
					<a
						href={MAP_MAKER_URL}
						className="font-semibold text-sage-dark underline decoration-sage-mid underline-offset-4"
					>
						floor map maker
					</a>{" "}
					turns it into a map file this app imports.
				</p>
			</Feature>

			<Feature
				id="places"
				eyebrow="Places"
				title="Sites, buildings and floors"
				points={[
					"Opening hours per site, building or floor, in the office's own timezone",
					"Holidays and other closed dates",
					"Eight demo floors you can load to try things out",
				]}
				media={
					<Shot
						src="/media/places.jpg"
						alt="A tree of the organization: one site, one building and eight floors"
					/>
				}
			>
				<p>
					An organization has sites, a site has buildings, a building has floors. Opening hours set
					higher up are inherited below unless a floor says otherwise.
				</p>
			</Feature>

			<Feature
				id="people"
				eyebrow="People and roles"
				title="Decide who can do what"
				tinted
				flip
				points={[
					"Five built-in roles from Visitor to Owner, plus your own",
					"Groups and departments",
					"Import people from a CSV before their first sign-in",
					"Suspend an account without deleting its history",
				]}
				media={
					<div className="grid gap-5">
						<Shot
							src="/media/people.jpg"
							alt="The users list with name, title, role, site and status for each person"
						/>
						<Shot
							src="/media/roles.jpg"
							alt="The roles page listing Member, Organization Admin, Owner, Site Manager and Visitor with their permissions"
						/>
					</div>
				}
			>
				<p>
					Anyone your login policy admits gets an account the first time they sign in, as a Member.
					Every route in the API names the permission it needs, and each area has a test that tries
					every change as a plain member and expects to be refused.
				</p>
			</Feature>

			<Feature
				id="admin"
				eyebrow="Admin"
				title="Every booking in one list"
				points={[
					"Search and filter by date, space type and place",
					"Reassign a booking to someone else, or cancel many at once",
					"Check people in and out by hand",
					"Changes are written to an audit log",
				]}
				media={
					<Shot
						src="/media/reservations.jpg"
						alt="The reservations list for a week: date, time, space, person, location and check-in state"
					/>
				}
			>
				<p>
					Office managers get the whole picture for a site: who booked what, who turned up, and the
					tools to fix it when plans change.
				</p>
			</Feature>

			<section id="integrations" className="scroll-mt-20 bg-cream-dark py-[72px]">
				<div className="relative z-[2] mx-auto max-w-[1180px] px-6">
					<div className="mx-auto mb-12 max-w-[620px] text-center">
						<span className="eyebrow mb-3 block">Integrations</span>
						<h2 className="text-[clamp(26px,3.2vw,38px)]">
							Optional, and each one is its own step
						</h2>
					</div>
					<div className="grid gap-[18px] md:grid-cols-3">
						{INTEGRATIONS.map((item) => (
							<div
								key={item.name}
								className="rounded-[14px] border border-cream-border bg-white p-6"
							>
								<h3 className="mb-2 text-xl">{item.name}</h3>
								<p className="text-[15px] text-text-muted">{item.copy}</p>
							</div>
						))}
					</div>
				</div>
			</section>

			<section className="py-[72px]">
				<div className="relative z-[2] mx-auto grid max-w-[1180px] gap-10 px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
					<div>
						<span className="eyebrow mb-3 block">Worth knowing</span>
						<h2 className="text-[clamp(26px,3.2vw,38px)]">What it does not do</h2>
						<p className="mt-3.5 text-base text-text-muted">
							Better to read this now than after you have deployed it.
						</p>
					</div>
					<ul className="divide-y divide-cream-border rounded-[14px] border border-cream-border bg-white">
						{LIMITS.map((limit) => (
							<li key={limit} className="px-6 py-4 text-[15px] text-text">
								{limit}
							</li>
						))}
					</ul>
				</div>
			</section>

			<section className="bg-grove py-[72px]">
				<div className="relative z-[2] mx-auto max-w-[720px] px-6 text-center">
					<h2 className="text-[clamp(26px,3.2vw,38px)] text-white">Ready to try it?</h2>
					<p className="mx-auto mt-4 max-w-[520px] text-cream-muted">
						Run it on your own machine in four commands, or put it on Cloudflare for your team.
					</p>
					<div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
						<PillLink to="/setup">Go to setup →</PillLink>
						<PillLink to={repoFile("docs/architecture.md")} tone="cream">
							Read how it is built
						</PillLink>
					</div>
				</div>
			</section>
		</>
	);
}
