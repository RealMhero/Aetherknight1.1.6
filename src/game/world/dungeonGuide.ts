import * as THREE from 'three';

export interface GuideWaypoint {
  x: number;
  y: number;
  z: number;
}

/**
 * Exact center-line navigation waypoints through the 4x-area Demon Dungeon.
 * Every segment stays centered inside safe walkable slabs, stairs, corridors, and doorways.
 */
const DUNGEON_ROUTE_WAYPOINTS: readonly GuideWaypoint[] = [
  { x: -104.0, y: 2.4, z: -60.0 }, // 0: Room 1 stair top
  { x: -104.0, y: 1.2, z: -56.0 }, // 1: Room 1 stair mid
  { x: -104.0, y: 0.0, z: -52.0 }, // 2: Room 1 stair bottom
  { x: -104.0, y: 0.0, z: -40.0 }, // 3: Room 1 arena center
  { x: -80.0, y: 0.0, z: -40.0 },  // 4: Gate 0 (1 -> 2)
  { x: -74.0, y: 0.0, z: -40.0 },  // 5: Connector 1 -> 2
  { x: -38.0, y: 0.0, z: -40.0 },  // 6: Room 2 center
  { x: -8.0, y: 0.0, z: -40.0 },   // 7: Gate 1 (2 -> 3)
  { x: 22.0, y: 0.0, z: -40.0 },   // 8: Lava Chasm Bridge center
  { x: 52.0, y: 0.0, z: -40.0 },   // 9: Gate 2 (3 -> 4)
  { x: 84.0, y: 0.0, z: -40.0 },   // 10: Room 4 center
  { x: 84.0, y: 0.0, z: -24.0 },   // 11: Gate 3 (4 -> 5)
  { x: 84.0, y: 0.0, z: 4.0 },     // 12: Corridor 4 -> 5 corner
  { x: 20.0, y: 0.0, z: 4.0 },     // 13: Corridor 4 -> 5 straight
  { x: -40.0, y: 0.0, z: 4.0 },    // 14: Room 5 north entry
  { x: -40.0, y: 0.0, z: 36.0 },   // 15: Room 5 altar area
  { x: -40.0, y: 0.0, z: 52.0 },   // 16: Room 5 east approach
  { x: -8.0, y: 0.0, z: 52.0 },    // 17: Gate 4 (5 -> 6)
  { x: 22.0, y: 0.0, z: 52.0 },    // 18: Grand Bridge 5 -> 6
  { x: 64.0, y: 0.0, z: 52.0 },    // 19: Room 6 Throne Hall entry
  { x: 92.0, y: 0.0, z: 52.0 },    // 20: Boss arena center
];

/** Target waypoint index for advancing out of roomIndex (0..5) once its gate opens. */
const NEXT_ROOM_TARGET_WP: readonly number[] = [
  6,  // After clearing Room 1 -> guide to Room 2 center
  8,  // After clearing Room 2 -> guide to Lava Bridge center
  10, // After clearing Room 3 -> guide to Room 4 center
  14, // After clearing Room 4 -> guide around corner to Room 5 entry
  19, // After clearing Room 5 -> guide across Grand Bridge into Room 6
  20, // Inside Room 6 -> boss / chest arena center
];

/** Soft feathered translucent chevron texture (subtle, refined, never harsh/neon). */
function createSubtleChevronTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createLinearGradient(0, 14, 0, 114);
  grad.addColorStop(0, 'rgba(245, 224, 168, 0.0)');
  grad.addColorStop(0.28, 'rgba(245, 224, 168, 0.85)');
  grad.addColorStop(0.65, 'rgba(220, 190, 128, 0.45)');
  grad.addColorStop(1, 'rgba(200, 168, 108, 0.0)');

  ctx.strokeStyle = grad;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(22, 84);
  ctx.lineTo(64, 34);
  ctx.lineTo(106, 84);
  ctx.stroke();

  // Thin faint inner echo chevron for refined depth
  ctx.strokeStyle = 'rgba(255, 240, 196, 0.35)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(36, 98);
  ctx.lineTo(64, 64);
  ctx.lineTo(92, 98);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MARKER_COUNT = 12;
const MARKER_SPACING = 3.1;

/**
 * Subtle, flowing translucent floor chevron guide leading the player to the next room
 * (only visible when the room gate is open and the player should advance, or gently
 * pointing to the spawned Boss Treasure Chest).
 */
export class DemonDungeonFloorGuide {
  public readonly group = new THREE.Group();
  private readonly markers: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private readonly geo: THREE.PlaneGeometry;
  private readonly tex: THREE.CanvasTexture;
  private readonly pointsScratch: THREE.Vector3[] = [];
  private clock = 0;

