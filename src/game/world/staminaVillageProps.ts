import * as THREE from 'three';
import type { TorchClusterController } from './torchEffect';
import type { TrackDisposableFn, WorldCollider } from './types';

export interface VillagePropMaterials {
  masonry: THREE.Material;
  slate: THREE.Material;
  cliff: THREE.Material;
  timber: THREE.Material;
  wood: THREE.Material;
  iron: THREE.Material;
  leafMat: THREE.Material;
  flowerGold: THREE.Material;
  flowerRed: THREE.Material;
  flowerCream: THREE.Material;
  bannerCloth?: THREE.Material;
}

export interface VillagePropPalette {
  carvedStone: THREE.MeshStandardMaterial;
  stoneTrim: THREE.MeshStandardMaterial;
  darkStone: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  clothRunner: THREE.MeshStandardMaterial;
  clothTrim: THREE.MeshStandardMaterial;
  parchment: THREE.MeshStandardMaterial;
  wax: THREE.MeshStandardMaterial;
  candleFlame: THREE.MeshStandardMaterial;
  manaGlow: THREE.MeshStandardMaterial;
  hempRope: THREE.MeshStandardMaterial;
  blossomPink: THREE.MeshStandardMaterial;
  blossomGold: THREE.MeshStandardMaterial;
  blossomCream: THREE.MeshStandardMaterial;
  mossMat: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  bushDark: THREE.MeshStandardMaterial;
  bushLight: THREE.MeshStandardMaterial;
}

export interface VillagePropKit {
  palette: VillagePropPalette;
  buildStoneBalustradeLine: (
    parent: THREE.Group,
    colliders: WorldCollider[],
    ax: number,
    az: number,
    bx: number,
    bz: number,
    yBase: number,
    options?: {
      gapCheck?: (wx: number, wz: number) => boolean;
      maxY?: number;
      pierSpacing?: number;
      withEndPiers?: boolean;
      torchCluster?: TorchClusterController;
      torchAtIndices?: number[];
    },
  ) => void;
  buildCarvedBrazierPillar: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    opts?: {
      scale?: number;
      torchCluster?: TorchClusterController;
      maxY?: number;
    },
  ) => THREE.Group;
  buildWoodenParkBench: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildTreasureChest: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildTerracottaJars: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildScrollTable: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildStoneAltarWithCandles: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildOfferingBowlPedestal: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildGuardianStatue: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildStoneColumn: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    opts?: { broken?: boolean; scale?: number; rotY?: number },
  ) => THREE.Group;
  buildIronCandelabra: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    scale?: number,
  ) => THREE.Group;
  buildRuneObelisk: (
    parent: THREE.Group,
    colliders: WorldCollider[] | null,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    scale?: number,
  ) => THREE.Group;
  buildFloweringBush: (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    opts?: { scale?: number; flowerColor?: 'pink' | 'gold' | 'cream' | 'none'; rotY?: number },
  ) => THREE.Group;
  buildRopeCatenary: (
    parent: THREE.Group,
    pA: THREE.Vector3,
    pB: THREE.Vector3,
    sag: number,
    radius?: number,
  ) => THREE.Mesh;
}

/**
 * Reusable high-detail composite 3D medieval props matching the Stamina Village reference pack:
 * carved stone balustrades, brazier pillars, oak benches, iron-banded chests, terracotta amphorae,
 * scribe scroll table, candlelit altar, offering pedestal, guardian statue, stone columns,
 * wrought-iron candelabra, rune obelisk, flowering bushes, and bridge hemp ropes.
 * All geometries & materials are created once and cleanly tracked for disposal.
 */
