import * as THREE from 'three';
import {
  DEMON_DUNGEON_GATES,
  DEMON_DUNGEON_ROOMS,
  type DungeonGateDef,
} from '../demonDungeonConfig';
import type { WorldMapData } from '../mapData';
import type { ProceduralTexturePack } from '../textures';
import { createTorchClusterController } from './torchEffect';
import { seededRand, type TrackDisposableFn, type WalkablePlatform, type WorldCollider } from './types';

export interface DemonDungeonController {
  unlockGate: (gateIdx: number) => void;
  isGateOpen: (gateIdx: number) => boolean;
  update: (dt: number, sceneryClock: number, freezeScenery: boolean, playerPos?: THREE.Vector3) => void;
}

interface GateRuntime {
  def: DungeonGateDef;
  isOpen: boolean;
  openProgress: number; // 0 = locked, 1 = fully open
  portcullisGroup?: THREE.Group;
  doorLeftPivot?: THREE.Group;
  doorRightPivot?: THREE.Group;
  sealMaterials: THREE.MeshStandardMaterial[];
  colliders: WorldCollider[];
  baseY: number;
}

/* -------------------------------------------------------------------------- */
/*  High-Resolution Procedural PBR Textures (Sharp, Crisp, Zero-404)          */
/* -------------------------------------------------------------------------- */

function createDungeonFlagstoneTextures(track: TrackDisposableFn): {
  color: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const rand = seededRand(88113);

  // Dark mortar seam base
  cCtx.fillStyle = '#181415';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1a1a1a';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = size / cols;
    const xOff = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + xOff + 4;
      const by = r * rowH + 4;
      const bw = colW - 8;
      const bh = rowH - 8;
      const v = Math.floor(54 + rand() * 24);
      const redBias = Math.floor(rand() * 8);
      cCtx.fillStyle = `rgb(${v + redBias}, ${v}, ${v + 2})`;
      cCtx.fillRect(bx, by, bw, bh);

      // Subtle bevel edge highlight
      cCtx.strokeStyle = `rgba(130, 118, 116, ${0.22 + rand() * 0.14})`;
      cCtx.lineWidth = 2;
      cCtx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);

      // Inner bump block
      const bv = Math.floor(175 + rand() * 48);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

      // Worn stone roughness (lower = slight sheen)
      const rv = Math.floor(148 + rand() * 58);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

      // Fine carved stone cracks
      if (rand() < 0.55) {
        const cx1 = bx + 12 + rand() * (bw - 24);
        const cy1 = by + 12 + rand() * (bh - 24);
        cCtx.strokeStyle = 'rgba(18, 14, 14, 0.6)';
        cCtx.lineWidth = 1.5;
        cCtx.beginPath();
        cCtx.moveTo(cx1, cy1);
        cCtx.lineTo(cx1 + (rand() - 0.5) * 44, cy1 + (rand() - 0.5) * 34);
        cCtx.stroke();
        bCtx.strokeStyle = '#333333';
        bCtx.lineWidth = 2;
        bCtx.beginPath();
        bCtx.moveTo(cx1, cy1);
        bCtx.lineTo(cx1 + (rand() - 0.5) * 44, cy1 + (rand() - 0.5) * 34);
        bCtx.stroke();
      }
    }
  }

  // Crisp mineral grain speckles
  for (let i = 0; i < 3600; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const light = rand() > 0.5;
    cCtx.fillStyle = light ? 'rgba(180,165,160,0.08)' : 'rgba(12,10,10,0.16)';
    cCtx.fillRect(px, py, 2, 2);
    bCtx.fillStyle = light ? 'rgba(240,240,240,0.09)' : 'rgba(60,60,60,0.12)';
    bCtx.fillRect(px, py, 2, 2);
  }

  const color = track(new THREE.CanvasTexture(colorCanvas));
  color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = color.wrapT = THREE.RepeatWrapping;
  color.anisotropy = 8;

  const bump = track(new THREE.CanvasTexture(bumpCanvas));
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = 8;

  const roughness = track(new THREE.CanvasTexture(roughCanvas));
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = 8;

  return { color, bump, roughness };
}

function createMoltenLavaTexture(track: TrackDisposableFn): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(66619);

  // Incandescent magma core
  const baseGrad = ctx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#ff4800');
  baseGrad.addColorStop(0.5, '#ff7b00');
  baseGrad.addColorStop(1, '#e63200');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Glowing white-yellow veins
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 68;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(255, 245, 160, 0.92)');
    g.addColorStop(0.35, 'rgba(255, 168, 32, 0.72)');
    g.addColorStop(1, 'rgba(255, 72, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark cooled basalt crust plates floating in magma
  for (let i = 0; i < 64; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rx = 14 + rand() * 34;
    const ry = 10 + rand() * 26;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rand() * Math.PI);
    ctx.fillStyle = rand() > 0.35 ? 'rgba(38, 12, 8, 0.85)' : 'rgba(64, 18, 10, 0.72)';
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2;
      const rad = 0.72 + rand() * 0.42;
      const px = Math.cos(ang) * rx * rad;
      const py = Math.sin(ang) * ry * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 145, 32, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createBloodPoolTexture(track: TrackDisposableFn): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(90211);

  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 130);
  grad.addColorStop(0, '#a80c14');
  grad.addColorStop(0.55, '#6b070c');
  grad.addColorStop(1, '#300205');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 24; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(248, 60, 68, 0.35)');
    g.addColorStop(1, 'rgba(80, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createPentagramTexture(track: TrackDisposableFn): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft fiery underglow
  const glow = ctx.createRadialGradient(cx, cy, 40, cx, cy, 470);
  glow.addColorStop(0, 'rgba(255, 110, 24, 0.36)');
  glow.addColorStop(0.55, 'rgba(220, 42, 16, 0.22)');
  glow.addColorStop(1, 'rgba(180, 20, 10, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#ff6b1a';
  ctx.shadowColor = '#ff3800';
  ctx.shadowBlur = 18;

  // Outer double rings
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 430, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 376, 0, Math.PI * 2);
  ctx.stroke();

  // Inner ring
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 130, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp glowing pentagram star
  const rStar = 368;
  const starPts: Array<[number, number]> = [];
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    starPts.push([cx + Math.cos(a) * rStar, cy + Math.sin(a) * rStar]);
  }
  ctx.strokeStyle = '#ff922b';
  ctx.lineWidth = 11;
  ctx.beginPath();
  const order = [0, 2, 4, 1, 3, 0];
  order.forEach((idx, i) => {
    if (i === 0) ctx.moveTo(starPts[idx][0], starPts[idx][1]);
    else ctx.lineTo(starPts[idx][0], starPts[idx][1]);
  });
  ctx.stroke();

  // White-hot inner accent stroke
  ctx.strokeStyle = '#fff0a6';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Runic glyphs between outer rings
  ctx.fillStyle = '#ffaa44';
  ctx.font = 'bold 34px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const glyphs = ['ᛟ', 'ᚱ', 'ᚦ', 'ᚨ', 'ᛊ', 'ᛏ', 'ᛗ', 'ᛞ', 'ᚲ', 'ᚾ', 'ᛉ', 'ᚷ', 'ᚹ', 'ᛇ', 'ᛈ', 'ᛒ'];
  for (let i = 0; i < glyphs.length; i++) {
    const ang = (i / glyphs.length) * Math.PI * 2;
    const gx = cx + Math.cos(ang) * 403;
    const gy = cy + Math.sin(ang) * 403;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillText(glyphs[i], 0, 0);
    ctx.restore();
  }

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createTortureSigilTexture(track: TrackDisposableFn): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = 256;
  const cy = 256;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = '#ef4444';
  ctx.shadowColor = '#b91c1c';
  ctx.shadowBlur = 14;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 200, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 150, 0, Math.PI * 2);
  ctx.stroke();

  // Four-pointed blade cross
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 215, cy + Math.sin(a) * 215);
  }
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const b = a + Math.PI / 4;
    const x1 = cx + Math.cos(a) * 185;
    const y1 = cy + Math.sin(a) * 185;
    const x2 = cx + Math.cos(b) * 82;
    const y2 = cy + Math.sin(b) * 82;
    if (i === 0) ctx.moveTo(x1, y1);
    else ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.closePath();
  ctx.stroke();

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createCarpetTexture(track: TrackDisposableFn): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6e1018';
  ctx.fillRect(0, 0, w, h);

  // Gold embroidered edge borders
  ctx.fillStyle = '#d4a13d';
  ctx.fillRect(8, 0, 14, h);
  ctx.fillRect(w - 22, 0, 14, h);
  ctx.fillStyle = '#991b22';
  ctx.fillRect(28, 0, w - 56, h);

  // Subtle woven diamond motifs
  ctx.strokeStyle = 'rgba(212, 161, 61, 0.55)';
  ctx.lineWidth = 3;
  for (let y = 32; y < h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(w / 2, y - 22);
    ctx.lineTo(w / 2 + 44, y);
    ctx.lineTo(w / 2, y + 22);
    ctx.lineTo(w / 2 - 44, y);
    ctx.closePath();
    ctx.stroke();
  }

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/* -------------------------------------------------------------------------- */
/*  Main 6-Room Demon Dungeon Builder                                         */
/* -------------------------------------------------------------------------- */

