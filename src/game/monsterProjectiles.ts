import * as THREE from 'three';

export interface MonsterProjectileSpawnParams {
  origin: THREE.Vector3;
  targetPos: THREE.Vector3;
  speed: number;
  colorHex: number;
  isBoss: boolean;
  isSlam: boolean;
  isBossWave?: boolean;
  hitRadius?: number;
  onImpact?: (impactPos: THREE.Vector3, travelDir: THREE.Vector3) => void;
}

interface ActiveMonsterProjectile {
  group: THREE.Group;
  flareSprite: THREE.Sprite;
  flareMat: THREE.SpriteMaterial;
  coreMat: THREE.ShaderMaterial;
  trailMat: THREE.MeshBasicMaterial;
  trailMesh: THREE.Mesh;
  waveWingMat?: THREE.ShaderMaterial;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  dir: THREE.Vector3;
  colorHex: number;
  isBoss: boolean;
  isSlam: boolean;
  isBossWave: boolean;
  hitPlayerFired: boolean;
  hitRadius: number;
  remainingDist: number;
  age: number;
  maxAge: number;
  sparkTimer: number;
  onImpact?: (impactPos: THREE.Vector3, travelDir: THREE.Vector3) => void;
}

function createProjectileGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.22, 'rgba(255,248,225,0.86)');
    g.addColorStop(0.48, 'rgba(255,210,160,0.34)');
    g.addColorStop(0.8, 'rgba(255,140,80,0.08)');
    g.addColorStop(1, 'rgba(255,100,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Subtle soft cross-flare spikes for fiery magic impact
    ctx.save();
    ctx.translate(64, 64);
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI * 0.25);
      const sg = ctx.createLinearGradient(-56, 0, 56, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.9)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(-56, -2.5, 112, 5);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEnergyTrailTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const gx = ctx.createLinearGradient(0, 0, w, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.3, 'rgba(255,255,255,0.55)');
    gx.addColorStop(0.5, 'rgba(255,255,255,1)');
    gx.addColorStop(0.7, 'rgba(255,255,255,0.55)');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gx;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-in';
    const gy = ctx.createLinearGradient(0, 0, 0, h);
    gy.addColorStop(0, 'rgba(255,255,255,1)');
    gy.addColorStop(0.35, 'rgba(255,255,255,0.72)');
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

