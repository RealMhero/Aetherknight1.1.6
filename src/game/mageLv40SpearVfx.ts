import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import {
  MAGE_CELL_ASPECT,
  type MageVfxQuality,
  type VolumetricSpriteRig,
  createCurvedVolumetricShellGeo,
  createDynamicRibbonGeo,
  createFresnelVoidShellMat,
  createMageSpriteSheetMat,
  createSoftArcaneCircleTexture,
  createSoftGaussianHaloTexture,
  createSoftMistCylMat,
  createSoftMistCylinderTex,
  createSoftRibbonMat,
  createSoftShockwaveMat,
  createSoftTorusEnergyMat,
  createVolumetricBoltGeo,
  createVolumetricBoltMat,
  createVolumetricSpriteRig,
  dampAngle,
  disposeVolumetricSpriteRig,
  easeOutCubic,
  ensureMageSheetLoaded,
  evalQuadraticBezier,
  loadMageSpriteSheetTexture,
  populateVolumetricBoltGeo,
  resolveVecOrPos,
  smoothstep01,
  updateDynamicCurveRibbon,
  updateVolumetricSpriteRig,
} from './mageVfxShared';

export const MAGE_LV40_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg8FwIHk-5-G0BYOUMAS_V76OTVnsmH3skJY6T4RwufF9rvC1p3mtWCGX_VvIP92QLzqzj13FSlsT8CI6GC2OaEBWp9vuAHyfAwdbF_XUYqHSvVBigAqwLbSiIYDRY9zVNYIQEk_QtAcPzhoGrbwF_dcJ8T4yxMTia6iNnGlGIUCzEbboTtGZP6W0cIQFic/s2304/6003.png';

export const MAGE_LV40_SPEAR_ART_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEj8sEa7stpxks13MH2Te1SDlp7HllHi0fQrlhyVcr9d8rT2htc0SqWuG6x0t1ghxyVYz7hzdtpRTcteZL8qXOar_dZ1t7sX8KfCpslfKUGZHoHi5WrE6RhUw0ZszmW2GGK9G2K-UJisHpYIMaQUoQy7AiThA2mL1mBlUbRbR9qBoChnD5ZVqCn8_MCmrWN7/s2304/6603.png';

export const MAGE_LV40_DURATION = 4.0;
const BOLT_COUNT = 10;
const BOLT_SEGS = 12;
const WAKE_RIBBON_SEGS = 14;

export type MageLv40BeatKind =
  | 'summon_seal'
  | 'spear_manifest'
  | 'spear_throw'
  | 'impact_burst'
  | 'embers_fade';

export interface MageLv40HitEvent {
  kind: 'line_pierce' | 'spear_impact_burst';
  origin: THREE.Vector3;
  center: THREE.Vector3;
  direction: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  knockdown: boolean;
  burnSec: number;
  isCritical: boolean;
}

export interface MageLv40MotionState {
  phase: MageLv40BeatKind;
  levitateY: number;
  aimYaw: number;
  isIFrame: boolean;
}

export interface PlayMageLv40Options {
  caster?: THREE.Vector3 | { position: THREE.Vector3 };
  origin?: THREE.Vector3 | { position: THREE.Vector3 };
  targetArea?: THREE.Vector3;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  getOrbWorldPos?: (out: THREE.Vector3) => void;
  onMotion?: (state: MageLv40MotionState) => void;
  onHit?: (event: MageLv40HitEvent) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: MageLv40BeatKind) => void;
  onComplete?: () => void;
}

interface ActiveSpearCast {
  options: PlayMageLv40Options;
  casterOrigin: THREE.Vector3;
  impactPos: THREE.Vector3;
  smoothedTarget: THREE.Vector3;
  launchStart: THREE.Vector3;
  launchCtrl: THREE.Vector3;
  launchEnd: THREE.Vector3;
  impactDir: THREE.Vector3;
  launchLocked: boolean;
  spearInitAligned: boolean;
  groundY: number;
  aimYaw: number;
  forward: THREE.Vector3;
  elapsed: number;
  flags: {
    sealAudio: boolean;
    manifestAudio: boolean;
    throwAudio: boolean;
    pierceHit: boolean;
    impactHit: boolean;
    emberAudio: boolean;
  };
  root: THREE.Group;
  sealGroup: THREE.Group;
  sealCoreDisc: THREE.Mesh;
  sealRuneOuter: THREE.Mesh;
  sealRuneInner: THREE.Mesh;
  sealTorusRim: THREE.Mesh;
  sealSpriteRig: VolumetricSpriteRig;
  spearGroup: THREE.Group;
  spearArtBaseMat: THREE.ShaderMaterial;
  spearArtEnergyMat: THREE.ShaderMaterial;
  spearShaderMats: THREE.ShaderMaterial[];
  spearStdMats: THREE.MeshStandardMaterial[];
  spearHaloRings: THREE.Mesh[];
  wakeRibbonMesh: THREE.Mesh;
  wakeRibbonGeo: THREE.BufferGeometry;
  wakeRibbonMat: THREE.ShaderMaterial;
  wakeHistory: THREE.Vector3[];
  casterOrbAura: THREE.Mesh;
  impactRoot: THREE.Group;
  craterFloorGlow: THREE.Mesh;
  craterRuneFissure: THREE.Mesh;
  craterSpriteEcho: THREE.Mesh;
  craterSpriteMat: THREE.ShaderMaterial;
  impactSpriteRig: VolumetricSpriteRig;
  impactDome: THREE.Mesh;
  firePillarOuter: THREE.Mesh;
  firePillarInner: THREE.Mesh;
  impactShockOuter: THREE.Mesh;
  impactShockInner: THREE.Mesh;
  bolts: THREE.Mesh[];
  boltMats: THREE.ShaderMaterial[];
  spearLight: PooledVfxLight;
  impactLight: PooledVfxLight;
  emberMesh: THREE.InstancedMesh;
  emberCount: number;
  emberSeeds: Float32Array;
  motionState: MageLv40MotionState;
}

const _camPos = new THREE.Vector3();
const _spearPos = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _chestTarget = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _zFwd = new THREE.Vector3(0, 0, 1);

/**
 * Creates a cambered 3D fin geometry oriented strictly along +Z (pommel at z=-2.55, tip at z=+2.65)
 * with UV v=0 at pommel and v=1 at blade tip so 6603.png maps cleanly without distortion.
 */
function createSpearArtFinGeo(width = 1.92, length = 5.2, camber = 0.075): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 14, 28);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const halfW = width * 0.5;
  const halfL = length * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const nx = halfW > 1e-4 ? lx / halfW : 0;
    const ny = halfL > 1e-4 ? ly / halfL : 0;
    const yBulge = (1 - nx * nx) * camber * (1 - Math.abs(ny) * 0.28);
    pos.setXYZ(i, lx, yBulge, ly + 0.05);
    uv.setXY(i, (lx + halfW) / width, (ly + halfL) / length);
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rectifies the diagonal 6603.png spear illustration (1728x2304, aspect 0.75) straight onto +Z
 * with solid metallic/leather crispness (additive=false) or luminous rune/smoke energy (additive=true).
 */
