import type { ReactNode } from "react";

/* One floor plan drawn three times, so the steps read as a single plan being
   finished: "upload" is all dashed (the picture to trace), "trace" has part of
   the wall inked with the pencil where solid meets dashed, "done" has solid
   walls and filled desks. */

type PlanStage = "upload" | "trace" | "done";

const ROOM_PATH = "M20 76 L20 28 L80 28 L80 76 Z";
/** Wall inked so far in the "trace" stage; ends where the pencil tip sits. */
const TRACED_PATH = "M20 76 L20 28 L62 28";
const PENCIL_TIP = { x: 62, y: 28 };

const DESKS = [
	{ x: 28, y: 36, width: 16, height: 11, fill: "#cfe0d3" },
	{ x: 28, y: 57, width: 16, height: 11, fill: "#cfe0d3" },
	{ x: 53, y: 57, width: 19, height: 11, fill: "#5c9069" },
];

function PlanIllustration({ stage }: { stage: PlanStage }) {
	const done = stage === "done";
	return (
		<svg viewBox="0 0 100 100" aria-hidden="true" className="h-24 w-24">
			<path d={ROOM_PATH} fill="#fbf8f0" stroke="none" />
			{done ? (
				<path d={ROOM_PATH} fill="none" stroke="#3f6b4b" strokeWidth="3.5" strokeLinejoin="round" />
			) : (
				// Dash period 12 divides the 216-unit perimeter, so the pattern closes cleanly.
				<path
					d={ROOM_PATH}
					fill="none"
					stroke="#9ba49a"
					strokeWidth="3"
					strokeDasharray="4 8"
					strokeLinecap="round"
				/>
			)}
			{DESKS.map((desk) => (
				<rect
					key={`${desk.x}-${desk.y}`}
					x={desk.x}
					y={desk.y}
					width={desk.width}
					height={desk.height}
					rx="2"
					fill={done ? desk.fill : "none"}
					stroke={done ? "none" : "#9ba49a"}
					strokeWidth="2"
					strokeDasharray={done ? undefined : "3 3"}
				/>
			))}
			{stage === "trace" && (
				<>
					<path
						d={TRACED_PATH}
						fill="none"
						stroke="#3f6b4b"
						strokeWidth="3.5"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
					<g transform={`translate(${PENCIL_TIP.x} ${PENCIL_TIP.y}) rotate(45)`}>
						<rect x="-5" y="-34" width="10" height="24" rx="2" fill="#5c9069" />
						<path d="M-5 -10 L0 0 L5 -10 Z" fill="#e8b64c" />
						<path d="M-1.5 -5 L0 0 L1.5 -5 Z" fill="#3f6b4b" />
					</g>
				</>
			)}
		</svg>
	);
}

interface Step {
	title: string;
	copy: string;
	illustration: ReactNode;
}

const STEPS: Step[] = [
	{
		title: "Deploy it to your account",
		copy: "Clone the repository and follow the setup guide. It ends with the app live behind your company's login.",
		illustration: <PlanIllustration stage="upload" />,
	},
	{
		title: "Draw your office",
		copy: "Trace walls over a picture of your floor plan and drag in desks and rooms. Or import a finished map.",
		illustration: <PlanIllustration stage="trace" />,
	},
	{
		title: "Your team books",
		copy: "Everyone your login lets in gets an account the first time they open the link.",
		illustration: <PlanIllustration stage="done" />,
	},
];

export function HowItWorks() {
	return (
		<section className="bg-cream-dark py-[90px]">
			<div className="relative z-[2] mx-auto max-w-[1180px] px-6">
				<div className="mx-auto mb-14 max-w-[620px] text-center">
					<span className="eyebrow mb-3 block">How it goes</span>
					<h2 className="text-[clamp(28px,3.6vw,42px)]">Live in three steps</h2>
				</div>
				<div className="grid gap-12 sm:grid-cols-3 sm:gap-8">
					{STEPS.map((step, i) => (
						<div key={step.title} className="text-center">
							<div className="mx-auto mb-5 flex h-40 w-40 items-center justify-center rounded-full bg-sage/10">
								{step.illustration}
							</div>
							<span className="mb-2.5 inline-flex h-[26px] w-[26px] items-center justify-center rounded-full bg-sage font-bold text-[13px] text-white">
								{i + 1}
							</span>
							<h3 className="mb-1.5 text-xl">{step.title}</h3>
							<p className="mx-auto max-w-[30ch] text-sm text-text-muted">{step.copy}</p>
						</div>
					))}
				</div>
			</div>
		</section>
	);
}