export function buildDemonDungeon(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  mapData: WorldMapData,
  colliders: WorldCollider[],
  platforms: WalkablePlatform[],
  track: TrackDisposableFn,
): DemonDungeonController {
  if (mapData.biome !== 'demon_dungeon') {
    return {
      unlockGate: () => {},
      isGateOpen: () => true,
      update: () => {},
    };
  }

  const root = new THREE.Group();
  root.name = 'DemonDungeonWorld';
  scene.add(root);

  const rand = seededRand(603306);
  const torches = createTorchClusterController();

  // Textures & PBR Materials
  const flagTex = createDungeonFlagstoneTextures(track);
  const lavaTex = createMoltenLavaTexture(track);
  const lavaFallTex = createMoltenLavaTexture(track);
  const bloodTex = createBloodPoolTexture(track);
  const pentagramTex = createPentagramTexture(track);
  const tortureSigilTex = createTortureSigilTexture(track);
  const carpetTex = createCarpetTexture(track);

  const makeFloorMat = (repX: number, repZ: number, tint = 0xa69894): THREE.MeshStandardMaterial => {
    const c = track(flagTex.color.clone());
    c.repeat.set(repX, repZ);
    c.needsUpdate = true;
    const b = track(flagTex.bump.clone());
    b.repeat.set(repX, repZ);
    b.needsUpdate = true;
    const r = track(flagTex.roughness.clone());
    r.repeat.set(repX, repZ);
    r.needsUpdate = true;
    return track(
      new THREE.MeshStandardMaterial({
        map: c,
        bumpMap: b,
        bumpScale: 0.28,
        roughnessMap: r,
        roughness: 0.74,
        metalness: 0.16,
        color: tint,
      }),
    );
  };

  const wallStoneMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.castleStoneColor,
      bumpMap: textures.castleStoneBump,
      bumpScale: 0.36,
      color: 0x5c504f,
      roughness: 0.88,
      metalness: 0.08,
    }),
  );

  const darkRockMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.stoneRockColor,
      bumpMap: textures.stoneRockBump,
      bumpScale: 0.45,
      color: 0x3b3133,
      roughness: 0.94,
      metalness: 0.06,
    }),
  );

  const ironMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d292d,
      roughness: 0.36,
      metalness: 0.88,
    }),
  );

  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4a146,
      roughness: 0.26,
      metalness: 0.9,
    }),
  );

  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffc83b,
      emissive: 0x704200,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.94,
    }),
  );

  const woodMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.barkColor,
      bumpMap: textures.barkBump,
      bumpScale: 0.18,
      color: 0x613d25,
      roughness: 0.86,
      metalness: 0.05,
    }),
  );

  const boneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdcd0bc,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );

  const crystalRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b3b,
      emissive: 0xd91212,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.25,
    }),
  );

  const lavaMat = track(
    new THREE.MeshStandardMaterial({
      map: lavaTex,
      emissiveMap: lavaTex,
      emissive: new THREE.Color(0xff6b1a),
      emissiveIntensity: 1.9,
      roughness: 0.28,
      metalness: 0.05,
    }),
  );

  const lavaFallMat = track(
    new THREE.MeshStandardMaterial({
      map: lavaFallTex,
      emissiveMap: lavaFallTex,
      emissive: new THREE.Color(0xff7714),
      emissiveIntensity: 2.1,
      roughness: 0.22,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );

  const bloodMat = track(
    new THREE.MeshStandardMaterial({
      map: bloodTex,
      emissive: new THREE.Color(0x520004),
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.25,
    }),
  );

  const carpetMat = track(
    new THREE.MeshStandardMaterial({
      map: carpetTex,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );

  const statueMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.castleStoneColor,
      bumpMap: textures.castleStoneBump,
      bumpScale: 0.22,
      color: 0x625a5d,
      roughness: 0.72,
      metalness: 0.18,
    }),
  );

  /* ------------------------- Geometry & Collider Helpers ------------------------- */

  const registerWallLine = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    radius = 0.85,
    step = 1.4,
    minY = -2,
    maxY = 12,
    targetArr: WorldCollider[] = colliders,
  ) => {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const count = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const col: WorldCollider = {
        x: x1 + (x2 - x1) * t,
        z: z1 + (z2 - z1) * t,
        radius,
        minY,
        maxY,
      };
      targetArr.push(col);
      if (targetArr !== colliders) colliders.push(col);
    }
  };

  const addWalkableSlab = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    topY: number,
    thickness = 1.8,
    mat?: THREE.Material,
  ) => {
    const floorMat = mat ?? makeFloorMat(Math.max(1, Math.round(w / 6)), Math.max(1, Math.round(d / 6)));
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, thickness, d)), floorMat);
    mesh.position.set(cx, topY - thickness * 0.5, cz);
    mesh.receiveShadow = true;
    root.add(mesh);

    platforms.push({
      kind: 'box',
      x: cx,
      z: cz,
      topY,
      halfW: w * 0.5,
      halfD: d * 0.5,
    });
    return mesh;
  };

  const addStoneWall = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    baseY: number,
    height: number,
    thickness = 1.15,
    mat: THREE.Material = wallStoneMat,
    addCol = true,
  ) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.1) return;
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(len, height, thickness)), mat);
    mesh.position.set((x1 + x2) * 0.5, baseY + height * 0.5, (z1 + z2) * 0.5);
    mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    // Top stone cornice cap
    const cap = new THREE.Mesh(
      track(new THREE.BoxGeometry(len + 0.2, 0.35, thickness + 0.35)),
      darkRockMat,
    );
    cap.position.set((x1 + x2) * 0.5, baseY + height + 0.15, (z1 + z2) * 0.5);
    cap.rotation.y = mesh.rotation.y;
    root.add(cap);

    if (addCol) {
      registerWallLine(x1, z1, x2, z2, thickness * 0.65, 1.35, baseY - 2, baseY + height + 4);
    }
  };

  const addLowParapet = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    baseY: number,
    height = 1.05,
    addCol = true,
  ) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(len, height, 0.78)), wallStoneMat);
    mesh.position.set((x1 + x2) * 0.5, baseY + height * 0.5, (z1 + z2) * 0.5);
    mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    // Stone coping cap along parapet top for crisp silhouette
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(len + 0.14, 0.2, 0.96)), darkRockMat);
    cap.position.set((x1 + x2) * 0.5, baseY + height + 0.08, (z1 + z2) * 0.5);
    cap.rotation.y = mesh.rotation.y;
    root.add(cap);
    if (addCol) {
      registerWallLine(x1, z1, x2, z2, 0.72, 0.95, baseY - 2, baseY + 10);
    }
  };

  const guideRuneMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xb08a62,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const addGuideChevron = (x: number, y: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, y + 0.06, z);
    g.rotation.y = rotY;
    for (const side of [-1, 1]) {
      const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.02, 1.35)), guideRuneMat);
      bar.position.set(side * 0.42, 0, -0.3);
      bar.rotation.y = side * 0.65;
      g.add(bar);
    }
    root.add(g);
  };

  const addBrazier = (x: number, y: number, z: number, scale = 1.0, lightRange = 16, intensity = 2.6) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);

    const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.62, 0.36, 8)), darkRockMat);
    base.position.y = 0.18;
    const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.3, 0.92, 8)), ironMat);
    stem.position.y = 0.72;
    const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.34, 0.42, 8)), ironMat);
    bowl.position.y = 1.26;
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.6, 0.06, 6, 12)), brassMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.46;
    const coals = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.5, 0.38, 0.18, 8)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0x3b0f0a,
          emissive: 0xff4500,
          emissiveIntensity: 1.5,
          roughness: 0.7,
        }),
      ),
    );
    coals.position.y = 1.42;

    g.add(base, stem, bowl, rim, coals);
    root.add(g);

    torches.addSite({
      x,
      y: y + 1.55 * scale,
      z,
      scale: 1.15 * scale,
      range: lightRange,
      baseIntensity: intensity,
    });
  };

  const addWallTorch = (x: number, y: number, z: number) => {
    const sconce = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.05, 0.72, 6)), ironMat);
    sconce.position.set(x, y, z);
    root.add(sconce);
    torches.addSite({ x, y: y + 0.44, z, scale: 0.78, range: 13, baseIntensity: 1.9 });
  };

  const swingingCages: Array<{ group: THREE.Group; phase: number; baseRotZ: number }> = [];
  const addHangingCage = (x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y + 6.8, z);

    const chain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 3.0, 6)), ironMat);
    chain.position.y = -1.5;
    g.add(chain);

    const topCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.75, 0.85, 0.18, 8)), ironMat);
    topCap.position.y = -3.05;
    const botCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.82, 0.78, 0.18, 8)), ironMat);
    botCap.position.y = -5.15;
    g.add(topCap, botCap);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 6)), ironMat);
      bar.position.set(Math.cos(a) * 0.72, -4.1, Math.sin(a) * 0.72);
      g.add(bar);
    }

    root.add(g);
    swingingCages.push({ group: g, phase: rand() * Math.PI * 2, baseRotZ: (rand() - 0.5) * 0.04 });
  };

  const addGargoyleStatue = (x: number, y: number, z: number, rotY: number, scale = 1.0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    // Pedestal
    const pedBase = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.45, 2.1)), darkRockMat);
    pedBase.position.y = 0.22;
    const pedShaft = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 1.65, 1.55)), statueMat);
    pedShaft.position.y = 1.25;
    const pedTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 0.28, 1.9)), darkRockMat);
    pedTop.position.y = 2.18;

    // Body
    const torso = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.44, 1.45, 8)), statueMat);
    torso.position.y = 3.05;
    const head = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.42, 0)), statueMat);
    head.position.set(0, 4.05, 0.08);
    // Glowing red eyes
    const eyeMat = track(
      new THREE.MeshBasicMaterial({ color: 0xff3b1a }),
    );
    const eyeL = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 6, 6)), eyeMat);
    eyeL.position.set(-0.14, 4.08, 0.42);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.14;

    // Curved Demon Horns
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.72, 6)), darkRockMat);
      horn.position.set(side * 0.28, 4.46, -0.05);
      horn.rotation.z = -side * 0.42;
      horn.rotation.x = -0.25;
      g.add(horn);

      // Sweeping Gargoyle Wing
      const wing = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 1.9, 0.16)), darkRockMat);
      wing.position.set(side * 0.85, 3.55, -0.42);
      wing.rotation.y = -side * 0.52;
      wing.rotation.z = -side * 0.3;
      g.add(wing);

      // Muscular forearm
      const arm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.12, 1.15, 6)), statueMat);
      arm.position.set(side * 0.62, 2.9, 0.22);
      arm.rotation.x = -0.38;
      g.add(arm);
    }

    g.add(pedBase, pedShaft, pedTop, torso, head, eyeL, eyeR);
    root.add(g);
    colliders.push({ x, z, radius: 1.15 * scale, minY: y - 1, maxY: y + 8 });
  };

  const addSpikedBarricade = (x: number, y: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;

    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.28, 0.28)), woodMat);
    beam.position.set(0, 0.72, 0);
    g.add(beam);

    for (let i = -3; i <= 3; i++) {
      const stake = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 1.85, 6)), woodMat);
      stake.position.set(i * 0.48, 0.85, 0.18);
      stake.rotation.x = 0.52;
      stake.castShadow = true;
      g.add(stake);

      const ironTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.06, 0.32, 6)), ironMat);
      ironTip.position.set(i * 0.48, 1.62, 0.64);
      ironTip.rotation.x = 0.52;
      g.add(ironTip);
    }
    root.add(g);
  };

  const addCrystalCluster = (x: number, y: number, z: number, scale = 1.0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + rand() * 0.5;
      const h = 1.1 + rand() * 1.3;
      const shard = new THREE.Mesh(track(new THREE.ConeGeometry(0.24 + rand() * 0.14, h, 5)), crystalRedMat);
      shard.position.set(Math.cos(ang) * 0.28, h * 0.42, Math.sin(ang) * 0.28);
      shard.rotation.z = (rand() - 0.5) * 0.42;
      shard.rotation.x = (rand() - 0.5) * 0.42;
      g.add(shard);
    }
    root.add(g);
  };

  const addBonesPile = (x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y + 0.08, z);
    const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 8, 8)), boneMat);
    skull.scale.set(0.95, 1.0, 1.12);
    skull.position.y = 0.14;
    g.add(skull);

    for (let i = 0; i < 4; i++) {
      const bone = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 5)), boneMat);
      bone.rotation.z = Math.PI / 2;
      bone.rotation.y = rand() * Math.PI;
      bone.position.set((rand() - 0.5) * 1.1, 0.04, (rand() - 0.5) * 0.9);
      g.add(bone);
    }
    root.add(g);
  };

  const addCrate = (x: number, y: number, z: number, scale = 1.0, rotY = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);
    const box = new THREE.Mesh(track(new THREE.BoxGeometry(1.3, 1.15, 1.3)), woodMat);
    box.position.y = 0.575;
    box.castShadow = true;
    const strap1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.36, 0.12, 1.36)), ironMat);
    strap1.position.y = 0.25;
    const strap2 = strap1.clone();
    strap2.position.y = 0.9;
    g.add(box, strap1, strap2);
    root.add(g);
  };


  /* -------------------- Interactive Gate Factory (1..5) -------------------- */

  const gates: GateRuntime[] = [];

  const buildGate = (def: DungeonGateDef) => {
    const g = new THREE.Group();
    g.position.set(def.x, def.y, def.z);
    if (def.axis === 'z') {
      g.rotation.y = Math.PI / 2;
    }

    const halfW = def.width * 0.5;
    const archH = def.style === 'horned_doors' ? 9.4 : 8.6;
    const sealMaterials: THREE.MeshStandardMaterial[] = [];

    // Tall monumental stone archway flanking pillars + lintel
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, archH, 2.2)), wallStoneMat);
      pillar.position.set(side * (halfW + 0.85), archH * 0.5, 0);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(2.35, 0.9, 2.65)), darkRockMat);
      base.position.set(side * (halfW + 0.85), 0.45, 0);
      g.add(pillar, base);

      // Glowing seal rune strips on both faces of gate pillars
      const runeMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xff2b2b,
          emissive: 0xff1e00,
          emissiveIntensity: 2.2,
          roughness: 0.2,
        }),
      );
      sealMaterials.push(runeMat);
      const runeStrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, archH * 0.62, 0.16)), runeMat);
      runeStrip.position.set(side * (halfW + 0.04), archH * 0.44, 1.08);
      const runeStripBack = runeStrip.clone();
      runeStripBack.position.z = -1.08;
      g.add(runeStrip, runeStripBack);
    }

    const archLintel = new THREE.Mesh(
      track(new THREE.BoxGeometry(def.width + 4.2, 1.9, 2.45)),
      wallStoneMat,
    );
    archLintel.position.set(0, archH + 0.6, 0);
    archLintel.castShadow = true;
    g.add(archLintel);

    // Horned skull keystone over arch
    const keystone = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.95, 0)), boneMat);
    keystone.position.set(0, archH + 1.0, 1.1);
    const keystoneBack = keystone.clone();
    keystoneBack.position.z = -1.1;
    g.add(keystone, keystoneBack);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(track(new THREE.ConeGeometry(0.26, 1.8, 6)), darkRockMat);
      horn.position.set(s * 0.95, archH + 1.75, 1.0);
      horn.rotation.z = -s * 0.52;
      g.add(horn);
    }

    const runtime: GateRuntime = {
      def,
      isOpen: false,
      openProgress: 0,
      sealMaterials,
      colliders: [],
      baseY: def.y,
    };

    if (def.style === 'portcullis') {
      const port = new THREE.Group();
      const barCount = 13;
      for (let i = 0; i < barCount; i++) {
        const bx = -halfW + 0.55 + (i / (barCount - 1)) * (def.width - 1.1);
        const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, archH - 0.8, 8)), ironMat);
        bar.position.set(bx, (archH - 0.8) * 0.5, 0);
        bar.castShadow = true;
        port.add(bar);
      }
      for (const ry of [1.6, 3.8, 6.0]) {
        const rail = new THREE.Mesh(track(new THREE.BoxGeometry(def.width, 0.28, 0.28)), ironMat);
        rail.position.set(0, ry, 0);
        port.add(rail);
      }
      const lockMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xff3b3b,
          emissive: 0xff2200,
          emissiveIntensity: 2.0,
          roughness: 0.2,
          metalness: 0.5,
        }),
      );
      sealMaterials.push(lockMat);
      const lockSigil = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.78, 0)), lockMat);
      lockSigil.position.set(0, 3.8, 0);
      port.add(lockSigil);

      g.add(port);
      runtime.portcullisGroup = port;
    } else {
      // Grand Horned Demon Double Doors (Gate 4 leading to Throne Sanctum!)
      const leafW = def.width * 0.5 - 0.1;
      const makeDoorLeaf = (side: -1 | 1) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * halfW, 0, 0);

        const slab = new THREE.Mesh(track(new THREE.BoxGeometry(leafW, archH - 0.6, 0.52)), woodMat);
        slab.position.set(-side * (leafW * 0.5), (archH - 0.6) * 0.5, 0);
        slab.castShadow = true;

        const trimTop = new THREE.Mesh(track(new THREE.BoxGeometry(leafW, 0.44, 0.64)), brassMat);
        trimTop.position.set(-side * (leafW * 0.5), archH - 1.2, 0);
        const trimMid = new THREE.Mesh(track(new THREE.BoxGeometry(leafW, 0.36, 0.62)), ironMat);
        trimMid.position.set(-side * (leafW * 0.5), archH * 0.5, 0);
        const trimBot = trimTop.clone();
        trimBot.position.y = 0.55;

        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.45, 0.08, 6, 12)), goldMat);
        ring.position.set(-side * (leafW - 0.85), 3.6, 0.42);

        const hornDeco = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 2.2, 7)), brassMat);
        hornDeco.position.set(-side * (leafW * 0.48), 6.2, 0.42);
        hornDeco.rotation.z = side * 0.45;

        pivot.add(slab, trimTop, trimMid, trimBot, ring, hornDeco);
        return pivot;
      };
      const left = makeDoorLeaf(-1);
      const right = makeDoorLeaf(1);
      g.add(left, right);
      runtime.doorLeftPivot = left;
      runtime.doorRightPivot = right;
    }

    root.add(g);

    // Register dynamic gate blocking colliders
    if (def.axis === 'z') {
      registerWallLine(def.x, def.z - halfW + 0.3, def.x, def.z + halfW - 0.3, 1.0, 1.1, -2, 12, runtime.colliders);
    } else {
      registerWallLine(def.x - halfW + 0.3, def.z, def.x + halfW - 0.3, def.z, 1.0, 1.1, -2, 12, runtime.colliders);
    }

    gates.push(runtime);
  };

  /* -------------------------------------------------------------------------- */
  /*  COLOSSAL MOLTEN LAVA CHASM (visible beneath bridges & from rooms 2,4,5,6) */
  /* -------------------------------------------------------------------------- */
  const lavaPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(88, 300)), lavaMat);
  lavaPlane.rotation.x = -Math.PI / 2;
  lavaPlane.position.set(22, -7.8, 10);
  root.add(lavaPlane);

  const chasmBackdrop = new THREE.Mesh(track(new THREE.PlaneGeometry(460, 420)), darkRockMat);
  chasmBackdrop.rotation.x = -Math.PI / 2;
  chasmBackdrop.position.set(0, -14.0, 8);
  root.add(chasmBackdrop);

  // Dramatic canyon cliffs flanking central lava chasm (never intersecting walkways!)
  for (let i = 0; i < 24; i++) {
    const cz = -96 + i * 10.5;
    for (const cx of [-5.5, 49.5]) {
      if (cz > -54 && cz < -26) continue; // bridge opening 3
      if (cz > -7 && cz < 15) continue; // corridor opening 4->5
      if (cz > 40 && cz < 64) continue; // bridge opening 5->6
      const cliff = new THREE.Mesh(
        track(new THREE.DodecahedronGeometry(6.4 + rand() * 3.4, 0)),
        darkRockMat,
      );
      cliff.position.set(cx + (rand() - 0.5) * 2.5, -5.2 + rand() * 3.2, cz);
      cliff.scale.set(1.25, 1.9 + rand() * 0.8, 1.35);
      root.add(cliff);
    }
  }

  // Towering Molten Lava Waterfall pouring from North cavern arch into chasm
  const northFall = new THREE.Mesh(track(new THREE.PlaneGeometry(14, 30)), lavaFallMat);
  northFall.position.set(22, 6.0, -88);
  root.add(northFall);
  const northFallArch = new THREE.Mesh(track(new THREE.TorusGeometry(13.5, 4.4, 8, 18, Math.PI)), darkRockMat);
  northFallArch.position.set(22, 7.2, -88);
  root.add(northFallArch);

  /* -------------------------------------------------------------------------- */
  /*  ROOM 1: CAVE ENTRANCE (-128..-80, -76..-24) — 4x AREA, ZERO OBSTRUCTION!  */
  /* -------------------------------------------------------------------------- */
  const r1 = DEMON_DUNGEON_ROOMS[0];
  // Upper spawn terrace strictly North (z: -76..-60, y = 2.4)
  addWalkableSlab(-104, -68.0, 48.8, 16.0, 2.4, 4.4);
  // Wide open flat lower combat arena (z: -60..-24, y = 0) — 100% clear path to Gate 0 at (-80, -40)!
  addWalkableSlab(-104, -42.0, 48.8, 36.8, 0, 2.4);

  // Clean vertical retaining cliff wall sealing front of upper terrace strictly outside stair opening (x = -114.6..-93.4)
  addStoneWall(-128.0, -60.0, -114.8, -60.0, 0, 3.6, 1.2, darkRockMat, true);
  addStoneWall(-93.2, -60.0, -80.0, -60.0, 0, 3.6, 1.2, darkRockMat, true);
  // Clean stair side banisters framing the grand wide descending staircase cleanly outside x = -114.2..-93.8
  addLowParapet(-114.9, -60.2, -114.9, -51.8, 0, 2.6);
  addLowParapet(-93.1, -60.2, -93.1, -51.8, 0, 2.6);

  // Grand wide sloped stone staircase (20m wide x 8m run, y: 2.4 -> 0) — treads EXACTLY flush with slopeZ!
  const stairSteps = 8;
  for (let s = 0; s < stairSteps; s++) {
    const zTop = -60.0 + (s / stairSteps) * 8.0;
    const zBot = -60.0 + ((s + 1) / stairSteps) * 8.0;
    const stepTopY = 2.4 * (1 - (s + 0.5) / stairSteps);
    const stepMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(21.2, Math.max(0.2, stepTopY), zBot - zTop + 0.08)),
      s % 2 === 0 ? wallStoneMat : makeFloorMat(3, 1, 0xaa9c95),
    );
    stepMesh.position.set(-104, stepTopY * 0.5, (zTop + zBot) * 0.5);
    stepMesh.castShadow = false;
    stepMesh.receiveShadow = true;
    root.add(stepMesh);
  }
  platforms.push({
    kind: 'box',
    x: -104,
    z: -56.0,
    topY: 2.4,
    halfW: 10.6,
    halfD: 4.5,
    slopeZ: { zStart: -60.0, yStart: 2.4, zEnd: -52.0, yEnd: 0.0 },
  });

  // Room 1 perimeter walls (East opening centered at z = -40, clear width = 11.4m -> -45.7 .. -34.3!)
  addStoneWall(r1.minX, r1.minZ, r1.maxX, r1.minZ, 0, 13.0, 1.8, darkRockMat);
  addStoneWall(r1.minX, r1.minZ, r1.minX, r1.maxZ, 0, 11.5, 1.8, darkRockMat);
  addStoneWall(r1.minX, r1.maxZ, r1.maxX, r1.maxZ, 0, 8.2, 1.6, darkRockMat);
  addStoneWall(r1.maxX, r1.minZ, r1.maxX, -45.9, 0, 10.5, 1.6);
  addStoneWall(r1.maxX, -34.1, r1.maxX, r1.maxZ, 0, 10.5, 1.6);

  // Colossal Horned Demon Skull Cave Mouth crowning the North Entrance behind Player Spawn!
  const skullGroup = new THREE.Group();
  skullGroup.position.set(-104, 2.4, -74.6);
  skullGroup.scale.setScalar(1.55);
  const cliffMound = new THREE.Mesh(track(new THREE.DodecahedronGeometry(6.8, 1)), darkRockMat);
  cliffMound.scale.set(1.6, 1.25, 0.72);
  cliffMound.position.set(0, 4.6, -1.6);
  const brow = new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 2.6, 3.0)), wallStoneMat);
  brow.position.set(0, 5.2, 0.6);
  const cheekL = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 5.2, 2.8)), wallStoneMat);
  cheekL.position.set(-3.4, 2.4, 0.8);
  const cheekR = cheekL.clone();
  cheekR.position.x = 3.4;
  const skullEyeMat = track(new THREE.MeshBasicMaterial({ color: 0xff3b1a }));
  const sEyeL = new THREE.Mesh(track(new THREE.SphereGeometry(0.65, 10, 10)), skullEyeMat);
  sEyeL.scale.set(1.3, 0.72, 0.55);
  sEyeL.position.set(-1.95, 5.1, 2.05);
  const sEyeR = sEyeL.clone();
  sEyeR.position.x = 1.95;
  for (const s of [-1, 1]) {
    const h1 = new THREE.Mesh(track(new THREE.ConeGeometry(0.72, 3.6, 8)), darkRockMat);
    h1.position.set(s * 3.8, 7.5, 0.8);
    h1.rotation.z = -s * 0.55;
    const h2 = new THREE.Mesh(track(new THREE.ConeGeometry(0.45, 2.6, 7)), boneMat);
    h2.position.set(s * 5.0, 9.6, 0.9);
    h2.rotation.z = -s * 0.15;
    skullGroup.add(h1, h2);
  }
  for (let i = -3; i <= 3; i++) {
    const fang = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, i % 2 === 0 ? 1.5 : 0.95, 6)), boneMat);
    fang.position.set(i * 0.78, 3.65, 1.8);
    fang.rotation.x = Math.PI;
    skullGroup.add(fang);
  }
  skullGroup.add(cliffMound, brow, cheekL, cheekR, sEyeL, sEyeR);
  root.add(skullGroup);

  // Cleanly grounded Room 1 perimeter props (far from central walkway & Gate 0!)
  addCrystalCluster(-121.0, 2.4, -67.0, 1.7);
  addCrystalCluster(-87.0, 2.4, -67.0, 1.6);
  addCrystalCluster(-122.0, 0, -29.5, 1.85);
  addCrystalCluster(-86.0, 0, -29.0, 1.6);
  addBonesPile(-116.0, 0, -28.0);
  addBonesPile(-96.0, 0, -27.5);
  addCrate(-123.5, 0, -48.0, 1.5, 0.25);
  addCrate(-123.0, 0, -45.2, 1.25, -0.4);
  colliders.push({ x: -123.2, z: -46.6, radius: 1.5, minY: -1, maxY: 2.5 });
  addBrazier(-114.5, 2.4, -61.8, 1.25);
  addBrazier(-93.5, 2.4, -61.8, 1.25);
  addBrazier(-84.5, 0, -47.0, 1.35);
  addBrazier(-84.5, 0, -33.0, 1.35);
  addBrazier(-116.0, 0, -54.0, 1.25);
  addBrazier(-92.0, 0, -54.0, 1.25);
  // Crisp floor guide chevrons leading straight down stairs and directly into Gate 0!
  addGuideChevron(-104.0, 0, -49.0, Math.PI);
  addGuideChevron(-104.0, 0, -40.0, Math.PI / 2);
  addGuideChevron(-91.0, 0, -40.0, Math.PI / 2);

  /* ------------------------- Connector 1 -> 2 Bridge (12m x 14m, wide open!) ------------------------- */
  addWalkableSlab(-74, -40, 14.8, 14.8, 0, 2.2);
  addLowParapet(-80.8, -46.8, -67.2, -46.8, 0, 1.3);
  addLowParapet(-80.8, -33.2, -67.2, -33.2, 0, 1.3);

  /* -------------------------------------------------------------------------- */
  /*  ROOM 2: GUARD CAVERN & BLOOD POOLS (-68..-8, -76..-24) — 4x AREA!         */
  /* -------------------------------------------------------------------------- */
  const r2 = DEMON_DUNGEON_ROOMS[1];
  addWalkableSlab(-38, -50, 61.2, 53.2, 0, 2.4);

  addStoneWall(r2.minX, r2.minZ, r2.maxX, r2.minZ, 0, 12.0, 1.8, darkRockMat);
  addStoneWall(r2.minX, r2.maxZ, r2.maxX, r2.maxZ, 0, 8.2, 1.6, darkRockMat);
  addStoneWall(r2.minX, r2.minZ, r2.minX, -45.9, 0, 10.5, 1.6);
  addStoneWall(r2.minX, -34.1, r2.minX, r2.maxZ, 0, 10.5, 1.6);
  addStoneWall(r2.maxX, r2.minZ, r2.maxX, -45.9, 0, 10.5, 1.6);
  addStoneWall(r2.maxX, -34.1, r2.maxX, r2.maxZ, 0, 10.5, 1.6);

  // Two monumental crimson Blood Pools tucked cleanly north so central lane stays open
  for (const [px, pz, pr] of [
    [-51.0, -63.0, 8.0],
    [-25.0, -63.0, 7.6],
  ] as const) {
    const pool = new THREE.Mesh(track(new THREE.CircleGeometry(pr, 28)), bloodMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(px, 0.05, pz);
    root.add(pool);
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(pr, 0.52, 8, 28)), darkRockMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(px, 0.14, pz);
    root.add(rim);
  }
  const fountHead = new THREE.Mesh(track(new THREE.DodecahedronGeometry(3.6, 0)), darkRockMat);
  fountHead.position.set(-38, 6.2, -73.8);
  const fountStream = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 0.85, 6.6, 10)), bloodMat);
  fountStream.position.set(-38, 3.0, -72.8);
  root.add(fountHead, fountStream);

  addSpikedBarricade(-58.0, 0, -29.0, 0.25);
  addSpikedBarricade(-51.0, 0, -27.5, -0.15);
  colliders.push({ x: -58.0, z: -29.0, radius: 1.8, minY: -1, maxY: 2.2 });
  colliders.push({ x: -51.0, z: -27.5, radius: 1.8, minY: -1, maxY: 2.2 });
  addHangingCage(-49, 2.0, -59);
  addHangingCage(-38, 2.4, -64);
  addHangingCage(-26, 2.0, -59);
  addBrazier(-61, 0, -47.5, 1.3);
  addBrazier(-61, 0, -32.5, 1.3);
  addBrazier(-14.5, 0, -47.5, 1.3);
  addBrazier(-14.5, 0, -32.5, 1.3);
  addBrazier(-38, 0, -54.0, 1.3);
  addWallTorch(-51.0, 5.2, -74.0);
  addWallTorch(-25.0, 5.2, -74.0);
  addBonesPile(-42, 0, -29);
  addBonesPile(-28, 0, -30);
  addGuideChevron(-20.0, 0, -40.0, Math.PI / 2);

  /* -------------------------------------------------------------------------- */
  /*  ROOM 3: LAVA CHASM & WIDE CHAIN BRIDGE (-8..52, -51..-29)                 */
  /* -------------------------------------------------------------------------- */
  addWalkableSlab(22, -40, 62.4, 22.8, 0, 2.2, makeFloorMat(8, 3, 0xaa998e));
  for (const px of [9, 35]) {
    const pier = new THREE.Mesh(track(new THREE.BoxGeometry(5.8, 10.6, 18.8)), darkRockMat);
    pier.position.set(px, -6.2, -40);
    root.add(pier);
  }
  addLowParapet(-8.8, -50.6, 52.8, -50.6, 0, 1.35);
  addLowParapet(-8.8, -29.4, 52.8, -29.4, 0, 1.35);
  addGuideChevron(14.0, 0, -40.0, Math.PI / 2);
  addGuideChevron(38.0, 0, -40.0, Math.PI / 2);
  for (let i = 0; i <= 6; i++) {
    const bx = -4 + i * 8.6;
    for (const bz of [-49.8, -30.2]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(1.35, 2.8, 1.35)), wallStoneMat);
      post.position.set(bx, 1.4, bz);
      post.castShadow = true;
      root.add(post);
      if (i % 2 === 1) {
        addWallTorch(bx, 3.1, bz);
      }
      if (i < 6) {
        const chainCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(bx, 2.15, bz),
          new THREE.Vector3(bx + 4.3, 1.35, bz),
          new THREE.Vector3(bx + 8.6, 2.15, bz),
        );
        const chainMesh = new THREE.Mesh(
          track(new THREE.TubeGeometry(chainCurve, 10, 0.12, 6, false)),
          ironMat,
        );
        root.add(chainMesh);
      }
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  ROOM 4: TORTURE CHAMBER (52..116, -76..-24) — 4x AREA!                    */
  /* -------------------------------------------------------------------------- */
  const r4 = DEMON_DUNGEON_ROOMS[3];
  addWalkableSlab(84, -50, 65.2, 53.2, 0, 2.4);

  addStoneWall(r4.minX, r4.minZ, r4.maxX, r4.minZ, 0, 11.5, 1.8);
  addStoneWall(r4.maxX, r4.minZ, r4.maxX, r4.maxZ, 0, 11.5, 1.8);
  addStoneWall(r4.minX, r4.minZ, r4.minX, -45.9, 0, 10.5, 1.6);
  addStoneWall(r4.minX, -34.1, r4.minX, r4.maxZ, 0, 10.5, 1.6);
  addStoneWall(r4.minX, r4.maxZ, 78.1, r4.maxZ, 0, 8.6, 1.6);
  addStoneWall(89.9, r4.maxZ, r4.maxX, r4.maxZ, 0, 8.6, 1.6);

  // Monumental crimson floor torture sigil
  const sigilPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(22.0, 22.0)),
    track(
      new THREE.MeshBasicMaterial({
        map: tortureSigilTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
  );
  sigilPlane.rotation.x = -Math.PI / 2;
  sigilPlane.position.set(84, 0.05, -45);
  root.add(sigilPlane);

  // Composite wooden torture racks tucked cleanly north so battle arena is wide open
  for (const tx of [67, 101]) {
    const rack = new THREE.Group();
    rack.position.set(tx, 0, -61);
    rack.scale.setScalar(1.35);
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 0.35, 1.85)), woodMat);
    frame.position.y = 0.85;
    for (const sx of [-1.8, 1.8]) {
      for (const sz of [-0.72, 0.72]) {
        const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.85, 0.24)), woodMat);
        leg.position.set(sx, 0.425, sz);
        rack.add(leg);
      }
      const roller = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.18, 2.1, 8)), ironMat);
      roller.rotation.x = Math.PI / 2;
      roller.position.set(sx * 0.92, 1.12, 0);
      rack.add(roller);
    }
    rack.add(frame);
    root.add(rack);
    colliders.push({ x: tx, z: -61, radius: 2.3, minY: -1, maxY: 6 });
  }

  for (let bx = 64; bx <= 104; bx += 2.0) {
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 6.4, 6)), ironMat);
    bar.position.set(bx, 3.2, -68.4);
    root.add(bar);
  }
  const railTop = new THREE.Mesh(track(new THREE.BoxGeometry(41, 0.32, 0.32)), ironMat);
  railTop.position.set(84, 6.3, -68.4);
  root.add(railTop);
  registerWallLine(64, -68.4, 104, -68.4, 0.8, 1.6);

  addHangingCage(72, 2.0, -59);
  addHangingCage(84, 2.2, -63);
  addHangingCage(96, 2.0, -59);
  addBrazier(60, 0, -30, 1.3);
  addBrazier(108, 0, -30, 1.3);
  addBrazier(60, 0, -64, 1.3);
  addBrazier(108, 0, -64, 1.3);
  addWallTorch(72, 5.2, -74.5);
  addWallTorch(84, 5.2, -74.5);
  addWallTorch(96, 5.2, -74.5);
  addGuideChevron(84.0, 0, -31.5, Math.PI);

  /* --------------------- Corridor 4 -> 5 (16m wide sweeping L-bridge!) --------------------- */
  addWalkableSlab(84, -6.5, 16.8, 37.0, 0, 2.2);
  addLowParapet(75.8, -24.4, 75.8, -3.5, 0, 1.3);
  addLowParapet(92.2, -24.4, 92.2, 12.2, 0, 1.3);

  addWalkableSlab(41.5, 4.0, 101.0, 16.8, 0, 2.2, makeFloorMat(12, 2, 0xaa998e));
  addLowParapet(-8.8, -4.0, 76.2, -4.0, 0, 1.3);
  addLowParapet(-8.8, 12.0, 92.6, 12.0, 0, 1.3);
  addBrazier(84, 0, 8.8, 1.15);
  addBrazier(52, 0, -2.5, 1.15);
  addBrazier(52, 0, 10.5, 1.15);
  addBrazier(14, 0, -2.5, 1.15);
  addBrazier(14, 0, 10.5, 1.15);
  addGuideChevron(62.0, 0, 4.0, -Math.PI / 2);
  addGuideChevron(26.0, 0, 4.0, -Math.PI / 2);

  /* -------------------------------------------------------------------------- */
  /*  ROOM 5: SUMMONING RITUAL ALTAR (-76..-8, -4..72) — 4x AREA!               */
  /* -------------------------------------------------------------------------- */
  const r5 = DEMON_DUNGEON_ROOMS[4];
  addWalkableSlab(-42, 34, 69.2, 77.2, 0, 2.4, makeFloorMat(10, 11, 0xa29692));

  addStoneWall(r5.minX, r5.minZ, r5.maxX, r5.minZ, 0, 12.2, 1.8);
  addStoneWall(r5.minX, r5.minZ, r5.minX, r5.maxZ, 0, 12.2, 1.8);
  addStoneWall(r5.minX, r5.maxZ, r5.maxX, r5.maxZ, 0, 8.6, 1.8);
  // East wall openings: z = -4..12 corridor from Room 4, z = 45.7..58.3 Gate 4!
  addStoneWall(r5.maxX, 12.6, r5.maxX, 45.7, 0, 11.2, 1.6);
  addStoneWall(r5.maxX, 58.3, r5.maxX, r5.maxZ, 0, 11.2, 1.6);

  // Colossal glowing rotating Pentagram Ritual Circle (30m diameter!)
  const pentagramMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(31.0, 31.0)),
    track(
      new THREE.MeshBasicMaterial({
        map: pentagramTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
  );
  pentagramMesh.rotation.x = -Math.PI / 2;
  pentagramMesh.position.set(-42, 0.06, 36);
  root.add(pentagramMesh);

  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    addBrazier(-42 + Math.cos(a) * 17.5, 0, 36 + Math.sin(a) * 17.5, 1.45, 22, 3.2);
  }

  // Grand Sacrificial Altar far north
  const altar = new THREE.Group();
  altar.position.set(-42, 0, 6.0);
  altar.scale.setScalar(1.4);
  const aBase = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 0.45, 3.4)), darkRockMat);
  aBase.position.y = 0.225;
  const aBlock = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 1.45, 2.2)), wallStoneMat);
  aBlock.position.y = 1.15;
  const aCloth = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 1.48, 2.3)), carpetMat);
  aCloth.position.y = 1.15;
  altar.add(aBase, aBlock, aCloth);
  root.add(altar);
  colliders.push({ x: -42, z: 6.0, radius: 3.4, minY: -1, maxY: 6 });

  addGargoyleStatue(-67.0, 0, 7.0, 0.65, 1.75);
  addGargoyleStatue(-17.0, 0, 7.0, -0.65, 1.75);
  addGargoyleStatue(-67.0, 0, 63.0, 2.25, 1.75);

  for (const bz of [58.0, 64.5]) {
    for (const bx of [-56.0, -28.0]) {
      const bench = new THREE.Group();
      bench.position.set(bx, 0, bz);
      const seat = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.28, 1.15)), woodMat);
      seat.position.y = 0.72;
      const back = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 1.05, 0.2)), woodMat);
      back.position.set(0, 1.24, 0.5);
      bench.add(seat, back);
      root.add(bench);
      colliders.push({ x: bx - 2.2, z: bz, radius: 0.9, minY: -1, maxY: 2.0 });
      colliders.push({ x: bx, z: bz, radius: 0.9, minY: -1, maxY: 2.0 });
      colliders.push({ x: bx + 2.2, z: bz, radius: 0.9, minY: -1, maxY: 2.0 });
    }
  }
  addGuideChevron(-18.5, 0, 52.0, Math.PI / 2);

  /* --------------------- Grand Bridge 5 -> 6 (56m x 18m causeway!) --------------------- */
  addWalkableSlab(20, 52, 58.8, 18.8, 0, 2.4, makeFloorMat(8, 3, 0xac9a8d));
  addLowParapet(-8.8, 43.2, 48.8, 43.2, 0, 1.35);
  addLowParapet(-8.8, 60.8, 48.8, 60.8, 0, 1.35);
  for (const bx of [6, 20, 34]) {
    addBrazier(bx, 0, 44.5, 1.25);
    addBrazier(bx, 0, 59.5, 1.25);
  }
  addGuideChevron(20.0, 0, 52.0, Math.PI / 2);

  /* -------------------------------------------------------------------------- */
  /*  ROOM 6: DEMON LORD'S THRONE SANCTUM (48..128, 16..88) — 4x AREA!          */
  /* -------------------------------------------------------------------------- */
  const r6 = DEMON_DUNGEON_ROOMS[5];
  addWalkableSlab(88, 52, 81.2, 73.2, 0, 2.6, makeFloorMat(11, 10, 0x9f8f8a));

  // Perimeter sanctum walls (West entrance opening z = 42.4..61.6)
  addStoneWall(r6.minX, r6.minZ, r6.maxX, r6.minZ, 0, 16.0, 2.0);
  addStoneWall(r6.maxX, r6.minZ, r6.maxX, r6.maxZ, 0, 17.5, 2.2);
  addStoneWall(r6.minX, r6.maxZ, r6.maxX, r6.maxZ, 0, 10.5, 2.0);
  addStoneWall(r6.minX, r6.minZ, r6.minX, 42.4, 0, 14.5, 2.0);
  addStoneWall(r6.minX, 61.6, r6.minX, r6.maxZ, 0, 14.5, 2.0);

  // Grand crimson carpet runner
  const carpetFloor = new THREE.Mesh(track(new THREE.PlaneGeometry(46.0, 12.2)), carpetMat);
  carpetFloor.rotation.x = -Math.PI / 2;
  carpetFloor.position.set(74, 0.05, 52);
  carpetFloor.receiveShadow = true;
  root.add(carpetFloor);

  // Monumental 2-tier elevated Throne Dais with smooth sloped stone ramps (boss & player climb smoothly!)
  const dais1 = new THREE.Mesh(track(new THREE.BoxGeometry(20.0, 1.2, 28.0)), wallStoneMat);
  dais1.position.set(116.5, 0.6, 52);
  dais1.receiveShadow = true;
  const dais2 = new THREE.Mesh(track(new THREE.BoxGeometry(14.0, 1.2, 20.0)), darkRockMat);
  dais2.position.set(119.5, 1.8, 52);
  dais2.receiveShadow = true;
  root.add(dais1, dais2);
  for (let s = 0; s < 5; s++) {
    const stepH = ((s + 0.5) / 5) * 1.2;
    const xPos = 101.5 + (s + 0.5) * 1.1;
    const tread = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, stepH, 13.0)), wallStoneMat);
    tread.position.set(xPos, stepH * 0.5, 52);
    tread.receiveShadow = true;
    root.add(tread);
  }
  for (let s = 0; s < 5; s++) {
    const stepH = 1.2 + ((s + 0.5) / 5) * 1.2;
    const xPos = 107.0 + (s + 0.5) * 1.1;
    const tread2 = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, stepH, 10.4)), darkRockMat);
    tread2.position.set(xPos, stepH * 0.5, 52);
    tread2.receiveShadow = true;
    root.add(tread2);
  }
  platforms.push({
    kind: 'box',
    x: 104.25,
    z: 52,
    topY: 1.2,
    halfW: 3.1,
    halfD: 14.0,
    slopeX: { xStart: 101.5, yStart: 0.0, xEnd: 107.0, yEnd: 1.2 },
  });
  platforms.push({ kind: 'box', x: 116.5, z: 52, topY: 1.2, halfW: 10.0, halfD: 14.0 });
  platforms.push({
    kind: 'box',
    x: 109.75,
    z: 52,
    topY: 2.4,
    halfW: 3.1,
    halfD: 10.0,
    slopeX: { xStart: 107.0, yStart: 1.2, xEnd: 112.5, yEnd: 2.4 },
  });
  platforms.push({ kind: 'box', x: 119.5, z: 52, topY: 2.4, halfW: 7.0, halfD: 10.0 });

  // Dual Roaring Molten Lava Waterfalls flanking Throne (rimmed & blocked)
  for (const lz of [27.0, 77.0]) {
    const fall = new THREE.Mesh(track(new THREE.PlaneGeometry(11.0, 20.0)), lavaFallMat);
    fall.rotation.y = -Math.PI / 2;
    fall.position.set(126.2, 9.6, lz);
    root.add(fall);

    const basin = new THREE.Mesh(track(new THREE.PlaneGeometry(15.0, 17.5)), lavaMat);
    basin.rotation.x = -Math.PI / 2;
    basin.position.set(118.5, 0.08, lz);
    root.add(basin);

    const rimZ = lz + (lz < 52 ? 8.9 : -8.9);
    const basinRim = new THREE.Mesh(track(new THREE.BoxGeometry(15.8, 0.72, 1.0)), darkRockMat);
    basinRim.position.set(118.5, 0.36, rimZ);
    root.add(basinRim);
    const frontRim = new THREE.Mesh(track(new THREE.BoxGeometry(1.0, 0.72, 18.2)), darkRockMat);
    frontRim.position.set(110.8, 0.36, lz);
    root.add(frontRim);
    registerWallLine(110.8, rimZ, 126.4, rimZ, 0.9, 1.8, -1, 8);
    registerWallLine(110.8, lz - 8.9, 110.8, lz + 8.9, 0.9, 1.8, -1, 8);
  }

  // Colossal Skull-Backed Demon Lord's Throne
  const throne = new THREE.Group();
  throne.position.set(121.5, 2.4, 52);
  throne.rotation.y = -Math.PI / 2;
  throne.scale.setScalar(1.55);
  const thSeat = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 1.35, 2.8)), darkRockMat);
  thSeat.position.y = 0.675;
  const thCushion = new THREE.Mesh(track(new THREE.BoxGeometry(3.6, 0.35, 2.2)), carpetMat);
  thCushion.position.y = 1.45;
  const thBack = new THREE.Mesh(track(new THREE.BoxGeometry(4.8, 7.6, 0.9)), darkRockMat);
  thBack.position.set(0, 4.4, -1.0);
  const thSkull = new THREE.Mesh(track(new THREE.DodecahedronGeometry(1.15, 0)), boneMat);
  thSkull.position.set(0, 7.2, -0.3);
  const thHalo = new THREE.Mesh(track(new THREE.TorusGeometry(2.6, 0.14, 8, 24)), brassMat);
  thHalo.position.set(0, 5.6, -1.2);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.65, 2.2, 2.6)), wallStoneMat);
    arm.position.set(s * 2.1, 1.6, 0.1);
    const spike = new THREE.Mesh(track(new THREE.ConeGeometry(0.38, 2.8, 6)), darkRockMat);
    spike.position.set(s * 2.65, 7.8, -0.8);
    spike.rotation.z = -s * 0.25;
    throne.add(arm, spike);
  }
  throne.add(thSeat, thCushion, thBack, thSkull, thHalo);
  root.add(throne);
  colliders.push({ x: 121.5, z: 52, radius: 4.2, minY: 0, maxY: 16 });

  // Grand Fluted Columns framing the outer hall (huge open central boss fight arena!)
  for (const cx of [62, 80, 98]) {
    for (const cz of [31, 73]) {
      const colMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(1.4, 1.6, 14.2, 12)), wallStoneMat);
      colMesh.position.set(cx, 7.1, cz);
      colMesh.castShadow = true;
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 1.1, 3.8)), darkRockMat);
      base.position.set(cx, 0.55, cz);
      const cap = new THREE.Mesh(track(new THREE.BoxGeometry(3.5, 0.8, 3.5)), brassMat);
      cap.position.set(cx, 14.2, cz);
      root.add(colMesh, base, cap);
      colliders.push({ x: cx, z: cz, radius: 1.9, minY: -1, maxY: 16 });
    }
  }

  addGargoyleStatue(102.0, 0, 34.0, -Math.PI * 0.65, 2.05);
  addGargoyleStatue(102.0, 0, 70.0, -Math.PI * 0.35, 2.05);

  for (const [gx, gz] of [
    [68, 22],
    [88, 22],
    [68, 82],
    [88, 82],
    [106, 40],
    [106, 64],
  ] as const) {
    const mound = new THREE.Mesh(track(new THREE.ConeGeometry(3.2 + rand() * 0.8, 1.7, 10)), goldMat);
    mound.position.set(gx, 0.8, gz);
    root.add(mound);
    for (let c = 0; c < 4; c++) {
      const coinPile = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 1.25, 0.55, 8)), goldMat);
      coinPile.position.set(gx + (rand() - 0.5) * 3.8, 0.27, gz + (rand() - 0.5) * 3.0);
      root.add(coinPile);
    }
  }
  for (const [cx, cz, ry] of [
    [78, 21, 0.2],
    [78, 83, Math.PI - 0.2],
  ] as const) {
    const chest = new THREE.Group();
    chest.position.set(cx, 0, cz);
    chest.rotation.y = ry;
    chest.scale.setScalar(1.45);
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 1.25, 1.25)), woodMat);
    body.position.y = 0.625;
    const lid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 1.9, 8, 1, false, 0, Math.PI)), brassMat);
    lid.rotation.z = Math.PI / 2;
    lid.position.y = 1.25;
    const glow = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.2, 0.9)), goldMat);
    glow.position.y = 1.32;
    chest.add(body, lid, glow);
    root.add(chest);
  }

  addBrazier(54, 0, 42, 1.5, 26, 3.5);
  addBrazier(54, 0, 62, 1.5, 26, 3.5);
  addBrazier(84, 0, 42, 1.55, 28, 3.6);
  addBrazier(84, 0, 62, 1.55, 28, 3.6);
  addBrazier(113, 1.2, 43.5, 1.6, 30, 3.8);
  addBrazier(113, 1.2, 60.5, 1.6, 30, 3.8);

  /* ------------------------- Build All 5 Locked Gates ------------------------- */
  for (const gDef of DEMON_DUNGEON_GATES) {
    buildGate(gDef);
  }

  torches.finalize(root, textures, track, {
    enablePointLights: true,
    maxPointLights: 10,
  });

  const unlockGate = (gateIdx: number) => {
    const gate = gates[gateIdx];
    if (!gate || gate.isOpen) return;
    gate.isOpen = true;
    for (let i = 0; i < gate.colliders.length; i++) {
      gate.colliders[i].radius = 0;
      gate.colliders[i].minY = 9999;
    }
    for (const mat of gate.sealMaterials) {
      mat.color.setHex(0x34d399);
      mat.emissive.setHex(0x10b981);
      mat.emissiveIntensity = 1.65;
    }
  };

  const isGateOpen = (gateIdx: number): boolean => Boolean(gates[gateIdx]?.isOpen);

  const update = (
    dt: number,
    sceneryClock: number,
    freezeScenery: boolean,
    playerPos?: THREE.Vector3,
  ) => {
    torches.update(sceneryClock, freezeScenery, playerPos);

    if (!freezeScenery) {
      lavaTex.offset.y = -(sceneryClock * 0.08) % 1;
      lavaTex.offset.x = Math.sin(sceneryClock * 0.25) * 0.04;
      lavaFallTex.offset.y = (sceneryClock * 0.55) % 1;
      bloodTex.offset.y = -(sceneryClock * 0.05) % 1;

      pentagramMesh.rotation.z = sceneryClock * 0.14;
      const pMat = pentagramMesh.material as THREE.MeshBasicMaterial;
      pMat.opacity = 0.84 + Math.sin(sceneryClock * 2.8) * 0.12;

      for (let i = 0; i < swingingCages.length; i++) {
        const c = swingingCages[i];
        c.group.rotation.z = c.baseRotZ + Math.sin(sceneryClock * 1.15 + c.phase) * 0.055;
        c.group.rotation.x = Math.cos(sceneryClock * 0.88 + c.phase) * 0.03;
      }
    }

    // Smoothly animate unlocked gates rising completely clear of tall doorway / swinging wide open!
    for (let i = 0; i < gates.length; i++) {
      const gate = gates[i];
      if (!gate.isOpen || gate.openProgress >= 1) continue;
      gate.openProgress = Math.min(1, gate.openProgress + dt * 1.15);
      const ease = 1 - Math.pow(1 - gate.openProgress, 3);
      if (gate.portcullisGroup) {
        gate.portcullisGroup.position.y = ease * 8.4;
      }
      if (gate.doorLeftPivot && gate.doorRightPivot) {
        gate.doorLeftPivot.rotation.y = -ease * (Math.PI * 0.62);
        gate.doorRightPivot.rotation.y = ease * (Math.PI * 0.62);
      }
    }
  };

  return {
    unlockGate,
    isGateOpen,
    update,
  };
}
