interface MarqueeOverlayProps {
	rect: DOMRect | null;
}

export function MarqueeOverlay({ rect }: MarqueeOverlayProps) {
	if (!rect) return null;

	return (
		<div
			className="fixed pointer-events-none z-40 border border-primary bg-primary/10 border-dashed"
			style={{
				left: rect.x,
				top: rect.y,
				width: rect.width,
				height: rect.height,
			}}
		/>
	);
}
