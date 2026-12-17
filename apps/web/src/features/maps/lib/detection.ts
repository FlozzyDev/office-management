/**
 * Section Detection Utilities (subset for Maps feature)
 * Only includes detectSectionAtPoint and its dependencies.
 */

import type { DetectedSection, DetectionSettings, Point } from "@app/map-core";

/**
 * Calculate perpendicular distance from a point to a line segment
 */
function perpendicularDistance(point: Point, lineStart: Point, lineEnd: Point): number {
	const dx = lineEnd.x - lineStart.x;
	const dy = lineEnd.y - lineStart.y;

	if (dx === 0 && dy === 0) {
		return Math.sqrt((point.x - lineStart.x) ** 2 + (point.y - lineStart.y) ** 2);
	}

	const t = ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / (dx * dx + dy * dy);
	const nearestX = lineStart.x + t * dx;
	const nearestY = lineStart.y + t * dy;

	return Math.sqrt((point.x - nearestX) ** 2 + (point.y - nearestY) ** 2);
}

/**
 * Douglas-Peucker algorithm for path simplification
 */
function douglasPeucker(points: Point[], epsilon: number): Point[] {
	if (points.length <= 2) return points;

	let maxDist = 0;
	let maxIdx = 0;
	const first = points[0];
	const last = points[points.length - 1];

	for (let i = 1; i < points.length - 1; i++) {
		const dist = perpendicularDistance(points[i], first, last);
		if (dist > maxDist) {
			maxDist = dist;
			maxIdx = i;
		}
	}

	if (maxDist > epsilon) {
		const left = douglasPeucker(points.slice(0, maxIdx + 1), epsilon);
		const right = douglasPeucker(points.slice(maxIdx), epsilon);
		return [...left.slice(0, -1), ...right];
	}

	return [first, last];
}

/**
 * Expand a boundary path outward by a given distance
 */
function expandBoundaryPath(pathStr: string, expandDistance: number): string {
	if (!pathStr || expandDistance <= 0) return pathStr;

	const segments: Point[][] = [];
	let currentSegment: Point[] = [];

	const regex = /([MLZ])\s*([-\d.]+)?[,\s]*([-\d.]+)?/g;

	for (const match of pathStr.matchAll(regex)) {
		const cmd = match[1];

		if (cmd === "M") {
			if (currentSegment.length > 0) {
				segments.push(currentSegment);
			}
			currentSegment = [{ x: Number.parseFloat(match[2]), y: Number.parseFloat(match[3]) }];
		} else if (cmd === "L") {
			currentSegment.push({
				x: Number.parseFloat(match[2]),
				y: Number.parseFloat(match[3]),
			});
		} else if (cmd === "Z") {
			if (currentSegment.length > 0) {
				segments.push(currentSegment);
				currentSegment = [];
			}
		}
	}
	if (currentSegment.length > 0) {
		segments.push(currentSegment);
	}

	const expandedSegments = segments.map((points) => {
		if (points.length < 3) return points;

		const expanded: Point[] = [];
		const n = points.length;

		for (let i = 0; i < n; i++) {
			const prev = points[(i - 1 + n) % n];
			const curr = points[i];
			const next = points[(i + 1) % n];

			const v1 = { x: curr.x - prev.x, y: curr.y - prev.y };
			const v2 = { x: next.x - curr.x, y: next.y - curr.y };

			const len1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y);
			const len2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y);

			if (len1 === 0 || len2 === 0) {
				expanded.push(curr);
				continue;
			}

			const n1 = { x: -v1.y / len1, y: v1.x / len1 };
			const n2 = { x: -v2.y / len2, y: v2.x / len2 };

			const avgNormal = { x: (n1.x + n2.x) / 2, y: (n1.y + n2.y) / 2 };
			const avgLen = Math.sqrt(avgNormal.x * avgNormal.x + avgNormal.y * avgNormal.y);

			if (avgLen === 0) {
				expanded.push(curr);
				continue;
			}

			const scale = Math.min(expandDistance / avgLen, expandDistance * 2);

			expanded.push({
				x: curr.x + avgNormal.x * scale,
				y: curr.y + avgNormal.y * scale,
			});
		}

		return expanded;
	});

	let result = "";
	for (const segment of expandedSegments) {
		if (segment.length === 0) continue;
		result += `M ${segment[0].x} ${segment[0].y}`;
		for (let i = 1; i < segment.length; i++) {
			result += ` L ${segment[i].x} ${segment[i].y}`;
		}
		result += " Z ";
	}

	return result.trim();
}

