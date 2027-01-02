import * as THREE from 'three';
import type { ArrowProjectileManager } from './arrows';
import { ArticulatedCharacter, type AttackImpactEvent, type SkillEvent } from './character';
import type { DemonMonster } from './monster';
import { createBannerNameplateTexture } from './nameplateRenderer';
import type { SkillSlot, SkillVFXManager } from './skills';
import type { ProceduralTexturePack } from './textures';
import type { FantasyWorld } from './world';
import type { CharacterClass } from './mapData';
import { DEFAULT_EQUIPPED_GEAR, type EquippedGearMap } from './progression';
import type { ClassSlideVfxSystem } from './slideVfx';
import { soundManager } from './soundManager';
import type {
  CombatCastAction,
  CombatEffectPayload,
  GuildRole,
  NetworkPlayerState,
  RemotePlayerSummary,
} from '../shared/multiplayer';
import type { MageVfxQuality } from './mageVfxShared';
import { ElfLv35ArrowRainVfxPlayer } from './elfLv35ArrowRainVfx';
import { ElfLv40VfxPlayer } from './elfLv40Vfx';
import { StormPhoenixVfxPlayer } from './stormPhoenixVfx';
import { MageLv35AbyssalVfxPlayer } from './mageLv35AbyssalVfx';
import { MageLv40SpearVfxPlayer } from './mageLv40SpearVfx';
import { MageLv50AstralVfxPlayer } from './mageLv50AstralVfx';
import { KnightLv35CrossVfxPlayer } from './knightLv35CrossVfx';
import { KnightLv40ThrownSwordVfxPlayer } from './knightLv40ThrownSwordVfx';
import { KnightLv50LightningDanceVfxPlayer } from './knightLv50LightningDanceVfx';
import { AssassinLv35VfxPlayer } from './assassinLv35Vfx';
import { AssassinLv40VfxPlayer } from './assassinLv40Vfx';
import { AssassinLv50VfxPlayer } from './assassinLv50Vfx';

const HIGH_SKILL_VFX_IDS = new Set<string>([
  'elf_bow_7',
  'elf_bow_8',
  'elf_bow_9',
  'mage_orb_7',
  'mage_orb_8',
  'mage_orb_9',
  'knight_ds_7',
  'knight_ds_8',
  'knight_ds_9',
  'assassin_dagger_7',
  'assassin_dagger_8',
  'assassin_dagger_9',
]);

interface RemoteHighSkillVfxBundle {
  elfLv35?: ElfLv35ArrowRainVfxPlayer;
  elfLv40?: ElfLv40VfxPlayer;
  stormPhoenix?: StormPhoenixVfxPlayer;
  mageLv35?: MageLv35AbyssalVfxPlayer;
  mageLv40?: MageLv40SpearVfxPlayer;
  mageLv50?: MageLv50AstralVfxPlayer;
  knightLv35?: KnightLv35CrossVfxPlayer;
  knightLv40?: KnightLv40ThrownSwordVfxPlayer;
  knightLv50?: KnightLv50LightningDanceVfxPlayer;
  assassinLv35?: AssassinLv35VfxPlayer;
  assassinLv40?: AssassinLv40VfxPlayer;
  assassinLv50?: AssassinLv50VfxPlayer;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export interface RemoteActionPayload {
  playerId: string;
  action: string;
  comboStep?: number;
  skillSlot?: number;
  skillId?: string;
  aimYaw?: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  isSlideCombo?: boolean;
  toSeraphic?: boolean;
}

interface RemotePlayerEntry {
  id: string;
  uid?: string;
  char: ArticulatedCharacter;
  targetPos: THREE.Vector3;
  targetYaw: number;
  aimYaw: number;
  targetCenter: THREE.Vector3;
  hasTargetCenter: boolean;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  maxHp: number;
  name: string;
  level: number;
  isGm: boolean;
  characterClass: CharacterClass;
  mapId: string;
  guildId?: string;
  guildName?: string;
  guildRole?: GuildRole;
  partyId?: string;
  inPvp?: boolean;
  isDead: boolean;
  isSliding: boolean;
  isMining: boolean;
  wasAirborne: boolean;
  slideSparkTimer: number;
  gearSig: string;
  labelGroup: THREE.Group;
  hpFillMesh: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameBanner: ReturnType<typeof createBannerNameplateTexture>;
  nameSpriteMat: THREE.SpriteMaterial;
  lastUpdatedAt: number;
  derivedSpeed: number;
  actionName?: string;
  lastActionAnimAt: number;
  highSkillVfx?: RemoteHighSkillVfxBundle;
}

const _tmpVec = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _s1 = new THREE.Vector3();
const _s2 = new THREE.Vector3();
const _s3 = new THREE.Vector3();
const _s4 = new THREE.Vector3();
const _s5 = new THREE.Vector3();

function createRemoteNameplateBanner(name: string, level: number, isGm = false, guildName?: string) {
  const cleanName = name.trim().slice(0, 48) || 'Knight';
  const cleanGuild = guildName?.trim().slice(0, 24) || '';
  const displayLabel = cleanName.replace(/\s*\bLv\.\d+\s*/gi, ' ').trim() || cleanName;
  return createBannerNameplateTexture({
    text: displayLabel,
    subtitle: isGm ? '[GM]' : undefined,
    ...(cleanGuild ? { guildName: cleanGuild } : {}),
    variant: 'remote_player',
    isMaxLevel: level >= 50,
    isGm,
    accentHex: isGm ? '#ef4444' : level >= 50 ? '#fbbf24' : '#38bdf8',
  });
}

export class RemotePlayerManager {
  private scene: THREE.Scene;
  private textures: ProceduralTexturePack;
  private arrows?: ArrowProjectileManager;
  private skills?: SkillVFXManager;
  private world?: FantasyWorld;
  private slideVfx?: ClassSlideVfxSystem;
  private getMonsters?: () => DemonMonster[];
  private lastCameraPos = new THREE.Vector3();
  private lastCameraRight = new THREE.Vector3(1, 0, 0);
  private quality: MageVfxQuality = 'high';
  private nameplatesVisible = true;
  private entries = new Map<string, RemotePlayerEntry>();

