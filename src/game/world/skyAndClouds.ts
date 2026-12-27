import * as THREE from 'three';
import type { MapBiome } from '../mapData';
import type { QualityLevel } from '../settings';
import type { TrackDisposableFn } from './types';

export interface SkyAndCloudsController {
  skyMaterial: THREE.ShaderMaterial;
  update: (sceneryClock: number) => void;
  setAtmosphere: (mode: 'day' | 'twilight') => void;
  setQuality: (quality: QualityLevel) => void;
}

// Seamless tileable periodic 2D value noise (quintic smoothstep, zero seams on any GPU)
function makePeriodicGrid(period: number, seed: number): Float32Array {
  const grid = new Float32Array(period * period);
  let s = seed >>> 0;
  for (let i = 0; i < grid.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    grid[i] = (s & 0xfffffff) / 0x10000000;
  }
  return grid;
}

function samplePeriodicNoise(u: number, v: number, period: number, grid: Float32Array): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const v00 = grid[iy0 * period + ix0];
  const v10 = grid[iy0 * period + ix1];
  const v01 = grid[iy1 * period + ix0];
  const v11 = grid[iy1 * period + ix1];
  const nx0 = v00 + (v10 - v00) * sx;
  const nx1 = v01 + (v11 - v01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function samplePeriodicFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    const g = makePeriodicGrid(p, seed + o * 7919);
    sum += samplePeriodicNoise(u, v, p, g) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

function createSeamlessCloudNoiseTexture(track: TrackDisposableFn): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  // Prebuild octave grids once for fast crisp generation
  const octCumA = [
    { p: 4, a: 0.52, g: makePeriodicGrid(4, 1103) },
    { p: 8, a: 0.28, g: makePeriodicGrid(8, 2909) },
    { p: 16, a: 0.14, g: makePeriodicGrid(16, 5347) },
    { p: 32, a: 0.06, g: makePeriodicGrid(32, 9181) },
  ];
  const octCumB = [
    { p: 6, a: 0.55, g: makePeriodicGrid(6, 4219) },
    { p: 12, a: 0.30, g: makePeriodicGrid(12, 7103) },
    { p: 24, a: 0.15, g: makePeriodicGrid(24, 9941) },
  ];
  const octCirrus = [
    { p: 4, a: 0.55, g: makePeriodicGrid(4, 3313) },
    { p: 8, a: 0.30, g: makePeriodicGrid(8, 6607) },
    { p: 16, a: 0.15, g: makePeriodicGrid(16, 8821) },
  ];
  const octMicro = [
    { p: 16, a: 0.6, g: makePeriodicGrid(16, 1777) },
    { p: 32, a: 0.4, g: makePeriodicGrid(32, 4441) },
  ];

  const evalOct = (u: number, v: number, list: Array<{ p: number; a: number; g: Float32Array }>) => {
    let acc = 0;
    for (let k = 0; k < list.length; k++) {
      acc += samplePeriodicNoise(u, v, list[k].p, list[k].g) * list[k].a;
    }
    return acc;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const r = evalOct(u, v, octCumA);
      const g = evalOct(u + 0.13, v + 0.27, octCumB);
      const b = evalOct(u * 1.0, (v * 2.0) % 1.0, octCirrus);
      const a = evalOct(u, v, octMicro);
      data[idx] = Math.max(0, Math.min(255, Math.round(r * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
    }
  }
  void samplePeriodicFbm;

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return track(tex);
}

export function buildSkyAndClouds(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  track: TrackDisposableFn,
  biome: MapBiome = 'heaven_forest',
): SkyAndCloudsController {
  const isLargeValley = biome === 'heaven_forest';
  const cloudNoiseTex = createSeamlessCloudNoiseTexture(track);
  const skyGeo = track(new THREE.SphereGeometry(isLargeValley ? 760 : 420, 28, 16));
  const skyUniforms = {
    uTopColor: { value: new THREE.Color('#1d4f8a') },
    uMidColor: { value: new THREE.Color('#5a98cf') },
    uHorizonColor: { value: new THREE.Color('#d8eaf2') },
    uBottomColor: { value: new THREE.Color('#324d43') },
    uSunDir: { value: new THREE.Vector3(0.42, 0.34, -0.84).normalize() },
    uSunColor: { value: new THREE.Color('#fff1cc') },
    uCloudTint: { value: new THREE.Color('#ffffff') },
    uCloudShade: { value: new THREE.Color('#9ab6cf') },
    uCloudTex: { value: cloudNoiseTex },
    uSkyTime: { value: 0 },
    uCloudCoverage: { value: biome === 'village' || biome === 'heaven_forest' ? 1.0 : 0.35 },
    uNightFactor: { value: 0.0 },
    uStarStrength: { value: 0.0 },
  };
  const skyMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uCloudTint;
        uniform vec3 uCloudShade;
        uniform sampler2D uCloudTex;
        uniform float uSkyTime;
        uniform float uCloudCoverage;
        uniform float uNightFactor;
        uniform float uStarStrength;
        varying vec3 vWorldDir;

        float sampleCumulus(vec2 uv) {
          float n1 = texture2D(uCloudTex, uv).r;
          float n2 = texture2D(uCloudTex, uv * 2.13 + vec2(0.37, 0.19)).g;
          return n1 * 0.72 + n2 * 0.28;
        }

        void main() {
          vec3 dir = dot(vWorldDir, vWorldDir) > 1e-6 ? normalize(vWorldDir) : vec3(0.0, 1.0, 0.0);
          float h = dir.y;
          float elev = max(h, 0.0);

          // Multi-band atmospheric Rayleigh gradient (zenith -> mid cerulean -> misty horizon)
          vec3 skyCol = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, elev));
          skyCol = mix(skyCol, uTopColor, smoothstep(0.16, 0.80, elev));

          // Mie forward scattering haze & soft solar/lunar glow
          vec3 sunD = normalize(uSunDir);
          float sunDot = max(dot(dir, sunD), 0.0);
          float horizonBand = pow(1.0 - smoothstep(0.0, 0.45, elev), 2.1);
          float mieWide = pow(sunDot, 4.5) * (0.24 + 0.34 * horizonBand);
          float mieTight = pow(sunDot, 48.0) * (0.42 - 0.12 * uNightFactor);
          float sunDisk = smoothstep(0.9985, 0.9996, sunDot) * (1.45 - 0.75 * uNightFactor);
          float moonRing = smoothstep(0.9965, 0.9988, sunDot) * uNightFactor * 0.24;
          skyCol += uSunColor * (mieWide + mieTight + sunDisk + moonRing) * smoothstep(-0.04, 0.10, h);

          // Subtle twinkling starfield in twilight / night skies (seamless periodic texture peaks)
          if (uStarStrength > 0.01 && h > 0.05) {
            vec2 starUv = dir.xz / (h + 0.28) * 3.8;
            float s1 = texture2D(uCloudTex, starUv).a;
            float s2 = texture2D(uCloudTex, starUv * 1.73 + vec2(0.41, 0.29)).a;
            float sparkle = smoothstep(0.84, 0.96, s1 * s2 * 1.38);
            float twinkle = 0.65 + 0.35 * sin(uSkyTime * 2.1 + s1 * 18.0);
            skyCol += vec3(0.86, 0.92, 1.0) * sparkle * twinkle * uStarStrength * smoothstep(0.05, 0.32, h) * 1.25;
          }

          // Layered seamless tileable cirrus & drifting soft cumulus wisps (zero grid seams!)
          if (uCloudCoverage > 0.01 && h > 0.01) {
            vec2 uvCum = dir.xz / (h + 0.24) * 0.24 + vec2(uSkyTime * 0.0028, uSkyTime * 0.0011);
            vec2 uvCir = dir.xz / (h + 0.32) * 0.36 - vec2(uSkyTime * 0.0016, -uSkyTime * 0.0008);

            float cirrusRaw = texture2D(uCloudTex, uvCir * vec2(1.0, 1.55)).b;
            float cirrusMask = smoothstep(0.48, 0.84, cirrusRaw) * smoothstep(0.04, 0.28, h) * 0.28;
            vec3 cirrusCol = mix(uCloudShade, uCloudTint, 0.86) + uSunColor * mieWide * 0.38;
            skyCol = mix(skyCol, cirrusCol, cirrusMask * uCloudCoverage);

            float cumShape = sampleCumulus(uvCum);
            float cumWarp = sampleCumulus(uvCum * 0.72 + vec2(0.18, -0.14));
            float combined = cumShape * 0.72 + cumWarp * 0.28;
            float density = smoothstep(0.44, 0.79, combined);

            // Soft directional sun lighting across cloud tops & cool undersides
            vec2 sunStep = sunD.xz * 0.032;
            float litSample = sampleCumulus(uvCum + sunStep);
            float selfLit = clamp((combined - litSample) * 2.4 + 0.56 + pow(sunDot, 3.0) * 0.28, 0.0, 1.0);
            vec3 cloudCol = mix(uCloudShade, uCloudTint, selfLit);
            cloudCol += uSunColor * pow(sunDot, 10.0) * (1.0 - density * 0.52) * 0.34;

            // Smooth horizon veil so clouds dissolve naturally into distant alpine mist
            float horizonFade = smoothstep(0.015, 0.22, h) * (1.0 - smoothstep(0.86, 1.0, h) * 0.12);
            skyCol = mix(skyCol, cloudCol, density * horizonFade * 0.76 * uCloudCoverage);
          }

          // Smooth misty aerial perspective band blending sky directly into scene fog color
          float mist = pow(1.0 - smoothstep(0.0, 0.16, abs(h)), 2.2);
          skyCol = mix(skyCol, uHorizonColor + uSunColor * mieWide * 0.18, mist * 0.58);

          // Lower hemisphere blend beneath terrain
          skyCol = mix(skyCol, uBottomColor, smoothstep(0.0, -0.24, h));

          gl_FragColor = vec4(clamp(skyCol, vec3(0.0), vec3(4.0)), 1.0);
        }
      `,
    }),
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMaterial);
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  const cloudGroup = new THREE.Group();
  cloudGroup.visible = biome === 'village' || biome === 'heaven_forest';
  scene.add(cloudGroup);

  const cloudUniforms = {
    uCloudTime: { value: 0 },
    uTopColor: { value: new THREE.Color(0xffffff) },
    uShadowColor: { value: new THREE.Color(0xa6c4d9) },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uCloudTex: { value: cloudNoiseTex },
    uOpacity: { value: isSoftwareGl ? 0.42 : 0.48 },
  };
  const cloudMat = track(
    new THREE.ShaderMaterial({
      uniforms: cloudUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aCloudSpeed;
        uniform float uCloudTime;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        varying vec3 vLocalPos;
        varying float vHeightRatio;
        varying float vWorldDist;
        void main() {
          vec3 pos = position;
          float billow = sin(pos.x * 0.42 + uCloudTime * 0.22) * cos(pos.z * 0.38 - uCloudTime * 0.18) * 0.12;
          pos += normal * billow;
          vLocalPos = pos;
          #ifdef USE_INSTANCING
            vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
            vec3 nrm = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          #else
            vec4 wp = modelMatrix * vec4(pos, 1.0);
            vec3 nrm = mat3(modelMatrix) * normal;
          #endif
          wp.x = mod(wp.x + uCloudTime * aCloudSpeed + ${isLargeValley ? '320.0' : '160.0'}, ${isLargeValley ? '640.0' : '320.0'}) - ${isLargeValley ? '320.0' : '160.0'};
          vWorldDist = length(wp.xz);
          vNormalW = dot(nrm, nrm) > 1e-6 ? normalize(nrm) : vec3(0.0, 1.0, 0.0);
          vec3 vdW = cameraPosition - wp.xyz;
          vViewDirW = dot(vdW, vdW) > 1e-6 ? normalize(vdW) : vec3(0.0, 0.0, 1.0);
          vHeightRatio = clamp(normal.y * 0.5 + 0.5, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uTopColor;
        uniform vec3 uShadowColor;
        uniform vec3 uSunDir;
        uniform sampler2D uCloudTex;
        uniform float uOpacity;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        varying vec3 vLocalPos;
        varying float vHeightRatio;
        varying float vWorldDist;
        void main() {
          vec3 N = dot(vNormalW, vNormalW) > 1e-6 ? normalize(vNormalW) : vec3(0.0, 1.0, 0.0);
          vec3 V = dot(vViewDirW, vViewDirW) > 1e-6 ? normalize(vViewDirW) : vec3(0.0, 0.0, 1.0);
          float wispA = texture2D(uCloudTex, vLocalPos.xz * 0.085 + vec2(0.11, 0.23)).r;
          float wispB = texture2D(uCloudTex, vLocalPos.xy * 0.095 + vec2(0.37, 0.07)).g;
          float wisp = wispA * 0.62 + wispB * 0.38;
          float wrap = clamp(dot(N, uSunDir) * 0.36 + 0.64, 0.0, 1.0);
          float topMix = smoothstep(0.08, 0.94, mix(vHeightRatio, wrap, 0.56) + (wisp - 0.5) * 0.16);
          vec3 col = mix(uShadowColor, uTopColor, topMix);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float softEdge = pow(max(ndv, 1e-4), 2.35) * smoothstep(0.18, 0.78, wisp + 0.24);
          float distFade = 1.0 - smoothstep(130.0, 220.0, vWorldDist);
          float sunRim = pow(max(1.0 - ndv, 1e-4), 2.5) * pow(max(dot(V, -uSunDir), 1e-4), 2.0);
          col += uTopColor * sunRim * 0.22;
          float alpha = clamp(uOpacity * softEdge * distFade, 0.0, 0.64);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.5)), alpha);
        }
      `,
    }),
  );

  // Smooth curved sphere puffs balanced for crisp silhouettes and low GPU vertex cost
  const cloudPuffGeo = track(new THREE.SphereGeometry(4.2, 9, 6));
  const cpPos = cloudPuffGeo.attributes.position;
  for (let i = 0; i < cpPos.count; i++) {
    const vx = cpPos.getX(i);
    const vy = cpPos.getY(i);
    const vz = cpPos.getZ(i);
    const flatY = vy < -0.6 ? -0.6 + (vy + 0.6) * 0.36 : vy * 0.78;
    cpPos.setXYZ(i, vx * 1.15, flatY, vz * 0.96);
  }
  cloudPuffGeo.computeVertexNormals();

  const puffSpecs: Array<[number, number, number, number, number, number]> = [
    [-8.2, -0.7, 0.4, 1.45, 0.56, 1.1],
    [-4.1, 0.2, -0.8, 1.55, 0.78, 1.2],
    [0.0, 1.15, 0.2, 1.72, 1.02, 1.32],
    [4.4, 0.35, 0.7, 1.52, 0.82, 1.15],
    [8.4, -0.65, -0.3, 1.38, 0.54, 1.05],
    [-2.2, 1.75, 1.0, 1.18, 0.82, 1.08],
    [2.5, 1.62, -1.0, 1.12, 0.78, 1.02],
    [0.2, -0.85, -1.6, 1.95, 0.46, 1.38],
  ];
  const totalCloudPuffs = 12 * puffSpecs.length;
  const cloudSpeeds = new Float32Array(totalCloudPuffs);
  cloudPuffGeo.setAttribute('aCloudSpeed', new THREE.InstancedBufferAttribute(cloudSpeeds, 1));

  const cloudPuffInst = new THREE.InstancedMesh(cloudPuffGeo, cloudMat, totalCloudPuffs);
  cloudPuffInst.frustumCulled = false;
  const cloudDummy = new THREE.Object3D();
  let cloudIdx = 0;
  for (let c = 0; c < 12; c++) {
    const baseX = -150 + c * 27.5;
    const cy = 28 + (c % 4) * 5.2 + (c % 2) * 1.8;
    const cz = -92 - (c % 4) * 19;
    const speed = 0.65 + (c % 4) * 0.2;
    for (let p = 0; p < puffSpecs.length; p++) {
      const [px, py, pz, sx, sy, sz] = puffSpecs[p];
      cloudDummy.position.set(baseX + px, cy + py, cz + pz);
      cloudDummy.rotation.set(0, p * 0.52 + c * 0.35, 0);
      cloudDummy.scale.set(sx, sy, sz);
      cloudDummy.updateMatrix();
      cloudPuffInst.setMatrixAt(cloudIdx, cloudDummy.matrix);
      cloudSpeeds[cloudIdx] = speed;
      cloudIdx++;
    }
  }
  cloudPuffInst.instanceMatrix.needsUpdate = true;
  (cloudPuffGeo.attributes.aCloudSpeed as THREE.InstancedBufferAttribute).needsUpdate = true;
  cloudGroup.add(cloudPuffInst);

  const supportsCloudPuffs = biome === 'village' || biome === 'heaven_forest' || biome === 'ice_valley';
  let currentAtmosphere: 'day' | 'twilight' = 'day';
  let currentQuality: QualityLevel = 'high';

  const applyFogDensity = (mode: 'day' | 'twilight', quality: QualityLevel) => {
    const syncBackground = (hex: string) => {
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(hex);
      }
      if (scene.background instanceof THREE.Color) {
        scene.background.set(hex);
      } else {
        scene.background = new THREE.Color(hex);
      }
    };
    cloudGroup.visible = supportsCloudPuffs && quality !== 'low';
    if (!(scene.fog instanceof THREE.FogExp2)) return;
    if (biome === 'demon_cave') {
      syncBackground('#4a2026');
      scene.fog.density = quality === 'low' ? 0.0102 : quality === 'medium' ? 0.0085 : 0.0070;
      return;
    }
    if (biome === 'ghost_wasteland') {
      syncBackground('#544875');
      scene.fog.density = quality === 'low' ? 0.0074 : quality === 'medium' ? 0.0058 : 0.0046;
      return;
    }
    if (biome === 'pharaoh_temple') {
      syncBackground('#17120d');
      scene.fog.density = quality === 'low' ? 0.0110 : quality === 'medium' ? 0.0092 : 0.0078;
      return;
    }
    if (biome === 'demon_dungeon') {
      syncBackground('#3f241f');
      scene.fog.density = quality === 'low' ? 0.0052 : quality === 'medium' ? 0.0038 : 0.0030;
      return;
    }
    if (biome === 'ice_valley') {
      syncBackground(mode === 'day' ? '#cbe0f2' : '#2a4d6b');
      scene.fog.density =
        mode === 'day'
          ? quality === 'low' ? 0.0034 : quality === 'medium' ? 0.0028 : 0.0024
          : quality === 'low' ? 0.0046 : quality === 'medium' ? 0.0040 : 0.0036;
      return;
    }
    if (mode === 'day') {
      syncBackground(biome === 'village' ? '#cde6dc' : '#c8dfe3');
      scene.fog.density =
        biome === 'village'
          ? quality === 'low' ? 0.0068 : quality === 'medium' ? 0.0052 : 0.0038
          : quality === 'low' ? 0.0046 : quality === 'medium' ? 0.0034 : 0.0024;
    } else {
      syncBackground('#213d57');
      scene.fog.density =
        biome === 'heaven_forest'
          ? quality === 'low' ? 0.0062 : quality === 'medium' ? 0.0048 : 0.0038
          : quality === 'low' ? 0.0086 : quality === 'medium' ? 0.0070 : 0.0056;
    }
  };

  const setAtmosphere = (mode: 'day' | 'twilight') => {
    currentAtmosphere = mode;
    if (biome === 'demon_cave') {
      skyUniforms.uTopColor.value.set('#220d13');
      skyUniforms.uMidColor.value.set('#3d1820');
      skyUniforms.uHorizonColor.value.set('#6b2c32');
      skyUniforms.uBottomColor.value.set('#1f0e13');
      skyUniforms.uSunColor.value.set('#ff6b4a');
      skyUniforms.uCloudTint.value.set('#7a3234');
      skyUniforms.uCloudShade.value.set('#260e12');
      skyUniforms.uCloudCoverage.value = 0.28;
      skyUniforms.uNightFactor.value = 0.8;
      skyUniforms.uStarStrength.value = 0.0;
      applyFogDensity(mode, currentQuality);
      return;
    }

    if (biome === 'ghost_wasteland') {
      skyUniforms.uTopColor.value.set('#1d1738');
      skyUniforms.uMidColor.value.set('#3a3066');
      skyUniforms.uHorizonColor.value.set('#68568f');
      skyUniforms.uBottomColor.value.set('#242038');
      skyUniforms.uSunDir.value.set(-0.35, 0.3, -0.88).normalize();
      skyUniforms.uSunColor.value.set('#c4b5fd');
      skyUniforms.uCloudTint.value.set('#7c6ea8');
      skyUniforms.uCloudShade.value.set('#2c2447');
      skyUniforms.uCloudCoverage.value = 0.72;
      skyUniforms.uNightFactor.value = 0.85;
      skyUniforms.uStarStrength.value = 0.45;
      applyFogDensity(mode, currentQuality);
      return;
    }

    if (biome === 'pharaoh_temple') {
      skyUniforms.uTopColor.value.set('#0e0b09');
      skyUniforms.uMidColor.value.set('#18120d');
      skyUniforms.uHorizonColor.value.set('#221912');
      skyUniforms.uBottomColor.value.set('#0a0807');
      skyUniforms.uCloudCoverage.value = 0.0;
      skyUniforms.uNightFactor.value = 1.0;
      skyUniforms.uStarStrength.value = 0.0;
      applyFogDensity(mode, currentQuality);
      return;
    }

    if (biome === 'demon_dungeon') {
      skyUniforms.uTopColor.value.set('#26181a');
      skyUniforms.uMidColor.value.set('#402221');
      skyUniforms.uHorizonColor.value.set('#5c2f24');
      skyUniforms.uBottomColor.value.set('#361c17');
      skyUniforms.uCloudCoverage.value = 0.15;
      skyUniforms.uNightFactor.value = 0.9;
      skyUniforms.uStarStrength.value = 0.0;
      applyFogDensity(mode, currentQuality);
      return;
    }

    if (biome === 'ice_valley') {
      skyUniforms.uTopColor.value.set(mode === 'day' ? '#4a7fa8' : '#18324f');
      skyUniforms.uMidColor.value.set(mode === 'day' ? '#8ab6d9' : '#2a4c6e');
      skyUniforms.uHorizonColor.value.set(mode === 'day' ? '#d4e8f7' : '#3a6285');
      skyUniforms.uBottomColor.value.set('#6d92ad');
      skyUniforms.uSunDir.value.set(0.42, 0.38, -0.82).normalize();
      skyUniforms.uSunColor.value.set(mode === 'day' ? '#f0f8ff' : '#bad7ff');
      skyUniforms.uCloudTint.value.set('#ffffff');
      skyUniforms.uCloudShade.value.set('#b2cee6');
      skyUniforms.uCloudCoverage.value = 0.78;
      skyUniforms.uNightFactor.value = mode === 'day' ? 0.0 : 0.65;
      skyUniforms.uStarStrength.value = mode === 'day' ? 0.0 : 0.55;
      cloudUniforms.uTopColor.value.set('#ffffff');
      cloudUniforms.uShadowColor.value.set('#b2cee6');
      cloudUniforms.uOpacity.value = isSoftwareGl ? 0.78 : 0.85;
      applyFogDensity(mode, currentQuality);
      return;
    }

    if (mode === 'day') {
      skyUniforms.uTopColor.value.set(biome === 'village' ? '#1c5ea8' : '#1b4f8c');
      skyUniforms.uMidColor.value.set(biome === 'village' ? '#589cd6' : '#5394cc');
      skyUniforms.uHorizonColor.value.set(biome === 'village' ? '#dbeee6' : '#d2e7eb');
      skyUniforms.uBottomColor.value.set('#354f44');
      skyUniforms.uSunDir.value.set(0.42, 0.34, -0.84).normalize();
      skyUniforms.uSunColor.value.set('#fff1cc');
      skyUniforms.uCloudTint.value.set('#ffffff');
      skyUniforms.uCloudShade.value.set('#96b4cf');
      skyUniforms.uCloudCoverage.value = 1.0;
      skyUniforms.uNightFactor.value = 0.0;
      skyUniforms.uStarStrength.value = 0.0;
      cloudUniforms.uTopColor.value.set('#ffffff');
      cloudUniforms.uShadowColor.value.set('#9ebcd4');
      cloudUniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);
      cloudUniforms.uOpacity.value = isSoftwareGl ? 0.56 : 0.64;
      applyFogDensity(mode, currentQuality);
    } else {
      skyUniforms.uTopColor.value.set('#07112b');
      skyUniforms.uMidColor.value.set('#142d54');
      skyUniforms.uHorizonColor.value.set('#3d5e7a');
      skyUniforms.uBottomColor.value.set('#101c22');
      skyUniforms.uSunDir.value.set(0.38, 0.36, -0.85).normalize();
      skyUniforms.uSunColor.value.set('#d2e4ff');
      skyUniforms.uCloudTint.value.set('#8aa7cc');
      skyUniforms.uCloudShade.value.set('#1f314d');
      skyUniforms.uCloudCoverage.value = 0.85;
      skyUniforms.uNightFactor.value = 0.92;
      skyUniforms.uStarStrength.value = 0.95;
      cloudUniforms.uTopColor.value.set('#8fb0d8');
      cloudUniforms.uShadowColor.value.set('#223452');
      cloudUniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);
      cloudUniforms.uOpacity.value = isSoftwareGl ? 0.52 : 0.58;
      applyFogDensity(mode, currentQuality);
    }
  };

  setAtmosphere('day');

  return {
    skyMaterial,
    update: (sceneryClock: number) => {
      skyUniforms.uSkyTime.value = sceneryClock;
      if (cloudGroup.visible) {
        cloudUniforms.uCloudTime.value = sceneryClock;
      }
    },
    setAtmosphere,
    setQuality: (quality: QualityLevel) => {
      currentQuality = quality;
      applyFogDensity(currentAtmosphere, currentQuality);
    },
  };
}
