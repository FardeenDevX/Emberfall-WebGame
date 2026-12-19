import * as THREE from 'three';

export interface PlayableWizardRig {
  root: THREE.Group;
  upperBodyPivot: THREE.Group;
  fpViewmodelRoot?: THREE.Group;
  replaceThirdPersonVisual?: (visual: THREE.Object3D) => void;
  getStaffTipWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  setFirstPersonMode?: (enabled: boolean) => void;
  setFirstPersonViewport?: (width: number, height: number, fovDeg: number) => void;
  setMovementState: (speedRatio: number, isAirborne: boolean) => void;
  setUpperBodyAimYawOffset: (yawOffset: number, pitch: number) => void;
  setSpellState?: (charging: boolean, chargeRatio: number, runeDrawing: boolean) => void;
  setLightningState?: (charging: boolean, chargeRatio: number) => void;
  setDashState?: (
    active: boolean,
    progress: number,
    localForward: number,
    localRight: number
  ) => void;
  setMotionDetails?: (verticalVelocity: number, justLanded: boolean, turnRate: number) => void;
  triggerHitReaction?: (strength: number) => void;
  triggerCastRecoil?: (kind: 'fireball' | 'lightning' | 'rune') => void;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
}

export interface PlayableWizardOptions {
  externalAnimation?: boolean;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function createRobeFabricTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#274ca8');
  grad.addColorStop(0.45, '#1d3984');
  grad.addColorStop(0.82, '#14285f');
  grad.addColorStop(1, '#0f1e49');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven linen/velvet warp & weft threads + drape fold shading
  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(4,8,24,0.075)';
    ctx.fillRect(x, 0, 2, 256);
  }
  for (let y = 0; y < 256; y += 5) {
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(0, y, 256, 1);
  }

  // Soft vertical cloth pleat shading
  for (let x = 0; x < 256; x += 32) {
    const fold = ctx.createLinearGradient(x, 0, x + 32, 0);
    fold.addColorStop(0, 'rgba(0,0,0,0.14)');
    fold.addColorStop(0.45, 'rgba(255,255,255,0.04)');
    fold.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = fold;
    ctx.fillRect(x, 0, 32, 256);
  }

  // Ornate gold embroidered hem band & arcane diamond trim near bottom
  ctx.fillStyle = '#c97b14';
  ctx.fillRect(0, 228, 256, 12);
  ctx.fillStyle = '#f6c343';
  ctx.fillRect(0, 231, 256, 4);
  for (let x = 8; x < 256; x += 24) {
    ctx.fillRect(x, 219, 8, 5);
    ctx.fillRect(x + 2, 215, 4, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createCloakFabricTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#1c2b59');
  grad.addColorStop(0.6, '#152147');
  grad.addColorStop(1, '#101937');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, 0, 2, 256);
  }

  ctx.fillStyle = '#b97719';
  ctx.fillRect(0, 240, 256, 8);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 242, 256, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createLeatherTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#5a331d');
  grad.addColorStop(0.5, '#4b2917');
  grad.addColorStop(1, '#3b2011');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle stitched grain lines
  for (let y = 6; y < 128; y += 16) {
    ctx.fillStyle = 'rgba(255,215,170,0.08)';
    ctx.fillRect(0, y, 128, 1);
    ctx.fillStyle = 'rgba(15,6,2,0.18)';
    ctx.fillRect(0, y + 2, 128, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds a draped, curved, multi-fold cape mesh with subtle vertical flutes
 * and tapered flare instead of a flat slab.
 */
function createDrapedCapeGeometry(): THREE.BufferGeometry {
  const cols = 10;
  const rows = 10;
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = top shoulder, 1 = bottom hem
    const halfWidth = THREE.MathUtils.lerp(0.21, 0.37, Math.pow(v, 0.82));
    const y = -v * 0.82;
    const baseZ = -Math.sin(v * Math.PI * 0.52) * 0.14 - v * 0.04;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols; // 0 .. 1 left to right
      const s = u * 2 - 1; // -1 .. +1
      // Wrap gently around back shoulders at top, flare outward toward bottom
      const wrapArc = s * Math.PI * THREE.MathUtils.lerp(0.36, 0.24, v);
      const x = Math.sin(wrapArc) * (halfWidth / Math.sin(Math.PI * 0.36));
      const shoulderWrapZ = (1 - Math.cos(wrapArc)) * THREE.MathUtils.lerp(0.14, 0.06, v);
      // Fabric pleats/flutes deepening toward the hem
      const pleatWave = Math.sin(s * Math.PI * 2.5) * 0.022 * (0.25 + v * 0.85);
      const z = baseZ + shoulderWrapZ + pleatWave;

      positions.push(x, y, z);
      uvs.push(u, 1 - v);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a smooth curved wizard hat crown & sweeping pointed tip along an S-curve
 * using tapered radial rings so there are no blocky segmented seams.
 */
function createCurvedHatCrownGeometry(): THREE.BufferGeometry {
  const rings = 16;
  const radialSegs = 18;
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= rings; i++) {
    const t = i / rings; // 0 = hatband base, 1 = curved spire tip
    const radius = THREE.MathUtils.lerp(0.178, 0.008, Math.pow(t, 0.88));
    // Gentle forward/back S-curve ending in a swept-back heroic wizard point
    const spineY = t * 0.52 - Math.pow(Math.max(0, t - 0.58), 2) * 0.24;
    const spineZ = -Math.pow(t, 1.85) * 0.23;
    const spineX = Math.sin(t * Math.PI * 0.85) * 0.028;

    // Slight forward tilt of cross-sections as spire bends backward
    const bendPitch = -t * 0.62;
    const cosP = Math.cos(bendPitch);
    const sinP = Math.sin(bendPitch);

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      // Subtle cloth crease pinch mid-crown
      const crease = 1 + Math.sin(theta * 3 + t * 2.0) * 0.03 * (1 - t);
      const lx = Math.cos(theta) * radius * crease;
      const lz = Math.sin(theta) * radius * crease;

      const rx = lx;
      const ry = -lz * sinP;
      const rz = lz * cosP;

      positions.push(spineX + rx, spineY + ry, spineZ + rz);
      uvs.push(u, 1 - t * 0.72);
    }
  }

  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an undulating stylized wizard hat brim with organic wave curves.
 */
function createWavyHatBrimGeometry(): THREE.BufferGeometry {
  // Thickened 3D wavy hat brim with rounded outer edge (top surface -> rolled rim -> underside)
  const radialSegs = 28;
  const profile: Array<[number, number]> = [
    [0.165, 0.011],
    [0.24, 0.008],
    [0.32, 0.0],
    [0.362, -0.008],
    [0.368, -0.015],
    [0.358, -0.022],
    [0.29, -0.012],
    [0.165, -0.005],
  ];
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringCount = profile.length;

  for (let i = 0; i <= radialSegs; i++) {
    const u = i / radialSegs;
    const ang = u * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    for (let j = 0; j < ringCount; j++) {
      const [r, baseY] = profile[j];
      const t = THREE.MathUtils.clamp((r - 0.165) / (0.368 - 0.165), 0, 1);
      const wave =
        Math.cos(ang * 2) * -0.016 * t +
        Math.sin(ang) * 0.015 * t +
        Math.cos(ang * 3 + 0.5) * 0.005 * t * t;

      const x = cosA * r * 0.98;
      const z = sinA * r * 1.05;
      const y = baseY + wave;

      positions.push(x, y, z);
      uvs.push(u, j / (ringCount - 1));
    }
  }

  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < ringCount - 1; j++) {
      const a = i * ringCount + j;
      const b = (i + 1) * ringCount + j;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to create a sculpted tapered gnarled wood staff shaft.
 */
function createGnarledStaffGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.64, 0),
    new THREE.Vector3(-0.006, -0.28, 0.004),
    new THREE.Vector3(0.004, 0.05, 0),
    new THREE.Vector3(-0.008, 0.52, -0.005),
    new THREE.Vector3(0.01, 0.88, 0.012),
    new THREE.Vector3(0, 1.04, 0.004),
  ]);
  return new THREE.TubeGeometry(curve, 18, 0.026, 8, false);
}

/**
 * Creates a structured stylized human hand with palm, thumb, and 4 finger digits.
 */
