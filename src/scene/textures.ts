import * as THREE from 'three';

/**
 * Procedural PBR CanvasTexture generators (zero external file / 404 dependencies).
 */

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface HardwoodTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates high-resolution NBA maple hardwood court plank albedo, bump, and roughness maps.
 */
export function createHardwoodTextures(maxAnisotropy: number): HardwoodTextures {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const rand = seededRandom(4211);

  // Base warm maple fill
  ctx.fillStyle = '#9c7348';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#585858';
  rCtx.fillRect(0, 0, size, size);

  const plankRows = 24;
  const plankH = size / plankRows;

  for (let row = 0; row < plankRows; row++) {
    const y = row * plankH;
    let x = -(rand() * 140);

    while (x < size) {
      const plankW = 140 + rand() * 190;
      // Rich natural maple shade variation (warm golden tan to muted honey-oak)
      const tone = rand();
      const r = Math.round(146 + (tone - 0.5) * 34);
      const g = Math.round(108 + (tone - 0.5) * 28);
      const b = Math.round(68 + (tone - 0.5) * 20);

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, plankW, plankH);

      // Per-plank subtle roughness variation for realistic hardwood sheen
      const roughVal = Math.round(68 + rand() * 34);
      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rCtx.fillRect(x, y, plankW, plankH);

      // Fine longitudinal wood grain lines
      const grainLines = 6 + Math.floor(rand() * 6);
      for (let gIdx = 0; gIdx < grainLines; gIdx++) {
        const gy = y + 3 + rand() * (plankH - 6);
        const alpha = 0.04 + rand() * 0.06;
        ctx.strokeStyle =
          rand() > 0.45 ? `rgba(72,44,20,${alpha})` : `rgba(225,190,140,${alpha * 0.7})`;
        ctx.lineWidth = 0.8 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(
          x + plankW * 0.33,
          gy + (rand() - 0.5) * 3,
          x + plankW * 0.66,
          gy + (rand() - 0.5) * 3,
          x + plankW,
          gy
        );
        ctx.stroke();

        bCtx.strokeStyle = `rgba(110,110,110,${alpha * 1.4})`;
        bCtx.lineWidth = 1;
        bCtx.beginPath();
        bCtx.moveTo(x, gy);
        bCtx.lineTo(x + plankW, gy);
        bCtx.stroke();
      }

      // Plank seams (subtle dark bevel grooves)
      ctx.strokeStyle = 'rgba(42, 26, 12, 0.36)';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(x + 0.5, y + 0.5, plankW - 1, plankH - 1);

      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 1.5;
      bCtx.strokeRect(x + 0.5, y + 0.5, plankW - 1, plankH - 1);

      rCtx.strokeStyle = '#b0b0b0';
      rCtx.lineWidth = 1.5;
      rCtx.strokeRect(x + 0.5, y + 0.5, plankW - 1, plankH - 1);

      x += plankW;
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 4);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 4);
  roughnessMap.anisotropy = maxAnisotropy;

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export interface BasketballTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

const ASSET_PG_FACE = '/src/assets/images/pg_face_albedo_1797276035393.jpg';
const ASSET_PRO_SKIN = '/src/assets/images/pro_skin_albedo_1797276037466.jpg';
const ASSET_BALL_LEATHER = '/src/assets/images/pro_ball_leather_1797276036956.jpg';
const ASSET_JERSEY_MESH = '/src/assets/images/pro_jersey_mesh_1797276040644.jpg';

function loadImg(src: string, onLoad: (img: HTMLImageElement) => void): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => onLoad(img);
  img.src = src;
}

/**
 * Generates authentic pebbled pro NBA leather basketball albedo + high-detail pebble bump maps
 * composited from photorealistic leather macro photography + recessed black rubber channels.
 */
