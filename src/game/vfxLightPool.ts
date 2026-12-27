import * as THREE from 'three';

/**
 * Shared persistent PointLight pool for all class skill VFX.
 *
 * Adding, removing, or toggling `visible` on a `THREE.PointLight` mid-game changes
 * `NUM_POINT_LIGHTS` in Three.js and forces a synchronous full-scene PBR shader recompile
 * across terrain, trees, buildings, monsters, and player armor (causing 250-800ms freezes
 * on every skill cast & finish, especially on mobile WebGL).
 *
 * By keeping a fixed small set of permanent zero-shadow `THREE.PointLight`s mounted in
 * the scene (`visible = true` always, `intensity = 0` when idle) and letting every class
 * VFX drive lightweight `PooledVfxLight` proxies, ALL skill casts keep real-time colored
 * lighting with ZERO shader recompiles ever.
 */

const _worldPos = new THREE.Vector3();

export class PooledVfxLight extends THREE.Object3D {
  public readonly isPooledVfxLight = true;
  public readonly color: THREE.Color;
  public intensity: number;
  public distance: number;
  public decay: number;
  public castShadow = false;
  public disposed = false;

  constructor(color: THREE.ColorRepresentation = 0xffffff, intensity = 0, distance = 0, decay = 2) {
    super();
    this.color = new THREE.Color(color);
    this.intensity = intensity;
    this.distance = distance;
    this.decay = decay;
    vfxLightPool.register(this);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.intensity = 0;
    vfxLightPool.unregister(this);
  }
}

interface CandidateSlot {
  proxy: PooledVfxLight;
  wx: number;
  wy: number;
  wz: number;
  intensity: number;
}

class VfxLightPool {
  private scene: THREE.Scene | null = null;
  private realLights: THREE.PointLight[] = [];
  private proxies = new Set<PooledVfxLight>();
  private topCandidates: CandidateSlot[] = [];

  public attach(scene: THREE.Scene, maxLights = 2): void {
    if (this.scene === scene && this.realLights.length === maxLights) return;
    this.detach();
    this.scene = scene;
    this.topCandidates.length = 0;
    for (let i = 0; i < maxLights; i++) {
      const pt = new THREE.PointLight(0xffffff, 0, 18, 1.8);
      pt.castShadow = false;
      pt.visible = true; // Never toggle visible — keeps NUM_POINT_LIGHTS constant forever
      pt.name = `PooledVfxLight_${i}`;
      scene.add(pt);
      this.realLights.push(pt);
      this.topCandidates.push({ proxy: null as unknown as PooledVfxLight, wx: 0, wy: 0, wz: 0, intensity: 0 });
    }
  }

  public detach(): void {
    if (this.scene) {
      for (let i = 0; i < this.realLights.length; i++) {
        this.scene.remove(this.realLights[i]);
      }
    }
    this.realLights.length = 0;
    this.topCandidates.length = 0;
    this.scene = null;
  }

  public register(proxy: PooledVfxLight): void {
    this.proxies.add(proxy);
  }

  public unregister(proxy: PooledVfxLight): void {
    this.proxies.delete(proxy);
  }

  public resetProxies(): void {
    for (const p of this.proxies) {
      p.intensity = 0;
    }
    for (let i = 0; i < this.realLights.length; i++) {
      this.realLights[i].intensity = 0;
    }
  }

  public sync(enabled: boolean): void {
    const count = this.realLights.length;
    if (count === 0 || !this.scene) return;

    if (!enabled || this.proxies.size === 0) {
      for (let i = 0; i < count; i++) {
        if (this.realLights[i].intensity !== 0) {
          this.realLights[i].intensity = 0;
        }
      }
      return;
    }

    const top = this.topCandidates;
    let filled = 0;

    for (const p of this.proxies) {
      if (p.disposed || !p.visible || p.intensity <= 0.02 || p.distance <= 0.01) continue;
      // Ensure proxy belongs to the currently attached scene (protects against leaked/orphaned groups)
      let node: THREE.Object3D | null = p;
      while (node.parent) node = node.parent;
      if (node !== this.scene) continue;

      if (filled < count || p.intensity > top[count - 1].intensity) {
        p.getWorldPosition(_worldPos);
        let insertIdx = filled < count ? filled : count - 1;
        if (filled < count) filled++;
        while (insertIdx > 0 && p.intensity > top[insertIdx - 1].intensity) {
          const dst = top[insertIdx];
          const src = top[insertIdx - 1];
          dst.proxy = src.proxy;
          dst.wx = src.wx;
          dst.wy = src.wy;
          dst.wz = src.wz;
          dst.intensity = src.intensity;
          insertIdx--;
        }
        const slot = top[insertIdx];
        slot.proxy = p;
        slot.wx = _worldPos.x;
        slot.wy = _worldPos.y;
        slot.wz = _worldPos.z;
        slot.intensity = p.intensity;
      }
    }

    for (let i = 0; i < count; i++) {
      const real = this.realLights[i];
      if (i < filled) {
        const s = top[i];
        real.position.set(s.wx, s.wy, s.wz);
        real.color.copy(s.proxy.color);
        real.intensity = s.proxy.intensity;
        real.distance = s.proxy.distance;
        real.decay = s.proxy.decay;
      } else if (real.intensity !== 0) {
        real.intensity = 0;
      }
    }
  }
}

export const vfxLightPool = new VfxLightPool();