  private hpBgGeo: THREE.PlaneGeometry;
  private hpFillGeo: THREE.PlaneGeometry;
  private hpBgMat: THREE.MeshBasicMaterial;
  private hpFillMat: THREE.MeshBasicMaterial;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTexturePack,
    arrows?: ArrowProjectileManager,
    skills?: SkillVFXManager,
    world?: FantasyWorld,
    getMonsters?: () => DemonMonster[],
    quality: MageVfxQuality = 'high',
  ) {
    this.scene = scene;
    this.textures = textures;
    this.arrows = arrows;
    this.skills = skills;
    this.world = world;
    this.getMonsters = getMonsters;
    this.quality = quality;
    this.hpBgGeo = new THREE.PlaneGeometry(1.06, 0.11);
    this.hpFillGeo = new THREE.PlaneGeometry(0.98, 0.068);
    this.hpBgMat = new THREE.MeshBasicMaterial({ color: 0x090d16, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.hpFillMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  }

  public setQuality(quality: MageVfxQuality): void {
    this.quality = quality;
    for (const entry of this.entries.values()) {
      const b = entry.highSkillVfx;
      if (!b) continue;
      b.elfLv35?.setQuality(quality);
      b.elfLv40?.setQuality(quality);
      b.stormPhoenix?.setQuality(quality);
      b.mageLv35?.setQuality(quality);
      b.mageLv40?.setQuality(quality);
      b.mageLv50?.setQuality(quality);
      b.knightLv35?.setQuality(quality);
      b.knightLv40?.setQuality(quality);
      b.knightLv50?.setQuality(quality);
      b.assassinLv35?.setQuality(quality);
      b.assassinLv40?.setQuality(quality);
      b.assassinLv50?.setQuality(quality);
    }
  }

  public setNameplatesVisible(visible: boolean): void {
    this.nameplatesVisible = visible;
    for (const entry of this.entries.values()) {
      entry.labelGroup.visible = visible;
    }
  }

  private disposeHighSkillVfx(entry: RemotePlayerEntry): void {
    const b = entry.highSkillVfx;
    if (!b) return;
    b.elfLv35?.dispose();
    b.elfLv40?.dispose();
    b.stormPhoenix?.dispose();
    b.mageLv35?.dispose();
    b.mageLv40?.dispose();
    b.mageLv50?.dispose();
    b.knightLv35?.dispose();
    b.knightLv40?.dispose();
    b.knightLv50?.dispose();
    b.assassinLv35?.dispose();
    b.assassinLv40?.dispose();
    b.assassinLv50?.dispose();
    entry.highSkillVfx = undefined;
    entry.char.group.visible = true;
    entry.char.setRightSwordHiddenForSkill(false);
  }

  private cancelHighSkillVfx(entry: RemotePlayerEntry): void {
    const b = entry.highSkillVfx;
    if (!b) return;
    b.knightLv35?.cancelAll();
    b.knightLv40?.cancelAll();
    b.knightLv50?.cancelAll();
    b.assassinLv35?.cancelAll();
    b.assassinLv40?.cancelAll();
    b.assassinLv50?.cancelAll();
    if (b.elfLv35) {
      b.elfLv35.dispose();
      b.elfLv35 = undefined;
    }
    if (b.elfLv40) {
      b.elfLv40.dispose();
      b.elfLv40 = undefined;
    }
    if (b.stormPhoenix) {
      b.stormPhoenix.dispose();
      b.stormPhoenix = undefined;
    }
    if (b.mageLv35) {
      b.mageLv35.dispose();
      b.mageLv35 = undefined;
    }
    if (b.mageLv40) {
      b.mageLv40.dispose();
      b.mageLv40 = undefined;
    }
    if (b.mageLv50) {
      b.mageLv50.dispose();
      b.mageLv50 = undefined;
    }
    entry.char.group.visible = true;
    entry.char.setRightSwordHiddenForSkill(false);
  }

  private playRemoteHighSkillVfx(entry: RemotePlayerEntry, skillId: string, aimYaw: number): void {
    if (!entry.highSkillVfx) entry.highSkillVfx = {};
    const b = entry.highSkillVfx;
    const pos = entry.char.group.position;
    const baseGy = this.world ? this.world.surfaceHeightAt(pos.x, pos.z, pos.y + 1.5) : pos.y;
    const getGroundY = (x: number, z: number, refY?: number) =>
      this.world ? this.world.surfaceHeightAt(x, z, refY ?? pos.y + 1.5) : baseGy;
    const getLeftHandWorldPos = (out: THREE.Vector3) => entry.char.getLeftHandWorldPos(out);
    const getRightHandWorldPos = (out: THREE.Vector3) => entry.char.getRightHandWorldPos(out);

    const defaultForward = skillId.startsWith('elf_') || skillId === 'mage_orb_8' || skillId === 'mage_orb_9' ? 8.5 : 4.5;
    const targetArea = this.resolveSkillTargetCenter(entry, defaultForward, _s4).clone();
    targetArea.y = getGroundY(targetArea.x, targetArea.z, targetArea.y + 1.5);
    const trackedTarget = entry.hasTargetCenter ? { position: targetArea.clone() } : null;
    const targets = trackedTarget ? [trackedTarget] : [];

    if (skillId === 'elf_bow_7') {
      if (!b.elfLv35) b.elfLv35 = new ElfLv35ArrowRainVfxPlayer(this.scene, this.quality);
      b.elfLv35.setQuality(this.quality);
      b.elfLv35.playArrowRainSkill({
        origin: pos.clone(),
        targetArea,
        aimYaw,
        groundY: baseGy,
        targets,
        getWeaponWorldPos: getLeftHandWorldPos,
      });
    } else if (skillId === 'elf_bow_8') {
      if (!b.elfLv40) b.elfLv40 = new ElfLv40VfxPlayer(this.scene, this.quality);
      b.elfLv40.setQuality(this.quality);
      b.elfLv40.playElfLv40Skill({
        caster: pos.clone(),
        aimYaw,
        groundY: baseGy,
        impactTarget: targetArea,
        targets,
        getWeaponWorldPos: getLeftHandWorldPos,
      });
    } else if (skillId === 'elf_bow_9') {
      if (!b.stormPhoenix) b.stormPhoenix = new StormPhoenixVfxPlayer(this.scene, this.quality);
      b.stormPhoenix.setQuality(this.quality);
      b.stormPhoenix.playStormPhoenixVFX({
        origin: pos.clone(),
        aimYaw,
        groundY: baseGy,
        impactTarget: targetArea,
        targets,
      });
    } else if (skillId === 'mage_orb_7') {
      if (!b.mageLv35) b.mageLv35 = new MageLv35AbyssalVfxPlayer(this.scene, this.quality);
      b.mageLv35.setQuality(this.quality);
      b.mageLv35.playMageLv35Skill({
        caster: pos,
        aimYaw,
        groundY: baseGy,
        getGroundY,
        getOrbWorldPos: getRightHandWorldPos,
      });
    } else if (skillId === 'mage_orb_8') {
      if (!b.mageLv40) b.mageLv40 = new MageLv40SpearVfxPlayer(this.scene, this.quality);
      b.mageLv40.setQuality(this.quality);
      b.mageLv40.playMageLv40Skill({
        caster: pos,
        aimYaw,
        groundY: baseGy,
        targetArea,
        trackedTarget,
        getGroundY,
        getOrbWorldPos: getRightHandWorldPos,
      });
    } else if (skillId === 'mage_orb_9') {
      if (!b.mageLv50) b.mageLv50 = new MageLv50AstralVfxPlayer(this.scene, this.quality);
      b.mageLv50.setQuality(this.quality);
      b.mageLv50.playMageLv50Skill({
        caster: pos.clone(),
        aimYaw,
        groundY: baseGy,
        targetArea,
        trackedTarget,
        getGroundY,
        onMotion: (mState) => {
          entry.char.group.visible = !mState.isInvisibleWarp;
        },
        onComplete: () => {
          entry.char.group.visible = true;
        },
      });
    } else if (skillId === 'knight_ds_7') {
      b.knightLv35?.cancelAll();
      b.knightLv40?.cancelAll();
      b.knightLv50?.cancelAll();
      if (!b.knightLv35) b.knightLv35 = new KnightLv35CrossVfxPlayer(this.scene, this.quality);
      b.knightLv35.setQuality(this.quality);
      b.knightLv35.playKnightSkill35({
        caster: pos,
        targets,
        trackedTarget,
        aimYaw,
        groundY: baseGy,
        getGroundY,
        getLeftHandWorldPos,
        getRightHandWorldPos,
      });
    } else if (skillId === 'knight_ds_8') {
      b.knightLv35?.cancelAll();
      b.knightLv40?.cancelAll();
      b.knightLv50?.cancelAll();
      if (!b.knightLv40) b.knightLv40 = new KnightLv40ThrownSwordVfxPlayer(this.scene, this.quality);
      b.knightLv40.setQuality(this.quality);
      b.knightLv40.playKnightSkill40({
        caster: pos,
        target: trackedTarget,
        targetArea,
        trackedTarget,
        aimYaw,
        groundY: baseGy,
        getGroundY,
        getLeftHandWorldPos,
        getRightHandWorldPos,
        onRightSwordHidden: (hidden) => {
          entry.char.setRightSwordHiddenForSkill(hidden);
        },
        onComplete: () => {
          entry.char.setRightSwordHiddenForSkill(false);
        },
      });
    } else if (skillId === 'knight_ds_9') {
      b.knightLv35?.cancelAll();
      b.knightLv40?.cancelAll();
      b.knightLv50?.cancelAll();
      if (!b.knightLv50) b.knightLv50 = new KnightLv50LightningDanceVfxPlayer(this.scene, this.quality);
      b.knightLv50.setQuality(this.quality);
      b.knightLv50.playKnightSkill50({
        caster: pos.clone(),
        targets,
        trackedTarget,
        aimYaw,
        groundY: baseGy,
        getGroundY,
        getLeftHandWorldPos,
        getRightHandWorldPos,
      });
    } else if (skillId === 'assassin_dagger_7') {
      b.assassinLv35?.cancelAll();
      b.assassinLv40?.cancelAll();
      b.assassinLv50?.cancelAll();
      if (!b.assassinLv35) b.assassinLv35 = new AssassinLv35VfxPlayer(this.scene, this.quality);
      b.assassinLv35.setQuality(this.quality);
      b.assassinLv35.playAssassinSkill35({
        caster: pos,
        targets,
        trackedTarget,
        aimYaw,
        groundY: baseGy,
        getGroundY,
        getLeftHandWorldPos,
        getRightHandWorldPos,
      });
    } else if (skillId === 'assassin_dagger_8') {
      b.assassinLv35?.cancelAll();
      b.assassinLv40?.cancelAll();
      b.assassinLv50?.cancelAll();
      if (!b.assassinLv40) b.assassinLv40 = new AssassinLv40VfxPlayer(this.scene, this.quality);
      b.assassinLv40.setQuality(this.quality);
      b.assassinLv40.playAssassinSkill40({
        caster: pos,
        target: trackedTarget,
        targets,
        aimYaw,
        groundY: baseGy,
        getGroundY,
      });
    } else if (skillId === 'assassin_dagger_9') {
      b.assassinLv35?.cancelAll();
      b.assassinLv40?.cancelAll();
      b.assassinLv50?.cancelAll();
      if (!b.assassinLv50) b.assassinLv50 = new AssassinLv50VfxPlayer(this.scene, this.quality);
      b.assassinLv50.setQuality(this.quality);
      b.assassinLv50.playAssassinSkill50({
        caster: pos,
        targets,
        trackedTarget,
        aimYaw,
        groundY: baseGy,
        getGroundY,
      });
    }
  }

  private pickHitsScratch: THREE.Intersection[] = [];
  private tapHeadScratch = new THREE.Vector3();
  private tapProjScratch = new THREE.Vector3();

  public setVisualSystems(
    arrows: ArrowProjectileManager,
    skills: SkillVFXManager,
    world: FantasyWorld,
    getMonsters: () => DemonMonster[],
    slideVfx?: ClassSlideVfxSystem,
  ): void {
    this.arrows = arrows;
    this.skills = skills;
    this.world = world;
    this.getMonsters = getMonsters;
    this.slideVfx = slideVfx;
  }

  private buildGearSig(p: NetworkPlayerState): string {
    const g: EquippedGearMap = p.equippedGear ?? DEFAULT_EQUIPPED_GEAR;
    const p15 = p.armorPlus15Pieces;
    const p15Sig = p15 ? `${p15.chest ? 1 : 0}${p15.arms ? 1 : 0}${p15.legs ? 1 : 0}` : '000';
    return `${p.characterClass ?? 'knight'}:${p.armorEquipped ? 1 : 0}:${p.weaponMode ?? 'sword'}:${p.isTransformed ? 1 : 0}:${p.weaponUpgradeTier ?? 0}:${p.armorButterflyTier ?? 0}:${p.armorUpgradeLevel ?? p.armorButterflyTier ?? 0}:${p15Sig}:${g.helm}_${g.armor}_${g.arms}_${g.boots}_${g.ring}_${g.neck}_${g.sword}_${g.bow}_${g.orb}_${g.dagger}`;
  }

  public getPlayerPosition(playerId: string, out: THREE.Vector3): boolean {
    const entry = this.findEntry(playerId);
    if (!entry) return false;
    out.copy(entry.char.group.position);
    return true;
  }

  public showChatBubble(playerId: string, text: string, durationSec = 5, isGm = false): void {
    const entry = this.findEntry(playerId);
    if (!entry) return;
    const guildLift = entry.guildName?.trim() ? 0.1 : 0;
    const gmLift = entry.isGm ? 0.24 : 0;
    entry.char.showChatBubble(text, durationSec, isGm, 0.16 + guildLift + gmLift);
  }

  private findEntry(uidOrId: string): RemotePlayerEntry | undefined {
    if (!uidOrId) return undefined;
    const direct = this.entries.get(uidOrId);
    if (direct) return direct;
    for (const entry of this.entries.values()) {
      if (entry.uid && entry.uid === uidOrId) {
        return entry;
      }
    }
    return undefined;
  }

  private entryToSummary(e: RemotePlayerEntry): RemotePlayerSummary {
    return {
      id: e.id,
      ...(e.uid ? { uid: e.uid } : {}),
      name: e.name,
      level: e.level,
      characterClass: e.characterClass,
      mapId: e.mapId,
      hp: Math.max(0, Math.round(e.hp)),
      maxHp: Math.max(1, Math.round(e.maxHp)),
      ...(e.isGm ? { isGm: true } : {}),
      ...(e.guildId ? { guildId: e.guildId, guildName: e.guildName, guildRole: e.guildRole } : {}),
      ...(e.partyId ? { partyId: e.partyId } : {}),
      ...(e.inPvp ? { inPvp: true } : {}),
    };
  }

  public getPlayerSummary(playerId: string): RemotePlayerSummary | null {
    const entry = this.entries.get(playerId);
    return entry ? this.entryToSummary(entry) : null;
  }

  public getAllSummaries(): RemotePlayerSummary[] {
    const list: RemotePlayerSummary[] = [];
    for (const e of this.entries.values()) {
      list.push(this.entryToSummary(e));
    }
    return list;
  }

  public getPlayerHitTargetInfo(playerId: string): {
    id: string;
    position: THREE.Vector3;
    hp: number;
    maxHp: number;
    level: number;
    bodyRadius: number;
    hpBarHeight: number;
  } | null {
    const entry = this.entries.get(playerId);
    if (!entry) return null;
    return {
      id: entry.id,
      position: entry.char.group.position,
      hp: entry.hp,
      maxHp: entry.maxHp,
      level: entry.level,
      bodyRadius: 0.65,
      hpBarHeight: 2.0,
    };
  }

  public setPlayerHpLocal(playerId: string, hp: number, maxHp?: number): void {
    const entry = this.entries.get(playerId);
    if (!entry) return;
    if (typeof maxHp === 'number' && maxHp > 0) {
      entry.maxHp = maxHp;
    }
    entry.hp = Math.max(0, Math.min(entry.maxHp, hp));
  }

  public setPlayerSocialMeta(
    playerId: string,
    meta: { guildId?: string; guildName?: string; guildRole?: GuildRole; partyId?: string; inPvp?: boolean },
  ): void {
    const entry = this.entries.get(playerId);
    if (!entry) return;
    if ('guildId' in meta) entry.guildId = meta.guildId;
    if ('guildName' in meta) entry.guildName = meta.guildName;
    if ('guildRole' in meta) entry.guildRole = meta.guildRole;
    if ('partyId' in meta) entry.partyId = meta.partyId;
    if ('inPvp' in meta) entry.inPvp = meta.inPvp;
  }

  public pickPlayerRay(
    raycaster: THREE.Raycaster,
    tapPxX: number,
    tapPxY: number,
    camera: THREE.Camera,
    rectWidth: number,
    rectHeight: number,
  ): RemotePlayerSummary | null {
    let bestScreenEntry: RemotePlayerEntry | null = null;
    let bestScreenScore = Infinity;

    for (const entry of this.entries.values()) {
      const pos = entry.char.group.position;
      this.tapHeadScratch.set(pos.x, pos.y + (entry.char.transformed ? 2.05 : 1.85), pos.z);
      this.tapProjScratch.copy(this.tapHeadScratch).project(camera);
      if (this.tapProjScratch.z <= -1 || this.tapProjScratch.z >= 1) continue;
      const hx = (this.tapProjScratch.x * 0.5 + 0.5) * rectWidth;
      const hy = (-this.tapProjScratch.y * 0.5 + 0.5) * rectHeight;
      const camDist = camera.position.distanceTo(this.tapHeadScratch);
      if (camDist > 42) continue;
      const radiusPx = THREE.MathUtils.clamp(68 * (7.5 / Math.max(2.4, camDist)), 28, 64);
      const distPx = Math.hypot(tapPxX - hx, tapPxY - hy);
      if (distPx <= radiusPx) {
        const score = distPx + camDist * 0.5;
        if (score < bestScreenScore) {
          bestScreenScore = score;
          bestScreenEntry = entry;
        }
      }
    }

    if (bestScreenEntry) {
      return this.entryToSummary(bestScreenEntry);
    }

    let closestDist = Infinity;
    let bestRayEntry: RemotePlayerEntry | null = null;
    for (const entry of this.entries.values()) {
      const camDist = camera.position.distanceTo(entry.char.group.position);
      if (camDist > 44) continue;
      this.pickHitsScratch.length = 0;
      raycaster.intersectObject(entry.char.group, true, this.pickHitsScratch);
      if (this.pickHitsScratch.length > 0 && this.pickHitsScratch[0].distance < closestDist) {
        closestDist = this.pickHitsScratch[0].distance;
        bestRayEntry = entry;
      }
    }
    return bestRayEntry ? this.entryToSummary(bestRayEntry) : null;
  }

  public syncSnapshot(
    players: NetworkPlayerState[],
    selfId: string | null,
    selfUid: string | null = null,
  ): void {
    const activeIds = new Set<string>();
    const seenUids = new Set<string>();
    const now = performance.now();

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p || !p.id) continue;
      if (selfId && p.id === selfId) continue;
      const safeUid = typeof p.accountUid === 'string' && p.accountUid.trim() ? p.accountUid.trim() : undefined;
      if (selfUid && (p.id === selfUid || safeUid === selfUid)) continue;
      // Canonical deduplication: never allow two clones with the same accountUid
      if (safeUid) {
        if (seenUids.has(safeUid)) continue;
        seenUids.add(safeUid);
      }

      const safeX = Number.isFinite(p.x) ? p.x : 0;
      const safeY = Number.isFinite(p.y) ? p.y : 0;
      const safeZ = Number.isFinite(p.z) ? p.z : 0;
      const safeYaw = Number.isFinite(p.yaw) ? p.yaw : 0;
      const safeVx = Number.isFinite(p.vx) ? p.vx : 0;
      const safeVy = Number.isFinite(p.vy) ? (p.vy as number) : 0;
      const safeVz = Number.isFinite(p.vz) ? p.vz : 0;
      const safeMaxHp = Number.isFinite(p.maxHp) && p.maxHp > 0 ? Math.max(1, p.maxHp) : 100;
      const safeHp = Number.isFinite(p.hp) ? Math.max(0, Math.min(safeMaxHp, p.hp)) : safeMaxHp;
      const safeLevel = Number.isFinite(p.level) && p.level >= 1 ? Math.round(p.level) : 1;
      const safeName = typeof p.name === 'string' && p.name.trim() ? p.name : 'Knight';
      const safeGear: EquippedGearMap = p.equippedGear ?? DEFAULT_EQUIPPED_GEAR;
      const safeWeaponMode =
        p.weaponMode === 'bow' || p.weaponMode === 'orb' || p.weaponMode === 'dagger'
          ? p.weaponMode
          : 'sword';
      const safeArmorEquipped = typeof p.armorEquipped === 'boolean' ? p.armorEquipped : true;
      const safeTransformed = Boolean(p.isTransformed);
      const safeDead = Boolean(p.isDead);
      const safeSliding = Boolean(p.isSliding);
      const safeMapId = typeof p.mapId === 'string' ? p.mapId : '';
      const canonicalId = safeUid || p.id;
      activeIds.add(canonicalId);

      // Re-key if an entry previously existed under a socket ID for the same accountUid
      let entry = this.entries.get(canonicalId);
      if (!entry && (p.id !== canonicalId || safeUid)) {
        const alt = this.findEntry(p.id) ?? (safeUid ? this.findEntry(safeUid) : undefined);
        if (alt && alt.id !== canonicalId) {
          this.entries.delete(alt.id);
          alt.id = canonicalId;
          this.entries.set(canonicalId, alt);
          entry = alt;
        }
      }
      // Enforce strictly 1 mesh per uid: remove any stray duplicate entry matching the same uid/id
      if (entry && safeUid) {
        for (const [otherKey, otherEntry] of Array.from(this.entries.entries())) {
          if (otherKey === canonicalId) continue;
          if (otherEntry.uid === safeUid || otherEntry.id === p.id) {
            this.removePlayer(otherKey);
          }
        }
      }

      if (!entry) {
        const char = new ArticulatedCharacter(this.textures);
        char.group.position.set(safeX, safeY, safeZ);
        char.group.rotation.y = safeYaw;
        const cls: CharacterClass =
          p.characterClass === 'mage'
            ? 'mage'
            : p.characterClass === 'elf'
              ? 'elf'
              : p.characterClass === 'assassin'
                ? 'assassin'
                : 'knight';
        char.setCharacterClass(cls);
        char.applyEquippedGear(safeGear, safeArmorEquipped);
        char.setWeaponMode(safeWeaponMode);
        char.syncTransformState(safeTransformed);
        char.setUpgradeVisualTiers(
          p.weaponUpgradeTier ?? 0,
          p.armorButterflyTier ?? 0,
          p.armorUpgradeLevel ?? p.armorButterflyTier ?? 0,
          p.armorPlus15Pieces,
        );
        if (safeDead) {
          char.triggerDeath();
        }
        this.scene.add(char.group);

        const labelGroup = new THREE.Group();
        labelGroup.position.set(0, safeTransformed ? 2.45 : 2.24, 0);
        labelGroup.visible = this.nameplatesVisible;
        char.group.add(labelGroup);

        const hpBg = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
        hpBg.renderOrder = 22;
        const hpFillMesh = new THREE.Mesh(this.hpFillGeo, this.hpFillMat);
        hpFillMesh.position.z = 0.004;
        hpFillMesh.renderOrder = 23;
        labelGroup.add(hpBg, hpFillMesh);

        const isGm = Boolean(p.isGm);
        const nameBanner = createRemoteNameplateBanner(safeName, safeLevel, isGm, p.guildName);
        const nameSpriteMat = new THREE.SpriteMaterial({
          map: nameBanner.texture,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
        });
        const nameSprite = new THREE.Sprite(nameSpriteMat);
        nameSprite.renderOrder = 24;
        if (isGm) {
          const baseH = safeLevel >= 50 ? 0.80 : 0.68;
          const basePxH = safeLevel >= 50 ? 132 : 118;
          const nameH = nameBanner.worldHeight * 128 * (baseH / basePxH);
          const nameRatio = nameBanner.worldWidth / Math.max(0.01, nameBanner.worldHeight);
          nameSprite.position.set(0, (safeLevel >= 50 ? 0.44 : 0.38) + (p.guildName?.trim() ? 0.12 : 0), 0);
          nameSprite.scale.set(nameH * nameRatio, nameH, 1);
        } else {
          const scaleFactor = 0.90;
          nameSprite.position.set(0, 0.28 + (p.guildName?.trim() ? 0.12 : 0), 0);
          nameSprite.scale.set(nameBanner.worldWidth * scaleFactor, nameBanner.worldHeight * scaleFactor, 1);
        }
        labelGroup.add(nameSprite);

        entry = {
          id: canonicalId,
          ...(safeUid ? { uid: safeUid } : {}),
          char,
          targetPos: new THREE.Vector3(safeX, safeY, safeZ),
          targetYaw: safeYaw,
          aimYaw: safeYaw,
          targetCenter: new THREE.Vector3(safeX, safeY, safeZ),
          hasTargetCenter: false,
          vx: safeVx,
          vy: safeVy,
          vz: safeVz,
          hp: safeHp,
          maxHp: safeMaxHp,
          name: safeName,
          level: safeLevel,
          isGm,
          characterClass: cls,
          mapId: safeMapId,
          guildId: p.guildId,
          guildName: p.guildName,
          guildRole: p.guildRole,
          partyId: p.partyId,
          inPvp: p.inPvp,
          isDead: safeDead,
          isSliding: safeSliding,
          isMining: Boolean(p.isMining && !safeDead),
          wasAirborne: false,
          slideSparkTimer: 0,
          gearSig: this.buildGearSig(p),
          labelGroup,
          hpFillMesh,
          nameSprite,
          nameBanner,
          nameSpriteMat,
          lastUpdatedAt: now,
          derivedSpeed: 0,
          actionName: p.actionName,
          lastActionAnimAt: 0,
        };
        char.setMiningActive(entry.isMining);
        this.entries.set(canonicalId, entry);
      } else {
        if (safeUid) entry.uid = safeUid;
        entry.targetPos.set(safeX, safeY, safeZ);
        entry.targetYaw = safeYaw;
        entry.vx = safeVx;
        entry.vy = safeVy;
        entry.vz = safeVz;
        entry.hp = safeHp;
        entry.maxHp = safeMaxHp;
        entry.mapId = safeMapId;
        entry.characterClass =
          p.characterClass === 'mage'
            ? 'mage'
            : p.characterClass === 'elf'
              ? 'elf'
              : p.characterClass === 'assassin'
                ? 'assassin'
                : 'knight';
        const prevGuildName = entry.guildName;
        entry.guildId = p.guildId;
        entry.guildName = p.guildName;
        entry.guildRole = p.guildRole;
        entry.partyId = p.partyId;
        entry.inPvp = p.inPvp;
        entry.lastUpdatedAt = now;

        const nextSig = this.buildGearSig(p);
        if (nextSig !== entry.gearSig) {
          entry.gearSig = nextSig;
          const nextClass = entry.characterClass;
          if (entry.char.characterClass !== nextClass) {
            entry.char.setCharacterClass(nextClass);
          }
          entry.char.applyEquippedGear(safeGear, safeArmorEquipped);
          if (entry.char.weaponMode !== safeWeaponMode) {
            entry.char.setWeaponMode(safeWeaponMode);
          }
          if (entry.char.transformed !== safeTransformed && !entry.char.isTransforming()) {
            entry.char.syncTransformState(safeTransformed);
          }
          entry.char.setUpgradeVisualTiers(
            p.weaponUpgradeTier ?? 0,
            p.armorButterflyTier ?? 0,
            p.armorUpgradeLevel ?? p.armorButterflyTier ?? 0,
            p.armorPlus15Pieces,
          );
        }

        const nextIsGm = Boolean(p.isGm);
        if (
          safeName !== entry.name ||
          safeLevel !== entry.level ||
          nextIsGm !== entry.isGm ||
          (p.guildName?.trim() ?? '') !== (prevGuildName?.trim() ?? '')
        ) {
          entry.name = safeName;
          entry.level = safeLevel;
          entry.isGm = nextIsGm;
          const nextBanner = createRemoteNameplateBanner(safeName, safeLevel, nextIsGm, p.guildName);
          entry.nameSpriteMat.map = nextBanner.texture;
          entry.nameSpriteMat.needsUpdate = true;
          if (nextIsGm) {
            const baseH = safeLevel >= 50 ? 0.80 : 0.68;
            const basePxH = safeLevel >= 50 ? 132 : 118;
            const nextH = nextBanner.worldHeight * 128 * (baseH / basePxH);
            const nextRatio = nextBanner.worldWidth / Math.max(0.01, nextBanner.worldHeight);
            entry.nameSprite.position.y = (safeLevel >= 50 ? 0.44 : 0.38) + (p.guildName?.trim() ? 0.12 : 0);
            entry.nameSprite.scale.set(nextH * nextRatio, nextH, 1);
          } else {
            const scaleFactor = 0.90;
            entry.nameSprite.position.y = 0.28 + (p.guildName?.trim() ? 0.12 : 0);
            entry.nameSprite.scale.set(
              nextBanner.worldWidth * scaleFactor,
              nextBanner.worldHeight * scaleFactor,
              1,
            );
          }
          entry.nameBanner.dispose();
          entry.nameBanner = nextBanner;
        }

        if (safeDead && !entry.isDead) {
          entry.isDead = true;
          this.cancelHighSkillVfx(entry);
          entry.char.triggerDeath();
        } else if (!safeDead && entry.isDead) {
          entry.isDead = false;
          entry.char.revive();
        }

        if (safeSliding && !entry.isSliding) {
          entry.char.forceTriggerSlide();
        }
        entry.isSliding = safeSliding;

        const prevAction = entry.actionName;
        entry.actionName = p.actionName;
        // Fallback animation trigger from player:move animState if combat:cast didn't fire in last 350ms
        if (
          p.actionName &&
          p.actionName !== prevAction &&
          !safeDead &&
          now - entry.lastActionAnimAt > 350
        ) {
          if (p.actionName === 'attack') {
            entry.lastActionAnimAt = now;
            entry.char.forceTriggerAttack(false, false);
          } else if (p.actionName === 'jump') {
            entry.lastActionAnimAt = now;
            entry.vy = Math.max(entry.vy, 9.0);
            entry.wasAirborne = true;
            entry.char.setAirborneState(false, entry.vy, false);
          }
        }

        const nextMining = Boolean(p.isMining && !safeDead);
        entry.isMining = nextMining;
        entry.char.setMiningActive(nextMining);
      }
    }

    for (const id of Array.from(this.entries.keys())) {
      if (!activeIds.has(id)) {
        this.removePlayer(id);
      }
    }
  }

