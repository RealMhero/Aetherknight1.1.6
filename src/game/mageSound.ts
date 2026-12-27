import { soundManager } from './soundManager';

export type MageSoundKey =
  | 'mage_basic_attack'
  | 'mage_skill_lv1_arcane_bolt'
  | 'mage_skill_lv10_chain_spark'
  | 'mage_skill_lv15_abyssal_lance'
  | 'mage_skill_lv20_tempest_ring'
  | 'mage_skill_lv25_violet_nova'
  | 'mage_skill_lv30_storm_vortex'
  | 'mage_skill_lv35_thunder_cataclysm'
  | 'mage_skill_lv40_sovereign_aegis_burst'
  | 'mage_skill_lv50_astral_apocalypse'
  | 'mage_transform_enter'
  | 'mage_orb_pulse'
  | 'mage_blink_vanish';

const COOLDOWN_MS: Record<MageSoundKey, number> = {
  mage_basic_attack: 95,
  mage_skill_lv1_arcane_bolt: 110,
  mage_skill_lv10_chain_spark: 120,
  mage_skill_lv15_abyssal_lance: 130,
  mage_skill_lv20_tempest_ring: 130,
  mage_skill_lv25_violet_nova: 150,
  mage_skill_lv30_storm_vortex: 150,
  mage_skill_lv35_thunder_cataclysm: 170,
  mage_skill_lv40_sovereign_aegis_burst: 170,
  mage_skill_lv50_astral_apocalypse: 220,
  mage_transform_enter: 280,
  mage_orb_pulse: 140,
  mage_blink_vanish: 200,
};

const lastPlayedAt = new Map<MageSoundKey, number>();
let lastHitPlayedAt = 0;
let basicAttackFlip = 0;

/**
 * 100% Pure GitHub MP3 audio (RealMhero/atk-th-s1) for all Mage attacks, skills, and Seraphic transformation.
 * Zero oscillator synthesis, zero noise injection, zero pitch distortion.
 */
