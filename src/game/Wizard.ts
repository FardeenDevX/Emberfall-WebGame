import * as THREE from 'three';

export interface PlayableWizardRig {
  root: THREE.Group;
  upperBodyPivot: THREE.Group;
  getStaffTipWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  setMovementState: (speedRatio: number, isAirborne: boolean) => void;
  setUpperBodyAimYawOffset: (yawOffset: number, pitch: number) => void;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.3)');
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
  grad.addColorStop(0, '#22449e');
  grad.addColorStop(0.55, '#1b367d');
  grad.addColorStop(1, '#122459');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven linen/velvet vertical thread lines & folds
  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(5,10,28,0.08)';
    ctx.fillRect(x, 0, 2, 256);
  }
  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(0, y, 256, 1);
  }

  // Ornate gold embroidered hem band near bottom
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 232, 256, 10);
  ctx.fillStyle = '#fbbf24';
  for (let x = 8; x < 256; x += 24) {
    ctx.fillRect(x, 224, 10, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createPlayableWizard(isSoftwareGl: boolean): PlayableWizardRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();

  // Ground contact shadow
  const shadowTex = track(createContactShadowTexture());
  const shadowGeo = track(new THREE.PlaneGeometry(1.5, 1.5));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // Stylized PBR Materials
  const robeTex = track(createRobeFabricTexture());
  const robeMat = track(
    new THREE.MeshStandardMaterial({
      map: robeTex,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const innerRobeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x132049, roughness: 0.84, metalness: 0.06 })
  );
  const cloakMat = track(
    new THREE.MeshStandardMaterial({ color: 0x172554, roughness: 0.82, metalness: 0.06 })
  );
  const goldTrimMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe09018, roughness: 0.26, metalness: 0.88 })
  );
  const leatherMat = track(
    new THREE.MeshStandardMaterial({ color: 0x452816, roughness: 0.72, metalness: 0.1 })
  );
  const bootMat = track(
    new THREE.MeshStandardMaterial({ color: 0x261810, roughness: 0.68, metalness: 0.12 })
  );
  const skinMat = track(
    new THREE.MeshStandardMaterial({ color: 0x181d2b, roughness: 0.7, metalness: 0.08 })
  );
  const beardMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85, metalness: 0.02 })
  );
  const eyeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.8,
    })
  );
  const potionMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.2,
    })
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4d2f1b, roughness: 0.72, metalness: 0.08 })
  );
  const crystalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.4,
      roughness: 0.14,
      metalness: 0.28,
    })
  );

  // Locomotion root (bobs vertically during stride)
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Lower body: cuffed leather boots + inner trousers + sculpted flared robe skirt with folds
  const thighGeo = track(new THREE.CylinderGeometry(0.088, 0.078, 0.34, 8));
  const bootShaftGeo = track(new THREE.CylinderGeometry(0.084, 0.076, 0.28, 8));
  const bootCuffGeo = track(new THREE.CylinderGeometry(0.098, 0.088, 0.08, 8));
  const bootFootGeo = track(new THREE.BoxGeometry(0.14, 0.09, 0.24));

  const buildLeg = (xPos: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xPos, 0.58, 0);

    const thigh = new THREE.Mesh(thighGeo, innerRobeMat);
    thigh.position.y = -0.15;
    thigh.castShadow = !isSoftwareGl;

    const bootShaft = new THREE.Mesh(bootShaftGeo, bootMat);
    bootShaft.position.y = -0.39;
    bootShaft.castShadow = !isSoftwareGl;

    const bootCuff = new THREE.Mesh(bootCuffGeo, leatherMat);
    bootCuff.position.y = -0.26;

    const bootFoot = new THREE.Mesh(bootFootGeo, bootMat);
    bootFoot.position.set(0, -0.52, 0.045);
    bootFoot.castShadow = !isSoftwareGl;

    legPivot.add(thigh, bootShaft, bootCuff, bootFoot);
    return legPivot;
  };

  const leftLegPivot = buildLeg(-0.14);
  const rightLegPivot = buildLeg(0.14);

  // Sculpted open-front split robe skirt (left/right side panels + pleated back tail)
  const skirtBackGeo = track(
    new THREE.CylinderGeometry(0.24, 0.44, 0.74, 16, 2, true, Math.PI * 0.22, Math.PI * 1.56)
  );
  const skirtBack = new THREE.Mesh(skirtBackGeo, robeMat);
  skirtBack.position.y = 0.56;
  skirtBack.rotation.y = Math.PI; // Open split toward +Z front so boots stride naturally
  skirtBack.castShadow = !isSoftwareGl;

  // Vertical robe fold pleats along back/sides
  const pleatGeo = track(new THREE.CylinderGeometry(0.04, 0.075, 0.72, 6));
  const coatTailGroup = new THREE.Group();
  coatTailGroup.position.set(0, 0.92, 0);
  const pleatAngles = [Math.PI * 0.62, Math.PI * 0.85, Math.PI * 1.15, Math.PI * 1.38];
  pleatAngles.forEach((ang) => {
    const pleat = new THREE.Mesh(pleatGeo, innerRobeMat);
    pleat.position.set(Math.sin(ang) * 0.31, -0.36, Math.cos(ang) * 0.31);
    pleat.rotation.x = -Math.cos(ang) * 0.22;
    pleat.rotation.z = Math.sin(ang) * 0.22;
    coatTailGroup.add(pleat);
  });

  bodyPivot.add(leftLegPivot, rightLegPivot, skirtBack, coatTailGroup);

  // Upper body pivot (rotates independently toward crosshair when casting in M2+)
  const upperBodyPivot = new THREE.Group();
  upperBodyPivot.position.y = 0.92;
  bodyPivot.add(upperBodyPivot);

  // Torso tunic + gold-embroidered front tabard
  const torsoGeo = track(new THREE.CylinderGeometry(0.24, 0.26, 0.58, 12));
  const torso = new THREE.Mesh(torsoGeo, cloakMat);
  torso.position.y = 0.29;
  torso.castShadow = !isSoftwareGl;
  upperBodyPivot.add(torso);

  const chestSash = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.14, 0.52, 0.04)),
    goldTrimMat
  );
  chestSash.position.set(0, 0.3, 0.24);
  upperBodyPivot.add(chestSash);

  // Leather belt + brass buckle + spell pouch + glowing mana flask
  const belt = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.27, 0.27, 0.095, 14)),
    leatherMat
  );
  belt.position.y = 0.05;
  upperBodyPivot.add(belt);

  const buckle = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.11, 0.1, 0.045)),
    goldTrimMat
  );
  buckle.position.set(0, 0.05, 0.265);
  upperBodyPivot.add(buckle);

  const spellPouch = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.12, 0.15, 0.09)),
    leatherMat
  );
  spellPouch.position.set(-0.27, -0.02, 0.08);
  spellPouch.rotation.z = 0.15;
  upperBodyPivot.add(spellPouch);

  const flaskGroup = new THREE.Group();
  flaskGroup.position.set(0.27, -0.02, 0.1);
  const flaskBody = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 8, 8)), potionMat);
  const flaskNeck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.025, 0.05, 6)), goldTrimMat);
  flaskNeck.position.y = 0.06;
  flaskGroup.add(flaskBody, flaskNeck);
  upperBodyPivot.add(flaskGroup);

  // Layered shoulder mantle + gold collar clasp + short back capelet
  const mantle = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.19, 0.4, 0.28, 14, 1, true)),
    robeMat
  );
  mantle.position.y = 0.48;
  mantle.castShadow = !isSoftwareGl;
  upperBodyPivot.add(mantle);

  const collarRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.2, 0.032, 6, 14)),
    goldTrimMat
  );
  collarRim.rotation.x = Math.PI / 2;
  collarRim.position.y = 0.59;
  upperBodyPivot.add(collarRim);

  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.56, -0.22);
  const capeGeo = track(new THREE.BoxGeometry(0.46, 0.68, 0.04));
  const cape = new THREE.Mesh(capeGeo, cloakMat);
  cape.position.set(0, -0.34, -0.04);
  cape.rotation.x = 0.14;
  cape.castShadow = !isSoftwareGl;
  capePivot.add(cape);
  upperBodyPivot.add(capePivot);

  // Shoulder pauldrons
  const pauldronGeo = track(new THREE.SphereGeometry(0.125, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));
  const pauldronL = new THREE.Mesh(pauldronGeo, cloakMat);
  pauldronL.position.set(-0.29, 0.54, 0);
  pauldronL.rotation.z = 0.45;
  const pauldronR = new THREE.Mesh(pauldronGeo, cloakMat);
  pauldronR.position.set(0.29, 0.54, 0);
  pauldronR.rotation.z = -0.45;
  upperBodyPivot.add(pauldronL, pauldronR);

  // Head + Glowing Eyes + Silver Mage Beard + Curved Wizard Hat
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.76;
  upperBodyPivot.add(headGroup);

  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.175, 14, 12)), skinMat);
  head.castShadow = !isSoftwareGl;
  headGroup.add(head);

  const eyeGeo = track(new THREE.SphereGeometry(0.028, 8, 8));
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.06, 0.025, 0.158);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.06, 0.025, 0.158);
  headGroup.add(eyeL, eyeR);

  // Sculpted silver beard & mustache wisps
  const beardCone = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.105, 0.28, 7)),
    beardMat
  );
  beardCone.position.set(0, -0.14, 0.11);
  beardCone.rotation.x = Math.PI - 0.18;
  headGroup.add(beardCone);

  const brim = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.4, 0.44, 0.038, 18)),
    cloakMat
  );
  brim.position.y = 0.12;
  brim.rotation.x = -0.06;
  brim.scale.set(1.02, 1, 1.08);
  brim.castShadow = !isSoftwareGl;
  headGroup.add(brim);

  const band = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.198, 0.21, 0.06, 14)),
    goldTrimMat
  );
  band.position.y = 0.165;
  headGroup.add(band);

  const hatGem = new THREE.Mesh(
    track(new THREE.OctahedronGeometry(0.042, 0)),
    crystalMat
  );
  hatGem.position.set(0, 0.17, 0.215);
  headGroup.add(hatGem);

  // Two-part curved wizard hat spire
  const lowerCrown = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.11, 0.205, 0.28, 14)),
    robeMat
  );
  lowerCrown.position.set(0, 0.31, -0.02);
  lowerCrown.rotation.x = -0.16;
  lowerCrown.castShadow = !isSoftwareGl;
  headGroup.add(lowerCrown);

  const upperTip = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.112, 0.34, 12)),
    robeMat
  );
  upperTip.position.set(0, 0.55, -0.11);
  upperTip.rotation.x = -0.52;
  upperTip.castShadow = !isSoftwareGl;
  headGroup.add(upperTip);

  // Left & Right Articulated Arms with Flared Sleeves & Gold Trim
  const sleeveGeo = track(new THREE.CylinderGeometry(0.062, 0.11, 0.44, 10));
  const cuffTrimGeo = track(new THREE.TorusGeometry(0.108, 0.016, 6, 12));
  const handGeo = track(new THREE.SphereGeometry(0.062, 8, 8));

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.31, 0.49, 0);
  const leftSleeve = new THREE.Mesh(sleeveGeo, robeMat);
  leftSleeve.position.set(0, -0.2, 0.04);
  leftSleeve.castShadow = !isSoftwareGl;
  const leftCuff = new THREE.Mesh(cuffTrimGeo, goldTrimMat);
  leftCuff.rotation.x = Math.PI / 2;
  leftCuff.position.set(0, -0.41, 0.04);
  const leftHand = new THREE.Mesh(handGeo, bootMat);
  leftHand.position.set(0, -0.44, 0.08);
  leftArmPivot.add(leftSleeve, leftCuff, leftHand);
  upperBodyPivot.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.31, 0.49, 0.02);
  const rightSleeve = new THREE.Mesh(sleeveGeo, robeMat);
  rightSleeve.position.set(0, -0.18, 0.08);
  rightSleeve.rotation.x = -0.35;
  rightSleeve.castShadow = !isSoftwareGl;
  const rightCuff = new THREE.Mesh(cuffTrimGeo, goldTrimMat);
  rightCuff.rotation.x = Math.PI / 2 - 0.35;
  rightCuff.position.set(0, -0.36, 0.16);
  const rightHand = new THREE.Mesh(handGeo, bootMat);
  rightHand.position.set(0, -0.38, 0.21);
  rightArmPivot.add(rightSleeve, rightCuff, rightHand);
  upperBodyPivot.add(rightArmPivot);

  // Ornate Arcane Staff with Twin Crescent Cradle, Glowing Crystal & Orbital Ring
  const staffGroup = new THREE.Group();
  staffGroup.position.set(0.03, -0.38, 0.23);
  staffGroup.rotation.x = 0.35;
  rightArmPivot.add(staffGroup);

  const shaft = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.027, 0.038, 1.72, 8)),
    woodMat
  );
  shaft.position.y = 0.16;
  shaft.castShadow = !isSoftwareGl;
  staffGroup.add(shaft);

  const staffFerrule = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.042, 0.14, 8)),
    goldTrimMat
  );
  staffFerrule.position.y = -0.74;
  staffFerrule.rotation.x = Math.PI;
  staffGroup.add(staffFerrule);

  const gripWrap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8)),
    leatherMat
  );
  gripWrap.position.y = 0.02;
  staffGroup.add(gripWrap);

  const neckCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.058, 0.04, 0.11, 10)),
    goldTrimMat
  );
  neckCollar.position.y = 0.99;
  staffGroup.add(neckCollar);

  const cradleArc = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.15, 0.02, 7, 16, Math.PI * 1.35)),
    goldTrimMat
  );
  cradleArc.position.y = 1.18;
  cradleArc.rotation.z = -Math.PI * 0.18;
  staffGroup.add(cradleArc);

  const staffCrystal = new THREE.Mesh(
    track(new THREE.OctahedronGeometry(0.115, 0)),
    crystalMat
  );
  staffCrystal.position.y = 1.21;
  staffGroup.add(staffCrystal);

  const orbitalRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.17, 0.011, 6, 20)),
    goldTrimMat
  );
  orbitalRing.position.y = 1.21;
  orbitalRing.rotation.x = 1.05;
  staffGroup.add(orbitalRing);

  const staffLight = new THREE.PointLight(0xf59e0b, 1.65, 5.8, 2);
  staffLight.position.y = 1.22;
  staffGroup.add(staffLight);

  let moveSpeedRatio = 0;
  let airborne = false;
  let gaitPhase = 0;
  let targetAimYaw = 0;
  let targetAimPitch = 0;

  const getStaffTipWorldPosition = (out: THREE.Vector3) => {
    staffCrystal.updateWorldMatrix(true, false);
    return staffCrystal.getWorldPosition(out);
  };

  const setMovementState = (speedRatio: number, isAirborne: boolean) => {
    moveSpeedRatio = Math.max(0, Math.min(1.6, speedRatio));
    airborne = isAirborne;
  };

  const setUpperBodyAimYawOffset = (yawOffset: number, pitch: number) => {
    targetAimYaw = yawOffset;
    targetAimPitch = pitch;
  };

  const update = (elapsed: number, delta: number) => {
    staffCrystal.rotation.y += delta * 2.2;
    orbitalRing.rotation.z -= delta * 1.5;
    orbitalRing.rotation.y += delta * 0.9;

    if (moveSpeedRatio > 0.05 && !airborne) {
      gaitPhase += delta * (6.5 + moveSpeedRatio * 4.5);
    }

    let targetBodyY = Math.sin(elapsed * 2.2) * 0.02;
    let targetLegL = 0;
    let targetLegR = 0;
    let targetArmL = -0.08;
    let targetArmR = -0.15;
    let targetPitch = targetAimPitch;
    let targetCapeFlare = 0.08 + Math.sin(elapsed * 2.1) * 0.04;

    if (airborne) {
      targetBodyY = 0.06;
      targetLegL = 0.35;
      targetLegR = -0.28;
      targetArmL = -0.45;
      targetArmR = -0.35;
      targetCapeFlare = 0.42;
    } else if (moveSpeedRatio > 0.06) {
      const stride = Math.sin(gaitPhase) * (0.48 + moveSpeedRatio * 0.25);
      targetBodyY = Math.abs(Math.cos(gaitPhase)) * 0.055 * Math.min(1, moveSpeedRatio);
      targetLegL = stride;
      targetLegR = -stride;
      targetArmL = -stride * 0.55;
      targetArmR = stride * 0.35 - 0.15;
      targetPitch += 0.08 * Math.min(1, moveSpeedRatio);
      targetCapeFlare = 0.2 + 0.16 * Math.min(1.4, moveSpeedRatio) + Math.abs(Math.sin(gaitPhase)) * 0.08;
    }

    bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, targetBodyY, 14, delta);
    leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, targetLegL, 14, delta);
    rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, targetLegR, 14, delta);
    leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, targetArmL, 12, delta);
    rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, targetArmR, 12, delta);
    capePivot.rotation.x = THREE.MathUtils.damp(capePivot.rotation.x, targetCapeFlare, 10, delta);
    coatTailGroup.rotation.x = THREE.MathUtils.damp(coatTailGroup.rotation.x, targetCapeFlare * 0.35, 10, delta);

    upperBodyPivot.rotation.y = THREE.MathUtils.damp(upperBodyPivot.rotation.y, targetAimYaw, 14, delta);
    upperBodyPivot.rotation.x = THREE.MathUtils.damp(upperBodyPivot.rotation.x, targetPitch, 14, delta);
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
  };

  return {
    root,
    upperBodyPivot,
    getStaffTipWorldPosition,
    setMovementState,
    setUpperBodyAimYawOffset,
    update,
    dispose,
  };
}
