import * as THREE from 'three';

export type IceRuinTileVariant = 'cobble' | 'granite' | 'ashlar' | 'pebble';

export interface IceRuinTextureSet {
  color: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

const RUIN_ATLAS_URL = '/assets/ice_ruins_6097.jpg';

const VARIANT_CELL_BOUNDS: Record<IceRuinTileVariant, [number, number, number, number]> = {
  // 2x2 grid in ice_ruins_6097.jpg
  cobble: [0.01, 0.01, 0.48, 0.48],  // Top-left: mossy weathered cobble masonry
  granite: [0.51, 0.01, 0.48, 0.48], // Top-right: cracked angular slate granite boulders
  ashlar: [0.01, 0.51, 0.48, 0.48],  // Bottom-left: chiseled square temple ashlar blocks
  pebble: [0.51, 0.51, 0.48, 0.48],  // Bottom-right: rounded river pebbles & gravel
};

let cachedAtlasImg: HTMLImageElement | null = null;
let atlasLoading = false;
const pendingListeners: Array<(img: HTMLImageElement) => void> = [];

function getRuinAtlasImage(onLoad: (img: HTMLImageElement) => void): void {
  if (cachedAtlasImg) {
    onLoad(cachedAtlasImg);
    return;
  }
  pendingListeners.push(onLoad);
  if (atlasLoading) return;
  atlasLoading = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    cachedAtlasImg = img;
    while (pendingListeners.length > 0) {
      const fn = pendingListeners.shift();
      fn?.(img);
    }
  };
  img.onerror = () => {
    atlasLoading = false;
    pendingListeners.length = 0;
  };
  img.src = RUIN_ATLAS_URL;
}

function paintFallbackStoneTile(ctx: CanvasRenderingContext2D, size: number, variant: IceRuinTileVariant): void {
  ctx.fillStyle = variant === 'granite' ? '#586778' : '#6d7b8c';
  ctx.fillRect(0, 0, size, size);

  const rows = variant === 'cobble' ? 6 : variant === 'ashlar' ? 4 : 5;
  const cols = variant === 'cobble' ? 4 : variant === 'ashlar' ? 4 : 5;
  const rw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    const offX = variant === 'cobble' && r % 2 === 1 ? rw * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * rw + offX;
      const y = r * rh;
      const shade = 104 + ((r * 37 + c * 53) & 31);
      ctx.fillStyle = `rgb(${shade - 6}, ${shade + 2}, ${shade + 12})`;
      ctx.fillRect(x + 3, y + 3, rw - 6, rh - 6);
      ctx.strokeStyle = 'rgba(28, 38, 52, 0.72)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 2, y + 2, rw - 4, rh - 4);
    }
  }
}

function extractFrostedRuinCell(
  img: HTMLImageElement,
  variant: IceRuinTileVariant,
  colorCtx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D,
  size: number,
): void {
  const [nx, ny, nw, nh] = VARIANT_CELL_BOUNDS[variant];
  const sx = Math.floor(nx * img.naturalWidth);
  const sy = Math.floor(ny * img.naturalHeight);
  const sw = Math.max(1, Math.floor(nw * img.naturalWidth));
  const sh = Math.max(1, Math.floor(nh * img.naturalHeight));

  colorCtx.clearRect(0, 0, size, size);
  colorCtx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

  const imgData = colorCtx.getImageData(0, 0, size, size);
  const bumpData = bumpCtx.createImageData(size, size);
  const d = imgData.data;
  const b = bumpData.data;

  // Frosty alpine stone grading: cool desaturated slate stone + light frost clinging in crevices
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const bl = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * bl;

    // Detect greenish moss in cobble mortar and shift it cleanly to icy frost-white/slate
    const isMoss = g > r + 8 && g > bl + 10;
    const frostTint = isMoss ? 0.52 : 0.0;

    let cr = lum * 0.88 + r * 0.12 - 4;
    let cg = lum * 0.92 + g * 0.08 + 2;
    let cb = lum * 1.0 + bl * 0.0 + 14;

    if (frostTint > 0) {
      cr = cr * (1 - frostTint) + 215 * frostTint;
      cg = cg * (1 - frostTint) + 232 * frostTint;
      cb = cb * (1 - frostTint) + 248 * frostTint;
    }

    // Subtle snow dusting on highest stone highlights
    if (lum > 152) {
      const dust = Math.min(0.45, ((lum - 152) / 100) * 0.45);
      cr = cr * (1 - dust) + 235 * dust;
      cg = cg * (1 - dust) + 244 * dust;
      cb = cb * (1 - dust) + 255 * dust;
    }

    d[i] = Math.max(0, Math.min(255, cr));
    d[i + 1] = Math.max(0, Math.min(255, cg));
    d[i + 2] = Math.max(0, Math.min(255, cb));

    // High-contrast bump height from luminance
    const bv = Math.max(0, Math.min(255, (lum - 30) * 1.25));
    b[i] = bv;
    b[i + 1] = bv;
    b[i + 2] = bv;
    b[i + 3] = 255;
  }

  colorCtx.putImageData(imgData, 0, 0);
  bumpCtx.putImageData(bumpData, 0, 0);
}

/**
 * Slices and frost-grades a quadrant from `/assets/ice_ruins_6097.jpg` into matching
 * seamless color + bump CanvasTextures for weathered Ice Valley masonry ruins.
 */
export function createIceRuinTextureSet(
  variant: IceRuinTileVariant,
  repeatX = 1.0,
  repeatY = 1.0,
  track?: <T extends { dispose: () => void }>(item: T) => T,
): IceRuinTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const colorCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bumpCtx = bumpCanvas.getContext('2d');

  if (colorCtx) paintFallbackStoneTile(colorCtx, size, variant);
  if (bumpCtx) {
    bumpCtx.fillStyle = '#808080';
    bumpCtx.fillRect(0, 0, size, size);
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(repeatX, repeatY);
  colorTex.anisotropy = 8;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(repeatX, repeatY);
  bumpTex.anisotropy = 4;

  getRuinAtlasImage((img) => {
    if (colorCtx && bumpCtx) {
      extractFrostedRuinCell(img, variant, colorCtx, bumpCtx, size);
      colorTex.needsUpdate = true;
      bumpTex.needsUpdate = true;
    }
  });

  return {
    color: track ? track(colorTex) : colorTex,
    bump: track ? track(bumpTex) : bumpTex,
  };
}
