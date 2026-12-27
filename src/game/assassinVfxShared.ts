import * as THREE from 'three';
import { isMobileDevice, isSaveDataMode, scheduleIdleTasks } from './settings';
import {
  type MageVfxQuality,
  createDynamicRibbonGeo,
  createSoftGlowVolumeMat,
  createSoftMistCylMat,
  createSoftMistCylinderTex,
  createSoftRibbonMat,
  createSoftShockwaveMat,
  createVolumetricBoltGeo,
  createVolumetricBoltMat,
  dampAngle,
  easeInOutSine,
  easeOutCubic,
  populateVolumetricBoltGeo,
  resolveVecOrPos,
  smoothstep01,
  updateDynamicCurveRibbon,
} from './mageVfxShared';
import {
  type KnightDebrisSystem,
  createCrescentEnergyShaderMat,
  createKnightCraterDecalTexture,
  createKnightDebrisSystem,
  createKnightSoftGlowPoolMat,
  createKnightSpriteQuadGeo,
  createSwordWaveCrescentGeo,
  disposeKnightDebrisSystem,
  faceCameraFull,
  faceCameraYawOnly,
  findNearestTargetInRadius,
  readHandLocalSafe,
  triggerKnightDebrisBurst,
  updateKnightDebrisSystem,
} from './knightVfxShared';

export type AssassinVfxQuality = MageVfxQuality;

// Verbatim Blogger CDN URLs (verified HTTP 200 image/png)
export const ASSASSIN_LV35_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhYoZcXim4PbhYiOZuHoUDTWMGRaG9yrJH6oi6RkfDXMPzh_lXFsEO3GsWIMgPWQ-5h8MkUq-vXCcL8DxZvVfPHZa9eh8WkvcUMuTrdKkNiH9XHVMrsm-Ri9_NV-c2hhNMog2zBDLMd4NvmMLpu0s09qdYRsfHQTyWhc7yt6jHRdV6ByOx6PUH4C_NSGE7m/s2304/1000055812.png';
export const ASSASSIN_LV35_SHEET_FALLBACK_URL = ASSASSIN_LV35_SHEET_URL;

export const ASSASSIN_LV40_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhHb-kKXccpGVYmREY-1DrSnZbG_W9o8XGy9vHR6UEnL2AeEnk0R4BQtnDvIAJ2ImQqp_YoBxUM8ixcj0_yA8NvnYBYMSyR_aBAAs266UKr-NvfSEq_5yeVIriqG064s5tLPWaIVMCMIXxeTRSzN3-PdVucMLuhVTLNKj1AHbJx2qkqYd66obC2V4fsrrZ0/s2304/1000055814.png';
export const ASSASSIN_LV40_SHEET_FALLBACK_URL = ASSASSIN_LV40_SHEET_URL;

export const ASSASSIN_LV50_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjLmuHCRtVPR0OSb0FdWSgTL4PSY9WqA2YSjRbZUXaFT1A3MrxN8eFQzmYNonqPAMdBdinIlRrFsKBZo2XE7LvSdOzKcDHEmon6T9CgMZgJrMK22XMNh92wdIHAu9LBJloXY4gxHIKsPKfd2UYMRH1ORfSDlUim8xYToY-slkOE-L9dB3l5z0yLlWwKD_FD/s2304/1000055813.png';
export const ASSASSIN_LV50_SHEET_FALLBACK_URL = ASSASSIN_LV50_SHEET_URL;

export interface AssassinSpriteSheetMeta {
  cols: number;
  rows: number;
  totalFrames: number;
  aspect: number;
}

// Verified exact PNG pixel grid dimensions (all 2304x1728 RGBA with alpha=0 background):
// - Lv.35: 8x8 = 64 cells (288 x 216 px each)
// - Lv.40: 8x10 = 80 cells (288 x 172.8 px each)
// - Lv.50: 8x10 = 80 cells (288 x 172.8 px each)
export const ASSASSIN_LV35_SHEET_META: AssassinSpriteSheetMeta = {
  cols: 8,
  rows: 8,
  totalFrames: 64,
  aspect: 288 / 216,
};

export const ASSASSIN_LV40_SHEET_META: AssassinSpriteSheetMeta = {
  cols: 8,
  rows: 10,
  totalFrames: 80,
  aspect: 288 / 172.8,
};

export const ASSASSIN_LV50_SHEET_META: AssassinSpriteSheetMeta = {
  cols: 8,
  rows: 10,
  totalFrames: 80,
  aspect: 288 / 172.8,
};

