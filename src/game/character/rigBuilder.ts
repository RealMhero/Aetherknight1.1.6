import * as THREE from 'three';
import type { ProceduralTexturePack } from '../textures';
import {
  buildBodyElectricRibbon,
  buildBowCurveLightningRibbon,
  buildCircleLightningRibbon,
  buildCrescentRibbonGeo,
  buildCurvedBowAuraMeshGroup,
  buildLightningRibbon,
  createAuraVeilShaderMaterial,
  createArmorPlus15AuraMaterials,
  createBladeAuraShaderMaterial,
  createButterflyAuraShaderMaterial,
  createCurvedBowGlowShaderMaterial,
  createGripLightningRingMaterial,
  createHeaterShieldShape,
  createSlashShaderMaterial,
  createSoftBowMistMaterial,
  createThrustConeShaderMaterial,
  createTransformBeamShaderMaterial,
  createWhiteWeaponGlowShaderMaterial,
  createWolfShadowCylinderMaterial,
  createWolfShadowPlumeMaterial,
} from './geometry';
import {
  ASSASSIN_DAGGER_GRIP_CONFIG,
  type BodyElectricSlot,
  type BowCurveLightningSlot,
  type CharacterBuildResult,
  type CircleLightningSlot,
  type LightningRibbonSlot,
  type WolfRisingPlumeSlot,
} from './types';