export function playMageSound(key: MageSoundKey, volumeScale = 1.0): boolean {
  const mix = soundManager.getAudioSettings();
  if (mix.muted || mix.sfxMuted || mix.masterVolume <= 0.002 || mix.sfxVolume <= 0.002) {
    return false;
  }

  const now = performance.now();
  const prev = lastPlayedAt.get(key) ?? 0;
  if (now - prev < COOLDOWN_MS[key]) return false;
  lastPlayedAt.set(key, now);

  const vol = Math.max(0.1, Math.min(1.15, volumeScale));
  const jitter = 0.97 + Math.random() * 0.06;

  switch (key) {
    case 'mage_basic_attack': {
      basicAttackFlip = (basicAttackFlip + 1) % 2;
      const orbKey = basicAttackFlip === 0 ? 'mage_orb_basic_1' : 'mage_orb_basic_2';
      return soundManager.playSfx(orbKey, {
        volume: 0.84 * vol,
        playbackRate: jitter,
        cooldownMs: 75,
      });
    }

    case 'mage_orb_pulse':
      return soundManager.playSfx('mage_purple_aura', {
        volume: 0.72 * vol,
        playbackRate: 1.02 * jitter,
        duration: 0.45,
        cooldownMs: 110,
      });

    case 'mage_skill_lv1_arcane_bolt':
      soundManager.playSfx('mage_orb_basic_1', {
        volume: 0.86 * vol,
        playbackRate: 1.02 * jitter,
        duration: 0.48,
      });
      soundManager.playSfx('lightning_strike_bolt', {
        volume: 0.62 * vol,
        delayMs: 70,
        duration: 0.44,
        playbackRate: 1.06,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv10_chain_spark':
      soundManager.playSfx('mage_chain_spark', {
        volume: 0.90 * vol,
        playbackRate: jitter,
      });
      soundManager.playSfx('lightning_strike_bolt', {
        volume: 0.66 * vol,
        delayMs: 110,
        duration: 0.46,
        playbackRate: 1.04,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv15_abyssal_lance':
      soundManager.playSfx('mage_orb_basic_2', {
        volume: 0.84 * vol,
        playbackRate: 0.94 * jitter,
        duration: 0.52,
      });
      soundManager.playSfx('mage_violet_nova', {
        volume: 0.78 * vol,
        delayMs: 95,
        offset: 0.14,
        duration: 0.68,
        playbackRate: 1.04,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv20_tempest_ring':
      soundManager.playSfx('mage_tempest_ring', {
        volume: 0.90 * vol,
        playbackRate: jitter,
      });
      soundManager.playSfx('mage_purple_aura', {
        volume: 0.58 * vol,
        delayMs: 90,
        duration: 0.56,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv25_violet_nova':
      soundManager.playSfx('mage_violet_nova', {
        volume: 0.92 * vol,
        playbackRate: jitter,
      });
      soundManager.playSfx('mage_tempest_ring', {
        volume: 0.64 * vol,
        delayMs: 140,
        duration: 0.58,
        playbackRate: 0.96,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv30_storm_vortex':
      soundManager.playSfx('mage_purple_aura', {
        volume: 0.78 * vol,
        duration: 0.65,
      });
      soundManager.playSfx('mage_chain_spark', {
        volume: 0.84 * vol,
        delayMs: 80,
        playbackRate: 0.96,
        bypassCategoryCooldown: true,
      });
      soundManager.playSfx('mage_tempest_ring', {
        volume: 0.76 * vol,
        delayMs: 185,
        duration: 0.65,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv35_thunder_cataclysm':
      soundManager.playSfx('mage_lightning_storm', {
        volume: 0.94 * vol,
        playbackRate: jitter,
      });
      soundManager.playSfx('lightning_storm_heavy', {
        volume: 0.72 * vol,
        delayMs: 150,
        duration: 0.9,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv40_sovereign_aegis_burst':
      soundManager.playSfx('bow_starlight_burst', {
        volume: 0.80 * vol,
        playbackRate: 1.0,
        duration: 0.65,
      });
      soundManager.playSfx('mage_violet_nova', {
        volume: 0.90 * vol,
        delayMs: 115,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_skill_lv50_astral_apocalypse':
      soundManager.playSfx('mage_violet_nova', {
        volume: 0.88 * vol,
        duration: 0.85,
      });
      soundManager.playSfx('mage_lightning_storm', {
        volume: 0.94 * vol,
        delayMs: 165,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_transform_enter':
      soundManager.playSfx('transform_demonic', {
        volume: 0.92 * vol,
      });
      soundManager.playSfx('mage_purple_aura', {
        volume: 0.74 * vol,
        delayMs: 120,
        duration: 0.85,
        bypassCategoryCooldown: true,
      });
      return true;

    case 'mage_blink_vanish':
      return soundManager.playMageBlinkVanishSfx(0, Math.min(1.05, 0.92 * vol));
  }
}

export function playMageHitImpactSound(isCrit: boolean, isHeavy: boolean, pan = 0): void {
  const mix = soundManager.getAudioSettings();
  if (mix.muted || mix.sfxMuted || mix.masterVolume <= 0.002 || mix.sfxVolume <= 0.002) return;
  const now = performance.now();
  if (now - lastHitPlayedAt < 60) return;
  lastHitPlayedAt = now;

  if (isHeavy || isCrit) {
    soundManager.playSfx('mage_chain_spark', {
      volume: isCrit ? 0.76 : 0.66,
      pan,
      offset: 0.04,
      duration: 0.34,
      playbackRate: isCrit ? 1.06 : 0.98,
      cooldownMs: 60,
    });
  } else {
    soundManager.playSfx('mage_orb_basic_2', {
      volume: 0.60,
      pan,
      offset: 0.06,
      duration: 0.24,
      playbackRate: 1.04,
      cooldownMs: 55,
    });
  }
}

export function playMageSkillSoundById(skillId: string | null | undefined, slot?: number): boolean {
  switch (skillId) {
    case 'mage_orb_1':
      return playMageSound('mage_skill_lv1_arcane_bolt');
    case 'mage_orb_2':
      return playMageSound('mage_skill_lv10_chain_spark');
    case 'mage_orb_3':
      return playMageSound('mage_skill_lv15_abyssal_lance');
    case 'mage_orb_4':
      return playMageSound('mage_skill_lv20_tempest_ring');
    case 'mage_orb_5':
      return playMageSound('mage_skill_lv25_violet_nova');
    case 'mage_orb_6':
      return playMageSound('mage_skill_lv30_storm_vortex');
    case 'mage_orb_7':
      return playMageSound('mage_skill_lv35_thunder_cataclysm');
    case 'mage_orb_8':
      return playMageSound('mage_skill_lv40_sovereign_aegis_burst');
    case 'mage_orb_9':
      return playMageSound('mage_skill_lv50_astral_apocalypse');
    case 'mage_seraph_1':
      return playMageSound('mage_skill_lv20_tempest_ring', 1.05);
    case 'mage_seraph_2':
      return playMageSound('mage_skill_lv30_storm_vortex', 1.08);
    case 'mage_seraph_3':
      return playMageSound('mage_skill_lv35_thunder_cataclysm', 1.1);
    case 'mage_seraph_4':
      return playMageSound('mage_skill_lv50_astral_apocalypse', 1.12);
    default:
      if (slot === 1) return playMageSound('mage_skill_lv1_arcane_bolt');
      if (slot === 2) return playMageSound('mage_skill_lv10_chain_spark');
      if (slot === 3) return playMageSound('mage_skill_lv25_violet_nova');
      return playMageSound('mage_skill_lv50_astral_apocalypse');
  }
}
