import * as THREE from 'three';
import { mergeStaticGroupByMaterial } from '../performanceOptimizer';
import type { WorldMapData } from '../mapData';
import {
  getIceValleyGroundHeight,
  ICE_VALLEY_ABYSS_WATER_Y,
  ICE_VALLEY_BRIDGES,
  ICE_VALLEY_CHASM_FLOOR_Y,
  ICE_VALLEY_PLATEAUS,
  ICE_VALLEY_TRAIL_POLYLINES_3D,
  type IceValleyBridgeSpec,
} from '../terrain';
import type { ProceduralTexturePack } from '../textures';
import { createIceGroundTileTexture } from '../textures/unifiedGroundTexture';
import { createIceRuinTextureSet } from '../textures/iceRuinTexture';
import {
  seededRand,
  type TrackDisposableFn,
  type WalkablePlatform,
  type WorldCollider,
} from './types';

export interface IceValleyController {
  update: (dt: number, sceneryClock: number, freezeScenery: boolean) => void;
}

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, pz - az);
  const t = THREE.MathUtils.clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function minDistToIceTrails(x: number, z: number): number {
  let minD = Infinity;
  for (let p = 0; p < ICE_VALLEY_TRAIL_POLYLINES_3D.length; p++) {
    const line = ICE_VALLEY_TRAIL_POLYLINES_3D[p];
    for (let i = 0; i < line.length - 1; i++) {
      const d = distToSegment2D(x, z, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

function isInsideAnyPlateau(x: number, z: number, pad = 0): boolean {
  for (let i = 0; i < ICE_VALLEY_PLATEAUS.length; i++) {
    const p = ICE_VALLEY_PLATEAUS[i];
    const nx = (x - p.x) / (p.rx + pad);
    const nz = (z - p.z) / (p.rz + pad);
    if (nx * nx + nz * nz <= 1.0) return true;
  }
  return false;
}

function isInsideAnyBridge(x: number, z: number, padW = 0, padL = 0): boolean {
  for (let i = 0; i < ICE_VALLEY_BRIDGES.length; i++) {
    const b = ICE_VALLEY_BRIDGES[i];
    const dx = x - b.cx;
    const dz = z - b.cz;
    const cos = Math.cos(b.rotY);
    const sin = Math.sin(b.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= b.length * 0.5 + padL && Math.abs(lz) <= b.width * 0.5 + padW) {
      return true;
    }
  }
  return false;
}

function addBoxPlatform(
  platforms: WalkablePlatform[],
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  topY: number,
  yaw = 0,
  slopeZ?: { zStart: number; zEnd: number; yStart: number; yEnd: number },
  slopeX?: { xStart: number; xEnd: number; yStart: number; yEnd: number },
): void {
  platforms.push({
    kind: 'box',
    x,
    z,
    halfW,
    halfD,
    topY,
    cosYaw: Math.cos(yaw),
    sinYaw: Math.sin(yaw),
    slopeZ,
    slopeX,
  });
}

function localToWorld(cx: number, cz: number, rotY: number, lx: number, lz: number): { x: number; z: number } {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    x: cx + lx * cos + lz * sin,
    z: cz - lx * sin + lz * cos,
  };
}

function addBridgeDeckPlatforms(
  platforms: WalkablePlatform[],
  b: IceValleyBridgeSpec,
  sampleY: (b: IceValleyBridgeSpec, t01: number) => number,
  halfW: number,
): void {
  const walkSegs = 10;
  const isEastWest = Math.abs(Math.cos(b.rotY)) >= Math.abs(Math.sin(b.rotY));
  for (let i = 0; i < walkSegs; i++) {
    const t0 = i / walkSegs;
    const t1 = (i + 1) / walkSegs;
    const lx0 = (t0 - 0.5) * (b.length + 2.8);
    const lx1 = (t1 - 0.5) * (b.length + 2.8);
    const lxm = (lx0 + lx1) * 0.5;
    const p0 = localToWorld(b.cx, b.cz, b.rotY, lx0, 0);
    const p1 = localToWorld(b.cx, b.cz, b.rotY, lx1, 0);
    const pm = localToWorld(b.cx, b.cz, b.rotY, lxm, 0);
    const y0 = sampleY(b, t0) + 0.18;
    const y1 = sampleY(b, t1) + 0.18;
    if (isEastWest) {
      addBoxPlatform(platforms, pm.x, pm.z, (lx1 - lx0) * 0.58, halfW * 0.96, Math.max(y0, y1), b.rotY, undefined, {
        xStart: p0.x,
        xEnd: p1.x,
        yStart: y0,
        yEnd: y1,
      });
    } else {
      addBoxPlatform(platforms, pm.x, pm.z, (lx1 - lx0) * 0.58, halfW * 0.96, Math.max(y0, y1), b.rotY, {
        zStart: p0.z,
        zEnd: p1.z,
        yStart: y0,
        yEnd: y1,
      });
    }
  }
}

export function buildIceValley(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  mapData: WorldMapData,
  colliders: WorldCollider[],
  platforms: WalkablePlatform[],
  track: TrackDisposableFn,
): IceValleyController {
  if (mapData.biome !== 'ice_valley') {
    return { update: () => {} };
  }

  const root = new THREE.Group();
  root.name = 'IceValleyWorld_500x500_v5';
  scene.add(root);

  const rand = seededRand(20261226);

  // =========================================================================
  // Shared PBR Materials (6101.png ice/snow + 6097.jpg sliced stone ruins)
  // =========================================================================
  const frozenIceTex = createIceGroundTileTexture(3.2, 3.2, 8, track, 'ice_frozen');
  const abyssIceTex = createIceGroundTileTexture(11.0, 11.0, 8, track, 'ice_frozen');
  const snowTex = createIceGroundTileTexture(2.4, 2.4, 8, track, 'ice_snow');
  const mtnRockTex = createIceGroundTileTexture(1.0, 1.0, 8, track, 'ice_rocky');
  const mtnSnowTex = createIceGroundTileTexture(1.0, 1.0, 8, track, 'ice_snow');

  const cobbleTex = createIceRuinTextureSet('cobble', 1.6, 1.2, track);
  const ashlarTex = createIceRuinTextureSet('ashlar', 1.4, 1.4, track);
  const graniteTex = createIceRuinTextureSet('granite', 1.3, 1.3, track);
  const pebbleTex = createIceRuinTextureSet('pebble', 1.8, 1.8, track);

  const frostStoneMat = track(
    new THREE.MeshStandardMaterial({
      map: ashlarTex.color,
      bumpMap: ashlarTex.bump,
      bumpScale: 0.42,
      color: 0xdce7f2,
      roughness: 0.86,
      metalness: 0.05,
    }),
  );

  const darkFrostStoneMat = track(
    new THREE.MeshStandardMaterial({
      map: cobbleTex.color,
      bumpMap: cobbleTex.bump,
      bumpScale: 0.46,
      color: 0x9ab0c4,
      roughness: 0.9,
      metalness: 0.06,
    }),
  );

  const keystoneMat = track(
    new THREE.MeshStandardMaterial({
      map: graniteTex.color,
      bumpMap: graniteTex.bump,
      bumpScale: 0.48,
      color: 0xb5c9dc,
      roughness: 0.82,
      metalness: 0.08,
    }),
  );

  const pebbleStoneMat = track(
    new THREE.MeshStandardMaterial({
      map: pebbleTex.color,
      bumpMap: pebbleTex.bump,
      bumpScale: 0.36,
      color: 0xb8cade,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );

  const snowCapMat = track(
    new THREE.MeshStandardMaterial({
      map: snowTex,
      color: 0xf4f9ff,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const cliffRockMat = track(
    new THREE.MeshStandardMaterial({
      map: graniteTex.color,
      bumpMap: graniteTex.bump,
      bumpScale: 0.45,
      color: 0x70849c,
      roughness: 0.94,
      metalness: 0.04,
    }),
  );

  const woodBridgeMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.barkColor,
      bumpMap: textures.barkBump,
      bumpScale: 0.24,
      color: 0x8d6338,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const woodDarkMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.barkColor,
      bumpMap: textures.barkBump,
      bumpScale: 0.26,
      color: 0x5a3b20,
      roughness: 0.9,
      metalness: 0.04,
    }),
  );

  const iceLakeMat = track(
    new THREE.MeshStandardMaterial({
      map: frozenIceTex,
      color: 0xe2f7ff,
      emissive: new THREE.Color(0x0c4a6e),
      emissiveIntensity: 0.22,
      roughness: 0.16,
      metalness: 0.28,
    }),
  );

  const abyssWaterMat = track(
    new THREE.MeshStandardMaterial({
      map: abyssIceTex,
      color: 0x2674ad,
      emissive: new THREE.Color(0x083b66),
      emissiveIntensity: 0.42,
      roughness: 0.2,
      metalness: 0.34,
      transparent: true,
      opacity: 0.92,
    }),
  );

  const icicleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2ecff,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.36,
      roughness: 0.16,
      metalness: 0.16,
      transparent: true,
      opacity: 0.85,
    }),
  );

  const warpCyanMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const ironMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x263242,
      roughness: 0.48,
      metalness: 0.82,
    }),
  );

  const coalCoreMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 1.55,
      roughness: 0.55,
      metalness: 0.15,
    }),
  );

  // Soft radial volumetric puff texture for ice-fire flames, wisp cores, and waterfall mist
  const createSoftRadialTexture = (
    stops: ReadonlyArray<[number, string]>,
  ): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
      for (const [stop, color] of stops) {
        g.addColorStop(stop, color);
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return track(tex);
  };

  const iceFireTex = createSoftRadialTexture([
    [0.0, 'rgba(255, 255, 255, 1.0)'],
    [0.2, 'rgba(210, 246, 255, 0.92)'],
    [0.48, 'rgba(72, 198, 255, 0.55)'],
    [0.78, 'rgba(20, 118, 224, 0.18)'],
    [1.0, 'rgba(8, 52, 120, 0.0)'],
  ]);

  const iceVaporTex = createSoftRadialTexture([
    [0.0, 'rgba(225, 246, 255, 0.65)'],
    [0.45, 'rgba(165, 218, 250, 0.34)'],
    [0.8, 'rgba(110, 178, 232, 0.10)'],
    [1.0, 'rgba(90, 150, 210, 0.0)'],
  ]);

  // Feathered vertical cascading waterfall texture (no hard-edged flat planes!)
  const wfCanvas = document.createElement('canvas');
  wfCanvas.width = 128;
  wfCanvas.height = 256;
  const wfCtx = wfCanvas.getContext('2d');
  if (wfCtx) {
    const grad = wfCtx.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0.0, 'rgba(180,232,255,0.0)');
    grad.addColorStop(0.18, 'rgba(170,228,255,0.45)');
    grad.addColorStop(0.5, 'rgba(232,248,255,0.82)');
    grad.addColorStop(0.82, 'rgba(170,228,255,0.45)');
    grad.addColorStop(1.0, 'rgba(180,232,255,0.0)');
    wfCtx.fillStyle = grad;
    wfCtx.fillRect(0, 0, 128, 256);

    for (let i = 0; i < 42; i++) {
      const sx = 12 + (i * 2.55) % 104;
      const sy = (i * 47) % 256;
      const sh = 45 + (i * 19) % 85;
      wfCtx.fillStyle = `rgba(255,255,255,${0.12 + (i % 4) * 0.08})`;
      wfCtx.fillRect(sx, sy, 2 + (i % 3), sh);
      wfCtx.fillRect(sx, sy - 256, 2 + (i % 3), sh);
    }
  }
  const waterfallTex = track(new THREE.CanvasTexture(wfCanvas));
  waterfallTex.wrapS = THREE.ClampToEdgeWrapping;
  waterfallTex.wrapT = THREE.RepeatWrapping;
  waterfallTex.repeat.set(1, 2.2);

  const waterfallMat = track(
    new THREE.MeshBasicMaterial({
      map: waterfallTex,
      color: 0xbce8ff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  // Reusable organic vertex-displaced geometries (zero boxy snow slabs & zero blocky rubble!)
  const makeOrganicGeo = (
    base: THREE.BufferGeometry,
    amp: number,
    seedOff: number,
    flattenBottom = false,
  ): THREE.BufferGeometry => {
    const pos = base.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n =
        Math.sin(vx * 3.1 + seedOff) * Math.cos(vz * 2.9 - seedOff * 0.6) * 0.55 +
        Math.sin(vy * 4.7 + vx * 2.3 + seedOff * 1.4) * 0.45;
      const factor = 1.0 + n * amp;
      let ny = vy * factor;
      if (flattenBottom && ny < -0.15) ny = -0.15 + (ny + 0.15) * 0.25;
      pos.setXYZ(i, vx * factor, ny, vz * factor);
    }
    base.computeVertexNormals();
    return track(base);
  };

  const snowMoundGeoA = makeOrganicGeo(new THREE.SphereGeometry(1.0, 12, 8), 0.18, 1.3, true);
  const snowMoundGeoB = makeOrganicGeo(new THREE.SphereGeometry(1.0, 12, 8), 0.22, 4.7, true);
  const rockChunkGeoA = makeOrganicGeo(new THREE.DodecahedronGeometry(1.0, 1), 0.24, 2.1, false);
  const rockChunkGeoB = makeOrganicGeo(new THREE.IcosahedronGeometry(1.0, 1), 0.22, 6.4, false);
  const rockChunkGeoC = makeOrganicGeo(new THREE.DodecahedronGeometry(1.0, 1), 0.26, 9.8, false);
  const rockChunkGeos = [rockChunkGeoA, rockChunkGeoB, rockChunkGeoC];

  const addSnowMound = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rotY = 0,
  ) => {
    const m = new THREE.Mesh(rand() > 0.5 ? snowMoundGeoA : snowMoundGeoB, snowCapMat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y + sy * 0.12, z);
    m.rotation.y = rotY;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  interface VolumetricFireParticle {
    sprite: THREE.Sprite;
    originY: number;
    phase: number;
    speed: number;
    driftX: number;
    driftZ: number;
    baseScale: number;
    riseH: number;
    isVapor: boolean;
  }
  const fireParticles: VolumetricFireParticle[] = [];
  const wispPulses: Array<{
    core: THREE.Sprite;
    halo: THREE.Sprite;
    phase: number;
    baseCore: number;
    baseHalo: number;
  }> = [];
  const waterfallMistParticles: Array<{
    sprite: THREE.Sprite;
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
    baseScale: number;
  }> = [];

  const spawnIceFirePlume = (
    parent: THREE.Object3D,
    originY: number,
    scale = 1.0,
    flameCount = 12,
    vaporCount = 6,
  ) => {
    // Soft glowing ambient core sitting on the cauldron coal bed
    const coreMat = track(
      new THREE.SpriteMaterial({
        map: iceFireTex,
        color: 0xbceeff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const core = new THREE.Sprite(coreMat);
    core.position.set(0, originY + 0.35 * scale, 0);
    core.scale.set(2.1 * scale, 1.9 * scale, 1);
    parent.add(core);

    const haloMat = track(
      new THREE.SpriteMaterial({
        map: iceFireTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(0, originY + 0.9 * scale, 0);
    halo.scale.set(4.1 * scale, 3.8 * scale, 1);
    parent.add(halo);
    wispPulses.push({ core, halo, phase: rand() * Math.PI * 2, baseCore: 2.0 * scale, baseHalo: 4.0 * scale });

    // Rising volumetric ice-fire tongues
    for (let i = 0; i < flameCount; i++) {
      const fMat = track(
        new THREE.SpriteMaterial({
          map: iceFireTex,
          color: i % 3 === 0 ? 0xe6faff : i % 3 === 1 ? 0x67d8ff : 0x2596f3,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const sp = new THREE.Sprite(fMat);
      sp.position.set(0, originY, 0);
      parent.add(sp);
      fireParticles.push({
        sprite: sp,
        originY,
        phase: (i / flameCount) + rand() * 0.12,
        speed: 0.85 + rand() * 0.55,
        driftX: (rand() - 0.5) * 0.55 * scale,
        driftZ: (rand() - 0.5) * 0.55 * scale,
        baseScale: (0.85 + rand() * 0.55) * scale,
        riseH: (2.25 + rand() * 0.9) * scale,
        isVapor: false,
      });
    }

    // Drifting cold frost vapor curling above the ice-fire
    for (let i = 0; i < vaporCount; i++) {
      const vMat = track(
        new THREE.SpriteMaterial({
          map: iceVaporTex,
          color: 0xdff4ff,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        }),
      );
      const sp = new THREE.Sprite(vMat);
      sp.position.set(0, originY + 1.0 * scale, 0);
      parent.add(sp);
      fireParticles.push({
        sprite: sp,
        originY: originY + 0.95 * scale,
        phase: (i / vaporCount) + rand() * 0.2,
        speed: 0.36 + rand() * 0.24,
        driftX: (rand() - 0.5) * 1.4 * scale,
        driftZ: (rand() - 0.5) * 1.4 * scale,
        baseScale: (1.6 + rand() * 0.9) * scale,
        riseH: (4.4 + rand() * 1.6) * scale,
        isVapor: true,
      });
    }
  };

  // Detailed multi-part forged-iron cauldron brazier + animated volumetric ice-fire (ZERO cones!)
  const addBrazier = (x: number, z: number, explicitY?: number, isLarge = false) => {
    const y = explicitY ?? getIceValleyGroundHeight(x, z);
    const sc = isLarge ? 1.12 : 1.0;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    root.add(g);

    // Carved octagonal stone plinth grounded cleanly into snow
    const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95 * sc, 1.16 * sc, 0.46 * sc, 8)), darkFrostStoneMat);
    plinth.position.y = 0.2 * sc;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    g.add(plinth);

    const upperPlinth = new THREE.Mesh(track(new THREE.CylinderGeometry(0.76 * sc, 0.92 * sc, 0.3 * sc, 8)), frostStoneMat);
    upperPlinth.position.y = 0.52 * sc;
    g.add(upperPlinth);

    // Central forged shaft + 4 curved buttress legs
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24 * sc, 0.34 * sc, 1.15 * sc, 8)), ironMat);
    shaft.position.y = 1.12 * sc;
    shaft.castShadow = true;
    g.add(shaft);

    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.14 * sc, 1.18 * sc, 0.16 * sc)), ironMat);
      leg.position.set(Math.cos(a) * 0.46 * sc, 1.06 * sc, Math.sin(a) * 0.46 * sc);
      leg.rotation.y = -a;
      leg.rotation.z = 0.28;
      g.add(leg);
    }

    // Flared iron cauldron bowl (Lathe profile — authentic blacksmith silhouette)
    const bowlProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.42 * sc, 0.02 * sc),
      new THREE.Vector2(0.74 * sc, 0.18 * sc),
      new THREE.Vector2(0.92 * sc, 0.46 * sc),
      new THREE.Vector2(0.98 * sc, 0.62 * sc),
      new THREE.Vector2(0.84 * sc, 0.62 * sc),
      new THREE.Vector2(0.72 * sc, 0.34 * sc),
      new THREE.Vector2(0.0, 0.24 * sc),
    ];
    const bowlGeo = track(new THREE.LatheGeometry(bowlProfile, 14));
    const bowl = new THREE.Mesh(bowlGeo, ironMat);
    bowl.position.y = 1.54 * sc;
    bowl.castShadow = true;
    g.add(bowl);

    // Glowing ice-coal ember bed inside the bowl (irregular rocks, zero cones!)
    for (let c = 0; c < 6; c++) {
      const ca = (c / 6) * Math.PI * 2 + rand() * 0.4;
      const cr = c === 0 ? 0.0 : (0.28 + rand() * 0.22) * sc;
      const coal = new THREE.Mesh(rockChunkGeos[c % 3], coalCoreMat);
      const cs = (0.2 + rand() * 0.14) * sc;
      coal.scale.set(cs * 1.15, cs * 0.72, cs);
      coal.position.set(Math.cos(ca) * cr, 1.98 * sc, Math.sin(ca) * cr);
      g.add(coal);
    }

    // Snow tuft resting on plinth edge
    addSnowMound(g, 0.55 * sc, 0.32 * sc, 0.45 * sc, 0.48 * sc, 0.16 * sc, 0.42 * sc);

    // Soft volumetric ice-fire flames + curling frost vapor
    spawnIceFirePlume(g, 2.02 * sc, sc, 11, 5);

    // Solid collider so players cannot walk straight through the brazier
    colliders.push({ x, z, radius: 1.08 * sc, minY: y - 1, maxY: y + 4 });
  };

  // Wrought-iron cage lantern enclosing a soft pulsing ice-fire wisp (ZERO octahedrons, ZERO sharp cones!)
  const addBridgeLanternPost = (parent: THREE.Group, lx: number, ly: number, lz: number, isStone: boolean) => {
    const p = new THREE.Group();
    p.position.set(lx, ly, lz);
    parent.add(p);

    const postBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.36, 0.58)), isStone ? darkFrostStoneMat : woodDarkMat);
    postBase.position.y = 0.18;
    p.add(postBase);

    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 2.65, 0.38)), isStone ? frostStoneMat : woodDarkMat);
    post.position.y = 1.62;
    p.add(post);

    const tray = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.28, 0.12, 8)), ironMat);
    tray.position.y = 2.98;
    p.add(tray);

    // 4 slim iron cage bars around the glowing ice-fire wisp
    for (let r = 0; r < 4; r++) {
      const ra = (r / 4) * Math.PI * 2 + Math.PI * 0.25;
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 5)), ironMat);
      bar.position.set(Math.cos(ra) * 0.26, 3.38, Math.sin(ra) * 0.26);
      p.add(bar);
    }

    // Rounded domed iron cap (no sharp pyramid cone)
    const dome = new THREE.Mesh(track(new THREE.SphereGeometry(0.38, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)), ironMat);
    dome.position.y = 3.72;
    p.add(dome);
    const finial = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 8, 6)), ironMat);
    finial.position.y = 4.12;
    p.add(finial);

    const coreMat = track(
      new THREE.SpriteMaterial({
        map: iceFireTex,
        color: 0xe6faff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const core = new THREE.Sprite(coreMat);
    core.position.y = 3.38;
    core.scale.set(0.95, 0.95, 1);
    p.add(core);

    const haloMat = track(
      new THREE.SpriteMaterial({
        map: iceFireTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const halo = new THREE.Sprite(haloMat);
    halo.position.y = 3.38;
    halo.scale.set(2.1, 2.1, 1);
    p.add(halo);
    wispPulses.push({ core, halo, phase: rand() * Math.PI * 2, baseCore: 0.95, baseHalo: 2.1 });
  };

  const addBridgeRailColliders = (b: IceValleyBridgeSpec, halfSpan: number) => {
    const steps = Math.max(6, Math.ceil(b.length / 4.2));
    const minY = Math.min(b.startY, b.endY) - 4.0;
    const maxY = Math.max(b.startY, b.endY) + b.archRise + 8.0;
    for (const side of [-1, 1]) {
      const lz = side * (b.width * 0.5 + 0.12);
      for (let i = 0; i <= steps; i++) {
        const lx = THREE.MathUtils.lerp(-halfSpan, halfSpan, i / steps);
        const wp = localToWorld(b.cx, b.cz, b.rotY, lx, lz);
        colliders.push({
          x: wp.x,
          z: wp.z,
          radius: 0.72,
          minY,
          maxY,
        });
      }
    }
  };

  const sampleBridgeY = (b: IceValleyBridgeSpec, t01: number): number => {
    const bankY = THREE.MathUtils.lerp(b.startY, b.endY, t01);
    const arch = 4 * t01 * (1 - t01) * b.archRise;
    return bankY + arch;
  };

  // =========================================================================
  // 0. GLOBAL DEEP GLACIAL ABYSS LAKE (520×520 at y = -18.5)
  // Makes every single unwalkable area unmistakably read as a deep icy chasm!
  // =========================================================================
  const abyssPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(540, 540)),
    abyssWaterMat,
  );
  abyssPlane.rotation.x = -Math.PI / 2;
  abyssPlane.position.set(0, ICE_VALLEY_ABYSS_WATER_Y, 0);
  abyssPlane.receiveShadow = true;
  root.add(abyssPlane);

  // Subtle glowing mist sheets deep inside the chasm directly under bridges & Central Plaza
  const chasmMistMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const mistCoords: ReadonlyArray<[number, number, number, number]> = [
    [-64, 18, 44, 34],
    [-98, 46, 36, 28],
    [114, 30, 48, 34],
    [66, 0, 32, 30],
    [0, 102, 74, 24],
  ];
  for (const [mx, mz, rx, rz] of mistCoords) {
    const m = new THREE.Mesh(track(new THREE.CircleGeometry(1.0, 20)), chasmMistMat);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(rx, rz, 1);
    m.position.set(mx, ICE_VALLEY_ABYSS_WATER_Y + 2.4, mz);
    root.add(m);
  }

  // =========================================================================
  // 1. SOUTH SPAWN COURTYARD (0, 158, y = 2.0) + Grand Ruined Stone Arch (0, 182.5)
  // =========================================================================
  const spawnY = 2.0;
  addBrazier(-15.5, 169, spawnY, true);
  addBrazier(15.5, 169, spawnY, true);

  // Grand Weathered Stone Entrance Archway framing Exit Portal (0, 180) using 6097.jpg masonry
  const archGroup = new THREE.Group();
  archGroup.position.set(0, spawnY, 182.5);
  root.add(archGroup);
  for (const sx of [-6.4, 6.4]) {
    // Stepped stone foundation plinth
    const plinthLow = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 1.35, 4.5)), darkFrostStoneMat);
    plinthLow.position.set(sx, 0.65, 0);
    plinthLow.castShadow = true;
    plinthLow.receiveShadow = true;
    archGroup.add(plinthLow);

    const plinthMid = new THREE.Mesh(track(new THREE.BoxGeometry(3.85, 0.9, 3.95)), keystoneMat);
    plinthMid.position.set(sx, 1.72, 0);
    archGroup.add(plinthMid);

    // Main dressed ashlar pier
    const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(3.15, 8.8, 3.25)), frostStoneMat);
    pillar.position.set(sx, 6.5, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    archGroup.add(pillar);

    // Front/back vertical relief pilasters
    for (const fz of [-1.62, 1.62]) {
      const pilaster = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 8.2, 0.36)), keystoneMat);
      pilaster.position.set(sx, 6.3, fz);
      archGroup.add(pilaster);
    }

    // Capital molding band
    const capBand = new THREE.Mesh(track(new THREE.BoxGeometry(3.95, 0.85, 4.1)), darkFrostStoneMat);
    capBand.position.set(sx, 11.1, 0);
    archGroup.add(capBand);

    // Ruined irregular stone crest blocks + organic snow drifts
    const crestH = sx < 0 ? 1.55 : 0.95;
    const crest = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, crestH, 2.8)), keystoneMat);
    crest.position.set(sx + (sx < 0 ? -0.35 : 0.45), 11.55 + crestH * 0.5, 0);
    crest.rotation.z = sx < 0 ? 0.04 : -0.05;
    archGroup.add(crest);

    addSnowMound(archGroup, sx, 11.55 + (sx < 0 ? 0.35 : 0.05), 0, 2.15, 0.55, 2.15);
    addSnowMound(archGroup, sx * 0.72, 0.0, 2.15, 1.35, 0.48, 0.95);

    colliders.push({ x: sx, z: 182.5, radius: 2.3, minY: spawnY - 1, maxY: spawnY + 14 });
  }

  // Stepped arch voussoir lintel & carved cornice
  const lintelBase = new THREE.Mesh(track(new THREE.BoxGeometry(16.6, 1.9, 3.35)), frostStoneMat);
  lintelBase.position.set(0, 10.65, 0);
  lintelBase.castShadow = true;
  lintelBase.receiveShadow = true;
  archGroup.add(lintelBase);

  const cornice = new THREE.Mesh(track(new THREE.BoxGeometry(17.8, 0.72, 3.95)), darkFrostStoneMat);
  cornice.position.set(0, 11.9, 0);
  archGroup.add(cornice);

  // Subtle weathered keystone arch blocks curving beneath the lintel
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    const archBlock = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 1.15 - (1 - t * t) * 0.35, 3.55)), i === 0 ? keystoneMat : darkFrostStoneMat);
    archBlock.position.set(i * 1.48, 9.5 + (1 - t * t) * 0.42, 0);
    archBlock.rotation.z = -t * 0.24;
    archGroup.add(archBlock);
  }

  // Broken parapet stones + sculpted natural snow mounds along top of lintel
  for (const [bx, bh, bw] of [[-4.2, 0.95, 2.1], [-1.3, 1.25, 2.4], [2.4, 0.72, 1.9], [4.5, 1.05, 1.8]] as ReadonlyArray<[number, number, number]>) {
    const stone = new THREE.Mesh(track(new THREE.BoxGeometry(bw, bh, 2.7)), keystoneMat);
    stone.position.set(bx, 12.26 + bh * 0.5, 0);
    stone.rotation.z = (rand() - 0.5) * 0.06;
    archGroup.add(stone);
    addSnowMound(archGroup, bx, 12.26 + bh, 0, bw * 0.58, 0.38, 1.5);
  }
  addSnowMound(archGroup, 0.6, 12.22, 0, 2.2, 0.45, 1.95);
  addSnowMound(archGroup, -3.1, 12.22, 0.25, 1.8, 0.36, 1.7);

  // Weathered low ruined cobble perimeter walls around Spawn courtyard (leaving N/W/E trail mouths clear!)
  // Includes organic broken masonry courses, snow mounds, AND solid colliders (no boxy barricade!).
  const addSolidWallCollider = (cx: number, cz: number, length: number, yaw: number, minY: number, maxY: number, rad = 1.05) => {
    const count = Math.max(2, Math.ceil(length / 1.9));
    for (let i = 0; i < count; i++) {
      const f = count === 1 ? 0 : (i / (count - 1) - 0.5) * (length - 0.8);
      const wx = cx + Math.cos(yaw) * f;
      const wz = cz - Math.sin(yaw) * f;
      colliders.push({ x: wx, z: wz, radius: rad, minY, maxY });
    }
  };

  // Expanded perimeter weathered ruined city walls (radius ~31.5x28.5, keeping N/SW/SE trail mouths wide open!)
  const spawnWallAngles = [-0.52, -1.04, 0.52, 1.04, 2.24, -2.24];
  for (const ang of spawnWallAngles) {
    const wx = Math.sin(ang) * 31.5;
    const wz = 158 + Math.cos(ang) * 28.5;
    const wg = new THREE.Group();
    wg.position.set(wx, spawnY, wz);
    wg.rotation.y = ang;
    root.add(wg);

    const segs = 4;
    const totalW = 6.8;
    const segW = totalW / segs;
    const pattern = rand() > 0.5 ? [0.95, 1.08, 0.68, 0.48] : [0.52, 0.85, 1.05, 0.72];
    for (let s = 0; s < segs; s++) {
      const lx = (s - (segs - 1) * 0.5) * segW;
      const sh = (2.35 + rand() * 0.68) * pattern[s];
      const baseBlock = new THREE.Mesh(
        track(new THREE.BoxGeometry(segW * 1.04, 0.62, 1.95)),
        darkFrostStoneMat,
      );
      baseBlock.position.set(lx, 0.24, 0);
      baseBlock.receiveShadow = true;
      wg.add(baseBlock);

      const body = new THREE.Mesh(
        track(new THREE.BoxGeometry(segW * 0.99, sh, 1.55)),
        s % 2 === 0 ? darkFrostStoneMat : frostStoneMat,
      );
      body.position.set(lx, sh * 0.5 + 0.35, 0);
      body.rotation.z = (rand() - 0.5) * 0.035;
      body.castShadow = true;
      body.receiveShadow = true;
      wg.add(body);

      if (pattern[s] >= 0.72) {
        addSnowMound(wg, lx, sh + 0.34, 0, segW * 0.64, 0.34, 1.0, rand() * Math.PI);
      }
    }
    const rubble = new THREE.Mesh(rockChunkGeos[Math.floor(rand() * 3)], keystoneMat);
    rubble.scale.set(0.68, 0.42, 0.58);
    rubble.position.set((rand() - 0.5) * 2.5, 0.22, -1.2);
    rubble.rotation.set(rand() * 0.4, rand() * Math.PI, rand() * 0.4);
    wg.add(rubble);

    addSolidWallCollider(wx, wz, totalW, ang, spawnY - 1, spawnY + 4.8, 1.15);
  }

  // Ruined Ancient City Shelter Alcoves & Broken Colonnades flanking the expanded Spawn Courtyard (rest & dodge pockets)
  const buildCityShelterRuin = (cx: number, cz: number, yaw: number) => {
    const sg = new THREE.Group();
    sg.position.set(cx, spawnY, cz);
    sg.rotation.y = yaw;
    root.add(sg);

    // Dressed stone threshold plinth
    const floorPad = new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 0.46, 5.2)), darkFrostStoneMat);
    floorPad.position.set(0, 0.14, 0);
    floorPad.receiveShadow = true;
    sg.add(floorPad);

    // Three heavy ruined columns + broken lintel beam forming an atmospheric shelter bay
    const colXs = [-3.4, 0, 3.4];
    for (let c = 0; c < colXs.length; c++) {
      const colH = c === 1 ? 4.8 : 5.4;
      const col = new THREE.Mesh(track(new THREE.BoxGeometry(1.35, colH, 1.35)), c === 1 ? keystoneMat : frostStoneMat);
      col.position.set(colXs[c], colH * 0.5 + 0.32, -1.45);
      col.castShadow = true;
      col.receiveShadow = true;
      sg.add(col);
      addSnowMound(sg, colXs[c], colH + 0.32, -1.45, 0.95, 0.3, 0.95);
    }
    const shelterBeam = new THREE.Mesh(track(new THREE.BoxGeometry(8.4, 0.95, 1.65)), darkFrostStoneMat);
    shelterBeam.position.set(-0.25, 5.65, -1.45);
    shelterBeam.rotation.z = 0.035;
    shelterBeam.castShadow = true;
    sg.add(shelterBeam);
    addSnowMound(sg, -0.4, 6.18, -1.45, 3.8, 0.42, 1.15);

    // Partial side parapet for shelter feel
    const wingWall = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 2.2, 3.1)), frostStoneMat);
    wingWall.position.set(-3.45, 1.4, 0.35);
    wingWall.castShadow = true;
    wingWall.receiveShadow = true;
    sg.add(wingWall);
    addSnowMound(sg, -3.45, 2.52, 0.35, 0.85, 0.28, 1.45);

    addSolidWallCollider(cx, cz - 1.2, 8.2, yaw, spawnY - 1, spawnY + 6.5, 1.15);
  };
  buildCityShelterRuin(-27.5, 168.5, 0.52);
  buildCityShelterRuin(27.5, 168.5, -0.52);

  // =========================================================================
  // 2. CENTRAL FROZEN PLAZA & M3 ELITE BOSS ARENA (0, 0, y = 12.0, r = 38.0)
  // ZERO Z-fighting (terrain inside r<38.6 is depressed to y=11.0!)
  // =========================================================================
  const plazaY = 12.0;
  const plazaR = 38.0;
  const iceTopY = plazaY + 0.16; // 12.16 — 1.16m cleanly above depressed terrain (11.0)!

  // Towering circular cliff pedestal plunging down past the -24m abyss floor!
  const plazaBaseH = 11.2 - (ICE_VALLEY_CHASM_FLOOR_Y - 1.5); // 36.7m tall
  const plazaBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(plazaR + 1.8, plazaR + 9.5, plazaBaseH, 28)),
    cliffRockMat,
  );
  plazaBase.position.set(0, 11.2 - plazaBaseH * 0.5, 0);
  plazaBase.receiveShadow = true;
  root.add(plazaBase);

  // Dressed stone retaining collar beneath ice rim (top at 11.85 — well below ice bottom 12.00!)
  const plazaCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(plazaR + 1.45, plazaR + 2.2, 2.4, 28)),
    darkFrostStoneMat,
  );
  plazaCollar.position.set(0, 11.85 - 1.2, 0);
  root.add(plazaCollar);

  // Giant cracked frozen blue ice lake (slab centered at 12.08 -> top 12.16, bottom 12.00)
  const iceLake = new THREE.Mesh(
    track(new THREE.CylinderGeometry(plazaR, plazaR, 0.16, 32)),
    iceLakeMat,
  );
  iceLake.position.set(0, plazaY + 0.08, 0);
  iceLake.receiveShadow = true;
  root.add(iceLake);

  // Glowing concentric arcane arena rings etched cleanly above iceLake top
  const arenaRingOuter = new THREE.Mesh(
    track(new THREE.RingGeometry(19.0, 20.1, 36)),
    warpCyanMat,
  );
  arenaRingOuter.rotation.x = -Math.PI / 2;
  arenaRingOuter.position.set(0, iceTopY + 0.09, 0);
  root.add(arenaRingOuter);

  const arenaRingInner = new THREE.Mesh(
    track(new THREE.RingGeometry(9.0, 9.8, 28)),
    warpCyanMat,
  );
  arenaRingInner.rotation.x = -Math.PI / 2;
  arenaRingInner.position.set(0, iceTopY + 0.1, 0);
  root.add(arenaRingInner);

  platforms.push({
    kind: 'cylinder',
    x: 0,
    z: 0,
    radius: plazaR + 1.2,
    topY: iceTopY,
  });

  // 4 Explicit polar-coordinate curved parapet wall arcs covering ONLY:
  // 14°..76°, 104°..166°, 194°..256°, 284°..346° -> leaves WIDE 28° (~18.8m!) unobstructed doorways at E, S, W, N!
  const wallR = plazaR + 0.85;
  const segsPerQuad = 12;
  const arcStartDeg = 14;
  const arcEndDeg = 76;
  const segRad = THREE.MathUtils.degToRad((arcEndDeg - arcStartDeg) / segsPerQuad);
  const chordLen = 2 * wallR * Math.sin(segRad * 0.5) + 0.35;
  const wallGeo = track(new THREE.BoxGeometry(1.75, 1.7, chordLen));
  const wallSnowGeo = track(new THREE.BoxGeometry(1.92, 0.34, chordLen));

  for (let q = 0; q < 4; q++) {
    const baseDeg = q * 90;
    for (let s = 0; s < segsPerQuad; s++) {
      const midDeg = baseDeg + arcStartDeg + ((s + 0.5) / segsPerQuad) * (arcEndDeg - arcStartDeg);
      const a = THREE.MathUtils.degToRad(midDeg);
      const wx = Math.cos(a) * wallR;
      const wz = Math.sin(a) * wallR;

      const block = new THREE.Mesh(wallGeo, frostStoneMat);
      block.position.set(wx, plazaY + 0.9, wz);
      block.rotation.y = -a;
      block.castShadow = true;
      block.receiveShadow = true;
      root.add(block);

      const cap = new THREE.Mesh(wallSnowGeo, snowCapMat);
      cap.position.set(wx, plazaY + 1.88, wz);
      cap.rotation.y = -a;
      root.add(cap);
    }
    // End cap pillar cleanly framing each side of the wide stair opening!
    for (const endDeg of [baseDeg + arcStartDeg, baseDeg + arcEndDeg]) {
      const ea = THREE.MathUtils.degToRad(endDeg);
      const px = Math.cos(ea) * wallR;
      const pz = Math.sin(ea) * wallR;
      const endPost = new THREE.Mesh(track(new THREE.BoxGeometry(2.35, 3.0, 2.35)), darkFrostStoneMat);
      endPost.position.set(px, plazaY + 1.5, pz);
      endPost.rotation.y = -ea;
      endPost.castShadow = true;
      root.add(endPost);
      const endCap = new THREE.Mesh(track(new THREE.BoxGeometry(2.75, 0.42, 2.75)), keystoneMat);
      endCap.position.set(px, plazaY + 3.12, pz);
      endCap.rotation.y = -ea;
      root.add(endCap);
      addSnowMound(root, px, plazaY + 3.3, pz, 1.48, 0.48, 1.48, -ea);
      colliders.push({ x: px, z: pz, radius: 1.45, minY: plazaY - 1, maxY: plazaY + 6 });
    }
  }

  // Central Frozen Plaza rim clear of floating banner labels

  // 4 Dead-Straight Cardinal Stone Staircases (S, N, W, E)
  // Running r = 37.8 -> 52.0, topY = 12.16 (flush with ice top!), bottomY = 11.20 (flush with ALL 4 landings & BOTH E-W bridges!)
  const buildStair = (dir: 'S' | 'N' | 'W' | 'E') => {
    const steps = 10;
    const startR = 37.8;
    const endR = 52.0;
    const stairLen = endR - startR;
    const stairW = 10.6;
    const topY = iceTopY;
    const bottomY = 11.2;

    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps;
      const r = THREE.MathUtils.lerp(startR, endR, f);
      const y = THREE.MathUtils.lerp(topY, bottomY, f);
      const stepDepth = stairLen / steps + 0.35;
      const blockH = Math.max(4.0, y - (ICE_VALLEY_CHASM_FLOOR_Y - 1.0));
      const stepMesh = new THREE.Mesh(
        track(
          new THREE.BoxGeometry(
            dir === 'E' || dir === 'W' ? stepDepth : stairW,
            blockH,
            dir === 'E' || dir === 'W' ? stairW : stepDepth,
          ),
        ),
        frostStoneMat,
      );
      const sx = dir === 'E' ? r : dir === 'W' ? -r : 0;
      const sz = dir === 'S' ? r : dir === 'N' ? -r : 0;
      stepMesh.position.set(sx, y - blockH * 0.5, sz);
      stepMesh.receiveShadow = true;
      root.add(stepMesh);
    }

    // Thick sloped stone balustrades + end lantern braziers outside the stair/bridge width!
    const slopeAng = Math.atan2(topY - bottomY, stairLen);
    for (const side of [-1, 1]) {
      const midR = (startR + endR) * 0.5;
      const bx = dir === 'E' ? midR : dir === 'W' ? -midR : side * (stairW * 0.5 + 0.65);
      const bz = dir === 'S' ? midR : dir === 'N' ? -midR : side * (stairW * 0.5 + 0.65);
      const bal = new THREE.Mesh(
        track(
          new THREE.BoxGeometry(
            dir === 'E' || dir === 'W' ? stairLen + 1.0 : 1.15,
            1.65,
            dir === 'E' || dir === 'W' ? 1.15 : stairLen + 1.0,
          ),
        ),
        darkFrostStoneMat,
      );
      bal.position.set(bx, (topY + bottomY) * 0.5 + 0.72, bz);
      if (dir === 'S') bal.rotation.x = slopeAng;
      if (dir === 'N') bal.rotation.x = -slopeAng;
      if (dir === 'E') bal.rotation.z = -slopeAng;
      if (dir === 'W') bal.rotation.z = slopeAng;
      root.add(bal);

      const ex = dir === 'E' ? endR : dir === 'W' ? -endR : side * (stairW * 0.5 + 0.85);
      const ez = dir === 'S' ? endR : dir === 'N' ? -endR : side * (stairW * 0.5 + 0.85);
      addBrazier(ex, ez, bottomY + 0.08, true);
    }

    if (dir === 'S') {
      addBoxPlatform(platforms, 0, (startR + endR) * 0.5, stairW * 0.54, stairLen * 0.54, topY, 0, {
        zStart: startR,
        zEnd: endR,
        yStart: topY,
        yEnd: bottomY + 0.16,
      });
    } else if (dir === 'N') {
      addBoxPlatform(platforms, 0, -(startR + endR) * 0.5, stairW * 0.54, stairLen * 0.54, topY, 0, {
        zStart: -startR,
        zEnd: -endR,
        yStart: topY,
        yEnd: bottomY + 0.16,
      });
    } else if (dir === 'E') {
      addBoxPlatform(platforms, (startR + endR) * 0.5, 0, stairLen * 0.54, stairW * 0.54, topY, 0, undefined, {
        xStart: startR,
        xEnd: endR,
        yStart: topY,
        yEnd: bottomY + 0.16,
      });
    } else {
      addBoxPlatform(platforms, -(startR + endR) * 0.5, 0, stairLen * 0.54, stairW * 0.54, topY, 0, undefined, {
        xStart: -startR,
        xEnd: -endR,
        yStart: topY,
        yEnd: bottomY + 0.16,
      });
    }
  };
  buildStair('S');
  buildStair('N');
  buildStair('W');
  buildStair('E');

  // =========================================================================
  // 3. ALL 4 DEAD-STRAIGHT ARCHED BRIDGES (WOOD & STONE + DEEP PIERS + RAILS)
  // =========================================================================
  const buildWoodenArchBridge = (b: IceValleyBridgeSpec) => {
    const g = new THREE.Group();
    g.position.set(b.cx, 0, b.cz);
    g.rotation.y = b.rotY;
    root.add(g);

    const halfL = b.length * 0.5;
    const halfW = b.width * 0.5;
    const plankCount = 26;

    for (let i = 0; i < plankCount; i++) {
      const t = i / (plankCount - 1);
      const lx = (t - 0.5) * b.length;
      const ly = sampleBridgeY(b, t);
      const nextY = sampleBridgeY(b, Math.min(1, t + 0.04));
      const prevY = sampleBridgeY(b, Math.max(0, t - 0.04));
      const slope = Math.atan2(nextY - prevY, b.length * 0.08);
      const plankW = (b.length / plankCount) * 0.94;
      const plank = new THREE.Mesh(
        track(new THREE.BoxGeometry(plankW, 0.36, b.width + (i % 3 === 0 ? 0.14 : -0.04))),
        i % 4 === 0 ? woodDarkMat : woodBridgeMat,
      );
      plank.position.set(lx, ly, 0);
      plank.rotation.z = slope;
      plank.castShadow = true;
      plank.receiveShadow = true;
      g.add(plank);
    }

    const ribSegs = 12;
    for (const side of [-1, 1]) {
      const zSide = side * (halfW - 0.38);
      const zCurb = side * (halfW - 0.16);
      for (let s = 0; s < ribSegs; s++) {
        const t0 = s / ribSegs;
        const t1 = (s + 1) / ribSegs;
        const x0 = (t0 - 0.5) * b.length;
        const x1 = (t1 - 0.5) * b.length;
        const y0 = sampleBridgeY(b, t0);
        const y1 = sampleBridgeY(b, t1);
        const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.18;
        const segAng = Math.atan2(y1 - y0, x1 - x0);
        const xm = (x0 + x1) * 0.5;
        const ym = (y0 + y1) * 0.5;

        const stringer = new THREE.Mesh(track(new THREE.BoxGeometry(segLen, 0.52, 0.46)), woodDarkMat);
        stringer.position.set(xm, ym - 0.36, zSide);
        stringer.rotation.z = segAng;
        g.add(stringer);

        const ay0 = y0 - 1.0 - (1 - 4 * t0 * (1 - t0)) * 4.4;
        const ay1 = y1 - 1.0 - (1 - 4 * t1 * (1 - t1)) * 4.4;
        const archLen = Math.hypot(x1 - x0, ay1 - ay0) + 0.22;
        const archBeam = new THREE.Mesh(track(new THREE.BoxGeometry(archLen, 0.58, 0.52)), woodDarkMat);
        archBeam.position.set(xm, (ay0 + ay1) * 0.5, zSide);
        archBeam.rotation.z = Math.atan2(ay1 - ay0, x1 - x0);
        g.add(archBeam);

        const strutH = Math.max(0.5, ym - 0.3 - (ay0 + ay1) * 0.5);
        const strut = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, strutH, 0.28)), woodBridgeMat);
        strut.position.set(xm, (ym - 0.3 + (ay0 + ay1) * 0.5) * 0.5, zSide);
        g.add(strut);

        const topRail = new THREE.Mesh(track(new THREE.BoxGeometry(segLen, 0.24, 0.26)), woodBridgeMat);
        topRail.position.set(xm, ym + 1.85, zCurb);
        topRail.rotation.z = segAng;
        g.add(topRail);

        const midRail = new THREE.Mesh(track(new THREE.BoxGeometry(segLen, 0.16, 0.18)), woodDarkMat);
        midRail.position.set(xm, ym + 1.05, zCurb);
        midRail.rotation.z = segAng;
        g.add(midRail);

        const snowStrip = new THREE.Mesh(track(new THREE.BoxGeometry(segLen, 0.1, 0.22)), snowCapMat);
        snowStrip.position.set(xm, ym + 2.0, zCurb);
        snowStrip.rotation.z = segAng;
        g.add(snowStrip);
      }

      for (let p = 0; p <= 8; p++) {
        const tp = p / 8;
        const px = (tp - 0.5) * b.length;
        const py = sampleBridgeY(b, tp);
        const isEnd = p === 0 || p === 8;
        const post = new THREE.Mesh(
          track(new THREE.BoxGeometry(isEnd ? 0.56 : 0.34, isEnd ? 2.45 : 2.05, isEnd ? 0.56 : 0.34)),
          woodDarkMat,
        );
        post.position.set(px, py + (isEnd ? 1.05 : 0.9), zCurb);
        g.add(post);

        if (isEnd) {
          addBridgeLanternPost(g, px, py + 0.1, zCurb, false);
        }
      }
    }

    // Deep masonry abutments plunging into abyss floor (-26m!)
    for (let e = 0; e < 2; e++) {
      const endSign = e === 0 ? -1 : 1;
      const bankY = e === 0 ? b.startY : b.endY;
      const abH = bankY - b.chasmFloorY + 3.0;
      const ab = new THREE.Mesh(
        track(new THREE.BoxGeometry(4.6, abH, b.width + 2.0)),
        frostStoneMat,
      );
      ab.position.set(endSign * (halfL + 1.1), bankY - abH * 0.5, 0);
      ab.receiveShadow = true;
      g.add(ab);

      const abSnow = new THREE.Mesh(
        track(new THREE.BoxGeometry(4.9, 0.38, b.width + 2.2)),
        snowCapMat,
      );
      abSnow.position.set(endSign * (halfL + 1.1), bankY + 0.12, 0);
      g.add(abSnow);
    }

    addBridgeDeckPlatforms(platforms, b, sampleBridgeY, halfW);
    addBridgeRailColliders(b, halfL - 0.4);
  };

  const buildStoneArchBridge = (b: IceValleyBridgeSpec) => {
    const g = new THREE.Group();
    g.position.set(b.cx, 0, b.cz);
    g.rotation.y = b.rotY;
    root.add(g);

    const halfL = b.length * 0.5;
    const halfW = b.width * 0.5;
    const archSegs = 14;

    for (let s = 0; s < archSegs; s++) {
      const t0 = s / archSegs;
      const t1 = (s + 1) / archSegs;
      const x0 = (t0 - 0.5) * b.length;
      const x1 = (t1 - 0.5) * b.length;
      const y0 = sampleBridgeY(b, t0);
      const y1 = sampleBridgeY(b, t1);
      const xm = (x0 + x1) * 0.5;
      const ym = (y0 + y1) * 0.5;
      const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.28;
      const segAng = Math.atan2(y1 - y0, x1 - x0);

      const deck = new THREE.Mesh(
        track(new THREE.BoxGeometry(segLen, 1.45, b.width)),
        frostStoneMat,
      );
      deck.position.set(xm, ym - 0.65, 0);
      deck.rotation.z = segAng;
      deck.castShadow = true;
      deck.receiveShadow = true;
      g.add(deck);

      const archCurve = 4 * ((t0 + t1) * 0.5) * (1 - (t0 + t1) * 0.5);
      const drop = (1 - archCurve) * 8.8;
      const spandrelH = Math.max(1.4, drop + 1.8);
      const spandrel = new THREE.Mesh(
        track(new THREE.BoxGeometry(segLen, spandrelH, b.width - 0.4)),
        darkFrostStoneMat,
      );
      spandrel.position.set(xm, ym - 1.35 - spandrelH * 0.42, 0);
      g.add(spandrel);

      const isKeystone = s === Math.floor(archSegs / 2) || s === Math.floor(archSegs / 2) - 1;
      for (const side of [-1, 1]) {
        const voussoir = new THREE.Mesh(
          track(new THREE.BoxGeometry(segLen * 0.92, isKeystone ? 1.85 : 1.35, 0.72)),
          isKeystone ? keystoneMat : frostStoneMat,
        );
        voussoir.position.set(xm, ym - 1.5 - drop, side * (halfW - 0.1));
        voussoir.rotation.z = segAng;
        g.add(voussoir);

        const parapet = new THREE.Mesh(
          track(new THREE.BoxGeometry(segLen, 1.55, 0.78)),
          darkFrostStoneMat,
        );
        parapet.position.set(xm, ym + 0.85, side * (halfW - 0.35));
        parapet.rotation.z = segAng;
        g.add(parapet);

        const pSnow = new THREE.Mesh(
          track(new THREE.BoxGeometry(segLen, 0.28, 0.88)),
          snowCapMat,
        );
        pSnow.position.set(xm, ym + 1.72, side * (halfW - 0.35));
        pSnow.rotation.z = segAng;
        g.add(pSnow);
      }
    }

    // Massive buttress piers plunging all the way down to deep abyss floor (-26m!)
    for (const f of [-0.46, 0.46]) {
      const px = f * b.length;
      const bankY = sampleBridgeY(b, f + 0.5);
      const pierH = bankY - b.chasmFloorY + 4.5;
      const pier = new THREE.Mesh(
        track(new THREE.BoxGeometry(4.8, pierH, b.width + 1.8)),
        darkFrostStoneMat,
      );
      pier.position.set(px, bankY - pierH * 0.5 - 0.8, 0);
      pier.castShadow = true;
      g.add(pier);
    }

    for (const endSign of [-1, 1]) {
      const px = endSign * (halfL - 0.4);
      const py = endSign === -1 ? b.startY : b.endY;
      for (const side of [-1, 1]) {
        const zp = side * (halfW - 0.25);
        const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 3.2, 1.65)), frostStoneMat);
        pillar.position.set(px, py + 1.4, zp);
        g.add(pillar);
        const cap = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.36, 2.05)), keystoneMat);
        cap.position.set(px, py + 3.12, zp);
        g.add(cap);
        addSnowMound(g, px, py + 3.28, zp, 1.08, 0.36, 1.08);
        addBridgeLanternPost(g, px, py + 0.6, zp, true);
      }
    }

    addBridgeDeckPlatforms(platforms, b, sampleBridgeY, halfW);
    addBridgeRailColliders(b, halfL - 0.4);
  };

  for (const b of ICE_VALLEY_BRIDGES) {
    if (b.kind === 'wood') {
      buildWoodenArchBridge(b);
    } else {
      buildStoneArchBridge(b);
    }
  }

  // =========================================================================
  // 4. CASCADING ICY WATERFALLS + SOFT RISING MIST SPRITES (no hard planes!)
  // =========================================================================
  const addWaterfall = (x: number, z: number, topY: number, width: number, rotY: number) => {
    const h = topY - ICE_VALLEY_ABYSS_WATER_Y + 0.8;
    const midY = (topY + ICE_VALLEY_ABYSS_WATER_Y) * 0.5;

    const outer = new THREE.Mesh(track(new THREE.PlaneGeometry(width, h)), waterfallMat);
    outer.position.set(x, midY, z);
    outer.rotation.y = rotY;
    root.add(outer);

    const inner = new THREE.Mesh(track(new THREE.PlaneGeometry(width * 0.66, h)), waterfallMat);
    inner.position.set(x + Math.sin(rotY) * 0.55, midY, z + Math.cos(rotY) * 0.55);
    inner.rotation.y = rotY;
    root.add(inner);

    // Layered soft rising volumetric mist sprites along the plunge pool
    for (let i = 0; i < 8; i++) {
      const mMat = track(
        new THREE.SpriteMaterial({
          map: iceVaporTex,
          color: 0xe6f6ff,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        }),
      );
      const sp = new THREE.Sprite(mMat);
      const along = (i / 7 - 0.5) * width * 0.9;
      const mx = x + Math.cos(rotY) * along + Math.sin(rotY) * (2.2 + rand() * 1.8);
      const mz = z - Math.sin(rotY) * along + Math.cos(rotY) * (2.2 + rand() * 1.8);
      const baseScale = width * (0.48 + rand() * 0.25);
      sp.position.set(mx, ICE_VALLEY_ABYSS_WATER_Y + 1.4, mz);
      sp.scale.set(baseScale, baseScale * 0.72, 1);
      root.add(sp);
      waterfallMistParticles.push({
        sprite: sp,
        baseX: mx,
        baseY: ICE_VALLEY_ABYSS_WATER_Y + 0.8,
        baseZ: mz,
        phase: rand() * Math.PI * 2,
        baseScale,
      });
    }
  };

  // Dramatic East Canyon waterfall facing the Grand Stone Bridge (east_main at x=114, z=30)
  addWaterfall(84, 30, 11.2, 13.0, Math.PI * 0.5);
  // Secondary West Canyon waterfall pouring beneath upper wood bridge (west_high)
  addWaterfall(-80, 26, 10.6, 10.5, -Math.PI * 0.5);

  // =========================================================================
  // 5. M4 ANCIENT ICE RUINS & WEATHRED 6097.JPG MASONRY ARCHWAYS
  // =========================================================================
  const ruinsY = 12.0;

  const buildSegmentedColumn = (parent: THREE.Object3D, lx: number, lz: number, h: number) => {
    // Stepped stone pedestal base
    const baseA = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.72, 3.2)), darkFrostStoneMat);
    baseA.position.set(lx, 0.36, lz);
    baseA.receiveShadow = true;
    parent.add(baseA);

    const baseB = new THREE.Mesh(track(new THREE.CylinderGeometry(1.42, 1.56, 0.45, 12)), keystoneMat);
    baseB.position.set(lx, 0.94, lz);
    parent.add(baseB);

    // Stacked drum segments with subtle weathered offset
    const drums = Math.max(2, Math.round(h / 2.2));
    const dh = (h - 1.5) / drums;
    for (let d = 0; d < drums; d++) {
      const rTop = THREE.MathUtils.lerp(1.26, 1.05, (d + 1) / drums);
      const rBot = THREE.MathUtils.lerp(1.32, 1.08, d / drums);
      const drum = new THREE.Mesh(
        track(new THREE.CylinderGeometry(rTop, rBot, dh * 0.98, 12)),
        d % 2 === 0 ? frostStoneMat : keystoneMat,
      );
      drum.position.set(
        lx + (rand() - 0.5) * 0.08,
        1.16 + (d + 0.5) * dh,
        lz + (rand() - 0.5) * 0.08,
      );
      drum.rotation.y = rand() * Math.PI;
      drum.castShadow = true;
      drum.receiveShadow = true;
      parent.add(drum);
    }

    // Capital crown block
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(2.85, 0.62, 2.85)), darkFrostStoneMat);
    cap.position.set(lx, h + 0.06, lz);
    parent.add(cap);
  };

  const buildRuinedArch = (x: number, z: number, rotY: number, span = 10.5, h = 11.8) => {
    const g = new THREE.Group();
    g.position.set(x, ruinsY, z);
    g.rotation.y = rotY;
    root.add(g);

    for (const sx of [-span * 0.5, span * 0.5]) {
      buildSegmentedColumn(g, sx, 0, h);
      const wx = x + Math.cos(rotY) * sx;
      const wz = z - Math.sin(rotY) * sx;
      colliders.push({ x: wx, z: wz, radius: 1.75, minY: ruinsY - 1, maxY: ruinsY + h + 2 });
    }

    // Dressed stone lintel + stepped broken upper course + rounded snow drifts
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(span + 3.6, 1.75, 2.65)), frostStoneMat);
    beam.position.set(0, h + 1.12, 0);
    beam.castShadow = true;
    beam.receiveShadow = true;
    g.add(beam);

    const upper = new THREE.Mesh(track(new THREE.BoxGeometry(span * 0.55, 0.85, 2.15)), keystoneMat);
    upper.position.set((rand() - 0.5) * 2.2, h + 2.38, 0);
    upper.rotation.z = (rand() - 0.5) * 0.06;
    g.add(upper);

    addSnowMound(g, -span * 0.25, h + 1.98, 0, span * 0.26, 0.42, 1.45);
    addSnowMound(g, span * 0.22, h + 1.98, 0, span * 0.24, 0.36, 1.38);
  };

  // Placed strictly around NE/N/E edge of M4 courtyard — south bridge (114, 7) & west bridge (84, 0) stay 100% OPEN!
  buildRuinedArch(104, -44, 0.35, 10.4, 11.5);
  buildRuinedArch(126, -42, -0.35, 11.2, 12.6);
  buildRuinedArch(142, -26, -1.05, 10.4, 10.8);
  buildRuinedArch(96, -30, 1.38, 9.8, 10.2);
  buildRuinedArch(138, -8, -0.45, 9.6, 9.8);

  const brokenPillars: ReadonlyArray<[number, number, number]> = [
    [130, -4, 5.2],
    [140, -38, 6.6],
    [98, -22, 4.4],
    [116, -45, 7.0],
    [142, -14, 4.9],
    [102, -38, 5.8],
  ];
  for (const [px, pz, ph] of brokenPillars) {
    const pg = new THREE.Group();
    pg.position.set(px, ruinsY, pz);
    root.add(pg);
    buildSegmentedColumn(pg, 0, 0, ph);
    // Cracked tilted stone drum at summit instead of flat cylinder lid
    const brokenTop = new THREE.Mesh(rockChunkGeos[Math.floor(rand() * 3)], keystoneMat);
    brokenTop.scale.set(1.02, 0.52, 0.94);
    brokenTop.position.set(0.18, ph + 0.5, -0.1);
    brokenTop.rotation.set(0.18, rand() * Math.PI, -0.14);
    pg.add(brokenTop);
    addSnowMound(pg, 0, ph + 0.45, 0, 1.32, 0.38, 1.28);
    colliders.push({ x: px, z: pz, radius: 1.72, minY: ruinsY - 1, maxY: ruinsY + ph + 2 });
  }

  // Ruined Ancient Stone Gate (no warp pedestal, no beam, no label) — now with solid colliders!
  const rWarpY = 13.5;
  const shrineG = new THREE.Group();
  shrineG.position.set(166, rWarpY, -62);
  const shrineRot = -Math.PI * 0.25;
  shrineG.rotation.y = shrineRot;
  root.add(shrineG);
  for (const sx of [-6.0, 6.0]) {
    const ph = sx < 0 ? 15.6 : 11.4;
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 1.4, 4.4)), darkFrostStoneMat);
    base.position.set(sx, 0.7, 0);
    shrineG.add(base);

    const sp = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, ph, 3.2)), frostStoneMat);
    sp.position.set(sx, ph * 0.5 + 0.5, 0);
    sp.castShadow = true;
    sp.receiveShadow = true;
    shrineG.add(sp);

    const cornice = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 0.78, 3.9)), keystoneMat);
    cornice.position.set(sx, ph + 0.55, 0);
    shrineG.add(cornice);

    addSnowMound(shrineG, sx, ph + 0.9, 0, 1.95, 0.5, 1.95);

    const wx = 166 + Math.cos(shrineRot) * sx;
    const wz = -62 - Math.sin(shrineRot) * sx;
    colliders.push({ x: wx, z: wz, radius: 2.35, minY: rWarpY - 1, maxY: rWarpY + ph + 3 });
  }
  const sTop = new THREE.Mesh(track(new THREE.BoxGeometry(11.4, 2.35, 3.3)), darkFrostStoneMat);
  sTop.position.set(-2.2, 14.7, 0);
  sTop.rotation.z = -0.11;
  sTop.castShadow = true;
  shrineG.add(sTop);
  addSnowMound(shrineG, -3.5, 15.8, 0, 2.6, 0.45, 1.75);
  addSnowMound(shrineG, 0.5, 15.4, 0, 1.9, 0.38, 1.65);

  // =========================================================================
  // 6. NORTH SUMMIT OPEN BOSS ARENA (0, -158, y = 40.0)
  // =========================================================================
  const summitY = 40.0;
  addBrazier(-12.5, -150, summitY, true);
  addBrazier(12.5, -150, summitY, true);

  // =========================================================================
  // 7. SCENIC RUINED STONE PROPS (6097.jpg Granite/Ashlar/Cobble + Colliders!)
  // Placed cleanly along flanks/rims — ZERO obstruction on paths or bridges!
  // =========================================================================
  const fallenColGeo = track(new THREE.CylinderGeometry(0.92, 1.06, 1.0, 12));
  fallenColGeo.rotateZ(Math.PI * 0.5);

  const buildFallenColumn = (x: number, z: number, length: number, rotY: number, explicitY?: number) => {
    const y = explicitY ?? getIceValleyGroundHeight(x, z);
    const colG = new THREE.Group();
    colG.position.set(x, y, z);
    colG.rotation.y = rotY;
    root.add(colG);

    const segs = 2;
    const segLen = length / segs;
    for (let i = 0; i < segs; i++) {
      const lx = (i - 0.5) * (segLen + 0.25);
      const col = new THREE.Mesh(fallenColGeo, i === 0 ? frostStoneMat : keystoneMat);
      col.scale.set(segLen * 0.94, 1, 1);
      col.position.set(lx, 0.62, (i === 1 ? 0.14 : 0));
      col.rotation.z = i === 0 ? 0.03 : -0.05;
      col.rotation.y = i === 1 ? 0.12 : 0;
      col.castShadow = true;
      col.receiveShadow = true;
      colG.add(col);
      addSnowMound(colG, lx, 1.38, i === 1 ? 0.14 : 0, segLen * 0.42, 0.28, 0.95);
    }

    addSolidWallCollider(x, z, length, rotY, y - 1, y + 3, 1.05);
  };

  const buildBrokenWall = (x: number, z: number, width: number, maxH: number, rotY: number, explicitY?: number) => {
    const y = explicitY ?? getIceValleyGroundHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    root.add(g);

    const segs = 4;
    const segW = width / segs;
    for (let i = 0; i < segs; i++) {
      const hFrac = i === 0 ? 0.92 : i === 1 ? 1.0 : i === 2 ? 0.64 : 0.38;
      const sh = maxH * hFrac;
      const lx = (i - (segs - 1) * 0.5) * segW;

      const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(segW * 1.06, 0.55, 1.95)), darkFrostStoneMat);
      plinth.position.set(lx, 0.2, 0);
      plinth.receiveShadow = true;
      g.add(plinth);

      const stone = new THREE.Mesh(
        track(new THREE.BoxGeometry(segW * 1.01, sh, 1.52)),
        i % 2 === 0 ? frostStoneMat : darkFrostStoneMat,
      );
      stone.position.set(lx, sh * 0.5 + 0.32, 0);
      stone.rotation.z = (rand() - 0.5) * 0.04;
      stone.castShadow = true;
      stone.receiveShadow = true;
      g.add(stone);

      // Irregular weathered cap stones instead of flat white box slabs
      if (i < 3) {
        const capRock = new THREE.Mesh(rockChunkGeos[i % 3], keystoneMat);
        capRock.scale.set(segW * 0.42, 0.35, 0.72);
        capRock.position.set(lx + (rand() - 0.5) * 0.3, sh + 0.34, 0);
        g.add(capRock);
        addSnowMound(g, lx, sh + 0.42, 0, segW * 0.62, 0.32, 0.98);
      }
    }

    addSolidWallCollider(x, z, width, rotY, y - 1, y + maxH + 2, 1.1);
  };

  const buildRubbleCluster = (x: number, z: number, count: number, spread: number, explicitY?: number, addCollider = true) => {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * spread;
      const rx = x + Math.cos(a) * d;
      const rz = z + Math.sin(a) * d;
      const ry = explicitY ?? getIceValleyGroundHeight(rx, rz);
      const sx = 0.7 + rand() * 1.25;
      const sy = 0.45 + rand() * 0.72;
      const sz = 0.7 + rand() * 1.15;
      const chunk = new THREE.Mesh(
        rockChunkGeos[i % 3],
        i % 3 === 0 ? cliffRockMat : i % 3 === 1 ? keystoneMat : pebbleStoneMat,
      );
      chunk.scale.set(sx, sy, sz);
      chunk.position.set(rx, ry + sy * 0.28, rz);
      chunk.rotation.set((rand() - 0.5) * 0.4, rand() * Math.PI, (rand() - 0.5) * 0.4);
      chunk.castShadow = true;
      chunk.receiveShadow = true;
      root.add(chunk);

      if (i % 2 === 0) {
        addSnowMound(root, rx, ry + sy * 0.68, rz, sx * 0.85, 0.22, sz * 0.82, chunk.rotation.y);
      }
      if (addCollider && sx >= 1.15) {
        colliders.push({ x: rx, z: rz, radius: Math.max(sx, sz) * 0.72, minY: ry - 1, maxY: ry + sy + 2 });
      }
    }
  };

  // Expanded Spawn courtyard flanking city ruins (tucked near outer rim, center + all trails 100% open!)
  buildFallenColumn(-28.5, 160.0, 6.2, 0.42, spawnY);
  buildFallenColumn(28.5, 160.0, 5.8, -0.46, spawnY);
  buildBrokenWall(-26.0, 141.5, 8.2, 3.6, -0.48, spawnY);
  buildBrokenWall(26.0, 141.5, 8.2, 3.6, 0.48, spawnY);
  buildRubbleCluster(-31.5, 152.0, 6, 3.6, spawnY);
  buildRubbleCluster(31.5, 152.0, 6, 3.6, spawnY);

  // West M1 & M2 scenic ruined overlooks
  buildBrokenWall(-116.0, 96.0, 8.8, 3.8, 0.72, 7.0);
  buildFallenColumn(-109.0, 95.0, 5.4, 0.2, 7.0);
  buildRubbleCluster(-114.0, 88.0, 6, 3.8, 7.0);
  buildBrokenWall(-122.0, -8.0, 9.4, 4.2, -0.58, 11.0);
  buildFallenColumn(-117.0, 14.0, 6.0, 1.1, 11.0);
  buildRubbleCluster(-120.0, 4.0, 7, 4.0, 11.0);

  // West Cliff overlook ruins
  buildBrokenWall(-179.0, -24.0, 9.0, 4.5, 0.45, 17.5);
  buildFallenColumn(-163.0, -29.0, 6.2, -0.35, 17.5);
  buildRubbleCluster(-174.0, -14.0, 6, 3.5, 17.5);

  // East lower terrace & M4 ancient ruins rubble
  buildBrokenWall(128.0, 78.0, 9.2, 4.1, -0.78, 8.0);
  buildFallenColumn(103.0, 81.0, 5.6, 0.42, 8.0);
  buildRubbleCluster(125.0, 68.0, 6, 3.8, 8.0);
  buildFallenColumn(106.0, -34.0, 6.8, 0.85, ruinsY);
  buildFallenColumn(131.0, -22.0, 7.2, -0.45, ruinsY);
  buildBrokenWall(146.0, -34.0, 10.6, 5.2, 1.15, ruinsY);
  buildRubbleCluster(104.0, -40.0, 8, 4.4, ruinsY);
  buildRubbleCluster(136.0, -32.0, 8, 4.6, ruinsY);
  buildRubbleCluster(136.0, -12.0, 6, 3.8, ruinsY);
  buildRubbleCluster(156.0, -58.0, 7, 4.2, rWarpY);

  // North Summit outer rim ruined sanctuary remnants (pushed out slightly to frame Lv.105 8m Knight Boss)
  buildBrokenWall(-27.0, -174.0, 10.4, 5.4, 0.48, summitY);
  buildBrokenWall(27.0, -174.0, 10.4, 4.8, -0.48, summitY);
  buildFallenColumn(-24.0, -153.0, 6.4, 0.92, summitY);
  buildFallenColumn(24.0, -154.0, 5.9, -0.82, summitY);
  buildRubbleCluster(-26.0, -163.0, 7, 4.2, summitY);
  buildRubbleCluster(26.0, -163.0, 7, 4.2, summitY);

  // Subtle weathered corner rubble nestled along Central Plaza's curved parapet rim (far outside boss fight center)
  for (const deg of [45, 135, 225, 315]) {
    const a = THREE.MathUtils.degToRad(deg);
    const rx = Math.cos(a) * (plazaR - 3.6);
    const rz = Math.sin(a) * (plazaR - 3.6);
    buildRubbleCluster(rx, rz, 4, 2.5, iceTopY, false);
  }

  // =========================================================================
  // 8. ORGANIC 360° RIDGED-FBM ALPINE MOUNTAIN RANGE (Zero Geometric Cones!)
  // Textured via triplanar 6101.png rock crevices + strata + glacial ice & snow
  // =========================================================================
  const thetaSegs = 160;
  const radSegs = 18;
  const innerR = 216;
  const outerR = 415;
  const vertCount = (radSegs + 1) * (thetaSegs + 1);
  const mtnPositions = new Float32Array(vertCount * 3);
  const mtnUvs = new Float32Array(vertCount * 2);
  const mtnIndices: number[] = [];

  const hash2 = (x: number, z: number) => {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const smoothNoise = (x: number, z: number) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  };
  const ridgedFbm = (x: number, z: number) => {
    let sum = 0;
    let amp = 0.56;
    let freq = 1.0;
    let prev = 1.0;
    for (let o = 0; o < 5; o++) {
      const n = smoothNoise(x * freq, z * freq);
      let r = 1.0 - Math.abs(n * 2.0 - 1.0);
      r = r * r;
      sum += r * amp * prev;
      prev = Math.min(1.0, Math.max(0.28, r * 1.45));
      freq *= 2.08;
      amp *= 0.48;
      // Rotate octave to prevent axis alignment
      const tx = x * 0.8 + z * 0.6;
      const tz = -x * 0.6 + z * 0.8;
      x = tx + 11.3;
      z = tz + 7.9;
    }
    return sum;
  };

  for (let ri = 0; ri <= radSegs; ri++) {
    const v = ri / radSegs;
    const baseR = THREE.MathUtils.lerp(innerR, outerR, v);
    // Natural crest envelope: rises cleanly from inner foothills to jagged main alpine ridge, then tapers back
    const crestEnv = Math.sin(Math.pow(v, 0.78) * Math.PI);
    const ridgePeakEnv = Math.pow(crestEnv, 0.72);
    for (let ti = 0; ti <= thetaSegs; ti++) {
      const u = ti / thetaSegs;
      const ang = u * Math.PI * 2;
      const cx = Math.cos(ang);
      const sz = Math.sin(ang);
      // Domain warp angular coordinate for organic sweeping ridges instead of uniform humps
      const warpA = (smoothNoise(cx * 2.6 + 3.1, sz * 2.6 - 1.7) - 0.5) * 0.24;
      const px = (cx + warpA) * (baseR * 0.0115);
      const pz = (sz - warpA) * (baseR * 0.0115);

      const ridge = ridgedFbm(px, pz);
      const macroMassif =
        0.55 +
        0.45 * Math.sin(ang * 5.0 + 0.7) * Math.cos(ang * 3.0 - 1.1) +
        0.22 * Math.sin(ang * 11.0 + 2.3);
      // Subtle radial crag wobble so shoreline/foothills aren't a sterile circle
      const rJitter = (smoothNoise(cx * 5.5, sz * 5.5) - 0.5) * 24.0 * (1.0 - v * 0.3);
      const r = baseR + rJitter;

      // Taller northern glacier backdrop behind North Summit boss arena
      const northBoost = 1.0 + 0.38 * Math.max(0, -sz);
      const height =
        ICE_VALLEY_CHASM_FLOOR_Y -
        4.0 +
        ridgePeakEnv * (46.0 + ridge * 138.0 * Math.max(0.42, macroMassif)) * northBoost;

      const idx = ri * (thetaSegs + 1) + ti;
      mtnPositions[idx * 3] = cx * r;
      mtnPositions[idx * 3 + 1] = height;
      mtnPositions[idx * 3 + 2] = sz * r;
      mtnUvs[idx * 2] = u * 16.0;
      mtnUvs[idx * 2 + 1] = v * 4.0;
    }
  }

  for (let ri = 0; ri < radSegs; ri++) {
    for (let ti = 0; ti < thetaSegs; ti++) {
      const a = ri * (thetaSegs + 1) + ti;
      const b = a + thetaSegs + 1;
      const c = b + 1;
      const d = a + 1;
      mtnIndices.push(a, d, b);
      mtnIndices.push(b, d, c);
    }
  }

  const mountainRangeGeo = track(new THREE.BufferGeometry());
  mountainRangeGeo.setAttribute('position', new THREE.BufferAttribute(mtnPositions, 3));
  mountainRangeGeo.setAttribute('uv', new THREE.BufferAttribute(mtnUvs, 2));
  mountainRangeGeo.setIndex(mtnIndices);
  mountainRangeGeo.computeVertexNormals();

  mtnRockTex.wrapS = THREE.RepeatWrapping;
  mtnRockTex.wrapT = THREE.RepeatWrapping;
  mtnSnowTex.wrapS = THREE.RepeatWrapping;
  mtnSnowTex.wrapT = THREE.RepeatWrapping;

  const mountainMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  mountainMat.customProgramCacheKey = () => 'ice_valley_mountain_triplanar_v1';
  mountainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRockTex = { value: mtnRockTex };
    shader.uniforms.uSnowTex = { value: mtnSnowTex };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vMtnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vMtnWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRockTex;
        uniform sampler2D uSnowTex;
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNormal;`,
      )
      .replace(
        '#include <map_fragment>',
        `{
          vec3 wn = normalize(vMtnWorldNormal);
          vec3 bw = abs(wn);
          bw = pow(bw, vec3(3.5));
          bw /= max(bw.x + bw.y + bw.z, 0.0001);

          float rockScale = 0.032;
          vec3 rockX = texture2D(uRockTex, vMtnWorldPos.zy * rockScale).rgb;
          vec3 rockY = texture2D(uRockTex, vMtnWorldPos.xz * rockScale).rgb;
          vec3 rockZ = texture2D(uRockTex, vMtnWorldPos.xy * rockScale).rgb;
          vec3 rockCol = rockX * bw.x + rockY * bw.y + rockZ * bw.z;

          float snowScale = 0.026;
          vec3 snowX = texture2D(uSnowTex, vMtnWorldPos.zy * snowScale).rgb;
          vec3 snowY = texture2D(uSnowTex, vMtnWorldPos.xz * snowScale).rgb;
          vec3 snowZ = texture2D(uSnowTex, vMtnWorldPos.xy * snowScale).rgb;
          vec3 snowCol = snowX * bw.x + snowY * bw.y + snowZ * bw.z;

          // Geological rock strata lines & deep slate granite shading
          float strata = 0.5 + 0.5 * sin(vMtnWorldPos.y * 0.28 + sin(vMtnWorldPos.x * 0.04 + vMtnWorldPos.z * 0.04) * 3.8);
          vec3 darkGranite = mix(vec3(0.22, 0.30, 0.42), vec3(0.42, 0.52, 0.65), strata);
          rockCol = mix(rockCol * 0.85, darkGranite, 0.52);

          // Glacial cyan-ice veins embedded along mid-elevation sheer faces
          float veinWave = abs(sin(vMtnWorldPos.x * 0.055 + vMtnWorldPos.y * 0.09 - vMtnWorldPos.z * 0.045));
          float iceVein = smoothstep(0.18, 0.02, veinWave) * smoothstep(5.0, 48.0, vMtnWorldPos.y) * (1.0 - smoothstep(0.62, 0.86, abs(wn.y)));
          vec3 glacierTint = vec3(0.46, 0.78, 0.96);
          rockCol = mix(rockCol, glacierTint, iceVein * 0.68);

          // Wind-blown snow clinging naturally to upward faces, shoulders, and high alpine crests
          float slopeSnow = smoothstep(0.46, 0.74, abs(wn.y));
          float altSnow = smoothstep(42.0, 96.0, vMtnWorldPos.y);
          float snowNoise = 0.5 + 0.5 * sin(vMtnWorldPos.x * 0.075 + vMtnWorldPos.z * 0.065) * cos(vMtnWorldPos.y * 0.06);
          float snowMask = clamp(slopeSnow * 0.92 + altSnow * 0.58 + (snowNoise - 0.5) * 0.26, 0.0, 1.0);
          snowMask = smoothstep(0.28, 0.72, snowMask);

          vec3 finalSnow = mix(vec3(0.84, 0.91, 0.98), snowCol * 1.06, 0.48);
          diffuseColor.rgb = mix(rockCol, finalSnow, snowMask);
        }`,
      );
  };

  const mountainRangeMesh = new THREE.Mesh(mountainRangeGeo, mountainMat);
  mountainRangeMesh.receiveShadow = false;
  mountainRangeMesh.castShadow = false;
  root.add(mountainRangeMesh);

  // =========================================================================
  // 10. HANGING BLUE ICICLES (~115) & ALPINE ROCKY CRAGS (~85)
  // =========================================================================
  const icicleSpecs: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    // Skip cardinal stair openings so icicles don't intersect stair sides weirdly
    const deg = ((THREE.MathUtils.radToDeg(ang) % 90) + 90) % 90;
    if (deg < 10 || deg > 80) continue;
    icicleSpecs.push([
      Math.cos(ang) * (plazaR + 1.9),
      plazaY - 2.6,
      Math.sin(ang) * (plazaR + 1.9),
      1.7 + rand() * 1.8,
    ]);
  }
  for (const b of ICE_VALLEY_BRIDGES) {
    for (let i = -4; i <= 4; i++) {
      for (const side of [-1, 1]) {
        const wp = localToWorld(b.cx, b.cz, b.rotY, i * (b.length * 0.095), side * (b.width * 0.5 + 0.35));
        icicleSpecs.push([wp.x, b.deckY - 1.9, wp.z, 1.4 + rand() * 1.6]);
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    icicleSpecs.push([84.2, 9.2, 23.5 + i * 1.15, 1.8 + rand() * 1.9]);
  }

  const icicleGeo = track(new THREE.ConeGeometry(0.55, 3.6, 5));
  icicleGeo.rotateX(Math.PI);
  const icicleInst = new THREE.InstancedMesh(icicleGeo, icicleMat, icicleSpecs.length);
  const icDummy = new THREE.Object3D();
  for (let i = 0; i < icicleSpecs.length; i++) {
    const [ix, iy, iz, s] = icicleSpecs[i];
    icDummy.position.set(ix, iy, iz);
    icDummy.rotation.set(0, rand() * Math.PI * 2, 0);
    icDummy.scale.set(s * 0.85, s, s * 0.85);
    icDummy.updateMatrix();
    icicleInst.setMatrixAt(i, icDummy.matrix);
  }
  icicleInst.instanceMatrix.needsUpdate = true;
  root.add(icicleInst);

  // Alpine rock crags scattered only on non-walkable peaks & abyss edges (strictly away from paths!)
  const rockGeo = track(new THREE.DodecahedronGeometry(1.0, 0));
  const rockCount = 65;
  const rockInst = new THREE.InstancedMesh(rockGeo, cliffRockMat, rockCount);
  let rPlaced = 0;
  for (let i = 0; i < 650 && rPlaced < rockCount; i++) {
    const x = (rand() - 0.5) * 440;
    const z = (rand() - 0.5) * 440;
    if (isInsideAnyPlateau(x, z, 6.0)) continue;
    if (isInsideAnyBridge(x, z, 6.5, 6.5)) continue;
    if (minDistToIceTrails(x, z) < 16.0) continue;
    const s = 2.8 + rand() * 5.2;
    const ry = getIceValleyGroundHeight(x, z);
    if (ry < ICE_VALLEY_ABYSS_WATER_Y - 2.0) {
      icDummy.position.set(x, ICE_VALLEY_ABYSS_WATER_Y - 0.6, z);
    } else {
      icDummy.position.set(x, ry + s * 0.15, z);
    }
    icDummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    icDummy.scale.set(s * 1.25, s * 0.85, s * 1.1);
    icDummy.updateMatrix();
    rockInst.setMatrixAt(rPlaced++, icDummy.matrix);
  }
  rockInst.count = rPlaced;
  rockInst.instanceMatrix.needsUpdate = true;
  root.add(rockInst);

  // =========================================================================
  // 11. DRIFTING SNOWFALL ACROSS THE 500x500 VALLEY
  // =========================================================================
  const snowCount = 540;
  const snowPos = new Float32Array(snowCount * 3);
  const snowSpeeds = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rand() - 0.5) * 420;
    snowPos[i * 3 + 1] = -8 + rand() * 92;
    snowPos[i * 3 + 2] = (rand() - 0.5) * 420;
    snowSpeeds[i] = 1.8 + rand() * 2.8;
  }
  const snowGeo = track(new THREE.BufferGeometry());
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = track(
    new THREE.PointsMaterial({
      map: textures.sparkSprite,
      color: 0xffffff,
      size: 0.62,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  root.add(snowPoints);

  track({
    dispose: () => {
      scene.remove(root);
    },
  });

  mergeStaticGroupByMaterial(root);

  return {
    update: (dt: number, sceneryClock: number, freezeScenery: boolean) => {
      if (freezeScenery) return;

      // Scroll waterfall cascading texture smoothly downward
      waterfallTex.offset.y = (sceneryClock * 0.85) % 1.0;

      // Animate soft volumetric ice-fire plumes & curling cold frost vapor
      for (let i = 0; i < fireParticles.length; i++) {
        const p = fireParticles[i];
        const age = (p.phase + sceneryClock * p.speed) % 1.0;
        const sway = Math.sin(sceneryClock * (p.isVapor ? 1.8 : 4.2) + p.phase * 18.0) * (p.isVapor ? 0.28 : 0.14);
        p.sprite.position.set(
          p.driftX * age + sway,
          p.originY + age * p.riseH,
          p.driftZ * age + Math.cos(sceneryClock * 3.1 + p.phase * 14.0) * 0.12,
        );
        const s = p.isVapor
          ? p.baseScale * (0.65 + age * 1.15)
          : p.baseScale * (1.0 - age * 0.62) * (0.9 + Math.sin(age * Math.PI) * 0.42);
        p.sprite.scale.set(s, s * (p.isVapor ? 0.88 : 1.32), 1);
        const mat = p.sprite.material as THREE.SpriteMaterial;
        const fade = Math.sin(age * Math.PI);
        mat.opacity = p.isVapor ? fade * 0.34 : fade * 0.86;
      }

      // Pulse ice-fire cauldron cores & bridge lantern wisps
      for (let i = 0; i < wispPulses.length; i++) {
        const w = wispPulses[i];
        const pulse = 0.88 + Math.sin(sceneryClock * 7.8 + w.phase) * 0.12 + Math.sin(sceneryClock * 13.3 + w.phase * 1.7) * 0.05;
        w.core.scale.set(w.baseCore * pulse, w.baseCore * pulse * 1.06, 1);
        w.halo.scale.set(w.baseHalo * (0.92 + (pulse - 0.88) * 1.2), w.baseHalo * (0.92 + (pulse - 0.88) * 1.2), 1);
      }

      // Animate soft rising waterfall plunge mist
      for (let i = 0; i < waterfallMistParticles.length; i++) {
        const m = waterfallMistParticles[i];
        const age = (m.phase * 0.15 + sceneryClock * 0.24) % 1.0;
        m.sprite.position.set(
          m.baseX + Math.sin(sceneryClock * 0.9 + m.phase) * 1.2,
          m.baseY + age * 7.2,
          m.baseZ + Math.cos(sceneryClock * 0.8 + m.phase) * 1.1,
        );
        const s = m.baseScale * (0.72 + age * 0.85);
        m.sprite.scale.set(s, s * 0.72, 1);
        (m.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(age * Math.PI) * 0.44;
      }

      const posArr = (snowGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
      const sway = Math.sin(sceneryClock * 0.38) * dt * 1.25;
      for (let i = 0; i < snowCount; i++) {
        const o = i * 3;
        posArr[o] += sway;
        posArr[o + 1] -= snowSpeeds[i] * dt;
        if (posArr[o + 1] < -10) posArr[o + 1] = 84;
        if (posArr[o] > 210) posArr[o] = -210;
        else if (posArr[o] < -210) posArr[o] = 210;
      }
      snowGeo.attributes.position.needsUpdate = true;
    },
  };
}