/**
 * Deep obsidian-black and blood-crimson palette calibrated to stay razor-sharp
 * and rich over bright sunlit grass (no washed-out pastel pink fog).
 */
export const ASSASSIN_VFX_PALETTE = {
  voidBlack: 0x090406,
  inkShadow: 0x17060a,
  smokeAsh: 0x262123,
  smokeDark: 0x151113,
  bloodDark: 0x3b050b,
  crimsonDeep: 0x7a0914,
  crimsonMid: 0xb9101f,
  crimsonBright: 0xe61c2e,
  crimsonCore: 0xff3b47,
  crimsonEdge: 0xff8088,
  violetDark: 0x230826,
  violetRim: 0x5b123b,
  rockDark: 0x1a1717,
} as const;

export {
  type KnightDebrisSystem as AssassinDebrisSystem,
  createCrescentEnergyShaderMat,
  createDynamicRibbonGeo,
  createKnightCraterDecalTexture as createAssassinCraterDecalTexture,
  createKnightSoftGlowPoolMat as createAssassinSoftGlowPoolMat,
  createKnightSpriteQuadGeo as createAssassinSpriteQuadGeo,
  createSoftGlowVolumeMat,
  createSoftMistCylMat,
  createSoftMistCylinderTex,
  createSoftRibbonMat,
  createSoftShockwaveMat,
  createSwordWaveCrescentGeo,
  createVolumetricBoltGeo,
  createVolumetricBoltMat,
  dampAngle,
  disposeKnightDebrisSystem as disposeAssassinDebrisSystem,
  easeInOutSine,
  easeOutCubic,
  faceCameraFull,
  faceCameraYawOnly,
  findNearestTargetInRadius,
  populateVolumetricBoltGeo,
  readHandLocalSafe,
  resolveVecOrPos,
  smoothstep01,
  triggerKnightDebrisBurst as triggerAssassinDebrisBurst,
  updateDynamicCurveRibbon,
  updateKnightDebrisSystem as updateAssassinDebrisSystem,
};

export function createAssassinDebrisSystem(
  geo: THREE.BufferGeometry,
  count: number,
  colorHex: number = ASSASSIN_VFX_PALETTE.rockDark,
): KnightDebrisSystem {
  return createKnightDebrisSystem(geo, count, colorHex as Parameters<typeof createKnightDebrisSystem>[2]);
}

export function clampAssassinDt(dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(0.05, dt);
}

/**
 * Zero-allocation position reader: copies a Vector3 or { position: Vector3 } directly into `out`.
 * (Unlike `resolveVecOrPos`, which returns a clone and does NOT mutate its fallback argument.)
 */
export function copyVecOrPos(
  input: THREE.Vector3 | { position: THREE.Vector3 } | undefined | null,
  out: THREE.Vector3,
): THREE.Vector3 {
  if (!input) return out;
  if (input instanceof THREE.Vector3) return out.copy(input);
  return out.copy(input.position);
}

const _cachedSheets = new Map<string, THREE.Texture>();

/**
 * Loads an Assassin sprite sheet texture once and caches it.
 * Uses local workspace PNG first and automatically falls back to the verbatim Blogger URL.
 */
export function loadAssassinSpriteSheetTexture(
  primaryUrl: string,
  fallbackUrl: string,
): THREE.Texture {
  const existing = _cachedSheets.get(primaryUrl);
  if (existing) return existing;

  const mobile = isMobileDevice();
  const placeholder = document.createElement('canvas');
  placeholder.width = 1;
  placeholder.height = 1;
  const tex: THREE.Texture = new THREE.Texture(placeholder);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = mobile ? 1 : 4;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  let started = false;
  const startLoad = () => {
    if (started) return;
    started = true;
    let triedFallback = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      tex.image = img;
      tex.needsUpdate = true;
      tex.userData.isLoaded = true;
    };
    img.onerror = () => {
      if (!triedFallback && fallbackUrl && fallbackUrl !== primaryUrl) {
        triedFallback = true;
        img.src = fallbackUrl;
      }
    };
    img.src = primaryUrl;
  };
  tex.userData.ensureLoaded = startLoad;
  tex.userData.isLoaded = false;

  _cachedSheets.set(primaryUrl, tex);
  return tex;
}

