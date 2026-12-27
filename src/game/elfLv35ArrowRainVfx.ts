import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';

/**
 * Verbatim 8x10 Lv.35 Elf Archer VFX Sprite Sheet (2304 x 1728 RGBA, 8 cols x 10 rows, 80 frames).
 * Cell size: 288 x 172.8 px (exact aspect ratio 5:3 = 1.6667).
 */
export const ELF_LV35_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiC4eQLeBZT2tchisRzs7N8fuRj3pyTFFrTZd_PwghGPcKbzUkJWD_i8k8qUYuQ79Ye2d13lFOoQvvg_o3gsphp732gNy9xQOIaT6dBD59Qd_jxeBa39cXcC2bmvVxcQJqDynePXPxk2ra9IsvXJqJxYT93byxKAXYVfKcxfGu5laImBTNS76s4PoWcAgPi/s2304/6000.png';

/**
 * Graceful 2.25s rhythmic 60 FPS duration across all 80 frames (8x10 grid):
 * staggered bow releases (0.36-1.17s) float across a high sky arch before raining down like emerald meteors.
 */
export const ELF_LV35_DURATION = 2.25;
export const ELF_LV35_COLS = 8;
export const ELF_LV35_ROWS = 10;
export const ELF_LV35_TOTAL_FRAMES = 80;
const CELL_ASPECT = 288 / 172.8;

export type ElfLv35Quality = 'low' | 'medium' | 'high';

export type ElfLv35BeatKind =
  | 'charge'
  | 'peak_draw'
  | 'release'
  | 'rain_impact'
  | 'ground_blast'
  | 'recover';

export interface ArrowRainHitEvent {
  kind: 'arrow_impact' | 'ground_blast';
  arrowIndex: number;
  damageMultiplier: number;
  center: THREE.Vector3;
  radius: number;
  direction: THREE.Vector3;
  pierce: boolean;
  stagger: boolean;
  knockback: boolean;
  knockdown: boolean;
  isCritical: boolean;
}

export interface ArrowRainMotionState {
  phase: ElfLv35BeatKind;
  isIFrame: boolean;
}

export interface PlayArrowRainOptions {
  origin?: THREE.Vector3 | { position: THREE.Vector3 };
  caster?: THREE.Vector3 | { position: THREE.Vector3 };
  targetArea?: THREE.Vector3;
  aimYaw?: number;
  groundY?: number;
  targets?: ReadonlyArray<{ position: THREE.Vector3; state?: string }>;
  getWeaponWorldPos?: (out: THREE.Vector3) => void;
  damageCallback?: (event: ArrowRainHitEvent) => void;
  onHit?: (event: ArrowRainHitEvent) => void;
  onMotion?: (state: ArrowRainMotionState) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: ElfLv35BeatKind, index?: number) => void;
  onComplete?: () => void;
}

interface PhoenixRainArrow {
  index: number;
  group: THREE.Group;
  trailH: THREE.Mesh;
  trailV: THREE.Mesh;
  trailMat: THREE.ShaderMaterial;
  mats: Array<THREE.ShaderMaterial | THREE.MeshBasicMaterial>;
  launchPos: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  landPos: THREE.Vector3;
  launched: boolean;
  impacted: boolean;
  launchTime: number;
  impactTime: number;
  spreadRight: number;
  spreadForward: number;
  zenithHeight: number;
  fanAngle: number;
}

interface ArrowImpactBurst {
  ring: THREE.Mesh;
  flash: THREE.Mesh;
  flare: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  flashMat: THREE.MeshBasicMaterial;
  flareMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  triggered: boolean;
  startTime: number;
}

interface ActiveArrowRain {
  options: PlayArrowRainOptions;
  origin: THREE.Vector3;
  aimYaw: number;
  groundY: number;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  targetArea: THREE.Vector3;
  trackedTarget: { position: THREE.Vector3; state?: string } | null;
  elapsed: number;
  flags: {
    chargeAudio: boolean;
    peakAudio: boolean;
    releaseAudio: boolean;
    groundBlastFired: boolean;
    recoverAudio: boolean;
  };
  root: THREE.Group;
  vfxRig: THREE.Group;
  wingA: THREE.Group;
  wingB: THREE.Group;
  holderA: THREE.Group;
  holderB: THREE.Group;
  quadMainA: THREE.Mesh;
  quadMainB: THREE.Mesh;
  quadGlowA: THREE.Mesh;
  quadGlowB: THREE.Mesh;
  spriteMainMat: THREE.ShaderMaterial;
  spriteGlowMat: THREE.ShaderMaterial;
  projBloomDarkMat: THREE.MeshBasicMaterial;
  projBloomLightMat: THREE.MeshBasicMaterial;
  // Ground-projected blast decals & soft wind pillar (Rows 7-10)
  spriteGroundBlast: THREE.Mesh;
  spriteGroundBlastMat: THREE.ShaderMaterial;
  runeShockwaveDecal: THREE.Mesh;
  blastWindPillar: THREE.Mesh;
  blastRingOuter: THREE.Mesh;
  blastRingInner: THREE.Mesh;
  // Character & Bow dual-tone volumetric green auras
  charHaloOuter: THREE.Mesh;
  charHaloInner: THREE.Mesh;
  charAuraCylinder: THREE.Mesh;
  weaponGlowOuter: THREE.Mesh;
  weaponGlowInner: THREE.Mesh;
  weaponGlowRing: THREE.Mesh;
  // 10 glowing emerald avian-headed arrows + 10 detonation bursts
  arrows: PhoenixRainArrow[];
  bursts: ArrowImpactBurst[];
  // Synced tri-light rig (bow charge key + airborne cluster light + target explosion light)
  bowLight: PooledVfxLight;
  clusterLight: PooledVfxLight;
  impactLight: PooledVfxLight;
  // Swirling wind feathers & floating embers
  featherMesh: THREE.InstancedMesh;
  featherCount: number;
  featherSeeds: Float32Array;
  motionState: ArrowRainMotionState;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _bowPos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _liveRight = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler();

const EMERALD_HEX = 0x00ff88;
const JADE_HEX = 0x00c853;
const DEEP_JADE_HEX = 0x047857;
const MINT_GOLD_CORE_HEX = 0xd6ffe0;

const SPRITE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalMatrix * normal;
    vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 0.0, 1.0);
    vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SPRITE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uCols;
  uniform float uRows;
  uniform float uFrameA;
  uniform float uFrameB;
  uniform float uBlend;
  uniform float uOpacity;
  uniform float uAlphaLow;
  uniform float uAlphaHigh;
  uniform float uCoreBoost;
  uniform float uAdditiveMode;
  uniform float uTopFeather;
  uniform float uTime;
  uniform float uEmerge;
  uniform float uShimmer;

  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewV;

  vec4 sampleFrame(float frameIdx, vec2 localUv, float emerge, float waveMod) {
    float idx = clamp(floor(frameIdx + 0.001), 0.0, uCols * uRows - 1.0);
    float col = mod(idx, uCols);
    float row = floor(idx / uCols);

    vec2 warp = vec2(
      sin(localUv.y * 10.5 - uTime * 9.0 + localUv.x * 4.5),
      cos(localUv.x * 9.5 + uTime * 7.8 - localUv.y * 4.0)
    ) * (0.0045 * (0.55 + 0.45 * waveMod));
    vec2 warpedUv = clamp(localUv + warp, vec2(0.0), vec2(1.0));

    float edgeX = smoothstep(0.0, 0.10, warpedUv.x) * smoothstep(0.0, 0.10, 1.0 - warpedUv.x);
    float edgeY = smoothstep(0.0, 0.085, warpedUv.y) * smoothstep(0.0, max(0.095, uTopFeather + 0.03), 1.0 - warpedUv.y);
    vec2 ellip = (warpedUv - vec2(0.5)) * vec2(1.90, 1.94);
    float radialFeather = 1.0 - smoothstep(0.56, 0.99, length(ellip));
    float edgeMask = edgeX * edgeY * mix(0.68, 1.0, radialFeather);

    vec2 padded = mix(vec2(0.010, 0.012), vec2(0.990, 0.988), warpedUv);
    float u = (col + padded.x) / uCols;
    float v = 1.0 - (row + (1.0 - padded.y)) / uRows;

    vec4 tex = texture2D(uMap, vec2(u, v));

    float lowThresh = mix(0.54, uAlphaLow, emerge);
    float highThresh = mix(0.88, uAlphaHigh, emerge);
    float alphaTrim = smoothstep(lowThresh, highThresh, tex.a);
    float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
    float energyLow = mix(0.34, 0.04, emerge);
    float energyHigh = mix(0.72, 0.26, emerge);
    float energyMask = smoothstep(energyLow, energyHigh, tex.g * 0.95 + lum * 0.25);

    float cleanA = alphaTrim * energyMask * edgeMask * mix(0.86, 1.06, waveMod);

    // Emerald (#00FF88), Jade (#00C853), & bright mint-gold core grading
    vec3 jade = vec3(0.00, 0.78, 0.33);
    vec3 emerald = vec3(0.00, 1.00, 0.53);
    vec3 mintGold = vec3(0.84, 1.00, 0.88);

    float coreMix = smoothstep(0.54, 0.92, max(tex.g, lum));
    float bodyMix = smoothstep(0.16, 0.68, tex.g);

    vec3 graded = mix(jade, emerald, bodyMix);
    graded = mix(graded, mintGold, clamp(coreMix * uCoreBoost * (0.88 + 0.20 * waveMod), 0.0, 1.0));
    vec3 finalRgb = mix(graded, max(graded, tex.rgb), 0.32);

    return vec4(finalRgb, cleanA);
  }

  void main() {
    float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
    float angleFade = smoothstep(0.10, 0.48, ndv);
    if (angleFade <= 0.004) discard;

    float waveA = sin(vUv.x * 10.0 - uTime * 15.0 + sin(vUv.y * 7.2 + uTime * 9.5) * 1.15);
    float waveB = cos(vUv.y * 9.0 + uTime * 12.0 - vUv.x * 4.0);
    float waveMod = clamp(0.5 + 0.5 * (waveA * 0.58 + waveB * 0.42), 0.0, 1.0);
    float emerge = clamp(uEmerge, 0.0, 1.0);

    vec4 sA = sampleFrame(uFrameA, vUv, emerge, waveMod);
    vec4 sB = sampleFrame(uFrameB, vUv, emerge, waveMod);

    float b = clamp(uBlend, 0.0, 1.0);
    vec3 premulRgb = mix(sA.rgb * sA.a, sB.rgb * sB.a, b);
    float outA = mix(sA.a, sB.a, b) * angleFade;

    float shimmerGain = mix(0.84, 1.18, waveMod) * max(uShimmer, 0.25);

    if (uAdditiveMode > 0.5) {
      vec2 cDist = (vUv - vec2(0.5)) * 2.0;
      float r2 = dot(cDist, cDist);
      float ambientHalo = exp(-r2 * 2.85) * (1.0 - smoothstep(0.65, 1.0, sqrt(max(r2, 0.0)))) * smoothstep(0.0, 0.25, emerge) * 0.14;
      vec3 haloCol = vec3(0.02, 0.72, 0.36) * ambientHalo * angleFade * uOpacity;
      vec3 bloomTint = mix(vec3(0.00, 0.78, 0.33), vec3(0.84, 1.00, 0.88), smoothstep(0.16, 0.84, outA));
      vec3 glowRgb = (mix(premulRgb, bloomTint * outA, 0.48) * uOpacity * 1.16 + haloCol) * shimmerGain;
      float finalA = clamp(max(outA * uOpacity, ambientHalo * angleFade * uOpacity), 0.0, 1.0);
      if (finalA < 0.003) discard;
      gl_FragColor = vec4(glowRgb, finalA);
    } else {
      if (outA * uOpacity < 0.004) discard;
      vec3 unpremul = (premulRgb / max(outA / max(angleFade, 0.001), 0.001)) * mix(0.92, 1.10, waveMod);
      gl_FragColor = vec4(unpremul, clamp(outA * uOpacity, 0.0, 1.0));
    }
  }
