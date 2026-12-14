import * as THREE from 'three';

/**
 * Photogrammetry-backed Nano Banana PBR CanvasTexture pipeline with instant procedural
 * fallbacks and derived high-detail bump & roughness maps for skin, dorsal/palmar hands,
 * fingernails, leg musculature, compression knit, ribbed crew socks, engineered sneaker mesh,
 * pro #13 uniform mesh, pebbled leather basketball, and northern hard maple court planks.
 */

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

export type HardwoodTextures = PbrTextureSet;

export interface BasketballTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

const ASSET_PG_FACE = '/src/assets/images/pg_face_albedo_1797276035393.jpg';
const ASSET_PRO_SKIN = '/src/assets/images/pro_skin_albedo_1797276037466.jpg';
const ASSET_LEG_SKIN = '/src/assets/images/pro_leg_skin_albedo.jpg';
const ASSET_HAND_DORSAL = '/src/assets/images/pro_hand_dorsal_albedo.jpg';
const ASSET_HAND_PALMAR = '/src/assets/images/pro_hand_palmar_albedo.jpg';
const ASSET_COMPRESSION_KNIT = '/src/assets/images/pro_compression_knit_albedo.jpg';
const ASSET_SOCK_KNIT = '/src/assets/images/pro_sock_knit_albedo.jpg';
const ASSET_SNEAKER_MESH = '/src/assets/images/pro_sneaker_mesh_albedo.jpg';
const ASSET_HARDWOOD_MAPLE = '/src/assets/images/pro_hardwood_maple_albedo.jpg';
const ASSET_BALL_LEATHER = '/src/assets/images/pro_ball_leather_1797276036956.jpg';
const ASSET_JERSEY_MESH = '/src/assets/images/pro_jersey_mesh_1797276040644.jpg';

function loadImg(src: string, onLoad: (img: HTMLImageElement) => void): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => onLoad(img);
  img.src = src;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
}