export function ensureAssassinSheetLoaded(tex: THREE.Texture | null | undefined): void {
  const fn = tex?.userData?.ensureLoaded as (() => void) | undefined;
  if (typeof fn === 'function') fn();
}

/**
 * Preloads the 3 Assassin high-skill sprite sheets strictly for Assassin players
 * using staggered idle slices so the first frame and bandwidth stay smooth (0 VRAM cost for other classes).
 */
export function preloadAssassinHighSkillTextures(): () => void {
  const t35 = loadAssassinSpriteSheetTexture(
    ASSASSIN_LV35_SHEET_URL,
    ASSASSIN_LV35_SHEET_FALLBACK_URL,
  );
  const t40 = loadAssassinSpriteSheetTexture(
    ASSASSIN_LV40_SHEET_URL,
    ASSASSIN_LV40_SHEET_FALLBACK_URL,
  );
  const t50 = loadAssassinSpriteSheetTexture(
    ASSASSIN_LV50_SHEET_URL,
    ASSASSIN_LV50_SHEET_FALLBACK_URL,
  );
  if (isSaveDataMode()) return () => {};
  return scheduleIdleTasks(
    [
      () => ensureAssassinSheetLoaded(t35),
      () => ensureAssassinSheetLoaded(t40),
      () => ensureAssassinSheetLoaded(t50),
    ],
    520,
  );
}

export interface AssassinSheetMatOptions {
  additive?: boolean;
  /**
   * 0 = keep full painted silhouette (best for shadow-split echoes / spectral dire wolf)
   * 1 = isolate vivid crimson slashes, lightning, vortex rings, and smoke wisps while masking the 2D character
   */
  extractEnergy?: number;
  /**
   * When true (with NormalBlending), keeps dark obsidian smoke, black-crimson slashes, and dark rock debris
   * instead of deleting dark pixels like additive extraction does.
   */
  preserveInk?: number;
  cropUv?: [number, number, number, number];
  maskCenter?: [number, number];
  maskRadii?: [number, number];
  maskStrength?: number;
  edgeFeather?: number;
  bottomFeather?: number;
  ovalFeather?: number;
  tintHex?: number;
  brightness?: number;
  contrast?: number;
  satBoost?: number;
  shadowMode?: number;
  flipX?: boolean;
  inset?: number;
}

/**
 * Dual-frame crossfade GLSL shader for Assassin RGBA sprite sheets.
 * NormalBlending + preserveInk renders authentic red-black painted artwork sharply on bright grass.
 */
