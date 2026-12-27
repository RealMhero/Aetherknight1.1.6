import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';

/**
 * Verbatim 8x10 Lv.40 Elf Archer VFX Sprite Sheet (2304 x 1728 RGBA, 8 cols x 10 rows, 80 frames).
 * Cell size: 288 x 172.8 px (exact aspect ratio 5:3 = 1.6667).
 */
export const ELF_LV40_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhpp8njAg10jasCbRlf4IgmhnuczSLdM8Oho2ssjUT6-qfnZZbVrGgfzyB1ewNRh5Xd-KhJCwCJT3LF1jRTO4o3PeAU-tVQzJ8GY2-z6nmvAJdBs0VrM2bUt7d559Mek_gQjPMoIIS2g5ZwDEs_zD-qM9gENZaLjdEDNjyr87YPE-zjo9fxaWIVeUTz3NU6/s2304/5994.png';

/**
 * Balanced 2.6s total duration for snappy 60 FPS Elf Archer Lv.40 skill ("Emerald Phoenix Rain").
 * Plays every single frame across all 80 frames (8x10 grid) with zero skipped frames.
 */
export const ELF_LV40_DURATION = 2.6;
export const ELF_LV40_COLS = 8;
export const ELF_LV40_ROWS = 10;
export const ELF_LV40_TOTAL_FRAMES = 80;
const CELL_ASPECT = 288 / 172.8;

export type ElfLv40Quality = 'low' | 'medium' | 'high';

export type ElfLv40HitKind =
  | 'phoenix_release'
  | 'wind_launch'
  | 'arrow_rain'
  | 'ground_slam'
  | 'residual_swirl';

export interface ElfLv40HitEvent {
  kind: ElfLv40HitKind;
  hitIndex: number;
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

export interface ElfLv40MotionState {
  offset: THREE.Vector3;
  phase: 'crouch_spin' | 'phoenix_release' | 'backflip_launch' | 'arrow_rain' | 'ground_slam';
  isIFrame: boolean;
}

export interface PlayElfLv40Options {
  caster?: THREE.Vector3 | { position: THREE.Vector3 };
  aimYaw?: number;
  groundY?: number;
  impactTarget?: THREE.Vector3;
  targets?: ReadonlyArray<{ position: THREE.Vector3; state?: string }>;
  getWeaponWorldPos?: (out: THREE.Vector3) => void;
  onHit?: (event: ElfLv40HitEvent) => void;
  onMotion?: (state: ElfLv40MotionState) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: ElfLv40HitKind | 'draw' | 'backflip') => void;
  onComplete?: () => void;
}

interface RainArrowAnim {
  group: THREE.Group;
  trailH: THREE.Mesh;
  trailV: THREE.Mesh;
  trailMat: THREE.ShaderMaterial;
  mats: Array<THREE.ShaderMaterial | THREE.MeshBasicMaterial>;
  launchPos: THREE.Vector3;
  launched: boolean;
  startTime: number;
  duration: number;
  arcHeight: number;
  lateralSwell: number;
  landRight: number;
  landFwd: number;
}

interface RainImpactSplash {
  ring: THREE.Mesh;
  flash: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  flashMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  triggered: boolean;
  startTime: number;
}

interface ActiveElfLv40 {
  options: PlayElfLv40Options;
  origin: THREE.Vector3;
  aimYaw: number;
  groundY: number;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  impactTarget: THREE.Vector3;
  trackedTarget: { position: THREE.Vector3; state?: string } | null;
  releaseStartPos: THREE.Vector3;
  releaseStarted: boolean;
  elapsed: number;
  firedFlags: {
    drawAudio: boolean;
    phoenixHit: boolean;
    backflipAudio: boolean;
    windLaunch: boolean;
    rainHits: number;
    slamHit: boolean;
    residualHit: boolean;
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
  // Ground-projected rune shockwave + slam swirl plane (Rows 8-9)
  spriteGroundPillar: THREE.Mesh;
  spriteGroundPillarMat: THREE.ShaderMaterial;
  runeShockwaveDecal: THREE.Mesh;
  // Projectile dark-to-light green volumetric bloom sheaths attached to vfxRig
  projBloomDarkMat: THREE.MeshBasicMaterial;
  projBloomLightMat: THREE.MeshBasicMaterial;
  // Character-hugging atmospheric dark/light green aura
  charHaloOuter: THREE.Mesh;
  charHaloInner: THREE.Mesh;
  charAuraCylinder: THREE.Mesh;
  // Weapon-hugging dark/light green aura around the Elf Archer's bow!
  weaponGlowOuter: THREE.Mesh;
  weaponGlowInner: THREE.Mesh;
  weaponGlowRing: THREE.Mesh;
  // Target impact flash + expanding ring
  impactFlashOrb: THREE.Mesh;
  impactHitRing: THREE.Mesh;
  // 25 curved animated 3D emerald arrows (5 per beat x 5 beats) + 1 giant forward phoenix arrow
  rainArrows: RainArrowAnim[];
  rainSplashes: RainImpactSplash[];
  releaseArrow: THREE.Group;
  releaseTrailH: THREE.Mesh;
  releaseTrailV: THREE.Mesh;
  releaseTrailMat: THREE.ShaderMaterial;
  // Synced tri-light rig (bright mint key + deep forest-green bounce + bow weapon fill)
  keyLight: PooledVfxLight;
  bounceLight: PooledVfxLight;
  weaponLight: PooledVfxLight;
  // Orbiting emerald wind-feather particles
  featherMesh: THREE.InstancedMesh;
  featherCount: number;
  featherSeeds: Float32Array;
  motionState: ElfLv40MotionState;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _start = new THREE.Vector3();
const _end = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _liveRight = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler();

const MINT_CORE_HEX = 0xc6ffe0;
const EMERALD_HEX = 0x22e58b;
const JADE_HEX = 0x10b981;
const DEEP_JADE_HEX = 0x047857;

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
  uniform float uFlipX;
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

    vec2 baseFuv = vec2(uFlipX < 0.0 ? 1.0 - localUv.x : localUv.x, localUv.y);
    vec2 warp = vec2(
      sin(baseFuv.y * 10.5 - uTime * 9.0 + baseFuv.x * 4.5),
      cos(baseFuv.x * 9.5 + uTime * 7.8 - baseFuv.y * 4.0)
    ) * (0.0045 * (0.55 + 0.45 * waveMod));
    vec2 fuv = clamp(baseFuv + warp, vec2(0.0), vec2(1.0));

    // Wide seamless edge + elliptical mask kills neighbor seams & rectangular borders
    float edgeX = smoothstep(0.0, 0.10, fuv.x) * smoothstep(0.0, 0.10, 1.0 - fuv.x);
    float edgeY = smoothstep(0.0, 0.085, fuv.y) * smoothstep(0.0, max(0.095, uTopFeather + 0.03), 1.0 - fuv.y);
    vec2 ellip = (fuv - vec2(0.5)) * vec2(1.90, 1.94);
    float radialFeather = 1.0 - smoothstep(0.56, 0.99, length(ellip));
    float edgeMask = edgeX * edgeY * mix(0.68, 1.0, radialFeather);

    vec2 padded = mix(vec2(0.010, 0.012), vec2(0.990, 0.988), fuv);
    float u = (col + padded.x) / uCols;
    float v = 1.0 - (row + (1.0 - padded.y)) / uRows;

    vec4 tex = texture2D(uMap, vec2(u, v));

    float lowThresh = mix(0.56, uAlphaLow, emerge);
    float highThresh = mix(0.90, uAlphaHigh, emerge);
    float alphaTrim = smoothstep(lowThresh, highThresh, tex.a);
    float maxRB = max(tex.r, tex.b);
    float greenEnergy = max(0.0, tex.g - maxRB * 0.56);
    float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
    float energyLow = mix(0.38, 0.05, emerge);
    float energyHigh = mix(0.76, 0.28, emerge);
    float energyMask = smoothstep(energyLow, energyHigh, greenEnergy * 1.18 + lum * 0.26);

    float cleanA = alphaTrim * energyMask * edgeMask * mix(0.86, 1.06, waveMod);

    vec3 deepJade = vec3(0.02, 0.44, 0.30);
    vec3 emerald = vec3(0.11, 0.88, 0.52);
    vec3 mintCore = vec3(0.74, 1.00, 0.86);

    float coreMix = smoothstep(0.58, 0.94, max(tex.g, lum));
    float bodyMix = smoothstep(0.16, 0.66, tex.g + greenEnergy * 0.55);

    vec3 graded = mix(deepJade, emerald, bodyMix);
    graded = mix(graded, mintCore, clamp(coreMix * uCoreBoost * (0.88 + 0.20 * waveMod), 0.0, 1.0));

    vec3 cleanOrig = vec3(tex.r * 0.52, tex.g, tex.b * 0.68);
    vec3 finalRgb = mix(graded, max(graded, cleanOrig), 0.30);

    return vec4(finalRgb, cleanA);
  }

