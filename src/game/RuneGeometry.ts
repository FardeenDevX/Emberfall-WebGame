import * as THREE from 'three';

export interface RunePoint2D {
  x: number;
  y: number;
}

export type RuneRejectionReason =
  | 'too_few_points'
  | 'too_small'
  | 'not_closed'
  | 'degenerate_area'
  | 'self_intersecting';

export interface RunePerimeterSample {
  pos: THREE.Vector2;
  outwardNormal: THREE.Vector2;
}

export interface BuiltRuneGeometry {
  points2D: THREE.Vector2[];
  curve: THREE.CatmullRomCurve3;
  outlineGeometry: THREE.TubeGeometry;
  fillGeometry: THREE.BufferGeometry | null;
  usedOutlineFallback: boolean;
  perimeterSamples: RunePerimeterSample[];
  normalizedAspect: number; // width / height after aspect correction
  worldExtentScale: number; // suggested multiplier from raw drawn span
}

export type RuneBuildResult =
  | { ok: true; geometry: BuiltRuneGeometry }
  | { ok: false; reason: RuneRejectionReason; message: string };

export interface RuneBuildOptions {
  aspectRatio?: number;
  extrudeDepth?: number;
  tubeRadius?: number;
  perimeterSampleCount?: number;
}

function distSq2(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function dist2(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.sqrt(distSq2(a, b));
}

function computeSignedArea(pts: THREE.Vector2[]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function orient2D(a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: THREE.Vector2, b: THREE.Vector2, p: THREE.Vector2): boolean {
  const eps = 1e-6;
  return (
    p.x <= Math.max(a.x, b.x) + eps &&
    p.x >= Math.min(a.x, b.x) - eps &&
    p.y <= Math.max(a.y, b.y) + eps &&
    p.y >= Math.min(a.y, b.y) - eps
  );
}

function segmentsIntersect(
  p1: THREE.Vector2,
  p2: THREE.Vector2,
  q1: THREE.Vector2,
  q2: THREE.Vector2
): boolean {
  const o1 = orient2D(p1, p2, q1);
  const o2 = orient2D(p1, p2, q2);
  const o3 = orient2D(q1, q2, p1);
  const o4 = orient2D(q1, q2, p2);
  const eps = 1e-7;

  if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
      ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) {
    return true;
  }
  if (Math.abs(o1) <= eps && onSegment(p1, p2, q1)) return true;
  if (Math.abs(o2) <= eps && onSegment(p1, p2, q2)) return true;
  if (Math.abs(o3) <= eps && onSegment(q1, q2, p1)) return true;
  if (Math.abs(o4) <= eps && onSegment(q1, q2, p2)) return true;
  return false;
}

function getIntersectionPoint(
  a1: THREE.Vector2,
  a2: THREE.Vector2,
  b1: THREE.Vector2,
  b2: THREE.Vector2
): THREE.Vector2 | null {
  const denom = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
  if (Math.abs(denom) < 1e-8) return null;
  const t = ((a1.x - b1.x) * (b1.y - b2.y) - (a1.y - b1.y) * (b1.x - b2.x)) / denom;
  return new THREE.Vector2(
    a1.x + THREE.MathUtils.clamp(t, 0, 1) * (a2.x - a1.x),
    a1.y + THREE.MathUtils.clamp(t, 0, 1) * (a2.y - a1.y)
  );
}

interface PolygonIntersection {
  i: number;
  j: number;
  point: THREE.Vector2;
}

function findPolygonSelfIntersections(pts: THREE.Vector2[]): PolygonIntersection[] {
  const hits: PolygonIntersection[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const iNext = (i + 1) % n;
    for (let j = i + 2; j < n; j++) {
      // Skip adjacent closing edge (0 and n-1 share vertex 0)
      if (i === 0 && j === n - 1) continue;
      const jNext = (j + 1) % n;
      if (segmentsIntersect(pts[i], pts[iNext], pts[j], pts[jNext])) {
        const pt =
          getIntersectionPoint(pts[i], pts[iNext], pts[j], pts[jNext]) ??
          pts[i].clone().lerp(pts[j], 0.5);
        hits.push({ i, j, point: pt });
      }
    }
  }
  return hits;
}

function isIntentionalGeometricStar(
  intersections: PolygonIntersection[],
  totalLength: number,
  rawDiag: number,
  absArea: number,
  bboxArea: number
): boolean {
  // Pentagrams (5 crossings) and hexagrams (6 crossings) typically produce 3..7 interior crossings.
  // Reject 1-2 crossings (figure-8 / accidental tail overlap) and >7 crossings (scribbles).
  if (intersections.length < 3 || intersections.length > 7) {
    return false;
  }

  // Intentional stars wind consistently around the center, yielding substantial signed area
  // (unlike figure-8s whose opposing lobes cancel out).
  if (absArea < bboxArea * 0.14) {
    return false;
  }

  // Star strokes travel significantly farther than a simple loop of the same bounding diagonal.
  if (totalLength < rawDiag * 2.15) {
    return false;
  }

  // Ensure crossings are distributed around the interior core rather than a single corner knot.
  let minIx = Infinity;
  let maxIx = -Infinity;
  let minIy = Infinity;
  let maxIy = -Infinity;
  for (const hit of intersections) {
    if (hit.point.x < minIx) minIx = hit.point.x;
    if (hit.point.x > maxIx) maxIx = hit.point.x;
    if (hit.point.y < minIy) minIy = hit.point.y;
    if (hit.point.y > maxIy) maxIy = hit.point.y;
  }
  const crossDiag = Math.hypot(maxIx - minIx, maxIy - minIy);
  return crossDiag >= rawDiag * 0.11;
}

function resampleClosedPolyline(pts: THREE.Vector2[], targetCount: number): THREE.Vector2[] {
  const n = pts.length;
  if (n < 3) return pts.map((p) => p.clone());

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const len = dist2(pts[i], pts[(i + 1) % n]);
    segLengths.push(len);
    total += len;
  }
  if (total < 1e-5) return pts.map((p) => p.clone());

  const step = total / targetCount;
  const out: THREE.Vector2[] = [];
  let segIdx = 0;
  let segAccum = 0;

  for (let k = 0; k < targetCount; k++) {
    const targetDist = k * step;
    while (segIdx < n - 1 && segAccum + segLengths[segIdx] < targetDist) {
      segAccum += segLengths[segIdx];
      segIdx++;
    }
    const segLen = Math.max(1e-6, segLengths[segIdx]);
    const localT = THREE.MathUtils.clamp((targetDist - segAccum) / segLen, 0, 1);
    const a = pts[segIdx];
    const b = pts[(segIdx + 1) % n];
    out.push(new THREE.Vector2(THREE.MathUtils.lerp(a.x, b.x, localT), THREE.MathUtils.lerp(a.y, b.y, localT)));
  }
  return out;
}

