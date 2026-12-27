import * as THREE from 'three';
import { createSkillGlbGroup, getSwordAuraSkillParts } from './character/glbModels';

function createSoftSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const puffs = [
      { x: 64, y: 64, r: 58, a: 0.42 },
      { x: 48, y: 52, r: 38, a: 0.36 },
      { x: 80, y: 54, r: 36, a: 0.34 },
      { x: 54, y: 78, r: 38, a: 0.32 },
      { x: 76, y: 76, r: 34, a: 0.3 },
      { x: 64, y: 44, r: 30, a: 0.24 },
      { x: 40, y: 68, r: 28, a: 0.24 },
      { x: 88, y: 68, r: 28, a: 0.22 },
    ];
    for (const p of puffs) {
      const g = ctx.createRadialGradient(p.x, p.y, p.r * 0.08, p.x, p.y, p.r);
      g.addColorStop(0, `rgba(255,255,255,${p.a})`);
      g.addColorStop(0.45, `rgba(255,250,245,${p.a * 0.65})`);
      g.addColorStop(0.78, `rgba(240,235,245,${p.a * 0.22})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEnergyBeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const gx = ctx.createLinearGradient(0, 0, w, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.22, 'rgba(255,255,255,0.45)');
    gx.addColorStop(0.5, 'rgba(255,255,255,1.0)');
    gx.addColorStop(0.78, 'rgba(255,255,255,0.45)');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gx;
    ctx.fillRect(0, 0, w, h);

    // Soft longitudinal fade at tip and root
    ctx.globalCompositeOperation = 'destination-in';
    const gy = ctx.createLinearGradient(0, 0, 0, h);
    gy.addColorStop(0, 'rgba(255,255,255,0)');
    gy.addColorStop(0.1, 'rgba(255,255,255,0.92)');
    gy.addColorStop(0.86, 'rgba(255,255,255,1)');
    gy.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gy;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface PuffParticle {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
  delay: number;
  drag: number;
}

interface PillarFX {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  baseRadius: number;
  maxHeight: number;
  baseOpacity: number;
  life: number;
  maxLife: number;
  delay: number;
}

interface BeamFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  wallMesh?: THREE.Mesh;
  wallMat?: THREE.MeshBasicMaterial;
  baseWidth: number;
  coreBaseWidth: number;
  maxLength: number;
  wallHeight: number;
  life: number;
  maxLife: number;
  delay: number;
}

interface RingWaveFX {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  life: number;
  maxLife: number;
  delay: number;
}

interface DomeFX {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  life: number;
  maxLife: number;
}

interface IceSpikeFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  baseY: number;
  radius: number;
  maxHeight: number;
  delay: number;
  life: number;
  maxLife: number;
}

interface IceBoulderFX {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  shellMesh: THREE.Mesh;
  shellMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshBasicMaterial;
  spikeMat: THREE.MeshStandardMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  pos: THREE.Vector3;
  dirX: number;
  dirZ: number;
  speed: number;
  radius: number;
  distTraveled: number;
  maxRange: number;
  trailTimer: number;
  hasHitPlayer: boolean;
  onHitPlayer?: (impactPos: THREE.Vector3, dir: THREE.Vector3) => void;
}

interface SummitWaveSlashFX {
  group: THREE.Group;
  shaderMats: THREE.ShaderMaterial[];
  pos: THREE.Vector3;
  dirX: number;
  dirZ: number;
  speed: number;
  halfWidth: number;
  distTraveled: number;
  maxRange: number;
  trailTimer: number;
  hasHitPlayer: boolean;
  onHitPlayer?: (impactPos: THREE.Vector3, dir: THREE.Vector3) => void;
}

interface SummitDivineSwordFX {
  rootGroup: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  target: THREE.Vector3;
  delay: number;
  fallTimer: number;
  fallDur: number;
  holdTimer: number;
  maxHold: number;
  impacted: boolean;
  circleRadius: number;
  onImpact?: (target: THREE.Vector3) => void;
}

function buildCrescentBladeWaveGeo(
  innerR: number,
  outerR: number,
  arcAngle: number,
  radialSegs = 28,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const startA = -arcAngle * 0.5;
  for (let i = 0; i <= radialSegs; i++) {
    const u = i / radialSegs;
    const a = startA + u * arcAngle;
    const edgeTaper = Math.sin(u * Math.PI);
    const rOut = innerR + (outerR - innerR) * (0.35 + 0.65 * edgeTaper);
    const rIn = innerR;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const liftOut = (1 - edgeTaper) * 0.15;
    positions.push(sinA * rIn, 0, cosA * rIn - rIn * 0.8);
    uvs.push(u, 0);
    positions.push(sinA * rOut, liftOut, cosA * rOut - rIn * 0.8);
    uvs.push(u, 1);
  }
  for (let i = 0; i < radialSegs; i++) {
    const i0 = i * 2;
    indices.push(i0, i0 + 1, i0 + 2);
    indices.push(i0 + 1, i0 + 3, i0 + 2);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class BossSkillVfxManager {
  private readonly scene: THREE.Scene;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly beamTex: THREE.CanvasTexture;
  private readonly pillarGeo: THREE.CylinderGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly beamPlaneGeo: THREE.PlaneGeometry;
  private readonly beamWallGeo: THREE.PlaneGeometry;
  private readonly domeGeo: THREE.SphereGeometry;
  private readonly coreSphereGeo: THREE.SphereGeometry;
  private readonly iceSpikeGeo: THREE.BufferGeometry;
  private readonly iceBoulderGeo: THREE.IcosahedronGeometry;
  private readonly crescentWaveGeo: THREE.BufferGeometry;
  private readonly puffs: PuffParticle[] = [];
  private readonly pillars: PillarFX[] = [];
  private readonly beams: BeamFX[] = [];
  private readonly rings: RingWaveFX[] = [];
  private readonly domes: DomeFX[] = [];
  private readonly iceSpikes: IceSpikeFX[] = [];
  private readonly iceBoulders: IceBoulderFX[] = [];
  private readonly summitWaveSlashes: SummitWaveSlashFX[] = [];
  private readonly summitDivineSwords: SummitDivineSwordFX[] = [];
  private readonly light: THREE.PointLight;
  private lightFlash = 0;
  private maxPuffs = 180;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.smokeTex = createSoftSmokeTexture();
    this.beamTex = createEnergyBeamTexture();
    this.pillarGeo = new THREE.CylinderGeometry(0.18, 0.85, 1.0, 14, 1, true);
    this.pillarGeo.translate(0, 0.5, 0);
    this.ringGeo = new THREE.RingGeometry(0.68, 1.0, 64);
    this.ringGeo.rotateX(-Math.PI * 0.5);
    this.beamPlaneGeo = new THREE.PlaneGeometry(1.0, 1.0);
    this.beamPlaneGeo.rotateX(-Math.PI * 0.5);
    this.beamPlaneGeo.translate(0, 0, 0.5);
    this.beamWallGeo = new THREE.PlaneGeometry(1.0, 1.0);
    this.beamWallGeo.rotateY(Math.PI * 0.5);
    this.beamWallGeo.translate(0, 0.5, 0.5);
    this.domeGeo = new THREE.SphereGeometry(1.0, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    this.coreSphereGeo = new THREE.SphereGeometry(1.0, 16, 12);

    const spireGeo = new THREE.CylinderGeometry(0.0, 1.0, 1.0, 7, 3);
    spireGeo.translate(0, 0.5, 0);
    const spPos = spireGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < spPos.count; i++) {
      const vx = spPos.getX(i);
      const vy = spPos.getY(i);
      const vz = spPos.getZ(i);
      if (vy > 0.02 && vy < 0.98) {
        const taper = 1.0 + Math.sin(vy * Math.PI) * 0.16;
        const ridge = 0.84 + 0.24 * Math.sin(Math.atan2(vz, vx) * 3.0 + vy * 5.2);
        const leanX = vy * 0.06;
        spPos.setXYZ(i, vx * taper * ridge + leanX, vy, vz * taper * ridge);
      } else if (vy >= 0.98) {
        spPos.setXYZ(i, 0.07, vy, 0.02);
      }
    }
    spireGeo.computeVertexNormals();
    this.iceSpikeGeo = spireGeo;

    this.iceBoulderGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const bPos = this.iceBoulderGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      const bump = 0.84 + 0.21 * Math.sin(vx * 4.3 + vy * 3.7) * Math.cos(vz * 4.1 - vx * 2.3);
      bPos.setXYZ(i, vx * bump, vy * bump, vz * bump);
    }
    this.iceBoulderGeo.computeVertexNormals();

    this.crescentWaveGeo = buildCrescentBladeWaveGeo(1.15, 2.95, Math.PI * 0.92, 30);

    this.light = new THREE.PointLight(0xff6b35, 0, 28, 1.6);
    this.light.castShadow = false;
    this.scene.add(this.light);
  }

  public setQuality(quality: 'low' | 'medium' | 'high'): void {
    this.maxPuffs = quality === 'low' ? 105 : quality === 'medium' ? 155 : 220;
    while (this.puffs.length > this.maxPuffs) {
      const oldest = this.puffs.shift();
      if (oldest) {
        this.scene.remove(oldest.sprite);
        oldest.mat.dispose();
      }
    }
  }

  private addPuff(params: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    colorHex: number;
    additive: boolean;
    startScale: number;
    endScale: number;
    opacity: number;
    maxLife: number;
    delay?: number;
    drag?: number;
  }): void {
    if (this.puffs.length >= this.maxPuffs) {
      const oldest = this.puffs.shift();
      if (oldest) {
        this.scene.remove(oldest.sprite);
        oldest.mat.dispose();
      }
    }
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: params.colorHex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: params.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      rotation: Math.random() * Math.PI * 2,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(params.x, params.y, params.z);
    sprite.scale.setScalar(params.startScale);
    sprite.visible = (params.delay ?? 0) <= 0;
    this.scene.add(sprite);
    this.puffs.push({
      sprite,
      mat,
      vx: params.vx,
      vy: params.vy,
      vz: params.vz,
      startScale: params.startScale,
      endScale: params.endScale,
      baseOpacity: params.opacity,
      rotSpeed: (Math.random() - 0.5) * 1.4,
      life: 0,
      maxLife: params.maxLife,
      delay: params.delay ?? 0,
      drag: params.drag ?? 1.8,
    });
  }

  private addPillar(params: {
    x: number;
    y: number;
    z: number;
    radius: number;
    height: number;
    colorHex: number;
    opacity: number;
    maxLife: number;
    delay?: number;
  }): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(params.colorHex) },
        uOpacity: { value: 0 },
        uTime: { value: Math.random() * 10 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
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
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewV;
        void main() {
          if (uOpacity <= 0.002) discard;
          float vFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
          float fres = pow(clamp(abs(dot(normalize(vNormalV), normalize(vViewV))), 0.0, 1.0), 0.72);
          float flameA = 0.5 + 0.5 * sin(vUv.x * 37.699 + uTime * 5.4 + sin(vUv.y * 9.0 - uTime * 8.0) * 1.4);
          float flameB = 0.5 + 0.5 * sin(vUv.x * 62.83 - uTime * 3.8 + vUv.y * 14.0);
          float wisp = smoothstep(0.18, 0.92, flameA * 0.62 + flameB * 0.38);
          float rise = 0.68 + 0.32 * sin(vUv.y * 16.0 - uTime * 13.0);
          float alpha = vFade * fres * wisp * rise * uOpacity * 1.15;
          vec3 col = mix(uColor, vec3(1.0, 0.95, 0.80), clamp(pow(1.0 - vUv.y, 1.8) * 0.62 * fres + wisp * 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col * 1.42, clamp(alpha, 0.0, 1.0));
        }
      `,
    });
    const mesh = new THREE.Mesh(this.pillarGeo, mat);
    mesh.position.set(params.x, params.y, params.z);
    mesh.scale.set(params.radius, 0.05, params.radius);
    mesh.visible = false;
    this.scene.add(mesh);
    this.pillars.push({
      mesh,
      mat,
      baseRadius: params.radius,
      maxHeight: params.height,
      baseOpacity: params.opacity,
      life: 0,
      maxLife: params.maxLife,
      delay: params.delay ?? 0,
    });
  }

  private addRingWave(params: {
    x: number;
    y: number;
    z: number;
    colorHex: number;
    startScale: number;
    endScale: number;
    opacity: number;
    maxLife: number;
    delay?: number;
  }): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(params.colorHex) },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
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
        uniform float uOpacity;
        uniform float uTime;
        varying vec3 vLocalPos;
        void main() {
          if (uOpacity <= 0.002) discard;
          float r = length(vLocalPos.xz);
          float band = smoothstep(0.68, 0.84, r) * smoothstep(1.0, 0.86, r);
          float ang = atan(vLocalPos.z, vLocalPos.x);
          float ripple = 0.82 + 0.18 * sin(ang * 14.0 + uTime * 9.0);
          float core = smoothstep(0.80, 0.90, r) * smoothstep(0.96, 0.88, r);
          float alpha = band * ripple * uOpacity;
          vec3 col = mix(uColor, vec3(1.0, 0.96, 0.86), core * 0.65);
          gl_FragColor = vec4(col * 1.25, clamp(alpha, 0.0, 1.0));
        }
      `,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(params.x, params.y, params.z);
    mesh.scale.setScalar(params.startScale);
    mesh.visible = false;
    this.scene.add(mesh);
    this.rings.push({
      mesh,
      mat,
      startScale: params.startScale,
      endScale: params.endScale,
      baseOpacity: params.opacity,
      life: 0,
      maxLife: params.maxLife,
      delay: params.delay ?? 0,
    });
  }

  private addDome(origin: THREE.Vector3, endScale: number, colorHex: number, opacity = 0.52): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: opacity },
        uColor: { value: new THREE.Color(colorHex) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalMatrix * normal;
          vNormalView = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
          vViewDir = dot(mvPos.xyz, mvPos.xyz) > 1e-6 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        void main() {
          if (uOpacity <= 0.002) discard;
          vec3 nv = normalize(vNormalView);
          vec3 vd = normalize(vViewDir);
          float fres = pow(max(1.0 - abs(dot(nv, vd)), 1e-4), 1.9);
          float ang = atan(vLocalPos.z, vLocalPos.x);
          float streaks = 0.52 + 0.48 * sin(ang * 14.0 + vLocalPos.y * 11.0);
          float fractures = smoothstep(0.32, 0.95, sin(ang * 9.0 - vLocalPos.y * 15.0) * 0.5 + 0.5);
          float edge = smoothstep(0.0, 0.22, vLocalPos.y) * smoothstep(1.0, 0.16, vLocalPos.y);
          float alpha = (fres * 0.92 + fractures * 0.22) * streaks * (0.35 + 0.65 * edge) * uOpacity;
          vec3 col = mix(uColor, vec3(1.0, 0.94, 0.80), clamp(fres * 0.45 + fractures * 0.35, 0.0, 1.0));
          gl_FragColor = vec4(clamp(col * 1.38, vec3(0.0), vec3(5.0)), clamp(alpha, 0.0, 1.0));
        }
      `,
    });
    const mesh = new THREE.Mesh(this.domeGeo, mat);
    mesh.position.set(origin.x, origin.y + 0.05, origin.z);
    mesh.scale.set(0.5, 0.4, 0.5);
    this.scene.add(mesh);
    this.domes.push({
      mesh,
      mat,
      startScale: 0.9,
      endScale,
      baseOpacity: opacity,
      life: 0,
      maxLife: 0.68,
    });
  }

  private flashLight(origin: THREE.Vector3, colorHex: number, strength = 1.6): void {
    this.light.position.set(origin.x, origin.y + 2.6, origin.z);
    this.light.color.setHex(colorHex);
    this.lightFlash = strength;
  }

  /**
   * 4-way simultaneous glowing cross eruption (+) with volumetric beam slabs,
   * marching energy pillars, fiery violet glow clouds, and curling ash smoke.
   */
  public spawnCrossEruption(
    origin: THREE.Vector3,
    crossYaw: number,
    length: number,
    halfWidth: number,
    primaryHex = 0xd946ef,
    coreHex = 0xfef08a,
    withVerticalWalls = false,
  ): void {
    this.flashLight(origin, primaryHex, 2.2);
    this.addRingWave({
      x: origin.x,
      y: origin.y + 0.14,
      z: origin.z,
      colorHex: coreHex,
      startScale: 1.2,
      endScale: halfWidth * 5.2,
      opacity: 0.95,
      maxLife: 0.62,
    });
    this.addRingWave({
      x: origin.x,
      y: origin.y + 0.18,
      z: origin.z,
      colorHex: primaryHex,
      startScale: 0.9,
      endScale: halfWidth * 7.2,
      opacity: 0.78,
      maxLife: 0.85,
      delay: 0.06,
    });
    this.addDome(origin, halfWidth * 3.6, primaryHex, 0.56);
    this.addPillar({
      x: origin.x,
      y: origin.y,
      z: origin.z,
      radius: halfWidth * 1.15,
      height: 11.5,
      colorHex: coreHex,
      opacity: 0.72,
      maxLife: 0.65,
    });

    // Center billowing mist plume
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.6 + Math.random() * 2.8;
      this.addPuff({
        x: origin.x + Math.cos(a) * 0.9,
        y: origin.y + 0.8 + Math.random() * 1.4,
        z: origin.z + Math.sin(a) * 0.9,
        vx: Math.cos(a) * spd,
        vy: 2.2 + Math.random() * 2.6,
        vz: Math.sin(a) * spd,
        colorHex: i % 2 === 0 ? primaryHex : coreHex,
        additive: true,
        startScale: 2.6,
        endScale: 6.8,
        opacity: 0.48,
        maxLife: 0.95 + Math.random() * 0.35,
      });
    }

    // All 4 directional arms simultaneously!
    for (let arm = 0; arm < 4; arm++) {
      const ang = crossYaw + arm * (Math.PI * 0.5);
      const sx = Math.sin(ang);
      const cz = Math.cos(ang);

      // Sweeping ground energy beam along the full arm length
      const outerMat = new THREE.MeshBasicMaterial({
        map: this.beamTex,
        color: primaryHex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        map: this.beamTex,
        color: coreHex,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beamBaseWidth = halfWidth * 2.45;
      const coreBaseWidth = halfWidth * 0.95;
      const beamMesh = new THREE.Mesh(this.beamPlaneGeo, outerMat);
      beamMesh.position.set(origin.x, origin.y + 0.22, origin.z);
      beamMesh.rotation.y = ang;
      beamMesh.scale.set(beamBaseWidth, 1, 0.5);

      const coreMesh = new THREE.Mesh(this.beamPlaneGeo, coreMat);
      coreMesh.position.set(origin.x, origin.y + 0.28, origin.z);
      coreMesh.rotation.y = ang;
      coreMesh.scale.set(coreBaseWidth, 1, 0.5);

      let wallMesh: THREE.Mesh | undefined;
      let wallMat: THREE.MeshBasicMaterial | undefined;
      const wallHeight = withVerticalWalls ? halfWidth * 2.55 : 0;
      if (withVerticalWalls) {
        wallMat = new THREE.MeshBasicMaterial({
          map: this.beamTex,
          color: primaryHex,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        wallMesh = new THREE.Mesh(this.beamWallGeo, wallMat);
        wallMesh.position.set(origin.x, origin.y + 0.1, origin.z);
        wallMesh.rotation.y = ang;
        wallMesh.scale.set(1, wallHeight, 0.5);
        this.scene.add(wallMesh);
      }

      this.scene.add(beamMesh, coreMesh);
      this.beams.push({
        mesh: beamMesh,
        mat: outerMat,
        coreMesh,
        coreMat,
        wallMesh,
        wallMat,
        baseWidth: beamBaseWidth,
        coreBaseWidth,
        maxLength: length,
        wallHeight,
        life: 0,
        maxLife: 0.94,
        delay: 0,
      });

      // Marching energy pillars + soft glowing mist + dark rising ash smoke along each arm
      const steps = 6;
      for (let s = 1; s <= steps; s++) {
        const dist = (s / steps) * length;
        const px = origin.x + sx * dist;
        const pz = origin.z + cz * dist;
        const delay = s * 0.032;

        // Vertical energy spire
        this.addPillar({
          x: px,
          y: origin.y,
          z: pz,
          radius: halfWidth * (0.68 - s * 0.045),
          height: 5.5 + (steps - s) * 0.75 + Math.random() * 1.4,
          colorHex: s % 2 === 0 ? coreHex : primaryHex,
          opacity: 0.65,
          maxLife: 0.56,
          delay,
        });

        // Radiant glowing mist cloud
        this.addPuff({
          x: px + (Math.random() - 0.5) * halfWidth * 0.7,
          y: origin.y + 0.85,
          z: pz + (Math.random() - 0.5) * halfWidth * 0.7,
          vx: sx * (1.2 + Math.random() * 1.6) + (Math.random() - 0.5) * 1.4,
          vy: 1.8 + Math.random() * 2.4,
          vz: cz * (1.2 + Math.random() * 1.6) + (Math.random() - 0.5) * 1.4,
          colorHex: s % 2 === 1 ? primaryHex : coreHex,
          additive: true,
          startScale: 2.2,
          endScale: 5.8 + Math.random() * 1.5,
          opacity: 0.44,
          maxLife: 0.85 + Math.random() * 0.35,
          delay,
        });

        // Soft volumetric ash/smoke billowing above the beam
        this.addPuff({
          x: px + (Math.random() - 0.5) * halfWidth,
          y: origin.y + 1.25,
          z: pz + (Math.random() - 0.5) * halfWidth,
          vx: (Math.random() - 0.5) * 1.6,
          vy: 2.4 + Math.random() * 2.0,
          vz: (Math.random() - 0.5) * 1.6,
          colorHex: 0x2a1428,
          additive: false,
          startScale: 2.4,
          endScale: 6.4,
          opacity: 0.36,
          maxLife: 1.15 + Math.random() * 0.35,
          delay: delay + 0.04,
          drag: 1.2,
        });
      }
    }
  }

  /**
   * Giant circular hellfire / quake slam eruption with double expanding shockwave rings,
   * fresnel energy dome, radial billowing dust/smoke ring, and perimeter magma pillars.
   */
  public spawnSlamEruption(
    origin: THREE.Vector3,
    radius: number,
    primaryHex = 0xff2e00,
    coreHex = 0xfef08a,
  ): void {
    const isHuge = radius >= 8.5;
    this.flashLight(origin, primaryHex, isHuge ? 2.4 : 1.7);

    this.addRingWave({
      x: origin.x,
      y: origin.y + 0.14,
      z: origin.z,
      colorHex: primaryHex,
      startScale: 0.8,
      endScale: radius * 1.08,
      opacity: 0.96,
      maxLife: 0.65,
    });
    this.addRingWave({
      x: origin.x,
      y: origin.y + 0.2,
      z: origin.z,
      colorHex: coreHex,
      startScale: 0.5,
      endScale: radius * 0.86,
      opacity: 0.88,
      maxLife: 0.52,
      delay: 0.05,
    });
    this.addRingWave({
      x: origin.x,
      y: origin.y + 0.12,
      z: origin.z,
      colorHex: 0xff6b2b,
      startScale: 1.4,
      endScale: radius * 1.28,
      opacity: 0.55,
      maxLife: 0.92,
      delay: 0.1,
    });
    this.addDome(origin, radius * 0.9, primaryHex, isHuge ? 0.54 : 0.42);

    const puffCount = isHuge ? 22 : 14;
    for (let i = 0; i < puffCount; i++) {
      const ang = (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const sx = Math.sin(ang);
      const cz = Math.cos(ang);
      const rStart = radius * (0.18 + Math.random() * 0.28);
      const spd = radius * (0.85 + Math.random() * 0.45);
      // Glowing ember mist puff
      this.addPuff({
        x: origin.x + sx * rStart,
        y: origin.y + 0.65 + Math.random() * 0.6,
        z: origin.z + cz * rStart,
        vx: sx * spd,
        vy: 1.6 + Math.random() * 2.4,
        vz: cz * spd,
        colorHex: i % 3 === 0 ? coreHex : primaryHex,
        additive: true,
        startScale: isHuge ? 2.6 : 1.9,
        endScale: isHuge ? 6.8 : 4.8,
        opacity: 0.45,
        maxLife: 0.82 + Math.random() * 0.35,
        drag: 2.0,
      });
      // Soft rolling ground dust/smoke puff
      if (i % 2 === 0) {
        this.addPuff({
          x: origin.x + sx * (radius * 0.42),
          y: origin.y + 0.9,
          z: origin.z + cz * (radius * 0.42),
          vx: sx * (spd * 0.65),
          vy: 2.2 + Math.random() * 2.0,
          vz: cz * (spd * 0.65),
          colorHex: 0x3b201c,
          additive: false,
          startScale: isHuge ? 2.8 : 2.0,
          endScale: isHuge ? 7.4 : 5.2,
          opacity: 0.36,
          maxLife: 1.2 + Math.random() * 0.4,
          delay: 0.04,
          drag: 1.4,
        });
      }
    }

    const spireCount = isHuge ? 8 : 5;
    for (let i = 0; i < spireCount; i++) {
      const ang = (i / spireCount) * Math.PI * 2 + 0.2;
      const dist = radius * 0.62;
      this.addPillar({
        x: origin.x + Math.sin(ang) * dist,
        y: origin.y,
        z: origin.z + Math.cos(ang) * dist,
        radius: isHuge ? 1.55 : 1.05,
        height: isHuge ? 6.2 + Math.random() * 2.2 : 4.0 + Math.random() * 1.4,
        colorHex: i % 2 === 0 ? primaryHex : coreHex,
        opacity: 0.6,
        maxLife: 0.52,
        delay: 0.05 + (i % 2) * 0.04,
      });
    }
  }

  /**
   * Misty directional burst right where the boss unleashes a wave slash.
   */
  public spawnWaveBurst(origin: THREE.Vector3, yaw: number, colorHex: number): void {
    const sx = Math.sin(yaw);
    const cz = Math.cos(yaw);
    this.flashLight(origin, colorHex, 1.3);
    for (let i = 0; i < 8; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const a = yaw + spread;
      const spd = 3.2 + Math.random() * 4.2;
      this.addPuff({
        x: origin.x + sx * 0.6,
        y: origin.y + 0.2 + (Math.random() - 0.5) * 0.7,
        z: origin.z + cz * 0.6,
        vx: Math.sin(a) * spd,
        vy: 0.4 + Math.random() * 1.8,
        vz: Math.cos(a) * spd,
        colorHex: i % 2 === 0 ? colorHex : 0xfef08a,
        additive: true,
        startScale: 1.5,
        endScale: 4.4,
        opacity: 0.48,
        maxLife: 0.58 + Math.random() * 0.25,
        drag: 2.4,
      });
    }
  }

  /**
   * Golden radiant aura burst used when a player revives inside the dungeon.
   */
  public spawnReviveAura(origin: THREE.Vector3): void {
    this.flashLight(origin, 0xfef08a, 1.8);
    this.addRingWave({
      x: origin.x,
      y: origin.y + 0.14,
      z: origin.z,
      colorHex: 0xfef08a,
      startScale: 0.4,
      endScale: 4.8,
      opacity: 0.9,
      maxLife: 0.7,
    });
    this.addPillar({
      x: origin.x,
      y: origin.y,
      z: origin.z,
      radius: 1.15,
      height: 6.2,
      colorHex: 0xfef08a,
      opacity: 0.62,
      maxLife: 0.72,
    });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.addPuff({
        x: origin.x + Math.sin(a) * 0.75,
        y: origin.y + 0.7,
        z: origin.z + Math.cos(a) * 0.75,
        vx: Math.sin(a) * 1.8,
        vy: 2.6 + Math.random() * 1.8,
        vz: Math.cos(a) * 1.8,
        colorHex: i % 2 === 0 ? 0xfef08a : 0xfbbf24,
        additive: true,
        startScale: 1.2,
        endScale: 3.1,
        opacity: 0.48,
        maxLife: 0.78,
        drag: 1.6,
      });
    }
  }

  public spawnIceSpikeBarrage(
    targetPos: THREE.Vector3,
    originPos?: THREE.Vector3,
    radius = 3.2,
  ): void {
    const primaryHex = 0x38bdf8;
    const coreHex = 0xe0f2fe;
    this.flashLight(targetPos, primaryHex, 2.0);

    const addSpike = (
      x: number,
      y: number,
      z: number,
      r: number,
      h: number,
      tiltX: number,
      tiltZ: number,
      delay: number,
      maxLife: number,
      isBright = false,
    ) => {
      if (this.iceSpikes.length >= 140) {
        const oldest = this.iceSpikes.shift();
        if (oldest) {
          this.scene.remove(oldest.mesh);
          oldest.mat.dispose();
        }
      }
      const mat = new THREE.MeshStandardMaterial({
        color: isBright ? 0xdbf6ff : 0x8be4ff,
        emissive: new THREE.Color(isBright ? 0x38bdf8 : 0x0284c7),
        emissiveIntensity: isBright ? 0.85 : 0.6,
        roughness: 0.14,
        metalness: 0.25,
        transparent: true,
        opacity: 0.92,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(this.iceSpikeGeo, mat);
      mesh.position.set(x, y - h, z);
      mesh.rotation.set(tiltX, Math.random() * Math.PI * 2, tiltZ);
      mesh.scale.set(r, h, r * (0.72 + Math.random() * 0.42));
      mesh.visible = delay <= 0;
      this.scene.add(mesh);
      this.iceSpikes.push({
        mesh,
        mat,
        baseY: y,
        radius: r,
        maxHeight: h,
        delay,
        life: 0,
        maxLife,
      });
    };

    this.addRingWave({
      x: targetPos.x,
      y: targetPos.y + 0.15,
      z: targetPos.z,
      colorHex: primaryHex,
      startScale: 0.5,
      endScale: radius * 1.68,
      opacity: 0.95,
      maxLife: 0.65,
    });
    this.addRingWave({
      x: targetPos.x,
      y: targetPos.y + 0.2,
      z: targetPos.z,
      colorHex: coreHex,
      startScale: 0.35,
      endScale: radius * 1.18,
      opacity: 0.9,
      maxLife: 0.48,
      delay: 0.05,
    });
    this.addPillar({
      x: targetPos.x,
      y: targetPos.y,
      z: targetPos.z,
      radius: radius * 0.65,
      height: 7.4,
      colorHex: coreHex,
      opacity: 0.62,
      maxLife: 0.54,
      delay: originPos ? 0.12 : 0,
    });

    if (originPos) {
      const dx = targetPos.x - originPos.x;
      const dz = targetPos.z - originPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.2) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const trailCount = Math.min(5, Math.max(2, Math.floor(dist / 3.0)));
        for (let i = 1; i <= trailCount; i++) {
          const f = i / (trailCount + 1);
          const sx = originPos.x + dx * f;
          const sz = originPos.z + dz * f;
          const perp = (i % 2 === 0 ? 1 : -1) * 0.45;
          const px = sx - dirZ * perp;
          const pz = sz + dirX * perp;
          const delay = (i - 1) * 0.045;
          const h = 1.9 + f * 1.8 + Math.random() * 0.5;
          const r = 0.42 + f * 0.24;
          addSpike(
            px,
            targetPos.y,
            pz,
            r,
            h,
            (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.22,
            delay,
            0.88,
            i % 2 === 0,
          );
          this.addPuff({
            x: px,
            y: targetPos.y + 0.35,
            z: pz,
            vx: (Math.random() - 0.5) * 1.2,
            vy: 1.4 + Math.random() * 1.0,
            vz: (Math.random() - 0.5) * 1.2,
            colorHex: coreHex,
            additive: true,
            startScale: 0.9,
            endScale: 2.5,
            opacity: 0.42,
            maxLife: 0.55,
            delay,
            drag: 2.0,
          });
        }
      }
    }

    const clusterDelay = originPos ? 0.14 : 0.0;
    for (let c = 0; c < 3; c++) {
      const a = (c / 3) * Math.PI * 2 + Math.random() * 0.5;
      const off = c === 0 ? 0.0 : 0.55;
      const h = c === 0 ? 5.2 : 3.9 + Math.random() * 0.7;
      const r = c === 0 ? 0.78 : 0.56;
      addSpike(
        targetPos.x + Math.cos(a) * off,
        targetPos.y,
        targetPos.z + Math.sin(a) * off,
        r,
        h,
        (Math.random() - 0.5) * 0.24,
        (Math.random() - 0.5) * 0.24,
        clusterDelay + c * 0.025,
        1.08,
        true,
      );
    }

    const ringCount = 8;
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const d = radius * (0.48 + Math.random() * 0.34);
      const sx = targetPos.x + Math.cos(ang) * d;
      const sz = targetPos.z + Math.sin(ang) * d;
      const outTilt = 0.24 + Math.random() * 0.2;
      const tiltX = Math.sin(ang) * outTilt;
      const tiltZ = -Math.cos(ang) * outTilt;
      addSpike(
        sx,
        targetPos.y,
        sz,
        0.44 + Math.random() * 0.26,
        2.5 + Math.random() * 1.45,
        tiltX,
        tiltZ,
        clusterDelay + 0.04 + (i % 3) * 0.025,
        0.96 + Math.random() * 0.16,
        i % 2 === 0,
      );
      this.addPuff({
        x: sx,
        y: targetPos.y + 0.45,
        z: sz,
        vx: Math.cos(ang) * (1.8 + Math.random() * 1.6),
        vy: 1.6 + Math.random() * 1.8,
        vz: Math.sin(ang) * (1.8 + Math.random() * 1.6),
        colorHex: i % 2 === 0 ? coreHex : primaryHex,
        additive: true,
        startScale: 1.15,
        endScale: 3.6,
        opacity: 0.44,
        maxLife: 0.72 + Math.random() * 0.22,
        delay: clusterDelay + 0.03,
        drag: 2.1,
      });
    }
  }

  public spawnRollingIceBoulder(
    origin: THREE.Vector3,
    yaw: number,
    speed = 16.0,
    range = 36,
    radius = 2.75,
    onHitPlayer?: (impactPos: THREE.Vector3, dir: THREE.Vector3) => void,
  ): void {
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const group = new THREE.Group();
    const startPos = new THREE.Vector3(origin.x + dirX * 3.0, origin.y, origin.z + dirZ * 3.0);
    group.position.set(startPos.x, startPos.y + radius * 0.92, startPos.z);

    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x9de6ff,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.68,
      roughness: 0.14,
      metalness: 0.24,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
    });
    const shellMesh = new THREE.Mesh(this.iceBoulderGeo, shellMat);
    shellMesh.scale.setScalar(radius);
    group.add(shellMesh);

    const spikeMat = new THREE.MeshStandardMaterial({
      color: 0xe0f7ff,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.22,
      flatShading: true,
    });
    const spikeDirs: ReadonlyArray<[number, number, number]> = [
      [1, 0.2, 0],
      [-1, -0.15, 0],
      [0, 1, 0.18],
      [0, -1, -0.18],
      [0.2, 0, 1],
      [-0.2, 0, -1],
      [0.7, 0.68, 0.4],
      [-0.65, -0.62, -0.45],
    ];
    for (const [sx, sy, sz] of spikeDirs) {
      const shard = new THREE.Mesh(this.iceSpikeGeo, spikeMat);
      const dir = new THREE.Vector3(sx, sy, sz).normalize();
      shard.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      shard.position.copy(dir).multiplyScalar(0.65);
      shard.scale.set(0.26, 0.66, 0.26);
      shellMesh.add(shard);
    }

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(this.coreSphereGeo, coreMat);
    coreMesh.scale.setScalar(radius * 0.56);
    group.add(coreMesh);

    const haloMat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.scale.setScalar(radius * 3.8);
    group.add(haloSprite);

    this.scene.add(group);
    this.flashLight(startPos, 0x38bdf8, 2.2);
    this.addRingWave({
      x: startPos.x,
      y: startPos.y + 0.15,
      z: startPos.z,
      colorHex: 0x7dd3fc,
      startScale: 1.0,
      endScale: radius * 2.9,
      opacity: 0.92,
      maxLife: 0.58,
    });

    this.iceBoulders.push({
      group,
      coreMesh,
      shellMesh,
      shellMat,
      coreMat,
      spikeMat,
      haloSprite,
      haloMat,
      pos: startPos,
      dirX,
      dirZ,
      speed,
      radius,
      distTraveled: 0,
      maxRange: range,
      trailTimer: 0,
      hasHitPlayer: false,
      onHitPlayer,
    });
  }

  public spawnSummitPlungeVfx(pos: THREE.Vector3, radius: number): void {
    this.flashLight(pos, 0x38bdf8, 2.8);
    this.addRingWave({
      x: pos.x,
      y: pos.y + 0.16,
      z: pos.z,
      colorHex: 0x38bdf8,
      startScale: 1.0,
      endScale: radius * 1.48,
      opacity: 0.96,
      maxLife: 0.72,
    });
    this.addRingWave({
      x: pos.x,
      y: pos.y + 0.22,
      z: pos.z,
      colorHex: 0x818cf8,
      startScale: 0.65,
      endScale: radius * 1.15,
      opacity: 0.88,
      maxLife: 0.56,
      delay: 0.06,
    });
    this.addDome(pos, radius * 0.98, 0x38bdf8, 0.54);
    this.addPillar({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      radius: radius * 0.52,
      height: 11.5,
      colorHex: 0x818cf8,
      opacity: 0.68,
      maxLife: 0.66,
    });

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 2.8 + Math.random() * 5.2;
      const isDark = i % 3 === 0;
      this.addPuff({
        x: pos.x + Math.cos(a) * (0.9 + Math.random() * 1.8),
        y: pos.y + 0.45 + Math.random() * 0.9,
        z: pos.z + Math.sin(a) * (0.9 + Math.random() * 1.8),
        vx: Math.cos(a) * spd,
        vy: 1.6 + Math.random() * 3.2,
        vz: Math.sin(a) * spd,
        colorHex: isDark ? 0x312e81 : i % 2 === 0 ? 0x7dd3fc : 0x38bdf8,
        additive: !isDark,
        startScale: 1.6,
        endScale: 5.2,
        opacity: isDark ? 0.55 : 0.48,
        maxLife: 0.85 + Math.random() * 0.35,
        drag: 2.3,
      });
    }
  }

  public spawnSummitIceWaveSlash(
    origin: THREE.Vector3,
    yaw: number,
    speed = 21.0,
    range = 30,
    halfWidth = 2.9,
    onHitPlayer?: (impactPos: THREE.Vector3, dir: THREE.Vector3) => void,
  ): void {
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const startPos = new THREE.Vector3(origin.x + dirX * 2.8, origin.y, origin.z + dirZ * 2.8);
    const group = new THREE.Group();
    group.position.set(startPos.x, startPos.y + 1.55, startPos.z);
    group.rotation.y = yaw;

    const makeWaveMat = (coreHex: number, edgeHex: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uCore: { value: new THREE.Color(coreHex) },
          uEdge: { value: new THREE.Color(edgeHex) },
          uOpacity: { value: 0.96 },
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
          uniform vec3 uCore;
          uniform vec3 uEdge;
          uniform float uOpacity;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float arcFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
            float frontSharp = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
            float ripple = 0.78 + 0.22 * sin(vUv.x * 24.0 - uTime * 14.0);
            float alpha = arcFade * frontSharp * ripple * uOpacity;
            vec3 col = mix(uEdge, uCore, smoothstep(0.35, 0.95, vUv.y));
            gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.95));
          }
        `,
      });

    const m1 = makeWaveMat(0xe0f7ff, 0x38bdf8);
    const waveMain = new THREE.Mesh(this.crescentWaveGeo, m1);
    waveMain.scale.set(halfWidth * 0.95, 1.4, halfWidth * 0.95);
    waveMain.rotation.z = 0.18;
    group.add(waveMain);

    const m2 = makeWaveMat(0xc4b5fd, 0x6366f1);
    const waveCross = new THREE.Mesh(this.crescentWaveGeo, m2);
    waveCross.scale.set(halfWidth * 0.82, 1.25, halfWidth * 0.82);
    waveCross.rotation.z = -0.34;
    waveCross.position.y = 0.35;
    group.add(waveCross);

    this.scene.add(group);
    this.flashLight(startPos, 0x818cf8, 2.2);

    this.summitWaveSlashes.push({
      group,
      shaderMats: [m1, m2],
      pos: startPos,
      dirX,
      dirZ,
      speed,
      halfWidth,
      distTraveled: 0,
      maxRange: range,
      trailTimer: 0,
      hasHitPlayer: false,
      onHitPlayer,
    });
  }

  public spawnSummitDivineSwordRain(
    targets: ReadonlyArray<THREE.Vector3>,
    circleRadius = 3.8,
    onSwordImpact?: (target: THREE.Vector3) => void,
  ): void {
    const swordParts = getSwordAuraSkillParts();
    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i].clone();
      const rootGroup = new THREE.Group();
      rootGroup.position.set(tgt.x, tgt.y + 23.0, tgt.z);
      rootGroup.visible = false;

      const flipGroup = new THREE.Group();
      flipGroup.rotation.x = Math.PI;
      flipGroup.rotation.y = (i * 0.9) % (Math.PI * 2);
      flipGroup.scale.setScalar(3.65);

      let mats: THREE.MeshStandardMaterial[] = [];
      if (swordParts.length > 0) {
        const built = createSkillGlbGroup(swordParts, i % 2 === 0 ? 0x38bdf8 : 0x818cf8, 1.55);
        mats = built.mats;
        built.group.position.y = -1.78;
        flipGroup.add(built.group);
      }
      rootGroup.add(flipGroup);

      const haloMat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        color: i % 2 === 0 ? 0x38bdf8 : 0x818cf8,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const haloSprite = new THREE.Sprite(haloMat);
      haloSprite.scale.setScalar(5.8);
      haloSprite.position.y = 3.2;
      rootGroup.add(haloSprite);

      this.scene.add(rootGroup);
      this.summitDivineSwords.push({
        rootGroup,
        mats,
        haloSprite,
        haloMat,
        target: tgt,
        delay: i * 0.04,
        fallTimer: 0,
        fallDur: 0.34,
        holdTimer: 0,
        maxHold: 0.72,
        impacted: false,
        circleRadius,
        onImpact: onSwordImpact,
      });
    }
  }

  public spawnIceCrossBarrage(
    origin: THREE.Vector3,
    crossYaw: number,
    length = 34,
    halfWidth = 2.5,
  ): void {
    this.spawnCrossEruption(origin, crossYaw, length, halfWidth, 0x0ea5e9, 0xe0f7ff, true);
    for (let arm = 0; arm < 4; arm++) {
      const ang = crossYaw + arm * (Math.PI * 0.5);
      const sx = Math.sin(ang);
      const cz = Math.cos(ang);
      const steps = 6;
      for (let s = 1; s <= steps; s++) {
        const dist = (s / steps) * (length * 0.94);
        const px = origin.x + sx * dist;
        const pz = origin.z + cz * dist;
        const delay = s * 0.04;
        if (this.iceSpikes.length >= 140) {
          const oldest = this.iceSpikes.shift();
          if (oldest) {
            this.scene.remove(oldest.mesh);
            oldest.mat.dispose();
          }
        }
        const h = 5.4 + (steps - s) * 0.65 + Math.random() * 1.4;
        const r = halfWidth * (0.46 - s * 0.02);
        const mat = new THREE.MeshStandardMaterial({
          color: s % 2 === 0 ? 0xdbf6ff : 0x7dd3fc,
          emissive: new THREE.Color(0x0ea5e9),
          emissiveIntensity: 0.82,
          roughness: 0.14,
          metalness: 0.24,
          transparent: true,
          opacity: 0.92,
          flatShading: true,
        });
        const mesh = new THREE.Mesh(this.iceSpikeGeo, mat);
        mesh.position.set(px, origin.y - h, pz);
        mesh.rotation.set((Math.random() - 0.5) * 0.22, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.22);
        mesh.scale.set(r, h, r * 0.85);
        mesh.visible = false;
        this.scene.add(mesh);
        this.iceSpikes.push({
          mesh,
          mat,
          baseY: origin.y,
          radius: r,
          maxHeight: h,
          delay,
          life: 0,
          maxLife: 1.08,
        });
      }
    }
  }

  public update(dt: number, crossLength = 22, playerPos?: THREE.Vector3): void {
    if (this.lightFlash > 0) {
      this.lightFlash = Math.max(0, this.lightFlash - dt * 3.4);
      this.light.intensity = this.lightFlash * this.lightFlash * 11.0;
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      if (p.delay > 0) {
        p.delay -= dt;
        if (p.delay <= 0) p.sprite.visible = true;
        continue;
      }
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) {
        this.scene.remove(p.sprite);
        p.mat.dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const easeOut = 1 - Math.pow(1 - t, 2.2);
      const scale = p.startScale + (p.endScale - p.startScale) * easeOut;
      p.sprite.scale.setScalar(scale);
      p.mat.rotation += p.rotSpeed * dt;
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = Math.pow(1 - t, 1.55);
      p.mat.opacity = p.baseOpacity * fadeIn * fadeOut;
    }

    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const pl = this.pillars[i];
      if (pl.delay > 0) {
        pl.delay -= dt;
        if (pl.delay <= 0) pl.mesh.visible = true;
        continue;
      }
      pl.life += dt;
      const t = pl.life / pl.maxLife;
      if (t >= 1) {
        this.scene.remove(pl.mesh);
        pl.mat.dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      const grow = 1 - Math.pow(1 - Math.min(1, t / 0.25), 3);
      const shrink = 1 - Math.max(0, (t - 0.25) / 0.75);
      pl.mesh.scale.set(
        pl.baseRadius * (0.68 + 0.52 * (1 - shrink)),
        Math.max(0.05, pl.maxHeight * grow),
        pl.baseRadius * (0.68 + 0.52 * (1 - shrink)),
      );
      pl.mat.uniforms.uTime.value += dt;
      pl.mat.uniforms.uOpacity.value = pl.baseOpacity * (1 - t) * (1 - t);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      if (b.delay > 0) {
        b.delay -= dt;
        continue;
      }
      b.life += dt;
      const t = b.life / b.maxLife;
      if (t >= 1) {
        this.scene.remove(b.mesh, b.coreMesh);
        if (b.wallMesh) this.scene.remove(b.wallMesh);
        b.mat.dispose();
        b.coreMat.dispose();
        b.wallMat?.dispose();
        this.beams.splice(i, 1);
        continue;
      }
      const stretchT = 1 - Math.pow(1 - Math.min(1, t / 0.22), 3);
      const curLen = Math.max(0.5, (b.maxLength || crossLength) * stretchT);
      const widthPulse = 1 + 0.24 * Math.sin(t * Math.PI);
      const fade = Math.pow(1 - t, 1.35);
      b.mesh.scale.set(b.baseWidth * (0.9 + 0.25 * widthPulse), 1, curLen);
      b.coreMesh.scale.set(b.coreBaseWidth * (0.85 + 0.2 * widthPulse), 1, curLen);
      b.mat.opacity = 0.88 * fade * (0.85 + 0.15 * widthPulse);
      b.coreMat.opacity = 0.96 * fade;
      if (b.wallMesh && b.wallMat) {
        b.wallMesh.scale.set(1, b.wallHeight * (0.7 + 0.45 * widthPulse), curLen);
        b.wallMat.opacity = 0.68 * fade;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (r.delay > 0) {
        r.delay -= dt;
        if (r.delay <= 0) r.mesh.visible = true;
        continue;
      }
      r.life += dt;
      const t = r.life / r.maxLife;
      if (t >= 1) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * easeOut);
      r.mat.uniforms.uTime.value += dt;
      r.mat.uniforms.uOpacity.value = r.baseOpacity * (1 - t) * (1 - t);
    }

    for (let i = this.domes.length - 1; i >= 0; i--) {
      const d = this.domes[i];
      d.life += dt;
      const t = d.life / d.maxLife;
      if (t >= 1) {
        this.scene.remove(d.mesh);
        d.mat.dispose();
        this.domes.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - t, 2.8);
      const sXZ = d.startScale + (d.endScale - d.startScale) * easeOut;
      const sY = (0.65 + easeOut * d.endScale * 0.42) * (1 - t * 0.35);
      d.mesh.scale.set(sXZ, sY, sXZ);
      d.mat.uniforms.uOpacity.value = d.baseOpacity * (1 - t) * (1 - t);
    }

    for (let i = this.iceSpikes.length - 1; i >= 0; i--) {
      const sp = this.iceSpikes[i];
      if (sp.delay > 0) {
        sp.delay -= dt;
        if (sp.delay <= 0) sp.mesh.visible = true;
        continue;
      }
      sp.life += dt;
      const t = sp.life / sp.maxLife;
      if (t >= 1) {
        this.scene.remove(sp.mesh);
        sp.mat.dispose();
        this.iceSpikes.splice(i, 1);
        continue;
      }
      let heightFrac: number;
      if (t < 0.16) {
        const u = t / 0.16;
        heightFrac = 1 - Math.pow(1 - u, 3);
      } else if (t < 0.58) {
        heightFrac = 1.0 + Math.sin(((t - 0.16) / 0.42) * Math.PI) * 0.04;
      } else {
        const u = (t - 0.58) / 0.42;
        heightFrac = Math.max(0, 1 - u * u);
      }
      sp.mesh.position.y = sp.baseY - sp.maxHeight * (1 - heightFrac) - 0.08;
      sp.mat.opacity = t > 0.65 ? Math.max(0, (1 - (t - 0.65) / 0.35) * 0.92) : 0.92;
      sp.mat.emissiveIntensity = t < 0.25 ? 0.95 : 0.45 * (1 - Math.max(0, t - 0.58) / 0.42);
    }

    for (let i = this.iceBoulders.length - 1; i >= 0; i--) {
      const b = this.iceBoulders[i];
      const step = b.speed * dt;
      b.pos.x += b.dirX * step;
      b.pos.z += b.dirZ * step;
      b.distTraveled += step;
      b.group.position.set(b.pos.x, b.pos.y + b.radius * 0.88, b.pos.z);

      const rollAngle = step / Math.max(0.5, b.radius);
      b.shellMesh.rotation.x += b.dirZ * rollAngle;
      b.shellMesh.rotation.z -= b.dirX * rollAngle;
      b.coreMesh.rotation.y += dt * 4.2;
      b.haloMat.opacity = 0.52 + 0.16 * Math.sin(b.distTraveled * 1.4);

      b.trailTimer += dt;
      if (b.trailTimer >= 0.055) {
        b.trailTimer = 0;
        this.addPuff({
          x: b.pos.x + (Math.random() - 0.5) * b.radius * 1.1,
          y: b.pos.y + 0.75 + Math.random() * 0.9,
          z: b.pos.z + (Math.random() - 0.5) * b.radius * 1.1,
          vx: -b.dirX * 1.4 + (Math.random() - 0.5) * 2.2,
          vy: 1.6 + Math.random() * 2.1,
          vz: -b.dirZ * 1.4 + (Math.random() - 0.5) * 2.2,
          colorHex: Math.random() > 0.4 ? 0xcffafe : 0x38bdf8,
          additive: true,
          startScale: b.radius * 0.85,
          endScale: b.radius * 2.2,
          opacity: 0.42,
          maxLife: 0.72,
          drag: 1.9,
        });
        this.addRingWave({
          x: b.pos.x,
          y: b.pos.y + 0.14,
          z: b.pos.z,
          colorHex: 0x38bdf8,
          startScale: b.radius * 0.55,
          endScale: b.radius * 1.85,
          opacity: 0.55,
          maxLife: 0.45,
        });
      }

      let hitNow = false;
      if (playerPos && !b.hasHitPlayer) {
        const dx = playerPos.x - b.pos.x;
        const dz = playerPos.z - b.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= b.radius + 0.95 && Math.abs(playerPos.y - b.pos.y) <= b.radius * 2.2) {
          b.hasHitPlayer = true;
          hitNow = true;
          b.onHitPlayer?.(
            new THREE.Vector3(playerPos.x, playerPos.y + 1.2, playerPos.z),
            new THREE.Vector3(b.dirX, 0, b.dirZ),
          );
        }
      }

      if (hitNow || b.distTraveled >= b.maxRange) {
        this.spawnIceSpikeBarrage(b.pos, undefined, b.radius * 1.45);
        this.scene.remove(b.group);
        b.shellMat.dispose();
        b.coreMat.dispose();
        b.spikeMat.dispose();
        b.haloMat.dispose();
        this.iceBoulders.splice(i, 1);
      }
    }

    for (let i = this.summitWaveSlashes.length - 1; i >= 0; i--) {
      const w = this.summitWaveSlashes[i];
      const step = w.speed * dt;
      w.pos.x += w.dirX * step;
      w.pos.z += w.dirZ * step;
      w.distTraveled += step;
      w.group.position.set(w.pos.x, w.pos.y + 1.55, w.pos.z);

      const prog = THREE.MathUtils.clamp(w.distTraveled / Math.max(1, w.maxRange), 0, 1);
      const fade = prog > 0.72 ? Math.max(0, 1 - (prog - 0.72) / 0.28) : 1;
      for (const sm of w.shaderMats) {
        sm.uniforms.uTime.value += dt;
        sm.uniforms.uOpacity.value = 0.96 * fade;
      }

      w.trailTimer += dt;
      if (w.trailTimer >= 0.045) {
        w.trailTimer = 0;
        const isDark = Math.random() < 0.35;
        this.addPuff({
          x: w.pos.x + (Math.random() - 0.5) * w.halfWidth * 1.4,
          y: w.pos.y + 0.65 + Math.random() * 1.2,
          z: w.pos.z + (Math.random() - 0.5) * w.halfWidth * 1.4,
          vx: -w.dirX * 1.2 + (Math.random() - 0.5) * 1.8,
          vy: 1.4 + Math.random() * 1.6,
          vz: -w.dirZ * 1.2 + (Math.random() - 0.5) * 1.8,
          colorHex: isDark ? 0x312e81 : 0x38bdf8,
          additive: !isDark,
          startScale: 1.25,
          endScale: 3.4,
          opacity: 0.44,
          maxLife: 0.62,
          drag: 2.0,
        });
        this.addRingWave({
          x: w.pos.x,
          y: w.pos.y + 0.14,
          z: w.pos.z,
          colorHex: 0x818cf8,
          startScale: 1.0,
          endScale: w.halfWidth * 1.5,
          opacity: 0.45 * fade,
          maxLife: 0.36,
        });
      }

      if (playerPos && !w.hasHitPlayer) {
        const dx = playerPos.x - w.pos.x;
        const dz = playerPos.z - w.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= w.halfWidth + 0.85 && Math.abs(playerPos.y - w.pos.y) <= 4.5) {
          w.hasHitPlayer = true;
          w.onHitPlayer?.(
            new THREE.Vector3(playerPos.x, playerPos.y + 1.2, playerPos.z),
            new THREE.Vector3(w.dirX, 0, w.dirZ),
          );
        }
      }

      if (w.distTraveled >= w.maxRange) {
        this.scene.remove(w.group);
        for (const sm of w.shaderMats) sm.dispose();
        this.summitWaveSlashes.splice(i, 1);
      }
    }

    for (let i = this.summitDivineSwords.length - 1; i >= 0; i--) {
      const sw = this.summitDivineSwords[i];
      if (sw.delay > 0) {
        sw.delay -= dt;
        if (sw.delay <= 0) sw.rootGroup.visible = true;
        continue;
      }
      if (!sw.rootGroup.visible) sw.rootGroup.visible = true;
      if (!sw.impacted) {
        sw.fallTimer += dt;
        const f = THREE.MathUtils.clamp(sw.fallTimer / sw.fallDur, 0, 1);
        const dropEase = f * f;
        sw.rootGroup.position.set(
          sw.target.x,
          sw.target.y + 23.0 * (1 - dropEase),
          sw.target.z,
        );
        if (f >= 1) {
          sw.impacted = true;
          this.flashLight(sw.target, 0x38bdf8, 2.4);
          this.addRingWave({
            x: sw.target.x,
            y: sw.target.y + 0.16,
            z: sw.target.z,
            colorHex: 0x38bdf8,
            startScale: 0.7,
            endScale: sw.circleRadius * 1.4,
            opacity: 0.95,
            maxLife: 0.56,
          });
          this.addDome(sw.target, sw.circleRadius * 1.05, 0x818cf8, 0.52);
          for (let p = 0; p < 8; p++) {
            const ang = (p / 8) * Math.PI * 2 + Math.random() * 0.4;
            const isDark = p % 3 === 0;
            this.addPuff({
              x: sw.target.x + Math.cos(ang) * 0.7,
              y: sw.target.y + 0.4,
              z: sw.target.z + Math.sin(ang) * 0.7,
              vx: Math.cos(ang) * (2.2 + Math.random() * 2.4),
              vy: 1.5 + Math.random() * 2.0,
              vz: Math.sin(ang) * (2.2 + Math.random() * 2.4),
              colorHex: isDark ? 0x312e81 : 0x7dd3fc,
              additive: !isDark,
              startScale: 1.2,
              endScale: 3.5,
              opacity: 0.46,
              maxLife: 0.65,
              drag: 2.2,
            });
          }
          sw.onImpact?.(sw.target);
        }
      } else {
        sw.holdTimer += dt;
        const hFrac = THREE.MathUtils.clamp(sw.holdTimer / sw.maxHold, 0, 1);
        const fade = hFrac > 0.55 ? Math.max(0, 1 - (hFrac - 0.55) / 0.45) : 1;
        const shake = hFrac < 0.2 ? Math.sin(sw.holdTimer * 60) * 0.06 * (1 - hFrac * 5) : 0;
        sw.rootGroup.position.set(sw.target.x + shake, sw.target.y, sw.target.z + shake);
        for (const m of sw.mats) {
          m.opacity = fade;
        }
        sw.haloMat.opacity = 0.68 * fade;
        if (hFrac >= 1) {
          this.scene.remove(sw.rootGroup);
          for (const m of sw.mats) m.dispose();
          sw.haloMat.dispose();
          this.summitDivineSwords.splice(i, 1);
        }
      }
    }
  }

  public clear(): void {
    for (const p of this.puffs) {
      this.scene.remove(p.sprite);
      p.mat.dispose();
    }
    this.puffs.length = 0;
    for (const pl of this.pillars) {
      this.scene.remove(pl.mesh);
      pl.mat.dispose();
    }
    this.pillars.length = 0;
    for (const b of this.beams) {
      this.scene.remove(b.mesh, b.coreMesh);
      if (b.wallMesh) this.scene.remove(b.wallMesh);
      b.mat.dispose();
      b.coreMat.dispose();
      b.wallMat?.dispose();
    }
    this.beams.length = 0;
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings.length = 0;
    for (const d of this.domes) {
      this.scene.remove(d.mesh);
      d.mat.dispose();
    }
    this.domes.length = 0;
    for (const sp of this.iceSpikes) {
      this.scene.remove(sp.mesh);
      sp.mat.dispose();
    }
    this.iceSpikes.length = 0;
    for (const b of this.iceBoulders) {
      this.scene.remove(b.group);
      b.shellMat.dispose();
      b.coreMat.dispose();
      b.spikeMat.dispose();
      b.haloMat.dispose();
    }
    this.iceBoulders.length = 0;
    for (const w of this.summitWaveSlashes) {
      this.scene.remove(w.group);
      for (const sm of w.shaderMats) sm.dispose();
    }
    this.summitWaveSlashes.length = 0;
    for (const sw of this.summitDivineSwords) {
      this.scene.remove(sw.rootGroup);
      for (const m of sw.mats) m.dispose();
      sw.haloMat.dispose();
    }
    this.summitDivineSwords.length = 0;
    this.lightFlash = 0;
    this.light.intensity = 0;
  }

  public dispose(): void {
    this.clear();
    this.smokeTex.dispose();
    this.beamTex.dispose();
    this.pillarGeo.dispose();
    this.ringGeo.dispose();
    this.beamPlaneGeo.dispose();
    this.beamWallGeo.dispose();
    this.domeGeo.dispose();
    this.coreSphereGeo.dispose();
    this.iceSpikeGeo.dispose();
    this.iceBoulderGeo.dispose();
    this.crescentWaveGeo.dispose();
    this.scene.remove(this.light);
  }
}
