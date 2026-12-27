import * as THREE from 'three';
import { mergeStaticGroupByMaterial } from '../performanceOptimizer';
import { createBannerNameplateTexture } from '../nameplateRenderer';
import { getStaminaRiverCenterX, groundHeightAt, loadTerrainTileTexture } from '../terrain';
import type { ProceduralTexturePack } from '../textures';
import { createUltraVillageTextures, type UltraVillageTexturePack } from './staminaVillageMaterials';
import { createVillagePropKit, type VillagePropKit } from './staminaVillageProps';
import type { TorchClusterController } from './torchEffect';
import type {
  MiningOreRuntime,
  TrackDisposableFn,
  WalkablePlatform,
  WorldCollider,
} from './types';

export interface StaminaVillageMaterials {
  stoneMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  timberMat: THREE.MeshStandardMaterial;
  plasterMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  slateMat: THREE.MeshStandardMaterial;
  windowGlowMat: THREE.MeshStandardMaterial;
  darkRockMat: THREE.MeshStandardMaterial;
  mountainCliffMat: THREE.MeshStandardMaterial;
  ironMat: THREE.MeshStandardMaterial;
  lanternGlowMat: THREE.MeshStandardMaterial;
  coalEmberMat: THREE.MeshStandardMaterial;
}

export interface StaminaVillageController {
  update: (dt: number, sceneryClock: number, freezeScenery: boolean) => void;
}

// Expanded 96m Stamina Village zone coordinates — zero overlaps between cliffs, river, bridges, waterwheel, roads, or buildings!
export const STAMINA_VILLAGE_ZONES = {
  mine: { x: 49.0, z: -24.0, w: 29.0, d: 24.0, topY: 4.2 },
  chief: { x: 0.0, z: -36.0, w: 34.0, d: 22.0, topY: 3.8 },
  skill: { x: -46.0, z: -18.0, w: 28.0, d: 22.0, topY: 3.2 },
  blacksmith: { x: 42.5, z: 16.0 },
  store: { x: -10.5, z: 4.5 },
  campsite: { x: 9.5, z: 28.0 },
} as const;

interface UltraMaterialSet {
  plaster: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  roofBlueSlate: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  masonry: THREE.MeshStandardMaterial;
  cliff: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  window: THREE.MeshStandardMaterial;
  lanternAmber: THREE.MeshStandardMaterial;
  coal: THREE.MeshStandardMaterial;
  awningRed: THREE.MeshStandardMaterial;
  awningBlue: THREE.MeshStandardMaterial;
  tentCanvas: THREE.MeshStandardMaterial;
  banner: THREE.MeshStandardMaterial;
  shieldCrest: THREE.MeshStandardMaterial;
  rug: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  grassTop: THREE.MeshStandardMaterial;
  dirtTop: THREE.MeshStandardMaterial;
  mineTerrace: THREE.MeshStandardMaterial;
  penGround: THREE.MeshStandardMaterial;
  leafMat: THREE.MeshStandardMaterial;
  leafLightMat: THREE.MeshStandardMaterial;
  cropHeartMat: THREE.MeshStandardMaterial;
  flowerGold: THREE.MeshStandardMaterial;
  flowerRed: THREE.MeshStandardMaterial;
  flowerCream: THREE.MeshStandardMaterial;
}

function buildUltraMaterials(
  uTex: UltraVillageTexturePack,
  baseTextures: ProceduralTexturePack,
  baseMats: StaminaVillageMaterials,
  track: TrackDisposableFn,
): UltraMaterialSet {
  return {
    plaster: track(
      new THREE.MeshStandardMaterial({
        map: uTex.plasterColor,
        bumpMap: uTex.plasterBump,
        bumpScale: 0.24,
        color: 0xf4eee3,
        roughness: 0.94,
        metalness: 0.01,
      }),
    ),
    roof: track(
      new THREE.MeshStandardMaterial({
        map: uTex.roofColor,
        bumpMap: uTex.roofBump,
        bumpScale: 0.42,
        roughness: 0.84,
        metalness: 0.06,
      }),
    ),
    roofBlueSlate: track(
      new THREE.MeshStandardMaterial({
        map: uTex.roofBlueSlateColor,
        bumpMap: uTex.roofBump,
        bumpScale: 0.46,
        roughness: 0.72,
        metalness: 0.14,
      }),
    ),
    slate: track(
      new THREE.MeshStandardMaterial({
        map: uTex.roofColor,
        bumpMap: uTex.roofBump,
        bumpScale: 0.28,
        color: 0x6b7280,
        roughness: 0.72,
        metalness: 0.18,
      }),
    ),
    masonry: track(
      new THREE.MeshStandardMaterial({
        map: uTex.masonryColor,
        bumpMap: uTex.masonryBump,
        bumpScale: 0.36,
        roughness: 0.88,
        metalness: 0.04,
      }),
    ),
    cliff: track(
      new THREE.MeshStandardMaterial({
        map: uTex.cliffColor,
        bumpMap: uTex.cliffBump,
        bumpScale: 0.48,
        color: 0xffffff,
        roughness: 0.93,
        metalness: 0.03,
      }),
    ),
    timber: track(
      new THREE.MeshStandardMaterial({
        map: uTex.timberColor,
        bumpMap: uTex.timberBump,
        bumpScale: 0.3,
        color: 0xe2ccb0,
        roughness: 0.85,
        metalness: 0.02,
      }),
    ),
    wood: track(
      new THREE.MeshStandardMaterial({
        map: uTex.woodFloorColor,
        bumpMap: uTex.woodFloorBump,
        bumpScale: 0.26,
        color: 0xf4eadc,
        roughness: 0.82,
        metalness: 0.02,
      }),
    ),
    iron: baseMats.ironMat,
    window: track(
      new THREE.MeshStandardMaterial({
        map: uTex.windowColor,
        emissiveMap: uTex.windowEmissive,
        emissive: 0xd99442,
        emissiveIntensity: 0.56,
        roughness: 0.28,
        metalness: 0.34,
      }),
    ),
    lanternAmber: track(
      new THREE.MeshStandardMaterial({
        color: 0xffe4b5,
        emissive: 0xff9a2e,
        emissiveIntensity: 1.9,
        roughness: 0.18,
      }),
    ),
    coal: baseMats.coalEmberMat,
    awningRed: track(
      new THREE.MeshStandardMaterial({
        map: uTex.awningRed,
        bumpMap: uTex.plasterBump,
        bumpScale: 0.05,
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
    awningBlue: track(
      new THREE.MeshStandardMaterial({
        map: uTex.awningBlue,
        bumpMap: uTex.plasterBump,
        bumpScale: 0.05,
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
    tentCanvas: track(
      new THREE.MeshStandardMaterial({
        map: uTex.canvasTent,
        bumpMap: uTex.plasterBump,
        bumpScale: 0.07,
        roughness: 0.95,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
    banner: track(
      new THREE.MeshStandardMaterial({
        map: uTex.bannerCloth,
        roughness: 0.84,
        metalness: 0.04,
        side: THREE.DoubleSide,
      }),
    ),
    shieldCrest: track(
      new THREE.MeshStandardMaterial({
        map: uTex.shieldCrest,
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.48,
        metalness: 0.28,
        side: THREE.DoubleSide,
      }),
    ),
    rug: track(
      new THREE.MeshStandardMaterial({
        map: uTex.rugCloth,
        roughness: 0.94,
        metalness: 0.01,
      }),
    ),
    soil: track(
      new THREE.MeshStandardMaterial({
        map: uTex.soilColor,
        bumpMap: uTex.soilBump,
        bumpScale: 0.42,
        color: 0xa6896b,
        roughness: 0.96,
      }),
    ),
    grassTop: track(
      new THREE.MeshStandardMaterial({
        map: uTex.terraceGrassColor,
        bumpMap: uTex.terraceGrassBump,
        bumpScale: 0.22,
        color: 0xdbe6cf,
        roughness: 0.94,
        metalness: 0.02,
      }),
    ),
    dirtTop: track(
      new THREE.MeshStandardMaterial({
        map: uTex.plasterColor,
        bumpMap: uTex.plasterBump,
        bumpScale: 0.26,
        color: 0x867056,
        roughness: 0.96,
        metalness: 0.01,
      }),
    ),
    mineTerrace: track(
      new THREE.MeshStandardMaterial({
        map: uTex.mineTerraceColor,
        bumpMap: uTex.mineTerraceBump,
        bumpScale: 0.34,
        color: 0xc2b8a8,
        roughness: 0.95,
        metalness: 0.02,
      }),
    ),
    penGround: track(
      new THREE.MeshStandardMaterial({
        map: uTex.penGroundColor,
        bumpMap: uTex.penGroundBump,
        bumpScale: 0.32,
        roughness: 0.97,
        metalness: 0.01,
      }),
    ),
    leafMat: track(
      new THREE.MeshStandardMaterial({
        color: 0x3b582c,
        roughness: 0.93,
      }),
    ),
    leafLightMat: track(
      new THREE.MeshStandardMaterial({
        color: 0x4f6d38,
        roughness: 0.91,
      }),
    ),
    cropHeartMat: track(
      new THREE.MeshStandardMaterial({
        color: 0x6f874a,
        roughness: 0.88,
      }),
    ),
    flowerGold: track(new THREE.MeshStandardMaterial({ color: 0xc99f3f, roughness: 0.78 })),
    flowerRed: track(new THREE.MeshStandardMaterial({ color: 0x99352e, roughness: 0.8 })),
    flowerCream: track(new THREE.MeshStandardMaterial({ color: 0xd9cdb4, roughness: 0.8 })),
  };
}

/**
 * Multi-octave FBM realistic GLSL water shader with turquoise-emerald depth gradient,
 * organic flowing ripples, caustic sparkles, soft shoreline foam, and sunlit Fresnel glint.
 */
function createUltraWaterShader(
  isWaterfall: boolean,
  track: TrackDisposableFn,
): { material: THREE.ShaderMaterial; timeUniform: { value: number } } {
  const timeUniform = { value: 0 };
  const material = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: timeUniform,
        uIsWaterfall: { value: isWaterfall ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uIsWaterfall;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          if (uIsWaterfall < 0.5) {
            // Pin riverbanks flush (0 motion at uv.x = 0 or 1), smooth flowing swell in center
            float bankMask = sin(uv.x * 3.14159265);
            float swell =
              sin(p.z * 0.52 - uTime * 2.1 + p.x * 0.35) * 0.028 +
              cos(p.x * 1.15 + uTime * 1.6 - p.z * 0.38) * 0.016 +
              sin((p.x + p.z) * 0.95 - uTime * 2.65) * 0.010;
            p.y += swell * bankMask;
          }
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIsWaterfall;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        // Lightweight 3-octave rotated FBM (crisper & faster per pixel on mobile GPUs)
        float fbm3(vec2 p) {
          float v = 0.0;
          float a = 0.54;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 3; i++) {
            v += a * vnoise(p);
            p = m * p * 2.04;
            a *= 0.48;
          }
          return v;
        }
        float waveHeight(vec2 wp, float t) {
          float w1 = fbm3(wp * 0.48 + vec2(0.08 * t, -0.58 * t));
          float w2 = fbm3(wp * 0.92 + vec2(-0.22 * t, -0.84 * t) + vec2(w1 * 0.45));
          float ripple = sin(wp.x * 2.6 + wp.y * 1.4 - t * 2.4) * 0.035
                       + cos(wp.x * 1.9 - wp.y * 2.9 - t * 2.0) * 0.025;
          return w1 * 0.55 + w2 * 0.45 + ripple;
        }

        void main() {
          if (uIsWaterfall > 0.5) {
            float flow = uTime * 2.85;
            float s1 = fbm3(vec2(vUv.x * 10.5, vUv.y * 2.4 - flow));
            float s2 = fbm3(vec2(vUv.x * 19.0 + 3.7, vUv.y * 4.2 - flow * 1.55));
            float ribbon = smoothstep(0.30, 0.82, s1 * 0.58 + s2 * 0.42);
            float microStreak = smoothstep(0.45, 0.88, vnoise(vec2(vUv.x * 32.0, vUv.y * 6.0 - flow * 2.1)));
            float crest = smoothstep(0.72, 1.0, vUv.y) * 0.85 + smoothstep(0.0, 0.28, vUv.y) * 0.95;
            float sideFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(0.0, 0.14, 1.0 - vUv.x);

            vec3 deepFall = vec3(0.09, 0.34, 0.48);
            vec3 brightFall = vec3(0.28, 0.68, 0.78);
            vec3 mistCol = vec3(0.92, 0.97, 1.0);
            vec3 col = mix(deepFall, brightFall, ribbon);
            col = mix(col, mistCol, clamp(ribbon * 0.55 + microStreak * 0.35 + crest * 0.68, 0.0, 1.0));
            float alpha = clamp((0.72 + ribbon * 0.22 + crest * 0.32) * sideFade, 0.0, 0.95);
            gl_FragColor = vec4(col, alpha);
            return;
          }

          // Dual-sample analytic gradient normal for crisp moving light reflections
          vec2 wp = vWorldPos.xz;
          float eps = 0.22;
          float hC = waveHeight(wp, uTime);
          float hX = waveHeight(wp + vec2(eps, 0.0), uTime);
          float hZ = waveHeight(wp + vec2(0.0, eps), uTime);
          vec3 N = normalize(vec3((hC - hX) * 2.6, 1.0, (hC - hZ) * 2.6));

          // Crisp intersecting caustic lattice (fast trigonometric + noise warp)
          vec2 cp = wp * 0.82 + vec2(hC * 0.65, -uTime * 0.34);
          float c1 = abs(sin(cp.x * 2.4 + cos(cp.y * 2.1 + uTime * 1.1)));
          float c2 = abs(sin(cp.y * 2.8 - cos(cp.x * 2.3 - uTime * 0.95)));
          float caustic = pow(clamp(1.0 - min(c1, c2), 0.0, 1.0), 4.2);

          float bankDist = abs(vUv.x - 0.5) * 2.0;
          float shoreFade = smoothstep(1.0, 0.80, bankDist);
          float depthT = clamp(1.0 - pow(bankDist, 1.35), 0.0, 1.0);

          // Layered animated shoreline foam & gentle lapping line
          float foamNoise = fbm3(vec2(wp.x * 2.3, wp.y * 2.3 - uTime * 0.72));
          float lapWave = sin(bankDist * 18.0 - uTime * 2.4 + foamNoise * 3.8) * 0.5 + 0.5;
          float shoreFoam = smoothstep(0.68, 0.94, bankDist + (foamNoise - 0.44) * 0.34);
          float lapLine = smoothstep(0.76, 0.92, bankDist) * smoothstep(0.72, 0.96, lapWave) * 0.45;

          vec3 shallowCol = vec3(0.18, 0.54, 0.56);
          vec3 midCol = vec3(0.07, 0.33, 0.44);
          vec3 deepCol = vec3(0.03, 0.16, 0.28);
          vec3 skyHorizon = vec3(0.76, 0.89, 0.96);
          vec3 skyZenith = vec3(0.32, 0.58, 0.82);
          vec3 foamCol = vec3(0.94, 0.98, 1.0);

          vec3 water = mix(shallowCol, midCol, smoothstep(0.0, 0.55, depthT));
          water = mix(water, deepCol, smoothstep(0.45, 1.0, depthT));

          // Sunlit underwater caustics strongest in shallow edges
          water += vec3(0.42, 0.76, 0.78) * caustic * mix(0.68, 0.26, depthT);

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndv = max(dot(viewDir, N), 0.0);
          // Physical Schlick Fresnel (F0 = 0.02 for clear freshwater)
          float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 4.0);
          vec3 reflDir = reflect(-viewDir, N);
          vec3 skyRefl = mix(skyHorizon, skyZenith, clamp(reflDir.y * 1.4, 0.0, 1.0));
          water = mix(water, skyRefl, clamp(fresnel * 0.82, 0.06, 0.76));

          // Dual-lobe sunlit specular: broad golden sheen + sharp sparkling glints
          vec3 sunDir = normalize(vec3(0.48, 0.72, 0.32));
          vec3 halfV = normalize(sunDir + viewDir);
          float ndh = max(dot(N, halfV), 0.0);
          float specBroad = pow(ndh, 32.0) * 0.28;
          float specSharp = pow(ndh, 192.0) * 1.85;
          water += vec3(1.0, 0.95, 0.82) * (specBroad + specSharp);

          // Combine natural shoreline foam + gentle ripple lapping
          float totalFoam = clamp(shoreFoam * 0.72 + lapLine * (1.0 - bankDist * 0.15), 0.0, 0.9);
          water = mix(water, foamCol, totalFoam);

          float alpha = clamp(mix(0.62, 0.90, depthT * 0.45 + fresnel * 0.55) * shoreFade, 0.0, 0.94);
          gl_FragColor = vec4(water, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  return { material, timeUniform };
}

function addBoxWallColliders(
  colliders: WorldCollider[],
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  maxY: number,
  spacing = 1.45,
  gapCheck?: (wx: number, wz: number) => boolean,
): void {
  const pushEdge = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const wx = THREE.MathUtils.lerp(ax, bx, f);
      const wz = THREE.MathUtils.lerp(az, bz, f);
      if (gapCheck && gapCheck(wx, wz)) continue;
      colliders.push({ x: wx, z: wz, radius: 1.05, maxY });
    }
  };
  pushEdge(cx - halfW, cz - halfD, cx + halfW, cz - halfD);
  pushEdge(cx - halfW, cz + halfD, cx + halfW, cz + halfD);
  pushEdge(cx - halfW, cz - halfD, cx - halfW, cz + halfD);
  pushEdge(cx + halfW, cz - halfD, cx + halfW, cz + halfD);
}

/**
 * Generates an angular fractured granite cliff/boulder geometry using planar rock-shear cuts
 * and subtle multi-frequency displacement — zero round "clay-ball" meatballs!
 */
function createAngularRockGeometry(variant: number, track: TrackDisposableFn): THREE.BufferGeometry {
  const geo = track(new THREE.IcosahedronGeometry(1.0, 1));
  const pos = geo.attributes.position;
  // Deterministic cleavage plane normals simulating natural split granite faces
  const planes: Array<[number, number, number, number]> =
    variant === 0
      ? [
          [0.85, 0.25, 0.45, 0.78],
          [-0.75, 0.3, 0.55, 0.8],
          [0.15, 0.94, 0.2, 0.7],
          [-0.2, -0.95, 0.1, 0.68],
          [0.2, 0.15, -0.95, 0.76],
          [-0.3, 0.2, 0.9, 0.78],
        ]
      : variant === 1
        ? [
            [0.92, 0.18, -0.35, 0.74],
            [-0.82, 0.35, -0.45, 0.78],
            [-0.08, 0.96, -0.25, 0.64],
            [0.1, -0.95, 0.2, 0.72],
            [0.55, 0.22, 0.8, 0.75],
            [-0.5, 0.12, 0.84, 0.78],
          ]
        : [
            [0.7, 0.42, 0.58, 0.72],
            [-0.68, 0.22, -0.7, 0.76],
            [0.22, 0.93, -0.28, 0.58],
            [0.0, -0.98, 0.0, 0.65],
            [-0.92, 0.1, 0.38, 0.82],
            [0.35, -0.15, -0.92, 0.74],
          ];

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    // Slice rock along natural fracture planes
    for (let p = 0; p < planes.length; p++) {
      const [nx, ny, nz, d] = planes[p];
      const dot = vx * nx + vy * ny + vz * nz;
      if (dot > d) {
        const push = (dot - d) * 0.88;
        vx -= nx * push;
        vy -= ny * push;
        vz -= nz * push;
      }
    }

    // Subtle organic surface roughness & natural wider seated base
    const chip =
      Math.sin(vx * 4.7 + vy * 3.1 + variant) * 0.07 +
      Math.cos(vz * 5.2 - vx * 2.9) * 0.06;
    const baseFlare = vy < -0.1 ? 1.0 + Math.min(0.28, (-vy - 0.1) * 0.32) : 1.0;
    pos.setXYZ(i, vx * (1.0 + chip) * baseFlare, vy * (1.0 + chip * 0.65), vz * (1.0 + chip) * baseFlare);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Dresses the perimeter of an elevated cliff terrace with natural asymmetric fractured granite
 * buttresses, stepped base talus stones, and mossy ledge shrubs — NO identical meatballs lined in a row!
 */
function dressOrganicCliffRim(
  parent: THREE.Group,
  mats: UltraMaterialSet,
  track: TrackDisposableFn,
  cx: number,
  cz: number,
  w: number,
  d: number,
  topY: number,
  skipGap: (wx: number, wz: number) => boolean,
  colliders?: WorldCollider[],
): void {
  const geos = [
    createAngularRockGeometry(0, track),
    createAngularRockGeometry(1, track),
    createAngularRockGeometry(2, track),
  ];
  const cliffSlate = track(
    mats.cliff.clone(),
  );
  cliffSlate.color.setHex(0xb8bec2);
  const cliffWarm = track(
    mats.cliff.clone(),
  );
  cliffWarm.color.setHex(0xc4b9a6);
  const cliffMats = [mats.cliff, cliffSlate, cliffWarm];

  const shrubGeo = track(new THREE.SphereGeometry(0.42, 6, 5));
  const sp = shrubGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const sx = sp.getX(i);
    const sy = sp.getY(i);
    const sz = sp.getZ(i);
    const lump = 0.88 + Math.sin(sx * 5.1 + sz * 4.3) * 0.16;
    sp.setXYZ(i, sx * lump * 1.25, sy * lump * 0.65, sz * lump);
  }
  shrubGeo.computeVertexNormals();

  const hash = (n: number) => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return v - Math.floor(v);
  };

  const placeButtressCluster = (wx: number, wz: number, outX: number, outZ: number, seed: number) => {
    if (skipGap(wx, wz)) return;
    const h1 = hash(seed * 1.7);
    const h2 = hash(seed * 3.1);
    const h3 = hash(seed * 5.3);

    // Tall primary fractured buttress recessed snugly INTO the cliff wall (never floating outward as a ball!)
    const main = new THREE.Mesh(geos[seed % 3], cliffMats[seed % 3]);
    const mainSx = 1.9 + h1 * 1.6;
    const mainSz = 1.55 + h2 * 1.25;
    const mainSy = topY * (0.58 + h3 * 0.22);
    const mainX = wx - outX * 0.55 + (h2 - 0.5) * 0.6;
    const mainZ = wz - outZ * 0.55 + (h1 - 0.5) * 0.6;
    main.position.set(mainX, mainSy * 0.62 - 0.18, mainZ);
    main.scale.set(
      Math.abs(outX) > 0.5 ? mainSz : mainSx,
      mainSy,
      Math.abs(outX) > 0.5 ? mainSx : mainSz,
    );
    main.rotation.set((h1 - 0.5) * 0.18, h2 * Math.PI * 2, (h3 - 0.5) * 0.18);
    main.castShadow = true;
    main.receiveShadow = true;
    parent.add(main);

    if (colliders) {
      colliders.push({
        x: mainX + outX * 0.2,
        z: mainZ + outZ * 0.2,
        radius: Math.max(0.95, Math.min(mainSx, mainSz) * 0.68),
        maxY: topY + 0.25,
      });
    }

    // Low angular talus shelf rock hugging the base seam where cliff meets grass
    if (h1 > 0.24) {
      const talus = new THREE.Mesh(geos[(seed + 1) % 3], cliffMats[(seed + 2) % 3]);
      const ts = 0.72 + h2 * 0.92;
      const tx = wx + outX * (0.55 + h3 * 0.55);
      const tz = wz + outZ * (0.55 + h3 * 0.55);
      talus.position.set(tx, ts * 0.34 - 0.08, tz);
      talus.scale.set(ts * 1.35, ts * 0.58, ts * 1.15);
      talus.rotation.set((h2 - 0.5) * 0.22, h3 * Math.PI * 2, (h1 - 0.5) * 0.22);
      talus.castShadow = true;
      talus.receiveShadow = true;
      parent.add(talus);

      if (colliders && ts > 0.82) {
        colliders.push({
          x: tx,
          z: tz,
          radius: Math.max(0.62, ts * 0.72),
          maxY: ts * 0.95 + 0.4,
        });
      }
    }

    // Small wild mossy fern/shrub tuft tucked along cliff crevice
    if (h3 > 0.42) {
      const shrub = new THREE.Mesh(shrubGeo, mats.leafMat);
      shrub.position.set(wx + outX * 0.88 + (h1 - 0.5) * 1.1, 0.24, wz + outZ * 0.88 + (h2 - 0.5) * 1.1);
      shrub.scale.setScalar(0.85 + h1 * 0.65);
      shrub.rotation.y = h2 * Math.PI * 2;
      shrub.receiveShadow = true;
      parent.add(shrub);
    }
  };

  let s = 11;
  // Wide organic spacing to keep cliff faces crisp & mobile-light
  let x = cx - w * 0.51;
  while (x <= cx + w * 0.51) {
    placeButtressCluster(x, cz + d * 0.505, 0, 1, s++);
    placeButtressCluster(x, cz - d * 0.505, 0, -1, s++);
    x += 4.6 + hash(s * 2.1) * 2.4;
  }
  let z = cz - d * 0.46;
  while (z <= cz + d * 0.46) {
    placeButtressCluster(cx - w * 0.505, z, -1, 0, s++);
    placeButtressCluster(cx + w * 0.505, z, 1, 0, s++);
    z += 4.8 + hash(s * 2.9) * 2.5;
  }
}

function buildSwallowtailBanner(
  parent: THREE.Group,
  mats: UltraMaterialSet,
  track: TrackDisposableFn,
  x: number,
  y: number,
  z: number,
  rotY = 0,
): THREE.Mesh {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.068, 3.6, 8)), mats.timber);
  pole.position.y = 1.8;
  pole.castShadow = true;
  const finial = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.28, 6)), mats.iron);
  finial.position.y = 3.72;
  const crossBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 1.05, 6)), mats.timber);
  crossBar.rotation.z = Math.PI * 0.5;
  crossBar.position.set(0, 3.28, 0.14);
  g.add(pole, finial, crossBar);

  // Swallowtail heraldic banner shape
  const sh = new THREE.Shape();
  sh.moveTo(-0.44, 0);
  sh.lineTo(0.44, 0);
  sh.lineTo(0.44, -1.65);
  sh.lineTo(0, -1.25);
  sh.lineTo(-0.44, -1.65);
  sh.closePath();
  const geo = track(new THREE.ShapeGeometry(sh));
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) + 0.44) / 0.88, (uv.getY(i) + 1.65) / 1.65);
  }
  const cloth = new THREE.Mesh(geo, mats.banner);
  cloth.position.set(0, 3.26, 0.16);
  cloth.castShadow = true;
  g.add(cloth);
  return cloth;
}