function buildWaveCrescentGeo(innerR: number, outerR: number, arcSpan: number): THREE.BufferGeometry {
  const arcSegs = 28;
  const radSegs = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegs; i++) {
    const u = i / arcSegs;
    const angle = -arcSpan * 0.5 + u * arcSpan;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const belly = Math.pow(Math.sin(u * Math.PI), 0.55);
    const rOut = innerR + (outerR - innerR) * (0.2 + 0.8 * belly);

    for (let j = 0; j <= radSegs; j++) {
      const v = j / radSegs;
      const r = THREE.MathUtils.lerp(innerR, rOut, v);
      const lift = Math.sin(u * Math.PI) * 0.22 * v;
      positions.push(sinA * r, lift, cosA * r);
      uvs.push(u, v);
    }
  }
  const stride = radSegs + 1;
  for (let i = 0; i < arcSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const _delta = new THREE.Vector3();
const _trailDir = new THREE.Vector3();

export class MonsterProjectileManager {
  private readonly scene: THREE.Scene;
  private readonly glowTex: THREE.CanvasTexture;
  private readonly trailTex: THREE.CanvasTexture;
  private readonly coreGeo: THREE.SphereGeometry;
  private readonly trailGeo: THREE.PlaneGeometry;
  private readonly waveArcGeo: THREE.BufferGeometry;
  private readonly active: ActiveMonsterProjectile[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.glowTex = createProjectileGlowTexture();
    this.trailTex = createEnergyTrailTexture();
    this.coreGeo = new THREE.SphereGeometry(0.28, 16, 12);
    this.trailGeo = new THREE.PlaneGeometry(0.55, 2.2);
    this.trailGeo.rotateX(Math.PI * 0.5);
    this.trailGeo.translate(0, 0, -1.05);
    this.waveArcGeo = buildWaveCrescentGeo(0.75, 1.85, Math.PI * 0.92);
  }

  public spawn(params: MonsterProjectileSpawnParams): void {
    const isWave = Boolean(params.isBossWave);
    const scale = isWave ? 1.48 : params.isBoss ? 1.55 : 1.0;

    // Volumetric plasma core shader (replaces flat plastic white sphere)
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(params.colorHex) },
        uTime: { value: Math.random() * 10 },
        uOpacity: { value: 0.96 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec3 vNormalV;
        varying vec3 vViewV;
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalV = normalize(normalMatrix * normal);
          vViewV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vNormalV;
        varying vec3 vViewV;
        varying vec3 vLocal;
        void main() {
          float fres = clamp(abs(dot(normalize(vNormalV), normalize(vViewV))), 0.0, 1.0);
          float swirl = 0.72 + 0.28 * sin(vLocal.y * 16.0 - uTime * 14.0 + vLocal.x * 10.0);
          float hot = pow(fres, 1.85) * swirl;
          float rim = pow(1.0 - fres, 1.6) * 0.75;
          vec3 col = mix(uColor * 1.25, vec3(1.0, 0.97, 0.88), clamp(hot * 0.85, 0.0, 1.0));
          float alpha = clamp((hot * 0.95 + rim * 0.7) * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(col * 1.45, alpha);
        }
      `,
    });

    const coreMesh = new THREE.Mesh(this.coreGeo, coreMat);

    // Soft glowing billboard flare halo (never looks polygonal!)
    const flareMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: params.colorHex,
      transparent: true,
      opacity: isWave ? 0.88 : 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const flareSprite = new THREE.Sprite(flareMat);
    flareSprite.scale.setScalar(isWave ? 1.45 : 1.15);

    // Soft trailing energy ribbon behind the projectile (crossed X-planes)
    const trailMat = new THREE.MeshBasicMaterial({
      map: this.trailTex,
      color: params.colorHex,
      transparent: true,
      opacity: isWave ? 0.65 : 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trailMesh = new THREE.Mesh(this.trailGeo, trailMat);
    const trailCross = new THREE.Mesh(this.trailGeo, trailMat);
    trailCross.rotation.z = Math.PI * 0.5;
    trailMesh.add(trailCross);

    const group = new THREE.Group();
    group.scale.setScalar(scale);
    group.position.copy(params.origin);
    group.add(trailMesh, flareSprite, coreMesh);

    let waveWingMat: THREE.ShaderMaterial | undefined;
    if (isWave) {
      waveWingMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(params.colorHex) },
          uTime: { value: 0 },
          uOpacity: { value: 0.96 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uTime;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float arcFade = pow(max(sin(vUv.x * 3.14159265), 0.0), 0.6);
            float crest = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
            float wisp = 0.65 + 0.35 * sin(vUv.x * 26.0 - uTime * 15.0 + vUv.y * 12.0);
            float streak = exp(-pow((vUv.y - 0.68) * 5.2, 2.0));
            float alpha = clamp((crest * 0.72 + streak * 0.68) * arcFade * wisp * uOpacity, 0.0, 1.0);
            vec3 col = mix(uColor, vec3(1.0, 0.95, 0.8), clamp(streak * 0.82, 0.0, 1.0));
            gl_FragColor = vec4(col * 1.55, alpha);
          }
        `,
      });
      const waveWing = new THREE.Mesh(this.waveArcGeo, waveWingMat);
      waveWing.position.set(0, -0.05, 0.1);
      const waveWingUpper = new THREE.Mesh(this.waveArcGeo, waveWingMat);
      waveWingUpper.position.set(0, 0.32, -0.15);
      waveWingUpper.scale.setScalar(0.84);
      group.add(waveWing, waveWingUpper);
    }

    this.scene.add(group);

    _delta.copy(params.targetPos).sub(params.origin);
    const totalDist = Math.max(0.5, _delta.length());
    const dir = _delta.clone().divideScalar(totalDist);
    const speed = Math.max(8, params.speed);

    group.lookAt(params.targetPos);

    this.active.push({
      group,
      flareSprite,
      flareMat,
      coreMat,
      trailMat,
      trailMesh,
      waveWingMat,
      position: params.origin.clone(),
      velocity: dir.clone().multiplyScalar(speed),
      dir,
      colorHex: params.colorHex,
      isBoss: params.isBoss,
      isSlam: params.isSlam,
      isBossWave: isWave,
      hitPlayerFired: false,
      hitRadius: params.hitRadius ?? (isWave ? 1.65 : params.isBoss ? 1.25 : 0.85),
      remainingDist: totalDist,
      age: 0,
      maxAge: totalDist / speed + 0.35,
      sparkTimer: 0,
      onImpact: params.onImpact,
    });
  }

  public update(
    dt: number,
    playerCenterPos: THREE.Vector3,
    spawnTrailSparks: (pos: THREE.Vector3, dir: THREE.Vector3, count: number, colorHex: number) => void,
    spawnBurstSparks: (pos: THREE.Vector3, dir: THREE.Vector3, count: number, colorHex: number) => void,
    spawnShockwave?: (pos: THREE.Vector3, colorHex: number) => void,
  ): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      p.age += dt;
      const stepDist = p.velocity.length() * dt;
      p.position.addScaledVector(p.velocity, dt);
      p.remainingDist -= stepDist;

      p.group.position.copy(p.position);
      p.coreMat.uniforms.uTime.value = p.age;
      const pulse = 1 + Math.sin(p.age * 24) * 0.14;
      p.flareSprite.scale.setScalar((p.isBossWave ? 1.45 : 1.15) * pulse);
      p.trailMesh.rotation.z += dt * 7.5;

      // Trailing sparks along flight path
      p.sparkTimer += dt;
      if (p.sparkTimer >= (p.isBossWave ? 0.028 : 0.05)) {
        p.sparkTimer = 0;
        _trailDir.copy(p.dir).negate();
        spawnTrailSparks(p.position, _trailDir, p.isBossWave ? 4 : p.isBoss ? 3 : 2, p.colorHex);
      }

      const distToPlayer = p.position.distanceTo(playerCenterPos);
      if (p.isBossWave) {
        if (p.waveWingMat) {
          p.waveWingMat.uniforms.uTime.value = p.age;
          const tailFade = p.remainingDist < 2.2 ? THREE.MathUtils.clamp(p.remainingDist / 2.2, 0.25, 1) : 1;
          p.waveWingMat.uniforms.uOpacity.value = 0.96 * tailFade;
          p.trailMat.opacity = 0.65 * tailFade;
          p.coreMat.uniforms.uOpacity.value = 0.96 * tailFade;
          p.flareMat.opacity = 0.88 * tailFade;
        }
        const xzDist = Math.hypot(p.position.x - playerCenterPos.x, p.position.z - playerCenterPos.z);
        const yDiff = Math.abs(p.position.y - playerCenterPos.y);
        if (!p.hitPlayerFired && xzDist <= p.hitRadius + 0.35 && yDiff <= 3.6) {
          p.hitPlayerFired = true;
          spawnBurstSparks(p.position, p.dir, 22, p.colorHex);
          spawnShockwave?.(p.position, p.colorHex);
          p.onImpact?.(p.position, p.dir);
        }
        if (p.remainingDist <= 0 || p.age >= p.maxAge) {
          spawnBurstSparks(p.position, p.dir, 14, p.colorHex);
          this.removeProjectileAt(i);
        }
        continue;
      }

      const hitTarget = distToPlayer <= p.hitRadius || p.remainingDist <= 0 || p.age >= p.maxAge;

      if (hitTarget) {
        spawnBurstSparks(p.position, p.dir, p.isBoss ? 18 : 11, p.colorHex);
        if ((p.isBoss || p.isSlam) && spawnShockwave) {
          spawnShockwave(p.position, p.colorHex);
        }
        p.onImpact?.(p.position, p.dir);
        this.removeProjectileAt(i);
      }
    }
  }

  private removeProjectileAt(idx: number): void {
    const p = this.active[idx];
    this.scene.remove(p.group);
    p.flareMat.dispose();
    p.coreMat.dispose();
    p.trailMat.dispose();
    p.waveWingMat?.dispose();
    this.active.splice(idx, 1);
  }

  public clear(): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      this.removeProjectileAt(i);
    }
  }

  public dispose(): void {
    this.clear();
    this.glowTex.dispose();
    this.trailTex.dispose();
    this.coreGeo.dispose();
    this.trailGeo.dispose();
    this.waveArcGeo.dispose();
  }
}
