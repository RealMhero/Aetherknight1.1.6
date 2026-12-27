import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import {
  KNIGHT_LV35_SHEET_META,
  KNIGHT_VFX_PALETTE,
  type KnightDebrisSystem,
  type KnightVfxQuality,
  type VolumetricArtCross,
  alignObjectToYaw,
  createCrescentEnergyShaderMat,
  createDynamicRibbonGeo,
  createKnightCraterDecalTexture,
  createKnightDebrisSystem,
  createKnightLightPillarMat,
  createKnightSheetShaderMat,
  createKnightSoftGlowPoolMat,
  createKnightSpriteQuadGeo,
  createSoftRibbonMat,
  createSoftTorusEnergyMat,
  createSwordWaveCrescentGeo,
  createVolumetricArtCross,
  createVolumetricBoltGeo,
  createVolumetricBoltMat,
  dampAngle,
  disposeKnightDebrisSystem,
  easeOutCubic,
  ensureKnightSheetLoaded,
  findNearestTargetInRadius,
  loadKnightSpriteSheetTexture,
  populateVolumetricBoltGeo,
  readHandLocalSafe,
  resolveVecOrPos,
  setKnightSheetFrame,
  smoothstep01,
  triggerKnightDebrisBurst,
  updateDynamicCurveRibbon,
  updateKnightDebrisSystem,
} from './knightVfxShared';

export const KNIGHT_LV35_SHEET_URL = '/assets/aistudio/1798027496547_eaab42bb.webp';

export const KNIGHT_LV35_DURATION = 2.65;
const MAX_SPARKS = 58;
const MAX_DEBRIS = 40;
const SLASH_RIBBON_SEGS = 14;
const HAND_BOLT_COUNT = 6;
const BOLT_SEGS = 10;
const LV35_MAX_TARGET_RADIUS = 5.0;

// Synchronized precisely to ds_ascension_upper arm-swing release peaks (1.62..2.38s)
const WAVE_LAUNCH_TIMES = [1.7, 1.94, 2.18] as const;

export type KnightLv35BeatKind =
  | 'cross_charge'
  | 'spread_arms'
  | 'right_slam'
  | 'left_cross_slam'
  | 'triple_wave';

export interface KnightLv35HitEvent {
  kind: 'right_slam' | 'left_cross_slam' | 'spinning_wave';
  waveIndex: number;
  center: THREE.Vector3;
  direction: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  stunSec: number;
  isCritical: boolean;
}

export interface KnightLv35MotionState {
  phase: KnightLv35BeatKind;
  aimYaw: number;
  isIFrame: boolean;
}

export interface PlayKnightLv35Options {
  caster: THREE.Vector3 | { position: THREE.Vector3 };
  targets?: Array<{ position: THREE.Vector3; state?: string }>;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  getLeftHandWorldPos?: (out: THREE.Vector3) => void;
  getRightHandWorldPos?: (out: THREE.Vector3) => void;
  onMotion?: (state: KnightLv35MotionState) => void;
  onHit?: (event: KnightLv35HitEvent) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: KnightLv35BeatKind, idx?: number) => void;
  onComplete?: () => void;
}

interface Wave3DShell {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  yaw: number;
  launched: boolean;
}

interface ActiveLv35Cast {
  options: PlayKnightLv35Options;
  casterPos: THREE.Vector3;
  groundY: number;
  aimYaw: number;
  forward: THREE.Vector3;
  rightSlamYaw: number;
  rightSlamForward: THREE.Vector3;
  leftSlamYaw: number;
  leftSlamForward: THREE.Vector3;
  elapsed: number;
  flags: {
    crossAudio: boolean;
    spreadAudio: boolean;
    rightSlamLock: boolean;
    rightSlamHit: boolean;
    leftSlamLock: boolean;
    leftSlamHit: boolean;
    waveHits: [boolean, boolean, boolean];
  };
  root: THREE.Group;
  // 3D volumetric crossed-plane artwork anchored to live Knight pose & facing yaw
  auraArt: VolumetricArtCross;
  auraMat: THREE.ShaderMaterial;
  swordArt: VolumetricArtCross;
  swordMat: THREE.ShaderMaterial;
  pillarArt: VolumetricArtCross;
  pillarMat: THREE.ShaderMaterial;
  tornadoArt: VolumetricArtCross;
  tornadoMat: THREE.ShaderMaterial;
  wavesArt: VolumetricArtCross;
  wavesMat: THREE.ShaderMaterial;
  craterFlatArt: THREE.Mesh;
  craterFlatMat: THREE.ShaderMaterial;
  // True 3D directional geometry locked to Knight hands & swing vectors
  chargeHalo: THREE.Mesh;
  chargeHaloMat: THREE.ShaderMaterial;
  tornadoRingGold: THREE.Mesh;
  tornadoRingGoldMat: THREE.ShaderMaterial;
  tornadoRingCyan: THREE.Mesh;
  tornadoRingCyanMat: THREE.ShaderMaterial;
  slamPillarVol: THREE.Mesh;
  slamPillarVolMat: THREE.ShaderMaterial;
  craterDecal: THREE.Mesh;
  craterDecalMat: THREE.MeshBasicMaterial;
  rightSlamRibbon: THREE.Mesh;
  rightSlamRibbonGeo: THREE.BufferGeometry;
  rightSlamRibbonMat: THREE.ShaderMaterial;
  rightSlamPts: THREE.Vector3[];
  leftSlamRibbon: THREE.Mesh;
  leftSlamRibbonGeo: THREE.BufferGeometry;
  leftSlamRibbonMat: THREE.ShaderMaterial;
  leftSlamPts: THREE.Vector3[];
  waveShells: Wave3DShell[];
  handBolts: THREE.Mesh[];
  handBoltGeos: THREE.BufferGeometry[];
  handBoltMats: THREE.ShaderMaterial[];
  debris: KnightDebrisSystem;
  // Ground bounce glow pools + dynamic light + sparks
  groundGlow: THREE.Mesh;
  groundGlowMat: THREE.ShaderMaterial;
  waveFloorGlow: THREE.Mesh;
  waveFloorGlowMat: THREE.ShaderMaterial;
  sparks: THREE.Points;
  sparkGeo: THREE.BufferGeometry;
  sparkMat: THREE.PointsMaterial;
  sparkBasePos: Float32Array;
  sparkPhase: Float32Array;
  pointLight: PooledVfxLight;
  motionState: KnightLv35MotionState;
}