  public removePlayer(playerId: string): void {
    const entry = this.findEntry(playerId);
    if (!entry) return;
    const key = entry.id;
    this.disposeHighSkillVfx(entry);
    this.scene.remove(entry.char.group);
    entry.char.dispose();
    entry.nameBanner.dispose();
    entry.nameSpriteMat.dispose();
    this.entries.delete(key);
    if (playerId !== key) {
      this.entries.delete(playerId);
    }
  }

  public playAction(ev: RemoteActionPayload): void {
    const entry = this.findEntry(ev.playerId);
    if (!entry) return;
    entry.lastActionAnimAt = performance.now();
    entry.lastUpdatedAt = entry.lastActionAnimAt;

    if (typeof ev.aimYaw === 'number' && Number.isFinite(ev.aimYaw)) {
      entry.aimYaw = ev.aimYaw;
    } else {
      entry.aimYaw = entry.targetYaw;
    }

    if (
      typeof ev.targetX === 'number' &&
      Number.isFinite(ev.targetX) &&
      typeof ev.targetZ === 'number' &&
      Number.isFinite(ev.targetZ)
    ) {
      entry.targetCenter.set(
        ev.targetX,
        typeof ev.targetY === 'number' && Number.isFinite(ev.targetY)
          ? ev.targetY
          : entry.char.group.position.y,
        ev.targetZ,
      );
      entry.hasTargetCenter = true;
    } else {
      entry.hasTargetCenter = false;
    }

    const pos = entry.char.group.position;
    if (ev.action === 'attack') {
      entry.char.forceTriggerAttack(
        Boolean(ev.isSlideCombo && (entry.char.weaponMode === 'orb' || entry.hasTargetCenter)),
        Boolean(ev.isSlideCombo),
      );
    } else if (ev.action === 'slide') {
      entry.char.forceTriggerSlide();
      const backDir = _s1.set(-Math.sin(entry.targetYaw), 0.28, -Math.cos(entry.targetYaw)).normalize();
      if (entry.char.characterClass === 'mage') {
        entry.slideSparkTimer = 999;
        this.slideVfx?.spawnBurst('mage', pos, entry.targetYaw);
        _s2.set(pos.x, pos.y + 0.98, pos.z);
        this.world?.spawnPunchSparks(_s2, backDir, 10, 0xd8b4fe);
        const dxS = pos.x - this.lastCameraPos.x;
        const dzS = pos.z - this.lastCameraPos.z;
        const distS = Math.hypot(dxS, dzS);
        if (distS < 32) {
          const atten = distS <= 6 ? 1 : Math.max(0.05, 1 - (distS - 6) / 26);
          const pan =
            distS > 0.25
              ? Math.max(
                  -0.9,
                  Math.min(0.9, (dxS * this.lastCameraRight.x + dzS * this.lastCameraRight.z) / Math.max(6, distS)),
                )
              : 0;
          soundManager.playMageBlinkVanishSfx(pan, atten * 0.72);
        }
      } else {
        entry.slideSparkTimer = 0.05;
        _s2.set(pos.x, pos.y + 0.14, pos.z);
        this.world?.spawnPunchSparks(_s2, backDir, 14, 0xd9f99d);
      }
    } else if (ev.action === 'jump') {
      entry.char.clearJumpCrouch();
      entry.vy = Math.max(entry.vy, 9.5);
      entry.wasAirborne = true;
      entry.char.setAirborneState(false, entry.vy, false);
      const dustDir = _s1.set(-Math.sin(entry.targetYaw), 0.35, -Math.cos(entry.targetYaw)).normalize();
      _s2.set(pos.x, pos.y + 0.1, pos.z);
      this.world?.spawnPunchSparks(_s2, dustDir, 10, 0xc7f9cc);
    } else if (ev.action === 'plunge') {
      entry.char.triggerPlungeSlash();
    } else if (ev.action === 'air_volley') {
      entry.char.triggerBowAirVolley();
    } else if (ev.action === 'transform') {
      if (entry.char.forceTriggerTransform(ev.toSeraphic)) {
        _s2.set(pos.x, pos.y + 0.9, pos.z);
        const burstHex =
          entry.char.characterClass === 'assassin'
            ? (ev.toSeraphic ? 0xdc2626 : 0x991b1b)
            : entry.char.characterClass === 'mage'
              ? (ev.toSeraphic ? 0xc084fc : 0xa855f7)
              : (ev.toSeraphic ? 0xbae6fd : 0xfde68a);
        this.world?.spawnPunchSparks(
          _s2,
          _up,
          ev.toSeraphic ? 22 : 12,
          burstHex,
        );
      }
    } else if (ev.action === 'skill' && typeof ev.skillId === 'string' && ev.skillId) {
      entry.char.group.rotation.y = entry.aimYaw;
      entry.targetYaw = entry.aimYaw;
      entry.char.triggerSkillById(ev.skillId, { bypassCooldown: true, forceStart: true });
      if (HIGH_SKILL_VFX_IDS.has(ev.skillId)) {
        this.playRemoteHighSkillVfx(entry, ev.skillId, entry.aimYaw);
      }
    } else if (
      ev.action === 'skill' &&
      typeof ev.skillSlot === 'number' &&
      ev.skillSlot >= 1 &&
      ev.skillSlot <= 4
    ) {
      entry.char.group.rotation.y = entry.aimYaw;
      entry.targetYaw = entry.aimYaw;
      entry.char.forceTriggerSkill(ev.skillSlot as SkillSlot);
    }
  }

