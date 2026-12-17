import { GitHubMark } from "@/components/GitHubMark";
import { Header } from "@/components/Header";
import { PillLink } from "@/components/PillLink";
import { REPO_URL, repoFile } from "@/lib/links";
import { cn } from "@/lib/utils";
import { Check, Copy } from "lucide-react";
import { type ReactNode, useState } from "react";

function Code({ children }: { children: string }) {
	const [copied, setCopied] = useState(false);
	const copy = async () => {
		await navigator.clipboard.writeText(children);
		setCopied(true);
		setTimeout(() => setCopied(false), 1600);
	};
	return (
		<div className="relative my-4 overflow-hidden rounded-xl bg-forest">
			<button
				type="button"
				onClick={copy}
				aria-label={copied ? "Copied" : "Copy these commands"}
				className="absolute top-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-cream-muted transition-colors hover:bg-white/20 hover:text-white"
			>
				{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
			</button>
			<pre className="overflow-x-auto px-5 py-4 pr-14 font-mono text-[13px] text-cream-bright leading-[1.7]">
				<code>{children}</code>
			</pre>
		</div>
	);
}

function C({ children }: { children: ReactNode }) {
	return (
		<code className="rounded-[5px] bg-cream-dark px-1.5 py-0.5 font-mono text-[0.88em] text-text">
			{children}
		</code>
	);
}

/** Who does a step: the person in the Cloudflare dashboard, or a terminal. */
function Who({ kind }: { kind: "you" | "terminal" }) {
	return (
		<span
			className={cn(
				"ml-3 inline-flex translate-y-[-3px] rounded-full px-2.5 py-0.5 align-middle font-sans font-semibold text-[11px] uppercase tracking-[0.1em]",
				kind === "you" ? "bg-warning-light text-[#8a6420]" : "bg-sage-light text-sage-dark",
			)}
		>
			{kind === "you" ? "In the dashboard" : "In a terminal"}
		</span>
	);
}

interface StepProps {
	id: string;
	n: number;
	title: string;
	who?: "you" | "terminal";
	children: ReactNode;
}

function Step({ id, n, title, who, children }: StepProps) {
	return (
		<section id={id} className="scroll-mt-24 border-cream-border border-t py-10 first:border-t-0">
			<div className="flex gap-4 sm:gap-5">
				<span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage font-bold font-sans text-[15px] text-white">
					{n}
				</span>
				<div className="min-w-0 flex-1">
					<h2 className="text-[clamp(22px,2.4vw,28px)]">
						{title}
						{who && <Who kind={who} />}
					</h2>
					<div className="mt-3 space-y-3 text-[15.5px] text-text-muted [&_strong]:text-text">
						{children}
					</div>
				</div>
			</div>
		</section>
	);
}

function Table({ rows }: { rows: [string, string, string][] }) {
	return (
		<div className="my-4 overflow-hidden rounded-xl border border-cream-border bg-white">
			{rows.map(([what, where, note]) => (
				<div
					key={what}
					className="grid gap-1 border-cream-border px-5 py-4 sm:grid-cols-[1fr_1.6fr] sm:gap-6 [&:not(:first-child)]:border-t"
				>
					<div>
						<p className="font-semibold text-[15px] text-text">{what}</p>
						<p className="text-[13px] text-text-light">{where}</p>
					</div>
					<p className="text-[14.5px] text-text-muted">{note}</p>
				</div>
			))}
		</div>
	);
}

const STEPS = [
	{ id: "need", label: "What you need" },
	{ id: "try", label: "Try it locally" },
	{ id: "account", label: "Prepare Cloudflare" },
	{ id: "clone", label: "Clone and connect" },
	{ id: "storage", label: "Create the storage" },
	{ id: "deploy", label: "Deploy" },
	{ id: "access", label: "Turn on login" },
	{ id: "first-login", label: "First sign-in" },
	{ id: "people", label: "Let people in" },
	{ id: "optional", label: "Optional extras" },
];

export default function SetupPage() {
	return (
		<>
			<Header />
			<div className="bg-hero-gradient">
				<div className="relative z-[2] mx-auto max-w-[1180px] px-6 pt-16 pb-12">
					<span className="eyebrow mb-3 block">Setup</span>
					<h1 className="max-w-[760px] text-[clamp(34px,5vw,56px)] leading-[1.05]">
						From an empty Cloudflare account to your team signing in
					</h1>
					<p className="mt-5 max-w-[640px] text-[17px] text-text-muted">
						About half an hour. You can type every command yourself, or open Claude Code in the
						folder and ask it to follow <C>SETUP.md</C>: it asks eight questions, then does the
						steps below and stops for your approval before each change.
					</p>
				</div>
			</div>

			<div className="relative z-[2] mx-auto grid max-w-[1180px] gap-10 px-6 pb-24 lg:grid-cols-[220px_1fr] lg:gap-14">
				<nav aria-label="Steps" className="hidden lg:block">
					<ol className="sticky top-24 space-y-0.5 border-cream-border border-l-2 py-1">
						{STEPS.map((step, i) => (
							<li key={step.id}>
								<a
									href={`#${step.id}`}
									className="-ml-0.5 flex gap-2.5 border-transparent border-l-2 py-1.5 pl-4 text-[14px] text-text-muted transition-colors hover:border-sage hover:text-sage-dark"
								>
									<span className="w-4 text-text-light">{i + 1}</span>
									{step.label}
								</a>
							</li>
						))}
					</ol>
				</nav>

				<div className="min-w-0 max-w-[760px]">
					<Step id="need" n={1} title="What you need">
						<ul className="list-disc space-y-1.5 pl-5">
							<li>
								<strong>A Cloudflare account.</strong> The free Workers plan is enough for a small
								office.
							</li>
							<li>
								<strong>Node 22 or newer, pnpm 10 and Git.</strong> Commands are for Git Bash or any
								POSIX shell.
							</li>
							<li>
								<strong>Claude Code</strong>, if you want it to do the Cloudflare steps for you. It
								never holds your credentials.
							</li>
						</ul>
						<p>
							What it costs: Workers, D1, Queues and Durable Objects stop at their free limits and
							are not billed. Cloudflare Access is free up to 50 people. R2 asks for a payment
							method even for its free allowance, and is the one product billed above it; the app
							stores only floor plan pictures, avatars and logos there.
						</p>
					</Step>

					<Step id="try" n={2} title="Try it on your machine first" who="terminal">
						<p>
							Optional, and nothing here touches a Cloudflare account. It gives you the whole app
							with eight demo floors, signed in as the owner.
						</p>
						<Code>{`git clone ${REPO_URL}.git
cd office-management
pnpm install
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
pnpm seed:local      # database, map art and eight demo floors
pnpm dev             # http://localhost:8787`}</Code>
					</Step>

					<Step id="account" n={3} title="Prepare the Cloudflare account" who="you">
						<p>Four things only the account owner can do. Do them once, before anything else.</p>
						<Table
							rows={[
								[
									"Choose your workers.dev subdomain",
									"Workers & Pages (it asks the first time)",
									"It becomes part of the app's address, office.<subdomain>.workers.dev, and everyone who uses the app sees it.",
								],
								[
									"Turn on R2",
									"R2 Object Storage, Enable",
									"Cloudflare asks for a payment method here, even for the free allowance.",
								],
								[
									"Turn on Zero Trust",
									"Zero Trust (it asks the first time)",
									"Pick a team name and the Free plan. The team name shows on the login page as <team>.cloudflareaccess.com.",
								],
								[
									"Create an API token",
									"My Profile, API Tokens",
									"Start from the Edit Cloudflare Workers template and add D1: Edit and Queues: Edit. Save it alone on one line in ~/cloudflare-token.txt.",
								],
							]}
						/>
						<p>
							Once there is a payment method, set a budget alert too: Manage Account, Billing,
							Billable Usage, Create budget alert. The full list of token permissions is in{" "}
							<a
								href={repoFile("cf-admin/README.md")}
								className="font-semibold text-sage-dark underline decoration-sage-mid underline-offset-4"
							>
								cf-admin/README.md
							</a>
							.
						</p>
					</Step>

					<Step id="clone" n={4} title="Clone it and connect to your account" who="terminal">
						<Code>{`git clone ${REPO_URL}.git
cd office-management
pnpm install
cp cf-admin/config.example.json cf-admin/config.json`}</Code>
						<p>
							Put your account id in <C>cf-admin/config.json</C> (Workers & Pages, right-hand
							column). Then check the connection:
						</p>
						<Code>{`node cf-admin/cf.mjs status
node cf-admin/cf.mjs verify`}</Code>
						<p>
							<C>cf-admin</C> is the only way this repository reaches Cloudflare. It adds the token
							itself, so the token never appears in a command, and a hook makes Claude Code ask you
							before every change.
						</p>
					</Step>

					<Step id="storage" n={5} title="Create the database, bucket and queue" who="terminal">
						<Code>{`node cf-admin/cf.mjs wrangler d1 create office
node cf-admin/cf.mjs wrangler r2 bucket create office-files
node cf-admin/cf.mjs wrangler queues create office-jobs`}</Code>
						<p>
							The first command prints a <C>database_id</C>. Copy it into{" "}
							<C>apps/worker/wrangler.jsonc</C> in place of the zeros. In the same file, under{" "}
							<C>vars</C>, set <C>OWNER_EMAIL</C> to the address of the person who should get full
							admin rights. Leave the other three values empty for now.
						</p>
					</Step>

					<Step id="deploy" n={6} title="Build and deploy" who="terminal">
						<Code>{`pnpm --filter @app/web build
node cf-admin/cf.mjs wrangler d1 migrations apply DB --remote
node cf-admin/cf.mjs wrangler deploy
node cf-admin/cf.mjs wrangler secret put QR_SIGNING_SECRET --random`}</Code>
						<p>
							<C>deploy</C> prints the app's address. Set <C>APP_URL</C> in <C>wrangler.jsonc</C> to
							it; links in Slack, email and QR codes use it.
						</p>
						<p>
							The app is now deployed but answers <C>setup_required</C> to everything and serves no
							data. It stays that way until login is on.
						</p>
					</Step>

					<Step id="access" n={7} title="Turn on login with Cloudflare Access" who="you">
						<ol className="list-decimal space-y-1.5 pl-5">
							<li>
								Workers & Pages, open the <C>office</C> Worker, Settings, Domains & Routes. Next to
								the <C>workers.dev</C> route choose <strong>Enable Cloudflare Access</strong>. The
								dialog shows an audience tag (<C>AUD</C>) and your team's address.
							</li>
							<li>
								Zero Trust, Settings, Authentication: add how people sign in. Google, Microsoft,
								Okta, GitHub, or a one-time code sent by email.
							</li>
							<li>
								Zero Trust, Access, Applications: open the application and set who is allowed in.
								Everyone at <C>@company.com</C>, a group, or a list of addresses. Include the owner.
							</li>
						</ol>
						<p>
							Put the two values in <C>wrangler.jsonc</C> as <C>ACCESS_TEAM_DOMAIN</C> and{" "}
							<C>ACCESS_AUD</C>, deploy again, and check from outside that every address now
							redirects to the login page:
						</p>
						<Code>{`node cf-admin/cf.mjs wrangler deploy
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\\n" https://office.<subdomain>.workers.dev/api/me`}</Code>
						<p>
							With two extra token permissions, Claude Code can do this whole step through the API
							instead; <C>SETUP.md</C> has the requests.
						</p>
					</Step>

					<Step id="first-login" n={8} title="Sign in for the first time">
						<p>
							The owner opens the address, signs in, and lands on a Welcome page that asks for the
							organization's name, its timezone and the name of the first site. The name and logo
							are what everyone sees in the top bar; change them later in Settings.
						</p>
						<ul className="list-disc space-y-1.5 pl-5">
							<li>
								<strong>To look around first:</strong> Settings, Organization, Demo Floors, Load.
								Delete the demo site when you are done.
							</li>
							<li>
								<strong>To add your office:</strong> Places, add a building and a floor, then draw
								the floor in the Map Builder or import a map file.
							</li>
						</ul>
					</Step>

					<Step id="people" n={9} title="Let people in">
						<p>
							There is nothing to send. Everyone your Access policy admits gets an account, as a
							Member, the first time they open the address. To change who can get in, change the
							policy in Zero Trust.
						</p>
						<p>
							To set people up before they arrive, with roles, groups and departments, use Users,
							Import users (CSV).
						</p>
					</Step>

					<Step id="optional" n={10} title="Optional extras">
						<p>Each of these is its own section in the full guide, and none is needed to start.</p>
						<Table
							rows={[
								[
									"Google Calendar",
									"Needs a Google Workspace admin",
									"A service account with domain-wide delegation, so meeting rooms sync both ways.",
								],
								[
									"Slack",
									"Needs permission to add an app",
									"Create the app from slack-manifest.json in the repository and save its token as a secret.",
								],
								[
									"Email",
									"Needs a domain you control",
									"Verify the sending domain and set EMAIL_FROM.",
								],
							]}
						/>
						<div className="mt-6 flex flex-wrap gap-3.5">
							<PillLink to={repoFile("SETUP.md")}>Open the full guide</PillLink>
							<PillLink to={REPO_URL} tone="outline">
								<GitHubMark className="h-[18px] w-[18px]" />
								View on GitHub
							</PillLink>
						</div>
					</Step>
				</div>
			</div>
		</>
	);
}