`;

function createSheetMat(tex: THREE.Texture, additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uCols: { value: ELF_LV35_COLS },
      uRows: { value: ELF_LV35_ROWS },
      uFrameA: { value: 0 },
      uFrameB: { value: 1 },
      uBlend: { value: 0 },
      uOpacity: { value: 0 },
      uAlphaLow: { value: additive ? 0.05 : 0.14 },
      uAlphaHigh: { value: additive ? 0.48 : 0.50 },
      uCoreBoost: { value: additive ? 0.94 : 0.82 },
      uAdditiveMode: { value: additive ? 1.0 : 0.0 },
      uTopFeather: { value: 0.06 },
      uTime: { value: 0 },
      uEmerge: { value: 1 },
      uShimmer: { value: 1 },
    },
    vertexShader: SPRITE_VERT,
    fragmentShader: SPRITE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function createSoftTorusGlowMat(colorHex: number, coreHex = MINT_GOLD_CORE_HEX): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float soft = pow(max(ndv, 1e-4), 2.1);
        float mist = pow(max(ndv, 1e-4), 1.05) * 0.24;
        float wisp = 0.72 + 0.28 * sin(vUv.x * 18.84955 + uTime * 8.0);
        float a = (soft + mist) * wisp * uOpacity;
        vec3 col = mix(uColor * 0.76, uCore, pow(max(ndv, 1e-4), 3.1) * 0.72);
        gl_FragColor = vec4(col * 1.10, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createSoftShockRingMat(colorHex: number, coreHex = MINT_GOLD_CORE_HEX): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vLocalPos;
      void main() {
        if (uOpacity <= 0.002) discard;
        float r = length(vLocalPos.xz);
        float norm = clamp((r - 0.66) / 0.34, 0.0, 1.0);
        float d = (norm - 0.5) * 2.55;
        float bell = exp(-d * d * 1.72);
        float halo = exp(-d * d * 0.72) * 0.34;
        float edgeZero = smoothstep(0.0, 0.14, norm) * smoothstep(1.0, 0.84, norm);
        float ang = atan(vLocalPos.z, vLocalPos.x);
        float wisp = 0.76 + 0.24 * sin(ang * 12.0 - uTime * 11.0);
        float a = (bell + halo) * edgeZero * wisp * uOpacity;
        vec3 col = mix(uColor * 0.70, uCore, pow(max(bell, 1e-4), 2.4) * 0.64);
        gl_FragColor = vec4(col * 1.16, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createSoftVortexCylMat(tex: THREE.Texture, colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0 },
      uScrollY: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uScrollY;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        if (uOpacity <= 0.002) discard;
        float vFade = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float sideSoft = smoothstep(0.08, 0.54, ndv);
        vec4 samp = texture2D(uMap, vec2(vUv.x, fract(vUv.y + uScrollY)));
        float a = samp.a * vFade * sideSoft * uOpacity;
        if (a < 0.003) discard;
        vec3 col = mix(uColor * 0.62, samp.rgb * 1.14, 0.56);
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createSoftArrowEnergyMat(colorHex: number, coreHex = MINT_GOLD_CORE_HEX): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uOpacity;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float soft = pow(max(ndv, 1e-4), 1.4);
        float tip = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.80, vUv.y);
        float a = (0.30 + soft * 0.70) * (0.48 + 0.52 * tip) * uOpacity;
        vec3 col = mix(uColor, uCore, pow(max(ndv, 1e-4), 2.6) * 0.76);
        gl_FragColor = vec4(col * 1.24, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createSoftTrailRibbonMat(
  darkHex: number,
  lightHex: number,
  coreHex = MINT_GOLD_CORE_HEX,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDark: { value: new THREE.Color(darkHex) },
      uLight: { value: new THREE.Color(lightHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uDark;
      uniform vec3 uLight;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float headCut = smoothstep(1.0, 0.85, vUv.y);
        float tailFade = pow(max(vUv.y, 1e-4), 1.55);
        float halfW = mix(0.14, 0.45, pow(max(vUv.y, 1e-4), 0.75));
        float dx = (vUv.x - 0.5) / max(halfW, 0.04);
        float cross = exp(-dx * dx * 2.4);
        float flow = 0.78 + 0.22 * sin(vUv.y * 18.0 - uTime * 30.0);
        float a = cross * tailFade * headCut * flow * uOpacity;
        if (a < 0.003) discard;
        vec3 col = mix(uDark, uLight, smoothstep(0.08, 0.62, vUv.y));
        col = mix(col, uCore, smoothstep(0.56, 0.94, vUv.y) * smoothstep(0.45, 0.98, cross) * 0.85);
        gl_FragColor = vec4(col * 1.32, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createDualGreenAuraTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 122);
    g.addColorStop(0.0, 'rgba(214, 255, 224, 0.94)');
    g.addColorStop(0.24, 'rgba(0, 255, 136, 0.72)');
    g.addColorStop(0.54, 'rgba(0, 200, 83, 0.42)');
    g.addColorStop(0.78, 'rgba(4, 120, 87, 0.16)');
    g.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrossFlareTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(128, 128, 2, 128, 128, 96);
    g.addColorStop(0.0, 'rgba(232, 255, 236, 1.0)');
    g.addColorStop(0.22, 'rgba(0, 255, 136, 0.78)');
    g.addColorStop(0.65, 'rgba(0, 200, 83, 0.20)');
    g.addColorStop(1.0, 'rgba(0, 120, 60, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Soft cross-flare spikes for piercing arrow impacts
    for (let r = 0; r < 2; r++) {
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(r * Math.PI * 0.5);
      const sg = ctx.createLinearGradient(-122, 0, 122, 0);
      sg.addColorStop(0, 'rgba(0, 255, 136, 0)');
      sg.addColorStop(0.35, 'rgba(0, 255, 136, 0.42)');
      sg.addColorStop(0.5, 'rgba(230, 255, 236, 0.96)');
      sg.addColorStop(0.65, 'rgba(0, 255, 136, 0.42)');
      sg.addColorStop(1, 'rgba(0, 255, 136, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(0, 0, 120, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSwirlMistTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const body = ctx.createLinearGradient(0, 0, 0, size);
    body.addColorStop(0.0, 'rgba(4, 90, 62, 0)');
    body.addColorStop(0.25, 'rgba(0, 200, 83, 0.24)');
    body.addColorStop(0.55, 'rgba(0, 255, 136, 0.34)');
    body.addColorStop(0.82, 'rgba(0, 160, 78, 0.20)');
    body.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 10; i++) {
      const xStart = (i / 10) * size;
      const isLight = i % 2 === 0;
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0.0, 'rgba(0, 200, 83, 0)');
      g.addColorStop(0.35, isLight ? 'rgba(214, 255, 224, 0.56)' : 'rgba(0, 200, 83, 0.45)');
      g.addColorStop(0.65, isLight ? 'rgba(0, 255, 136, 0.46)' : 'rgba(4, 120, 87, 0.36)');
      g.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = isLight ? 14 : 24;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(xStart, size);
      ctx.quadraticCurveTo(xStart + 34, size * 0.5, xStart + 10, 0);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRuneFissureTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = 256;
    const cy = 256;
    ctx.clearRect(0, 0, size, size);

    const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 240);
    glow.addColorStop(0, 'rgba(214, 255, 224, 0.90)');
    glow.addColorStop(0.28, 'rgba(0, 255, 136, 0.48)');
    glow.addColorStop(0.64, 'rgba(0, 200, 83, 0.18)');
    glow.addColorStop(1, 'rgba(4, 120, 87, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 240, 0, Math.PI * 2);
    ctx.fill();

    // Concentric emerald rune circles
    ctx.strokeStyle = 'rgba(0, 255, 136, 0.84)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 200, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 200, 83, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 148, 0, Math.PI * 2);
    ctx.stroke();

    // Jade-green ground fractures + rune spokes
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(214, 255, 224, 0.86)' : 'rgba(0, 200, 83, 0.68)';
      ctx.lineWidth = i % 2 === 0 ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(42, 0);
      ctx.lineTo(i % 2 === 0 ? 132 : 112, i % 2 === 0 ? 7 : -6);
      ctx.lineTo(i % 2 === 0 ? 236 : 196, 0);
      ctx.stroke();

      ctx.fillStyle = 'rgba(214, 255, 224, 0.92)';
      ctx.beginPath();
      ctx.moveTo(200, -8);
      ctx.lineTo(212, 0);
      ctx.lineTo(200, 8);
      ctx.lineTo(188, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildAvianArrowBolt(
  scale: number,
  headGeo: THREE.ConeGeometry,
  crestGeo: THREE.PlaneGeometry,
  shaftGeo: THREE.CylinderGeometry,
  finGeo: THREE.PlaneGeometry,
  glowGeo: THREE.PlaneGeometry,
  trailGeo: THREE.PlaneGeometry,
  headMat: THREE.ShaderMaterial,
  shaftMat: THREE.ShaderMaterial,
  finMat: THREE.MeshBasicMaterial,
  glowMat: THREE.MeshBasicMaterial,
  trailMat: THREE.ShaderMaterial,
): {
  group: THREE.Group;
  trailH: THREE.Mesh;
  trailV: THREE.Mesh;
  mats: Array<THREE.ShaderMaterial | THREE.MeshBasicMaterial>;
} {
  const g = new THREE.Group();

  const head = new THREE.Mesh(headGeo, headMat);
  head.position.z = 0.95 * scale;
  head.scale.set(scale * 0.78, scale * 0.78, scale * 1.12);
  g.add(head);

  // Sculpted avian crest wings sweeping backward behind the emerald arrow tip
  const crestL = new THREE.Mesh(crestGeo, finMat);
  crestL.position.set(-0.22 * scale, 0, 0.56 * scale);
  crestL.rotation.set(Math.PI * 0.5, 0, 0.42);
  crestL.scale.setScalar(scale * 0.95);
  g.add(crestL);

  const crestR = new THREE.Mesh(crestGeo, finMat);
  crestR.position.set(0.22 * scale, 0, 0.56 * scale);
  crestR.rotation.set(Math.PI * 0.5, 0, -0.42);
  crestR.scale.setScalar(scale * 0.95);
  g.add(crestR);

  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.position.z = -0.22 * scale;
  shaft.scale.set(scale * 0.80, scale * 0.80, scale * 1.12);
  g.add(shaft);

  const finH = new THREE.Mesh(finGeo, finMat);
  finH.position.z = -0.82 * scale;
  finH.rotation.x = Math.PI * 0.5;
  finH.scale.setScalar(scale * 0.95);
  g.add(finH);

  const finV = new THREE.Mesh(finGeo, finMat);
  finV.position.z = -0.82 * scale;
  finV.rotation.y = Math.PI * 0.5;
  finV.scale.setScalar(scale * 0.95);
  g.add(finV);

  const sheathH = new THREE.Mesh(glowGeo, glowMat);
  sheathH.rotation.x = Math.PI * 0.5;
  sheathH.scale.set(scale * 1.15, scale * 2.1, 1);
  g.add(sheathH);

  const sheathV = new THREE.Mesh(glowGeo, glowMat);
  sheathV.rotation.y = Math.PI * 0.5;
  sheathV.rotation.x = Math.PI * 0.5;
  sheathV.scale.set(scale * 1.15, scale * 2.1, 1);
  g.add(sheathV);

  const trailH = new THREE.Mesh(trailGeo, trailMat);
  trailH.rotation.x = Math.PI * 0.5;
  trailH.position.z = 0.65 * scale;
  trailH.scale.set(scale * 0.98, 1, 1);
  trailH.renderOrder = 15;
  g.add(trailH);

  const trailV = new THREE.Mesh(trailGeo, trailMat);
  trailV.rotation.x = Math.PI * 0.5;
  trailV.rotation.z = Math.PI * 0.5;
  trailV.position.z = 0.65 * scale;
  trailV.scale.set(scale * 0.98, 1, 1);
  trailV.renderOrder = 15;
  g.add(trailV);

  return { group: g, trailH, trailV, mats: [headMat, shaftMat, finMat, glowMat, trailMat] };
}

function evalCubicBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  u: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const mu = 1 - u;
  const w0 = mu * mu * mu;
  const w1 = 3 * mu * mu * u;
  const w2 = 3 * mu * u * u;
  const w3 = u * u * u;
  return out.set(
    p0.x * w0 + p1.x * w1 + p2.x * w2 + p3.x * w3,
    p0.y * w0 + p1.y * w1 + p2.y * w2 + p3.y * w3,
    p0.z * w0 + p1.z * w1 + p2.z * w2 + p3.z * w3,
  );
}

/**
 * Maps elapsed time t in [0..2.25s] continuously across all 80 frames (8x10 grid)
 * matching Rows 1-10 of 6000.png without skipping frames while pacing the 10-arrow rain gracefully:
 * - 0.00-0.18s (F00-F07, Row 1): Energy Charging crouch
 * - 0.18-0.36s (F07-F15, Row 2): Peak Draw & 45-60 deg trajectory lock
 * - 0.36-0.90s (F15-F31, Rows 3-4): Rhythmic sequential releases & rising sky fan
 * - 0.90-1.18s (F31-F47, Rows 5-6): Zenith float & descending rain curtain
 * - 1.18-1.95s (F47-F63, Rows 7-8): Staggered 10-arrow meteor impacts (1.18-1.945s)
 * - 1.95-2.12s (F63-F71, Row 9): Cumulative ground shockwave & jade fissures
 * - 2.12-2.25s (F71-F79, Row 10): Dissipation & battle-ready idle recovery
 */
function computeLv35Timeline(t: number): {
  frame: number;
  row: number;
  phase: ElfLv35BeatKind;
} {
  let frame = 0;
  if (t < 0.18) {
    frame = (t / 0.18) * 7;
  } else if (t < 0.36) {
    frame = 7 + ((t - 0.18) / 0.18) * 8;
  } else if (t < 0.90) {
    frame = 15 + ((t - 0.36) / 0.54) * 16;
  } else if (t < 1.18) {
    frame = 31 + ((t - 0.90) / 0.28) * 16;
  } else if (t < 1.95) {
    frame = 47 + ((t - 1.18) / 0.77) * 16;
  } else if (t < 2.12) {
    frame = 63 + ((t - 1.95) / 0.17) * 8;
  } else {
    frame = 71 + THREE.MathUtils.clamp((t - 2.12) / 0.13, 0, 1) * 8;
  }
  frame = THREE.MathUtils.clamp(frame, 0, ELF_LV35_TOTAL_FRAMES - 1);
  const row = Math.min(9, Math.floor(frame / ELF_LV35_COLS));
  let phase: ElfLv35BeatKind = 'charge';
  if (t < 0.18) phase = 'charge';
  else if (t < 0.36) phase = 'peak_draw';
  else if (t < 1.18) phase = 'release';
  else if (t < 1.95) phase = 'rain_impact';
  else if (t < 2.12) phase = 'ground_blast';
  else phase = 'recover';
  return { frame, row, phase };
}

/**
 * 60 FPS Frame-Accurate 3D-Layered VFX Controller for the Elf Archer Lv.35 Skill (`elf_bow_7`).
 * Renders "Phoenix Arrow Rain" (ฝนศรพายุฟีนิกซ์ 10 ดอก) using `6000.png` (8x10 / 80 frames over 2.25s)
 * paired with 10 rhythmically-released avian-headed emerald arrows, graceful high-arc sky float ->
 * rain-curtain descent, 10 staggered 40% ATK detonations, radial ground shockwaves, and wind feathers.
 */
export class ElfLv35ArrowRainVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: ElfLv35Quality = 'high';

  private sheetTex: THREE.Texture | null = null;
  private sheetReady = false;
  private loadingStarted = false;
  private readonly fallbackTex: THREE.DataTexture;

  private readonly dualAuraTex: THREE.CanvasTexture;
  private readonly crossFlareTex: THREE.CanvasTexture;
  private readonly swirlTex: THREE.CanvasTexture;
  private readonly runeTex: THREE.CanvasTexture;

  private readonly spritePlaneGeo: THREE.PlaneGeometry;
  private readonly bloomDarkGeo: THREE.PlaneGeometry;
  private readonly bloomLightGeo: THREE.PlaneGeometry;
  private readonly groundBlastGeo: THREE.PlaneGeometry;
  private readonly runeDecalGeo: THREE.PlaneGeometry;
  private readonly windPillarGeo: THREE.CylinderGeometry;
  private readonly charHaloGeo: THREE.PlaneGeometry;
  private readonly charCylGeo: THREE.CylinderGeometry;
  private readonly weaponHaloGeo: THREE.PlaneGeometry;
  private readonly weaponRingGeo: THREE.TorusGeometry;
  private readonly groundRingGeo: THREE.RingGeometry;
  private readonly arrowHeadGeo: THREE.ConeGeometry;
  private readonly arrowCrestGeo: THREE.PlaneGeometry;
  private readonly arrowShaftGeo: THREE.CylinderGeometry;
  private readonly arrowFinGeo: THREE.PlaneGeometry;
  private readonly arrowGlowGeo: THREE.PlaneGeometry;
  private readonly arrowTrailGeo: THREE.PlaneGeometry;
  private readonly splashFlashGeo: THREE.PlaneGeometry;
  private readonly splashFlareGeo: THREE.PlaneGeometry;
  private readonly featherGeo: THREE.PlaneGeometry;

  private readonly activeInstances: ActiveArrowRain[] = [];

  constructor(scene: THREE.Scene, quality: ElfLv35Quality = 'high') {
    this.scene = scene;
    this.quality = quality;

    this.dualAuraTex = createDualGreenAuraTexture();
    this.crossFlareTex = createCrossFlareTexture();
    this.swirlTex = createSwirlMistTexture();
    this.runeTex = createRuneFissureTexture();
    this.fallbackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.fallbackTex.needsUpdate = true;

    this.spritePlaneGeo = new THREE.PlaneGeometry(CELL_ASPECT, 1.0);
    this.bloomDarkGeo = new THREE.PlaneGeometry(CELL_ASPECT * 1.48, 1.42);
    this.bloomLightGeo = new THREE.PlaneGeometry(CELL_ASPECT * 1.18, 1.06);
    this.groundBlastGeo = new THREE.PlaneGeometry(CELL_ASPECT, 1.0);
    this.groundBlastGeo.rotateX(-Math.PI * 0.5);
    this.runeDecalGeo = new THREE.PlaneGeometry(1, 1);
    this.runeDecalGeo.rotateX(-Math.PI * 0.5);
    this.windPillarGeo = new THREE.CylinderGeometry(2.6, 1.35, 6.4, 24, 1, true);

    this.charHaloGeo = new THREE.PlaneGeometry(3.4, 3.6);
    this.charCylGeo = new THREE.CylinderGeometry(1.36, 1.02, 2.8, 22, 1, true);
    this.weaponHaloGeo = new THREE.PlaneGeometry(2.1, 2.1);
    this.weaponRingGeo = new THREE.TorusGeometry(0.56, 0.045, 8, 28);
    this.groundRingGeo = new THREE.RingGeometry(0.72, 1.0, 56);
    this.groundRingGeo.rotateX(-Math.PI * 0.5);

    this.arrowHeadGeo = new THREE.ConeGeometry(0.18, 0.88, 8);
    this.arrowHeadGeo.rotateX(Math.PI * 0.5);
    this.arrowCrestGeo = new THREE.PlaneGeometry(0.42, 0.78);
    this.arrowShaftGeo = new THREE.CylinderGeometry(0.042, 0.022, 2.2, 8);
    this.arrowShaftGeo.rotateX(Math.PI * 0.5);
    this.arrowFinGeo = new THREE.PlaneGeometry(0.48, 1.30);
    this.arrowGlowGeo = new THREE.PlaneGeometry(1.0, 1.75);
    this.arrowTrailGeo = new THREE.PlaneGeometry(0.68, 1.0);
    this.arrowTrailGeo.translate(0, -0.5, 0);
    this.splashFlashGeo = new THREE.PlaneGeometry(2.8, 2.8);
    this.splashFlareGeo = new THREE.PlaneGeometry(3.8, 3.8);
    this.featherGeo = new THREE.PlaneGeometry(0.16, 0.44);
  }

  public preload(): void {
    if (this.loadingStarted) return;
    this.loadingStarted = true;

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      ELF_LV35_SHEET_URL,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        this.sheetTex = tex;
        this.sheetReady = true;
        for (const inst of this.activeInstances) {
          inst.spriteMainMat.uniforms.uMap.value = tex;
          inst.spriteGlowMat.uniforms.uMap.value = tex;
          inst.spriteGroundBlastMat.uniforms.uMap.value = tex;
        }
      },
      undefined,
      () => {
        this.sheetReady = false;
      },
    );
  }

  public setQuality(quality: ElfLv35Quality): void {
    this.quality = quality;
  }

  public isPlaying(): boolean {
    return this.activeInstances.length > 0;
  }

  /**
   * Public API hook: playArrowRainSkill({ origin, targetArea, damageCallback }).
   */
  public playArrowRainSkill(options: PlayArrowRainOptions): void {
    this.preload();

    const originSrc = options.origin ?? options.caster;
    const origin = originSrc
      ? (originSrc instanceof THREE.Vector3 ? originSrc.clone() : originSrc.position.clone())
      : new THREE.Vector3();
    const groundY = options.groundY ?? origin.y;

    let aimYaw = options.aimYaw;
    if (aimYaw === undefined && options.targetArea) {
      aimYaw = Math.atan2(options.targetArea.x - origin.x, options.targetArea.z - origin.z);
    }
    const resolvedYaw = aimYaw ?? 0;
    const forward = new THREE.Vector3(Math.sin(resolvedYaw), 0, Math.cos(resolvedYaw)).normalize();
    const right = new THREE.Vector3(Math.cos(resolvedYaw), 0, -Math.sin(resolvedYaw)).normalize();

    let targetArea: THREE.Vector3;
    if (options.targetArea) {
      targetArea = options.targetArea.clone();
    } else if (options.targets && options.targets.length > 0) {
      targetArea = options.targets[0].position.clone();
    } else {
      targetArea = origin.clone().addScaledVector(forward, 10.0);
    }
    targetArea.y = groundY;

    let trackedTarget: { position: THREE.Vector3; state?: string } | null = null;
    if (options.targets && options.targets.length > 0) {
      let bestDistSq = 16 * 16;
      for (let ti = 0; ti < options.targets.length; ti++) {
        const cand = options.targets[ti];
        if (cand.state === 'dead') continue;
        const dx = cand.position.x - targetArea.x;
        const dz = cand.position.z - targetArea.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          trackedTarget = cand;
        }
      }
      if (trackedTarget) {
        targetArea.x = trackedTarget.position.x;
        targetArea.z = trackedTarget.position.z;
      }
    }

    const root = new THREE.Group();
    root.name = 'ElfLv35PhoenixArrowRainVFX';
    root.position.copy(origin);

    const tex = this.sheetTex ?? this.fallbackTex;
    const spriteMainMat = createSheetMat(tex, false);
    const spriteGlowMat = createSheetMat(tex, true);

    const vfxRig = new THREE.Group();
    const wingA = new THREE.Group();
    const wingB = new THREE.Group();
    const holderA = new THREE.Group();
    const holderB = new THREE.Group();

    const quadMainA = new THREE.Mesh(this.spritePlaneGeo, spriteMainMat);
    const quadMainB = new THREE.Mesh(this.spritePlaneGeo, spriteMainMat);
    const quadGlowA = new THREE.Mesh(this.spritePlaneGeo, spriteGlowMat);
    const quadGlowB = new THREE.Mesh(this.spritePlaneGeo, spriteGlowMat);
    quadMainA.renderOrder = 14;
    quadMainB.renderOrder = 14;
    quadGlowA.renderOrder = 15;
    quadGlowB.renderOrder = 15;
    quadGlowA.scale.setScalar(1.14);
    quadGlowB.scale.setScalar(1.14);
    quadGlowA.position.z = 0.05;
    quadGlowB.position.z = -0.05;

    const projBloomDarkMat = new THREE.MeshBasicMaterial({
      map: this.dualAuraTex,
      color: new THREE.Color(DEEP_JADE_HEX),
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const projBloomLightMat = new THREE.MeshBasicMaterial({
      map: this.dualAuraTex,
      color: new THREE.Color(EMERALD_HEX),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const bloomDarkA = new THREE.Mesh(this.bloomDarkGeo, projBloomDarkMat);
    const bloomDarkB = new THREE.Mesh(this.bloomDarkGeo, projBloomDarkMat);
    const bloomLightA = new THREE.Mesh(this.bloomLightGeo, projBloomLightMat);
    const bloomLightB = new THREE.Mesh(this.bloomLightGeo, projBloomLightMat);
    bloomDarkA.renderOrder = 12;
    bloomDarkB.renderOrder = 12;
    bloomLightA.renderOrder = 15;
    bloomLightB.renderOrder = 15;

    holderA.add(bloomDarkA, quadMainA, quadGlowA, bloomLightA);
    holderB.add(bloomDarkB, quadMainB, quadGlowB, bloomLightB);
    wingA.add(holderA);
    wingB.add(holderB);
    vfxRig.add(wingA, wingB);
    root.add(vfxRig);

    const spriteGroundBlastMat = createSheetMat(tex, true);
    spriteGroundBlastMat.polygonOffset = true;
    spriteGroundBlastMat.polygonOffsetFactor = -3;
    spriteGroundBlastMat.polygonOffsetUnits = -3;
    const spriteGroundBlast = new THREE.Mesh(this.groundBlastGeo, spriteGroundBlastMat);
    spriteGroundBlast.renderOrder = 13;
    root.add(spriteGroundBlast);

    const runeShockwaveDecal = new THREE.Mesh(
      this.runeDecalGeo,
      new THREE.MeshBasicMaterial({
        map: this.runeTex,
        color: new THREE.Color(EMERALD_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    runeShockwaveDecal.renderOrder = 11;
    root.add(runeShockwaveDecal);

    const blastWindPillar = new THREE.Mesh(
      this.windPillarGeo,
      createSoftVortexCylMat(this.swirlTex, EMERALD_HEX),
    );
    blastWindPillar.renderOrder = 13;
    root.add(blastWindPillar);

    const blastRingOuter = new THREE.Mesh(
      this.groundRingGeo,
      createSoftShockRingMat(JADE_HEX, MINT_GOLD_CORE_HEX),
    );
    const blastRingInner = new THREE.Mesh(
      this.groundRingGeo,
      createSoftShockRingMat(EMERALD_HEX, MINT_GOLD_CORE_HEX),
    );
    blastRingOuter.renderOrder = 12;
    blastRingInner.renderOrder = 13;
    root.add(blastRingOuter, blastRingInner);

    // Character-hugging atmospheric dual-tone green aura
    const charHaloOuter = new THREE.Mesh(
      this.charHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(DEEP_JADE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const charHaloInner = new THREE.Mesh(
      this.charHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(EMERALD_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    charHaloInner.scale.setScalar(0.76);
    const charAuraCylinder = new THREE.Mesh(
      this.charCylGeo,
      createSoftVortexCylMat(this.swirlTex, JADE_HEX),
    );
    charHaloOuter.renderOrder = 11;
    charHaloInner.renderOrder = 12;
    charAuraCylinder.renderOrder = 12;
    root.add(charHaloOuter, charHaloInner, charAuraCylinder);

    // Bow-hugging volumetric emerald glow
    const weaponGlowOuter = new THREE.Mesh(
      this.weaponHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(DEEP_JADE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const weaponGlowInner = new THREE.Mesh(
      this.weaponHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(MINT_GOLD_CORE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    weaponGlowInner.scale.setScalar(0.70);
    const weaponGlowRing = new THREE.Mesh(
      this.weaponRingGeo,
      createSoftTorusGlowMat(EMERALD_HEX, MINT_GOLD_CORE_HEX),
    );
    weaponGlowOuter.renderOrder = 15;
    weaponGlowInner.renderOrder = 16;
    weaponGlowRing.renderOrder = 16;
    root.add(weaponGlowOuter, weaponGlowInner, weaponGlowRing);

    // 10 Glowing Emerald Avian-Headed Arrows launching in a high 45-60° cluster -> fanning across zenith -> meteor descent!
    const arrows: PhoenixRainArrow[] = [];
    const bursts: ArrowImpactBurst[] = [];
    // Spiral-balanced landing dispersion inside targetArea radius ~2.6m so all 10 hits look choreographed & organic
    const spiralOffsets: ReadonlyArray<[number, number]> = [
      [0.0, 0.0],
      [-1.35, 0.65],
      [1.45, 0.55],
      [-0.75, -1.25],
      [0.85, -1.15],
      [-2.05, -0.35],
      [2.10, -0.20],
      [-0.35, 1.85],
      [1.15, 1.55],
      [0.10, -0.45],
    ];

    // Sweep arrows alternately left/right/center so consecutive releases fan gracefully across the sky
    const sweepFanOrder: ReadonlyArray<number> = [0.0, -0.76, 0.76, -0.38, 0.38, -1.0, 1.0, -0.18, 0.18, 0.0];

    for (let k = 0; k < 10; k++) {
      const trailMat = createSoftTrailRibbonMat(DEEP_JADE_HEX, EMERALD_HEX, MINT_GOLD_CORE_HEX);
      const built = buildAvianArrowBolt(
        k === 0 || k === 9 ? 1.15 : 0.96,
        this.arrowHeadGeo,
        this.arrowCrestGeo,
        this.arrowShaftGeo,
        this.arrowFinGeo,
        this.arrowGlowGeo,
        this.arrowTrailGeo,
        createSoftArrowEnergyMat(EMERALD_HEX, MINT_GOLD_CORE_HEX),
        createSoftArrowEnergyMat(JADE_HEX, EMERALD_HEX),
        new THREE.MeshBasicMaterial({
          map: this.dualAuraTex,
          color: EMERALD_HEX,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        new THREE.MeshBasicMaterial({
          map: this.dualAuraTex,
          color: JADE_HEX,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        trailMat,
      );
      built.group.visible = false;
      root.add(built.group);

      // Gradual rhythmic staggered shots (90ms apart) -> ~0.80s graceful sky float -> staggered 85ms rain hits!
      const launchTime = 0.36 + k * 0.09;
      const impactTime = 1.18 + k * 0.085; // 1.18s .. 1.945s rhythmic rain impacts
      const normSpread = sweepFanOrder[k];

      arrows.push({
        index: k,
        group: built.group,
        trailH: built.trailH,
        trailV: built.trailV,
        trailMat,
        mats: built.mats,
        launchPos: new THREE.Vector3(),
        p1: new THREE.Vector3(),
        p2: new THREE.Vector3(),
        landPos: new THREE.Vector3(),
        launched: false,
        impacted: false,
        launchTime,
        impactTime,
        spreadRight: spiralOffsets[k][0] * 1.12,
        spreadForward: spiralOffsets[k][1] * 1.12,
        zenithHeight: 7.4 + (1 - Math.abs(normSpread)) * 2.4 + (k % 3) * 0.55,
        fanAngle: normSpread,
      });

      const ringMat = createSoftShockRingMat(EMERALD_HEX, MINT_GOLD_CORE_HEX);
      const ring = new THREE.Mesh(this.groundRingGeo, ringMat);
      ring.visible = false;
      ring.renderOrder = 11;

      const flashMat = new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(MINT_GOLD_CORE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flash = new THREE.Mesh(this.splashFlashGeo, flashMat);
      flash.visible = false;
      flash.renderOrder = 14;

      const flareMat = new THREE.MeshBasicMaterial({
        map: this.crossFlareTex,
        color: new THREE.Color(EMERALD_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flare = new THREE.Mesh(this.splashFlareGeo, flareMat);
      flare.visible = false;
      flare.renderOrder = 15;

      root.add(ring, flash, flare);
      bursts.push({
        ring,
        flash,
        flare,
        ringMat,
        flashMat,
        flareMat,
        pos: new THREE.Vector3(),
        triggered: false,
        startTime: impactTime,
      });
    }

    const lightMult = this.quality === 'low' ? 0.65 : this.quality === 'medium' ? 0.9 : 1.15;
    const bowLight = new PooledVfxLight(EMERALD_HEX, 0, 12 * lightMult, 2);
    const clusterLight = new PooledVfxLight(MINT_GOLD_CORE_HEX, 0, 22 * lightMult, 1.85);
    const impactLight = new PooledVfxLight(JADE_HEX, 0, 26 * lightMult, 1.75);
    root.add(bowLight, clusterLight, impactLight);

    // Emerald feathers + luminous rising embers scaled by quality
    const featherCount = this.quality === 'low' ? 24 : this.quality === 'medium' ? 46 : 72;
    const featherMat = new THREE.MeshBasicMaterial({
      color: EMERALD_HEX,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const featherMesh = new THREE.InstancedMesh(this.featherGeo, featherMat, featherCount);
    featherMesh.frustumCulled = false;
    const featherSeeds = new Float32Array(featherCount * 5);
    const col = new THREE.Color();
    for (let i = 0; i < featherCount; i++) {
      featherSeeds[i * 5 + 0] = (i / featherCount) * Math.PI * 2;
      featherSeeds[i * 5 + 1] = 0.85 + (i % 7) * 0.36;
      featherSeeds[i * 5 + 2] = 0.25 + (((i * 37) % 100) / 100) * 3.0;
      featherSeeds[i * 5 + 3] = 3.2 + ((i * 19) % 10) * 0.38;
      featherSeeds[i * 5 + 4] = 0.68 + ((i * 13) % 10) * 0.08;
      col.setHex(i % 3 === 0 ? MINT_GOLD_CORE_HEX : i % 3 === 1 ? EMERALD_HEX : JADE_HEX);
      featherMesh.setColorAt(i, col);
    }
    if (featherMesh.instanceColor) featherMesh.instanceColor.needsUpdate = true;
    root.add(featherMesh);

    this.scene.add(root);

    this.activeInstances.push({
      options,
      origin,
      aimYaw: resolvedYaw,
      groundY,
      forward,
      right,
      targetArea,
      trackedTarget,
      elapsed: 0,
      flags: {
        chargeAudio: false,
        peakAudio: false,
        releaseAudio: false,
        groundBlastFired: false,
        recoverAudio: false,
      },
      root,
      vfxRig,
      wingA,
      wingB,
      holderA,
      holderB,
      quadMainA,
      quadMainB,
      quadGlowA,
      quadGlowB,
      spriteMainMat,
      spriteGlowMat,
      projBloomDarkMat,
      projBloomLightMat,
      spriteGroundBlast,
      spriteGroundBlastMat,
      runeShockwaveDecal,
      blastWindPillar,
      blastRingOuter,
      blastRingInner,
      charHaloOuter,
      charHaloInner,
      charAuraCylinder,
      weaponGlowOuter,
      weaponGlowInner,
      weaponGlowRing,
      arrows,
      bursts,
      bowLight,
      clusterLight,
      impactLight,
      featherMesh,
      featherCount,
      featherSeeds,
      motionState: {
        phase: 'charge',
        isIFrame: true,
      },
    });
  }

  public update(dtRaw: number, camera?: THREE.Camera): void {
    if (this.activeInstances.length === 0) return;
    // Strict delta-time clamping (dt <= 0.05s) for smooth 60 FPS sub-frame interpolation
    const dt = Math.min(Math.max(dtRaw, 0), 0.05);
    const qualityGain = this.quality === 'low' ? 0.72 : this.quality === 'medium' ? 0.92 : 1.08;

    for (let i = this.activeInstances.length - 1; i >= 0; i--) {
      const inst = this.activeInstances[i];
      inst.elapsed += dt;
      const t = Math.min(inst.elapsed, ELF_LV35_DURATION);
      const fadeOut = t > 2.04 ? Math.max(0, 1 - (t - 2.04) / 0.21) : 1;

      const { frame, phase } = computeLv35Timeline(t);
      const frameA = Math.floor(frame);
      const frameB = Math.min(ELF_LV35_TOTAL_FRAMES - 1, frameA + 1);
      const blend = frame - frameA;

      inst.motionState.phase = phase;
      inst.motionState.isIFrame = t < 1.25;
      inst.options.onMotion?.(inst.motionState);

      // Audio cues synced to timeline phases
      if (!inst.flags.chargeAudio && t >= 0.01) {
        inst.flags.chargeAudio = true;
        inst.options.onAudioBeat?.('charge');
      }
      if (!inst.flags.peakAudio && t >= 0.18) {
        inst.flags.peakAudio = true;
        inst.options.onAudioBeat?.('peak_draw');
      }
      if (!inst.flags.releaseAudio && t >= 0.36) {
        inst.flags.releaseAudio = true;
        inst.options.onAudioBeat?.('release', 0);
        inst.options.onCameraShake?.(0.18);
      }

      // Live tracking onto target enemy so arrows converge cleanly on moving foes
      if (inst.trackedTarget && inst.trackedTarget.state !== 'dead') {
        const trackAlpha = 1 - Math.exp(-9.0 * dt);
        inst.targetArea.x = THREE.MathUtils.lerp(inst.targetArea.x, inst.trackedTarget.position.x, trackAlpha);
        inst.targetArea.z = THREE.MathUtils.lerp(inst.targetArea.z, inst.trackedTarget.position.z, trackAlpha);
      } else if (inst.options.targets && inst.options.targets.length > 0) {
        let best: { position: THREE.Vector3; state?: string } | null = null;
        let bestDistSq = 15 * 15;
        for (let ti = 0; ti < inst.options.targets.length; ti++) {
          const cand = inst.options.targets[ti];
          if (cand.state === 'dead') continue;
          const dx = cand.position.x - inst.targetArea.x;
          const dz = cand.position.z - inst.targetArea.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = cand;
          }
        }
        inst.trackedTarget = best;
      }

      const localTargetX = inst.targetArea.x - inst.origin.x;
      const localTargetY = inst.targetArea.y - inst.origin.y;
      const localTargetZ = inst.targetArea.z - inst.origin.z;

      // Live bow world-relative offset
      if (inst.options.getWeaponWorldPos) {
        inst.options.getWeaponWorldPos(_bowPos);
        _bowPos.sub(inst.origin);
      } else {
        _bowPos.set(0, 1.32, 0).addScaledVector(inst.forward, 0.72);
      }

      _dir.set(localTargetX, 0, localTargetZ);
      if (_dir.lengthSq() > 0.04) _dir.normalize();
      else _dir.copy(inst.forward);
      _liveRight.set(-_dir.z, 0, _dir.x).normalize();

      // ---- Sprite Sheet 3D Positioning & Gradual Shimmering Bloom ("วูบวาบ") ----
      const shimmerA = 0.86 + 0.14 * Math.sin(t * 21.0 + Math.sin(t * 8.5) * 1.1);
      const shimmerGlow = 0.80 + 0.26 * Math.sin(t * 24.0 + 1.0) * (0.86 + 0.14 * Math.cos(t * 10.5));
      const emerge = THREE.MathUtils.smoothstep(t, 0.0, 0.24);
      let mainOp = this.sheetReady ? fadeOut : 0;

      inst.quadGlowA.position.z = 0.06 + Math.sin(t * 18.0) * 0.035;
      inst.quadGlowB.position.z = -0.06 - Math.sin(t * 18.0) * 0.035;
      const glowBreath = 1.14 + Math.sin(t * 20.0) * 0.08;
      inst.quadGlowA.scale.setScalar(glowBreath);
      inst.quadGlowB.scale.setScalar(glowBreath);

      if (t < 0.36) {
        // Rows 1-2 (0.00-0.36s): Swirling jade wind vortex tightening around archer + rising 45-60 deg bow draw lock
        const p = t / 0.36;
        const aimLift = THREE.MathUtils.smoothstep(t, 0.14, 0.36);
        inst.vfxRig.position.set(
          _dir.x * 0.35 * aimLift,
          0.92 + aimLift * 0.45,
          _dir.z * 0.35 * aimLift,
        );
        inst.vfxRig.rotation.set(0, inst.aimYaw, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(-Math.PI * 0.5 + aimLift * 0.65, 0, p * Math.PI * 2.8);
        inst.holderB.rotation.set(-Math.PI * 0.5 + 0.38 + aimLift * 0.55, 0, -p * Math.PI * 2.2);
        inst.vfxRig.scale.setScalar(2.1 + emerge * 1.45);
        mainOp *= emerge * shimmerA * 0.94;
      } else if (t < 1.18) {
        // Rows 3-6 (0.36-1.18s): Ethereal sky-stream glides gracefully along the sweeping rain arch
        const p = (t - 0.36) / 0.82;
        const pNext = Math.min(1, p + 0.04);
        const arcY = Math.sin(p * Math.PI) * 8.2;
        const arcYNext = Math.sin(pNext * Math.PI) * 8.2;
        _pos.set(
          THREE.MathUtils.lerp(_bowPos.x, localTargetX, p),
          THREE.MathUtils.lerp(_bowPos.y + 0.35, localTargetY + 1.2, p) + arcY,
          THREE.MathUtils.lerp(_bowPos.z, localTargetZ, p),
        );
        _nextPos.set(
          THREE.MathUtils.lerp(_bowPos.x, localTargetX, pNext),
          THREE.MathUtils.lerp(_bowPos.y + 0.35, localTargetY + 1.2, pNext) + arcYNext,
          THREE.MathUtils.lerp(_bowPos.z, localTargetZ, pNext),
        );
        inst.vfxRig.position.copy(_pos);
        inst.vfxRig.lookAt(_vA.copy(inst.origin).add(_nextPos));
        inst.wingA.rotation.set(0, 0, Math.PI * 0.25);
        inst.wingB.rotation.set(0, 0, -Math.PI * 0.25);
        inst.holderA.rotation.set(0, -Math.PI * 0.5, 0);
        inst.holderB.rotation.set(0, -Math.PI * 0.5, 0);
        const sc = 4.0 + Math.sin(p * Math.PI) * 1.8;
        inst.vfxRig.scale.set(sc, sc * 0.92, sc * 1.15);
        // Gentle mid-air stream so all 10 individual arcing arrows read like a delicate luminous rain curtain
        mainOp *= shimmerA * 0.42;
      } else {
        // Rows 7-10 (1.18-2.25s): Rhythmic rain impacts -> concentric blast waves -> wind pillar & embers at targetArea
        const p = (t - 1.18) / 1.07;
        const blastIn = THREE.MathUtils.smoothstep(p, 0.0, 0.12);
        const sc = 6.0 + p * 3.4;
        inst.vfxRig.position.set(localTargetX, localTargetY + sc * 0.32, localTargetZ);
        inst.vfxRig.rotation.set(0, inst.aimYaw + p * 0.45, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(0, 0, 0);
        inst.holderB.rotation.set(0, Math.PI * 0.5, 0);
        inst.vfxRig.scale.setScalar(sc);
        mainOp *= blastIn * (1 - p * 0.35) * shimmerA;
      }

      const mU = inst.spriteMainMat.uniforms;
      mU.uFrameA.value = frameA;
      mU.uFrameB.value = frameB;
      mU.uBlend.value = blend;
      mU.uOpacity.value = mainOp;
      mU.uTopFeather.value = t >= 1.18 ? 0.18 : 0.06;
      mU.uTime.value = t;
      mU.uEmerge.value = emerge;
      mU.uShimmer.value = shimmerA;

      const gU = inst.spriteGlowMat.uniforms;
      gU.uFrameA.value = frameA;
      gU.uFrameB.value = frameB;
      gU.uBlend.value = blend;
      const glowLeadOp = t < 0.36
        ? (this.sheetReady ? fadeOut * THREE.MathUtils.smoothstep(t, 0.0, 0.20) * 0.86 : 0)
        : mainOp;
      gU.uOpacity.value = Math.max(mainOp, glowLeadOp) * 0.82 * qualityGain;
      gU.uTopFeather.value = t >= 1.18 ? 0.18 : 0.06;
      gU.uTime.value = t;
      gU.uEmerge.value = Math.min(1, emerge * 1.25 + 0.12);
      gU.uShimmer.value = shimmerGlow;

      const pulse = 0.90 + Math.sin(t * 16.0) * 0.10;
      const bloomBase = Math.max(mainOp, glowLeadOp);
      inst.projBloomDarkMat.opacity = bloomBase * 0.42 * pulse * shimmerA * qualityGain;
      inst.projBloomLightMat.opacity = bloomBase * 0.58 * pulse * shimmerGlow * qualityGain;

      // ---- 10 Individual 3D Avian-Headed Arrows: 45-60° High Launch -> Sky Fan-Out -> Meteor Descent ----
      let clusterX = localTargetX;
      let clusterY = localTargetY + 4.5;
      let clusterZ = localTargetZ;
      let activeFlyingCount = 0;

      for (let aIdx = 0; aIdx < inst.arrows.length; aIdx++) {
        const arr = inst.arrows[aIdx];

        if (t < arr.launchTime) {
          arr.group.visible = false;
          continue;
        }

        if (!arr.launched) {
          arr.launched = true;
          arr.launchPos.copy(_bowPos).addScaledVector(_liveRight, arr.fanAngle * 0.34);
          arr.launchPos.y += 0.14;
          if (aIdx > 0) {
            inst.options.onAudioBeat?.('release', aIdx);
          }
        }

        // Continuously keep landing & Bezier control points locked onto targetArea (even if moving)
        arr.landPos.set(
          localTargetX + _liveRight.x * arr.spreadRight + _dir.x * arr.spreadForward,
          localTargetY + 0.14,
          localTargetZ + _liveRight.z * arr.spreadRight + _dir.z * arr.spreadForward,
        );

        const spanX = arr.landPos.x - arr.launchPos.x;
        const spanZ = arr.landPos.z - arr.launchPos.z;
        const horizDist = Math.max(4.0, Math.hypot(spanX, spanZ));
        const fanSide = arr.fanAngle * 3.4;

        // Control Point 1: Graceful 52-60 deg skyward fountain fanning left/right as each arrow launches in rhythm
        arr.p1.set(
          arr.launchPos.x + spanX * 0.26 + _liveRight.x * fanSide * 0.72,
          arr.launchPos.y + Math.max(arr.zenithHeight * 0.94, horizDist * 0.78),
          arr.launchPos.z + spanZ * 0.26 + _liveRight.z * fanSide * 0.72,
        );

        // Control Point 2: High sweeping zenith arch where arrows glide gracefully across the sky before curving into rain
        arr.p2.set(
          arr.launchPos.x + spanX * 0.74 + _liveRight.x * fanSide * 1.25,
          Math.max(arr.launchPos.y, arr.landPos.y) + arr.zenithHeight * 1.18,
          arr.launchPos.z + spanZ * 0.74 + _liveRight.z * fanSide * 1.25,
        );

        if (t >= arr.impactTime && !arr.impacted) {
          arr.impacted = true;
          const burst = inst.bursts[aIdx];
          burst.triggered = true;
          burst.pos.copy(arr.landPos);

          const emitFn = inst.options.damageCallback ?? inst.options.onHit;
          emitFn?.({
            kind: 'arrow_impact',
            arrowIndex: aIdx,
            damageMultiplier: 0.40, // 10 x 40% ATK = 400% ATK total
            center: _vA.copy(inst.origin).add(arr.landPos),
            radius: 3.8,
            direction: _dir.clone(),
            pierce: true,
            stagger: true, // Wind stagger on every arrow strike
            knockback: aIdx >= 7,
            knockdown: aIdx === 9 || aIdx === 0,
            isCritical: aIdx === 9,
          });
          inst.options.onAudioBeat?.('rain_impact', aIdx);
          inst.options.onCameraShake?.(aIdx === 9 ? 0.34 : 0.11);
        }

        if (t > arr.impactTime + 0.04) {
          arr.group.visible = false;
          continue;
        }

        const flightDur = Math.max(0.1, arr.impactTime - arr.launchTime);
        const u = THREE.MathUtils.clamp((t - arr.launchTime) / flightDur, 0, 1);
        const uNext = u + 0.035;
        // Graceful S-float progression: crisp off bow -> gentle float across zenith -> smooth rain descent
        const curvedU = u + 0.065 * Math.sin(u * Math.PI * 2);
        const curvedUNext = uNext + 0.065 * Math.sin(uNext * Math.PI * 2);

        evalCubicBezier(arr.launchPos, arr.p1, arr.p2, arr.landPos, curvedU, _pos);
        evalCubicBezier(arr.launchPos, arr.p1, arr.p2, arr.landPos, curvedUNext, _nextPos);

        arr.group.visible = true;
        arr.group.position.copy(_pos);
        arr.group.lookAt(_vA.copy(inst.origin).add(_nextPos));

        const trailLen = 2.8 + Math.sin(u * Math.PI) * 3.8 + u * 2.2;
        arr.trailH.scale.set(0.95, trailLen, 1);
        arr.trailV.scale.set(0.95, trailLen, 1);
        arr.trailMat.uniforms.uTime.value = t;

        const arrowOp =
          THREE.MathUtils.smoothstep(u, 0.0, 0.08) *
          (1 - THREE.MathUtils.smoothstep(u, 0.92, 1.0)) *
          0.96 *
          qualityGain;
        for (let mIdx = 0; mIdx < arr.mats.length; mIdx++) {
          const mat = arr.mats[mIdx];
          if ((mat as THREE.ShaderMaterial).uniforms?.uOpacity) {
            (mat as THREE.ShaderMaterial).uniforms.uOpacity.value = arrowOp;
          } else {
            (mat as THREE.MeshBasicMaterial).opacity = arrowOp;
          }
        }

        if (activeFlyingCount === 0) {
          clusterX = _pos.x;
          clusterY = _pos.y;
          clusterZ = _pos.z;
        } else {
          clusterX += _pos.x;
          clusterY += _pos.y;
          clusterZ += _pos.z;
        }
        activeFlyingCount++;
      }

      if (activeFlyingCount > 0) {
        clusterX /= activeFlyingCount;
        clusterY /= activeFlyingCount;
        clusterZ /= activeFlyingCount;
      }

      // ---- 10 Sequential Explosive Detonations, Cross-Flares & Ground Shockwaves ----
      let activeImpactHeat = 0;
      for (let bIdx = 0; bIdx < inst.bursts.length; bIdx++) {
        const br = inst.bursts[bIdx];
        const age = t - br.startTime;
        if (!br.triggered || age < 0 || age > 0.36) {
          br.ring.visible = false;
          br.flash.visible = false;
          br.flare.visible = false;
          continue;
        }
        const bp = age / 0.36;
        const ease = 1 - Math.pow(1 - bp, 2.2);
        activeImpactHeat = Math.max(activeImpactHeat, 1 - bp);

        br.ring.visible = true;
        br.ring.position.copy(br.pos);
        br.ring.scale.setScalar(0.95 + ease * 3.8);
        br.ringMat.uniforms.uTime.value = t;
        br.ringMat.uniforms.uOpacity.value = (1 - bp) * 0.90 * qualityGain;

        br.flash.visible = true;
        br.flash.position.set(br.pos.x, br.pos.y + 0.85, br.pos.z);
        if (camera) br.flash.quaternion.copy(camera.quaternion);
        br.flash.scale.setScalar(0.85 + ease * 1.9);
        br.flashMat.opacity = (1 - bp) * (1 - bp) * 0.84 * qualityGain;

        br.flare.visible = true;
        br.flare.position.set(br.pos.x, br.pos.y + 0.95, br.pos.z);
        if (camera) br.flare.quaternion.copy(camera.quaternion);
        br.flare.rotateZ(bIdx * 0.7 + bp * 0.8);
        br.flare.scale.setScalar(1.0 + ease * 1.45);
        br.flareMat.opacity = Math.max(0, 1 - bp * 1.55) * 0.95 * qualityGain;
      }

      // ---- Row 9-10 Cumulative Ground Shockwave, Wind Pillars & Jade Fissures ----
      if (t >= 1.94) {
        if (!inst.flags.groundBlastFired) {
          inst.flags.groundBlastFired = true;
          inst.options.onAudioBeat?.('ground_blast');
          inst.options.onCameraShake?.(0.32);
          // Cumulative shockwave pulse signaling jade fissure / ground crater visual beat
          const emitFn = inst.options.damageCallback ?? inst.options.onHit;
          emitFn?.({
            kind: 'ground_blast',
            arrowIndex: 10,
            damageMultiplier: 0,
            center: _vA.copy(inst.targetArea),
            radius: 6.4,
            direction: _dir.clone(),
            pierce: true,
            stagger: true,
            knockback: true,
            knockdown: true,
            isCritical: true,
          });
        }
        if (!inst.flags.recoverAudio && t >= 2.12) {
          inst.flags.recoverAudio = true;
          inst.options.onAudioBeat?.('recover');
        }

        const bp = Math.min(1, (t - 1.94) / 0.31);
        const blastEnv = THREE.MathUtils.smoothstep(bp, 0.0, 0.16) * (1 - THREE.MathUtils.smoothstep(bp, 0.58, 1.0));

        inst.spriteGroundBlast.visible = true;
        inst.spriteGroundBlast.position.set(localTargetX, localTargetY + 0.12, localTargetZ);
        inst.spriteGroundBlast.scale.setScalar(5.8 + Math.pow(bp, 0.55) * 6.8);
        inst.spriteGroundBlast.rotation.y = inst.aimYaw;
        const sU = inst.spriteGroundBlastMat.uniforms;
        sU.uFrameA.value = frameA;
        sU.uFrameB.value = frameB;
        sU.uBlend.value = blend;
        sU.uOpacity.value = this.sheetReady ? blastEnv * 0.85 * shimmerGlow : 0;
        sU.uTime.value = t;
        sU.uEmerge.value = 1;
        sU.uShimmer.value = shimmerGlow;

        inst.runeShockwaveDecal.visible = true;
        inst.runeShockwaveDecal.position.set(localTargetX, localTargetY + 0.07, localTargetZ);
        inst.runeShockwaveDecal.scale.setScalar(3.2 + Math.pow(bp, 0.55) * 11.4);
        inst.runeShockwaveDecal.rotation.y = t * 1.6;
        (inst.runeShockwaveDecal.material as THREE.MeshBasicMaterial).opacity = blastEnv * 0.90 * shimmerA;

        inst.blastWindPillar.visible = true;
        inst.blastWindPillar.position.set(localTargetX, localTargetY + 3.0, localTargetZ);
        inst.blastWindPillar.rotation.y = t * 5.2;
        inst.blastWindPillar.scale.set(1.0 + bp * 1.35, 0.85 + bp * 0.55, 1.0 + bp * 1.35);
        const wU = (inst.blastWindPillar.material as THREE.ShaderMaterial).uniforms;
        wU.uScrollY.value = (t * 2.1) % 1;
        wU.uOpacity.value = blastEnv * 0.72 * qualityGain;

        inst.blastRingOuter.visible = true;
        inst.blastRingOuter.position.set(localTargetX, localTargetY + 0.10, localTargetZ);
        inst.blastRingOuter.scale.setScalar(2.4 + Math.pow(bp, 0.52) * 9.8);
        const roU = (inst.blastRingOuter.material as THREE.ShaderMaterial).uniforms;
        roU.uTime.value = t;
        roU.uOpacity.value = blastEnv * 0.88 * qualityGain;

        inst.blastRingInner.visible = true;
        inst.blastRingInner.position.set(localTargetX, localTargetY + 0.13, localTargetZ);
        inst.blastRingInner.scale.setScalar(1.5 + Math.pow(bp, 0.62) * 6.8);
        const riU = (inst.blastRingInner.material as THREE.ShaderMaterial).uniforms;
        riU.uTime.value = t;
        riU.uOpacity.value = blastEnv * 0.95 * qualityGain;
      } else {
        inst.spriteGroundBlast.visible = false;
        inst.runeShockwaveDecal.visible = false;
        inst.blastWindPillar.visible = false;
        inst.blastRingOuter.visible = false;
        inst.blastRingInner.visible = false;
      }

      // ---- Character-Hugging & Bow-Hugging Emerald/Jade Glow ----
      const cEnv = THREE.MathUtils.smoothstep(t, 0.0, 0.14) * fadeOut;
      const cShimmer = 0.84 + 0.16 * Math.sin(t * 22.0) * Math.cos(t * 9.0);
      inst.charHaloOuter.position.set(0, 1.15, 0);
      inst.charHaloInner.position.set(0, 1.20, 0);
      if (camera) {
        inst.charHaloOuter.quaternion.copy(camera.quaternion);
        inst.charHaloInner.quaternion.copy(camera.quaternion);
      }
      const auraSwell = 0.72 + THREE.MathUtils.smoothstep(t, 0.0, 0.22) * 0.36;
      inst.charHaloOuter.scale.setScalar(auraSwell * pulse);
      inst.charHaloInner.scale.setScalar(auraSwell * 0.78 * (0.94 + Math.sin(t * 20.0) * 0.08));
      (inst.charHaloOuter.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.50 * cShimmer * qualityGain;
      (inst.charHaloInner.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.54 * shimmerGlow * qualityGain;

      inst.charAuraCylinder.position.set(0, 1.28, 0);
      inst.charAuraCylinder.rotation.y = t * 4.8;
      inst.charAuraCylinder.scale.setScalar(0.75 + THREE.MathUtils.smoothstep(t, 0.0, 0.20) * 0.25);
      const cCylU = (inst.charAuraCylinder.material as THREE.ShaderMaterial).uniforms;
      cCylU.uScrollY.value = (t * 1.9) % 1;
      cCylU.uOpacity.value = cEnv * 0.62 * cShimmer * qualityGain;

      const wepBoost = t < 1.18 ? 1.32 : t < 1.95 ? 0.96 : 0.72;
      inst.weaponGlowOuter.position.copy(_bowPos);
      inst.weaponGlowInner.position.copy(_bowPos);
      inst.weaponGlowRing.position.copy(_bowPos);
      if (camera) {
        inst.weaponGlowOuter.quaternion.copy(camera.quaternion);
        inst.weaponGlowInner.quaternion.copy(camera.quaternion);
        inst.weaponGlowRing.quaternion.copy(camera.quaternion);
        inst.weaponGlowRing.rotateZ(t * 7.2);
      }
      inst.weaponGlowOuter.scale.setScalar(wepBoost * pulse);
      inst.weaponGlowInner.scale.setScalar(wepBoost * 0.72 * pulse);
      inst.weaponGlowRing.scale.setScalar(0.76 + wepBoost * 0.36);
      (inst.weaponGlowOuter.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.66 * cShimmer * qualityGain;
      (inst.weaponGlowInner.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.82 * shimmerGlow * qualityGain;
      const wRingU = (inst.weaponGlowRing.material as THREE.ShaderMaterial).uniforms;
      wRingU.uTime.value = t;
      wRingU.uOpacity.value = cEnv * 0.78 * cShimmer * qualityGain;

      // ---- Synced Tri-Light Rig ----
      const lightFlicker = 0.86 + 0.14 * Math.sin(t * 25.0 + Math.cos(t * 12.0));
      inst.bowLight.position.copy(_bowPos);
      inst.bowLight.intensity = cEnv * (4.2 + wepBoost * 3.4) * lightFlicker * qualityGain;

      inst.clusterLight.position.set(clusterX, clusterY, clusterZ);
      inst.clusterLight.intensity =
        (activeFlyingCount > 0 ? 8.5 : 0) * fadeOut * lightFlicker * qualityGain;

      const blastGlow = t >= 1.92 && t <= 2.22 ? Math.sin(((t - 1.92) / 0.30) * Math.PI) : 0;
      inst.impactLight.position.set(localTargetX, localTargetY + 1.1, localTargetZ);
      inst.impactLight.intensity =
        (activeImpactHeat * 11.5 + blastGlow * 14.0) * fadeOut * lightFlicker * qualityGain;

      // ---- Orbiting Emerald Feathers & Rising Embers ----
      if (inst.featherMesh.material instanceof THREE.MeshBasicMaterial) {
        inst.featherMesh.material.opacity = cEnv * 0.90 * shimmerA * qualityGain;
      }
      const isDetonating = t >= 1.18;
      const detT = isDetonating ? Math.min(1, (t - 1.18) / 1.07) : 0;
      const seeds = inst.featherSeeds;
      for (let k = 0; k < inst.featherCount; k++) {
        const phaseAng = seeds[k * 5 + 0];
        const rBase = seeds[k * 5 + 1];
        const hOff = seeds[k * 5 + 2];
        const spd = seeds[k * 5 + 3];
        const size = seeds[k * 5 + 4] * cEnv * (isDetonating ? 1.25 : 1.0);
        const ang = phaseAng + t * spd;
        const fx = isDetonating ? localTargetX : 0;
        const fz = isDetonating ? localTargetZ : 0;
        const r = isDetonating ? rBase + detT * 7.2 : rBase * (t < 0.27 ? 1.1 - t * 1.4 : 1.0);
        const yPos = isDetonating
          ? Math.max(0.20, hOff * 0.48 + Math.sin(detT * Math.PI) * 2.9)
          : 0.25 + ((hOff + t * 2.1) % 3.0);

        _vC.set(fx + Math.cos(ang) * r, yPos, fz + Math.sin(ang) * r);
        _euler.set(ang * 0.5, -ang, t * 5.6 + phaseAng);
        _quat.setFromEuler(_euler);
        _scale.setScalar(Math.max(0.01, size));
        _mat4.compose(_vC, _quat, _scale);
        inst.featherMesh.setMatrixAt(k, _mat4);
      }
      inst.featherMesh.instanceMatrix.needsUpdate = true;

      if (inst.elapsed >= ELF_LV35_DURATION) {
        inst.options.onComplete?.();
        this.disposeInstance(inst);
        this.activeInstances.splice(i, 1);
      }
    }
  }

  private disposeInstance(inst: ActiveArrowRain): void {
    this.scene.remove(inst.root);
    inst.bowLight.dispose();
    inst.clusterLight.dispose();
    inst.impactLight.dispose();
    inst.spriteMainMat.dispose();
    inst.spriteGlowMat.dispose();
    inst.projBloomDarkMat.dispose();
    inst.projBloomLightMat.dispose();
    inst.spriteGroundBlastMat.dispose();
    (inst.runeShockwaveDecal.material as THREE.Material).dispose();
    (inst.blastWindPillar.material as THREE.Material).dispose();
    (inst.blastRingOuter.material as THREE.Material).dispose();
    (inst.blastRingInner.material as THREE.Material).dispose();
    (inst.charHaloOuter.material as THREE.Material).dispose();
    (inst.charHaloInner.material as THREE.Material).dispose();
    (inst.charAuraCylinder.material as THREE.Material).dispose();
    (inst.weaponGlowOuter.material as THREE.Material).dispose();
    (inst.weaponGlowInner.material as THREE.Material).dispose();
    (inst.weaponGlowRing.material as THREE.Material).dispose();
    for (const arr of inst.arrows) {
      for (const m of arr.mats) m.dispose();
    }
    for (const br of inst.bursts) {
      br.ringMat.dispose();
      br.flashMat.dispose();
      br.flareMat.dispose();
    }
    if (inst.featherMesh.material instanceof THREE.Material) inst.featherMesh.material.dispose();
    inst.featherMesh.dispose();
  }

  public dispose(): void {
    for (const inst of this.activeInstances) {
      this.disposeInstance(inst);
    }
    this.activeInstances.length = 0;
    this.sheetTex?.dispose();
    this.sheetTex = null;
    this.fallbackTex.dispose();
    this.dualAuraTex.dispose();
    this.crossFlareTex.dispose();
    this.swirlTex.dispose();
    this.runeTex.dispose();
    this.spritePlaneGeo.dispose();
    this.bloomDarkGeo.dispose();
    this.bloomLightGeo.dispose();
    this.groundBlastGeo.dispose();
    this.runeDecalGeo.dispose();
    this.windPillarGeo.dispose();
    this.charHaloGeo.dispose();
    this.charCylGeo.dispose();
    this.weaponHaloGeo.dispose();
    this.weaponRingGeo.dispose();
    this.groundRingGeo.dispose();
    this.arrowHeadGeo.dispose();
    this.arrowCrestGeo.dispose();
    this.arrowShaftGeo.dispose();
    this.arrowFinGeo.dispose();
    this.arrowGlowGeo.dispose();
    this.arrowTrailGeo.dispose();
    this.splashFlashGeo.dispose();
    this.splashFlareGeo.dispose();
    this.featherGeo.dispose();
  }
}