  public playCombatEffect(ev: CombatEffectPayload): void {
    const entry =
      (ev.casterUid ? this.findEntry(ev.casterUid) : undefined) ?? this.findEntry(ev.casterId);
    if (!entry) return;

    const derivedAction: CombatCastAction = ev.action
      ? ev.action
      : ev.skillId.startsWith('basic_attack')
        ? 'attack'
        : ev.skillId === 'slide'
          ? 'slide'
          : ev.skillId === 'jump'
            ? 'jump'
            : ev.skillId === 'plunge'
              ? 'plunge'
              : ev.skillId === 'air_volley'
                ? 'air_volley'
                : ev.skillId.startsWith('transform')
                  ? 'transform'
                  : 'skill';

    // Live VPS strips targetPos/yaw from combat:cast; recover facing from dir, targetId monster, or current entry yaw
    let resolvedYaw =
      typeof ev.yaw === 'number' && Number.isFinite(ev.yaw) && Math.abs(ev.yaw) > 1e-4
        ? ev.yaw
        : ev.dir && (Math.abs(ev.dir.x) > 1e-4 || Math.abs(ev.dir.z) > 1e-4)
          ? Math.atan2(ev.dir.x, ev.dir.z)
          : entry.targetYaw;
    let targetX = ev.targetPos && (Math.abs(ev.targetPos.x) > 1e-4 || Math.abs(ev.targetPos.z) > 1e-4)
      ? ev.targetPos.x
      : undefined;
    let targetY = ev.targetPos && (Math.abs(ev.targetPos.x) > 1e-4 || Math.abs(ev.targetPos.z) > 1e-4)
      ? ev.targetPos.y
      : undefined;
    let targetZ = ev.targetPos && (Math.abs(ev.targetPos.x) > 1e-4 || Math.abs(ev.targetPos.z) > 1e-4)
      ? ev.targetPos.z
      : undefined;
    if (ev.targetId && this.getMonsters) {
      const targetMob = this.getMonsters().find((m) => m.networkId === ev.targetId && m.state !== 'dead');
      if (targetMob) {
        targetX = targetMob.position.x;
        targetY = targetMob.position.y;
        targetZ = targetMob.position.z;
        const pos = entry.char.group.position;
        const dx = targetMob.position.x - pos.x;
        const dz = targetMob.position.z - pos.z;
        if (dx * dx + dz * dz > 0.01) {
          resolvedYaw = Math.atan2(dx, dz);
        }
      }
    }

    this.playAction({
      playerId: entry.id,
      action: derivedAction,
      comboStep: ev.comboStep,
      skillSlot: ev.skillSlot,
      skillId: derivedAction === 'skill' ? ev.skillId : undefined,
      aimYaw: resolvedYaw,
      targetX,
      targetY,
      targetZ,
      isSlideCombo: ev.isSlideCombo,
      toSeraphic: ev.toSeraphic,
    });

    const pos = entry.char.group.position;
    const dxS = pos.x - this.lastCameraPos.x;
    const dzS = pos.z - this.lastCameraPos.z;
    const distS = Math.hypot(dxS, dzS);
    if (distS < 32) {
      const atten = distS <= 6 ? 1 : Math.max(0.06, 1 - (distS - 6) / 26);
      const pan =
        distS > 0.25
          ? Math.max(
              -0.9,
              Math.min(
                0.9,
                (dxS * this.lastCameraRight.x + dzS * this.lastCameraRight.z) / Math.max(6, distS),
              ),
            )
          : 0;
      if (derivedAction === 'slide' && entry.char.characterClass !== 'mage') {
        soundManager.playSfx('slide_dash_scuff', { volume: 0.48 * atten, pan });
      } else if (derivedAction === 'attack' || derivedAction === 'air_volley') {
        if (entry.char.weaponMode === 'bow') {
          soundManager.playSfx('bow_draw_single', { volume: 0.5 * atten, pan });
        } else if (entry.char.weaponMode === 'orb') {
          soundManager.playMageBlinkVanishSfx(pan, atten * 0.45);
        } else {
          soundManager.playSfx('dual_sword_slash_fast', { volume: 0.48 * atten, pan });
        }
      } else if (derivedAction === 'skill' || derivedAction === 'plunge') {
        if (entry.char.weaponMode === 'bow') {
          soundManager.playSfx('bow_draw_single', { volume: 0.56 * atten, pan });
        } else {
          soundManager.playSfx('dual_sword_slash_fast', { volume: 0.56 * atten, pan });
        }
      }
    }
  }

