import * as THREE from 'three';
import { mergeStaticGroupByMaterial } from '../performanceOptimizer';
import type { WorldMapData } from '../mapData';
import {
  getHeavenForestWaterInfo,
  groundHeightAt,
  HF_BACKDROP_FOOTPATH,
  HF_EAST_GRAVE_ROAD,
  HF_NORTH_CAVE_ROAD,
  HF_RIVER_HALF_WIDTH,
  HF_RIVER_SEGS,
  HF_SOUTH_ROAD,
  isOnHeavenForestBridge,
  loadTerrainTileTexture,
} from '../terrain';
import type { ProceduralTexturePack } from '../textures';
import { seededRand, type TrackDisposableFn, type WalkablePlatform, type WorldCollider } from './types';

export interface HeavenForestValleyController {
  update: (sceneryClock: number, freezeScenery: boolean, playerPos?: THREE.Vector3) => void;
}

// =============================================================================
// High-detail Procedural Canvas PBR Textures (zero external network fetches)
// =============================================================================
function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts?: { repeatX?: number; repeatY?: number; srgb?: boolean; clamp?: boolean },
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = opts?.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = opts?.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts?.repeatX || opts?.repeatY) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.colorSpace = opts?.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createWeatheredStoneTextures(track: TrackDisposableFn) {
  const rand = seededRand(441122);
  const color = track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4b4d4a';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const rowH = h / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const offset = (r % 2) * 32;
        const cols = 4;
        const colW = w / cols;
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset;
          const v = 104 + Math.floor((rand() - 0.5) * 32);
          const gTint = Math.floor(rand() * 14);
          const bTint = Math.floor((rand() - 0.5) * 14);
          ctx.fillStyle = `rgb(${v}, ${v + 4 + gTint}, ${v - 2 + bTint})`;
          ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
          // subtle bevel highlight & bottom AO
          ctx.fillStyle = 'rgba(255,250,240,0.12)';
          ctx.fillRect(x + 2, y + 2, colW - 4, 3);
          ctx.fillStyle = 'rgba(20,24,20,0.28)';
          ctx.fillRect(x + 2, y + rowH - 5, colW - 4, 3);
          // surface pitting
          for (let p = 0; p < 12; p++) {
            const px = x + 4 + rand() * (colW - 8);
            const py = y + 4 + rand() * (rowH - 8);
            ctx.fillStyle = rand() > 0.45 ? 'rgba(30,36,30,0.18)' : 'rgba(220,220,210,0.1)';
            ctx.fillRect(px, py, 2 + rand() * 3, 2 + rand() * 2);
          }
        }
      }
      // organic moss patches tucked in mortar seams
      for (let m = 0; m < 28; m++) {
        const mx = rand() * w;
        const my = Math.floor(rand() * rows) * rowH + (rand() - 0.5) * 6;
        const grad = ctx.createRadialGradient(mx, my, 1, mx, my, 10 + rand() * 14);
        grad.addColorStop(0, 'rgba(66,94,48,0.52)');
        grad.addColorStop(1, 'rgba(66,94,48,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(mx - 24, my - 24, 48, 48);
      }
    }, { repeatX: 2, repeatY: 2 }),
  );
  const bump = track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#303030';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const rowH = h / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const offset = (r % 2) * 32;
        const colW = w / 4;
        for (let c = -1; c <= 4; c++) {
          const x = c * colW + offset;
          const b = 175 + Math.floor((rand() - 0.5) * 45);
          ctx.fillStyle = `rgb(${b},${b},${b})`;
          ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
        }
      }
    }, { repeatX: 2, repeatY: 2, srgb: false }),
  );
  return { color, bump };
}

function createAgedWoodPlankTextures(track: TrackDisposableFn) {
  const rand = seededRand(778899);
  const color = track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#3b281a';
      ctx.fillRect(0, 0, w, h);
      const planks = 6;
      const pH = h / planks;
      for (let p = 0; p < planks; p++) {
        const y = p * pH;
        const r = 122 + Math.floor((rand() - 0.5) * 28);
        const g = 88 + Math.floor((rand() - 0.5) * 22);
        const b = 56 + Math.floor((rand() - 0.5) * 16);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(0, y + 2, w, pH - 4);
        // longitudinal wood grain lines
        for (let s = 0; s < 24; s++) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(42,26,14,0.22)' : 'rgba(195,155,112,0.12)';
          ctx.fillRect(0, y + 2 + rand() * (pH - 5), w, 1.2 + rand() * 1.5);
        }
        // iron bolt heads near edges
        for (const bx of [16, w - 16]) {
          ctx.fillStyle = '#2d2d30';
          ctx.beginPath();
          ctx.arc(bx, y + pH * 0.5, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, { repeatX: 1, repeatY: 1 }),
  );
  const bump = track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#202020';
      ctx.fillRect(0, 0, w, h);
      const planks = 6;
      const pH = h / planks;
      for (let p = 0; p < planks; p++) {
        const y = p * pH;
        ctx.fillStyle = '#cccccc';
        ctx.fillRect(0, y + 2, w, pH - 4);
        for (let s = 0; s < 22; s++) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(90,90,90,0.4)' : 'rgba(245,245,245,0.3)';
          ctx.fillRect(0, y + 2 + rand() * (pH - 5), w, 1.4);
        }
      }
    }, { repeatX: 1, repeatY: 1, srgb: false }),
  );
  return { color, bump };
}

function createShingleRoofTextures(baseHex: string, darkHex: string, track: TrackDisposableFn) {
  const rand = seededRand(baseHex.charCodeAt(1) * 919);
  const color = track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = darkHex;
      ctx.fillRect(0, 0, w, h);
      const rows = 10;
      const cols = 8;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off;
          const y = r * rh;
          ctx.fillStyle = baseHex;
          ctx.globalAlpha = 0.78 + rand() * 0.22;
          ctx.fillRect(x + 1, y + 1, cw - 2, rh - 3);
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(255,245,230,0.12)';
          ctx.fillRect(x + 1, y + 1, cw - 2, 3);
          ctx.fillStyle = 'rgba(0,0,0,0.32)';
          ctx.fillRect(x + 1, y + rh - 4, cw - 2, 3);
        }
      }
    }, { repeatX: 2, repeatY: 2 }),
  );
  const bump = track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#303030';
      ctx.fillRect(0, 0, w, h);
      const rows = 10;
      const cols = 8;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off;
          const y = r * rh;
          const grad = ctx.createLinearGradient(0, y, 0, y + rh);
          grad.addColorStop(0, '#707070');
          grad.addColorStop(1, '#f0f0f0');
          ctx.fillStyle = grad;
          ctx.fillRect(x + 1, y + 1, cw - 2, rh - 3);
        }
      }
    }, { repeatX: 2, repeatY: 2, srgb: false }),
  );
  return { color, bump };
}

function createHalfTimberTexture(track: TrackDisposableFn) {
  return track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e2d7c2';
      ctx.fillRect(0, 0, w, h);
      // subtle plaster variation
      const rand = seededRand(551100);
      for (let i = 0; i < 60; i++) {
        const px = rand() * w;
        const py = rand() * h;
        const grad = ctx.createRadialGradient(px, py, 2, px, py, 24);
        grad.addColorStop(0, 'rgba(182,165,136,0.28)');
        grad.addColorStop(1, 'rgba(182,165,136,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(px - 24, py - 24, 48, 48);
      }
      // dark oak beams
      ctx.fillStyle = '#472f1e';
      ctx.fillRect(0, 0, w, 14);
      ctx.fillRect(0, h - 16, w, 16);
      ctx.fillRect(0, h * 0.5 - 7, w, 14);
      ctx.fillRect(0, 0, 14, h);
      ctx.fillRect(w - 14, 0, 14, h);
      ctx.fillRect(w * 0.5 - 7, 0, 14, h);
      // diagonal timber braces
      ctx.lineWidth = 11;
      ctx.strokeStyle = '#472f1e';
      ctx.beginPath();
      ctx.moveTo(10, h * 0.5);
      ctx.lineTo(w * 0.5, 10);
      ctx.moveTo(w - 10, h * 0.5);
      ctx.lineTo(w * 0.5, 10);
      ctx.stroke();
    }),
  );
}

function createFoliageFrondTexture(track: TrackDisposableFn) {
  return track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const rand = seededRand(339941);
      // central stem
      ctx.strokeStyle = '#2d4e21';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h - 6);
      ctx.quadraticCurveTo(w * 0.48, h * 0.5, w * 0.5, 20);
      ctx.stroke();
      // organic paired fern/bush leaflets fanning naturally
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const y = THREE.MathUtils.lerp(h - 24, 30, t);
        const span = Math.sin(t * Math.PI * 0.92) * 86 + 18;
        const wLeaf = THREE.MathUtils.lerp(24, 9, t);
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(w * 0.5, y);
          ctx.rotate(side * (0.62 - t * 0.25 + (rand() - 0.5) * 0.14));
          const grad = ctx.createLinearGradient(0, 0, 0, -span);
          grad.addColorStop(0, '#22381c');
          grad.addColorStop(0.6, '#39562a');
          grad.addColorStop(1, '#58743c');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(0, -span * 0.5, wLeaf * 0.58, span * 0.54, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      // top tip leaf
      ctx.fillStyle = '#4f6c36';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, 24, 11, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }, { clamp: true }),
  );
}

/**
 * Photorealistic HDR Landscape & Architecture for "ป่าใต้ภูเขาสวรรค์" (heaven_forest):
 * - World-space subdivided HDR PBR River Shader (Beer-Lambert depth absorption, feathered shoreline,
 *   Fresnel sky reflection, HDR golden sun specular, caustics, and interactive player footstep ripples!)
 * - Curved multi-layer translucent waterfalls framed by wet angular basalt boulders
 * - Grounded ancient stone sanctuaries (deep -7.5m foundation skirts + full rectangular collider coverage!)
 * - Weathered oak plank rope suspension bridge & timber arch bridge with stone abutments & lanterns
 * - Alpha-cutout fern/shrub botanical clusters (ZERO flat green oval discs!)
 * - Half-timbered medieval cottages, soaring bell tower, X-braced watchtowers & spired Gothic Cathedral
 */