/**
 * High-detail composite medieval half-timbered cottage with dressed stone base,
 * weathered plaster upper story, overhanging Tudor beams, scalloped shingle roof + bargeboards,
 * leaded diamond-pane recessed windows with shutters & flowerboxes, oak porch & stone chimney.
 */
interface ChimneySmokeEntry {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  rotBase: number;
  rotDir: number;
}

function createChimneySmokeTexture(track: TrackDisposableFn): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const lobes: ReadonlyArray<[number, number, number, number]> = [
    [128, 128, 98, 0.34],
    [104, 118, 66, 0.24],
    [152, 122, 62, 0.22],
    [122, 152, 64, 0.22],
    [136, 98, 56, 0.2],
  ];
  for (const [lx, ly, lr, alpha] of lobes) {
    const g = ctx.createRadialGradient(lx, ly, lr * 0.08, lx, ly, lr);
    g.addColorStop(0.0, `rgba(244, 247, 251, ${alpha})`);
    g.addColorStop(0.38, `rgba(234, 239, 245, ${alpha * 0.58})`);
    g.addColorStop(0.74, `rgba(222, 229, 237, ${alpha * 0.16})`);
    g.addColorStop(1.0, 'rgba(222, 229, 237, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  track(tex);
  return tex;
}

function applyWorldBoxWoodUVs(geo: THREE.BufferGeometry, tileMeters = 2.2): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!pos || !nrm || !uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, px / tileMeters + 0.5, pz / tileMeters + 0.5);
    } else if (nx > 0.5) {
      uv.setXY(i, pz / tileMeters + 0.5, py / tileMeters + 0.5);
    } else {
      uv.setXY(i, px / tileMeters + 0.5, py / tileMeters + 0.5);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function applyVerticalPostBoxUVs(
  geo: THREE.BufferGeometry,
  uTileMeters = 1.5,
  vTileMeters = 2.2,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!pos || !nrm || !uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, px / uTileMeters + 0.5, pz / uTileMeters + 0.5);
    } else if (nx > 0.5) {
      uv.setXY(i, pz / uTileMeters + 0.5, py / vTileMeters + 0.5);
    } else {
      uv.setXY(i, px / uTileMeters + 0.5, py / vTileMeters + 0.5);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function buildUltraMedievalHouse(
  parent: THREE.Group,
  mats: UltraMaterialSet,
  track: TrackDisposableFn,
  opts: {
    x: number;
    y: number;
    z: number;
    rotY: number;
    width?: number;
    depth?: number;
    height?: number;
    scale?: number;
    withAwning?: boolean;
    awningMat?: THREE.Material;
    withDormer?: boolean;
    useBlueSlate?: boolean;
    withShieldCrest?: boolean;
    withLWing?: boolean;
    chimneySmokeList?: ChimneySmokeEntry[];
    smokeTex?: THREE.Texture;
    colliders?: WorldCollider[];
    maxY?: number;
  },
): THREE.Group {
  const roofShingleMat = opts.useBlueSlate ? mats.roofBlueSlate : mats.roof;
  const g = new THREE.Group();
  const s = opts.scale ?? 1.0;
  const w = opts.width ?? 6.4;
  const d = opts.depth ?? 5.4;
  const h = opts.height ?? 2.55;
  g.position.set(opts.x, opts.y, opts.z);
  g.rotation.y = opts.rotY;
  g.scale.setScalar(s);
  parent.add(g);

  // 1. Grounded Dressed Masonry Foundation & Lower Stone Story
  const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.85, 0.9, d + 0.85)), mats.masonry);
  plinth.position.y = -0.1;
  plinth.receiveShadow = true;
  const baseWall = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.16, 1.5, d + 0.16)), mats.masonry);
  baseWall.position.y = 1.05;
  baseWall.castShadow = true;
  baseWall.receiveShadow = true;
  g.add(plinth, baseWall);

  // 2. Slightly Overhanging (Jetty) Upper Half-Timbered Plaster Story + Gable
  const uW = w + 0.44;
  const uD = d + 0.36;
  const upperBody = new THREE.Mesh(track(new THREE.BoxGeometry(uW, h, uD)), mats.plaster);
  upperBody.position.y = 1.8 + h * 0.5;
  upperBody.castShadow = true;
  upperBody.receiveShadow = true;
  g.add(upperBody);

  const gableH = 2.75;
  const gShape = new THREE.Shape();
  gShape.moveTo(-uW * 0.5, 0);
  gShape.lineTo(0, gableH);
  gShape.lineTo(uW * 0.5, 0);
  gShape.closePath();
  const gableGeo = track(new THREE.ExtrudeGeometry(gShape, { depth: uD, bevelEnabled: false }));
  gableGeo.translate(0, 0, -uD * 0.5);
  const gable = new THREE.Mesh(gableGeo, mats.plaster);
  gable.position.y = 1.8 + h;
  gable.castShadow = true;
  gable.receiveShadow = true;
  g.add(gable);

  // 3. Structural Oak Half-Timber Posts, Belt Beams & Tudor Braces
  const postGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.24, h + 1.65, 0.24)));
  for (const cx of [-uW * 0.5, uW * 0.5]) {
    for (const cz of [-uD * 0.5, uD * 0.5]) {
      const p = new THREE.Mesh(postGeo, mats.timber);
      p.position.set(cx, 1.0 + (h + 1.65) * 0.5, cz);
      p.castShadow = true;
      g.add(p);
    }
  }
  const midBelt = new THREE.Mesh(track(new THREE.BoxGeometry(uW + 0.3, 0.22, uD + 0.3)), mats.timber);
  midBelt.position.y = 1.8;
  const eavesBelt = new THREE.Mesh(track(new THREE.BoxGeometry(uW + 0.34, 0.22, uD + 0.34)), mats.timber);
  eavesBelt.position.y = 1.8 + h;
  g.add(midBelt, eavesBelt);

  const braceGeo = track(new THREE.BoxGeometry(0.14, 1.5, 0.16));
  for (const side of [-1, 1]) {
    for (const zf of [-uD * 0.5 - 0.04, uD * 0.5 + 0.04]) {
      const brace = new THREE.Mesh(braceGeo, mats.timber);
      brace.position.set(side * (uW * 0.36), 1.8 + h * 0.5, zf);
      brace.rotation.z = side * 0.58;
      g.add(brace);
    }
    const midStud = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, h, 0.22)), mats.timber);
    midStud.position.set(side * (uW * 0.5 + 0.02), 1.8 + h * 0.5, 0);
    g.add(midStud);
  }

  // 4. Steep Layered Shingle Roof + Ridge Cap + Ornate Bargeboards
  const slopeLen = Math.hypot(uW * 0.5, gableH) + 0.78;
  const slopeAng = Math.atan2(gableH, uW * 0.5);
  const roofGeo = track(new THREE.BoxGeometry(slopeLen, 0.26, uD + 1.15));
  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(roofGeo, roofShingleMat);
    slope.position.set(side * (uW * 0.268), 1.8 + h + gableH * 0.48, 0);
    slope.rotation.z = -side * slopeAng;
    slope.castShadow = true;
    slope.receiveShadow = true;
    g.add(slope);

    for (const bz of [-uD * 0.5 - 0.54, uD * 0.5 + 0.54]) {
      const barge = new THREE.Mesh(track(new THREE.BoxGeometry(slopeLen + 0.12, 0.24, 0.16)), mats.timber);
      barge.position.set(side * (uW * 0.268), 1.8 + h + gableH * 0.46, bz);
      barge.rotation.z = -side * slopeAng;
      g.add(barge);
    }
  }
  const ridge = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.42, 0.34, uD + 1.32)),
    opts.useBlueSlate ? mats.timber : mats.slate,
  );
  ridge.position.set(0, 1.8 + h + gableH + 0.1, 0);
  ridge.castShadow = true;
  g.add(ridge);

  // Optional side dormer roof gable for Chief Longhouse & larger cottages
  if (opts.withDormer) {
    const dBox = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.65, 2.0)), mats.plaster);
    dBox.position.set(-uW * 0.28, 1.8 + h + 1.35, uD * 0.26);
    const dRoof = new THREE.Mesh(track(new THREE.ConeGeometry(1.75, 1.25, 4)), roofShingleMat);
    dRoof.position.set(-uW * 0.28, 1.8 + h + 2.55, uD * 0.26);
    dRoof.rotation.y = Math.PI * 0.25;
    dRoof.castShadow = true;
    g.add(dBox, dRoof);
  }

  // Optional L-shaped manor wing with matching blue-slate gable roof (inspired by reference manor!)
  if (opts.withLWing) {
    const lw = Math.min(4.6, w * 0.46);
    const ld = Math.min(4.2, d * 0.62);
    const lx = w * 0.5 + lw * 0.42;
    const lz = -d * 0.12;
    const wBase = new THREE.Mesh(track(new THREE.BoxGeometry(lw, 1.9, ld)), mats.masonry);
    wBase.position.set(lx, 0.92, lz);
    wBase.castShadow = true;
    wBase.receiveShadow = true;
    const wUpper = new THREE.Mesh(track(new THREE.BoxGeometry(lw + 0.32, h * 0.92, ld + 0.28)), mats.plaster);
    wUpper.position.set(lx, 1.8 + h * 0.46, lz);
    wUpper.castShadow = true;
    wUpper.receiveShadow = true;
    const wBelt = new THREE.Mesh(track(new THREE.BoxGeometry(lw + 0.5, 0.22, ld + 0.46)), mats.timber);
    wBelt.position.set(lx, 1.8, lz);
    const wGableH = 2.05;
    const wShape = new THREE.Shape();
    wShape.moveTo(-(ld + 0.28) * 0.5, 0);
    wShape.lineTo(0, wGableH);
    wShape.lineTo((ld + 0.28) * 0.5, 0);
    wShape.closePath();
    const wGableGeo = track(new THREE.ExtrudeGeometry(wShape, { depth: lw + 0.32, bevelEnabled: false }));
    wGableGeo.rotateY(Math.PI * 0.5);
    wGableGeo.translate(-(lw + 0.32) * 0.5, 0, 0);
    const wGable = new THREE.Mesh(wGableGeo, mats.plaster);
    wGable.position.set(lx, 1.8 + h * 0.92, lz);
    wGable.castShadow = true;

    const wSlopeLen = Math.hypot((ld + 0.28) * 0.5, wGableH) + 0.65;
    const wSlopeAng = Math.atan2(wGableH, (ld + 0.28) * 0.5);
    for (const sSide of [-1, 1]) {
      const wr = new THREE.Mesh(track(new THREE.BoxGeometry(lw + 0.85, 0.24, wSlopeLen)), roofShingleMat);
      wr.position.set(lx, 1.8 + h * 0.92 + wGableH * 0.48, lz + sSide * ((ld + 0.28) * 0.26));
      wr.rotation.x = sSide * wSlopeAng;
      wr.castShadow = true;
      wr.receiveShadow = true;
      g.add(wr);
    }
    const wRidge = new THREE.Mesh(track(new THREE.BoxGeometry(lw + 0.98, 0.3, 0.34)), mats.timber);
    wRidge.position.set(lx, 1.8 + h * 0.92 + wGableH + 0.08, lz);
    const wWin = new THREE.Mesh(track(new THREE.PlaneGeometry(0.95, 1.0)), mats.window);
    wWin.position.set(lx, 1.8 + h * 0.48, lz + (ld + 0.34) * 0.5);
    const wWinF = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 1.2, 0.12)), mats.timber);
    wWinF.position.set(lx, 1.8 + h * 0.48, lz + (ld + 0.28) * 0.5);
    g.add(wBase, wUpper, wBelt, wGable, wRidge, wWinF, wWin);

    if (opts.colliders) {
      const cos = Math.cos(opts.rotY);
      const sin = Math.sin(opts.rotY);
      opts.colliders.push({
        x: opts.x + (lx * cos + lz * sin) * s,
        z: opts.z + (-lx * sin + lz * cos) * s,
        radius: 2.35 * s,
        maxY: opts.maxY,
      });
    }
  }

  // 5. Recessed Leaded Diamond-Pane Windows with Wooden Shutters & Flower Boxes
  const addWindow = (wx: number, wy: number, wz: number, wyaw = 0, withBox = true) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = wyaw;
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(1.16, 1.18, 0.12)), mats.timber);
    const pane = new THREE.Mesh(track(new THREE.PlaneGeometry(0.92, 0.94)), mats.window);
    pane.position.z = 0.068;
    const sill = new THREE.Mesh(track(new THREE.BoxGeometry(1.32, 0.14, 0.24)), mats.timber);
    sill.position.set(0, -0.58, 0.06);
    const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(1.32, 0.14, 0.22)), mats.timber);
    lintel.position.set(0, 0.58, 0.05);
    wg.add(frame, pane, sill, lintel);

    for (const side of [-1, 1]) {
      const shutter = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 1.0, 0.07)), mats.wood);
      shutter.position.set(side * 0.72, 0, 0.07);
      shutter.rotation.y = -side * 0.22;
      wg.add(shutter);
    }
    if (withBox) {
      const fBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.22, 0.28)), mats.wood);
      fBox.position.set(0, -0.68, 0.16);
      wg.add(fBox);
      for (const fx of [-0.34, 0, 0.34]) {
        const bush = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 6, 5)), mats.leafMat);
        bush.position.set(fx, -0.52, 0.18);
        const bloom = new THREE.Mesh(
          track(new THREE.SphereGeometry(0.06, 6, 5)),
          fx === 0 ? mats.flowerGold : mats.flowerRed,
        );
        bloom.position.set(fx, -0.42, 0.2);
        wg.add(bush, bloom);
      }
    }
    g.add(wg);
  };

  addWindow(-uW * 0.3, 1.8 + h * 0.52, uD * 0.5 + 0.04, 0, true);
  addWindow(uW * 0.3, 1.8 + h * 0.52, uD * 0.5 + 0.04, 0, true);
  addWindow(0, 1.8 + h + 0.96, uD * 0.5 + 0.04, 0, false);
  addWindow(-uW * 0.5 - 0.04, 1.8 + h * 0.52, 0, -Math.PI * 0.5, true);
  addWindow(uW * 0.5 + 0.04, 1.8 + h * 0.52, 0, Math.PI * 0.5, false);

  // 6. Studded Medieval Oak Door + Optional Arched Stone Surround & Heraldic Shield Crest
  const doorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 2.38, 0.28)), mats.timber);
  doorFrame.position.set(0, 1.48, d * 0.5 + 0.1);
  const door = new THREE.Mesh(track(new THREE.BoxGeometry(1.26, 2.12, 0.2)), mats.wood);
  door.position.set(0, 1.42, d * 0.5 + 0.18);
  g.add(doorFrame, door);
  for (const hy of [0.95, 1.9]) {
    const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.07, 0.24)), mats.iron);
    strap.position.set(-0.08, hy, d * 0.5 + 0.19);
    g.add(strap);
  }
  if (opts.withShieldCrest) {
    const archTrim = new THREE.Mesh(track(new THREE.TorusGeometry(0.84, 0.16, 6, 14, Math.PI)), mats.masonry);
    archTrim.position.set(0, 2.32, d * 0.5 + 0.16);
    const shield = new THREE.Mesh(track(new THREE.PlaneGeometry(0.86, 0.94)), mats.shieldCrest);
    shield.position.set(0, 3.22, uD * 0.5 + 0.16);
    const entryStep1 = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.2, 0.95)), mats.masonry);
    entryStep1.position.set(0, 0.1, d * 0.5 + 0.55);
    const entryStep2 = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 0.16, 0.55)), mats.masonry);
    entryStep2.position.set(0, 0.26, d * 0.5 + 0.32);
    g.add(archTrim, shield, entryStep1, entryStep2);
  }

  if (opts.withAwning && opts.awningMat) {
    const awn = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.82, 0.08, 2.05)), opts.awningMat);
    awn.position.set(0, 2.75, d * 0.5 + 1.05);
    awn.rotation.x = 0.34;
    awn.castShadow = true;
    g.add(awn);
    const awnPostGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.16, 2.45, 0.16)));
    for (const px of [-w * 0.36, w * 0.36]) {
      const p = new THREE.Mesh(awnPostGeo, mats.timber);
      p.position.set(px, 1.22, d * 0.5 + 1.85);
      p.castShadow = true;
      g.add(p);
    }
    const deck = new THREE.Mesh(
      applyWorldBoxWoodUVs(track(new THREE.BoxGeometry(w * 0.9, 0.22, 2.15)), 2.0),
      mats.wood,
    );
    deck.position.set(0, 0.11, d * 0.5 + 1.08);
    deck.receiveShadow = true;
    g.add(deck);
  } else {
    const porchRoof = new THREE.Mesh(track(new THREE.BoxGeometry(2.65, 0.18, 1.48)), roofShingleMat);
    porchRoof.position.set(0, 2.86, d * 0.5 + 0.72);
    porchRoof.rotation.x = 0.32;
    porchRoof.castShadow = true;
    g.add(porchRoof);
    const porchPostGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.16, 2.55, 0.16)));
    for (const px of [-1.06, 1.06]) {
      const p = new THREE.Mesh(porchPostGeo, mats.timber);
      p.position.set(px, 1.28, d * 0.5 + 1.28);
      p.castShadow = true;
      g.add(p);
    }
  }

  // Hanging wrought-iron porch lantern
  const hook = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.06, 0.42)), mats.iron);
  hook.position.set(1.12, 2.38, d * 0.5 + 1.25);
  const cage = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.1, 0.26, 6)), mats.lanternAmber);
  cage.position.set(1.12, 2.15, d * 0.5 + 1.38);
  const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.14, 6)), mats.iron);
  cap.position.set(1.12, 2.34, d * 0.5 + 1.38);
  g.add(hook, cage, cap);

  // 7. Stepped Stone Hearth Chimney + Soft Wispy Rising Smoke Plume
  const chX = uW * 0.42;
  const chZ = -uD * 0.26;
  const chBase = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, h + 1.95, 1.42)), mats.masonry);
  chBase.position.set(chX, (h + 1.95) * 0.5, chZ);
  chBase.castShadow = true;
  const chTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.04, 3.25, 1.04)), mats.masonry);
  chTop.position.set(chX, h + 2.9, chZ);
  chTop.castShadow = true;
  const chCrown = new THREE.Mesh(track(new THREE.BoxGeometry(1.26, 0.24, 1.26)), mats.slate);
  chCrown.position.set(chX, h + 4.55, chZ);
  const chPot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.3, 0.48, 8)), mats.roof);
  chPot.position.set(chX, h + 4.86, chZ);
  g.add(chBase, chTop, chCrown, chPot);

  if (opts.chimneySmokeList && opts.smokeTex) {
    const puffCount = 7;
    for (let i = 0; i < puffCount; i++) {
      const mat = track(
        new THREE.SpriteMaterial({
          map: opts.smokeTex,
          color: 0xeef3f8,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const puff = new THREE.Sprite(mat);
      puff.position.set(chX, h + 5.02, chZ);
      puff.scale.set(0.55, 0.55, 1);
      g.add(puff);
      opts.chimneySmokeList.push({
        sprite: puff,
        material: mat,
        baseY: h + 5.02,
        baseX: chX,
        baseZ: chZ,
        phase: i / puffCount + (opts.x * 0.037 + opts.z * 0.023),
        rotBase: i * 1.17 + opts.x * 0.2,
        rotDir: i % 2 === 0 ? 1 : -1,
      });
    }
  }

  if (opts.colliders) {
    const cos = Math.cos(opts.rotY);
    const sin = Math.sin(opts.rotY);
    for (const lx of [-w * 0.3, 0, w * 0.3]) {
      for (const lz of [-d * 0.26, d * 0.26]) {
        const wx = opts.x + (lx * cos + lz * sin) * s;
        const wz = opts.z + (-lx * sin + lz * cos) * s;
        opts.colliders.push({ x: wx, z: wz, radius: 1.65 * s, maxY: opts.maxY });
      }
    }
  }
  return g;
}

function buildStoneStaircase(
  parent: THREE.Group,
  platforms: WalkablePlatform[],
  colliders: WorldCollider[],
  mats: UltraMaterialSet,
  track: TrackDisposableFn,
  opts: {
    x: number;
    yBottom: number;
    yTop: number;
    zBottom: number;
    zTop: number;
    width: number;
    steps?: number;
    axis?: 'z' | 'x';
    xBottom?: number;
    xTop?: number;
    zCenter?: number;
    torchCluster?: TorchClusterController;
    withBanners?: boolean;
  },
): void {
  const steps = opts.steps ?? 12;
  const axis = opts.axis ?? 'z';

  if (axis === 'z') {
    const totalRun = Math.abs(opts.zBottom - opts.zTop);
    const stepD = totalRun / steps;
    const stepH = (opts.yTop - opts.yBottom) / steps;
    const stepGeo = track(new THREE.BoxGeometry(opts.width, 1, stepD + 0.08));
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sy = opts.yBottom + (i + 1) * stepH;
      const sz = THREE.MathUtils.lerp(opts.zBottom, opts.zTop, t);
      const m = new THREE.Mesh(stepGeo, mats.masonry);
      m.position.set(opts.x, (opts.yBottom + sy) * 0.5 - 0.15, sz);
      m.scale.y = sy - opts.yBottom + 0.3;
      m.receiveShadow = true;
      m.castShadow = true;
      parent.add(m);
    }
    const railLen = Math.hypot(totalRun, opts.yTop - opts.yBottom);
    const slopeAng = Math.atan2(opts.yTop - opts.yBottom, totalRun);
    const dirSign = opts.zBottom > opts.zTop ? 1 : -1;
    const railGeo = track(new THREE.BoxGeometry(0.5, 0.92, railLen + 0.45));
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, mats.masonry);
      rail.position.set(
        opts.x + side * (opts.width * 0.5 + 0.25),
        (opts.yBottom + opts.yTop) * 0.5 + 0.28,
        (opts.zBottom + opts.zTop) * 0.5,
      );
      rail.rotation.x = slopeAng * dirSign;
      rail.castShadow = true;
      rail.receiveShadow = true;
      parent.add(rail);

      // Continuous solid side parapet wall colliders (blocks walking through staircase sides from ground OR off edge while climbing)
      const wallSegs = Math.max(8, Math.ceil(totalRun / 0.62));
      for (let w = 0; w <= wallSegs; w++) {
        const f = w / wallSegs;
        const wz = THREE.MathUtils.lerp(opts.zBottom, opts.zTop, f);
        const surfY = THREE.MathUtils.lerp(opts.yBottom, opts.yTop, f);
        colliders.push({
          x: opts.x + side * (opts.width * 0.5 + 0.42),
          z: wz,
          radius: 0.42,
          maxY: surfY + 1.45,
        });
      }

      const px = opts.x + side * (opts.width * 0.5 + 0.26);
      const pz = opts.zBottom + dirSign * 0.32;
      if (opts.torchCluster) {
        const pier = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 1.38, 0.72)), mats.masonry);
        pier.position.set(px, opts.yBottom + 0.69, pz);
        pier.castShadow = true;
        const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.84, 0.14, 0.84)), mats.slate);
        cap.position.set(px, opts.yBottom + 1.44, pz);
        const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.26, 0.14, 0.2, 8)), mats.iron);
        bowl.position.set(px, opts.yBottom + 1.6, pz);
        parent.add(pier, cap, bowl);
        colliders.push({ x: px, z: pz, radius: 0.46, maxY: opts.yBottom + 2.0 });
        opts.torchCluster.addSite({
          x: px,
          y: opts.yBottom + 1.72,
          z: pz,
          scale: 0.68,
          range: 14,
          baseIntensity: 9,
        });
      }
      if (opts.withBanners) {
        buildSwallowtailBanner(parent, mats, track, px, opts.yTop, opts.zTop - dirSign * 0.3, 0);
      }
    }

    // Solid under-stair masonry core colliders (blocks ground-level players from entering inside beneath stairs; safely below climber feet)
    const coreSegs = Math.max(6, Math.ceil(totalRun / 0.72));
    const innerHalf = Math.max(0.4, opts.width * 0.5 - 0.55);
    for (let c = 0; c <= coreSegs; c++) {
      const f = c / coreSegs;
      if (f < 0.3) continue;
      const cz = THREE.MathUtils.lerp(opts.zBottom, opts.zTop, f);
      const surfY = THREE.MathUtils.lerp(opts.yBottom, opts.yTop, f);
      const coreMaxY = surfY - 0.95;
      if (coreMaxY <= opts.yBottom + 0.15) continue;
      for (let ox = -innerHalf; ox <= innerHalf + 0.01; ox += 0.95) {
        colliders.push({
          x: opts.x + ox,
          z: cz,
          radius: 0.68,
          maxY: coreMaxY,
        });
      }
    }

    platforms.push({
      kind: 'box',
      x: opts.x,
      z: (opts.zBottom + opts.zTop) * 0.5,
      halfW: Math.max(0.5, opts.width * 0.5 - 0.08),
      halfD: totalRun * 0.5 + 0.75,
      topY: opts.yTop,
      slopeZ: { zStart: opts.zBottom, yStart: opts.yBottom, zEnd: opts.zTop, yEnd: opts.yTop },
    });
  } else {
    const xb = opts.xBottom ?? 0;
    const xt = opts.xTop ?? 0;
    const zc = opts.zCenter ?? 0;
    const totalRun = Math.abs(xb - xt);
    const stepD = totalRun / steps;
    const stepH = (opts.yTop - opts.yBottom) / steps;
    const stepGeo = track(new THREE.BoxGeometry(stepD + 0.08, 1, opts.width));
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sy = opts.yBottom + (i + 1) * stepH;
      const sx = THREE.MathUtils.lerp(xb, xt, t);
      const m = new THREE.Mesh(stepGeo, mats.masonry);
      m.position.set(sx, (opts.yBottom + sy) * 0.5 - 0.15, zc);
      m.scale.y = sy - opts.yBottom + 0.3;
      m.receiveShadow = true;
      m.castShadow = true;
      parent.add(m);
    }
    const railLen = Math.hypot(totalRun, opts.yTop - opts.yBottom);
    const slopeAng = Math.atan2(opts.yTop - opts.yBottom, totalRun);
    const dirSign = xb > xt ? -1 : 1;
    const railGeo = track(new THREE.BoxGeometry(railLen + 0.45, 0.92, 0.5));
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, mats.masonry);
      rail.position.set(
        (xb + xt) * 0.5,
        (opts.yBottom + opts.yTop) * 0.5 + 0.28,
        zc + side * (opts.width * 0.5 + 0.25),
      );
      rail.rotation.z = slopeAng * dirSign;
      rail.castShadow = true;
      rail.receiveShadow = true;
      parent.add(rail);

      const wallSegs = Math.max(8, Math.ceil(totalRun / 0.62));
      for (let w = 0; w <= wallSegs; w++) {
        const f = w / wallSegs;
        const wx = THREE.MathUtils.lerp(xb, xt, f);
        const surfY = THREE.MathUtils.lerp(opts.yBottom, opts.yTop, f);
        colliders.push({
          x: wx,
          z: zc + side * (opts.width * 0.5 + 0.42),
          radius: 0.42,
          maxY: surfY + 1.45,
        });
      }
    }
    const coreSegs = Math.max(6, Math.ceil(totalRun / 0.72));
    const innerHalf = Math.max(0.4, opts.width * 0.5 - 0.55);
    for (let c = 0; c <= coreSegs; c++) {
      const f = c / coreSegs;
      if (f < 0.3) continue;
      const cx = THREE.MathUtils.lerp(xb, xt, f);
      const surfY = THREE.MathUtils.lerp(opts.yBottom, opts.yTop, f);
      const coreMaxY = surfY - 0.95;
      if (coreMaxY <= opts.yBottom + 0.15) continue;
      for (let oz = -innerHalf; oz <= innerHalf + 0.01; oz += 0.95) {
        colliders.push({
          x: cx,
          z: zc + oz,
          radius: 0.68,
          maxY: coreMaxY,
        });
      }
    }
    platforms.push({
      kind: 'box',
      x: (xb + xt) * 0.5,
      z: zc,
      halfW: totalRun * 0.5 + 0.75,
      halfD: Math.max(0.5, opts.width * 0.5 - 0.08),
      topY: opts.yTop,
      slopeX: { xStart: xb, yStart: opts.yBottom, xEnd: xt, yEnd: opts.yTop },
    });
  }
}