const _tmpVec = new THREE.Vector3();
const _tmpWorld = new THREE.Vector3();
const _handL = new THREE.Vector3();
const _handR = new THREE.Vector3();
const _handMid = new THREE.Vector3();
const _fallbackL = new THREE.Vector3(0.42, 1.32, 0.55);
const _fallbackR = new THREE.Vector3(-0.42, 1.32, 0.55);
const _boltStart = new THREE.Vector3();
const _boltEnd = new THREE.Vector3();

/**
 * Knight Lv.35 Cross-Slash & Triple Wave — TRUE 3D Directional Artwork Hybrid:
 * - Every painted artwork layer from the 8x10 reference sheet is mounted across intersecting 3D depth planes
 *   aligned strictly to the Knight's actual facing/slam direction (NEVER flat sideways billboarding!).
 * - Live left/right hand sockets anchor the X-charge lightning, torso halo, and both slam swing ribbons.
 * - 3 forward-pointing 3D crescent wave shells travel strictly along the Knight's release vector alongside
 *   the painted 1->2->3 stacked wave artwork, backed by tumbling 3D basalt crater debris & PointLight.
 */
export class KnightLv35CrossVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: KnightVfxQuality;
  private readonly casts: ActiveLv35Cast[] = [];
  private readonly sheetTex: THREE.Texture;
  private readonly craterTex: THREE.CanvasTexture;

  private readonly sharedFloorGeo: THREE.PlaneGeometry;
  private readonly sharedUprightAuraGeo: THREE.PlaneGeometry;
  private readonly sharedSwordGeo: THREE.PlaneGeometry;
  private readonly sharedPillarArtGeo: THREE.PlaneGeometry;
  private readonly sharedWavesArtGeo: THREE.PlaneGeometry;
  private readonly sharedFlatCraterGeo: THREE.PlaneGeometry;
  private readonly sharedHaloGeo: THREE.TorusGeometry;
  private readonly sharedVolPillarGeo: THREE.CylinderGeometry;
  private readonly sharedWaveCrescentGeo: THREE.BufferGeometry;
  private readonly sharedRockGeo: THREE.DodecahedronGeometry;

  constructor(scene: THREE.Scene, quality: KnightVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sheetTex = loadKnightSpriteSheetTexture(KNIGHT_LV35_SHEET_URL);
    this.craterTex = createKnightCraterDecalTexture('rgba(251, 191, 36, 0.85)');

    const asp = KNIGHT_LV35_SHEET_META.aspect;
    this.sharedFloorGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedFloorGeo.rotateX(-Math.PI / 2);

    this.sharedUprightAuraGeo = createKnightSpriteQuadGeo(4.4 * asp, 4.4, true);
    this.sharedSwordGeo = createKnightSpriteQuadGeo(3.4 * asp, 3.4, false);
    this.sharedPillarArtGeo = createKnightSpriteQuadGeo(5.8 * asp, 5.8, true);
    this.sharedWavesArtGeo = createKnightSpriteQuadGeo(5.0 * asp, 5.0, true);
    this.sharedFlatCraterGeo = new THREE.PlaneGeometry(5.6, 5.6);
    this.sharedFlatCraterGeo.rotateX(-Math.PI / 2);

    this.sharedHaloGeo = new THREE.TorusGeometry(1.15, 0.085, 10, 48);
    this.sharedVolPillarGeo = new THREE.CylinderGeometry(0.42, 0.95, 7.2, 20, 1, true);
    this.sharedWaveCrescentGeo = createSwordWaveCrescentGeo(0.75, 1.95, Math.PI * 0.92, 28, 0.22);
    this.sharedRockGeo = new THREE.DodecahedronGeometry(0.18, 0);
  }

  public setQuality(q: KnightVfxQuality): void {
    this.quality = q;
  }

  public hasActiveVfx(): boolean {
    return this.casts.length > 0;
  }

  public playKnightSkill35(options: PlayKnightLv35Options): void {
    ensureKnightSheetLoaded(this.sheetTex);
    const casterPos = resolveVecOrPos(options.caster, new THREE.Vector3());
    const groundY = options.getGroundY
      ? options.getGroundY(casterPos.x, casterPos.z, casterPos.y)
      : options.groundY ?? casterPos.y;

    let aimYaw = options.aimYaw ?? 0;
    const initTarget = findNearestTargetInRadius(
      casterPos,
      LV35_MAX_TARGET_RADIUS,
      options.trackedTarget,
      options.targets,
    );
    if (initTarget) {
      const dx = initTarget.position.x - casterPos.x;
      const dz = initTarget.position.z - casterPos.z;
      if (dx * dx + dz * dz > 0.04) aimYaw = Math.atan2(dx, dz);
    }

    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw));
    const root = new THREE.Group();
    root.position.set(casterPos.x, groundY, casterPos.z);
    this.scene.add(root);

    // 1. Volumetric 3D crossed-plane painted aura (f3..f15 & f40..f45)
    const auraMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV35_SHEET_META, {
      additive: true,
      stripKnight: 1.0,
      maskCenter: [0.5, 0.44],
      maskRadii: [0.14, 0.3],
      maskStrength: 0.78,
      edgeFeather: 0.08,
      bottomFeather: 0.04,
      brightness: 1.15,
      contrast: 1.06,
    });
    const auraArt = createVolumetricArtCross(this.sharedUprightAuraGeo, auraMat, [0, 0.65, -0.65], 14);
    auraArt.group.visible = false;
    root.add(auraArt.group);

    // 2. Giant painted dual-tone greatsword (pure art f17) plunging forward along Knight slam vector
    const swordMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV35_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      edgeFeather: 0.06,
      bottomFeather: 0.02,
      brightness: 1.14,
    });
    setKnightSheetFrame(swordMat, 17, 17, 17);
    const swordArt = createVolumetricArtCross(this.sharedSwordGeo, swordMat, [0, 0.48], 16);
    swordArt.group.visible = false;
    root.add(swordArt.group);

    // 3. Pure painted Gold -> Cyan Vertical Crater Pillar + Debris (f25..f30) in 3D crossed planes
    const pillarMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV35_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      edgeFeather: 0.09,
      bottomFeather: 0.05,
      brightness: 1.12,
      contrast: 1.05,
    });
    const pillarArt = createVolumetricArtCross(this.sharedPillarArtGeo, pillarMat, [0, 0.62, -0.62], 14);
    pillarArt.group.visible = false;
    root.add(pillarArt.group);

    // True 3D volumetric light column inside the painted pillar for overhead depth
    const slamPillarVolMat = createKnightLightPillarMat(
      KNIGHT_VFX_PALETTE.goldBright,
      KNIGHT_VFX_PALETTE.goldCore,
    );
    slamPillarVolMat.uniforms.uAltOuter.value.setHex(KNIGHT_VFX_PALETTE.cyanBright);
    const slamPillarVol = new THREE.Mesh(this.sharedVolPillarGeo, slamPillarVolMat);
    slamPillarVol.visible = false;
    slamPillarVol.renderOrder = 15;
    root.add(slamPillarVol);

    // 4. Grounded painted crater crack & lightning + dark scorched soil decal
    const craterFlatMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV35_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      cropUv: [0.16, 0.02, 0.84, 0.42],
      ovalFeather: 0.36,
      edgeFeather: 0.08,
      bottomFeather: 0.08,
      brightness: 1.08,
    });
    const craterFlatArt = new THREE.Mesh(this.sharedFlatCraterGeo, craterFlatMat);
    craterFlatArt.position.y = 0.05;
    craterFlatArt.visible = false;
    craterFlatArt.renderOrder = 4;
    root.add(craterFlatArt);

    const craterDecalMat = new THREE.MeshBasicMaterial({
      map: this.craterTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const craterDecal = new THREE.Mesh(this.sharedFlatCraterGeo, craterDecalMat);
    craterDecal.position.y = 0.04;
    craterDecal.visible = false;
    craterDecal.renderOrder = 3;
    root.add(craterDecal);

    // 5. Horizontal 3D charge halo & dual-tone swirling tornado torus rings around Knight waist
    const chargeHaloMat = createSoftTorusEnergyMat(
      KNIGHT_VFX_PALETTE.goldBright,
      KNIGHT_VFX_PALETTE.cyanCore,
      true,
    );
    const chargeHalo = new THREE.Mesh(this.sharedHaloGeo, chargeHaloMat);
    chargeHalo.visible = false;
    chargeHalo.renderOrder = 15;
    root.add(chargeHalo);

    const tornadoMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV35_SHEET_META, {
      additive: true,
      stripKnight: 1.0,
      maskCenter: [0.5, 0.42],
      maskRadii: [0.13, 0.32],
      maskStrength: 0.8,
      edgeFeather: 0.08,
      bottomFeather: 0.04,
      brightness: 1.18,
    });
    const tornadoArt = createVolumetricArtCross(this.sharedUprightAuraGeo, tornadoMat, [0, 0.72, -0.72], 14);
    tornadoArt.group.visible = false;
    root.add(tornadoArt.group);

    const tornadoRingGoldMat = createSoftTorusEnergyMat(
      KNIGHT_VFX_PALETTE.goldMid,
      KNIGHT_VFX_PALETTE.goldCore,
      true,
    );
    const tornadoRingGold = new THREE.Mesh(this.sharedHaloGeo, tornadoRingGoldMat);
    tornadoRingGold.visible = false;
    tornadoRingGold.renderOrder = 15;
    root.add(tornadoRingGold);

    const tornadoRingCyanMat = createSoftTorusEnergyMat(
      KNIGHT_VFX_PALETTE.cyanMid,
      KNIGHT_VFX_PALETTE.iceWhite,
      true,
    );
    const tornadoRingCyan = new THREE.Mesh(this.sharedHaloGeo, tornadoRingCyanMat);
    tornadoRingCyan.visible = false;
    tornadoRingCyan.renderOrder = 15;
    root.add(tornadoRingCyan);

    // 6. Directional 3D painted 1->2->3 stacked waves (f58..f68) + 3 true 3D forward crescent shells
    const wavesMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV35_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      edgeFeather: 0.09,
      bottomFeather: 0.05,
      brightness: 1.12,
      contrast: 1.05,
    });
    const wavesArt = createVolumetricArtCross(this.sharedWavesArtGeo, wavesMat, [0, 0.56, -0.56], 15);
    wavesArt.group.visible = false;
    root.add(wavesArt.group);

    const waveShells: Wave3DShell[] = [];
    for (let i = 0; i < 3; i++) {
      const mat = createCrescentEnergyShaderMat(
        i === 2 ? KNIGHT_VFX_PALETTE.goldBright : KNIGHT_VFX_PALETTE.cyanBright,
        i === 2 ? KNIGHT_VFX_PALETTE.goldCore : KNIGHT_VFX_PALETTE.iceWhite,
        true,
      );
      const mesh = new THREE.Mesh(this.sharedWaveCrescentGeo, mat);
      mesh.rotation.order = 'YXZ';
      mesh.visible = false;
      mesh.renderOrder = 16;
      root.add(mesh);
      waveShells.push({
        mesh,
        mat,
        origin: new THREE.Vector3(),
        dir: forward.clone(),
        yaw: aimYaw,
        launched: false,
      });
    }

    // 7. Live hand-tracked dynamic slam slash ribbons
    const rightSlamRibbonGeo = createDynamicRibbonGeo(SLASH_RIBBON_SEGS);
    const rightSlamRibbonMat = createSoftRibbonMat(
      KNIGHT_VFX_PALETTE.goldDeep,
      KNIGHT_VFX_PALETTE.goldBright,
      KNIGHT_VFX_PALETTE.goldCore,
    );
    const rightSlamRibbon = new THREE.Mesh(rightSlamRibbonGeo, rightSlamRibbonMat);
    rightSlamRibbon.frustumCulled = false;
    rightSlamRibbon.visible = false;
    rightSlamRibbon.renderOrder = 17;
    root.add(rightSlamRibbon);

    const leftSlamRibbonGeo = createDynamicRibbonGeo(SLASH_RIBBON_SEGS);
    const leftSlamRibbonMat = createSoftRibbonMat(
      KNIGHT_VFX_PALETTE.cyanDeep,
      KNIGHT_VFX_PALETTE.cyanBright,
      KNIGHT_VFX_PALETTE.iceWhite,
    );
    const leftSlamRibbon = new THREE.Mesh(leftSlamRibbonGeo, leftSlamRibbonMat);
    leftSlamRibbon.frustumCulled = false;
    leftSlamRibbon.visible = false;
    leftSlamRibbon.renderOrder = 17;
    root.add(leftSlamRibbon);

    // 8. Volumetric 3D hand lightning arcs anchored directly to crossed Knight hands
    const handBolts: THREE.Mesh[] = [];
    const handBoltGeos: THREE.BufferGeometry[] = [];
    const handBoltMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < HAND_BOLT_COUNT; i++) {
      const bGeo = createVolumetricBoltGeo();
      const bMat = createVolumetricBoltMat(
        i % 2 === 0 ? KNIGHT_VFX_PALETTE.goldBright : KNIGHT_VFX_PALETTE.cyanBright,
        KNIGHT_VFX_PALETTE.iceWhite,
      );
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.frustumCulled = false;
      bMesh.visible = false;
      bMesh.renderOrder = 18;
      root.add(bMesh);
      handBolts.push(bMesh);
      handBoltGeos.push(bGeo);
      handBoltMats.push(bMat);
    }

    // 9. Tumbling physical 3D basalt crater debris
    const debris = createKnightDebrisSystem(this.sharedRockGeo, MAX_DEBRIS, KNIGHT_VFX_PALETTE.rockDark);
    root.add(debris.mesh);

    // 10. Ground bounce glow pools + ambient sparks + dynamic PointLight
    const groundGlowMat = createKnightSoftGlowPoolMat(
      KNIGHT_VFX_PALETTE.goldBright,
      KNIGHT_VFX_PALETTE.cyanCore,
    );
    const groundGlow = new THREE.Mesh(this.sharedFloorGeo, groundGlowMat);
    groundGlow.position.y = 0.04;
    groundGlow.renderOrder = 3;
    root.add(groundGlow);

    const waveFloorGlowMat = createKnightSoftGlowPoolMat(
      KNIGHT_VFX_PALETTE.cyanBright,
      KNIGHT_VFX_PALETTE.goldCore,
    );
    const waveFloorGlow = new THREE.Mesh(this.sharedFloorGeo, waveFloorGlowMat);
    waveFloorGlow.position.y = 0.05;
    waveFloorGlow.visible = false;
    waveFloorGlow.renderOrder = 5;
    root.add(waveFloorGlow);

    const sparkPos = new Float32Array(MAX_SPARKS * 3);
    const sparkBasePos = new Float32Array(MAX_SPARKS * 3);
    const sparkPhase = new Float32Array(MAX_SPARKS);
    for (let i = 0; i < MAX_SPARKS; i++) {
      const ang = (i / MAX_SPARKS) * Math.PI * 2 + Math.random() * 0.4;
      const rad = 0.8 + Math.random() * 2.9;
      const h = 0.25 + Math.random() * 3.1;
      sparkBasePos[i * 3 + 0] = Math.cos(ang) * rad;
      sparkBasePos[i * 3 + 1] = h;
      sparkBasePos[i * 3 + 2] = Math.sin(ang) * rad;
      sparkPos[i * 3 + 0] = sparkBasePos[i * 3 + 0];
      sparkPos[i * 3 + 1] = sparkBasePos[i * 3 + 1];
      sparkPos[i * 3 + 2] = sparkBasePos[i * 3 + 2];
      sparkPhase[i] = Math.random() * Math.PI * 2;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: KNIGHT_VFX_PALETTE.goldCore,
      size: 0.14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.frustumCulled = false;
    root.add(sparks);

    const pointLight = new PooledVfxLight(KNIGHT_VFX_PALETTE.goldBright, 0, 14, 1.5);
    pointLight.position.set(0, 1.9, 0);
    root.add(pointLight);

    this.casts.push({
      options,
      casterPos: casterPos.clone(),
      groundY,
      aimYaw,
      forward,
      rightSlamYaw: aimYaw,
      rightSlamForward: forward.clone(),
      leftSlamYaw: aimYaw,
      leftSlamForward: forward.clone(),
      elapsed: 0,
      flags: {
        crossAudio: false,
        spreadAudio: false,
        rightSlamLock: false,
        rightSlamHit: false,
        leftSlamLock: false,
        leftSlamHit: false,
        waveHits: [false, false, false],
      },
      root,
      auraArt,
      auraMat,
      swordArt,
      swordMat,
      pillarArt,
      pillarMat,
      tornadoArt,
      tornadoMat,
      wavesArt,
      wavesMat,
      craterFlatArt,
      craterFlatMat,
      chargeHalo,
      chargeHaloMat,
      tornadoRingGold,
      tornadoRingGoldMat,
      tornadoRingCyan,
      tornadoRingCyanMat,
      slamPillarVol,
      slamPillarVolMat,
      craterDecal,
      craterDecalMat,
      rightSlamRibbon,
      rightSlamRibbonGeo,
      rightSlamRibbonMat,
      rightSlamPts: Array.from({ length: SLASH_RIBBON_SEGS }, () => new THREE.Vector3()),
      leftSlamRibbon,
      leftSlamRibbonGeo,
      leftSlamRibbonMat,
      leftSlamPts: Array.from({ length: SLASH_RIBBON_SEGS }, () => new THREE.Vector3()),
      waveShells,
      handBolts,
      handBoltGeos,
      handBoltMats,
      debris,
      groundGlow,
      groundGlowMat,
      waveFloorGlow,
      waveFloorGlowMat,
      sparks,
      sparkGeo,
      sparkMat,
      sparkBasePos,
      sparkPhase,
      pointLight,
      motionState: {
        phase: 'cross_charge',
        aimYaw,
        isIFrame: false,
      },
    });
  }

  public update(rawDt: number, _camera?: THREE.Camera): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    const isLow = this.quality === 'low';
    const isHigh = this.quality === 'high';

    for (let c = this.casts.length - 1; c >= 0; c--) {
      const cast = this.casts[c];
      cast.elapsed += dt;
      const t = cast.elapsed;

      cast.casterPos.copy(resolveVecOrPos(cast.options.caster, cast.casterPos));
      cast.groundY = cast.options.getGroundY
        ? cast.options.getGroundY(cast.casterPos.x, cast.casterPos.z, cast.casterPos.y)
        : cast.options.groundY ?? cast.casterPos.y;
      cast.root.position.set(cast.casterPos.x, cast.groundY, cast.casterPos.z);

      const isSwinging = (t >= 0.85 && t < 1.62) || t >= 2.24;
      if (!isSwinging && cast.options.trackedTarget && cast.options.trackedTarget.state !== 'dead') {
        // Track only the aimed target strictly within 5.0m (never jump erratically to random mobs)
        const tracked = cast.options.trackedTarget;
        const dx = tracked.position.x - cast.casterPos.x;
        const dz = tracked.position.z - cast.casterPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.08 && dSq <= LV35_MAX_TARGET_RADIUS * LV35_MAX_TARGET_RADIUS) {
          const desiredYaw = Math.atan2(dx, dz);
          cast.aimYaw = dampAngle(cast.aimYaw, desiredYaw, 10, dt);
          cast.forward.set(Math.sin(cast.aimYaw), 0, Math.cos(cast.aimYaw));
        }
      }

      const phase: KnightLv35BeatKind =
        t < 0.56
          ? 'cross_charge'
          : t < 0.85
            ? 'spread_arms'
            : t < 1.22
              ? 'right_slam'
              : t < 1.62
                ? 'left_cross_slam'
                : 'triple_wave';

      if (!cast.flags.rightSlamLock && t >= 0.85) {
        cast.flags.rightSlamLock = true;
        cast.rightSlamYaw = cast.aimYaw;
        cast.rightSlamForward.copy(cast.forward);
      }
      if (!cast.flags.leftSlamLock && t >= 1.22) {
        cast.flags.leftSlamLock = true;
        cast.leftSlamYaw = cast.aimYaw;
        cast.leftSlamForward.copy(cast.forward);
      }

      cast.motionState.phase = phase;
      cast.motionState.aimYaw =
        phase === 'right_slam'
          ? cast.rightSlamYaw
          : phase === 'left_cross_slam'
            ? cast.leftSlamYaw
            : cast.aimYaw;
      cast.motionState.isIFrame = t >= 0.82 && t <= 1.68;
      cast.options.onMotion?.(cast.motionState);

      // Live character hand sockets in root-local space (100% pose-accurate!)
      readHandLocalSafe(
        cast.options.getLeftHandWorldPos,
        cast.root.position,
        cast.motionState.aimYaw,
        _fallbackL,
        _handL,
        _tmpWorld,
      );
      readHandLocalSafe(
        cast.options.getRightHandWorldPos,
        cast.root.position,
        cast.motionState.aimYaw,
        _fallbackR,
        _handR,
        _tmpWorld,
      );
      _handMid.addVectors(_handL, _handR).multiplyScalar(0.5);

      // Audio & exact damage sync beats
      if (!cast.flags.crossAudio && t >= 0.04) {
        cast.flags.crossAudio = true;
        cast.options.onAudioBeat?.('cross_charge', 0);
      }
      if (!cast.flags.spreadAudio && t >= 0.56) {
        cast.flags.spreadAudio = true;
        cast.options.onAudioBeat?.('spread_arms', 0);
      }
      if (!cast.flags.rightSlamHit && t >= 0.96) {
        cast.flags.rightSlamHit = true;
        cast.options.onAudioBeat?.('right_slam', 0);
        cast.options.onCameraShake?.(0.32);
        const cx = cast.rightSlamForward.x * 1.95;
        const cz = cast.rightSlamForward.z * 1.95;
        triggerKnightDebrisBurst(cast.debris, cx, 0, cz, t, 0, 20, 2.2, 5.4, 3.6, 6.8, 0.75, 0.95);
        const center = cast.casterPos.clone().addScaledVector(cast.rightSlamForward, 1.85);
        center.y = cast.options.getGroundY
          ? cast.options.getGroundY(center.x, center.z, cast.groundY)
          : cast.groundY;
        cast.options.onHit?.({
          kind: 'right_slam',
          waveIndex: 0,
          center,
          direction: cast.rightSlamForward.clone(),
          radius: 2.35,
          damageMultiplier: 1.15,
          stunSec: 0.45,
          isCritical: false,
        });
      }
      if (!cast.flags.leftSlamHit && t >= 1.35) {
        cast.flags.leftSlamHit = true;
        cast.options.onAudioBeat?.('left_cross_slam', 1);
        cast.options.onCameraShake?.(0.38);
        const cx = cast.leftSlamForward.x * 1.95;
        const cz = cast.leftSlamForward.z * 1.95;
        triggerKnightDebrisBurst(cast.debris, cx, 0, cz, t, 20, 20, 2.4, 5.2, 4.0, 7.2, 0.75, 1.0);
        const center = cast.casterPos.clone().addScaledVector(cast.leftSlamForward, 1.95);
        center.y = cast.options.getGroundY
          ? cast.options.getGroundY(center.x, center.z, cast.groundY)
          : cast.groundY;
        cast.options.onHit?.({
          kind: 'left_cross_slam',
          waveIndex: 1,
          center,
          direction: cast.leftSlamForward.clone(),
          radius: 2.5,
          damageMultiplier: 1.3,
          stunSec: 0.55,
          isCritical: true,
        });
      }
      for (let i = 0; i < 3; i++) {
        if (!cast.flags.waveHits[i] && t >= WAVE_LAUNCH_TIMES[i]) {
          cast.flags.waveHits[i] = true;
          cast.options.onAudioBeat?.('triple_wave', i);
          cast.options.onCameraShake?.(0.22);
          const sh = cast.waveShells[i];
          sh.launched = true;
          sh.yaw = cast.aimYaw;
          sh.dir.copy(cast.forward);
          sh.origin.set(_handMid.x * 0.4, 0.42 + i * 0.14, _handMid.z * 0.4);
          const hitDist = Math.min(3.4, 2.0 + i * 0.68);
          const center = cast.casterPos.clone().addScaledVector(cast.forward, hitDist);
          center.y = cast.options.getGroundY
            ? cast.options.getGroundY(center.x, center.z, cast.groundY)
            : cast.groundY;
          cast.options.onHit?.({
            kind: 'spinning_wave',
            waveIndex: i,
            center,
            direction: cast.forward.clone(),
            radius: 2.2,
            damageMultiplier: i === 2 ? 1.12 : 0.86,
            stunSec: i === 2 ? 0.4 : 0.2,
            isCritical: i === 2,
          });
        }
      }

      // 1. Directional 3D crossed-plane artwork aura (f3..f15 & f40..f45) locked to Knight yaw & hands
      if (t >= 0.04 && t <= 0.88) {
        const auraOp = smoothstep01(0.04, 0.16, t) * (1 - smoothstep01(0.72, 0.88, t));
        cast.auraArt.group.visible = auraOp > 0.01;
        cast.auraArt.group.position.set(_handMid.x * 0.45, -0.25, _handMid.z * 0.45);
        cast.auraArt.group.scale.setScalar(0.86 + smoothstep01(0.1, 0.65, t) * 0.2);
        alignObjectToYaw(cast.auraArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.auraMat, 3 + ((t - 0.04) / 0.8) * 12, 3, 15);
        cast.auraMat.uniforms.uOpacity.value = auraOp * 0.92;
      } else if (t >= 1.2 && t <= 1.62) {
        const crossOp = smoothstep01(1.2, 1.3, t) * (1 - smoothstep01(1.48, 1.62, t));
        cast.auraArt.group.visible = crossOp > 0.01;
        cast.auraArt.group.position.set(
          cast.leftSlamForward.x * 0.55,
          -0.25,
          cast.leftSlamForward.z * 0.55,
        );
        cast.auraArt.group.scale.setScalar(1.08);
        alignObjectToYaw(cast.auraArt.group, cast.leftSlamYaw);
        setKnightSheetFrame(cast.auraMat, 40 + ((t - 1.2) / 0.42) * 5, 40, 45);
        cast.auraMat.uniforms.uOpacity.value = crossOp * 0.9;
      } else {
        cast.auraArt.group.visible = false;
      }

      // 3D spinning halo centered right on the crossed Knight hands during charge
      const haloOp = t >= 0.12 && t <= 0.8 ? Math.sin(((t - 0.12) / 0.68) * Math.PI) : 0;
      cast.chargeHalo.visible = haloOp > 0.02;
      if (cast.chargeHalo.visible) {
        cast.chargeHalo.position.copy(_handMid);
        cast.chargeHalo.rotation.set(0.22, cast.aimYaw, t * 5.2);
        cast.chargeHalo.scale.setScalar(0.65 + haloOp * 0.48);
        cast.chargeHaloMat.uniforms.uOpacity.value = haloOp * 0.8;
      }

      // 2. Giant painted dual-tone greatsword (pure f17) dropping straight from right hand into slam crater
      if (t >= 0.72 && t <= 1.06) {
        const swP = (t - 0.72) / 0.34;
        const drop = easeOutCubic(Math.min(1, swP * 1.4));
        const swOp = smoothstep01(0.72, 0.8, t) * (1 - smoothstep01(0.95, 1.06, t));
        cast.swordArt.group.visible = swOp > 0.01;
        cast.swordArt.group.position.set(
          THREE.MathUtils.lerp(_handR.x, cast.rightSlamForward.x * 1.95, drop),
          THREE.MathUtils.lerp(_handR.y + 1.5, 1.05, drop),
          THREE.MathUtils.lerp(_handR.z, cast.rightSlamForward.z * 1.95, drop),
        );
        cast.swordArt.group.scale.setScalar(0.84 + drop * 0.3);
        alignObjectToYaw(cast.swordArt.group, cast.rightSlamYaw);
        cast.swordMat.uniforms.uOpacity.value = swOp * 0.96;
      } else {
        cast.swordArt.group.visible = false;
      }

      // 3. Directional live hand-tracked slam slash ribbons
      if (t >= 0.8 && t <= 1.18) {
        const env = Math.sin(((t - 0.8) / 0.38) * Math.PI);
        cast.rightSlamRibbon.visible = env > 0.02;
        const impactX = cast.rightSlamForward.x * 1.95;
        const impactZ = cast.rightSlamForward.z * 1.95;
        for (let i = 0; i < SLASH_RIBBON_SEGS; i++) {
          const u = i / (SLASH_RIBBON_SEGS - 1);
          const archY = Math.sin(u * Math.PI) * 1.35;
          cast.rightSlamPts[i].set(
            THREE.MathUtils.lerp(_handR.x * 0.65, impactX, u),
            THREE.MathUtils.lerp(_handR.y + 0.95, 0.14, u) + archY * (1 - u * 0.55),
            THREE.MathUtils.lerp(_handR.z * 0.65, impactZ, u),
          );
        }
        updateDynamicCurveRibbon(cast.rightSlamRibbonGeo, cast.rightSlamPts, 0.62 * env + 0.14, 0.08);
        cast.rightSlamRibbonMat.uniforms.uOpacity.value = env * 0.88;
      } else {
        cast.rightSlamRibbon.visible = false;
      }

      if (t >= 1.18 && t <= 1.58) {
        const env = Math.sin(((t - 1.18) / 0.4) * Math.PI);
        cast.leftSlamRibbon.visible = env > 0.02;
        const impactX = cast.leftSlamForward.x * 2.05;
        const impactZ = cast.leftSlamForward.z * 2.05;
        for (let i = 0; i < SLASH_RIBBON_SEGS; i++) {
          const u = i / (SLASH_RIBBON_SEGS - 1);
          const archY = Math.sin(u * Math.PI) * 1.4;
          cast.leftSlamPts[i].set(
            THREE.MathUtils.lerp(_handL.x * 0.65, impactX, u),
            THREE.MathUtils.lerp(_handL.y + 0.95, 0.14, u) + archY * (1 - u * 0.55),
            THREE.MathUtils.lerp(_handL.z * 0.65, impactZ, u),
          );
        }
        updateDynamicCurveRibbon(cast.leftSlamRibbonGeo, cast.leftSlamPts, 0.64 * env + 0.14, 0.08);
        cast.leftSlamRibbonMat.uniforms.uOpacity.value = env * 0.9;
      } else {
        cast.leftSlamRibbon.visible = false;
      }

      // 4. Pure painted Gold -> Cyan Vertical Pillar (f25..f30) + 3D volumetric light column
      const slam1Win = t >= 0.9 && t <= 1.34;
      const slam2Win = t >= 1.28 && t <= 1.72;
      if (slam1Win || slam2Win) {
        const isSecond = slam2Win && (!slam1Win || t >= 1.32);
        const u = THREE.MathUtils.clamp((t - (isSecond ? 1.28 : 0.9)) / 0.44, 0, 1);
        const activeDir = isSecond ? cast.leftSlamForward : cast.rightSlamForward;
        const activeYaw = isSecond ? cast.leftSlamYaw : cast.rightSlamYaw;
        const pOp = smoothstep01(0, 0.14, u) * (1 - smoothstep01(0.72, 1.0, u));
        cast.pillarArt.group.visible = pOp > 0.01;
        cast.pillarArt.group.position.set(activeDir.x * 1.98, -0.32, activeDir.z * 1.98);
        cast.pillarArt.group.scale.setScalar((isSecond ? 1.08 : 1.0) * (0.86 + easeOutCubic(u) * 0.28));
        alignObjectToYaw(cast.pillarArt.group, activeYaw);
        setKnightSheetFrame(cast.pillarMat, isSecond ? 27.2 + u * 2.8 : 25 + u * 5, 25, 30);
        cast.pillarMat.uniforms.uOpacity.value = pOp * 0.96;

        cast.slamPillarVol.visible = pOp > 0.02;
        cast.slamPillarVol.position.set(activeDir.x * 1.98, 3.6, activeDir.z * 1.98);
        const vSc = 0.65 + pOp * 0.55;
        cast.slamPillarVol.scale.set(vSc, 0.85 + pOp * 0.3, vSc);
        cast.slamPillarVolMat.uniforms.uOpacity.value = pOp * 0.52;
        cast.slamPillarVolMat.uniforms.uTime.value = t;
        cast.slamPillarVolMat.uniforms.uCoreColorMix.value = isSecond
          ? 0.85
          : smoothstep01(0.35, 0.82, u);
      } else {
        cast.pillarArt.group.visible = false;
        cast.slamPillarVol.visible = false;
      }

      // 5. Flat crater cracks + dark scorched soil decal locked strictly to groundY
      const craterOp =
        t >= 0.94 && t <= 2.62
          ? smoothstep01(0.94, 1.06, t) * (1 - smoothstep01(2.26, 2.62, t))
          : 0;
      cast.craterFlatArt.visible = craterOp > 0.01;
      cast.craterDecal.visible = craterOp > 0.01;
      if (craterOp > 0.01) {
        const cx = cast.leftSlamForward.x * 1.65;
        const cz = cast.leftSlamForward.z * 1.65;
        const cSc = 0.8 + smoothstep01(0.94, 1.4, t) * 0.28;
        cast.craterFlatArt.position.set(cx, 0.05, cz);
        cast.craterFlatArt.scale.setScalar(cSc);
        cast.craterFlatArt.rotation.y = cast.leftSlamYaw;
        setKnightSheetFrame(cast.craterFlatMat, t >= 1.55 ? 47 : 46, 46, 47);
        cast.craterFlatMat.uniforms.uOpacity.value = craterOp * 0.86;

        cast.craterDecal.position.set(cx, 0.04, cz);
        cast.craterDecal.scale.setScalar(cSc * 0.96);
        cast.craterDecal.rotation.y = cast.leftSlamYaw;
        cast.craterDecalMat.opacity = craterOp * 0.82;
      }

      // 6. Dual-tone swirling ring tornado (f49..f57 + 2 angled horizontal 3D torus rings!)
      if (t >= 1.56 && t <= 2.08) {
        const torU = (t - 1.56) / 0.52;
        const torOp = smoothstep01(0, 0.16, torU) * (1 - smoothstep01(0.76, 1.0, torU));
        cast.tornadoArt.group.visible = torOp > 0.01;
        cast.tornadoArt.group.position.set(0, -0.32, 0);
        cast.tornadoArt.group.scale.setScalar(0.94 + Math.sin(torU * Math.PI) * 0.22);
        alignObjectToYaw(cast.tornadoArt.group, cast.aimYaw + torU * Math.PI * 0.5);
        setKnightSheetFrame(cast.tornadoMat, 49 + torU * 8, 49, 57);
        cast.tornadoMat.uniforms.uOpacity.value = torOp * 0.94;

        cast.tornadoRingGold.visible = torOp > 0.02;
        cast.tornadoRingCyan.visible = torOp > 0.02;
        cast.tornadoRingGold.position.set(0, 1.08, 0);
        cast.tornadoRingGold.rotation.set(Math.PI * 0.42, t * 7.5, 0.24);
        cast.tornadoRingGold.scale.setScalar(1.35 + torU * 0.45);
        cast.tornadoRingGoldMat.uniforms.uOpacity.value = torOp * 0.78;

        cast.tornadoRingCyan.position.set(0, 1.32, 0);
        cast.tornadoRingCyan.rotation.set(Math.PI * 0.58, -t * 8.2, -0.26);
        cast.tornadoRingCyan.scale.setScalar(1.22 + torU * 0.42);
        cast.tornadoRingCyanMat.uniforms.uOpacity.value = torOp * 0.78;
      } else {
        cast.tornadoArt.group.visible = false;
        cast.tornadoRingGold.visible = false;
        cast.tornadoRingCyan.visible = false;
      }

      // 7. Directional 3D painted 1->2->3 waves + 3 TRUE 3D forward-slicing crescent shells (strictly <= 4.2m)
      if (t >= 1.66 && t <= 2.54) {
        const wU = (t - 1.66) / 0.88;
        const wOp = smoothstep01(0, 0.12, wU) * (1 - smoothstep01(0.74, 1.0, wU));
        const travelDist = 0.9 + easeOutCubic(wU) * 2.55;
        cast.wavesArt.group.visible = wOp > 0.01;
        cast.wavesArt.group.position.set(
          cast.forward.x * travelDist,
          -0.36,
          cast.forward.z * travelDist,
        );
        const wSc = 0.82 + easeOutCubic(wU) * 0.24;
        cast.wavesArt.group.scale.setScalar(wSc);
        alignObjectToYaw(cast.wavesArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.wavesMat, 58 + wU * 10, 58, 68);
        cast.wavesMat.uniforms.uOpacity.value = wOp * 0.96;

        cast.waveFloorGlow.visible = wOp > 0.02;
        cast.waveFloorGlow.position.set(
          cast.forward.x * travelDist,
          0.06,
          cast.forward.z * travelDist,
        );
        cast.waveFloorGlow.scale.setScalar(4.0 * wSc);
        cast.waveFloorGlowMat.uniforms.uOpacity.value = wOp * 0.56;
        cast.waveFloorGlowMat.uniforms.uTime.value = t;
      } else {
        cast.wavesArt.group.visible = false;
        cast.waveFloorGlow.visible = false;
      }

      for (let i = 0; i < 3; i++) {
        const sh = cast.waveShells[i];
        if (sh.launched) {
          const wt = t - WAVE_LAUNCH_TIMES[i];
          if (wt >= 0 && wt <= 0.62) {
            const wu = wt / 0.62;
            const d = easeOutCubic(wu) * 3.65;
            const op = smoothstep01(0, 0.14, wu) * (1 - smoothstep01(0.62, 1.0, wu));
            sh.mesh.visible = op > 0.01;
            sh.mesh.position.set(
              sh.origin.x + sh.dir.x * d,
              0.78 + wu * 0.25 + (i - 1) * 0.12,
              sh.origin.z + sh.dir.z * d,
            );
            // Strictly align +Z crescent arc edge forward along the Knight's release vector!
            sh.mesh.rotation.set(0.18, sh.yaw, (i - 1) * 0.24 + Math.PI * 0.5);
            const sc = 0.72 + wu * 0.75;
            sh.mesh.scale.set(sc, sc, sc * 1.18);
            sh.mat.uniforms.uOpacity.value = op * 0.88;
            sh.mat.uniforms.uTime.value = t;
          } else {
            sh.mesh.visible = false;
          }
        } else {
          sh.mesh.visible = false;
        }
      }

      // 8. Live 3D hand lightning bolts during cross-charge & slams
      const boltsOn = (t >= 0.1 && t <= 0.72) || (t >= 0.92 && t <= 1.2) || (t >= 1.32 && t <= 1.6);
      for (let i = 0; i < HAND_BOLT_COUNT; i++) {
        const active = !isLow && boltsOn;
        cast.handBolts[i].visible = active;
        if (!active) continue;
        if (t <= 0.72) {
          _boltStart.copy(i % 2 === 0 ? _handL : _handR);
          const ang = (i / HAND_BOLT_COUNT) * Math.PI * 2 + t * 8;
          _boltEnd.set(
            _handMid.x + Math.cos(ang) * 1.15,
            _handMid.y + Math.sin(ang * 1.4) * 0.7,
            _handMid.z + Math.sin(ang) * 1.15,
          );
        } else {
          const dir = t >= 1.3 ? cast.leftSlamForward : cast.rightSlamForward;
          _boltStart.set(dir.x * 1.98, 0.15, dir.z * 1.98);
          const ang = (i / HAND_BOLT_COUNT) * Math.PI * 2 + t * 14;
          _boltEnd.set(
            _boltStart.x + Math.cos(ang) * 1.85,
            0.25 + (i % 3) * 0.45,
            _boltStart.z + Math.sin(ang) * 1.85,
          );
        }
        populateVolumetricBoltGeo(
          cast.handBoltGeos[i],
          _boltStart,
          _boltEnd,
          BOLT_SEGS,
          0.22,
          0.036,
          1,
          i * 3.1 + Math.floor(t * 28),
        );
        cast.handBoltMats[i].uniforms.uOpacity.value = isHigh ? 0.85 : 0.65;
      }

      // 9. Update tumbling 3D basalt crater debris
      updateKnightDebrisSystem(cast.debris, t);

      // 10. Ground bounce glow pool & sparks & PointLight
      const slam1Pulse = t >= 0.9 && t <= 1.44 ? Math.sin(((t - 0.9) / 0.54) * Math.PI) : 0;
      const slam2Pulse = t >= 1.28 && t <= 1.9 ? Math.sin(((t - 1.28) / 0.62) * Math.PI) : 0;
      const chargePulse = t <= 0.85 ? Math.sin((t / 0.85) * Math.PI) * 0.55 : 0;
      const floorPeak = Math.max(chargePulse, slam1Pulse, slam2Pulse);
      cast.groundGlow.visible = floorPeak > 0.01;
      if (cast.groundGlow.visible) {
        const gDist = Math.max(slam1Pulse, slam2Pulse) > 0.15 ? 1.65 : 0;
        cast.groundGlow.position.set(cast.forward.x * gDist, 0.04, cast.forward.z * gDist);
        cast.groundGlow.scale.setScalar(4.4 + floorPeak * 2.5);
        cast.groundGlowMat.uniforms.uOpacity.value = floorPeak * 0.6;
        cast.groundGlowMat.uniforms.uTime.value = t;
      }

      const spEnv = smoothstep01(0.08, 0.25, t) * (1 - smoothstep01(2.2, KNIGHT_LV35_DURATION, t));
      cast.sparks.visible = !isLow && spEnv > 0.01;
      if (cast.sparks.visible) {
        const posAttr = cast.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < MAX_SPARKS; i++) {
          const bx = cast.sparkBasePos[i * 3 + 0];
          const by = cast.sparkBasePos[i * 3 + 1];
          const bz = cast.sparkBasePos[i * 3 + 2];
          const ph = cast.sparkPhase[i];
          const spin = t * 1.45;
          posAttr.setXYZ(
            i,
            bx * Math.cos(spin) - bz * Math.sin(spin),
            (by + t * 0.55 + Math.sin(t * 4.5 + ph) * 0.22) % 3.6,
            bx * Math.sin(spin) + bz * Math.cos(spin),
          );
        }
        posAttr.needsUpdate = true;
        cast.sparkMat.opacity = spEnv * (isHigh ? 0.68 : 0.45);
      }

      const lightStrength =
        chargePulse * 3.8 +
        slam1Pulse * 7.2 +
        slam2Pulse * 7.6 +
        (t >= 1.66 && t <= 2.48 ? 4.0 : 0);
      cast.pointLight.intensity = isLow ? lightStrength * 0.45 : lightStrength;
      cast.pointLight.color.setHex(
        slam2Pulse > slam1Pulse ? KNIGHT_VFX_PALETTE.cyanBright : KNIGHT_VFX_PALETTE.goldBright,
      );

      if (t >= KNIGHT_LV35_DURATION) {
        cast.options.onComplete?.();
        this.disposeCast(cast);
        this.casts.splice(c, 1);
      }
    }
  }

  public cancelAll(): void {
    for (let i = this.casts.length - 1; i >= 0; i--) {
      this.disposeCast(this.casts[i]);
    }
    this.casts.length = 0;
  }

  private disposeCast(cast: ActiveLv35Cast): void {
    this.scene.remove(cast.root);
    cast.pointLight.dispose();
    cast.auraMat.dispose();
    cast.swordMat.dispose();
    cast.pillarMat.dispose();
    cast.tornadoMat.dispose();
    cast.wavesMat.dispose();
    cast.craterFlatMat.dispose();
    cast.chargeHaloMat.dispose();
    cast.tornadoRingGoldMat.dispose();
    cast.tornadoRingCyanMat.dispose();
    cast.slamPillarVolMat.dispose();
    cast.craterDecalMat.dispose();
    cast.rightSlamRibbonGeo.dispose();
    cast.rightSlamRibbonMat.dispose();
    cast.leftSlamRibbonGeo.dispose();
    cast.leftSlamRibbonMat.dispose();
    for (const sh of cast.waveShells) {
      sh.mat.dispose();
    }
    for (let i = 0; i < cast.handBoltGeos.length; i++) {
      cast.handBoltGeos[i].dispose();
      cast.handBoltMats[i].dispose();
    }
    disposeKnightDebrisSystem(cast.debris);
    cast.groundGlowMat.dispose();
    cast.waveFloorGlowMat.dispose();
    cast.sparkGeo.dispose();
    cast.sparkMat.dispose();
  }

  public dispose(): void {
    this.cancelAll();
    this.craterTex.dispose();
    this.sharedFloorGeo.dispose();
    this.sharedUprightAuraGeo.dispose();
    this.sharedSwordGeo.dispose();
    this.sharedPillarArtGeo.dispose();
    this.sharedWavesArtGeo.dispose();
    this.sharedFlatCraterGeo.dispose();
    this.sharedHaloGeo.dispose();
    this.sharedVolPillarGeo.dispose();
    this.sharedWaveCrescentGeo.dispose();
    this.sharedRockGeo.dispose();
  }
}