export function createVillagePropKit(
  mats: VillagePropMaterials,
  track: TrackDisposableFn,
  carvedStoneMap?: THREE.Texture,
  carvedStoneBump?: THREE.Texture,
): VillagePropKit {
  const palette: VillagePropPalette = {
    carvedStone: track(
      new THREE.MeshStandardMaterial({
        map: carvedStoneMap,
        bumpMap: carvedStoneBump,
        bumpScale: 0.22,
        color: 0xbcb3a3,
        roughness: 0.86,
        metalness: 0.04,
      }),
    ),
    stoneTrim: track(
      new THREE.MeshStandardMaterial({
        map: carvedStoneMap,
        bumpMap: carvedStoneBump,
        bumpScale: 0.16,
        color: 0xd0c7b7,
        roughness: 0.82,
        metalness: 0.05,
      }),
    ),
    darkStone: track(
      new THREE.MeshStandardMaterial({
        color: 0x6f695f,
        roughness: 0.9,
        metalness: 0.06,
      }),
    ),
    terracotta: track(
      new THREE.MeshStandardMaterial({
        color: 0xa66444,
        roughness: 0.78,
        metalness: 0.03,
      }),
    ),
    clothRunner: track(
      new THREE.MeshStandardMaterial({
        color: 0xcab99b,
        roughness: 0.92,
        metalness: 0.01,
      }),
    ),
    clothTrim: track(
      new THREE.MeshStandardMaterial({
        color: 0x8f342a,
        roughness: 0.88,
        metalness: 0.02,
      }),
    ),
    parchment: track(
      new THREE.MeshStandardMaterial({
        color: 0xe4d4b0,
        roughness: 0.86,
        metalness: 0.01,
      }),
    ),
    wax: track(
      new THREE.MeshStandardMaterial({
        color: 0xf4ead2,
        roughness: 0.62,
        metalness: 0.02,
      }),
    ),
    candleFlame: track(
      new THREE.MeshStandardMaterial({
        color: 0xfff0c2,
        emissive: 0xffa630,
        emissiveIntensity: 2.2,
        roughness: 0.18,
      }),
    ),
    manaGlow: track(
      new THREE.MeshStandardMaterial({
        color: 0xfff0be,
        emissive: 0xffc857,
        emissiveIntensity: 1.75,
        roughness: 0.2,
      }),
    ),
    hempRope: track(
      new THREE.MeshStandardMaterial({
        color: 0xb19568,
        roughness: 0.94,
        metalness: 0.01,
      }),
    ),
    blossomPink: track(new THREE.MeshStandardMaterial({ color: 0xdf98aa, roughness: 0.86 })),
    blossomGold: track(new THREE.MeshStandardMaterial({ color: 0xe6c768, roughness: 0.84 })),
    blossomCream: track(new THREE.MeshStandardMaterial({ color: 0xeee8db, roughness: 0.84 })),
    mossMat: track(new THREE.MeshStandardMaterial({ color: 0x5c7f43, roughness: 0.95 })),
    brass: track(new THREE.MeshStandardMaterial({ color: 0xc29c52, roughness: 0.36, metalness: 0.72 })),
    bushDark: track(new THREE.MeshStandardMaterial({ color: 0x334d28, roughness: 0.94 })),
    bushLight: track(new THREE.MeshStandardMaterial({ color: 0x456232, roughness: 0.92 })),
  };

  // Shared reusable geometries (allocated once)
  const balBaseGeo = track(new THREE.BoxGeometry(0.58, 0.18, 0.58));
  const balPierGeo = track(new THREE.BoxGeometry(0.46, 0.98, 0.46));
  const balCapGeo = track(new THREE.BoxGeometry(0.62, 0.14, 0.62));
  const balFinialGeo = track(new THREE.SphereGeometry(0.14, 8, 6));
  const balPostGeo = track(new THREE.CylinderGeometry(0.085, 0.105, 0.66, 8));
  const balCollarGeo = track(new THREE.BoxGeometry(0.22, 0.1, 0.22));

  const amphoraProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.14, 0.0),
    new THREE.Vector2(0.18, 0.12),
    new THREE.Vector2(0.27, 0.42),
    new THREE.Vector2(0.24, 0.66),
    new THREE.Vector2(0.11, 0.82),
    new THREE.Vector2(0.13, 0.96),
    new THREE.Vector2(0.16, 1.0),
    new THREE.Vector2(0.1, 1.0),
  ];
  const tallJarGeo = track(new THREE.LatheGeometry(amphoraProfile, 10));

  const widePotProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.16, 0.0),
    new THREE.Vector2(0.26, 0.16),
    new THREE.Vector2(0.32, 0.36),
    new THREE.Vector2(0.25, 0.56),
    new THREE.Vector2(0.16, 0.66),
    new THREE.Vector2(0.19, 0.72),
    new THREE.Vector2(0.14, 0.72),
  ];
  const wideJarGeo = track(new THREE.LatheGeometry(widePotProfile, 10));

  // Organic softly-undulated foliage mound (zero sharp polyhedral geometry)
  const bushLobeGeo = track(new THREE.SphereGeometry(0.42, 7, 5));
  const bPos = bushLobeGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const bx = bPos.getX(i);
    const by = bPos.getY(i);
    const bz = bPos.getZ(i);
    const wave = 1 + Math.sin(bx * 5.2 + bz * 4.4) * 0.1 + Math.cos(by * 6.0 - bx * 3.1) * 0.08;
    bPos.setXYZ(i, bx * wave, by * wave, bz * wave);
  }
  bushLobeGeo.computeVertexNormals();
  const blossomGeo = track(new THREE.SphereGeometry(0.052, 5, 4));
  const candleGeo = track(new THREE.CylinderGeometry(0.036, 0.042, 0.28, 6));
  const flameGeo = track(new THREE.ConeGeometry(0.038, 0.11, 5));
  const chestHandleGeo = track(new THREE.TorusGeometry(0.08, 0.018, 5, 8));

  const addCandle = (g: THREE.Group, x: number, y: number, z: number, heightScale = 1) => {
    const wax = new THREE.Mesh(candleGeo, palette.wax);
    wax.scale.y = heightScale;
    wax.position.set(x, y + 0.14 * heightScale, z);
    const fl = new THREE.Mesh(flameGeo, palette.candleFlame);
    fl.position.set(x, y + 0.28 * heightScale + 0.055, z);
    g.add(wax, fl);
  };

  // 1. Stone Balustrade Safety Railing (piers + curb + turned balusters + capped rail + colliders)
  const buildStoneBalustradeLine: VillagePropKit['buildStoneBalustradeLine'] = (
    parent,
    colliders,
    ax,
    az,
    bx,
    bz,
    yBase,
    options = {},
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) return;
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    const yaw = Math.atan2(dx, dz);
    const pierSpacing = options.pierSpacing ?? 3.6;
    const segs = Math.max(1, Math.round(len / pierSpacing));

    const placePier = (px: number, pz: number, isTorchPier: boolean) => {
      const pg = new THREE.Group();
      pg.position.set(px, yBase, pz);
      const b = new THREE.Mesh(balBaseGeo, palette.darkStone);
      b.position.y = 0.09;
      b.castShadow = true;
      b.receiveShadow = true;
      const shaft = new THREE.Mesh(balPierGeo, palette.carvedStone);
      shaft.position.y = 0.65;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const cap = new THREE.Mesh(balCapGeo, palette.stoneTrim);
      cap.position.y = 1.2;
      cap.castShadow = true;
      pg.add(b, shaft, cap);

      if (isTorchPier && options.torchCluster) {
        const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.12, 0.2, 8)), mats.iron);
        bowl.position.y = 1.37;
        pg.add(bowl);
        options.torchCluster.addSite({
          x: px,
          y: yBase + 1.54,
          z: pz,
          scale: 0.64,
          range: 13,
          baseIntensity: 8.5,
        });
      } else {
        const fin = new THREE.Mesh(balFinialGeo, palette.stoneTrim);
        fin.position.y = 1.38;
        fin.castShadow = true;
        pg.add(fin);
      }
      parent.add(pg);
    };

    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const px = THREE.MathUtils.lerp(ax, bx, f);
      const pz = THREE.MathUtils.lerp(az, bz, f);
      if (options.gapCheck && options.gapCheck(px, pz)) continue;
      if (i === 0 || i === segs) {
        if (options.withEndPiers !== false) {
          placePier(px, pz, Boolean(options.torchAtIndices?.includes(i)));
        }
      } else {
        placePier(px, pz, Boolean(options.torchAtIndices?.includes(i)));
      }
    }

    // Spans between adjacent piers
    for (let i = 0; i < segs; i++) {
      const sx = THREE.MathUtils.lerp(ax, bx, i / segs);
      const sz = THREE.MathUtils.lerp(az, bz, i / segs);
      const ex = THREE.MathUtils.lerp(ax, bx, (i + 1) / segs);
      const ez = THREE.MathUtils.lerp(az, bz, (i + 1) / segs);
      const mx = (sx + ex) * 0.5;
      const mz = (sz + ez) * 0.5;
      if (options.gapCheck && (options.gapCheck(mx, mz) || options.gapCheck(sx, sz) || options.gapCheck(ex, ez))) {
        continue;
      }
      const segLen = Math.hypot(ex - sx, ez - sz);

      const sg = new THREE.Group();
      sg.position.set(mx, yBase, mz);
      sg.rotation.y = yaw;

      // Low stone curb plinth
      const curb = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.24, segLen - 0.12)), palette.darkStone);
      curb.position.y = 0.12;
      curb.castShadow = true;
      curb.receiveShadow = true;
      // Top capped stone handrail
      const topRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.16, segLen - 0.08)), palette.stoneTrim);
      topRail.position.y = 1.02;
      topRail.castShadow = true;
      topRail.receiveShadow = true;
      sg.add(curb, topRail);

      // Individual turned stone balusters
      const balCount = Math.max(2, Math.floor((segLen - 0.6) / 0.52));
      for (let b = 0; b < balCount; b++) {
        const bf = (b + 0.5) / balCount - 0.5;
        const bzLocal = bf * (segLen - 0.58);
        const col = new THREE.Mesh(balPostGeo, palette.carvedStone);
        col.position.set(0, 0.58, bzLocal);
        col.castShadow = false;
        const collar = new THREE.Mesh(balCollarGeo, palette.stoneTrim);
        collar.position.set(0, 0.58, bzLocal);
        sg.add(col, collar);
      }
      parent.add(sg);

      // Continuous tight collision circles along the balustrade edge so players CANNOT fall off!
      const cSteps = Math.max(2, Math.ceil(segLen / 0.85));
      for (let c = 0; c <= cSteps; c++) {
        const cf = c / cSteps;
        colliders.push({
          x: THREE.MathUtils.lerp(sx, ex, cf),
          z: THREE.MathUtils.lerp(sz, ez, cf),
          radius: 0.44,
          maxY: options.maxY ?? yBase + 4.5,
        });
      }
    }
  };

  // 2. Carved Stone Brazier Pillar
  const buildCarvedBrazierPillar: VillagePropKit['buildCarvedBrazierPillar'] = (
    parent,
    colliders,
    x,
    y,
    z,
    opts = {},
  ) => {
    const s = opts.scale ?? 1.0;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);

    const plinth1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 0.16, 0.96)), palette.darkStone);
    plinth1.position.y = 0.08;
    plinth1.castShadow = false;
    plinth1.receiveShadow = true;
    const plinth2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.18, 0.76)), palette.carvedStone);
    plinth2.position.y = 0.25;
    plinth2.castShadow = false;
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.32, 1.32, 4)), palette.carvedStone);
    shaft.rotation.y = Math.PI * 0.25;
    shaft.position.y = 1.0;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    const capital = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.18, 0.68)), palette.stoneTrim);
    capital.position.y = 1.72;
    capital.castShadow = false;
    const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.46, 0.22, 0.28, 8)), palette.darkStone);
    bowl.position.y = 1.94;
    bowl.castShadow = false;
    const ember = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.24, 0.12, 6)), palette.candleFlame);
    ember.position.y = 2.04;
    g.add(plinth1, plinth2, shaft, capital, bowl, ember);

    if (opts.torchCluster) {
      opts.torchCluster.addSite({
        x,
        y: y + 2.18 * s,
        z,
        scale: 0.78 * s,
        range: 15,
        baseIntensity: 10.5,
      });
    }
    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.56 * s, maxY: opts.maxY ?? y + 3.8 });
    }
    return g;
  };

  // 3. Carved Wooden Park Bench
  const buildWoodenParkBench: VillagePropKit['buildWoodenParkBench'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    // Seat planks
    for (const sz of [-0.16, 0.04, 0.22]) {
      const plank = new THREE.Mesh(track(new THREE.BoxGeometry(1.88, 0.06, 0.16)), mats.wood);
      plank.position.set(0, 0.46, sz);
      plank.castShadow = false;
      plank.receiveShadow = true;
      g.add(plank);
    }
    // Backrest angled slats
    for (const by of [0.76, 0.96]) {
      const slat = new THREE.Mesh(track(new THREE.BoxGeometry(1.88, 0.16, 0.055)), mats.wood);
      slat.position.set(0, by, -0.27 - (by - 0.76) * 0.18);
      slat.rotation.x = -0.18;
      slat.castShadow = false;
      g.add(slat);
    }
    // Legs, cross braces & armrests
    for (const side of [-0.82, 0.82]) {
      const fLeg = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.68, 0.11)), mats.timber);
      fLeg.position.set(side, 0.34, 0.22);
      fLeg.castShadow = false;
      const bLeg = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 1.06, 0.11)), mats.timber);
      bLeg.position.set(side, 0.52, -0.24);
      bLeg.rotation.x = -0.12;
      bLeg.castShadow = false;
      const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.07, 0.58)), mats.timber);
      arm.position.set(side, 0.68, 0.0);
      arm.castShadow = false;
      const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.08, 0.52)), mats.timber);
      rail.position.set(side, 0.22, -0.02);
      g.add(fLeg, bLeg, arm, rail);
    }
    const stretcher = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.07, 0.08)), mats.timber);
    stretcher.position.set(0, 0.22, -0.02);
    g.add(stretcher);

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.72 * scale, maxY: y + 1.8 });
    }
    return g;
  };

  // 4. Banded Oak-and-Iron Treasure Chest
  const buildTreasureChest: VillagePropKit['buildTreasureChest'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.16, 0.52, 0.74)), mats.wood);
    body.position.y = 0.26;
    body.castShadow = true;
    body.receiveShadow = true;
    const lid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.37, 0.37, 1.16, 10, 1, false, 0, Math.PI)), mats.wood);
    lid.rotation.z = Math.PI * 0.5;
    lid.rotation.x = Math.PI * 0.5;
    lid.position.y = 0.52;
    lid.castShadow = false;
    g.add(body, lid);

    // Iron straps
    for (const sx of [-0.46, 0, 0.46]) {
      const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.56, 0.78)), mats.iron);
      strap.position.set(sx, 0.28, 0);
      const lidBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.38, 0.032, 6, 12, Math.PI)), mats.iron);
      lidBand.rotation.y = Math.PI * 0.5;
      lidBand.position.set(sx, 0.52, 0);
      g.add(strap, lidBand);
    }
    // Front padlock & clasp
    const clasp = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.22, 0.06)), mats.iron);
    clasp.position.set(0, 0.46, 0.39);
    const lock = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.14, 0.05)), palette.brass);
    lock.position.set(0, 0.38, 0.42);
    g.add(clasp, lock);

    // Side ring handles
    for (const side of [-0.6, 0.6]) {
      const ring = new THREE.Mesh(chestHandleGeo, mats.iron);
      ring.rotation.y = Math.PI * 0.5;
      ring.position.set(side, 0.34, 0);
      g.add(ring);
    }
    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.6 * scale, maxY: y + 1.4 });
    }
    return g;
  };

  // 5. Terracotta Amphora / Clay Jar Pair
  const buildTerracottaJars: VillagePropKit['buildTerracottaJars'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const tall = new THREE.Mesh(tallJarGeo, palette.terracotta);
    tall.position.set(-0.22, 0, 0);
    tall.castShadow = true;
    tall.receiveShadow = true;
    g.add(tall);

    // Twin curved handles on tall amphora
    for (const side of [-1, 1]) {
      const hCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.22 + side * 0.13, 0.88, 0),
        new THREE.Vector3(-0.22 + side * 0.28, 0.78, 0),
        new THREE.Vector3(-0.22 + side * 0.22, 0.58, 0),
      ]);
      const hMesh = new THREE.Mesh(track(new THREE.TubeGeometry(hCurve, 8, 0.025, 6, false)), palette.terracotta);
      g.add(hMesh);
    }

    // Companion wide clay jar
    const wide = new THREE.Mesh(wideJarGeo, palette.terracotta);
    wide.position.set(0.32, 0, 0.18);
    wide.castShadow = true;
    wide.receiveShadow = true;
    g.add(wide);

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.48 * scale, maxY: y + 1.4 });
    }
    return g;
  };

  // 6. Wooden Scribe / Scroll Table
  const buildScrollTable: VillagePropKit['buildScrollTable'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const top = new THREE.Mesh(track(new THREE.BoxGeometry(2.15, 0.12, 1.02)), mats.wood);
    top.position.y = 0.82;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    // Iron corner bands
    for (const sx of [-1.04, 1.04]) {
      const band = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.14, 1.05)), mats.iron);
      band.position.set(sx, 0.82, 0);
      g.add(band);
    }
    // Trestle legs & center stretcher
    for (const lx of [-0.76, 0.76]) {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.76, 0.72)), mats.timber);
      leg.position.set(lx, 0.38, 0);
      leg.castShadow = false;
      const foot = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.12, 0.94)), mats.timber);
      foot.position.set(lx, 0.06, 0);
      foot.castShadow = false;
      g.add(leg, foot);
    }
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 0.12, 0.14)), mats.timber);
    bar.position.set(0, 0.28, 0);
    g.add(bar);

    // Parchment scrolls, mortar bowl & clay cup resting cleanly on table top (y=0.88)
    const sheet = new THREE.Mesh(track(new THREE.BoxGeometry(0.66, 0.015, 0.44)), palette.parchment);
    sheet.position.set(0.18, 0.89, 0.04);
    sheet.rotation.y = 0.14;
    const roll1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, 0.48, 8)), palette.parchment);
    roll1.rotation.x = Math.PI * 0.5;
    roll1.position.set(-0.14, 0.92, 0.08);
    const roll2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.042, 0.42, 8)), palette.parchment);
    roll2.rotation.x = Math.PI * 0.5;
    roll2.rotation.y = -0.35;
    roll2.position.set(0.68, 0.92, -0.08);
    const mortar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.1, 0.16, 10)), palette.carvedStone);
    mortar.position.set(-0.62, 0.96, -0.08);
    const pestle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.036, 0.28, 6)), palette.stoneTrim);
    pestle.position.set(-0.68, 1.06, -0.1);
    pestle.rotation.z = 0.55;
    const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.058, 0.14, 8)), palette.terracotta);
    cup.position.set(0.32, 0.95, -0.26);
    g.add(sheet, roll1, roll2, mortar, pestle, cup);

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.9 * scale, maxY: y + 1.6 });
    }
    return g;
  };

  // 7. Carved Stone Altar with Draped Cloth Runner & Lit Candles
  const buildStoneAltarWithCandles: VillagePropKit['buildStoneAltarWithCandles'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(2.38, 0.24, 1.18)), palette.darkStone);
    base.position.y = 0.12;
    base.castShadow = true;
    base.receiveShadow = true;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(2.04, 0.72, 0.88)), palette.carvedStone);
    body.position.y = 0.58;
    body.castShadow = true;
    body.receiveShadow = true;
    const top = new THREE.Mesh(track(new THREE.BoxGeometry(2.34, 0.18, 1.16)), palette.stoneTrim);
    top.position.y = 1.02;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(base, body, top);

    // Cloth runner draped cleanly over center top and front/back faces
    const runnerTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.025, 1.19)), palette.clothRunner);
    runnerTop.position.set(0.18, 1.12, 0);
    const runnerDropF = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.52, 0.025)), palette.clothRunner);
    runnerDropF.position.set(0.18, 0.86, 0.59);
    const trimF = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.06, 0.03)), palette.clothTrim);
    trimF.position.set(0.18, 0.63, 0.595);
    g.add(runnerTop, runnerDropF, trimF);

    addCandle(g, -0.78, 1.11, 0.12, 1.15);
    addCandle(g, -0.62, 1.11, 0.26, 0.78);
    addCandle(g, 0.64, 1.11, 0.06, 1.25);
    addCandle(g, 0.82, 1.11, 0.22, 0.86);

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.95 * scale, maxY: y + 1.8 });
    }
    return g;
  };

  // 8. Carved Stone Offering Bowl Pedestal
  const buildOfferingBowlPedestal: VillagePropKit['buildOfferingBowlPedestal'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const b1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.36, 0.22, 1.36)), palette.darkStone);
    b1.position.y = 0.11;
    b1.castShadow = false;
    b1.receiveShadow = true;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.72, 1.06)), palette.carvedStone);
    body.position.y = 0.58;
    body.castShadow = false;
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(1.26, 0.18, 1.26)), palette.stoneTrim);
    cap.position.y = 1.02;
    cap.castShadow = false;
    const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.4, 0.22, 0.24, 10)), palette.darkStone);
    bowl.position.y = 1.22;
    bowl.castShadow = false;
    const glow = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12)), palette.manaGlow);
    glow.position.y = 1.32;
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.36, 0.028, 6, 14)), palette.brass);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 1.32;
    g.add(b1, body, cap, bowl, glow, ring);

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.76 * scale, maxY: y + 2.0 });
    }
    return g;
  };

  // 9. Carved Stone Guardian Statue on Stepped Plinth
  const buildGuardianStatue: VillagePropKit['buildGuardianStatue'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    // Stepped stone pedestal
    const p1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.2, 1.18)), palette.darkStone);
    p1.position.y = 0.1;
    p1.castShadow = true;
    p1.receiveShadow = true;
    const p2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 0.78, 0.96)), palette.carvedStone);
    p2.position.y = 0.58;
    p2.castShadow = true;
    const p3 = new THREE.Mesh(track(new THREE.BoxGeometry(1.08, 0.16, 1.08)), palette.stoneTrim);
    p3.position.y = 1.04;
    p3.castShadow = true;

    // Stylized seated stone guardian sculpture
    const legs = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.54, 0.62)), palette.carvedStone);
    legs.position.set(0, 1.38, 0.04);
    legs.castShadow = true;
    const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.62, 0.44)), palette.carvedStone);
    torso.position.set(0, 1.88, -0.02);
    torso.castShadow = true;
    const shield = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10)), palette.stoneTrim);
    shield.rotation.x = Math.PI * 0.5;
    shield.position.set(0, 1.62, 0.3);
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.42, 0.4)), palette.stoneTrim);
    head.position.set(0, 2.38, 0.0);
    head.castShadow = true;
    const crest = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 8, 1, false, 0, Math.PI)), palette.carvedStone);
    crest.rotation.z = Math.PI * 0.5;
    crest.rotation.y = Math.PI * 0.5;
    crest.position.set(0, 2.48, -0.08);
    crest.castShadow = true;
    g.add(p1, p2, p3, legs, torso, shield, head, crest);

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.72 * scale, maxY: y + 3.4 });
    }
    return g;
  };

  // 10. Tall or Broken Carved Stone Column
  const buildStoneColumn: VillagePropKit['buildStoneColumn'] = (
    parent,
    colliders,
    x,
    y,
    z,
    opts = {},
  ) => {
    const s = opts.scale ?? 1.0;
    const broken = Boolean(opts.broken);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = opts.rotY ?? 0;
    g.scale.setScalar(s);

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.22, 0.92)), palette.darkStone);
    base.position.y = 0.11;
    base.castShadow = true;
    base.receiveShadow = true;
    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.22, 0.76)), palette.stoneTrim);
    plinth.position.y = 0.32;
    g.add(base, plinth);

    const blocks = broken ? 2 : 4;
    for (let i = 0; i < blocks; i++) {
      const h = broken && i === 1 ? 0.58 : 0.76;
      const b = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, h, 0.56)), palette.carvedStone);
      b.position.y = 0.43 + i * 0.78 + h * 0.5;
      b.rotation.y = (i % 2) * 0.04;
      b.castShadow = true;
      b.receiveShadow = true;
      if (broken && i === 1) {
        b.rotation.z = 0.14;
      }
      g.add(b);
    }
    if (!broken) {
      const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.84, 0.26, 0.84)), palette.stoneTrim);
      cap.position.y = 0.43 + blocks * 0.78 + 0.12;
      cap.castShadow = true;
      g.add(cap);
    }
    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.55 * s, maxY: y + 4.0 * s });
    }
    return g;
  };

  // 11. Wrought-Iron Standing Candelabra (tripod base + curved arms + 5 lit candles)
  const buildIronCandelabra: VillagePropKit['buildIronCandelabra'] = (
    parent,
    colliders,
    x,
    y,
    z,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);

    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.44, 0.055)), mats.iron);
      leg.position.set(Math.cos(ang) * 0.16, 0.18, Math.sin(ang) * 0.16);
      leg.rotation.set(Math.sin(ang) * 0.65, 0, -Math.cos(ang) * 0.65);
      leg.castShadow = false;
      g.add(leg);
    }
    const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.045, 1.56, 6)), mats.iron);
    stem.position.y = 1.06;
    stem.castShadow = false;
    const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.075, 6, 5)), mats.iron);
    knob.position.y = 0.92;
    g.add(stem, knob);

    addCandle(g, 0, 1.84, 0, 1.05);
    for (let i = 0; i < 2; i++) {
      const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.032, 0.032)), mats.iron);
      bar.position.y = 1.58;
      bar.rotation.y = i * Math.PI * 0.5 + Math.PI * 0.25;
      g.add(bar);
    }
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const ax = Math.cos(ang) * 0.32;
      const az = Math.sin(ang) * 0.32;
      const saucer = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.048, 0.03, 6)), mats.iron);
      saucer.position.set(ax, 1.62, az);
      g.add(saucer);
      addCandle(g, ax, 1.63, az, 0.72);
    }

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.36 * scale, maxY: y + 2.4 });
    }
    return g;
  };

  // 12. Carved Stone Rune Obelisk (smooth stone medallion relief, no sharp octahedron)
  const buildRuneObelisk: VillagePropKit['buildRuneObelisk'] = (
    parent,
    colliders,
    x,
    y,
    z,
    rotY = 0,
    scale = 1,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.3, 1.02)), palette.darkStone);
    plinth.position.y = 0.15;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.48, 2.05, 6)), palette.carvedStone);
    shaft.scale.set(1.0, 1.0, 0.72);
    shaft.position.y = 1.28;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    const peak = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 0.56, 6)), palette.stoneTrim);
    peak.scale.set(1.0, 1.0, 0.72);
    peak.position.y = 2.58;
    peak.castShadow = true;

    const rune = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 8, 6)), palette.manaGlow);
    rune.scale.set(0.85, 1.15, 0.36);
    rune.position.set(0, 1.56, 0.28);
    g.add(plinth, shaft, peak, rune);

    parent.add(g);
    if (colliders) {
      colliders.push({ x, z, radius: 0.65 * scale, maxY: y + 3.4 });
    }
    return g;
  };

  // 13. Flowering Layered Garden Bush (soft rounded foliage + blossoms!)
  const buildFloweringBush: VillagePropKit['buildFloweringBush'] = (
    parent,
    x,
    y,
    z,
    opts = {},
  ) => {
    const s = opts.scale ?? 1.0;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = opts.rotY ?? 0;
    g.scale.setScalar(s);

    const lobes: Array<[number, number, number, number, THREE.Material]> = [
      [0, 0.34, 0, 1.05, palette.bushDark],
      [-0.34, 0.26, 0.16, 0.78, palette.bushLight],
      [0.36, 0.24, -0.1, 0.76, palette.bushLight],
      [0.08, 0.44, -0.18, 0.72, mats.leafMat],
    ];
    for (const [lx, ly, lz, ls, lMat] of lobes) {
      const m = new THREE.Mesh(bushLobeGeo, lMat);
      m.position.set(lx, ly, lz);
      m.scale.set(ls * 1.15, ls * 0.76, ls * 1.05);
      m.castShadow = false;
      m.receiveShadow = true;
      g.add(m);
    }

    const fc = opts.flowerColor ?? 'pink';
    if (fc !== 'none') {
      const fMat =
        fc === 'gold'
          ? palette.blossomGold
          : fc === 'cream'
            ? palette.blossomCream
            : palette.blossomPink;
      const dots: ReadonlyArray<[number, number, number]> = [
        [-0.3, 0.48, 0.32],
        [0.08, 0.64, 0.18],
        [0.38, 0.42, 0.22],
        [-0.14, 0.62, -0.22],
        [0.24, 0.56, -0.28],
        [-0.48, 0.36, 0.04],
      ];
      for (const [fx, fy, fz] of dots) {
        const dot = new THREE.Mesh(blossomGeo, fMat);
        dot.position.set(fx, fy, fz);
        g.add(dot);
      }
    }
    parent.add(g);
    return g;
  };

  // 14. Swagged Hemp Rope Catenary (for wooden bridges & docks)
  const buildRopeCatenary: VillagePropKit['buildRopeCatenary'] = (
    parent,
    pA,
    pB,
    sag,
    radius = 0.045,
  ) => {
    const mid = pA.clone().lerp(pB, 0.5);
    mid.y -= sag;
    const q1 = pA.clone().lerp(pB, 0.25);
    q1.y -= sag * 0.76;
    const q3 = pA.clone().lerp(pB, 0.75);
    q3.y -= sag * 0.76;
    const curve = new THREE.CatmullRomCurve3([pA, q1, mid, q3, pB]);
    const mesh = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 10, radius, 5, false)), palette.hempRope);
    mesh.castShadow = false;
    parent.add(mesh);
    return mesh;
  };

  return {
    palette,
    buildStoneBalustradeLine,
    buildCarvedBrazierPillar,
    buildWoodenParkBench,
    buildTreasureChest,
    buildTerracottaJars,
    buildScrollTable,
    buildStoneAltarWithCandles,
    buildOfferingBowlPedestal,
    buildGuardianStatue,
    buildStoneColumn,
    buildIronCandelabra,
    buildRuneObelisk,
    buildFloweringBush,
    buildRopeCatenary,
  };
}
