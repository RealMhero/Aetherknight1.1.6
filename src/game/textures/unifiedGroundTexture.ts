import * as THREE from 'three';
import { ICE_GROUND_SHEET_URL } from '../../config/assetManifest';
import type { TrackDisposableFn } from '../world/types';

export type IceGroundTileVariant = 'ice_snow' | 'ice_trail' | 'ice_frozen' | 'ice_rocky';

const TILE_SIZE = 512;

const iceGroundCanvases: Partial<Record<IceGroundTileVariant, HTMLCanvasElement>> = {};
let iceGroundLoadStarted = false;
let iceGroundLoadPromise: Promise<void> | null = null;
const liveIceGroundTextures = new Map<IceGroundTileVariant, Set<THREE.CanvasTexture>>([
  ['ice_snow', new Set()],
  ['ice_trail', new Set()],
  ['ice_frozen', new Set()],
  ['ice_rocky', new Set()],
]);

function paintFallbackIceTile(
  variant: IceGroundTileVariant,
  ctx: CanvasRenderingContext2D,
  size: number,
): void {
  if (variant === 'ice_snow') {
    ctx.fillStyle = '#e7f0f8';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 320; i++) {
      const x = (i * 97) % size;
      const y = (i * 173) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.45)' : 'rgba(186, 208, 228, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y, 16 + (i % 18), 8 + (i % 10), 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (variant === 'ice_trail') {
    ctx.fillStyle = '#cfd7df';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 380; i++) {
      const x = (i * 113) % size;
      const y = (i * 197) % size;
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(116, 108, 96, 0.42)'
          : i % 3 === 1
            ? 'rgba(240, 246, 252, 0.55)'
            : 'rgba(155, 178, 198, 0.34)';
      ctx.beginPath();
      ctx.arc(x, y, 7 + (i % 14), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (variant === 'ice_frozen') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#8cc8de');
    grad.addColorStop(0.5, '#6aaec9');
    grad.addColorStop(1, '#9ad4e8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(235, 250, 255, 0.72)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 18; i++) {
      const sx = (i * 71) % size;
      const sy = (i * 131) % size;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo((sx + 68 + (i % 4) * 24) % size, (sy + 44 + (i % 3) * 32) % size);
      ctx.stroke();
    }
    return;
  }
  // 'ice_rocky'
  ctx.fillStyle = '#c8d2dc';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const x = (i * 89) % size;
    const y = (i * 151) % size;
    ctx.fillStyle = i % 3 === 0 ? '#7c7d78' : i % 3 === 1 ? '#5f635e' : '#eef4fa';
    ctx.beginPath();
    ctx.ellipse(x, y, 9 + (i % 11), 6 + (i % 8), (i % 5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function getIceGroundCanvas(variant: IceGroundTileVariant): HTMLCanvasElement {
  let canvas = iceGroundCanvases[variant];
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = TILE_SIZE;
    canvas.height = TILE_SIZE;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      paintFallbackIceTile(variant, ctx, TILE_SIZE);
    }
    iceGroundCanvases[variant] = canvas;
  }
  return canvas;
}

export function preloadIceGroundTexture(): Promise<void> {
  if (iceGroundLoadPromise) return iceGroundLoadPromise;
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve();
  }
  const snowC = getIceGroundCanvas('ice_snow');
  const trailC = getIceGroundCanvas('ice_trail');
  const frozenC = getIceGroundCanvas('ice_frozen');
  const rockyC = getIceGroundCanvas('ice_rocky');

  if (!iceGroundLoadStarted) {
    iceGroundLoadStarted = true;
    iceGroundLoadPromise = new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const hw = Math.floor(img.naturalWidth * 0.5);
        const hh = Math.floor(img.naturalHeight * 0.5);
        const inset = 8;
        const copyQuadrant = (
          canvas: HTMLCanvasElement,
          sx: number,
          sy: number,
          sw: number,
          sh: number,
          variant: IceGroundTileVariant,
        ) => {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
            ctx.drawImage(
              img,
              sx + inset,
              sy + inset,
              Math.max(1, sw - inset * 2),
              Math.max(1, sh - inset * 2),
              0,
              0,
              TILE_SIZE,
              TILE_SIZE,
            );
          }
          const set = liveIceGroundTextures.get(variant);
          if (set) {
            for (const tex of set) tex.needsUpdate = true;
          }
        };
        copyQuadrant(snowC, 0, 0, hw, hh, 'ice_snow');
        copyQuadrant(trailC, hw, 0, img.naturalWidth - hw, hh, 'ice_trail');
        copyQuadrant(frozenC, 0, hh, hw, img.naturalHeight - hh, 'ice_frozen');
        copyQuadrant(rockyC, hw, hh, img.naturalWidth - hw, img.naturalHeight - hh, 'ice_rocky');
        resolve();
      };
      img.onerror = () => resolve();
      img.src = ICE_GROUND_SHEET_URL;
    });
  }
  return iceGroundLoadPromise ?? Promise.resolve();
}

export function createIceGroundTileTexture(
  repeatX: number,
  repeatY: number,
  maxAnisotropy = 8,
  track?: TrackDisposableFn,
  variant: IceGroundTileVariant = 'ice_snow',
): THREE.CanvasTexture {
  const canvas = getIceGroundCanvas(variant);
  void preloadIceGroundTexture();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  const set = liveIceGroundTextures.get(variant)!;
  set.add(tex);
  const originalDispose = tex.dispose.bind(tex);
  tex.dispose = () => {
    set.delete(tex);
    originalDispose();
  };
  if (track) track(tex);
  return tex;
}
