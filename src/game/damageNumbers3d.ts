import * as THREE from 'three';

export interface DamageNumberSpawnOptions {
  worldPos: THREE.Vector3;
  amount: number;
  isCrit: boolean;
  isPlayerHurt?: boolean;
  isMiss?: boolean;
}

interface CachedDamageTexture {
  key: string;
  texture: THREE.CanvasTexture;
  aspect: number;
  refs: number;
  lastUsed: number;
}

interface ActiveDamageSprite {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  cacheEntry: CachedDamageTexture;
  burstSprite?: THREE.Sprite;
  burstMaterial?: THREE.SpriteMaterial;
  glintSprite?: THREE.Sprite;
  glintMaterial?: THREE.SpriteMaterial;
  pos: THREE.Vector3;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  duration: number;
  baseWidth: number;
  baseHeight: number;
  isCrit: boolean;
  isMiss: boolean;
  isPlayerHurt: boolean;
  startTilt: number;
  wobblePhase: number;
}

const MAX_ACTIVE_DAMAGE_SPRITES = 30;
const MAX_TEXTURE_CACHE_ENTRIES = 64;

function configureCrispSpriteTexture(texture: THREE.CanvasTexture): THREE.CanvasTexture {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createCritBurstTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // Radiant fiery-gold starburst core
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
    grad.addColorStop(0, 'rgba(255, 253, 232, 0.98)');
    grad.addColorStop(0.24, 'rgba(253, 224, 71, 0.78)');
    grad.addColorStop(0.54, 'rgba(249, 115, 22, 0.34)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Sharp 8-point shockwave rays
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      const longRay = i % 2 === 0;
      const len = longRay ? size * 0.47 : size * 0.33;
      const halfW = longRay ? 12 : 7;
      ctx.beginPath();
      ctx.moveTo(0, -halfW);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, halfW);
      ctx.lineTo(-len * 0.22, 0);
      ctx.closePath();
      const rayGrad = ctx.createLinearGradient(0, 0, len, 0);
      rayGrad.addColorStop(0, 'rgba(255, 255, 245, 0.95)');
      rayGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.72)');
      rayGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = rayGrad;
      ctx.fill();
    }
    ctx.restore();
  }
  return configureCrispSpriteTexture(new THREE.CanvasTexture(canvas));
}

function createCritGlintTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    const ringGrad = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.48);
    ringGrad.addColorStop(0, 'rgba(255, 251, 235, 0)');
    ringGrad.addColorStop(0.55, 'rgba(253, 224, 71, 0.18)');
    ringGrad.addColorStop(0.76, 'rgba(254, 240, 138, 0.72)');
    ringGrad.addColorStop(0.88, 'rgba(249, 115, 22, 0.35)');
    ringGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = ringGrad;
    ctx.fillRect(0, 0, size, size);
  }
  return configureCrispSpriteTexture(new THREE.CanvasTexture(canvas));
}

function formatDamageDisplay(amount: number, isPlayerHurt: boolean): string {
  const safe = Math.max(0, Math.round(amount));
  const numStr = safe.toLocaleString('en-US');
  return isPlayerHurt ? `-${numStr}` : numStr;
}

