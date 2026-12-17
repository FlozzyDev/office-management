import { Footer } from "@/components/Footer";
import FeaturesPage from "@/pages/FeaturesPage";
import OverviewPage from "@/pages/OverviewPage";
import SetupPage from "@/pages/SetupPage";
import { useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

function ScrollToTop() {
	const { pathname, hash } = useLocation();
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new page starts at the top
	useEffect(() => {
		if (hash) {
			document.getElementById(hash.slice(1))?.scrollIntoView();
			return;
		}
		window.scrollTo(0, 0);
	}, [pathname, hash]);
	return null;
}

export function App() {
	return (
		<div className="flex min-h-screen flex-col">
			<ScrollToTop />
			<div className="flex-1">
				<Routes>
					<Route path="/" element={<OverviewPage />} />
					<Route path="/features" element={<FeaturesPage />} />
					<Route path="/setup" element={<SetupPage />} />
					<Route path="*" element={<OverviewPage />} />
				</Routes>
			</div>
			<Footer />
		</div>
	);
}
