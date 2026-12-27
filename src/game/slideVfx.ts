import * as THREE from 'three';
import type { CharacterClass } from './mapData';

interface PortalEffectState {
  isArrival: boolean;
  shaderMat: THREE.ShaderMaterial;
  gyroRing: THREE.Mesh;
  runeRing: THREE.Mesh;
  shards: THREE.Mesh[];
  shardBaseAngles: number[];
  shardDepthOffsets: number[];
  baseDir: number;
}

interface ActiveSlideEffect {
  kind: 'ring' | 'streak' | 'shadow' | 'smoke' | 'portal' | 'rift';
  mesh: THREE.Object3D;
  mats: THREE.Material[];
  age: number;
  duration: number;
  velX: number;
  velY: number;
  velZ: number;
  rotSpeed: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  baseOpacities?: number[];
  portalState?: PortalEffectState;
}

function createSoftSmokeTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const g = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.48);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    g.addColorStop(0.45, 'rgba(255, 255, 255, 0.65)');
    g.addColorStop(0.78, 'rgba(255, 255, 255, 0.22)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPortalRuneRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Outer dimensional violet bloom
    const glow = ctx.createRadialGradient(cx, cy, size * 0.24, cx, cy, size * 0.49);
    glow.addColorStop(0, 'rgba(147, 51, 234, 0)');
    glow.addColorStop(0.45, 'rgba(168, 85, 247, 0.26)');
    glow.addColorStop(0.76, 'rgba(232, 121, 249, 0.72)');
    glow.addColorStop(0.92, 'rgba(192, 132, 252, 0.25)');
    glow.addColorStop(1, 'rgba(126, 34, 206, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // Crisp concentric dimensional rings
    ctx.strokeStyle = 'rgba(245, 208, 254, 0.96)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.43, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(192, 132, 252, 0.88)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.37, 0, Math.PI * 2);
    ctx.stroke();

    // Geometric rune arcs and radial ticks
    ctx.strokeStyle = 'rgba(250, 232, 255, 0.92)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r1 = i % 3 === 0 ? size * 0.34 : size * 0.38;
      const r2 = i % 3 === 0 ? size * 0.455 : size * 0.425;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // 8 diamond sigil points around the rim
    ctx.fillStyle = 'rgba(253, 244, 255, 0.98)';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rx = cx + Math.cos(a) * size * 0.402;
      const ry = cy + Math.sin(a) * size * 0.402;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(a + Math.PI / 4);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPortalVortexShaderMaterial(isArrival: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uDir: { value: isArrival ? 1.0 : -1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uDir;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);

        // Swirling dimensional vortex spiral pulling in or blooming outward
        float spinA = angle * 4.0 - r * 12.5 * uDir + uTime * 9.0 * uDir;
        float spinB = angle * 7.0 + r * 17.0 * uDir - uTime * 12.5 * uDir;
        float swirlA = 0.5 + 0.5 * sin(spinA);
        float swirlB = 0.5 + 0.5 * cos(spinB);
        float ribbons = pow(swirlA * 0.65 + swirlB * 0.35, 1.5);

        // Deep cosmic void iris in the center for genuine 3D doorway depth
        float voidMask = 1.0 - smoothstep(0.14, 0.58, r);
        float shimmerDots = pow(max(0.0, sin(r * 24.0 - uTime * 7.5 * uDir) * cos(angle * 6.0 + uTime * 3.5)), 4.0);

        vec3 abyssCol = vec3(0.045, 0.012, 0.12);
        vec3 deepPurple = vec3(0.32, 0.08, 0.62);
        vec3 brightViolet = vec3(0.68, 0.28, 0.96);
        vec3 neonMagenta = vec3(0.92, 0.45, 0.98);
        vec3 coreWhite = vec3(0.99, 0.92, 1.0);

        float midBand = smoothstep(0.16, 0.66, r) * (1.0 - smoothstep(0.76, 1.0, r));
        float rimGlow = smoothstep(0.64, 0.87, r) * (1.0 - smoothstep(0.87, 1.0, r));

        vec3 col = mix(deepPurple, brightViolet, ribbons);
        col = mix(col, neonMagenta, smoothstep(0.45, 0.86, r) * (0.45 + 0.55 * swirlA));
        col += coreWhite * (rimGlow * 0.95 + ribbons * midBand * 0.28);
        col = mix(col, abyssCol + neonMagenta * shimmerDots * 0.45, voidMask * 0.88);

        // Smooth edge dissolve so portal never shows polygon borders
        float edgeAlpha = 1.0 - smoothstep(0.80, 1.0, r);
        float portalBody = clamp(voidMask * 0.86 + midBand * (0.58 + ribbons * 0.36) + rimGlow * 0.95, 0.0, 1.0);
        float finalAlpha = portalBody * edgeAlpha * uOpacity;

        gl_FragColor = vec4(col, finalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
}

function setMeshOrder(obj: THREE.Object3D, order: number): void {
  obj.renderOrder = order;
  obj.traverse((child) => {
    child.renderOrder = order;
  });
}

/**
 * Shared, lightweight GPU-friendly slide/dash VFX system for all 4 classes:
 * - Elf (bow): emerald-green light dash streaks & ground wind rings
 * - Knight (sword): golden-yellow blazing dash streaks & bright spark waves
 * - Assassin (dagger): bold dimensional black-and-red ninja shadow afterimages & crimson-obsidian trail
 * - Mage (orb): 3D purple dimensional rift portals (swirling abyss shader, counter-rotating gyro torus rings & orbiting shards)
 */
export class ClassSlideVfxSystem {
  private readonly group = new THREE.Group();
  private readonly effects: ActiveSlideEffect[] = [];

  // Shared geometries & procedural textures (reused across all spawns — zero runtime churn)
  private readonly smokeTex = createSoftSmokeTexture();
  private readonly portalRuneTex = createPortalRuneRingTexture();
  private readonly ringGeo = new THREE.RingGeometry(0.55, 0.92, 28);
  private readonly streakGeo = new THREE.PlaneGeometry(0.46, 2.35);
  private readonly smokeGeo = new THREE.PlaneGeometry(1.5, 1.5);
  // Mage 3D Dimensional Portal shared geometries
  private readonly portalDiscGeo = new THREE.CircleGeometry(0.66, 36);
  private readonly portalOuterTorusGeo = new THREE.TorusGeometry(0.66, 0.032, 10, 36);
  private readonly portalGyroTorusGeo = new THREE.TorusGeometry(0.56, 0.017, 8, 32);
  private readonly portalRuneRingGeo = new THREE.RingGeometry(0.54, 0.96, 36);
  private readonly portalShardGeo = new THREE.OctahedronGeometry(0.064, 0);
  private readonly portalThreadGeo = new THREE.PlaneGeometry(1.0, 1.0);
  // Sculpted crouching ninja shadow silhouette (body + hood + sweeping cloak + arms/legs + glowing red eye slit)
  private readonly shadowTorsoGeo = new THREE.ConeGeometry(0.46, 1.28, 7);
  private readonly shadowHeadGeo = new THREE.OctahedronGeometry(0.25, 1);
  private readonly shadowLimbGeo = new THREE.BoxGeometry(0.18, 0.72, 0.18);
  private readonly shadowWingGeo = new THREE.PlaneGeometry(1.45, 1.25);
  private readonly eyeSlitGeo = new THREE.PlaneGeometry(0.28, 0.055);
  private readonly slashArcGeo = new THREE.PlaneGeometry(1.75, 0.28);

  constructor(scene: THREE.Scene) {
    this.group.name = 'class_slide_vfx';
    this.group.renderOrder = 22;
    this.streakGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.smokeGeo.rotateX(-Math.PI / 2);
    scene.add(this.group);
  }

  public spawnBurst(
    classId: CharacterClass,
    origin: THREE.Vector3,
    yaw: number,
    destination?: THREE.Vector3,
  ): void {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);

    if (classId === 'mage') {
      // Departure 3D dimensional purple portal closing behind the vanishing Mage
      this.spawnMageDimensionalPortal(origin.x, origin.y, origin.z, yaw, 0.50, false);
      this.spawnGroundRing(origin.x, origin.y + 0.06, origin.z, 0xa855f7, 0.42, 0.44, 1.02);

      if (destination) {
        // Arrival 3D dimensional purple portal blooming open ahead + slender connecting space-fold thread
        this.spawnMageDimensionalPortal(destination.x, destination.y, destination.z, yaw, 0.58, true);
        this.spawnGroundRing(destination.x, destination.y + 0.06, destination.z, 0xe879f9, 0.48, 0.36, 1.12);
        this.spawnMageRiftThread(origin, destination, 0.26);
      }
      return;
    }

    if (classId === 'assassin') {
      // Initial dimensional pitch-black + glowing crimson ninja burst
      this.spawnShadowAfterimage(origin.x, origin.y, origin.z, yaw, 0.62, 1.08);
      this.spawnShadowSmoke(origin.x, origin.y + 0.14, origin.z, 0x050206, 0.58, 0.85, 2.35, false, 0.92);
      this.spawnShadowSmoke(origin.x, origin.y + 0.18, origin.z, 0xdc2626, 0.46, 0.7, 2.05, true, 0.88);
      this.spawnGroundRing(origin.x, origin.y + 0.08, origin.z, 0xff1f3d, 0.48, 0.58, 2.6);
      this.spawnGroundRing(origin.x, origin.y + 0.12, origin.z, 0x060205, 0.54, 0.48, 2.35, false);
      this.spawnStreak(origin.x - fwdX * 0.25, origin.y + 0.72, origin.z - fwdZ * 0.25, yaw, 0xef4444, 0.4, 1.05, 1.85);
      return;
    }

    if (classId === 'knight') {
      // Bright golden-yellow light slide surge
      this.spawnGroundRing(origin.x, origin.y + 0.08, origin.z, 0xfacc15, 0.44, 0.55, 2.55);
      this.spawnStreak(origin.x - fwdX * 0.35, origin.y + 0.45, origin.z - fwdZ * 0.35, yaw, 0xfde047, 0.42, 1.05, 1.85);
      this.spawnStreak(origin.x - fwdX * 0.55, origin.y + 0.95, origin.z - fwdZ * 0.55, yaw, 0xfef08a, 0.34, 0.85, 1.45);
      return;
    }

    // Elf (bow): crisp emerald-green wind/light dash
    this.spawnGroundRing(origin.x, origin.y + 0.08, origin.z, 0x4ade80, 0.42, 0.5, 2.4);
    this.spawnStreak(origin.x - fwdX * 0.35, origin.y + 0.55, origin.z - fwdZ * 0.35, yaw, 0x22c55e, 0.4, 1.0, 1.75);
    this.spawnStreak(origin.x - fwdX * 0.55, origin.y + 0.98, origin.z - fwdZ * 0.55, yaw, 0x86efac, 0.34, 0.82, 1.42);
  }

  public spawnTrailStep(classId: CharacterClass, pos: THREE.Vector3, yaw: number): void {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const backX = pos.x - fwdX * 0.24;
    const backZ = pos.z - fwdZ * 0.24;

    if (classId === 'assassin') {
      // Dense chain of bold black-and-red ninja shadow phantoms + swirling shadow smoke
      this.spawnShadowAfterimage(backX, pos.y, backZ, yaw, 0.54, 1.0);
      this.spawnShadowSmoke(backX, pos.y + 0.14, backZ, 0x050206, 0.48, 0.72, 1.85, false, 0.88);
      this.spawnShadowSmoke(backX, pos.y + 0.22, backZ, 0xdc2626, 0.36, 0.56, 1.55, true, 0.82);
      this.spawnStreak(backX, pos.y + 0.68, backZ, yaw, 0xff243a, 0.3, 0.92, 1.55);
      return;
    }

    if (classId === 'knight') {
      this.spawnStreak(backX, pos.y + 0.52, backZ, yaw, 0xfacc15, 0.28, 0.88, 1.42);
      this.spawnGroundRing(backX, pos.y + 0.07, backZ, 0xfde047, 0.26, 0.35, 1.4);
      return;
    }

    if (classId === 'mage') {
      return;
    }

    // Elf (green light slipstream)
    this.spawnStreak(backX, pos.y + 0.6, backZ, yaw, 0x4ade80, 0.28, 0.82, 1.38);
    this.spawnGroundRing(backX, pos.y + 0.07, backZ, 0x22c55e, 0.24, 0.32, 1.32);
  }

  private spawnMageDimensionalPortal(
    x: number,
    y: number,
    z: number,
    yaw: number,
    duration: number,
    isArrival: boolean,
  ): void {
    const holder = new THREE.Group();
    holder.position.set(x, y + 1.04, z);
    holder.rotation.y = yaw;

    // 1. Deep swirling dimensional abyss disc (upright oval gateway proportions)
    const vortexMat = createPortalVortexShaderMaterial(isArrival);
    const vortexMesh = new THREE.Mesh(this.portalDiscGeo, vortexMat);
    vortexMesh.scale.set(0.86, 1.24, 1);
    holder.add(vortexMesh);

    // 2. Sculpted 3D outer portal torus frame
    const outerTorusMat = new THREE.MeshBasicMaterial({
      color: isArrival ? 0xf0abfc : 0xc084fc,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerTorus = new THREE.Mesh(this.portalOuterTorusGeo, outerTorusMat);
    outerTorus.scale.set(0.86, 1.24, 1.0);
    holder.add(outerTorus);

    // 3. 3D tilted precessing gyroscopic stabilizer ring for multi-angle parallax depth
    const gyroMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const gyroRing = new THREE.Mesh(this.portalGyroTorusGeo, gyroMat);
    gyroRing.rotation.set(0.55, 0.42, 0.2);
    gyroRing.scale.set(0.92, 1.16, 1.0);
    holder.add(gyroRing);

    // 4. Spinning geometric rune halo ring
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.portalRuneTex,
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0.90,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const runeRing = new THREE.Mesh(this.portalRuneRingGeo, runeMat);
    runeRing.position.z = isArrival ? 0.04 : -0.04;
    runeRing.scale.set(0.88, 1.24, 1);
    holder.add(runeRing);

    // 5. 6 orbiting amethyst crystal shards at staggered Z-depths around the portal mouth
    const shardMat = new THREE.MeshBasicMaterial({
      color: isArrival ? 0xf5d0fe : 0xc084fc,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shards: THREE.Mesh[] = [];
    const shardBaseAngles: number[] = [];
    const shardDepthOffsets: number[] = [];
    const shardCount = 6;
    for (let i = 0; i < shardCount; i++) {
      const a = (i / shardCount) * Math.PI * 2;
      const zOff = Math.sin(i * 2.1) * 0.16;
      const shard = new THREE.Mesh(this.portalShardGeo, shardMat);
      shard.position.set(Math.cos(a) * 0.64, Math.sin(a) * 0.90, zOff);
      shard.rotation.set(i * 0.7, i * 1.1, a);
      holder.add(shard);
      shards.push(shard);
      shardBaseAngles.push(a);
      shardDepthOffsets.push(zOff);
    }

    const startScale = isArrival ? 0.25 : 0.92;
    holder.scale.setScalar(startScale);
    setMeshOrder(holder, 23);
    this.group.add(holder);

    this.effects.push({
      kind: 'portal',
      mesh: holder,
      mats: [outerTorusMat, gyroMat, runeMat, shardMat, vortexMat],
      baseOpacities: [0.92, 0.82, 0.90, 0.95, 1.0],
      age: 0,
      duration,
      velX: 0,
      velY: 0,
      velZ: 0,
      rotSpeed: isArrival ? 3.8 : -4.4,
      startScale,
      endScale: isArrival ? 1.06 : 0.08,
      baseOpacity: 0.95,
      portalState: {
        isArrival,
        shaderMat: vortexMat,
        gyroRing,
        runeRing,
        shards,
        shardBaseAngles,
        shardDepthOffsets,
        baseDir: isArrival ? 1 : -1,
      },
    });
  }

  private spawnMageRiftThread(origin: THREE.Vector3, destination: THREE.Vector3, duration: number): void {
    const dx = destination.x - origin.x;
    const dy = destination.y - origin.y;
    const dz = destination.z - origin.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) return;
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.atan2(dy, len);

    const holder = new THREE.Group();
    holder.position.set(
      (origin.x + destination.x) * 0.5,
      (origin.y + destination.y) * 0.5 + 1.02,
      (origin.z + destination.z) * 0.5,
    );
    holder.rotation.order = 'YXZ';
    holder.rotation.set(pitch, yaw, 0);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const hPlane = new THREE.Mesh(this.portalThreadGeo, outerMat);
    hPlane.rotation.x = -Math.PI / 2;
    hPlane.scale.set(0.26, len, 1);
    holder.add(hPlane);

    const vPlane = new THREE.Mesh(this.portalThreadGeo, outerMat);
    vPlane.rotation.y = Math.PI / 2;
    vPlane.scale.set(len, 0.24, 1);
    holder.add(vPlane);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf5d0fe,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const coreH = new THREE.Mesh(this.portalThreadGeo, coreMat);
    coreH.rotation.x = -Math.PI / 2;
    coreH.scale.set(0.08, len, 1);
    holder.add(coreH);

    setMeshOrder(holder, 22);
    this.group.add(holder);

    this.effects.push({
      kind: 'rift',
      mesh: holder,
      mats: [outerMat, coreMat],
      baseOpacities: [0.62, 0.85],
      age: 0,
      duration,
      velX: 0,
      velY: 0,
      velZ: 0,
      rotSpeed: 9.0,
      startScale: 1,
      endScale: 0.08,
      baseOpacity: 0.75,
    });
  }

  private spawnShadowSmoke(
    x: number,
    y: number,
    z: number,
    color: number,
    duration: number,
    startScale: number,
    endScale: number,
    additive: boolean,
    opacity: number,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.smokeTex,
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(startScale);
    setMeshOrder(mesh, additive ? 22 : 21);
    this.group.add(mesh);

    this.effects.push({
      kind: 'smoke',
      mesh,
      mats: [mat],
      baseOpacities: [opacity],
      age: 0,
      duration,
      velX: 0,
      velY: 0.32,
      velZ: 0,
      rotSpeed: (Math.random() - 0.5) * 2.4,
      startScale,
      endScale,
      baseOpacity: opacity,
    });
  }

  private spawnGroundRing(
    x: number,
    y: number,
    z: number,
    color: number,
    duration: number,
    startScale: number,
    endScale: number,
    additive = true,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: additive ? 0.92 : 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);
    setMeshOrder(mesh, additive ? 22 : 21);
    this.group.add(mesh);
    this.effects.push({
      kind: 'ring',
      mesh,
      mats: [mat],
      baseOpacities: [mat.opacity],
      age: 0,
      duration,
      velX: 0,
      velY: 0.12,
      velZ: 0,
      rotSpeed: 0,
      startScale,
      endScale,
      baseOpacity: mat.opacity,
    });
  }

  private spawnStreak(
    x: number,
    y: number,
    z: number,
    yaw: number,
    color: number,
    duration: number,
    startScale: number,
    endScale: number,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.streakGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.scale.set(startScale, 1, startScale);
    setMeshOrder(mesh, 22);
    this.group.add(mesh);
    this.effects.push({
      kind: 'streak',
      mesh,
      mats: [mat],
      baseOpacities: [mat.opacity],
      age: 0,
      duration,
      velX: -Math.sin(yaw) * 1.4,
      velY: 0.15,
      velZ: -Math.cos(yaw) * 1.4,
      rotSpeed: 0,
      startScale,
      endScale,
      baseOpacity: mat.opacity,
    });
  }

  private spawnShadowAfterimage(
    x: number,
    y: number,
    z: number,
    yaw: number,
    duration: number,
    scale = 1.0,
  ): void {
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = yaw;

    // Deep pitch-black ninja shadow core (high contrast on grass & stone)
    const darkMat = new THREE.MeshBasicMaterial({
      color: 0x050206,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const torso = new THREE.Mesh(this.shadowTorsoGeo, darkMat);
    torso.position.set(0, 0.84, 0.04);
    torso.rotation.x = 0.42;
    holder.add(torso);

    const head = new THREE.Mesh(this.shadowHeadGeo, darkMat);
    head.position.set(0, 1.54, 0.28);
    holder.add(head);

    const leftLeg = new THREE.Mesh(this.shadowLimbGeo, darkMat);
    leftLeg.position.set(-0.22, 0.36, -0.22);
    leftLeg.rotation.x = 0.72;
    holder.add(leftLeg);

    const rightLeg = new THREE.Mesh(this.shadowLimbGeo, darkMat);
    rightLeg.position.set(0.22, 0.36, 0.26);
    rightLeg.rotation.x = -0.45;
    holder.add(rightLeg);

    // Vivid glowing crimson-red rim silhouette + flowing ninja cloak + twin slash ribbons
    const redRimMat = new THREE.MeshBasicMaterial({
      color: 0xff1e38,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const rimTorso = new THREE.Mesh(this.shadowTorsoGeo, redRimMat);
    rimTorso.position.set(0, 0.85, -0.06);
    rimTorso.scale.set(1.24, 1.12, 1.24);
    rimTorso.rotation.x = 0.46;
    holder.add(rimTorso);

    const rimHead = new THREE.Mesh(this.shadowHeadGeo, redRimMat);
    rimHead.position.set(0, 1.54, 0.22);
    rimHead.scale.setScalar(1.28);
    holder.add(rimHead);

    const cloakBlack = new THREE.Mesh(this.shadowWingGeo, darkMat);
    cloakBlack.position.set(0, 0.96, -0.42);
    cloakBlack.rotation.x = -0.78;
    holder.add(cloakBlack);

    const cloakRed = new THREE.Mesh(this.shadowWingGeo, redRimMat);
    cloakRed.position.set(0, 1.02, -0.48);
    cloakRed.rotation.x = -0.78;
    cloakRed.scale.set(1.16, 1.16, 1);
    holder.add(cloakRed);

    // Crossed glowing crimson energy slash streaks trailing off shoulders
    const slashL = new THREE.Mesh(this.slashArcGeo, redRimMat);
    slashL.position.set(-0.34, 0.92, -0.32);
    slashL.rotation.set(-Math.PI * 0.35, 0.55, 0.38);
    holder.add(slashL);

    const slashR = new THREE.Mesh(this.slashArcGeo, redRimMat);
    slashR.position.set(0.34, 0.92, -0.32);
    slashR.rotation.set(-Math.PI * 0.35, -0.55, -0.38);
    holder.add(slashR);

    // Fierce red glowing eyes glint
    const eyeMat = new THREE.MeshBasicMaterial({
      color: 0xff8080,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const eyeGlint = new THREE.Mesh(this.eyeSlitGeo, eyeMat);
    eyeGlint.position.set(0, 1.56, 0.52);
    holder.add(eyeGlint);

    holder.scale.setScalar(scale);
    setMeshOrder(holder, 23);
    this.group.add(holder);

    this.effects.push({
      kind: 'shadow',
      mesh: holder,
      mats: [darkMat, redRimMat, eyeMat],
      baseOpacities: [0.94, 0.88, 1.0],
      age: 0,
      duration,
      velX: -Math.sin(yaw) * 0.85,
      velY: 0.06,
      velZ: -Math.cos(yaw) * 0.85,
      rotSpeed: 0,
      startScale: scale,
      endScale: scale * 1.16,
      baseOpacity: 0.94,
    });
  }

  public update(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      const easeOut = 1 - (1 - t) * (1 - t);

      fx.mesh.position.x += fx.velX * dt;
      fx.mesh.position.y += fx.velY * dt;
      fx.mesh.position.z += fx.velZ * dt;

      const s = fx.startScale + (fx.endScale - fx.startScale) * easeOut;
      let customFade = 1 - t * t;

      if (fx.kind === 'streak') {
        fx.mesh.scale.set(s, 1, s * 1.12);
      } else if (fx.kind === 'smoke') {
        fx.mesh.scale.setScalar(s);
        fx.mesh.rotation.z += fx.rotSpeed * dt;
      } else if (fx.kind === 'shadow') {
        fx.mesh.scale.set(fx.startScale * (1 - t * 0.14), s, fx.startScale * (1 + t * 0.28));
      } else if (fx.kind === 'portal' && fx.portalState) {
        const ps = fx.portalState;
        ps.shaderMat.uniforms.uTime.value = fx.age;
        ps.shaderMat.uniforms.uProgress.value = t;

        if (ps.isArrival) {
          // Blooms open rapidly with gentle overshoot, then contracts cleanly as it fades
          const bloom = t < 0.22 ? 0.25 + (t / 0.22) * 0.82 : 1.07 - (t - 0.22) * 0.42;
          fx.mesh.scale.setScalar(Math.max(0.06, bloom));
          customFade = t < 0.12 ? t / 0.12 : 1 - Math.pow((t - 0.12) / 0.88, 1.85);
        } else {
          // Snaps open brightly then pinches radially into a dimensional pinpoint
          const pinch = t < 0.20 ? 0.72 + (t / 0.20) * 0.30 : Math.max(0.04, 1.02 * (1 - (t - 0.20) / 0.80));
          fx.mesh.scale.setScalar(pinch);
          customFade = t < 0.10 ? 0.7 + 0.3 * (t / 0.10) : 1 - Math.pow((t - 0.10) / 0.90, 1.55);
        }

        ps.runeRing.rotation.z += fx.rotSpeed * dt;
        ps.gyroRing.rotation.x += 5.2 * dt;
        ps.gyroRing.rotation.y += 6.4 * ps.baseDir * dt;
        ps.gyroRing.rotation.z -= 3.1 * dt;

        const shardRadialScale = ps.isArrival ? 0.56 + easeOut * 0.74 : 1.15 - easeOut * 0.86;
        for (let k = 0; k < ps.shards.length; k++) {
          const shard = ps.shards[k];
          const ang = ps.shardBaseAngles[k] + fx.age * 4.8 * ps.baseDir;
          shard.position.set(
            Math.cos(ang) * 0.64 * shardRadialScale,
            Math.sin(ang) * 0.90 * shardRadialScale,
            ps.shardDepthOffsets[k] * (1 - t * 0.65),
          );
          shard.rotation.x += 6.2 * dt;
          shard.rotation.y += 4.8 * dt;
        }
        ps.shaderMat.uniforms.uOpacity.value = Math.max(0, customFade);
      } else if (fx.kind === 'rift') {
        const pinch = Math.max(0.04, 1 - easeOut * 0.92);
        fx.mesh.scale.set(pinch, pinch, 1);
        fx.mesh.rotation.z += fx.rotSpeed * dt;
      } else {
        fx.mesh.scale.setScalar(s);
        if (fx.rotSpeed !== 0) {
          fx.mesh.rotation.y += fx.rotSpeed * dt;
        }
      }

      for (let m = 0; m < fx.mats.length; m++) {
        const base = fx.baseOpacities ? fx.baseOpacities[m] ?? fx.baseOpacity : fx.baseOpacity * (m === 0 ? 1 : 0.85);
        fx.mats[m].opacity = Math.max(0, customFade * base);
      }

      if (t >= 1) {
        this.group.remove(fx.mesh);
        for (let m = 0; m < fx.mats.length; m++) {
          fx.mats[m].dispose();
        }
        this.effects.splice(i, 1);
      }
    }
  }

  public dispose(): void {
    for (const fx of this.effects) {
      this.group.remove(fx.mesh);
      for (const m of fx.mats) m.dispose();
    }
    this.effects.length = 0;
    this.smokeTex.dispose();
    this.portalRuneTex.dispose();
    this.ringGeo.dispose();
    this.streakGeo.dispose();
    this.smokeGeo.dispose();
    this.portalDiscGeo.dispose();
    this.portalOuterTorusGeo.dispose();
    this.portalGyroTorusGeo.dispose();
    this.portalRuneRingGeo.dispose();
    this.portalShardGeo.dispose();
    this.portalThreadGeo.dispose();
    this.shadowTorsoGeo.dispose();
    this.shadowHeadGeo.dispose();
    this.shadowLimbGeo.dispose();
    this.shadowWingGeo.dispose();
    this.eyeSlitGeo.dispose();
    this.slashArcGeo.dispose();
    this.group.parent?.remove(this.group);
  }
}