function buildArchedBridge(
  parent: THREE.Group,
  platforms: WalkablePlatform[],
  colliders: WorldCollider[],
  mats: UltraMaterialSet,
  propKit: VillagePropKit,
  track: TrackDisposableFn,
  x: number,
  z: number,
  span: number,
  width: number,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);

  const halfSpan = span * 0.5;
  const plankThick = 0.14;
  const archRise = 0.24;

  // Heavy dressed stone bridge abutments flush with ground level (y=0.05 top!)
  for (const side of [-1, 1]) {
    const ab = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.6, width + 0.9)), mats.masonry);
    ab.position.set(side * (halfSpan - 0.1), -0.75, 0);
    ab.receiveShadow = true;
    ab.castShadow = true;
    g.add(ab);
  }
  // Curved oak arch support beams underneath deck planks
  for (const sideZ of [-1, 1]) {
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(span, 0.24, 0.24)), mats.timber);
    beam.position.set(0, -0.06, sideZ * (width * 0.42));
    beam.castShadow = true;
    g.add(beam);
  }
  // Individual weathered oak planks arched smoothly across river (top = archY + plankThick*0.5)
  const oakTile = loadTerrainTileTexture('wood_planks.jpg', 1, 1);
  const plankMatBase = (hexColor: number, rough: number) =>
    track(
      new THREE.MeshStandardMaterial({
        map: oakTile,
        bumpMap: mats.wood.bumpMap,
        bumpScale: 0.24,
        color: hexColor,
        roughness: rough,
        metalness: 0.03,
      }),
    );
  const oakPlankMats = [
    plankMatBase(0xd2ad82, 0.82),
    plankMatBase(0xc59d72, 0.84),
    plankMatBase(0xb88f65, 0.85),
  ] as const;
  const oakCurbMat = plankMatBase(0x78563c, 0.87);
  const ironBoltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d323b,
      roughness: 0.42,
      metalness: 0.84,
    }),
  );

  const planks = 16;
  const plankW = span / planks;
  const plankGeo = track(new THREE.BoxGeometry(plankW - 0.035, plankThick, width));
  // Align wood grain cleanly lengthwise along each plank (Z-axis) with zero compressed stripes
  const pPos = plankGeo.attributes.position;
  const pNrm = plankGeo.attributes.normal;
  const pUv = plankGeo.attributes.uv;
  for (let vi = 0; vi < pUv.count; vi++) {
    const px = pPos.getX(vi);
    const py = pPos.getY(vi);
    const pz = pPos.getZ(vi);
    const ny = Math.abs(pNrm.getY(vi));
    if (ny > 0.5) {
      pUv.setXY(vi, pz * 0.26 + 0.5, px * 0.24 + 0.18);
    } else {
      pUv.setXY(vi, pz * 0.26 + 0.5, py * 0.5 + 0.5);
    }
  }
  pUv.needsUpdate = true;

  const boltGeo = track(new THREE.CylinderGeometry(0.038, 0.038, 0.03, 6));
  const curbGeo = track(new THREE.BoxGeometry(plankW + 0.01, 0.11, 0.18));
  const oakPickPattern = [0, 1, 0, 2, 1, 0, 2, 1, 0, 1, 2, 0, 1, 0, 2, 1];
  for (let i = 0; i < planks; i++) {
    const t = (i + 0.5) / planks - 0.5;
    const px = t * span;
    const archTop = 0.08 + Math.cos(t * Math.PI) * archRise;
    const tiltZ = -Math.sin(t * Math.PI) * (Math.PI * archRise / span);
    const p = new THREE.Mesh(plankGeo, oakPlankMats[oakPickPattern[i % oakPickPattern.length]]);
    p.position.set(px, archTop - plankThick * 0.5, 0);
    p.rotation.z = tiltZ;
    p.castShadow = true;
    p.receiveShadow = true;
    g.add(p);

    // Edge wheel-guard timber curbs & subtle forged iron bolt studs
    for (const sideZ of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, oakCurbMat);
      curb.position.set(px, archTop + 0.045, sideZ * (width * 0.5 - 0.11));
      curb.rotation.z = tiltZ;
      curb.castShadow = true;
      curb.receiveShadow = true;
      g.add(curb);

      const bolt = new THREE.Mesh(boltGeo, ironBoltMat);
      bolt.position.set(px, archTop + 0.01, sideZ * (width * 0.42));
      bolt.rotation.z = tiltZ;
      g.add(bolt);
    }
  }
  // Round thick timber bollards wrapped with hemp rope collars + swagged catenary rope railings
  const bollardGeo = track(new THREE.CylinderGeometry(0.145, 0.165, 1.32, 10));
  const ropeCollarGeo = track(new THREE.TorusGeometry(0.165, 0.036, 6, 12));
  const postCount = 4;
  for (const sideZ of [-1, 1]) {
    const zRail = sideZ * (width * 0.47);
    const anchors: THREE.Vector3[] = [];
    for (let i = 0; i <= postCount; i++) {
      const f = i / postCount - 0.5;
      const px = f * span;
      const archTop = 0.08 + Math.cos(f * Math.PI) * archRise;
      const post = new THREE.Mesh(bollardGeo, mats.timber);
      post.position.set(px, archTop + 0.58, zRail);
      post.castShadow = true;
      g.add(post);

      for (const cy of [archTop + 0.96, archTop + 1.06]) {
        const collar = new THREE.Mesh(ropeCollarGeo, propKit.palette.hempRope);
        collar.rotation.x = Math.PI * 0.5;
        collar.position.set(px, cy, zRail);
        g.add(collar);
      }
      anchors.push(new THREE.Vector3(px, archTop + 1.01, zRail));
    }
    for (let i = 0; i < anchors.length - 1; i++) {
      propKit.buildRopeCatenary(g, anchors[i], anchors[i + 1], 0.24, 0.048);
    }

    // Continuous overlapping colliders along full bridge railing length
    for (let bx = -halfSpan - 0.4; bx <= halfSpan + 0.4; bx += 0.95) {
      colliders.push({ x: x + bx, z: z + sideZ * (width * 0.54), radius: 0.44 });
    }
  }

  // Exact 3-segment walkable bridge deck matching plank tops to the centimeter (player NEVER sinks!)
  const rampW = span * 0.36;
  const centerHalfW = halfSpan - rampW;
  const centerTop = 0.08 + archRise;
  const edgeTop = 0.05;

  // West approach ramp (edgeTop -> centerTop)
  platforms.push({
    kind: 'box',
    x: x - halfSpan + rampW * 0.5 - 0.4,
    z,
    halfW: rampW * 0.5 + 0.5,
    halfD: width * 0.5,
    topY: centerTop,
    slopeX: { xStart: x - halfSpan - 0.9, yStart: edgeTop, xEnd: x - centerHalfW, yEnd: centerTop },
  });
  // Flat center arch deck
  platforms.push({
    kind: 'box',
    x,
    z,
    halfW: centerHalfW + 0.25,
    halfD: width * 0.5,
    topY: centerTop,
  });
  // East approach ramp (centerTop -> edgeTop)
  platforms.push({
    kind: 'box',
    x: x + halfSpan - rampW * 0.5 + 0.4,
    z,
    halfW: rampW * 0.5 + 0.5,
    halfD: width * 0.5,
    topY: centerTop,
    slopeX: { xStart: x + centerHalfW, yStart: centerTop, xEnd: x + halfSpan + 0.9, yEnd: edgeTop },
  });
}