function draw3DDamageCanvasTexture(opts: {
  amount: number;
  isCrit: boolean;
  isPlayerHurt: boolean;
  isMiss: boolean;
}): { texture: THREE.CanvasTexture; aspect: number } {
  const { amount, isCrit, isPlayerHurt, isMiss } = opts;
  const critHit = isCrit && !isPlayerHurt && !isMiss;

  const width = critHit ? 560 : 440;
  const height = critHit ? 248 : 180;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    const cx = width * 0.5;
    const cy = critHit ? height * 0.62 : height * 0.53;
    const mainText = isMiss ? 'MISS!' : formatDamageDisplay(amount, isPlayerHurt);

    if (critHit) {
      // Diamond sparkle glints flanking the CRIT value
      const glints = [
        { x: cx - 196, y: cy - 38, r: 12 },
        { x: cx + 196, y: cy - 34, r: 14 },
        { x: cx - 156, y: cy + 36, r: 8 },
        { x: cx + 162, y: cy + 34, r: 9 },
      ];
      for (const g of glints) {
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.fillStyle = '#fef9c3';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(0, -g.r);
        ctx.lineTo(g.r * 0.3, -g.r * 0.3);
        ctx.lineTo(g.r, 0);
        ctx.lineTo(g.r * 0.3, g.r * 0.3);
        ctx.lineTo(0, g.r);
        ctx.lineTo(-g.r * 0.3, g.r * 0.3);
        ctx.lineTo(-g.r, 0);
        ctx.lineTo(-g.r * 0.3, -g.r * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Upper "CRITICAL!" metallic tag with crisp 3D extrusion shadow
      ctx.save();
      ctx.font = '900 italic 31px "Cinzel", "Noto Sans Thai", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tagY = height * 0.21;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#1f0505';
      ctx.strokeText('CRITICAL!', cx + 2, tagY + 3.5);
      ctx.fillStyle = '#1f0505';
      ctx.fillText('CRITICAL!', cx + 2, tagY + 3.5);

      const tagGrad = ctx.createLinearGradient(0, tagY - 14, 0, tagY + 14);
      tagGrad.addColorStop(0, '#ffffff');
      tagGrad.addColorStop(0.45, '#fde047');
      tagGrad.addColorStop(1, '#f97316');
      ctx.shadowColor = 'rgba(251, 146, 60, 0.92)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = tagGrad;
      ctx.fillText('CRITICAL!', cx, tagY);
      ctx.restore();
    }

    const fontSize = isMiss
      ? 62
      : critHit
        ? mainText.length >= 8
          ? 74
          : mainText.length >= 6
            ? 84
            : 92
        : mainText.length >= 8
          ? 56
          : 68;

    ctx.save();
    ctx.translate(cx, cy);
    if (critHit || isMiss) {
      ctx.transform(1, 0, -0.11, 1, 0, 0);
    }
    ctx.font = `900 ${fontSize}px "Cinzel", "Noto Sans Thai", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    // 1. Stepped 3D extrusion depth layers
    const depthSteps = critHit ? 10 : 7;
    const stepDx = critHit ? 1.05 : 0.85;
    const stepDy = critHit ? 1.25 : 1.0;
    for (let i = depthSteps; i >= 1; i--) {
      const ox = i * stepDx;
      const oy = i * stepDy;
      ctx.lineWidth = critHit ? 15 : 11;
      ctx.strokeStyle = isMiss
        ? '#082032'
        : isPlayerHurt
          ? '#2a050b'
          : critHit
            ? i > 6
              ? '#1e0404'
              : '#4c0f08'
            : '#091426';
      ctx.strokeText(mainText, ox, oy);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(mainText, ox, oy);
    }

    // 2. Outer halo outline
    ctx.save();
    ctx.shadowColor = isMiss
      ? 'rgba(56, 189, 248, 0.9)'
      : isPlayerHurt
        ? 'rgba(244, 63, 94, 0.92)'
        : critHit
          ? 'rgba(251, 146, 60, 0.96)'
          : 'rgba(125, 211, 252, 0.65)';
    ctx.shadowBlur = critHit ? 22 : 12;
    ctx.lineWidth = critHit ? 11 : 8;
    ctx.strokeStyle = isMiss
      ? '#0369a1'
      : isPlayerHurt
        ? '#7f1d1d'
        : critHit
          ? '#7c2d12'
          : '#0f294a';
    ctx.strokeText(mainText, 0, 0);
    ctx.restore();

    // 3. Vibrant metallic/fiery 3D face gradient
    const faceGrad = ctx.createLinearGradient(0, -fontSize * 0.52, 0, fontSize * 0.52);
    if (isMiss) {
      faceGrad.addColorStop(0, '#ffffff');
      faceGrad.addColorStop(0.4, '#bae6fd');
      faceGrad.addColorStop(1, '#38bdf8');
    } else if (isPlayerHurt) {
      faceGrad.addColorStop(0, '#ffe4e6');
      faceGrad.addColorStop(0.35, '#fb7185');
      faceGrad.addColorStop(0.85, '#ef4444');
      faceGrad.addColorStop(1, '#b91c1c');
    } else if (critHit) {
      faceGrad.addColorStop(0, '#ffffff');
      faceGrad.addColorStop(0.24, '#fef08a');
      faceGrad.addColorStop(0.58, '#f59e0b');
      faceGrad.addColorStop(0.88, '#ef4444');
      faceGrad.addColorStop(1, '#b91c1c');
    } else {
      faceGrad.addColorStop(0, '#ffffff');
      faceGrad.addColorStop(0.45, '#f0f9ff');
      faceGrad.addColorStop(0.82, '#bae6fd');
      faceGrad.addColorStop(1, '#60a5fa');
    }
    ctx.fillStyle = faceGrad;
    ctx.fillText(mainText, 0, 0);

    // 4. Specular bevel rim highlight
    ctx.lineWidth = critHit ? 2.5 : 1.6;
    ctx.strokeStyle = critHit
      ? 'rgba(255, 253, 224, 0.92)'
      : isPlayerHurt
        ? 'rgba(255, 228, 230, 0.78)'
        : 'rgba(255, 255, 255, 0.84)';
    ctx.strokeText(mainText, 0, -0.8);

    ctx.restore();
  }

  return {
    texture: configureCrispSpriteTexture(new THREE.CanvasTexture(canvas)),
    aspect: width / height,
  };
}

export class DamageNumbers3DManager {
  private readonly group = new THREE.Group();
  private readonly entries: ActiveDamageSprite[] = [];
  private readonly textureCache = new Map<string, CachedDamageTexture>();
  private readonly critBurstTexture: THREE.CanvasTexture;
  private readonly critGlintTexture: THREE.CanvasTexture;
  private cacheTick = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.group.name = 'DamageNumbers3D';
    this.group.renderOrder = 25;
    this.group.visible = true;
    this.scene.add(this.group);
    this.critBurstTexture = createCritBurstTexture();
    this.critGlintTexture = createCritGlintTexture();
  }

  private acquireTextureEntry(opts: {
    amount: number;
    isCrit: boolean;
    isPlayerHurt: boolean;
    isMiss: boolean;
  }): CachedDamageTexture {
    const safeAmt = opts.isMiss ? 0 : Math.max(0, Math.round(opts.amount));
    const critFlag = opts.isCrit && !opts.isPlayerHurt && !opts.isMiss ? 1 : 0;
    const key = `${safeAmt}|${critFlag}|${opts.isPlayerHurt ? 1 : 0}|${opts.isMiss ? 1 : 0}`;
    const tick = ++this.cacheTick;

    const existing = this.textureCache.get(key);
    if (existing) {
      existing.refs++;
      existing.lastUsed = tick;
      return existing;
    }

    if (this.textureCache.size >= MAX_TEXTURE_CACHE_ENTRIES) {
      let oldestUnused: CachedDamageTexture | null = null;
      for (const item of this.textureCache.values()) {
        if (item.refs === 0 && (!oldestUnused || item.lastUsed < oldestUnused.lastUsed)) {
          oldestUnused = item;
        }
      }
      if (oldestUnused) {
        this.textureCache.delete(oldestUnused.key);
        oldestUnused.texture.dispose();
      }
    }

    const { texture, aspect } = draw3DDamageCanvasTexture(opts);
    const created: CachedDamageTexture = {
      key,
      texture,
      aspect,
      refs: 1,
      lastUsed: tick,
    };
    this.textureCache.set(key, created);
    return created;
  }

  private releaseTextureEntry(entry: CachedDamageTexture): void {
    entry.refs = Math.max(0, entry.refs - 1);
    if (entry.refs === 0 && !this.textureCache.has(entry.key)) {
      entry.texture.dispose();
    }
  }

  public spawn(opts: DamageNumberSpawnOptions): void {
    if (!Number.isFinite(opts.worldPos.x) || !Number.isFinite(opts.worldPos.y) || !Number.isFinite(opts.worldPos.z)) {
      return;
    }
    if (!this.group.parent) {
      this.scene.add(this.group);
    }
    this.group.visible = true;

    const isPlayerHurt = Boolean(opts.isPlayerHurt);
    const isMiss = Boolean(opts.isMiss);
    const critHit = opts.isCrit && !isPlayerHurt && !isMiss;

    // Evict oldest sprite if pool cap reached
    while (this.entries.length >= MAX_ACTIVE_DAMAGE_SPRITES) {
      const oldest = this.entries.shift();
      if (oldest) this.destroyEntry(oldest);
    }

    const cacheEntry = this.acquireTextureEntry({
      amount: opts.amount,
      isCrit: opts.isCrit,
      isPlayerHurt,
      isMiss,
    });

    const material = new THREE.SpriteMaterial({
      map: cacheEntry.texture,
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.center.set(0.5, 0.5);
    sprite.frustumCulled = false;
    sprite.renderOrder = critHit ? 34 : isPlayerHurt ? 32 : 28;

    const baseHeight = critHit ? 1.56 : isMiss ? 0.96 : isPlayerHurt ? 1.06 : 1.0;
    const baseWidth = baseHeight * cacheEntry.aspect;

    // Slight vertical stagger if multiple numbers spawn at the same spot within milliseconds
    const recentOverlapCount = Math.min(4, this.entries.filter((e) => e.age < 0.14).length);
    const pos = new THREE.Vector3(
      opts.worldPos.x + (Math.random() - 0.5) * 0.85,
      opts.worldPos.y + 0.55 + Math.random() * 0.36 + recentOverlapCount * 0.22,
      opts.worldPos.z + (Math.random() - 0.5) * 0.85,
    );
    sprite.position.copy(pos);
    sprite.scale.set(baseWidth * 0.45, baseHeight * 0.45, 1);
    this.group.add(sprite);

    let burstSprite: THREE.Sprite | undefined;
    let burstMaterial: THREE.SpriteMaterial | undefined;
    let glintSprite: THREE.Sprite | undefined;
    let glintMaterial: THREE.SpriteMaterial | undefined;
    if (critHit) {
      burstMaterial = new THREE.SpriteMaterial({
        map: this.critBurstTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      burstSprite = new THREE.Sprite(burstMaterial);
      burstSprite.frustumCulled = false;
      burstSprite.renderOrder = 30;
      burstSprite.position.copy(pos);
      burstSprite.scale.set(0.75, 0.75, 1);
      this.group.add(burstSprite);

      glintMaterial = new THREE.SpriteMaterial({
        map: this.critGlintTexture,
        color: 0xfde047,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      glintSprite = new THREE.Sprite(glintMaterial);
      glintSprite.frustumCulled = false;
      glintSprite.renderOrder = 31;
      glintSprite.position.copy(pos);
      glintSprite.scale.set(0.7, 0.7, 1);
      this.group.add(glintSprite);
    }

    const sideAngle = Math.random() * Math.PI * 2;
    const sideSpeed = critHit ? 1.45 + Math.random() * 0.95 : isMiss ? 1.75 : 0.95 + Math.random() * 0.75;

    this.entries.push({
      sprite,
      material,
      cacheEntry,
      burstSprite,
      burstMaterial,
      glintSprite,
      glintMaterial,
      pos,
      vx: Math.cos(sideAngle) * sideSpeed,
      vy: critHit ? 5.2 : isMiss ? 3.4 : 4.0,
      vz: Math.sin(sideAngle) * sideSpeed,
      gravity: critHit ? 7.8 : isMiss ? 4.8 : 7.0,
      age: 0,
      duration: critHit ? 1.24 : 0.96,
      baseWidth,
      baseHeight,
      isCrit: critHit,
      isMiss,
      isPlayerHurt,
      startTilt: (Math.random() - 0.5) * (critHit ? 0.34 : 0.14),
      wobblePhase: Math.random() * Math.PI * 2,
    });
  }

  public update(dt: number, camera?: THREE.Camera): void {
    if (this.entries.length === 0) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    const camPos = camera?.position;

    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      e.age += clampedDt;
      const t = Math.min(1, e.age / e.duration);

      // Parabolic launch followed by buoyant upward drift
      if (t < 0.42) {
        e.vy -= e.gravity * clampedDt;
      } else {
        e.vy = THREE.MathUtils.lerp(e.vy, e.isCrit ? 1.15 : 0.95, clampedDt * 5.2);
      }
      e.vx *= Math.max(0, 1 - clampedDt * 2.1);
      e.vz *= Math.max(0, 1 - clampedDt * 2.1);

      e.pos.x += e.vx * clampedDt;
      e.pos.y += e.vy * clampedDt;
      e.pos.z += e.vz * clampedDt;

      const wobbleX = e.isCrit && t > 0.18 ? Math.sin(e.age * 16 + e.wobblePhase) * 0.045 * (1 - t) : 0;
      e.sprite.position.set(e.pos.x + wobbleX, e.pos.y, e.pos.z);

      // Elastic impact spring scale
      let popScale = 1.0;
      if (e.isCrit) {
        if (t < 0.11) {
          const p = t / 0.11;
          popScale = 0.3 + 1.44 * Math.sin(p * Math.PI * 0.5);
        } else if (t < 0.27) {
          const p = (t - 0.11) / 0.16;
          popScale = 1.74 - 0.6 * Math.sin(p * Math.PI * 0.5);
        } else if (t < 0.44) {
          const p = (t - 0.27) / 0.17;
          popScale = 1.14 + 0.1 * Math.sin(p * Math.PI);
        } else {
          popScale = 1.14 - 0.12 * ((t - 0.44) / 0.56);
        }
        e.material.rotation = e.startTilt * Math.max(0, 1 - t * 3.8);
      } else if (e.isMiss) {
        popScale = t < 0.16 ? 0.42 + 0.72 * (t / 0.16) : 1.14 - 0.16 * ((t - 0.16) / 0.84);
        e.material.rotation = e.startTilt * (1 - t * 0.7);
      } else {
        if (t < 0.14) {
          popScale = 0.38 + 0.88 * Math.sin((t / 0.14) * Math.PI * 0.5);
        } else if (t < 0.3) {
          popScale = 1.26 - 0.24 * ((t - 0.14) / 0.16);
        } else {
          popScale = 1.02 - 0.1 * ((t - 0.3) / 0.7);
        }
        e.material.rotation = e.startTilt * Math.max(0, 1 - t * 3.2);
      }

      const distFactor = camPos
        ? THREE.MathUtils.clamp(camPos.distanceTo(e.pos) / 13.5, 0.8, 2.05)
        : 1.0;

      e.sprite.scale.set(
        e.baseWidth * popScale * distFactor,
        e.baseHeight * popScale * distFactor,
        1,
      );

      // Hold opacity firmly then fade smoothly at end
      const fadeStart = e.isCrit ? 0.68 : 0.62;
      const opacity = t < fadeStart ? 1 : Math.max(0, 1 - (t - fadeStart) / (1 - fadeStart));
      e.material.opacity = opacity;

      if (e.burstSprite && e.burstMaterial) {
        e.burstSprite.position.copy(e.sprite.position);
        const burstLife = Math.min(1, t / 0.6);
        const burstScale = (0.65 + 2.55 * Math.sin(burstLife * Math.PI * 0.5)) * distFactor;
        e.burstSprite.scale.set(burstScale, burstScale, 1);
        e.burstMaterial.rotation += clampedDt * 3.4;
        e.burstMaterial.opacity = Math.max(0, (1 - burstLife) * 0.94);
      }

      if (e.glintSprite && e.glintMaterial) {
        e.glintSprite.position.copy(e.sprite.position);
        const ringLife = Math.min(1, t / 0.38);
        const ringScale = (0.55 + 2.9 * Math.sin(ringLife * Math.PI * 0.5)) * distFactor;
        e.glintSprite.scale.set(ringScale, ringScale, 1);
        e.glintMaterial.opacity = Math.max(0, (1 - ringLife) * 0.88);
      }

      if (t >= 1) {
        this.destroyEntry(e);
        this.entries.splice(i, 1);
      }
    }
  }

  public clear(): void {
    while (this.entries.length > 0) {
      const e = this.entries.pop();
      if (e) this.destroyEntry(e);
    }
  }

  public dispose(): void {
    this.clear();
    for (const item of this.textureCache.values()) {
      item.texture.dispose();
    }
    this.textureCache.clear();
    this.critBurstTexture.dispose();
    this.critGlintTexture.dispose();
    this.scene.remove(this.group);
  }

  private destroyEntry(e: ActiveDamageSprite): void {
    this.group.remove(e.sprite);
    e.material.dispose();
    this.releaseTextureEntry(e.cacheEntry);
    if (e.burstSprite && e.burstMaterial) {
      this.group.remove(e.burstSprite);
      e.burstMaterial.dispose();
    }
    if (e.glintSprite && e.glintMaterial) {
      this.group.remove(e.glintSprite);
      e.glintMaterial.dispose();
    }
  }
}