  constructor(scene: THREE.Scene) {
    this.tex = createSubtleChevronTexture();
    this.geo = new THREE.PlaneGeometry(1.55, 1.55);
    this.geo.rotateX(-Math.PI / 2);

    for (let i = 0; i < MARKER_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.tex,
        color: 0xe6cfa0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.markers.push({ mesh, mat });
    }
    scene.add(this.group);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    roomIndex: number,
    gateIsOpen: boolean,
    customTarget: THREE.Vector3 | null,
    getSurfaceHeight: (x: number, z: number, refY?: number) => number,
  ): void {
    this.clock += dt;

    // Build path polyline depending on whether we are guiding to a custom target (chest)
    // or guiding out of a cleared room to the next room!
    this.pointsScratch.length = 0;

    if (customTarget) {
      const dist = Math.hypot(customTarget.x - playerPos.x, customTarget.z - playerPos.z);
      if (dist < 4.5) {
        this.hideAll();
        return;
      }
      this.pointsScratch.push(
        new THREE.Vector3(playerPos.x, playerPos.y, playerPos.z),
        new THREE.Vector3(customTarget.x, customTarget.y, customTarget.z),
      );
    } else if (roomIndex >= 0 && roomIndex < 5 && gateIsOpen) {
      const targetWpIdx = NEXT_ROOM_TARGET_WP[roomIndex];
      const startWpIdx = this.findNearestForwardWaypoint(playerPos.x, playerPos.z, targetWpIdx);
      this.pointsScratch.push(new THREE.Vector3(playerPos.x, playerPos.y, playerPos.z));
      for (let i = startWpIdx; i <= targetWpIdx; i++) {
        const wp = DUNGEON_ROUTE_WAYPOINTS[i];
        this.pointsScratch.push(new THREE.Vector3(wp.x, wp.y, wp.z));
      }
    } else {
      // Hide quietly during active room combat so floor stays clean and immersive
      this.hideAll();
      return;
    }

    // Compute cumulative polyline lengths
    const cumLen: number[] = [0];
    let totalLen = 0;
    for (let i = 1; i < this.pointsScratch.length; i++) {
      const prev = this.pointsScratch[i - 1];
      const curr = this.pointsScratch[i];
      totalLen += Math.hypot(curr.x - prev.x, curr.z - prev.z);
      cumLen.push(totalLen);
    }

    if (totalLen < 3.0) {
      this.hideAll();
      return;
    }

    // Place slim softly travelling chevrons ahead of the player
    const travelOffset = (this.clock * 2.15) % MARKER_SPACING;
    const baseColor = customTarget ? 0xf5d78e : 0x9cd9c4; // soft muted gold for chest, gentle jade-ivory for next room

    for (let i = 0; i < MARKER_COUNT; i++) {
      const { mesh, mat } = this.markers[i];
      const d = 2.4 + i * MARKER_SPACING + travelOffset;
      if (d > totalLen - 1.2) {
        mesh.visible = false;
        continue;
      }

      // Sample segment
      let seg = 0;
      while (seg < cumLen.length - 2 && cumLen[seg + 1] < d) {
        seg++;
      }
      const segStart = cumLen[seg];
      const segEnd = cumLen[seg + 1];
      const t = segEnd > segStart ? (d - segStart) / (segEnd - segStart) : 0;
      const a = this.pointsScratch[seg];
      const b = this.pointsScratch[seg + 1];
      const sx = a.x + (b.x - a.x) * t;
      const sz = a.z + (b.z - a.z) * t;
      const refY = a.y + (b.y - a.y) * t;
      const sy = getSurfaceHeight(sx, sz, refY);

      const dirX = b.x - a.x;
      const dirZ = b.z - a.z;
      const yaw = Math.atan2(dirX, dirZ);

      mesh.position.set(sx, sy + 0.075, sz);
      // Texture chevron points toward -Z in local plane space, so rotate + Math.PI to face forward along dir
      mesh.rotation.y = yaw + Math.PI;
      mesh.visible = true;

      // Subtle traveling pulse wave, fading smoothly near player & near far end
      const fadeIn = Math.min(1, (d - 2.0) / 3.5);
      const fadeOut = Math.min(1, (totalLen - d) / 6.0);
      const distFade = Math.max(0, 1 - i / (MARKER_COUNT * 1.05));
      const wave = 0.62 + 0.38 * Math.sin(this.clock * 2.8 - i * 0.72);
      mat.color.setHex(baseColor);
      mat.opacity = 0.3 * fadeIn * fadeOut * distFade * wave;
    }
  }

  private findNearestForwardWaypoint(px: number, pz: number, maxIdx: number): number {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i <= maxIdx; i++) {
      const wp = DUNGEON_ROUTE_WAYPOINTS[i];
      const d = Math.hypot(wp.x - px, wp.z - pz);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    // Step to the waypoint immediately after the closest one if player is already past/near it
    if (bestIdx < maxIdx) {
      const curr = DUNGEON_ROUTE_WAYPOINTS[bestIdx];
      const next = DUNGEON_ROUTE_WAYPOINTS[bestIdx + 1];
      const toNextX = next.x - curr.x;
      const toNextZ = next.z - curr.z;
      const fromCurrX = px - curr.x;
      const fromCurrZ = pz - curr.z;
      if (toNextX * fromCurrX + toNextZ * fromCurrZ > 0) {
        return bestIdx + 1;
      }
    }
    return bestIdx;
  }

  public hideAll(): void {
    for (let i = 0; i < this.markers.length; i++) {
      this.markers[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.hideAll();
    this.group.parent?.remove(this.group);
    this.geo.dispose();
    this.tex.dispose();
    for (const m of this.markers) {
      m.mat.dispose();
    }
    this.markers.length = 0;
  }
}
