import * as THREE from 'three';
import type { NpcQuestBadgeStatus } from './questEngine';

type VisibleBadgeStatus = Exclude<NpcQuestBadgeStatus, 'none'>;

interface IconMeta {
  url: string;
  glowHex: number;
  ringHex: number;
  sparkHex: number;
  baseScale: number;
  pulseSpeed: number;
  bobAmp: number;
}

const ICON_CONFIG: Record<VisibleBadgeStatus, IconMeta> = {
  available: {
    url: '/assets/ui/npc_quest_available.png',
    glowHex: 0xfbbf24,
    ringHex: 0xfde047,
    sparkHex: 0xfef08a,
    baseScale: 0.96,
    pulseSpeed: 3.8,
    bobAmp: 0.08,
  },
  active: {
    url: '/assets/ui/npc_quest_active.png',
    glowHex: 0x38bdf8,
    ringHex: 0x7dd3fc,
    sparkHex: 0xe0f2fe,
    baseScale: 0.88,
    pulseSpeed: 2.4,
    bobAmp: 0.06,
  },
  turn_in: {
    url: '/assets/ui/npc_quest_turn_in.png',
    glowHex: 0x34d399,
    ringHex: 0xfbbf24,
    sparkHex: 0xfef08a,
    baseScale: 1.02,
    pulseSpeed: 4.6,
    bobAmp: 0.09,
  },
};

const iconLoader = new THREE.TextureLoader();
const iconTextureCache = new Map<VisibleBadgeStatus, THREE.Texture>();
let sharedHaloTexture: THREE.CanvasTexture | null = null;
let sharedSparkTexture: THREE.CanvasTexture | null = null;
let sharedRingGeo: THREE.RingGeometry | null = null;

function getOrLoadIconTexture(status: VisibleBadgeStatus): THREE.Texture {
  const existing = iconTextureCache.get(status);
  if (existing) return existing;
  const tex = iconLoader.load(ICON_CONFIG[status].url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  iconTextureCache.set(status, tex);
  return tex;
}

function getSharedHaloTexture(): THREE.CanvasTexture {
  if (sharedHaloTexture) return sharedHaloTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.45)');
    grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.12)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  sharedHaloTexture = new THREE.CanvasTexture(canvas);
  sharedHaloTexture.colorSpace = THREE.SRGBColorSpace;
  sharedHaloTexture.needsUpdate = true;
  return sharedHaloTexture;
}

function getSharedSparkTexture(): THREE.CanvasTexture {
  if (sharedSparkTexture) return sharedSparkTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    const glow = ctx.createRadialGradient(cx, cx, 1, cx, cx, cx * 0.85);
    glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
    glow.addColorStop(0.35, 'rgba(255, 248, 200, 0.55)');
    glow.addColorStop(1, 'rgba(255, 240, 150, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cx, cx * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Sharp 4-point diamond flare star
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.moveTo(cx, 3);
    ctx.quadraticCurveTo(cx + 3, cx - 3, size - 3, cx);
    ctx.quadraticCurveTo(cx + 3, cx + 3, cx, size - 3);
    ctx.quadraticCurveTo(cx - 3, cx + 3, 3, cx);
    ctx.quadraticCurveTo(cx - 3, cx - 3, cx, 3);
    ctx.closePath();
    ctx.fill();
  }
  sharedSparkTexture = new THREE.CanvasTexture(canvas);
  sharedSparkTexture.colorSpace = THREE.SRGBColorSpace;
  sharedSparkTexture.needsUpdate = true;
  return sharedSparkTexture;
}

function getSharedRingGeo(): THREE.RingGeometry {
  if (!sharedRingGeo) {
    sharedRingGeo = new THREE.RingGeometry(0.34, 0.48, 36);
    sharedRingGeo.rotateX(-Math.PI / 2);
  }
  return sharedRingGeo;
}

/**
 * Animated overhead NPC quest icon built directly from the user's custom Blogger emblem sheet
 * (`/assets/ui/npc_quest_{available,active,turn_in}.png`) with:
 *  - Smooth floating bob + gentle breathing scale + playful sway rotation
 *  - Soft additive pulsing aura halo behind the emblem
 *  - Expanding ground/pedestal beacon ring on available & turn_in states
 *  - Orbiting 4-point diamond sparkles
 */
export class NpcQuestBadge {
  public readonly sprite: THREE.Sprite;
  private readonly root: THREE.Group;
  private readonly material: THREE.SpriteMaterial;
  private readonly haloSprite: THREE.Sprite;
  private readonly haloMat: THREE.SpriteMaterial;
  private readonly sparkA: THREE.Sprite;
  private readonly sparkB: THREE.Sprite;
  private readonly sparkMat: THREE.SpriteMaterial;
  private readonly pulseRing: THREE.Mesh;
  private readonly pulseRingMat: THREE.MeshBasicMaterial;
  private currentStatus: NpcQuestBadgeStatus = 'none';
  private baseY: number;

