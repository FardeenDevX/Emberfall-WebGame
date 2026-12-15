import * as THREE from 'three';

export interface VillageTextureSet {
  skyMap: THREE.CanvasTexture;
  groundMap: THREE.CanvasTexture;
  groundRoughness: THREE.CanvasTexture;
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

function createGroundTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 2048;
  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  // Natural mossy meadow & autumn grass base
  cCtx.fillStyle = '#384629';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dedede';
  rCtx.fillRect(0, 0, size, size);

  // Organic grass patches & soil variation
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 4 + Math.random() * 14;
    const pick = Math.random();
    if (pick < 0.45) {
      cCtx.fillStyle = 'rgba(66, 86, 44, 0.32)';
    } else if (pick < 0.8) {
      cCtx.fillStyle = 'rgba(46, 58, 32, 0.32)';
    } else {
      cCtx.fillStyle = 'rgba(98, 86, 46, 0.24)'; // golden dry grass patch
    }
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();
  }

  const toPx = (v: number) => ((v + 65) / 130) * size;

  // Forest floor humus blend (z < -16)
  const forestGrad = cCtx.createLinearGradient(0, 0, 0, toPx(-12));
  forestGrad.addColorStop(0, 'rgba(30, 34, 20, 0.94)');
  forestGrad.addColorStop(0.7, 'rgba(36, 42, 24, 0.65)');
  forestGrad.addColorStop(1, 'rgba(56, 70, 41, 0)');
  cCtx.fillStyle = forestGrad;
  cCtx.fillRect(0, 0, size, toPx(-12));

  // Curved organic dirt road shoulders
  const drawRoadPath = (
    ctx: CanvasRenderingContext2D,
    pts: Array<[number, number]>,
    widthWorld: number,
    color: string
  ) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = (widthWorld / 130) * size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([wx, wz], idx) => {
      if (idx === 0) ctx.moveTo(toPx(wx), toPx(wz));
      else ctx.lineTo(toPx(wx), toPx(wz));
    });
    ctx.stroke();
    ctx.restore();
  };

  // Main N-S and E-W dirt shoulders + cottage driveways
  const mainPaths: Array<Array<[number, number]>> = [
    [[0, 38], [0.4, 20], [0, 2], [-0.5, -14], [0.6, -34]],
    [[-30, 2], [-14, 1.5], [0, 2], [14, 2.4], [30, 2]],
    [[-13, -7], [-13, 2]],
    [[13, -7], [13, 2]],
    [[-13, 12], [-6, 8]],
    [[13, 12], [6, 8]],
  ];

  mainPaths.forEach((pts) => {
    drawRoadPath(cCtx, pts, 5.8, '#5a4533');
    drawRoadPath(cCtx, pts, 4.7, '#6b5541');
    drawRoadPath(rCtx, pts, 5.0, '#c8c8c8');
  });

  // Cobblestone inlays along main avenues
  const cobblePaths: Array<Array<[number, number]>> = [
    [[0, 33], [0.3, 18], [0, 2], [-0.4, -14], [0.2, -23]],
    [[-24, 2], [0, 2], [24, 2]],
  ];
  cobblePaths.forEach((pts) => {
    drawRoadPath(cCtx, pts, 3.6, '#56514b');
    drawRoadPath(rCtx, pts, 3.6, '#9c9c9c');
  });

  // Central Cobblestone Square Plaza around (0, 2)
  const sqX = toPx(0);
  const sqY = toPx(2);
  const sqRad = (10.6 / 130) * size;

  cCtx.fillStyle = '#4e4943';
  cCtx.beginPath();
  cCtx.arc(sqX, sqY, sqRad + 8, 0, Math.PI * 2);
  cCtx.fill();

  cCtx.fillStyle = '#6d665e';
  cCtx.beginPath();
  cCtx.arc(sqX, sqY, sqRad, 0, Math.PI * 2);
  cCtx.fill();

  rCtx.fillStyle = '#909090';
  rCtx.beginPath();
  rCtx.arc(sqX, sqY, sqRad, 0, Math.PI * 2);
  rCtx.fill();

  // Concentric cobble stone blocks on the Village Square
  for (let ring = 26; ring < sqRad - 6; ring += 13) {
    const circumference = Math.PI * 2 * ring;
    const count = Math.floor(circumference / 15);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (ring % 2) * 0.1;
      const sx = sqX + Math.cos(a) * ring;
      const sy = sqY + Math.sin(a) * ring;
      const tone = 96 + ((i * 19 + ring) % 34);
      cCtx.fillStyle = `rgb(${tone}, ${tone - 5}, ${tone - 11})`;
      cCtx.beginPath();
      cCtx.ellipse(sx, sy, 5.5, 4.2, a, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.strokeStyle = '#3c3732';
      cCtx.lineWidth = 1.2;
      cCtx.stroke();
    }
  }

  // Individual flagstones along N-S and E-W avenues
  const scatterCobbles = (x0: number, z0: number, x1: number, z1: number, steps: number) => {
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const wx = x0 + (x1 - x0) * t;
      const wz = z0 + (z1 - z0) * t;
      for (let k = -2; k <= 2; k++) {
        const jx = toPx(wx + (Math.random() - 0.5) * 2.6);
        const jz = toPx(wz + (Math.random() - 0.5) * 2.6);
        const tone = 92 + Math.floor(Math.random() * 36);
        cCtx.fillStyle = `rgb(${tone}, ${tone - 6}, ${tone - 12})`;
        cCtx.beginPath();
        cCtx.ellipse(jx, jz, 5.2, 4.0, Math.random() * Math.PI, 0, Math.PI * 2);
        cCtx.fill();
      }
    }
  };
  scatterCobbles(0, 12, 0, 32, 32);
  scatterCobbles(0, -8, 0, -22, 24);
  scatterCobbles(-23, 2, -10, 2, 24);
  scatterCobbles(10, 2, 23, 2, 24);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.anisotropy = maxAniso;

  return { map, roughness };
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