  private resolveSkillTargetCenter(entry: RemotePlayerEntry, defaultForwardDist: number, out: THREE.Vector3): THREE.Vector3 {
    const pos = entry.char.group.position;
    if (entry.hasTargetCenter) {
      return out.copy(entry.targetCenter);
    }
    const facingX = Math.sin(entry.aimYaw);
    const facingZ = Math.cos(entry.aimYaw);
    const tx = pos.x + facingX * defaultForwardDist;
    const tz = pos.z + facingZ * defaultForwardDist;
    const ty = this.world ? this.world.surfaceHeightAt(tx, tz, pos.y) : pos.y;
    return out.set(tx, ty, tz);
  }

  private handleRemoteAttackImpact(entry: RemotePlayerEntry, impact: AttackImpactEvent): void {
    const pos = entry.char.group.position;
    if (impact.weapon === 'bow') {
      const isDivineBow = entry.char.transformed;
      const sparkHex = isDivineBow ? 0xbae6fd : 0x7ef9ff;
      const monsters = this.getMonsters?.() ?? [];
      if (impact.isAerialVolley) {
        const shotIdx = impact.volleyShotIndex ?? 1;
        const spreadAngle = (shotIdx - 1) * 0.14;
        const aimDir = _s1.set(Math.sin(entry.aimYaw), impact.forwardDir.y, Math.cos(entry.aimYaw)).normalize();
        const cosA = Math.cos(spreadAngle);
        const sinA = Math.sin(spreadAngle);
        const rx = aimDir.x * cosA - aimDir.z * sinA;
        const rz = aimDir.x * sinA + aimDir.z * cosA;
        aimDir.set(rx, Math.min(aimDir.y, -0.42), rz).normalize();
        this.world?.spawnPunchSparks(impact.worldOrigin, aimDir, isDivineBow ? 20 : 14, sparkHex);
        this.arrows?.launchArrow(impact.worldOrigin, aimDir, monsters, null, true, isDivineBow, {
          noHoming: true,
          visualOnly: true,
        });
      } else if (impact.isSlideCombo) {
        const shotDir = _s1;
        if (entry.hasTargetCenter) {
          shotDir
            .set(
              entry.targetCenter.x - impact.worldOrigin.x,
              entry.targetCenter.y + 1.15 - impact.worldOrigin.y,
              entry.targetCenter.z - impact.worldOrigin.z,
            )
            .normalize();
        } else {
          shotDir.set(Math.sin(entry.aimYaw), impact.forwardDir.y, Math.cos(entry.aimYaw)).normalize();
        }
        this.world?.spawnPunchSparks(impact.worldOrigin, shotDir, 20, 0xfde047);
        this.arrows?.launchArrow(impact.worldOrigin, shotDir, monsters, null, false, isDivineBow, {
          speed: 42,
          noHoming: true,
          isLightning: true,
          visualOnly: true,
        });
      } else {
        const shotDir = _s1.set(Math.sin(entry.aimYaw), impact.forwardDir.y, Math.cos(entry.aimYaw)).normalize();
        this.world?.spawnPunchSparks(impact.worldOrigin, shotDir, isDivineBow ? 18 : 12, sparkHex);
        this.arrows?.launchArrow(impact.worldOrigin, shotDir, monsters, null, false, isDivineBow, {
          noHoming: true,
          visualOnly: true,
        });
      }
      return;
    } else if (impact.weapon === 'orb') {
      const isDivineOrb = entry.char.transformed;
      const sparkHex = isDivineOrb ? 0xe879f9 : 0xc084fc;
      const monsters = this.getMonsters?.() ?? [];
      const shotDir = _s1;
      if (entry.hasTargetCenter) {
        shotDir
          .set(
            entry.targetCenter.x - impact.worldOrigin.x,
            entry.targetCenter.y + 1.15 - impact.worldOrigin.y,
            entry.targetCenter.z - impact.worldOrigin.z,
          )
          .normalize();
      } else {
        shotDir.set(Math.sin(entry.aimYaw), impact.forwardDir.y, Math.cos(entry.aimYaw)).normalize();
      }
      if (impact.isSlideCombo) {
        const vx = entry.hasTargetCenter ? entry.targetCenter.x : pos.x + Math.sin(entry.aimYaw) * 5.8;
        const vz = entry.hasTargetCenter ? entry.targetCenter.z : pos.z + Math.cos(entry.aimYaw) * 5.8;
        const gy = this.world ? this.world.surfaceHeightAt(vx, vz, pos.y + 1.5) : pos.y;
        this.world?.spawnPunchSparks(impact.worldOrigin, shotDir, 20, 0xa855f7);
        this.skills?.spawnMageBlackHoleVortex(_s2.set(vx, gy, vz), gy, monsters, {
          visualOnly: true,
          radius: 6.2,
          maxAge: 1.25,
        });
        return;
      }
      this.world?.spawnPunchSparks(impact.worldOrigin, shotDir, isDivineOrb ? 18 : 12, sparkHex);
      this.skills?.launchMageBasicOrb(impact.worldOrigin, shotDir, monsters, null, isDivineOrb, {
        noHoming: true,
        visualOnly: true,
      });
      return;
    } else if (impact.weapon === 'dagger') {
      if (entry.char.transformed) {
        this.skills?.spawnWolfClawImpactVfx(
          impact.comboStep,
          impact.worldOrigin,
          impact.forwardDir,
          pos,
          {
            groundY: pos.y,
            spawnShockwave: (o, hex) => this.world?.spawnSlamShockwave(o, hex),
          },
        );
        if (impact.isSlideCombo) {
          this.world?.spawnSlamShockwave(_s1.set(pos.x, pos.y + 0.14, pos.z), 0xdc2626);
        }
      } else {
        const sparkHex = impact.isSlideCombo || impact.comboStep === 3 ? 0xf8fafc : 0xe2e8f0;
        this.world?.spawnPunchSparks(
          impact.worldOrigin,
          impact.forwardDir,
          impact.isSlideCombo ? 14 : impact.comboStep === 3 ? 12 : 9,
          sparkHex,
        );
      }
      return;
    }

    const sparkTint = entry.char.transformed
      ? 0xbae6fd
      : impact.isSlideCombo || impact.comboStep === 3
        ? 0xfde047
        : 0x8ef9ff;
    this.world?.spawnPunchSparks(
      impact.worldOrigin,
      impact.forwardDir,
      impact.isSlideCombo || impact.comboStep === 3 ? 24 : 16,
      sparkTint,
    );
    if (impact.isSlideCombo) {
      this.world?.spawnSlamShockwave(_s1.set(pos.x, pos.y + 0.14, pos.z), sparkTint);
    }
  }