  constructor(parent: THREE.Group, yHeight = 2.95) {
    // Sit snugly right above the NPC nameplate (labelSprite at y=2.40..2.42) without floating too high
    this.baseY = yHeight + 0.04;

    this.root = new THREE.Group();
    this.root.position.set(0, this.baseY, 0);
    this.root.visible = false;
    parent.add(this.root);

    // 1. Expanding horizontal beacon ring right underneath the emblem
    this.pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.pulseRing = new THREE.Mesh(getSharedRingGeo(), this.pulseRingMat);
    this.pulseRing.position.set(0, -0.44, 0);
    this.pulseRing.renderOrder = 25;
    this.root.add(this.pulseRing);

    // 2. Soft additive radiant aura halo directly behind the emblem
    this.haloMat = new THREE.SpriteMaterial({
      map: getSharedHaloTexture(),
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.haloSprite = new THREE.Sprite(this.haloMat);
    this.haloSprite.renderOrder = 26;
    this.root.add(this.haloSprite);

    // 3. Main crisp cropped quest icon sprite
    this.material = new THREE.SpriteMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.renderOrder = 28;
    this.root.add(this.sprite);

    // 4. Twin orbiting diamond sparkles
    this.sparkMat = new THREE.SpriteMaterial({
      map: getSharedSparkTexture(),
      color: 0xfef08a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkA = new THREE.Sprite(this.sparkMat);
    this.sparkB = new THREE.Sprite(this.sparkMat);
    this.sparkA.renderOrder = 29;
    this.sparkB.renderOrder = 29;
    this.root.add(this.sparkA, this.sparkB);
  }

  public setStatus(status: NpcQuestBadgeStatus): void {
    if (this.currentStatus === status) return;
    this.currentStatus = status;
    if (status === 'none') {
      this.root.visible = false;
      this.sprite.visible = false;
      return;
    }

    const cfg = ICON_CONFIG[status];
    const tex = getOrLoadIconTexture(status);
    this.material.map = tex;
    this.material.needsUpdate = true;

    this.haloMat.color.setHex(cfg.glowHex);
    this.pulseRingMat.color.setHex(cfg.ringHex);
    this.sparkMat.color.setHex(cfg.sparkHex);

    this.sprite.scale.set(cfg.baseScale, cfg.baseScale, 1);
    this.haloSprite.scale.set(cfg.baseScale * 1.48, cfg.baseScale * 1.48, 1);

    this.root.visible = true;
    this.sprite.visible = true;
  }

  public updateBob(elapsed: number): void {
    if (!this.root.visible || this.currentStatus === 'none') return;
    const cfg = ICON_CONFIG[this.currentStatus];
    const sp = cfg.pulseSpeed;

    // Smooth vertical hover bob
    const bob = Math.sin(elapsed * sp) * cfg.bobAmp;
    this.root.position.y = this.baseY + bob;

    // Breathing scale + playful gentle bounce on available / turn_in
    const urgent = this.currentStatus === 'available' || this.currentStatus === 'turn_in';
    const flashWave = 0.5 + 0.5 * Math.sin(elapsed * sp * 1.45);
    const scaleMult = urgent ? 1 + Math.sin(elapsed * sp * 1.2) * 0.085 : 1 + Math.sin(elapsed * 2.2) * 0.035;
    const s = cfg.baseScale * scaleMult;
    this.sprite.scale.set(s, s, 1);

    // Subtle sway tilt so icon feels alive, never rigid
    this.material.rotation = Math.sin(elapsed * (urgent ? 2.6 : 1.5)) * (urgent ? 0.085 : 0.04);

    // Radiant halo blinking pulse
    const haloScale = s * (1.36 + flashWave * (urgent ? 0.42 : 0.16));
    this.haloSprite.scale.set(haloScale, haloScale, 1);
    this.haloMat.opacity = urgent ? 0.34 + flashWave * 0.46 : 0.22 + flashWave * 0.18;

    // Expanding beacon ring pulse underneath emblem
    const ringCycle = (elapsed * (urgent ? 1.15 : 0.55)) % 1;
    const ringScale = 0.65 + ringCycle * (urgent ? 1.45 : 0.85);
    this.pulseRing.scale.setScalar(ringScale);
    this.pulseRing.rotation.z = elapsed * 0.6;
    this.pulseRingMat.opacity = (1 - ringCycle) * (urgent ? 0.72 : 0.28);

    // Orbiting twin sparkles
    const orbR = s * 0.48;
    const angA = elapsed * (urgent ? 2.3 : 1.2);
    const angB = angA + Math.PI;
    this.sparkA.position.set(
      Math.cos(angA) * orbR,
      Math.sin(angA * 1.6) * s * 0.28,
      0.04,
    );
    this.sparkB.position.set(
      Math.cos(angB) * orbR,
      Math.sin(angB * 1.6) * s * 0.28,
      0.04,
    );
    const spSzA = (urgent ? 0.24 : 0.15) * (0.7 + 0.5 * Math.abs(Math.sin(elapsed * 5.2)));
    const spSzB = (urgent ? 0.21 : 0.13) * (0.7 + 0.5 * Math.abs(Math.cos(elapsed * 4.4)));
    this.sparkA.scale.set(spSzA, spSzA, 1);
    this.sparkB.scale.set(spSzB, spSzB, 1);
    this.sparkMat.opacity = urgent ? 0.6 + flashWave * 0.4 : 0.35 + flashWave * 0.3;
  }

  public dispose(): void {
    this.root.removeFromParent();
    this.material.dispose();
    this.haloMat.dispose();
    this.sparkMat.dispose();
    this.pulseRingMat.dispose();
  }
}