export function createBasketballTextures(maxAnisotropy: number): BasketballTextures {
  const w = 1024;
  const h = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const drawChannels = (c: CanvasRenderingContext2D, stroke: string, lineW: number) => {
    c.strokeStyle = stroke;
    c.lineWidth = lineW;
    c.lineCap = 'round';

    // Equator seam
    c.beginPath();
    c.moveTo(0, h / 2);
    c.lineTo(w, h / 2);
    c.stroke();

    // Two primary vertical meridian seams
    c.beginPath();
    c.moveTo(w * 0.25, 0);
    c.lineTo(w * 0.25, h);
    c.moveTo(w * 0.75, 0);
    c.lineTo(w * 0.75, h);
    c.stroke();

    // Signature curved side-panel basketball ribs
    c.beginPath();
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const x = t * w;
      const y = h * 0.5 + Math.sin(t * Math.PI * 2) * (h * 0.31);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();

    c.beginPath();
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const x = t * w;
      const y = h * 0.5 - Math.sin(t * Math.PI * 2) * (h * 0.31);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  };

  const renderFallback = () => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#be4c19');
    grad.addColorStop(0.5, '#cf5921');
    grad.addColorStop(1, '#b54414');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    bCtx.fillStyle = '#7c7c7c';
    bCtx.fillRect(0, 0, w, h);

    const rand = seededRandom(2026);
    for (let i = 0; i < 14000; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const pr = 0.9 + rand() * 1.1;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(255, 165, 96, 0.14)' : 'rgba(84, 28, 6, 0.18)';
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = bright ? 'rgba(215,215,215,0.45)' : 'rgba(65,65,65,0.35)';
      bCtx.beginPath();
      bCtx.arc(px, py, pr, 0, Math.PI * 2);
      bCtx.fill();
    }

    drawChannels(ctx, '#181412', 7.5);
    drawChannels(bCtx, '#151515', 9.5);
  };

  renderFallback();

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  // Upgrade seamlessly with photorealistic pebbled leather macro image
  loadImg(ASSET_BALL_LEATHER, (img) => {
    // Tile 2x1 so pebbles stay crisp and realistic at close-up hand-contact range
    ctx.drawImage(img, 0, 0, w * 0.5, h);
    ctx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    // Subtle dark rubber channel shadow + crisp black channels
    drawChannels(ctx, 'rgba(18, 12, 10, 0.45)', 12.0);
    drawChannels(ctx, '#151210', 7.5);

    // Derive crisp luminance bump map directly from the real pebbled leather photo
    bCtx.filter = 'grayscale(100%) contrast(165%)';
    bCtx.drawImage(img, 0, 0, w * 0.5, h);
    bCtx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    bCtx.filter = 'none';
    drawChannels(bCtx, '#0d0d0d', 10.5);

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
  });

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Generates photorealistic pro NBA #13 athletic mesh jersey texture (Paul George style)
 * composited over real breathable micro-perforated knit jersey fabric photography.
 */
export function createJerseyTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const paintOverlay = () => {
    // Side piping (u=0, u=0.5 flanks)
    const drawSideStripe = (cx: number) => {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx - 10, 0, 20, h);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(cx - 14, 0, 3.5, h);
      ctx.fillRect(cx + 10.5, 0, 3.5, h);
    };
    drawSideStripe(0);
    drawSideStripe(w);
    drawSideStripe(w * 0.5);

    // V-neck collar & bottom hem athletic trim
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 14, w, 4);
    ctx.fillStyle = '#0d121c';
    ctx.fillRect(0, h - 12, w, 12);

    // Front chest (+Z => u=0.75 after torsoGeo.rotateY(PI/2)) and Back (-Z => u=0.25)
    const drawFrontBack = (cx: number, isFront: boolean) => {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (isFront) {
        ctx.fillStyle = '#f1f5f9';
        ctx.font = '700 34px "Barlow Condensed", sans-serif';
        ctx.fillText('LOS ANGELES', cx, 142);
      } else {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 30px "Barlow Condensed", sans-serif';
        ctx.fillText('GEORGE', cx, 126);
      }

      // Authentic stitched tackle-twill #13 numbering
      ctx.font = '700 148px "Barlow Condensed", sans-serif';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#dc2626';
      ctx.strokeText('13', cx, isFront ? 270 : 262);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText('13', cx, isFront ? 270 : 262);
      ctx.restore();
    };

    drawFrontBack(w * 0.75, true);
    drawFrontBack(w * 0.25, false);
  };

  // Immediate fallback while mesh texture decodes
  ctx.fillStyle = '#141c2b';
  ctx.fillRect(0, 0, w, h);
  paintOverlay();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  loadImg(ASSET_JERSEY_MESH, (img) => {
    // Tile 2x1 so micro-mesh perforations look razor-real on the torso
    ctx.drawImage(img, 0, 0, w * 0.5, h);
    ctx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    // Subtle authentic garment chest & torso ambient depth
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(10, 14, 24, 0.28)');
    shade.addColorStop(0.5, 'rgba(20, 28, 44, 0.08)');
    shade.addColorStop(1, 'rgba(6, 9, 16, 0.36)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    paintOverlay();
    texture.needsUpdate = true;
  });

  return texture;
}

/**
 * Breathable dark navy athletic mesh texture for the basketball shorts.
 */
export function createShortsMeshTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#131a28';
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = maxAnisotropy;

  loadImg(ASSET_JERSEY_MESH, (img) => {
    ctx.drawImage(img, 0, 0, size, size);
    ctx.fillStyle = 'rgba(8, 12, 20, 0.22)';
    ctx.fillRect(0, 0, size, size);
    texture.needsUpdate = true;
  });

  return texture;
}

