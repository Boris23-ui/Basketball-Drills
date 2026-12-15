import * as THREE from 'three';
import { DribblePose, BALL_RADIUS } from '../engine/biomechanics';
import { createContactShadowTexture, createHardwoodTextures } from './textures';

export interface CourtEnvironmentHandle {
  group: THREE.Group;
  updateGrounding: (pose: DribblePose, timingPulse: number, timingColorHex: number) => void;
  dispose: () => void;
}

/**
 * Builds the minimalist NBA training facility hardwood floor, subtle arena architecture,
 * balanced 3-point warm/cool lighting rig, and dynamic floor impact / contact shadow system.
 */
export function createCourtEnvironment(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): CourtEnvironmentHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Deep arena studio backdrop with matched exponential fog
  scene.background = new THREE.Color(0x0b0e14);
  scene.fog = new THREE.FogExp2(0x0b0e14, 0.068);

  // 1. Pro Maple Hardwood Court Floor (Nano Banana photogrammetry + satin clearcoat varnish)
  const hardwood = createHardwoodTextures(maxAnisotropy);
  const floorGeo = new THREE.PlaneGeometry(24, 24);
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: hardwood.map,
    bumpMap: hardwood.bumpMap,
    bumpScale: 0.0065,
    roughnessMap: hardwood.roughnessMap,
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.02,
    clearcoat: isSoftwareGl ? 0.08 : 0.14,
    clearcoatRoughness: 0.48,
    envMapIntensity: 0.3,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  disposables.push(hardwood, floorGeo, floorMat);

  // 2. Crisp Painted Pro Court Markings (offset y = 0.004 + polygonOffset to prevent Z-fighting)
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.55,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const accentLineMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.48,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Training center circle ring around the athlete
  const trainingRingGeo = new THREE.RingGeometry(1.78, 1.83, 72);
  const trainingRing = new THREE.Mesh(trainingRingGeo, lineMat);
  trainingRing.rotation.x = -Math.PI / 2;
  trainingRing.position.y = 0.004;
  trainingRing.receiveShadow = true;
  group.add(trainingRing);

  // Subtle free-throw / top-of-key court reference arc behind player
  const keyArcGeo = new THREE.RingGeometry(3.45, 3.51, 80, 1, Math.PI * 0.15, Math.PI * 0.7);
  const keyArc = new THREE.Mesh(keyArcGeo, lineMat);
  keyArc.rotation.x = -Math.PI / 2;
  keyArc.position.set(0, 0.004, 1.4);
  group.add(keyArc);

  // Subtle orange center hash marks framing the athlete's lateral stance width
  const hashGeo = new THREE.PlaneGeometry(0.045, 0.28);
  const leftHash = new THREE.Mesh(hashGeo, accentLineMat);
  leftHash.rotation.x = -Math.PI / 2;
  leftHash.position.set(0.62, 0.005, 0.03);
  const rightHash = new THREE.Mesh(hashGeo, accentLineMat);
  rightHash.rotation.x = -Math.PI / 2;
  rightHash.position.set(-0.62, 0.005, 0.03);
  group.add(leftHash, rightHash);

  disposables.push(lineMat, accentLineMat, trainingRingGeo, keyArcGeo, hashGeo);

  // 3. Minimalist Architectural Training Studio Backdrop (clean dark acoustic columns far behind)
  const columnMat = new THREE.MeshStandardMaterial({
    color: 0x151a24,
    roughness: 0.82,
    metalness: 0.12,
  });
  const stripMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.42,
  });
  const colGeo = new THREE.BoxGeometry(0.32, 6.2, 0.32);
  const stripGeo = new THREE.PlaneGeometry(0.025, 3.8);

  const colPositions = [-5.4, -2.8, 2.8, 5.4];
  colPositions.forEach((cx) => {
    const col = new THREE.Mesh(colGeo, columnMat);
    col.position.set(cx, 3.1, -6.2);
    group.add(col);

    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(cx, 2.5, -6.03);
    group.add(strip);
  });

  // Low dark matte arena perimeter baseboard
  const baseWallGeo = new THREE.BoxGeometry(16, 0.48, 0.25);
  const baseWall = new THREE.Mesh(baseWallGeo, columnMat);
  baseWall.position.set(0, 0.24, -6.3);
  group.add(baseWall);
  disposables.push(columnMat, stripMat, colGeo, stripGeo, baseWallGeo);

  // 4. Contact Shadows & Dynamic Bounce Impact Sweet-Spot Ring
  const contactTex = createContactShadowTexture();
  const contactMatFoot = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const contactMatBall = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  const footShadowGeo = new THREE.CircleGeometry(0.11, 24);
  footShadowGeo.scale(1.0, 2.05, 1.0);
  const leftFootShadow = new THREE.Mesh(footShadowGeo, contactMatFoot);
  leftFootShadow.rotation.order = 'YXZ';
  leftFootShadow.rotation.x = -Math.PI / 2;
  leftFootShadow.position.y = 0.008;
  const rightFootShadow = new THREE.Mesh(footShadowGeo, contactMatFoot);
  rightFootShadow.rotation.order = 'YXZ';
  rightFootShadow.rotation.x = -Math.PI / 2;
  rightFootShadow.position.y = 0.008;

  const ballShadowGeo = new THREE.CircleGeometry(0.2, 24);
  const ballShadow = new THREE.Mesh(ballShadowGeo, contactMatBall);
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.01;

  // Sweet-spot target ring directly between the athlete's legs
  const targetRingGeo = new THREE.RingGeometry(0.115, 0.135, 48);
  const targetRingMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const targetRing = new THREE.Mesh(targetRingGeo, targetRingMat);
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.position.set(0, 0.011, 0.03);

  // Expanding bounce impact shockwave ring
  const pulseRingGeo = new THREE.RingGeometry(0.12, 0.155, 48);
  const pulseRingMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const pulseRing = new THREE.Mesh(pulseRingGeo, pulseRingMat);
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.set(0, 0.012, 0.03);

  group.add(leftFootShadow, rightFootShadow, ballShadow, targetRing, pulseRing);
  disposables.push(
    contactTex,
    contactMatFoot,
    contactMatBall,
    footShadowGeo,
    ballShadowGeo,
    targetRingGeo,
    targetRingMat,
    pulseRingGeo,
    pulseRingMat
  );

  // 5. High-Contrast Cycles-Style Studio Softbox Rig for White-Model ("白模") Sculptural Shading
  // Low ambient hemisphere so sculpted curves (head, bust, midriff, glutes, quads, calves) cast rich midtones!
  const hemiLight = new THREE.HemisphereLight(0xb8c8e2, 0x3b3026, 0.34);
  scene.add(hemiLight);

  // Dominant upper-right 45° studio softbox key light (creates crisp light-to-shadow sculptural modeling)
  const keyLight = new THREE.DirectionalLight(0xfffaf4, 2.35);
  keyLight.position.set(3.8, 5.4, 3.0);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 16;
    const d = 2.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  // Clean cool studio edge-separation rim light from rear-left
  const rimLight = new THREE.DirectionalLight(0x9bc4ff, 0.85);
  rimLight.position.set(-3.6, 3.8, -3.4);
  scene.add(rimLight);

  // Subtle neutral shadow-side bounce fill (keeps dark studio shadows silky slate-grey without washing out form)
  const fillLight = new THREE.DirectionalLight(0xdce4f0, 0.2);
  fillLight.position.set(-3.8, 2.2, 2.6);
  scene.add(fillLight);

  scene.add(group);

  const updateGrounding = (
    pose: DribblePose,
    timingPulse: number,
    timingColorHex: number
  ) => {
    leftFootShadow.position.x = pose.leftAnkle.x + Math.sin(pose.leftFootYaw) * 0.075;
    leftFootShadow.position.z = pose.leftAnkle.z + Math.cos(pose.leftFootYaw) * 0.075;
    leftFootShadow.rotation.y = pose.leftFootYaw;

    rightFootShadow.position.x = pose.rightAnkle.x + Math.sin(pose.rightFootYaw) * 0.075;
    rightFootShadow.position.z = pose.rightAnkle.z + Math.cos(pose.rightFootYaw) * 0.075;
    rightFootShadow.rotation.y = pose.rightFootYaw;

    // Ball contact shadow shrinks & darkens as ball approaches hardwood
    const heightAboveFloor = Math.max(0, pose.ballPos.y - BALL_RADIUS);
    const heightFactor = Math.max(0, 1 - heightAboveFloor / 0.85);
    ballShadow.position.x = pose.ballPos.x;
    ballShadow.position.z = pose.ballPos.z;
    const shadowScale = 0.65 + (1 - heightFactor) * 0.72;
    ballShadow.scale.set(shadowScale, shadowScale, 1);
    contactMatBall.opacity = 0.14 + heightFactor * 0.55;

    // Sweet-spot ring responds subtly to natural bounce impact AND user Sync Beat feedback
    const activePulse = Math.max(pose.impactIntensity, timingPulse);
    if (timingPulse > 0.02) {
      pulseRingMat.color.setHex(timingColorHex);
      targetRingMat.color.setHex(timingColorHex);
    } else {
      pulseRingMat.color.setHex(0xf97316);
      targetRingMat.color.setHex(0xf97316);
    }

    targetRingMat.opacity = 0.34 + activePulse * 0.56;
    const expand = 1 + (1 - activePulse) * 1.45;
    pulseRing.scale.set(expand, expand, 1);
    pulseRingMat.opacity = activePulse * 0.72;
  };

  return {
    group,
    updateGrounding,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
