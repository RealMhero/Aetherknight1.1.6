import * as THREE from 'three';
import { getBowKillSkillParts } from './character/glbModels';
import { ARCHER_VFX_PALETTE, getArcherVfxBudget } from './archerSkillConfig.js';
import type { QualityLevel } from './settings';

interface ParticleSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale0: number;
  scale1: number;
  gravity: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rotSpd: number;
  color: THREE.Color;
}

interface AfterimageEntry {
  group: THREE.Group;
  materials: THREE.Material[];
  age: number;
  maxAge: number;
  driftX: number;
  driftZ: number;
}

interface ShockwaveEntry {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

interface CycloneEntry {
  group: THREE.Group;
  materials: THREE.Material[];
  age: number;
  maxAge: number;
  spinSpeed: number;
  riseSpeed: number;
  endScale: number;
}

interface DrillArrowEntry {
  group: THREE.Group;
  helix: THREE.Object3D;
  materials: THREE.Material[];
  age: number;
  maxAge: number;
  dir: THREE.Vector3;
  speed: number;
  maxDist: number;
  traveled: number;
  sparkAccum: number;
  lastRingDist: number;
}

interface ColossalStrikeEntry {
  root: THREE.Group;
  arrowGroup: THREE.Group;
  craterGroup: THREE.Group;
  fissures: THREE.Mesh[];
  arrowMaterials: THREE.Material[];
  craterMaterials: THREE.Material[];
  age: number;
  fallDuration: number;
  holdDuration: number;
  fadeDuration: number;
  startY: number;
  groundY: number;
  impactFired: boolean;
  impactX: number;
  impactZ: number;
  aoeRadius: number;
  onImpact?: (pos: THREE.Vector3, aoeRadius: number) => void;
}

interface SmokePuffEntry {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  scale0: number;
  scale1: number;
  rotSpeed: number;
  baseOpacity: number;
  lift: number;
}

// Pre-allocated scratch helpers (zero GC in render loop)
const _tmpMat4 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpUp = new THREE.Vector3(0, 1, 0);
const _tmpForward = new THREE.Vector3(0, 0, 1);

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  // Silky multi-stop Gaussian falloff — airy, bloomy, zero harsh disk edge
  g.addColorStop(0.0, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.12, 'rgba(236,253,245,0.64)');
  g.addColorStop(0.28, 'rgba(167,243,208,0.34)');
  g.addColorStop(0.48, 'rgba(52,211,153,0.16)');
  g.addColorStop(0.70, 'rgba(16,185,129,0.055)');
  g.addColorStop(0.88, 'rgba(5,150,105,0.015)');
  g.addColorStop(1.0, 'rgba(5,150,105,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSmokePuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Overlapping organic billowing cloud lobes with ultra-soft feathered edges
  const lobes: Array<[number, number, number, number]> = [
    [128, 132, 76, 0.56],
    [94, 126, 56, 0.44],
    [164, 128, 58, 0.44],
    [120, 96, 54, 0.42],
    [146, 102, 50, 0.38],
    [104, 152, 52, 0.36],
    [154, 152, 52, 0.36],
    [128, 120, 96, 0.24],
    [82, 112, 42, 0.28],
    [176, 114, 42, 0.26],
  ];

  for (const [cx, cy, r, a] of lobes) {
    const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    g.addColorStop(0.0, `rgba(246,244,239,${a})`);
    g.addColorStop(0.38, `rgba(222,218,210,${a * 0.68})`);
    g.addColorStop(0.72, `rgba(182,178,170,${a * 0.26})`);
    g.addColorStop(1.0, 'rgba(160,156,148,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCraterTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;

  const base = ctx.createRadialGradient(half, half, 0, half, half, half);
  base.addColorStop(0.0, 'rgba(10,30,22,0.78)');
  base.addColorStop(0.24, 'rgba(52,211,153,0.44)');
  base.addColorStop(0.48, 'rgba(253,230,138,0.28)');
  base.addColorStop(0.70, 'rgba(42,36,28,0.30)');
  base.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Feathered radial impact mist streaks
  ctx.save();
  ctx.translate(half, half);
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.08;
    const len = half * (0.46 + (i % 4) * 0.12);
    ctx.rotate(ang);
    const lg = ctx.createLinearGradient(0, 0, len, 0);
    lg.addColorStop(0, 'rgba(209,250,229,0.52)');
    lg.addColorStop(0.42, 'rgba(52,211,153,0.24)');
    lg.addColorStop(1, 'rgba(16,185,129,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(8, -2.4, len, 4.8);
    ctx.setTransform(1, 0, 0, 1, half, half);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createShockwaveMaterial(colorHex: number, coreHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 1.0 },
      uProgress: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uProgress;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ringCenter = mix(0.28, 0.80, uProgress);
        float ringWidth = mix(0.32, 0.18, uProgress);
        float ring = exp(-pow((r - ringCenter) / ringWidth, 2.0)) * 0.72;
        float softGlow = exp(-pow((r - ringCenter) / (ringWidth * 2.9), 2.0)) * 0.34;
        float edgeMask = smoothstep(1.0, 0.76, r);
        vec3 col = mix(uColor, uCore, clamp(ring * 0.85, 0.0, 0.82));
        float alpha = (ring + softGlow) * edgeMask * uOpacity;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function buildHelixGeometry(radius: number, length: number, turns: number, tubeRadius: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = t * Math.PI * 2 * turns;
    const r = radius * (1.0 - t * 0.35);
    pts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, -length * 0.5 + t * length));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 28, tubeRadius, 6, false);
}

function buildBowkillArrowVisual(
  targetLengthMeters: number,
  tintHex: number,
  glowHex: number,
  coreHex: number,
  softGlowTex: THREE.CanvasTexture,
  withHelix: boolean,
): { group: THREE.Group; helix: THREE.Group; materials: THREE.Material[] } {
  const group = new THREE.Group();
  const helix = new THREE.Group();
  const materials: THREE.Material[] = [];

  const bowKillParts = getBowKillSkillParts();
  // bowkill.glb is normalized to length ~1.12m pointing along +Z
  const scaleFactor = targetLengthMeters / 1.12;

  if (bowKillParts.length > 0) {
    const modelWrap = new THREE.Group();
    const haloWrap = new THREE.Group();
    for (const part of bowKillParts) {
      // Preserve real bowkill.glb textures & shading with gentle emissive aura
      const coreMat = part.material.clone();
      coreMat.transparent = true;
      coreMat.opacity = 0.88;
      coreMat.depthWrite = false;
      coreMat.side = THREE.DoubleSide;
      coreMat.color.lerp(new THREE.Color(tintHex), 0.42);
      coreMat.emissive.setHex(glowHex);
      coreMat.emissiveIntensity = 0.88;
      coreMat.userData.baseOpacity = 0.88;
      materials.push(coreMat);
      modelWrap.add(new THREE.Mesh(part.geometry, coreMat));

      // Slightly enlarged soft additive bloom shell wrapping bowkill.glb
      const haloMat = new THREE.MeshBasicMaterial({
        color: glowHex,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      haloMat.userData.baseOpacity = 0.22;
      materials.push(haloMat);
      haloWrap.add(new THREE.Mesh(part.geometry, haloMat));
    }
    modelWrap.scale.setScalar(scaleFactor);
    haloWrap.scale.setScalar(scaleFactor * 1.08);
    group.add(modelWrap, haloWrap);
  } else {
    // Fallback procedural composite emerald arrow (tip points +Z)
    const shaftGeo = new THREE.CylinderGeometry(0.03 * scaleFactor, 0.025 * scaleFactor, targetLengthMeters * 0.85, 8);
    shaftGeo.rotateX(Math.PI * 0.5);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: coreHex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    shaftMat.userData.baseOpacity = 0.72;
    materials.push(shaftMat);
    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    group.add(shaft);

    const tipGeo = new THREE.ConeGeometry(0.11 * scaleFactor, 0.34 * scaleFactor, 6);
    tipGeo.rotateX(Math.PI * 0.5);
    const tipMat = new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    tipMat.userData.baseOpacity = 0.75;
    materials.push(tipMat);
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.z = targetLengthMeters * 0.45;
    group.add(tip);
  }

  // Soft diffused Gaussian mist aura sprites along the shaft for dreamy atmospheric bloom
  const glowMat = new THREE.SpriteMaterial({
    map: softGlowTex,
    color: glowHex,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  glowMat.userData.baseOpacity = 0.38;
  materials.push(glowMat);

  const spriteCount = targetLengthMeters >= 6 ? 4 : 2;
  for (let i = 0; i < spriteCount; i++) {
    const sp = new THREE.Sprite(glowMat);
    const f = i / (spriteCount - 1);
    sp.position.z = -targetLengthMeters * 0.38 + f * targetLengthMeters * 0.82;
    const sz = targetLengthMeters * (f > 0.7 ? 0.62 : 0.48);
    sp.scale.set(sz, sz, 1);
    group.add(sp);
  }

  // Delicate outer translucent energy mist sheath
  const sheathGeo = new THREE.CylinderGeometry(
    targetLengthMeters * 0.018,
    targetLengthMeters * 0.088,
    targetLengthMeters * 0.94,
    10,
    1,
    true,
  );
  sheathGeo.rotateX(Math.PI * 0.5);
  const sheathMat = new THREE.MeshBasicMaterial({
    color: coreHex,
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  sheathMat.userData.baseOpacity = 0.13;
  materials.push(sheathMat);
  const sheath = new THREE.Mesh(sheathGeo, sheathMat);
  group.add(sheath);

  // Softly glowing spiraling wind drill helix wrapping around the arrow
  if (withHelix) {
    const helixGeo = buildHelixGeometry(
      targetLengthMeters * 0.16,
      targetLengthMeters * 0.96,
      targetLengthMeters >= 6 ? 3.2 : 2.2,
      Math.max(0.02, targetLengthMeters * 0.012),
    );
    const helixMat = new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    helixMat.userData.baseOpacity = 0.36;
    materials.push(helixMat);
    const h1 = new THREE.Mesh(helixGeo, helixMat);
    const h2 = new THREE.Mesh(helixGeo, helixMat);
    h2.rotation.z = Math.PI;
    helix.add(h1, h2);
    group.add(helix);
  }

  return { group, helix, materials };
}

/**
 * High-performance Pooled Archer Wind-Agility & Emerald `bowkill.glb` VFX Manager.
 * Uses InstancedMesh for wind/debris particles and auto-disposes transient geometries/materials.
 */
export class ArcherWindVfxPool {
  private readonly scene: THREE.Scene;
  private quality: QualityLevel = 'high';
  private readonly maxParticles = 180;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particles: ParticleSlot[] = [];

  private readonly softGlowTex: THREE.CanvasTexture;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly craterTex: THREE.CanvasTexture;
  private readonly shockPlaneGeo: THREE.PlaneGeometry;
  private readonly cycloneRingGeo: THREE.TorusGeometry;
  private readonly afterimageBodyGeo: THREE.CapsuleGeometry;
  private readonly afterimageCloakGeo: THREE.ConeGeometry;
  private readonly afterimageBowArcGeo: THREE.TorusGeometry;
  private readonly fissureGeo: THREE.PlaneGeometry;
  private readonly particleGeo: THREE.OctahedronGeometry;
  private readonly particleMat: THREE.MeshBasicMaterial;

  private readonly afterimages: AfterimageEntry[] = [];
  private readonly shockwaves: ShockwaveEntry[] = [];
  private readonly cyclones: CycloneEntry[] = [];
  private readonly drillArrows: DrillArrowEntry[] = [];
  private readonly colossalStrikes: ColossalStrikeEntry[] = [];
  private readonly smokePuffs: SmokePuffEntry[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.softGlowTex = createSoftGlowTexture();
    this.smokeTex = createSmokePuffTexture();
    this.craterTex = createCraterTexture();

    this.shockPlaneGeo = new THREE.PlaneGeometry(2, 2);
    this.cycloneRingGeo = new THREE.TorusGeometry(1.0, 0.085, 8, 28);
    this.afterimageBodyGeo = new THREE.CapsuleGeometry(0.24, 0.92, 4, 8);
    this.afterimageCloakGeo = new THREE.ConeGeometry(0.46, 1.05, 8, 1, true);
    this.afterimageBowArcGeo = new THREE.TorusGeometry(0.55, 0.032, 6, 16, Math.PI * 1.15);
    this.fissureGeo = new THREE.PlaneGeometry(1.0, 0.34);
    this.fissureGeo.translate(0.5, 0, 0);

    // Single-draw-call InstancedMesh particle pool for wind shards & impact debris
    this.particleGeo = new THREE.OctahedronGeometry(0.11, 0);
    this.particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(this.particleGeo, this.particleMat, this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        age: 0,
        maxAge: 0.5,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale0: 1,
        scale1: 0,
        gravity: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        rotSpd: 4,
        color: new THREE.Color(ARCHER_VFX_PALETTE.brightEmerald),
      });
      _tmpMat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _tmpMat4);
      this.particleMesh.setColorAt(i, new THREE.Color(ARCHER_VFX_PALETTE.brightEmerald));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  private emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale0: number,
    maxAge: number,
    colorHex: number,
    gravity = 0,
  ): void {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.maxAge = maxAge;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.scale0 = scale0;
      p.scale1 = 0.05;
      p.gravity = gravity;
      p.rotX = Math.random() * Math.PI * 2;
      p.rotY = Math.random() * Math.PI * 2;
      p.rotZ = Math.random() * Math.PI * 2;
      p.rotSpd = 4 + Math.random() * 8;
      p.color.setHex(colorHex);
      this.particleMesh.setColorAt(i, p.color);
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
      return;
    }
  }

  public spawnWindParticles(
    origin: THREE.Vector3,
    count: number,
    speed: number,
    colorHex = ARCHER_VFX_PALETTE.brightEmerald,
    upBias = 1.4,
    gravity = 0,
    scale = 1.0,
  ): void {
    const budget = getArcherVfxBudget(this.quality);
    const actualCount = Math.max(3, Math.round(count * budget.particleScale));
    for (let i = 0; i < actualCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.emitParticle(
        origin.x + (Math.random() - 0.5) * 0.45,
        origin.y + (Math.random() - 0.5) * 0.35,
        origin.z + (Math.random() - 0.5) * 0.45,
        Math.cos(ang) * spd,
        upBias + Math.random() * speed * 0.65,
        Math.sin(ang) * spd,
        (0.75 + Math.random() * 0.85) * scale,
        0.34 + Math.random() * 0.38,
        i % 3 === 0 ? ARCHER_VFX_PALETTE.coreEmerald : colorHex,
        gravity,
      );
    }
  }

  /** Emerald translucent wind silhouette afterimage trail following archer movement */
  public spawnAfterimage(
    pos: THREE.Vector3,
    yaw: number,
    count = 3,
    colorHex = ARCHER_VFX_PALETTE.brightEmerald,
  ): void {
    const budget = getArcherVfxBudget(this.quality);
    const total = Math.max(1, Math.round(count * budget.afterimageScale));
    const backX = -Math.sin(yaw);
    const backZ = -Math.cos(yaw);

    for (let i = 0; i < total; i++) {
      const g = new THREE.Group();
      const mats: THREE.Material[] = [];

      const bodyOp = Math.max(0.09, 0.28 - i * 0.04);
      const cloakOp = Math.max(0.07, 0.22 - i * 0.03);
      const glowOp = Math.max(0.14, 0.34 - i * 0.045);

      const bodyMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? ARCHER_VFX_PALETTE.coreEmerald : colorHex,
        transparent: true,
        opacity: bodyOp,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      bodyMat.userData.baseOpacity = bodyOp;
      const cloakMat = new THREE.MeshBasicMaterial({
        color: ARCHER_VFX_PALETTE.deepEmerald,
        transparent: true,
        opacity: cloakOp,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      cloakMat.userData.baseOpacity = cloakOp;
      const glowMat = new THREE.SpriteMaterial({
        map: this.softGlowTex,
        color: colorHex,
        transparent: true,
        opacity: glowOp,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      glowMat.userData.baseOpacity = glowOp;
      mats.push(bodyMat, cloakMat, glowMat);

      const body = new THREE.Mesh(this.afterimageBodyGeo, bodyMat);
      body.position.y = 0.92;
      g.add(body);

      const cloak = new THREE.Mesh(this.afterimageCloakGeo, cloakMat);
      cloak.position.set(0, 0.72, -0.16);
      cloak.rotation.x = 0.24;
      g.add(cloak);

      const bowArc = new THREE.Mesh(this.afterimageBowArcGeo, bodyMat);
      bowArc.position.set(0.28, 1.15, 0.34);
      bowArc.rotation.y = Math.PI * 0.5;
      g.add(bowArc);

      const aura = new THREE.Sprite(glowMat);
      aura.position.y = 1.02;
      aura.scale.set(2.55, 3.05, 1);
      g.add(aura);

      const spacing = 0.55 + i * 0.68;
      g.position.set(pos.x + backX * spacing, pos.y, pos.z + backZ * spacing);
      g.rotation.y = yaw;
      this.scene.add(g);

      this.afterimages.push({
        group: g,
        materials: mats,
        age: 0,
        maxAge: 0.32 + i * 0.06,
        driftX: backX * 0.85,
        driftZ: backZ * 0.85,
      });
    }
  }

  /** Soft luminous sonic shockwave ring (horizontal ground ring or vertical bullet wake) */
  public spawnSonicShockwave(
    pos: THREE.Vector3,
    normalDir: THREE.Vector3 | null,
    endRadius = 3.2,
    duration = 0.44,
    colorHex = ARCHER_VFX_PALETTE.brightEmerald,
    coreHex = ARCHER_VFX_PALETTE.coreEmerald,
    baseOpacity = 0.92,
  ): void {
    const mat = createShockwaveMaterial(colorHex, coreHex);
    const mesh = new THREE.Mesh(this.shockPlaneGeo, mat);
    mesh.position.copy(pos);
    if (normalDir && normalDir.lengthSq() > 0.0001) {
      _tmpDir.copy(normalDir).normalize();
      mesh.quaternion.setFromUnitVectors(_tmpForward, _tmpDir);
    } else {
      mesh.rotation.x = -Math.PI * 0.5;
      mesh.position.y += 0.08;
    }
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);

    this.shockwaves.push({
      mesh,
      mat,
      age: 0,
      maxAge: duration,
      startScale: 0.35,
      endScale: endRadius,
      baseOpacity: baseOpacity * 0.64,
    });
  }

  /** Vertical spiraling emerald cyclone trail for Lv.35 Skyward Vault & aerial combo takeoff */
  public spawnCycloneLaunch(pos: THREE.Vector3, height = 2.4, colorHex = ARCHER_VFX_PALETTE.brightEmerald): void {
    const g = new THREE.Group();
    const mats: THREE.Material[] = [];

    const ringCount = 5;
    for (let i = 0; i < ringCount; i++) {
      const rOp = 0.36 - i * 0.04;
      const m = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? ARCHER_VFX_PALETTE.coreEmerald : colorHex,
        transparent: true,
        opacity: rOp,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      m.userData.baseOpacity = rOp;
      mats.push(m);
      const ring = new THREE.Mesh(this.cycloneRingGeo, m);
      ring.rotation.x = Math.PI * 0.5 + (i % 2 === 0 ? 0.14 : -0.14);
      ring.position.y = 0.22 + (i / ringCount) * height * 0.78;
      const rad = 0.72 + (i / ringCount) * 0.85;
      ring.scale.setScalar(rad);
      g.add(ring);
    }

    const glowMat = new THREE.SpriteMaterial({
      map: this.softGlowTex,
      color: colorHex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    glowMat.userData.baseOpacity = 0.36;
    mats.push(glowMat);
    const coreGlow = new THREE.Sprite(glowMat);
    coreGlow.position.y = height * 0.42;
    coreGlow.scale.set(3.8, height * 1.45, 1);
    g.add(coreGlow);

    g.position.copy(pos);
    this.scene.add(g);

    this.cyclones.push({
      group: g,
      materials: mats,
      age: 0,
      maxAge: 0.78,
      spinSpeed: 9.5,
      riseSpeed: height * 0.9,
      endScale: 1.75,
    });

    this.spawnSonicShockwave(pos, null, 3.8, 0.48, colorHex, ARCHER_VFX_PALETTE.coreEmerald, 0.58);
    this.spawnWindParticles(pos, 24, 5.2, colorHex, 3.2, 1.5, 1.0);
  }

  /** High-speed spiraling Drill Arrow visual built from bowkill.glb + emerald helix + sonic rings */
  public spawnDrillArrowVfx(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    options?: {
      lengthMeters?: number;
      speed?: number;
      maxDist?: number;
      tintHex?: number;
      glowHex?: number;
      coreHex?: number;
    },
  ): void {
    const lengthMeters = options?.lengthMeters ?? 2.3;
    const speed = options?.speed ?? 44;
    const maxDist = options?.maxDist ?? 22;
    const tintHex = options?.tintHex ?? ARCHER_VFX_PALETTE.brightEmerald;
    const glowHex = options?.glowHex ?? ARCHER_VFX_PALETTE.windJade;
    const coreHex = options?.coreHex ?? ARCHER_VFX_PALETTE.coreEmerald;

    const { group, helix, materials } = buildBowkillArrowVisual(
      lengthMeters,
      tintHex,
      glowHex,
      coreHex,
      this.softGlowTex,
      true,
    );
    const normDir = _tmpDir.copy(dir).normalize().clone();
    group.position.copy(origin);
    group.quaternion.setFromUnitVectors(_tmpForward, normDir);
    this.scene.add(group);

    this.spawnSonicShockwave(origin, normDir, 2.2, 0.34, glowHex, coreHex, 0.95);

    this.drillArrows.push({
      group,
      helix,
      materials,
      age: 0,
      maxAge: Math.max(0.25, maxDist / Math.max(8, speed)),
      dir: normDir,
      speed,
      maxDist,
      traveled: 0,
      sparkAccum: 0,
      lastRingDist: 0,
    });
  }

  /**
   * Lv.50 Ultimate: Titanic 10-Meter Colossal Arrow (`bowkill.glb`) Ground Strike.
   * Plunges down onto impactPos, creates crater, dual shockwave rings, emerald-gold cracks, and debris.
   */
  public spawnColossalArrowStrike(
    impactPos: THREE.Vector3,
    groundY: number,
    aoeRadius = 8.5,
    lengthMeters = 10.0,
    onImpact?: (pos: THREE.Vector3, aoeRadius: number) => void,
  ): void {
    const root = new THREE.Group();
    const { group: arrowGroup, materials: arrowMaterials } = buildBowkillArrowVisual(
      lengthMeters,
      ARCHER_VFX_PALETTE.brightEmerald,
      ARCHER_VFX_PALETTE.coreEmerald,
      ARCHER_VFX_PALETTE.emeraldGold,
      this.softGlowTex,
      true,
    );
    // Normalized bowkill tip points +Z -> rotateX(+PI/2) points tip straight DOWN (-Y)
    arrowGroup.rotation.x = Math.PI * 0.5;
    const startY = groundY + 15.5;
    arrowGroup.position.set(impactPos.x, startY, impactPos.z);
    root.add(arrowGroup);

    // Pre-build crater decal, soft mist glow & emerald-gold fissure cracks (revealed on impact)
    const craterGroup = new THREE.Group();
    craterGroup.position.set(impactPos.x, groundY + 0.05, impactPos.z);
    craterGroup.visible = false;
    const craterMaterials: THREE.Material[] = [];

    const craterGeo = new THREE.PlaneGeometry(aoeRadius * 1.75, aoeRadius * 1.75);
    const craterMat = new THREE.MeshBasicMaterial({
      map: this.craterTex,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    craterMat.userData.baseOpacity = 0.68;
    craterMaterials.push(craterMat);
    const craterMesh = new THREE.Mesh(craterGeo, craterMat);
    craterMesh.rotation.x = -Math.PI * 0.5;
    craterGroup.add(craterMesh);

    // Diffused impact bloom mist sprite so the colossal arrow radiates soft, dreamy light
    const impactGlowMat = new THREE.SpriteMaterial({
      map: this.softGlowTex,
      color: ARCHER_VFX_PALETTE.brightEmerald,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    impactGlowMat.userData.baseOpacity = 0.42;
    craterMaterials.push(impactGlowMat);
    const impactGlow = new THREE.Sprite(impactGlowMat);
    impactGlow.position.y = 1.65;
    impactGlow.scale.set(aoeRadius * 1.65, aoeRadius * 1.15, 1);
    craterGroup.add(impactGlow);

    const budget = getArcherVfxBudget(this.quality);
    const fissures: THREE.Mesh[] = [];
    for (let i = 0; i < budget.fissureCount; i++) {
      const fMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? ARCHER_VFX_PALETTE.brightEmerald : ARCHER_VFX_PALETTE.emeraldGold,
        transparent: true,
        opacity: 0.54,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      fMat.userData.baseOpacity = 0.54;
      craterMaterials.push(fMat);
      const fm = new THREE.Mesh(this.fissureGeo, fMat);
      const ang = (i / budget.fissureCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      fm.rotation.x = -Math.PI * 0.5;
      fm.rotation.z = ang;
      fm.position.y = 0.04;
      fm.scale.set(0.2, 0.8 + Math.random() * 0.9, 1);
      craterGroup.add(fm);
      fissures.push(fm);
    }

    root.add(craterGroup);
    this.scene.add(root);

    // Sky warning portal ring
    _tmpPos.set(impactPos.x, groundY + 0.12, impactPos.z);
    this.spawnSonicShockwave(
      _tmpPos,
      null,
      aoeRadius * 0.95,
      0.55,
      ARCHER_VFX_PALETTE.brightEmerald,
      ARCHER_VFX_PALETTE.emeraldGold,
      0.85,
    );

    this.colossalStrikes.push({
      root,
      arrowGroup,
      craterGroup,
      fissures,
      arrowMaterials,
      craterMaterials,
      age: 0,
      fallDuration: 0.34,
      holdDuration: 1.05,
      fadeDuration: 0.65,
      startY,
      groundY,
      impactFired: false,
      impactX: impactPos.x,
      impactZ: impactPos.z,
      aoeRadius,
      onImpact,
    });
  }

  private pushSmokePuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale0: number,
    scale1: number,
    maxAge: number,
    colorHex: number,
    baseOpacity: number,
    drag = 2.1,
    lift = 0.55,
    additive = false,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: additive ? this.softGlowTex : this.smokeTex,
      color: colorHex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      rotation: Math.random() * Math.PI * 2,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(scale0);
    this.scene.add(sprite);
    this.smokePuffs.push({
      sprite,
      mat,
      age: 0,
      maxAge,
      vx,
      vy,
      vz,
      drag,
      scale0,
      scale1,
      rotSpeed: (Math.random() - 0.5) * 0.72,
      baseOpacity,
      lift,
    });
  }

  /** Realistic billowing smoke & dust cloud erupting from Lv.50 Colossal Arrow ground impact */
  public spawnImpactSmokeBurst(center: THREE.Vector3, groundY: number, aoeRadius = 8.5): void {
    const budget = getArcherVfxBudget(this.quality);
    const ringCount = this.quality === 'low' ? 12 : this.quality === 'medium' ? 18 : 24;
    const plumeCount = this.quality === 'low' ? 6 : this.quality === 'medium' ? 9 : 13;
    const smokePalette = [0xd6d1c6, 0xc4b9a6, 0xb8c9bf, 0xa89f91];

    // 1. Expanding radial billowing ground dust & smoke ring
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
      const radialSpeed = aoeRadius * (0.95 + Math.random() * 0.65);
      const startOff = 0.5 + Math.random() * 0.9;
      const colorHex = smokePalette[i % smokePalette.length];
      this.pushSmokePuff(
        center.x + Math.cos(ang) * startOff,
        groundY + 0.35 + Math.random() * 0.55,
        center.z + Math.sin(ang) * startOff,
        Math.cos(ang) * radialSpeed,
        0.9 + Math.random() * 1.4,
        Math.sin(ang) * radialSpeed,
        1.5 + Math.random() * 0.85,
        aoeRadius * (0.58 + Math.random() * 0.26),
        1.45 + Math.random() * 0.65,
        colorHex,
        0.52 + Math.random() * 0.14,
        2.35,
        0.48,
        false,
      );
    }

    // 2. Soft upward billowing smoke plumes curling around the embedded colossal arrow
    for (let i = 0; i < plumeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 0.35 + Math.random() * 1.7;
      const spd = 1.2 + Math.random() * 2.4;
      const colorHex = i % 3 === 0 ? 0xbdd8cc : smokePalette[i % smokePalette.length];
      this.pushSmokePuff(
        center.x + Math.cos(ang) * dist,
        groundY + 0.5 + Math.random() * 1.0,
        center.z + Math.sin(ang) * dist,
        Math.cos(ang) * spd,
        2.2 + Math.random() * 2.8,
        Math.sin(ang) * spd,
        1.9 + Math.random() * 1.0,
        aoeRadius * (0.68 + Math.random() * 0.25),
        1.85 + Math.random() * 0.85,
        colorHex,
        0.44 + Math.random() * 0.14,
        1.55,
        0.62,
        false,
      );
    }

    // 3. Soft emerald-gold inner mist glowing warmly from within the smoke
    const mistCount = Math.max(4, Math.round(6 * budget.particleScale));
    for (let i = 0; i < mistCount; i++) {
      const ang = (i / mistCount) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 1.6 + Math.random() * 2.8;
      this.pushSmokePuff(
        center.x + Math.cos(ang) * 0.4,
        groundY + 0.75 + Math.random() * 0.9,
        center.z + Math.sin(ang) * 0.4,
        Math.cos(ang) * spd,
        0.8 + Math.random() * 1.6,
        Math.sin(ang) * spd,
        1.6,
        aoeRadius * 0.72,
        1.15 + Math.random() * 0.55,
        i % 2 === 0 ? ARCHER_VFX_PALETTE.brightEmerald : ARCHER_VFX_PALETTE.emeraldGold,
        0.24,
        1.8,
        0.35,
        true,
      );
    }
  }

  /** Subtle grounded dust puffs when jumping off or absorbing a landing */
  public spawnTakeoffDust(pos: THREE.Vector3, groundY: number, scale = 1.0): void {
    const count = this.quality === 'low' ? 6 : 9;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = (1.6 + Math.random() * 1.8) * scale;
      this.pushSmokePuff(
        pos.x + Math.cos(ang) * 0.25,
        groundY + 0.18,
        pos.z + Math.sin(ang) * 0.25,
        Math.cos(ang) * spd,
        0.35 + Math.random() * 0.45,
        Math.sin(ang) * spd,
        0.52 * scale,
        1.85 * scale,
        0.55 + Math.random() * 0.28,
        i % 2 === 0 ? 0xd6d1c6 : 0xb8c9bf,
        0.42,
        2.9,
        0.28,
        false,
      );
    }
  }

  public update(dt: number): void {
    // 1. Update InstancedMesh wind & debris particles
    let dirtyParticles = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirtyParticles = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _tmpMat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _tmpMat4);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.max(0, 1 - dt * 2.2);
      p.vz *= Math.max(0, 1 - dt * 2.2);
      p.rotX += p.rotSpd * dt;
      p.rotY += p.rotSpd * 0.7 * dt;
      const t = p.age / p.maxAge;
      const s = THREE.MathUtils.lerp(p.scale0, p.scale1, t);
      _tmpPos.set(p.x, p.y, p.z);
      _tmpEuler.set(p.rotX, p.rotY, p.rotZ);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(s, s * 1.65, s);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      this.particleMesh.setMatrixAt(i, _tmpMat4);
    }
    if (dirtyParticles) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Update afterimage silhouettes
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.age += dt;
      if (a.age >= a.maxAge) {
        this.scene.remove(a.group);
        for (const m of a.materials) m.dispose();
        this.afterimages.splice(i, 1);
        continue;
      }
      const k = 1 - a.age / a.maxAge;
      a.group.position.x += a.driftX * dt;
      a.group.position.z += a.driftZ * dt;
      a.group.scale.setScalar(1.0 + (1 - k) * 0.12);
      for (const m of a.materials) {
        const baseOp = typeof m.userData.baseOpacity === 'number' ? m.userData.baseOpacity : 0.3;
        m.opacity = Math.max(0, k * baseOp);
      }
    }

    // 3. Update sonic shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.scene.remove(s.mesh);
        s.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = s.age / s.maxAge;
      const easeOut = 1 - Math.pow(1 - t, 3);
      s.mesh.scale.setScalar(THREE.MathUtils.lerp(s.startScale, s.endScale, easeOut));
      s.mat.uniforms.uProgress.value = easeOut;
      s.mat.uniforms.uOpacity.value = s.baseOpacity * (1 - t);
    }

    // 4. Update vertical cyclone launch trails
    for (let i = this.cyclones.length - 1; i >= 0; i--) {
      const c = this.cyclones[i];
      c.age += dt;
      if (c.age >= c.maxAge) {
        this.scene.remove(c.group);
        for (const m of c.materials) m.dispose();
        this.cyclones.splice(i, 1);
        continue;
      }
      const t = c.age / c.maxAge;
      c.group.rotation.y += c.spinSpeed * dt;
      c.group.position.y += c.riseSpeed * dt * 0.35;
      c.group.scale.setScalar(THREE.MathUtils.lerp(0.85, c.endScale, t));
      const fade = Math.pow(Math.max(0, 1 - t), 1.15);
      for (const m of c.materials) {
        const baseOp = typeof m.userData.baseOpacity === 'number' ? m.userData.baseOpacity : 0.38;
        m.opacity = fade * baseOp;
      }
    }

    // 5. Update high-speed Drill Arrows (bowkill.glb)
    for (let i = this.drillArrows.length - 1; i >= 0; i--) {
      const d = this.drillArrows[i];
      d.age += dt;
      const step = d.speed * dt;
      d.traveled += step;
      d.group.position.addScaledVector(d.dir, step);
      d.helix.rotation.z += dt * 28.0;
      d.sparkAccum += dt;
      if (d.sparkAccum >= 0.032) {
        d.sparkAccum = 0;
        this.emitParticle(
          d.group.position.x + (Math.random() - 0.5) * 0.35,
          d.group.position.y + (Math.random() - 0.5) * 0.35,
          d.group.position.z + (Math.random() - 0.5) * 0.35,
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 1.8,
          (Math.random() - 0.5) * 2.2,
          0.95,
          0.28,
          ARCHER_VFX_PALETTE.windJade,
          0,
        );
      }
      if (d.traveled - d.lastRingDist >= 4.2) {
        d.lastRingDist = d.traveled;
        this.spawnSonicShockwave(
          d.group.position,
          d.dir,
          1.75,
          0.26,
          ARCHER_VFX_PALETTE.brightEmerald,
          ARCHER_VFX_PALETTE.coreEmerald,
          0.75,
        );
      }
      if (d.age >= d.maxAge || d.traveled >= d.maxDist) {
        this.scene.remove(d.group);
        this.disposeArrowGroup(d.group, d.materials);
        this.drillArrows.splice(i, 1);
      }
    }

    // 6. Update Lv.50 Colossal 10m Arrow Ground Strikes
    for (let i = this.colossalStrikes.length - 1; i >= 0; i--) {
      const c = this.colossalStrikes[i];
      c.age += dt;
      const totalLife = c.fallDuration + c.holdDuration + c.fadeDuration;
      if (c.age >= totalLife) {
        this.scene.remove(c.root);
        this.disposeArrowGroup(c.arrowGroup, c.arrowMaterials);
        c.craterGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.geometry !== this.fissureGeo) {
            obj.geometry.dispose();
          }
        });
        for (const m of c.craterMaterials) m.dispose();
        this.colossalStrikes.splice(i, 1);
        continue;
      }

      if (c.age < c.fallDuration) {
        const ft = c.age / c.fallDuration;
        const easeIn = ft * ft * ft;
        c.arrowGroup.position.y = THREE.MathUtils.lerp(c.startY, c.groundY + 3.2, easeIn);
        c.arrowGroup.rotation.z += dt * 16.0;
      } else {
        c.arrowGroup.position.y = c.groundY + 3.1;
        if (!c.impactFired) {
          c.impactFired = true;
          c.craterGroup.visible = true;
          _tmpPos.set(c.impactX, c.groundY + 0.14, c.impactZ);

          // Dual expanding ground shockwaves: emerald-gold energy + earthy dust wave
          this.spawnSonicShockwave(
            _tmpPos,
            null,
            c.aoeRadius * 1.45,
            0.78,
            ARCHER_VFX_PALETTE.brightEmerald,
            ARCHER_VFX_PALETTE.emeraldGold,
            1.0,
          );
          this.spawnSonicShockwave(
            _tmpPos,
            null,
            c.aoeRadius * 1.15,
            0.92,
            ARCHER_VFX_PALETTE.dustEarth,
            ARCHER_VFX_PALETTE.solarGold,
            0.7,
          );
          const budget = getArcherVfxBudget(this.quality);
          this.spawnImpactSmokeBurst(_tmpPos, c.groundY, c.aoeRadius);
          this.spawnWindParticles(_tmpPos, budget.debrisCount, 9.5, ARCHER_VFX_PALETTE.brightEmerald, 5.8, 12.0, 1.5);
          this.spawnWindParticles(_tmpPos, Math.round(budget.debrisCount * 0.6), 7.2, ARCHER_VFX_PALETTE.emeraldGold, 4.2, 14.0, 1.25);

          c.onImpact?.(_tmpPos.clone(), c.aoeRadius);
        }

        const postAge = c.age - c.fallDuration;
        const fissureGrow = Math.min(1, postAge / 0.22);
        for (let k = 0; k < c.fissures.length; k++) {
          const fm = c.fissures[k];
          const targetLen = c.aoeRadius * (0.72 + (k % 3) * 0.26);
          fm.scale.x = THREE.MathUtils.lerp(0.2, targetLen, fissureGrow);
        }

        if (postAge > c.holdDuration) {
          const fadeT = (postAge - c.holdDuration) / c.fadeDuration;
          const alpha = Math.max(0, 1 - fadeT);
          for (const m of c.arrowMaterials) {
            const baseOp = typeof m.userData.baseOpacity === 'number' ? m.userData.baseOpacity : 0.75;
            m.opacity = alpha * baseOp;
          }
          for (const m of c.craterMaterials) {
            const baseOp = typeof m.userData.baseOpacity === 'number' ? m.userData.baseOpacity : 0.58;
            m.opacity = alpha * baseOp;
          }
        }
      }
    }

    // 7. Update billowing smoke & dust clouds (NormalBlending for organic soft scattering)
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const sp = this.smokePuffs[i];
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        this.scene.remove(sp.sprite);
        sp.mat.dispose();
        this.smokePuffs.splice(i, 1);
        continue;
      }
      const t = sp.age / sp.maxAge;
      const damp = Math.max(0, 1 - sp.drag * dt);
      sp.vx *= damp;
      sp.vz *= damp;
      sp.vy = sp.vy * Math.max(0, 1 - dt * 1.1) + sp.lift * dt;
      sp.sprite.position.x += sp.vx * dt;
      sp.sprite.position.y += sp.vy * dt;
      sp.sprite.position.z += sp.vz * dt;
      const easeOut = 1 - Math.pow(1 - t, 2.4);
      const sz = THREE.MathUtils.lerp(sp.scale0, sp.scale1, easeOut);
      sp.sprite.scale.setScalar(sz);
      sp.mat.rotation += sp.rotSpeed * dt;
      // Fast natural billow-in, slow feathered dissolve-out
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = Math.pow(Math.max(0, 1 - t), 1.45);
      sp.mat.opacity = fadeIn * fadeOut * sp.baseOpacity;
    }
  }

  private disposeArrowGroup(group: THREE.Group, materials: THREE.Material[]): void {
    const sharedBowParts = new Set(getBowKillSkillParts().map((p) => p.geometry));
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry && !sharedBowParts.has(obj.geometry)) {
        obj.geometry.dispose();
      }
    });
    for (const m of materials) m.dispose();
  }

