import * as THREE from 'three';
import { loadTerrainTileTexture } from '../terrain';
import type { TrackDisposableFn } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizeTex(
  c: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  track: TrackDisposableFn,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  track(tex);
  return tex;
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates crisp UltraHD 1024px/512px procedural PBR textures for medieval Stamina Village:
 * leaded glass windows, clay/slate roof shingles, weathered half-timber plaster,
 * layered sedimentary cliff limestone, woven canvas awnings, dark oak wood, and crop soil.
 */
export interface UltraVillageTexturePack {
  windowColor: THREE.CanvasTexture;
  windowEmissive: THREE.CanvasTexture;
  roofColor: THREE.CanvasTexture;
  roofBlueSlateColor: THREE.CanvasTexture;
  roofBump: THREE.CanvasTexture;
  plasterColor: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  cliffColor: THREE.Texture;
  cliffBump: THREE.CanvasTexture;
  masonryColor: THREE.Texture;
  masonryBump: THREE.CanvasTexture;
  timberColor: THREE.Texture;
  timberBump: THREE.CanvasTexture;
  woodFloorColor: THREE.Texture;
  woodFloorBump: THREE.CanvasTexture;
  awningRed: THREE.CanvasTexture;
  awningBlue: THREE.CanvasTexture;
  canvasTent: THREE.CanvasTexture;
  soilColor: THREE.Texture;
  soilBump: THREE.CanvasTexture;
  archeryTarget: THREE.CanvasTexture;
  bannerCloth: THREE.CanvasTexture;
  shieldCrest: THREE.CanvasTexture;
  rugCloth: THREE.CanvasTexture;
  plazaCobbleColor: THREE.Texture;
  plazaCobbleBump: THREE.CanvasTexture;
  plazaLogoColor: THREE.CanvasTexture;
  plazaLogoBump: THREE.CanvasTexture;
  terraceGrassColor: THREE.Texture;
  terraceGrassBump: THREE.CanvasTexture;
  mineTerraceColor: THREE.Texture;
  mineTerraceBump: THREE.CanvasTexture;
  penGroundColor: THREE.CanvasTexture;
  penGroundBump: THREE.CanvasTexture;
}

export function createUltraVillageTextures(track: TrackDisposableFn): UltraVillageTexturePack {
  // 1. Leaded Diamond-Pane Medieval Window (warm amber hearth glow + dark muntins + subtle reflection)
  const [winC, winCtx] = makeCanvas(512, 512);
  const [winEmC, winEmCtx] = makeCanvas(512, 512);
  const winGrad = winCtx.createRadialGradient(256, 300, 26, 256, 256, 340);
  winGrad.addColorStop(0.0, '#e8bc72');
  winGrad.addColorStop(0.45, '#9f6832');
  winGrad.addColorStop(0.8, '#4e331c');
  winGrad.addColorStop(1.0, '#241a13');
  winCtx.fillStyle = winGrad;
  winCtx.fillRect(0, 0, 512, 512);

  const emGrad = winEmCtx.createRadialGradient(256, 300, 18, 256, 256, 310);
  emGrad.addColorStop(0.0, '#e5aa52');
  emGrad.addColorStop(0.5, '#8a4c1d');
  emGrad.addColorStop(1.0, '#180e07');
  winEmCtx.fillStyle = emGrad;
  winEmCtx.fillRect(0, 0, 512, 512);

  // Subtle glass frost mottling
  for (let i = 0; i < 48; i++) {
    const gx = hash2D(i, 1) * 512;
    const gy = hash2D(i, 2) * 512;
    const gr = 24 + hash2D(i, 3) * 54;
    winCtx.fillStyle = `rgba(255,244,214,${0.04 + hash2D(i, 4) * 0.05})`;
    winCtx.beginPath();
    winCtx.arc(gx, gy, gr, 0, Math.PI * 2);
    winCtx.fill();
  }
  // Diagonal lead cames
  for (const ctx of [winCtx, winEmCtx]) {
    ctx.strokeStyle = ctx === winCtx ? '#1e1916' : '#000000';
    ctx.lineWidth = 7;
    for (let o = -512; o <= 1024; o += 64) {
      ctx.beginPath();
      ctx.moveTo(o, 0);
      ctx.lineTo(o + 512, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(o, 512);
      ctx.lineTo(o + 512, 0);
      ctx.stroke();
    }
    // Outer oak sash border & center mullion
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, 490, 490);
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 512);
    ctx.moveTo(0, 256);
    ctx.lineTo(512, 256);
    ctx.stroke();
  }
  const windowColor = finalizeTex(winC, true, 1, 1, track);
  const windowEmissive = finalizeTex(winEmC, true, 1, 1, track);

  // 2. Layered Weathered Medieval Slate & Terracotta Roof Shingles (1024px)
  const [rfC, rfCtx] = makeCanvas(1024, 1024);
  const [rfB, rfBCtx] = makeCanvas(1024, 1024);
  rfCtx.fillStyle = '#2d231f';
  rfCtx.fillRect(0, 0, 1024, 1024);
  rfBCtx.fillStyle = '#202020';
  rfBCtx.fillRect(0, 0, 1024, 1024);
  const rows = 18;
  const cols = 14;
  const rh = 1024 / rows;
  const cw = 1024 / cols;
  for (let r = 0; r <= rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols + 1; c++) {
      const seed = hash2D(c * 1.7 + r * 3.1, r * 2.3);
      const sx = c * cw + off;
      const sy = r * rh;
      const baseL = 22 + seed * 14;
      const moss = hash2D(c + 41, r + 19) > 0.78 ? 1 : 0;
      const rCol = moss ? `hsl(95, 22%, ${baseL * 0.92}%)` : `hsl(${18 + seed * 14}, ${24 + seed * 14}%, ${baseL}%)`;

      const grad = rfCtx.createLinearGradient(0, sy, 0, sy + rh + 6);
      grad.addColorStop(0, '#191310');
      grad.addColorStop(0.28, rCol);
      grad.addColorStop(0.9, rCol);
      grad.addColorStop(1, '#120e0b');
      rfCtx.fillStyle = grad;
      rfCtx.beginPath();
      rfCtx.roundRect(sx + 2, sy + 1, cw - 4, rh + 5, [0, 0, 10, 10]);
      rfCtx.fill();

      // Subtle shingle ridge grain
      rfCtx.strokeStyle = 'rgba(0,0,0,0.22)';
      rfCtx.lineWidth = 1.5;
      rfCtx.beginPath();
      rfCtx.moveTo(sx + cw * 0.35, sy + 4);
      rfCtx.lineTo(sx + cw * 0.35, sy + rh);
      rfCtx.stroke();

      const bGrad = rfBCtx.createLinearGradient(0, sy, 0, sy + rh + 4);
      bGrad.addColorStop(0, '#444444');
      bGrad.addColorStop(0.85, '#e8e8e8');
      bGrad.addColorStop(1, '#141414');
      rfBCtx.fillStyle = bGrad;
      rfBCtx.beginPath();
      rfBCtx.roundRect(sx + 2, sy + 1, cw - 4, rh + 4, [0, 0, 10, 10]);
      rfBCtx.fill();
    }
  }
  const roofColor = finalizeTex(rfC, true, 2, 2, track);
  const roofBump = finalizeTex(rfB, false, 2, 2, track);

  // 2b. Weathered Blue-Slate Medieval Manor Roof Shingles (1024px — matches reference manor!)
  const [bsC, bsCtx] = makeCanvas(1024, 1024);
  bsCtx.fillStyle = '#2d3b4d';
  bsCtx.fillRect(0, 0, 1024, 1024);
  for (let r = 0; r <= rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols + 1; c++) {
      const seed = hash2D(c * 2.1 + r * 3.7, r * 1.9 + 5);
      const sx = c * cw + off;
      const sy = r * rh;
      const baseL = 33 + seed * 15;
      const hue = 208 + (seed - 0.5) * 14;
      const sat = 20 + seed * 12;
      const sCol = `hsl(${hue}, ${sat}%, ${baseL}%)`;
      const grad = bsCtx.createLinearGradient(0, sy, 0, sy + rh + 6);
      grad.addColorStop(0, '#222d3a');
      grad.addColorStop(0.26, sCol);
      grad.addColorStop(0.88, sCol);
      grad.addColorStop(1, '#1a232e');
      bsCtx.fillStyle = grad;
      bsCtx.beginPath();
      bsCtx.roundRect(sx + 2, sy + 1, cw - 4, rh + 5, [0, 0, 9, 9]);
      bsCtx.fill();
      bsCtx.strokeStyle = 'rgba(205,222,240,0.08)';
      bsCtx.lineWidth = 1.5;
      bsCtx.beginPath();
      bsCtx.moveTo(sx + 5, sy + rh - 2);
      bsCtx.lineTo(sx + cw - 5, sy + rh - 2);
      bsCtx.stroke();
    }
  }
  const roofBlueSlateColor = finalizeTex(bsC, true, 2.2, 2.0, track);

  // 3. Hand-Dressed Wattle-and-Daub Aged Limestone Plaster (warm earthy tone harmonizing with stone & grass!)
  const [plC, plCtx] = makeCanvas(512, 512);
  const [plB, plBCtx] = makeCanvas(512, 512);
  plCtx.fillStyle = '#aba08b';
  plCtx.fillRect(0, 0, 512, 512);
  plBCtx.fillStyle = '#808080';
  plBCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 620; i++) {
    const px = hash2D(i, 7) * 512;
    const py = hash2D(i, 11) * 512;
    const rad = 10 + hash2D(i, 13) * 46;
    const tone = Math.floor(142 + hash2D(i, 17) * 44);
    plCtx.fillStyle = `rgba(${tone},${tone - 11},${tone - 26},0.19)`;
    plCtx.beginPath();
    plCtx.arc(px, py, rad, 0, Math.PI * 2);
    plCtx.fill();

    const bv = Math.floor(86 + hash2D(i, 23) * 86);
    plBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    plBCtx.beginPath();
    plBCtx.arc(px, py, rad * 0.65, 0, Math.PI * 2);
    plBCtx.fill();
  }
  // Fine trowel grit & weathered plaster flecks
  for (let i = 0; i < 1800; i++) {
    const sx = hash2D(i, 29) * 512;
    const sy = hash2D(i, 31) * 512;
    const sz = 1 + hash2D(i, 37) * 2.6;
    const isLight = hash2D(i, 41) > 0.52;
    plCtx.fillStyle = isLight ? 'rgba(208,196,174,0.14)' : 'rgba(64,56,44,0.16)';
    plCtx.fillRect(sx, sy, sz, sz);
    plBCtx.fillStyle = isLight ? 'rgba(185,185,185,0.2)' : 'rgba(55,55,55,0.22)';
    plBCtx.fillRect(sx, sy, sz, sz);
  }
  // Subtle rain streaking down upper walls
  for (let i = 0; i < 28; i++) {
    const sx = hash2D(i, 53) * 512;
    const sh = 90 + hash2D(i, 59) * 210;
    const sg = plCtx.createLinearGradient(0, 0, 0, sh);
    sg.addColorStop(0, 'rgba(62,56,42,0.18)');
    sg.addColorStop(1, 'rgba(62,56,42,0)');
    plCtx.fillStyle = sg;
    plCtx.fillRect(sx, 0, 6 + hash2D(i, 61) * 14, sh);
  }
  // Damp mossy grime gradient near wall bottoms
  const damp = plCtx.createLinearGradient(0, 290, 0, 512);
  damp.addColorStop(0, 'rgba(58,54,38,0)');
  damp.addColorStop(0.65, 'rgba(58,54,38,0.18)');
  damp.addColorStop(1, 'rgba(46,48,34,0.38)');
  plCtx.fillStyle = damp;
  plCtx.fillRect(0, 290, 512, 222);
  const plasterColor = finalizeTex(plC, true, 1.5, 1.5, track);
  const plasterBump = finalizeTex(plB, false, 1.5, 1.5, track);

  // 4. Warm Cohesive Alpine Sandstone & Granite Rock (1024px — smooth earthy balance, zero blotchy dark patches!)
  const [clC, clCtx] = makeCanvas(1024, 1024);
  const [clB, clBCtx] = makeCanvas(1024, 1024);
  clCtx.fillStyle = '#8b8273';
  clCtx.fillRect(0, 0, 1024, 1024);
  clBCtx.fillStyle = '#7c7c7c';
  clBCtx.fillRect(0, 0, 1024, 1024);

  // Broad mineral & weathering patches (warm buff sandstone, sunlit limestone, soft taupe)
  for (let i = 0; i < 240; i++) {
    const px = hash2D(i, 31) * 1024;
    const py = hash2D(i, 37) * 1024;
    const rx = 50 + hash2D(i, 41) * 130;
    const ry = 36 + hash2D(i, 43) * 95;
    const rot = hash2D(i, 47) * Math.PI;
    const pick = hash2D(i, 53);
    const col =
      pick < 0.34
        ? `rgba(128, 121, 108, ${0.18 + hash2D(i, 59) * 0.16})`
        : pick < 0.68
          ? `rgba(162, 150, 130, ${0.16 + hash2D(i, 61) * 0.14})`
          : `rgba(104, 96, 84, ${0.16 + hash2D(i, 67) * 0.15})`;
    clCtx.save();
    clCtx.translate(px, py);
    clCtx.rotate(rot);
    clCtx.fillStyle = col;
    clCtx.beginPath();
    clCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    clCtx.fill();
    clCtx.restore();

    const bv = Math.floor(92 + hash2D(i, 71) * 105);
    clBCtx.save();
    clBCtx.translate(px, py);
    clBCtx.rotate(rot);
    clBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.2)`;
    clBCtx.beginPath();
    clBCtx.ellipse(0, 0, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
    clBCtx.fill();
    clBCtx.restore();
  }

  // Angular fractured granite block facets (harmonized warm-grey contrast)
  for (let i = 0; i < 190; i++) {
    const cx = hash2D(i * 3, 73) * 1024;
    const cy = hash2D(i * 3, 79) * 1024;
    const sides = 5 + Math.floor(hash2D(i, 83) * 3);
    const baseR = 26 + hash2D(i, 89) * 58;
    const lit = 48 + hash2D(i, 97) * 14;
    const hue = 32 + hash2D(i, 101) * 16;
    const sat = 8 + hash2D(i, 103) * 7;
    const bv = Math.floor(118 + hash2D(i, 107) * 100);

    const pts: Array<[number, number]> = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2 + (hash2D(i + s, 109) - 0.5) * 0.45;
      const rad = baseR * (0.68 + hash2D(i * 5 + s, 113) * 0.55);
      pts.push([cx + Math.cos(ang) * rad * 1.25, cy + Math.sin(ang) * rad * 0.82]);
    }
    for (const [ctx, isBump] of [
      [clCtx, false],
      [clBCtx, true],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s][0], pts[s][1]);
      ctx.closePath();
      if (!isBump) {
        ctx.fillStyle = `hsla(${hue}, ${sat}%, ${lit}%, 0.34)`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(58, 52, 42, 0.2)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(${bv},${bv},${bv},0.34)`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(38, 38, 38, 0.35)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
    }
  }

  // Fine diagonal fracture hairline cracks & mineral grain speckle (quartz/mica)
  for (let i = 0; i < 65; i++) {
    let fx = hash2D(i, 127) * 1024;
    let fy = hash2D(i, 131) * 1024;
    const steps = 4 + Math.floor(hash2D(i, 137) * 5);
    const angle = (hash2D(i, 139) - 0.5) * 1.4;
    for (const [ctx, stroke, lw] of [
      [clCtx, 'rgba(24,22,20,0.34)', 1.6],
      [clBCtx, 'rgba(18,18,18,0.52)', 2.4],
    ] as const) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      let x = fx;
      let y = fy;
      for (let k = 0; k < steps; k++) {
        x += Math.cos(angle) * 28 + (hash2D(i + k, 149) - 0.5) * 22;
        y += Math.sin(angle) * 28 + (hash2D(i + k, 151) - 0.5) * 22;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  // Crystalline granite speckle grain & subtle moss/lichen pockets
  for (let i = 0; i < 1600; i++) {
    const sx = hash2D(i, 157) * 1024;
    const sy = hash2D(i, 163) * 1024;
    const sz = 1.5 + hash2D(i, 167) * 3.2;
    const isLight = hash2D(i, 173) > 0.5;
    clCtx.fillStyle = isLight ? 'rgba(218,212,198,0.16)' : 'rgba(28,26,22,0.18)';
    clCtx.fillRect(sx, sy, sz, sz);
    clBCtx.fillStyle = isLight ? 'rgba(210,210,210,0.22)' : 'rgba(42,42,42,0.22)';
    clBCtx.fillRect(sx, sy, sz, sz);
  }
  for (let i = 0; i < 75; i++) {
    const mx = hash2D(i, 179) * 1024;
    const my = hash2D(i, 181) * 1024;
    const mr = 14 + hash2D(i, 191) * 34;
    clCtx.fillStyle = `rgba(68, 92, 48, ${0.14 + hash2D(i, 193) * 0.16})`;
    clCtx.beginPath();
    clCtx.arc(mx, my, mr, 0, Math.PI * 2);
    clCtx.fill();
  }
  const cliffColor = loadTerrainTileTexture('flagstone_dirt.jpg', 2.2, 2.2);
  const cliffBump = finalizeTex(clB, false, 1.5, 1.5, track);

  // 5. Weathered Medieval Castle Masonry Ashlar Wall
  const [msC, msCtx] = makeCanvas(512, 512);
  const [msB, msBCtx] = makeCanvas(512, 512);
  msCtx.fillStyle = '#4e4b45';
  msCtx.fillRect(0, 0, 512, 512);
  msBCtx.fillStyle = '#3a3a3a';
  msBCtx.fillRect(0, 0, 512, 512);
  const mRows = 8;
  const mH = 512 / mRows;
  for (let r = 0; r < mRows; r++) {
    let x = -((r % 2) * 32);
    let idx = 0;
    while (x < 512) {
      const bw = 64 + hash2D(idx, r * 3) * 44;
      const bv = Math.floor(142 + hash2D(idx, r * 11) * 72);
      msBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      msBCtx.beginPath();
      msBCtx.roundRect(x + 2, r * mH + 2, bw - 4, mH - 4, 5);
      msBCtx.fill();
      x += bw;
      idx++;
    }
  }
  const masonryColor = loadTerrainTileTexture('ashlar_tile.jpg', 2.4, 2.4);
  const masonryBump = finalizeTex(msB, false, 1.8, 1.8, track);

  // 6. Photorealistic Aged Wood Planks & Vertical-Grain Timber Posts (derived directly from real photo tiles)
  const woodFloorColor = loadTerrainTileTexture('wood_planks.jpg', 1, 1);

  const [tmC, tmCtx] = makeCanvas(512, 512);
  const [tmB, tmBCtx] = makeCanvas(512, 512);
  const [wfB, wfBCtx] = makeCanvas(512, 512);

  // Subtle natural oak base so frames before async image decode never flash flat black
  tmCtx.fillStyle = '#8b6f50';
  tmCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 64; i++) {
    const gx = hash2D(i, 91) * 512;
    const w = 2 + hash2D(i, 93) * 6;
    const tone = Math.floor(105 + hash2D(i, 99) * 55);
    tmCtx.fillStyle = `rgba(${tone},${Math.floor(tone * 0.78)},${Math.floor(tone * 0.56)},0.35)`;
    tmCtx.fillRect(gx, 0, w, 512);
  }
  tmBCtx.fillStyle = '#808080';
  tmBCtx.fillRect(0, 0, 512, 512);
  wfBCtx.fillStyle = '#808080';
  wfBCtx.fillRect(0, 0, 512, 512);

  const timberColor = finalizeTex(tmC, true, 1, 1, track);
  timberColor.anisotropy = 4;
  const timberBump = finalizeTex(tmB, false, 1, 1, track);
  timberBump.anisotropy = 4;
  const woodFloorBump = finalizeTex(wfB, false, 1, 1, track);
  woodFloorBump.anisotropy = 4;

  let woodAssetsDisposed = false;
  track({
    dispose: () => {
      woodAssetsDisposed = true;
    },
  });

  if (typeof Image !== 'undefined') {
    const woodImg = new Image();
    woodImg.onload = () => {
      if (woodAssetsDisposed) return;

      // 6a. Horizontal photo bump map aligned 1:1 with wood_planks.jpg
      wfBCtx.drawImage(woodImg, 0, 0, 512, 512);
      const wfData = wfBCtx.getImageData(0, 0, 512, 512);
      const px = wfData.data;
      for (let i = 0; i < px.length; i += 4) {
        const lum = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
        const bumped = Math.max(0, Math.min(255, Math.round((lum - 110) * 1.9 + 128)));
        px[i] = bumped;
        px[i + 1] = bumped;
        px[i + 2] = bumped;
        px[i + 3] = 255;
      }
      wfBCtx.putImageData(wfData, 0, 0);
      woodFloorBump.needsUpdate = true;

      // 6b. Rotate real photo 90 deg so wood grain & plank joints run vertically along posts/pillars
      tmCtx.save();
      tmCtx.translate(512, 0);
      tmCtx.rotate(Math.PI * 0.5);
      tmCtx.drawImage(woodImg, 0, 0, 512, 512);
      tmCtx.restore();
      timberColor.needsUpdate = true;

      tmBCtx.save();
      tmBCtx.translate(512, 0);
      tmBCtx.rotate(Math.PI * 0.5);
      tmBCtx.drawImage(woodImg, 0, 0, 512, 512);
      tmBCtx.restore();
      const tmData = tmBCtx.getImageData(0, 0, 512, 512);
      const tpx = tmData.data;
      for (let i = 0; i < tpx.length; i += 4) {
        const lum = tpx[i] * 0.3 + tpx[i + 1] * 0.59 + tpx[i + 2] * 0.11;
        const bumped = Math.max(0, Math.min(255, Math.round((lum - 110) * 1.9 + 128)));
        tpx[i] = bumped;
        tpx[i + 1] = bumped;
        tpx[i + 2] = bumped;
        tpx[i + 3] = 255;
      }
      tmBCtx.putImageData(tmData, 0, 0);
      timberBump.needsUpdate = true;
    };
    woodImg.src = '/assets/terrain/wood_planks.jpg';
  }

  // 7. Weathered Woven Fabric Striped Awnings (muted medieval burgundy & slate-indigo on aged flax)
  const buildAwning = (colA: string, colB: string): THREE.CanvasTexture => {
    const [aC, aCtx] = makeCanvas(512, 512);
    const stripes = 8;
    const sw = 512 / stripes;
    for (let i = 0; i < stripes; i++) {
      aCtx.fillStyle = i % 2 === 0 ? colA : colB;
      aCtx.fillRect(i * sw, 0, sw, 512);
    }
    // Fine linen cross-weave texture (both warp and weft)
    for (let y = 0; y < 512; y += 4) {
      aCtx.fillStyle = y % 8 === 0 ? 'rgba(18,14,10,0.09)' : 'rgba(235,222,198,0.05)';
      aCtx.fillRect(0, y, 512, 2);
    }
    for (let x = 0; x < 512; x += 6) {
      aCtx.fillStyle = x % 12 === 0 ? 'rgba(18,14,10,0.06)' : 'rgba(235,222,198,0.03)';
      aCtx.fillRect(x, 0, 2, 512);
    }
    // Organic weathered dust & rain mottling
    for (let i = 0; i < 65; i++) {
      const mx = hash2D(i, 401) * 512;
      const my = hash2D(i, 409) * 512;
      const mr = 22 + hash2D(i, 419) * 58;
      aCtx.fillStyle = `rgba(68,54,36,${0.05 + hash2D(i, 421) * 0.08})`;
      aCtx.beginPath();
      aCtx.arc(mx, my, mr, 0, Math.PI * 2);
      aCtx.fill();
    }
    // Soft sun-baked shading along hem
    const hemGrad = aCtx.createLinearGradient(0, 340, 0, 512);
    hemGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hemGrad.addColorStop(1, 'rgba(24,18,12,0.44)');
    aCtx.fillStyle = hemGrad;
    aCtx.fillRect(0, 340, 512, 172);
    return finalizeTex(aC, true, 1, 1, track);
  };
  const awningRed = buildAwning('#743730', '#b5a68c');
  const awningBlue = buildAwning('#364f61', '#b5a68c');

  // 8. Weathered Oiled Hemp Traveler Canvas Tent Cloth (warm earthy taupe-linen)
  const [ctC, ctCtx] = makeCanvas(512, 512);
  ctCtx.fillStyle = '#9b8a6c';
  ctCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 4) {
    ctCtx.fillStyle = y % 8 === 0 ? 'rgba(48,38,24,0.09)' : 'rgba(232,218,192,0.05)';
    ctCtx.fillRect(0, y, 512, 2);
  }
  for (let x = 0; x < 512; x += 6) {
    ctCtx.fillStyle = x % 12 === 0 ? 'rgba(48,38,24,0.06)' : 'rgba(232,218,192,0.03)';
    ctCtx.fillRect(x, 0, 2, 512);
  }
  for (let i = 0; i < 85; i++) {
    const mx = hash2D(i, 431) * 512;
    const my = hash2D(i, 433) * 512;
    const mr = 20 + hash2D(i, 439) * 62;
    const shade = hash2D(i, 443) > 0.48 ? 'rgba(70,56,36,0.1)' : 'rgba(195,178,148,0.09)';
    ctCtx.fillStyle = shade;
    ctCtx.beginPath();
    ctCtx.arc(mx, my, mr, 0, Math.PI * 2);
    ctCtx.fill();
  }
  const dirtHem = ctCtx.createLinearGradient(0, 300, 0, 512);
  dirtHem.addColorStop(0, 'rgba(60,46,28,0)');
  dirtHem.addColorStop(1, 'rgba(46,36,22,0.52)');
  ctCtx.fillStyle = dirtHem;
  ctCtx.fillRect(0, 300, 512, 212);
  // Subtle stitched seam bands
  ctCtx.strokeStyle = 'rgba(54,40,24,0.5)';
  ctCtx.lineWidth = 4;
  ctCtx.setLineDash([12, 8]);
  ctCtx.beginPath();
  ctCtx.moveTo(0, 172);
  ctCtx.lineTo(512, 172);
  ctCtx.moveTo(0, 342);
  ctCtx.lineTo(512, 342);
  ctCtx.stroke();
  const canvasTent = finalizeTex(ctC, true, 1, 1, track);

  // 9. Tilled Garden Loam Soil (512px)
  const [soC, soCtx] = makeCanvas(512, 512);
  const [soB, soBCtx] = makeCanvas(512, 512);
  soCtx.fillStyle = '#4e3521';
  soCtx.fillRect(0, 0, 512, 512);
  soBCtx.fillStyle = '#404040';
  soBCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    const g = soCtx.createLinearGradient(0, y, 0, y + 64);
    g.addColorStop(0, '#332012');
    g.addColorStop(0.5, '#68482d');
    g.addColorStop(1, '#332012');
    soCtx.fillStyle = g;
    soCtx.fillRect(0, y, 512, 64);

    const gb = soBCtx.createLinearGradient(0, y, 0, y + 64);
    gb.addColorStop(0, '#181818');
    gb.addColorStop(0.5, '#eaeaea');
    gb.addColorStop(1, '#181818');
    soBCtx.fillStyle = gb;
    soBCtx.fillRect(0, y, 512, 64);
  }
  const soilColor = loadTerrainTileTexture('soil_dark.jpg', 1.4, 1.4);
  const soilBump = finalizeTex(soB, false, 1, 1, track);

  // 10. Woven Straw Archery Target (512px)
  const [tgC, tgCtx] = makeCanvas(512, 512);
  tgCtx.fillStyle = '#b49464';
  tgCtx.fillRect(0, 0, 512, 512);
  // Concentric straw coil rings
  for (let r = 248; r > 0; r -= 14) {
    tgCtx.strokeStyle = 'rgba(72,52,24,0.34)';
    tgCtx.lineWidth = 4;
    tgCtx.beginPath();
    tgCtx.arc(256, 256, r, 0, Math.PI * 2);
    tgCtx.stroke();
  }
  for (const [r, col] of [
    [224, '#e7dfd0'],
    [174, '#9a2323'],
    [126, '#e7dfd0'],
    [80, '#9a2323'],
    [38, '#d49a2a'],
  ] as const) {
    tgCtx.beginPath();
    tgCtx.arc(256, 256, r, 0, Math.PI * 2);
    tgCtx.fillStyle = col;
    tgCtx.fill();
  }
  const archeryTarget = finalizeTex(tgC, true, 1, 1, track);

  // 11. Embroidered Royal Crimson Medieval Banner
  const [bnC, bnCtx] = makeCanvas(256, 512);
  bnCtx.fillStyle = '#7f1d1d';
  bnCtx.fillRect(0, 0, 256, 512);
  bnCtx.strokeStyle = '#d4a34c';
  bnCtx.lineWidth = 14;
  bnCtx.strokeRect(20, 20, 216, 472);
  // Heraldic sword & sun crest
  bnCtx.fillStyle = '#d4a34c';
  bnCtx.beginPath();
  bnCtx.arc(128, 190, 48, 0, Math.PI * 2);
  bnCtx.fill();
  bnCtx.fillStyle = '#7f1d1d';
  bnCtx.beginPath();
  bnCtx.arc(128, 190, 32, 0, Math.PI * 2);
  bnCtx.fill();
  bnCtx.fillStyle = '#e5bd6d';
  bnCtx.fillRect(118, 130, 20, 180);
  bnCtx.fillRect(88, 224, 80, 16);
  const bannerCloth = finalizeTex(bnC, true, 1, 1, track);

  // 11b. Blue-and-Gold Quartered Heraldic Shield Crest (matches manor doorway reference!)
  const [shC, shCtx] = makeCanvas(256, 256);
  shCtx.clearRect(0, 0, 256, 256);
  shCtx.beginPath();
  shCtx.moveTo(28, 20);
  shCtx.lineTo(228, 20);
  shCtx.lineTo(228, 134);
  shCtx.quadraticCurveTo(220, 208, 128, 240);
  shCtx.quadraticCurveTo(36, 208, 28, 134);
  shCtx.closePath();
  shCtx.save();
  shCtx.clip();
  shCtx.fillStyle = '#3b6796';
  shCtx.fillRect(0, 0, 128, 128);
  shCtx.fillRect(128, 128, 128, 128);
  shCtx.fillStyle = '#d4a63a';
  shCtx.fillRect(128, 0, 128, 128);
  shCtx.fillRect(0, 128, 128, 128);
  shCtx.restore();
  shCtx.strokeStyle = '#9aa1aa';
  shCtx.lineWidth = 14;
  shCtx.stroke();
  shCtx.strokeStyle = 'rgba(28,32,38,0.45)';
  shCtx.lineWidth = 3;
  shCtx.beginPath();
  shCtx.moveTo(128, 22);
  shCtx.lineTo(128, 236);
  shCtx.moveTo(30, 128);
  shCtx.lineTo(226, 128);
  shCtx.stroke();
  const shieldCrest = finalizeTex(shC, true, 1, 1, track);

  // 12. Woven Campsite Rug (organic woven medallion without sharp diamonds)
  const [rgC, rgCtx] = makeCanvas(256, 256);
  rgCtx.fillStyle = '#7c2d23';
  rgCtx.fillRect(0, 0, 256, 256);
  rgCtx.strokeStyle = '#d4a34c';
  rgCtx.lineWidth = 12;
  rgCtx.strokeRect(18, 18, 220, 220);
  rgCtx.fillStyle = '#a44816';
  rgCtx.beginPath();
  rgCtx.arc(128, 128, 62, 0, Math.PI * 2);
  rgCtx.fill();
  rgCtx.strokeStyle = '#e2be76';
  rgCtx.lineWidth = 6;
  rgCtx.beginPath();
  rgCtx.arc(128, 128, 44, 0, Math.PI * 2);
  rgCtx.stroke();
  const rugCloth = finalizeTex(rgC, true, 1, 1, track);

  // 13. Seamless Natural Mossy Cobblestone Plaza (from real sliced cobblestone tile!)
  const [, pcBCtx] = makeCanvas(512, 512);
  const [pcB] = [pcBCtx.canvas];
  pcBCtx.fillStyle = '#1e1e1e';
  pcBCtx.fillRect(0, 0, 512, 512);
  const gridN = 8;
  const cell = 512 / gridN;
  for (let gx = 0; gx < gridN; gx++) {
    for (let gy = 0; gy < gridN; gy++) {
      const cx = (gx + 0.5 + (hash2D(gx, gy) - 0.5) * 0.25) * cell;
      const cy = (gy + 0.5 + (hash2D(gy, gx) - 0.5) * 0.25) * cell;
      const rw = cell * (0.37 + hash2D(gx * 2, gy) * 0.08);
      const rh = cell * (0.34 + hash2D(gx, gy * 3) * 0.1);
      const bv = Math.floor(155 + hash2D(gx + 3, gy + 9) * 75);
      pcBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      pcBCtx.beginPath();
      pcBCtx.roundRect(cx - rw + 2, cy - rh + 2, rw * 2 - 4, rh * 2 - 4, 8);
      pcBCtx.fill();
    }
  }
  const plazaCobbleColor = loadTerrainTileTexture('cobble_moss.jpg', 4.2, 4.2);
  const plazaCobbleBump = finalizeTex(pcB, false, 4.2, 4.2, track);

  // 13b. Inlaid AetherKnight Heraldic Stone & Gilded Bronze Plaza Medallion (1024px, crisp weathered look!)
  const [lgC, lgCtx] = makeCanvas(1024, 1024);
  const [lgB, lgBCtx] = makeCanvas(1024, 1024);
  lgCtx.clearRect(0, 0, 1024, 1024);
  lgBCtx.fillStyle = '#787878';
  lgBCtx.fillRect(0, 0, 1024, 1024);

  const cx0 = 512;
  const cy0 = 512;

  // Base circular dressed slate medallion stone
  const stoneGrad = lgCtx.createRadialGradient(cx0, cy0, 90, cx0, cy0, 492);
  stoneGrad.addColorStop(0.0, '#494e56');
  stoneGrad.addColorStop(0.62, '#3d4147');
  stoneGrad.addColorStop(0.84, '#565249');
  stoneGrad.addColorStop(1.0, '#4c4942');
  lgCtx.save();
  lgCtx.beginPath();
  lgCtx.arc(cx0, cy0, 492, 0, Math.PI * 2);
  lgCtx.fillStyle = stoneGrad;
  lgCtx.fill();
  lgCtx.clip();

  // Radial flagstone joints so emblem feels genuinely inlaid in stone
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    lgCtx.strokeStyle = 'rgba(24,22,19,0.42)';
    lgCtx.lineWidth = i % 3 === 0 ? 5 : 2.5;
    lgCtx.beginPath();
    lgCtx.moveTo(cx0 + Math.cos(ang) * 280, cy0 + Math.sin(ang) * 280);
    lgCtx.lineTo(cx0 + Math.cos(ang) * 495, cy0 + Math.sin(ang) * 495);
    lgCtx.stroke();

    lgBCtx.strokeStyle = '#242424';
    lgBCtx.lineWidth = i % 3 === 0 ? 7 : 4;
    lgBCtx.beginPath();
    lgBCtx.moveTo(cx0 + Math.cos(ang) * 280, cy0 + Math.sin(ang) * 280);
    lgBCtx.lineTo(cx0 + Math.cos(ang) * 495, cy0 + Math.sin(ang) * 495);
    lgBCtx.stroke();
  }
  // Subtle stone weathering speckle
  for (let i = 0; i < 1200; i++) {
    const px = hash2D(i, 301) * 1024;
    const py = hash2D(i, 307) * 1024;
    const sz = 1.5 + hash2D(i, 311) * 3.5;
    lgCtx.fillStyle = hash2D(i, 313) > 0.5 ? 'rgba(225,220,206,0.08)' : 'rgba(18,16,14,0.12)';
    lgCtx.fillRect(px, py, sz, sz);
  }
  lgCtx.restore();

  // Concentric antique-gold & carved stone inlay rings
  const drawRing = (r: number, lw: number, color: string, bumpColor: string) => {
    lgCtx.strokeStyle = color;
    lgCtx.lineWidth = lw;
    lgCtx.beginPath();
    lgCtx.arc(cx0, cy0, r, 0, Math.PI * 2);
    lgCtx.stroke();

    lgBCtx.strokeStyle = bumpColor;
    lgBCtx.lineWidth = lw + 2;
    lgBCtx.beginPath();
    lgBCtx.arc(cx0, cy0, r, 0, Math.PI * 2);
    lgBCtx.stroke();
  };
  drawRing(476, 18, '#b58d3e', '#d8d8d8');
  drawRing(452, 6, '#e2c276', '#ededed');
  drawRing(348, 12, '#b58d3e', '#d4d4d4');
  drawRing(322, 4, '#d8b668', '#c8c8c8');
  drawRing(248, 8, '#8d6c2f', '#cfcfcf');

  // 8-Pointed royal compass star rays behind central crest
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 - Math.PI * 0.5;
    const tipR = i % 2 === 0 ? 316 : 244;
    const baseR = 110;
    const spread = i % 2 === 0 ? 0.14 : 0.1;
    lgCtx.beginPath();
    lgCtx.moveTo(cx0 + Math.cos(ang) * tipR, cy0 + Math.sin(ang) * tipR);
    lgCtx.lineTo(cx0 + Math.cos(ang - spread) * baseR, cy0 + Math.sin(ang - spread) * baseR);
    lgCtx.lineTo(cx0 + Math.cos(ang + spread) * baseR, cy0 + Math.sin(ang + spread) * baseR);
    lgCtx.closePath();
    lgCtx.fillStyle = i % 2 === 0 ? '#c9a34c' : '#8d7238';
    lgCtx.fill();
    lgCtx.strokeStyle = '#3b2e16';
    lgCtx.lineWidth = 3;
    lgCtx.stroke();

    lgBCtx.beginPath();
    lgBCtx.moveTo(cx0 + Math.cos(ang) * tipR, cy0 + Math.sin(ang) * tipR);
    lgBCtx.lineTo(cx0 + Math.cos(ang - spread) * baseR, cy0 + Math.sin(ang - spread) * baseR);
    lgBCtx.lineTo(cx0 + Math.cos(ang + spread) * baseR, cy0 + Math.sin(ang + spread) * baseR);
    lgBCtx.closePath();
    lgBCtx.fillStyle = '#e0e0e0';
    lgBCtx.fill();
  }

  // Central Heraldic Shield
  lgCtx.save();
  lgCtx.beginPath();
  lgCtx.moveTo(cx0 - 94, cy0 - 114);
  lgCtx.lineTo(cx0 + 94, cy0 - 114);
  lgCtx.lineTo(cx0 + 94, cy0 + 8);
  lgCtx.quadraticCurveTo(cx0 + 86, cy0 + 96, cx0, cy0 + 132);
  lgCtx.quadraticCurveTo(cx0 - 86, cy0 + 96, cx0 - 94, cy0 + 8);
  lgCtx.closePath();
  const shGrad = lgCtx.createLinearGradient(cx0, cy0 - 120, cx0, cy0 + 135);
  shGrad.addColorStop(0, '#2a4c73');
  shGrad.addColorStop(1, '#182b42');
  lgCtx.fillStyle = shGrad;
  lgCtx.fill();
  lgCtx.lineWidth = 14;
  lgCtx.strokeStyle = '#dfb862';
  lgCtx.stroke();
  lgCtx.restore();

  // Golden Winged Greatsword emblem inside shield
  for (const side of [-1, 1]) {
    lgCtx.save();
    lgCtx.translate(cx0, cy0 - 16);
    lgCtx.scale(side, 1);
    lgCtx.fillStyle = '#e8cf8e';
    lgCtx.beginPath();
    lgCtx.moveTo(14, -4);
    lgCtx.quadraticCurveTo(68, -46, 134, -56);
    lgCtx.quadraticCurveTo(96, -12, 114, 16);
    lgCtx.quadraticCurveTo(66, 0, 14, 18);
    lgCtx.closePath();
    lgCtx.fill();
    lgCtx.strokeStyle = '#5c4316';
    lgCtx.lineWidth = 3;
    lgCtx.stroke();
    lgCtx.restore();
  }
  // Sword blade & crossguard
  lgCtx.fillStyle = '#e9eef2';
  lgCtx.beginPath();
  lgCtx.moveTo(cx0, cy0 - 156);
  lgCtx.lineTo(cx0 + 16, cy0 - 128);
  lgCtx.lineTo(cx0 + 12, cy0 + 84);
  lgCtx.lineTo(cx0, cy0 + 114);
  lgCtx.lineTo(cx0 - 12, cy0 + 84);
  lgCtx.lineTo(cx0 - 16, cy0 - 128);
  lgCtx.closePath();
  lgCtx.fill();
  lgCtx.strokeStyle = '#475569';
  lgCtx.lineWidth = 3;
  lgCtx.stroke();
  // Crossguard & glowing azure pommel gem
  lgCtx.fillStyle = '#dfba64';
  lgCtx.fillRect(cx0 - 52, cy0 - 42, 104, 16);
  lgCtx.fillRect(cx0 - 9, cy0 - 82, 18, 44);
  lgCtx.beginPath();
  lgCtx.arc(cx0, cy0 - 90, 14, 0, Math.PI * 2);
  lgCtx.fillStyle = '#7dd3fc';
  lgCtx.fill();
  lgCtx.strokeStyle = '#dfba64';
  lgCtx.lineWidth = 5;
  lgCtx.stroke();

  // Curved engraved title lettering around outer band: "AETHER KNIGHT" & "STAMINA VILLAGE"
  const drawArcText = (text: string, radius: number, startAngle: number, step: number, bottom = false) => {
    for (const ctx of [lgCtx, lgBCtx]) {
      ctx.save();
      ctx.font = bottom ? '700 34px Georgia, serif' : '900 54px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ctx === lgCtx ? '#ecd088' : '#f2f2f2';
      if (ctx === lgCtx) {
        ctx.strokeStyle = '#2d210f';
        ctx.lineWidth = 4;
      }
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const ang = startAngle + (i - (text.length - 1) * 0.5) * step;
        ctx.save();
        ctx.translate(cx0 + Math.cos(ang) * radius, cy0 + Math.sin(ang) * radius);
        ctx.rotate(bottom ? ang - Math.PI * 0.5 : ang + Math.PI * 0.5);
        if (ctx === lgCtx) ctx.strokeText(ch, 0, 0);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }
  };
  drawArcText('AETHER KNIGHT', 402, -Math.PI * 0.5, 0.145, false);
  drawArcText('STAMINA VILLAGE', 402, Math.PI * 0.5, -0.115, true);

  const plazaLogoColor = finalizeTex(lgC, true, 1, 1, track);
  plazaLogoColor.wrapS = THREE.ClampToEdgeWrapping;
  plazaLogoColor.wrapT = THREE.ClampToEdgeWrapping;
  const plazaLogoBump = finalizeTex(lgB, false, 1, 1, track);
  plazaLogoBump.wrapS = THREE.ClampToEdgeWrapping;
  plazaLogoBump.wrapT = THREE.ClampToEdgeWrapping;

  // 14. Rich Seamless Clover Terrace Grass (from sliced 6096.jpg TL)
  const [tgGrassB, tgGrassBCtx] = makeCanvas(256, 256);
  tgGrassBCtx.fillStyle = '#7c7c7c';
  tgGrassBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const bx = hash2D(i, 233) * 256;
    const by = hash2D(i, 239) * 256;
    const h = 3 + hash2D(i, 241) * 6;
    const lean = (hash2D(i, 251) - 0.5) * 4;
    const bv = Math.floor(110 + hash2D(i, 269) * 120);
    tgGrassBCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.42)`;
    tgGrassBCtx.lineWidth = 1.6;
    tgGrassBCtx.beginPath();
    tgGrassBCtx.moveTo(bx, by);
    tgGrassBCtx.lineTo(bx + lean, by - h);
    tgGrassBCtx.stroke();
  }
  const terraceGrassColor = loadTerrainTileTexture('grass_clover.jpg', 5.5, 4.0);
  const terraceGrassBump = finalizeTex(tgGrassB, false, 5.5, 4.0, track);

  // 15. Quarry Flagstone & Crushed Gravel Terrace Floor (replaces flat tan mining terrace slab!)
  const mineTerraceColor = loadTerrainTileTexture('flagstone_dirt.jpg', 4.6, 3.8);
  const [mtB, mtBCtx] = makeCanvas(512, 512);
  mtBCtx.fillStyle = '#585858';
  mtBCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 220; i++) {
    const rx = hash2D(i, 503) * 512;
    const ry = hash2D(i, 509) * 512;
    const rw = 22 + hash2D(i, 521) * 58;
    const rh = 18 + hash2D(i, 523) * 44;
    const bv = Math.floor(110 + hash2D(i, 541) * 95);
    mtBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.34)`;
    mtBCtx.beginPath();
    mtBCtx.roundRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh, 8);
    mtBCtx.fill();
    mtBCtx.strokeStyle = 'rgba(28,28,28,0.4)';
    mtBCtx.lineWidth = 2;
    mtBCtx.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    const px = hash2D(i, 547) * 512;
    const py = hash2D(i, 557) * 512;
    const bv = hash2D(i, 563) > 0.5 ? 210 : 40;
    mtBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.28)`;
    mtBCtx.fillRect(px, py, 2 + hash2D(i, 569) * 3, 2 + hash2D(i, 571) * 3);
  }
  const mineTerraceBump = finalizeTex(mtB, false, 4.6, 3.8, track);

  // 16. Muddy Earth & Scattered Straw Animal Pen Bedding (replaces flat tan rectangles!)
  const [pgC, pgCtx] = makeCanvas(512, 512);
  const [pgB, pgBCtx] = makeCanvas(512, 512);
  pgCtx.fillStyle = '#6c573c';
  pgCtx.fillRect(0, 0, 512, 512);
  pgBCtx.fillStyle = '#6e6e6e';
  pgBCtx.fillRect(0, 0, 512, 512);
  // Damp soil variation & trampled patches
  for (let i = 0; i < 140; i++) {
    const px = hash2D(i, 601) * 512;
    const py = hash2D(i, 607) * 512;
    const rx = 18 + hash2D(i, 613) * 60;
    const ry = 14 + hash2D(i, 617) * 44;
    const dark = hash2D(i, 619) > 0.46;
    pgCtx.fillStyle = dark ? 'rgba(62,46,30,0.28)' : 'rgba(128,104,68,0.22)';
    pgCtx.beginPath();
    pgCtx.ellipse(px, py, rx, ry, hash2D(i, 631) * Math.PI, 0, Math.PI * 2);
    pgCtx.fill();
    const bv = dark ? 52 : 140;
    pgBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.28)`;
    pgBCtx.beginPath();
    pgBCtx.ellipse(px, py, rx * 0.8, ry * 0.8, hash2D(i, 631) * Math.PI, 0, Math.PI * 2);
    pgBCtx.fill();
  }
  // Scattered dry straw blades
  for (let i = 0; i < 650; i++) {
    const sx = hash2D(i, 641) * 512;
    const sy = hash2D(i, 643) * 512;
    const len = 8 + hash2D(i, 647) * 18;
    const ang = hash2D(i, 653) * Math.PI * 2;
    const warm = hash2D(i, 659);
    pgCtx.strokeStyle = warm > 0.4 ? 'rgba(176,144,82,0.55)' : 'rgba(142,114,62,0.48)';
    pgCtx.lineWidth = 1.6 + warm * 1.2;
    pgCtx.beginPath();
    pgCtx.moveTo(sx, sy);
    pgCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    pgCtx.stroke();
    pgBCtx.strokeStyle = 'rgba(215,215,215,0.45)';
    pgBCtx.lineWidth = 2;
    pgBCtx.beginPath();
    pgBCtx.moveTo(sx, sy);
    pgBCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    pgBCtx.stroke();
  }
  // Edge moss/mud tuft vignette
  for (let i = 0; i < 45; i++) {
    const gx = hash2D(i, 673) * 512;
    const gy = hash2D(i, 677) * 512;
    pgCtx.fillStyle = `rgba(74,90,48,${0.12 + hash2D(i, 683) * 0.14})`;
    pgCtx.beginPath();
    pgCtx.arc(gx, gy, 10 + hash2D(i, 691) * 20, 0, Math.PI * 2);
    pgCtx.fill();
  }
  const penGroundColor = finalizeTex(pgC, true, 1.8, 1.4, track);
  const penGroundBump = finalizeTex(pgB, false, 1.8, 1.4, track);

  return {
    windowColor,
    windowEmissive,
    roofColor,
    roofBlueSlateColor,
    roofBump,
    plasterColor,
    plasterBump,
    cliffColor,
    cliffBump,
    masonryColor,
    masonryBump,
    timberColor,
    timberBump,
    woodFloorColor,
    woodFloorBump,
    awningRed,
    awningBlue,
    canvasTent,
    soilColor,
    soilBump,
    archeryTarget,
    bannerCloth,
    shieldCrest,
    rugCloth,
    plazaCobbleColor,
    plazaCobbleBump,
    plazaLogoColor,
    plazaLogoBump,
    terraceGrassColor,
    terraceGrassBump,
    mineTerraceColor,
    mineTerraceBump,
    penGroundColor,
    penGroundBump,
  };
}
