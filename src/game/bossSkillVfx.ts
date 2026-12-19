import * as THREE from 'three';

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
  mat: THREE.MeshBasicMaterial;
  baseRadius: number;
  maxHeight: number;
  life: number;
  maxLife: number;
  delay: number;
}

interface BeamFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  delay: number;
}

interface RingWaveFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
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

export class BossSkillVfxManager {
  private readonly scene: THREE.Scene;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly beamTex: THREE.CanvasTexture;
  private readonly pillarGeo: THREE.CylinderGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly beamPlaneGeo: THREE.PlaneGeometry;
  private readonly domeGeo: THREE.SphereGeometry;
  private readonly puffs: PuffParticle[] = [];
  private readonly pillars: PillarFX[] = [];
  private readonly beams: BeamFX[] = [];
  private readonly rings: RingWaveFX[] = [];
  private readonly domes: DomeFX[] = [];
  private readonly light: THREE.PointLight;
  private lightFlash = 0;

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
    this.domeGeo = new THREE.SphereGeometry(1.0, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);

    this.light = new THREE.PointLight(0xff6b35, 0, 28, 1.6);
    this.light.castShadow = false;
    this.scene.add(this.light);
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
    if (this.puffs.length >= 220) {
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
    const mat = new THREE.MeshBasicMaterial({
      color: params.colorHex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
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
    const mat = new THREE.MeshBasicMaterial({
      color: params.colorHex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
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
        varying float vLocalY;
        void main() {
          vLocalY = position.y;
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
        varying float vLocalY;
        void main() {
          if (uOpacity <= 0.002) discard;
          vec3 nv = normalize(vNormalView);
          vec3 vd = normalize(vViewDir);
          float fres = pow(max(1.0 - abs(dot(nv, vd)), 1e-4), 1.7);
          float edge = smoothstep(0.0, 0.25, vLocalY) * smoothstep(1.0, 0.3, vLocalY);
          float alpha = (0.18 + fres * 0.95) * (0.45 + 0.55 * edge) * uOpacity;
          vec3 col = mix(uColor, uColor * 1.45 + vec3(0.28), fres * 0.5);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(5.0)), clamp(alpha, 0.0, 1.0));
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
      const beamMesh = new THREE.Mesh(this.beamPlaneGeo, outerMat);
      beamMesh.position.set(origin.x, origin.y + 0.22, origin.z);
      beamMesh.rotation.y = ang;
      beamMesh.scale.set(halfWidth * 2.45, 1, 0.5);

      const coreMesh = new THREE.Mesh(this.beamPlaneGeo, coreMat);
      coreMesh.position.set(origin.x, origin.y + 0.28, origin.z);
      coreMesh.rotation.y = ang;
      coreMesh.scale.set(halfWidth * 0.95, 1, 0.5);

      this.scene.add(beamMesh, coreMesh);
      this.beams.push({
        mesh: beamMesh,
        mat: outerMat,
        coreMesh,
        coreMat,
        life: 0,
        maxLife: 0.88,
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

  public update(dt: number, crossLength = 22): void {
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
        pl.baseRadius * (0.65 + 0.55 * (1 - shrink)),
        Math.max(0.05, pl.maxHeight * grow),
        pl.baseRadius * (0.65 + 0.55 * (1 - shrink)),
      );
      pl.mat.opacity = (1 - t) * (1 - t) * 0.76;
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
        b.mat.dispose();
        b.coreMat.dispose();
        this.beams.splice(i, 1);
        continue;
      }
      const stretchT = 1 - Math.pow(1 - Math.min(1, t / 0.22), 3);
      const curLen = Math.max(0.5, crossLength * stretchT);
      const widthPulse = 1 + 0.22 * Math.sin(t * Math.PI);
      const fade = Math.pow(1 - t, 1.35);
      b.mesh.scale.set(b.mesh.scale.x * (1 + dt * 0.15), 1, curLen);
      b.coreMesh.scale.set(b.coreMesh.scale.x, 1, curLen);
      b.mat.opacity = 0.88 * fade * (0.85 + 0.15 * widthPulse);
      b.coreMat.opacity = 0.96 * fade;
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
      r.mat.opacity = r.baseOpacity * (1 - t) * (1 - t);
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
      b.mat.dispose();
      b.coreMat.dispose();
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
    this.domeGeo.dispose();
    this.scene.remove(this.light);
  }
}