function createArticulatedHand(
  side: -1 | 1,
  isGrippingStaff: boolean,
  skinMat: THREE.Material,
  gloveMat: THREE.Material,
  goldTrimMat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T
): THREE.Group {
  const hand = new THREE.Group();

  // Fingerless leather-wrapped palm + wrist guard
  const palm = new THREE.Mesh(track(new THREE.BoxGeometry(0.062, 0.068, 0.028)), skinMat);
  palm.position.set(0, -0.036, 0);
  hand.add(palm);

  const wristWrap = new THREE.Mesh(track(new THREE.BoxGeometry(0.066, 0.036, 0.033)), gloveMat);
  wristWrap.position.set(0, -0.022, 0);
  hand.add(wristWrap);

  const knuckleTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.064, 0.009, 0.034)), goldTrimMat);
  knuckleTrim.position.set(0, -0.04, 0);
  hand.add(knuckleTrim);

  // Thumb (inner side toward body)
  const thumbBase = new THREE.Group();
  thumbBase.position.set(-side * 0.032, -0.028, 0.012);
  thumbBase.rotation.z = side * (isGrippingStaff ? 0.55 : 0.42);
  thumbBase.rotation.x = isGrippingStaff ? -0.65 : -0.32;
  const thumbProx = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.0095, 0.022, 3, 6)),
    skinMat
  );
  thumbProx.position.y = -0.014;
  thumbBase.add(thumbProx);
  hand.add(thumbBase);

  // 4 Fingers (index -> pinky)
  const fingerGeo = track(new THREE.CapsuleGeometry(0.0078, 0.026, 3, 6));
  const tipGeo = track(new THREE.CapsuleGeometry(0.007, 0.018, 3, 6));
  const fingerXOffsets = [-side * 0.021, -side * 0.007, side * 0.007, side * 0.021];
  const fingerScales = [0.96, 1.04, 0.98, 0.84];

  fingerXOffsets.forEach((fx, idx) => {
    const fRoot = new THREE.Group();
    fRoot.position.set(fx, -0.066, 0.003);
    fRoot.scale.setScalar(fingerScales[idx]);
    // Curl strongly around staff grip on right hand; graceful natural curl on left hand
    fRoot.rotation.x = isGrippingStaff ? -1.05 : -0.28 - idx * 0.06;

    const prox = new THREE.Mesh(fingerGeo, skinMat);
    prox.position.y = -0.016;

    const dist = new THREE.Mesh(tipGeo, skinMat);
    dist.position.set(0, -0.036, 0.008);
    dist.rotation.x = isGrippingStaff ? -1.0 : -0.35;

    fRoot.add(prox, dist);
    hand.add(fRoot);
  });

  return hand;
}