function smoothClosedLoop(pts: THREE.Vector2[], iterations: number): THREE.Vector2[] {
  let cur = pts.map((p) => p.clone());
  const n = cur.length;
  for (let it = 0; it < iterations; it++) {
    const next: THREE.Vector2[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n];
      const self = cur[i];
      const nxt = cur[(i + 1) % n];
      next[i] = new THREE.Vector2(
        prev.x * 0.22 + self.x * 0.56 + nxt.x * 0.22,
        prev.y * 0.22 + self.y * 0.56 + nxt.y * 0.22
      );
    }
    cur = next;
  }
  return cur;
}

function perpendicularDistance(
  p: THREE.Vector2,
  a: THREE.Vector2,
  b: THREE.Vector2
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return dist2(p, a);
  const t = THREE.MathUtils.clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function rdpOpen(pts: THREE.Vector2[], epsilon: number): THREE.Vector2[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let splitIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpendicularDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpOpen(pts.slice(0, splitIdx + 1), epsilon);
    const right = rdpOpen(pts.slice(splitIdx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function simplifyClosedLoop(pts: THREE.Vector2[], epsilon: number): THREE.Vector2[] {
  if (pts.length <= 6) return pts;
  // Split at antipodal point from index 0 so closed simplification doesn't pinch
  const half = Math.floor(pts.length / 2);
  const firstHalf = rdpOpen(pts.slice(0, half + 1), epsilon);
  const secondHalf = rdpOpen(pts.slice(half).concat([pts[0]]), epsilon);
  const merged = firstHalf.slice(0, -1).concat(secondHalf.slice(0, -1));
  return merged.length >= 6 ? merged : pts;
}

function isGeometryValid(geo: THREE.BufferGeometry): boolean {
  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 3) return false;
  for (let i = 0; i < pos.count; i++) {
    if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
      return false;
    }
  }
  const triCount = geo.index ? geo.index.count / 3 : pos.count / 3;
  return triCount >= 1;
}

function trimClosureOverlap(metric: THREE.Vector2[]): THREE.Vector2[] {
  const n = metric.length;
  if (n < 16) return metric;
  const headLimit = Math.max(2, Math.floor(n * 0.12));
  const tailStart = Math.min(n - 3, Math.floor(n * 0.88));

  for (let i = 0; i < headLimit; i++) {
    const a1 = metric[i];
    const a2 = metric[i + 1];
    for (let j = n - 2; j >= tailStart; j--) {
      if (j <= i + 1) continue;
      const b1 = metric[j];
      const b2 = metric[j + 1];
      if (!segmentsIntersect(a1, a2, b1, b2)) continue;
      const cross = getIntersectionPoint(a1, a2, b1, b2);
      if (!cross) {
        return metric.slice(i + 1, j + 1);
      }
      return [cross, ...metric.slice(i + 1, j + 1)];
    }
  }
  return metric;
}

/**
 * Validates, smooths, and builds a 3D rune glyph (fill + glowing tube outline + perimeter normals)
 * from a 2D normalized stroke while faithfully preserving the drawn silhouette.
 */
export function buildRuneGeometry(
  rawPoints: RunePoint2D[],
  options: RuneBuildOptions = {}
): RuneBuildResult {
  const aspectRatio = options.aspectRatio ?? 16 / 9;
  const extrudeDepth = options.extrudeDepth ?? 0.055;
  const tubeRadius = options.tubeRadius ?? 0.026;
  const perimeterSampleCount = options.perimeterSampleCount ?? 56;

  // 1. Convert to aspect-corrected 2D metric coordinates (+X right, +Y up) and dedupe jitter
  const deduped: THREE.Vector2[] = [];
  for (const raw of rawPoints) {
    if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) continue;
    const pt = new THREE.Vector2(raw.x * aspectRatio, -raw.y);
    if (deduped.length === 0 || distSq2(deduped[deduped.length - 1], pt) >= 0.000016) {
      deduped.push(pt);
    }
  }

  const metric = trimClosureOverlap(deduped);

  if (metric.length < 12) {
    return {
      ok: false,
      reason: 'too_few_points',
      message: 'Not enough drawing points.',
    };
  }

  // 2. Measure path length, bounding box, and closure gap
  let totalLength = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < metric.length; i++) {
    const p = metric[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) totalLength += dist2(metric[i - 1], p);
  }

  const rawWidth = maxX - minX;
  const rawHeight = maxY - minY;
  const rawDiag = Math.hypot(rawWidth, rawHeight);

  if (totalLength < 0.22 || rawDiag < 0.1 || Math.max(rawWidth, rawHeight) < 0.08) {
    return {
      ok: false,
      reason: 'too_small',
      message: 'Draw a larger rune.',
    };
  }

  const closureGap = dist2(metric[0], metric[metric.length - 1]);
  const maxAllowedGap = Math.max(0.16, rawDiag * 0.45);
  if (closureGap > maxAllowedGap) {
    return {
      ok: false,
      reason: 'not_closed',
      message: 'Close the shape loop.',
    };
  }

  // 3. Bridge minor closure gap smoothly without distorting the rest of the path
  const closedMetric = metric.map((p) => p.clone());
  if (closureGap > 0.012) {
    const steps = Math.min(8, Math.max(2, Math.ceil(closureGap / 0.025)));
    const end = closedMetric[closedMetric.length - 1];
    const start = closedMetric[0];
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      closedMetric.push(new THREE.Vector2(THREE.MathUtils.lerp(end.x, start.x, t), THREE.MathUtils.lerp(end.y, start.y, t)));
    }
  }

  // 4. Resample uniformly, apply gentle closed-loop smoothing, and simplify micro-jitter
  const targetSamples = THREE.MathUtils.clamp(Math.round((totalLength + closureGap) * 48), 36, 96);
  const resampled = resampleClosedPolyline(closedMetric, targetSamples);
  const smoothed = smoothClosedLoop(resampled, 2);
  const simplified = simplifyClosedLoop(smoothed, Math.max(0.0035, rawDiag * 0.011));

  // Dedupe any ultra-short segments after simplification
  const clean: THREE.Vector2[] = [];
  const minEdge = Math.max(0.004, rawDiag * 0.012);
  for (const p of simplified) {
    if (clean.length === 0 || dist2(clean[clean.length - 1], p) >= minEdge) {
      clean.push(p);
    }
  }
  if (clean.length >= 2 && dist2(clean[0], clean[clean.length - 1]) < minEdge) {
    clean.pop();
  }

  if (clean.length < 6) {
    return {
      ok: false,
      reason: 'too_few_points',
      message: 'Not enough drawing points.',
    };
  }

  // 5. Allow intentional geometric stars (e.g., 5-point pentagrams) with outline-only rendering,
  // while rejecting figure-8s, accidental self-intersections, and flat/degenerate shapes.
  const intersections = findPolygonSelfIntersections(clean);
  const signedArea = computeSignedArea(clean);
  const absArea = Math.abs(signedArea);
  const bboxArea = Math.max(1e-6, rawWidth * rawHeight);
  const hasIntentionalStarCrossings =
    intersections.length > 0 &&
    isIntentionalGeometricStar(intersections, totalLength, rawDiag, absArea, bboxArea);

  if (intersections.length > 0 && !hasIntentionalStarCrossings) {
    return {
      ok: false,
      reason: 'self_intersecting',
      message: 'Lines cannot cross.',
    };
  }

  if (absArea < bboxArea * 0.055) {
    return {
      ok: false,
      reason: 'degenerate_area',
      message: 'Draw a larger rune.',
    };
  }

  // 6. Center around bounding-box center and normalize max dimension to 1.0 (preserving aspect ratio)
  let cMinX = Infinity;
  let cMaxX = -Infinity;
  let cMinY = Infinity;
  let cMaxY = -Infinity;
  for (const p of clean) {
    if (p.x < cMinX) cMinX = p.x;
    if (p.x > cMaxX) cMaxX = p.x;
    if (p.y < cMinY) cMinY = p.y;
    if (p.y > cMaxY) cMaxY = p.y;
  }
  const cx = (cMinX + cMaxX) * 0.5;
  const cy = (cMinY + cMaxY) * 0.5;
  const spanX = Math.max(1e-5, cMaxX - cMinX);
  const spanY = Math.max(1e-5, cMaxY - cMinY);
  const normScale = 1 / Math.max(spanX, spanY);

  const normalizedPts = clean.map(
    (p) => new THREE.Vector2((p.x - cx) * normScale, (p.y - cy) * normScale)
  );

  // Enforce CCW winding so outward normals and extruded faces orient consistently
  if (THREE.ShapeUtils.isClockWise(normalizedPts)) {
    normalizedPts.reverse();
  }

  // 7. Build closed 3D curve & TubeGeometry outline
  const curvePts3D = normalizedPts.map((p) => new THREE.Vector3(p.x, p.y, 0));
  const curve = new THREE.CatmullRomCurve3(curvePts3D, true, 'centripetal', 0.35);
  const tubeSegments = THREE.MathUtils.clamp(normalizedPts.length * 3, 48, 180);
  const outlineGeometry = new THREE.TubeGeometry(curve, tubeSegments, tubeRadius, 8, true);

  // 8. Build fill geometry for simple non-intersecting polygons; use outline-only mode for
  // self-intersecting stars or if polygon triangulation fails.
  let fillGeometry: THREE.BufferGeometry | null = null;
  let usedOutlineFallback = hasIntentionalStarCrossings;
  if (!hasIntentionalStarCrossings) {
    try {
      const shape = new THREE.Shape();
      shape.moveTo(normalizedPts[0].x, normalizedPts[0].y);
      for (let i = 1; i < normalizedPts.length; i++) {
        shape.lineTo(normalizedPts[i].x, normalizedPts[i].y);
      }
      shape.closePath();

      const extruded = new THREE.ExtrudeGeometry(shape, {
        depth: extrudeDepth,
        bevelEnabled: true,
        bevelThickness: Math.min(0.015, extrudeDepth * 0.3),
        bevelSize: 0.012,
        bevelSegments: 1,
        curveSegments: 12,
      });
      extruded.translate(0, 0, -extrudeDepth * 0.5);
      extruded.computeVertexNormals();

      if (isGeometryValid(extruded)) {
        fillGeometry = extruded;
      } else {
        extruded.dispose();
        usedOutlineFallback = true;
      }
    } catch {
      usedOutlineFallback = true;
    }
  }

  // 9. Sample uniform perimeter points & outward normals along the CCW curve
  const spaced = curve.getSpacedPoints(perimeterSampleCount);
  // getSpacedPoints returns perimeterSampleCount + 1 points (last == first on closed curve)
  const loopSamples = spaced.slice(0, perimeterSampleCount);
  const perimeterSamples: RunePerimeterSample[] = [];
  for (let i = 0; i < loopSamples.length; i++) {
    const prev = loopSamples[(i - 1 + loopSamples.length) % loopSamples.length];
    const next = loopSamples[(i + 1) % loopSamples.length];
    const tangent = new THREE.Vector2(next.x - prev.x, next.y - prev.y);
    if (tangent.lengthSq() < 1e-8) {
      tangent.set(1, 0);
    } else {
      tangent.normalize();
    }
    // For CCW loop in XY plane, right-hand normal (ty, -tx) points outward
    const outwardNormal = new THREE.Vector2(tangent.y, -tangent.x);
    if (hasIntentionalStarCrossings) {
      // Blend with radial direction from center so interior star chords burst outward cleanly
      const radial = new THREE.Vector2(loopSamples[i].x, loopSamples[i].y);
      if (radial.lengthSq() > 1e-6) {
        radial.normalize();
        outwardNormal.lerp(radial, 0.45).normalize();
      }
    }
    perimeterSamples.push({
      pos: new THREE.Vector2(loopSamples[i].x, loopSamples[i].y),
      outwardNormal,
    });
  }

  return {
    ok: true,
    geometry: {
      points2D: normalizedPts,
      curve,
      outlineGeometry,
      fillGeometry,
      usedOutlineFallback,
      perimeterSamples,
      normalizedAspect: spanX / spanY,
      worldExtentScale: THREE.MathUtils.clamp(rawDiag / 0.48, 0.85, 1.35),
    },
  };
}