/**
 * Flood fill algorithm to find contiguous regions
 */
function floodFill(
	_imageData: ImageData,
	visited: Uint8Array,
	startX: number,
	startY: number,
	width: number,
	height: number,
	isFilledPixel: (x: number, y: number) => boolean,
): Point[] {
	const pixels: Point[] = [];
	const stack: Point[] = [{ x: startX, y: startY }];

	while (stack.length > 0) {
		const point = stack.pop();
		if (!point) continue;
		const { x, y } = point;

		if (x < 0 || x >= width || y < 0 || y >= height) continue;

		const idx = y * width + x;
		if (visited[idx]) continue;
		if (!isFilledPixel(x, y)) continue;

		visited[idx] = 1;
		pixels.push({ x, y });

		stack.push({ x: x + 1, y });
		stack.push({ x: x - 1, y });
		stack.push({ x, y: y + 1 });
		stack.push({ x, y: y - 1 });
	}

	return pixels;
}

/**
 * Calculate the centroid of a set of points
 */
function calculateCentroid(pixels: Point[]): Point {
	let sumX = 0;
	let sumY = 0;

	for (const p of pixels) {
		sumX += p.x;
		sumY += p.y;
	}

	return {
		x: Math.round(sumX / pixels.length),
		y: Math.round(sumY / pixels.length),
	};
}

/**
 * Get cell edge for marching squares algorithm
 */
function getCellEdge(
	cellType: number,
	x: number,
	y: number,
	prevDir: number,
): { point: Point | null; nextDir: number } {
	const top = { x: x + 0.5, y: y };
	const right = { x: x + 1, y: y + 0.5 };
	const bottom = { x: x + 0.5, y: y + 1 };
	const left = { x: x, y: y + 0.5 };

	switch (cellType) {
		case 1:
			return { point: bottom, nextDir: 3 };
		case 2:
			return { point: right, nextDir: 2 };
		case 3:
			return { point: right, nextDir: 3 };
		case 4:
			return { point: top, nextDir: 1 };
		case 5:
			return prevDir === 0 ? { point: top, nextDir: 3 } : { point: bottom, nextDir: 1 };
		case 6:
			return { point: top, nextDir: 2 };
		case 7:
			return { point: top, nextDir: 3 };
		case 8:
			return { point: left, nextDir: 0 };
		case 9:
			return { point: bottom, nextDir: 0 };
		case 10:
			return prevDir === 1 ? { point: right, nextDir: 0 } : { point: left, nextDir: 2 };
		case 11:
			return { point: right, nextDir: 0 };
		case 12:
			return { point: left, nextDir: 1 };
		case 13:
			return { point: bottom, nextDir: 1 };
		case 14:
			return { point: left, nextDir: 2 };
		default:
			return { point: null, nextDir: 0 };
	}
}

/**
 * Trace a contour using marching squares
 */
function traceContour(
	startGx: number,
	startGy: number,
	offsetX: number,
	offsetY: number,
	rasterWidth: number,
	rasterHeight: number,
	isInRegion: (x: number, y: number) => boolean,
	visited: Set<string>,
): Point[] {
	const contour: Point[] = [];
	let gx = startGx;
	let gy = startGy;
	let prevDir = -1;

	const maxIterations = rasterWidth * rasterHeight * 4;
	let iterations = 0;

	do {
		if (iterations++ > maxIterations) break;

		const x = offsetX + gx;
		const y = offsetY + gy;
		const cellKey = `${gx},${gy}`;
		visited.add(cellKey);

		const tl = isInRegion(x, y) ? 1 : 0;
		const tr = isInRegion(x + 1, y) ? 1 : 0;
		const br = isInRegion(x + 1, y + 1) ? 1 : 0;
		const bl = isInRegion(x, y + 1) ? 1 : 0;
		const cellType = (tl << 3) | (tr << 2) | (br << 1) | bl;

		if (cellType === 0 || cellType === 15) break;

		const edge = getCellEdge(cellType, x, y, prevDir);
		if (edge.point) {
			contour.push(edge.point);
		}

		const nextDir = edge.nextDir;
		switch (nextDir) {
			case 0:
				gy--;
				break;
			case 1:
				gx++;
				break;
			case 2:
				gy++;
				break;
			case 3:
				gx--;
				break;
		}
		prevDir = (nextDir + 2) % 4;

		if (gx < 0 || gx >= rasterWidth - 1 || gy < 0 || gy >= rasterHeight - 1) break;
	} while (!(gx === startGx && gy === startGy));

	return contour;
}