function createSpearArtVolumetricMat(
  tex: THREE.Texture,
  additive: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uAdditive: { value: additive ? 1.0 : 0.0 },
      uVioletRim: { value: new THREE.Color(0x9333ea) },
      uOrchidCore: { value: new THREE.Color(0xf3e8ff) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      uniform float uTime;
      uniform float uAdditive;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        float distSpine = abs(uv.x - 0.5) * 2.0;
        // Keep forged iron spear & skull crisp; ripple outer smoky wisps organically
        float smokeWeight = smoothstep(0.18, 0.72, distSpine);
        float wispWave = sin(uv.y * 16.0 - uTime * 8.5 + uv.x * 9.0) * 0.032 * smokeWeight * (0.4 + 0.8 * uAdditive);
        vec3 pos = position + normal * wispWave;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uAdditive;
      uniform vec3 uVioletRim;
      uniform vec3 uOrchidCore;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;

      vec2 sampleSpear6603Uv(vec2 localUv) {
        // Exact pixel-measured centerline of 6603.png (1728x2304, aspect=0.75)
        // Maps localUv (x=0..1 across spear width, y=0 pommel .. 1 blade tip) onto diagonal spear axis
        const float IMG_ASPECT = 0.75;
        const vec2 MID_H = vec2(0.37463, 0.50000);
        const vec2 AXIS_U = vec2(0.25680, 0.96646);
        const vec2 PERP_U = vec2(0.96646, -0.25680);

        float along = (localUv.y - 0.5) * 0.952;
        float across = (localUv.x - 0.5) * 0.356;
        vec2 iso = MID_H + AXIS_U * along + PERP_U * across;
        return vec2(iso.x / IMG_ASPECT, iso.y);
      }

      void main() {
        if (uOpacity <= 0.002) discard;

        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        // Smooth grazing cross-fade so intersecting 3D fins never pop or show harsh edge lines
        float grazing = smoothstep(0.05, 0.30, ndv);
        if (grazing <= 0.003) discard;

        float edgeFadeX = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float edgeFadeY = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.97, vUv.y);
        float edgeMask = edgeFadeX * edgeFadeY;
        if (edgeMask <= 0.003) discard;

        float distSpine = abs(vUv.x - 0.5) * 2.0;
        float wispWeight = smoothstep(0.22, 0.78, distSpine);
        vec2 uv = sampleSpear6603Uv(vUv);
        uv.x += sin(vUv.y * 18.0 - uTime * 7.5) * 0.004 * wispWeight;
        uv.y += cos(vUv.x * 14.0 + uTime * 6.0) * 0.003 * wispWeight;

        if (uv.x < 0.004 || uv.x > 0.996 || uv.y < 0.004 || uv.y > 0.996) discard;
        vec4 samp = texture2D(uMap, uv);
        if (samp.a <= 0.015) discard;

        float lum = dot(samp.rgb, vec3(0.299, 0.587, 0.114));
        float purpleChroma = clamp((samp.b + samp.r * 0.85) - samp.g * 1.45, 0.0, 1.0);
        float pulse = 0.82 + 0.18 * sin(vUv.y * 15.0 - uTime * 9.5);

        if (uAdditive > 0.5) {
          // Glow pass highlights ONLY the violet blade core, skull eyes, runes & smoky wisps
          float energyMask = smoothstep(0.14, 0.55, purpleChroma + pow(lum, 1.8) * 0.45);
          float alpha = samp.a * energyMask * edgeMask * grazing * uOpacity;
          if (alpha <= 0.004) discard;
          vec3 glowCol = mix(uVioletRim, uOrchidCore, smoothstep(0.42, 0.92, lum + purpleChroma * 0.4)) * pulse;
          gl_FragColor = vec4(clamp(glowCol, vec3(0.0), vec3(0.95)), clamp(alpha, 0.0, 1.0));
        } else {
          // Realistic Normal-blend pass keeps dark iron steel, leather grip, bronze bands, and smoke wisps razor sharp
          float rimFresnel = pow(1.0 - ndv, 2.2) * 0.34;
          vec3 col = samp.rgb * (1.06 + purpleChroma * 0.24 * pulse) + uVioletRim * (rimFresnel * (0.35 + purpleChroma));
          float alpha = samp.a * edgeMask * grazing * uOpacity;
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(1.0)), clamp(alpha, 0.0, 1.0));
        }
      }
    `,
  });
}

/**
 * Mage Lv.40 "Spear of Satan" VFX controller.
 * Combines the rectified 6603.png demonic spear artwork across multi-angled 3D cambered fins
 * with a sculpted 3D obsidian-leather-bronze internal armature, pinpoint chest/target aim lock,
 * smoky amethyst-violet trail, and harmonized dark-arcane crater detonation.
 */
export class MageLv40SpearVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: MageVfxQuality;
  private readonly sheetTex: THREE.Texture;
  private readonly spearArtTex: THREE.Texture;
  private readonly softShadowTex: THREE.CanvasTexture;
  private readonly violetGlowTex: THREE.CanvasTexture;
  private readonly demonicSealTex: THREE.CanvasTexture;
  private readonly pentagramSealTex: THREE.CanvasTexture;
  private readonly craterFissureTex: THREE.CanvasTexture;
  private readonly darkFlameTex: THREE.CanvasTexture;
  private readonly sharedQuadGeo: THREE.PlaneGeometry;
  private readonly sharedShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundGeo: THREE.PlaneGeometry;
  private readonly sharedRingGeo: THREE.RingGeometry;
  private readonly sharedSphereGeo: THREE.SphereGeometry;
  private readonly sharedPillarGeo: THREE.LatheGeometry;
  private readonly sharedEmberGeo: THREE.PlaneGeometry;
  // 3D Spear Fin + Core Armature Geometries (+Z = target direction)
  private readonly spearArtFinGeo: THREE.BufferGeometry;
  private readonly spearHeadGeo: THREE.LatheGeometry;
  private readonly spearShaftGeo: THREE.CylinderGeometry;
  private readonly spearBronzeBandGeo: THREE.TorusGeometry;
  private readonly spearPommelGeo: THREE.OctahedronGeometry;
  private readonly spearEyeGeo: THREE.SphereGeometry;
  private readonly spearSheathGeo: THREE.LatheGeometry;
  private readonly spearHaloTorusGeo: THREE.TorusGeometry;
  private readonly activeCasts: ActiveSpearCast[] = [];

  constructor(scene: THREE.Scene, quality: MageVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sheetTex = loadMageSpriteSheetTexture(MAGE_LV40_SHEET_URL);
    this.spearArtTex = loadMageSpriteSheetTexture(MAGE_LV40_SPEAR_ART_URL);

    this.softShadowTex = createSoftGaussianHaloTexture(
      [12, 5, 26],
      [48, 16, 86],
      [96, 36, 152],
      0.58,
    );
    this.violetGlowTex = createSoftGaussianHaloTexture(
      [243, 232, 255],
      [147, 51, 234],
      [59, 7, 100],
      0.90,
    );
    this.demonicSealTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(20, 6, 42, 0.24)',
      midColor: 'rgba(107, 33, 168, 0.40)',
      outerColor: 'rgba(147, 51, 234, 0.58)',
      runeColor: 'rgba(233, 213, 255, 0.90)',
      spokes: 10,
      pentagram: false,
    });
    this.pentagramSealTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(18, 5, 36, 0.20)',
      midColor: 'rgba(126, 34, 206, 0.38)',
      outerColor: 'rgba(168, 85, 247, 0.56)',
      runeColor: 'rgba(243, 232, 255, 0.92)',
      spokes: 5,
      pentagram: true,
    });
    this.craterFissureTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(233, 213, 255, 0.62)',
      midColor: 'rgba(147, 51, 234, 0.50)',
      outerColor: 'rgba(59, 7, 100, 0.26)',
      runeColor: 'rgba(216, 180, 254, 0.86)',
      spokes: 14,
    });
    this.darkFlameTex = createSoftMistCylinderTex(
      'rgba(46, 16, 101, 0.28)',
      'rgba(126, 34, 206, 0.46)',
      'rgba(233, 213, 255, 0.62)',
    );

    this.sharedQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.28);
    this.sharedGroundShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.16);
    this.sharedGroundShellGeo.rotateX(-Math.PI * 0.5);
    this.sharedGroundGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedGroundGeo.rotateX(-Math.PI * 0.5);
    this.sharedRingGeo = new THREE.RingGeometry(0.64, 1.0, 64, 1);
    this.sharedRingGeo.rotateX(-Math.PI * 0.5);
    this.sharedSphereGeo = new THREE.SphereGeometry(1, 24, 18);
    this.sharedEmberGeo = new THREE.PlaneGeometry(0.22, 0.22);

    this.sharedPillarGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(1.42, 0.0),
        new THREE.Vector2(1.06, 0.28),
        new THREE.Vector2(0.84, 0.62),
        new THREE.Vector2(1.18, 1.0),
      ],
      36,
    );

    // Sculpted 3D Fin + Core Armature aligned strictly to +Z tip and matching 6603.png landmarks
    this.spearArtFinGeo = createSpearArtFinGeo(1.92, 5.2, 0.075);

    this.spearHeadGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.02, 0.60),
        new THREE.Vector2(0.11, 0.85),
        new THREE.Vector2(0.15, 1.25),
        new THREE.Vector2(0.10, 1.85),
        new THREE.Vector2(0.0, 2.48),
      ],
      12,
    );
    this.spearHeadGeo.rotateX(Math.PI * 0.5);

    this.spearShaftGeo = new THREE.CylinderGeometry(0.068, 0.056, 2.85, 12);
    this.spearShaftGeo.rotateX(Math.PI * 0.5);

    this.spearBronzeBandGeo = new THREE.TorusGeometry(0.088, 0.028, 8, 18);

    this.spearPommelGeo = new THREE.OctahedronGeometry(0.115, 0);
    this.spearPommelGeo.scale(0.85, 0.85, 1.45);

    this.spearEyeGeo = new THREE.SphereGeometry(0.042, 10, 8);

    // Luminous smoky plasma aura sheath hugging the spear spine
    this.spearSheathGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.10, -2.5),
        new THREE.Vector2(0.24, -0.7),
        new THREE.Vector2(0.38, 0.8),
        new THREE.Vector2(0.22, 1.9),
        new THREE.Vector2(0.01, 2.75),
      ],
      24,
    );
    this.spearSheathGeo.rotateX(Math.PI * 0.5);

    this.spearHaloTorusGeo = new THREE.TorusGeometry(0.56, 0.038, 10, 32);
  }

  public hasActiveVfx(): boolean {
    return this.activeCasts.length > 0;
  }

  public setQuality(quality: MageVfxQuality): void {
    this.quality = quality;
  }

  public playMageLv40Skill(options: PlayMageLv40Options = {}): void {
    ensureMageSheetLoaded(this.sheetTex);
    ensureMageSheetLoaded(this.spearArtTex);
    for (let i = this.activeCasts.length - 1; i >= 0; i--) {
      this.cleanupCast(this.activeCasts[i]);
      this.activeCasts.splice(i, 1);
    }

    const origin = resolveVecOrPos(options.caster ?? options.origin, new THREE.Vector3());
    const groundY = options.groundY ?? options.getGroundY?.(origin.x, origin.z, origin.y + 1.5) ?? origin.y;
    const casterOrigin = new THREE.Vector3(origin.x, groundY, origin.z);

    let aimYaw = options.aimYaw ?? 0;
    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    let impactPos = options.targetArea
      ? options.targetArea.clone()
      : casterOrigin.clone().addScaledVector(forward, 8.5);
    if (options.trackedTarget && options.trackedTarget.state !== 'dead') {
      impactPos.copy(options.trackedTarget.position);
    }
    impactPos.y = options.getGroundY?.(impactPos.x, impactPos.z, impactPos.y + 1.5) ?? impactPos.y ?? groundY;

    const dx0 = impactPos.x - casterOrigin.x;
    const dz0 = impactPos.z - casterOrigin.z;
    if (dx0 * dx0 + dz0 * dz0 > 0.16) {
      aimYaw = Math.atan2(dx0, dz0);
      forward.set(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    }

    const root = new THREE.Group();
    this.scene.add(root);

    // 1. Floating 3D Demonic Summoning Seal positioned cleanly behind the spear pommel
    const sealGroup = new THREE.Group();
    sealGroup.position.set(casterOrigin.x, groundY + 2.35, casterOrigin.z);
    root.add(sealGroup);

    const sealCoreDisc = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.softShadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    sealCoreDisc.scale.setScalar(3.9);
    sealCoreDisc.renderOrder = 11;

    const sealRuneOuter = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.demonicSealTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    sealRuneOuter.scale.setScalar(3.45);
    sealRuneOuter.position.z = 0.04;
    sealRuneOuter.renderOrder = 13;

    const sealRuneInner = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.pentagramSealTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    sealRuneInner.scale.setScalar(2.5);
    sealRuneInner.position.z = 0.12;
    sealRuneInner.renderOrder = 14;

    const sealTorusRim = new THREE.Mesh(
      this.spearHaloTorusGeo,
      createSoftTorusEnergyMat(0x7e22ce, 0xf3e8ff, true),
    );
    sealTorusRim.scale.setScalar(2.75);
    sealTorusRim.position.z = 0.08;
    sealTorusRim.renderOrder = 14;

    sealGroup.add(sealCoreDisc, sealRuneOuter, sealRuneInner, sealTorusRim);

    const sealSpriteH = 4.2;
    const sealSpriteRig = createVolumetricSpriteRig(
      this.sharedShellGeo,
      this.sheetTex,
      sealSpriteH * MAGE_CELL_ASPECT,
      sealSpriteH,
      {
        darkHex: 0x1e0638,
        midHex: 0x9333ea,
        coreHex: 0xf3e8ff,
        preserveDarkCores: true,
      },
    );
    sealSpriteRig.group.position.copy(sealGroup.position);
    root.add(sealSpriteRig.group);

    // 2. High-Craft 3D Spear using rectified 6603.png artwork + Sculpted Obsidian/Bronze/Gem Core
    const spearGroup = new THREE.Group();
    spearGroup.visible = false;
    root.add(spearGroup);

    const spearObsidianMat = new THREE.MeshStandardMaterial({
      color: 0x191224,
      metalness: 0.84,
      roughness: 0.26,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0,
    });
    const spearLeatherMat = new THREE.MeshStandardMaterial({
      color: 0x2d1a16,
      metalness: 0.22,
      roughness: 0.62,
      emissive: 0x1a0b2e,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0,
    });
    const spearBronzeMat = new THREE.MeshStandardMaterial({
      color: 0xc2934b,
      metalness: 0.88,
      roughness: 0.24,
      emissive: 0x78350f,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0,
    });
    const spearGemMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      metalness: 0.25,
      roughness: 0.12,
      emissive: 0xc084fc,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0,
    });

    // Core 3D sculpted armature giving real specular volume inside the 6603.png crossed shells
    const bladeCoreMesh = new THREE.Mesh(this.spearHeadGeo, spearObsidianMat);
    bladeCoreMesh.scale.set(0.65, 0.55, 1.0);
    bladeCoreMesh.renderOrder = 16;

    const shaftCoreMesh = new THREE.Mesh(this.spearShaftGeo, spearLeatherMat);
    shaftCoreMesh.position.z = -0.82;
    shaftCoreMesh.renderOrder = 16;

    // Two ornate bronze grip collars aligned to 6603.png's shaft rings (v=0.38 -> z=-0.57, v=0.17 -> z=-1.66)
    const bronzeBandTop = new THREE.Mesh(this.spearBronzeBandGeo, spearBronzeMat);
    bronzeBandTop.position.z = -0.57;
    bronzeBandTop.renderOrder = 17;

    const bronzeBandBot = new THREE.Mesh(this.spearBronzeBandGeo, spearBronzeMat);
    bronzeBandBot.position.z = -1.66;
    bronzeBandBot.renderOrder = 17;

    // Glowing amethyst pommel crystal + twin skull eyes aligned to 6603.png
    const pommelGemMesh = new THREE.Mesh(this.spearPommelGeo, spearGemMat);
    pommelGemMesh.position.z = -2.32;
    pommelGemMesh.renderOrder = 17;

    const skullEyeL = new THREE.Mesh(this.spearEyeGeo, spearGemMat);
    skullEyeL.position.set(0.065, 0.045, 0.67);
    skullEyeL.renderOrder = 18;

    const skullEyeR = new THREE.Mesh(this.spearEyeGeo, spearGemMat);
    skullEyeR.position.set(-0.065, 0.045, 0.67);
    skullEyeR.renderOrder = 18;

    // Multi-angled 3D volumetric 6603.png artwork fins (0°, 90°, +45°, -45°)
    const spearArtBaseMat = createSpearArtVolumetricMat(this.spearArtTex, false);
    const spearArtEnergyMat = createSpearArtVolumetricMat(this.spearArtTex, true);

    const artAngles = [0, Math.PI * 0.5, Math.PI * 0.25, -Math.PI * 0.25];
    for (let a = 0; a < artAngles.length; a++) {
      const ang = artAngles[a];
      const isDiag = a >= 2;
      const baseFin = new THREE.Mesh(this.spearArtFinGeo, spearArtBaseMat);
      baseFin.rotation.z = ang;
      if (isDiag) baseFin.scale.set(0.92, 0.92, 0.99);
      baseFin.renderOrder = 17;
      spearGroup.add(baseFin);

      if (a < 2) {
        const energyFin = new THREE.Mesh(this.spearArtFinGeo, spearArtEnergyMat);
        energyFin.rotation.z = ang;
        energyFin.scale.set(1.04, 1.04, 1.01);
        energyFin.renderOrder = 18;
        spearGroup.add(energyFin);
      }
    }

    // Subtle smoky violet vortex sheath + 3 sleek arcane halo rings along the spear
    const spearFresnelMat = createFresnelVoidShellMat(0x1e0638, 0x9333ea, 0xe9d5ff, {
      power: 2.1,
      rimBoost: 0.72,
      additive: true,
    });
    const spearSheathMat = createSoftMistCylMat(this.darkFlameTex, 0x7e22ce, true);
    const spearHaloRingMat = createSoftTorusEnergyMat(0x9333ea, 0xe9d5ff, true);

    const sheathMesh = new THREE.Mesh(this.spearSheathGeo, spearFresnelMat);
    sheathMesh.position.z = 0.05;
    sheathMesh.renderOrder = 18;

    const swirlAuraMesh = new THREE.Mesh(this.spearSheathGeo, spearSheathMat);
    swirlAuraMesh.position.z = 0.05;
    swirlAuraMesh.scale.setScalar(1.24);
    swirlAuraMesh.renderOrder = 18;

    const spearHaloRings: THREE.Mesh[] = [];
    const ringZ = [0.68, -0.57, -1.66];
    const ringScale = [1.02, 0.74, 0.56];
    for (let r = 0; r < 3; r++) {
      const hr = new THREE.Mesh(this.spearHaloTorusGeo, spearHaloRingMat);
      hr.position.z = ringZ[r];
      hr.scale.setScalar(ringScale[r]);
      hr.renderOrder = 18;
      spearGroup.add(hr);
      spearHaloRings.push(hr);
    }

    spearGroup.add(
      bladeCoreMesh,
      shaftCoreMesh,
      bronzeBandTop,
      bronzeBandBot,
      pommelGemMesh,
      skullEyeL,
      skullEyeR,
      sheathMesh,
      swirlAuraMesh,
    );

    // Pre-align spear & seal immediately toward target chest so frame-0 spawn has zero angular snap
    const initAnchor = _pos.set(
      casterOrigin.x + forward.x * 0.45,
      groundY + 2.35,
      casterOrigin.z + forward.z * 0.45,
    );
    _chestTarget.set(impactPos.x, impactPos.y + 0.90, impactPos.z);
    _dir.subVectors(_chestTarget, initAnchor);
    if (_dir.lengthSq() < 0.001) _dir.copy(forward);
    _dir.normalize();
    _targetQuat.setFromUnitVectors(_zFwd, _dir);
    spearGroup.quaternion.copy(_targetQuat);

    // Curved 3D trajectory wake ribbon trailing seamlessly behind the flying spear
    const wakeRibbonGeo = createDynamicRibbonGeo(WAKE_RIBBON_SEGS);
    const wakeRibbonMat = createSoftRibbonMat(0x2e1065, 0x9333ea, 0xf3e8ff);
    const wakeRibbonMesh = new THREE.Mesh(wakeRibbonGeo, wakeRibbonMat);
    wakeRibbonMesh.frustumCulled = false;
    wakeRibbonMesh.visible = false;
    wakeRibbonMesh.renderOrder = 16;
    root.add(wakeRibbonMesh);

    const wakeHistory: THREE.Vector3[] = [];
    for (let w = 0; w <= WAKE_RIBBON_SEGS; w++) {
      wakeHistory.push(initAnchor.clone());
    }

    const spearShaderMats = [
      spearFresnelMat,
      spearSheathMat,
      spearHaloRingMat,
      sealTorusRim.material as THREE.ShaderMaterial,
    ];
    const spearStdMats = [spearObsidianMat, spearLeatherMat, spearBronzeMat, spearGemMat];

    // 3. Caster Right-Hand Orb Aura
    const casterOrbAura = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.violetGlowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    casterOrbAura.scale.setScalar(1.32);
    casterOrbAura.renderOrder = 17;
    root.add(casterOrbAura);

    // 4. 3D Impact Crater, Obsidian-Violet Pillar & Blast Dome
    const impactRoot = new THREE.Group();
    impactRoot.position.copy(impactPos);
    root.add(impactRoot);

    const craterFloorGlow = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.softShadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    craterFloorGlow.position.y = 0.03;
    craterFloorGlow.renderOrder = 5;

    const craterRuneFissure = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.craterFissureTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    craterRuneFissure.position.y = 0.05;
    craterRuneFissure.renderOrder = 7;

    const impactDome = new THREE.Mesh(
      this.sharedSphereGeo,
      createFresnelVoidShellMat(0x1e0638, 0x9333ea, 0xf3e8ff, {
        power: 2.3,
        rimBoost: 0.92,
        additive: true,
      }),
    );
    impactDome.position.y = 0.4;
    impactDome.renderOrder = 14;

    const firePillarOuter = new THREE.Mesh(
      this.sharedPillarGeo,
      createSoftMistCylMat(this.darkFlameTex, 0x4c1d95, true),
    );
    firePillarOuter.position.y = 0.05;
    firePillarOuter.scale.set(2.3, 6.2, 2.3);
    firePillarOuter.renderOrder = 13;

    const firePillarInner = new THREE.Mesh(
      this.sharedPillarGeo,
      createSoftMistCylMat(this.darkFlameTex, 0x9333ea, true),
    );
    firePillarInner.position.y = 0.05;
    firePillarInner.scale.set(1.3, 7.2, 1.3);
    firePillarInner.renderOrder = 15;

    const impactShockOuter = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0x7e22ce, 0xe9d5ff, true),
    );
    impactShockOuter.position.y = 0.09;
    impactShockOuter.renderOrder = 12;

    const impactShockInner = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0xa855f7, 0xf3e8ff, true),
    );
    impactShockInner.position.y = 0.11;
    impactShockInner.renderOrder = 13;

    const craterSpriteMat = createMageSpriteSheetMat(this.sheetTex, {
      additive: true,
      darkHex: 0x2e1065,
      midHex: 0x9333ea,
      coreHex: 0xf3e8ff,
      preserveDarkCores: false,
      coreBoost: 0.72,
      saturationBoost: 1.24,
      haloStrength: 0.22,
      warpAmp: 0.005,
      edgePadX: 0.075,
      edgePadY: 0.075,
      maxRgb: 0.90,
      disableGrazingFade: true,
    });
    const craterSpriteEcho = new THREE.Mesh(this.sharedGroundShellGeo, craterSpriteMat);
    craterSpriteEcho.position.y = 0.12;
    craterSpriteEcho.renderOrder = 14;

    const impSpriteH = 6.2;
    const impactSpriteRig = createVolumetricSpriteRig(
      this.sharedShellGeo,
      this.sheetTex,
      impSpriteH * MAGE_CELL_ASPECT,
      impSpriteH,
      {
        darkHex: 0x1e0638,
        midHex: 0x9333ea,
        coreHex: 0xf3e8ff,
        preserveDarkCores: true,
      },
    );
    impactSpriteRig.group.position.y = 2.65;

    impactRoot.add(
      craterFloorGlow,
      craterRuneFissure,
      craterSpriteEcho,
      impactDome,
      firePillarOuter,
      firePillarInner,
      impactShockOuter,
      impactShockInner,
      impactSpriteRig.group,
    );

    // 5. 10 Volumetric 3D Cross-Ribbon Branched Lightning Bolts
    const bolts: THREE.Mesh[] = [];
    const boltMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < BOLT_COUNT; i++) {
      const geo = createVolumetricBoltGeo();
      const mat = createVolumetricBoltMat(i % 2 === 0 ? 0xa855f7 : 0x7e22ce, 0xf3e8ff);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 19;
      root.add(mesh);
      bolts.push(mesh);
      boltMats.push(mat);
    }

    // 6. Scene-Harmonized Pooled Lights
    const spearLight = new PooledVfxLight(0x9333ea, 0, this.quality !== 'low' ? 12 : 0, 1.9);
    const impactLight = new PooledVfxLight(0xa855f7, 0, this.quality === 'high' ? 14 : 0, 1.9);
    impactLight.position.copy(impactPos).add(new THREE.Vector3(0, 1.6, 0));
    root.add(spearLight, impactLight);

    // 7. Rising Amethyst Embers & Obsidian Sparks
    const emberCount = this.quality === 'high' ? 96 : this.quality === 'medium' ? 56 : 26;
    const emberMat = new THREE.MeshBasicMaterial({
      map: this.violetGlowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const emberMesh = new THREE.InstancedMesh(this.sharedEmberGeo, emberMat, emberCount);
    emberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    emberMesh.frustumCulled = false;
    emberMesh.renderOrder = 18;
    root.add(emberMesh);

    const emberSeeds = new Float32Array(emberCount * 4);
    for (let i = 0; i < emberCount; i++) {
      emberSeeds[i * 4 + 0] = Math.random() * Math.PI * 2;
      emberSeeds[i * 4 + 1] = 0.4 + Math.random() * 4.8;
      emberSeeds[i * 4 + 2] = 0.8 + Math.random() * 1.1;
      emberSeeds[i * 4 + 3] = Math.random();
    }

    const cast: ActiveSpearCast = {
      options,
      casterOrigin,
      impactPos,
      smoothedTarget: impactPos.clone(),
      launchStart: initAnchor.clone(),
      launchCtrl: initAnchor.clone().lerp(impactPos, 0.5).add(new THREE.Vector3(0, 0.4, 0)),
      launchEnd: impactPos.clone().add(new THREE.Vector3(0, 0.52, 0)),
      impactDir: _dir.clone(),
      launchLocked: false,
      spearInitAligned: true,
      groundY,
      aimYaw,
      forward,
      elapsed: 0,
      flags: {
        sealAudio: false,
        manifestAudio: false,
        throwAudio: false,
        pierceHit: false,
        impactHit: false,
        emberAudio: false,
      },
      root,
      sealGroup,
      sealCoreDisc,
      sealRuneOuter,
      sealRuneInner,
      sealTorusRim,
      sealSpriteRig,
      spearGroup,
      spearArtBaseMat,
      spearArtEnergyMat,
      spearShaderMats,
      spearStdMats,
      spearHaloRings,
      wakeRibbonMesh,
      wakeRibbonGeo,
      wakeRibbonMat,
      wakeHistory,
      casterOrbAura,
      impactRoot,
      craterFloorGlow,
      craterRuneFissure,
      craterSpriteEcho,
      craterSpriteMat,
      impactSpriteRig,
      impactDome,
      firePillarOuter,
      firePillarInner,
      impactShockOuter,
      impactShockInner,
      bolts,
      boltMats,
      spearLight,
      impactLight,
      emberMesh,
      emberCount,
      emberSeeds,
      motionState: {
        phase: 'summon_seal',
        levitateY: 0,
        aimYaw,
        isIFrame: true,
      },
    };

    this.activeCasts.push(cast);
  }

  public update(rawDt: number, camera?: THREE.Camera): void {
    if (this.activeCasts.length === 0) return;
    const dt = Math.min(0.05, Math.max(0, rawDt));
    if (camera) camera.getWorldPosition(_camPos);

    for (let i = this.activeCasts.length - 1; i >= 0; i--) {
      const cast = this.activeCasts[i];
      cast.elapsed += dt;
      const t = cast.elapsed;

      if (t >= MAGE_LV40_DURATION) {
        cast.motionState.phase = 'embers_fade';
        cast.motionState.levitateY = 0;
        cast.motionState.isIFrame = false;
        cast.options.onMotion?.(cast.motionState);
        cast.options.onComplete?.();
        this.cleanupCast(cast);
        this.activeCasts.splice(i, 1);
        continue;
      }

      if (cast.options.caster) {
        const live = resolveVecOrPos(cast.options.caster, cast.casterOrigin);
        if (cast.options.getGroundY) {
          cast.groundY = cast.options.getGroundY(live.x, live.z, cast.groundY + 1.5);
        }
        cast.casterOrigin.set(live.x, cast.groundY, live.z);
      }

      // Smooth damped tracking toward live target before launch lock at t = 1.60s
      if (!cast.launchLocked && t < 1.60 && cast.options.trackedTarget && cast.options.trackedTarget.state !== 'dead') {
        const tx = cast.options.trackedTarget.position.x;
        const tz = cast.options.trackedTarget.position.z;
        const tGroundY = cast.options.getGroundY
          ? cast.options.getGroundY(tx, tz, cast.options.trackedTarget.position.y + 1.5)
          : cast.impactPos.y;
        cast.impactPos.set(tx, tGroundY, tz);
      }
      if (!cast.launchLocked) {
        const followRate = 1 - Math.exp(-14.0 * dt);
        cast.smoothedTarget.lerp(cast.impactPos, followRate);
        cast.impactRoot.position.copy(cast.smoothedTarget);
        cast.impactLight.position.set(cast.smoothedTarget.x, cast.smoothedTarget.y + 1.6, cast.smoothedTarget.z);

        const dx = cast.smoothedTarget.x - cast.casterOrigin.x;
        const dz = cast.smoothedTarget.z - cast.casterOrigin.z;
        if (dx * dx + dz * dz > 0.16) {
          const desiredYaw = Math.atan2(dx, dz);
          cast.aimYaw = dampAngle(cast.aimYaw, desiredYaw, 14.0, dt);
          cast.forward.set(Math.sin(cast.aimYaw), 0, Math.cos(cast.aimYaw)).normalize();
        }
      }

      const riseW = smoothstep01(0.05, 0.72, t);
      const landW = 1 - smoothstep01(3.12, 3.92, t);
      const levY = riseW * landW * 1.05 + (t > 0.7 && t < 3.2 ? Math.sin(t * 1.8) * 0.015 : 0);

      let phase: MageLv40BeatKind = 'summon_seal';
      if (t >= 3.20) phase = 'embers_fade';
      else if (t >= 2.40) phase = 'impact_burst';
      else if (t >= 1.60) phase = 'spear_throw';
      else if (t >= 0.80) phase = 'spear_manifest';

      cast.motionState.phase = phase;
      cast.motionState.levitateY = Math.max(0, levY);
      cast.motionState.aimYaw = cast.aimYaw;
      cast.motionState.isIFrame = t >= 0.15 && t <= 2.95;
      cast.options.onMotion?.(cast.motionState);

      const overheadPos = _pos.set(
        cast.casterOrigin.x + cast.forward.x * 0.45,
        cast.groundY + levY + 2.35,
        cast.casterOrigin.z + cast.forward.z * 0.45,
      );
      _chestTarget.set(cast.smoothedTarget.x, cast.smoothedTarget.y + 0.88, cast.smoothedTarget.z);
      _dir.subVectors(_chestTarget, overheadPos);
      if (_dir.lengthSq() < 0.001) _dir.copy(cast.forward);
      _dir.normalize();

      // Lock direct spear flight trajectory cleanly at t = 1.60s aimed straight into the target
      if (!cast.launchLocked && t >= 1.60) {
        cast.launchLocked = true;
        cast.impactPos.copy(cast.smoothedTarget);
        cast.launchStart.copy(overheadPos).addScaledVector(_dir, -0.35);
        cast.launchEnd.set(cast.impactPos.x, cast.impactPos.y + 0.52, cast.impactPos.z);
        cast.launchCtrl
          .copy(cast.launchStart)
          .lerp(cast.launchEnd, 0.5);
        cast.launchCtrl.y += 0.28; // Tight ballistic dive arc straight into target
        cast.impactDir.subVectors(cast.launchEnd, cast.launchCtrl).normalize();
        if (cast.impactDir.lengthSq() < 0.001) cast.impactDir.copy(_dir);
        for (let w = 0; w <= WAKE_RIBBON_SEGS; w++) {
          cast.wakeHistory[w].copy(cast.launchStart);
        }
      }

      if (!cast.flags.sealAudio && t >= 0.05) {
        cast.flags.sealAudio = true;
        cast.options.onAudioBeat?.('summon_seal');
      }
      if (!cast.flags.manifestAudio && t >= 0.82) {
        cast.flags.manifestAudio = true;
        cast.options.onAudioBeat?.('spear_manifest');
      }
      if (!cast.flags.throwAudio && t >= 1.60) {
        cast.flags.throwAudio = true;
        cast.options.onAudioBeat?.('spear_throw');
        cast.options.onCameraShake?.(0.08);
      }
      if (!cast.flags.pierceHit && t >= 1.98) {
        cast.flags.pierceHit = true;
        const midLine = cast.launchStart.clone().lerp(cast.launchEnd, 0.52);
        midLine.y = cast.options.getGroundY ? cast.options.getGroundY(midLine.x, midLine.z, midLine.y) : cast.impactPos.y;
        cast.options.onHit?.({
          kind: 'line_pierce',
          origin: cast.casterOrigin.clone(),
          center: midLine,
          direction: cast.forward.clone(),
          radius: 2.8,
          damageMultiplier: 1.8,
          knockdown: false,
          burnSec: 0,
          isCritical: false,
        });
      }
      if (!cast.flags.impactHit && t >= 2.40) {
        cast.flags.impactHit = true;
        cast.options.onAudioBeat?.('impact_burst');
        cast.options.onCameraShake?.(0.16);
        cast.options.onHit?.({
          kind: 'spear_impact_burst',
          origin: cast.casterOrigin.clone(),
          center: cast.impactPos.clone(),
          direction: cast.forward.clone(),
          radius: 6.4,
          damageMultiplier: 4.2,
          knockdown: true,
          burnSec: 3.0,
          isCritical: true,
        });
      }
      if (!cast.flags.emberAudio && t >= 3.22) {
        cast.flags.emberAudio = true;
        cast.options.onAudioBeat?.('embers_fade');
      }

      // 1. 3D Layered Summoning Seal positioned cleanly behind the spear pommel
      const sealIn = smoothstep01(0.02, 0.44, t);
      const sealCloseU = t >= 1.60 ? THREE.MathUtils.clamp((t - 1.60) / 0.36, 0, 1) : 0;
      const sealOut = 1 - sealCloseU * sealCloseU;
      const sealOp = sealIn * sealOut;
      cast.sealGroup.visible = sealOp > 0.005;
      if (cast.sealGroup.visible) {
        const sealAnchor = cast.launchLocked ? cast.launchStart : overheadPos;
        const sealDir = cast.launchLocked ? cast.impactDir : _dir;
        const sealBack = _from.copy(sealAnchor).addScaledVector(sealDir, -2.75);
        cast.sealGroup.position.copy(sealBack);
        cast.sealGroup.lookAt(_chestTarget);
        cast.sealRuneOuter.rotation.z = t * (1.35 + sealCloseU * 3.0);
        cast.sealRuneInner.rotation.z = -t * (1.95 + sealCloseU * 4.0);
        const sealScale =
          (0.42 + easeOutCubic(THREE.MathUtils.clamp(t / 0.72, 0, 1)) * 0.74) *
          (1 - sealCloseU * 0.68) *
          (1 + 0.03 * Math.sin(t * 9.5));
        cast.sealGroup.scale.setScalar(sealScale);
        (cast.sealCoreDisc.material as THREE.MeshBasicMaterial).opacity = sealOp * 0.56;
        (cast.sealRuneOuter.material as THREE.MeshBasicMaterial).opacity = sealOp * (0.64 + 0.14 * Math.sin(t * 10.0));
        (cast.sealRuneInner.material as THREE.MeshBasicMaterial).opacity = sealOp * (0.68 + 0.14 * Math.cos(t * 11.0));
        (cast.sealTorusRim.material as THREE.ShaderMaterial).uniforms.uOpacity.value = sealOp * 0.70;
        (cast.sealTorusRim.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

        const sealFrame = t < 0.80 ? (t / 0.80) * 15.0 : 16.0 + THREE.MathUtils.clamp((t - 0.80) / 0.80, 0, 1) * 15.0;
        cast.sealSpriteRig.group.position.copy(sealBack).addScaledVector(sealDir, 0.35);
        updateVolumetricSpriteRig(
          cast.sealSpriteRig,
          sealFrame,
          0,
          31,
          sealOp * 0.72,
          0.72 + easeOutCubic(THREE.MathUtils.clamp(t / 0.80, 0, 1)) * 0.22,
          t,
          camera,
          camera ? _camPos : undefined,
        );
      } else {
        cast.sealSpriteRig.group.visible = false;
      }

      // 2. High-Craft 6603.png + 3D Core Spear emerging from seal -> piercing straight into target -> brief embed
      const spearIn = smoothstep01(0.76, 1.16, t);
      const spearFlightU = t >= 1.60 ? THREE.MathUtils.clamp((t - 1.60) / 0.78, 0, 1) : 0;
      const spearOut = 1 - smoothstep01(2.44, 2.74, t);
      const spearOp = spearIn * spearOut;
      cast.spearGroup.visible = spearOp > 0.005;

      if (cast.spearGroup.visible) {
        if (cast.launchLocked) {
          if (t < 2.38) {
            const flyEase = spearFlightU * spearFlightU * (0.30 + 0.70 * spearFlightU);
            evalQuadraticBezier(cast.launchStart, cast.launchCtrl, cast.launchEnd, flyEase, _spearPos);
            const nextEase = Math.min(1, flyEase + 0.035);
            evalQuadraticBezier(cast.launchStart, cast.launchCtrl, cast.launchEnd, nextEase, _nextPos);
            _tangent.subVectors(_nextPos, _spearPos);
            if (_tangent.lengthSq() < 1e-5) _tangent.subVectors(cast.launchEnd, cast.launchStart);
            _tangent.normalize();
            _dir.copy(_tangent);
          } else {
            // Embed tip firmly into target impact crater during initial detonation flash
            _dir.copy(cast.impactDir);
            _spearPos.copy(cast.launchEnd).addScaledVector(_dir, -1.25);
          }
        } else {
          // Emerge smoothly forward through the summoning portal center aimed at _chestTarget
          const emergeOffset = -1.65 * (1 - easeOutCubic(THREE.MathUtils.clamp((t - 0.76) / 0.56, 0, 1)));
          const pullback =
            t >= 1.44 && t < 1.60 ? Math.sin(((t - 1.44) / 0.16) * Math.PI * 0.5) * -0.42 : 0;
          _spearPos.copy(overheadPos).addScaledVector(_dir, emergeOffset + pullback);
        }

        cast.spearGroup.position.copy(_spearPos);
        _targetQuat.setFromUnitVectors(_zFwd, _dir);
        if (!cast.spearInitAligned) {
          cast.spearGroup.quaternion.copy(_targetQuat);
          cast.spearInitAligned = true;
        } else if (cast.launchLocked) {
          cast.spearGroup.quaternion.slerp(_targetQuat, 1 - Math.exp(-30 * dt));
        } else {
          cast.spearGroup.quaternion.slerp(_targetQuat, 1 - Math.exp(-16 * dt));
        }
        // Subtle stabilizing roll keep skull & cross-wings stately while aimed straight at target
        if (!cast.launchLocked) {
          cast.spearGroup.rotateZ(Math.sin(t * 2.4) * 0.16);
        }

        const spearScale =
          (0.86 + 0.22 * easeOutCubic(spearIn)) *
          (1 + (t < 2.38 ? spearFlightU * 0.08 : 0.08)) *
          (1 + 0.015 * Math.sin(t * 10.0));
        cast.spearGroup.scale.setScalar(spearScale);

        for (let r = 0; r < cast.spearHaloRings.length; r++) {
          cast.spearHaloRings[r].rotation.z = t * (r % 2 === 0 ? 3.8 : -3.8);
          cast.spearHaloRings[r].rotation.x = Math.sin(t * 3.2 + r) * 0.2;
        }

        cast.spearArtBaseMat.uniforms.uOpacity.value = spearOp * 0.96;
        cast.spearArtBaseMat.uniforms.uTime.value = t;
        cast.spearArtEnergyMat.uniforms.uOpacity.value = spearOp * (0.58 + spearFlightU * 0.22);
        cast.spearArtEnergyMat.uniforms.uTime.value = t;

        for (const m of cast.spearShaderMats) {
          if (m.uniforms.uOpacity) m.uniforms.uOpacity.value = spearOp * 0.62;
          if (m.uniforms.uTime) m.uniforms.uTime.value = t;
          if (m.uniforms.uScrollY) m.uniforms.uScrollY.value = -t * 2.8;
        }
        for (const sm of cast.spearStdMats) {
          sm.opacity = spearOp * 0.95;
        }
      }

      // Curved 3D Flight Wake Ribbon trailing behind the thrown spear
      const wakeOp = spearFlightU > 0.01 && t < 2.50 ? Math.sin(Math.min(1, spearFlightU) * Math.PI) * spearOut : 0;
      cast.wakeRibbonMesh.visible = wakeOp > 0.008;
      if (cast.wakeRibbonMesh.visible) {
        const tailPos = _from.copy(_spearPos).addScaledVector(_dir, -2.1);
        for (let w = 0; w < WAKE_RIBBON_SEGS; w++) {
          cast.wakeHistory[w].copy(cast.wakeHistory[w + 1]);
        }
        cast.wakeHistory[WAKE_RIBBON_SEGS].copy(tailPos);
        updateDynamicCurveRibbon(cast.wakeRibbonGeo, cast.wakeHistory, 0.50, 0.06);
        cast.wakeRibbonMat.uniforms.uOpacity.value = wakeOp * 0.68;
        cast.wakeRibbonMat.uniforms.uTime.value = t;
      }

      // 3. Caster Orb World Glow
      const haloOp = smoothstep01(0.05, 0.45, t) * (1 - smoothstep01(3.10, 3.88, t));
      if (cast.options.getOrbWorldPos) {
        cast.options.getOrbWorldPos(_pos);
        cast.casterOrbAura.position.copy(_pos);
      } else {
        cast.casterOrbAura.position.set(cast.casterOrigin.x, cast.groundY + levY + 1.25, cast.casterOrigin.z);
      }
      if (camera) cast.casterOrbAura.lookAt(_camPos);
      cast.casterOrbAura.scale.setScalar(1.25 + Math.sin(t * 10.0) * 0.14);
      (cast.casterOrbAura.material as THREE.MeshBasicMaterial).opacity = haloOp * 0.56;

      // 4. 3D Impact Detonation, Volcanic Pillar & Crater
      const impProg = t >= 2.38 ? THREE.MathUtils.clamp((t - 2.38) / 1.58, 0, 1) : 0;
      const impIn = smoothstep01(2.38, 2.48, t);
      const impFade = 1 - smoothstep01(3.15, 3.96, t);
      const impOp = impIn * impFade;
      cast.impactRoot.visible = impOp > 0.005;
      if (cast.impactRoot.visible) {
        const craterScale = (4.8 + easeOutCubic(Math.min(1, impProg * 2.2)) * 4.4) * (1 + 0.03 * Math.sin(t * 8.0));
        cast.craterFloorGlow.scale.setScalar(craterScale * 1.15);
        cast.craterRuneFissure.scale.setScalar(craterScale);
        (cast.craterFloorGlow.material as THREE.MeshBasicMaterial).opacity = impOp * 0.62;
        (cast.craterRuneFissure.material as THREE.MeshBasicMaterial).opacity = impOp * 0.68;

        const domeFade = 1 - smoothstep01(2.58, 3.28, t);
        cast.impactDome.visible = domeFade > 0.006;
        if (cast.impactDome.visible) {
          cast.impactDome.scale.setScalar(0.6 + easeOutCubic(Math.min(1, impProg * 2.6)) * 4.8);
          (cast.impactDome.material as THREE.ShaderMaterial).uniforms.uOpacity.value = impIn * domeFade * 0.72;
          (cast.impactDome.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
        }

        const pillarFade = 1 - smoothstep01(2.75, 3.60, t);
        const pillarH = (5.0 + easeOutCubic(Math.min(1, impProg * 3.0)) * 3.5) * (1 + 0.06 * Math.sin(t * 14.0));
        cast.firePillarOuter.scale.set(2.2, pillarH, 2.2);
        cast.firePillarOuter.rotation.y = t * 2.2;
        (cast.firePillarOuter.material as THREE.ShaderMaterial).uniforms.uOpacity.value = impIn * pillarFade * 0.56;
        (cast.firePillarOuter.material as THREE.ShaderMaterial).uniforms.uScrollY.value = -t * 1.85;

        cast.firePillarInner.scale.set(1.3, pillarH * 1.12, 1.3);
        cast.firePillarInner.rotation.y = -t * 3.1;
        (cast.firePillarInner.material as THREE.ShaderMaterial).uniforms.uOpacity.value = impIn * pillarFade * 0.68;
        (cast.firePillarInner.material as THREE.ShaderMaterial).uniforms.uScrollY.value = -t * 2.65;

        const sw1 = easeOutCubic(THREE.MathUtils.clamp((t - 2.38) / 0.95, 0, 1));
        cast.impactShockOuter.scale.setScalar(0.8 + sw1 * 6.8);
        (cast.impactShockOuter.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          impIn * (1 - smoothstep01(2.65, 3.45, t)) * 0.76;
        (cast.impactShockOuter.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

        const sw2 = easeOutCubic(THREE.MathUtils.clamp((t - 2.52) / 0.95, 0, 1));
        cast.impactShockInner.scale.setScalar(0.6 + sw2 * 5.4);
        (cast.impactShockInner.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          smoothstep01(2.52, 2.62, t) * (1 - smoothstep01(2.85, 3.65, t)) * 0.64;
        (cast.impactShockInner.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

        const impFrame = 48.0 + THREE.MathUtils.clamp((t - 2.38) / 1.60, 0, 1) * 31.0;
        const impSpriteOp = impOp * 0.86;
        updateVolumetricSpriteRig(
          cast.impactSpriteRig,
          impFrame,
          48,
          79,
          impSpriteOp,
          0.90 + easeOutCubic(Math.min(1, impProg * 2.2)) * 0.26,
          t,
          camera,
          camera ? _camPos : undefined,
        );
        const cfA = Math.min(79, Math.floor(impFrame));
        const cfB = Math.min(79, cfA + 1);
        cast.craterSpriteEcho.scale.set(craterScale * 0.92 * MAGE_CELL_ASPECT * 0.68, 1.0, craterScale * 0.92 * 0.68);
        cast.craterSpriteEcho.rotation.y = t * 0.55;
        cast.craterSpriteMat.uniforms.uFrameA.value = cfA;
        cast.craterSpriteMat.uniforms.uFrameB.value = cfB;
        cast.craterSpriteMat.uniforms.uBlend.value = impFrame - Math.floor(impFrame);
        cast.craterSpriteMat.uniforms.uOpacity.value = impOp * 0.54;
        cast.craterSpriteMat.uniforms.uTime.value = t;
      } else {
        cast.impactSpriteRig.group.visible = false;
      }

      // 5. 10 Volumetric 3D Cross-Ribbon Branched Lightning Bolts
      const chargeBoltAlpha =
        t >= 0.84 && t <= 1.88 ? smoothstep01(0.84, 1.06, t) * (1 - smoothstep01(1.68, 1.88, t)) * 0.62 : 0;
      const impBoltAlpha =
        t >= 2.38 && t <= 3.38 ? smoothstep01(2.38, 2.46, t) * (1 - smoothstep01(2.82, 3.38, t)) * 0.80 : 0;
      const boltAlpha = Math.max(chargeBoltAlpha, impBoltAlpha);
      const boltStep = Math.floor(t * 24);

      for (let b = 0; b < cast.bolts.length; b++) {
        const mesh = cast.bolts[b];
        mesh.visible = boltAlpha > 0.01;
        if (!mesh.visible) continue;

        const ang = (b / cast.bolts.length) * Math.PI * 2 + (boltStep % 5) * 0.22;
        if (t < 2.2) {
          _from.copy(_spearPos).addScaledVector(_dir, -1.9 + (b % 3) * 0.55);
          _to.copy(_spearPos).addScaledVector(_dir, 2.1 - (b % 2) * 0.45);
          _to.x += Math.cos(ang) * 0.52;
          _to.y += Math.sin(ang) * 0.52;
          _to.z += Math.sin(ang + 1.2) * 0.36;
        } else {
          const r = 3.2 + ((b * 5 + boltStep) % 4) * 0.72;
          _from.set(cast.impactPos.x, cast.impactPos.y + 0.4, cast.impactPos.z);
          _to.set(
            cast.impactPos.x + Math.cos(ang) * r,
            cast.impactPos.y + 0.6 + ((b + boltStep) % 4) * 1.15,
            cast.impactPos.z + Math.sin(ang) * r,
          );
        }
        populateVolumetricBoltGeo(
          mesh.geometry,
          _from,
          _to,
          BOLT_SEGS,
          0.34,
          0.058,
          2,
          boltStep * 0.41 + b * 1.3,
        );
        cast.boltMats[b].uniforms.uOpacity.value = boltAlpha * (0.70 + 0.22 * Math.sin(t * 28.0 + b));
      }

      // 6. Scene Lighting
      if (this.quality !== 'low') {
        cast.spearLight.position.copy(cast.spearGroup.visible ? _spearPos : overheadPos);
        cast.spearLight.intensity = spearOp * 1.9 + haloOp * 0.8;
        cast.impactLight.intensity = impOp * 2.4;
      } else {
        cast.spearLight.intensity = 0;
        cast.impactLight.intensity = 0;
      }

      // 7. Rising Crater Embers
      const emberAlpha = smoothstep01(0.20, 0.60, t) * (1 - smoothstep01(3.40, 3.96, t));
      (cast.emberMesh.material as THREE.MeshBasicMaterial).opacity = emberAlpha * 0.68;
      for (let e = 0; e < cast.emberCount; e++) {
        const a0 = cast.emberSeeds[e * 4 + 0];
        const r0 = cast.emberSeeds[e * 4 + 1];
        const spd = cast.emberSeeds[e * 4 + 2];
        const ph = cast.emberSeeds[e * 4 + 3];

        const baseAnchor = t >= 2.38 ? cast.impactPos : cast.casterOrigin;
        const baseFloorY = t >= 2.38 ? cast.impactPos.y : cast.groundY;
        const localT = t >= 2.38 ? t - 2.38 : t;
        const ang = a0 + localT * 1.25 * spd;
        const er = t >= 2.38 ? r0 * (0.5 + 0.6 * easeOutCubic(Math.min(1, localT * 1.1))) : 0.8 + r0 * 0.42;
        const ey = baseFloorY + 0.15 + ((ph + localT * 0.65 * spd) % 1) * (t >= 2.38 ? 5.2 : 3.2);

        _pos.set(baseAnchor.x + Math.cos(ang) * er, ey, baseAnchor.z + Math.sin(ang) * er);
        if (camera) {
          _dir.copy(_camPos).sub(_pos).normalize();
          _quat.setFromUnitVectors(_zFwd, _dir);
        } else {
          _quat.identity();
        }
        const sc = 0.50 + 0.58 * ph;
        _scale.set(sc, sc, sc);
        _mat4.compose(_pos, _quat, _scale);
        cast.emberMesh.setMatrixAt(e, _mat4);
      }
      cast.emberMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private cleanupCast(cast: ActiveSpearCast): void {
    this.scene.remove(cast.root);
    cast.spearLight.dispose();
    cast.impactLight.dispose();
    (cast.sealCoreDisc.material as THREE.Material).dispose();
    (cast.sealRuneOuter.material as THREE.Material).dispose();
    (cast.sealRuneInner.material as THREE.Material).dispose();
    disposeVolumetricSpriteRig(cast.sealSpriteRig);
    cast.spearArtBaseMat.dispose();
    cast.spearArtEnergyMat.dispose();
    for (const m of cast.spearShaderMats) m.dispose();
    for (const sm of cast.spearStdMats) sm.dispose();
    cast.wakeRibbonGeo.dispose();
    cast.wakeRibbonMat.dispose();
    (cast.casterOrbAura.material as THREE.Material).dispose();
    (cast.craterFloorGlow.material as THREE.Material).dispose();
    (cast.craterRuneFissure.material as THREE.Material).dispose();
    cast.craterSpriteMat.dispose();
    disposeVolumetricSpriteRig(cast.impactSpriteRig);
    (cast.impactDome.material as THREE.Material).dispose();
    (cast.firePillarOuter.material as THREE.Material).dispose();
    (cast.firePillarInner.material as THREE.Material).dispose();
    (cast.impactShockOuter.material as THREE.Material).dispose();
    (cast.impactShockInner.material as THREE.Material).dispose();
    for (let i = 0; i < cast.bolts.length; i++) {
      cast.bolts[i].geometry.dispose();
      cast.boltMats[i].dispose();
    }
    (cast.emberMesh.material as THREE.Material).dispose();
    cast.emberMesh.dispose();
  }

  public dispose(): void {
    for (const c of this.activeCasts) this.cleanupCast(c);
    this.activeCasts.length = 0;
    this.softShadowTex.dispose();
    this.violetGlowTex.dispose();
    this.demonicSealTex.dispose();
    this.pentagramSealTex.dispose();
    this.craterFissureTex.dispose();
    this.darkFlameTex.dispose();
    this.sharedQuadGeo.dispose();
    this.sharedShellGeo.dispose();
    this.sharedGroundShellGeo.dispose();
    this.sharedGroundGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedSphereGeo.dispose();
    this.sharedPillarGeo.dispose();
    this.sharedEmberGeo.dispose();
    this.spearArtFinGeo.dispose();
    this.spearHeadGeo.dispose();
    this.spearShaftGeo.dispose();
    this.spearBronzeBandGeo.dispose();
    this.spearPommelGeo.dispose();
    this.spearEyeGeo.dispose();
    this.spearSheathGeo.dispose();
    this.spearHaloTorusGeo.dispose();
  }
}