export function createPlayableWizard(
  isSoftwareGl: boolean,
  options: PlayableWizardOptions = {}
): PlayableWizardRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const thirdPersonVisualRoot = new THREE.Group();
  root.add(thirdPersonVisualRoot);

  // Ground contact shadow
  const shadowTex = track(createContactShadowTexture());
  const shadowGeo = track(new THREE.PlaneGeometry(1.5, 1.5));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.74,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // Stylized PBR Materials with clear material separation (>= 0.25 roughness delta)
  const robeTex = track(createRobeFabricTexture());
  const cloakTex = track(createCloakFabricTexture());
  const leatherTex = track(createLeatherTexture());

  const robeMat = track(
    new THREE.MeshStandardMaterial({
      map: robeTex,
      roughness: 0.84,
      metalness: 0.05,
    })
  );
  const innerRobeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x16203c,
      roughness: 0.86,
      metalness: 0.04,
    })
  );
  const cloakMat = track(
    new THREE.MeshStandardMaterial({
      map: cloakTex,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const linenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd6cfc2,
      roughness: 0.86,
      metalness: 0.02,
    })
  );
  const goldTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe69f28,
      roughness: 0.24,
      metalness: 0.88,
    })
  );
  const leatherMat = track(
    new THREE.MeshStandardMaterial({
      map: leatherTex,
      roughness: 0.56,
      metalness: 0.08,
    })
  );
  const bootMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d1b12,
      roughness: 0.45,
      metalness: 0.14,
    })
  );
  const bootSoleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x18100c,
      roughness: 0.72,
      metalness: 0.06,
    })
  );
  const skinMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdfb193,
      roughness: 0.62,
      metalness: 0.02,
    })
  );
  const skinShadowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc59275,
      roughness: 0.66,
      metalness: 0.02,
    })
  );
  const beardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe5ecf6,
      roughness: 0.76,
      metalness: 0.04,
    })
  );
  const scleraMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.26,
      metalness: 0.02,
    })
  );
  const eyeIrisMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.1,
    })
  );
  const pupilMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      roughness: 0.15,
      metalness: 0.05,
    })
  );
  const potionMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.55,
      roughness: 0.15,
      metalness: 0.18,
    })
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x52311c,
      roughness: 0.68,
      metalness: 0.06,
    })
  );
  const crystalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.3,
      roughness: 0.12,
      metalness: 0.26,
    })
  );

  // Locomotion root (slight stride bob & landing compression; y=0 at idle so boots rest flush)
  const bodyPivot = new THREE.Group();
  thirdPersonVisualRoot.add(bodyPivot);

  // Pelvis / inner tunic core so thighs join cleanly into hips
  const pelvisGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, -0.06),
        new THREE.Vector2(0.175, -0.02),
        new THREE.Vector2(0.205, 0.08),
        new THREE.Vector2(0.19, 0.16),
      ],
      14
    )
  );
  const pelvis = new THREE.Mesh(pelvisGeo, innerRobeMat);
  pelvis.position.y = 0.82;
  pelvis.scale.set(1.08, 1, 0.84);
  bodyPivot.add(pelvis);

  // Articulated Lower Body: Hip -> Thigh -> Knee -> Boot Shaft -> Ankle -> Sculpted Leather Boot
  const thighGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.062, -0.42),
        new THREE.Vector2(0.072, -0.22),
        new THREE.Vector2(0.092, -0.03),
        new THREE.Vector2(0.086, 0.03),
      ],
      10
    )
  );
  const kneeCapGeo = track(new THREE.SphereGeometry(0.066, 8, 8));
  const bootShaftGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.054, -0.37),
        new THREE.Vector2(0.061, -0.26),
        new THREE.Vector2(0.076, -0.09),
        new THREE.Vector2(0.084, -0.03),
        new THREE.Vector2(0.068, -0.01),
      ],
      12
    )
  );
  const bootCuffGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.082, -0.085),
        new THREE.Vector2(0.096, -0.055),
        new THREE.Vector2(0.088, -0.015),
        new THREE.Vector2(0.074, -0.01),
      ],
      12
    )
  );
  const ankleStrapGeo = track(new THREE.TorusGeometry(0.059, 0.011, 6, 12));
  const bootVampGeo = track(new THREE.CapsuleGeometry(0.054, 0.09, 4, 8));
  bootVampGeo.rotateX(Math.PI / 2);
  const bootToeGeo = track(new THREE.SphereGeometry(0.052, 8, 6));
  const bootSoleGeo = track(new THREE.BoxGeometry(0.118, 0.022, 0.235));
  const bootHeelGeo = track(new THREE.BoxGeometry(0.106, 0.028, 0.075));

  interface ArticulatedLeg {
    hipPivot: THREE.Group;
    kneePivot: THREE.Group;
    anklePivot: THREE.Group;
  }

  const buildLeg = (xPos: number): ArticulatedLeg => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(xPos, 0.86, 0);

    const thigh = new THREE.Mesh(thighGeo, innerRobeMat);
    thigh.castShadow = !isSoftwareGl;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.42, 0);
    hipPivot.add(kneePivot);

    const kneeCap = new THREE.Mesh(kneeCapGeo, innerRobeMat);
    kneePivot.add(kneeCap);

    const bootShaft = new THREE.Mesh(bootShaftGeo, bootMat);
    bootShaft.castShadow = !isSoftwareGl;
    kneePivot.add(bootShaft);

    const bootCuff = new THREE.Mesh(bootCuffGeo, leatherMat);
    kneePivot.add(bootCuff);

    const ankleStrap = new THREE.Mesh(ankleStrapGeo, leatherMat);
    ankleStrap.rotation.x = Math.PI / 2;
    ankleStrap.position.set(0, -0.32, 0);
    kneePivot.add(ankleStrap);

    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.37, 0);
    kneePivot.add(anklePivot);

    // Sculpted boot foot: sole sits flush at y = -0.07 (0.86 - 0.42 - 0.37 - 0.07 = 0.00)
    const vamp = new THREE.Mesh(bootVampGeo, bootMat);
    vamp.position.set(0, -0.025, 0.042);
    vamp.scale.set(1.06, 0.84, 1.0);
    vamp.castShadow = !isSoftwareGl;

    const toeCap = new THREE.Mesh(bootToeGeo, bootMat);
    toeCap.position.set(0, -0.036, 0.115);
    toeCap.scale.set(1.04, 0.68, 1.15);
    toeCap.castShadow = !isSoftwareGl;

    const sole = new THREE.Mesh(bootSoleGeo, bootSoleMat);
    sole.position.set(0, -0.059, 0.052);

    const heel = new THREE.Mesh(bootHeelGeo, bootSoleMat);
    heel.position.set(0, -0.056, -0.028);

    anklePivot.add(vamp, toeCap, sole, heel);
    return { hipPivot, kneePivot, anklePivot };
  };

  const leftLeg = buildLeg(0.118);
  const rightLeg = buildLeg(-0.118);

  // Sculpted open-front split robe coat tails (phi=0 is +Z front, so gap [-0.26PI..+0.26PI] opens cleanly forward!)
  const skirtBackGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.38, 0.24),
        new THREE.Vector2(0.35, 0.42),
        new THREE.Vector2(0.28, 0.68),
        new THREE.Vector2(0.215, 0.93),
      ],
      18,
      Math.PI * 0.26,
      Math.PI * 1.48
    )
  );
  const skirtBack = new THREE.Mesh(skirtBackGeo, robeMat);
  skirtBack.scale.set(1.06, 1, 0.94);
  skirtBack.castShadow = !isSoftwareGl;

  // Inner skirt lining so inside folds read cleanly when coat billows
  const skirtInner = new THREE.Mesh(skirtBackGeo, innerRobeMat);
  skirtInner.scale.set(1.03, 0.995, 0.91);

  // Sculpted vertical robe fold pleats & front split lapels
  const coatTailGroup = new THREE.Group();
  coatTailGroup.position.set(0, 0.92, 0);
  const pleatGeo = track(new THREE.CylinderGeometry(0.03, 0.064, 0.64, 7));
  // Place pleats along sides and back (-Z is phi=PI, sides are PI*0.56 and PI*1.44)
  const pleatAngles = [Math.PI * 0.56, Math.PI * 0.8, Math.PI * 1.0, Math.PI * 1.2, Math.PI * 1.44];
  pleatAngles.forEach((ang) => {
    const pleat = new THREE.Mesh(pleatGeo, cloakMat);
    pleat.position.set(Math.sin(ang) * 0.275, -0.34, Math.cos(ang) * 0.26);
    pleat.rotation.x = -Math.cos(ang) * 0.21;
    pleat.rotation.z = Math.sin(ang) * 0.21;
    coatTailGroup.add(pleat);
  });

  // Left/right front coat trim lapels hugging the exact open +Z front flare edge
  const frontTrimGeo = track(new THREE.BoxGeometry(0.028, 0.67, 0.022));
  const slitAngle = Math.PI * 0.26;
  const slitR = 0.296;
  const flareTilt = 0.235;
  const leftSkirtTrim = new THREE.Mesh(frontTrimGeo, goldTrimMat);
  leftSkirtTrim.position.set(
    Math.sin(slitAngle) * slitR * 1.05,
    -0.335,
    Math.cos(slitAngle) * slitR * 0.93
  );
  leftSkirtTrim.rotation.set(
    -Math.cos(slitAngle) * flareTilt,
    slitAngle,
    Math.sin(slitAngle) * flareTilt
  );
  const rightSkirtTrim = new THREE.Mesh(frontTrimGeo, goldTrimMat);
  rightSkirtTrim.position.set(
    -Math.sin(slitAngle) * slitR * 1.05,
    -0.335,
    Math.cos(slitAngle) * slitR * 0.93
  );
  rightSkirtTrim.rotation.set(
    -Math.cos(slitAngle) * flareTilt,
    -slitAngle,
    -Math.sin(slitAngle) * flareTilt
  );
  coatTailGroup.add(leftSkirtTrim, rightSkirtTrim);

  bodyPivot.add(leftLeg.hipPivot, rightLeg.hipPivot, skirtBack, skirtInner, coatTailGroup);

  // Upper Body Pivot (rotates independently toward crosshair when aiming/casting)
  const upperBodyPivot = new THREE.Group();
  upperBodyPivot.position.y = 0.94;
  bodyPivot.add(upperBodyPivot);

  // Sculpted Athletic Torso (tapered waist -> broad chest/ribcage -> sloped shoulders)
  const torsoGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.188, 0.0),
        new THREE.Vector2(0.182, 0.08),
        new THREE.Vector2(0.215, 0.24),
        new THREE.Vector2(0.246, 0.39),
        new THREE.Vector2(0.225, 0.49),
        new THREE.Vector2(0.11, 0.54),
      ],
      16
    )
  );
  const torso = new THREE.Mesh(torsoGeo, robeMat);
  torso.scale.set(1.14, 1, 0.86);
  torso.castShadow = !isSoftwareGl;
  upperBodyPivot.add(torso);

  // Inner linen V-neck shirt & collar peeking at chest top
  const chestLinen = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.095, 0.055, 0.18, 10)),
    linenMat
  );
  chestLinen.position.set(0, 0.45, 0.13);
  chestLinen.scale.set(1.0, 1, 0.65);
  upperBodyPivot.add(chestLinen);

  // Sculpted Front Surcoat / Arcane Embroidered Tabard conforming to chest contour
  const tabardGeo = track(new THREE.BoxGeometry(0.125, 0.46, 0.032));
  const tabard = new THREE.Mesh(tabardGeo, cloakMat);
  tabard.position.set(0, 0.26, 0.195);
  tabard.rotation.x = -0.09;
  upperBodyPivot.add(tabard);

  const tabardTrim = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.038, 0.44, 0.036)),
    goldTrimMat
  );
  tabardTrim.position.set(0, 0.26, 0.198);
  tabardTrim.rotation.x = -0.09;
  upperBodyPivot.add(tabardTrim);

  // Sculpted Leather Waist Belt + Ornate Buckle + Spell Pouch + Glowing Mana Flask
  const belt = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.212, 0.218, 0.092, 16)),
    leatherMat
  );
  belt.position.y = 0.06;
  belt.scale.set(1.13, 1, 0.88);
  upperBodyPivot.add(belt);

  const buckleFrame = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.115, 0.105, 0.038)),
    goldTrimMat
  );
  buckleFrame.position.set(0, 0.06, 0.196);
  upperBodyPivot.add(buckleFrame);

  const buckleGem = new THREE.Mesh(
    track(new THREE.OctahedronGeometry(0.025, 0)),
    crystalMat
  );
  buckleGem.position.set(0, 0.06, 0.218);
  upperBodyPivot.add(buckleGem);

  // Detailed Leather Spell Pouch (left hip: +X)
  const pouchGroup = new THREE.Group();
  pouchGroup.position.set(0.242, 0.0, 0.065);
  pouchGroup.rotation.set(0.05, -0.22, -0.14);
  const pouchBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.105, 0.135, 0.075)),
    leatherMat
  );
  const pouchFlap = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.112, 0.065, 0.084)),
    bootMat
  );
  pouchFlap.position.set(0, 0.042, 0.005);
  const pouchClasp = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.028, 0.032, 0.015)),
    goldTrimMat
  );
  pouchClasp.position.set(0, 0.008, 0.045);
  pouchGroup.add(pouchBody, pouchFlap, pouchClasp);
  upperBodyPivot.add(pouchGroup);

  // Glowing Potion / Mana Flask (right hip: -X)
  const flaskGroup = new THREE.Group();
  flaskGroup.position.set(-0.242, -0.005, 0.08);
  flaskGroup.rotation.z = 0.14;
  const flaskBody = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.055, 1)), potionMat);
  const flaskNeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.02, 0.026, 0.048, 8)),
    goldTrimMat
  );
  flaskNeck.position.y = 0.058;
  const flaskStopper = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.016, 0.014, 0.024, 6)),
    woodMat
  );
  flaskStopper.position.y = 0.088;
  flaskGroup.add(flaskBody, flaskNeck, flaskStopper);
  upperBodyPivot.add(flaskGroup);

  // Layered Shoulder Mantle + Folded Collar + Twin Gold Cloak Clasp (open in front at +Z)
  const mantleGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.35, 0.34),
        new THREE.Vector2(0.315, 0.43),
        new THREE.Vector2(0.225, 0.51),
        new THREE.Vector2(0.135, 0.545),
      ],
      16,
      Math.PI * 0.2,
      Math.PI * 1.6
    )
  );
  const mantle = new THREE.Mesh(mantleGeo, cloakMat);
  mantle.scale.set(1.12, 1, 0.88);
  mantle.castShadow = !isSoftwareGl;
  upperBodyPivot.add(mantle);

  const collarRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.145, 0.026, 8, 16)),
    goldTrimMat
  );
  collarRim.rotation.x = Math.PI / 2;
  collarRim.position.set(0, 0.525, 0.01);
  collarRim.scale.set(1.06, 0.94, 1);
  upperBodyPivot.add(collarRim);

  // Twin Mantle Brooch Clasps
  const claspGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 0.016, 8));
  claspGeo.rotateX(Math.PI / 2);
  const leftClasp = new THREE.Mesh(claspGeo, goldTrimMat);
  leftClasp.position.set(-0.085, 0.455, 0.185);
  const rightClasp = new THREE.Mesh(claspGeo, goldTrimMat);
  rightClasp.position.set(0.085, 0.455, 0.185);
  const claspChain = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.085, 0.008, 5, 10, Math.PI * 0.72)),
    goldTrimMat
  );
  claspChain.position.set(0, 0.455, 0.188);
  claspChain.rotation.z = Math.PI * 1.14;
  upperBodyPivot.add(leftClasp, rightClasp, claspChain);

  // Layered Stylized Mage Pauldrons
  const pauldronGeo = track(
    new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)
  );
  const pauldronTrimGeo = track(new THREE.TorusGeometry(0.118, 0.012, 6, 14));
  pauldronTrimGeo.rotateX(Math.PI / 2);

  const buildPauldron = (side: -1 | 1): THREE.Group => {
    const pGroup = new THREE.Group();
    pGroup.position.set(side * 0.27, 0.475, 0.0);
    pGroup.rotation.z = -side * 0.42;
    const cap = new THREE.Mesh(pauldronGeo, cloakMat);
    cap.scale.set(1.08, 0.85, 1.02);
    cap.castShadow = !isSoftwareGl;
    const trim = new THREE.Mesh(pauldronTrimGeo, goldTrimMat);
    trim.position.y = 0.005;
    trim.scale.set(1.08, 1.02, 1);
    pGroup.add(cap, trim);
    return pGroup;
  };
  upperBodyPivot.add(buildPauldron(-1), buildPauldron(1));

  // Sculpted Draped Flowing Cape (curved multi-pleat geometry with dual pivot flow)
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.51, -0.185);
  const drapedCapeGeo = track(createDrapedCapeGeometry());
  const capeMesh = new THREE.Mesh(drapedCapeGeo, cloakMat);
  capeMesh.rotation.x = 0.12;
  capeMesh.castShadow = !isSoftwareGl;
  capePivot.add(capeMesh);
  upperBodyPivot.add(capePivot);

  // Sculpted Human Head, Facial Features, Layered Eyes, Silver Beard & Curved Hat
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.55; // Base of neck (world y = 1.49)
  upperBodyPivot.add(headGroup);

  // Neck connecting collar cleanly to skull/jaw
  const neck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.068, 0.082, 0.12, 10)),
    skinMat
  );
  neck.position.set(0, 0.045, 0.01);
  headGroup.add(neck);

  // Head inner pivot (for subtle head look/tilt independent of neck root)
  const headCenter = new THREE.Group();
  headCenter.position.set(0, 0.155, 0.012);
  headGroup.add(headCenter);

  // Cranium + Cheekbones
  const cranium = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.132, 16, 14)),
    skinMat
  );
  cranium.scale.set(0.86, 1.02, 0.96);
  cranium.castShadow = !isSoftwareGl;
  headCenter.add(cranium);

  // Sculpted Jawline & Chin
  const jawGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.005, -0.125),
        new THREE.Vector2(0.048, -0.115),
        new THREE.Vector2(0.088, -0.075),
        new THREE.Vector2(0.105, -0.025),
        new THREE.Vector2(0.108, 0.02),
      ],
      12
    )
  );
  const jaw = new THREE.Mesh(jawGeo, skinMat);
  jaw.position.set(0, -0.01, 0.022);
  jaw.scale.set(0.88, 1.0, 0.92);
  headCenter.add(jaw);

  // Brow ridge & subtle orbital recess
  const browRidge = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.145, 0.022, 0.036)),
    skinShadowMat
  );
  browRidge.position.set(0, 0.034, 0.106);
  headCenter.add(browRidge);

  // Sculpted Nose (bridge + tip)
  const noseBridge = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.026, 0.056, 0.038)),
    skinMat
  );
  noseBridge.position.set(0, -0.002, 0.124);
  noseBridge.rotation.x = -0.22;
  const noseTip = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.017, 8, 8)),
    skinMat
  );
  noseTip.position.set(0, -0.024, 0.136);
  headCenter.add(noseBridge, noseTip);

  // Left & Right Ears
  const earGeo = track(new THREE.SphereGeometry(0.028, 8, 8));
  const earL = new THREE.Mesh(earGeo, skinShadowMat);
  earL.position.set(-0.115, -0.005, -0.008);
  earL.scale.set(0.38, 1.0, 0.72);
  earL.rotation.y = -0.22;
  const earR = new THREE.Mesh(earGeo, skinShadowMat);
  earR.position.set(0.115, -0.005, -0.008);
  earR.scale.set(0.38, 1.0, 0.72);
  earR.rotation.y = 0.22;
  headCenter.add(earL, earR);

  // Layered Human Eyes (Sclera + Arcane Iris + Pupil + Silver Eyebrows)
  const scleraGeo = track(new THREE.SphereGeometry(0.02, 10, 8));
  const irisGeo = track(new THREE.SphereGeometry(0.0125, 8, 8));
  const pupilGeo = track(new THREE.SphereGeometry(0.0068, 6, 6));
  const eyebrowGeo = track(new THREE.BoxGeometry(0.048, 0.014, 0.018));

  [-1, 1].forEach((side) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * 0.044, 0.012, 0.111);
    eyeSocket.rotation.y = side * 0.18;

    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.scale.set(1.0, 0.8, 0.58);

    const iris = new THREE.Mesh(irisGeo, eyeIrisMat);
    iris.position.set(0, 0, 0.007);
    iris.scale.set(1.0, 0.92, 0.55);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(0, 0, 0.011);
    pupil.scale.set(1.0, 1.0, 0.5);

    eyeSocket.add(sclera, iris, pupil);
    headCenter.add(eyeSocket);

    const eyebrow = new THREE.Mesh(eyebrowGeo, beardMat);
    eyebrow.position.set(side * 0.046, 0.04, 0.116);
    eyebrow.rotation.z = -side * 0.14;
    eyebrow.rotation.y = side * 0.15;
    headCenter.add(eyebrow);
  });

  // Flowing Silver Hair Sides/Back + Sculpted Moustache + Multi-Layered Mage Beard
  const hairBack = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.132, 12, 10, 0, Math.PI * 2, Math.PI * 0.25, Math.PI * 0.68)),
    beardMat
  );
  hairBack.position.set(0, -0.015, -0.022);
  hairBack.scale.set(0.95, 1.08, 0.98);
  headCenter.add(hairBack);

  const sideburnGeo = track(new THREE.ConeGeometry(0.028, 0.14, 6));
  [-1, 1].forEach((side) => {
    const lock = new THREE.Mesh(sideburnGeo, beardMat);
    lock.position.set(side * 0.104, -0.045, 0.028);
    lock.rotation.x = Math.PI - 0.12;
    lock.rotation.z = -side * 0.16;
    headCenter.add(lock);
  });

  // Sculpted Handlebar Moustache
  const stacheGeo = track(new THREE.ConeGeometry(0.023, 0.088, 7));
  [-1, 1].forEach((side) => {
    const stache = new THREE.Mesh(stacheGeo, beardMat);
    stache.position.set(side * 0.032, -0.052, 0.116);
    stache.rotation.z = side * (Math.PI * 0.36);
    stache.rotation.x = -0.25;
    stache.rotation.y = side * 0.25;
    headCenter.add(stache);
  });

  // Multi-tuft Flowing Silver Beard
  const beardMain = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.072, 0.25, 8)),
    beardMat
  );
  beardMain.position.set(0, -0.155, 0.088);
  beardMain.rotation.x = Math.PI - 0.18;
  beardMain.scale.set(1.12, 1.0, 0.72);
  headCenter.add(beardMain);

  const beardSideGeo = track(new THREE.ConeGeometry(0.046, 0.19, 7));
  [-1, 1].forEach((side) => {
    const sideTuft = new THREE.Mesh(beardSideGeo, beardMat);
    sideTuft.position.set(side * 0.048, -0.135, 0.078);
    sideTuft.rotation.x = Math.PI - 0.15;
    sideTuft.rotation.z = -side * 0.16;
    headCenter.add(sideTuft);
  });

  // Sculpted Curved Wizard Hat (raised slightly & tilted back so face, eyes & eyebrows read clearly)
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.095, -0.012);
  hatGroup.rotation.x = -0.14;
  headCenter.add(hatGroup);

  const brim = new THREE.Mesh(track(createWavyHatBrimGeometry()), cloakMat);
  brim.castShadow = !isSoftwareGl;
  hatGroup.add(brim);

  const hatBand = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.178, 0.188, 0.056, 16)),
    leatherMat
  );
  hatBand.position.y = 0.028;
  hatGroup.add(hatBand);

  const hatBandTrim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.184, 0.009, 6, 18)),
    goldTrimMat
  );
  hatBandTrim.rotation.x = Math.PI / 2;
  hatBandTrim.position.y = 0.008;
  hatGroup.add(hatBandTrim);

  const hatClasp = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.054, 0.056, 0.025)),
    goldTrimMat
  );
  hatClasp.position.set(0, 0.032, 0.185);
  const hatGem = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.024, 0)), crystalMat);
  hatGem.position.set(0, 0.032, 0.198);
  hatGroup.add(hatClasp, hatGem);

  const hatCrown = new THREE.Mesh(track(createCurvedHatCrownGeometry()), robeMat);
  hatCrown.position.y = 0.035;
  hatCrown.castShadow = !isSoftwareGl;
  hatGroup.add(hatCrown);

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Flared Bell Sleeve & Inner Bracer -> Wrist -> Structured Hand)
  const upperArmGeo = track(new THREE.CylinderGeometry(0.058, 0.052, 0.25, 10));
  const bellSleeveGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.095, -0.22),
        new THREE.Vector2(0.072, -0.12),
        new THREE.Vector2(0.054, 0.0),
      ],
      12
    )
  );
  const cuffTrimGeo = track(new THREE.TorusGeometry(0.092, 0.012, 6, 14));
  cuffTrimGeo.rotateX(Math.PI / 2);
  const forearmBracerGeo = track(new THREE.CylinderGeometry(0.044, 0.036, 0.22, 10));

  interface ArticulatedArm {
    shoulderPivot: THREE.Group;
    elbowPivot: THREE.Group;
    handGroup: THREE.Group;
  }

  const buildArm = (side: -1 | 1, gripsStaff: boolean): ArticulatedArm => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.265, 0.44, 0);

    const upperArm = new THREE.Mesh(upperArmGeo, robeMat);
    upperArm.position.y = -0.125;
    upperArm.castShadow = !isSoftwareGl;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.245, 0);
    shoulderPivot.add(elbowPivot);

    const bellSleeve = new THREE.Mesh(bellSleeveGeo, robeMat);
    bellSleeve.castShadow = !isSoftwareGl;
    const cuffTrim = new THREE.Mesh(cuffTrimGeo, goldTrimMat);
    cuffTrim.position.y = -0.218;
    const forearmBracer = new THREE.Mesh(forearmBracerGeo, leatherMat);
    forearmBracer.position.y = -0.115;

    const handGroup = createArticulatedHand(
      side,
      gripsStaff,
      skinMat,
      leatherMat,
      goldTrimMat,
      track
    );
    handGroup.position.set(0, -0.23, 0);

    elbowPivot.add(bellSleeve, cuffTrim, forearmBracer, handGroup);
    return { shoulderPivot, elbowPivot, handGroup };
  };

  // In local +Z-forward right-handed coordinates: +X is anatomical LEFT, -X is anatomical RIGHT
  const leftArm = buildArm(1, false);
  const rightArm = buildArm(-1, true);
  upperBodyPivot.add(leftArm.shoulderPivot, rightArm.shoulderPivot);

  // Ornate Arcane Staff anchored directly inside the Right Hand palm/fingers
  const staffGroup = new THREE.Group();
  staffGroup.position.set(-0.015, -0.042, 0.024);
  // Orient staff upright with slight forward lean (+0.62 against -0.76 arm pose -> -0.14 world forward tilt)
  staffGroup.rotation.x = 0.62;
  staffGroup.rotation.z = -0.04;
  rightArm.handGroup.add(staffGroup);

  const shaft = new THREE.Mesh(track(createGnarledStaffGeometry()), woodMat);
  shaft.castShadow = !isSoftwareGl;
  staffGroup.add(shaft);

  const staffFerrule = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.034, 0.13, 8)),
    goldTrimMat
  );
  staffFerrule.position.y = -0.68;
  staffFerrule.rotation.x = Math.PI;
  staffGroup.add(staffFerrule);

  const gripWrap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.032, 0.032, 0.21, 10)),
    leatherMat
  );
  gripWrap.position.y = 0.01;
  staffGroup.add(gripWrap);

  const neckCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.056, 0.036, 0.11, 10)),
    goldTrimMat
  );
  neckCollar.position.y = 1.03;
  staffGroup.add(neckCollar);

  const cradleArc = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.145, 0.019, 7, 18, Math.PI * 1.38)),
    goldTrimMat
  );
  cradleArc.position.y = 1.22;
  cradleArc.rotation.z = -Math.PI * 0.19;
  staffGroup.add(cradleArc);

  // Twin side filigree prongs cradling the arcane crystal
  const prongGeo = track(new THREE.ConeGeometry(0.016, 0.12, 6));
  [-1, 1].forEach((side) => {
    const prong = new THREE.Mesh(prongGeo, goldTrimMat);
    prong.position.set(side * 0.125, 1.15, 0);
    prong.rotation.z = -side * 0.42;
    staffGroup.add(prong);
  });

  const staffCrystal = new THREE.Mesh(
    track(new THREE.OctahedronGeometry(0.105, 0)),
    crystalMat
  );
  staffCrystal.position.y = 1.24;
  staffCrystal.scale.set(0.86, 1.32, 0.86);
  staffGroup.add(staffCrystal);

  const orbitalRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.165, 0.01, 6, 22)),
    goldTrimMat
  );
  orbitalRing.position.y = 1.24;
  orbitalRing.rotation.x = 1.05;
  staffGroup.add(orbitalRing);

  const staffLight = new THREE.PointLight(0xf59e0b, 0.9, 5.2, 2);
  staffLight.position.y = 1.25;
  staffGroup.add(staffLight);

  // =========================================================================
  // First-Person Viewmodel (Right Forearm, Human Hand & Arcane Wand)
  // Scaled down uniformly to 0.46x in camera space so it preserves exact
  // perspective size & silhouette while staying inside the player capsule (<0.35m)
  // and safely beyond camera.near (0.1m).
  // =========================================================================
  const fpViewmodelRoot = new THREE.Group();
  fpViewmodelRoot.scale.setScalar(0.45);
  fpViewmodelRoot.visible = false;

  const fpArmPivot = new THREE.Group();
  fpArmPivot.rotation.order = 'YXZ';
  const fpBaseArmPos = new THREE.Vector3(0.28, -0.092, -0.32);
  const fpBaseArmRot = new THREE.Euler(1.38, 0.38, 0.24, 'YXZ');
  fpArmPivot.position.copy(fpBaseArmPos);
  fpArmPivot.rotation.copy(fpBaseArmRot);
  fpViewmodelRoot.add(fpArmPivot);

  // Trim bell sleeve back to mid-forearm so leather bracer & human hand are clearly visible
  const fpSleeve = new THREE.Mesh(bellSleeveGeo, robeMat);
  fpSleeve.position.y = 0.03;
  fpSleeve.scale.set(0.56, 0.74, 0.56);
  const fpCuff = new THREE.Mesh(cuffTrimGeo, goldTrimMat);
  fpCuff.position.y = -0.132;
  fpCuff.scale.setScalar(0.56);
  const fpBracer = new THREE.Mesh(forearmBracerGeo, leatherMat);
  fpBracer.position.y = -0.13;
  fpBracer.scale.set(0.76, 0.88, 0.76);
  fpArmPivot.add(fpSleeve, fpCuff, fpBracer);

  const fpWristPivot = new THREE.Group();
  fpWristPivot.position.set(0, -0.22, 0);
  fpWristPivot.rotation.order = 'YXZ';
  fpArmPivot.add(fpWristPivot);

  // Anatomical right hand in camera space: palm faces inward (-X), thumb points UP (+Y)
  const fpHandGroup = createArticulatedHand(
    1,
    true,
    skinMat,
    leatherMat,
    goldTrimMat,
    track
  );
  fpHandGroup.rotation.y = -Math.PI * 0.42;
  fpHandGroup.scale.setScalar(1.1);
  fpWristPivot.add(fpHandGroup);

  // Sculpted Arcane Wand (reuses woodMat, leatherMat, goldTrimMat & glowing crystalMat)
  const fpWandGroup = new THREE.Group();
  fpWandGroup.position.set(0.014, -0.044, 0.026);
  fpWandGroup.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(-0.3, -0.93, 0.2).normalize()
  );
  const fpWandAimQuaternion = fpWandGroup.quaternion.clone();
  fpHandGroup.add(fpWandGroup);
  fpHandGroup.updateWorldMatrix(true, false);
  const fpHandWorldQuaternion = new THREE.Quaternion();
  fpHandGroup.getWorldQuaternion(fpHandWorldQuaternion);
  const fpWandRestDirection = new THREE.Vector3(0.18, -0.5, -0.84)
    .applyQuaternion(fpHandWorldQuaternion.invert())
    .normalize();
  const fpWandRestQuaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    fpWandRestDirection
  );

  const fpWandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.085, 0),
    new THREE.Vector3(-0.004, -0.01, 0.003),
    new THREE.Vector3(0.003, 0.09, -0.002),
    new THREE.Vector3(-0.004, 0.185, 0.004),
    new THREE.Vector3(0, 0.245, 0),
  ]);
  const fpWandShaft = new THREE.Mesh(
    track(new THREE.TubeGeometry(fpWandCurve, 14, 0.0135, 8, false)),
    woodMat
  );
  const fpWandPommel = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.018, 0.048, 8)),
    goldTrimMat
  );
  fpWandPommel.position.y = -0.102;
  fpWandPommel.rotation.x = Math.PI;

  const fpWandGrip = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.0165, 0.0155, 0.09, 10)),
    leatherMat
  );
  fpWandGrip.position.y = 0.004;

  const fpWandCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.027, 0.018, 0.046, 10)),
    goldTrimMat
  );
  fpWandCollar.position.y = 0.242;

  const fpWandCradle = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.056, 0.0085, 7, 16, Math.PI * 1.35)),
    goldTrimMat
  );
  fpWandCradle.position.y = 0.312;
  fpWandCradle.rotation.z = -Math.PI * 0.18;

  const fpWandProngGeo = track(new THREE.ConeGeometry(0.008, 0.054, 6));
  [-1, 1].forEach((side) => {
    const prong = new THREE.Mesh(fpWandProngGeo, goldTrimMat);
    prong.position.set(side * 0.048, 0.285, 0);
    prong.rotation.z = -side * 0.42;
    fpWandGroup.add(prong);
  });

  const fpWandCrystal = new THREE.Mesh(
    track(new THREE.OctahedronGeometry(0.042, 0)),
    crystalMat
  );
  fpWandCrystal.position.y = 0.322;
  fpWandCrystal.scale.set(0.84, 1.36, 0.84);

  const fpOrbitalRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.064, 0.0048, 6, 20)),
    goldTrimMat
  );
  fpOrbitalRing.position.y = 0.322;
  fpOrbitalRing.rotation.x = 1.05;

  const fpWandTip = new THREE.Object3D();
  fpWandTip.position.set(0, 0.335, 0);

  const fpWandLight = new THREE.PointLight(0xf59e0b, 0, 3.6, 2);
  fpWandTip.add(fpWandLight);

  fpWandGroup.add(
    fpWandShaft,
    fpWandPommel,
    fpWandGrip,
    fpWandCollar,
    fpWandCradle,
    fpWandCrystal,
    fpOrbitalRing,
    fpWandTip
  );

  // Animation State
  let isFirstPerson = false;
  let moveSpeedRatio = 0;
  let airborne = false;
  let wasAirborne = false;
  let gaitPhase = 0;
  let fpBobPhase = 0;
  let targetAimYaw = 0;
  let targetAimPitch = 0;
  let landingSquash = 0;

  let spellCharging = false;
  let spellChargeRatio = 0;
  let lightningCharging = false;
  let lightningChargeRatio = 0;
  let spellRuneDrawing = false;
  let dashActive = false;
  let dashProgress = 0;
  let dashLocalForward = 1;
  let dashLocalRight = 0;
  let castRecoil = 0;
  let castRecoilKind: 'fireball' | 'lightning' | 'rune' = 'fireball';
  let fpWandPose = 0;

  const getStaffTipWorldPosition = (out: THREE.Vector3) => {
    if (isFirstPerson && fpViewmodelRoot.visible) {
      fpWandTip.updateWorldMatrix(true, false);
      return fpWandTip.getWorldPosition(out);
    }
    staffCrystal.updateWorldMatrix(true, false);
    return staffCrystal.getWorldPosition(out);
  };

  const replaceThirdPersonVisual = (visual: THREE.Object3D) => {
    thirdPersonVisualRoot.clear();
    thirdPersonVisualRoot.add(visual);
  };

  const setFirstPersonMode = (enabled: boolean) => {
    isFirstPerson = enabled;
    root.visible = !enabled;
    fpViewmodelRoot.visible = enabled;
    staffLight.intensity = enabled ? 0 : 0.9;
    fpWandLight.intensity = enabled ? 0.28 : 0;
    if (enabled) {
      fpBobPhase = 0;
      castRecoil = 0;
      fpWandPose = 0;
      fpArmPivot.position.copy(fpBaseArmPos);
      fpArmPivot.rotation.copy(fpBaseArmRot);
      fpWristPivot.rotation.set(0, 0, 0);
      fpWandGroup.quaternion.copy(fpWandRestQuaternion);
    }
  };

  const setMovementState = (speedRatio: number, isAirborne: boolean) => {
    moveSpeedRatio = Math.max(0, Math.min(1.6, speedRatio));
    if (wasAirborne && !isAirborne) {
      landingSquash = 1.0;
    }
    wasAirborne = isAirborne;
    airborne = isAirborne;
  };

  const setUpperBodyAimYawOffset = (yawOffset: number, pitch: number) => {
    targetAimYaw = yawOffset;
    targetAimPitch = pitch;
  };

  const setSpellState = (charging: boolean, chargeRatio: number, runeDrawing: boolean) => {
    spellCharging = charging;
    spellChargeRatio = THREE.MathUtils.clamp(chargeRatio, 0, 1);
    spellRuneDrawing = runeDrawing;
  };

  const setLightningState = (charging: boolean, chargeRatio: number) => {
    lightningCharging = charging;
    lightningChargeRatio = THREE.MathUtils.clamp(chargeRatio, 0, 1);
  };

  const setDashState = (
    active: boolean,
    progress: number,
    localForward: number,
    localRight: number
  ) => {
    dashActive = active;
    dashProgress = THREE.MathUtils.clamp(progress, 0, 1);
    dashLocalForward = localForward;
    dashLocalRight = localRight;
  };

  const triggerCastRecoil = (kind: 'fireball' | 'lightning' | 'rune') => {
    castRecoil = 1.0;
    castRecoilKind = kind;
  };

  const update = (elapsed: number, delta: number) => {
    // Staff crystal & orbital ring motion (pulses faster during fireball charge)
    const activeChargeRatio = lightningCharging ? lightningChargeRatio : spellChargeRatio;
    const isSpellCharging = spellCharging || lightningCharging;
    const chargeBoost = isSpellCharging ? 1.0 + activeChargeRatio * 2.5 : 1.0;
    if (!options.externalAnimation) {
      staffLight.color.setHex(lightningCharging ? 0x67e8f9 : 0xf59e0b);
      staffLight.intensity = isFirstPerson
        ? 0
        : 0.9 + (lightningCharging ? lightningChargeRatio * 1.8 : 0);
      staffCrystal.rotation.y += delta * 2.2 * chargeBoost;
    }
    fpWandLight.color.setHex(lightningCharging ? 0x67e8f9 : 0xf59e0b);
    const crystalScale = spellCharging ? 1.0 + spellChargeRatio * 0.25 : 1.0;
    if (!options.externalAnimation) {
      staffCrystal.scale.set(0.86 * crystalScale, 1.32 * crystalScale, 0.86 * crystalScale);
      orbitalRing.rotation.z -= delta * 1.5 * chargeBoost;
      orbitalRing.rotation.y += delta * 0.9 * chargeBoost;
    }

    fpWandCrystal.rotation.y += delta * (isSpellCharging ? 1.25 * chargeBoost : 0.38);
    fpWandCrystal.scale.set(0.84 * crystalScale, 1.36 * crystalScale, 0.84 * crystalScale);
    fpOrbitalRing.rotation.z -= delta * (isSpellCharging ? 0.95 * chargeBoost : 0.28);
    fpOrbitalRing.rotation.y += delta * (isSpellCharging ? 0.62 * chargeBoost : 0.2);

    if (landingSquash > 0) {
      landingSquash = Math.max(0, landingSquash - delta * 4.2);
    }
    if (castRecoil > 0) {
      castRecoil = Math.max(0, castRecoil - delta * 4.5);
    }

    if (moveSpeedRatio > 0.05 && !airborne) {
      if (!options.externalAnimation) {
        gaitPhase += delta * (6.2 + moveSpeedRatio * 4.4);
      }
      fpBobPhase += delta * (6.8 + moveSpeedRatio * 4.2);
    }

    // First-person 3-stage Forearm, Hand & Wand Animation (Resting -> Charging -> Release/Recoil)
    if (isFirstPerson && fpViewmodelRoot.visible) {
      const idleFloatY = Math.sin(elapsed * 2.0) * 0.006;
      const idleFloatX = Math.cos(elapsed * 1.3) * 0.003;
      const swayAmp = airborne ? 0.003 : Math.min(1.3, moveSpeedRatio) * 0.011;
      const walkSwayX = Math.cos(fpBobPhase * 0.5) * swayAmp;
      const walkSwayY = Math.abs(Math.sin(fpBobPhase)) * -swayAmp * 0.85;
      const chargeRatio = lightningCharging ? lightningChargeRatio : spellChargeRatio;
      const targetWandPose = isSpellCharging
        ? 0.58 + chargeRatio * 0.3
        : castRecoil > 0.001
          ? castRecoil
          : 0;
      fpWandPose = THREE.MathUtils.damp(fpWandPose, targetWandPose, 11, delta);
      fpWandGroup.quaternion.slerpQuaternions(
        fpWandRestQuaternion,
        fpWandAimQuaternion,
        fpWandPose
      );

      // Stage A — Resting baseline
      let fpTargetX = fpBaseArmPos.x + idleFloatX + walkSwayX;
      let fpTargetY = fpBaseArmPos.y + idleFloatY + walkSwayY;
      let fpTargetZ = fpBaseArmPos.z;
      let fpTargetRotX = fpBaseArmRot.x + Math.sin(elapsed * 2.0) * 0.012;
      let fpTargetRotY = fpBaseArmRot.y;
      let fpTargetRotZ = fpBaseArmRot.z;
      let fpWristRotX = 0;
      let fpWristRotY = 0;
      let fpWristRotZ = 0;

      if (airborne) {
        fpTargetY -= 0.016;
        fpTargetRotX -= 0.05;
      } else if (landingSquash > 0.001) {
        fpTargetY -= Math.sin(landingSquash * Math.PI) * 0.018;
      }

      // Stormcall raises the first-person wand more sharply and shifts its crystal light to cyan.
      if (lightningCharging) {
        const c = 0.5 + lightningChargeRatio * 0.5;
        const chargeTremor = Math.sin(elapsed * 32) * 0.0028 * lightningChargeRatio;
        fpTargetX -= 0.073 * c + chargeTremor;
        fpTargetY += 0.06 * c;
        fpTargetZ += 0.022 * c;
        fpTargetRotX += 0.19 * c;
        fpTargetRotY += 0.2 * c;
        fpTargetRotZ -= 0.1 * c;
        fpWristRotX -= 0.08 * c;
        fpWristRotY += 0.17 * c;
        fpWandLight.intensity = 1.7 + lightningChargeRatio * 3.4;
      } else if (spellCharging) {
        const c = 0.45 + spellChargeRatio * 0.55;
        const chargeTremor = Math.sin(elapsed * 28) * 0.0022 * spellChargeRatio;
        fpTargetX -= 0.058 * c + chargeTremor;
        fpTargetY += 0.042 * c;
        fpTargetZ += 0.012 * c;
        fpTargetRotX += 0.14 * c;
        fpTargetRotY += 0.16 * c;
        fpTargetRotZ -= 0.08 * c;
        fpWristRotX -= 0.06 * c;
        fpWristRotY += 0.14 * c;
        fpWandLight.intensity = 1.65 + spellChargeRatio * 2.4;
      } else if (spellRuneDrawing) {
        // Hold wand calmly out of drawing path while channeling Arcane Rune
        fpTargetX += 0.03;
        fpTargetY -= 0.036;
        fpTargetRotX -= 0.14;
        fpWandLight.intensity = 1.5;
      } else {
        fpWandLight.intensity = castRecoil > 0.001 ? 0.95 : 0.28;
      }

      // Stage C — Release & Recoil kick + smooth recovery back to Stage A
      if (castRecoil > 0.001) {
        const kick = Math.sin(castRecoil * Math.PI);
        if (castRecoilKind === 'fireball') {
          fpTargetZ += kick * 0.075;
          fpTargetY += kick * 0.03;
          fpTargetRotX += kick * 0.28;
          fpTargetRotZ -= kick * 0.07;
          fpWristRotX -= kick * 0.2;
        } else if (castRecoilKind === 'lightning') {
          fpTargetZ += kick * 0.105;
          fpTargetY += kick * 0.025;
          fpTargetRotX += kick * 0.32;
          fpTargetRotZ -= kick * 0.055;
          fpWristRotX -= kick * 0.17;
        } else {
          fpTargetZ += kick * 0.032;
          fpTargetY += kick * 0.018;
          fpTargetRotX += kick * 0.12;
        }
      }

      // Aetherstep dash arm reaction (kept within view and non-disruptive to active casting)
      if (
        dashActive &&
        !spellCharging &&
        !lightningCharging &&
        !spellRuneDrawing &&
        castRecoil <= 0.001
      ) {
        const dashEnv = Math.sin(dashProgress * Math.PI);
        fpTargetY -= 0.03 * dashEnv;
        fpTargetZ += 0.032 * dashEnv;
        fpTargetX -= dashLocalRight * 0.02 * dashEnv;
        fpTargetRotX -= 0.14 * dashEnv;
        fpTargetRotZ += dashLocalRight * 0.1 * dashEnv;
        fpWristRotX -= 0.08 * dashEnv;
      }

      fpArmPivot.position.x = THREE.MathUtils.damp(fpArmPivot.position.x, fpTargetX, 16, delta);
      fpArmPivot.position.y = THREE.MathUtils.damp(fpArmPivot.position.y, fpTargetY, 16, delta);
      fpArmPivot.position.z = THREE.MathUtils.damp(fpArmPivot.position.z, fpTargetZ, 18, delta);
      fpArmPivot.rotation.x = THREE.MathUtils.damp(fpArmPivot.rotation.x, fpTargetRotX, 15, delta);
      fpArmPivot.rotation.y = THREE.MathUtils.damp(fpArmPivot.rotation.y, fpTargetRotY, 15, delta);
      fpArmPivot.rotation.z = THREE.MathUtils.damp(fpArmPivot.rotation.z, fpTargetRotZ, 15, delta);

      fpWristPivot.rotation.x = THREE.MathUtils.damp(fpWristPivot.rotation.x, fpWristRotX, 16, delta);
      fpWristPivot.rotation.y = THREE.MathUtils.damp(fpWristPivot.rotation.y, fpWristRotY, 16, delta);
      fpWristPivot.rotation.z = THREE.MathUtils.damp(fpWristPivot.rotation.z, fpWristRotZ, 16, delta);
    }

    if (options.externalAnimation) return;

    // Idle baseline (feet remain planted at y = 0)
    const breath = Math.sin(elapsed * 2.1);
    let targetBodyY = 0;
    let targetTorsoY = 0.94 + breath * 0.008;
    let targetTorsoTwistY = 0;
    let targetTorsoRollZ = 0;

    let targetHipL = 0;
    let targetHipR = 0;
    let targetKneeL = 0.04;
    let targetKneeR = 0.04;
    let targetAnkleL = -0.02;
    let targetAnkleR = -0.02;

    // Natural relaxed arm stance (left +X abducted outward >0, right -X abducted outward <0)
    let targetShoulderLX = -0.08 + breath * 0.025;
    let targetShoulderLZ = 0.085;
    let targetElbowLX = -0.26 - breath * 0.03;

    let targetShoulderRX = -0.24 + breath * 0.02;
    let targetShoulderRZ = -0.085;
    let targetElbowRX = -0.52;

    let targetPitch = targetAimPitch + breath * 0.014;
    let targetCapeFlare = 0.08 + Math.sin(elapsed * 2.1) * 0.035;
    let targetHeadX = -breath * 0.02;
    let targetHeadY = Math.sin(elapsed * 0.85) * 0.035;

    if (airborne) {
      targetBodyY = 0.04;
      targetHipL = -0.42; // Front leg raised (-X swings toward +Z)
      targetKneeL = 0.62; // Knee bends back (+X bends shin backward)
      targetAnkleL = 0.15;

      targetHipR = 0.28; // Trail leg back
      targetKneeR = 0.42;
      targetAnkleR = 0.25;

      targetShoulderLX = -0.55;
      targetShoulderLZ = 0.26;
      targetElbowLX = -0.78;
      targetShoulderRX = -0.45;
      targetShoulderRZ = -0.14;
      targetElbowRX = -0.62;
      targetCapeFlare = 0.46;
      targetPitch -= 0.05;
    } else if (moveSpeedRatio > 0.06) {
      const moveWeight = Math.min(1.4, moveSpeedRatio);
      const amp = 0.44 + moveWeight * 0.2;
      const stride = Math.sin(gaitPhase);
      const liftL = Math.max(0, -stride); // >0 while left leg swings forward
      const liftR = Math.max(0, stride); // >0 while right leg swings forward
      const swingL = -stride * amp; // <0 swings forward (+Z)
      const swingR = stride * amp;

      targetBodyY = Math.abs(Math.cos(gaitPhase)) * 0.038 * Math.min(1, moveSpeedRatio);
      targetHipL = swingL;
      targetHipR = swingR;

      // Natural knee bend during forward swing & push-off, straighter at heel strike
      targetKneeL =
        0.1 + liftL * (0.48 + moveWeight * 0.2) + Math.max(0, stride) * 0.22;
      targetKneeR =
        0.1 + liftR * (0.48 + moveWeight * 0.2) + Math.max(0, -stride) * 0.22;

      targetAnkleL = -swingL * 0.28 + liftL * 0.14;
      targetAnkleR = -swingR * 0.28 + liftR * 0.14;

      // Counter-swing arms & torso twist
      targetShoulderLX = -swingL * 0.52 - 0.12;
      targetElbowLX = -0.35 - Math.max(0, -targetShoulderLX) * 0.42;
      targetShoulderRX = -swingR * 0.24 - 0.22;
      targetElbowRX = -0.54 - Math.max(0, -targetShoulderRX) * 0.22;

      targetTorsoTwistY = stride * 0.08 * Math.min(1, moveWeight);
      targetPitch += 0.09 * Math.min(1.25, moveWeight);
      targetCapeFlare =
        0.22 + 0.18 * moveWeight + Math.abs(Math.sin(gaitPhase)) * 0.075;
    }

    // Landing compression recovery
    if (landingSquash > 0.001 && !airborne) {
      const sq = Math.sin(landingSquash * Math.PI);
      targetBodyY -= sq * 0.085;
      targetKneeL += sq * 0.36;
      targetKneeR += sq * 0.36;
      targetHipL -= sq * 0.18;
      targetHipR -= sq * 0.18;
      targetPitch += sq * 0.11;
    }

    // Aetherstep Magical Dash Burst Pose
    if (dashActive) {
      const dashEnv = Math.sin(dashProgress * Math.PI);
      const fwdSign = dashLocalForward >= -0.1 ? 1 : -1;
      targetBodyY -= 0.08 * dashEnv;
      targetPitch += (dashLocalForward >= -0.1 ? 0.24 : -0.16) * dashEnv;
      targetTorsoRollZ = -dashLocalRight * 0.18 * dashEnv;
      targetTorsoTwistY += -dashLocalRight * 0.18 * dashEnv;

      targetHipL = -0.58 * fwdSign * dashEnv;
      targetKneeL = 0.72 * dashEnv;
      targetAnkleL = 0.12 * dashEnv;

      targetHipR = 0.52 * fwdSign * dashEnv;
      targetKneeR = 0.45 * dashEnv;
      targetAnkleR = 0.26 * dashEnv;

      targetShoulderLX = 0.42 * dashEnv;
      targetShoulderLZ = 0.28 * dashEnv;
      targetElbowLX = -0.68 * dashEnv;

      targetShoulderRX = 0.22 * dashEnv;
      targetShoulderRZ = -0.18 * dashEnv;
      targetElbowRX = -0.72 * dashEnv;

      targetCapeFlare += 0.58 * dashEnv;
    }

    // Spell-Casting Upper Body & Arm Poses (overridden smoothly while charging/drawing)
    if (lightningCharging) {
      const c = 0.5 + lightningChargeRatio * 0.5;
      targetShoulderRX = -0.75 - c * 0.34;
      targetShoulderRZ = -0.035;
      targetElbowRX = -0.54 + c * 0.22;
      targetShoulderLX = -0.5;
      targetShoulderLZ = 0.22;
      targetElbowLX = -1.08;
      targetPitch -= 0.065;
      targetHeadX = -0.06;
    } else if (spellCharging) {
      const c = 0.45 + spellChargeRatio * 0.55;
      // Right arm raises staff forward toward crosshair; left arm pulls into focus stance
      targetShoulderRX = -0.68 - c * 0.32;
      targetShoulderRZ = -0.04;
      targetElbowRX = -0.58 + c * 0.18;
      targetShoulderLX = -0.44;
      targetShoulderLZ = 0.2;
      targetElbowLX = -1.05;
      targetPitch -= 0.05;
      targetHeadX = -0.05;
    } else if (spellRuneDrawing) {
      // Left hand channels Arcane Rune drawing in air while right hand steadies staff
      targetShoulderLX = -0.95 + Math.sin(elapsed * 5.2) * 0.08;
      targetShoulderLZ = 0.14 + Math.cos(elapsed * 4.0) * 0.08;
      targetElbowLX = -0.42;
      targetShoulderRX = -0.3;
      targetElbowRX = -0.62;
      targetHeadX = -0.03;
    }

    if (castRecoil > 0.001) {
      const impulse = Math.sin(castRecoil * Math.PI);
      if (castRecoilKind === 'fireball') {
        targetShoulderRX -= impulse * 0.42;
        targetElbowRX += impulse * 0.25;
        targetPitch -= impulse * 0.1;
      } else if (castRecoilKind === 'lightning') {
        targetShoulderRX -= impulse * 0.48;
        targetElbowRX += impulse * 0.28;
        targetShoulderLX -= impulse * 0.12;
        targetPitch -= impulse * 0.13;
      } else {
        targetShoulderLX -= impulse * 0.35;
        targetShoulderRX -= impulse * 0.22;
        targetPitch -= impulse * 0.08;
      }
    }

    // Smoothly damp all articulated joints
    bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, targetBodyY, 16, delta);
    upperBodyPivot.position.y = THREE.MathUtils.damp(
      upperBodyPivot.position.y,
      targetTorsoY,
      14,
      delta
    );

    leftLeg.hipPivot.rotation.x = THREE.MathUtils.damp(leftLeg.hipPivot.rotation.x, targetHipL, 14, delta);
    rightLeg.hipPivot.rotation.x = THREE.MathUtils.damp(rightLeg.hipPivot.rotation.x, targetHipR, 14, delta);
    leftLeg.kneePivot.rotation.x = THREE.MathUtils.damp(leftLeg.kneePivot.rotation.x, targetKneeL, 16, delta);
    rightLeg.kneePivot.rotation.x = THREE.MathUtils.damp(rightLeg.kneePivot.rotation.x, targetKneeR, 16, delta);
    leftLeg.anklePivot.rotation.x = THREE.MathUtils.damp(leftLeg.anklePivot.rotation.x, targetAnkleL, 15, delta);
    rightLeg.anklePivot.rotation.x = THREE.MathUtils.damp(rightLeg.anklePivot.rotation.x, targetAnkleR, 15, delta);

    leftArm.shoulderPivot.rotation.x = THREE.MathUtils.damp(
      leftArm.shoulderPivot.rotation.x,
      targetShoulderLX,
      13,
      delta
    );
    leftArm.shoulderPivot.rotation.z = THREE.MathUtils.damp(
      leftArm.shoulderPivot.rotation.z,
      targetShoulderLZ,
      13,
      delta
    );
    leftArm.elbowPivot.rotation.x = THREE.MathUtils.damp(
      leftArm.elbowPivot.rotation.x,
      targetElbowLX,
      14,
      delta
    );

    rightArm.shoulderPivot.rotation.x = THREE.MathUtils.damp(
      rightArm.shoulderPivot.rotation.x,
      targetShoulderRX,
      13,
      delta
    );
    rightArm.shoulderPivot.rotation.z = THREE.MathUtils.damp(
      rightArm.shoulderPivot.rotation.z,
      targetShoulderRZ,
      13,
      delta
    );
    rightArm.elbowPivot.rotation.x = THREE.MathUtils.damp(
      rightArm.elbowPivot.rotation.x,
      targetElbowRX,
      14,
      delta
    );

    capePivot.rotation.x = THREE.MathUtils.damp(capePivot.rotation.x, targetCapeFlare, 10, delta);
    coatTailGroup.rotation.x = THREE.MathUtils.damp(
      coatTailGroup.rotation.x,
      targetCapeFlare * 0.34,
      10,
      delta
    );

    const desiredUpperYaw = targetAimYaw !== 0 ? targetAimYaw : targetTorsoTwistY;
    upperBodyPivot.rotation.y = THREE.MathUtils.damp(
      upperBodyPivot.rotation.y,
      desiredUpperYaw,
      14,
      delta
    );
    upperBodyPivot.rotation.x = THREE.MathUtils.damp(
      upperBodyPivot.rotation.x,
      targetPitch,
      14,
      delta
    );
    upperBodyPivot.rotation.z = THREE.MathUtils.damp(
      upperBodyPivot.rotation.z,
      targetTorsoRollZ,
      15,
      delta
    );

    headCenter.rotation.x = THREE.MathUtils.damp(headCenter.rotation.x, targetHeadX, 10, delta);
    headCenter.rotation.y = THREE.MathUtils.damp(headCenter.rotation.y, targetHeadY, 8, delta);
  };

  const dispose = () => {
    fpViewmodelRoot.removeFromParent();
    disposables.forEach((d) => d.dispose());
  };

  return {
    root,
    upperBodyPivot,
    fpViewmodelRoot,
    replaceThirdPersonVisual,
    getStaffTipWorldPosition,
    setFirstPersonMode,
    setMovementState,
    setUpperBodyAimYawOffset,
    setSpellState,
    setLightningState,
    setDashState,
    triggerCastRecoil,
    update,
    dispose,
  };
}