  public dispose(): void {
    for (const a of this.afterimages) {
      this.scene.remove(a.group);
      for (const m of a.materials) m.dispose();
    }
    this.afterimages.length = 0;

    for (const s of this.shockwaves) {
      this.scene.remove(s.mesh);
      s.mat.dispose();
    }
    this.shockwaves.length = 0;

    for (const c of this.cyclones) {
      this.scene.remove(c.group);
      for (const m of c.materials) m.dispose();
    }
    this.cyclones.length = 0;

    for (const d of this.drillArrows) {
      this.scene.remove(d.group);
      this.disposeArrowGroup(d.group, d.materials);
    }
    this.drillArrows.length = 0;

    for (const c of this.colossalStrikes) {
      this.scene.remove(c.root);
      this.disposeArrowGroup(c.arrowGroup, c.arrowMaterials);
      for (const m of c.craterMaterials) m.dispose();
    }
    this.colossalStrikes.length = 0;

    for (const sp of this.smokePuffs) {
      this.scene.remove(sp.sprite);
      sp.mat.dispose();
    }
    this.smokePuffs.length = 0;

    this.scene.remove(this.particleMesh);
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.softGlowTex.dispose();
    this.smokeTex.dispose();
    this.craterTex.dispose();
    this.shockPlaneGeo.dispose();
    this.cycloneRingGeo.dispose();
    this.afterimageBodyGeo.dispose();
    this.afterimageCloakGeo.dispose();
    this.afterimageBowArcGeo.dispose();
    this.fissureGeo.dispose();
  }
}

export { _tmpUp };