/**
 * Builds an authentic medieval A-frame canvas traveler tent with crossed timber poles,
 * draped roof cloth, dark interior alcove, rolled-up door flaps, woven ground rug,
 * wooden pegs & guy-ropes — ZERO bare white cones!
 */
function buildRealisticRidgeTent(
  parent: THREE.Group,
  mats: UltraMaterialSet,
  track: TrackDisposableFn,
  x: number,
  z: number,
  rotY: number,
  colliders: WorldCollider[],
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Dark woven interior floor rug extending out front
  const rug = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.04, 3.8)), mats.rug);
  rug.position.set(0, 0.02, 0.4);
  rug.receiveShadow = true;
  g.add(rug);

  // Softly shaded back canvas wall inside tent (avoids flat pitch-black hole)
  const darkIn = track(new THREE.MeshStandardMaterial({ color: 0x352b20, roughness: 0.96 }));
  const inner = new THREE.Mesh(track(new THREE.ConeGeometry(1.12, 1.98, 3)), darkIn);
  inner.rotation.set(0, Math.PI, 0);
  inner.scale.set(1.18, 1.0, 1.48);
  inner.position.set(0, 1.0, -0.35);
  g.add(inner);

  // Draped two-slope canvas roof panels with subtle curved ridge lip
  const slopeGeo = track(new THREE.BoxGeometry(2.02, 0.065, 3.3));
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(slopeGeo, mats.tentCanvas);
    panel.position.set(side * 0.72, 1.12, 0);
    panel.rotation.z = -side * 0.88;
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
    // Sewn lower hem trim strip
    const hem = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.08, 3.34)), mats.wood);
    hem.position.set(side * 1.4, 0.36, 0);
    hem.rotation.z = -side * 0.88;
    g.add(hem);
  }
  // Timber ridge beam & crossed A-frame end poles
  const ridge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.065, 3.72, 7)), mats.timber);
  ridge.rotation.x = Math.PI * 0.5;
  ridge.position.set(0, 2.04, 0);
  g.add(ridge);

  for (const pz of [-1.62, 1.62]) {
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.065, 2.9, 6)), mats.timber);
      pole.position.set(side * 0.68, 1.12, pz);
      pole.rotation.z = side * 0.48;
      pole.castShadow = true;
      g.add(pole);
    }
  }
  // Wooden stakes + taut guy-ropes pinned along sides
  const ropeMat = track(new THREE.MeshStandardMaterial({ color: 0x7c694b, roughness: 0.94 }));
  for (const pz of [-1.3, 0, 1.3]) {
    for (const side of [-1, 1]) {
      const stake = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.05, 0.38, 5)), mats.timber);
      stake.position.set(side * 1.72, 0.14, pz);
      stake.rotation.z = -side * 0.25;
      g.add(stake);
      const guyRope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, 0.54, 4)), ropeMat);
      guyRope.position.set(side * 1.56, 0.29, pz);
      guyRope.rotation.z = side * 0.92;
      g.add(guyRope);
    }
  }
  // Rolled sleeping bedroll + strapped supply crate + warm camp lantern on the rug
  const bedroll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.24, 0.95, 8)), mats.awningBlue);
  bedroll.rotation.z = Math.PI * 0.5;
  bedroll.position.set(-0.32, 0.24, 0.3);
  const crate = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.52, 0.52)), mats.wood);
  crate.position.set(0.68, 0.26, 1.15);
  crate.castShadow = true;
  const crateBand = new THREE.Mesh(track(new THREE.BoxGeometry(0.71, 0.06, 0.55)), mats.iron);
  crateBand.position.set(0.68, 0.38, 1.15);
  const lan = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.09, 0.22, 6)), mats.lanternAmber);
  lan.position.set(0.68, 0.64, 1.15);
  const lanCap = new THREE.Mesh(track(new THREE.ConeGeometry(0.14, 0.1, 6)), mats.iron);
  lanCap.position.set(0.68, 0.78, 1.15);
  g.add(bedroll, crate, crateBand, lan, lanCap);

  colliders.push({ x, z, radius: 1.65 });
}

function addZoneSignSprite(
  parent: THREE.Group,
  track: TrackDisposableFn,
  title: string,
  subtitle: string,
  accentHex: string,
  x: number,
  y: number,
  z: number,
  height = 1.18,
): void {
  const banner = createBannerNameplateTexture({
    text: title,
    subtitle,
    variant: 'npc',
    accentHex,
  });
  track(banner);
  const mat = track(new THREE.SpriteMaterial({ map: banner.texture, transparent: true, depthWrite: false }));
  const sp = new THREE.Sprite(mat);
  const aspect = banner.worldWidth / Math.max(0.01, banner.worldHeight);
  sp.scale.set(height * aspect, height, 1);
  sp.position.set(x, y, z);
  parent.add(sp);
}

/**
 * Builds the expanded 96m UltraHD Medieval Stamina Village matching the 6-zone isometric layout
 * with zero overlaps, realistic FBM water/waterfall, layered cliff terraces, leaded-glass cottages,
 * ridge tents, stocked market stalls, blacksmith waterwheel, and jagged alpine horizon ridges.
 */