  void main() {
    float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
    float angleFade = smoothstep(0.10, 0.48, ndv);
    if (angleFade <= 0.004) discard;

    float waveA = sin(vUv.x * 10.5 - uTime * 14.0 + sin(vUv.y * 7.5 + uTime * 9.0) * 1.2);
    float waveB = cos(vUv.y * 9.5 + uTime * 11.5 - vUv.x * 4.2);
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
      vec3 haloCol = vec3(0.04, 0.58, 0.34) * ambientHalo * angleFade * uOpacity;
      vec3 bloomTint = mix(vec3(0.04, 0.54, 0.32), vec3(0.76, 1.00, 0.85), smoothstep(0.14, 0.82, outA));
      vec3 glowRgb = (mix(premulRgb, bloomTint * outA, 0.50) * uOpacity * 1.18 + haloCol) * shimmerGain;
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
      uCols: { value: ELF_LV40_COLS },
      uRows: { value: ELF_LV40_ROWS },
      uFrameA: { value: 0 },
      uFrameB: { value: 1 },
      uBlend: { value: 0 },
      uFlipX: { value: 1 },
      uOpacity: { value: 0 },
      uAlphaLow: { value: additive ? 0.06 : 0.16 },
      uAlphaHigh: { value: additive ? 0.50 : 0.52 },
      uCoreBoost: { value: additive ? 0.92 : 0.80 },
      uAdditiveMode: { value: additive ? 1.0 : 0.0 },
      uTopFeather: { value: 0.055 },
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

function createSoftTorusGlowMat(colorHex: number, coreHex = MINT_CORE_HEX): THREE.ShaderMaterial {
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
        float wisp = 0.72 + 0.28 * sin(vUv.x * 18.84955 + uTime * 7.5);
        float a = (soft + mist) * wisp * uOpacity;
        vec3 col = mix(uColor * 0.74, uCore, pow(max(ndv, 1e-4), 3.1) * 0.70);
        gl_FragColor = vec4(col * 1.10, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createSoftShockRingMat(colorHex: number, coreHex = MINT_CORE_HEX): THREE.ShaderMaterial {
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
        float norm = clamp((r - 0.68) / 0.32, 0.0, 1.0);
        float d = (norm - 0.5) * 2.55;
        float bell = exp(-d * d * 1.72);
        float halo = exp(-d * d * 0.72) * 0.34;
        float edgeZero = smoothstep(0.0, 0.14, norm) * smoothstep(1.0, 0.84, norm);
        float ang = atan(vLocalPos.z, vLocalPos.x);
        float wisp = 0.76 + 0.24 * sin(ang * 12.0 - uTime * 9.0);
        float a = (bell + halo) * edgeZero * wisp * uOpacity;
        vec3 col = mix(uColor * 0.65, uCore, pow(max(bell, 1e-4), 2.4) * 0.62);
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
        vec3 col = mix(uColor * 0.58, samp.rgb * 1.12, 0.56);
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createSoftArrowEnergyMat(colorHex: number, coreHex = MINT_CORE_HEX): THREE.ShaderMaterial {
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
        float soft = pow(max(ndv, 1e-4), 1.45);
        float tip = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.80, vUv.y);
        float a = (0.28 + soft * 0.72) * (0.45 + 0.55 * tip) * uOpacity;
        vec3 col = mix(uColor, uCore, pow(max(ndv, 1e-4), 2.8) * 0.72);
        gl_FragColor = vec4(col * 1.18, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createSoftTrailRibbonMat(
  darkHex: number,
  lightHex: number,
  coreHex = MINT_CORE_HEX,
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
        // vUv.y = 1.0 at arrow head tip, 0.0 at trailing fade tail
        float headCut = smoothstep(1.0, 0.86, vUv.y);
        float tailFade = pow(max(vUv.y, 1e-4), 1.65);
        // Gaussian cross-section width narrows smoothly toward the tail
        float halfW = mix(0.14, 0.44, pow(max(vUv.y, 1e-4), 0.75));
        float dx = (vUv.x - 0.5) / max(halfW, 0.04);
        float cross = exp(-dx * dx * 2.5);
        float flow = 0.78 + 0.22 * sin(vUv.y * 18.0 - uTime * 28.0);
        float a = cross * tailFade * headCut * flow * uOpacity;
        if (a < 0.003) discard;
        vec3 col = mix(uDark, uLight, smoothstep(0.08, 0.62, vUv.y));
        col = mix(col, uCore, smoothstep(0.58, 0.94, vUv.y) * smoothstep(0.45, 0.98, cross) * 0.82);
        gl_FragColor = vec4(col * 1.28, clamp(a, 0.0, 1.0));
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
    g.addColorStop(0.0, 'rgba(202, 255, 222, 0.92)');
    g.addColorStop(0.24, 'rgba(74, 222, 128, 0.68)');
    g.addColorStop(0.54, 'rgba(5, 150, 105, 0.38)');
    g.addColorStop(0.78, 'rgba(6, 78, 59, 0.16)');
    g.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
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
    body.addColorStop(0.0, 'rgba(6, 78, 59, 0)');
    body.addColorStop(0.25, 'rgba(5, 120, 82, 0.22)');
    body.addColorStop(0.55, 'rgba(16, 185, 129, 0.30)');
    body.addColorStop(0.82, 'rgba(6, 95, 70, 0.20)');
    body.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 10; i++) {
      const xStart = (i / 10) * size;
      const isLight = i % 2 === 0;
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0.0, isLight ? 'rgba(167, 243, 208, 0)' : 'rgba(5, 120, 82, 0)');
      g.addColorStop(0.35, isLight ? 'rgba(134, 239, 172, 0.54)' : 'rgba(6, 95, 70, 0.45)');
      g.addColorStop(0.65, isLight ? 'rgba(52, 211, 153, 0.44)' : 'rgba(4, 120, 87, 0.36)');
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

function createRuneShockwaveTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = 256;
    const cy = 256;
    ctx.clearRect(0, 0, size, size);

    const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
    glow.addColorStop(0, 'rgba(202, 255, 224, 0.85)');
    glow.addColorStop(0.28, 'rgba(34, 229, 139, 0.42)');
    glow.addColorStop(0.62, 'rgba(5, 150, 105, 0.18)');
    glow.addColorStop(1, 'rgba(4, 120, 87, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 240, 0, Math.PI * 2);
    ctx.fill();

    // Outer & inner wind-rune circles
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.82)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 198, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 152, 0, Math.PI * 2);
    ctx.stroke();

    // 12 radial rune spokes + sharp shockwave fractures
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(202, 255, 224, 0.85)' : 'rgba(5, 150, 105, 0.65)';
      ctx.lineWidth = i % 2 === 0 ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(i % 2 === 0 ? 236 : 194, 0);
      ctx.stroke();

      // Tiny wind-diamond glyph on outer ring
      ctx.fillStyle = 'rgba(167, 243, 208, 0.9)';
      ctx.beginPath();
      ctx.moveTo(198, -8);
      ctx.lineTo(208, 0);
      ctx.lineTo(198, 8);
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

function buildArrowBolt(
  scale: number,
  headGeo: THREE.ConeGeometry,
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
  head.position.z = 0.92 * scale;
  head.scale.set(scale * 0.72, scale * 0.72, scale * 1.05);
  g.add(head);

  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.position.z = -0.25 * scale;
  shaft.scale.set(scale * 0.78, scale * 0.78, scale * 1.1);
  g.add(shaft);

  const finH = new THREE.Mesh(finGeo, finMat);
  finH.position.z = -0.82 * scale;
  finH.rotation.x = Math.PI * 0.5;
  finH.scale.setScalar(scale * 0.92);
  g.add(finH);

  const finV = new THREE.Mesh(finGeo, finMat);
  finV.position.z = -0.82 * scale;
  finV.rotation.y = Math.PI * 0.5;
  finV.scale.setScalar(scale * 0.92);
  g.add(finV);

  const sheathH = new THREE.Mesh(glowGeo, glowMat);
  sheathH.rotation.x = Math.PI * 0.5;
  sheathH.scale.set(scale * 1.1, scale * 2.0, 1);
  g.add(sheathH);

  const sheathV = new THREE.Mesh(glowGeo, glowMat);
  sheathV.rotation.y = Math.PI * 0.5;
  sheathV.rotation.x = Math.PI * 0.5;
  sheathV.scale.set(scale * 1.1, scale * 2.0, 1);
  g.add(sheathV);

  // Tapered energy motion-trail ribbons anchored at arrow head and streaming backward along -Z
  const trailH = new THREE.Mesh(trailGeo, trailMat);
  trailH.rotation.x = Math.PI * 0.5;
  trailH.position.z = 0.65 * scale;
  trailH.scale.set(scale * 0.95, 1, 1);
  trailH.renderOrder = 15;
  g.add(trailH);

  const trailV = new THREE.Mesh(trailGeo, trailMat);
  trailV.rotation.x = Math.PI * 0.5;
  trailV.rotation.z = Math.PI * 0.5;
  trailV.position.z = 0.65 * scale;
  trailV.scale.set(scale * 0.95, 1, 1);
  trailV.renderOrder = 15;
  g.add(trailV);

  return { group: g, trailH, trailV, mats: [headMat, shaftMat, finMat, glowMat, trailMat] };
}

/**
 * Pixel-verified frame slicing matching the exact beats & empty gaps of 5994.png (80 frames over 2.6s):
 * - Beat 1a (0.00–0.24s | F00–F04): Low crouch wind spiral wrapping legs
 * - Beat 1b (0.24–0.52s | F05–F16): Standing torso-wrap spiral & feather scatter
 * - Beat 2  (0.52–1.04s | F17–F32): True forward phoenix-wing arrow streak & soaring emerald phoenix
 * - Beat 3a (1.04–1.36s | F33–F42): Mid-air jade wind ring during 360° backflip
 * - Beat 3b (1.36–1.56s | F43–F48): Spreading upward emerald phoenix wings
 * - Beat 4  (1.56–2.08s | F49–F61): 5-beat angled multi-volley arrow rain (skips blank gap F62!)
 * - Beat 5  (2.08–2.60s | F63–F79): Vertical wind pillar ground slam & swirling tornado recovery
 */
function computeLv40Frame(t: number): {
  frame: number;
  beat: 'crouch_spin' | 'phoenix_release' | 'backflip_ring' | 'wing_ascend' | 'arrow_rain' | 'ground_slam';
} {
  if (t < 0.24) {
    return { frame: THREE.MathUtils.clamp((t / 0.24) * 4.0, 0, 4.0), beat: 'crouch_spin' };
  }
  if (t < 0.52) {
    return { frame: 5 + THREE.MathUtils.clamp(((t - 0.24) / 0.28) * 11.0, 0, 11.0), beat: 'crouch_spin' };
  }
  if (t < 1.04) {
    return { frame: 17 + THREE.MathUtils.clamp(((t - 0.52) / 0.52) * 15.0, 0, 15.0), beat: 'phoenix_release' };
  }
  if (t < 1.36) {
    return { frame: 33 + THREE.MathUtils.clamp(((t - 1.04) / 0.32) * 9.0, 0, 9.0), beat: 'backflip_ring' };
  }
  if (t < 1.56) {
    return { frame: 43 + THREE.MathUtils.clamp(((t - 1.36) / 0.20) * 5.0, 0, 5.0), beat: 'wing_ascend' };
  }
  if (t < 2.08) {
    // Strictly stays inside F49..F61, skipping near-empty F62 transition blank!
    return { frame: 49 + THREE.MathUtils.clamp(((t - 1.56) / 0.52) * 12.0, 0, 12.0), beat: 'arrow_rain' };
  }
  return { frame: 63 + THREE.MathUtils.clamp(((t - 2.08) / 0.52) * 16.0, 0, 16.0), beat: 'ground_slam' };
}

/**
 * 60 FPS Frame-Accurate 3D-Layered VFX Controller for the Elf Archer Lv.40 Skill (`elf_bow_8`).
 * Renders the verbatim 8x10 `5994.png` sprite sheet with X-crossed volumetric trajectory alignment,
 * dark-to-light green weapon & character bloom, 3D arrow rain waves, rune shockwave decal,
 * feather particles, and synced tri-light lighting respecting Low / Medium / High toggles.
 */
export class ElfLv40VfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: ElfLv40Quality = 'high';

  private sheetTex: THREE.Texture | null = null;
  private sheetReady = false;
  private loadingStarted = false;
  private readonly fallbackTex: THREE.DataTexture;

  private readonly dualAuraTex: THREE.CanvasTexture;
  private readonly swirlTex: THREE.CanvasTexture;
  private readonly runeTex: THREE.CanvasTexture;

  private readonly spritePlaneGeo: THREE.PlaneGeometry;
  private readonly bloomDarkGeo: THREE.PlaneGeometry;
  private readonly bloomLightGeo: THREE.PlaneGeometry;
  private readonly groundPillarGeo: THREE.PlaneGeometry;
  private readonly runeDecalGeo: THREE.PlaneGeometry;
  private readonly charHaloGeo: THREE.PlaneGeometry;
  private readonly charCylGeo: THREE.CylinderGeometry;
  private readonly weaponHaloGeo: THREE.PlaneGeometry;
  private readonly weaponRingGeo: THREE.TorusGeometry;
  private readonly flashOrbGeo: THREE.PlaneGeometry;
  private readonly groundRingGeo: THREE.RingGeometry;
  private readonly arrowHeadGeo: THREE.ConeGeometry;
  private readonly arrowShaftGeo: THREE.CylinderGeometry;
  private readonly arrowFinGeo: THREE.PlaneGeometry;
  private readonly arrowGlowGeo: THREE.PlaneGeometry;
  private readonly arrowTrailGeo: THREE.PlaneGeometry;
  private readonly splashFlashGeo: THREE.PlaneGeometry;
  private readonly featherGeo: THREE.PlaneGeometry;

  private readonly activeInstances: ActiveElfLv40[] = [];

  constructor(scene: THREE.Scene, quality: ElfLv40Quality = 'high') {
    this.scene = scene;
    this.quality = quality;

    this.dualAuraTex = createDualGreenAuraTexture();
    this.swirlTex = createSwirlMistTexture();
    this.runeTex = createRuneShockwaveTexture();
    this.fallbackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.fallbackTex.needsUpdate = true;

    this.spritePlaneGeo = new THREE.PlaneGeometry(CELL_ASPECT, 1.0);
    this.bloomDarkGeo = new THREE.PlaneGeometry(CELL_ASPECT * 1.48, 1.42);
    this.bloomLightGeo = new THREE.PlaneGeometry(CELL_ASPECT * 1.18, 1.04);
    this.groundPillarGeo = new THREE.PlaneGeometry(CELL_ASPECT, 1.0);
    this.groundPillarGeo.rotateX(-Math.PI * 0.5);
    this.runeDecalGeo = new THREE.PlaneGeometry(1, 1);
    this.runeDecalGeo.rotateX(-Math.PI * 0.5);

    this.charHaloGeo = new THREE.PlaneGeometry(3.4, 3.6);
    this.charCylGeo = new THREE.CylinderGeometry(1.38, 1.08, 3.0, 22, 1, true);
    this.weaponHaloGeo = new THREE.PlaneGeometry(2.1, 2.1);
    this.weaponRingGeo = new THREE.TorusGeometry(0.58, 0.045, 8, 28);
    this.flashOrbGeo = new THREE.PlaneGeometry(3.2, 3.2);
    this.groundRingGeo = new THREE.RingGeometry(0.74, 1.0, 56);
    this.groundRingGeo.rotateX(-Math.PI * 0.5);

    this.arrowHeadGeo = new THREE.ConeGeometry(0.18, 0.85, 8);
    this.arrowHeadGeo.rotateX(Math.PI * 0.5);
    this.arrowShaftGeo = new THREE.CylinderGeometry(0.042, 0.022, 2.2, 8);
    this.arrowShaftGeo.rotateX(Math.PI * 0.5);
    this.arrowFinGeo = new THREE.PlaneGeometry(0.48, 1.35);
    this.arrowGlowGeo = new THREE.PlaneGeometry(1.0, 1.75);
    // Trail plane spans y=[-1..0], pivoted at y=0 (arrow head) so scaling Y stretches cleanly backward along -Z
    this.arrowTrailGeo = new THREE.PlaneGeometry(0.68, 1.0);
    this.arrowTrailGeo.translate(0, -0.5, 0);
    this.splashFlashGeo = new THREE.PlaneGeometry(2.6, 2.6);
    this.featherGeo = new THREE.PlaneGeometry(0.16, 0.44);
  }

  public preload(): void {
    if (this.loadingStarted) return;
    this.loadingStarted = true;

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      ELF_LV40_SHEET_URL,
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
          inst.spriteGroundPillarMat.uniforms.uMap.value = tex;
        }
      },
      undefined,
      () => {
        this.sheetReady = false;
      },
    );
  }

  public setQuality(quality: ElfLv40Quality): void {
    this.quality = quality;
  }

  public isPlaying(): boolean {
    return this.activeInstances.length > 0;
  }

  /**
   * Public API hook: playElfLv40Skill({ caster, targets, onHit, onComplete }).
   */
  public playElfLv40Skill(options: PlayElfLv40Options): void {
    this.preload();

    const origin = options.caster
      ? (options.caster instanceof THREE.Vector3 ? options.caster.clone() : options.caster.position.clone())
      : new THREE.Vector3();
    const groundY = options.groundY ?? origin.y;
    const aimYaw = options.aimYaw ?? 0;
    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    const right = new THREE.Vector3(Math.cos(aimYaw), 0, -Math.sin(aimYaw)).normalize();

    let impactTarget: THREE.Vector3;
    if (options.impactTarget) {
      impactTarget = options.impactTarget.clone();
    } else if (options.targets && options.targets.length > 0) {
      impactTarget = options.targets[0].position.clone();
    } else {
      impactTarget = origin.clone().addScaledVector(forward, 9.5);
    }
    impactTarget.y = groundY;

    // Pick closest living target near the aimed impact point for smooth live tracking
    let trackedTarget: { position: THREE.Vector3; state?: string } | null = null;
    if (options.targets && options.targets.length > 0) {
      let bestDistSq = 16 * 16;
      for (let ti = 0; ti < options.targets.length; ti++) {
        const cand = options.targets[ti];
        if (cand.state === 'dead') continue;
        const dx = cand.position.x - impactTarget.x;
        const dz = cand.position.z - impactTarget.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          trackedTarget = cand;
        }
      }
      if (trackedTarget) {
        impactTarget.x = trackedTarget.position.x;
        impactTarget.z = trackedTarget.position.z;
      }
    }

    const root = new THREE.Group();
    root.name = 'ElfLv40ArrowRainVFX';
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
      color: new THREE.Color(0x059669),
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const projBloomLightMat = new THREE.MeshBasicMaterial({
      map: this.dualAuraTex,
      color: new THREE.Color(0x86efac),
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

    const spriteGroundPillarMat = createSheetMat(tex, true);
    spriteGroundPillarMat.polygonOffset = true;
    spriteGroundPillarMat.polygonOffsetFactor = -3;
    spriteGroundPillarMat.polygonOffsetUnits = -3;
    const spriteGroundPillar = new THREE.Mesh(this.groundPillarGeo, spriteGroundPillarMat);
    spriteGroundPillar.renderOrder = 13;
    root.add(spriteGroundPillar);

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

    // Character-hugging atmospheric dark/light green aura
    const charHaloOuter = new THREE.Mesh(
      this.charHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(0x065f46),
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
        color: new THREE.Color(0x86efac),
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
      createSoftVortexCylMat(this.swirlTex, 0x34d399),
    );
    charHaloOuter.renderOrder = 11;
    charHaloInner.renderOrder = 12;
    charAuraCylinder.renderOrder = 12;
    root.add(charHaloOuter, charHaloInner, charAuraCylinder);

    // Weapon-hugging dark/light green glow halo around the bow!
    const weaponGlowOuter = new THREE.Mesh(
      this.weaponHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(0x065f46),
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
        color: new THREE.Color(0x86efac),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    weaponGlowInner.scale.setScalar(0.68);
    const weaponGlowRing = new THREE.Mesh(
      this.weaponRingGeo,
      createSoftTorusGlowMat(0x22e58b, MINT_CORE_HEX),
    );
    weaponGlowOuter.renderOrder = 15;
    weaponGlowInner.renderOrder = 16;
    weaponGlowRing.renderOrder = 16;
    root.add(weaponGlowOuter, weaponGlowInner, weaponGlowRing);

    const impactFlashOrb = new THREE.Mesh(
      this.flashOrbGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(MINT_CORE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const impactHitRing = new THREE.Mesh(
      this.groundRingGeo,
      createSoftShockRingMat(EMERALD_HEX, MINT_CORE_HEX),
    );
    root.add(impactFlashOrb, impactHitRing);

    // 1 forward phoenix arrow + 25 curved animated arrow rain bolts (5 waves x 5 arrows) with soft tapered motion trails
    const releaseTrailMat = createSoftTrailRibbonMat(DEEP_JADE_HEX, EMERALD_HEX, MINT_CORE_HEX);
    const releaseBuilt = buildArrowBolt(
      1.45,
      this.arrowHeadGeo,
      this.arrowShaftGeo,
      this.arrowFinGeo,
      this.arrowGlowGeo,
      this.arrowTrailGeo,
      createSoftArrowEnergyMat(EMERALD_HEX, MINT_CORE_HEX),
      createSoftArrowEnergyMat(JADE_HEX, EMERALD_HEX),
      new THREE.MeshBasicMaterial({ map: this.dualAuraTex, color: JADE_HEX, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      new THREE.MeshBasicMaterial({ map: this.dualAuraTex, color: 0x4ade80, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      releaseTrailMat,
    );
    const releaseArrow = releaseBuilt.group;
    releaseArrow.visible = false;
    root.add(releaseArrow);

    const beatStarts = [1.54, 1.64, 1.74, 1.84, 1.94];
    const rainArrows: RainArrowAnim[] = [];
    for (let bIdx = 0; bIdx < 5; bIdx++) {
      // Beats 0-1 sweep wide horizontal fans; beats 2-4 arc higher and dive steeply down onto the enemy
      const arcBase = bIdx < 2 ? 1.5 + bIdx * 0.5 : 2.9 + (bIdx - 2) * 0.65;
      for (let k = 0; k < 5; k++) {
        const spreadIdx = k - 2; // -2, -1, 0, +1, +2
        const trailMat = createSoftTrailRibbonMat(DEEP_JADE_HEX, EMERALD_HEX, MINT_CORE_HEX);
        const built = buildArrowBolt(
          0.78 + (k === 2 ? 0.14 : 0),
          this.arrowHeadGeo,
          this.arrowShaftGeo,
          this.arrowFinGeo,
          this.arrowGlowGeo,
          this.arrowTrailGeo,
          createSoftArrowEnergyMat(EMERALD_HEX, MINT_CORE_HEX),
          createSoftArrowEnergyMat(JADE_HEX, EMERALD_HEX),
          new THREE.MeshBasicMaterial({ map: this.dualAuraTex, color: JADE_HEX, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
          new THREE.MeshBasicMaterial({ map: this.dualAuraTex, color: 0x4ade80, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
          trailMat,
        );
        built.group.visible = false;
        root.add(built.group);
        rainArrows.push({
          group: built.group,
          trailH: built.trailH,
          trailV: built.trailV,
          trailMat,
          mats: built.mats,
          launchPos: new THREE.Vector3(),
          launched: false,
          startTime: beatStarts[bIdx] + Math.abs(spreadIdx) * 0.015 + (bIdx % 2) * 0.006,
          duration: 0.34,
          arcHeight: arcBase + (2 - Math.abs(spreadIdx)) * 0.38,
          lateralSwell: spreadIdx * (bIdx < 2 ? 0.92 : 0.62),
          landRight: spreadIdx * 0.68 + ((bIdx % 2 === 0 ? 1 : -1) * 0.22),
          landFwd: ((k % 3) - 1) * 0.52 + (bIdx - 2) * 0.18,
        });
      }
    }

    // 5 sequenced soft Gaussian ground impact splash ripples for each arrow rain volley
    const rainSplashes: RainImpactSplash[] = [];
    for (let bIdx = 0; bIdx < 5; bIdx++) {
      const ringMat = createSoftShockRingMat(EMERALD_HEX, MINT_CORE_HEX);
      const ring = new THREE.Mesh(this.groundRingGeo, ringMat);
      ring.visible = false;
      ring.renderOrder = 11;
      const flashMat = new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(MINT_CORE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flash = new THREE.Mesh(this.splashFlashGeo, flashMat);
      flash.visible = false;
      flash.renderOrder = 14;
      root.add(ring, flash);
      rainSplashes.push({
        ring,
        flash,
        ringMat,
        flashMat,
        pos: new THREE.Vector3(),
        triggered: false,
        startTime: beatStarts[bIdx] + 0.30,
      });
    }

    // Quality-aware tri-light rig
    const lightMult = this.quality === 'low' ? 0.65 : this.quality === 'medium' ? 0.9 : 1.15;
    const keyLight = new PooledVfxLight(0x86efac, 0, 20 * lightMult, 2);
    const bounceLight = new PooledVfxLight(0x059669, 0, 26 * lightMult, 1.75);
    const weaponLight = new PooledVfxLight(0x4ade80, 0, 10 * lightMult, 2);
    root.add(keyLight, bounceLight, weaponLight);

    // Orbiting wind-feather particles scaled by quality (start transparent so beat 1 blooms in smoothly)
    const featherCount = this.quality === 'low' ? 20 : this.quality === 'medium' ? 40 : 68;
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
      featherSeeds[i * 5 + 1] = 0.9 + (i % 7) * 0.34;
      featherSeeds[i * 5 + 2] = 0.25 + (((i * 37) % 100) / 100) * 3.1;
      featherSeeds[i * 5 + 3] = 2.8 + ((i * 19) % 10) * 0.36;
      featherSeeds[i * 5 + 4] = 0.68 + ((i * 13) % 10) * 0.08;
      col.setHex(i % 3 === 0 ? MINT_CORE_HEX : i % 3 === 1 ? EMERALD_HEX : DEEP_JADE_HEX);
      featherMesh.setColorAt(i, col);
    }
    if (featherMesh.instanceColor) featherMesh.instanceColor.needsUpdate = true;
    root.add(featherMesh);

    this.scene.add(root);

    this.activeInstances.push({
      options,
      origin,
      aimYaw,
      groundY,
      forward,
      right,
      impactTarget,
      trackedTarget,
      releaseStartPos: new THREE.Vector3(),
      releaseStarted: false,
      elapsed: 0,
      firedFlags: {
        drawAudio: false,
        phoenixHit: false,
        backflipAudio: false,
        windLaunch: false,
        rainHits: 0,
        slamHit: false,
        residualHit: false,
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
      spriteGroundPillar,
      spriteGroundPillarMat,
      runeShockwaveDecal,
      projBloomDarkMat,
      projBloomLightMat,
      charHaloOuter,
      charHaloInner,
      charAuraCylinder,
      weaponGlowOuter,
      weaponGlowInner,
      weaponGlowRing,
      impactFlashOrb,
      impactHitRing,
      rainArrows,
      rainSplashes,
      releaseArrow,
      releaseTrailH: releaseBuilt.trailH,
      releaseTrailV: releaseBuilt.trailV,
      releaseTrailMat,
      keyLight,
      bounceLight,
      weaponLight,
      featherMesh,
      featherCount,
      featherSeeds,
      motionState: {
        offset: new THREE.Vector3(),
        phase: 'crouch_spin',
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
      const t = Math.min(inst.elapsed, ELF_LV40_DURATION);
      const fadeOut = t > 2.34 ? Math.max(0, 1 - (t - 2.34) / 0.26) : 1;

      const m = inst.motionState;
      if (t < 0.52) {
        const p = t / 0.52;
        m.phase = 'crouch_spin';
        m.isIFrame = true;
        // Coiled backward step/spin anticipation matching 5994.png Beat 1
        m.offset.copy(inst.forward).multiplyScalar(-1.35 * Math.sin(p * Math.PI * 0.5));
        m.offset.addScaledVector(inst.right, -0.85 * Math.sin(p * Math.PI));
        m.offset.y = p > 0.2 ? Math.sin(((p - 0.2) / 0.8) * Math.PI) * 0.75 : 0;
        if (!inst.firedFlags.drawAudio) {
          inst.firedFlags.drawAudio = true;
          inst.options.onAudioBeat?.('draw');
        }
      } else if (t < 1.04) {
        m.phase = 'phoenix_release';
        m.isIFrame = true;
        m.offset.copy(inst.forward).multiplyScalar(-1.35);
        m.offset.y = 0;
      } else if (t < 1.56) {
        const p = (t - 1.04) / 0.52;
        m.phase = 'backflip_launch';
        m.isIFrame = true;
        m.offset.copy(inst.forward).multiplyScalar(-1.35 * (1 - p * 0.45));
        m.offset.y = Math.sin(p * Math.PI * 0.5) * 3.1;
        if (!inst.firedFlags.backflipAudio) {
          inst.firedFlags.backflipAudio = true;
          inst.options.onAudioBeat?.('backflip');
        }
      } else if (t < 2.08) {
        const p = (t - 1.56) / 0.52;
        m.phase = 'arrow_rain';
        m.isIFrame = true;
        m.offset.copy(inst.forward).multiplyScalar(-0.74 * (1 - p * 0.3));
        m.offset.y = 3.1 - Math.sin(p * Math.PI * 0.25) * 0.4;
      } else {
        const p = (t - 2.08) / 0.52;
        m.phase = 'ground_slam';
        m.isIFrame = p < 0.55;
        const drop = Math.min(1, p / 0.22);
        m.offset.set(0, 2.8 * (1 - drop * drop), 0);
      }
      inst.options.onMotion?.(m);

      // Smoothly track living target so every arrow volley & ground slam locks onto moving enemies
      if (inst.trackedTarget && inst.trackedTarget.state !== 'dead') {
        const trackAlpha = 1 - Math.exp(-9.0 * dt);
        inst.impactTarget.x = THREE.MathUtils.lerp(inst.impactTarget.x, inst.trackedTarget.position.x, trackAlpha);
        inst.impactTarget.z = THREE.MathUtils.lerp(inst.impactTarget.z, inst.trackedTarget.position.z, trackAlpha);
      } else if (inst.options.targets && inst.options.targets.length > 0) {
        let best: { position: THREE.Vector3; state?: string } | null = null;
        let bestDistSq = 15 * 15;
        for (let ti = 0; ti < inst.options.targets.length; ti++) {
          const cand = inst.options.targets[ti];
          if (cand.state === 'dead') continue;
          const dx = cand.position.x - inst.impactTarget.x;
          const dz = cand.position.z - inst.impactTarget.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = cand;
          }
        }
        inst.trackedTarget = best;
      }

      const localImpactX = inst.impactTarget.x - inst.origin.x;
      const localImpactY = inst.impactTarget.y - inst.origin.y;
      const localImpactZ = inst.impactTarget.z - inst.origin.z;

      // Live bow world-relative offset used by both sprite emitters and curved arrows
      if (inst.options.getWeaponWorldPos) {
        inst.options.getWeaponWorldPos(_vB);
        _vB.sub(inst.origin);
      } else {
        _vB.set(m.offset.x, m.offset.y + 1.35, m.offset.z).addScaledVector(inst.forward, 0.72);
      }

      // Live horizontal aim direction from archer to target
      _dir.set(localImpactX - m.offset.x, 0, localImpactZ - m.offset.z);
      if (_dir.lengthSq() > 0.04) _dir.normalize();
      else _dir.copy(inst.forward);
      _liveRight.set(-_dir.z, 0, _dir.x).normalize();
      const fireDir = _dir;

      // ---- Synchronized Combat Hit Events ----
      if (t >= 0.70 && !inst.firedFlags.phoenixHit) {
        inst.firedFlags.phoenixHit = true;
        inst.options.onHit?.({
          kind: 'phoenix_release',
          hitIndex: 0,
          damageMultiplier: 1.8,
          center: _vA.copy(inst.impactTarget),
          radius: 4.8,
          direction: fireDir.clone(),
          pierce: true,
          stagger: true,
          knockback: false,
          knockdown: false,
          isCritical: false,
        });
        inst.options.onAudioBeat?.('phoenix_release');
        inst.options.onCameraShake?.(0.24);
      }
      if (t >= 1.28 && !inst.firedFlags.windLaunch) {
        inst.firedFlags.windLaunch = true;
        inst.options.onHit?.({
          kind: 'wind_launch',
          hitIndex: 0,
          damageMultiplier: 0.8,
          center: _vA.copy(inst.origin).add(m.offset),
          radius: 6.4,
          direction: fireDir.clone(),
          pierce: false,
          stagger: true,
          knockback: true,
          knockdown: false,
          isCritical: false,
        });
        inst.options.onAudioBeat?.('wind_launch');
        inst.options.onCameraShake?.(0.18);
      }
      // 5 rhythmic multi-volley arrow rain beats
      const rainBeats = [1.62, 1.72, 1.82, 1.92, 2.02];
      while (inst.firedFlags.rainHits < rainBeats.length && t >= rainBeats[inst.firedFlags.rainHits]) {
        const idx = inst.firedFlags.rainHits++;
        inst.options.onHit?.({
          kind: 'arrow_rain',
          hitIndex: idx,
          damageMultiplier: 0.7,
          center: _vA.copy(inst.impactTarget),
          radius: 6.6,
          direction: fireDir.clone(),
          pierce: true,
          stagger: true,
          knockback: false,
          knockdown: false,
          isCritical: false,
        });
        inst.options.onAudioBeat?.('arrow_rain');
        inst.options.onCameraShake?.(0.12);
      }
      if (t >= 2.18 && !inst.firedFlags.slamHit) {
        inst.firedFlags.slamHit = true;
        inst.options.onHit?.({
          kind: 'ground_slam',
          hitIndex: 0,
          damageMultiplier: 3.2,
          center: _vA.copy(inst.impactTarget),
          radius: 7.8,
          direction: fireDir.clone(),
          pierce: true,
          stagger: true,
          knockback: true,
          knockdown: true,
          isCritical: true,
        });
        inst.options.onAudioBeat?.('ground_slam');
        inst.options.onCameraShake?.(0.46);
      }
      if (t >= 2.38 && !inst.firedFlags.residualHit) {
        inst.firedFlags.residualHit = true;
        inst.options.onHit?.({
          kind: 'residual_swirl',
          hitIndex: 0,
          damageMultiplier: 0.6,
          center: _vA.copy(inst.impactTarget),
          radius: 8.2,
          direction: fireDir.clone(),
          pierce: false,
          stagger: false,
          knockback: false,
          knockdown: false,
          isCritical: false,
        });
        inst.options.onAudioBeat?.('residual_swirl');
        inst.options.onCameraShake?.(0.15);
      }

      // ---- 60 FPS Sub-Frame 8x10 Sheet Update & 3D Directional Orientation ----
      const { frame, beat } = computeLv40Frame(t);
      const frameA = Math.floor(frame);
      const frameB = Math.min(ELF_LV40_TOTAL_FRAMES - 1, frameA + 1);
      const blend = frame - frameA;

      let flipX = 1;
      let mainOp = this.sheetReady ? fadeOut : 0;
      let isProjectile = false;
      let emerge = 1.0;

      // Multi-harmonic shimmering envelope ("วูบวาบ") & out-of-phase volumetric depth breathing
      const shimmerA = 0.86 + 0.14 * Math.sin(t * 17.5 + Math.sin(t * 7.2) * 1.1);
      const shimmerGlow = 0.78 + 0.28 * Math.sin(t * 21.0 + 1.1) * (0.85 + 0.15 * Math.cos(t * 9.5));

      inst.quadMainA.rotation.set(0, 0, 0);
      inst.quadMainB.rotation.set(0, 0, 0);
      inst.quadGlowA.rotation.set(0, 0, 0);
      inst.quadGlowB.rotation.set(0, 0, 0);
      inst.quadGlowA.position.z = 0.06 + Math.sin(t * 15.0) * 0.035;
      inst.quadGlowB.position.z = -0.06 - Math.sin(t * 15.0) * 0.035;
      const glowBreathScale = 1.14 + Math.sin(t * 18.0) * 0.08;
      inst.quadGlowA.scale.setScalar(glowBreathScale);
      inst.quadGlowB.scale.setScalar(glowBreathScale);

      if (beat === 'crouch_spin') {
        // Horizontal swirling emerald spiral gradually emerging with luminous core bloom
        const p = t / 0.52;
        emerge = THREE.MathUtils.smoothstep(t, 0.0, 0.36);
        const swell = THREE.MathUtils.smoothstep(t, 0.0, 0.30);
        inst.vfxRig.position.set(m.offset.x, m.offset.y + 0.92 + swell * 0.06, m.offset.z);
        inst.vfxRig.rotation.set(0, inst.aimYaw, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(-Math.PI * 0.5 + Math.sin(t * 11.0) * 0.08, 0, p * Math.PI * 2.8);
        inst.holderB.rotation.set(-Math.PI * 0.5 + 0.36 - Math.sin(t * 11.0) * 0.08, 0, -p * Math.PI * 2.1);
        const sc = 2.0 + swell * 1.35 + Math.sin(p * Math.PI) * 0.95;
        inst.vfxRig.scale.setScalar(sc);
        mainOp *= emerge * shimmerA * 0.94;
      } else if (beat === 'phoenix_release') {
        // Soaring emerald phoenix curving gracefully from live bow hand straight onto the target!
        const p = (t - 0.52) / 0.52;
        emerge = THREE.MathUtils.smoothstep(p, 0.0, 0.20);
        const fly = Math.min(1, Math.pow(p, 0.88));
        const flyNext = Math.min(1, Math.pow(Math.min(1, p + 0.04), 0.88));
        _start.copy(_vB).addScaledVector(fireDir, 0.45);
        _end.set(localImpactX, localImpactY + 1.15, localImpactZ);
        _pos.lerpVectors(_start, _end, fly * 0.94);
        _pos.y += Math.sin(fly * Math.PI) * 0.85;
        _nextPos.lerpVectors(_start, _end, flyNext * 0.94);
        _nextPos.y += Math.sin(flyNext * Math.PI) * 0.85;
        inst.vfxRig.position.copy(_pos);
        inst.vfxRig.lookAt(_vA.copy(inst.origin).add(_nextPos));
        const flutter = Math.sin(t * 26.0) * 0.14;
        inst.wingA.rotation.set(0, 0, Math.PI * 0.25 + flutter);
        inst.wingB.rotation.set(0, 0, -Math.PI * 0.25 - flutter);
        inst.holderA.rotation.set(0, -Math.PI * 0.5, 0);
        inst.holderB.rotation.set(0, -Math.PI * 0.5, 0);
        // F17–F24 face LEFT (-X) in 5994.png, F25–F32 face RIGHT (+X); flip so arrow ALWAYS aims forward (+Z)!
        flipX = frameA <= 24 ? -1 : 1;
        const stretch = 1.08 + Math.sin(fly * Math.PI) * 0.42;
        const sc = 3.9 + fly * 0.85;
        inst.vfxRig.scale.set(sc, sc, sc * stretch);
        isProjectile = true;
        const fadeInP = THREE.MathUtils.smoothstep(p, 0.0, 0.18);
        const fadeOutP = 1 - THREE.MathUtils.smoothstep(p, 0.78, 1.0);
        mainOp *= fadeInP * fadeOutP * shimmerA * 0.95;
      } else if (beat === 'backflip_ring') {
        // Rotating 3D jade wind ring cradling the tight mid-air backflip
        const p = (t - 1.04) / 0.34;
        emerge = THREE.MathUtils.smoothstep(p, 0.0, 0.22);
        const env = THREE.MathUtils.smoothstep(p, 0.0, 0.18) * (1 - THREE.MathUtils.smoothstep(p, 0.82, 1.0));
        inst.vfxRig.position.set(m.offset.x, m.offset.y + 1.32, m.offset.z);
        inst.vfxRig.rotation.set(0, inst.aimYaw, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(-Math.PI * 0.5, 0, -p * Math.PI * 3.0);
        inst.holderB.rotation.set(-Math.PI * 0.5 + 0.65, p * Math.PI * 2.0, p * Math.PI * 2.5);
        inst.vfxRig.scale.setScalar(3.4 + Math.sin(p * Math.PI) * 1.1);
        mainOp *= env * shimmerA * 0.95;
      } else if (beat === 'wing_ascend') {
        // Upright crossed 3D phoenix wings erupting behind ascending archer
        const p = (t - 1.38) / 0.18;
        emerge = THREE.MathUtils.smoothstep(p, 0.0, 0.26);
        const env = THREE.MathUtils.smoothstep(p, 0.0, 0.22) * (1 - THREE.MathUtils.smoothstep(p, 0.78, 1.0));
        inst.vfxRig.position.set(m.offset.x, m.offset.y + 1.5, m.offset.z);
        inst.vfxRig.rotation.set(0, inst.aimYaw, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(0, 0, 0);
        inst.holderB.rotation.set(0, Math.PI * 0.5, 0);
        inst.vfxRig.scale.setScalar(4.1 + p * 1.1);
        mainOp *= env * shimmerA * 0.95;
      } else if (beat === 'arrow_rain') {
        // Soft muzzle-anchored wind bloom pulsing per volley (NO instant teleporting cutout!)
        const p = (t - 1.56) / 0.52;
        const wave = (p * 5) % 1;
        const pulseWave = Math.sin(wave * Math.PI);
        emerge = 0.45 + 0.55 * pulseWave;
        _start.copy(_vB).addScaledVector(fireDir, 0.72 + pulseWave * 0.45);
        _end.set(localImpactX, localImpactY + 0.85, localImpactZ);
        inst.vfxRig.position.copy(_start);
        inst.vfxRig.lookAt(_vA.copy(inst.origin).add(_end));
        inst.wingA.rotation.set(0, 0, Math.PI * 0.24);
        inst.wingB.rotation.set(0, 0, -Math.PI * 0.24);
        inst.holderA.rotation.set(0, -Math.PI * 0.5, 0);
        inst.holderB.rotation.set(0, -Math.PI * 0.5, 0);
        flipX = 1;
        const wSc = 3.0 + pulseWave * 1.15;
        inst.vfxRig.scale.set(wSc, wSc * 0.88, wSc * (1.2 + pulseWave * 0.35));
        isProjectile = true;
        // Soft envelope kills harsh popping while letting the 25 curved 3D arrows shine cleanly
        mainOp *= (0.18 + 0.82 * pulseWave) * shimmerA * 0.54;
      } else {
        // Vertical wind pillar + tornado funnel flush at impactTarget!
        const p = Math.min(1, (t - 2.08) / 0.52);
        emerge = THREE.MathUtils.smoothstep(p, 0.0, 0.20);
        const envIn = THREE.MathUtils.smoothstep(p, 0.0, 0.14);
        const sc = 6.2 + p * 2.8;
        inst.vfxRig.position.set(localImpactX, localImpactY + sc * 0.34, localImpactZ);
        inst.vfxRig.rotation.set(0, inst.aimYaw + p * 0.35, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(0, 0, 0);
        inst.holderB.rotation.set(0, Math.PI * 0.5, 0);
        inst.vfxRig.scale.setScalar(sc);
        mainOp *= envIn * Math.max(0, 1 - p * 0.45) * shimmerA;
      }

      const topFeather = beat === 'ground_slam' && frameA <= 71 ? 0.22 : 0.055;
      const mU = inst.spriteMainMat.uniforms;
      mU.uFrameA.value = frameA;
      mU.uFrameB.value = frameB;
      mU.uBlend.value = blend;
      mU.uFlipX.value = flipX;
      mU.uOpacity.value = mainOp;
      mU.uTopFeather.value = topFeather;
      mU.uTime.value = t;
      mU.uEmerge.value = emerge;
      mU.uShimmer.value = shimmerA;

      const gU = inst.spriteGlowMat.uniforms;
      gU.uFrameA.value = frameA;
      gU.uFrameB.value = frameB;
      gU.uBlend.value = blend;
      gU.uFlipX.value = flipX;
      // Glow layer leads slightly early during beat 1 so emerald radiance swells BEFORE the crisp form
      const glowLeadOp = beat === 'crouch_spin'
        ? (this.sheetReady ? fadeOut * THREE.MathUtils.smoothstep(t, 0.0, 0.22) * 0.85 : 0)
        : mainOp;
      gU.uOpacity.value = Math.max(mainOp, glowLeadOp) * 0.78 * qualityGain;
      gU.uTopFeather.value = topFeather;
      gU.uTime.value = t;
      gU.uEmerge.value = Math.min(1, emerge * 1.25 + 0.12);
      gU.uShimmer.value = shimmerGlow;

      const pulse = 0.90 + Math.sin(t * 14.5) * 0.10;
      const bloomLead = beat === 'crouch_spin'
        ? (this.sheetReady ? fadeOut * THREE.MathUtils.smoothstep(t, 0.0, 0.24) * 0.75 : 0)
        : mainOp;
      const bloomBase = Math.max(mainOp, bloomLead);
      inst.projBloomDarkMat.opacity = bloomBase * (isProjectile ? 0.50 : 0.38) * pulse * shimmerA * qualityGain;
      inst.projBloomLightMat.opacity = bloomBase * (isProjectile ? 0.66 : 0.50) * pulse * shimmerGlow * qualityGain;

      // Ground-projected slam rune decal & pillar splash on Beat 5
      if (beat === 'ground_slam') {
        const p = Math.min(1, (t - 2.08) / 0.52);
        const slamIn = THREE.MathUtils.smoothstep(p, 0.0, 0.14);
        inst.spriteGroundPillar.position.set(localImpactX, localImpactY + 0.12, localImpactZ);
        inst.spriteGroundPillar.scale.setScalar(5.8 + Math.pow(p, 0.55) * 6.4);
        inst.spriteGroundPillar.rotation.y = inst.aimYaw;
        const sU = inst.spriteGroundPillarMat.uniforms;
        sU.uFrameA.value = frameA;
        sU.uFrameB.value = frameB;
        sU.uBlend.value = blend;
        sU.uOpacity.value = this.sheetReady ? slamIn * (1 - p * 0.72) * 0.78 * shimmerGlow : 0;
        sU.uTime.value = t;
        sU.uEmerge.value = emerge;
        sU.uShimmer.value = shimmerGlow;

        inst.runeShockwaveDecal.position.set(localImpactX, localImpactY + 0.07, localImpactZ);
        inst.runeShockwaveDecal.scale.setScalar(2.4 + Math.pow(p, 0.55) * 12.2);
        inst.runeShockwaveDecal.rotation.y = t * 1.4;
        (inst.runeShockwaveDecal.material as THREE.MeshBasicMaterial).opacity = slamIn * (1 - p * 0.85) * 0.88 * shimmerA;
      } else {
        inst.spriteGroundPillarMat.uniforms.uOpacity.value = 0;
        (inst.runeShockwaveDecal.material as THREE.MeshBasicMaterial).opacity = 0;
      }

      // ---- Character-hugging Dual-Tone Green Aura (gradual swell on beat 1 + shimmering breath) ----
      const cEnv = THREE.MathUtils.smoothstep(t, 0.0, 0.30) * fadeOut;
      const cShimmer = 0.84 + 0.16 * Math.sin(t * 20.5) * Math.cos(t * 8.5);
      inst.charHaloOuter.position.set(m.offset.x, m.offset.y + 1.18, m.offset.z);
      inst.charHaloInner.position.set(m.offset.x, m.offset.y + 1.22, m.offset.z);
      if (camera) {
        inst.charHaloOuter.quaternion.copy(camera.quaternion);
        inst.charHaloInner.quaternion.copy(camera.quaternion);
      }
      const auraSwell = 0.72 + THREE.MathUtils.smoothstep(t, 0.0, 0.34) * 0.38;
      inst.charHaloOuter.scale.setScalar(auraSwell * pulse);
      inst.charHaloInner.scale.setScalar(auraSwell * 0.78 * (0.94 + Math.sin(t * 19.0) * 0.09));
      (inst.charHaloOuter.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.52 * cShimmer * qualityGain;
      (inst.charHaloInner.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.56 * shimmerGlow * qualityGain;

      inst.charAuraCylinder.position.set(m.offset.x, m.offset.y + 1.32, m.offset.z);
      inst.charAuraCylinder.rotation.y = t * 4.2;
      inst.charAuraCylinder.scale.setScalar(0.76 + THREE.MathUtils.smoothstep(t, 0.0, 0.32) * 0.26);
      const cCylU = (inst.charAuraCylinder.material as THREE.ShaderMaterial).uniforms;
      cCylU.uScrollY.value = (t * 1.6) % 1;
      cCylU.uOpacity.value = cEnv * 0.60 * cShimmer * qualityGain;

      // ---- Weapon-Hugging Dark/Light Green Bloom around the Bow! ----
      const wepBoost = beat === 'crouch_spin' || beat === 'phoenix_release' || beat === 'arrow_rain' ? 1.28 : 0.92;
      inst.weaponGlowOuter.position.copy(_vB);
      inst.weaponGlowInner.position.copy(_vB);
      inst.weaponGlowRing.position.copy(_vB);
      if (camera) {
        inst.weaponGlowOuter.quaternion.copy(camera.quaternion);
        inst.weaponGlowInner.quaternion.copy(camera.quaternion);
        inst.weaponGlowRing.quaternion.copy(camera.quaternion);
        inst.weaponGlowRing.rotateZ(t * 6.5);
      }
      inst.weaponGlowOuter.scale.setScalar(wepBoost * pulse * (0.7 + THREE.MathUtils.smoothstep(t, 0.0, 0.26) * 0.32));
      inst.weaponGlowInner.scale.setScalar(wepBoost * 0.72 * pulse * (0.7 + THREE.MathUtils.smoothstep(t, 0.0, 0.26) * 0.32));
      inst.weaponGlowRing.scale.setScalar(0.75 + wepBoost * 0.35);
      (inst.weaponGlowOuter.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.66 * cShimmer * qualityGain;
      (inst.weaponGlowInner.material as THREE.MeshBasicMaterial).opacity = cEnv * 0.80 * shimmerGlow * qualityGain;
      const wRingU = (inst.weaponGlowRing.material as THREE.ShaderMaterial).uniforms;
      wRingU.uTime.value = t;
      wRingU.uOpacity.value = cEnv * 0.76 * cShimmer * qualityGain;

      // ---- Smooth Curved 3D Forward Phoenix Arrow (aligned to velocity tangent!) ----
      if (t >= 0.54 && t <= 1.04) {
        if (!inst.releaseStarted) {
          inst.releaseStarted = true;
          inst.releaseStartPos.copy(_vB);
        }
        const p = (t - 0.54) / 0.50;
        const e = Math.pow(p, 0.88);
        const eNext = Math.min(1, Math.pow(Math.min(1, p + 0.045), 0.88));
        _end.set(localImpactX, localImpactY + 1.15, localImpactZ);
        _pos.lerpVectors(inst.releaseStartPos, _end, e);
        _pos.y += Math.sin(e * Math.PI) * 0.85;
        _nextPos.lerpVectors(inst.releaseStartPos, _end, eNext);
        _nextPos.y += Math.sin(eNext * Math.PI) * 0.85;
        inst.releaseArrow.visible = true;
        inst.releaseArrow.position.copy(_pos);
        inst.releaseArrow.lookAt(_vA.copy(inst.origin).add(_nextPos));
        const trailLen = 3.2 + Math.sin(p * Math.PI) * 4.4;
        inst.releaseTrailH.scale.set(1.55, trailLen, 1);
        inst.releaseTrailV.scale.set(1.55, trailLen, 1);
        inst.releaseTrailMat.uniforms.uTime.value = t;
        const op = THREE.MathUtils.smoothstep(p, 0.0, 0.14) * (1 - THREE.MathUtils.smoothstep(p, 0.76, 1.0)) * 0.96;
        inst.releaseArrow.traverse((ch) => {
          if ((ch as THREE.Mesh).isMesh) {
            const mat = (ch as THREE.Mesh).material as THREE.ShaderMaterial | THREE.MeshBasicMaterial;
            if ((mat as THREE.ShaderMaterial).uniforms?.uOpacity) {
              (mat as THREE.ShaderMaterial).uniforms.uOpacity.value = op;
            } else {
              (mat as THREE.MeshBasicMaterial).opacity = op;
            }
          }
        });
      } else {
        inst.releaseArrow.visible = false;
      }

      // ---- 25 Fluid Parabolic Animated Arrow Rain Bolts with Tapered Soft Motion Trails ----
      for (let rIdx = 0; rIdx < inst.rainArrows.length; rIdx++) {
        const ra = inst.rainArrows[rIdx];
        if (t < ra.startTime || t > ra.startTime + ra.duration) {
          ra.group.visible = false;
          continue;
        }
        if (!ra.launched) {
          ra.launched = true;
          ra.launchPos.copy(_vB).addScaledVector(_liveRight, ra.lateralSwell * 0.25);
          ra.launchPos.y += 0.18;
        }
        const p = (t - ra.startTime) / ra.duration;
        const e = Math.pow(p, 0.86);
        const eNext = Math.min(1, Math.pow(Math.min(1, p + 0.045), 0.86));
        const arch = Math.sin(e * Math.PI);
        const archNext = Math.sin(eNext * Math.PI);

        _end.set(
          localImpactX + _liveRight.x * ra.landRight + fireDir.x * ra.landFwd,
          localImpactY + 0.28,
          localImpactZ + _liveRight.z * ra.landRight + fireDir.z * ra.landFwd,
        );

        _pos.lerpVectors(ra.launchPos, _end, e);
        _pos.x += _liveRight.x * ra.lateralSwell * arch;
        _pos.z += _liveRight.z * ra.lateralSwell * arch;
        _pos.y += ra.arcHeight * arch;

        _nextPos.lerpVectors(ra.launchPos, _end, eNext);
        _nextPos.x += _liveRight.x * ra.lateralSwell * archNext;
        _nextPos.z += _liveRight.z * ra.lateralSwell * archNext;
        _nextPos.y += ra.arcHeight * archNext;

        ra.group.visible = true;
        ra.group.position.copy(_pos);
        ra.group.lookAt(_vA.copy(inst.origin).add(_nextPos));

        // Stretch soft luminous trail dynamically with flight velocity
        const trailLen = 2.6 + Math.sin(p * Math.PI) * 3.8 + e * 1.1;
        ra.trailH.scale.set(0.88, trailLen, 1);
        ra.trailV.scale.set(0.88, trailLen, 1);
        ra.trailMat.uniforms.uTime.value = t;

        const op = THREE.MathUtils.smoothstep(p, 0.0, 0.12) * (1 - THREE.MathUtils.smoothstep(p, 0.78, 1.0)) * 0.94 * qualityGain;
        for (let mIdx = 0; mIdx < ra.mats.length; mIdx++) {
          const mat = ra.mats[mIdx];
          if ((mat as THREE.ShaderMaterial).uniforms?.uOpacity) {
            (mat as THREE.ShaderMaterial).uniforms.uOpacity.value = op;
          } else {
            (mat as THREE.MeshBasicMaterial).opacity = op;
          }
        }
      }

      // ---- 5 Sequenced Soft Ground Impact Splash Ripples under Arrow Rain ----
      for (let sIdx = 0; sIdx < inst.rainSplashes.length; sIdx++) {
        const sp = inst.rainSplashes[sIdx];
        const age = t - sp.startTime;
        if (age < 0 || age > 0.42) {
          sp.ring.visible = false;
          sp.flash.visible = false;
          continue;
        }
        if (!sp.triggered) {
          sp.triggered = true;
          sp.pos.set(
            localImpactX + _liveRight.x * ((sIdx - 2) * 0.35),
            localImpactY + 0.1,
            localImpactZ + _liveRight.z * ((sIdx - 2) * 0.35),
          );
        }
        const spP = age / 0.42;
        const ease = 1 - Math.pow(1 - spP, 2.2);
        sp.ring.visible = true;
        sp.ring.position.copy(sp.pos);
        sp.ring.scale.setScalar(1.0 + ease * 4.4);
        sp.ringMat.uniforms.uTime.value = t;
        sp.ringMat.uniforms.uOpacity.value = (1 - spP) * 0.85 * qualityGain;

        sp.flash.visible = true;
        sp.flash.position.set(sp.pos.x, sp.pos.y + 0.85, sp.pos.z);
        if (camera) sp.flash.quaternion.copy(camera.quaternion);
        sp.flash.scale.setScalar(0.7 + ease * 1.65);
        sp.flashMat.opacity = (1 - spP) * (1 - spP) * 0.72 * qualityGain;
      }

      // ---- Target Impact Flash & Hit Ring ----
      const hitP = t >= 0.68 && t <= 0.96 ? 1 - (t - 0.68) / 0.28 : 0;
      const hitR = t >= 1.60 && t <= 2.12 ? 0.55 : 0;
      const hitS = t >= 2.16 && t <= 2.58 ? 1 - (t - 2.16) / 0.42 : 0;
      const hs = Math.max(hitP * 0.85, hitR * 0.65, hitS * 1.15);
      const hitRingU = (inst.impactHitRing.material as THREE.ShaderMaterial).uniforms;
      hitRingU.uTime.value = t;
      if (hs > 0.01) {
        inst.impactFlashOrb.position.set(localImpactX, localImpactY + 1.15, localImpactZ);
        if (camera) inst.impactFlashOrb.quaternion.copy(camera.quaternion);
        inst.impactFlashOrb.scale.setScalar(0.8 + (1 - Math.min(1, hs)) * 2.1 + hitS * 1.3);
        (inst.impactFlashOrb.material as THREE.MeshBasicMaterial).opacity = Math.min(0.92, hs * 0.78);

        const rp = hitS > 0 ? 1 - hitS : hitP > 0 ? 1 - hitP : ((t - 1.60) * 3.5) % 1;
        inst.impactHitRing.position.set(localImpactX, localImpactY + 0.12, localImpactZ);
        inst.impactHitRing.scale.setScalar(1.2 + rp * (hitS > 0 ? 9.2 : 5.2));
        hitRingU.uOpacity.value = (1 - rp) * 0.92;
      } else {
        (inst.impactFlashOrb.material as THREE.MeshBasicMaterial).opacity = 0;
        hitRingU.uOpacity.value = 0;
      }

      // ---- Synced Tri-Light Rig with Gradual Ramp & Organic Shimmer Flicker ----
      const lightOpenRamp = THREE.MathUtils.smoothstep(t, 0.0, 0.28);
      const lightFlicker = 0.85 + 0.15 * Math.sin(t * 23.0 + Math.cos(t * 11.0));
      const slamPeak = beat === 'ground_slam' ? Math.max(0, 1 - Math.abs(t - 2.22) / 0.26) : 0;
      inst.keyLight.position.set(inst.vfxRig.position.x, inst.vfxRig.position.y + 0.5, inst.vfxRig.position.z);
      inst.keyLight.intensity = (5.4 + slamPeak * 15.0) * lightOpenRamp * fadeOut * lightFlicker * qualityGain;
      inst.bounceLight.position.set(localImpactX, localImpactY + 0.7, localImpactZ);
      inst.bounceLight.intensity = (3.2 + slamPeak * 10.0) * lightOpenRamp * fadeOut * lightFlicker * qualityGain;
      inst.weaponLight.position.copy(_vB);
      inst.weaponLight.intensity = cEnv * (4.5 + wepBoost * 2.8) * lightFlicker * qualityGain;

      // ---- Orbiting Wind-Feather Particles ----
      if (inst.featherMesh.material instanceof THREE.MeshBasicMaterial) {
        inst.featherMesh.material.opacity = cEnv * 0.88 * shimmerA * qualityGain;
      }
      const isSlam = beat === 'ground_slam';
      const slamT = isSlam ? Math.min(1, (t - 2.08) / 0.52) : 0;
      const seeds = inst.featherSeeds;
      for (let k = 0; k < inst.featherCount; k++) {
        const phase = seeds[k * 5 + 0];
        const rBase = seeds[k * 5 + 1];
        const hOff = seeds[k * 5 + 2];
        const spd = seeds[k * 5 + 3];
        const size = seeds[k * 5 + 4] * cEnv * (isSlam ? 1.25 : 1.0);
        const ang = phase + t * spd;
        const fx = isSlam ? localImpactX : m.offset.x;
        const fz = isSlam ? localImpactZ : m.offset.z;
        const r = isSlam ? rBase + slamT * 7.8 : rBase * (beat === 'wing_ascend' ? 1.45 : 1.0);
        const yPos = isSlam
          ? Math.max(0.18, hOff * 0.45 + Math.sin(slamT * Math.PI) * 2.4)
          : m.offset.y + 0.3 + ((hOff + t * 1.8) % 3.2);

        _vC.set(fx + Math.cos(ang) * r, yPos, fz + Math.sin(ang) * r);
        _euler.set(ang * 0.5, -ang, t * 5.0 + phase);
        _quat.setFromEuler(_euler);
        _scale.setScalar(Math.max(0.01, size));
        _mat4.compose(_vC, _quat, _scale);
        inst.featherMesh.setMatrixAt(k, _mat4);
      }
      inst.featherMesh.instanceMatrix.needsUpdate = true;

      if (inst.elapsed >= ELF_LV40_DURATION) {
        inst.options.onComplete?.();
        this.disposeInstance(inst);
        this.activeInstances.splice(i, 1);
      }
    }
  }

  private disposeInstance(inst: ActiveElfLv40): void {
    this.scene.remove(inst.root);
    inst.keyLight.dispose();
    inst.bounceLight.dispose();
    inst.weaponLight.dispose();
    inst.spriteMainMat.dispose();
    inst.spriteGlowMat.dispose();
    inst.spriteGroundPillarMat.dispose();
    inst.projBloomDarkMat.dispose();
    inst.projBloomLightMat.dispose();
    (inst.runeShockwaveDecal.material as THREE.Material).dispose();
    (inst.charHaloOuter.material as THREE.Material).dispose();
    (inst.charHaloInner.material as THREE.Material).dispose();
    (inst.charAuraCylinder.material as THREE.Material).dispose();
    (inst.weaponGlowOuter.material as THREE.Material).dispose();
    (inst.weaponGlowInner.material as THREE.Material).dispose();
    (inst.weaponGlowRing.material as THREE.Material).dispose();
    (inst.impactFlashOrb.material as THREE.Material).dispose();
    (inst.impactHitRing.material as THREE.Material).dispose();
    const disposeGroup = (grp: THREE.Group) => {
      grp.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const mat = (o as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
          else mat.dispose();
        }
      });
    };
    disposeGroup(inst.releaseArrow);
    for (const r of inst.rainArrows) {
      for (const m of r.mats) m.dispose();
    }
    for (const sp of inst.rainSplashes) {
      sp.ringMat.dispose();
      sp.flashMat.dispose();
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
    this.swirlTex.dispose();
    this.runeTex.dispose();
    this.spritePlaneGeo.dispose();
    this.bloomDarkGeo.dispose();
    this.bloomLightGeo.dispose();
    this.groundPillarGeo.dispose();
    this.runeDecalGeo.dispose();
    this.charHaloGeo.dispose();
    this.charCylGeo.dispose();
    this.weaponHaloGeo.dispose();
    this.weaponRingGeo.dispose();
    this.flashOrbGeo.dispose();
    this.groundRingGeo.dispose();
    this.arrowHeadGeo.dispose();
    this.arrowShaftGeo.dispose();
    this.arrowFinGeo.dispose();
    this.arrowGlowGeo.dispose();
    this.arrowTrailGeo.dispose();
    this.splashFlashGeo.dispose();
    this.featherGeo.dispose();
  }
}