/**
 * Photorealistic seamless human athletic skin albedo texture (warm medium-brown with fine pores)
 * matching Paul George's complexion across arms, sculpted hands, neck, and legs.
 */
export function createProSkinTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#9c6244';
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = maxAnisotropy;

  loadImg(ASSET_PRO_SKIN, (img) => {
    ctx.drawImage(img, 0, 0, size, size);
    texture.needsUpdate = true;
  });

  return texture;
}

/**
 * Soft radial contact shadow texture for grounding sneakers and basketball cleanly on hardwood.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(6, 7, 10, 0.72)');
  grad.addColorStop(0.5, 'rgba(6, 7, 10, 0.34)');
  grad.addColorStop(1, 'rgba(6, 7, 10, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  return texture;
}

/**
 * Generates a photogrammetry-grade NBA player face & low-fade scalp equirectangular texture
 * mapped to sculpted SphereGeometry UVs (u=0.25 => +Z front face, v=0.5 => brow/eye equator).
 * Composites the Nano Banana photorealistic Paul George face albedo seamlessly onto the front face
 * with feathered alpha blending into matching athletic skin and dark short-tapered buzzed scalp.
 */
export function createRealisticPGFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const paintBaseHead = () => {
    // Base matching athletic warm medium-brown skin matching pg_face_albedo edge tone (#995e42)
    const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
    skinGrad.addColorStop(0.0, '#141212');
    skinGrad.addColorStop(0.24, '#1b1615');
    skinGrad.addColorStop(0.32, '#995e42');
    skinGrad.addColorStop(0.76, '#955a3f');
    skinGrad.addColorStop(1.0, '#78462f');
    ctx.fillStyle = skinGrad;
    ctx.fillRect(0, 0, w, h);

    // Realistic NBA low-taper fade on back & sides of cranium (u=0.5..1.0 and upper crown)
    ctx.fillStyle = '#141212';
    ctx.fillRect(0, 0, w, h * 0.25);

    const backFade = ctx.createLinearGradient(0, h * 0.22, 0, h * 0.72);
    backFade.addColorStop(0.0, 'rgba(18, 16, 16, 0.98)');
    backFade.addColorStop(0.55, 'rgba(22, 18, 18, 0.94)');
    backFade.addColorStop(0.82, 'rgba(42, 30, 26, 0.55)');
    backFade.addColorStop(1.0, 'rgba(150, 92, 66, 0.0)');
    ctx.fillStyle = backFade;
    ctx.fillRect(w * 0.45, h * 0.2, w * 0.55, h * 0.54);
    ctx.fillRect(0, h * 0.2, w * 0.07, h * 0.42);
  };

  paintBaseHead();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  // Composite photorealistic Nano Banana PG face albedo seamlessly onto front +Z hemisphere
  loadImg(ASSET_PG_FACE, (img) => {
    paintBaseHead();

    // Offscreen feathered mask calibrated to SphereGeometry equirectangular aspect (2:1)
    const fw = 456;
    const fh = 336;
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = fw;
    faceCanvas.height = fh;
    const fCtx = faceCanvas.getContext('2d')!;

    // Crop slightly inward from flat studio margins so facial features span natural front longitude
    const sx = img.width * 0.05;
    const sw = img.width * 0.9;
    const sy = img.height * 0.04;
    const sh = img.height * 0.93;
    fCtx.drawImage(img, sx, sy, sw, sh, 0, 0, fw, fh);

    // Soft elliptical edge feather so cheeks, beard & hairline blend seamlessly into the skull
    fCtx.globalCompositeOperation = 'destination-in';
    const mask = fCtx.createRadialGradient(
      fw * 0.5,
      fh * 0.5,
      fw * 0.34,
      fw * 0.5,
      fh * 0.5,
      fw * 0.52
    );
    mask.addColorStop(0.0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.78, 'rgba(255,255,255,0.98)');
    mask.addColorStop(1.0, 'rgba(255,255,255,0)');
    fCtx.fillStyle = mask;
    fCtx.fillRect(0, 0, fw, fh);

    // Center precisely on u=0.25 (+Z front center)
    const destX = w * 0.25 - fw * 0.5;
    const destY = h * 0.175;
    ctx.drawImage(faceCanvas, destX, destY, fw, fh);

    // Subtle crisp buzzed fade grain on upper crown so top of head has authentic hair texture
    const rand = seededRandom(77);
    for (let i = 0; i < 6500; i++) {
      const gx = rand() * w;
      const gy = rand() * h * 0.26;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(42, 36, 34, 0.24)' : 'rgba(10, 8, 8, 0.3)';
      ctx.fillRect(gx, gy, 2, 2);
    }

    texture.needsUpdate = true;
  });

  return texture;
}


