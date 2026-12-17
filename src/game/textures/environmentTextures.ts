import * as THREE from 'three';
import { createCanvas, seededRandom, type RegisterTextureFn } from './types';

export interface EnvironmentTextureGroup {
  grassColor: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  grassRoughness: THREE.CanvasTexture;
  barkColor: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneRockColor: THREE.CanvasTexture;
  stoneRockBump: THREE.CanvasTexture;
  stoneRockRoughness: THREE.CanvasTexture;
  treeLeafColor: THREE.CanvasTexture;
  castleStoneColor: THREE.CanvasTexture;
  castleStoneBump: THREE.CanvasTexture;
  plasterColor: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  cobbleColor: THREE.CanvasTexture;
  cobbleBump: THREE.CanvasTexture;
}

export function buildEnvironmentTextures(register: RegisterTextureFn): EnvironmentTextureGroup {
  // 1. 512x512 Realistic Layered Meadow Soil, Moss & Fine Grass Ground + Bump + Roughness
  const [gColC, gColCtx] = createCanvas(512, 512);
  const [gBmpC, gBmpCtx] = createCanvas(512, 512);
  const [gRghC, gRghCtx] = createCanvas(512, 512);
  const randGrass = seededRandom(4091);

  gColCtx.fillStyle = '#5f7748';
  gColCtx.fillRect(0, 0, 512, 512);
  gBmpCtx.fillStyle = '#5e5e5e';
  gBmpCtx.fillRect(0, 0, 512, 512);
  gRghCtx.fillStyle = '#dcdcdc';
  gRghCtx.fillRect(0, 0, 512, 512);

  // Subtle macro soil, humus & sunlit moss patches (tileable across 512x512)
  for (let i = 0; i < 240; i++) {
    const x = randGrass() * 512;
    const y = randGrass() * 512;
    const r = 10 + randGrass() * 28;
    const kind = randGrass();
    const isSoil = kind < 0.34;
    const isDry = kind >= 0.34 && kind < 0.56;
    const bmpTone = isSoil ? 76 : isDry ? 136 : 114;
    const rghTone = isSoil ? 236 : isDry ? 222 : 194;
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        if (x + ox < -r || x + ox > 512 + r || y + oy < -r || y + oy > 512 + r) continue;
        const grad = gColCtx.createRadialGradient(x + ox, y + oy, 1, x + ox, y + oy, r);
        grad.addColorStop(
          0,
          isSoil
            ? 'rgba(104, 88, 62, 0.38)'
            : isDry
              ? 'rgba(138, 134, 86, 0.24)'
              : 'rgba(84, 118, 64, 0.32)',
        );
        grad.addColorStop(1, 'rgba(95, 119, 72, 0)');
        gColCtx.fillStyle = grad;
        gColCtx.beginPath();
        gColCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        gColCtx.fill();

        const bGrad = gBmpCtx.createRadialGradient(x + ox, y + oy, 1, x + ox, y + oy, r);
        bGrad.addColorStop(0, `rgba(${bmpTone},${bmpTone},${bmpTone}, 0.32)`);
        bGrad.addColorStop(1, 'rgba(94,94,94,0)');
        gBmpCtx.fillStyle = bGrad;
        gBmpCtx.beginPath();
        gBmpCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        gBmpCtx.fill();

        const rGrad = gRghCtx.createRadialGradient(x + ox, y + oy, 1, x + ox, y + oy, r);
        rGrad.addColorStop(0, `rgba(${rghTone},${rghTone},${rghTone}, 0.28)`);
        rGrad.addColorStop(1, 'rgba(220,220,220,0)');
        gRghCtx.fillStyle = rGrad;
        gRghCtx.beginPath();
        gRghCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        gRghCtx.fill();
      }
    }
  }

  // Fine earthy soil pebbles and organic micro-grain for dimensional relief
  for (let i = 0; i < 1100; i++) {
    const x = randGrass() * 512;
    const y = randGrass() * 512;
    const rx = 1.0 + randGrass() * 2.2;
    const ry = 0.8 + randGrass() * 1.7;
    const light = randGrass() > 0.45;
    gColCtx.fillStyle = light ? 'rgba(146, 134, 108, 0.34)' : 'rgba(64, 54, 40, 0.34)';
    gColCtx.beginPath();
    gColCtx.ellipse(x, y, rx, ry, randGrass() * Math.PI, 0, Math.PI * 2);
    gColCtx.fill();

    const bv = light ? 184 : 44;
    gBmpCtx.fillStyle = `rgba(${bv},${bv},${bv}, 0.58)`;
    gBmpCtx.beginPath();
    gBmpCtx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    gBmpCtx.fill();
  }

  // Fine natural meadow blades & clover texture (desaturated earthy greens so terrain vertex colors blend cleanly)
  const grassPalette = ['#547140', '#63824a', '#709052', '#7e9b5c', '#4a6439', '#8ca265', '#90885a'];
  for (let i = 0; i < 2900; i++) {
    const x = randGrass() * 512;
    const y = randGrass() * 512;
    const len = 4 + randGrass() * 8.5;
    const angle = -Math.PI / 2 + (randGrass() - 0.5) * 2.2;
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;
    const col = grassPalette[Math.floor(randGrass() * grassPalette.length)];
    const bmpVal = Math.floor(118 + randGrass() * 126);
    const rghVal = Math.floor(172 + randGrass() * 68);
    const width = 0.65 + randGrass() * 0.9;

    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        const sx = x + ox;
        const sy = y + oy;
        if (sx < -12 || sx > 524 || sy < -12 || sy > 524) continue;

        gColCtx.strokeStyle = col;
        gColCtx.lineWidth = width;
        gColCtx.lineCap = 'round';
        gColCtx.beginPath();
        gColCtx.moveTo(sx, sy);
        gColCtx.quadraticCurveTo(sx + dx * 0.45 + 0.8, sy + dy * 0.5, sx + dx, sy + dy);
        gColCtx.stroke();

        gBmpCtx.strokeStyle = `rgb(${bmpVal},${bmpVal},${bmpVal})`;
        gBmpCtx.lineWidth = width;
        gBmpCtx.beginPath();
        gBmpCtx.moveTo(sx, sy);
        gBmpCtx.lineTo(sx + dx, sy + dy);
        gBmpCtx.stroke();

        gRghCtx.strokeStyle = `rgb(${rghVal},${rghVal},${rghVal})`;
        gRghCtx.lineWidth = width;
        gRghCtx.beginPath();
        gRghCtx.moveTo(sx, sy);
        gRghCtx.lineTo(sx + dx, sy + dy);
        gRghCtx.stroke();
      }
    }
  }

  for (let i = 0; i < 140; i++) {
    const x = randGrass() * 512;
    const y = randGrass() * 512;
    gColCtx.fillStyle = randGrass() > 0.35 ? 'rgba(154, 184, 118, 0.36)' : 'rgba(196, 186, 152, 0.38)';
    gColCtx.beginPath();
    gColCtx.arc(x, y, 0.9 + randGrass() * 1.1, 0, Math.PI * 2);
    gColCtx.fill();
  }

  const grassColor = register(new THREE.CanvasTexture(gColC), true, 46);
  const grassBump = register(new THREE.CanvasTexture(gBmpC), false, 46);
  const grassRoughness = register(new THREE.CanvasTexture(gRghC), false, 46);

  // 2. Ancient Bark Texture (512x512)
  const [bColC, bColCtx] = createCanvas(512, 512);
  const [bBmpC, bBmpCtx] = createCanvas(512, 512);
  const randBark = seededRandom(8821);

  bColCtx.fillStyle = '#3d2c21';
  bColCtx.fillRect(0, 0, 512, 512);
  bBmpCtx.fillStyle = '#6c6c6c';
  bBmpCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 720; i++) {
    const x = randBark() * 512;
    const y = randBark() * 512;
    const h = 32 + randBark() * 120;
    const w = 1.6 + randBark() * 5.8;
    const dark = randBark() > 0.45;
    bColCtx.fillStyle = dark ? 'rgba(22, 14, 10, 0.72)' : 'rgba(104, 80, 62, 0.52)';
    bColCtx.fillRect(x, y, w, h);
    bBmpCtx.fillStyle = dark ? '#1c1c1c' : '#dadada';
    bBmpCtx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 85; i++) {
    const x = randBark() * 512;
    const y = randBark() * 512;
    bColCtx.fillStyle = 'rgba(72, 132, 74, 0.32)';
    bColCtx.beginPath();
    bColCtx.ellipse(x, y, 6 + randBark() * 10, 18 + randBark() * 28, 0, 0, Math.PI * 2);
    bColCtx.fill();
  }

  const barkColor = register(new THREE.CanvasTexture(bColC), true, 2);
  const barkBump = register(new THREE.CanvasTexture(bBmpC), false, 2);

  // 2b. Realistic Stratified Natural Stone & Moss Texture (deeper relief & mineral detail)
  const [srColC, srColCtx] = createCanvas(512, 512);
  const [srBmpC, srBmpCtx] = createCanvas(512, 512);
  const [srRghC, srRghCtx] = createCanvas(512, 512);
  const randNaturalRock = seededRandom(9941);

  srColCtx.fillStyle = '#6f7673';
  srColCtx.fillRect(0, 0, 512, 512);
  srBmpCtx.fillStyle = '#828282';
  srBmpCtx.fillRect(0, 0, 512, 512);
  srRghCtx.fillStyle = '#d4d4d4';
  srRghCtx.fillRect(0, 0, 512, 512);

  // Stratified sedimentary/granite bands
  for (let i = 0; i < 28; i++) {
    const by = (i / 28) * 512;
    const bh = 10 + randNaturalRock() * 24;
    const shade = Math.floor(96 + randNaturalRock() * 44);
    srColCtx.fillStyle = `rgba(${shade + 4}, ${shade + 2}, ${shade - 3}, 0.24)`;
    srColCtx.fillRect(0, by, 512, bh);
    const bs = Math.floor(104 + randNaturalRock() * 74);
    srBmpCtx.fillStyle = `rgba(${bs},${bs},${bs}, 0.28)`;
    srBmpCtx.fillRect(0, by, 512, bh);
  }

  for (let i = 0; i < 1100; i++) {
    const x = randNaturalRock() * 512;
    const y = randNaturalRock() * 512;
    const rx = 7 + randNaturalRock() * 34;
    const ry = 3.5 + randNaturalRock() * 15;
    const ang = (randNaturalRock() - 0.5) * 0.48;
    const tone = Math.floor(78 + randNaturalRock() * 76);
    const warm = Math.floor((randNaturalRock() - 0.5) * 16);
    srColCtx.fillStyle = `rgba(${tone + warm}, ${tone + 3}, ${tone - warm + 1}, 0.30)`;
    srColCtx.beginPath();
    srColCtx.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2);
    srColCtx.fill();

    const bv = Math.floor(82 + randNaturalRock() * 144);
    srBmpCtx.fillStyle = `rgba(${bv},${bv},${bv}, 0.38)`;
    srBmpCtx.beginPath();
    srBmpCtx.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2);
    srBmpCtx.fill();
  }

  // Sharp fracture cracks with bright highlighted bevel rims
  for (let i = 0; i < 78; i++) {
    let cx = randNaturalRock() * 512;
    let cy = randNaturalRock() * 512;
    const steps = 6 + Math.floor(randNaturalRock() * 9);
    const dir = (randNaturalRock() - 0.5) * Math.PI;
    const pts: Array<[number, number]> = [[cx, cy]];
    for (let s = 0; s < steps; s++) {
      cx += Math.cos(dir + (randNaturalRock() - 0.5) * 1.15) * (9 + randNaturalRock() * 17);
      cy += Math.sin(dir + (randNaturalRock() - 0.5) * 1.15) * (9 + randNaturalRock() * 17);
      pts.push([cx, cy]);
    }

    const lineW = 1.2 + randNaturalRock() * 2.2;
    srColCtx.strokeStyle = 'rgba(210, 214, 206, 0.24)';
    srColCtx.lineWidth = lineW + 1.4;
    srColCtx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? srColCtx.moveTo(px + 1, py - 1) : srColCtx.lineTo(px + 1, py - 1)));
    srColCtx.stroke();

    srColCtx.strokeStyle = 'rgba(26, 30, 32, 0.78)';
    srColCtx.lineWidth = lineW;
    srColCtx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? srColCtx.moveTo(px, py) : srColCtx.lineTo(px, py)));
    srColCtx.stroke();

    srBmpCtx.strokeStyle = '#101010';
    srBmpCtx.lineWidth = lineW + 1.2;
    srBmpCtx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? srBmpCtx.moveTo(px, py) : srBmpCtx.lineTo(px, py)));
    srBmpCtx.stroke();
  }

  for (let i = 0; i < 3600; i++) {
    const x = randNaturalRock() * 512;
    const y = randNaturalRock() * 512;
    const isLight = randNaturalRock() > 0.48;
    srColCtx.fillStyle = isLight ? 'rgba(224, 228, 222, 0.26)' : 'rgba(34, 38, 40, 0.30)';
    srColCtx.fillRect(x, y, 1.5, 1.5);
    srRghCtx.fillStyle = isLight ? '#9c9c9c' : '#eeeeee';
    srRghCtx.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 95; i++) {
    const x = randNaturalRock() * 512;
    const y = randNaturalRock() * 512;
    const r = 6 + randNaturalRock() * 16;
    const mossGrad = srColCtx.createRadialGradient(x, y, 1, x, y, r);
    mossGrad.addColorStop(0, 'rgba(72, 108, 56, 0.48)');
    mossGrad.addColorStop(1, 'rgba(72, 108, 56, 0)');
    srColCtx.fillStyle = mossGrad;
    srColCtx.beginPath();
    srColCtx.arc(x, y, r, 0, Math.PI * 2);
    srColCtx.fill();
  }

  const stoneRockColor = register(new THREE.CanvasTexture(srColC), true, 2);
  const stoneRockBump = register(new THREE.CanvasTexture(srBmpC), false, 2);
  const stoneRockRoughness = register(new THREE.CanvasTexture(srRghC), false, 2);

  // 2c. Alpha-Cutout Botanical Tree Leaf Cluster Texture
  const [lfC, lfCtx] = createCanvas(512, 512);
  const randLeaf = seededRandom(5527);
  lfCtx.clearRect(0, 0, 512, 512);

  lfCtx.strokeStyle = '#433022';
  lfCtx.lineWidth = 6.5;
  lfCtx.lineCap = 'round';
  lfCtx.beginPath();
  lfCtx.moveTo(256, 476);
  lfCtx.quadraticCurveTo(252, 290, 256, 108);
  lfCtx.moveTo(256, 352);
  lfCtx.quadraticCurveTo(162, 268, 92, 195);
  lfCtx.moveTo(256, 336);
  lfCtx.quadraticCurveTo(352, 252, 418, 182);
  lfCtx.moveTo(256, 232);
  lfCtx.quadraticCurveTo(186, 168, 134, 114);
  lfCtx.moveTo(256, 224);
  lfCtx.quadraticCurveTo(328, 160, 378, 112);
  lfCtx.stroke();

  const totalLeaves = 125;
  for (let i = 0; i < totalLeaves; i++) {
    const isInner = i < 48;
    const angle = randLeaf() * Math.PI * 2;
    const maxR = isInner ? 128 : 188;
    const dist = Math.pow(randLeaf(), isInner ? 0.8 : 0.56) * maxR;
    const lx = 256 + Math.cos(angle) * dist * 1.06;
    const ly = 250 + Math.sin(angle) * dist * 0.98;
    const leafRot = angle + (randLeaf() - 0.5) * 0.95;
    const leafLen = (isInner ? 40 : 34) + randLeaf() * 34;
    const leafWid = (isInner ? 18 : 15) + randLeaf() * 14;
    const shade = isInner ? 0.48 + randLeaf() * 0.24 : 0.78 + randLeaf() * 0.34;
    const warmTint = randLeaf() * 20 - 6;
    const r = Math.min(255, Math.max(20, Math.floor((164 + warmTint) * shade)));
    const g = Math.min(255, Math.max(30, Math.floor(234 * shade)));
    const b = Math.min(255, Math.max(20, Math.floor((156 - warmTint * 0.4) * shade)));

    lfCtx.save();
    lfCtx.translate(lx, ly);
    lfCtx.rotate(leafRot);

    const lGrad = lfCtx.createLinearGradient(-leafLen * 0.52, 0, leafLen * 0.56, 0);
    lGrad.addColorStop(0, `rgb(${Math.floor(r * 0.62)}, ${Math.floor(g * 0.68)}, ${Math.floor(b * 0.62)})`);
    lGrad.addColorStop(0.55, `rgb(${r}, ${g}, ${b})`);
    lGrad.addColorStop(
      1,
      `rgb(${Math.min(255, Math.floor(r * 1.18))}, ${Math.min(255, Math.floor(g * 1.1))}, ${Math.min(255, Math.floor(b * 1.12))})`,
    );
    lfCtx.fillStyle = lGrad;
    lfCtx.beginPath();
    lfCtx.moveTo(-leafLen * 0.52, 0);
    lfCtx.quadraticCurveTo(-leafLen * 0.08, -leafWid, leafLen * 0.56, 0);
    lfCtx.quadraticCurveTo(-leafLen * 0.08, leafWid, -leafLen * 0.52, 0);
    lfCtx.closePath();
    lfCtx.fill();

    lfCtx.strokeStyle = isInner ? 'rgba(18, 46, 22, 0.55)' : 'rgba(26, 68, 30, 0.44)';
    lfCtx.lineWidth = 1.35;
    lfCtx.stroke();

    lfCtx.strokeStyle = isInner ? 'rgba(145, 195, 130, 0.25)' : 'rgba(228, 252, 198, 0.46)';
    lfCtx.lineWidth = 1.05;
    lfCtx.beginPath();
    lfCtx.moveTo(-leafLen * 0.44, 0);
    lfCtx.lineTo(leafLen * 0.38, 0);
    lfCtx.moveTo(-leafLen * 0.14, 0);
    lfCtx.lineTo(leafLen * 0.04, -leafWid * 0.55);
    lfCtx.moveTo(-leafLen * 0.14, 0);
    lfCtx.lineTo(leafLen * 0.04, leafWid * 0.55);
    lfCtx.stroke();

    lfCtx.restore();
  }

  const treeLeafColor = register(new THREE.CanvasTexture(lfC), true, 1);
  treeLeafColor.wrapS = THREE.ClampToEdgeWrapping;
  treeLeafColor.wrapT = THREE.ClampToEdgeWrapping;

  // 3. Detailed Castle Ashlar & Beveled Weathered Stone Texture
  const [cColC, cColCtx] = createCanvas(512, 512);
  const [cBmpC, cBmpCtx] = createCanvas(512, 512);
  const randStone = seededRandom(5513);

  cColCtx.fillStyle = '#5c6066';
  cColCtx.fillRect(0, 0, 512, 512);
  cBmpCtx.fillStyle = '#202020';
  cBmpCtx.fillRect(0, 0, 512, 512);

  const rows = 10;
  const cols = 5;
  const rowH = 512 / rows;
  const colW = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const shade = Math.floor(168 + (randStone() - 0.5) * 44);
      const warm = Math.floor((randStone() - 0.5) * 14);
      cColCtx.fillStyle = `rgb(${shade + warm}, ${shade}, ${shade - warm + 4})`;
      cColCtx.fillRect(bx + 3.5, by + 3.5, colW - 7, rowH - 7);

      // Subtle top bevel highlight & bottom shadow for dimensional masonry blocks
      cColCtx.fillStyle = 'rgba(246, 248, 250, 0.24)';
      cColCtx.fillRect(bx + 4, by + 4, colW - 8, 3);
      cColCtx.fillStyle = 'rgba(34, 38, 44, 0.30)';
      cColCtx.fillRect(bx + 4, by + rowH - 7, colW - 8, 3);

      cColCtx.strokeStyle = 'rgba(46, 50, 56, 0.84)';
      cColCtx.lineWidth = 3.2;
      cColCtx.strokeRect(bx + 1.6, by + 1.6, colW - 3.2, rowH - 3.2);

      const bShade = Math.floor(174 + (randStone() - 0.5) * 46);
      cBmpCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      cBmpCtx.fillRect(bx + 4, by + 4, colW - 8, rowH - 8);
      cBmpCtx.strokeStyle = '#181818';
      cBmpCtx.lineWidth = 4;
      cBmpCtx.strokeRect(bx + 1.6, by + 1.6, colW - 3.2, rowH - 3.2);
    }
  }
  for (let i = 0; i < 3000; i++) {
    const x = randStone() * 512;
    const y = randStone() * 512;
    const dark = randStone() > 0.5;
    cColCtx.fillStyle = dark ? 'rgba(38, 42, 48, 0.24)' : 'rgba(242, 245, 248, 0.22)';
    cColCtx.fillRect(x, y, 2, 2);
    cBmpCtx.fillStyle = dark ? 'rgba(48,48,48,0.40)' : 'rgba(228,228,228,0.34)';
    cBmpCtx.fillRect(x, y, 2, 2);
  }

  const castleStoneColor = register(new THREE.CanvasTexture(cColC), true, 3);
  const castleStoneBump = register(new THREE.CanvasTexture(cBmpC), false, 3);

  // 4. Aged Medieval Lime-Stucco Plaster Texture (dimensional walls for Stamina Village houses)
  const [pColC, pColCtx] = createCanvas(512, 512);
  const [pBmpC, pBmpCtx] = createCanvas(512, 512);
  const randPlaster = seededRandom(7331);

  pColCtx.fillStyle = '#e3d7be';
  pColCtx.fillRect(0, 0, 512, 512);
  pBmpCtx.fillStyle = '#888888';
  pBmpCtx.fillRect(0, 0, 512, 512);

  // Soft trowel plaster sweeps & subtle warm/cool lime mottling
  for (let i = 0; i < 420; i++) {
    const x = randPlaster() * 512;
    const y = randPlaster() * 512;
    const rx = 18 + randPlaster() * 44;
    const ry = 10 + randPlaster() * 24;
    const ang = (randPlaster() - 0.5) * 1.2;
    const isLight = randPlaster() > 0.45;
    pColCtx.fillStyle = isLight ? 'rgba(246, 239, 224, 0.22)' : 'rgba(182, 166, 140, 0.22)';
    pColCtx.beginPath();
    pColCtx.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2);
    pColCtx.fill();

    const bv = isLight ? 156 : 110;
    pBmpCtx.fillStyle = `rgba(${bv},${bv},${bv}, 0.26)`;
    pBmpCtx.beginPath();
    pBmpCtx.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2);
    pBmpCtx.fill();
  }

  // Fine sand grain & subtle plaster weathering cracks
  for (let i = 0; i < 3400; i++) {
    const x = randPlaster() * 512;
    const y = randPlaster() * 512;
    const dark = randPlaster() > 0.52;
    pColCtx.fillStyle = dark ? 'rgba(138, 122, 98, 0.20)' : 'rgba(255, 250, 238, 0.22)';
    pColCtx.fillRect(x, y, 1.5, 1.5);
    pBmpCtx.fillStyle = dark ? 'rgba(84,84,84,0.34)' : 'rgba(186,186,186,0.30)';
    pBmpCtx.fillRect(x, y, 1.5, 1.5);
  }
  for (let i = 0; i < 24; i++) {
    let cx = randPlaster() * 512;
    let cy = randPlaster() * 512;
    const steps = 4 + Math.floor(randPlaster() * 5);
    pColCtx.strokeStyle = 'rgba(116, 102, 82, 0.34)';
    pColCtx.lineWidth = 1.0;
    pColCtx.beginPath();
    pColCtx.moveTo(cx, cy);
    pBmpCtx.strokeStyle = '#3c3c3c';
    pBmpCtx.lineWidth = 1.4;
    pBmpCtx.beginPath();
    pBmpCtx.moveTo(cx, cy);
    for (let s = 0; s < steps; s++) {
      cx += (randPlaster() - 0.5) * 26;
      cy += 6 + randPlaster() * 18;
      pColCtx.lineTo(cx, cy);
      pBmpCtx.lineTo(cx, cy);
    }
    pColCtx.stroke();
    pBmpCtx.stroke();
  }

  const plasterColor = register(new THREE.CanvasTexture(pColC), true, 2);
  const plasterBump = register(new THREE.CanvasTexture(pBmpC), false, 2);

  // 5. Fitted Village Cobblestone & Packed-Earth Seam Texture (512x512)
  const [cbColC, cbColCtx] = createCanvas(512, 512);
  const [cbBmpC, cbBmpCtx] = createCanvas(512, 512);
  const randCobble = seededRandom(6121);

  // Packed dirt mortar bed
  cbColCtx.fillStyle = '#6f5d47';
  cbColCtx.fillRect(0, 0, 512, 512);
  cbBmpCtx.fillStyle = '#242424';
  cbBmpCtx.fillRect(0, 0, 512, 512);

  const cRows = 8;
  const cCols = 6;
  const cRowH = 512 / cRows;
  const cColW = 512 / cCols;
  for (let r = 0; r < cRows; r++) {
    const offset = (r % 2) * (cColW * 0.5);
    for (let c = -1; c <= cCols; c++) {
      const cx = c * cColW + offset + cColW * 0.5 + (randCobble() - 0.5) * 4;
      const cy = r * cRowH + cRowH * 0.5 + (randCobble() - 0.5) * 3;
      const rx = cColW * (0.42 + randCobble() * 0.05);
      const ry = cRowH * (0.40 + randCobble() * 0.05);
      const base = Math.floor(152 + (randCobble() - 0.5) * 42);
      const warm = Math.floor((randCobble() - 0.4) * 22);

      const drawStone = (ox: number, oy: number) => {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -rx || px > 512 + rx || py < -ry || py > 512 + ry) return;

        const grad = cbColCtx.createRadialGradient(px - rx * 0.2, py - ry * 0.2, 2, px, py, Math.max(rx, ry));
        grad.addColorStop(0, `rgb(${Math.min(230, base + warm + 22)}, ${Math.min(226, base + 18)}, ${Math.min(218, base - warm + 12)})`);
        grad.addColorStop(0.78, `rgb(${base + warm}, ${base}, ${base - warm})`);
        grad.addColorStop(1, `rgb(${Math.max(60, base - 38)}, ${Math.max(58, base - 40)}, ${Math.max(54, base - 42)})`);
        cbColCtx.fillStyle = grad;
        cbColCtx.beginPath();
        cbColCtx.roundRect(px - rx, py - ry, rx * 2, ry * 2, 11);
        cbColCtx.fill();

        const bGrad = cbBmpCtx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
        bGrad.addColorStop(0, '#ededed');
        bGrad.addColorStop(0.8, '#b6b6b6');
        bGrad.addColorStop(1, '#363636');
        cbBmpCtx.fillStyle = bGrad;
        cbBmpCtx.beginPath();
        cbBmpCtx.roundRect(px - rx, py - ry, rx * 2, ry * 2, 11);
        cbBmpCtx.fill();
      };
      drawStone(0, 0);
      drawStone(-512, 0);
      drawStone(512, 0);
    }
  }
  for (let i = 0; i < 2400; i++) {
    const x = randCobble() * 512;
    const y = randCobble() * 512;
    cbColCtx.fillStyle = randCobble() > 0.5 ? 'rgba(240, 236, 224, 0.16)' : 'rgba(54, 48, 38, 0.20)';
    cbColCtx.fillRect(x, y, 1.8, 1.8);
  }

  const cobbleColor = register(new THREE.CanvasTexture(cbColC), true, 2);
  const cobbleBump = register(new THREE.CanvasTexture(cbBmpC), false, 2);

  return {
    grassColor,
    grassBump,
    grassRoughness,
    barkColor,
    barkBump,
    stoneRockColor,
    stoneRockBump,
    stoneRockRoughness,
    treeLeafColor,
    castleStoneColor,
    castleStoneBump,
    plasterColor,
    plasterBump,
    cobbleColor,
    cobbleBump,
  };
}