export function createAssassinSheetShaderMat(
  texture: THREE.Texture,
  meta: AssassinSpriteSheetMeta,
  opts?: AssassinSheetMatOptions,
): THREE.ShaderMaterial {
  const additive = opts?.additive ?? false;
  const crop = opts?.cropUv ?? [0, 0, 1, 1];
  const maskCenter = opts?.maskCenter ?? [0.5, 0.46];
  const maskRadii = opts?.maskRadii ?? [0.13, 0.28];

  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uCols: { value: meta.cols },
      uRows: { value: meta.rows },
      uFrameA: { value: 0 },
      uFrameB: { value: 0 },
      uBlend: { value: 0 },
      uOpacity: { value: 0 },
      uExtractEnergy: { value: opts?.extractEnergy ?? 0 },
      uPreserveInk: { value: opts?.preserveInk ?? 0 },
      uCropUv: { value: new THREE.Vector4(crop[0], crop[1], crop[2], crop[3]) },
      uMaskCenter: { value: new THREE.Vector2(maskCenter[0], maskCenter[1]) },
      uMaskRadii: { value: new THREE.Vector2(maskRadii[0], maskRadii[1]) },
      uMaskStrength: { value: opts?.maskStrength ?? 0 },
      uEdgeFeather: { value: opts?.edgeFeather ?? 0.06 },
      uBottomFeather: { value: opts?.bottomFeather ?? 0.02 },
      uOvalFeather: { value: opts?.ovalFeather ?? 0 },
      uTint: { value: new THREE.Color(opts?.tintHex ?? 0xffffff) },
      uBrightness: { value: opts?.brightness ?? 1.0 },
      uContrast: { value: opts?.contrast ?? 1.0 },
      uSatBoost: { value: opts?.satBoost ?? 1.0 },
      uShadowMode: { value: opts?.shadowMode ?? 0 },
      uFlipX: { value: opts?.flipX ? 1.0 : 0.0 },
      uInset: { value: opts?.inset ?? 0.01 },
      uAdditive: { value: additive ? 1.0 : 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uCols;
      uniform float uRows;
      uniform float uFrameA;
      uniform float uFrameB;
      uniform float uBlend;
      uniform float uOpacity;
      uniform float uExtractEnergy;
      uniform float uPreserveInk;
      uniform vec4 uCropUv;
      uniform vec2 uMaskCenter;
      uniform vec2 uMaskRadii;
      uniform float uMaskStrength;
      uniform float uEdgeFeather;
      uniform float uBottomFeather;
      uniform float uOvalFeather;
      uniform vec3 uTint;
      uniform float uBrightness;
      uniform float uContrast;
      uniform float uSatBoost;
      uniform float uShadowMode;
      uniform float uFlipX;
      uniform float uInset;
      uniform float uAdditive;
      varying vec2 vUv;

      vec2 frameToAtlasUv(float idx, vec2 localUv) {
        float col = mod(floor(idx + 0.001), uCols);
        float row = floor((idx + 0.001) / uCols);
        vec2 safeUv = clamp(localUv, vec2(uInset), vec2(1.0 - uInset));
        float u = (col + safeUv.x) / uCols;
        float v = 1.0 - (row + 1.0 - safeUv.y) / uRows;
        return vec2(u, v);
      }

      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 uv = vUv;
        if (uFlipX > 0.5) uv.x = 1.0 - uv.x;

        vec2 localUv = mix(uCropUv.xy, uCropUv.zw, uv);
        vec4 tex;
        float b = clamp(uBlend, 0.0, 1.0);
        if (b <= 0.02) {
          tex = texture2D(uMap, frameToAtlasUv(uFrameA, localUv));
        } else if (b >= 0.98) {
          tex = texture2D(uMap, frameToAtlasUv(uFrameB, localUv));
        } else {
          vec4 cA = texture2D(uMap, frameToAtlasUv(uFrameA, localUv));
          vec4 cB = texture2D(uMap, frameToAtlasUv(uFrameB, localUv));
          tex = mix(cA, cB, b);
        }
        if (tex.a <= 0.015) discard;

        float keepAlpha = tex.a;
        float redness = tex.r - max(tex.g, tex.b) * 0.78;
        float maxC = max(tex.r, max(tex.g, tex.b));
        float minC = min(tex.r, min(tex.g, tex.b));
        float sat = maxC > 0.001 ? (maxC - minC) / maxC : 0.0;
        float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));

        // Optional torso hole mask so the 2D drawn body doesn't fight our 3D Assassin rig
        float torsoMask = 0.0;
        if (uMaskStrength > 0.001) {
          vec2 dp = (localUv - uMaskCenter) / max(uMaskRadii, vec2(0.01));
          torsoMask = (1.0 - smoothstep(0.42, 1.0, length(dp))) * uMaskStrength;
        }

        if (uExtractEnergy > 0.001) {
          float redEnergy = smoothstep(0.05, 0.24, redness) * smoothstep(0.10, 0.36, tex.r);
          float vividSat = smoothstep(0.22, 0.50, sat) * smoothstep(0.15, 0.42, maxC);
          // Preserve dark billowing smoke / obsidian slash ink when uPreserveInk > 0
          float darkInk = (1.0 - smoothstep(0.0, 0.26, luma)) * smoothstep(0.16, 0.65, tex.a) * (1.0 - smoothstep(0.75, 0.96, tex.a) * 0.65);
          float energyMask = clamp(max(max(redEnergy, vividSat * 0.85), darkInk * uPreserveInk), 0.0, 1.0);
          keepAlpha *= mix(1.0, energyMask, uExtractEnergy);
        }

        if (torsoMask > 0.001) {
          // Keep blazing crimson cross-slashes crossing in front of the torso slightly visible
          float hotRed = smoothstep(0.28, 0.58, redness);
          keepAlpha *= mix(1.0, hotRed * 0.55, torsoMask);
        }

        if (uEdgeFeather > 0.001) {
          float fx = smoothstep(0.0, uEdgeFeather, vUv.x) * smoothstep(1.0, 1.0 - uEdgeFeather, vUv.x);
          float fy = smoothstep(1.0, 1.0 - uEdgeFeather, vUv.y);
          keepAlpha *= fx * fy;
        }
        if (uBottomFeather > 0.001) {
          keepAlpha *= smoothstep(0.0, uBottomFeather, vUv.y);
        }
        if (uOvalFeather > 0.001) {
          vec2 op = vUv * 2.0 - 1.0;
          float od = length(op * vec2(1.0, 1.05));
          keepAlpha *= smoothstep(1.0, 1.0 - uOvalFeather, od);
        }

        float finalA = keepAlpha * uOpacity;
        if (finalA <= 0.004) discard;

        vec3 col = tex.rgb;
        if (uShadowMode > 0.001) {
          vec3 inkCol = mix(vec3(0.04, 0.015, 0.025), vec3(0.84, 0.06, 0.14), smoothstep(0.08, 0.38, redness));
          col = mix(col, inkCol, uShadowMode);
        }

        if (abs(uSatBoost - 1.0) > 0.001) {
          float cLuma = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(cLuma), col, uSatBoost);
        }

        col *= uTint;
        if (abs(uContrast - 1.0) > 0.001) {
          col = (col - 0.5) * uContrast + 0.5;
        }
        col = max(col * uBrightness, vec3(0.0));

        // Deepen crimson & prevent pale pink washout on bright sunlit terrain
        if (uAdditive > 0.5) {
          float antiWhite = smoothstep(0.06, 0.28, max(redness, sat * 0.65));
          float addA = finalA * mix(1.0, antiWhite, clamp(uExtractEnergy * 0.85, 0.0, 1.0));
          if (addA <= 0.004) discard;
          col = col / (vec3(1.0) + col * 0.32);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.92)), clamp(addA, 0.0, 1.0));
        } else {
          // Slight red deepening so blood-red never looks pastel pink in NormalBlending
          col.gb *= mix(1.0, 0.72, smoothstep(0.12, 0.45, redness));
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.98)), clamp(finalA, 0.0, 1.0));
        }
      }
    `,
  });
}

export function setAssassinSheetFrame(
  mat: THREE.ShaderMaterial,
  frameFloat: number,
  minFrame: number,
  maxFrame: number,
): void {
  const clamped = THREE.MathUtils.clamp(frameFloat, minFrame, maxFrame);
  const fA = Math.floor(clamped);
  const fB = Math.min(maxFrame, fA + 1);
  mat.uniforms.uFrameA.value = fA;
  mat.uniforms.uFrameB.value = fB;
  mat.uniforms.uBlend.value = clamped - fA;
}

/**
 * Paired NormalBlending crescent slash shader: jet-black obsidian ink outer edge + saturated crimson core.
 * Pops razor-sharp over bright green grass with zero pastel pink washout.
 */
export function createAssassinSlashCrescentMat(
  inkHex: number = ASSASSIN_VFX_PALETTE.voidBlack,
  crimsonHex: number = ASSASSIN_VFX_PALETTE.crimsonBright,
  edgeHex: number = ASSASSIN_VFX_PALETTE.crimsonCore,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(inkHex) },
      uCrimson: { value: new THREE.Color(crimsonHex) },
      uEdge: { value: new THREE.Color(edgeHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      uniform vec3 uCrimson;
      uniform vec3 uEdge;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;
        // vUv.x = along arc (0..1), vUv.y = across width (0=inner, 1=outer)
        float along = sin(vUv.x * 3.14159265);
        float tipMask = pow(max(along, 0.0), 0.72);

        float w = vUv.y;
        float body = smoothstep(0.02, 0.22, w) * smoothstep(1.0, 0.72, w);
        float streak = 0.72 + 0.28 * sin(vUv.x * 26.0 - uTime * 18.0 + w * 9.0);
        float razor = smoothstep(0.55, 0.88, w) * smoothstep(1.0, 0.86, w);
        float innerInk = smoothstep(0.04, 0.56, w) * (1.0 - smoothstep(0.62, 0.90, w));

        float a = clamp(body * tipMask * streak * uOpacity * 1.15, 0.0, 0.96);
        if (a <= 0.004) discard;

        vec3 col = mix(uInk, uCrimson, smoothstep(0.28, 0.76, w));
        col = mix(col, uEdge, razor * 0.85);
        col = mix(col, uInk * 0.7, innerInk * 0.35);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

/**
 * Swirling obsidian-black & crimson lightning vortex ring (NormalBlending) matching Lv.40 Rows 2–3.
 */
export function createAssassinDarkVortexRingMat(
  inkHex: number = ASSASSIN_VFX_PALETTE.voidBlack,
  crimsonHex: number = ASSASSIN_VFX_PALETTE.crimsonBright,
  coreHex: number = ASSASSIN_VFX_PALETTE.crimsonCore,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(inkHex) },
      uCrimson: { value: new THREE.Color(crimsonHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSpeed: { value: 7.5 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      uniform vec3 uCrimson;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSpeed;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0 || r < 0.25) discard;
        float ang = atan(p.y, p.x);

        float spA = 0.5 + 0.5 * sin(ang * 3.0 + r * 14.0 - uTime * uSpeed);
        float spB = 0.5 + 0.5 * sin(ang * 5.0 - r * 10.0 - uTime * (uSpeed * 1.15));
        float jag = sin(ang * 19.0 + uTime * 16.0) * 0.025;

        float inkBand = exp(-pow((r - 0.72 + jag * 0.6) * 6.2, 2.0)) * (0.48 + 0.52 * spA);
        float inkInner = exp(-pow((r - 0.56 - jag * 0.4) * 7.8, 2.0)) * (0.35 + 0.65 * spB);
        float redVein = exp(-pow((r - 0.74 + jag * 1.2) * 26.0, 2.0)) * smoothstep(0.25, 0.78, spA);
        float redVein2 = exp(-pow((r - 0.60 - jag * 1.1) * 28.0, 2.0)) * smoothstep(0.32, 0.85, spB);

        float a = clamp(max(inkBand + inkInner * 0.75, redVein + redVein2) * uOpacity, 0.0, 0.96);
        if (a <= 0.004) discard;

        float energy = clamp((redVein * 1.2 + redVein2 * 1.1), 0.0, 1.0);
        vec3 col = mix(uInk, uCrimson, smoothstep(0.08, 0.55, energy));
        col = mix(col, uCore, smoothstep(0.65, 1.0, energy) * 0.85);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

/**
 * Crisp dark-charcoal billowing dust/smoke shockwave ring (NormalBlending) matching Lv.40/50 ground slams.
 */
export function createAssassinSmokeRingMat(
  smokeHex: number = ASSASSIN_VFX_PALETTE.smokeDark,
  ashHex: number = 0x5c5355,
  rimHex: number = ASSASSIN_VFX_PALETTE.crimsonMid,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSmoke: { value: new THREE.Color(smokeHex) },
      uAsh: { value: new THREE.Color(ashHex) },
      uRim: { value: new THREE.Color(rimHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSmoke;
      uniform vec3 uAsh;
      uniform vec3 uRim;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);
        float n = vnoise(vec2(ang * 3.8 + uTime * 0.7, r * 4.5 - uTime * 1.4)) * 0.65
                + vnoise(vec2(ang * 8.2 - uTime * 1.2, r * 9.0 - uTime * 2.2)) * 0.35;
        float ring = exp(-pow((r - 0.66 + (n - 0.5) * 0.16) * 4.6, 2.0)) * (0.45 + 0.7 * n);
        float innerRim = exp(-pow((r - 0.52) * 10.0, 2.0)) * n;
        float a = clamp(ring * 0.9 * uOpacity, 0.0, 0.88);
        if (a <= 0.004) discard;
        vec3 col = mix(uSmoke, uAsh, smoothstep(0.32, 0.85, n));
        col = mix(col, uRim, clamp(innerRim * 0.75, 0.0, 0.65));
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

/**
 * Swirling crimson-black eclipse rune disc locked to groundY (NormalBlending).
 * Faithful to Lv.50 Rows 0–1.
 */
export function createAssassinEclipseRuneMat(
  inkHex: number = ASSASSIN_VFX_PALETTE.inkShadow,
  crimsonHex: number = ASSASSIN_VFX_PALETTE.crimsonBright,
  violetHex: number = ASSASSIN_VFX_PALETTE.crimsonDeep,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(inkHex) },
      uCrimson: { value: new THREE.Color(crimsonHex) },
      uViolet: { value: new THREE.Color(violetHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSpin: { value: 0.8 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      uniform vec3 uCrimson;
      uniform vec3 uViolet;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSpin;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);

        float sAng = ang + uTime * uSpin;
        float innerVoid = smoothstep(0.96, 0.35, r) * 0.68;
        float ringOuter = exp(-pow((r - 0.88) * 28.0, 2.0));
        float ringMid = exp(-pow((r - 0.69) * 32.0, 2.0)) * 0.92;
        float ringInner = exp(-pow((r - 0.44) * 26.0, 2.0)) * 0.78;

        float runeTicks = step(0.28, sin(sAng * 18.0)) * exp(-pow((r - 0.785) * 18.0, 2.0)) * 0.92;
        float starHex = pow(max(abs(cos(sAng * 3.0)), 0.0), 18.0) * smoothstep(0.18, 0.48, r) * smoothstep(0.90, 0.76, r) * 0.85;
        float pulse = 0.82 + 0.18 * sin(ang * 4.0 + uTime * 4.2);

        float glow = clamp((ringOuter + ringMid + ringInner + runeTicks + starHex) * pulse, 0.0, 1.0);
        float a = clamp(max(innerVoid * 0.76, glow * 0.98) * uOpacity, 0.0, 0.96);
        if (a <= 0.004) discard;

        vec3 energy = mix(uViolet, uCrimson, clamp(ringOuter + ringMid * 0.9 + runeTicks * 0.85, 0.0, 1.0));
        vec3 col = mix(uInk, energy, clamp(glow * 1.25, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

/**
 * Dark billowing shadow-ink smoke pool (NormalBlending + depthWrite: false).
 */
export function createAssassinShadowInkMat(
  inkHex: number = ASSASSIN_VFX_PALETTE.voidBlack,
  rimHex: number = ASSASSIN_VFX_PALETTE.crimsonDeep,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(inkHex) },
      uRim: { value: new THREE.Color(rimHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      uniform vec3 uRim;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x) + r * 3.0 - uTime * 2.4;
        vec2 np = vec2(cos(ang), sin(ang)) * r * 3.8;
        float n = vnoise(np) * 0.65 + vnoise(np * 2.1 - vec2(uTime * 0.9, uTime * 0.5)) * 0.35;
        float body = smoothstep(0.98, 0.35, r + (n - 0.5) * 0.25) * (0.58 + 0.52 * n);
        float rim = exp(-pow((r - 0.58) * 5.0, 2.0)) * n;
        float a = clamp(body * 0.88 * uOpacity, 0.0, 0.9);
        if (a <= 0.004) discard;
        vec3 col = mix(uInk, uRim, clamp(rim * 0.72, 0.0, 0.65));
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

/**
 * Razor-sharp crimson-and-black lightning bolt material (NormalBlending).
 * Outer obsidian outline + vivid scarlet inner spark so bolts never turn pastel pink on grass!
 */
export function createAssassinBlackCrimsonBoltMat(
  inkHex: number = ASSASSIN_VFX_PALETTE.bloodDark,
  coreHex: number = ASSASSIN_VFX_PALETTE.crimsonCore,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(inkHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      uniform vec3 uCore;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float d = abs(vUv.y - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.35, d);
        float core = smoothstep(0.62, 0.10, d);
        float tip = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float a = clamp(edge * tip * uOpacity * 1.15, 0.0, 0.98);
        if (a <= 0.004) discard;
        vec3 col = mix(uInk, uCore, core);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

/**
 * High-contrast dark scorched ground fissure texture with jagged blood-crimson cracks.
 */
export function createAssassinCrackedFissureTex(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Dark obsidian scorched pit center
  const baseGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 235);
  baseGrad.addColorStop(0.0, 'rgba(8, 3, 5, 0.95)');
  baseGrad.addColorStop(0.4, 'rgba(20, 6, 9, 0.82)');
  baseGrad.addColorStop(0.75, 'rgba(32, 10, 14, 0.38)');
  baseGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Jagged black fissure cracks + glowing blood-red core veins
  const crackCount = 14;
  for (let i = 0; i < crackCount; i++) {
    const baseAng = (i / crackCount) * Math.PI * 2 + ((i * 73) % 100) * 0.004;
    const len = 145 + ((i * 53) % 90);
    const pts: Array<[number, number]> = [[cx, cy]];
    let x = cx;
    let y = cy;
    let ang = baseAng;
    for (let s = 1; s <= 7; s++) {
      const stepLen = len / 7;
      ang += (((i * 31 + s * 97) % 100) / 100 - 0.5) * 0.65;
      x += Math.cos(ang) * stepLen;
      y += Math.sin(ang) * stepLen;
      pts.push([x, y]);
    }

    // Thick black crack trench
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s][0], pts[s][1]);
    ctx.strokeStyle = 'rgba(5, 2, 3, 0.98)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Crimson glowing crack core
    ctx.strokeStyle = 'rgba(225, 22, 42, 0.95)';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    // Inner bright scarlet hot vein
    ctx.strokeStyle = 'rgba(255, 92, 102, 0.92)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Hot crimson core burst
  const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 62);
  coreGrad.addColorStop(0.0, 'rgba(255, 72, 86, 0.85)');
  coreGrad.addColorStop(0.42, 'rgba(185, 16, 31, 0.55)');
  coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Bold, crisp 3D crimson-obsidian fang/dagger geometry (tip along +Z) for Lv.40 converging volley.
 */
export function createAssassinDaggerGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.72);
  shape.lineTo(0.095, 0.12);
  shape.lineTo(0.048, -0.18);
  shape.lineTo(0.16, -0.22);
  shape.lineTo(0.036, -0.27);
  shape.lineTo(0.028, -0.52);
  shape.lineTo(-0.028, -0.52);
  shape.lineTo(-0.036, -0.27);
  shape.lineTo(-0.16, -0.22);
  shape.lineTo(-0.048, -0.18);
  shape.lineTo(-0.095, 0.12);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 1,
    steps: 1,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.translate(0, 0, 0.06);
  return geo;
}

export interface AssassinEmberPool {
  points: THREE.Points;
  mat: THREE.PointsMaterial;
  count: number;
  positions: Float32Array;
  vels: Float32Array;
  birth: Float32Array;
  life: Float32Array;
  active: boolean;
}

export function createAssassinEmberPool(count: number, size = 0.24, hex = 0xe61c2e): AssassinEmberPool {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const texCanvas = document.createElement('canvas');
  texCanvas.width = 64;
  texCanvas.height = 64;
  const ctx = texCanvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(255, 118, 128, 1)');
  grad.addColorStop(0.35, 'rgba(220, 22, 42, 0.92)');
  grad.addColorStop(0.75, 'rgba(88, 8, 18, 0.35)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const spriteTex = new THREE.CanvasTexture(texCanvas);
  spriteTex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.PointsMaterial({
    color: hex,
    map: spriteTex,
    size,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    sizeAttenuation: true,
    opacity: 0.94,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 22;

  return {
    points,
    mat,
    count,
    positions,
    vels: new Float32Array(count * 3),
    birth: new Float32Array(count).fill(-99),
    life: new Float32Array(count).fill(0.55),
    active: false,
  };
}

export function triggerAssassinEmbers(
  pool: AssassinEmberPool,
  cx: number,
  cy: number,
  cz: number,
  now: number,
  startIdx: number,
  burst: number,
  spread: number,
  speedMin: number,
  speedMax: number,
  upMin: number,
  upMax: number,
  lifeSec = 0.65,
): void {
  pool.active = true;
  pool.points.visible = true;
  for (let k = 0; k < burst; k++) {
    const i = (startIdx + k) % pool.count;
    const ang = Math.random() * Math.PI * 2;
    const r = Math.random() * spread;
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    pool.positions[i * 3 + 0] = cx + Math.cos(ang) * r;
    pool.positions[i * 3 + 1] = cy + Math.random() * 0.45;
    pool.positions[i * 3 + 2] = cz + Math.sin(ang) * r;
    pool.vels[i * 3 + 0] = Math.cos(ang) * spd;
    pool.vels[i * 3 + 1] = upMin + Math.random() * (upMax - upMin);
    pool.vels[i * 3 + 2] = Math.sin(ang) * spd;
    pool.birth[i] = now;
    pool.life[i] = lifeSec * (0.65 + Math.random() * 0.55);
  }
  (pool.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
}

export function updateAssassinEmbers(pool: AssassinEmberPool, now: number, dt: number, gravity = 6.2): void {
  if (!pool.active) return;
  let alive = false;
  for (let i = 0; i < pool.count; i++) {
    const age = now - pool.birth[i];
    if (age < 0 || age >= pool.life[i]) {
      pool.positions[i * 3 + 1] = -9999;
      continue;
    }
    alive = true;
    pool.vels[i * 3 + 1] -= gravity * dt;
    pool.positions[i * 3 + 0] += pool.vels[i * 3 + 0] * dt;
    pool.positions[i * 3 + 1] += pool.vels[i * 3 + 1] * dt;
    pool.positions[i * 3 + 2] += pool.vels[i * 3 + 2] * dt;
  }
  (pool.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  if (!alive) {
    pool.active = false;
    pool.points.visible = false;
  }
}

export function disposeAssassinEmberPool(pool: AssassinEmberPool): void {
  pool.points.geometry.dispose();
  pool.mat.map?.dispose();
  pool.mat.dispose();
}