export function buildCharacterRig(
  group: THREE.Group,
  textures: ProceduralTexturePack,
): CharacterBuildResult {
  const disposables: Array<{ dispose: () => void }> = [];
  const baseSwordMeshes: THREE.Object3D[] = [];
  const leftBaseSwordMeshes: THREE.Object3D[] = [];
  const seraphicSwordMeshes: THREE.Object3D[] = [];
  const seraphicProceduralSwordMeshes: THREE.Object3D[] = [];
  const baseBowMeshes: THREE.Object3D[] = [];
  const seraphicBowMeshes: THREE.Object3D[] = [];
  const seraphicProceduralBowMeshes: THREE.Object3D[] = [];
  const baseOrbMeshes: THREE.Object3D[] = [];
  const seraphicOrbMeshes: THREE.Object3D[] = [];
  const leftSeraphicOrbMeshes: THREE.Object3D[] = [];
  const seraphicProceduralOrbMeshes: THREE.Object3D[] = [];
  const leftSeraphicProceduralOrbMeshes: THREE.Object3D[] = [];
  const lightningRibbons: LightningRibbonSlot[] = [];
  const circleLightningRibbons: CircleLightningSlot[] = [];
  const handLightningRightSlots: CircleLightningSlot[] = [];
  const handLightningLeftSlots: CircleLightningSlot[] = [];
  const orbHandLightningRightSlots: CircleLightningSlot[] = [];
  const orbHandLightningLeftSlots: CircleLightningSlot[] = [];
  const baseSwordLightningSlots: LightningRibbonSlot[] = [];
  const leftBaseSwordLightningSlots: LightningRibbonSlot[] = [];
  const baseBowLightningSlots: CircleLightningSlot[] = [];
  const bowCurveLightningSlots: BowCurveLightningSlot[] = [];
  const baseOrbLightningSlots: CircleLightningSlot[] = [];
  const leftBaseOrbLightningSlots: CircleLightningSlot[] = [];
  const seraphOrbLightningSlots: CircleLightningSlot[] = [];
  const leftSeraphOrbLightningSlots: CircleLightningSlot[] = [];
  const baseDaggerMeshes: THREE.Object3D[] = [];
  const leftBaseDaggerMeshes: THREE.Object3D[] = [];
  const baseDaggerLightningSlots: LightningRibbonSlot[] = [];
  const leftBaseDaggerLightningSlots: LightningRibbonSlot[] = [];
  const assTransformProceduralSwordMeshes: THREE.Object3D[] = [];
  const assTransformSwordLightningSlotsRight: LightningRibbonSlot[] = [];
  const assTransformSwordLightningSlotsLeft: LightningRibbonSlot[] = [];
  const wolfShadowElectricSlots: BodyElectricSlot[] = [];
  const wolfRisingPlumes: WolfRisingPlumeSlot[] = [];

  const featherWindUniforms = {
    uTime: { value: 0 },
    uWingFlow: { value: 1 },
  };

  // Shared weapon & seraphic weapon PBR materials
  const darkSteelMat = new THREE.MeshStandardMaterial({
    map: textures.armorSteel,
    color: 0x6f7782,
    roughness: 0.36,
    metalness: 0.78,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb88b4a,
    roughness: 0.32,
    metalness: 0.84,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x633e26,
    roughness: 0.76,
    metalness: 0.06,
  });
  const shieldWoodMat = new THREE.MeshStandardMaterial({
    map: textures.shieldWood,
    color: 0x9e714c,
    roughness: 0.78,
    metalness: 0.05,
  });
  const shieldFaceMat = new THREE.MeshStandardMaterial({
    map: textures.shieldFiligree,
    color: 0x9099a4,
    roughness: 0.34,
    metalness: 0.76,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3eb,
    roughness: 0.16,
    metalness: 0.94,
  });

  const swordBladeMat = bladeMat.clone();
  const swordGuardMat = bronzeMat.clone();
  const shieldBodyMat = shieldFaceMat.clone();
  const bowStaveMat = shieldWoodMat.clone();
  const bowTrimMat = bronzeMat.clone();

  const seraphSilverMat = new THREE.MeshPhysicalMaterial({
    map: textures.armorSteel,
    bumpMap: textures.armorBump,
    bumpScale: 0.05,
    color: 0xe6edf6,
    roughness: 0.2,
    metalness: 0.88,
    clearcoat: 0.45,
    clearcoatRoughness: 0.14,
  });
  const seraphGoldMat = new THREE.MeshPhysicalMaterial({
    color: 0xe9bf5e,
    roughness: 0.22,
    metalness: 0.9,
    clearcoat: 0.36,
  });
  const seraphGemMat = new THREE.MeshStandardMaterial({
    color: 0x93e5ff,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.9,
    roughness: 0.14,
    metalness: 0.2,
  });
  const seraphStrapMat = new THREE.MeshStandardMaterial({
    color: 0x5a3822,
    roughness: 0.74,
    metalness: 0.06,
  });

  const slashTrailMat = createSlashShaderMaterial();
  const bashTrailMat = createThrustConeShaderMaterial();

  disposables.push(
    darkSteelMat,
    bronzeMat,
    leatherMat,
    shieldWoodMat,
    shieldFaceMat,
    bladeMat,
    swordBladeMat,
    swordGuardMat,
    shieldBodyMat,
    bowStaveMat,
    bowTrimMat,
    seraphSilverMat,
    seraphGoldMat,
    seraphGemMat,
    seraphStrapMat,
    slashTrailMat,
    bashTrailMat,
  );

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  // Contact shadow grounding disc at feet
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.3, 1.3));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.56,
  });
  disposables.push(shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  group.add(contactShadow);

  // =========================================================================
  // SKELETAL TRANSFORM HIERARCHY (Drives GLB SkinnedMeshes + Weapon Sockets)
  // =========================================================================
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.94, 0);
  group.add(pelvis);

  const leftTasset = new THREE.Group();
  leftTasset.position.set(-0.188, 0.095, 0.01);
  pelvis.add(leftTasset);

  const rightTasset = new THREE.Group();
  rightTasset.position.set(0.188, 0.095, 0.01);
  pelvis.add(rightTasset);

  const waist = new THREE.Group();
  waist.position.set(0, 0.14, 0);
  pelvis.add(waist);

  const chest = new THREE.Group();
  chest.position.set(0, 0.2, 0);
  waist.add(chest);

  const capeUpper = new THREE.Group();
  capeUpper.position.set(0, 0.272, -0.184);
  chest.add(capeUpper);
  const capeMid = new THREE.Group();
  capeMid.position.set(0, -0.34, -0.01);
  capeUpper.add(capeMid);
  const capeLower = new THREE.Group();
  capeLower.position.set(0, -0.36, 0);
  capeMid.add(capeLower);

  const neck = new THREE.Group();
  neck.position.set(0, 0.305, 0.005);
  chest.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.092, 0.01);
  neck.add(head);

  const buildArmSocket = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.240, 0.180, -0.010);
    chest.add(shoulder);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.265, 0);
    shoulder.add(elbow);

    const wrist = new THREE.Group();
    wrist.position.set(0, -0.350, 0.025);
    elbow.add(wrist);

    const fingers = new THREE.Group();
    fingers.position.set(0, -0.082, 0.004);
    wrist.add(fingers);

    const thumb = new THREE.Group();
    thumb.position.set(side * -0.012, -0.048, 0.032);
    wrist.add(thumb);

    return { shoulder, elbow, wrist, fingers, thumb };
  };

  const leftArm = buildArmSocket(-1);
  const rightArm = buildArmSocket(1);

  const buildLegSocket = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.104, -0.02, 0);
    pelvis.add(hip);

    const knee = new THREE.Group();
    knee.position.set(0, -0.46, 0);
    hip.add(knee);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.40, 0);
    knee.add(ankle);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLegSocket(-1);
  const rightLeg = buildLegSocket(1);

  // Articulated 3-segment wing control hierarchy (drives flyaura-v1 SkinnedMesh bones)
  const buildWingChain = (side: -1 | 1) => {
    const wingRoot = new THREE.Group();
    wingRoot.position.set(side * 0.042, 0.035, -0.105);
    chest.add(wingRoot);

    const wingMid = new THREE.Group();
    wingMid.position.set(side * 0.34, 0.16, -0.01);
    wingRoot.add(wingMid);

    const wingTip = new THREE.Group();
    wingTip.position.set(side * 0.35, 0.06, 0);
    wingMid.add(wingTip);

    return { wingRoot, wingMid, wingTip };
  };
  const leftWing = buildWingChain(-1);
  const rightWing = buildWingChain(1);

  // =========================================================================
  // WEAPONS: BROADSWORD & HEATER SHIELD
  // =========================================================================
  const swordGroup = new THREE.Group();
  swordGroup.position.set(-0.022, -0.044, 0.006);
  swordGroup.rotation.set(Math.PI * 0.695, 0, -0.05);
  rightArm.wrist.add(swordGroup);

  const swordGrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.21, 10)), leatherMat);
  swordGrip.position.y = -0.04;
  swordGroup.add(swordGrip);

  const pommel = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.028, 0)), swordGuardMat);
  pommel.position.y = -0.155;
  swordGroup.add(pommel);

  const crossguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.026, 0.21)), swordGuardMat);
  crossguard.position.y = 0.068;
  swordGroup.add(crossguard);
  for (const qz of [-0.105, 0.105]) {
    const quillon = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.016, 0.045, 6)), swordGuardMat);
    quillon.position.set(0, 0.078, qz);
    quillon.rotation.x = qz > 0 ? 0.65 : -0.65;
    swordGroup.add(quillon);
  }

  const bladeMain = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.011, 0.72, 0.056)), swordBladeMat);
  bladeMain.position.y = 0.443;
  bladeMain.castShadow = true;
  swordGroup.add(bladeMain);

  const fuller = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.56, 0.014)), darkSteelMat);
  fuller.position.y = 0.378;
  swordGroup.add(fuller);

  const bladeTip = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.032, 0.16, 4)), swordBladeMat);
  bladeTip.scale.set(0.32, 1, 1.0);
  bladeTip.position.y = 0.878;
  bladeTip.castShadow = true;
  swordGroup.add(bladeTip);

  for (const child of swordGroup.children) {
    baseSwordMeshes.push(child);
  }

  const slashCrescentGeo = trackGeo(buildCrescentRibbonGeo(0.78, 1.26, Math.PI * 0.96, 64, 8));
  const spinCrescentGeo = trackGeo(buildCrescentRibbonGeo(0.84, 1.38, Math.PI * 1.66, 84, 8));
  const slashTrailMesh = new THREE.Mesh(slashCrescentGeo, slashTrailMat);
  slashTrailMesh.position.set(0, 1.26, 0.35);
  slashTrailMesh.rotation.x = Math.PI * 0.5;
  slashTrailMesh.frustumCulled = false;
  group.add(slashTrailMesh);

  const leftSlashTrailMat = createSlashShaderMaterial();
  disposables.push(leftSlashTrailMat);
  const leftSlashTrailMesh = new THREE.Mesh(slashCrescentGeo, leftSlashTrailMat);
  leftSlashTrailMesh.position.set(0, 1.26, 0.35);
  leftSlashTrailMesh.rotation.x = Math.PI * 0.5;
  leftSlashTrailMesh.visible = false;
  leftSlashTrailMesh.frustumCulled = false;
  group.add(leftSlashTrailMesh);

  const slashLight = new THREE.PointLight(0x74f2ff, 0, 6.2, 2);
  slashLight.castShadow = false;
  slashLight.position.set(0, 1.32, 0.85);
  group.add(slashLight);

  const shieldGroup = new THREE.Group();
  shieldGroup.visible = false;
  shieldGroup.position.set(-0.072, -0.175, 0.018);
  shieldGroup.rotation.set(0.12, -Math.PI * 0.48, 0.08);
  leftArm.elbow.add(shieldGroup);

  const shieldShape = createHeaterShieldShape(0.50, 0.74);
  const shieldBackGeo = trackGeo(
    new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  const shieldWoodBody = new THREE.Mesh(shieldBackGeo, shieldWoodMat);
  shieldWoodBody.castShadow = true;
  shieldWoodBody.receiveShadow = true;
  shieldGroup.add(shieldWoodBody);

  const shieldFrontGeo = trackGeo(
    new THREE.ExtrudeGeometry(createHeaterShieldShape(0.45, 0.68), {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    }),
  );
  const shieldFrontFace = new THREE.Mesh(shieldFrontGeo, shieldBodyMat);
  shieldFrontFace.position.z = 0.022;
  shieldFrontFace.castShadow = true;
  shieldGroup.add(shieldFrontFace);

  const bronzeRimGeo = trackGeo(
    new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.012,
      bevelSegments: 2,
    }),
  );
  const shieldRim = new THREE.Mesh(bronzeRimGeo, swordGuardMat);
  shieldRim.position.z = 0.01;
  shieldRim.scale.set(1.03, 1.02, 1);
  shieldGroup.add(shieldRim);

  const crossVert = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.56, 0.024)), swordGuardMat);
  crossVert.position.set(0, -0.02, 0.042);
  const crossHoriz = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.068, 0.024)), swordGuardMat);
  crossHoriz.position.set(0, 0.14, 0.042);
  const bossCenter = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 12, 10)), swordGuardMat);
  bossCenter.scale.set(1, 1, 0.55);
  bossCenter.position.set(0, 0.14, 0.052);
  shieldGroup.add(crossVert, crossHoriz, bossCenter);

  for (const sy of [-0.08, 0.12]) {
    const band = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.038, 0.014)), darkSteelMat);
    band.position.set(0, sy, -0.012);
    const strap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.044, 0.036)), leatherMat);
    strap.position.set(0, sy, -0.024);
    shieldGroup.add(band, strap);
  }

  const bashGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.42, 1.32, 32, 8, true));
  bashGeo.rotateX(Math.PI * 0.5);
  const bashTrailMesh = new THREE.Mesh(bashGeo, bashTrailMat);
  bashTrailMesh.position.set(0.14, 1.24, 1.05);
  bashTrailMesh.frustumCulled = false;
  group.add(bashTrailMesh);

  // =========================================================================
  // KNIGHTLY RECURVE BOW + STRING + NOCKED ARROW + QUIVER
  // =========================================================================
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0.022, -0.044, 0.006);
  bowGroup.rotation.set(Math.PI * 0.5, 0, 0);
  leftArm.wrist.add(bowGroup);

  const asBaseBow = <T extends THREE.Object3D>(obj: T): T => {
    baseBowMeshes.push(obj);
    return obj;
  };

  const bowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.68, -0.25),
    new THREE.Vector3(0, -0.52, -0.105),
    new THREE.Vector3(0, -0.25, -0.01),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.25, -0.01),
    new THREE.Vector3(0, 0.52, -0.105),
    new THREE.Vector3(0, 0.68, -0.25),
  ]);
  const bowStaveGeo = trackGeo(new THREE.TubeGeometry(bowCurve, 32, 0.018, 10, false));
  const bowStave = asBaseBow(new THREE.Mesh(bowStaveGeo, bowStaveMat));
  bowStave.castShadow = true;
  bowGroup.add(bowStave);

  const bowGrip = asBaseBow(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 12)), leatherMat));
  bowGroup.add(bowGrip);

  for (const dir of [-1, 1]) {
    const collar = asBaseBow(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.023, 0.024, 0.06, 10)), bowTrimMat));
    collar.position.set(0, dir * 0.24, -0.01);
    collar.rotation.x = dir * 0.24;
    const tipCap = asBaseBow(new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.022, 0.075, 8)), bowTrimMat));
    tipCap.position.set(0, dir * 0.70, -0.265);
    tipCap.rotation.x = dir > 0 ? -0.45 : Math.PI + 0.45;
    const tipGem = asBaseBow(
      new THREE.Mesh(
        trackGeo(new THREE.OctahedronGeometry(0.016, 0)),
        new THREE.MeshStandardMaterial({
          color: 0x7ef9ff,
          emissive: 0x0ea5e9,
          emissiveIntensity: 1.5,
          roughness: 0.18,
        }),
      ),
    );
    disposables.push(tipGem.material);
    tipGem.position.set(0, dir * 0.64, -0.215);
    bowGroup.add(collar, tipCap, tipGem);
  }

  const bowStringMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    emissive: 0x0369a1,
    emissiveIntensity: 0.22,
    roughness: 0.34,
  });
  disposables.push(bowStringMat);
  const strSegGeo = trackGeo(new THREE.CylinderGeometry(0.0024, 0.0024, 1.0, 6));
  const bowStringTop = new THREE.Mesh(strSegGeo, bowStringMat);
  const bowStringBottom = new THREE.Mesh(strSegGeo, bowStringMat);
  bowGroup.add(bowStringTop, bowStringBottom);

  const nockedArrow = new THREE.Group();
  nockedArrow.position.set(0.024, 0.02, -0.25);
  const nShaft = asBaseBow(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.01, 0.76, 8)), bowStaveMat));
  nShaft.rotation.x = Math.PI * 0.5;
  nShaft.position.z = 0.38;
  const nHeadMat = new THREE.MeshStandardMaterial({
    color: 0xe0f7ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.15,
    metalness: 0.85,
    roughness: 0.2,
  });
  disposables.push(nHeadMat);
  const nHead = asBaseBow(new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.028, 0.11, 4)), nHeadMat));
  nHead.scale.set(1.1, 1, 0.45);
  nHead.rotation.x = Math.PI * 0.5;
  nHead.position.z = 0.78;
  nockedArrow.add(nShaft, nHead);
  bowGroup.add(nockedArrow);

  const quiverGroup = new THREE.Group();
  quiverGroup.position.set(-0.115, 0.145, -0.195);
  quiverGroup.rotation.set(0.18, 0, -0.36);
  chest.add(quiverGroup);

  const quiverBody = asBaseBow(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.056, 0.044, 0.44, 12)), leatherMat));
  quiverBody.castShadow = true;
  const quiverRim = asBaseBow(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.062, 0.058, 0.045, 12)), bowTrimMat));
  quiverRim.position.y = 0.20;
  quiverGroup.add(quiverBody, quiverRim);

  const featherMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 });
  disposables.push(featherMat);
  for (let qa = 0; qa < 5; qa++) {
    const ang = (qa / 5) * Math.PI * 2;
    const rOff = qa === 0 ? 0 : 0.024;
    const qShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.22, 6)), shieldWoodMat);
    qShaft.position.set(Math.cos(ang) * rOff, 0.27 + (qa % 2) * 0.025, Math.sin(ang) * rOff);
    const qFletch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.075, 0.004)), featherMat);
    qFletch.position.copy(qShaft.position);
    qFletch.position.y += 0.08;
    qFletch.rotation.y = ang;
    quiverGroup.add(qShaft, qFletch);
  }

  // =========================================================================
  // SERAPHIC RADIANT WEAPONS (Dual Lightning Swords + Divine Bow + VFX)
  // =========================================================================
  const bladeAuraMat = createBladeAuraShaderMaterial();
  disposables.push(bladeAuraMat);

  const seraphSwordGripGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.22, 10));
  const seraphSwordPomGeo = trackGeo(new THREE.OctahedronGeometry(0.03, 0));
  const seraphSwordPomGemGeo = trackGeo(new THREE.OctahedronGeometry(0.016, 0));
  const seraphSwordGuardCoreGeo = trackGeo(new THREE.OctahedronGeometry(0.036, 0));
  const seraphSwordGuardGemGeo = trackGeo(new THREE.OctahedronGeometry(0.022, 0));
  const seraphSwordWingGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.034, 0.145));
  const seraphSwordTipWingGeo = trackGeo(new THREE.ConeGeometry(0.02, 0.082, 6));
  const seraphSwordBladeGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.78, 0.068));
  const seraphSwordRuneGeo = trackGeo(new THREE.BoxGeometry(0.017, 0.62, 0.018));
  const seraphSwordPointGeo = trackGeo(new THREE.ConeGeometry(0.039, 0.19, 4));
  const seraphBladeAuraPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.16, 0.94, 1, 8));

  const buildSeraphLightningSword = (phaseShift: number): THREE.Group => {
    const grp = new THREE.Group();
    const asSeraphProcSword = <T extends THREE.Object3D>(obj: T): T => {
      seraphicProceduralSwordMeshes.push(obj);
      return obj;
    };

    const ssGrip = asSeraphProcSword(new THREE.Mesh(seraphSwordGripGeo, seraphStrapMat));
    ssGrip.position.y = -0.04;
    const ssPommel = asSeraphProcSword(new THREE.Mesh(seraphSwordPomGeo, seraphGoldMat));
    ssPommel.position.y = -0.165;
    const ssPomGem = asSeraphProcSword(new THREE.Mesh(seraphSwordPomGemGeo, seraphGemMat));
    ssPomGem.position.set(0, -0.165, 0.018);

    const ssGuardCore = asSeraphProcSword(new THREE.Mesh(seraphSwordGuardCoreGeo, seraphGoldMat));
    ssGuardCore.scale.set(0.95, 0.9, 1.35);
    ssGuardCore.position.y = 0.072;
    for (const gx of [-0.022, 0.022]) {
      const ssGuardGem = asSeraphProcSword(new THREE.Mesh(seraphSwordGuardGemGeo, seraphGemMat));
      ssGuardGem.position.set(gx, 0.072, 0);
      grp.add(ssGuardGem);
    }

    for (const qz of [-1, 1]) {
      const wingGuard = asSeraphProcSword(new THREE.Mesh(seraphSwordWingGeo, seraphGoldMat));
      wingGuard.position.set(0, 0.090, qz * 0.088);
      wingGuard.rotation.x = qz * -0.34;
      const wingTip = asSeraphProcSword(new THREE.Mesh(seraphSwordTipWingGeo, seraphGoldMat));
      wingTip.position.set(0, 0.123, qz * 0.162);
      wingTip.rotation.x = qz * 0.72;
      grp.add(wingGuard, wingTip);
    }

    const ssBlade = asSeraphProcSword(new THREE.Mesh(seraphSwordBladeGeo, seraphSilverMat));
    ssBlade.position.y = 0.473;
    ssBlade.castShadow = true;
    const ssGoldRune = asSeraphProcSword(new THREE.Mesh(seraphSwordRuneGeo, seraphGoldMat));
    ssGoldRune.position.y = 0.413;
    const ssTip = asSeraphProcSword(new THREE.Mesh(seraphSwordPointGeo, seraphSilverMat));
    ssTip.scale.set(0.32, 1, 1.0);
    ssTip.position.y = 0.948;
    ssTip.castShadow = true;
    grp.add(ssGrip, ssPommel, ssPomGem, ssGuardCore, ssBlade, ssGoldRune, ssTip);

    const bladeAuraMesh = new THREE.Mesh(seraphBladeAuraPlaneGeo, bladeAuraMat);
    bladeAuraMesh.position.y = 0.538;
    bladeAuraMesh.rotation.y = Math.PI * 0.5;
    const bladeAuraMesh2 = new THREE.Mesh(seraphBladeAuraPlaneGeo, bladeAuraMat);
    bladeAuraMesh2.position.y = 0.538;
    grp.add(bladeAuraMesh, bladeAuraMesh2);

    const ribbonConfigs = [
      { color: 0xffffff, width: 0.010, phase: 0.0 + phaseShift, speed: 4.8, radius: 0.048, isWhite: true },
      { color: 0x38bdf8, width: 0.014, phase: 2.1 + phaseShift, speed: -5.4, radius: 0.062, isWhite: false },
      { color: 0x7dd3fc, width: 0.011, phase: 4.2 + phaseShift, speed: 6.2, radius: 0.056, isWhite: false },
    ];
    for (const cfg of ribbonConfigs) {
      const { slot, mat } = buildLightningRibbon(
        26,
        cfg.color,
        cfg.width,
        cfg.phase,
        cfg.speed,
        cfg.radius,
        cfg.isWhite,
      );
      disposables.push(slot.geo, mat);
      lightningRibbons.push(slot);
      grp.add(slot.mesh);
    }

    return grp;
  };

  const sSwordGroup = buildSeraphLightningSword(0);
  swordGroup.add(sSwordGroup);
  seraphicSwordMeshes.push(sSwordGroup);

  const leftSwordGroup = new THREE.Group();
  leftSwordGroup.position.set(0.022, -0.044, 0.006);
  leftSwordGroup.rotation.set(Math.PI * 0.695, 0, 0.05);
  leftArm.wrist.add(leftSwordGroup);

  // Base fallback dual sword geometry on left hand (hidden when sword GLB is attached or seraphic)
  const lSwordGrip = new THREE.Mesh(swordGrip.geometry, leatherMat);
  lSwordGrip.position.y = -0.04;
  const lPommel = new THREE.Mesh(pommel.geometry, swordGuardMat);
  lPommel.position.y = -0.155;
  const lCrossguard = new THREE.Mesh(crossguard.geometry, swordGuardMat);
  lCrossguard.position.y = 0.068;
  const lBladeMain = new THREE.Mesh(bladeMain.geometry, swordBladeMat);
  lBladeMain.position.y = 0.443;
  lBladeMain.castShadow = true;
  const lFuller = new THREE.Mesh(fuller.geometry, darkSteelMat);
  lFuller.position.y = 0.378;
  const lBladeTip = new THREE.Mesh(bladeTip.geometry, swordBladeMat);
  lBladeTip.scale.set(0.32, 1, 1.0);
  lBladeTip.position.y = 0.878;
  lBladeTip.castShadow = true;
  leftSwordGroup.add(lSwordGrip, lPommel, lCrossguard, lBladeMain, lFuller, lBladeTip);
  leftBaseSwordMeshes.push(lSwordGrip, lPommel, lCrossguard, lBladeMain, lFuller, lBladeTip);
  for (const qz of [-0.105, 0.105]) {
    const lQuillon = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.016, 0.045, 6)), swordGuardMat);
    lQuillon.position.set(0, 0.078, qz);
    lQuillon.rotation.x = qz > 0 ? 0.65 : -0.65;
    leftSwordGroup.add(lQuillon);
    leftBaseSwordMeshes.push(lQuillon);
  }

  const leftSeraphSword = buildSeraphLightningSword(1.75);
  leftSwordGroup.add(leftSeraphSword);
  seraphicSwordMeshes.push(leftSeraphSword);

  // Divine God Bow + Circular Lightning Grip Aura
  const seraphBowGroup = new THREE.Group();
  bowGroup.add(seraphBowGroup);
  seraphicBowMeshes.push(seraphBowGroup);
  const asSeraphProcBow = <T extends THREE.Object3D>(obj: T): T => {
    seraphicProceduralBowMeshes.push(obj);
    return obj;
  };

  const divineBowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.86, -0.24),
    new THREE.Vector3(0, -0.78, -0.34),
    new THREE.Vector3(0, -0.66, -0.25),
    new THREE.Vector3(0, -0.45, -0.04),
    new THREE.Vector3(0, -0.22, 0.045),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.22, 0.045),
    new THREE.Vector3(0, 0.45, -0.04),
    new THREE.Vector3(0, 0.66, -0.25),
    new THREE.Vector3(0, 0.78, -0.34),
    new THREE.Vector3(0, 0.86, -0.24),
  ]);
  const divineStave = asSeraphProcBow(
    new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(divineBowCurve, 48, 0.021, 12, false)),
      seraphGoldMat,
    ),
  );
  divineStave.castShadow = true;
  seraphBowGroup.add(divineStave);

  const divineGrip = asSeraphProcBow(
    new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.027, 0.027, 0.20, 14)),
      seraphSilverMat,
    ),
  );
  seraphBowGroup.add(divineGrip);

  for (const gy of [-0.095, 0.095]) {
    const gripCollar = asSeraphProcBow(
      new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.022, 14)),
        seraphGoldMat,
      ),
    );
    gripCollar.position.y = gy;
    seraphBowGroup.add(gripCollar);
  }

  const bowGuardArch = asSeraphProcBow(
    new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.145, 0.014, 10, 24, Math.PI * 1.08)),
      seraphGoldMat,
    ),
  );
  bowGuardArch.rotation.y = Math.PI * 0.5;
  bowGuardArch.rotation.x = Math.PI * 0.5 - Math.PI * 0.54;
  bowGuardArch.position.set(0, 0, 0.025);
  seraphBowGroup.add(bowGuardArch);

  const bowGuardPlate = asSeraphProcBow(
    new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.128, 0.011, 8, 22, Math.PI * 0.96)),
      seraphSilverMat,
    ),
  );
  bowGuardPlate.rotation.y = Math.PI * 0.5;
  bowGuardPlate.rotation.x = Math.PI * 0.5 - Math.PI * 0.48;
  bowGuardPlate.position.set(0, 0, 0.02);
  seraphBowGroup.add(bowGuardPlate);

  const bowCenterGem = asSeraphProcBow(new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.028, 0)), seraphGemMat));
  bowCenterGem.scale.set(0.75, 1.35, 0.85);
  bowCenterGem.position.set(0, 0, 0.168);
  seraphBowGroup.add(bowCenterGem);

  for (const sideX of [-0.03, 0.03]) {
    const sideGripGem = asSeraphProcBow(new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.016, 0)), seraphGemMat));
    sideGripGem.scale.set(0.55, 1.15, 0.95);
    sideGripGem.position.set(sideX, 0, 0.02);
    seraphBowGroup.add(sideGripGem);
  }

  const divineWingBladeShape = new THREE.Shape();
  divineWingBladeShape.moveTo(0, 0);
  divineWingBladeShape.quadraticCurveTo(0.065, 0.16, 0.048, 0.36);
  divineWingBladeShape.quadraticCurveTo(0.025, 0.54, -0.055, 0.68);
  divineWingBladeShape.lineTo(-0.022, 0.46);
  divineWingBladeShape.quadraticCurveTo(0.005, 0.24, -0.018, 0.04);
  divineWingBladeShape.closePath();

  const divineWingBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(divineWingBladeShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    }),
  );
  divineWingBladeGeo.rotateY(-Math.PI * 0.5);
  divineWingBladeGeo.translate(0.009, 0, 0);

  const dFeatherGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.22, 0.042));
  for (const dir of [-1, 1]) {
    const wingBlade = asSeraphProcBow(new THREE.Mesh(divineWingBladeGeo, seraphSilverMat));
    wingBlade.position.set(0, dir * 0.12, 0.032);
    wingBlade.scale.set(1, dir, 1);
    wingBlade.rotation.x = dir * 0.34;
    wingBlade.castShadow = true;
    seraphBowGroup.add(wingBlade);

    const crownRing = asSeraphProcBow(new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.036, 0.008, 8, 16)), seraphGoldMat));
    crownRing.rotation.y = Math.PI * 0.5;
    crownRing.position.set(0, dir * 0.26, 0.042);
    seraphBowGroup.add(crownRing);

    const midJewel = asSeraphProcBow(new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.022, 0)), seraphGemMat));
    midJewel.scale.set(0.65, 1.25, 0.85);
    midJewel.position.set(0, dir * 0.26, 0.052);
    seraphBowGroup.add(midJewel);

    const tipHornGem = asSeraphProcBow(new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.02, 0)), seraphGemMat));
    tipHornGem.position.set(0, dir * 0.72, -0.295);
    seraphBowGroup.add(tipHornGem);

    const nockRing = asSeraphProcBow(new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.026, 0.006, 6, 14)), seraphGoldMat));
    nockRing.rotation.y = Math.PI * 0.5;
    nockRing.position.set(0, dir * 0.66, -0.25);
    seraphBowGroup.add(nockRing);

    for (let f = 0; f < 4; f++) {
      const featherMesh = asSeraphProcBow(new THREE.Mesh(dFeatherGeo, f % 2 === 0 ? seraphGoldMat : seraphSilverMat));
      const fy = dir * (0.24 + f * 0.13);
      const fz = 0.015 - f * 0.068;
      featherMesh.position.set(0, fy, fz);
      featherMesh.rotation.x = dir * (0.62 + f * 0.14);
      featherMesh.scale.set(1, 0.82 + f * 0.14, 1);
      featherMesh.castShadow = true;
      seraphBowGroup.add(featherMesh);
    }
  }

  const divineArrowGroup = new THREE.Group();
  nockedArrow.add(divineArrowGroup);
  seraphicBowMeshes.push(divineArrowGroup);

  const dArrowMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0x0284c7,
    emissiveIntensity: 0.72,
    metalness: 0.82,
    roughness: 0.22,
  });
  disposables.push(dArrowMat);

  const dShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.011, 0.82, 10)), dArrowMat);
  dShaft.rotation.x = Math.PI * 0.5;
  dShaft.position.z = 0.41;
  const dHead = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.036, 0.15, 4)), seraphGemMat);
  dHead.scale.set(1.18, 1, 0.42);
  dHead.rotation.x = Math.PI * 0.5;
  dHead.position.z = 0.84;
  const dHeadGuard = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.022, 0)), seraphGoldMat);
  dHeadGuard.scale.set(1.25, 0.65, 1.15);
  dHeadGuard.position.z = 0.75;
  divineArrowGroup.add(dShaft, dHead, dHeadGuard);

  for (let af = 0; af < 3; af++) {
    const ang = (af / 3) * Math.PI * 2;
    const dFletch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.042, 0.14)), dArrowMat);
    dFletch.rotation.z = ang;
    dFletch.position.set(Math.sin(-ang) * 0.02, Math.cos(ang) * 0.02, 0.08);
    divineArrowGroup.add(dFletch);
  }

  const seraphQuiverGroup = new THREE.Group();
  quiverGroup.add(seraphQuiverGroup);
  seraphicBowMeshes.push(seraphQuiverGroup);

  const sQuiverBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.046, 0.45, 12)), seraphSilverMat);
  sQuiverBody.castShadow = true;
  const sQuiverRim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.062, 0.052, 12)), seraphGoldMat);
  sQuiverRim.position.y = 0.20;
  const sQuiverGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.022, 0)), seraphGemMat);
  sQuiverGem.position.set(0, 0.06, -0.056);
  seraphQuiverGroup.add(sQuiverBody, sQuiverRim, sQuiverGem);

  const bowGripAuraGroup = new THREE.Group();
  bowGripAuraGroup.position.set(0, 0, 0);
  bowGroup.add(bowGripAuraGroup);

  const gripRingMat = createGripLightningRingMaterial();
  disposables.push(gripRingMat);
  const bowGripRingMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.60, 0.60)), gripRingMat);
  bowGripRingMesh.position.set(0, 0, 0.018);
  bowGripRingMesh.frustumCulled = false;
  bowGripAuraGroup.add(bowGripRingMesh);

  const gripCircleConfigs = [
    { color: 0x38bdf8, width: 0.008, phase: 0.0, speed: 5.4, radius: 0.185, isWhite: false, rotX: 0.04, rotY: 0.0 },
    { color: 0x0284c7, width: 0.012, phase: 1.9, speed: -4.8, radius: 0.205, isWhite: false, rotX: 0.28, rotY: 0.24 },
    { color: 0x7dd3fc, width: 0.010, phase: 3.8, speed: 6.2, radius: 0.195, isWhite: false, rotX: -0.24, rotY: -0.22 },
  ];
  for (const gcfg of gripCircleConfigs) {
    const { slot, mat } = buildCircleLightningRibbon(
      48,
      gcfg.color,
      gcfg.width,
      gcfg.phase,
      gcfg.speed,
      gcfg.radius,
      gcfg.isWhite,
    );
    slot.mesh.rotation.set(gcfg.rotX, gcfg.rotY, 0);
    disposables.push(slot.geo, mat);
    circleLightningRibbons.push(slot);
    bowGripAuraGroup.add(slot.mesh);
  }

  // =========================================================================
  // MAGE ARCANE STAFF & SERAPH ORBS (Right Hand Staff + Dual Transformed Orbs)
  // =========================================================================
  const orbGroup = new THREE.Group();
  orbGroup.position.set(-0.010, -0.044, 0.006);
  orbGroup.rotation.set(1.91, 1.48, -0.08);
  orbGroup.visible = false;
  rightArm.wrist.add(orbGroup);

  const leftOrbGroup = new THREE.Group();
  leftOrbGroup.position.set(-0.014, 0.036, 0.082);
  leftOrbGroup.visible = false;
  leftArm.wrist.add(leftOrbGroup);

  const seraphOrbMount = new THREE.Group();
  orbGroup.add(seraphOrbMount);
  const leftSeraphOrbMount = new THREE.Group();
  leftOrbGroup.add(leftSeraphOrbMount);

  const orbTipAuraGroup = new THREE.Group();
  orbTipAuraGroup.position.set(0, 0.80, 0);
  orbGroup.add(orbTipAuraGroup);

  const leftOrbTipAuraGroup = new THREE.Group();
  leftOrbTipAuraGroup.position.set(0, 0.135, 0);
  leftOrbGroup.add(leftOrbTipAuraGroup);

  const orbCoreMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: 0x6d28d9,
    emissiveIntensity: 1.35,
    metalness: 0.45,
    roughness: 0.18,
  });
  const orbRingMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    emissive: 0x4c1d95,
    emissiveIntensity: 0.95,
    metalness: 0.82,
    roughness: 0.22,
  });
  disposables.push(orbCoreMat, orbRingMat);

  // Fallback procedural crystal staff when orblv1..50.glb are still streaming
  const procBaseStaffShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.014, 1.48, 10)),
    leatherMat,
  );
  procBaseStaffShaft.position.y = 0.04;
  procBaseStaffShaft.castShadow = true;
  const procBaseStaffCrown = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.095, 0.014, 8, 22, Math.PI * 1.45)),
    swordGuardMat,
  );
  procBaseStaffCrown.position.y = 0.82;
  procBaseStaffCrown.rotation.z = Math.PI * 0.78;
  const procBaseOrbCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.068, 1)), orbCoreMat);
  procBaseOrbCore.position.y = 0.83;
  const procBaseOrbRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.115, 0.01, 8, 24)), orbRingMat);
  procBaseOrbRing.position.y = 0.83;
  procBaseOrbRing.rotation.x = Math.PI * 0.35;
  baseOrbMeshes.push(procBaseStaffShaft, procBaseStaffCrown, procBaseOrbCore, procBaseOrbRing);
  orbGroup.add(procBaseStaffShaft, procBaseStaffCrown, procBaseOrbCore, procBaseOrbRing);

  const buildSeraphProcOrb = (targetGroup: THREE.Group, outAll: THREE.Object3D[], outProc: THREE.Object3D[]) => {
    const core = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.098, 2)), orbCoreMat);
    const r1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.135, 0.013, 8, 24)), orbRingMat);
    r1.rotation.set(Math.PI * 0.32, 0.4, 0);
    const r2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.152, 0.01, 8, 24)), orbRingMat);
    r2.rotation.set(-Math.PI * 0.28, -0.5, 0);
    outAll.push(core, r1, r2);
    outProc.push(core, r1, r2);
    targetGroup.add(core, r1, r2);
  };
  buildSeraphProcOrb(seraphOrbMount, seraphicOrbMeshes, seraphicProceduralOrbMeshes);
  buildSeraphProcOrb(leftSeraphOrbMount, leftSeraphicOrbMeshes, leftSeraphicProceduralOrbMeshes);

  const orbSeraphRingMat = createGripLightningRingMaterial(true);
  disposables.push(orbSeraphRingMat);
  const seraphOrbPlaneR = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.56, 0.56)), orbSeraphRingMat);
  seraphOrbPlaneR.frustumCulled = false;
  seraphicOrbMeshes.push(seraphOrbPlaneR);
  seraphOrbMount.add(seraphOrbPlaneR);

  const seraphOrbPlaneL = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.56, 0.56)), orbSeraphRingMat);
  seraphOrbPlaneL.frustumCulled = false;
  leftSeraphicOrbMeshes.push(seraphOrbPlaneL);
  leftSeraphOrbMount.add(seraphOrbPlaneL);

  const mageLightningCfg = [
    { color: 0x4c1d95, width: 0.015, phase: 0.0, speed: 5.8, radius: 0.175, isWhite: false, rx: 0.25, ry: 0.15 },
    { color: 0xc084fc, width: 0.010, phase: 1.5, speed: -6.4, radius: 0.195, isWhite: true, rx: -0.45, ry: 0.65 },
    { color: 0x6d28d9, width: 0.013, phase: 3.1, speed: 7.2, radius: 0.185, isWhite: false, rx: 0.85, ry: -0.35 },
    { color: 0xe879f9, width: 0.009, phase: 4.7, speed: -7.8, radius: 0.165, isWhite: true, rx: -0.95, ry: -0.55 },
  ];
  for (const mcfg of mageLightningCfg) {
    const rSlot = buildCircleLightningRibbon(44, mcfg.color, mcfg.width, mcfg.phase, mcfg.speed, mcfg.radius, mcfg.isWhite);
    rSlot.slot.mesh.rotation.set(mcfg.rx, mcfg.ry, 0);
    disposables.push(rSlot.slot.geo, rSlot.mat);
    seraphOrbLightningSlots.push(rSlot.slot);
    seraphicOrbMeshes.push(rSlot.slot.mesh);
    seraphOrbMount.add(rSlot.slot.mesh);

    const lSlot = buildCircleLightningRibbon(44, mcfg.color, mcfg.width, mcfg.phase + 1.1, mcfg.speed, mcfg.radius, mcfg.isWhite);
    lSlot.slot.mesh.rotation.set(mcfg.rx, -mcfg.ry, 0);
    disposables.push(lSlot.slot.geo, lSlot.mat);
    leftSeraphOrbLightningSlots.push(lSlot.slot);
    leftSeraphicOrbMeshes.push(lSlot.slot.mesh);
    leftSeraphOrbMount.add(lSlot.slot.mesh);
  }

  // =========================================================================
  // ASSASSIN DUAL DAGGERS (DUAL REVERSE GRIP) & WOLF CLAWS
  // =========================================================================
  const daggerGroup = new THREE.Group();
  daggerGroup.position.set(
    ASSASSIN_DAGGER_GRIP_CONFIG.rightSocket.fallbackPosition[0],
    ASSASSIN_DAGGER_GRIP_CONFIG.rightSocket.fallbackPosition[1],
    ASSASSIN_DAGGER_GRIP_CONFIG.rightSocket.fallbackPosition[2],
  );
  // Right hand (+X): curved blade in reverse grip (-Z, slightly downward -Y, outward +X)
  daggerGroup.rotation.set(
    ASSASSIN_DAGGER_GRIP_CONFIG.rightSocket.rotation[0],
    ASSASSIN_DAGGER_GRIP_CONFIG.rightSocket.rotation[1],
    ASSASSIN_DAGGER_GRIP_CONFIG.rightSocket.rotation[2],
  );
  daggerGroup.visible = false;
  rightArm.wrist.add(daggerGroup);

  const leftDaggerGroup = new THREE.Group();
  leftDaggerGroup.position.set(
    ASSASSIN_DAGGER_GRIP_CONFIG.leftSocket.fallbackPosition[0],
    ASSASSIN_DAGGER_GRIP_CONFIG.leftSocket.fallbackPosition[1],
    ASSASSIN_DAGGER_GRIP_CONFIG.leftSocket.fallbackPosition[2],
  );
  // Left hand (-X): curved blade in reverse grip (-Z, slightly downward -Y, outward -X)
  leftDaggerGroup.rotation.set(
    ASSASSIN_DAGGER_GRIP_CONFIG.leftSocket.rotation[0],
    ASSASSIN_DAGGER_GRIP_CONFIG.leftSocket.rotation[1],
    ASSASSIN_DAGGER_GRIP_CONFIG.leftSocket.rotation[2],
  );
  leftDaggerGroup.visible = false;
  leftArm.wrist.add(leftDaggerGroup);

  const daggerDarkBladeMat = new THREE.MeshStandardMaterial({
    color: 0x262932,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.38,
    roughness: 0.22,
    metalness: 0.88,
  });
  const daggerCrimsonEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.72,
    roughness: 0.28,
    metalness: 0.65,
  });
  disposables.push(daggerDarkBladeMat, daggerCrimsonEdgeMat);

  const buildFallbackDagger = (targetGroup: THREE.Group, outMeshes: THREE.Object3D[]) => {
    const grip = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.013, 0.015, 0.16, 8)),
      leatherMat,
    );
    grip.position.y = -0.02;
    const guard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, 0.018, 0.12)),
      swordGuardMat,
    );
    guard.position.y = 0.068;
    const blade = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.008, 0.32, 0.044)),
      daggerDarkBladeMat,
    );
    blade.position.y = 0.235;
    blade.castShadow = true;
    const edge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.005, 0.30, 0.012)),
      daggerCrimsonEdgeMat,
    );
    edge.position.set(0, 0.235, 0.022);
    const tip = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.024, 0.11, 4)),
      daggerCrimsonEdgeMat,
    );
    tip.scale.set(0.32, 1, 1);
    tip.position.y = 0.448;
    tip.castShadow = true;
    targetGroup.add(grip, guard, blade, edge, tip);
    outMeshes.push(grip, guard, blade, edge, tip);
  };
  buildFallbackDagger(daggerGroup, baseDaggerMeshes);
  buildFallbackDagger(leftDaggerGroup, leftBaseDaggerMeshes);

  const upgradeDaggerAuraGroup = new THREE.Group();
  upgradeDaggerAuraGroup.visible = false;
  daggerGroup.add(upgradeDaggerAuraGroup);

  const leftUpgradeDaggerAuraGroup = new THREE.Group();
  leftUpgradeDaggerAuraGroup.visible = false;
  leftDaggerGroup.add(leftUpgradeDaggerAuraGroup);

  const upgradeDaggerAuraMat = createWhiteWeaponGlowShaderMaterial(false);
  (upgradeDaggerAuraMat.uniforms.uColor.value as THREE.Vector3).set(1.22, 0.14, 0.20);
  disposables.push(upgradeDaggerAuraMat);
  const upDaggerPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.095, 0.39, 1, 6));
  const upDaggerP1 = new THREE.Mesh(upDaggerPlaneGeo, upgradeDaggerAuraMat);
  upDaggerP1.position.y = 0.255;
  const upDaggerP2 = new THREE.Mesh(upDaggerPlaneGeo, upgradeDaggerAuraMat);
  upDaggerP2.position.y = 0.255;
  upDaggerP2.rotation.y = Math.PI * 0.5;
  upgradeDaggerAuraGroup.add(upDaggerP1, upDaggerP2);

  const leftUpDaggerP1 = new THREE.Mesh(upDaggerPlaneGeo, upgradeDaggerAuraMat);
  leftUpDaggerP1.position.y = 0.255;
  const leftUpDaggerP2 = new THREE.Mesh(upDaggerPlaneGeo, upgradeDaggerAuraMat);
  leftUpDaggerP2.position.y = 0.255;
  leftUpDaggerP2.rotation.y = Math.PI * 0.5;
  leftUpgradeDaggerAuraGroup.add(leftUpDaggerP1, leftUpDaggerP2);

  const baseDaggerLightningGroup = new THREE.Group();
  baseDaggerLightningGroup.visible = false;
  daggerGroup.add(baseDaggerLightningGroup);

  const leftBaseDaggerLightningGroup = new THREE.Group();
  leftBaseDaggerLightningGroup.visible = false;
  leftDaggerGroup.add(leftBaseDaggerLightningGroup);

  for (const cfg of [
    { color: 0xfca5a5, width: 0.0095, phase: 0.2, speed: 5.4, radius: 0.022, isWhite: true },
    { color: 0xdc2626, width: 0.0125, phase: 2.3, speed: -6.1, radius: 0.030, isWhite: false },
    { color: 0x991b1b, width: 0.011, phase: 4.4, speed: 6.8, radius: 0.026, isWhite: false },
  ]) {
    const { slot, mat } = buildLightningRibbon(18, cfg.color, cfg.width, cfg.phase, cfg.speed, cfg.radius, cfg.isWhite);
    disposables.push(slot.geo, mat);
    baseDaggerLightningSlots.push(slot);
    baseDaggerLightningGroup.add(slot.mesh);

    const { slot: lSlot, mat: lMat } = buildLightningRibbon(18, cfg.color, cfg.width, cfg.phase + 1.4, cfg.speed, cfg.radius, cfg.isWhite);
    disposables.push(lSlot.geo, lMat);
    leftBaseDaggerLightningSlots.push(lSlot);
    leftBaseDaggerLightningGroup.add(lSlot.mesh);
  }

  // Wolf Shadow Form fingertip claws (mounted directly on fingers; ZERO weapons held)
  const wolfClawCoreMat = new THREE.MeshBasicMaterial({
    color: 0x090407,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wolfClawAuraMat = new THREE.MeshBasicMaterial({
    color: 0xdc2626,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  disposables.push(wolfClawCoreMat, wolfClawAuraMat);

  const wolfClawCoreGeo = trackGeo(new THREE.ConeGeometry(0.011, 0.36, 4));
  wolfClawCoreGeo.translate(0, 0.18, 0);
  const wolfClawAuraGeo = trackGeo(new THREE.ConeGeometry(0.022, 0.42, 5));
  wolfClawAuraGeo.translate(0, 0.21, 0);

  const buildWolfFingertipClaws = (sideSign: -1 | 1): THREE.Group => {
    const clawGroup = new THREE.Group();
    clawGroup.visible = false;
    // Extend downward-forward past the fingertips (-Y in finger local space)
    clawGroup.position.set(sideSign * -0.008, -0.068, 0.014);
    clawGroup.rotation.set(Math.PI * 0.92, 0, sideSign * -0.14);

    const fingerOffsets = [
      { x: -0.021, z: 0.016, spread: -0.11, scale: 0.92 },
      { x: -0.007, z: 0.022, spread: -0.03, scale: 1.04 },
      { x: 0.007, z: 0.020, spread: 0.04, scale: 1.0 },
      { x: 0.021, z: 0.012, spread: 0.12, scale: 0.88 },
    ];
    for (const f of fingerOffsets) {
      const talonRoot = new THREE.Group();
      talonRoot.position.set(f.x, 0, f.z);
      talonRoot.rotation.set(0.18, 0, f.spread * sideSign);
      talonRoot.scale.setScalar(f.scale);

      const core = new THREE.Mesh(wolfClawCoreGeo, wolfClawCoreMat);
      core.scale.set(0.45, 1, 1.35);
      const aura = new THREE.Mesh(wolfClawAuraGeo, wolfClawAuraMat);
      aura.scale.set(0.55, 1, 1.45);
      talonRoot.add(core, aura);
      clawGroup.add(talonRoot);
    }
    return clawGroup;
  };

  const wolfClawRightGroup = buildWolfFingertipClaws(1);
  rightArm.fingers.add(wolfClawRightGroup);
  const wolfClawLeftGroup = buildWolfFingertipClaws(-1);
  leftArm.fingers.add(wolfClawLeftGroup);

  // Assassin Wolf Shadow Form twin transformation gauntlet claws (asssword-v1.glb mount + procedural fallback + crimson lightning)
  const assTransformSwordRightGroup = new THREE.Group();
  assTransformSwordRightGroup.position.set(0.016, -0.008, 0.052);
  assTransformSwordRightGroup.rotation.set(-0.22, Math.PI * 0.48, -0.06);
  assTransformSwordRightGroup.visible = false;
  rightArm.wrist.add(assTransformSwordRightGroup);

  const assTransformSwordLeftGroup = new THREE.Group();
  assTransformSwordLeftGroup.position.set(-0.016, -0.008, 0.052);
  assTransformSwordLeftGroup.rotation.set(-0.22, -Math.PI * 0.48, 0.06);
  assTransformSwordLeftGroup.visible = false;
  leftArm.wrist.add(assTransformSwordLeftGroup);

  const assTransformSwordGlowMat = createWhiteWeaponGlowShaderMaterial(false);
  (assTransformSwordGlowMat.uniforms.uColor.value as THREE.Vector3).set(1.28, 0.14, 0.18);
  disposables.push(assTransformSwordGlowMat);

  const assProcClawGeo = trackGeo(new THREE.ConeGeometry(0.018, 0.62, 5));
  assProcClawGeo.rotateX(Math.PI);
  assProcClawGeo.translate(0, -0.31, 0);
  const assGlowPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.14, 0.72, 1, 6));

  const buildAssTransformClawRig = (
    targetGroup: THREE.Group,
    outLightning: LightningRibbonSlot[],
    phaseShift: number,
  ) => {
    for (const cx of [-0.032, 0, 0.032]) {
      const blade = new THREE.Mesh(assProcClawGeo, daggerDarkBladeMat);
      blade.position.set(cx, 0.02, cx === 0 ? 0.02 : 0.0);
      blade.scale.set(0.46, cx === 0 ? 1.08 : 0.92, 1.15);
      blade.castShadow = true;
      targetGroup.add(blade);
      assTransformProceduralSwordMeshes.push(blade);
    }
    const g1 = new THREE.Mesh(assGlowPlaneGeo, assTransformSwordGlowMat);
    g1.position.set(0, -0.31, 0.01);
    const g2 = new THREE.Mesh(assGlowPlaneGeo, assTransformSwordGlowMat);
    g2.position.set(0, -0.31, 0.01);
    g2.rotation.y = Math.PI * 0.5;
    targetGroup.add(g1, g2);

    for (const cfg of [
      { color: 0xfca5a5, width: 0.012, phase: 0.1 + phaseShift, speed: 5.8, radius: 0.042, isWhite: true },
      { color: 0xdc2626, width: 0.016, phase: 2.2 + phaseShift, speed: -6.4, radius: 0.056, isWhite: false },
    ]) {
      const { slot, mat } = buildLightningRibbon(18, cfg.color, cfg.width, cfg.phase, cfg.speed, cfg.radius, cfg.isWhite);
      disposables.push(slot.geo, mat);
      outLightning.push(slot);
      targetGroup.add(slot.mesh);
    }
  };
  buildAssTransformClawRig(assTransformSwordRightGroup, assTransformSwordLightningSlotsRight, 0);
  buildAssTransformClawRig(assTransformSwordLeftGroup, assTransformSwordLightningSlotsLeft, 1.6);

  const wolfShadowAuraGroup = new THREE.Group();
  wolfShadowAuraGroup.visible = false;
  chest.add(wolfShadowAuraGroup);

  const wolfSmokeMat = new THREE.MeshBasicMaterial({
    color: 0x12060a,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wolfCrimsonEdgeMat = new THREE.MeshBasicMaterial({
    color: 0xb91c1c,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  disposables.push(wolfSmokeMat, wolfCrimsonEdgeMat);

  // Subtle dark-crimson wolf shadow crest & flowing shoulder shadow plumes
  const wolfEarGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.24, 5));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(wolfEarGeo, wolfSmokeMat);
    ear.position.set(sx * 0.135, 0.56, -0.05);
    ear.rotation.set(-0.22, 0, sx * -0.34);
    const earGlow = new THREE.Mesh(wolfEarGeo, wolfCrimsonEdgeMat);
    earGlow.position.copy(ear.position);
    earGlow.rotation.copy(ear.rotation);
    earGlow.scale.setScalar(1.12);

    const manePlume = new THREE.Mesh(wolfEarGeo, wolfSmokeMat);
    manePlume.position.set(sx * 0.24, 0.22, -0.14);
    manePlume.rotation.set(-0.75, 0, sx * -0.58);
    manePlume.scale.set(1.2, 1.45, 1.2);
    wolfShadowAuraGroup.add(ear, earGlow, manePlume);
  }
  const wolfBackShroud = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.42, 1.05, 8, 1, true)),
    wolfSmokeMat,
  );
  wolfBackShroud.position.set(0, -0.08, -0.18);
  wolfBackShroud.rotation.x = 0.26;
  wolfShadowAuraGroup.add(wolfBackShroud);

  const wolfShadowElectricGroup = new THREE.Group();
  wolfShadowElectricGroup.visible = false;

  // =========================================================================
  // FANTASY AURA & TRANSFORMATION LIGHT EFFECTS
  // =========================================================================
  const auraGroup = new THREE.Group();
  group.add(auraGroup);

  const auraVeilMat = createAuraVeilShaderMaterial();
  disposables.push(auraVeilMat);
  const auraVeilGeo = trackGeo(new THREE.CylinderGeometry(0.72, 0.94, 2.25, 28, 6, true));
  const auraVeilMesh = new THREE.Mesh(auraVeilGeo, auraVeilMat);
  auraVeilMesh.position.y = 1.25;
  auraVeilMesh.frustumCulled = false;
  auraGroup.add(auraVeilMesh);

  const auraRuneMat = new THREE.MeshBasicMaterial({
    map: textures.magicRuneRing,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(auraRuneMat);
  const auraRuneGeo = trackGeo(new THREE.PlaneGeometry(2.8, 2.8));
  auraRuneGeo.rotateX(-Math.PI / 2);
  const auraRuneMesh = new THREE.Mesh(auraRuneGeo, auraRuneMat);
  auraRuneMesh.position.y = 0.08;
  auraRuneMesh.frustumCulled = false;
  auraGroup.add(auraRuneMesh);

  const beamMat = createTransformBeamShaderMaterial();
  disposables.push(beamMat);
  const transformBeamMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.95, 1.35, 9.5, 24, 1, true)),
    beamMat,
  );
  transformBeamMesh.position.y = 4.5;
  transformBeamMesh.visible = false;
  transformBeamMesh.frustumCulled = false;
  auraGroup.add(transformBeamMesh);

  const moteCount = 44;
  const auraParticlePositions = new Float32Array(moteCount * 3);
  const auraParticlePhases = new Float32Array(moteCount);
  const auraParticleRadii = new Float32Array(moteCount);
  const auraParticleSpeeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    auraParticlePhases[i] = (i / moteCount) * Math.PI * 2 + Math.random() * 0.5;
    auraParticleRadii[i] = 0.55 + (i % 5) * 0.16;
    auraParticleSpeeds[i] = 0.55 + (i % 4) * 0.22;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(auraParticlePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    map: textures.sparkSprite,
    color: 0xfff5db,
    size: 0.19,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  disposables.push(moteMat);
  const auraParticles = new THREE.Points(moteGeo, moteMat);
  auraParticles.frustumCulled = false;
  auraGroup.add(auraParticles);

  const bodyElectricGroup = new THREE.Group();
  bodyElectricGroup.visible = false;
  auraGroup.add(bodyElectricGroup);

  const bodyElectricSlots: BodyElectricSlot[] = [];
  const electricConfigs: ReadonlyArray<
    readonly [minY: number, maxY: number, radius: number, turns: number, speed: number, phase: number]
  > = [
    [0.32, 1.32, 0.50, 1.15, 4.8, 0.0],
    [0.64, 1.78, 0.62, -1.25, 5.6, 2.1],
    [0.44, 1.62, 0.56, 1.30, -5.2, 4.2],
  ];
  for (let i = 0; i < electricConfigs.length; i++) {
    const [minY, maxY, rad, turns, spd, ph] = electricConfigs[i];
    const outerSlot = buildBodyElectricRibbon(20, 0xffffff, 0.011, ph, spd, rad, minY, maxY, turns, false);
    const coreSlot = buildBodyElectricRibbon(20, 0xffffff, 0.0055, ph + 0.14, spd * 1.05, rad, minY, maxY, turns, true);
    disposables.push(outerSlot.geo, outerSlot.mat, coreSlot.geo, coreSlot.mat);
    bodyElectricGroup.add(outerSlot.mesh, coreSlot.mesh);
    bodyElectricSlots.push(outerSlot, coreSlot);
  }

  auraGroup.add(wolfShadowElectricGroup);
  const wolfElectricConfigs: ReadonlyArray<
    readonly [minY: number, maxY: number, radius: number, turns: number, speed: number, phase: number]
  > = [
    [0.24, 1.42, 0.56, 1.25, 6.2, 0.4],
    [0.54, 1.86, 0.68, -1.35, 7.1, 2.5],
    [0.36, 1.68, 0.60, 1.4, -6.6, 4.6],
  ];
  for (let i = 0; i < wolfElectricConfigs.length; i++) {
    const [minY, maxY, rad, turns, spd, ph] = wolfElectricConfigs[i];
    const crimsonSlot = buildBodyElectricRibbon(20, 0xdc2626, 0.015, ph, spd, rad, minY, maxY, turns, false);
    const darkCoreSlot = buildBodyElectricRibbon(20, 0xfca5a5, 0.0065, ph + 0.16, spd * 1.08, rad, minY, maxY, turns, true);
    crimsonSlot.mat.blending = THREE.AdditiveBlending;
    darkCoreSlot.mat.blending = THREE.AdditiveBlending;
    disposables.push(crimsonSlot.geo, crimsonSlot.mat, darkCoreSlot.geo, darkCoreSlot.mat);
    wolfShadowElectricGroup.add(crimsonSlot.mesh, darkCoreSlot.mesh);
    wolfShadowElectricSlots.push(crimsonSlot, darkCoreSlot);
  }

  // Assassin Wolf Rising Shadow Aura (2 concentric cylinders, swirling plumes, embers, dark mist)
  const wolfRisingShadowGroup = new THREE.Group();
  wolfRisingShadowGroup.visible = false;
  auraGroup.add(wolfRisingShadowGroup);

  const wolfShadowCylMatOuter = createWolfShadowCylinderMaterial(false);
  const wolfShadowCylMatInner = createWolfShadowCylinderMaterial(true);
  const wolfShadowPlumeMatA = createWolfShadowPlumeMaterial(false);
  const wolfShadowPlumeMatB = createWolfShadowPlumeMaterial(true);
  disposables.push(
    wolfShadowCylMatOuter,
    wolfShadowCylMatInner,
    wolfShadowPlumeMatA,
    wolfShadowPlumeMatB,
  );

  const wolfOuterCyl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.68, 0.96, 2.35, 24, 4, true)),
    wolfShadowCylMatOuter,
  );
  wolfOuterCyl.position.y = 1.18;
  wolfOuterCyl.frustumCulled = false;

  const wolfInnerCyl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.50, 0.72, 2.15, 22, 4, true)),
    wolfShadowCylMatInner,
  );
  wolfInnerCyl.position.y = 1.08;
  wolfInnerCyl.frustumCulled = false;
  wolfRisingShadowGroup.add(wolfOuterCyl, wolfInnerCyl);

  const wolfPlumeGeo = trackGeo(new THREE.PlaneGeometry(0.46, 0.92, 1, 2));
  const plumeCount = 10;
  for (let i = 0; i < plumeCount; i++) {
    const isCrimson = i % 2 === 1;
    const mesh = new THREE.Mesh(wolfPlumeGeo, isCrimson ? wolfShadowPlumeMatB : wolfShadowPlumeMatA);
    mesh.frustumCulled = false;
    wolfRisingShadowGroup.add(mesh);
    wolfRisingPlumes.push({
      mesh,
      phase: i / plumeCount,
      speed: 0.42 + (i % 3) * 0.14,
      angle: (i / plumeCount) * Math.PI * 2,
      radius: 0.48 + (i % 3) * 0.14,
      baseScaleX: isCrimson ? 0.92 : 1.18,
      baseScaleY: isCrimson ? 0.95 : 1.15,
    });
  }

  const wolfEmberCount = 32;
  const wolfRisingEmberPositions = new Float32Array(wolfEmberCount * 3);
  const wolfRisingEmberPhases = new Float32Array(wolfEmberCount);
  const wolfRisingEmberSpeeds = new Float32Array(wolfEmberCount);
  for (let i = 0; i < wolfEmberCount; i++) {
    wolfRisingEmberPhases[i] = (i / wolfEmberCount) * Math.PI * 2;
    wolfRisingEmberSpeeds[i] = 0.48 + (i % 4) * 0.18;
  }
  const wolfEmberGeo = trackGeo(new THREE.BufferGeometry());
  wolfEmberGeo.setAttribute('position', new THREE.BufferAttribute(wolfRisingEmberPositions, 3));
  const wolfEmberMat = new THREE.PointsMaterial({
    map: textures.sparkSprite,
    color: 0xff3b3b,
    size: 0.14,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  disposables.push(wolfEmberMat);
  const wolfRisingEmbers = new THREE.Points(wolfEmberGeo, wolfEmberMat);
  wolfRisingEmbers.frustumCulled = false;
  wolfRisingShadowGroup.add(wolfRisingEmbers);

  const wolfMistCount = 26;
  const wolfDarkMistPositions = new Float32Array(wolfMistCount * 3);
  const wolfDarkMistPhases = new Float32Array(wolfMistCount);
  const wolfDarkMistSpeeds = new Float32Array(wolfMistCount);
  for (let i = 0; i < wolfMistCount; i++) {
    wolfDarkMistPhases[i] = (i / wolfMistCount) * Math.PI * 2 + 0.3;
    wolfDarkMistSpeeds[i] = 0.34 + (i % 3) * 0.12;
  }
  const wolfMistGeo = trackGeo(new THREE.BufferGeometry());
  wolfMistGeo.setAttribute('position', new THREE.BufferAttribute(wolfDarkMistPositions, 3));
  const wolfMistMat = new THREE.PointsMaterial({
    map: textures.softGlowSprite,
    color: 0x260810,
    size: 0.46,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    sizeAttenuation: true,
  });
  disposables.push(wolfMistMat);
  const wolfDarkMistParticles = new THREE.Points(wolfMistGeo, wolfMistMat);
  wolfDarkMistParticles.frustumCulled = false;
  wolfRisingShadowGroup.add(wolfDarkMistParticles);

  // =========================================================================
  // WEAPON UPGRADE GLOW / HAND LIGHTNING (+6/+8/+13/+15) & SHOULDER BUTTERFLY
  // =========================================================================
  const upgradeSwordAuraGroup = new THREE.Group();
  upgradeSwordAuraGroup.visible = false;
  swordGroup.add(upgradeSwordAuraGroup);
  const upgradeSwordAuraMat = createWhiteWeaponGlowShaderMaterial();
  disposables.push(upgradeSwordAuraMat);
  const upSwordAuraPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.14, 0.86, 1, 8));
  const upSwordP1 = new THREE.Mesh(upSwordAuraPlaneGeo, upgradeSwordAuraMat);
  upSwordP1.position.y = 0.51;
  const upSwordP2 = new THREE.Mesh(upSwordAuraPlaneGeo, upgradeSwordAuraMat);
  upSwordP2.position.y = 0.51;
  upSwordP2.rotation.y = Math.PI * 0.5;
  upgradeSwordAuraGroup.add(upSwordP1, upSwordP2);

  const leftUpgradeSwordAuraGroup = new THREE.Group();
  leftUpgradeSwordAuraGroup.visible = false;
  leftSwordGroup.add(leftUpgradeSwordAuraGroup);
  const leftUpSwordP1 = new THREE.Mesh(upSwordAuraPlaneGeo, upgradeSwordAuraMat);
  leftUpSwordP1.position.y = 0.51;
  const leftUpSwordP2 = new THREE.Mesh(upSwordAuraPlaneGeo, upgradeSwordAuraMat);
  leftUpSwordP2.position.y = 0.51;
  leftUpSwordP2.rotation.y = Math.PI * 0.5;
  leftUpgradeSwordAuraGroup.add(leftUpSwordP1, leftUpSwordP2);

  const upgradeBowAuraGroup = new THREE.Group();
  upgradeBowAuraGroup.visible = false;
  bowGroup.add(upgradeBowAuraGroup);
  const upgradeBowAuraMat = createCurvedBowGlowShaderMaterial();
  disposables.push(upgradeBowAuraMat);
  const upgradeBowDefaultAura = buildCurvedBowAuraMeshGroup(
    bowCurve.getPoints(12),
    upgradeBowAuraMat,
    disposables,
  );
  upgradeBowAuraGroup.add(upgradeBowDefaultAura);

  // +13 Small natural lightning rotating around active hand
  const handLightningRightGroup = new THREE.Group();
  handLightningRightGroup.position.set(0.004, 0.012, 0.018);
  handLightningRightGroup.visible = false;
  rightArm.wrist.add(handLightningRightGroup);

  const handLightningLeftGroup = new THREE.Group();
  handLightningLeftGroup.position.set(-0.004, 0.012, 0.018);
  handLightningLeftGroup.visible = false;
  leftArm.wrist.add(handLightningLeftGroup);

  const handRingCfg = [
    { color: 0xffffff, width: 0.0085, phase: 0.4, speed: 6.8, radius: 0.115, isWhite: true, rx: 0.85, ry: 0.35 },
    { color: 0x7dd3fc, width: 0.010, phase: 2.9, speed: -5.9, radius: 0.132, isWhite: false, rx: -0.65, ry: 1.05 },
  ];
  for (const hcfg of handRingCfg) {
    const rSlot = buildCircleLightningRibbon(36, hcfg.color, hcfg.width, hcfg.phase, hcfg.speed, hcfg.radius, hcfg.isWhite);
    rSlot.slot.mesh.rotation.set(hcfg.rx, hcfg.ry, 0);
    disposables.push(rSlot.slot.geo, rSlot.mat);
    handLightningRightSlots.push(rSlot.slot);
    handLightningRightGroup.add(rSlot.slot.mesh);

    const lSlot = buildCircleLightningRibbon(36, hcfg.color, hcfg.width, hcfg.phase + 1.2, hcfg.speed, hcfg.radius, hcfg.isWhite);
    lSlot.slot.mesh.rotation.set(hcfg.rx, hcfg.ry, 0);
    disposables.push(lSlot.slot.geo, lSlot.mat);
    handLightningLeftSlots.push(lSlot.slot);
    handLightningLeftGroup.add(lSlot.slot.mesh);
  }

  // +15 Flowing lightning ribbons matching transformed weapons on base dual swords
  const baseSwordLightningGroup = new THREE.Group();
  baseSwordLightningGroup.visible = false;
  swordGroup.add(baseSwordLightningGroup);
  const baseSwordAuraPlane = new THREE.Mesh(seraphBladeAuraPlaneGeo, bladeAuraMat);
  baseSwordAuraPlane.position.y = 0.54;
  baseSwordAuraPlane.rotation.y = Math.PI * 0.5;
  const baseSwordAuraPlane2 = new THREE.Mesh(seraphBladeAuraPlaneGeo, bladeAuraMat);
  baseSwordAuraPlane2.position.y = 0.54;
  baseSwordLightningGroup.add(baseSwordAuraPlane, baseSwordAuraPlane2);

  const leftBaseSwordLightningGroup = new THREE.Group();
  leftBaseSwordLightningGroup.visible = false;
  leftSwordGroup.add(leftBaseSwordLightningGroup);
  const leftBaseSwordAuraPlane = new THREE.Mesh(seraphBladeAuraPlaneGeo, bladeAuraMat);
  leftBaseSwordAuraPlane.position.y = 0.54;
  leftBaseSwordAuraPlane.rotation.y = Math.PI * 0.5;
  const leftBaseSwordAuraPlane2 = new THREE.Mesh(seraphBladeAuraPlaneGeo, bladeAuraMat);
  leftBaseSwordAuraPlane2.position.y = 0.54;
  leftBaseSwordLightningGroup.add(leftBaseSwordAuraPlane, leftBaseSwordAuraPlane2);

  for (const cfg of [
    { color: 0xffffff, width: 0.013, phase: 0.3, speed: 4.8, radius: 0.044, isWhite: true },
    { color: 0x38bdf8, width: 0.018, phase: 2.4, speed: -5.4, radius: 0.056, isWhite: false },
    { color: 0x7dd3fc, width: 0.015, phase: 4.5, speed: 6.2, radius: 0.050, isWhite: false },
  ]) {
    const { slot, mat } = buildLightningRibbon(24, cfg.color, cfg.width, cfg.phase, cfg.speed, cfg.radius, cfg.isWhite);
    disposables.push(slot.geo, mat);
    baseSwordLightningSlots.push(slot);
    baseSwordLightningGroup.add(slot.mesh);

    const { slot: lSlot, mat: lMat } = buildLightningRibbon(24, cfg.color, cfg.width, cfg.phase + 1.5, cfg.speed, cfg.radius, cfg.isWhite);
    disposables.push(lSlot.geo, lMat);
    leftBaseSwordLightningSlots.push(lSlot);
    leftBaseSwordLightningGroup.add(lSlot.mesh);
  }

  const baseBowLightningGroup = new THREE.Group();
  baseBowLightningGroup.visible = false;
  bowGroup.add(baseBowLightningGroup);
  const baseBowRingMat = createSoftBowMistMaterial();
  disposables.push(baseBowRingMat);
  const baseBowRingMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.96, 0.96)), baseBowRingMat);
  baseBowRingMesh.position.set(0, 0, 0.014);
  baseBowRingMesh.frustumCulled = false;
  baseBowLightningGroup.add(baseBowRingMesh);
  for (const gcfg of gripCircleConfigs) {
    const { slot, mat } = buildCircleLightningRibbon(
      40,
      gcfg.color,
      gcfg.width * 0.52,
      gcfg.phase + 0.7,
      gcfg.speed * 0.76,
      gcfg.radius * 0.88,
      gcfg.isWhite,
    );
    mat.opacity = gcfg.isWhite ? 0.42 : 0.32;
    slot.mesh.rotation.set(gcfg.rotX, gcfg.rotY, 0);
    disposables.push(slot.geo, mat);
    baseBowLightningSlots.push(slot);
    baseBowLightningGroup.add(slot.mesh);
  }

  // +15 Continuous Curved Lightning Arcs running tip-to-tip along the bow limbs (colored dynamically to match the bow)
  const bowCurveArcConfigs = [
    { color: 0xffffff, width: 0.011, phase: 0.2, speed: 5.4, radius: 0.048, isCore: true },
    { color: 0x38bdf8, width: 0.019, phase: 1.9, speed: -4.8, radius: 0.058, isCore: false },
    { color: 0x7dd3fc, width: 0.017, phase: 3.7, speed: 6.1, radius: 0.066, isCore: false },
    { color: 0xffffff, width: 0.0095, phase: 5.1, speed: -6.5, radius: 0.052, isCore: true },
  ];
  for (const bcfg of bowCurveArcConfigs) {
    const slot = buildBowCurveLightningRibbon(
      34,
      bcfg.color,
      bcfg.width,
      bcfg.phase,
      bcfg.speed,
      bcfg.radius,
      bcfg.isCore,
    );
    disposables.push(slot.geo, slot.mat);
    bowCurveLightningSlots.push(slot);
    baseBowLightningGroup.add(slot.mesh);
  }

  // +15 Bow Shimmering Diamond-Dust Sparkles along the bow stave & aura
  const bowMoteCount = 68;
  const bowMotePositions = new Float32Array(bowMoteCount * 3);
  const bowMoteColors = new Float32Array(bowMoteCount * 3);
  const bowMoteSeeds = new Float32Array(bowMoteCount);
  for (let i = 0; i < bowMoteCount; i++) {
    bowMoteSeeds[i] = (i / bowMoteCount) * Math.PI * 2 + (i % 7) * 0.43;
    bowMoteColors[i * 3] = 1;
    bowMoteColors[i * 3 + 1] = 1;
    bowMoteColors[i * 3 + 2] = 1;
  }
  const bowMoteGeo = trackGeo(new THREE.BufferGeometry());
  const bowMotePosAttr = new THREE.BufferAttribute(bowMotePositions, 3);
  bowMotePosAttr.setUsage(THREE.DynamicDrawUsage);
  const bowMoteColAttr = new THREE.BufferAttribute(bowMoteColors, 3);
  bowMoteColAttr.setUsage(THREE.DynamicDrawUsage);
  bowMoteGeo.setAttribute('position', bowMotePosAttr);
  bowMoteGeo.setAttribute('color', bowMoteColAttr);
  const bowMoteMat = new THREE.PointsMaterial({
    map: textures.sparkSprite,
    color: 0xffffff,
    size: 0.072,
    transparent: true,
    opacity: 0.92,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  disposables.push(bowMoteMat);
  const bowUpgradeMotes = new THREE.Points(bowMoteGeo, bowMoteMat);
  bowUpgradeMotes.frustumCulled = false;
  bowUpgradeMotes.renderOrder = 5;
  baseBowLightningGroup.add(bowUpgradeMotes);

  // Soft volumetric mist puffs gently enveloping the full bow arc
  const bowMistCount = 28;
  const bowMistPositions = new Float32Array(bowMistCount * 3);
  const bowMistSeeds = new Float32Array(bowMistCount);
  for (let i = 0; i < bowMistCount; i++) {
    bowMistSeeds[i] = (i / bowMistCount) * Math.PI * 2 + (i % 5) * 0.57;
  }
  const bowMistGeo = trackGeo(new THREE.BufferGeometry());
  const bowMistPosAttr = new THREE.BufferAttribute(bowMistPositions, 3);
  bowMistPosAttr.setUsage(THREE.DynamicDrawUsage);
  bowMistGeo.setAttribute('position', bowMistPosAttr);
  const bowMistMat = new THREE.PointsMaterial({
    map: textures.softGlowSprite,
    color: 0xbae6fd,
    size: 0.36,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  disposables.push(bowMistMat);
  const bowUpgradeMist = new THREE.Points(bowMistGeo, bowMistMat);
  bowUpgradeMist.frustumCulled = false;
  bowUpgradeMist.renderOrder = 2;
  baseBowLightningGroup.add(bowUpgradeMist);

  // Mage Orb Upgrade Aura (+6/+8 omnidirectional glow + starlight motes around staff tip, +13 hand lightning, +15 tip+hand lightning)
  const upgradeOrbAuraGroup = new THREE.Group();
  upgradeOrbAuraGroup.visible = false;
  orbTipAuraGroup.add(upgradeOrbAuraGroup);

  const leftUpgradeOrbAuraGroup = new THREE.Group();
  leftUpgradeOrbAuraGroup.visible = false;
  leftOrbTipAuraGroup.add(leftUpgradeOrbAuraGroup);

  const upgradeOrbAuraMat = createWhiteWeaponGlowShaderMaterial(true);
  disposables.push(upgradeOrbAuraMat);
  const upOrbAuraGeo = trackGeo(new THREE.PlaneGeometry(0.38, 0.38));
  const upOrbP1 = new THREE.Mesh(upOrbAuraGeo, upgradeOrbAuraMat);
  upOrbP1.frustumCulled = false;
  const upOrbP2 = new THREE.Mesh(upOrbAuraGeo, upgradeOrbAuraMat);
  upOrbP2.rotation.y = Math.PI * 0.5;
  upOrbP2.frustumCulled = false;
  const upOrbP3 = new THREE.Mesh(upOrbAuraGeo, upgradeOrbAuraMat);
  upOrbP3.rotation.x = Math.PI * 0.5;
  upOrbP3.frustumCulled = false;
  upgradeOrbAuraGroup.add(upOrbP1, upOrbP2, upOrbP3);

  const upgradeOrbTipMistMat = createSoftBowMistMaterial();
  (upgradeOrbTipMistMat.uniforms.uOuterColor.value as THREE.Vector3).set(0.62, 0.24, 1.32);
  (upgradeOrbTipMistMat.uniforms.uCoreColor.value as THREE.Vector3).set(0.95, 0.68, 1.52);
  upgradeOrbTipMistMat.uniforms.uIntensity.value = 0.0;
  disposables.push(upgradeOrbTipMistMat);
  const tipHaloPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.46, 0.46));
  const tipHaloA = new THREE.Mesh(tipHaloPlaneGeo, upgradeOrbTipMistMat);
  tipHaloA.frustumCulled = false;
  const tipHaloB = new THREE.Mesh(tipHaloPlaneGeo, upgradeOrbTipMistMat);
  tipHaloB.rotation.y = Math.PI * 0.5;
  tipHaloB.frustumCulled = false;
  const tipHaloC = new THREE.Mesh(tipHaloPlaneGeo, upgradeOrbTipMistMat);
  tipHaloC.rotation.x = Math.PI * 0.5;
  tipHaloC.frustumCulled = false;
  upgradeOrbAuraGroup.add(tipHaloA, tipHaloB, tipHaloC);

  const orbMoteCount = 12;
  const orbUpgradeMotePositions = new Float32Array(orbMoteCount * 3);
  const orbUpgradeMoteSeeds = new Float32Array(orbMoteCount);
  for (let i = 0; i < orbMoteCount; i++) {
    orbUpgradeMoteSeeds[i] = i * 1.47 + 0.5;
  }
  const orbMoteGeo = trackGeo(new THREE.BufferGeometry());
  orbMoteGeo.setAttribute('position', new THREE.BufferAttribute(orbUpgradeMotePositions, 3));
  const orbMoteMat = new THREE.PointsMaterial({
    map: textures.sparkSprite,
    color: 0xe9d5ff,
    size: 0.085,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  disposables.push(orbMoteMat);
  const orbUpgradeMotes = new THREE.Points(orbMoteGeo, orbMoteMat);
  orbUpgradeMotes.frustumCulled = false;
  upgradeOrbAuraGroup.add(orbUpgradeMotes);

  const leftUpOrbP1 = new THREE.Mesh(upOrbAuraGeo, upgradeOrbAuraMat);
  const leftUpOrbP2 = new THREE.Mesh(upOrbAuraGeo, upgradeOrbAuraMat);
  leftUpOrbP2.rotation.y = Math.PI * 0.5;
  leftUpgradeOrbAuraGroup.add(leftUpOrbP1, leftUpOrbP2);

  const orbHandLightningRightGroup = new THREE.Group();
  orbHandLightningRightGroup.position.set(0.006, 0.012, 0.022);
  orbHandLightningRightGroup.visible = false;
  rightArm.wrist.add(orbHandLightningRightGroup);

  const orbHandLightningLeftGroup = new THREE.Group();
  orbHandLightningLeftGroup.position.set(-0.006, 0.012, 0.022);
  orbHandLightningLeftGroup.visible = false;
  leftArm.wrist.add(orbHandLightningLeftGroup);

  const orbHandRingCfg = [
    { color: 0xc084fc, width: 0.0095, phase: 0.3, speed: 7.4, radius: 0.118, isWhite: true, rx: 0.82, ry: 0.35 },
    { color: 0x6d28d9, width: 0.0125, phase: 2.1, speed: -6.2, radius: 0.136, isWhite: false, rx: -0.68, ry: 1.05 },
    { color: 0xe879f9, width: 0.0085, phase: 4.0, speed: 8.1, radius: 0.125, isWhite: true, rx: 0.15, ry: -0.85 },
  ];
  for (const ocfg of orbHandRingCfg) {
    const rSlot = buildCircleLightningRibbon(36, ocfg.color, ocfg.width, ocfg.phase, ocfg.speed, ocfg.radius, ocfg.isWhite);
    rSlot.slot.mesh.rotation.set(ocfg.rx, ocfg.ry, 0);
    disposables.push(rSlot.slot.geo, rSlot.mat);
    orbHandLightningRightSlots.push(rSlot.slot);
    orbHandLightningRightGroup.add(rSlot.slot.mesh);

    const lSlot = buildCircleLightningRibbon(36, ocfg.color, ocfg.width, ocfg.phase + 1.4, ocfg.speed, ocfg.radius, ocfg.isWhite);
    lSlot.slot.mesh.rotation.set(ocfg.rx, -ocfg.ry, 0);
    disposables.push(lSlot.slot.geo, lSlot.mat);
    orbHandLightningLeftSlots.push(lSlot.slot);
    orbHandLightningLeftGroup.add(lSlot.slot.mesh);
  }

  const baseOrbLightningGroup = new THREE.Group();
  baseOrbLightningGroup.visible = false;
  orbTipAuraGroup.add(baseOrbLightningGroup);

  const leftBaseOrbLightningGroup = new THREE.Group();
  leftBaseOrbLightningGroup.visible = false;
  leftOrbTipAuraGroup.add(leftBaseOrbLightningGroup);

  const baseOrbRingMat = createGripLightningRingMaterial(true);
  disposables.push(baseOrbRingMat);
  const baseOrbRingGeo = trackGeo(new THREE.PlaneGeometry(0.54, 0.54));
  const baseOrbRingMesh = new THREE.Mesh(baseOrbRingGeo, baseOrbRingMat);
  baseOrbRingMesh.frustumCulled = false;
  const baseOrbRingMeshSide = new THREE.Mesh(baseOrbRingGeo, baseOrbRingMat);
  baseOrbRingMeshSide.rotation.y = Math.PI * 0.5;
  baseOrbRingMeshSide.frustumCulled = false;
  baseOrbLightningGroup.add(baseOrbRingMesh, baseOrbRingMeshSide);

  const leftBaseOrbRingMesh = new THREE.Mesh(baseOrbRingGeo, baseOrbRingMat);
  leftBaseOrbRingMesh.frustumCulled = false;
  leftBaseOrbLightningGroup.add(leftBaseOrbRingMesh);

  const tipLightningCfg = [
    { color: 0x4c1d95, width: 0.015, phase: 0.2, speed: 6.4, radius: 0.148, isWhite: false, rx: 0.24, ry: 0.16 },
    { color: 0xc084fc, width: 0.012, phase: 2.1, speed: -7.1, radius: 0.168, isWhite: true, rx: -0.46, ry: 0.82 },
    { color: 0xe879f9, width: 0.011, phase: 4.3, speed: 7.9, radius: 0.158, isWhite: true, rx: 0.94, ry: -0.52 },
  ];
  for (const tcfg of tipLightningCfg) {
    const rSlot = buildCircleLightningRibbon(36, tcfg.color, tcfg.width, tcfg.phase, tcfg.speed, tcfg.radius, tcfg.isWhite);
    rSlot.slot.mesh.rotation.set(tcfg.rx, tcfg.ry, 0);
    disposables.push(rSlot.slot.geo, rSlot.mat);
    baseOrbLightningSlots.push(rSlot.slot);
    baseOrbLightningGroup.add(rSlot.slot.mesh);

    const lSlot = buildCircleLightningRibbon(36, tcfg.color, tcfg.width, tcfg.phase + 1.3, tcfg.speed, tcfg.radius, tcfg.isWhite);
    lSlot.slot.mesh.rotation.set(tcfg.rx, -tcfg.ry, 0);
    disposables.push(lSlot.slot.geo, lSlot.mat);
    leftBaseOrbLightningSlots.push(lSlot.slot);
    leftBaseOrbLightningGroup.add(lSlot.slot.mesh);
  }

  // Armor Set Shoulder Butterfly Companion (+6 / +8 / +13 / +15)
  const butterflyRoot = new THREE.Group();
  butterflyRoot.position.set(0.275, 0.365, -0.015);
  butterflyRoot.visible = false;
  chest.add(butterflyRoot);

  const butterflyMotion = new THREE.Group();
  butterflyRoot.add(butterflyMotion);

  const bfBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x94a3b8,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.45,
  });
  const bfWingMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.72,
    roughness: 0.25,
    metalness: 0.15,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  const bfWingAccentMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfb923c,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    side: THREE.DoubleSide,
  });
  disposables.push(bfBodyMat, bfWingMat, bfWingAccentMat);

  const bfThorax = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.009, 0.048, 4, 8)), bfBodyMat);
  bfThorax.rotation.x = Math.PI * 0.42;
  butterflyMotion.add(bfThorax);

  const bfWingShape = new THREE.Shape();
  bfWingShape.moveTo(0, 0);
  bfWingShape.bezierCurveTo(0.03, 0.055, 0.088, 0.068, 0.092, 0.025);
  bfWingShape.bezierCurveTo(0.095, -0.01, 0.062, -0.024, 0.036, -0.022);
  bfWingShape.bezierCurveTo(0.065, -0.035, 0.064, -0.072, 0.024, -0.068);
  bfWingShape.bezierCurveTo(0.005, -0.065, 0, -0.035, 0, 0);
  const bfWingGeo = trackGeo(new THREE.ShapeGeometry(bfWingShape, 12));

  const bfInnerWingShape = new THREE.Shape();
  bfInnerWingShape.moveTo(0.012, 0.002);
  bfInnerWingShape.bezierCurveTo(0.035, 0.036, 0.068, 0.038, 0.068, 0.015);
  bfInnerWingShape.bezierCurveTo(0.066, -0.005, 0.038, -0.012, 0.012, 0.002);
  const bfInnerWingGeo = trackGeo(new THREE.ShapeGeometry(bfInnerWingShape, 8));

  const butterflyLeftWing = new THREE.Group();
  butterflyLeftWing.position.set(-0.007, 0.006, 0);
  const bfLwMain = new THREE.Mesh(bfWingGeo, bfWingMat);
  bfLwMain.scale.x = -1;
  bfLwMain.rotation.x = -Math.PI * 0.36;
  const bfLwAccent = new THREE.Mesh(bfInnerWingGeo, bfWingAccentMat);
  bfLwAccent.scale.x = -1;
  bfLwAccent.rotation.x = -Math.PI * 0.36;
  bfLwAccent.position.z = 0.002;
  butterflyLeftWing.add(bfLwMain, bfLwAccent);
  butterflyMotion.add(butterflyLeftWing);

  const butterflyRightWing = new THREE.Group();
  butterflyRightWing.position.set(0.007, 0.006, 0);
  const bfRwMain = new THREE.Mesh(bfWingGeo, bfWingMat);
  bfRwMain.rotation.x = -Math.PI * 0.36;
  const bfRwAccent = new THREE.Mesh(bfInnerWingGeo, bfWingAccentMat);
  bfRwAccent.rotation.x = -Math.PI * 0.36;
  bfRwAccent.position.z = 0.002;
  butterflyRightWing.add(bfRwMain, bfRwAccent);
  butterflyMotion.add(butterflyRightWing);

  const bfWhiteAuraMat = createButterflyAuraShaderMaterial(0xffffff);
  const bfOrangeAuraMat = createButterflyAuraShaderMaterial(0xff7a18);
  disposables.push(bfWhiteAuraMat, bfOrangeAuraMat);
  const bfAuraGeo = trackGeo(new THREE.PlaneGeometry(0.28, 0.28));
  const butterflyWhiteAura = new THREE.Mesh(bfAuraGeo, bfWhiteAuraMat);
  butterflyWhiteAura.frustumCulled = false;
  const butterflyOrangeAura = new THREE.Mesh(bfAuraGeo, bfOrangeAuraMat);
  butterflyOrangeAura.position.z = -0.005;
  butterflyOrangeAura.frustumCulled = false;
  butterflyMotion.add(butterflyWhiteAura, butterflyOrangeAura);

  const bfMotePositions = new Float32Array(6 * 3);
  const bfMoteGeo = trackGeo(new THREE.BufferGeometry());
  bfMoteGeo.setAttribute('position', new THREE.BufferAttribute(bfMotePositions, 3));
  const bfMoteMat = new THREE.PointsMaterial({
    map: textures.sparkSprite,
    color: 0xffffff,
    size: 0.055,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  disposables.push(bfMoteMat);
  const butterflyMotes = new THREE.Points(bfMoteGeo, bfMoteMat);
  butterflyMotes.frustumCulled = false;
  butterflyMotion.add(butterflyMotes);

  // Armor +15 Dimensional Vapor Mist + Slow-Blinking Sparkle Aura (chest=0, arms=1, legs=2 — NEVER helm)
  const { bodyMat: armorPlus15BodyMat, glowMat: armorPlus15AuraMat } = createArmorPlus15AuraMaterials();
  disposables.push(armorPlus15BodyMat, armorPlus15AuraMat);
  const armorPlus15AuraNodes: THREE.Points[] = [];

  const createBoneArmorAuraCloud = (
    parentBone: THREE.Object3D,
    slotIndex: 0 | 1 | 2,
    mistCount: number,
    sparkleCount: number,
    radMin: number,
    radMax: number,
    yMin: number,
    yMax: number,
    seedBase: number,
  ): THREE.Points => {
    const total = mistCount + sparkleCount;
    const pos = new Float32Array(total * 3);
    const phases = new Float32Array(total);
    const kinds = new Float32Array(total);
    const sizes = new Float32Array(total);
    const slots = new Float32Array(total);
    const drifts = new Float32Array(total * 3);

    const seeded = (n: number) => {
      const s = Math.sin(seedBase * 12.9898 + n * 78.233) * 43758.5453;
      return s - Math.floor(s);
    };

    for (let i = 0; i < total; i++) {
      const isSparkle = i >= mistCount;
      const u1 = seeded(i * 4 + 1);
      const u2 = seeded(i * 4 + 2);
      const u3 = seeded(i * 4 + 3);
      const u4 = seeded(i * 4 + 4);
      const ang = (i / Math.max(1, total)) * Math.PI * 2 + u1 * 1.1;
      const r = radMin + (radMax - radMin) * (isSparkle ? 0.35 + u2 * 0.65 : u2);
      const y = yMin + (yMax - yMin) * u3;

      pos[i * 3] = Math.cos(ang) * r;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.sin(ang) * r;

      phases[i] = u4 * Math.PI * 2;
      kinds[i] = isSparkle ? 1.0 : 0.0;
      sizes[i] = isSparkle ? 0.075 + u1 * 0.060 : 0.25 + u1 * 0.15;
      slots[i] = slotIndex;

      drifts[i * 3] = Math.cos(ang + 0.8) * (isSparkle ? 0.024 : 0.032);
      drifts[i * 3 + 1] = (isSparkle ? 0.022 : 0.034) * (0.65 + u2 * 0.65);
      drifts[i * 3 + 2] = Math.sin(ang + 0.8) * (isSparkle ? 0.024 : 0.032);
    }

    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSlot', new THREE.BufferAttribute(slots, 1));
    geo.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 3));

    const bodyPts = new THREE.Points(geo, armorPlus15BodyMat);
    bodyPts.visible = false;
    bodyPts.frustumCulled = false;
    bodyPts.renderOrder = 13;
    bodyPts.userData.armorSlotIndex = slotIndex;
    parentBone.add(bodyPts);
    armorPlus15AuraNodes.push(bodyPts);

    const glowPts = new THREE.Points(geo, armorPlus15AuraMat);
    glowPts.visible = false;
    glowPts.frustumCulled = false;
    glowPts.renderOrder = 14;
    glowPts.userData.armorSlotIndex = slotIndex;
    parentBone.add(glowPts);
    armorPlus15AuraNodes.push(glowPts);
    return glowPts;
  };

  createBoneArmorAuraCloud(chest, 0, 16, 20, 0.15, 0.26, -0.18, 0.27, 11);
  createBoneArmorAuraCloud(leftArm.elbow, 1, 8, 11, 0.065, 0.135, -0.32, 0.22, 23);
  createBoneArmorAuraCloud(rightArm.elbow, 1, 8, 11, 0.065, 0.135, -0.32, 0.22, 37);
  createBoneArmorAuraCloud(leftLeg.knee, 2, 9, 12, 0.085, 0.165, -0.34, 0.34, 53);
  createBoneArmorAuraCloud(rightLeg.knee, 2, 9, 12, 0.085, 0.165, -0.34, 0.34, 71);

  // Light dust trail particles beneath Assassin running boots
  const ASSASSIN_DUST_COUNT = 22;
  const assassinSprintDustPositions = new Float32Array(ASSASSIN_DUST_COUNT * 3);
  for (let i = 0; i < ASSASSIN_DUST_COUNT; i++) {
    assassinSprintDustPositions[i * 3 + 1] = -999;
  }
  const assassinDustGeo = trackGeo(new THREE.BufferGeometry());
  assassinDustGeo.setAttribute('position', new THREE.BufferAttribute(assassinSprintDustPositions, 3));
  const assassinDustMat = new THREE.PointsMaterial({
    map: textures.sparkSprite,
    color: 0xd6d3d1,
    size: 0.24,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  disposables.push(assassinDustMat);
  const assassinSprintDustPoints = new THREE.Points(assassinDustGeo, assassinDustMat);
  assassinSprintDustPoints.visible = false;
  assassinSprintDustPoints.frustumCulled = false;
  group.add(assassinSprintDustPoints);

  return {
    rig: {
      root: group,
      pelvis,
      waist,
      chest,
      neck,
      head,
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      leftWrist: leftArm.wrist,
      leftFingers: leftArm.fingers,
      leftThumb: leftArm.thumb,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
      rightWrist: rightArm.wrist,
      rightFingers: rightArm.fingers,
      rightThumb: rightArm.thumb,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      leftAnkle: leftLeg.ankle,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      rightAnkle: rightLeg.ankle,
      leftTasset,
      rightTasset,
      capeUpper,
      capeMid,
      capeLower,
      swordGroup,
      leftSwordGroup,
      sSwordMount: sSwordGroup,
      leftSeraphSwordMount: leftSeraphSword,
      shieldGroup,
      bowGroup,
      seraphBowMount: seraphBowGroup,
      bowGripAuraGroup,
      bowGripRingMesh,
      quiverGroup,
      nockedArrow,
      bowStringTop,
      bowStringBottom,
      orbGroup,
      leftOrbGroup,
      seraphOrbMount,
      leftSeraphOrbMount,
      orbTipAuraGroup,
      leftOrbTipAuraGroup,
      daggerGroup,
      leftDaggerGroup,
      assTransformSwordRightGroup,
      assTransformSwordLeftGroup,
      wolfClawRightGroup,
      wolfClawLeftGroup,
      wolfShadowAuraGroup,
      wolfShadowElectricGroup,
      wolfRisingShadowGroup,
      wolfRisingEmbers,
      wolfDarkMistParticles,
      slashTrailMesh,
      leftSlashTrailMesh,
      bashTrailMesh,
      slashLight,
      leftWingRoot: leftWing.wingRoot,
      leftWingMid: leftWing.wingMid,
      leftWingTip: leftWing.wingTip,
      rightWingRoot: rightWing.wingRoot,
      rightWingMid: rightWing.wingMid,
      rightWingTip: rightWing.wingTip,
      auraGroup,
      auraVeilMesh,
      auraRuneMesh,
      transformBeamMesh,
      auraParticles,
      bodyElectricGroup,
      upgradeSwordAuraGroup,
      leftUpgradeSwordAuraGroup,
      upgradeBowAuraGroup,
      upgradeBowDefaultAura,
      upgradeOrbAuraGroup,
      leftUpgradeOrbAuraGroup,
      orbUpgradeMotes,
      upgradeDaggerAuraGroup,
      leftUpgradeDaggerAuraGroup,
      handLightningRightGroup,
      handLightningLeftGroup,
      orbHandLightningRightGroup,
      orbHandLightningLeftGroup,
      baseSwordLightningGroup,
      leftBaseSwordLightningGroup,
      baseBowLightningGroup,
      bowUpgradeMotes,
      bowUpgradeMist,
      baseOrbLightningGroup,
      leftBaseOrbLightningGroup,
      baseDaggerLightningGroup,
      leftBaseDaggerLightningGroup,
      butterflyRoot,
      butterflyMotion,
      butterflyLeftWing,
      butterflyRightWing,
      butterflyWhiteAura,
      butterflyOrangeAura,
      butterflyMotes,
      armorPlus15AuraNodes,
      assassinSprintDustPoints,
    },
    baseSwordMeshes,
    leftBaseSwordMeshes,
    seraphicSwordMeshes,
    seraphicProceduralSwordMeshes,
    baseBowMeshes,
    seraphicBowMeshes,
    seraphicProceduralBowMeshes,
    baseOrbMeshes,
    seraphicOrbMeshes,
    leftSeraphicOrbMeshes,
    seraphicProceduralOrbMeshes,
    leftSeraphicProceduralOrbMeshes,
    baseDaggerMeshes,
    leftBaseDaggerMeshes,
    assTransformProceduralSwordMeshes,
    assTransformSwordLightningSlotsRight,
    assTransformSwordLightningSlotsLeft,
    lightningRibbons,
    circleLightningRibbons,
    handLightningRightSlots,
    handLightningLeftSlots,
    orbHandLightningRightSlots,
    orbHandLightningLeftSlots,
    baseSwordLightningSlots,
    leftBaseSwordLightningSlots,
    baseBowLightningSlots,
    bowCurveLightningSlots,
    baseOrbLightningSlots,
    leftBaseOrbLightningSlots,
    seraphOrbLightningSlots,
    leftSeraphOrbLightningSlots,
    baseDaggerLightningSlots,
    leftBaseDaggerLightningSlots,
    wolfShadowElectricSlots,
    bodyElectricSlots,
    wolfRisingPlumes,
    wolfShadowCylMatOuter,
    wolfShadowCylMatInner,
    wolfShadowPlumeMatA,
    wolfShadowPlumeMatB,
    bladeAuraMat,
    assTransformSwordGlowMat,
    upgradeSwordAuraMat,
    upgradeBowAuraMat,
    upgradeOrbAuraMat,
    upgradeDaggerAuraMat,
    gripRingMat,
    baseBowRingMat,
    baseOrbRingMat,
    orbSeraphRingMat,
    upgradeOrbTipMistMat,
    armorPlus15BodyMat,
    armorPlus15AuraMat,
    bowStringMat,
    weaponMaterials: {
      swordBladeMat,
      swordGuardMat,
      shieldBodyMat,
      bowStaveMat,
      bowTrimMat,
    },
    featherWindUniforms,
    auraParticlePhases,
    auraParticleRadii,
    auraParticleSpeeds,
    auraParticlePositions,
    wolfRisingEmberPositions,
    wolfRisingEmberPhases,
    wolfRisingEmberSpeeds,
    wolfDarkMistPositions,
    wolfDarkMistPhases,
    wolfDarkMistSpeeds,
    bowMotePositions,
    bowMoteColors,
    bowMoteSeeds,
    bowMistPositions,
    bowMistSeeds,
    orbUpgradeMotePositions,
    orbUpgradeMoteSeeds,
    butterflyMotePositions: bfMotePositions,
    assassinSprintDustPositions,
    slashCrescentGeo,
    spinCrescentGeo,
    disposables,
  };
}
