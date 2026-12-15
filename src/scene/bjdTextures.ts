import * as THREE from 'three';
import { PbrTextureSet } from './textures';

/**
 * Procedural Studio White-Model ("白模") PBR CanvasTexture pipeline for the
 * articulated BJD athletic mannequin:
 * - Satin-matte bisque porcelain / matte PVC resin micro-grain for head, neck, torso, limbs & joints
 * - Ultra-fine matte micro-ribbed activewear compression jersey for crop top & biker shorts
 * - Smooth matte molded EVA / rubberized clay finish for lug-soled footwear
 */

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
}

function configureMap(
  tex: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isColor: boolean
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Smooth satin-matte alabaster resin / bisque clay PBR texture set for bare BJD shells & joint balls.
 */
export function createBjdResinTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
  const [colorCanvas, cCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);
  const rand = seededRandom(7103);

  // Cool-neutral alabaster clay base (#d8dce3)
  cCtx.fillStyle = '#d8dce3';
  cCtx.fillRect(0, 0, size, size);

  // Neutral mid bump + satin-matte ~0.52 roughness
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(132,132,132)';
  rCtx.fillRect(0, 0, size, size);

  // Soft tonal porcelain clouding (prevents sterile flat shading)
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 24 + rand() * 68;
    const bright = rand() > 0.5;
    const grad = cCtx.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, bright ? 'rgba(232,236,242,0.09)' : 'rgba(198,204,214,0.08)');
    grad.addColorStop(1, 'rgba(216,220,227,0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

    const rGrad = rCtx.createRadialGradient(x, y, 0, x, y, rad);
    rGrad.addColorStop(0, bright ? 'rgba(124,124,124,0.14)' : 'rgba(144,144,144,0.14)');
    rGrad.addColorStop(1, 'rgba(132,132,132,0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Ultra-fine satin porcelain micro-grain (subtle velvety softbox highlight diffusion)
  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  const bData = bImg.data;
  const rData = rImg.data;
  for (let i = 0; i < bData.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    const bv = Math.max(0, Math.min(255, Math.round(128 + n)));
    bData[i] = bv;
    bData[i + 1] = bv;
    bData[i + 2] = bv;

    const rv = Math.max(108, Math.min(162, Math.round(rData[i] + n * 0.7)));
    rData[i] = rv;
    rData[i + 1] = rv;
    rData[i + 2] = rv;
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureMap(new THREE.CanvasTexture(colorCanvas), 2, 2, maxAnisotropy, true);
  const bumpMap = configureMap(new THREE.CanvasTexture(bumpCanvas), 3, 3, maxAnisotropy, false);
  const roughnessMap = configureMap(new THREE.CanvasTexture(roughCanvas), 2, 2, maxAnisotropy, false);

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
 * Matte monochrome activewear compression jersey / micro-ribbed spandex clay PBR texture set
 * (~5% deeper/warmer matte value than bare BJD resin so crop top & biker shorts read crisply).
 */
export function createBjdActivewearTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
  const [colorCanvas, cCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);
  const rand = seededRandom(8429);

  // Subtle slightly deeper matte studio clay-fabric (#c2c7d0) so garments clearly separate from bare resin
  cCtx.fillStyle = '#c2c7d0';
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Matte athletic knit roughness (~0.80..0.88)
  rCtx.fillStyle = 'rgb(214,214,214)';
  rCtx.fillRect(0, 0, size, size);

  // Ultra-fine vertical micro-ribbed spandex knit columns + cross-course interlock texture
  for (let x = 0; x < size; x += 2) {
    const rib = Math.sin((x / size) * Math.PI * 2 * 128);
    const cShift = Math.round(rib * 2.5);
    cCtx.fillStyle = `rgb(${194 + cShift},${199 + cShift},${208 + cShift})`;
    cCtx.fillRect(x, 0, 2, size);

    const bVal = Math.round(128 + rib * 18);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, 0, 2, size);
  }

  for (let y = 0; y < size; y += 3) {
    const course = Math.sin((y / size) * Math.PI * 2 * 85);
    bCtx.fillStyle = course > 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    bCtx.fillRect(0, y, size, 1);
  }

  // Soft woven micro-grain & subtle tension-fold matte roughness variation
  const rImg = rCtx.getImageData(0, 0, size, size);
  const rData = rImg.data;
  for (let i = 0; i < rData.length; i += 4) {
    const jitter = (rand() - 0.5) * 18;
    const rv = Math.max(184, Math.min(232, Math.round(206 + jitter)));
    rData[i] = rv;
    rData[i + 1] = rv;
    rData[i + 2] = rv;
  }
  rCtx.putImageData(rImg, 0, 0);

  const map = configureMap(new THREE.CanvasTexture(colorCanvas), 4, 4, maxAnisotropy, true);
  const bumpMap = configureMap(new THREE.CanvasTexture(bumpCanvas), 5, 5, maxAnisotropy, false);
  const roughnessMap = configureMap(new THREE.CanvasTexture(roughCanvas), 4, 4, maxAnisotropy, false);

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
 * Matte molded EVA / rubberized studio clay PBR texture set for the chunky lug-soled footwear.
 */
export function createBjdFootwearTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
  const [colorCanvas, cCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);
  const rand = seededRandom(9317);

  cCtx.fillStyle = '#d1d5dc';
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(174,174,174)';
  rCtx.fillRect(0, 0, size, size);

  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  const bData = bImg.data;
  const rData = rImg.data;
  for (let i = 0; i < bData.length; i += 4) {
    const n = (rand() - 0.5) * 24;
    const bv = Math.max(0, Math.min(255, Math.round(128 + n)));
    bData[i] = bv;
    bData[i + 1] = bv;
    bData[i + 2] = bv;

    const rv = Math.max(150, Math.min(204, Math.round(174 + n * 0.8)));
    rData[i] = rv;
    rData[i + 1] = rv;
    rData[i + 2] = rv;
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureMap(new THREE.CanvasTexture(colorCanvas), 2, 2, maxAnisotropy, true);
  const bumpMap = configureMap(new THREE.CanvasTexture(bumpCanvas), 4, 4, maxAnisotropy, false);
  const roughnessMap = configureMap(new THREE.CanvasTexture(roughCanvas), 2, 2, maxAnisotropy, false);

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
