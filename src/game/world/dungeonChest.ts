import * as THREE from 'three';

function createWoodPlankTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3b2113';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal plank seams & rich walnut grain
  for (let p = 0; p < 6; p++) {
    const y = Math.floor((p / 6) * 256);
    const h = Math.ceil(256 / 6);
    const shade = 48 + ((p * 17) % 18);
    ctx.fillStyle = `rgb(${shade + 18}, ${shade - 8}, ${Math.max(12, shade - 28)})`;
    ctx.fillRect(0, y + 2, 256, h - 3);

    for (let g = 0; g < 22; g++) {
      const gy = y + 3 + ((g * 7 + p * 11) % (h - 5));
      ctx.strokeStyle = g % 2 === 0 ? 'rgba(24, 10, 4, 0.35)' : 'rgba(130, 82, 42, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(85, gy + Math.sin(g) * 2.5, 170, gy - Math.cos(g) * 2.5, 256, gy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(14, 6, 2, 0.72)';
    ctx.fillRect(0, y, 256, 2.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHpBarTexture(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, tex };
}

/**
 * Composite multi-part 3D Demon Lord Treasure Chest.
 * Pivoted at bottom-center so it sits flush on surfaceHeightAt(x, z).
 */
export class DemonDungeonChest {
  public readonly group = new THREE.Group();
  public readonly position = new THREE.Vector3();
  public hp: number;
  public readonly maxHp: number;
  public isBroken = false;

  private readonly lidPivot = new THREE.Group();
  private readonly innerGlowLight: THREE.PointLight;
  private readonly auraRing: THREE.Mesh;
  private readonly auraMat: THREE.MeshBasicMaterial;
  private readonly lockRing: THREE.Mesh;
  private readonly lockRingMat: THREE.MeshBasicMaterial;
  private readonly goldTrimMat: THREE.MeshStandardMaterial;
  private readonly lockGemMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly hpSprite: THREE.Sprite;
  private readonly hpBar: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture };
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private hitShakeTimer = 0;
  private flashTimer = 0;
  private openProgress = 0;
  private animClock = 0;
  private isLocked = false;
  private disposed = false;

  constructor(x: number, y: number, z: number, maxHp: number, yaw = -Math.PI / 2) {
    this.maxHp = Math.max(1, Math.round(maxHp));
    this.hp = this.maxHp;
    this.position.set(x, y, z);
    this.group.position.copy(this.position);
    this.group.rotation.y = yaw;

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    const woodTex = track(createWoodPlankTexture());
    this.woodMat = track(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0x9c6b42,
        roughness: 0.72,
        metalness: 0.08,
      }),
    );

    this.goldTrimMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.24,
        metalness: 0.88,
        emissive: 0x5c3a00,
        emissiveIntensity: 0.22,
      }),
    );

    const ironMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2f2d34,
        roughness: 0.42,
        metalness: 0.82,
      }),
    );

    this.lockGemMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xff3b30,
        emissive: 0xff2200,
        emissiveIntensity: 1.85,
        roughness: 0.12,
        metalness: 0.25,
      }),
    );

    const treasureGoldMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xb45309,
        emissiveIntensity: 0.55,
        roughness: 0.18,
        metalness: 0.94,
      }),
    );

    // Contact shadow disc grounded just above floor
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext('2d')!;
    const sGrad = sCtx.createRadialGradient(64, 64, 12, 64, 64, 60);
    sGrad.addColorStop(0, 'rgba(0,0,0,0.62)');
    sGrad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 128, 128);
    const shadowTex = track(new THREE.CanvasTexture(shadowCanvas));
    const shadowDisc = new THREE.Mesh(
      track(new THREE.PlaneGeometry(4.2, 3.0)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }),
      ),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    this.group.add(shadowDisc);

    // Soft golden floor aura ring beneath chest
    this.auraMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.auraRing = new THREE.Mesh(track(new THREE.RingGeometry(1.65, 2.05, 32)), this.auraMat);
    this.auraRing.rotation.x = -Math.PI / 2;
    this.auraRing.position.y = 0.06;
    this.group.add(this.auraRing);

    // Target-lock indicator ring when clicked/selected
    this.lockRingMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xff3b30,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.lockRing = new THREE.Mesh(track(new THREE.RingGeometry(1.88, 2.16, 36)), this.lockRingMat);
    this.lockRing.rotation.x = -Math.PI / 2;
    this.lockRing.position.y = 0.08;
    this.lockRing.visible = false;
    this.group.add(this.lockRing);

    // Plinth feet (4 forged iron-and-gold corner feet)
    const footGeo = track(new THREE.BoxGeometry(0.36, 0.16, 0.36));
    for (const fx of [-1.05, 1.05]) {
      for (const fz of [-0.66, 0.66]) {
        const foot = new THREE.Mesh(footGeo, ironMat);
        foot.position.set(fx, 0.08, fz);
        foot.castShadow = true;
        this.group.add(foot);
      }
    }

    // Main chest lower coffer body (width 2.3m, height 0.96m, depth 1.48m)
    const baseBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.92, 1.48)), this.woodMat);
    baseBody.position.y = 0.6;
    baseBody.castShadow = true;
    baseBody.receiveShadow = true;
    this.group.add(baseBody);

    // Dark recessed interior rim + brimming pile of gleaming gold & gems revealed on open
    const goldMound = new THREE.Mesh(track(new THREE.SphereGeometry(0.95, 14, 10)), treasureGoldMat);
    goldMound.scale.set(1.02, 0.32, 0.6);
    goldMound.position.set(0, 1.04, 0);
    this.group.add(goldMound);

    const gemColors = [0xef4444, 0x38bdf8, 0x34d399, 0xc084fc];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const gMesh = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.13, 8, 6)),
        track(
          new THREE.MeshStandardMaterial({
            color: gemColors[i % gemColors.length],
            emissive: gemColors[i % gemColors.length],
            emissiveIntensity: 0.9,
            roughness: 0.1,
            metalness: 0.3,
          }),
        ),
      );
      gMesh.position.set(Math.cos(ang) * 0.55, 1.2 + (i % 2) * 0.08, Math.sin(ang) * 0.32);
      gMesh.rotation.set(i * 0.5, i * 0.7, 0);
      this.group.add(gMesh);
    }

    // Gold vertical reinforcement straps & corner brackets on body
    const strapGeo = track(new THREE.BoxGeometry(0.18, 0.98, 1.56));
    for (const sx of [-1.06, -0.44, 0.44, 1.06]) {
      const strap = new THREE.Mesh(strapGeo, this.goldTrimMat);
      strap.position.set(sx, 0.61, 0);
      strap.castShadow = true;
      this.group.add(strap);
    }

    // Lower & upper horizontal waist trim molding
    const waistGeo = track(new THREE.BoxGeometry(2.42, 0.12, 1.6));
    const lowerTrim = new THREE.Mesh(waistGeo, this.goldTrimMat);
    lowerTrim.position.y = 0.2;
    const upperTrim = new THREE.Mesh(waistGeo, this.goldTrimMat);
    upperTrim.position.y = 1.04;
    this.group.add(lowerTrim, upperTrim);

    // Side forged carrying ring handles
    const ringGeo = track(new THREE.TorusGeometry(0.18, 0.04, 6, 12));
    for (const side of [-1, 1]) {
      const handle = new THREE.Mesh(ringGeo, this.goldTrimMat);
      handle.position.set(side * 1.2, 0.64, 0);
      handle.rotation.y = Math.PI / 2;
      this.group.add(handle);
    }

    // Rear brass hinges & Vaulted Arched Lid (pivots cleanly at back seam)
    this.lidPivot.position.set(0, 1.06, -0.74);
    this.group.add(this.lidPivot);

    const lidArc = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.74, 0.74, 2.3, 14, 1, false, 0, Math.PI)),
      this.woodMat,
    );
    lidArc.rotation.z = Math.PI / 2;
    lidArc.rotation.y = Math.PI / 2;
    // Cylinder half-arc aligns +Z/+Y when rotated: orient cleanly so curved vault faces UP!
    lidArc.rotation.set(0, 0, Math.PI / 2);
    lidArc.scale.set(0.76, 1, 1);
    lidArc.position.set(0, 0.02, 0.74);
    lidArc.castShadow = true;
    this.lidPivot.add(lidArc);

    // Arched gold ribs spanning the curved lid
    const ribGeo = track(new THREE.TorusGeometry(0.75, 0.065, 6, 16, Math.PI));
    for (const rx of [-1.06, -0.44, 0.44, 1.06]) {
      const rib = new THREE.Mesh(ribGeo, this.goldTrimMat);
      rib.rotation.y = Math.PI / 2;
      rib.scale.set(1, 0.76, 1);
      rib.position.set(rx, 0.02, 0.74);
      this.lidPivot.add(rib);
    }

    // Lid bottom sealing lip
    const lidLip = new THREE.Mesh(track(new THREE.BoxGeometry(2.38, 0.12, 1.56)), this.goldTrimMat);
    lidLip.position.set(0, 0.04, 0.74);
    this.lidPivot.add(lidLip);

    // Front ornate skull/shield clasp lock + glowing crimson core gem
    const claspPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.56, 0.14)), this.goldTrimMat);
    claspPlate.position.set(0, 0.88, 0.78);
    const lockGem = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 8, 6)), this.lockGemMat);
    lockGem.scale.set(1.0, 1.2, 0.72);
    lockGem.position.set(0, 0.9, 0.88);
    this.group.add(claspPlate, lockGem);

    // Warm treasure point light (gentle range so it illuminates Room 6 floor naturally)
    this.innerGlowLight = new THREE.PointLight(0xffb830, 2.2, 11, 1.7);
    this.innerGlowLight.position.set(0, 1.65, 0);
    this.group.add(this.innerGlowLight);

    // Floating crisp HP Bar Sprite
    this.hpBar = createHpBarTexture();
    track(this.hpBar.tex);
    const hpMat = track(
      new THREE.SpriteMaterial({
        map: this.hpBar.tex,
        transparent: true,
        depthTest: false,
      }),
    );
    this.hpSprite = new THREE.Sprite(hpMat);
    this.hpSprite.position.set(0, 2.55, 0);
    this.hpSprite.scale.set(3.2, 0.7, 1);
    this.hpSprite.renderOrder = 20;
    this.group.add(this.hpSprite);
    this.redrawHpBar();
  }

  private redrawHpBar(): void {
    const { ctx, canvas, tex } = this.hpBar;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (this.isBroken) {
      tex.needsUpdate = true;
      return;
    }

    // Label
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.92)';
    ctx.strokeText('กล่องสมบัติจอมมาร', w / 2, 19);
    ctx.fillStyle = '#fde68a';
    ctx.fillText('กล่องสมบัติจอมมาร', w / 2, 19);

    // Bar frame
    const bx = 20;
    const by = 27;
    const bw = w - 40;
    const bh = 18;
    ctx.fillStyle = 'rgba(18, 12, 8, 0.88)';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    const pct = Math.max(0, Math.min(1, this.hp / this.maxHp));
    if (pct > 0) {
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0, '#f59e0b');
      grad.addColorStop(0.5, '#fde047');
      grad.addColorStop(1, '#fbbf24');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(bx + 2, by + 2, Math.max(4, (bw - 4) * pct), bh - 4, 4);
      ctx.fill();
    }

    // HP numbers
    ctx.font = 'bold 12px sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    const text = `${Math.max(0, Math.ceil(this.hp))} / ${this.maxHp}`;
    ctx.strokeText(text, w / 2, by + 13);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, w / 2, by + 13);

    tex.needsUpdate = true;
  }

  public setLocked(locked: boolean): void {
    this.isLocked = locked && !this.isBroken;
    this.lockRing.visible = this.isLocked;
  }

  public takeDamage(amount: number): boolean {
    if (this.isBroken || amount <= 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitShakeTimer = 0.16;
    this.flashTimer = 0.12;
    this.redrawHpBar();
    if (this.hp <= 0) {
      this.isBroken = true;
      this.isLocked = false;
      this.lockRing.visible = false;
      this.hpSprite.visible = false;
      this.redrawHpBar();
      return true;
    }
    return false;
  }

  public update(dt: number): void {
    if (this.disposed) return;
    this.animClock += dt;

    if (this.hitShakeTimer > 0) {
      this.hitShakeTimer = Math.max(0, this.hitShakeTimer - dt);
      const amp = this.hitShakeTimer * 0.65;
      this.group.position.set(
        this.position.x + Math.sin(this.animClock * 68) * amp,
        this.position.y + Math.abs(Math.sin(this.animClock * 52)) * amp * 0.4,
        this.position.z + Math.cos(this.animClock * 62) * amp,
      );
    } else {
      this.group.position.copy(this.position);
    }

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const glow = this.flashTimer / 0.12;
      this.woodMat.emissive.setHex(0xfde047);
      this.woodMat.emissiveIntensity = glow * 0.55;
      this.goldTrimMat.emissive.setHex(0xfef08a);
      this.goldTrimMat.emissiveIntensity = 0.22 + glow * 1.1;
    } else {
      this.woodMat.emissiveIntensity = 0;
      this.goldTrimMat.emissive.setHex(0x5c3a00);
      this.goldTrimMat.emissiveIntensity = this.isBroken ? 0.5 : 0.22;
    }

    // Subtle breathing aura & lid spring open on break
    const pulse = 0.94 + Math.sin(this.animClock * 3.1) * 0.08;
    this.auraRing.scale.setScalar(this.isBroken ? 1.28 * pulse : pulse);
    this.auraMat.opacity = this.isBroken
      ? 0.48 + Math.sin(this.animClock * 4.5) * 0.1
      : 0.28 + Math.sin(this.animClock * 2.6) * 0.08;
    if (this.isLocked && !this.isBroken) {
      this.lockRing.visible = true;
      const lockPulse = 0.96 + Math.sin(this.animClock * 6.5) * 0.06;
      this.lockRing.scale.setScalar(lockPulse);
      this.lockRingMat.opacity = 0.72 + Math.sin(this.animClock * 6.5) * 0.24;
    } else if (this.lockRing.visible) {
      this.lockRing.visible = false;
    }

    if (this.isBroken) {
      this.openProgress = Math.min(1, this.openProgress + dt * 2.4);
      const ease = 1 - Math.pow(1 - this.openProgress, 3);
      // Pivot negatively around X so the front curved vault swings UP and BACK open!
      this.lidPivot.rotation.x = -ease * (Math.PI * 0.68);
      this.lockGemMat.emissive.setHex(0xfde047);
      this.lockGemMat.emissiveIntensity = 2.4;
      this.innerGlowLight.intensity = 5.4 + Math.sin(this.animClock * 6) * 0.6;
    } else {
      this.innerGlowLight.intensity = 3.0 + Math.sin(this.animClock * 2.8) * 0.4;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.parent?.remove(this.group);
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