/**
 * Marching squares algorithm for boundary tracing
 */
function marchingSquares(
	offsetX: number,
	offsetY: number,
	rasterWidth: number,
	rasterHeight: number,
	isInRegion: (x: number, y: number) => boolean,
): Point[][] {
	const contours: Point[][] = [];
	const visited = new Set<string>();

	for (let gy = 0; gy < rasterHeight - 1; gy++) {
		for (let gx = 0; gx < rasterWidth - 1; gx++) {
			const x = offsetX + gx;
			const y = offsetY + gy;
			const cellKey = `${gx},${gy}`;

			if (visited.has(cellKey)) continue;

			const tl = isInRegion(x, y) ? 1 : 0;
			const tr = isInRegion(x + 1, y) ? 1 : 0;
			const br = isInRegion(x + 1, y + 1) ? 1 : 0;
			const bl = isInRegion(x, y + 1) ? 1 : 0;
			const cellType = (tl << 3) | (tr << 2) | (br << 1) | bl;

			if (cellType === 0 || cellType === 15) continue;

			const contour = traceContour(
				gx,
				gy,
				offsetX,
				offsetY,
				rasterWidth,
				rasterHeight,
				isInRegion,
				visited,
			);
			if (contour.length >= 3) {
				contours.push(contour);
			}
		}
	}

	return contours;
}

/**
 * Trace boundary of a region and generate SVG path
 */
function traceBoundary(pixels: Point[], width: number, height: number, expandDistance = 0): string {
	if (pixels.length === 0) return "";

	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	const pixelSet = new Set<string>();

	for (const p of pixels) {
		pixelSet.add(`${p.x},${p.y}`);
		minX = Math.min(minX, p.x);
		minY = Math.min(minY, p.y);
		maxX = Math.max(maxX, p.x);
		maxY = Math.max(maxY, p.y);
	}

	minX = Math.max(0, minX - 1);
	minY = Math.max(0, minY - 1);
	maxX = Math.min(width - 1, maxX + 1);
	maxY = Math.min(height - 1, maxY + 1);

	const rasterWidth = maxX - minX + 2;
	const rasterHeight = maxY - minY + 2;

	const isInRegion = (x: number, y: number): boolean => {
		return pixelSet.has(`${x},${y}`);
	};

	const contours = marchingSquares(minX, minY, rasterWidth, rasterHeight, isInRegion);

	if (contours.length === 0) return "";

	let pathStr = "";
	for (const contour of contours) {
		if (contour.length < 3) continue;

		const simplified = douglasPeucker(contour, 2.0);
		if (simplified.length < 3) continue;

		pathStr += `M ${simplified[0].x} ${simplified[0].y}`;
		for (let i = 1; i < simplified.length; i++) {
			pathStr += ` L ${simplified[i].x} ${simplified[i].y}`;
		}
		pathStr += " Z ";
	}

	const result = pathStr.trim();

	if (expandDistance > 0 && result) {
		return expandBoundaryPath(result, expandDistance);
	}

	return result;
}

/**
 * Detect a single section from a specific click point
 * Used by the Fill Tool for incremental section creation
 */
export function detectSectionAtPoint(
	imageData: ImageData,
	width: number,
	height: number,
	clickX: number,
	clickY: number,
	settings: DetectionSettings,
): DetectedSection | null {
	const x = Math.round(clickX);
	const y = Math.round(clickY);

	if (x < 0 || x >= width || y < 0 || y >= height) {
		return null;
	}

	const visited = new Uint8Array(width * height);

	const isFilledPixel = (px: number, py: number): boolean => {
		const idx = (py * width + px) * 4;
		const r = imageData.data[idx];
		const g = imageData.data[idx + 1];
		const b = imageData.data[idx + 2];
		return r > 200 && g > 200 && b > 200;
	};

	if (!isFilledPixel(x, y)) {
		return null;
	}

	const pixels = floodFill(imageData, visited, x, y, width, height, isFilledPixel);

	if (pixels.length < settings.minSectionSize) {
		return null;
	}

	const centroid = calculateCentroid(pixels);

	const expandDistance = settings.strokeWidth * 0.7;
	const boundaryPath = traceBoundary(pixels, width, height, expandDistance);

	if (!boundaryPath) {
		return null;
	}

	return {
		id: -1,
		area: pixels.length,
		centroid,
		boundaryPath,
		sectionType: "space-area",
	};
}