function configureRepeat(
  tex: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isColor = false
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates high-resolution NBA northern hard maple court plank albedo, bump, and roughness maps,
 * upgraded seamlessly with Nano Banana orthographic maple court photogrammetry.
 */
export function createHardwoodTextures(maxAnisotropy: number): HardwoodTextures {
  const size = 1024;
  const [colorCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  const rand = seededRandom(4211);

  ctx.fillStyle = '#9c7348';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5c5c5c';
  rCtx.fillRect(0, 0, size, size);

  const plankRows = 24;
  const plankH = size / plankRows;

  for (let row = 0; row < plankRows; row++) {
    const y = row * plankH;
    let x = -(rand() * 140);

    while (x < size) {
      const plankW = 140 + rand() * 190;
      const tone = rand();
      const r = Math.round(146 + (tone - 0.5) * 34);
      const g = Math.round(108 + (tone - 0.5) * 28);
      const b = Math.round(68 + (tone - 0.5) * 20);

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, plankW, plankH);

      const roughVal = Math.round(66 + rand() * 32);
      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rCtx.fillRect(x, y, plankW, plankH);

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

  const map = configureRepeat(new THREE.CanvasTexture(colorCanvas), 5, 5, maxAnisotropy, true);
  const bumpMap = configureRepeat(new THREE.CanvasTexture(bumpCanvas), 5, 5, maxAnisotropy);
  const roughnessMap = configureRepeat(new THREE.CanvasTexture(roughCanvas), 5, 5, maxAnisotropy);

  loadImg(ASSET_HARDWOOD_MAPLE, (img) => {
    ctx.drawImage(img, 0, 0, size, size);
    // Subtle warm arena maple varnish enrichment so sneakers & shadows pop cleanly
    ctx.fillStyle = 'rgba(58, 36, 16, 0.14)';
    ctx.fillRect(0, 0, size, size);

    bCtx.filter = 'grayscale(100%) contrast(165%)';
    bCtx.drawImage(img, 0, 0, size, size);
    bCtx.filter = 'none';

    // Satin court finish: grain highs are smooth (~0.32), plank bevel seams slightly rougher (~0.65)
    rCtx.filter = 'grayscale(100%) invert(100%) brightness(64%) contrast(135%)';
    rCtx.drawImage(img, 0, 0, size, size);
    rCtx.filter = 'none';

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Generates authentic pebbled pro NBA leather basketball albedo, bump, and roughness maps
 * composited from Nano Banana leather macro photography + recessed black rubber channels.
 */
export function createBasketballTextures(maxAnisotropy: number): BasketballTextures {
  const w = 1024;
  const h = 512;

  const [colorCanvas, ctx] = makeCanvas(w, h);
  const [bumpCanvas, bCtx] = makeCanvas(w, h);
  const [roughCanvas, rCtx] = makeCanvas(w, h);

  const drawChannels = (c: CanvasRenderingContext2D, stroke: string, lineW: number) => {
    c.strokeStyle = stroke;
    c.lineWidth = lineW;
    c.lineCap = 'round';

    c.beginPath();
    c.moveTo(0, h / 2);
    c.lineTo(w, h / 2);
    c.stroke();

    c.beginPath();
    c.moveTo(w * 0.25, 0);
    c.lineTo(w * 0.25, h);
    c.moveTo(w * 0.75, 0);
    c.lineTo(w * 0.75, h);
    c.stroke();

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
    rCtx.fillStyle = '#888888';
    rCtx.fillRect(0, 0, w, h);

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
    drawChannels(rCtx, '#b8b8b8', 9.5);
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

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  loadImg(ASSET_BALL_LEATHER, (img) => {
    ctx.drawImage(img, 0, 0, w * 0.5, h);
    ctx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    drawChannels(ctx, 'rgba(18, 12, 10, 0.45)', 12.0);
    drawChannels(ctx, '#151210', 7.5);

    bCtx.filter = 'grayscale(100%) contrast(170%)';
    bCtx.drawImage(img, 0, 0, w * 0.5, h);
    bCtx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    bCtx.filter = 'none';
    drawChannels(bCtx, '#0d0d0d', 10.5);

    // Polished leather pebble crowns have lower roughness (~0.38); recessed valleys & rubber channels are matte (~0.78)
    rCtx.filter = 'grayscale(100%) invert(100%) brightness(82%) contrast(145%)';
    rCtx.drawImage(img, 0, 0, w * 0.5, h);
    rCtx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    rCtx.filter = 'none';
    drawChannels(rCtx, '#c4c4c4', 9.5);

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Generates photorealistic pro NBA #13 athletic mesh jersey PBR textures (albedo, bump, roughness)
 * composited over real breathable micro-perforated knit jersey fabric photography.
 */
export function createJerseyTextures(maxAnisotropy: number): PbrTextureSet {
  const w = 1024;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const [bumpCanvas, bCtx] = makeCanvas(w, h);
  const [roughCanvas, rCtx] = makeCanvas(w, h);

  const paintOverlay = (target: CanvasRenderingContext2D, mode: 'color' | 'bump' | 'rough') => {
    const drawSideStripe = (cx: number) => {
      target.fillStyle = mode === 'color' ? '#dc2626' : mode === 'bump' ? '#b8b8b8' : '#707070';
      target.fillRect(cx - 10, 0, 20, h);
      target.fillStyle = mode === 'color' ? '#f8fafc' : mode === 'bump' ? '#d0d0d0' : '#686868';
      target.fillRect(cx - 14, 0, 3.5, h);
      target.fillRect(cx + 10.5, 0, 3.5, h);
    };
    drawSideStripe(0);
    drawSideStripe(w);
    drawSideStripe(w * 0.5);

    // V-neck collar & bottom hem athletic trim
    target.fillStyle = mode === 'color' ? '#dc2626' : mode === 'bump' ? '#c8c8c8' : '#6e6e6e';
    target.fillRect(0, 0, w, 14);
    target.fillStyle = mode === 'color' ? '#f8fafc' : mode === 'bump' ? '#dcdcdc' : '#666666';
    target.fillRect(0, 14, w, 4);
    target.fillStyle = mode === 'color' ? '#0d121c' : mode === 'bump' ? '#707070' : '#969696';
    target.fillRect(0, h - 12, w, 12);

    const drawFrontBack = (cx: number, isFront: boolean) => {
      target.save();
      target.textAlign = 'center';
      target.textBaseline = 'middle';

      if (isFront) {
        target.fillStyle = mode === 'color' ? '#f1f5f9' : mode === 'bump' ? '#e2e2e2' : '#585858';
        target.font = '700 34px "Barlow Condensed", sans-serif';
        target.fillText('LOS ANGELES', cx, 142);
      } else {
        target.fillStyle = mode === 'color' ? '#e2e8f0' : mode === 'bump' ? '#e2e2e2' : '#585858';
        target.font = '700 30px "Barlow Condensed", sans-serif';
        target.fillText('GEORGE', cx, 126);
      }

      // Stitched tackle-twill #13 numbering (satin-twill lower roughness & raised stitch bump)
      target.font = '700 148px "Barlow Condensed", sans-serif';
      target.lineWidth = 8;
      target.strokeStyle = mode === 'color' ? '#dc2626' : mode === 'bump' ? '#f0f0f0' : '#4e4e4e';
      target.strokeText('13', cx, isFront ? 270 : 262);
      target.fillStyle = mode === 'color' ? '#f8fafc' : mode === 'bump' ? '#d8d8d8' : '#555555';
      target.fillText('13', cx, isFront ? 270 : 262);
      target.restore();
    };

    drawFrontBack(w * 0.75, true);
    drawFrontBack(w * 0.25, false);
  };

  ctx.fillStyle = '#141c2b';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, w, h);

  paintOverlay(ctx, 'color');
  paintOverlay(bCtx, 'bump');
  paintOverlay(rCtx, 'rough');

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  loadImg(ASSET_JERSEY_MESH, (img) => {
    ctx.drawImage(img, 0, 0, w * 0.5, h);
    ctx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(10, 14, 24, 0.26)');
    shade.addColorStop(0.5, 'rgba(20, 28, 44, 0.08)');
    shade.addColorStop(1, 'rgba(6, 9, 16, 0.34)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    paintOverlay(ctx, 'color');

    bCtx.filter = 'grayscale(100%) contrast(175%)';
    bCtx.drawImage(img, 0, 0, w * 0.5, h);
    bCtx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    bCtx.filter = 'none';
    paintOverlay(bCtx, 'bump');

    rCtx.filter = 'grayscale(100%) invert(100%) brightness(88%) contrast(125%)';
    rCtx.drawImage(img, 0, 0, w * 0.5, h);
    rCtx.drawImage(img, w * 0.5, 0, w * 0.5, h);
    rCtx.filter = 'none';
    paintOverlay(rCtx, 'rough');

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Pro NBA breathable mesh basketball shorts PBR set with authentic matching
 * crimson-and-white side-panel athletic piping and bottom hem trim.
 */
export function createShortsTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  const paintShortsTrim = (target: CanvasRenderingContext2D, mode: 'color' | 'bump' | 'rough') => {
    // Lateral side stripe (outer thigh seam at u = 0 / 1)
    const drawPanelStripe = (cx: number) => {
      target.fillStyle = mode === 'color' ? '#dc2626' : mode === 'bump' ? '#c6c6c6' : '#6c6c6c';
      target.fillRect(cx - 11, 0, 22, size);
      target.fillStyle = mode === 'color' ? '#f8fafc' : mode === 'bump' ? '#dedede' : '#606060';
      target.fillRect(cx - 15, 0, 4, size);
      target.fillRect(cx + 11, 0, 4, size);
    };
    drawPanelStripe(0);
    drawPanelStripe(size);

    // Bottom leg opening crimson/white NBA pro trim (near y = 0 => top of shortsLeg Lathe at v ~ 1.0)
    target.fillStyle = mode === 'color' ? '#dc2626' : mode === 'bump' ? '#cacaca' : '#6a6a6a';
    target.fillRect(0, 0, size, 16);
    target.fillStyle = mode === 'color' ? '#f8fafc' : mode === 'bump' ? '#e2e2e2' : '#5e5e5e';
    target.fillRect(0, 16, size, 5);
  };

  ctx.fillStyle = '#131a28';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, size, size);
  paintShortsTrim(ctx, 'color');
  paintShortsTrim(bCtx, 'bump');
  paintShortsTrim(rCtx, 'rough');

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  loadImg(ASSET_JERSEY_MESH, (img) => {
    ctx.drawImage(img, 0, 0, size, size);
    ctx.fillStyle = 'rgba(8, 12, 20, 0.22)';
    ctx.fillRect(0, 0, size, size);
    paintShortsTrim(ctx, 'color');

    bCtx.filter = 'grayscale(100%) contrast(175%)';
    bCtx.drawImage(img, 0, 0, size, size);
    bCtx.filter = 'none';
    paintShortsTrim(bCtx, 'bump');

    rCtx.filter = 'grayscale(100%) invert(100%) brightness(88%) contrast(125%)';
    rCtx.drawImage(img, 0, 0, size, size);
    rCtx.filter = 'none';
    paintShortsTrim(rCtx, 'rough');

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Clean unstriped breathable navy athletic mesh PBR set for the basketball shorts pelvis/waist
 * (avoids vertical seam stripes across the center front crotch).
 */
export function createShortsWaistTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#131a28';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  const map = configureRepeat(new THREE.CanvasTexture(canvas), 2, 1, maxAnisotropy, true);
  const bumpMap = configureRepeat(new THREE.CanvasTexture(bumpCanvas), 2, 1, maxAnisotropy);
  const roughnessMap = configureRepeat(new THREE.CanvasTexture(roughCanvas), 2, 1, maxAnisotropy);

  loadImg(ASSET_JERSEY_MESH, (img) => {
    ctx.drawImage(img, 0, 0, size, size);
    ctx.fillStyle = 'rgba(8, 12, 20, 0.22)';
    ctx.fillRect(0, 0, size, size);

    bCtx.filter = 'grayscale(100%) contrast(175%)';
    bCtx.drawImage(img, 0, 0, size, size);
    bCtx.filter = 'none';

    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);
    rCtx.save();
    rCtx.globalAlpha = 0.28;
    rCtx.filter = 'grayscale(100%) invert(100%) contrast(125%)';
    rCtx.drawImage(img, 0, 0, size, size);
    rCtx.restore();

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Nano Banana photorealistic NBA leg & arm skin PBR texture set (albedo + pore/micro-crease
 * bumpMap + hydrated athletic perspiration sheen roughnessMap) calibrated to PG's warm
 * medium-brown complexion (#995e42).
 */
export function createProLimbSkinTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 1024;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#995f42';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Subtle immediate pore grain fallback
  const rand = seededRandom(313);
  for (let i = 0; i < 9000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    bCtx.fillStyle = rand() > 0.5 ? 'rgba(155,155,155,0.25)' : 'rgba(52,52,52,0.28)';
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = configureRepeat(new THREE.CanvasTexture(canvas), 1, 2, maxAnisotropy, true);
  const bumpMap = configureRepeat(new THREE.CanvasTexture(bumpCanvas), 1, 2, maxAnisotropy);
  const roughnessMap = configureRepeat(new THREE.CanvasTexture(roughCanvas), 1, 2, maxAnisotropy);

  // Hydrated but natural matte-satin human skin roughness map (0.78..0.95 -> multiplied by material.roughness 0.72 => ~0.60)
  const applySkinImg = (img: HTMLImageElement) => {
    ctx.drawImage(img, 0, 0, size, size);
    // Harmonize slightly with pg_face_albedo warm undertone
    ctx.fillStyle = 'rgba(148, 86, 56, 0.08)';
    ctx.fillRect(0, 0, size, size);

    // High-definition dermal pore & joint micro-crease bump
    bCtx.filter = 'grayscale(100%) contrast(165%)';
    bCtx.drawImage(img, 0, 0, size, size);
    bCtx.filter = 'none';

    // Subtle pore roughness micro-variation around high matte-satin baseline (~0.84 -> 0.94) so skin never looks glossy plastic
    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);
    rCtx.save();
    rCtx.globalAlpha = 0.28;
    rCtx.filter = 'grayscale(100%) invert(100%) contrast(125%)';
    rCtx.drawImage(img, 0, 0, size, size);
    rCtx.restore();

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  };

  // Load baseline skin immediately if cached, then upgrade with dedicated Nano Banana leg skin scan
  loadImg(ASSET_PRO_SKIN, applySkinImg);
  loadImg(ASSET_LEG_SKIN, applySkinImg);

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

/**
 * Unified Dorsal + Palmar Nano Banana Anatomical Hand PBR Atlas (1024x1024):
 * - UV v in [0.54 .. 1.00] (canvas top half y = 0..470): Dorsal warm medium-brown back-of-hand,
 *   extensor tendons, subcutaneous dorsal veins, and MCP/PIP/DIP knuckle flexion wrinkles.
 * - UV v in [0.46 .. 0.54] (canvas equator y = 470..554): Smooth feathered lateral/medial
 *   anatomical pigment border transitioning dorsal medium-brown (#995e42) -> palmar rosy-tan (#c68f72).
 * - UV v in [0.00 .. 0.46] (canvas bottom half y = 554..1024): Palmar inner hand & finger-pad
 *   dermatoglyphic friction ridges and anatomical palmar flexion creases.
 */
export function createProHandAtlasTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 1024;
  const half = size / 2;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  let dorsalImg: HTMLImageElement | null = null;
  let palmarImg: HTMLImageElement | null = null;

  const composeHandAtlas = () => {
    // 1. Base fallback dorsal + palmar gradient with natural pigment transition at equator (y = half)
    const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
    baseGrad.addColorStop(0.0, '#965c40');
    baseGrad.addColorStop(0.45, '#995e42');
    baseGrad.addColorStop(0.5, '#af7659');
    baseGrad.addColorStop(0.55, '#c48d70');
    baseGrad.addColorStop(1.0, '#c89275');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    const roughGrad = rCtx.createLinearGradient(0, 0, 0, size);
    roughGrad.addColorStop(0.0, '#d2d2d2'); // Natural matte-satin dorsal skin
    roughGrad.addColorStop(0.5, '#dcdcdc');
    roughGrad.addColorStop(1.0, '#e6e6e6'); // Slightly drier tactile palmar skin
    rCtx.fillStyle = roughGrad;
    rCtx.fillRect(0, 0, size, size);

    // 2. Composite Nano Banana Dorsal Hand Scan into top half (y = 0..half + 36)
    if (dorsalImg) {
      ctx.drawImage(dorsalImg, 0, 0, size, half + 28);

      bCtx.save();
      bCtx.filter = 'grayscale(100%) contrast(175%)';
      bCtx.drawImage(dorsalImg, 0, 0, size, half + 28);
      bCtx.restore();

      rCtx.save();
      rCtx.globalAlpha = 0.25;
      rCtx.filter = 'grayscale(100%) invert(100%) contrast(125%)';
      rCtx.drawImage(dorsalImg, 0, 0, size, half + 28);
      rCtx.restore();
    }

    // 3. Composite Nano Banana Palmar Skin Scan into bottom half with feathered equator blend
    if (palmarImg) {
      const [pFull, pfCtx] = makeCanvas(size, half + 64);
      pfCtx.drawImage(palmarImg, 0, 0, size, half + 64);
      pfCtx.fillStyle = 'rgba(165, 102, 72, 0.14)';
      pfCtx.fillRect(0, 0, size, half + 64);
      pfCtx.globalCompositeOperation = 'destination-in';
      const fullMask = pfCtx.createLinearGradient(0, 0, 0, half + 64);
      fullMask.addColorStop(0, 'rgba(255,255,255,0)');
      fullMask.addColorStop(0.16, 'rgba(255,255,255,1)');
      fullMask.addColorStop(1, 'rgba(255,255,255,1)');
      pfCtx.fillStyle = fullMask;
      pfCtx.fillRect(0, 0, size, half + 64);

      ctx.drawImage(pFull, 0, half - 38);

      // Palmar dermatoglyphic ridge & life-line bump relief
      const [pbCan, pbCtx] = makeCanvas(size, half + 64);
      pbCtx.filter = 'grayscale(100%) contrast(180%)';
      pbCtx.drawImage(palmarImg, 0, 0, size, half + 64);
      pbCtx.filter = 'none';
      pbCtx.globalCompositeOperation = 'destination-in';
      pbCtx.fillStyle = fullMask;
      pbCtx.fillRect(0, 0, size, half + 64);
      bCtx.drawImage(pbCan, 0, half - 38);

      // Subtle palmar micro-roughness variation on top of matte-satin base
      const [prCan, prCtx] = makeCanvas(size, half + 64);
      prCtx.filter = 'grayscale(100%) invert(100%) contrast(120%)';
      prCtx.drawImage(palmarImg, 0, 0, size, half + 64);
      prCtx.filter = 'none';
      prCtx.globalCompositeOperation = 'destination-in';
      prCtx.fillStyle = fullMask;
      prCtx.fillRect(0, 0, size, half + 64);
      rCtx.save();
      rCtx.globalAlpha = 0.24;
      rCtx.drawImage(prCan, 0, half - 38);
      rCtx.restore();
    }

    // 4. Add subtle anatomical transverse PIP/DIP knuckle micro-folds in upper dorsal finger zone (y = 32..190)
    const knuckleRows = [58, 118, 174];
    for (const ky of knuckleRows) {
      for (let line = -6; line <= 6; line += 3) {
        ctx.strokeStyle = 'rgba(58, 30, 18, 0.14)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(40, ky + line);
        ctx.bezierCurveTo(size * 0.33, ky + line - 3, size * 0.66, ky + line + 3, size - 40, ky + line);
        ctx.stroke();

        bCtx.strokeStyle = line === 0 ? 'rgba(32, 32, 32, 0.42)' : 'rgba(205, 205, 205, 0.25)';
        bCtx.lineWidth = 1.8;
        bCtx.beginPath();
        bCtx.moveTo(40, ky + line);
        bCtx.lineTo(size - 40, ky + line);
        bCtx.stroke();
      }
    }
  };

  composeHandAtlas();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  loadImg(ASSET_HAND_DORSAL, (img) => {
    dorsalImg = img;
    composeHandAtlas();
    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

  loadImg(ASSET_HAND_PALMAR, (img) => {
    palmarImg = img;
    composeHandAtlas();
    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Generates an anatomical keratin fingernail texture (translucent pink-tan nail bed,
 * pale crescent lunula at cuticle base, ivory distal free edge, and fine longitudinal keratin ridges).
 */
export function createFingernailTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  // Proximal cuticle (y = size) -> nail plate -> distal free edge (y = 0)
  const bedGrad = ctx.createLinearGradient(0, size, 0, 0);
  bedGrad.addColorStop(0.0, '#9c6348'); // Cuticle skin fold blend
  bedGrad.addColorStop(0.09, '#cfa38f'); // Proximal nail fold
  bedGrad.addColorStop(0.55, '#d5a894'); // Translucent warm rosy-tan nail bed
  bedGrad.addColorStop(0.84, '#c79680'); // Hyponychium transition band
  bedGrad.addColorStop(0.89, '#e7d2c4'); // Trimmed ivory distal free edge
  bedGrad.addColorStop(1.0, '#dfd0c4');
  ctx.fillStyle = bedGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle pale crescent lunula at proximal base
  ctx.fillStyle = 'rgba(244, 224, 212, 0.48)';
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.89, size * 0.34, size * 0.16, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Subtle lateral nail-fold shadow
  const sideGrad = ctx.createLinearGradient(0, 0, size, 0);
  sideGrad.addColorStop(0.0, 'rgba(92, 50, 34, 0.42)');
  sideGrad.addColorStop(0.14, 'rgba(92, 50, 34, 0.0)');
  sideGrad.addColorStop(0.86, 'rgba(92, 50, 34, 0.0)');
  sideGrad.addColorStop(1.0, 'rgba(92, 50, 34, 0.42)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, size, size);

  // Fine longitudinal keratin micro-ridges on bump map
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 3) {
    bCtx.strokeStyle = x % 6 === 0 ? 'rgba(160,160,160,0.28)' : 'rgba(95,95,95,0.28)';
    bCtx.lineWidth = 1.2;
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, size);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;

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
 * Nano Banana technical Dri-FIT compression leg tight & shooting sleeve PBR texture set
 * (micro-ribbed elastane weave + ergonomic flatlock athletic seam + spandex sheen roughness).
 */
export function createCompressionKnitTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 1024;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  const paintFlatlockSeam = () => {
    // Authentic ergonomic NBA compression tight lateral flatlock double-stitch seam
    const sx = size * 0.25;
    ctx.strokeStyle = 'rgba(8, 10, 16, 0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, size);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(42, 52, 72, 0.45)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx - 3.5, 0);
    ctx.lineTo(sx - 3.5, size);
    ctx.moveTo(sx + 3.5, 0);
    ctx.lineTo(sx + 3.5, size);
    ctx.stroke();
    ctx.setLineDash([]);

    bCtx.strokeStyle = '#d8d8d8';
    bCtx.lineWidth = 5;
    bCtx.beginPath();
    ctx.setLineDash([]);
    bCtx.moveTo(sx, 0);
    bCtx.lineTo(sx, size);
    bCtx.stroke();
  };

  ctx.fillStyle = '#141924';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);
  paintFlatlockSeam();

  const map = configureRepeat(new THREE.CanvasTexture(canvas), 2, 3, maxAnisotropy, true);
  const bumpMap = configureRepeat(new THREE.CanvasTexture(bumpCanvas), 2, 3, maxAnisotropy);
  const roughnessMap = configureRepeat(new THREE.CanvasTexture(roughCanvas), 2, 3, maxAnisotropy);

  loadImg(ASSET_COMPRESSION_KNIT, (img) => {
    ctx.drawImage(img, 0, 0, size, size);
    ctx.fillStyle = 'rgba(10, 14, 24, 0.18)';
    ctx.fillRect(0, 0, size, size);

    bCtx.filter = 'grayscale(100%) contrast(185%)';
    bCtx.drawImage(img, 0, 0, size, size);
    bCtx.filter = 'none';

    // Matte Dri-FIT micro-ribbed elastane fabric roughness (~0.86..0.96 -> never latex-shiny!)
    rCtx.fillStyle = '#e5e5e5';
    rCtx.fillRect(0, 0, size, size);
    rCtx.save();
    rCtx.globalAlpha = 0.22;
    rCtx.filter = 'grayscale(100%) invert(100%) contrast(120%)';
    rCtx.drawImage(img, 0, 0, size, size);
    rCtx.restore();

    paintFlatlockSeam();

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Nano Banana white ribbed cotton-elastane NBA athletic crew sock & wristband PBR texture set
 * with woven navy/crimson pro cuff stripes and deep vertical rib-knit bump relief.
 */
export function createSockKnitTextures(maxAnisotropy: number, withCuffStripes = true): PbrTextureSet {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  const paintVarsityStripes = () => {
    if (!withCuffStripes) return;
    // Woven into top cuff (near y = size => v ~ 0 at top of sock) using multiply so rib yarn shows through!
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#182238';
    ctx.fillRect(0, size - 68, size, 18);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, size - 44, size, 14);
    ctx.restore();
  };

  ctx.fillStyle = '#eef2f7';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);
  paintVarsityStripes();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.repeat.set(3, 1);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.repeat.set(3, 1);
  roughnessMap.anisotropy = maxAnisotropy;

  loadImg(ASSET_SOCK_KNIT, (img) => {
    ctx.drawImage(img, 0, 0, size, size);
    paintVarsityStripes();

    bCtx.filter = 'grayscale(100%) contrast(190%)';
    bCtx.drawImage(img, 0, 0, size, size);
    bCtx.filter = 'none';

    rCtx.filter = 'grayscale(100%) invert(100%) brightness(95%) contrast(115%)';
    rCtx.drawImage(img, 0, 0, size, size);
    rCtx.filter = 'none';

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Nano Banana engineered jacquard performance basketball sneaker upper PBR texture set.
 */
export function createSneakerMeshTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#f2f5fa';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#787878';
  rCtx.fillRect(0, 0, size, size);

  const map = configureRepeat(new THREE.CanvasTexture(canvas), 3, 2, maxAnisotropy, true);
  const bumpMap = configureRepeat(new THREE.CanvasTexture(bumpCanvas), 3, 2, maxAnisotropy);
  const roughnessMap = configureRepeat(new THREE.CanvasTexture(roughCanvas), 3, 2, maxAnisotropy);

  loadImg(ASSET_SNEAKER_MESH, (img) => {
    ctx.drawImage(img, 0, 0, size, size);

    bCtx.filter = 'grayscale(100%) contrast(185%)';
    bCtx.drawImage(img, 0, 0, size, size);
    bCtx.filter = 'none';

    rCtx.filter = 'grayscale(100%) invert(100%) brightness(72%) contrast(140%)';
    rCtx.drawImage(img, 0, 0, size, size);
    rCtx.filter = 'none';

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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

/**
 * Soft radial contact shadow texture for grounding sneakers and basketball cleanly on hardwood.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(6, 7, 10, 0.76)');
  grad.addColorStop(0.5, 'rgba(6, 7, 10, 0.36)');
  grad.addColorStop(1, 'rgba(6, 7, 10, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

/**
 * Generates a photogrammetry-grade NBA player face & low-fade scalp equirectangular PBR set
 * (albedo + pore/beard-follicle bumpMap + realistic facial T-zone sheen roughnessMap)
 * mapped to sculpted SphereGeometry UVs (u=0.25 => +Z front face, v=0.5 => brow/eye equator).
 */
export function createRealisticPGFaceTextures(maxAnisotropy: number): PbrTextureSet {
  const w = 1024;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const [bumpCanvas, bCtx] = makeCanvas(w, h);
  const [roughCanvas, rCtx] = makeCanvas(w, h);

  const paintBaseHead = () => {
    const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
    skinGrad.addColorStop(0.0, '#141212');
    skinGrad.addColorStop(0.24, '#1b1615');
    skinGrad.addColorStop(0.32, '#995e42');
    skinGrad.addColorStop(0.76, '#955a3f');
    skinGrad.addColorStop(1.0, '#78462f');
    ctx.fillStyle = skinGrad;
    ctx.fillRect(0, 0, w, h);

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

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    // Buzzed hair crown & beard area rougher (~0.94), hydrated facial skin matte-satin (~0.84)
    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, w, h);
    rCtx.fillStyle = '#f2f2f2';
    rCtx.fillRect(0, 0, w, h * 0.26);
    rCtx.fillRect(w * 0.46, h * 0.22, w * 0.54, h * 0.42);
  };

  paintBaseHead();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  loadImg(ASSET_PG_FACE, (img) => {
    paintBaseHead();

    const fw = 456;
    const fh = 336;
    const [faceCanvas, fCtx] = makeCanvas(fw, fh);

    const sx = img.width * 0.05;
    const sw = img.width * 0.9;
    const sy = img.height * 0.04;
    const sh = img.height * 0.93;
    fCtx.drawImage(img, sx, sy, sw, sh, 0, 0, fw, fh);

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

    const destX = w * 0.25 - fw * 0.5;
    const destY = h * 0.175;
    ctx.drawImage(faceCanvas, destX, destY, fw, fh);

    // Pore & beard-hair micro-bump on front face
    bCtx.save();
    bCtx.filter = 'grayscale(100%) contrast(170%)';
    bCtx.drawImage(faceCanvas, destX, destY, fw, fh);
    bCtx.restore();

    // Subtle T-zone forehead & nose-bridge athletic sheen on top of matte-satin skin (~0.78..0.95); beard stays matte
    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, w, h);
    rCtx.fillStyle = '#f2f2f2';
    rCtx.fillRect(0, 0, w, h * 0.26);
    rCtx.fillRect(w * 0.46, h * 0.22, w * 0.54, h * 0.42);
    rCtx.save();
    rCtx.globalAlpha = 0.26;
    rCtx.filter = 'grayscale(100%) invert(100%) contrast(130%)';
    rCtx.drawImage(faceCanvas, destX, destY, fw, fh);
    rCtx.restore();

    const rand = seededRandom(77);
    for (let i = 0; i < 6500; i++) {
      const gx = rand() * w;
      const gy = rand() * h * 0.26;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(42, 36, 34, 0.24)' : 'rgba(10, 8, 8, 0.3)';
      ctx.fillRect(gx, gy, 2, 2);
      bCtx.fillStyle = bright ? 'rgba(185,185,185,0.35)' : 'rgba(55,55,55,0.35)';
      bCtx.fillRect(gx, gy, 2, 2);
    }

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });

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
