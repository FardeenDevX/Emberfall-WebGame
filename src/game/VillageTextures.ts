import * as THREE from 'three';

export interface VillageTextureSet {
  skyMap: THREE.CanvasTexture;
  groundMap: THREE.CanvasTexture;
  groundRoughness: THREE.CanvasTexture;
  groundBump?: THREE.CanvasTexture;
  plasterMap: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  roofRedMap: THREE.CanvasTexture;
  roofSlateMap: THREE.CanvasTexture;
  roofBump: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createSkyTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);

  // Rich golden-hour dusk sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#121632');
  grad.addColorStop(0.24, '#242246');
  grad.addColorStop(0.46, '#5c3142');
  grad.addColorStop(0.64, '#b85334');
  grad.addColorStop(0.78, '#ea8c38');
  grad.addColorStop(0.88, '#fbbf64');
  grad.addColorStop(1.0, '#3e2920');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Glowing sunset disc + warm atmospheric corona near northwest (-X, -Z)
  const sunX = 240;
  const sunY = 345;
  const corona = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 210);
  corona.addColorStop(0.0, 'rgba(255, 248, 214, 0.95)');
  corona.addColorStop(0.18, 'rgba(255, 208, 118, 0.65)');
  corona.addColorStop(0.5, 'rgba(234, 112, 52, 0.25)');
  corona.addColorStop(1.0, 'rgba(234, 112, 52, 0)');
  ctx.fillStyle = corona;
  ctx.fillRect(0, 120, 540, 380);

  // Soft stylized dusk cloud wisps lit from below
  for (let i = 0; i < 28; i++) {
    const cx = (i * 89) % 1024;
    const cy = 155 + ((i * 37) % 165);
    const rw = 55 + (i % 4) * 32;
    const rh = 12 + (i % 3) * 8;
    const cloudGrad = ctx.createLinearGradient(cx, cy - rh, cx, cy + rh);
    cloudGrad.addColorStop(0, 'rgba(56, 39, 68, 0.34)');
    cloudGrad.addColorStop(0.65, 'rgba(182, 92, 68, 0.28)');
    cloudGrad.addColorStop(1, 'rgba(252, 184, 96, 0.38)');
    ctx.fillStyle = cloudGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function traceSmoothCurve(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  toPx: (v: number) => number
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(toPx(pts[0][0]), toPx(pts[0][1]));
  if (pts.length === 2) {
    ctx.lineTo(toPx(pts[1][0]), toPx(pts[1][1]));
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const mz = (pts[i][1] + pts[i + 1][1]) * 0.5;
    ctx.quadraticCurveTo(toPx(pts[i][0]), toPx(pts[i][1]), toPx(mx), toPx(mz));
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(toPx(last[0]), toPx(last[1]));
}

function sampleSmoothCurve(
  pts: Array<[number, number]>,
  samples: number
): Array<{ x: number; z: number; tx: number; tz: number }> {
  const out: Array<{ x: number; z: number; tx: number; tz: number }> = [];
  if (pts.length < 2) return out;

  const evalAt = (u: number): [number, number] => {
    const segCount = pts.length - 1;
    const s = Math.max(0, Math.min(segCount - 1e-6, u * segCount));
    const idx = Math.floor(s);
    const t = s - idx;
    const p0 = pts[Math.max(0, idx - 1)];
    const p1 = pts[idx];
    const p2 = pts[Math.min(pts.length - 1, idx + 1)];
    const p3 = pts[Math.min(pts.length - 1, idx + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    // Catmull-Rom spline for smooth organic curves through road waypoints
    const x =
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
    const z =
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
    return [x, z];
  };

  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const [x, z] = evalAt(u);
    const [x2, z2] = evalAt(Math.min(1, u + 0.01));
    const [x1, z1] = evalAt(Math.max(0, u - 0.01));
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    out.push({ x, z, tx: dx / len, tz: dz / len });
  }
  return out;
}

function createGroundTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 2048;
  const bumpSize = 1024;
  const bumpScale = bumpSize / size;
  const rng = createSeededRng(0x3b71a9);

  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(bumpSize, bumpSize);

  const toPx = (v: number) => ((v + 110) / 220) * size;
  const toBPx = (v: number) => ((v + 110) / 220) * bumpSize;

  // 1. Rich mossy meadow base with warm golden-hour earth undertones
  cCtx.fillStyle = '#3a4a2a';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, bumpSize, bumpSize);

  // Broad deterministic meadow contour patches (breaks up visual uniformity from high overview)
  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 50 + rng() * 140;
    const ry = 40 + rng() * 120;
    const rot = rng() * Math.PI;
    const pick = rng();
    if (pick < 0.38) cCtx.fillStyle = 'rgba(72, 92, 44, 0.22)';
    else if (pick < 0.68) cCtx.fillStyle = 'rgba(42, 56, 28, 0.22)';
    else if (pick < 0.9) cCtx.fillStyle = 'rgba(104, 92, 46, 0.16)';
    else cCtx.fillStyle = 'rgba(84, 72, 42, 0.15)';
    cCtx.save();
    cCtx.translate(x, y);
    cCtx.rotate(rot);
    cCtx.beginPath();
    cCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.restore();
  }

  // Fine organic grass blades, clover, and soil speckles
  for (let i = 0; i < 16000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 3 + rng() * 12;
    const pick = rng();
    if (pick < 0.44) {
      cCtx.fillStyle = 'rgba(68, 90, 44, 0.30)';
      if (i % 3 === 0) bCtx.fillStyle = 'rgba(148, 148, 148, 0.22)';
      else bCtx.fillStyle = '';
    } else if (pick < 0.78) {
      cCtx.fillStyle = 'rgba(44, 58, 30, 0.30)';
      bCtx.fillStyle = '';
    } else if (pick < 0.94) {
      cCtx.fillStyle = 'rgba(112, 96, 48, 0.24)'; // golden dry autumn grass
      bCtx.fillStyle = '';
    } else {
      cCtx.fillStyle = 'rgba(148, 128, 62, 0.20)'; // subtle wildflower meadow flecks
      bCtx.fillStyle = '';
    }
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();
    if (bCtx.fillStyle) {
      bCtx.beginPath();
      bCtx.arc(x * bumpScale, y * bumpScale, rad * bumpScale, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // 2. Layered biome & district ground zones
  const paintRadialZone = (
    wx: number,
    wz: number,
    innerR: number,
    outerR: number,
    colorStops: ReadonlyArray<[number, string]>,
    roughnessAlpha = 0
  ) => {
    const cx = toPx(wx);
    const cy = toPx(wz);
    const r0 = (innerR / 220) * size;
    const r1 = (outerR / 220) * size;
    const g = cCtx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    for (const [stop, col] of colorStops) g.addColorStop(stop, col);
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(cx, cy, r1, 0, Math.PI * 2);
    cCtx.fill();

    if (roughnessAlpha > 0) {
      const rg = rCtx.createRadialGradient(cx, cy, r0, cx, cy, r1);
      rg.addColorStop(0, `rgba(182, 182, 182, ${roughnessAlpha})`);
      rg.addColorStop(1, 'rgba(224, 224, 224, 0)');
      rCtx.fillStyle = rg;
      rCtx.beginPath();
      rCtx.arc(cx, cy, r1, 0, Math.PI * 2);
      rCtx.fill();
    }
  };

  // Forest floor humus & pine needle transition (north woods z < -40 + curved forest rim)
  const forestGrad = cCtx.createLinearGradient(0, 0, 0, toPx(-36));
  forestGrad.addColorStop(0, 'rgba(24, 28, 16, 0.94)');
  forestGrad.addColorStop(0.55, 'rgba(34, 40, 20, 0.72)');
  forestGrad.addColorStop(0.82, 'rgba(46, 52, 26, 0.34)');
  forestGrad.addColorStop(1, 'rgba(56, 70, 41, 0)');
  cCtx.fillStyle = forestGrad;
  cCtx.fillRect(0, 0, size, toPx(-36));

  // Outer hillside autumn earth shading beyond flat plateau (smooth transition into foothills)
  paintRadialZone(0, 0, 56, 108, [
    [0, 'rgba(56, 70, 41, 0)'],
    [0.5, 'rgba(48, 56, 30, 0.30)'],
    [1, 'rgba(30, 34, 20, 0.62)'],
  ]);

  // Agricultural District: Stable & Farmland warm golden earth + hay chaff
  paintRadialZone(46, 28, 4, 24, [
    [0, 'rgba(104, 78, 44, 0.84)'],
    [0.52, 'rgba(90, 72, 40, 0.56)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ], 0.35);
  // Windmill grain yard
  paintRadialZone(12, -42, 2, 13, [
    [0, 'rgba(102, 82, 48, 0.78)'],
    [0.6, 'rgba(84, 72, 42, 0.42)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ], 0.25);

  // Industrial District: Blacksmith soot/cinder yard & Sawmill sawdust earth
  paintRadialZone(21, -22, 2, 14, [
    [0, 'rgba(54, 48, 42, 0.84)'],
    [0.55, 'rgba(72, 60, 46, 0.58)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ], 0.42);
  paintRadialZone(41, -18, 2, 15, [
    [0, 'rgba(116, 86, 52, 0.74)'],
    [0.6, 'rgba(88, 68, 44, 0.42)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ], 0.28);

  // Tavern courtyard apron (warm packed earth connecting Inn doorway, bonfire & table)
  paintRadialZone(-15.5, -8.5, 2, 12.5, [
    [0, 'rgba(94, 76, 56, 0.78)'],
    [0.55, 'rgba(80, 68, 48, 0.44)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ], 0.32);

  // Residential cottage yard aprons (Bakery, Alderman Manor, Weaver House, Herbalist Hut)
  paintRadialZone(-20, 18, 2, 11.5, [
    [0, 'rgba(92, 74, 52, 0.68)'],
    [0.6, 'rgba(76, 66, 44, 0.32)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ]);
  paintRadialZone(-37, 22, 2, 11.5, [
    [0, 'rgba(88, 72, 50, 0.66)'],
    [0.6, 'rgba(72, 62, 42, 0.30)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ]);
  paintRadialZone(22, 15, 2, 10.5, [
    [0, 'rgba(90, 74, 52, 0.62)'],
    [0.6, 'rgba(72, 64, 42, 0.28)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ]);
  paintRadialZone(33, -3.5, 1.5, 9.5, [
    [0, 'rgba(84, 72, 50, 0.68)'],
    [0.6, 'rgba(68, 62, 40, 0.30)'],
    [1, 'rgba(56, 70, 41, 0)'],
  ]);

  // Subtle straw/sawdust speckles around agricultural yards
  for (let i = 0; i < 650; i++) {
    const pick = i % 3;
    const cx = pick === 0 ? 44 + (rng() - 0.5) * 20 : pick === 1 ? 40 + (rng() - 0.5) * 14 : 11 + (rng() - 0.5) * 14;
    const cz = pick === 0 ? 28 + (rng() - 0.5) * 16 : pick === 1 ? -19 + (rng() - 0.5) * 12 : -40 + (rng() - 0.5) * 12;
    cCtx.save();
    cCtx.translate(toPx(cx), toPx(cz));
    cCtx.rotate(rng() * Math.PI);
    cCtx.fillStyle = pick === 1 ? 'rgba(154, 118, 72, 0.36)' : 'rgba(168, 136, 68, 0.36)';
    cCtx.fillRect(-4, -1.2, 8 + rng() * 6, 2.2);
    cCtx.restore();
  }

  // 3. Organic Curved Road Network with Soft Shoulders & Cart Ruts
  const drawRoadStroke = (
    ctx: CanvasRenderingContext2D,
    pts: Array<[number, number]>,
    widthWorld: number,
    color: string,
    pxFn: (v: number) => number,
    texSize: number,
    dashed?: number[]
  ) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = (widthWorld / 220) * texSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dashed) ctx.setLineDash(dashed);
    traceSmoothCurve(ctx, pts, pxFn);
    ctx.stroke();
    ctx.restore();
  };

  // Main avenues + organic curved district lanes connecting every landmark & cottage
  const mainPaths: Array<{ pts: Array<[number, number]>; width: number }> = [
    // North-South Grand Road (grand village entrance from South -> Plaza -> North Forest)
    { pts: [[0, 82], [-1.2, 58], [0, 38], [0, 18], [0, 0], [0, -18], [-2.2, -38], [0.5, -58], [2.4, -76]], width: 6.8 },
    // East-West Avenue (West Countryside -> Tavern -> Plaza -> Herbalist)
    { pts: [[-72, 19], [-48, 14], [-30, 5], [-18, 0], [0, 0], [18, 0], [32, -2]], width: 6.2 },
    // Residential SW lane (Bakery Cottage & Alderman Manor)
    { pts: [[-2, 17], [-14, 17.5], [-26, 20.5], [-36, 22.5]], width: 5.0 },
    // Residential SE lane (Gazebo & Weaver House)
    { pts: [[1, 17.5], [10, 18], [21, 15]], width: 4.8 },
    // Industrial NE avenue (North gate -> Blacksmith -> Sawmill)
    { pts: [[0, -18], [13, -21], [27, -22], [39, -21]], width: 5.6 },
    // Windmill ridge farm lane
    { pts: [[3, -25], [8, -32], [11, -39]], width: 4.4 },
    // Bell Tower walkway
    { pts: [[-1.5, -18], [-7.5, -24], [-11, -27]], width: 4.2 },
    // Stable & Farmland wagon lane
    { pts: [[21, 15], [31, 21.5], [40, 26], [46, 28]], width: 5.0 },
  ];

  // Outer mossy-brown earth blend (irregular feathered shoulders)
  mainPaths.forEach(({ pts, width }) => {
    drawRoadStroke(cCtx, pts, width + 1.8, 'rgba(66, 56, 36, 0.56)', toPx, size);
    drawRoadStroke(cCtx, pts, width + 0.4, '#574331', toPx, size);
    drawRoadStroke(cCtx, pts, width - 1.0, '#6e5742', toPx, size);
    drawRoadStroke(cCtx, pts, width - 2.3, 'rgba(132, 108, 82, 0.44)', toPx, size);
    drawRoadStroke(rCtx, pts, width + 0.2, 'rgba(196, 196, 196, 0.85)', toPx, size);
    drawRoadStroke(bCtx, pts, width + 0.2, 'rgba(98, 98, 98, 0.65)', toBPx, bumpSize);

    // Subtle dirt-edge mottling & cart wheel ruts along curved paths
    const samples = sampleSmoothCurve(pts, Math.max(18, Math.round(pts.length * 10)));
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const nx = -s.tz;
      const nz = s.tx;
      const halfW = width * 0.48;
      // Irregular shoulder pebbles/earth blotches
      for (const side of [-1, 1]) {
        const j = (rng() - 0.5) * 0.9;
        const wx = s.x + nx * (side * (halfW + j));
        const wz = s.z + nz * (side * (halfW + j));
        const rr = 6 + rng() * 11;
        cCtx.fillStyle = rng() < 0.5 ? 'rgba(68, 56, 38, 0.36)' : 'rgba(54, 68, 36, 0.34)';
        cCtx.beginPath();
        cCtx.arc(toPx(wx), toPx(wz), rr, 0, Math.PI * 2);
        cCtx.fill();
      }
      // Subtle wheel rut pair on rural spurs & outer main road
      if (Math.hypot(s.x, s.z) > 15 && i < samples.length - 1) {
        const next = samples[i + 1];
        for (const offset of [-0.95, 0.95]) {
          cCtx.strokeStyle = 'rgba(58, 42, 28, 0.24)';
          cCtx.lineWidth = 3.2;
          cCtx.beginPath();
          cCtx.moveTo(toPx(s.x + nx * offset), toPx(s.z + nz * offset));
          cCtx.lineTo(toPx(next.x - next.tz * offset), toPx(next.z + next.tx * offset));
          cCtx.stroke();

          bCtx.strokeStyle = 'rgba(72, 72, 72, 0.26)';
          bCtx.lineWidth = 2.0;
          bCtx.beginPath();
          bCtx.moveTo(toBPx(s.x + nx * offset), toBPx(s.z + nz * offset));
          bCtx.lineTo(toBPx(next.x - next.tz * offset), toBPx(next.z + next.tx * offset));
          bCtx.stroke();
        }
      }
    }
  });

  // 4. Cobblestone Base Beds on Main Village Avenues & South Entrance
  const cobblePaths: Array<{ pts: Array<[number, number]>; width: number }> = [
    { pts: [[0, 36], [0, 18], [0, 0], [0, -18], [-1, -29]], width: 4.1 },
    { pts: [[-23, 0], [0, 0], [25, 0]], width: 3.9 },
  ];
  cobblePaths.forEach(({ pts, width }) => {
    drawRoadStroke(cCtx, pts, width + 0.55, '#46413b', toPx, size);
    drawRoadStroke(cCtx, pts, width, '#5a544d', toPx, size);
    drawRoadStroke(rCtx, pts, width, '#9a9a9a', toPx, size);
    drawRoadStroke(bCtx, pts, width, '#686868', toBPx, bumpSize);
  });

  // 5. Central Cobblestone Square Plaza around (0, 0) with Soft Stone Apron
  const sqX = toPx(0);
  const sqY = toPx(0);
  const sqRad = (14.2 / 220) * size;

  // Feathered mossy mortar transition ring outside curbs
  const apronGrad = cCtx.createRadialGradient(sqX, sqY, sqRad - 4, sqX, sqY, sqRad + 22);
  apronGrad.addColorStop(0, '#4a453f');
  apronGrad.addColorStop(0.5, 'rgba(72, 62, 48, 0.72)');
  apronGrad.addColorStop(1, 'rgba(58, 74, 42, 0)');
  cCtx.fillStyle = apronGrad;
  cCtx.beginPath();
  cCtx.arc(sqX, sqY, sqRad + 22, 0, Math.PI * 2);
  cCtx.fill();

  cCtx.fillStyle = '#554f48';
  cCtx.beginPath();
  cCtx.arc(sqX, sqY, sqRad + 2, 0, Math.PI * 2);
  cCtx.fill();

  rCtx.fillStyle = '#929292';
  rCtx.beginPath();
  rCtx.arc(sqX, sqY, sqRad, 0, Math.PI * 2);
  rCtx.fill();

  bCtx.fillStyle = '#565656';
  bCtx.beginPath();
  bCtx.arc(toBPx(0), toBPx(0), (14.2 / 220) * bumpSize, 0, Math.PI * 2);
  bCtx.fill();

  // Concentric multi-tone cobblestone rings on the Village Plaza (deterministic, varied stone hues)
  for (let ring = 20; ring < sqRad - 4; ring += 11.5) {
    const circumference = Math.PI * 2 * ring;
    const count = Math.floor(circumference / 13.5);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (ring % 2) * 0.14 + (rng() - 0.5) * 0.03;
      const rr = ring + (rng() - 0.5) * 1.4;
      const sx = sqX + Math.cos(a) * rr;
      const sy = sqY + Math.sin(a) * rr;
      const warmShift = rng() < 0.28 ? 8 : rng() < 0.5 ? -5 : 0;
      const tone = 96 + Math.floor(rng() * 34);
      const sw = 4.6 + rng() * 1.5;
      const sh = 3.4 + rng() * 1.0;
      cCtx.fillStyle = `rgb(${tone + warmShift}, ${tone - 4 + Math.floor(warmShift * 0.4)}, ${tone - 11})`;
      cCtx.beginPath();
      cCtx.ellipse(sx, sy, sw, sh, a, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.strokeStyle = '#38332e';
      cCtx.lineWidth = 1.0;
      cCtx.stroke();

      // Subtle stone crown in bump texture
      const bVal = 152 + Math.floor(rng() * 52);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.beginPath();
      bCtx.ellipse(sx * bumpScale, sy * bumpScale, sw * bumpScale, sh * bumpScale, a, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Flagstone radial compass accents leading cleanly from well toward N/S/E/W gates
  for (let d = 0; d < 4; d++) {
    const angle = (d * Math.PI) / 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    for (let step = 3.0; step <= 13.4; step += 1.15) {
      const fx = toPx(dx * step);
      const fz = toPx(dz * step);
      const tone = 114 + Math.floor(rng() * 22);
      cCtx.fillStyle = `rgb(${tone + 4}, ${tone - 2}, ${tone - 10})`;
      cCtx.beginPath();
      cCtx.ellipse(fx, fz, 5.8, 4.1, angle, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.strokeStyle = '#3c3731';
      cCtx.lineWidth = 1.0;
      cCtx.stroke();
    }
  }

  // Ordered yet irregular fitted cobblestones along N-S, E-W avenues, and Tavern/Blacksmith thresholds
  const layFittedCobbles = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    halfWidth: number,
    spacing: number,
    density = 1.0
  ) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const nx = -dz;
    const nz = dx;
    const rows = Math.floor(len / spacing);
    for (let r = 0; r <= rows; r++) {
      const dist = r * spacing;
      const fadeEnd = Math.min(1, (len - dist) / 3.5);
      const acrossCount = Math.floor((halfWidth * 2) / 0.85);
      const stagger = (r % 2) * 0.42;
      for (let c = 0; c <= acrossCount; c++) {
        if (rng() > density * (0.45 + 0.55 * fadeEnd)) continue;
        const lat = -halfWidth + c * 0.85 + stagger + (rng() - 0.5) * 0.25;
        if (Math.abs(lat) > halfWidth) continue;
        const wx = x0 + dx * dist + nx * lat + (rng() - 0.5) * 0.16;
        const wz = z0 + dz * dist + nz * lat + (rng() - 0.5) * 0.16;
        const px = toPx(wx);
        const py = toPx(wz);
        const warm = rng() < 0.3 ? 8 : -2;
        const tone = 92 + Math.floor(rng() * 34);
        const rx = 3.8 + rng() * 1.4;
        const ry = 2.8 + rng() * 1.0;
        const rot = Math.atan2(dz, dx) + (rng() - 0.5) * 0.35;
        cCtx.fillStyle = `rgb(${tone + warm}, ${tone - 5}, ${tone - 12})`;
        cCtx.beginPath();
        cCtx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.strokeStyle = 'rgba(46, 40, 34, 0.72)';
        cCtx.lineWidth = 0.8;
        cCtx.stroke();

        const bVal = 150 + Math.floor(rng() * 50);
        bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
        bCtx.beginPath();
        bCtx.ellipse(px * bumpScale, py * bumpScale, rx * bumpScale, ry * bumpScale, rot, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  };

  layFittedCobbles(0, 14.2, 0, 35.5, 1.85, 0.82, 0.94); // Grand South Entrance
  layFittedCobbles(0, -14.2, 0, -29.0, 1.75, 0.84, 0.90); // North Avenue
  layFittedCobbles(-23.0, 0, -14.2, 0, 1.7, 0.85, 0.90); // West Tavern Avenue
  layFittedCobbles(14.2, 0, 25.0, 0, 1.7, 0.85, 0.90); // East Avenue
  // Occasional stepping stones leading onto Tavern courtyard & Blacksmith yard
  layFittedCobbles(-14.0, -5.0, -16.5, -10.5, 1.1, 1.15, 0.62);
  layFittedCobbles(18.0, -20.0, 14.5, -24.5, 1.1, 1.25, 0.56);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.anisotropy = maxAniso;

  return { map, roughness, bump };
}

function createPlasterTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#dfd0b8';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 2 + Math.random() * 8;
    const v = 198 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgba(${v}, ${v - 14}, ${v - 34}, 0.25)`;
    ctx.fillRect(x, y, s, s);
  }

  // Subtle base weathering gradient
  const grad = ctx.createLinearGradient(0, 320, 0, 512);
  grad.addColorStop(0, 'rgba(90, 72, 54, 0)');
  grad.addColorStop(1, 'rgba(90, 72, 54, 0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 320, 512, 192);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createStoneTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const [cCanvas, cCtx] = makeCanvas(512, 512);
  const [bCanvas, bCtx] = makeCanvas(512, 512);

  cCtx.fillStyle = '#403d3a';
  cCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 6;
    const colW = 512 / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + 3;
      const y = r * rowH + 3;
      const w = colW - 6;
      const h = rowH - 6;
      const shade = 92 + ((r * 13 + c * 29) % 36);
      cCtx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 10})`;
      cCtx.fillRect(x, y, w, h);

      bCtx.fillStyle = `rgb(${155 + ((r + c) % 4) * 20}, ${155 + ((r + c) % 4) * 20}, ${155 + ((r + c) % 4) * 20})`;
      bCtx.fillRect(x, y, w, h);
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAniso;

  return { map, bump };
}

function createWoodTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const [cCanvas, cCtx] = makeCanvas(512, 512);
  const [bCanvas, bCtx] = makeCanvas(512, 512);

  cCtx.fillStyle = '#4e3321';
  cCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6; i++) {
    const y = i * (512 / 6);
    cCtx.fillStyle = `rgb(${70 + (i % 3) * 8}, ${44 + (i % 2) * 6}, ${28 + (i % 3) * 4})`;
    cCtx.fillRect(0, y + 2, 512, 512 / 6 - 4);

    // Grain streaks
    for (let g = 0; g < 18; g++) {
      const gy = y + 4 + Math.random() * (512 / 6 - 8);
      cCtx.fillStyle = 'rgba(30, 18, 10, 0.35)';
      cCtx.fillRect(0, gy, 512, 1.5);
      bCtx.fillStyle = 'rgba(195, 195, 195, 0.35)';
      bCtx.fillRect(0, gy, 512, 1.5);
    }

    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y, 512, 3);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAniso;

  return { map, bump };
}

function createRoofTextures(maxAniso: number): {
  redMap: THREE.CanvasTexture;
  slateMap: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const drawTiles = (
    ctx: CanvasRenderingContext2D,
    baseR: number,
    baseG: number,
    baseB: number,
    isBump: boolean
  ) => {
    ctx.fillStyle = isBump ? '#383838' : `rgb(${baseR - 25}, ${baseG - 18}, ${baseB - 16})`;
    ctx.fillRect(0, 0, 512, 512);

    const rows = 10;
    const cols = 10;
    const tileW = 512 / cols;
    const tileH = 512 / rows;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (tileW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * tileW + offset;
        const y = r * tileH;
        const jitter = ((r * 7 + c * 13) % 24) - 12;
        if (isBump) {
          const g = ctx.createLinearGradient(x, y, x, y + tileH);
          g.addColorStop(0, '#686868');
          g.addColorStop(1, '#ececec');
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = `rgb(${baseR + jitter}, ${baseG + Math.floor(jitter * 0.6)}, ${baseB + Math.floor(jitter * 0.5)})`;
        }
        ctx.beginPath();
        ctx.roundRect(x + 2, y + 2, tileW - 4, tileH - 3, [2, 2, 10, 10]);
        ctx.fill();
      }
    }
  };

  const [rC, rCtx] = makeCanvas(512, 512);
  const [sC, sCtx] = makeCanvas(512, 512);
  const [bC, bCtx] = makeCanvas(512, 512);

  drawTiles(rCtx, 132, 58, 42, false);
  drawTiles(sCtx, 64, 74, 92, false);
  drawTiles(bCtx, 0, 0, 0, true);

  const redMap = new THREE.CanvasTexture(rC);
  redMap.colorSpace = THREE.SRGBColorSpace;
  redMap.wrapS = THREE.RepeatWrapping;
  redMap.wrapT = THREE.RepeatWrapping;
  redMap.repeat.set(2, 2);
  redMap.anisotropy = maxAniso;

  const slateMap = new THREE.CanvasTexture(sC);
  slateMap.colorSpace = THREE.SRGBColorSpace;
  slateMap.wrapS = THREE.RepeatWrapping;
  slateMap.wrapT = THREE.RepeatWrapping;
  slateMap.repeat.set(2, 2);
  slateMap.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bC);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 2);
  bump.anisotropy = maxAniso;

  return { redMap, slateMap, bump };
}

export function createVillageTextures(maxAniso: number): VillageTextureSet {
  const skyMap = createSkyTexture();
  const ground = createGroundTextures(maxAniso);
  const plasterMap = createPlasterTexture(maxAniso);
  const stone = createStoneTextures(maxAniso);
  const wood = createWoodTextures(maxAniso);
  const roof = createRoofTextures(maxAniso);

  return {
    skyMap,
    groundMap: ground.map,
    groundRoughness: ground.roughness,
    groundBump: ground.bump,
    plasterMap,
    stoneMap: stone.map,
    stoneBump: stone.bump,
    woodMap: wood.map,
    woodBump: wood.bump,
    roofRedMap: roof.redMap,
    roofSlateMap: roof.slateMap,
    roofBump: roof.bump,
    dispose: () => {
      skyMap.dispose();
      ground.map.dispose();
      ground.roughness.dispose();
      ground.bump.dispose();
      plasterMap.dispose();
      stone.map.dispose();
      stone.bump.dispose();
      wood.map.dispose();
      wood.bump.dispose();
      roof.redMap.dispose();
      roof.slateMap.dispose();
      roof.bump.dispose();
    },
  };
}