export function buildHeavenForestValley(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  mapData: WorldMapData,
  colliders: WorldCollider[],
  platforms: WalkablePlatform[],
  track: TrackDisposableFn,
): HeavenForestValleyController {
  if (mapData.biome !== 'heaven_forest') {
    return { update: () => {} };
  }

  const root = new THREE.Group();
  root.name = 'HeavenForestValley';
  scene.add(root);

  const rand = seededRand(881249);
  const timeUniform = { value: 0 };

  // Interactive ripple ring buffer (up to 5 live concentric wave origins: x, z, spawnTime, strength)
  const MAX_RIPPLES = 5;
  const rippleUniforms = Array.from({ length: MAX_RIPPLES }, () => ({
    value: new THREE.Vector4(9999, 9999, -100, 0),
  }));
  const playerRipplePosUniform = { value: new THREE.Vector4(9999, 9999, 0, 0) }; // x, z, active, surfaceY
  let rippleCursor = 0;
  let lastRippleSpawnTime = -10;
  const lastPlayerXZ = { x: 9999, z: 9999 };

  // --- Rich Procedural PBR Textures ---
  const stoneTex = createWeatheredStoneTextures(track);
  const oakTex = createAgedWoodPlankTextures(track);
  const terracottaTex = createShingleRoofTextures('#8f4733', '#522518', track);
  const slateTex = createShingleRoofTextures('#3d4756', '#1e252e', track);
  const thatchTex = createShingleRoofTextures('#7f6440', '#4d3b24', track);
  const halfTimberTex = createHalfTimberTexture(track);
  const frondTex = createFoliageFrondTexture(track);

  // --- Shared Realistic PBR Materials ---
  const mountainCliffTile = loadTerrainTileTexture('cave_rock.jpg', 1, 1);
  const alpineRockMat = track(
    new THREE.MeshStandardMaterial({
      map: mountainCliffTile,
      bumpMap: textures.stoneRockBump,
      bumpScale: 0.65,
      roughnessMap: textures.stoneRockRoughness,
      roughness: 0.89,
      metalness: 0.05,
      vertexColors: true,
    }),
  );
  alpineRockMat.customProgramCacheKey = () => 'hf-alpine-triplanar-v1';
  alpineRockMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMountainCliffTex = { value: mountainCliffTile };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMtnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vMtnWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMountainCliffTex;
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNormal;
        vec3 sampleMtnTriplanar(sampler2D tex, vec3 wp, vec3 nrm, float scale) {
          vec3 w = abs(normalize(nrm));
          w = pow(w, vec3(4.0));
          w /= max(w.x + w.y + w.z, 0.0001);
          vec3 cx = texture2D(tex, wp.zy * scale).rgb;
          vec3 cy = texture2D(tex, wp.xz * scale).rgb;
          vec3 cz = texture2D(tex, wp.xy * scale).rgb;
          return cx * w.x + cy * w.y + cz * w.z;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 wn = normalize(vMtnWorldNormal);
        vec3 rotWp = vec3(vMtnWorldPos.x * 0.866 - vMtnWorldPos.z * 0.5, vMtnWorldPos.y, vMtnWorldPos.x * 0.5 + vMtnWorldPos.z * 0.866);
        vec3 mA = sampleMtnTriplanar(uMountainCliffTex, vMtnWorldPos, wn, 0.026);
        vec3 mB = sampleMtnTriplanar(uMountainCliffTex, rotWp, wn, 0.062);
        vec3 mCol = mix(mA, mB, 0.42);
        float strata = 0.86 + 0.14 * sin(vMtnWorldPos.y * 0.28 + vMtnWorldPos.x * 0.025);
        diffuseColor.rgb = mCol * strata * 1.15;`,
      );
  };

  const mossStoneTile = loadTerrainTileTexture('ashlar_tile.jpg', 2, 2);
  const mossStoneMat = track(
    new THREE.MeshStandardMaterial({
      map: mossStoneTile,
      bumpMap: stoneTex.bump,
      bumpScale: 0.42,
      color: 0xb7beb2,
      roughness: 0.84,
      metalness: 0.06,
    }),
  );

  const carvedTrimMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.castleStoneColor,
      bumpMap: textures.castleStoneBump,
      bumpScale: 0.28,
      color: 0xc2c2b6,
      roughness: 0.78,
      metalness: 0.08,
    }),
  );

  const riverRockMat = track(
    new THREE.MeshStandardMaterial({
      map: loadTerrainTileTexture('cave_rock.jpg', 2, 2),
      bumpMap: textures.stoneRockBump,
      bumpScale: 0.52,
      roughnessMap: textures.stoneRockRoughness,
      color: 0xffffff, // driven by natural per-instance rock earth/slate/moss colors!
      roughness: 0.86,
      metalness: 0.04,
      flatShading: false,
    }),
  );

  const warmGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3b0,
      emissive: 0xffa726,
      emissiveIntensity: 2.0,
      roughness: 0.18,
    }),
  );

  const templeGoldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4c55b,
      emissive: 0x996215,
      emissiveIntensity: 0.65,
      roughness: 0.26,
      metalness: 0.82,
    }),
  );

  const oakPlankMat = track(
    new THREE.MeshStandardMaterial({
      map: loadTerrainTileTexture('wood_planks.jpg', 1, 1),
      bumpMap: oakTex.bump,
      bumpScale: 0.28,
      color: 0xd8ba94,
      roughness: 0.8,
      metalness: 0.03,
    }),
  );
  const oakPlankMatWarm = track(
    new THREE.MeshStandardMaterial({
      map: loadTerrainTileTexture('wood_planks.jpg', 1, 1),
      bumpMap: oakTex.bump,
      bumpScale: 0.28,
      color: 0xc8a37a,
      roughness: 0.82,
      metalness: 0.03,
    }),
  );
  const ironBoltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x323438,
      roughness: 0.44,
      metalness: 0.82,
    }),
  );

  const timberMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.barkColor,
      bumpMap: textures.barkBump,
      bumpScale: 0.34,
      color: 0x8a5d3b,
      roughness: 0.86,
      metalness: 0.03,
    }),
  );

  const darkTimberMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.barkColor,
      bumpMap: textures.barkBump,
      bumpScale: 0.3,
      color: 0x4d3423,
      roughness: 0.9,
      metalness: 0.04,
    }),
  );

  const ropeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9c8057,
      roughness: 0.96,
    }),
  );

  const thatchRoofMat = track(
    new THREE.MeshStandardMaterial({
      map: thatchTex.color,
      bumpMap: thatchTex.bump,
      bumpScale: 0.36,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  const villageRoofMat = track(
    new THREE.MeshStandardMaterial({
      map: terracottaTex.color,
      bumpMap: terracottaTex.bump,
      bumpScale: 0.34,
      roughness: 0.8,
      metalness: 0.05,
    }),
  );

  const halfTimberWallMat = track(
    new THREE.MeshStandardMaterial({
      map: halfTimberTex,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const plasterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6dcc8,
      roughness: 0.88,
    }),
  );

  const slateMat = track(
    new THREE.MeshStandardMaterial({
      map: slateTex.color,
      bumpMap: slateTex.bump,
      bumpScale: 0.32,
      roughness: 0.62,
      metalness: 0.22,
    }),
  );

  const graveStoneMat = track(
    new THREE.MeshStandardMaterial({
      map: stoneTex.color,
      bumpMap: stoneTex.bump,
      bumpScale: 0.3,
      color: 0x8e959c,
      roughness: 0.85,
      metalness: 0.06,
    }),
  );

  const ironFenceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x20252d,
      roughness: 0.34,
      metalness: 0.86,
    }),
  );

  const darkVoidMat = track(
    new THREE.MeshBasicMaterial({ color: 0x0b0d12 }),
  );

  const deadBarkMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.barkColor,
      bumpMap: textures.barkBump,
      bumpScale: 0.32,
      color: 0x3d3836,
      roughness: 0.94,
    }),
  );

  const lushCanopyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3e6f3a,
      roughness: 0.82,
    }),
  );

  const sunlitCanopyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5f8f43,
      roughness: 0.8,
    }),
  );

  const fernMat = track(
    new THREE.MeshStandardMaterial({
      map: frondTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );

  const tentClothMat = track(
    new THREE.MeshStandardMaterial({
      map: oakTex.bump, // subtle woven fabric tooth
      color: 0x7c745b,  // grounded olive-khaki weathered canvas (no blinding white!)
      roughness: 0.94,
      side: THREE.DoubleSide,
    }),
  );

  // --- Helper: Add rectangular grid of circle colliders covering a building footprint accurately ---
  const addBoxColliders = (
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    rotY: number,
    step = 3.2,
  ) => {
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const rCol = step * 0.68;
    for (let lx = -halfW + rCol * 0.4; lx <= halfW - rCol * 0.4; lx += step) {
      for (let lz = -halfD + rCol * 0.4; lz <= halfD - rCol * 0.4; lz += step) {
        // perimeter only saves collider checks while keeping interiors completely solid!
        const isEdge =
          lx <= -halfW + step * 1.1 ||
          lx >= halfW - step * 1.1 ||
          lz <= -halfD + step * 1.1 ||
          lz >= halfD - step * 1.1;
        if (!isEdge) continue;
        const wx = cx + lx * cosR + lz * sinR;
        const wz = cz - lx * sinR + lz * cosR;
        colliders.push({ x: wx, z: wz, radius: rCol });
      }
    }
  };

  // --- Helper: Vertex-colored sculpted Alpine Mountain Peak ---
  const createMountainPeak = (
    radius: number,
    height: number,
    seed: number,
    snowStartRatio = 0.56,
  ): THREE.Mesh => {
    const geo = track(new THREE.ConeGeometry(radius, height, 20, 10));
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const rockDark = new THREE.Color('#475258');
    const rockMid = new THREE.Color('#6f7879');
    const mossGreen = new THREE.Color('#4e6f46');
    const snowCol = new THREE.Color('#e3edf2');
    const iceShadow = new THREE.Color('#bacfd9');

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const hRatio = THREE.MathUtils.clamp((vy + height * 0.5) / height, 0, 1);
      const ang = Math.atan2(vz, vx);
      const ridge =
        1.0 +
        0.22 * Math.sin(ang * 5 + seed) +
        0.14 * Math.cos(ang * 8 - seed * 1.4 + hRatio * 3.5);
      const expand = (1 - hRatio * 0.72) * ridge;
      if (hRatio < 0.98) {
        pos.setX(i, vx * expand);
        pos.setZ(i, vz * expand);
        pos.setY(i, vy + Math.sin(ang * 3 + seed) * (1 - hRatio) * 3.5);
      }
      if (hRatio < 0.34) {
        c.copy(mossGreen).lerp(rockMid, THREE.MathUtils.smoothstep(hRatio, 0.14, 0.34));
      } else if (hRatio < snowStartRatio) {
        const rockVar = 0.5 + 0.5 * Math.sin(ang * 6 + hRatio * 9 + seed);
        c.copy(rockDark).lerp(rockMid, rockVar * 0.8);
      } else {
        const snowNoise = snowStartRatio + Math.sin(ang * 5 + seed) * 0.08;
        const snowT = THREE.MathUtils.smoothstep(hRatio, snowNoise - 0.05, snowNoise + 0.15);
        c.copy(rockMid).lerp(Math.sin(ang * 3 + seed) > -0.2 ? snowCol : iceShadow, snowT);
      }
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, alpineRockMat);
    m.receiveShadow = true;
    return m;
  };

  // Helper: Walkable bridge deck matching plank top surface (+0.16m), seamless abutment ramps & side-rail colliders
  const addWalkableDeck = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    yA: number,
    yB: number,
    width: number,
    archSag: number,
    segments = 24,
  ) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    const perpX = dirZ;
    const perpZ = -dirX;
    const yaw = Math.atan2(dx, dz);
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    // Extend 3.0m past both ends to cover the stone abutments cleanly with zero step gap
    const extStart = -3.0;
    const extEnd = len + 3.0;
    const extLen = extEnd - extStart;
    const plankTopOffset = 0.16;

    for (let i = 0; i < segments; i++) {
      const distMid = extStart + ((i + 0.5) / segments) * extLen;
      const tClamped = THREE.MathUtils.clamp(distMid / len, 0, 1);
      const deckY =
        THREE.MathUtils.lerp(yA, yB, tClamped) +
        Math.sin(tClamped * Math.PI) * archSag +
        plankTopOffset;
      platforms.push({
        kind: 'box',
        x: ax + dirX * distMid,
        z: az + dirZ * distMid,
        halfW: width * 0.5 + 0.85,
        halfD: (extLen / segments) * 0.5 + 0.85,
        cosYaw,
        sinYaw,
        topY: deckY,
      });
    }

    // Continuous overlapping side-rail colliders along BOTH bridge edges so players can never squeeze/fall off
    const railSteps = Math.max(28, Math.ceil(len / 0.9));
    const railHalfW = width * 0.5 + 0.56;
    for (let i = 0; i <= railSteps; i++) {
      const t = i / railSteps;
      const px = ax + dx * t;
      const pz = az + dz * t;
      const py = THREE.MathUtils.lerp(yA, yB, t) + Math.sin(t * Math.PI) * archSag + plankTopOffset;
      for (const side of [-1, 1]) {
        colliders.push({
          x: px + perpX * side * railHalfW,
          z: pz + perpZ * side * railHalfW,
          radius: 0.68,
          minY: py - 2.0,
          maxY: py + 4.5,
        });
      }
    }
  };

  // ===========================================================================
  // 1. Far North Snow-Capped Celestial Mountain Range & Temple Gate
  // ===========================================================================
  const mountainRange = new THREE.Group();
  root.add(mountainRange);

  const peaks: ReadonlyArray<[number, number, number, number, number, number]> = [
    [-58, -8, -234, 102, 188, 1.1],
    [-146, -10, -242, 84, 144, 2.4],
    [-220, -10, -202, 74, 118, 3.1],
    [54, -8, -238, 88, 162, 3.7],
    [134, -10, -242, 84, 146, 4.9],
    [208, -10, -212, 80, 128, 5.8],
    [216, -8, -124, 62, 92, 6.2],
  ];
  for (const [px, py, pz, r, h, seed] of peaks) {
    const p = createMountainPeak(r, h, seed, 0.55);
    p.position.set(px, py + h * 0.44, pz);
    mountainRange.add(p);
  }

  // Celestial Temple Gate carved high on the Hero Peak (-68, 52, -196)
  const templeGate = new THREE.Group();
  templeGate.position.set(-68, 52, -196);
  templeGate.rotation.y = 0.24;
  mountainRange.add(templeGate);

  const templeDeck = new THREE.Mesh(track(new THREE.BoxGeometry(44, 20, 26)), mossStoneMat);
  templeDeck.position.set(0, -9.5, -2);
  templeGate.add(templeDeck);

  const archFrame = new THREE.Mesh(track(new THREE.TorusGeometry(9.8, 2.4, 10, 24, Math.PI)), carvedTrimMat);
  archFrame.position.set(0, 7.6, 6.8);
  templeGate.add(archFrame);

  const portalVoid = new THREE.Mesh(track(new THREE.CircleGeometry(9.5, 22)), darkVoidMat);
  portalVoid.position.set(0, 7.8, 5.8);
  templeGate.add(portalVoid);

  const sanctumGlow = new THREE.Mesh(track(new THREE.PlaneGeometry(10.5, 13.5)), warmGlowMat);
  sanctumGlow.position.set(0, 6.8, 6.1);
  templeGate.add(sanctumGlow);

  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 22, 5.2)), carvedTrimMat);
    pillar.position.set(side * 12, 10.6, 7.0);
    templeGate.add(pillar);
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 1.4, 6.4)), mossStoneMat);
    cap.position.set(side * 12, 21.8, 7.0);
    templeGate.add(cap);
    const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(1.65, 8, 6)), warmGlowMat);
    beacon.position.set(side * 12, 24.4, 7.0);
    templeGate.add(beacon);
  }
  const crestSign = new THREE.Mesh(track(new THREE.TorusGeometry(3.8, 0.48, 8, 20)), templeGoldMat);
  crestSign.position.set(0, 20.5, 7.6);
  templeGate.add(crestSign);

  const viaductPts: ReadonlyArray<readonly [number, number, number]> = [
    [-62, 42, -176],
    [-46, 34, -156],
    [-34, 26, -136],
  ];
  for (let i = 0; i < viaductPts.length - 1; i++) {
    const [ax, ay, az] = viaductPts[i];
    const [bx, by, bz] = viaductPts[i + 1];
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const mz = (az + bz) * 0.5;
    const len = Math.hypot(bx - ax, bz - az);
    const dy = by - ay;
    const yaw = Math.atan2(bx - ax, bz - az);
    const pitch = -Math.atan2(dy, len);
    const seg = new THREE.Group();
    seg.position.set(mx, my, mz);
    seg.rotation.y = yaw;
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 1.5, Math.hypot(len, dy) + 1.5)), mossStoneMat);
    deck.rotation.x = pitch;
    seg.add(deck);
    const pier = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, Math.max(20, my - 2), 4.4)), mossStoneMat);
    pier.position.y = -Math.max(20, my - 2) * 0.5 - 0.5;
    seg.add(pier);
    mountainRange.add(seg);
  }

  // ===========================================================================
  // 2. South-Edge Village Warp Archway & Open Valley Backdrop
  // ===========================================================================

  const buildSouthVillageGateAndBackdrop = () => {
    const gateY = groundHeightAt(0, 169, 'heaven_forest');
    const gateGrp = new THREE.Group();
    gateGrp.position.set(0, gateY, 171.5);
    root.add(gateGrp);

    // Grand vaulted stone archway with deeply grounded piers (-5.5m) & voussoir crown
    for (const side of [-1, 1]) {
      const pier = new THREE.Mesh(track(new THREE.BoxGeometry(3.6, 15.8, 4.2)), mossStoneMat);
      pier.position.set(side * 6.8, 2.6, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      gateGrp.add(pier);

      const buttress = new THREE.Mesh(track(new THREE.BoxGeometry(2.0, 11.2, 5.4)), carvedTrimMat);
      buttress.position.set(side * 8.4, 0.4, 0.4);
      buttress.castShadow = true;
      gateGrp.add(buttress);

      const cap = new THREE.Mesh(track(new THREE.BoxGeometry(4.6, 1.1, 4.9)), carvedTrimMat);
      cap.position.set(side * 6.8, 10.6, 0);
      gateGrp.add(cap);

      // Hanging wrought-iron street lantern on inner face
      const bracket = new THREE.Mesh(track(new THREE.BoxGeometry(1.3, 0.2, 0.2)), ironFenceMat);
      bracket.position.set(side * 4.5, 7.6, -1.6);
      gateGrp.add(bracket);
      const cage = new THREE.Mesh(track(new THREE.BoxGeometry(0.66, 0.9, 0.66)), warmGlowMat);
      cage.position.set(side * 4.0, 6.95, -1.6);
      gateGrp.add(cage);

      // Deeply grounded flanking curtain walls extending far into corner hills (ZERO walk-around gaps!)
      const wall = new THREE.Mesh(track(new THREE.BoxGeometry(58.0, 12.0, 3.2)), mossStoneMat);
      wall.position.set(side * 36.8, -0.6, 0.8);
      wall.castShadow = true;
      gateGrp.add(wall);
      const coping = new THREE.Mesh(track(new THREE.BoxGeometry(58.4, 0.85, 3.8)), carvedTrimMat);
      coping.position.set(side * 36.8, 5.5, 0.8);
      gateGrp.add(coping);

      colliders.push({ x: side * 6.8, z: 171.5, radius: 2.35 });
      for (let wx = 10; wx <= 68; wx += 4.2) {
        colliders.push({ x: side * wx, z: 171.8, radius: 3.1 });
      }
    }

    // Carved stone voussoir arch & keystone across top
    const archRing = new THREE.Mesh(track(new THREE.TorusGeometry(5.6, 1.15, 8, 22, Math.PI)), carvedTrimMat);
    archRing.position.set(0, 6.2, 0);
    archRing.castShadow = true;
    gateGrp.add(archRing);

    const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(18.6, 2.2, 3.8)), mossStoneMat);
    lintel.position.set(0, 10.6, 0);
    lintel.castShadow = true;
    gateGrp.add(lintel);

    const keystone = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 2.6, 4.4)), carvedTrimMat);
    keystone.position.set(0, 11.4, 0);
    gateGrp.add(keystone);

    const roofTile = new THREE.Mesh(track(new THREE.BoxGeometry(19.6, 0.9, 5.2)), villageRoofMat);
    roofTile.position.set(0, 12.1, 0);
    gateGrp.add(roofTile);

    // Receding scenic footpath props behind the gate (z = 176..280): connected fence rails & lanterns
    const fenceNodes: Array<[number, number, number]> = [];
    for (let i = 0; i < HF_BACKDROP_FOOTPATH.length - 1; i++) {
      const [ax, az] = HF_BACKDROP_FOOTPATH[i];
      const [bx, bz] = HF_BACKDROP_FOOTPATH[i + 1];
      const steps = 4;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const px = THREE.MathUtils.lerp(ax, bx, t);
        const pz = THREE.MathUtils.lerp(az, bz, t);
        if (pz < 176) continue;
        const ang = Math.atan2(bx - ax, bz - az);
        const nx = Math.cos(ang);
        const nz = -Math.sin(ang);

        for (const side of [-1, 1]) {
          const fx = px + nx * side * 6.4;
          const fz = pz + nz * side * 6.4;
          const fy = groundHeightAt(fx, fz, 'heaven_forest');
          const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 6)), timberMat);
          post.position.set(fx, fy + 0.45, fz);
          root.add(post);

          if (side === -1) fenceNodes.push([fx, fy + 1.0, fz]);

          if (s % 2 === 0 && pz < 248) {
            const lanternCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.14, 0.56)), ironFenceMat);
            lanternCap.position.set(fx, fy + 2.1, fz);
            root.add(lanternCap);
            const lanternGlow = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.48, 0.36)), warmGlowMat);
            lanternGlow.position.set(fx, fy + 1.82, fz);
            root.add(lanternGlow);
          }

          if ((i + s) % 2 === 0) {
            const tx = px + nx * side * (12.5 + rand() * 14);
            const tz = pz + nz * side * (12.5 + rand() * 14);
            const ty = groundHeightAt(tx, tz, 'heaven_forest');
            const scale = 1.2 + rand() * 0.72;
            const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3 * scale, 0.58 * scale, 6.4 * scale, 7)), timberMat);
            trunk.position.set(tx, ty + 2.1 * scale, tz);
            root.add(trunk);
            // Multi-cluster organic tree crown
            const puffGeo = track(new THREE.SphereGeometry(1.0, 7, 5));
            for (const [ox, oy, oz, rad, bright] of [
              [0, 6.3, 0, 2.8, false],
              [-1.4, 5.4, 0.9, 1.9, true],
              [1.5, 5.6, -0.7, 2.1, false],
              [0.3, 7.6, -0.5, 1.8, true],
            ] as ReadonlyArray<[number, number, number, number, boolean]>) {
              const puff = new THREE.Mesh(puffGeo, bright ? sunlitCanopyMat : lushCanopyMat);
              puff.position.set(tx + ox * scale, ty + oy * scale, tz + oz * scale);
              puff.scale.set(rad * scale * 1.12, rad * scale * 0.76, rad * scale * 1.05);
              root.add(puff);
            }
          }
        }
      }
    }
    // Add continuous rustic horizontal fence rails on left receding line for visual depth
    for (let i = 0; i < fenceNodes.length - 1; i++) {
      const [ax, ay, az] = fenceNodes[i];
      const [bx, by, bz] = fenceNodes[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len > 22) continue;
      const yaw = Math.atan2(bx - ax, bz - az);
      const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.16, len)), timberMat);
      rail.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      rail.rotation.y = yaw;
      root.add(rail);
    }

  };
  buildSouthVillageGateAndBackdrop();

  // ===========================================================================
  // 3. Symmetrical Outer-Shoulder Road Lanterns & Grand Mountain Staircase
  // ===========================================================================
  const lanternPostSpots: ReadonlyArray<[number, number, number, number]> = [
    [-7.8, 112, 1, 0],
    [7.8, 112, -1, 0],
    [-7.8, 18, 1, 0],
    [7.8, 18, -1, 0],
  ];
  for (const [lx, lz, inwardX, inwardZ] of lanternPostSpots) {
    const ly = groundHeightAt(lx, lz, 'heaven_forest');
    const postGrp = new THREE.Group();
    postGrp.position.set(lx, ly, lz);
    postGrp.rotation.y = Math.atan2(inwardX, inwardZ);
    root.add(postGrp);

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(0.66, 1.4, 0.66)), mossStoneMat);
    base.position.y = 0.05;
    postGrp.add(base);
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.18, 3.3, 6)), darkTimberMat);
    post.position.y = 2.1;
    postGrp.add(post);
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.14, 0.95)), ironFenceMat);
    arm.position.set(0, 3.65, 0.38);
    postGrp.add(arm);
    const lamp = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.56, 0.42)), warmGlowMat);
    lamp.position.set(0, 3.25, 0.7);
    postGrp.add(lamp);
    colliders.push({ x: lx, z: lz, radius: 0.48 });
  }

  // Grand Stone Staircase carved into Demon Cave mountain slope with grounded cheek-walls
  const buildCaveMountainStairs = () => {
    const zStart = -114;
    const zEnd = -140;
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sz = THREE.MathUtils.lerp(zStart, zEnd, t);
      const sy = groundHeightAt(0, sz, 'heaven_forest');
      const slab = new THREE.Mesh(track(new THREE.BoxGeometry(10.8, 1.8, 2.5)), mossStoneMat);
      slab.position.set(0, sy - 0.7, sz);
      slab.receiveShadow = true;
      root.add(slab);
      platforms.push({
        kind: 'box',
        x: 0,
        z: sz,
        halfW: 5.4,
        halfD: 1.45,
        cosYaw: 1,
        sinYaw: 0,
        topY: sy + 0.2,
      });

      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 2.8, 2.5)), carvedTrimMat);
        curb.position.set(side * 5.8, sy - 0.1, sz);
        root.add(curb);
        colliders.push({ x: side * 5.8, z: sz, radius: 0.92, minY: sy - 2.5, maxY: sy + 5.0 });
        if (i % 8 === 0 || i === steps - 1) {
          const post = new THREE.Mesh(track(new THREE.BoxGeometry(1.35, 3.0, 1.35)), carvedTrimMat);
          post.position.set(side * 5.8, sy + 1.1, sz);
          root.add(post);
          if (i === steps - 1) {
            const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.65, 0.42, 0.42, 8)), ironFenceMat);
            bowl.position.set(side * 5.8, sy + 2.75, sz);
            root.add(bowl);
            const flame = new THREE.Mesh(track(new THREE.ConeGeometry(0.45, 0.95, 6)), warmGlowMat);
            flame.position.set(side * 5.8, sy + 3.25, sz);
            root.add(flame);
          }
        }
      }
    }
  };
  buildCaveMountainStairs();

  const nearRoad = (x: number, z: number, pad = 9.0): boolean => {
    const roads = [HF_SOUTH_ROAD, HF_NORTH_CAVE_ROAD, HF_EAST_GRAVE_ROAD];
    for (const r of roads) {
      for (let i = 0; i < r.length - 1; i++) {
        const [ax, az] = r[i];
        const [bx, bz] = r[i + 1];
        const vx = bx - ax;
        const vz = bz - az;
        const t = THREE.MathUtils.clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
        if (Math.hypot(x - (ax + vx * t), z - (az + vz * t)) < pad) return true;
      }
    }
    return false;
  };

  // ===========================================================================
  // 4. Photorealistic HDR World-Space Water Mesh & Multi-Layer Waterfalls!
  //    (Fixes rotation bug completely + soft shoreline + Fresnel + Sun Specular
  //     + shallow caustics + LIVE interactive footstep ripple rings!)
  // ===========================================================================
  // Seamless periodic 256x256 water/waterfall noise DataTexture (eliminates mobile GLSL hash seams!)
  const createWaterNoiseTexture = (): THREE.DataTexture => {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    const makeGrid = (p: number, seed: number) => {
      const arr = new Float32Array(p * p);
      let s = seed >>> 0;
      for (let i = 0; i < arr.length; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        arr[i] = (s & 0xfffffff) / 0x10000000;
      }
      return arr;
    };
    const sampleP = (u: number, v: number, p: number, g: Float32Array) => {
      const x = u * p;
      const y = v * p;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
      const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const ix0 = ((x0 % p) + p) % p;
      const iy0 = ((y0 % p) + p) % p;
      const ix1 = (ix0 + 1) % p;
      const iy1 = (iy0 + 1) % p;
      const nx0 = g[iy0 * p + ix0] + (g[iy0 * p + ix1] - g[iy0 * p + ix0]) * sx;
      const nx1 = g[iy1 * p + ix0] + (g[iy1 * p + ix1] - g[iy1 * p + ix0]) * sx;
      return nx0 + (nx1 - nx0) * sy;
    };
    const rOct = [
      { p: 4, a: 0.50, g: makeGrid(4, 2111) },
      { p: 8, a: 0.30, g: makeGrid(8, 3917) },
      { p: 16, a: 0.14, g: makeGrid(16, 6143) },
      { p: 32, a: 0.06, g: makeGrid(32, 8713) },
    ];
    const gOct = [
      { p: 8, a: 0.55, g: makeGrid(8, 4391) },
      { p: 16, a: 0.30, g: makeGrid(16, 7351) },
      { p: 32, a: 0.15, g: makeGrid(32, 9623) },
    ];
    const bOct = [
      { p: 6, a: 0.52, g: makeGrid(6, 5113) },
      { p: 12, a: 0.32, g: makeGrid(12, 8089) },
      { p: 24, a: 0.16, g: makeGrid(24, 9901) },
    ];
    const evalOct = (u: number, v: number, oct: Array<{ p: number; a: number; g: Float32Array }>) => {
      let acc = 0;
      for (let i = 0; i < oct.length; i++) acc += sampleP(u, v, oct[i].p, oct[i].g) * oct[i].a;
      return acc;
    };
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = (y * size + x) * 4;
        data[idx] = Math.min(255, Math.round(evalOct(u, v, rOct) * 255));
        data[idx + 1] = Math.min(255, Math.round(evalOct(u + 0.17, v + 0.31, gOct) * 255));
        // Waterfall elongated vertical streak channel
        data[idx + 2] = Math.min(255, Math.round(evalOct((u * 2.0) % 1, v, bOct) * 255));
        data[idx + 3] = Math.min(255, Math.round(evalOct(u + 0.53, v + 0.11, gOct) * 255));
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return track(tex);
  };
  const waterNoiseTex = createWaterNoiseTexture();

  const hdrWaterMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: timeUniform,
        uNoiseTex: { value: waterNoiseTex },
        uDeepColor: { value: new THREE.Color('#18424f') },
        uMidColor: { value: new THREE.Color('#2c6674') },
        uShallowColor: { value: new THREE.Color('#6b989a') },
        uSkyZenith: { value: new THREE.Color('#6fa2c4') },
        uSkyHorizon: { value: new THREE.Color('#d2e7eb') },
        uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.52).normalize() },
        uSunColor: { value: new THREE.Color('#fff4db') },
        uFoamColor: { value: new THREE.Color('#deedf0') },
        uRipple0: rippleUniforms[0],
        uRipple1: rippleUniforms[1],
        uRipple2: rippleUniforms[2],
        uRipple3: rippleUniforms[3],
        uRipple4: rippleUniforms[4],
        uPlayerRipple: playerRipplePosUniform,
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aDepth;
        attribute float aFlowV;
        attribute float aBankU;
        attribute float aEndFade;
        varying vec3 vWorldPos;
        varying float vDepth;
        varying float vFlowV;
        varying float vBankU;
        varying float vEndFade;
        void main() {
          vDepth = aDepth;
          vFlowV = aFlowV;
          vBankU = aBankU;
          vEndFade = aEndFade;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform sampler2D uNoiseTex;
        uniform vec3 uDeepColor;
        uniform vec3 uMidColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uFoamColor;
        uniform vec4 uRipple0;
        uniform vec4 uRipple1;
        uniform vec4 uRipple2;
        uniform vec4 uRipple3;
        uniform vec4 uRipple4;
        uniform vec4 uPlayerRipple;

        varying vec3 vWorldPos;
        varying float vDepth;
        varying float vFlowV;
        varying float vBankU;
        varying float vEndFade;

        float sampleWaterH(vec2 uv1, vec2 uv2) {
          float n1 = texture2D(uNoiseTex, uv1).r;
          float n2 = texture2D(uNoiseTex, uv2).g;
          return n1 * 0.62 + n2 * 0.38;
        }

        float evalRippleRing(vec2 worldXZ, vec4 rip) {
          if (rip.w <= 0.001) return 0.0;
          float age = uTime - rip.z;
          if (age < 0.0 || age > 2.4) return 0.0;
          float d = length(worldXZ - rip.xy);
          float front = age * 2.15;
          float env = exp(-pow(d - front, 2.0) * 6.5) * exp(-age * 1.45) * rip.w;
          return sin((d - front) * 16.0) * env;
        }

        void main() {
          float sideMask = smoothstep(0.0, 0.16, vBankU) * smoothstep(1.0, 0.84, vBankU);
          float boundMask = sideMask * vEndFade;
          if (vDepth < 0.015 || boundMask < 0.015) discard;

          vec2 xz = vWorldPos.xz;
          vec2 flow1 = xz * 0.048 + vec2(-0.025, -0.105) * uTime * 0.62;
          vec2 flow2 = xz * 0.088 + vec2(0.036, -0.072) * uTime * 0.54;
          float eps = 0.014;
          float hC = sampleWaterH(flow1, flow2);
          float hX = sampleWaterH(flow1 + vec2(eps, 0.0), flow2 + vec2(eps, 0.0));
          float hZ = sampleWaterH(flow1 + vec2(0.0, eps), flow2 + vec2(0.0, eps));

          // Interactive concentric footstep ripple contributions!
          float rip = 0.0;
          rip += evalRippleRing(xz, uRipple0);
          rip += evalRippleRing(xz, uRipple1);
          rip += evalRippleRing(xz, uRipple2);
          rip += evalRippleRing(xz, uRipple3);
          rip += evalRippleRing(xz, uRipple4);

          float playerRing = 0.0;
          if (uPlayerRipple.z > 0.01) {
            float pd = length(xz - uPlayerRipple.xy);
            playerRing = exp(-pow(pd - 0.65, 2.0) * 22.0) * uPlayerRipple.z * 0.22;
            rip += sin(pd * 9.0 - uTime * 4.8) * exp(-pd * 1.65) * uPlayerRipple.z * 0.16;
          }

          vec3 N = normalize(vec3((hC - hX) * 2.1 - rip * 0.28, 1.0, (hC - hZ) * 2.1 - rip * 0.28));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float NdotV = max(dot(N, V), 0.0);

          // Soft natural Schlick Fresnel reflection
          float fresnel = 0.03 + 0.90 * pow(1.0 - NdotV, 4.2);
          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.72, max(R.y, 0.0)));

          // Natural depth absorption (clear teal-stone shallows -> deeper alpine slate)
          float shallowT = smoothstep(0.0, 0.65, vDepth);
          float deepT = smoothstep(0.42, 1.75, vDepth);
          vec3 waterBody = mix(uShallowColor, uMidColor, shallowT);
          waterBody = mix(waterBody, uDeepColor, deepT);

          // Subtle sunlit caustic shimmer strictly in clear shallow wading shelf
          float c1 = texture2D(uNoiseTex, xz * 0.11 + vec2(uTime * 0.024, -uTime * 0.03)).g;
          float c2 = texture2D(uNoiseTex, xz * 0.16 - vec2(uTime * 0.02, uTime * 0.028)).a;
          float caustic = smoothstep(0.48, 0.85, c1 * c2 * 2.15) * (1.0 - smoothstep(0.28, 1.05, vDepth)) * smoothstep(0.03, 0.16, vDepth);
          waterBody += vec3(0.22, 0.30, 0.30) * caustic * 0.40;

          vec3 col = mix(waterBody, skyRefl, fresnel * 0.44);

          // Gentle HDR sun sparkle glints across natural ripples
          vec3 H = normalize(uSunDir + V);
          float specBroad = pow(max(dot(N, H), 0.0), 56.0) * 0.28;
          float specSharp = pow(max(dot(N, H), 0.0), 260.0) * 2.1;
          col += uSunColor * (specBroad + specSharp);

          // Delicate shoreline foam & subtle translucent ripple crests
          float shoreNoise = texture2D(uNoiseTex, xz * 0.095 + vec2(0.0, -uTime * 0.028)).r;
          float shoreFoam = (1.0 - smoothstep(0.03, 0.28 + shoreNoise * 0.18, vDepth)) * smoothstep(0.0, 0.06, vDepth);
          float rippleFoam = clamp(abs(rip) * 0.22 + playerRing * 0.34, 0.0, 0.40);
          col = mix(col, uFoamColor, clamp(shoreFoam * 0.42 + rippleFoam * 0.36, 0.0, 0.60));

          // Soft translucent shoreline feathering letting pebbled riverbed show naturally
          float edgeAlpha = smoothstep(0.015, 0.40 + shoreNoise * 0.14, vDepth) * boundMask;
          float centerAlpha = mix(0.40, 0.85, smoothstep(0.06, 1.3, vDepth));
          float alpha = clamp(edgeAlpha * max(centerAlpha, fresnel * 0.66 + shoreFoam * 0.26 + rippleFoam * 0.12), 0.0, 0.92);

          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );

  // Build exact world-space subdivided river meshes aligned 100% with HF_RIVER_SEGS (ZERO rotation bug!)
  const buildWorldSpaceRiverPool = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    wy: number,
    halfW: number,
    segLen: number,
    segW: number,
    startPad = -0.4,
    endPad = 1.6,
    fadeOutEnd = true,
  ) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    const perpX = -dirZ;
    const perpZ = dirX;

    const vertsPerRow = segW + 1;
    const positions: number[] = [];
    const depths: number[] = [];
    const flowVs: number[] = [];
    const bankUs: number[] = [];
    const endFades: number[] = [];
    const indices: number[] = [];

    // Smooth upstream & downstream feathering so pools blend seamlessly into every waterfall crest & plunge basin!
    for (let r = 0; r <= segLen; r++) {
      const vt = r / segLen;
      const distAlong = THREE.MathUtils.lerp(startPad, len + endPad, vt);
      const cx = ax + dirX * distAlong;
      const cz = az + dirZ * distAlong;
      const lipTaper = fadeOutEnd ? 1.0 - 0.14 * Math.pow(vt, 4.5) : 1.0;
      const startFade = THREE.MathUtils.smoothstep(vt, 0.0, 0.08);
      const endOutFade = fadeOutEnd ? 1.0 - THREE.MathUtils.smoothstep(vt, 0.88, 1.0) : 1.0;
      const endFade = startFade * endOutFade;

      for (let c = 0; c <= segW; c++) {
        const ut = c / segW;
        const offset = (ut - 0.5) * halfW * 2 * lipTaper;
        const wx = cx + perpX * offset;
        const wz = cz + perpZ * offset;
        const bedY = groundHeightAt(wx, wz, 'heaven_forest');
        const depth = Math.max(0, wy - bedY);
        positions.push(wx, wy, wz);
        depths.push(depth);
        flowVs.push(distAlong * 0.08);
        bankUs.push(ut);
        endFades.push(endFade);
      }
    }

    for (let r = 0; r < segLen; r++) {
      for (let c = 0; c < segW; c++) {
        const a = r * vertsPerRow + c;
        const b = a + 1;
        const d = (r + 1) * vertsPerRow + c;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }

    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depths, 1));
    geo.setAttribute('aFlowV', new THREE.Float32BufferAttribute(flowVs, 1));
    geo.setAttribute('aBankU', new THREE.Float32BufferAttribute(bankUs, 1));
    geo.setAttribute('aEndFade', new THREE.Float32BufferAttribute(endFades, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, hdrWaterMat);
    mesh.renderOrder = 2;
    root.add(mesh);
  };

  for (let i = 0; i < HF_RIVER_SEGS.length; i++) {
    const [ax, az, bx, bz, wy] = HF_RIVER_SEGS[i];
    const startPad = i === 0 ? -15.5 : -2.2;
    const isLast = i === HF_RIVER_SEGS.length - 1;
    const endPad = isLast ? 2.5 : 2.1;
    const extraHalfW = i === 0 ? 1.4 : 0;
    const segLen = i === 0 ? 40 : isLast ? 44 : 32;
    buildWorldSpaceRiverPool(ax, az, bx, bz, wy, HF_RIVER_HALF_WIDTH + 4.4 + extraHalfW, segLen, 26, startPad, endPad, true);
  }

  // Curved Multi-Layer Seamless Translucent Waterfall Shader (harmonized with hdrWaterMat!)
  const waterfallMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: timeUniform,
        uNoiseTex: { value: waterNoiseTex },
        uWaterCol: { value: new THREE.Color('#3b7482') },
        uShallowCol: { value: new THREE.Color('#6b989a') },
        uFoamCol: { value: new THREE.Color('#deedf0') },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform sampler2D uNoiseTex;
        uniform vec3 uWaterCol;
        uniform vec3 uShallowCol;
        uniform vec3 uFoamCol;
        varying vec2 vUv;
        void main() {
          vec2 uv1 = vec2(vUv.x * 1.15, vUv.y * 0.42 + uTime * 0.34);
          vec2 uv2 = vec2(vUv.x * 2.15 + 0.31, vUv.y * 0.72 + uTime * 0.51);
          float s1 = texture2D(uNoiseTex, uv1).b;
          float s2 = texture2D(uNoiseTex, uv2).g;
          float s = s1 * 0.62 + s2 * 0.38;
          float streaks = smoothstep(0.28, 0.84, s);

          // Feathered edges on ALL 4 sides so waterfall melts invisibly into upper crest & lower pool!
          float sideFade = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
          float topFade = smoothstep(1.0, 0.80, vUv.y);
          float bottomFade = smoothstep(0.0, 0.22, vUv.y);
          float edgeFade = sideFade * topFade * bottomFade;

          float plungeFoam = smoothstep(0.42, 0.08, vUv.y);
          float crestFoam = smoothstep(0.72, 0.96, vUv.y);
          vec3 baseCol = mix(uWaterCol, uShallowCol, smoothstep(0.15, 0.85, vUv.y));
          vec3 col = mix(baseCol, uFoamCol, clamp(streaks * 0.56 + plungeFoam * 0.78 + crestFoam * 0.52, 0.0, 1.0));
          float alpha = edgeFade * mix(0.46, 0.88, clamp(streaks * 0.82 + plungeFoam * 0.7 + crestFoam * 0.45, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );

  // Curved waterfall curtain geometry (parabolic arc naturally cascading out over cliff lip!)
  const createCurvedWaterfallGeo = (width: number, drop: number) => {
    const geo = track(new THREE.PlaneGeometry(width, drop, 16, 12));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vy = pos.getY(i);
      const t = Math.max(0, Math.min(1, 1.0 - (vy + drop * 0.5) / drop)); // 0 at top crest -> 1 at plunge bottom
      pos.setZ(i, Math.pow(t, 1.35) * 2.6);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const createAngularRockGeo = (seed: number) => {
    const base = new THREE.IcosahedronGeometry(1.0, 1);
    const pos = base.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang1 = Math.sin(x * 2.8 + seed) * Math.cos(z * 2.4 - seed * 0.7);
      const ang2 = Math.sin(y * 3.1 + x * 1.9 + seed * 1.3);
      const scale = 0.8 + 0.28 * ang1 + 0.14 * ang2;
      const py = y > 0.35 ? y * 0.8 + 0.12 * ang2 : y * 0.62;
      pos.setXYZ(i, x * scale, py * (0.9 + 0.14 * ang1), z * scale);
    }
    base.computeVertexNormals();
    return track(base);
  };
  const rockGeos = [
    createAngularRockGeo(1.7),
    createAngularRockGeo(5.3),
    createAngularRockGeo(11.1),
  ];

  // Dramatic NW Mountain Spring Source Gorge feeding Pool 0 (-110, -116)!
  const springGrp = new THREE.Group();
  springGrp.position.set(-113, 5.4, -122);
  springGrp.rotation.y = 0.44;
  root.add(springGrp);
  const cliffColors = ['#5f645e', '#4f544e', '#6f6c62', '#525b52'];
  for (const [cx, cy, cz, sx, sy, sz, ry, gi] of [
    [-9.5, 6.5, -6.5, 9.2, 13.5, 8.2, 0.4, 0],
    [9.8, 7.2, -5.8, 9.5, 14.5, 8.4, -0.5, 1],
    [-4.8, 12.2, -11.5, 11.0, 11.5, 7.5, 0.9, 2],
    [5.2, 11.5, -11.2, 10.6, 10.8, 7.8, -0.8, 0],
    [0.0, 9.5, -14.8, 14.5, 16.5, 9.2, 0.2, 3],
    [-11.8, 1.8, 1.2, 6.4, 6.5, 6.2, 1.2, 2],
    [11.6, 1.5, 1.6, 6.2, 6.2, 6.0, -1.0, 1],
  ] as ReadonlyArray<[number, number, number, number, number, number, number, number]>) {
    const rMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.stoneRockColor,
        bumpMap: textures.stoneRockBump,
        bumpScale: 0.65,
        color: cliffColors[gi],
        roughness: 0.88,
        flatShading: false,
      }),
    );
    const crag = new THREE.Mesh(rockGeos[gi % 3], rMat);
    crag.position.set(cx, cy, cz);
    crag.scale.set(sx, sy, sz);
    crag.rotation.set(0.12, ry, 0.08);
    crag.castShadow = true;
    crag.receiveShadow = true;
    springGrp.add(crag);
    // Solid world-space collider so players can never walk inside/underneath spring cliff boulders!
    const cosS = Math.cos(0.44);
    const sinS = Math.sin(0.44);
    const wcx = -113 + cx * cosS + cz * sinS;
    const wcz = -122 - cx * sinS + cz * cosS;
    colliders.push({ x: wcx, z: wcz, radius: Math.max(sx, sz) * 0.68 });
  }
  // Upper Mountain Spring Waterfall cascading straight out of the gorge cliff into Pool 0!
  const springFall = new THREE.Mesh(createCurvedWaterfallGeo(13.2, 11.4), waterfallMat);
  springFall.position.set(0, 5.2, -3.6);
  springFall.renderOrder = 3;
  springGrp.add(springFall);
  const springLip = new THREE.Mesh(rockGeos[0], riverRockMat);
  springLip.scale.set(7.8, 2.2, 5.2);
  springLip.position.set(0, 9.8, -6.2);
  springGrp.add(springLip);
  // Wide soft splash mist plume at the base of the upper mountain spring waterfall
  const springMistMat = track(
    new THREE.ShaderMaterial({
      uniforms: { uTime: timeUniform },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        varying vec2 vUv;
        void main(){
          float r = length(vUv - vec2(0.5)) * 2.0;
          float fade = smoothstep(1.0, 0.08, r);
          float wisp = 0.65 + 0.35 * sin(vUv.x * 10.0 + uTime * 2.0) * cos(vUv.y * 8.0 - uTime * 1.6);
          gl_FragColor = vec4(vec3(0.90, 0.95, 0.96), fade * fade * 0.62 * wisp);
        }
      `,
    }),
  );
  const springSplash = new THREE.Mesh(track(new THREE.PlaneGeometry(17.5, 11.0)), springMistMat);
  springSplash.rotation.x = -Math.PI / 2;
  springSplash.position.set(0, 0.14, 0.8);
  springSplash.renderOrder = 4;
  springGrp.add(springSplash);

  const waterfalls: ReadonlyArray<[number, number, number, number, number, number]> = [
    [-92, 5.42, -76, 16.4, 3.9, 0.34],
    [-76, 1.82, -22, 17.2, 3.9, 0.24],
    [-62, -1.78, 64, 17.4, 3.1, 0.2],
  ];
  for (const [wx, wyTop, wz, width, drop, yaw] of waterfalls) {
    const fallGrp = new THREE.Group();
    fallGrp.position.set(wx, wyTop - drop * 0.5, wz);
    fallGrp.rotation.y = yaw;

    const curtainOuter = new THREE.Mesh(createCurvedWaterfallGeo(width, drop + 0.4), waterfallMat);
    curtainOuter.renderOrder = 3;
    fallGrp.add(curtainOuter);
    const curtainInner = new THREE.Mesh(createCurvedWaterfallGeo(width * 0.86, drop + 0.3), waterfallMat);
    curtainInner.position.z = -0.35;
    curtainInner.renderOrder = 3;
    fallGrp.add(curtainInner);

    // Soft aerated crest mist veil + lower plunge mist plume blending waterfall seamlessly into both pools
    const mistPlumeMat = track(
      new THREE.ShaderMaterial({
        uniforms: { uTime: timeUniform },
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          precision highp float;
          uniform float uTime;
          varying vec2 vUv;
          void main(){
            float r = length((vUv - vec2(0.5)) * vec2(2.0, 2.0));
            float fade = smoothstep(1.0, 0.06, r);
            float wisp = 0.65 + 0.35 * sin(vUv.x * 11.0 + uTime * 1.9) * cos(vUv.y * 9.0 - uTime * 1.6);
            gl_FragColor = vec4(vec3(0.86, 0.93, 0.94), fade * fade * 0.56 * wisp);
          }
        `,
      }),
    );
    const crestMist = new THREE.Mesh(track(new THREE.PlaneGeometry(width * 1.12, 6.2)), mistPlumeMat);
    crestMist.rotation.x = -Math.PI / 2;
    crestMist.position.set(0, drop * 0.48, -0.4);
    crestMist.renderOrder = 4;
    fallGrp.add(crestMist);

    const plungeMist = new THREE.Mesh(track(new THREE.PlaneGeometry(width * 1.26, 9.6)), mistPlumeMat);
    plungeMist.rotation.x = -Math.PI / 2;
    plungeMist.position.set(0, -drop * 0.44, 2.8);
    plungeMist.renderOrder = 4;
    fallGrp.add(plungeMist);

    // Sculpted granite cliff cheeks framing every waterfall cleanly
    for (const side of [-1, 1]) {
      const lip = new THREE.Mesh(rockGeos[side === -1 ? 0 : 1], riverRockMat);
      lip.scale.set(5.4, drop * 1.05, 5.0);
      lip.position.set(side * (width * 0.5 + 2.6), -0.35, -0.35);
      lip.rotation.set(0.14, side * 0.78, 0.1);
      lip.receiveShadow = true;
      fallGrp.add(lip);
      // Matching solid collider on waterfall cheek boulders
      const colX = wx + Math.cos(yaw) * side * (width * 0.5 + 2.8);
      const colZ = wz - Math.sin(yaw) * side * (width * 0.5 + 2.8);
      colliders.push({ x: colX, z: colZ, radius: 3.4 });
    }

    root.add(fallGrp);
  }

  // Natural varied granite boulders across riverbanks (including rounded south pond cove)
  const rockInsts = rockGeos.map((g) => new THREE.InstancedMesh(g, riverRockMat, 14));
  const rockCounts = [0, 0, 0];
  const naturalRockPalette = [
    new THREE.Color('#6f7268'), // warm weathered granite
    new THREE.Color('#5a5f58'), // damp slate grey
    new THREE.Color('#7a7567'), // earthy sandstone-taupe
    new THREE.Color('#4f5c4e'), // mossy forest boulder
  ];
  const bDummy = new THREE.Object3D();
  for (let i = 0; i < HF_RIVER_SEGS.length; i++) {
    const [ax, az, bx, bz] = HF_RIVER_SEGS[i];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (let k = 0; k < 7; k++) {
      const gi = k % 3;
      if (rockCounts[gi] >= 14) continue;
      const t = 0.08 + rand() * 0.84;
      const side = k % 2 === 0 ? 1 : -1;
      const sx = THREE.MathUtils.lerp(ax, bx, t) + nx * side * (11.2 + rand() * 5.2);
      const sz = THREE.MathUtils.lerp(az, bz, t) + nz * side * (11.2 + rand() * 5.2);
      if (Math.abs(sz - 42) < 11.5 || Math.abs(sz + 2) < 11.5) continue;
      if (nearRoad(sx, sz, 9.5)) continue;
      const sy = groundHeightAt(sx, sz, 'heaven_forest');
      const sc = 0.78 + rand() * 1.25;
      bDummy.position.set(sx, sy - sc * 0.34, sz); // sunk deeply into sloped soil so zero floating rocks!
      bDummy.rotation.set((rand() - 0.5) * 0.55, rand() * Math.PI * 2, (rand() - 0.5) * 0.55);
      bDummy.scale.set(sc * (0.9 + rand() * 0.55), sc * (0.58 + rand() * 0.42), sc * (0.85 + rand() * 0.5));
      bDummy.updateMatrix();
      const idx = rockCounts[gi]++;
      rockInsts[gi].setMatrixAt(idx, bDummy.matrix);
      rockInsts[gi].setColorAt(idx, naturalRockPalette[Math.floor(rand() * naturalRockPalette.length)]);
      if (sc > 0.78) {
        colliders.push({ x: sx, z: sz, radius: sc * 0.78 });
      }
    }
  }
  const southPondCoveRocks: ReadonlyArray<[number, number, number]> = [
    [-53.5, 145.5, 1.35],
    [-49.0, 151.5, 1.15],
    [-44.0, 153.5, 1.45],
    [-39.0, 151.0, 1.2],
    [-34.8, 145.0, 1.3],
  ];
  for (let cIdx = 0; cIdx < southPondCoveRocks.length; cIdx++) {
    const [sx, sz, sc] = southPondCoveRocks[cIdx];
    const gi = cIdx % 3;
    if (rockCounts[gi] >= 14) continue;
    const sy = groundHeightAt(sx, sz, 'heaven_forest');
    bDummy.position.set(sx, sy - sc * 0.34, sz);
    bDummy.rotation.set((rand() - 0.5) * 0.4, rand() * Math.PI * 2, (rand() - 0.5) * 0.4);
    bDummy.scale.set(sc * 1.18, sc * 0.72, sc * 1.05);
    bDummy.updateMatrix();
    const idx = rockCounts[gi]++;
    rockInsts[gi].setMatrixAt(idx, bDummy.matrix);
    rockInsts[gi].setColorAt(idx, naturalRockPalette[cIdx % naturalRockPalette.length]);
    colliders.push({ x: sx, z: sz, radius: sc * 0.78 });
  }
  for (let gi = 0; gi < 3; gi++) {
    rockInsts[gi].count = rockCounts[gi];
    rockInsts[gi].instanceMatrix.needsUpdate = true;
    if (rockInsts[gi].instanceColor) rockInsts[gi].instanceColor!.needsUpdate = true;
    root.add(rockInsts[gi]);
  }

  // Low arching natural forest fern clusters (angled outward naturally, muted olive green!)
  const createFernClusterGeo = () => {
    const planes: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2 + (f % 2) * 0.25;
      const g = new THREE.PlaneGeometry(1.15, 1.3);
      g.translate(0, 0.55, 0);
      g.rotateX(0.95); // arches gracefully outward low to ground (no vertical celery stalks!)
      g.rotateY(ang);
      planes.push(g);
    }
    const posArr: number[] = [];
    const uvArr: number[] = [];
    const nrmArr: number[] = [];
    const idxArr: number[] = [];
    let off = 0;
    for (const g of planes) {
      const p = g.attributes.position;
      const u = g.attributes.uv;
      const n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        posArr.push(p.getX(i), p.getY(i), p.getZ(i));
        uvArr.push(u.getX(i), u.getY(i));
        nrmArr.push(n.getX(i), n.getY(i), n.getZ(i));
      }
      const idx = g.index!;
      for (let i = 0; i < idx.count; i++) idxArr.push(idx.getX(i) + off);
      off += p.count;
      g.dispose();
    }
    const merged = track(new THREE.BufferGeometry());
    merged.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(nrmArr, 3));
    merged.setIndex(idxArr);
    return merged;
  };
  const fernGeo = createFernClusterGeo();
  const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, 66);
  let fIdx = 0;
  for (let i = 0; i < HF_RIVER_SEGS.length && fIdx < 60; i++) {
    const [ax, az, bx, bz] = HF_RIVER_SEGS[i];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (let k = 0; k < 16 && fIdx < 60; k++) {
      const t = 0.04 + rand() * 0.92;
      const side = k % 2 === 0 ? 1 : -1;
      const fx = THREE.MathUtils.lerp(ax, bx, t) + nx * side * (11.5 + rand() * 7.8);
      const fz = THREE.MathUtils.lerp(az, bz, t) + nz * side * (11.5 + rand() * 7.8);
      if (Math.abs(fz - 42) < 10.5 || Math.abs(fz + 2) < 10.5) continue;
      if (nearRoad(fx, fz, 8.8)) continue;
      const fy = groundHeightAt(fx, fz, 'heaven_forest');
      const sc = 0.78 + rand() * 0.72;
      bDummy.position.set(fx, fy - 0.08, fz);
      bDummy.rotation.set(0, rand() * Math.PI * 2, 0);
      bDummy.scale.set(sc, sc * (0.85 + rand() * 0.35), sc);
      bDummy.updateMatrix();
      fernInst.setMatrixAt(fIdx++, bDummy.matrix);
    }
  }
  for (const [fx, fz] of [
    [-55.0, 148.0],
    [-47.5, 154.5],
    [-40.5, 154.0],
    [-33.5, 148.5],
  ] as ReadonlyArray<[number, number]>) {
    if (fIdx >= 66) break;
    const fy = groundHeightAt(fx, fz, 'heaven_forest');
    const sc = 0.95 + rand() * 0.45;
    bDummy.position.set(fx, fy - 0.08, fz);
    bDummy.rotation.set(0, rand() * Math.PI * 2, 0);
    bDummy.scale.set(sc, sc * 0.95, sc);
    bDummy.updateMatrix();
    fernInst.setMatrixAt(fIdx++, bDummy.matrix);
  }
  fernInst.count = fIdx;
  fernInst.instanceMatrix.needsUpdate = true;
  root.add(fernInst);

  // ===========================================================================
  // 5. Realistic Weathered Oak Bridges with Stone Abutments & Lantern Towers!
  // ===========================================================================
  const buildStoneAbutment = (grp: THREE.Group, zPos: number, yLocal: number, width: number) => {
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(width + 2.4, 7.5, 4.4)), mossStoneMat);
    base.position.set(0, yLocal - 3.6, zPos);
    base.receiveShadow = true;
    grp.add(base);
    const lip = new THREE.Mesh(track(new THREE.BoxGeometry(width + 2.8, 0.45, 4.8)), carvedTrimMat);
    lip.position.set(0, yLocal + 0.05, zPos);
    grp.add(lip);
  };

  // A) Rope Suspension Bridge: (-96, 42) <-> (-40, 42) over calm Pool 2
  const buildSuspensionBridge = (ax: number, az: number, bx: number, bz: number, yA: number, yB: number, width: number) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const grp = new THREE.Group();
    grp.position.set(ax, yA, az);
    grp.rotation.y = yaw;
    root.add(grp);

    const sag = -0.78;
    // Grounded stone masonry abutments seated solidly into BOTH banks
    buildStoneAbutment(grp, -1.2, 0, width);
    buildStoneAbutment(grp, len + 1.2, yB - yA, width);

    // Individual weathered oak deck planks with warm natural variation, edge curbs & iron bolts
    const plankCount = Math.floor(len * 1.15);
    const plankGeo = track(new THREE.BoxGeometry(width, 0.26, (len / plankCount) * 0.92));
    const boltGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 6));
    const curbGeo = track(new THREE.BoxGeometry(0.24, 0.16, (len / plankCount) * 0.96));
    for (let i = 0; i <= plankCount; i++) {
      const t = i / plankCount;
      const yLocal = (yB - yA) * t + Math.sin(t * Math.PI) * sag;
      const pitchX = Math.cos(t * Math.PI) * (sag / len) * 2.2;
      const useAlt = (i * 7 + (i % 3)) % 5 === 0;
      const plank = new THREE.Mesh(plankGeo, useAlt ? oakPlankMatWarm : oakPlankMat);
      plank.position.set(0, yLocal, t * len);
      plank.rotation.x = pitchX;
      plank.receiveShadow = true;
      plank.castShadow = true;
      grp.add(plank);
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, darkTimberMat);
        curb.position.set(side * (width * 0.5 - 0.14), yLocal + 0.14, t * len);
        curb.rotation.x = pitchX;
        grp.add(curb);
        if (i % 2 === 0) {
          const bolt = new THREE.Mesh(boltGeo, ironBoltMat);
          bolt.position.set(side * (width * 0.5 - 0.38), yLocal + 0.135, t * len);
          grp.add(bolt);
        }
      }
    }

    // Continuous side timber stringer beams supporting the planks
    for (const side of [-1, 1]) {
      const sPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        sPts.push(new THREE.Vector3(side * (width * 0.5 - 0.35), (yB - yA) * t + Math.sin(t * Math.PI) * sag - 0.14, t * len));
      }
      grp.add(new THREE.Mesh(track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sPts), 24, 0.18, 6, false)), darkTimberMat));
    }

    // Sturdy carved portal towers at both ends with cross-bracing & warm iron lanterns
    for (const endZ of [0, len]) {
      const endY = endZ === 0 ? 0 : yB - yA;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 6.2, 0.68)), darkTimberMat);
        post.position.set(side * (width * 0.5 + 0.45), endY + 2.4, endZ);
        post.castShadow = true;
        grp.add(post);
        const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.62, 0.6, 4)), ironFenceMat);
        cap.position.set(side * (width * 0.5 + 0.45), endY + 5.75, endZ);
        cap.rotation.y = Math.PI * 0.25;
        grp.add(cap);
        const lantern = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.62, 0.46)), warmGlowMat);
        lantern.position.set(side * (width * 0.5 + 0.45), endY + 4.3, endZ + (endZ === 0 ? -0.58 : 0.58));
        grp.add(lantern);
      }
      const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(width + 2.2, 0.52, 0.62)), darkTimberMat);
      lintel.position.set(0, endY + 4.65, endZ);
      grp.add(lintel);
      const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(width + 2.6, 0.35, 1.35)), thatchRoofMat);
      canopy.position.set(0, endY + 5.1, endZ);
      grp.add(canopy);
    }

    // Catenary hemp main cables + secondary lower safety rope + vertical suspender ropes
    for (const side of [-1, 1]) {
      const topPts: THREE.Vector3[] = [];
      const lowPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const deckY = (yB - yA) * t + Math.sin(t * Math.PI) * sag;
        // graceful higher catenary curve anchored near tower tops
        const cableSag = Math.sin(t * Math.PI) * -2.25;
        topPts.push(new THREE.Vector3(side * (width * 0.5 + 0.42), (yB - yA) * t + 3.9 + cableSag, t * len));
        lowPts.push(new THREE.Vector3(side * (width * 0.5 + 0.32), deckY + 1.15, t * len));
      }
      grp.add(new THREE.Mesh(track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 28, 0.11, 6, false)), ropeMat));
      grp.add(new THREE.Mesh(track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lowPts), 24, 0.065, 6, false)), ropeMat));

      for (let i = 2; i < 19; i += 2) {
        const t = i / 20;
        const deckY = (yB - yA) * t + Math.sin(t * Math.PI) * sag;
        const cableY = (yB - yA) * t + 3.9 + Math.sin(t * Math.PI) * -2.25;
        const hRope = Math.max(0.4, cableY - deckY);
        const hanger = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, hRope, 4)), ropeMat);
        hanger.position.set(side * (width * 0.5 + 0.36), deckY + hRope * 0.5, t * len);
        grp.add(hanger);
      }
    }

    addWalkableDeck(ax, az, bx, bz, yA, yB, width, sag, 24);
  };
  buildSuspensionBridge(-96, 42, -40, 42, 2.05, 2.0, 5.2);

  // B) Arched Oak Timber Bridge: (-98, -2) <-> (-56, -2) over calm Pool 2
  const buildPlankBridge = (ax: number, az: number, bx: number, bz: number, yA: number, yB: number, width: number) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const grp = new THREE.Group();
    grp.position.set(ax, yA, az);
    grp.rotation.y = yaw;
    root.add(grp);

    const arch = 0.72;
    buildStoneAbutment(grp, -1.0, 0, width);
    buildStoneAbutment(grp, len + 1.0, yB - yA, width);

    const steps = 28;
    const plankGeo = track(new THREE.BoxGeometry(width, 0.26, (len / steps) * 0.94));
    const archBoltGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 6));
    const archCurbGeo = track(new THREE.BoxGeometry(0.24, 0.16, (len / steps) * 0.96));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const yLocal = (yB - yA) * t + Math.sin(t * Math.PI) * arch;
      const useAlt = (i * 5 + (i % 3)) % 5 === 0;
      const plank = new THREE.Mesh(plankGeo, useAlt ? oakPlankMatWarm : oakPlankMat);
      plank.position.set(0, yLocal, t * len);
      plank.receiveShadow = true;
      plank.castShadow = true;
      grp.add(plank);
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(archCurbGeo, darkTimberMat);
        curb.position.set(side * (width * 0.5 - 0.14), yLocal + 0.14, t * len);
        grp.add(curb);
        if (i % 2 === 0) {
          const bolt = new THREE.Mesh(archBoltGeo, ironBoltMat);
          bolt.position.set(side * (width * 0.5 - 0.38), yLocal + 0.135, t * len);
          grp.add(bolt);
        }
      }
      if (i % 7 === 0) {
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 2.0, 0.38)), darkTimberMat);
          post.position.set(side * (width * 0.5 + 0.12), yLocal + 0.92, t * len);
          grp.add(post);
          if (i === 0 || i === steps) {
            const lantern = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.46, 0.36)), warmGlowMat);
            lantern.position.set(side * (width * 0.5 + 0.12), yLocal + 2.15, t * len);
            grp.add(lantern);
          }
          if (i > 0 && i < steps) {
            // Heavy timber support piling sunk solidly into deep riverbed!
            const pier = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.42, 8.8, 8)), darkTimberMat);
            pier.position.set(side * (width * 0.42), yLocal - 4.4, t * len);
            grp.add(pier);
          }
        }
      }
    }
    // Dual sturdy timber handrails + curved side stringer beams
    for (const side of [-1, 1]) {
      const railPts: THREE.Vector3[] = [];
      const midPts: THREE.Vector3[] = [];
      const beamPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const yLocal = (yB - yA) * t + Math.sin(t * Math.PI) * arch;
        railPts.push(new THREE.Vector3(side * (width * 0.5 + 0.12), yLocal + 1.65, t * len));
        midPts.push(new THREE.Vector3(side * (width * 0.5 + 0.12), yLocal + 0.92, t * len));
        beamPts.push(new THREE.Vector3(side * (width * 0.5 - 0.3), yLocal - 0.16, t * len));
      }
      grp.add(new THREE.Mesh(track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 18, 0.11, 6, false)), oakPlankMat));
      grp.add(new THREE.Mesh(track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 18, 0.065, 6, false)), darkTimberMat));
      grp.add(new THREE.Mesh(track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(beamPts), 18, 0.2, 6, false)), darkTimberMat));
    }

    addWalkableDeck(ax, az, bx, bz, yA, yB, width, arch, 22);
  };
  buildPlankBridge(-98, -2, -56, -2, 1.65, 1.65, 5.4);

  // ===========================================================================
  // 6. Ancient Gnarled Dead Trees (bare twisted trunk, forked limbs & twigs)
  // ===========================================================================
  const buildSacredGiantTree = (x: number, z: number, scale: number) => {
    const gy = groundHeightAt(x, z, 'heaven_forest');
    const g = new THREE.Group();
    g.position.set(x, gy - 1.2, z);
    g.scale.setScalar(scale);
    root.add(g);

    // Flared root buttresses gripping the earth
    for (let r = 0; r < 5; r++) {
      const ang = (r / 5) * Math.PI * 2 + x * 0.07;
      const rootMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 1.05, 5.2, 6)), deadBarkMat);
      rootMesh.position.set(Math.cos(ang) * 2.2, 1.4, Math.sin(ang) * 2.2);
      rootMesh.rotation.z = -Math.cos(ang) * 0.85;
      rootMesh.rotation.x = Math.sin(ang) * 0.85;
      g.add(rootMesh);
    }

    // Thick tapering twisted bare trunk
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 2.75, 15.5, 10)), deadBarkMat);
    trunk.position.y = 7.4;
    trunk.rotation.z = 0.05;
    trunk.castShadow = true;
    g.add(trunk);

    const upperTrunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 1.18, 7.6, 8)), deadBarkMat);
    upperTrunk.position.set(0.35, 17.6, -0.2);
    upperTrunk.rotation.set(-0.08, 0, -0.14);
    upperTrunk.castShadow = true;
    g.add(upperTrunk);

    // Primary bare spreading limbs + secondary forked branches + dead twigs
    const limbSpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
      [0.0, 12.6, 0.0, 0.25, 0.92, 9.6],
      [1.4, 13.8, 0.8, 1.95, 0.84, 8.8],
      [2.8, 15.2, -0.6, 3.35, 0.78, 8.4],
      [4.3, 16.4, 0.4, 4.95, 0.72, 7.6],
      [5.5, 18.6, -0.2, 1.25, 0.56, 6.2],
      [0.6, 19.8, 0.2, 4.15, 0.52, 5.8],
    ];
    for (let i = 0; i < limbSpecs.length; i++) {
      const [_, ly, __, yaw, tilt, len] = limbSpecs[i];
      const limbPivot = new THREE.Group();
      limbPivot.position.set(0, ly, 0);
      limbPivot.rotation.y = yaw;
      g.add(limbPivot);

      const limb = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.76, len, 7)), deadBarkMat);
      limb.position.set(Math.sin(tilt) * len * 0.46, Math.cos(tilt) * len * 0.46, 0);
      limb.rotation.z = -tilt;
      limb.castShadow = true;
      limbPivot.add(limb);

      // Secondary crooked sub-branch forking off mid-limb
      const subLen = len * 0.58;
      const sub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.28, subLen, 5)), deadBarkMat);
      const midX = Math.sin(tilt) * len * 0.58;
      const midY = Math.cos(tilt) * len * 0.58;
      sub.position.set(midX + 0.85, midY + subLen * 0.36, i % 2 === 0 ? 0.65 : -0.65);
      sub.rotation.set(i % 2 === 0 ? 0.45 : -0.45, 0, -tilt * 0.55);
      limbPivot.add(sub);

      // Fine upper dead twig
      const twig = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.14, len * 0.38, 4)), deadBarkMat);
      twig.position.set(Math.sin(tilt) * len * 0.86, Math.cos(tilt) * len * 0.86 + 0.9, 0);
      twig.rotation.z = -tilt * 0.35;
      limbPivot.add(twig);
    }

    colliders.push({ x, z, radius: 2.9 * scale });
  };
  buildSacredGiantTree(-108, 14, 1.22);
  buildSacredGiantTree(-44, -18, 1.2);

  // ===========================================================================
  // 7. Grounded Gothic Cathedral, Mausoleums & Organized Graveyard (+X East Rim)
  // ===========================================================================
  const cathX = 138;
  const cathZ = -68;
  const cathGy = groundHeightAt(cathX, cathZ, 'heaven_forest');
  const cathedral = new THREE.Group();
  cathedral.position.set(cathX, cathGy, cathZ);
  cathedral.rotation.y = -Math.PI * 0.42;
  root.add(cathedral);

  // Deep foundation plinth extending -6.5m underground so zero floating edges!
  const cathPlinth = new THREE.Mesh(track(new THREE.BoxGeometry(19.0, 8.0, 29.0)), mossStoneMat);
  cathPlinth.position.y = -2.8;
  cathedral.add(cathPlinth);

  const nave = new THREE.Mesh(track(new THREE.BoxGeometry(16, 15, 26)), graveStoneMat);
  nave.position.y = 8.4;
  nave.castShadow = true;
  nave.receiveShadow = true;
  cathedral.add(nave);

  // Side flying buttresses for dramatic authentic Gothic silhouette
  for (const side of [-1, 1]) {
    for (const bz of [-8, -2, 4]) {
      const butt = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 12.5, 1.4)), carvedTrimMat);
      butt.position.set(side * 9.0, 6.2, bz);
      cathedral.add(butt);
    }
  }

  const naveRoof = new THREE.Mesh(track(new THREE.ConeGeometry(13.2, 11.2, 4)), slateMat);
  naveRoof.position.y = 21.4;
  naveRoof.rotation.y = Math.PI * 0.25;
  naveRoof.scale.set(0.92, 1.0, 1.5);
  cathedral.add(naveRoof);

  const tower = new THREE.Mesh(track(new THREE.BoxGeometry(8.4, 28, 8.4)), graveStoneMat);
  tower.position.set(0, 14.2, 9.8);
  tower.castShadow = true;
  cathedral.add(tower);

  const spire = new THREE.Mesh(track(new THREE.ConeGeometry(5.5, 20.5, 4)), slateMat);
  spire.position.set(0, 38.0, 9.8);
  spire.rotation.y = Math.PI * 0.25;
  cathedral.add(spire);

  // Carved stone rose window rim & warm stained glass
  const roseRim = new THREE.Mesh(track(new THREE.TorusGeometry(2.65, 0.34, 8, 20)), carvedTrimMat);
  roseRim.position.set(0, 11.2, 14.08);
  cathedral.add(roseRim);
  const roseWin = new THREE.Mesh(track(new THREE.CircleGeometry(2.45, 16)), warmGlowMat);
  roseWin.position.set(0, 11.2, 14.02);
  cathedral.add(roseWin);
  for (const side of [-1, 1]) {
    for (const wz of [-7, -1, 5]) {
      const lancet = new THREE.Mesh(track(new THREE.PlaneGeometry(1.3, 4.4)), warmGlowMat);
      lancet.position.set(side * 8.08, 9.5, wz);
      lancet.rotation.y = side * Math.PI * 0.5;
      cathedral.add(lancet);
    }
  }
  addBoxColliders(cathX, cathZ, 9.2, 14.0, -Math.PI * 0.42, 4.2);

  // 3 Grounded Gothic Mausoleums with deep plinths
  const buildMausoleum = (x: number, z: number, ry: number) => {
    const gy = groundHeightAt(x, z, 'heaven_forest');
    const m = new THREE.Group();
    m.position.set(x, gy, z);
    m.rotation.y = ry;
    root.add(m);
    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(7.6, 5.2, 9.4)), mossStoneMat);
    plinth.position.y = -1.8;
    m.add(plinth);
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 5.6, 8.6)), graveStoneMat);
    body.position.y = 3.5;
    body.castShadow = true;
    m.add(body);
    const cornice = new THREE.Mesh(track(new THREE.BoxGeometry(7.5, 0.55, 9.3)), carvedTrimMat);
    cornice.position.y = 6.4;
    m.add(cornice);
    const roof = new THREE.Mesh(track(new THREE.ConeGeometry(5.9, 3.8, 4)), slateMat);
    roof.position.y = 8.4;
    roof.rotation.y = Math.PI * 0.25;
    roof.scale.set(0.88, 1.0, 1.15);
    m.add(roof);
    const door = new THREE.Mesh(track(new THREE.PlaneGeometry(2.0, 3.4)), ironFenceMat);
    door.position.set(0, 2.3, 4.35);
    m.add(door);
    addBoxColliders(x, z, 3.9, 4.8, ry, 2.8);
  };
  buildMausoleum(158, -28, -1.05);
  buildMausoleum(120, -56, -0.25);

  // Organized wrought-iron perimeter fence wrapping the cemetery plateau
  const addFenceRun = (ax: number, az: number, bx: number, bz: number, posts: number) => {
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const x = THREE.MathUtils.lerp(ax, bx, t);
      const z = THREE.MathUtils.lerp(az, bz, t);
      const y = groundHeightAt(x, z, 'heaven_forest');
      const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(1.05, 4.8, 1.05)), carvedTrimMat);
      pillar.position.set(x, y + 1.1, z);
      root.add(pillar);
      colliders.push({ x, z, radius: 0.78 });
      if (i < posts) {
        const nx = THREE.MathUtils.lerp(ax, bx, (i + 1) / posts);
        const nz = THREE.MathUtils.lerp(az, bz, (i + 1) / posts);
        const ny = groundHeightAt(nx, nz, 'heaven_forest');
        const segLen = Math.hypot(nx - x, nz - z);
        const yaw = Math.atan2(nx - x, nz - z);
        const mx = (x + nx) * 0.5;
        const mz = (z + nz) * 0.5;
        const my = (y + ny) * 0.5;
        const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.18, segLen)), ironFenceMat);
        topBar.position.set(mx, my + 2.4, mz);
        topBar.rotation.y = yaw;
        root.add(topBar);
        const lowBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.16, segLen)), ironFenceMat);
        lowBar.position.set(mx, my + 0.85, mz);
        lowBar.rotation.y = yaw;
        root.add(lowBar);
        // Solid mid-segment colliders along the iron fence run so players can never walk through the bars
        const spanSteps = Math.max(2, Math.ceil(segLen / 1.8));
        for (let s = 1; s < spanSteps; s++) {
          const st = s / spanSteps;
          colliders.push({
            x: THREE.MathUtils.lerp(x, nx, st),
            z: THREE.MathUtils.lerp(z, nz, st),
            radius: 0.74,
          });
        }
      }
    }
  };
  addFenceRun(108, -28, 114, -74, 5);
  addFenceRun(114, -74, 160, -72, 5);
  addFenceRun(160, -72, 166, -22, 5);
  addFenceRun(166, -22, 122, -16, 5);

  // Grand Stone Entrance Staircase aligned cleanly with straightened HF_EAST_GRAVE_ROAD (102,-16 -> 132,-36)
  // with walkable platform collision on EVERY step so players walk solidly on top (never clipping through)!
  const gStairYaw = Math.atan2(30, -20);
  const gStairCos = Math.cos(gStairYaw);
  const gStairSin = Math.sin(gStairYaw);
  for (let i = 0; i < 12; i++) {
    const t = THREE.MathUtils.lerp(0.18, 0.96, (i + 0.5) / 12);
    const sx = THREE.MathUtils.lerp(102, 132, t);
    const sz = THREE.MathUtils.lerp(-16, -36, t);
    const sy = groundHeightAt(sx, sz, 'heaven_forest');
    const step = new THREE.Mesh(track(new THREE.BoxGeometry(8.8, 1.4, 2.6)), carvedTrimMat);
    step.position.set(sx, sy - 0.62, sz);
    step.rotation.y = gStairYaw;
    step.receiveShadow = true;
    root.add(step);
    platforms.push({
      kind: 'box',
      x: sx,
      z: sz,
      halfW: 4.5,
      halfD: 1.45,
      cosYaw: gStairCos,
      sinYaw: gStairSin,
      topY: sy + 0.08,
    });
  }

  // Organized grid-aligned upright weathered gravestones inside the cemetery
  const graveGeo = track(new THREE.BoxGeometry(1.1, 2.15, 0.34));
  const graveInst = new THREE.InstancedMesh(graveGeo, graveStoneMat, 48);
  let gIdx = 0;
  for (let row = 0; row < 10 && gIdx < 48; row++) {
    for (let col = 0; col < 10 && gIdx < 48; col++) {
      if ((row + col) % 2 === 1) continue;
      const gx = 122 + col * 4.4 + (rand() - 0.5) * 1.2;
      const gz = -66 + row * 4.8 + (rand() - 0.5) * 1.2;
      if (Math.hypot(gx - 155, gz + 52) < 14.5) continue;
      if (Math.hypot(gx - 138, gz + 68) < 18.0) continue;
      if (Math.hypot(gx - 158, gz + 28) < 8.5 || Math.hypot(gx - 120, gz + 56) < 8.5) continue;
      if (nearRoad(gx, gz, 8.2)) continue;
      const gy = groundHeightAt(gx, gz, 'heaven_forest');
      const sc = 0.78 + rand() * 0.42;
      bDummy.position.set(gx, gy + sc * 0.85, gz);
      bDummy.rotation.set((rand() - 0.5) * 0.12, -Math.PI * 0.42 + (rand() - 0.5) * 0.18, (rand() - 0.5) * 0.1);
      bDummy.scale.set(sc, sc, sc);
      bDummy.updateMatrix();
      graveInst.setMatrixAt(gIdx++, bDummy.matrix);
    }
  }
  graveInst.count = gIdx;
  graveInst.instanceMatrix.needsUpdate = true;
  root.add(graveInst);

  // Perimeter Dead Trees framing the Gothic Graveyard Ridge
  const buildDeadTree = (x: number, z: number, s: number) => {
    const gy = groundHeightAt(x, z, 'heaven_forest');
    const g = new THREE.Group();
    g.position.set(x, gy - 0.6, z);
    g.scale.setScalar(s);
    root.add(g);
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.85, 8.8, 6)), deadBarkMat);
    trunk.position.y = 4.2;
    g.add(trunk);
    for (let b = 0; b < 4; b++) {
      const ang = (b / 4) * Math.PI * 2 + x * 0.1;
      const limb = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.32, 4.8, 5)), deadBarkMat);
      limb.position.set(Math.cos(ang) * 1.2, 6.0 + b * 0.65, Math.sin(ang) * 1.2);
      limb.rotation.z = -Math.cos(ang) * 0.82;
      limb.rotation.x = Math.sin(ang) * 0.82;
      g.add(limb);
    }
  };
  for (const [dx, dz, sc] of [
    [104, -36, 1.15], [108, -58, 1.22], [116, -78, 1.3], [140, -82, 1.25],
    [164, -76, 1.32], [168, -46, 1.25], [166, -20, 1.18], [150, -14, 1.15],
    [126, -12, 1.12],
  ] as ReadonlyArray<[number, number, number]>) {
    buildDeadTree(dx, dz, sc);
  }

  // Subtle cool valley mist strictly inside chasm & graveyard floor
  const mistMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: timeUniform,
        uMistColor: { value: new THREE.Color('#c8dce6') },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform vec3 uMistColor;
        varying vec2 vUv;
        void main() {
          float radial = smoothstep(0.5, 0.14, length(vUv - vec2(0.5)));
          float wisp = sin(vUv.x * 7.0 + uTime * 0.22) * cos(vUv.y * 5.0 - uTime * 0.16) * 0.5 + 0.5;
          gl_FragColor = vec4(uMistColor, radial * (0.10 + 0.16 * wisp));
        }
      `,
    }),
  );
  for (const [mx, my, mz, mw, md] of [
    [48, 2.2, -38, 60, 68],
    [146, 6.6, -46, 68, 64],
    [138, 6.8, -68, 56, 54],
    [-92, 3.2, -72, 36, 36],
    [-76, -0.2, -18, 36, 34],
  ]) {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(mw, md)), mistMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(mx, my, mz);
    root.add(m);
  }

  mergeStaticGroupByMaterial(root);

  return {
    update: (sceneryClock: number, freezeScenery: boolean, playerPos?: THREE.Vector3) => {
      if (!freezeScenery) {
        timeUniform.value = sceneryClock;
      }
      if (playerPos) {
        const w = getHeavenForestWaterInfo(playerPos.x, playerPos.z);
        const onBridge = isOnHeavenForestBridge(playerPos.x, playerPos.z);
        const onDryOrBridge = !w.inWater || onBridge || playerPos.y > w.surfaceY + 0.45;
        if (!onDryOrBridge) {
          playerRipplePosUniform.value.set(playerPos.x, playerPos.z, 1.0, w.surfaceY);
          const movedDist = Math.hypot(playerPos.x - lastPlayerXZ.x, playerPos.z - lastPlayerXZ.z);
          if (movedDist > 0.45 || sceneryClock - lastRippleSpawnTime > 0.48) {
            rippleUniforms[rippleCursor].value.set(
              playerPos.x,
              playerPos.z,
              timeUniform.value,
              movedDist > 0.12 ? 1.35 : 0.85,
            );
            rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
            lastRippleSpawnTime = sceneryClock;
            lastPlayerXZ.x = playerPos.x;
            lastPlayerXZ.z = playerPos.z;
          }
        } else {
          playerRipplePosUniform.value.z = Math.max(0, playerRipplePosUniform.value.z - 0.12);
        }
      }
    },
  };
}