  private handleRemoteSkillEvent(entry: RemotePlayerEntry, ev: SkillEvent): void {
    if (!this.skills || !this.world) return;
    const pos = entry.char.group.position;
    const yaw = entry.aimYaw;
    const facing = _s1.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    const chestOrigin = _s2.set(pos.x, pos.y + 1.25, pos.z);
    const beatIndex = ev.beatIndex ?? 0;
    const monsters = this.getMonsters?.() ?? [];
    const getLeftHandPos = (out: THREE.Vector3) => entry.char.getLeftHandWorldPos(out);
    const getRightHandPos = (out: THREE.Vector3) => entry.char.getRightHandWorldPos(out);

    if (ev.beat === 'buff_cast' || (ev.skillId && ev.skillId.includes('_buff_'))) {
      const hex = ev.skillId?.startsWith('elf_')
        ? 0x34d399
        : ev.skillId?.startsWith('mage_')
          ? 0xc084fc
          : ev.skillId?.startsWith('assassin_')
            ? 0xfb7185
            : 0xfacc15;
      this.world.spawnPunchSparks(_s3.set(pos.x, pos.y + 1.15, pos.z), _up, 18, hex);
      this.world.spawnSlamShockwave(_s3.set(pos.x, pos.y + 0.14, pos.z), hex);
      return;
    }

    // High-level Lv.35/40/50 signature skills render via the exact same dedicated 3D VFX players.
    // Skip legacy generic fallback beats so every player sees identical skill effects.
    if (ev.skillId && HIGH_SKILL_VFX_IDS.has(ev.skillId)) {
      return;
    }

    if (ev.skillId && ev.skillId.startsWith('knight_ds_')) {
      const hitPos = _s3.copy(chestOrigin).addScaledVector(facing, 1.85);
      const gy = this.world.surfaceHeightAt(hitPos.x, hitPos.z, pos.y + 1.5);
      this.skills.spawnDualSwordSkillVfx(
        ev.vfxPreset ?? 'steel_cross_cleave',
        ev.beat,
        hitPos,
        facing,
        { visualOnly: true, groundY: gy, beatIndex },
      );
      return;
    }

    if (ev.skillId && ev.skillId.startsWith('elf_bow_')) {
      const targetCenter = this.resolveSkillTargetCenter(entry, 8.5, _s4);
      const gy = this.world.surfaceHeightAt(targetCenter.x, targetCenter.z, pos.y + 1.5);
      if (ev.beat === 'bow_quick') {
        this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, false, {
          scale: 1.26,
          speed: 44,
          noHoming: true,
          visualOnly: true,
          sparkTintHex: 0x34d399,
        });
        this.skills.spawnSlashCrescentBurst(ev.worldOrigin, yaw, 0.08, 0.24, 0x34d399, 0xd1fae5, 0.42, 1.15, 0.22, 9.5);
      } else if (ev.beat === 'bow_volley') {
        for (const off of [-0.12, 0.12]) {
          const c = Math.cos(off);
          const s = Math.sin(off);
          const dir = _s3.set(facing.x * c - facing.z * s, 0.02, facing.x * s + facing.z * c).normalize();
          this.arrows?.launchArrow(ev.worldOrigin, dir, monsters, null, true, false, {
            scale: 1.18,
            speed: 43,
            noHoming: true,
            visualOnly: true,
            sparkTintHex: 0x38bdf8,
          });
        }
      } else if (ev.beat === 'bow_pierce') {
        this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, false, {
          scale: 1.48,
          speed: 52,
          isLightning: true,
          noHoming: true,
          visualOnly: true,
          sparkTintHex: 0x7dd3fc,
        });
        this.skills.spawnSlashCrescentBurst(ev.worldOrigin, yaw, 0.0, Math.PI * 0.5, 0x7dd3fc, 0xffffff, 0.52, 1.5, 0.24, 11.0);
      } else if (ev.beat === 'bow_tornado') {
        this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, false, {
          scale: 1.65,
          speed: 41,
          isLightning: true,
          noHoming: true,
          visualOnly: true,
          sparkTintHex: 0x2dd4bf,
        });
        this.skills.spawnVortexCyclone(targetCenter, gy, 0x2dd4bf, 0xe0f2fe, 2.8, 1.4, 1, 0.9);
      } else if (ev.beat === 'bow_rain') {
        this.arrows?.launchArrow(ev.worldOrigin, ev.forwardDir, monsters, null, false, false, {
          isSkyShot: true,
          isLightning: true,
          speed: 36,
          maxAge: 0.38,
          visualOnly: true,
          sparkTintHex: 0x38bdf8,
        });
        if (beatIndex === 0) {
          this.skills.spawnSkyArrowRain(targetCenter, null, { visualOnly: true });
        }
      } else if (ev.beat === 'bow_lightning_charge') {
        this.skills.spawnHandChargeAura(0.46, true, { getLeftHandPos, getRightHandPos });
      } else if (ev.beat === 'bow_lightning') {
        this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, true, {
          scale: 2.05,
          speed: 48,
          isLightning: true,
          noHoming: true,
          visualOnly: true,
          sparkTintHex: 0xfbbf24,
        });
        this.skills.spawnRadialLightningBurst(targetCenter, 4.5, 8, 0xfbbf24);
        this.skills.spawnGroundFissure(targetCenter, yaw, gy, 0xfbbf24, 0xfffbeb, 1.55, 0.56);
      } else if (ev.beat === 'bow_starlight') {
        this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, true, {
          scale: 1.95,
          speed: 46,
          isLightning: true,
          noHoming: true,
          visualOnly: true,
          sparkTintHex: 0xe0f2fe,
        });
        this.skills.spawnStarlightBurst(targetCenter, gy, facing);
      } else if (ev.beat === 'bow_phoenix') {
        this.skills.spawnWingBurst(ev.worldOrigin, facing, 0xf97316, 0xfde047, 1.24);
        this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, true, {
          scale: 2.35,
          speed: 46,
          isLightning: true,
          noHoming: true,
          visualOnly: true,
          sparkTintHex: 0xf97316,
        });
        this.skills.spawnGroundFissure(targetCenter, yaw, gy, 0xf97316, 0xfde047, 1.95, 0.72);
      } else if (ev.beat === 'bow_apocalypse') {
        if (beatIndex === 0) {
          this.skills.spawnGodDrop(targetCenter, true, { visualOnly: true });
          this.skills.spawnWingBurst(ev.worldOrigin, facing, 0xfef08a, 0x38bdf8, 1.32);
        }
        this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, true, {
          scale: 1.78,
          speed: 46,
          isLightning: true,
          noHoming: true,
          visualOnly: true,
          sparkTintHex: 0xfef08a,
        });
        this.skills.spawnRadialLightningBurst(targetCenter, 6.0, 8, beatIndex === 2 ? 0xfef08a : 0x38bdf8);
      }
      return;
    }

    if (
      ev.kit === 'normal_orb' ||
      ev.kit === 'seraph_orb' ||
      (ev.skillId && ev.skillId.startsWith('mage_'))
    ) {
      const targetCenter = this.resolveSkillTargetCenter(entry, 12.0, _s4);
      const gy = this.world.surfaceHeightAt(targetCenter.x, targetCenter.z, pos.y + 1.5);
      this.skills.spawnMageSkillVfx(
        ev.skillId ?? (ev.kit === 'seraph_orb' ? `mage_seraph_${ev.slot}` : `mage_orb_${ev.slot}`),
        ev.beat,
        ev.worldOrigin,
        facing,
        targetCenter,
        monsters,
        {
          visualOnly: true,
          groundY: gy,
          beatIndex,
          getLeftHandPos,
          getRightHandPos,
        },
      );
      return;
    }

    if (
      ev.kit === 'normal_dagger' ||
      ev.kit === 'seraph_dagger' ||
      (ev.skillId && ev.skillId.startsWith('assassin_'))
    ) {
      const targetCenter = this.resolveSkillTargetCenter(entry, 5.5, _s4);
      const gy = this.world.surfaceHeightAt(targetCenter.x, targetCenter.z, pos.y + 1.5);
      this.skills.spawnAssassinSkillVfx(
        ev.skillId ?? (ev.kit === 'seraph_dagger' ? `assassin_wolf_${ev.slot}` : `assassin_dagger_${ev.slot}`),
        ev.beat,
        ev.worldOrigin,
        facing,
        targetCenter,
        {
          visualOnly: true,
          groundY: gy,
          beatIndex,
          getLeftHandPos,
          getRightHandPos,
        },
      );
      return;
    }

    if (ev.kit === 'normal_sword') {
      if (ev.slot === 1) {
        const hitCenter = _s3.copy(chestOrigin).addScaledVector(facing, 1.9);
        const boltEnd = _s4.set(
          hitCenter.x,
          hitCenter.y + (ev.beat === 'uppercut' ? 1.8 : 0.1),
          hitCenter.z,
        );
        this.skills.spawnLightningBolt(ev.worldOrigin, boltEnd, {
          maxAge: 0.3,
          jag: 0.34,
          width: 0.056,
          branches: 3,
          withLight: true,
        });
        this.skills.spawnPhantomSwordSlash(
          hitCenter,
          yaw,
          ev.beat === 'uppercut' ? -0.35 : 0.18,
          ev.beat === 'uppercut' ? Math.PI * 0.45 : 0.48,
          0x7dd3fc,
          0.9,
          1.45,
          0.3,
          11.0,
        );
        if (ev.beat === 'uppercut') {
          this.skills.spawnRadialLightningBurst(boltEnd, 3.2, 6, 0x38bdf8);
          this.skills.spawnPhantomSwordThrust(chestOrigin, facing, 0x38bdf8, 4.4, 1.15, 0.32);
          this.world.spawnSlamShockwave(_s4.set(hitCenter.x, pos.y + 0.1, hitCenter.z), 0x7dd3fc);
        }
      } else if (ev.slot === 2) {
        const targetPos = this.resolveSkillTargetCenter(entry, 9.5, _s4);
        const apexPos = _s3.set(targetPos.x, targetPos.y + 1.28, targetPos.z);
        this.skills.launchShieldBoomerang(ev.worldOrigin, apexPos, {
          visualOnly: true,
          getLeftHandPos,
        });
      } else if (ev.slot === 3) {
        if (ev.beat === 'shield_raise') {
          this.skills.spawnHandChargeAura(0.45, false, { getLeftHandPos });
          this.skills.spawnLightningBolt(
            ev.worldOrigin,
            _s3.copy(ev.worldOrigin).add(_s4.set(0, 7.5, 0)),
            { maxAge: 0.28, jag: 0.38, width: 0.044, branches: 2, glowHex: 0x7dd3fc },
          );
        } else {
          const tp = this.resolveSkillTargetCenter(entry, 5.5, _s4);
          const skyTop = _s3.set(tp.x, tp.y + 15, tp.z);
          this.skills.spawnLightningBolt(skyTop, tp, {
            maxAge: 0.38,
            jag: 0.48,
            width: 0.068,
            branches: 3,
            withLight: true,
          });
          this.skills.spawnPhantomSwordPlunge(tp, yaw, 0x38bdf8, 1.38, 0.12, 0.12, 0.62);
          this.world.spawnSlamShockwave(tp, 0x38bdf8);
          this.world.spawnPunchSparks(tp, _up, 24, 0x7dd3fc);
        }
      } else {
        if (ev.beat === 'slash1' || ev.beat === 'slash2') {
          const cleaveCenter = _s3.copy(chestOrigin).addScaledVector(facing, 2.2);
          const sgn = ev.beat === 'slash1' ? 1 : -1;
          this.skills.spawnPhantomSwordSlash(cleaveCenter, yaw, 0.18, sgn * 0.52, 0x38bdf8, 1.0, 1.52, 0.28, sgn * 11.5);
          const arcStart = _s4.set(
            cleaveCenter.x - facing.z * 1.8,
            cleaveCenter.y + 0.4,
            cleaveCenter.z + facing.x * 1.8,
          );
          const arcEnd = _s5.set(
            cleaveCenter.x + facing.z * 1.8,
            cleaveCenter.y - 0.3,
            cleaveCenter.z - facing.x * 1.8,
          );
          this.skills.spawnLightningBolt(arcStart, arcEnd, {
            maxAge: 0.24,
            jag: 0.32,
            width: 0.048,
            branches: 2,
          });
        } else {
          this.skills.launchSwordWave(ev.worldOrigin, facing, { visualOnly: true });
          this.skills.spawnPhantomSwordThrust(ev.worldOrigin, facing, 0xbae6fd, 6.2, 1.25, 0.34);
          this.skills.spawnLightningBolt(
            chestOrigin,
            _s3.copy(chestOrigin).addScaledVector(facing, 4.5),
            { maxAge: 0.24, jag: 0.3, width: 0.05, branches: 2, withLight: true },
          );
        }
      }
      return;
    }

    if (ev.kit === 'normal_bow') {
      if (ev.slot === 1) {
        for (const offset of [-0.14, 0, 0.14]) {
          const c = Math.cos(offset);
          const s = Math.sin(offset);
          const dir = _s3.set(facing.x * c - facing.z * s, 0.02, facing.x * s + facing.z * c).normalize();
          this.arrows?.launchArrow(ev.worldOrigin, dir, monsters, null, false, false, {
            scale: 1.24,
            speed: 38,
            isLightning: true,
            noHoming: true,
            visualOnly: true,
          });
        }
        this.skills.spawnRadialLightningBurst(ev.worldOrigin, 2.4, 5, 0x38bdf8);
      } else if (ev.slot === 2) {
        this.arrows?.launchArrow(ev.worldOrigin, ev.forwardDir, monsters, null, false, false, {
          isSkyShot: true,
          isLightning: true,
          speed: 34,
          maxAge: 0.38,
          visualOnly: true,
        });
        if (ev.beatIndex === 0) {
          const center = this.resolveSkillTargetCenter(entry, 8.5, _s4);
          this.skills.spawnSkyArrowRain(center, null, { visualOnly: true });
        }
      } else if (ev.slot === 3) {
        const ix = pos.x + facing.x * 2.4;
        const iz = pos.z + facing.z * 2.4;
        const impactCenter = _s3.set(ix, this.world.surfaceHeightAt(ix, iz, pos.y), iz);
        const topStart = _s4.set(pos.x, pos.y + 2.2, pos.z);
        this.skills.spawnLightningBolt(topStart, impactCenter, {
          maxAge: 0.32,
          jag: 0.3,
          width: 0.056,
          branches: 2,
          withLight: true,
        });
        this.skills.spawnGroundArrowEruption(impactCenter, this.world.surfaceHeightAt);
        this.world.spawnSlamShockwave(impactCenter, 0x38bdf8);
        this.world.spawnPunchSparks(impactCenter, _up, 24, 0x7dd3fc);
      } else {
        const origin = _s3.set(pos.x, pos.y + 1.35, pos.z);
        const count = 6;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + beatIndex * 0.52;
          const dir = _s4.set(Math.sin(ang), 0.02, Math.cos(ang));
          const launchOrigin = _s5.copy(origin).addScaledVector(dir, 0.6);
          this.arrows?.launchArrow(launchOrigin, dir, monsters, null, false, false, {
            scale: 1.18,
            speed: 34,
            isLightning: true,
            noHoming: true,
            visualOnly: true,
          });
        }
        this.skills.spawnRadialLightningBurst(origin, 6.4, 8, 0x38bdf8);
      }
      return;
    }

    if (ev.kit === 'seraph_sword') {
      if (ev.slot === 1) {
        if (ev.beat === 'twirl_charge') {
          this.skills.spawnHandChargeAura(0.45, true, { getLeftHandPos, getRightHandPos });
          const lPos = entry.char.getLeftHandWorldPos(_s3);
          const rPos = entry.char.getRightHandWorldPos(_s4);
          _s5.copy(lPos).addScaledVector(_up, 2.2);
          this.skills.spawnLightningBolt(lPos, _s5, { maxAge: 0.38, jag: 0.28, width: 0.042, glowHex: 0xbae6fd });
          _s5.copy(rPos).addScaledVector(_up, 2.2);
          this.skills.spawnLightningBolt(rPos, _s5, { maxAge: 0.38, jag: 0.28, width: 0.042, glowHex: 0x38bdf8 });
        } else {
          const burstPos = _s3.set(pos.x, pos.y + 1.35, pos.z);
          this.skills.spawnRadialLightningBurst(burstPos, 8.2, 12, 0x7dd3fc);
          this.skills.spawnPhantomSwordOrbit(pos, pos.y, 0x7dd3fc, 6, 2.8, 1, 0.78, 1.05);
          const groundBurst = _s4.set(pos.x, pos.y + 0.15, pos.z);
          this.world.spawnSlamShockwave(groundBurst, 0x7dd3fc);
          this.world.spawnSlamShockwave(groundBurst, 0xffffff);
          this.world.spawnPunchSparks(burstPos, _up, 28, 0xbae6fd);
        }
      } else if (ev.slot === 2) {
        const hitCenter = _s3.copy(chestOrigin).addScaledVector(facing, 2.3);
        const isRight = ev.beat === 'right_slash';
        this.skills.spawnPhantomSwordSlash(
          hitCenter,
          yaw,
          0.16,
          isRight ? -0.52 : 0.52,
          isRight ? 0xfef08a : 0x38bdf8,
          1.05,
          1.62,
          0.32,
          isRight ? -12.5 : 12.5,
        );
        const p1 = _s4.set(hitCenter.x + (isRight ? 2.2 : -2.2), hitCenter.y + 0.8, hitCenter.z + 0.5);
        const p2 = _s5.set(hitCenter.x + (isRight ? -2.2 : 2.2), hitCenter.y - 0.4, hitCenter.z - 0.5);
        this.skills.spawnLightningBolt(p1, p2, { maxAge: 0.32, jag: 0.38, width: 0.06, branches: 3, withLight: true });
        this.world.spawnSlamShockwave(_s4.set(hitCenter.x, pos.y + 0.12, hitCenter.z), 0x7dd3fc);
      } else if (ev.slot === 3) {
        if (ev.beat === 'left_cleave') {
          const cleaveCenter = _s3.copy(chestOrigin).addScaledVector(facing, 2.0);
          this.skills.spawnPhantomSwordSlash(cleaveCenter, yaw, 0.2, 0.48, 0x7dd3fc, 0.98, 1.48, 0.28, 11.5);
          this.skills.spawnLightningBolt(chestOrigin, cleaveCenter, { maxAge: 0.22, jag: 0.25, width: 0.044 });
        } else if (ev.beat === 'dual_plunge_jump') {
          this.world.spawnPunchSparks(chestOrigin, _up, 20, 0xbae6fd);
        } else {
          const groundPos = _s3.set(pos.x, this.world.surfaceHeightAt(pos.x, pos.z, pos.y), pos.z);
          _s4.set(groundPos.x, groundPos.y + 0.6, groundPos.z);
          this.skills.spawnRadialLightningBurst(_s4, 7.2, 10, 0x38bdf8);
          this.skills.spawnPhantomSwordPlunge(groundPos, yaw, 0x38bdf8, 1.75, 0.16, 0.26, 0.72);
          this.skills.spawnPhantomSwordPlunge(groundPos, yaw, 0xfef08a, 1.75, 0.16, -0.26, 0.72);
          for (let b = 0; b < 5; b++) {
            const a = (b / 5) * Math.PI * 2;
            const bx = groundPos.x + Math.cos(a) * 2.5;
            const bz = groundPos.z + Math.sin(a) * 2.5;
            this.skills.spawnLightningBolt(
              _s5.set(bx, groundPos.y + 12, bz),
              _s4.set(bx, groundPos.y, bz),
              { maxAge: 0.38, jag: 0.44, width: 0.062, branches: 2, withLight: b === 0 },
            );
          }
          this.world.spawnSlamShockwave(groundPos, 0x7dd3fc);
          this.world.spawnSlamShockwave(groundPos, 0xfef08a);
          this.world.spawnPunchSparks(groundPos, _up, 30, 0xbae6fd);
        }
      } else {
        if (ev.beat === 'light_slash') {
          const hitCenter = _s3.copy(chestOrigin).addScaledVector(facing, 2.5);
          const sgn = beatIndex % 2 === 0 ? 1 : -1;
          this.skills.spawnPhantomSwordSlash(hitCenter, yaw, 0.14, sgn * 0.56, 0xbae6fd, 1.05, 1.58, 0.28, sgn * 14.0);
          this.skills.spawnPhantomSwordThrust(chestOrigin, facing, 0xfef08a, 5.2, 1.12, 0.28);
          const offX = (Math.random() - 0.5) * 3.4;
          const offZ = (Math.random() - 0.5) * 3.4;
          _s4.set(hitCenter.x - offX, hitCenter.y + 1.4, hitCenter.z - offZ);
          _s5.set(hitCenter.x + offX, hitCenter.y - 0.5, hitCenter.z + offZ);
          this.skills.spawnLightningBolt(_s4, _s5, {
            maxAge: 0.2,
            jag: 0.3,
            width: 0.048,
            branches: 2,
            withLight: beatIndex === 0,
          });
        } else {
          const dropCenter = this.resolveSkillTargetCenter(entry, 4.8, _s4);
          this.skills.spawnGodDrop(dropCenter, false, { visualOnly: true });
        }
      }
      return;
    }

    // seraph_bow
    if (ev.slot === 1) {
      this.skills.spawnWingBurst(ev.worldOrigin, facing);
      this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, true, {
        scale: 2.55,
        speed: 45,
        isLightning: true,
        hitRadius: 2.1,
        noHoming: true,
        visualOnly: true,
      });
      this.skills.spawnRadialLightningBurst(ev.worldOrigin, 3.6, 6, 0x7dd3fc);
    } else if (ev.slot === 2) {
      this.arrows?.launchArrow(ev.worldOrigin, ev.forwardDir, monsters, null, false, true, {
        isSkyShot: true,
        isLightning: true,
        scale: 1.5,
        speed: 38,
        maxAge: 0.36,
        visualOnly: true,
      });
      const dropCenter = this.resolveSkillTargetCenter(entry, 8.5, _s4);
      this.skills.spawnGodDrop(dropCenter, true, { visualOnly: true });
    } else if (ev.slot === 3) {
      const scale = beatIndex === 1 ? 1.28 : beatIndex === 2 ? 1.55 : 1.9;
      this.arrows?.launchArrow(ev.worldOrigin, facing, monsters, null, false, true, {
        scale,
        speed: 40,
        isLightning: true,
        hitRadius: beatIndex === 3 ? 1.75 : 1.35,
        noHoming: true,
        visualOnly: true,
      });
      if (beatIndex >= 2) {
        this.skills.spawnRadialLightningBurst(ev.worldOrigin, beatIndex === 3 ? 5.2 : 3.6, 7, 0x38bdf8);
      }
    } else {
      const cageCenter = this.resolveSkillTargetCenter(entry, 6.5, _s4);
      this.skills.spawnHandChargeAura(1.9, true, { getLeftHandPos, getRightHandPos });
      this.skills.spawnLightningCage(cageCenter, cageCenter.y, { visualOnly: true });
    }
  }

  public update(
    dt: number,
    cameraOrPos: THREE.Camera | THREE.Vector3,
    getSurfaceHeight: (x: number, z: number, curY?: number) => number,
  ): void {
    const camera = cameraOrPos instanceof THREE.Camera ? cameraOrPos : null;
    const cameraPos = camera ? camera.position : (cameraOrPos as THREE.Vector3);
    this.lastCameraPos.copy(cameraPos);
    if (camera) {
      camera.getWorldDirection(_tmpVec);
      const lenSq = _tmpVec.x * _tmpVec.x + _tmpVec.z * _tmpVec.z;
      if (lenSq > 1e-6) {
        const invLen = 1 / Math.sqrt(lenSq);
        this.lastCameraRight.set(-_tmpVec.z * invLen, 0, _tmpVec.x * invLen);
      }
    }
    const nowMs = performance.now();
    const staleIds: string[] = [];
    for (const entry of this.entries.values()) {
      if (nowMs - entry.lastUpdatedAt > 22_000) {
        staleIds.push(entry.id);
        continue;
      }
      const pos = entry.char.group.position;
      const prevX = pos.x;
      const prevZ = pos.z;
      const dx = entry.targetPos.x - pos.x;
      const dz = entry.targetPos.z - pos.z;

      if (dx * dx + dz * dz > 100) {
        pos.copy(entry.targetPos);
        entry.char.group.rotation.y = entry.targetYaw;
      } else {
        pos.x = THREE.MathUtils.damp(pos.x, entry.targetPos.x, 14, dt);
        pos.z = THREE.MathUtils.damp(pos.z, entry.targetPos.z, 14, dt);
        pos.y = THREE.MathUtils.damp(pos.y, entry.targetPos.y, 16, dt);
        entry.char.group.rotation.y +=
          shortestAngleDiff(entry.char.group.rotation.y, entry.targetYaw) * Math.min(1, dt * 14);
      }

      const gy = getSurfaceHeight(pos.x, pos.z, pos.y);
      const airborne = pos.y > gy + 0.24 || entry.vy > 0.65;
      const landedJustNow = entry.wasAirborne && !airborne;
      entry.wasAirborne = airborne;

      if (landedJustNow && entry.char.isPlunging()) {
        entry.char.notifyPlungeLanded();
        if (entry.char.weaponMode === 'orb') {
          const hitSpot = _s1.set(pos.x, gy, pos.z);
          this.world?.spawnSlamShockwave(hitSpot, 0xa855f7);
          this.skills?.spawnMageStaffSlamLightning(hitSpot, gy, entry.char.transformed);
        } else {
          this.world?.spawnSlamShockwave(_s1.set(pos.x, gy, pos.z), 0x7ef9ff);
          this.world?.spawnPunchSparks(_s1.set(pos.x, gy + 0.35, pos.z), _up, 22, 0xfde047);
        }
      }
      entry.char.setAirborneState(!airborne, entry.vy, landedJustNow);

      if (entry.char.isSliding()) {
        entry.slideSparkTimer -= dt;
        if (entry.slideSparkTimer <= 0) {
          entry.slideSparkTimer = 0.08;
          const backDir = _s1.set(-Math.sin(entry.targetYaw), 0.3, -Math.cos(entry.targetYaw)).normalize();
          _s2.set(pos.x, pos.y + 0.12, pos.z);
          this.world?.spawnPunchSparks(_s2, backDir, 4, 0xd9f99d);
        }
      }

      // Live VPS player:move omits vx/vz; derive movement speed smoothly from actual displacement + animState
      const rawVelSpeed = Math.hypot(entry.vx, entry.vz);
      const frameDispSpeed = dt > 1e-4 ? Math.hypot(pos.x - prevX, pos.z - prevZ) / dt : 0;
      const animHintRun = entry.actionName === 'run' || entry.actionName === 'walk';
      const instSpeed = Math.max(rawVelSpeed, frameDispSpeed, animHintRun && !entry.isDead ? 5.2 : 0);
      entry.derivedSpeed = THREE.MathUtils.damp(entry.derivedSpeed, instSpeed, 12, dt);
      const speed = entry.derivedSpeed;
      const moveIntensity = THREE.MathUtils.clamp(speed / 7.4, 0, 1);
      const isRunning = speed > 0.35 || animHintRun;

      entry.char.update(
        dt,
        entry.isDead ? 0 : moveIntensity,
        isRunning,
        (impact) => this.handleRemoteAttackImpact(entry, impact),
        (skillEv) => this.handleRemoteSkillEvent(entry, skillEv),
      );

      if (entry.highSkillVfx) {
        const b = entry.highSkillVfx;
        b.elfLv35?.update(dt, camera ?? undefined);
        b.elfLv40?.update(dt, camera ?? undefined);
        b.stormPhoenix?.update(dt, camera ?? undefined);
        b.mageLv35?.update(dt, camera ?? undefined);
        b.mageLv40?.update(dt, camera ?? undefined);
        b.mageLv50?.update(dt, camera ?? undefined);
        b.knightLv35?.update(dt, camera ?? undefined);
        b.knightLv40?.update(dt, camera ?? undefined);
        b.knightLv50?.update(dt, camera ?? undefined);
        b.assassinLv35?.update(dt, camera);
        b.assassinLv40?.update(dt, camera);
        b.assassinLv50?.update(dt, camera);
      }

      if (entry.char.consumeTransformBurstEvent()) {
        const isMage = entry.char.characterClass === 'mage';
        const isAssassin = entry.char.characterClass === 'assassin';
        if (entry.char.transformed) {
          this.world?.spawnSlamShockwave(
            _s1.set(pos.x, pos.y + 0.06, pos.z),
            isAssassin ? 0xdc2626 : isMage ? 0xc084fc : 0x7dd3fc,
          );
          this.world?.spawnPunchSparks(
            _s1.set(pos.x, pos.y + 1.25, pos.z),
            _up,
            32,
            isAssassin ? 0xf43f5e : isMage ? 0xe879f9 : 0xfef08a,
          );
        } else {
          this.world?.spawnPunchSparks(
            _s1.set(pos.x, pos.y + 1.15, pos.z),
            _up,
            16,
            isAssassin ? 0xdc2626 : isMage ? 0xc084fc : 0xbae6fd,
          );
        }
      }

      const ratio = THREE.MathUtils.clamp(entry.hp / Math.max(1, entry.maxHp), 0, 1);
      entry.hpFillMesh.scale.x = Math.max(0.001, ratio);
      entry.hpFillMesh.position.x = -(1 - ratio) * 0.49;

      const labelY = entry.char.transformed ? 2.52 : 2.34;
      _tmpVec.copy(cameraPos);
      entry.labelGroup.lookAt(_tmpVec);
      const distToCam = Math.hypot(
        cameraPos.x - pos.x,
        cameraPos.y - (pos.y + labelY),
        cameraPos.z - pos.z,
      );
      const scaleMult = THREE.MathUtils.clamp(distToCam / 10.5, 0.72, 3.0);
      entry.labelGroup.scale.setScalar(scaleMult);
      entry.labelGroup.position.y = labelY + Math.max(0, scaleMult - 1) * 0.38;
    }
    for (let i = 0; i < staleIds.length; i++) {
      this.removePlayer(staleIds[i]);
    }
  }

  public clear(): void {
    for (const id of Array.from(this.entries.keys())) {
      this.removePlayer(id);
    }
  }

  public dispose(): void {
    this.clear();
    this.hpBgGeo.dispose();
    this.hpFillGeo.dispose();
    this.hpBgMat.dispose();
    this.hpFillMat.dispose();
  }
}
