import { cn } from "@/lib/utils";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const FRAME =
	"overflow-hidden rounded-2xl border-[1.5px] border-cream-border bg-white shadow-[0_18px_40px_rgba(120,110,86,0.16)]";

/** Three quiet dots, so a screenshot reads as a window of the app. */
function WindowBar() {
	return (
		<div className="flex items-center gap-1.5 border-cream-border border-b bg-cream-dark px-3.5 py-2.5">
			{["#d9b8a3", "#e2cf9c", "#b9cdb4"].map((color) => (
				<span key={color} className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
			))}
		</div>
	);
}

interface ShotProps {
	src: string;
	alt: string;
	className?: string;
	/** Load at once; for the picture at the top of a page. */
	eager?: boolean;
	/** Height at a width of 1440; most pictures are 900. */
	height?: number;
}

/** A screenshot of the app. */
export function Shot({ src, alt, className, eager = false, height = 900 }: ShotProps) {
	return (
		<figure className={cn(FRAME, className)}>
			<WindowBar />
			<img
				src={src}
				alt={alt}
				width={1440}
				height={height}
				loading={eager ? "eager" : "lazy"}
				className="block h-auto w-full"
			/>
		</figure>
	);
}

interface ClipProps {
	src: string;
	poster: string;
	/** Seconds to skip at the start (the page loading). */
	start?: number;
	label: string;
	className?: string;
	/** Height to show, of the recording's 800 px; the rest is cut off the bottom. */
	visibleHeight?: number;
}

/** A silent screen recording that plays while it is on screen. */
export function Clip({ src, poster, start = 0, label, className, visibleHeight = 800 }: ClipProps) {
	const ref = useRef<HTMLVideoElement>(null);
	const [playing, setPlaying] = useState(false);
	const [stopped, setStopped] = useState(false);

	useEffect(() => {
		const video = ref.current;
		if (!video) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting && !stopped) video.play().catch(() => {});
				else video.pause();
			},
			{ threshold: 0.45 },
		);
		observer.observe(video);
		return () => observer.disconnect();
	}, [stopped]);

	const toggle = () => {
		const video = ref.current;
		if (!video) return;
		if (video.paused) {
			setStopped(false);
			video.play().catch(() => {});
		} else {
			setStopped(true);
			video.pause();
		}
	};

	return (
		<figure className={cn(FRAME, "relative", className)}>
			<WindowBar />
			<video
				ref={ref}
				src={`${src}#t=${start}`}
				poster={poster}
				muted
				playsInline
				preload="none"
				aria-label={label}
				width={1280}
				height={visibleHeight}
				style={{ aspectRatio: `1280 / ${visibleHeight}` }}
				className="block h-auto w-full object-cover object-top"
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onEnded={(e) => {
					e.currentTarget.currentTime = start;
					e.currentTarget.play().catch(() => {});
				}}
			/>
			<button
				type="button"
				onClick={toggle}
				aria-label={playing ? "Pause the recording" : "Play the recording"}
				className="absolute right-3 bottom-3 flex h-9 w-9 items-center justify-center rounded-full border border-cream-border bg-white/90 text-text-muted shadow-sm backdrop-blur-sm transition-colors hover:text-text"
			>
				{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
			</button>
		</figure>
	);
}
