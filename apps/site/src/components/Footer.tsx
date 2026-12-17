import { Logo } from "@/components/Header";
import { MAP_MAKER_URL, REPO_URL, repoFile } from "@/lib/links";
import { Link } from "react-router-dom";

const linkClass =
	"mb-2.5 block text-sm text-cream-muted/90 transition-colors hover:text-cream-bright";

export function Footer() {
	return (
		<footer className="bg-forest-soft text-cream-muted">
			<div className="relative z-[2] mx-auto max-w-[1180px] px-6 pt-14 pb-10">
				<div className="grid gap-10 sm:grid-cols-[1.6fr_1fr_1fr]">
					<div>
						<Logo light />
						<p className="mt-4 max-w-[34ch] text-[13px] text-cream-muted/80 leading-relaxed">
							Desk, room and parking booking on your own floor plan. Open source, and it runs on
							your own Cloudflare account.
						</p>
					</div>
					<div>
						<h4 className="mb-3.5 font-sans font-semibold text-cream-bright text-xs uppercase tracking-[0.12em]">
							This site
						</h4>
						<Link to="/" className={linkClass}>
							Overview
						</Link>
						<Link to="/features" className={linkClass}>
							Features
						</Link>
						<Link to="/setup" className={linkClass}>
							Setup
						</Link>
					</div>
					<div>
						<h4 className="mb-3.5 font-sans font-semibold text-cream-bright text-xs uppercase tracking-[0.12em]">
							The code
						</h4>
						<a href={REPO_URL} className={linkClass}>
							GitHub repository
						</a>
						<a href={repoFile("docs/architecture.md")} className={linkClass}>
							Architecture notes
						</a>
						<a href={MAP_MAKER_URL} className={linkClass}>
							Floor map maker
						</a>
					</div>
				</div>
				<div className="mt-12 border-white/10 border-t pt-6">
					<p className="text-[13px] text-cream-muted/70">
						MIT licensed, including the map art. Free to use, change and host yourself.
					</p>
				</div>
			</div>
		</footer>
	);
}