export function buildStaminaVillageLayout(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  colliders: WorldCollider[],
  platforms: WalkablePlatform[],
  miningOres: MiningOreRuntime[],
  torchCluster: TorchClusterController,
  baseMats: StaminaVillageMaterials,
  track: TrackDisposableFn,
): StaminaVillageController {
  const root = new THREE.Group();
  root.name = 'StaminaVillageUltraHDLayout';
  scene.add(root);
  track({
    dispose: () => {
      scene.remove(root);
    },
  });

  const uTex = createUltraVillageTextures(track);
  const mats = buildUltraMaterials(uTex, textures, baseMats, track);
  const propKit = createVillagePropKit(
    {
      masonry: mats.masonry,
      slate: mats.slate,
      cliff: mats.cliff,
      timber: mats.timber,
      wood: mats.wood,
      iron: mats.iron,
      leafMat: mats.leafMat,
      flowerGold: mats.flowerGold,
      flowerRed: mats.flowerRed,
      flowerCream: mats.flowerCream,
      bannerCloth: mats.banner,
    },
    track,
    uTex.masonryColor,
    uTex.masonryBump,
  );

  const smokeTex = createChimneySmokeTexture(track);
  const chimneySmokeList: ChimneySmokeEntry[] = [];

  // Natural irregular cobblestone Crossroads Plaza (completely clear of General Store!)
  const plazaMat = track(
    new THREE.MeshStandardMaterial({
      map: uTex.plazaCobbleColor,
      bumpMap: uTex.plazaCobbleBump,
      bumpScale: 0.26,
      roughness: 0.9,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const crossPlaza = new THREE.Mesh(track(new THREE.CylinderGeometry(8.2, 8.4, 0.08, 28)), plazaMat);
  crossPlaza.position.set(0, 0.015, -7.5);
  crossPlaza.receiveShadow = true;
  root.add(crossPlaza);

  // Dressed circular stone curb border cleanly framing Crossroads Plaza against meadow grass
  const plazaCurbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa69d8f,
      bumpMap: uTex.masonryBump,
      bumpScale: 0.2,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const crossPlazaCurb = new THREE.Mesh(track(new THREE.TorusGeometry(8.22, 0.2, 6, 28)), plazaCurbMat);
  crossPlazaCurb.rotation.x = Math.PI * 0.5;
  crossPlazaCurb.scale.z = 0.55;
  crossPlazaCurb.position.set(0, 0.055, -7.5);
  crossPlazaCurb.receiveShadow = true;
  crossPlazaCurb.castShadow = true;
  root.add(crossPlazaCurb);

  // Inlaid AetherKnight gilded stone logo medallion in center of open Crossroads Plaza
  const plazaLogoMat = track(
    new THREE.MeshStandardMaterial({
      map: uTex.plazaLogoColor,
      bumpMap: uTex.plazaLogoBump,
      bumpScale: 0.24,
      transparent: true,
      alphaTest: 0.2,
      roughness: 0.62,
      metalness: 0.26,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const plazaLogoDisc = new THREE.Mesh(track(new THREE.CircleGeometry(4.15, 28)), plazaLogoMat);
  plazaLogoDisc.rotation.x = -Math.PI * 0.5;
  plazaLogoDisc.position.set(0, 0.068, -7.5);
  plazaLogoDisc.receiveShadow = true;
  root.add(plazaLogoDisc);

  const logoOuterRim = new THREE.Mesh(track(new THREE.TorusGeometry(4.18, 0.095, 6, 28)), propKit.palette.brass);
  logoOuterRim.rotation.x = Math.PI * 0.5;
  logoOuterRim.scale.z = 0.35;
  logoOuterRim.position.set(0, 0.062, -7.5);
  logoOuterRim.receiveShadow = true;
  root.add(logoOuterRim);

  // ============================================================================
  // WINDING CRYSTAL RIVER, MISTY WATERFALL & TWO ARCHED BRIDGES (ZERO OVERLAPS)
  // ============================================================================
  const riverFlow = createUltraWaterShader(false, track);
  const waterfallFlow = createUltraWaterShader(true, track);

  const riverSegsZ = 56;
  const riverSegsX = 4;
  const riverPos: number[] = [];
  const riverUv: number[] = [];
  const riverIdx: number[] = [];
  for (let i = 0; i <= riverSegsZ; i++) {
    const f = i / riverSegsZ;
    const z = THREE.MathUtils.lerp(-36.5, 82.0, f);
    const cx = getStaminaRiverCenterX(z);
    const hw = z < -28 ? 5.25 : 4.2;
    for (let j = 0; j <= riverSegsX; j++) {
      const u = j / riverSegsX;
      riverPos.push(THREE.MathUtils.lerp(cx - hw, cx + hw, u), -0.22, z);
      riverUv.push(u, f);
    }
    if (i < riverSegsZ) {
      const stride = riverSegsX + 1;
      for (let j = 0; j < riverSegsX; j++) {
        const a = i * stride + j;
        riverIdx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
      }
    }
  }
  const riverGeo = track(new THREE.BufferGeometry());
  riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(riverPos, 3));
  riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(riverUv, 2));
  riverGeo.setIndex(riverIdx);
  riverGeo.computeVertexNormals();
  const riverMesh = new THREE.Mesh(riverGeo, riverFlow.material);
  riverMesh.renderOrder = 2;
  root.add(riverMesh);

  // Waterfall Gorge plunging between Zone 3 (Village Chief) and Zone 1 (Mining Cliff)
  const wfX = getStaminaRiverCenterX(-35.5);
  const wfSheet = new THREE.Mesh(track(new THREE.PlaneGeometry(7.2, 5.2)), waterfallFlow.material);
  wfSheet.position.set(wfX, 2.25, -35.8);
  wfSheet.rotation.x = -0.22;
  wfSheet.renderOrder = 3;
  root.add(wfSheet);

  const wfMistMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xe8f5fc,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const wfFoamRing = new THREE.Mesh(track(new THREE.RingGeometry(1.4, 4.4, 18)), wfMistMat);
  wfFoamRing.rotation.x = -Math.PI * 0.5;
  wfFoamRing.position.set(wfX, -0.1, -33.2);
  wfFoamRing.userData.noMerge = true;
  root.add(wfFoamRing);

  // Waterfall Gorge — SOLID wide angular granite backing cliff (closes right-side sky slit completely!)
  const wfBackWall = new THREE.Mesh(track(new THREE.BoxGeometry(16.8, 9.6, 5.6)), mats.cliff);
  wfBackWall.position.set(wfX + 0.5, 2.8, -39.2);
  wfBackWall.receiveShadow = true;
  wfBackWall.castShadow = true;
  root.add(wfBackWall);

  const gorgeGeos = [
    createAngularRockGeometry(0, track),
    createAngularRockGeometry(1, track),
    createAngularRockGeometry(2, track),
  ];
  for (const [idx, ox, oy, oz, sx, sy, sz, ry] of [
    [0, -5.2, 2.4, -36.8, 4.2, 4.6, 3.8, 0.4],
    [1, 5.4, 2.8, -36.2, 4.6, 5.2, 4.2, -0.5],
    [2, -0.8, 6.2, -39.2, 6.0, 2.8, 3.4, 0.2],
    [0, 2.4, 5.8, -38.9, 4.6, 2.4, 3.2, 1.4],
    [1, -4.5, 0.2, -30.5, 1.85, 1.1, 1.65, 0.8],
    [2, 4.7, 0.25, -29.2, 2.1, 1.25, 1.7, 2.2],
  ] as const) {
    const rock = new THREE.Mesh(gorgeGeos[idx], mats.cliff);
    rock.position.set(wfX + ox, oy, oz);
    rock.scale.set(sx, sy, sz);
    rock.rotation.y = ry;
    rock.castShadow = true;
    rock.receiveShadow = true;
    root.add(rock);
    if (oy < 4.0) {
      colliders.push({
        x: wfX + ox,
        z: oz,
        radius: Math.max(sx, sz) * 0.65,
        maxY: oy + sy + 2.0,
      });
    }
  }

  // Varied angular mossy river boulders clustered organically along shorelines (no pancake beads!)
  const bankGeos = [
    createAngularRockGeometry(0, track),
    createAngularRockGeometry(1, track),
    createAngularRockGeometry(2, track),
  ];
  const bankShade = track(mats.cliff.clone());
  bankShade.color.setHex(0xa8b0a8);
  for (let i = 0; i < 20; i++) {
    const bz = -28 + i * 4.8 + Math.sin(i * 1.9) * 0.65;
    const side = (i % 3 === 0 ? -1 : i % 3 === 1 ? 1 : i % 2 === 0 ? -1 : 1);
    if (Math.abs(bz + 8.0) < 3.6 || Math.abs(bz - 26.0) < 3.6 || (side === 1 && Math.abs(bz - 15.0) < 4.0)) {
      continue;
    }
    const rcx = getStaminaRiverCenterX(bz);
    const bx = rcx + side * (3.65 + ((i * 17) % 10) * 0.16);
    const rock = new THREE.Mesh(bankGeos[i % 3], i % 2 === 0 ? mats.cliff : bankShade);
    const sc = 0.44 + ((i * 7) % 10) * 0.08;
    rock.position.set(bx, -0.08, bz);
    rock.scale.set(sc * (1.1 + (i % 3) * 0.18), sc * (0.48 + (i % 2) * 0.18), sc * (0.9 + (i % 4) * 0.12));
    rock.rotation.set(((i % 5) - 2) * 0.08, i * 1.7, ((i % 3) - 1) * 0.08);
    rock.receiveShadow = true;
    root.add(rock);
  }

  // Solid continuous riverbank colliders along BOTH banks (skipping ONLY the two bridge deck openings!)
  // Prevents player from ever wading into riverbed or slipping under a wooden bridge!
  for (let rz = -35.0; rz <= 74.0; rz += 1.45) {
    if (Math.abs(rz + 8.0) < 2.25 || Math.abs(rz - 26.0) < 2.25) continue;
    const rcx = getStaminaRiverCenterX(rz);
    const bankOff = rz < -28 ? 5.1 : 4.25;
    colliders.push({ x: rcx - bankOff, z: rz, radius: 0.92, maxY: 2.0 });
    colliders.push({ x: rcx + bankOff, z: rz, radius: 0.92, maxY: 2.0 });
  }

  // TWO Arched Rope-Railed Wooden Bridges — cleanly spaced from ALL waterwheels, stairs, and cliffs!
  buildArchedBridge(root, platforms, colliders, mats, propKit, track, getStaminaRiverCenterX(-8.0), -8.0, 9.6, 4.0);
  buildArchedBridge(root, platforms, colliders, mats, propKit, track, getStaminaRiverCenterX(26.0), 26.0, 9.8, 4.0);

  // ============================================================================
  // ZONE 3 — NORTH CENTER RAISED PLATEAU: บ้านหัวหน้าหมู่บ้าน (Village Chief)
  // ============================================================================
  const cZone = STAMINA_VILLAGE_ZONES.chief;
  const chiefCliff = new THREE.Mesh(
    track(new THREE.BoxGeometry(cZone.w, cZone.topY + 1.4, cZone.d)),
    mats.cliff,
  );
  chiefCliff.position.set(cZone.x, (cZone.topY - 1.4) * 0.5, cZone.z);
  chiefCliff.receiveShadow = true;
  chiefCliff.castShadow = true;
  root.add(chiefCliff);

  const chiefTopGrass = new THREE.Mesh(track(new THREE.BoxGeometry(cZone.w + 0.5, 0.36, cZone.d + 0.5)), mats.grassTop);
  chiefTopGrass.position.set(cZone.x, cZone.topY - 0.14, cZone.z);
  chiefTopGrass.receiveShadow = true;
  root.add(chiefTopGrass);

  dressOrganicCliffRim(
    root,
    mats,
    track,
    cZone.x,
    cZone.z,
    cZone.w,
    cZone.d,
    cZone.topY,
    (wx, wz) => wz > cZone.z + 6 && (Math.abs(wx + 10.5) < 3.4 || Math.abs(wx - 10.5) < 3.4),
    colliders,
  );

  // Trimmed circular stone courtyard fitted cleanly INSIDE the Village Chief balustrade (south edge -25.6 < -25.15!)
  const chiefCobbleYard = new THREE.Mesh(track(new THREE.CylinderGeometry(6.2, 6.35, 0.08, 24)), plazaMat);
  chiefCobbleYard.position.set(0, cZone.topY + 0.03, -31.8);
  chiefCobbleYard.receiveShadow = true;
  root.add(chiefCobbleYard);

  const chiefCobbleCurb = new THREE.Mesh(track(new THREE.TorusGeometry(6.22, 0.16, 6, 24)), plazaCurbMat);
  chiefCobbleCurb.rotation.x = Math.PI * 0.5;
  chiefCobbleCurb.scale.z = 0.5;
  chiefCobbleCurb.position.set(0, cZone.topY + 0.055, -31.8);
  chiefCobbleCurb.receiveShadow = true;
  root.add(chiefCobbleCurb);

  platforms.push({
    kind: 'box',
    x: cZone.x,
    z: cZone.z,
    halfW: cZone.w * 0.5,
    halfD: cZone.d * 0.5,
    topY: cZone.topY,
  });
  addBoxWallColliders(
    colliders,
    cZone.x,
    cZone.z,
    cZone.w * 0.5 + 0.35,
    cZone.d * 0.5 + 0.35,
    cZone.topY - 0.35,
    0.95,
    (wx, wz) => wz > cZone.z + 8 && (Math.abs(wx + 10.5) < 2.65 || Math.abs(wx - 10.5) < 2.65),
  );

  // Twin grand stone staircases descending South to clean plaza forecourt
  buildStoneStaircase(root, platforms, colliders, mats, track, {
    x: -10.5,
    yBottom: 0,
    yTop: cZone.topY,
    zBottom: -17.2,
    zTop: -25.0,
    width: 3.8,
    steps: 12,
    torchCluster,
    withBanners: true,
  });
  buildStoneStaircase(root, platforms, colliders, mats, track, {
    x: 10.5,
    yBottom: 0,
    yTop: cZone.topY,
    zBottom: -17.2,
    zTop: -25.0,
    width: 3.8,
    steps: 12,
    torchCluster,
    withBanners: true,
  });

  // Grand Village Chief Medieval Manor (L-shaped blue-slate roof + arched doorway + blue-gold heraldic crest!)
  buildUltraMedievalHouse(root, mats, track, {
    x: 0,
    y: cZone.topY,
    z: -40.5,
    rotY: 0,
    width: 10.4,
    depth: 6.8,
    height: 3.1,
    scale: 1.06,
    withDormer: true,
    useBlueSlate: true,
    withShieldCrest: true,
    withLWing: true,
    chimneySmokeList,
    smokeTex,
    colliders,
    maxY: cZone.topY + 10,
  });

  // Safety Carved Stone Balustrade Railings around ENTIRE Village Chief Plateau edge (keeping stair openings ±10.5 clear!)
  const balY = cZone.topY + 0.02;
  const frontZ = cZone.z + cZone.d * 0.5 - 0.15; // -25.15
  const backZ = cZone.z - cZone.d * 0.5 + 0.15; // -46.85
  const leftX = cZone.x - cZone.w * 0.5 + 0.15; // -16.85
  const rightX = cZone.x + cZone.w * 0.5 - 0.15; // +16.85
  // Front centerpiece railing directly overlooking the lower courtyard between twin staircases
  propKit.buildStoneBalustradeLine(root, colliders, -8.35, frontZ, 8.35, frontZ, balY, {
    pierSpacing: 3.34,
    maxY: cZone.topY + 5.0,
    torchCluster,
    torchAtIndices: [0],
  });
  // Outer front flank safety railings outside twin staircases
  propKit.buildStoneBalustradeLine(root, colliders, leftX, frontZ, -12.65, frontZ, balY, {
    pierSpacing: 2.1,
    maxY: cZone.topY + 5.0,
  });
  propKit.buildStoneBalustradeLine(root, colliders, 12.65, frontZ, rightX, frontZ, balY, {
    pierSpacing: 2.1,
    maxY: cZone.topY + 5.0,
  });
  // West, East & North cliff-drop safety railings
  propKit.buildStoneBalustradeLine(root, colliders, leftX, frontZ, leftX, backZ, balY, {
    pierSpacing: 3.6,
    maxY: cZone.topY + 5.0,
    withEndPiers: false,
  });
  propKit.buildStoneBalustradeLine(root, colliders, rightX, frontZ, rightX, backZ, balY, {
    pierSpacing: 3.6,
    maxY: cZone.topY + 5.0,
    withEndPiers: false,
  });
  propKit.buildStoneBalustradeLine(root, colliders, leftX, backZ, rightX, backZ, balY, {
    pierSpacing: 4.2,
    maxY: cZone.topY + 5.0,
  });

  // Stone Watchtower with Conical Blue-Slate Shingle Cap & Battlements on West Flank
  const towerG = new THREE.Group();
  towerG.position.set(-13.5, cZone.topY, -36.0);
  root.add(towerG);
  const tShaft = new THREE.Mesh(track(new THREE.BoxGeometry(4.6, 9.6, 4.6)), mats.masonry);
  tShaft.position.y = 4.8;
  tShaft.castShadow = true;
  tShaft.receiveShadow = true;
  const tHoard = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 1.35, 5.5)), mats.timber);
  tHoard.position.y = 9.9;
  tHoard.castShadow = true;
  const tCap = new THREE.Mesh(track(new THREE.ConeGeometry(4.35, 3.8, 4)), mats.roofBlueSlate);
  tCap.position.y = 12.4;
  tCap.rotation.y = Math.PI * 0.25;
  tCap.castShadow = true;
  const tSlit = new THREE.Mesh(track(new THREE.PlaneGeometry(0.58, 1.1)), mats.window);
  tSlit.position.set(0, 6.8, 2.34);
  towerG.add(tShaft, tHoard, tCap, tSlit);
  colliders.push({ x: -13.5, z: -36.0, radius: 2.85, maxY: cZone.topY + 14 });

  // Central courtyard stone campfire ring
  const chiefRing = new THREE.Mesh(track(new THREE.TorusGeometry(1.05, 0.22, 6, 12)), mats.masonry);
  chiefRing.rotation.x = Math.PI * 0.5;
  chiefRing.position.set(0, cZone.topY + 0.14, -29.8);
  const chiefLogs = new THREE.Mesh(track(new THREE.CylinderGeometry(0.58, 0.68, 0.24, 6)), mats.coal);
  chiefLogs.position.set(0, cZone.topY + 0.15, -29.8);
  root.add(chiefRing, chiefLogs);
  torchCluster.addSite({ x: 0, y: cZone.topY + 0.35, z: -29.8, scale: 1.05, range: 16, baseIntensity: 12 });
  colliders.push({ x: 0, z: -29.8, radius: 1.15 });
  addZoneSignSprite(root, track, 'บ้านหัวหน้าหมู่บ้าน', 'รับเควสและภารกิจหลัก', '#f59e0b', 0, cZone.topY + 8.6, -39.5, 1.25);

  // Upper Chief Courtyard Storytelling Props (clear of NPC at (0,-33.2), campfire at (0,-29.8), and stair landings ±10.5!)
  propKit.buildGuardianStatue(root, colliders, -4.4, cZone.topY, -35.6, 0.2, 0.96);
  propKit.buildGuardianStatue(root, colliders, 4.4, cZone.topY, -35.6, -0.2, 0.96);
  propKit.buildCarvedBrazierPillar(root, colliders, -5.8, cZone.topY, -28.6, { scale: 0.92, torchCluster });
  propKit.buildWoodenParkBench(root, colliders, -3.9, cZone.topY, -26.65, 0, 0.96);
  propKit.buildWoodenParkBench(root, colliders, 3.9, cZone.topY, -26.65, 0, 0.96);
  propKit.buildScrollTable(root, colliders, -7.2, cZone.topY, -34.6, 0.24, 0.96);
  propKit.buildTreasureChest(root, colliders, 7.6, cZone.topY, -34.4, -0.35, 1.02);
  propKit.buildStoneAltarWithCandles(root, colliders, -10.0, cZone.topY, -31.8, 0.55, 0.92);
  propKit.buildOfferingBowlPedestal(root, colliders, 12.2, cZone.topY, -31.6, -0.35, 0.98);
  propKit.buildTerracottaJars(root, colliders, -10.8, cZone.topY, -35.2, 0.4, 1.05);
  propKit.buildTerracottaJars(root, colliders, 13.6, cZone.topY, -28.4, -0.6, 0.96);
  propKit.buildFloweringBush(root, -15.1, cZone.topY, -26.9, { scale: 0.96, flowerColor: 'pink' });
  propKit.buildFloweringBush(root, 15.0, cZone.topY, -26.9, { scale: 0.96, flowerColor: 'cream' });
  propKit.buildFloweringBush(root, -7.5, cZone.topY, -26.5, { scale: 0.88, flowerColor: 'gold' });
  propKit.buildFloweringBush(root, 7.5, cZone.topY, -26.5, { scale: 0.88, flowerColor: 'pink' });

  // Lower Forecourt Directly Between Twin Staircases (seals rock seam gaps & adds rich depth!)
  const sealRockGeos = [
    createAngularRockGeometry(0, track),
    createAngularRockGeometry(1, track),
  ];
  for (const [bx, by, bz, sx, sy, sz, fc] of [
    [-7.1, 0.65, -24.1, 1.85, 0.95, 1.45, 'pink'],
    [-2.4, 0.55, -23.7, 2.1, 0.85, 1.35, 'cream'],
    [2.6, 0.55, -23.8, 2.0, 0.88, 1.4, 'gold'],
    [7.2, 0.65, -24.1, 1.8, 0.92, 1.45, 'pink'],
  ] as const) {
    const ledge = new THREE.Mesh(sealRockGeos[bx < 0 ? 0 : 1], mats.cliff);
    ledge.position.set(bx, by, bz);
    ledge.scale.set(sx, sy, sz);
    ledge.rotation.y = bx * 0.4;
    ledge.castShadow = true;
    ledge.receiveShadow = true;
    root.add(ledge);
    colliders.push({ x: bx, z: bz, radius: Math.max(sx, sz) * 0.62, maxY: by + sy + 1.0 });
    propKit.buildFloweringBush(root, bx * 0.88, 0.0, bz + 1.35, { scale: 1.12, flowerColor: fc });
  }
  propKit.buildRuneObelisk(root, colliders, 0, 0, -21.8, 0, 1.05);
  propKit.buildCarvedBrazierPillar(root, colliders, 4.4, 0, -21.2, { scale: 0.96, torchCluster });
  propKit.buildStoneColumn(root, colliders, -6.9, 0, -19.2, { broken: false, scale: 0.92 });
  propKit.buildStoneColumn(root, colliders, 6.9, 0, -19.2, { broken: true, scale: 0.98, rotY: 0.4 });
  propKit.buildWoodenParkBench(root, colliders, -4.2, 0, -18.2, 0.15, 0.95);
  propKit.buildTerracottaJars(root, colliders, 4.2, 0, -18.3, -0.4, 1.0);
  propKit.buildFloweringBush(root, -7.8, 0, -17.6, { scale: 1.0, flowerColor: 'cream' });
  propKit.buildFloweringBush(root, 7.8, 0, -17.6, { scale: 1.0, flowerColor: 'gold' });

  // ============================================================================
  // ZONE 4 — NORTH-WEST RAISED TERRACE: เขตมาสเตอร์สกิล (Skill Master)
  // ============================================================================
  const sZone = STAMINA_VILLAGE_ZONES.skill;
  const skillCliff = new THREE.Mesh(
    track(new THREE.BoxGeometry(sZone.w, sZone.topY + 1.4, sZone.d)),
    mats.cliff,
  );
  skillCliff.position.set(sZone.x, (sZone.topY - 1.4) * 0.5, sZone.z);
  skillCliff.castShadow = true;
  skillCliff.receiveShadow = true;
  root.add(skillCliff);

  const skillGround = new THREE.Mesh(track(new THREE.BoxGeometry(sZone.w + 0.4, 0.34, sZone.d + 0.4)), mats.dirtTop);
  skillGround.position.set(sZone.x, sZone.topY - 0.14, sZone.z);
  skillGround.receiveShadow = true;
  root.add(skillGround);

  dressOrganicCliffRim(
    root,
    mats,
    track,
    sZone.x,
    sZone.z,
    sZone.w,
    sZone.d,
    sZone.topY,
    (wx, wz) => wx > sZone.x + 10 && Math.abs(wz + 11.5) < 3.6,
    colliders,
  );

  platforms.push({
    kind: 'box',
    x: sZone.x,
    z: sZone.z,
    halfW: sZone.w * 0.5,
    halfD: sZone.d * 0.5,
    topY: sZone.topY,
  });
  addBoxWallColliders(
    colliders,
    sZone.x,
    sZone.z,
    sZone.w * 0.5 + 0.35,
    sZone.d * 0.5 + 0.35,
    sZone.topY - 0.35,
    0.95,
    (wx, wz) => wx > sZone.x + 10 && Math.abs(wz + 11.5) < 2.95,
  );

  buildStoneStaircase(root, platforms, colliders, mats, track, {
    x: 0,
    yBottom: 0,
    yTop: sZone.topY,
    zBottom: 0,
    zTop: 0,
    width: 4.4,
    steps: 10,
    axis: 'x',
    xBottom: -24.5,
    xTop: -32.0,
    zCenter: -11.5,
  });

  // Sharpened Log Palisade Fortification Wall
  const palisadeLogGeo = track(new THREE.CylinderGeometry(0.2, 0.28, 2.55, 6));
  const pLogUv = palisadeLogGeo.attributes.uv;
  if (pLogUv) {
    for (let i = 0; i < pLogUv.count; i++) {
      pLogUv.setXY(i, pLogUv.getX(i) * 1.1, pLogUv.getY(i) * 1.25);
    }
    pLogUv.needsUpdate = true;
  }
  const palisadeTipGeo = track(new THREE.ConeGeometry(0.2, 0.55, 6));
  const pTipUv = palisadeTipGeo.attributes.uv;
  if (pTipUv) {
    for (let i = 0; i < pTipUv.count; i++) {
      pTipUv.setXY(i, pTipUv.getX(i) * 1.1, pTipUv.getY(i) * 0.35);
    }
    pTipUv.needsUpdate = true;
  }
  const palisadeTipMat = track(mats.timber.clone());
  palisadeTipMat.color.setHex(0xf3e4cd);
  const addPalisadeLine = (ax: number, az: number, bx: number, bz: number, gapFn?: (x: number, z: number) => boolean) => {
    const len = Math.hypot(bx - ax, bz - az);
    const cnt = Math.max(1, Math.floor(len / 0.65));
    for (let i = 0; i <= cnt; i++) {
      const f = i / cnt;
      const px = THREE.MathUtils.lerp(ax, bx, f);
      const pz = THREE.MathUtils.lerp(az, bz, f);
      if (gapFn && gapFn(px, pz)) continue;
      const hOff = ((i * 7) % 3) * 0.08;
      const log = new THREE.Mesh(palisadeLogGeo, mats.timber);
      log.position.set(px, sZone.topY + 1.15 + hOff, pz);
      log.castShadow = true;
      log.receiveShadow = true;
      const tip = new THREE.Mesh(palisadeTipGeo, palisadeTipMat);
      tip.position.set(px, sZone.topY + 2.68 + hOff, pz);
      root.add(log, tip);
      if (i % 3 === 0) colliders.push({ x: px, z: pz, radius: 0.52, maxY: sZone.topY + 3.8 });
    }
  };
  addPalisadeLine(sZone.x - sZone.w * 0.48, sZone.z - sZone.d * 0.48, sZone.x + sZone.w * 0.48, sZone.z - sZone.d * 0.48);
  addPalisadeLine(sZone.x - sZone.w * 0.48, sZone.z + sZone.d * 0.48, sZone.x + sZone.w * 0.48, sZone.z + sZone.d * 0.48);
  addPalisadeLine(sZone.x - sZone.w * 0.48, sZone.z - sZone.d * 0.48, sZone.x - sZone.w * 0.48, sZone.z + sZone.d * 0.48);
  addPalisadeLine(
    sZone.x + sZone.w * 0.48,
    sZone.z - sZone.d * 0.48,
    sZone.x + sZone.w * 0.48,
    sZone.z + sZone.d * 0.48,
    (_wx, wz) => Math.abs(wz + 11.5) < 2.8,
  );

  // Raised Timber Sparring Ring Platform
  const ringDeck = new THREE.Mesh(
    applyWorldBoxWoodUVs(track(new THREE.BoxGeometry(10.0, 0.56, 8.6)), 2.2),
    mats.wood,
  );
  ringDeck.position.set(sZone.x + 1.5, sZone.topY + 0.24, sZone.z - 1.2);
  ringDeck.receiveShadow = true;
  ringDeck.castShadow = true;
  root.add(ringDeck);
  platforms.push({
    kind: 'box',
    x: sZone.x + 1.5,
    z: sZone.z - 1.2,
    halfW: 5.0,
    halfD: 4.3,
    topY: sZone.topY + 0.52,
  });
  const ringPostGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.28, 1.9, 0.28)));
  for (const rx of [-4.7, 4.7]) {
    for (const rz of [-4.0, 4.0]) {
      const rp = new THREE.Mesh(ringPostGeo, mats.timber);
      rp.position.set(sZone.x + 1.5 + rx, sZone.topY + 1.15, sZone.z - 1.2 + rz);
      rp.castShadow = true;
      rp.receiveShadow = true;
      root.add(rp);
    }
  }
  buildSwallowtailBanner(root, mats, track, sZone.x - 4.0, sZone.topY, sZone.z - 9.0, 0);
  buildSwallowtailBanner(root, mats, track, sZone.x + 6.5, sZone.topY, sZone.z - 9.0, 0);

  // 4 Straw Archery Targets along West palisade
  const targetDiscMat = track(new THREE.MeshStandardMaterial({ map: uTex.archeryTarget, roughness: 0.85 }));
  for (let i = 0; i < 4; i++) {
    const tz = sZone.z - 6.0 + i * 3.8;
    const tx = sZone.x - 10.6;
    const tg = new THREE.Group();
    tg.position.set(tx, sZone.topY, tz);
    tg.rotation.y = Math.PI * 0.5;
    const disc = new THREE.Mesh(track(new THREE.CylinderGeometry(0.88, 0.88, 0.28, 18)), targetDiscMat);
    disc.rotation.x = Math.PI * 0.5;
    disc.position.y = 1.48;
    disc.castShadow = true;
    const legL = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 1.9, 0.14)), mats.timber);
    legL.position.set(-0.4, 0.9, -0.35);
    legL.rotation.x = 0.28;
    const legR = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 1.9, 0.14)), mats.timber);
    legR.position.set(0.4, 0.9, -0.35);
    legR.rotation.x = 0.28;
    tg.add(disc, legL, legR);
    root.add(tg);
    colliders.push({ x: tx, z: tz, radius: 0.72, maxY: sZone.topY + 2.6 });
  }
  addZoneSignSprite(root, track, 'เขตมาสเตอร์สกิล', 'ฝึกฝนและอัปเกรดสกิล', '#ef4444', sZone.x + 1.5, sZone.topY + 5.4, sZone.z - 1.2, 1.2);
  // Skill Master Training Terrace Storytelling Props
  propKit.buildCarvedBrazierPillar(root, colliders, sZone.x + 10.6, sZone.topY, sZone.z + 2.4, { scale: 0.9, torchCluster });
  propKit.buildWoodenParkBench(root, colliders, sZone.x + 2.0, sZone.topY, sZone.z + 7.2, Math.PI, 0.98);
  propKit.buildTreasureChest(root, colliders, sZone.x + 9.6, sZone.topY, sZone.z - 6.8, -0.4, 1.05);
  propKit.buildOfferingBowlPedestal(root, colliders, sZone.x - 5.8, sZone.topY, sZone.z + 7.0, 0.3, 0.95);
  propKit.buildStoneColumn(root, colliders, sZone.x - 10.2, sZone.topY, sZone.z - 9.0, { broken: false, scale: 0.92 });
  propKit.buildTerracottaJars(root, colliders, sZone.x + 10.2, sZone.topY, sZone.z - 3.6, 0.2, 0.96);
  propKit.buildFloweringBush(root, sZone.x + 11.4, sZone.topY, sZone.z - 8.6, { scale: 1.0, flowerColor: 'gold' });

  // ============================================================================
  // ZONE 1 — EAST / NE HIGH CLIFF: เขตเหมืองแร่ (COMPLETELY CLEAR OF RIVER!)
  // ============================================================================
  const mZone = STAMINA_VILLAGE_ZONES.mine;
  const mineCliff = new THREE.Mesh(
    track(new THREE.BoxGeometry(mZone.w, mZone.topY + 1.6, mZone.d)),
    mats.cliff,
  );
  mineCliff.position.set(mZone.x, (mZone.topY - 1.6) * 0.5, mZone.z);
  mineCliff.castShadow = true;
  mineCliff.receiveShadow = true;
  root.add(mineCliff);

  const mineSurface = new THREE.Mesh(track(new THREE.BoxGeometry(mZone.w + 0.4, 0.32, mZone.d + 0.4)), mats.mineTerrace);
  mineSurface.position.set(mZone.x, mZone.topY - 0.14, mZone.z);
  mineSurface.receiveShadow = true;
  root.add(mineSurface);
  // Subtle gravel/dirt track bed under the mine rails for depth & storytelling
  const trackBed = new THREE.Mesh(track(new THREE.BoxGeometry(17.5, 0.06, 3.2)), mats.dirtTop);
  trackBed.position.set(49.0, mZone.topY + 0.02, -23.8);
  trackBed.receiveShadow = true;
  root.add(trackBed);

  dressOrganicCliffRim(
    root,
    mats,
    track,
    mZone.x,
    mZone.z,
    mZone.w,
    mZone.d,
    mZone.topY,
    (wx, wz) => wz > mZone.z + 8 && Math.abs(wx - 40.5) < 3.8,
    colliders,
  );

  // Sculpted natural alpine rock outcrop massif behind the mining zone (ZERO sharp pyramid cones!)
  const mineRockGeos = [
    createAngularRockGeometry(0, track),
    createAngularRockGeometry(1, track),
    createAngularRockGeometry(2, track),
  ];
  const mineOutcropMat = track(mats.cliff.clone());
  mineOutcropMat.color.setHex(0xb4b8b0);
  for (const [idx, mx, my, mz, sx, sy, sz, ry] of [
    [0, 56, 6.2, -39.5, 11.5, 8.8, 7.2, 0.35],
    [1, 66.5, 7.0, -28.5, 9.8, 10.2, 11.0, 1.1],
    [2, 43.5, 5.2, -40.5, 8.6, 6.8, 6.2, -0.45],
    [0, 67.5, 4.8, -14.5, 8.2, 6.8, 7.8, 0.85],
    [1, 59.5, 4.6, -42.0, 10.5, 6.4, 6.8, 2.2],
  ] as const) {
    const outcrop = new THREE.Mesh(mineRockGeos[idx], idx % 2 === 0 ? mats.cliff : mineOutcropMat);
    outcrop.position.set(mx, my, mz);
    outcrop.scale.set(sx, sy, sz);
    outcrop.rotation.y = ry;
    outcrop.castShadow = true;
    outcrop.receiveShadow = true;
    root.add(outcrop);
    colliders.push({
      x: mx,
      z: mz,
      radius: Math.max(sx, sz) * 0.62,
      maxY: my + sy + 4.0,
    });
  }

  platforms.push({
    kind: 'box',
    x: mZone.x,
    z: mZone.z,
    halfW: mZone.w * 0.5,
    halfD: mZone.d * 0.5,
    topY: mZone.topY,
  });
  // Full-height continuous cliff & rim perimeter colliders around mining plateau (blocks BOTH ground-level cliff clipping AND walking off top/into rocks!)
  addBoxWallColliders(
    colliders,
    mZone.x,
    mZone.z,
    mZone.w * 0.5 + 0.35,
    mZone.d * 0.5 + 0.35,
    mZone.topY + 8.0,
    0.92,
    (wx, wz) => wz > mZone.z + 9.5 && Math.abs(wx - 40.5) < 3.05,
  );

  // Carved stone safety balustrade along open cliff edges of the mining plateau (matches visual barrier to rim colliders!)
  const mBalY = mZone.topY + 0.02;
  const mFrontZ = mZone.z + mZone.d * 0.5 - 0.18; // -12.18
  const mBackZ = mZone.z - mZone.d * 0.5 + 0.18; // -35.82
  const mLeftX = mZone.x - mZone.w * 0.5 + 0.18; // 34.68
  const mRightX = mZone.x + mZone.w * 0.5 - 0.18; // 63.32
  propKit.buildStoneBalustradeLine(root, colliders, mLeftX, mFrontZ, 37.9, mFrontZ, mBalY, {
    pierSpacing: 3.2,
    maxY: mZone.topY + 6.0,
  });
  propKit.buildStoneBalustradeLine(root, colliders, 43.1, mFrontZ, mRightX, mFrontZ, mBalY, {
    pierSpacing: 3.4,
    maxY: mZone.topY + 6.0,
  });
  propKit.buildStoneBalustradeLine(root, colliders, mLeftX, mFrontZ, mLeftX, mBackZ, mBalY, {
    pierSpacing: 3.9,
    maxY: mZone.topY + 6.0,
    withEndPiers: false,
  });
  propKit.buildStoneBalustradeLine(root, colliders, mRightX, mFrontZ, mRightX, mBackZ, mBalY, {
    pierSpacing: 3.9,
    maxY: mZone.topY + 6.0,
    withEndPiers: false,
  });

  // Wide stone ramp staircase descending South onto dry gravel road (x=40.5 — completely clear of Upper Bridge at x=25.5!)
  buildStoneStaircase(root, platforms, colliders, mats, track, {
    x: 40.5,
    yBottom: 0,
    yTop: mZone.topY,
    zBottom: -3.5,
    zTop: -12.0,
    width: 4.8,
    steps: 12,
    torchCluster,
  });

  // Rock-arched Mine Tunnel Portal with layered granite boulders, heavy timber trusses & knee braces
  const tunnelG = new THREE.Group();
  tunnelG.position.set(53.0, mZone.topY, -31.5);
  root.add(tunnelG);
  const darkVoidMat = track(new THREE.MeshBasicMaterial({ color: 0x0b0907 }));
  const recessBox = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 4.1, 1.2)), darkVoidMat);
  recessBox.position.set(0, 2.05, -0.55);
  tunnelG.add(recessBox);
  // Surrounding irregular granite boulders forming an organic fractured cave arch around the timber frame
  const portalRockCoords: ReadonlyArray<[number, number, number, number, number, number, number, number]> = [
    [0, -3.2, 1.3, -0.3, 1.65, 2.35, 1.8, 0.4],
    [1, 3.25, 1.4, -0.25, 1.75, 2.5, 1.9, -0.6],
    [2, -2.85, 3.4, -0.2, 1.55, 1.6, 1.65, 1.1],
    [0, 2.9, 3.5, -0.25, 1.5, 1.65, 1.6, 2.2],
    [1, -1.6, 4.75, -0.3, 1.85, 1.25, 1.7, 0.3],
    [2, 0.15, 5.15, -0.35, 2.2, 1.35, 1.85, 1.6],
    [0, 1.85, 4.7, -0.28, 1.75, 1.2, 1.65, -0.9],
  ];
  for (const [gi, rx, ry, rz, sx, sy, sz, rot] of portalRockCoords) {
    const boulder = new THREE.Mesh(mineRockGeos[gi], gi % 2 === 0 ? mats.cliff : mineOutcropMat);
    boulder.position.set(rx, ry, rz);
    boulder.scale.set(sx, sy, sz);
    boulder.rotation.set(0.15 * (gi - 1), rot, 0.1 * gi);
    boulder.castShadow = true;
    boulder.receiveShadow = true;
    tunnelG.add(boulder);
  }
  const minePostGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.52, 4.6, 0.54)));
  for (const px of [-2.35, 2.35]) {
    const post = new THREE.Mesh(minePostGeo, mats.timber);
    post.position.set(px, 2.3, 0.18);
    post.castShadow = true;
    tunnelG.add(post);
    const knee = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 1.35, 0.38)), mats.wood);
    knee.position.set(px > 0 ? px - 0.5 : px + 0.5, 3.92, 0.2);
    knee.rotation.z = px > 0 ? -0.78 : 0.78;
    knee.castShadow = true;
    tunnelG.add(knee);
    // Stone plinth footing under each heavy mine timber post
    const foot = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.42, 0.82)), mats.masonry);
    foot.position.set(px, 0.21, 0.18);
    foot.receiveShadow = true;
    tunnelG.add(foot);
    colliders.push({ x: 53.0 + px, z: -31.4, radius: 0.45, maxY: mZone.topY + 5.0 });
  }
  const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(5.65, 0.54, 0.68)), mats.timber);
  lintel.position.set(0, 4.55, 0.18);
  lintel.castShadow = true;
  tunnelG.add(lintel);
  // Overhead timber lagging planks jutting forward like a true mineshaft roof
  for (let lx = -2.0; lx <= 2.01; lx += 0.8) {
    const plank = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.14, 1.35)), mats.wood);
    plank.position.set(lx, 4.86, -0.05);
    plank.castShadow = true;
    tunnelG.add(plank);
  }
  // Stacked supply crate beside portal
  const portalCrate = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.82, 0.82)), mats.wood);
  portalCrate.position.set(3.45, 0.41, 0.85);
  portalCrate.rotation.y = -0.3;
  portalCrate.castShadow = true;
  tunnelG.add(portalCrate);
  torchCluster.addSite({ x: 53.0, y: mZone.topY + 3.85, z: -30.45, scale: 0.85, range: 14, baseIntensity: 10 });
  // Solid seal across mine tunnel opening so players cannot walk into the dark portal void
  for (let tx = -2.0; tx <= 2.01; tx += 0.9) {
    colliders.push({ x: 53.0 + tx, z: -31.8, radius: 0.72, maxY: mZone.topY + 5.0 });
  }

  // Wooden Gantry Crane overlooking the waterfall canyon
  const craneG = new THREE.Group();
  craneG.position.set(37.5, mZone.topY, -29.5);
  root.add(craneG);
  const cMast = new THREE.Mesh(applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.5, 7.2, 0.5))), mats.timber);
  cMast.position.y = 3.6;
  cMast.castShadow = true;
  const cArm = new THREE.Mesh(track(new THREE.BoxGeometry(5.4, 0.36, 0.36)), mats.timber);
  cArm.position.set(-1.9, 6.4, 0);
  cArm.rotation.z = -0.32;
  cArm.castShadow = true;
  const cBrace = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.28, 0.28)), mats.wood);
  cBrace.position.set(-0.95, 4.75, 0);
  cBrace.rotation.z = 0.72;
  const cRope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 5)), mats.wood);
  cRope.position.set(-3.9, 4.1, 0);
  const cCrate = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.9, 1.1)), mats.wood);
  cCrate.position.set(-3.9, 2.2, 0);
  craneG.add(cMast, cArm, cBrace, cRope, cCrate);

  // Two Detailed Masonry Foundry Ore Smelters with stone hearth arch, iron bands & chimney cap
  const forgeBackMat = track(new THREE.MeshBasicMaterial({ color: 0x1a0c06 }));
  const emberBedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd96b27,
      emissive: 0xc2410c,
      emissiveIntensity: 0.95,
      roughness: 0.8,
    }),
  );
  for (const fx of [54.5, 58.6]) {
    const smG = new THREE.Group();
    smG.position.set(fx, mZone.topY, -16.5);
    const basePlinth = new THREE.Mesh(track(new THREE.CylinderGeometry(1.78, 1.9, 0.52, 12)), mats.slate);
    basePlinth.position.y = 0.26;
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    const body = new THREE.Mesh(track(new THREE.CylinderGeometry(1.22, 1.62, 2.85, 12)), mats.masonry);
    body.position.y = 1.85;
    body.castShadow = true;
    body.receiveShadow = true;
    const bandLow = new THREE.Mesh(track(new THREE.TorusGeometry(1.52, 0.075, 6, 16)), mats.iron);
    bandLow.rotation.x = Math.PI * 0.5;
    bandLow.position.y = 1.15;
    const bandHigh = new THREE.Mesh(track(new THREE.TorusGeometry(1.3, 0.07, 6, 16)), mats.iron);
    bandHigh.rotation.x = Math.PI * 0.5;
    bandHigh.position.y = 2.68;
    const flue = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.88, 1.9, 10)), mats.masonry);
    flue.position.y = 4.05;
    flue.castShadow = true;
    const capRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.76, 0.72, 0.24, 10)), mats.iron);
    capRing.position.y = 5.02;
    // Arched stone forge mouth framing recessed glowing embers
    const mouthArch = new THREE.Mesh(track(new THREE.TorusGeometry(0.56, 0.16, 6, 12, Math.PI)), mats.slate);
    mouthArch.position.set(0, 1.12, 1.38);
    const mouthBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 0.82, 0.2)), forgeBackMat);
    mouthBack.position.set(0, 0.92, 1.34);
    const emberGlow = new THREE.Mesh(track(new THREE.BoxGeometry(0.84, 0.34, 0.24)), emberBedMat);
    emberGlow.position.set(0, 0.68, 1.38);
    const hearthLip = new THREE.Mesh(track(new THREE.BoxGeometry(1.38, 0.22, 0.65)), mats.slate);
    hearthLip.position.set(0, 0.44, 1.56);
    smG.add(basePlinth, body, bandLow, bandHigh, flue, capRing, mouthArch, mouthBack, emberGlow, hearthLip);
    root.add(smG);
    colliders.push({ x: fx, z: -16.5, radius: 1.68, maxY: mZone.topY + 6 });
  }

  // Timber ties + Iron mine rails & 2 Composite Oak-and-Iron Crystal Ore Carts
  const tieGeo = track(new THREE.BoxGeometry(0.24, 0.06, 2.05));
  for (let tx = 41.8; tx <= 56.4; tx += 1.45) {
    const tie = new THREE.Mesh(tieGeo, mats.timber);
    tie.position.set(tx, mZone.topY + 0.03, -23.8);
    tie.receiveShadow = true;
    root.add(tie);
  }
  const railBarGeo = track(new THREE.BoxGeometry(16.0, 0.12, 0.14));
  for (const rz of [-24.5, -23.1]) {
    const rMesh = new THREE.Mesh(railBarGeo, mats.iron);
    rMesh.position.set(49.0, mZone.topY + 0.1, rz);
    root.add(rMesh);
  }
  const cartCrystalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x72e6f5,
      emissive: 0x0b7fab,
      emissiveIntensity: 0.88,
      roughness: 0.18,
      metalness: 0.28,
      flatShading: true,
    }),
  );
  const wheelGeo = track(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10));
  const cartSpireGeo = track(new THREE.ConeGeometry(0.18, 0.72, 5));
  for (const cx of [45.0, 53.5]) {
    const cart = new THREE.Group();
    cart.position.set(cx, mZone.topY + 0.18, -23.8);
    // 4 flanged iron wheels resting squarely on the rails
    for (const wx of [-0.62, 0.62]) {
      for (const wz of [-0.68, 0.68]) {
        const w = new THREE.Mesh(wheelGeo, mats.iron);
        w.rotation.x = Math.PI * 0.5;
        w.position.set(wx, 0.2, wz);
        cart.add(w);
      }
      const axle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 1.48, 6)), mats.iron);
      axle.rotation.x = Math.PI * 0.5;
      axle.position.set(wx, 0.2, 0);
      cart.add(axle);
    }
    // Weathered oak plank tub framed with dark iron corner bands & top rim
    const tub = new THREE.Mesh(track(new THREE.BoxGeometry(1.92, 0.78, 1.38)), mats.wood);
    tub.position.y = 0.66;
    tub.castShadow = true;
    tub.receiveShadow = true;
    const tubRim = new THREE.Mesh(track(new THREE.BoxGeometry(2.04, 0.1, 1.5)), mats.iron);
    tubRim.position.y = 1.06;
    const tubBelt = new THREE.Mesh(track(new THREE.BoxGeometry(1.98, 0.08, 1.44)), mats.iron);
    tubBelt.position.y = 0.52;
    const pushBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 6)), mats.iron);
    pushBar.rotation.x = Math.PI * 0.5;
    pushBar.position.set(1.16, 0.96, 0);
    // Crushed dark ore rock bed + faceted angled crystal shards (instead of a single glowing sphere!)
    const oreBed = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.68, 0)), mats.cliff);
    oreBed.scale.set(1.22, 0.42, 0.84);
    oreBed.position.y = 1.06;
    cart.add(tub, tubRim, tubBelt, pushBar, oreBed);
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2 + cx * 0.2;
      const dist = s === 0 ? 0.0 : 0.34;
      const shard = new THREE.Mesh(cartSpireGeo, cartCrystalMat);
      shard.scale.set(0.85 + (s % 2) * 0.22, 0.72 + (s === 0 ? 0.5 : (s % 3) * 0.16), 0.85);
      shard.position.set(Math.cos(ang) * dist * 1.1, 1.24 + (s === 0 ? 0.18 : 0.04), Math.sin(ang) * dist * 0.7);
      shard.rotation.set(Math.sin(ang) * 0.42, ang, -Math.cos(ang) * 0.38);
      cart.add(shard);
    }
    root.add(cart);
    colliders.push({ x: cx, z: -23.8, radius: 1.18, maxY: mZone.topY + 2 });
  }

  // All 5 INTERACTIVE CRYSTAL MINING ORES (preserved IDs: village_ore_1..5!)
  const goldVeinMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xd97706,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.65,
      flatShading: true,
    }),
  );
  const oreWorldPositions: ReadonlyArray<[number, number]> = [
    [39.8, -22.2],
    [42.2, -16.8],
    [48.5, -17.5],
    [50.2, -28.0],
    [59.0, -24.0],
  ];
  const baseRockGeo = track(new THREE.IcosahedronGeometry(0.95, 1));
  const crystalSpireGeo = track(new THREE.ConeGeometry(0.24, 1.25, 5));
  const goldNuggetGeo = track(new THREE.SphereGeometry(0.15, 6, 5));
  const haloRingGeo = track(new THREE.RingGeometry(1.18, 1.42, 28));

  oreWorldPositions.forEach(([wx, wz], idx) => {
    const wy = mZone.topY;
    const oreGroup = new THREE.Group();
    oreGroup.position.set(wx, wy, wz);
    oreGroup.userData.noMerge = true;
    root.add(oreGroup);

    const mound = new THREE.Mesh(baseRockGeo, mats.cliff);
    mound.scale.set(1.18, 0.56, 1.08);
    mound.position.y = 0.26;
    mound.rotation.y = idx * 1.1;
    mound.castShadow = true;
    mound.receiveShadow = true;
    oreGroup.add(mound);

    const crystals: THREE.Mesh[] = [];
    for (let c = 0; c < 5; c++) {
      const ang = (c / 5) * Math.PI * 2 + idx * 0.5;
      const dist = c === 0 ? 0.05 : 0.42;
      const spireMat = track(cartCrystalMat.clone());
      const spire = new THREE.Mesh(crystalSpireGeo, spireMat);
      const hScale = c === 0 ? 1.28 : 0.72 + (c % 2) * 0.26;
      spire.scale.set(0.85, hScale, 0.85);
      spire.position.set(Math.cos(ang) * dist, 0.52 + hScale * 0.34, Math.sin(ang) * dist);
      spire.rotation.set(Math.sin(ang) * 0.28, ang, -Math.cos(ang) * 0.28);
      spire.castShadow = true;
      oreGroup.add(spire);
      crystals.push(spire);
      if (c > 0) {
        const gAng = ang + 0.42;
        const nugget = new THREE.Mesh(goldNuggetGeo, goldVeinMat);
        nugget.position.set(Math.cos(gAng) * 0.62, 0.38 + (c % 2) * 0.14, Math.sin(gAng) * 0.62);
        nugget.scale.set(1.1, 0.85, 0.9);
        oreGroup.add(nugget);
      }
    }

    const haloMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const haloRing = new THREE.Mesh(haloRingGeo, haloMat);
    haloRing.rotation.x = -Math.PI * 0.5;
    haloRing.position.y = 0.08;
    oreGroup.add(haloRing);

    colliders.push({ x: wx, z: wz, radius: 1.05 });
    miningOres.push({
      id: `village_ore_${idx + 1}`,
      name: `กองแร่ผนึกคริสตั้น #${idx + 1}`,
      x: wx,
      y: wy,
      z: wz,
      group: oreGroup,
      crystals,
      haloRing,
      hitFlash: 0,
    });
  });

  addZoneSignSprite(
    root,
    track,
    'เขตเหมืองแร่ผนึกคริสตั้น',
    'ขุด 5วิ (ถุงมือ 3วิ) · ระบบออโต้ขุด',
    '#38bdf8',
    49.0,
    mZone.topY + 6.0,
    -23.0,
    1.32,
  );
  // Mining Cliff Perimeter Props (strictly clear of interactive ores village_ore_1..5!)
  propKit.buildCarvedBrazierPillar(root, colliders, 37.2, mZone.topY, -13.5, { scale: 0.92, torchCluster });
  propKit.buildStoneColumn(root, colliders, 36.2, mZone.topY, -32.2, { broken: true, scale: 1.05, rotY: 0.6 });
  propKit.buildTreasureChest(root, colliders, 46.2, mZone.topY, -31.8, 0.12, 1.02);
  propKit.buildTerracottaJars(root, colliders, 60.4, mZone.topY, -14.2, -0.35, 1.0);

  // ============================================================================
  // ZONE 2 — SOUTH-EAST BY RIVER: โรงตีเหล็ก (WATERWHEEL 11m CLEAR OF BRIDGE!)
  // ============================================================================
  const bZone = STAMINA_VILLAGE_ZONES.blacksmith;
  buildUltraMedievalHouse(root, mats, track, {
    x: bZone.x + 3.8,
    y: 0,
    z: bZone.z + 0.5,
    rotY: -1.35,
    width: 8.2,
    depth: 6.2,
    height: 2.75,
    scale: 1.02,
    withDormer: true,
    chimneySmokeList,
    smokeTex,
    colliders,
  });

  // Glowing Forge Hearth + Lean-to Shed beside Forge Hall
  const hearth = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 2.0, 1.9)), mats.masonry);
  hearth.position.set(bZone.x - 1.5, 1.0, bZone.z + 4.4);
  hearth.castShadow = true;
  const hearthFire = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.72, 0.36)), mats.coal);
  hearthFire.position.set(bZone.x - 1.5, 0.85, bZone.z + 3.44);
  root.add(hearth, hearthFire);
  torchCluster.addSite({ x: bZone.x - 1.5, y: 1.05, z: bZone.z + 3.3, scale: 0.9, range: 14, baseIntensity: 11 });
  colliders.push({ x: bZone.x - 1.5, z: bZone.z + 4.4, radius: 1.32 });

  // Anvil + Quenching Trough right in front of Blacksmith NPC
  const stump = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.52, 0.65, 8)), mats.timber);
  stump.position.set(bZone.x - 2.6, 0.32, bZone.z - 2.0);
  const anvil = new THREE.Mesh(track(new THREE.BoxGeometry(0.88, 0.36, 0.44)), mats.iron);
  anvil.position.set(bZone.x - 2.6, 0.82, bZone.z - 2.0);
  const trough = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.58, 0.75)), mats.wood);
  trough.position.set(bZone.x - 4.2, 0.29, bZone.z + 1.8);
  root.add(stump, anvil, trough);
  colliders.push({ x: bZone.x - 2.6, z: bZone.z - 2.0, radius: 0.68 });

  // Spinning Wooden Waterwheel anchored on stone mill wall at z=15.0 (11 FULL METERS north of Lower Bridge z=26.0!)
  const wheelZ = 15.0;
  const wheelBankX = getStaminaRiverCenterX(wheelZ) + 3.4;
  const millWall = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 3.0, 4.4)), mats.masonry);
  millWall.position.set(wheelBankX + 1.15, 0.9, wheelZ);
  millWall.castShadow = true;
  root.add(millWall);

  const waterwheelGroup = new THREE.Group();
  waterwheelGroup.position.set(wheelBankX, 1.85, wheelZ);
  waterwheelGroup.userData.noMerge = true;
  root.add(waterwheelGroup);
  const wheelRim = new THREE.Mesh(track(new THREE.TorusGeometry(2.3, 0.18, 8, 20)), mats.timber);
  wheelRim.rotation.y = Math.PI * 0.5;
  waterwheelGroup.add(wheelRim);
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const spoke = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 4.6, 0.18)), mats.timber);
    spoke.rotation.x = ang;
    waterwheelGroup.add(spoke);
    const paddle = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 0.14, 0.52)), mats.wood);
    paddle.position.set(0, Math.cos(ang) * 2.3, Math.sin(ang) * 2.3);
    paddle.rotation.x = ang;
    waterwheelGroup.add(paddle);
  }
  addZoneSignSprite(root, track, 'โรงตีเหล็ก', 'ตีบวกและหลอมอาวุธ', '#fb923c', bZone.x + 3.0, 8.2, bZone.z + 0.5, 1.2);
  // Blacksmith Forge Yard Props
  propKit.buildCarvedBrazierPillar(root, colliders, bZone.x - 5.2, 0, bZone.z - 2.2, { scale: 0.9, torchCluster });
  propKit.buildTerracottaJars(root, colliders, bZone.x - 3.6, 0, bZone.z + 4.4, 0.5, 1.05);
  propKit.buildWoodenParkBench(root, colliders, bZone.x - 6.6, 0, bZone.z + 3.6, 1.25, 0.96);
  propKit.buildTreasureChest(root, colliders, bZone.x + 0.6, 0, bZone.z + 6.0, -0.8, 0.98);
  propKit.buildFloweringBush(root, bZone.x - 6.2, 0, bZone.z - 4.8, { scale: 1.02, flowerColor: 'gold' });

  // ============================================================================
  // ZONE 5 — CENTER-SOUTH: ร้านค้าจิปาถะ (CLEAR OF PLAZA!) + WELL + MARKET + REAL TENTS
  // ============================================================================
  const stZone = STAMINA_VILLAGE_ZONES.store;
  buildUltraMedievalHouse(root, mats, track, {
    x: stZone.x,
    y: 0,
    z: stZone.z,
    rotY: 0.42,
    width: 6.8,
    depth: 5.4,
    height: 2.5,
    scale: 1.0,
    withAwning: true,
    awningMat: mats.awningRed,
    chimneySmokeList,
    smokeTex,
    colliders,
  });

  // Oak barrels & supply crates neatly clustered on store deck edge
  const barrelGeo = track(new THREE.CylinderGeometry(0.36, 0.34, 0.88, 10));
  for (const [bx, bz] of [
    [-7.1, 6.2],
    [-6.4, 6.8],
    [-13.8, 6.0],
  ] as const) {
    const b = new THREE.Mesh(barrelGeo, mats.wood);
    b.position.set(bx, 0.44, bz);
    b.castShadow = true;
    root.add(b);
  }

  // Detailed Stone Wishing Well (cleanly off the stepping-stone path)
  const wellG = new THREE.Group();
  wellG.position.set(5.2, 0, 10.2);
  root.add(wellG);
  const wellBase = new THREE.Mesh(track(new THREE.CylinderGeometry(1.18, 1.32, 0.96, 12)), mats.masonry);
  wellBase.position.y = 0.48;
  wellBase.castShadow = true;
  const wellRim = new THREE.Mesh(track(new THREE.TorusGeometry(1.12, 0.14, 6, 12)), mats.slate);
  wellRim.rotation.x = Math.PI * 0.5;
  wellRim.position.y = 0.98;
  const wellWater = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.95, 16)),
    track(new THREE.MeshStandardMaterial({ color: 0x165a6e, roughness: 0.06, metalness: 0.58 })),
  );
  wellWater.rotation.x = -Math.PI * 0.5;
  wellWater.position.y = 0.72;
  wellG.add(wellBase, wellRim, wellWater);
  const wellPostGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.18, 2.2, 0.18)));
  for (const wx of [-0.98, 0.98]) {
    const wp = new THREE.Mesh(wellPostGeo, mats.timber);
    wp.position.set(wx, 1.85, 0);
    wellG.add(wp);
  }
  const crank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 2.25, 6)), mats.timber);
  crank.rotation.z = Math.PI * 0.5;
  crank.position.set(0, 2.1, 0);
  const bucketRope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 5)), mats.wood);
  bucketRope.position.set(0, 1.72, 0);
  const bucket = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.14, 0.28, 8)), mats.wood);
  bucket.position.set(0, 1.32, 0);
  const bucketBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.17, 0.02, 5, 10)), mats.iron);
  bucketBand.rotation.x = Math.PI * 0.5;
  bucketBand.position.set(0, 1.4, 0);
  const wellRoof = new THREE.Mesh(track(new THREE.ConeGeometry(1.74, 1.18, 4)), mats.roof);
  wellRoof.position.y = 3.28;
  wellRoof.rotation.y = Math.PI * 0.25;
  wellRoof.castShadow = true;
  const wellEaves = new THREE.Mesh(track(new THREE.BoxGeometry(2.42, 0.16, 2.42)), mats.timber);
  wellEaves.position.y = 2.68;
  wellG.add(crank, bucketRope, bucket, bucketBand, wellEaves, wellRoof);
  colliders.push({ x: 5.2, z: 10.2, radius: 1.4 });

  // Two richly stocked Medieval Market Stalls (braced timber frames, woven linen awnings, layered produce!)
  const stallPostGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.14, 2.38, 0.14)));
  const buildStockedStall = (mx: number, mz: number, ry: number, mat: THREE.Material) => {
    const sg = new THREE.Group();
    sg.position.set(mx, 0, mz);
    sg.rotation.y = ry;
    root.add(sg);
    for (const px of [-1.55, 1.55]) {
      for (const pz of [-0.92, 0.92]) {
        const post = new THREE.Mesh(stallPostGeo, mats.timber);
        post.position.set(px, 1.19, pz);
        post.castShadow = true;
        sg.add(post);
      }
      // Corner timber braces supporting canopy
      const brace = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.62, 0.1)), mats.wood);
      brace.position.set(px, 2.04, 0.72);
      brace.rotation.x = 0.78;
      sg.add(brace);
    }
    const counter = new THREE.Mesh(
      applyWorldBoxWoodUVs(track(new THREE.BoxGeometry(3.22, 0.9, 1.06)), 1.8),
      mats.wood,
    );
    counter.position.set(0, 0.45, 0.25);
    counter.castShadow = true;
    counter.receiveShadow = true;
    const counterTop = new THREE.Mesh(
      applyWorldBoxWoodUVs(track(new THREE.BoxGeometry(3.32, 0.08, 1.18)), 1.8),
      mats.wood,
    );
    counterTop.position.set(0, 0.92, 0.25);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(3.64, 0.08, 2.6)), mat);
    roof.position.set(0, 2.42, 0);
    roof.rotation.x = 0.24;
    roof.castShadow = true;
    // Hanging front valance flap giving canopy authentic thickness & depth
    const valance = new THREE.Mesh(track(new THREE.BoxGeometry(3.64, 0.26, 0.06)), mat);
    valance.position.set(0, 2.0, 1.24);
    sg.add(counter, counterTop, roof, valance);

    // Produce crates with organic muted crops (bread loaves, apples, leafy greens)
    for (const cx of [-0.95, 0, 0.95]) {
      const box = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.24, 0.62)), mats.timber);
      box.position.set(cx, 1.08, 0.28);
      sg.add(box);
      const col = cx < 0 ? mats.flowerRed : cx === 0 ? mats.flowerGold : mats.leafMat;
      for (let k = 0; k < 4; k++) {
        const item = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.11, 0)), col);
        item.scale.set(cx === 0 ? 1.25 : 1.0, 0.78, 1.0);
        item.position.set(cx + (k - 1.5) * 0.15, 1.24, 0.2 + (k % 2) * 0.16);
        item.rotation.set(k * 0.4, k * 1.1, 0.2);
        sg.add(item);
      }
    }
    const sack = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.36, 1)), mats.tentCanvas);
    sack.scale.set(1.0, 1.22, 0.9);
    sack.position.set(1.9, 0.42, 0.2);
    sack.castShadow = true;
    sg.add(sack);
    const lan = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.09, 0.22, 6)), mats.lanternAmber);
    lan.position.set(-1.35, 1.9, 0.9);
    sg.add(lan);
    colliders.push({ x: mx, z: mz, radius: 1.65 });
  };
  buildStockedStall(8.8, 14.5, -0.35, mats.awningRed);
  buildStockedStall(14.8, 19.2, -0.68, mats.awningBlue);

  // Cozy Traveler Campsite with 2 AUTHENTIC A-Frame Ridge Tents + Organic Stone Campfire + Weathered Log Benches
  const camp = STAMINA_VILLAGE_ZONES.campsite;
  const campBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.92, 1.05, 0.08, 12)), mats.soil);
  campBase.position.set(camp.x, 0.04, camp.z);
  campBase.receiveShadow = true;
  root.add(campBase);
  const stoneFireGeo = track(new THREE.DodecahedronGeometry(0.24, 0));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const st = new THREE.Mesh(stoneFireGeo, i % 2 === 0 ? mats.cliff : mats.slate);
    st.scale.set(1.1 + (i % 3) * 0.14, 0.62 + (i % 2) * 0.18, 0.92);
    st.position.set(camp.x + Math.cos(a) * 0.82, 0.12, camp.z + Math.sin(a) * 0.82);
    st.rotation.set(i * 0.3, a, 0.15);
    st.castShadow = true;
    root.add(st);
  }
  const campCoal = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.56, 0.18, 7)), mats.coal);
  campCoal.position.set(camp.x, 0.1, camp.z);
  root.add(campCoal);
  // Crossed firewood logs sitting inside the stone hearth
  const logGeo = track(new THREE.CylinderGeometry(0.08, 0.1, 0.95, 7));
  for (let l = 0; l < 3; l++) {
    const la = (l / 3) * Math.PI * 2 + 0.4;
    const fLog = new THREE.Mesh(logGeo, mats.timber);
    fLog.position.set(camp.x + Math.cos(la) * 0.24, 0.24, camp.z + Math.sin(la) * 0.24);
    fLog.rotation.set(Math.sin(la) * 0.88, la, Math.cos(la) * 0.88);
    root.add(fLog);
  }
  torchCluster.addSite({ x: camp.x, y: 0.36, z: camp.z, scale: 0.96, range: 16, baseIntensity: 11 });
  colliders.push({ x: camp.x, z: camp.z, radius: 1.0 });

  for (const [bx, bz, ry] of [
    [camp.x - 1.9, camp.z - 0.6, 0.25],
    [camp.x + 1.9, camp.z - 0.4, -0.3],
  ] as const) {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, 0, bz);
    bGroup.rotation.y = ry;
    const bench = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.26, 2.05, 8)), mats.wood);
    bench.rotation.z = Math.PI * 0.5;
    bench.position.y = 0.28;
    bench.castShadow = true;
    const bCapL = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.24, 0.42)), mats.timber);
    bCapL.position.set(-0.75, 0.12, 0);
    const bCapR = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.24, 0.42)), mats.timber);
    bCapR.position.set(0.75, 0.12, 0);
    bGroup.add(bench, bCapL, bCapR);
    root.add(bGroup);
  }
  buildRealisticRidgeTent(root, mats, track, camp.x - 3.9, camp.z + 3.4, 0.68, colliders);
  buildRealisticRidgeTent(root, mats, track, camp.x + 4.1, camp.z + 2.8, -0.58, colliders);

  // Market, General Store, Crossroads Plaza, Campsite & South Village Entrance Storytelling Props
  // General Store front accents
  propKit.buildTreasureChest(root, colliders, -13.6, 0, 7.6, 0.42, 0.98);
  propKit.buildTerracottaJars(root, colliders, -12.2, 0, 8.8, -0.25, 1.0);
  propKit.buildScrollTable(root, colliders, -14.2, 0, 3.2, 1.2, 0.92);
  propKit.buildWoodenParkBench(root, colliders, 2.2, 0, 9.8, -0.55, 0.95);
  propKit.buildFloweringBush(root, -15.6, 0, 5.2, { scale: 1.05, flowerColor: 'pink' });
  propKit.buildFloweringBush(root, 3.4, 0, 12.2, { scale: 0.95, flowerColor: 'cream' });
  propKit.buildFloweringBush(root, 10.6, 0, 12.6, { scale: 0.95, flowerColor: 'gold' });

  // Crossroads Plaza perimeter accents (strictly clear of central logo medallion, roads & guard patrols!)
  propKit.buildWoodenParkBench(root, colliders, -5.8, 0, -11.4, 0.72, 0.95);
  propKit.buildWoodenParkBench(root, colliders, 5.8, 0, -11.4, -0.72, 0.95);
  propKit.buildOfferingBowlPedestal(root, colliders, -7.5, 0, -2.8, 0.3, 0.95);
  propKit.buildTerracottaJars(root, colliders, 7.5, 0, -3.1, -0.4, 0.95);
  propKit.buildFloweringBush(root, -9.25, 0, -7.5, { scale: 0.95, flowerColor: 'pink' });
  propKit.buildFloweringBush(root, 9.25, 0, -7.5, { scale: 0.95, flowerColor: 'cream' });

  // Campsite traveler props
  propKit.buildTreasureChest(root, colliders, camp.x - 1.5, 0, camp.z + 4.4, 0.2, 0.96);
  propKit.buildTerracottaJars(root, colliders, camp.x + 2.0, 0, camp.z + 4.2, -0.35, 0.95);
  propKit.buildFloweringBush(root, camp.x + 6.4, 0, camp.z + 1.4, { scale: 1.0, flowerColor: 'pink' });

  // Grand South Village Entrance Gate Approach (z = 59.5..66.2, just before edge portal at z = 71)
  propKit.buildGuardianStatue(root, colliders, -4.6, 0, 64.2, 0.35, 1.06);
  propKit.buildGuardianStatue(root, colliders, 4.6, 0, 64.2, -0.35, 1.06);
  propKit.buildCarvedBrazierPillar(root, colliders, -4.4, 0, 59.5, { scale: 1.0, torchCluster });
  propKit.buildStoneColumn(root, colliders, -7.2, 0, 66.2, { broken: false, scale: 1.0 });
  propKit.buildStoneColumn(root, colliders, 7.2, 0, 66.2, { broken: false, scale: 1.0 });
  propKit.buildFloweringBush(root, -6.2, 0, 63.4, { scale: 1.1, flowerColor: 'pink' });
  propKit.buildFloweringBush(root, 6.2, 0, 63.4, { scale: 1.1, flowerColor: 'gold' });

  // ============================================================================
  // ZONE 6 — SOUTH-WEST: COTTAGES + CONSTRUCTION HOUSE + LUSH GARDENS + EXPANSION PLOTS
  // ============================================================================
  buildUltraMedievalHouse(root, mats, track, {
    x: -33.0,
    y: 0,
    z: 14.0,
    rotY: 0.85,
    scale: 0.94,
    chimneySmokeList,
    smokeTex,
    colliders,
  });
  buildUltraMedievalHouse(root, mats, track, {
    x: -26.0,
    y: 0,
    z: 3.5,
    rotY: 1.2,
    scale: 0.86,
    chimneySmokeList,
    smokeTex,
    colliders,
  });

  // Under-Construction Medieval House with notched rafters, scaffolding & lumber pile
  const conG = new THREE.Group();
  conG.position.set(-34.0, 0, 31.0);
  conG.rotation.y = 0.52;
  root.add(conG);
  const cPlinth = new THREE.Mesh(track(new THREE.BoxGeometry(7.0, 0.72, 5.8)), mats.masonry);
  cPlinth.position.y = 0.3;
  cPlinth.receiveShadow = true;
  conG.add(cPlinth);
  const conPostGeo = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.24, 3.6, 0.24)));
  for (const px of [-3.2, -1.05, 1.05, 3.2]) {
    for (const pz of [-2.6, 2.6]) {
      const p = new THREE.Mesh(conPostGeo, mats.timber);
      p.position.set(px, 2.15, pz);
      p.castShadow = true;
      conG.add(p);
    }
  }
  for (const pz of [-2.6, 2.6]) {
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 0.24, 0.26)), mats.timber);
    beam.position.set(0, 3.9, pz);
    conG.add(beam);
  }
  // Angled roof trusses
  for (const px of [-3.1, 0, 3.1]) {
    for (const side of [-1, 1]) {
      const rafter = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.18, 3.6)), mats.wood);
      rafter.position.set(px, 4.95, side * 1.45);
      rafter.rotation.x = side * 0.62;
      conG.add(rafter);
    }
  }
  const scaff = new THREE.Mesh(
    applyWorldBoxWoodUVs(track(new THREE.BoxGeometry(4.2, 0.12, 1.0)), 1.8),
    mats.wood,
  );
  scaff.position.set(0, 1.9, 3.45);
  conG.add(scaff);
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.2, 3.4, 7)), mats.wood);
    log.rotation.z = Math.PI * 0.5;
    log.position.set(4.8, 0.2 + (i > 2 ? 0.3 : 0), -0.6 + (i % 3) * 0.42);
    conG.add(log);
  }
  colliders.push({ x: -34.0, z: 31.0, radius: 3.4 });

  // 4 Raised Timber Garden Planter Beds growing multi-layered organic leafy cabbages & greens!
  const outerLeafGeo = track(new THREE.DodecahedronGeometry(0.22, 0));
  const innerHeartGeo = track(new THREE.DodecahedronGeometry(0.14, 0));
  const planterSideLongGeo = track(new THREE.BoxGeometry(3.85, 0.34, 0.16));
  const planterSideShortGeo = track(new THREE.BoxGeometry(0.16, 0.34, 3.1));
  const planterPostGeo = track(new THREE.BoxGeometry(0.22, 0.44, 0.22));
  let bedSeed = 0;
  for (const gx of [-20.2, -15.8]) {
    for (const gz of [20.0, 24.0]) {
      bedSeed++;
      // Raised oak plank border with corner posts
      for (const sz of [-1.52, 1.52]) {
        const rail = new THREE.Mesh(planterSideLongGeo, mats.wood);
        rail.position.set(gx, 0.17, gz + sz);
        rail.castShadow = true;
        rail.receiveShadow = true;
        root.add(rail);
      }
      for (const sx of [-1.84, 1.84]) {
        const rail = new THREE.Mesh(planterSideShortGeo, mats.wood);
        rail.position.set(gx + sx, 0.17, gz);
        rail.castShadow = true;
        rail.receiveShadow = true;
        root.add(rail);
      }
      for (const sx of [-1.86, 1.86]) {
        for (const sz of [-1.54, 1.54]) {
          const post = new THREE.Mesh(planterPostGeo, mats.timber);
          post.position.set(gx + sx, 0.22, gz + sz);
          root.add(post);
        }
      }
      const soil = new THREE.Mesh(track(new THREE.BoxGeometry(3.52, 0.26, 2.88)), mats.soil);
      soil.position.set(gx, 0.13, gz);
      soil.receiveShadow = true;
      root.add(soil);
      // Organic multi-layered cabbage heads (angled leaf rosette + inner heart — ZERO glossy spheres!)
      for (let r = -1; r <= 1; r++) {
        for (let c = -1; c <= 1; c++) {
          const idx = bedSeed * 13 + (r + 1) * 3 + (c + 1);
          const cropG = new THREE.Group();
          const jx = ((idx * 7) % 10 - 5) * 0.015;
          const jz = ((idx * 11) % 10 - 5) * 0.015;
          const sz = 0.88 + ((idx * 5) % 6) * 0.05;
          cropG.position.set(gx + c * 0.94 + jx, 0.28, gz + r * 0.78 + jz);
          cropG.rotation.y = idx * 0.9;
          cropG.scale.setScalar(sz);
          for (let lf = 0; lf < 4; lf++) {
            const la = (lf / 4) * Math.PI * 2 + (idx % 3) * 0.2;
            const leaf = new THREE.Mesh(
              outerLeafGeo,
              lf % 2 === 0 ? mats.leafMat : mats.leafLightMat,
            );
            leaf.scale.set(1.18, 0.42, 0.92);
            leaf.position.set(Math.cos(la) * 0.13, 0.08, Math.sin(la) * 0.13);
            leaf.rotation.set(Math.sin(la) * 0.28, la, -Math.cos(la) * 0.28);
            leaf.castShadow = true;
            cropG.add(leaf);
          }
          const heart = new THREE.Mesh(innerHeartGeo, mats.cropHeartMat);
          heart.scale.set(1.0, 0.72, 1.0);
          heart.position.y = 0.14;
          cropG.add(heart);
          root.add(cropG);
        }
      }
    }
  }

  // Two Fenced Straw-and-Earth Farm Pens with hay bales & water troughs (solid wooden fence colliders!)
  const hayMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa68d52,
      bumpMap: uTex.penGroundBump,
      bumpScale: 0.2,
      roughness: 0.96,
    }),
  );
  const buildFencedPlot = (fx: number, fz: number, fw: number, fd: number) => {
    const postG = applyVerticalPostBoxUVs(track(new THREE.BoxGeometry(0.24, 1.08, 0.24)));
    for (const [ax, az, bx, bz] of [
      [fx - fw * 0.5, fz - fd * 0.5, fx + fw * 0.5, fz - fd * 0.5],
      [fx - fw * 0.5, fz + fd * 0.5, fx + fw * 0.5, fz + fd * 0.5],
      [fx - fw * 0.5, fz - fd * 0.5, fx - fw * 0.5, fz + fd * 0.5],
      [fx + fw * 0.5, fz - fd * 0.5, fx + fw * 0.5, fz + fd * 0.5],
    ]) {
      const p = new THREE.Mesh(postG, mats.timber);
      p.position.set(ax, 0.54, az);
      p.castShadow = true;
      root.add(p);
      // Mid fence post on long sides for authentic medieval paddock look
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const len = Math.hypot(bx - ax, bz - az);
      if (len > 5.0) {
        const midP = new THREE.Mesh(postG, mats.timber);
        midP.position.set(mx, 0.52, mz);
        midP.castShadow = true;
        root.add(midP);
      }
      const r1 = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.11, 0.09)), mats.wood);
      r1.position.set(mx, 0.78, mz);
      r1.rotation.y = -Math.atan2(bz - az, bx - ax);
      r1.castShadow = true;
      const r2 = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.11, 0.09)), mats.wood);
      r2.position.set(mx, 0.42, mz);
      r2.rotation.y = -Math.atan2(bz - az, bx - ax);
      r2.castShadow = true;
      root.add(r1, r2);
    }
    const dirtPad = new THREE.Mesh(track(new THREE.BoxGeometry(fw - 0.35, 0.06, fd - 0.35)), mats.penGround);
    dirtPad.position.set(fx, 0.025, fz);
    dirtPad.receiveShadow = true;
    root.add(dirtPad);
    // Hay bale cluster & wooden trough adding lived-in warmth inside paddock
    const hay1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.58, 0.72)), hayMat);
    hay1.position.set(fx - fw * 0.32, 0.31, fz - fd * 0.25);
    hay1.rotation.y = 0.22;
    hay1.castShadow = true;
    hay1.receiveShadow = true;
    const hay2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.52, 0.64)), hayMat);
    hay2.position.set(fx - fw * 0.28, 0.28, fz - fd * 0.04);
    hay2.rotation.y = -0.35;
    hay2.castShadow = true;
    const trough = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.44, 0.58)), mats.timber);
    trough.position.set(fx + fw * 0.28, 0.24, fz - fd * 0.26);
    trough.castShadow = true;
    const troughWater = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.26, 0.36)),
      track(new THREE.MeshStandardMaterial({ color: 0x3a6470, roughness: 0.14, metalness: 0.4 })),
    );
    troughWater.rotation.x = -Math.PI * 0.5;
    troughWater.position.set(fx + fw * 0.28, 0.47, fz - fd * 0.26);
    root.add(hay1, hay2, trough, troughWater);
    addBoxWallColliders(colliders, fx, fz, fw * 0.5, fd * 0.5, 1.8, 1.4);
  };
  buildFencedPlot(-18.5, 35.8, 8.6, 6.2);
  buildFencedPlot(-7.5, 36.8, 7.6, 5.8);

  // ============================================================================
  // SOFT LOW LEAFY MEADOW SHRUBS (REPLACES green traffic-cone spikes!)
  // ============================================================================
  const shrubGeo = track(new THREE.SphereGeometry(0.4, 6, 5));
  const shPos = shrubGeo.attributes.position;
  for (let i = 0; i < shPos.count; i++) {
    const sx = shPos.getX(i);
    const sy = shPos.getY(i);
    const sz = shPos.getZ(i);
    const bump = 0.88 + Math.sin(sx * 4.8 + sz * 4.1) * 0.16 + Math.cos(sy * 5.0) * 0.1;
    shPos.setXYZ(i, sx * bump * 1.28, sy * bump * 0.62, sz * bump * 1.12);
  }
  shrubGeo.computeVertexNormals();
  const shrubMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.01,
    }),
  );
  const shrubCount = 56;
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let placed = 0;
  for (let i = 0; i < 420 && placed < shrubCount; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 18 + Math.sqrt((i % shrubCount) / shrubCount) * 48;
    const gx = Math.cos(a) * r;
    const gz = Math.sin(a) * r;
    const gy = groundHeightAt(gx, gz, 'village');
    if (gy < -0.1) continue; // skip riverbed
    if (Math.hypot(gx, gz + 7.5) < 11.0) continue; // skip main plaza
    if (Math.abs(gx) < 5.0 && gz > -4 && gz < 74) continue; // skip south avenue & edge portal
    if (Math.abs(gx - getStaminaRiverCenterX(gz)) < 6.2) continue; // skip river channel
    if (Math.hypot(gx + 10.5, gz - 4.5) < 7.8) continue; // skip store yard
    if (Math.hypot(gx - 42.5, gz - 16.0) < 8.5) continue; // skip blacksmith yard
    const s = 0.65 + ((i * 11) % 10) * 0.065;
    dummy.position.set(gx, gy + 0.14 * s, gz);
    dummy.rotation.set(0, i * 1.37, 0);
    dummy.scale.set(s * (1.1 + (i % 3) * 0.14), s * 0.72, s);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(placed, dummy.matrix);
    col.setHSL(0.24 + ((i * 5) % 10) * 0.008, 0.22 + (i % 3) * 0.04, 0.21 + ((i * 3) % 8) * 0.018);
    shrubInst.setColorAt(placed, col);
    placed++;
  }
  shrubInst.count = placed;
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  shrubInst.receiveShadow = true;
  root.add(shrubInst);

  // Broad continuous sculpted Alpine Valley Mountain Ridge Ring (ZERO sharp Egyptian-pyramid cones!)
  const ridgeSegU = 96;
  const ridgeSegV = 12;
  const ridgeGeo = track(new THREE.BufferGeometry());
  const rPos: number[] = [];
  const rUv: number[] = [];
  const rIdx: number[] = [];
  for (let iv = 0; iv <= ridgeSegV; iv++) {
    const v = iv / ridgeSegV;
    const rad = THREE.MathUtils.lerp(88, 172, v);
    const bell = Math.sin(v * Math.PI);
    for (let iu = 0; iu <= ridgeSegU; iu++) {
      const u = iu / ridgeSegU;
      const ang = u * Math.PI * 2;
      const m1 = Math.sin(ang * 5 + 0.7) * 0.3;
      const m2 = Math.cos(ang * 9 - 0.4) * 0.2;
      const m3 = Math.sin(ang * 15 + v * 3.1) * 0.1;
      const ridgeProfile = (0.76 + m1 + m2 + m3) * bell;
      const y = -2.0 + Math.max(0, ridgeProfile) * 44.0;
      rPos.push(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      rUv.push(u * 12, v * 2);
    }
  }
  for (let iv = 0; iv < ridgeSegV; iv++) {
    for (let iu = 0; iu < ridgeSegU; iu++) {
      const a = iv * (ridgeSegU + 1) + iu;
      const b = a + 1;
      const c = a + (ridgeSegU + 1);
      const d = c + 1;
      rIdx.push(a, c, b, b, c, d);
    }
  }
  ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  ridgeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
  ridgeGeo.setIndex(rIdx);
  ridgeGeo.computeVertexNormals();
  const farRidgeRockTile = loadTerrainTileTexture('cave_rock.jpg', 1, 1);
  const farMtnMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  farMtnMat.customProgramCacheKey = () => 'village-far-ridge-triplanar-v1';
  farMtnMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFarRockTex = { value: farRidgeRockTile };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFarWorldPos;
        varying vec3 vFarWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFarWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vFarWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uFarRockTex;
        varying vec3 vFarWorldPos;
        varying vec3 vFarWorldNormal;
        vec3 sampleFarTriplanar(sampler2D tex, vec3 wp, vec3 nrm, float scale) {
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
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 fn = normalize(vFarWorldNormal);
        vec3 rotWp = vec3(vFarWorldPos.x * 0.866 - vFarWorldPos.z * 0.5, vFarWorldPos.y, vFarWorldPos.x * 0.5 + vFarWorldPos.z * 0.866);
        vec3 rockA = sampleFarTriplanar(uFarRockTex, vFarWorldPos, fn, 0.022);
        vec3 rockB = sampleFarTriplanar(uFarRockTex, rotWp, fn, 0.052);
        vec3 rockCol = mix(rockA, rockB, 0.42);
        float strata = 0.86 + 0.14 * sin(vFarWorldPos.y * 0.28 + vFarWorldPos.x * 0.03);
        float foothillT = smoothstep(3.0, 20.0, vFarWorldPos.y);
        vec3 valleyMoss = vec3(0.32, 0.43, 0.28) * (0.88 + 0.12 * rockCol.g);
        diffuseColor.rgb = mix(valleyMoss, rockCol * strata * 1.15, foothillT);`,
      );
  };
  const farRidgeMesh = new THREE.Mesh(ridgeGeo, farMtnMat);
  root.add(farRidgeMesh);

  // Continuous natural outer perimeter barrier colliders + rocky accents so players NEVER walk outside the map!
  const perimGeo = createAngularRockGeometry(2, track);
  const perimMat = track(mats.cliff.clone());
  perimMat.color.setHex(0xa8afa8);
  const perimCount = 18;
  for (let i = 0; i < perimCount; i++) {
    const a = (i / perimCount) * Math.PI * 2;
    const pr = 72.5;
    const px = Math.cos(a) * pr;
    const pz = Math.sin(a) * pr;
    if (Math.abs(px) < 9.5 && pz > 60) continue; // clear around south edge portal
    const m = new THREE.Mesh(perimGeo, perimMat);
    const sc = 3.0 + (i % 3) * 1.1;
    m.position.set(px, groundHeightAt(px, pz, 'village') + sc * 0.25, pz);
    m.scale.set(sc * 1.4, sc * 0.72, sc * 1.15);
    m.rotation.y = a + i * 0.8;
    m.receiveShadow = true;
    root.add(m);
  }
  for (let a = 0; a < Math.PI * 2; a += 0.022) {
    const pr = 71.5;
    const wx = Math.cos(a) * pr;
    const wz = Math.sin(a) * pr;
    if (Math.abs(wx) < 5.5 && wz > 64) continue; // keep entrance to south portal (0, 71) open
    colliders.push({ x: wx, z: wz, radius: 1.05, maxY: 16 });
  }

  mergeStaticGroupByMaterial(root);

  return {
    update: (_dt: number, sceneryClock: number, freezeScenery: boolean) => {
      if (freezeScenery) return;
      riverFlow.timeUniform.value = sceneryClock;
      waterfallFlow.timeUniform.value = sceneryClock;
      waterwheelGroup.rotation.x = sceneryClock * 0.92;

      const foamT = (sceneryClock * 0.72) % 1;
      wfFoamRing.scale.setScalar(0.85 + foamT * 0.62);
      wfMistMat.opacity = (1 - foamT) * 0.56;

      for (let i = 0; i < chimneySmokeList.length; i++) {
        const sm = chimneySmokeList[i];
        const raw = sceneryClock * 0.2 + sm.phase;
        const t = raw - Math.floor(raw);
        const fadeIn = Math.min(1, t / 0.18);
        const fadeOut = Math.max(0, 1 - Math.max(0, t - 0.24) / 0.76);
        const alpha = fadeIn * fadeOut * fadeOut * 0.22;
        const rise = t * 2.85;
        const swayX = Math.sin(sceneryClock * 0.8 + sm.phase * 6.283 + t * 2.2) * (0.06 + t * 0.42);
        const swayZ = -t * 0.72 + Math.cos(sceneryClock * 0.65 + sm.phase * 4.4) * t * 0.22;
        sm.sprite.position.set(sm.baseX + swayX, sm.baseY + rise, sm.baseZ + swayZ);
        const sc = 0.52 + Math.pow(t, 0.75) * 1.42;
        sm.sprite.scale.set(sc, sc * (0.95 + t * 0.18), 1);
        sm.material.opacity = alpha;
        sm.material.rotation = sm.rotBase + t * 0.85 * sm.rotDir;
      }
    },
  };
}
