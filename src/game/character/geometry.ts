import * as THREE from 'three';
import type {
  BodyElectricSlot,
  BowCurveLightningSlot,
  CircleLightningSlot,
  LightningRibbonSlot,
} from './types';

const _bowPtA = new THREE.Vector3();
const _bowPtB = new THREE.Vector3();
const _bowTan = new THREE.Vector3();
const _bowNorm = new THREE.Vector3();
const _bowBinorm = new THREE.Vector3();
const _bowFallbackAxis = new THREE.Vector3(1, 0, 0);
const _bowAltAxis = new THREE.Vector3(0, 0, 1);

export function sampleBowSpinePolyline(
  points: readonly THREE.Vector3[],
  u: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const n = points.length;
  if (n === 0) return out.set(0, 0, 0);
  if (n === 1) return out.copy(points[0]);
  const clamped = THREE.MathUtils.clamp(u, 0, 1);
  const f = clamped * (n - 1);
  const idx = Math.min(n - 2, Math.floor(f));
  const frac = f - idx;
  // Smooth Hermite blend inside segment for silky-smooth curvature
  const s = frac * frac * (3 - 2 * frac);
  return out.lerpVectors(points[idx], points[idx + 1], s);
}

export function buildCrescentRibbonGeo(
  innerR: number,
  outerR: number,
  arcSpan: number,
  arcSegs = 64,
  radSegs = 8,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegs; i++) {
    const u = i / arcSegs;
    const angle = Math.PI * 0.5 - arcSpan * 0.5 + u * arcSpan;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const belly = Math.pow(Math.sin(u * Math.PI), 0.42);
    const rOut = innerR + (outerR - innerR) * (0.16 + 0.84 * belly);

    for (let j = 0; j <= radSegs; j++) {
      const v = j / radSegs;
      const r = THREE.MathUtils.lerp(innerR, rOut, v);
      const camber = Math.sin(u * Math.PI) * 0.08 * (v - 0.5);
      positions.push(cosA * r, sinA * r, camber);
      uvs.push(u, v);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < arcSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createSlashShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uTrailSpan: { value: 0.62 },
      uCoreColor: { value: new THREE.Color(1.08, 0.88, 0.42) },
      uEdgeColor: { value: new THREE.Color(0.18, 0.62, 1.02) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uTrailSpan;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;

        float head = mix(-0.12, 1.38, uProgress);
        float behind = head - vUv.x;
        float leadMask = smoothstep(-0.04, 0.065, behind);
        float tailMask = 1.0 - smoothstep(0.03, uTrailSpan, behind);
        float sweepMask = leadMask * tailMask;

        // Soft feathered arc ends so ribbon never clips sharply
        float endFade = pow(max(clamp(sin(vUv.x * 3.14159265), 0.0, 1.0), 1e-4), 0.55);

        // Multi-strand silk wind ribbons instead of one flat uniform band
        float strandA = sin(vUv.y * 28.0 - vUv.x * 9.0 + uTime * 20.0) * 0.5 + 0.5;
        float strandB = sin(vUv.y * 44.0 + vUv.x * 13.0 - uTime * 28.0) * 0.5 + 0.5;
        float strandC = sin(vUv.y * 16.0 - vUv.x * 18.0 + uTime * 14.0) * 0.5 + 0.5;
        float silk = mix(0.42, 1.18, strandA * 0.48 + strandB * 0.32 + strandC * 0.20);

        float outerFeather = smoothstep(1.0, 0.72, vUv.y);
        float innerFeather = smoothstep(0.0, 0.52, vUv.y);
        float radialProfile = pow(max(clamp(outerFeather * innerFeather * 2.15, 0.0, 1.0), 1e-4), 1.38);

        // Dual hot veins: razor outer edge + drifting inner core highlight
        float razorDist = (vUv.y - 0.80 + (strandC - 0.5) * 0.05) * 6.8;
        float razorCore = exp(-(razorDist * razorDist));
        float innerVeinDist = (vUv.y - 0.44 + (strandA - 0.5) * 0.07) * 5.2;
        float innerVein = exp(-(innerVeinDist * innerVeinDist)) * 0.52;

        // Organic wispy erosion breakup along tail edge (Stage 06 dissipation feel)
        float tailErode = smoothstep(0.06, 0.62, tailMask + (strandA * 0.6 + strandB * 0.4 - 0.5) * 0.42);
        float tipSpark = exp(-pow(max(behind - 0.03, 0.0) * 8.0, 2.0)) * leadMask * outerFeather;

        float alpha = clamp(sweepMask * endFade * radialProfile * silk * tailErode * uOpacity * 0.96, 0.0, 0.96);
        if (alpha <= 0.003) discard;

        // Dual-tone Azure <-> Gold stratification across ribbon width & wisps
        vec3 deepEdge = uEdgeColor * 0.46;
        vec3 midCol = mix(deepEdge, uEdgeColor * 1.12, clamp(radialProfile + strandC * 0.22, 0.0, 1.0));
        float coreMix = clamp(pow(max(razorCore, 1e-4), 1.25) * 0.88 + innerVein * 0.72 + tipSpark * 0.65, 0.0, 1.0);
        vec3 col = mix(midCol, uCoreColor, coreMix);
        col *= (0.58 + razorCore * 0.78 + tipSpark * 0.42);

        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(4.5)), alpha);
      }
    `,
  });
}

export function createThrustConeShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(0.95, 0.96, 1.18) },
      uEdgeColor: { value: new THREE.Color(0.16, 0.42, 0.86) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;

        float tipFeather = smoothstep(1.0, 0.72, vUv.y);
        float rearFeather = smoothstep(0.0, 0.50, vUv.y);
        float envelope = tipFeather * rearFeather;

        float rays = 0.5 + 0.5 * sin(vUv.x * 37.699 + uTime * 10.0);
        float rings = 0.5 + 0.5 * sin(vUv.y * 18.0 + uProgress * 12.0 - uTime * 22.0);
        float shockDist = (vUv.y - mix(0.35, 0.82, uProgress)) * 5.6;
        float shockBand = exp(-(shockDist * shockDist));

        float intensity = envelope * mix(0.36, 0.96, rays * 0.65 + rings * 0.35) + shockBand * tipFeather * 0.56;
        float alpha = clamp(intensity * uOpacity * 0.74, 0.0, 0.86);
        vec3 col = mix(uEdgeColor * 0.38, uEdgeColor * 1.08, envelope);
        col = mix(col, uCoreColor, clamp(pow(max(shockBand, 1e-4), 1.45) * 0.78 + vUv.y * 0.18, 0.0, 1.0));

        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

export function createHeaterShieldShape(width: number, height: number): THREE.Shape {
  const hw = width * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, height * 0.45);
  s.quadraticCurveTo(0, height * 0.54, hw, height * 0.45);
  s.lineTo(hw * 0.96, height * 0.05);
  s.quadraticCurveTo(hw * 0.85, -height * 0.34, 0, -height * 0.52);
  s.quadraticCurveTo(-hw * 0.85, -height * 0.34, -hw * 0.96, height * 0.05);
  s.closePath();
  return s;
}

export function createAuraVeilShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uBoost: { value: 0 },
      uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewDir = dot(mvPos.xyz, mvPos.xyz) > 1e-6 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uBoost;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        if (uOpacity <= 0.002) discard;
        vec3 nv = dot(vNormalV, vNormalV) > 1e-6 ? normalize(vNormalV) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndotv = clamp(abs(dot(nv, vd)), 0.0, 1.0);
        float fresnel = pow(max(1.0 - ndotv, 1e-4), 1.65);

        float w1 = 0.5 + 0.5 * sin(vUv.x * 25.1327 - uTime * 3.4 + vUv.y * 8.0);
        float w2 = 0.5 + 0.5 * sin(vUv.x * 37.699 + uTime * 4.6 - vUv.y * 12.0);
        float rise = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.42, vUv.y);
        float wisps = mix(0.45, 1.25, w1 * 0.6 + w2 * 0.4);

        vec3 baseCol = vec3(0.76, 0.80, 0.90);
        vec3 midCol = vec3(1.06, 1.12, 1.24);
        vec3 rimHot = vec3(1.38, 1.40, 1.44);
        vec3 col = mix(baseCol, midCol, w1 * 0.55);
        col = mix(col, rimHot, clamp(pow(max(fresnel, 1e-4), 1.4) * 0.62 + uBoost * 0.42, 0.0, 1.0)) * uTint;

        float alpha = clamp((fresnel * 0.82 + 0.14) * rise * wisps * uOpacity * (0.52 + uBoost * 0.78), 0.0, 1.0);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

export function createTransformBeamShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewDir = dot(mvPos.xyz, mvPos.xyz) > 1e-6 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        if (uOpacity <= 0.002) discard;
        vec3 nv = dot(vNormalV, vNormalV) > 1e-6 ? normalize(vNormalV) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndotv = clamp(abs(dot(nv, vd)), 0.0, 1.0);
        float edgeFade = pow(max(ndotv, 1e-4), 0.75);
        float verticalFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
        float streaks = 0.62 + 0.38 * sin(vUv.x * 43.98 + uTime * 8.0) * sin(vUv.y * 10.0 - uTime * 14.0);
        vec3 col = mix(vec3(0.45, 0.90, 1.45), vec3(1.9, 1.78, 1.35), streaks * 0.55);
        float alpha = clamp(edgeFade * verticalFade * streaks * uOpacity * 1.35, 0.0, 1.0);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

export function createBladeAuraShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float pulseUp = fract(vUv.y * 1.4 - uTime * 1.65);
        float pulseDn = fract(vUv.y * 1.4 + uTime * 1.35);
        float p1 = (pulseUp - 0.5) * 4.4;
        float p2 = (pulseDn - 0.5) * 4.8;
        float surge = exp(-(p1 * p1)) + exp(-(p2 * p2));
        float edgeGlow = 1.0 - abs(vUv.x - 0.5) * 1.6;
        float ends = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        vec3 col = mix(vec3(0.14, 0.44, 0.96), vec3(0.75, 1.15, 1.48), clamp(surge * 0.48, 0.0, 1.0));
        float alpha = clamp((0.14 + surge * 0.36) * max(edgeGlow, 0.18) * ends * uIntensity, 0.0, 0.72);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

export function buildLightningRibbon(
  segCount: number,
  colorHex: number,
  width: number,
  phaseOffset: number,
  speed: number,
  radius: number,
  isWhite: boolean,
): { slot: LightningRibbonSlot; mat: THREE.MeshBasicMaterial } {
  const vertCount = (segCount + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isWhite ? 0.94 : 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    slot: { mesh, geo, positions, segCount, phaseOffset, speed, radius, width, isWhite },
    mat,
  };
}

export function updateLightningRibbon(
  slot: LightningRibbonSlot,
  time: number,
  yStart = 0.14,
  yEnd = 1.02,
): void {
  const { segCount, positions, phaseOffset, speed, radius, width } = slot;
  const travelWave = Math.sin(time * speed + phaseOffset);
  const surgeCenter = 0.5 + 0.44 * travelWave;

  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const y = THREE.MathUtils.lerp(yStart, yEnd, u);
    const endsTaper = Math.sin(u * Math.PI);
    const surgeEnv = 0.42 + 0.85 * Math.exp(-Math.pow((u - surgeCenter) * 3.4, 2));

    const tFlow = time * speed * 1.4 + phaseOffset;
    const spiralAng = u * 8.4 + tFlow * (slot.isWhite ? 1.4 : -1.2);
    const jagA = Math.sin(u * 21.0 - tFlow * 3.2) * 0.55 + Math.sin(u * 38.0 + tFlow * 4.5) * 0.45;
    const jagB = Math.cos(u * 17.0 + tFlow * 2.7) * 0.6 + Math.sin(u * 33.0 - tFlow * 3.9) * 0.4;

    const r = radius * endsTaper * (0.65 + 0.45 * jagA);
    const cx = Math.cos(spiralAng) * r * 0.72 + jagB * 0.016 * endsTaper;
    const cz = Math.sin(spiralAng) * r * 1.35 + jagA * 0.018 * endsTaper;

    const halfW = width * (0.45 + 0.55 * endsTaper) * surgeEnv;
    const idx = i * 6;
    positions[idx] = cx - halfW * 0.55;
    positions[idx + 1] = y;
    positions[idx + 2] = cz - halfW;

    positions[idx + 3] = cx + halfW * 0.55;
    positions[idx + 4] = y;
    positions[idx + 5] = cz + halfW;
  }
  const attr = slot.geo.attributes.position as THREE.BufferAttribute;
  attr.needsUpdate = true;
}

export function createGripLightningRingMaterial(isPurple = false): THREE.ShaderMaterial {
  const outerRgb = isPurple ? new THREE.Vector3(0.28, 0.08, 0.78) : new THREE.Vector3(0.10, 0.44, 1.08);
  const coreRgb = isPurple ? new THREE.Vector3(0.88, 0.38, 1.58) : new THREE.Vector3(0.55, 1.18, 1.72);
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1 },
      uOuterColor: { value: outerRgb },
      uCoreColor: { value: coreRgb },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uOuterColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.98) discard;

        float ang = (abs(p.x) + abs(p.y) > 1e-5) ? atan(p.y, p.x) : 0.0;

        float jag1 = sin(ang * 14.0 - uTime * 15.0) * 0.022 + sin(ang * 29.0 + uTime * 21.0) * 0.012;
        float jag2 = cos(ang * 18.0 + uTime * 17.5) * 0.020 + sin(ang * 33.0 - uTime * 24.0) * 0.010;

        float dWhite = abs(r - (0.58 + jag1)) * 26.0;
        float dBlue = abs(r - (0.64 + jag2)) * 12.5;
        float dOuter = (r - 0.61) * 5.8;

        float coreWhite = exp(-(dWhite * dWhite));
        float haloBlue = exp(-(dBlue * dBlue));
        float outerHalo = exp(-(dOuter * dOuter)) * 0.36;

        float surgeA = 0.55 + 0.45 * sin(ang * 3.0 - uTime * 6.5);
        float surgeB = 0.55 + 0.45 * cos(ang * 5.0 + uTime * 8.2);
        float dSpark = abs(r - (0.61 + sin(ang * 7.0 + uTime * 12.0) * 0.06)) * 30.0;
        float sparkArcs = exp(-(dSpark * dSpark)) * surgeB;

        vec3 col = uOuterColor * (haloBlue * surgeA + outerHalo) + uCoreColor * (coreWhite * (0.75 + 0.4 * surgeB) + sparkArcs * 0.85);
        float alpha = clamp((coreWhite * 0.95 + haloBlue * 0.78 + outerHalo + sparkArcs * 0.7) * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

export function buildCircleLightningRibbon(
  segCount: number,
  colorHex: number,
  width: number,
  phaseOffset: number,
  speed: number,
  radius: number,
  isWhite: boolean,
): { slot: CircleLightningSlot; mat: THREE.MeshBasicMaterial } {
  const vertCount = (segCount + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isWhite ? 0.96 : 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    slot: { mesh, geo, positions, segCount, phaseOffset, speed, radius, width, isWhite },
    mat,
  };
}

export function updateCircleLightningRibbon(slot: CircleLightningSlot, time: number, drawBoost = 0): void {
  const { segCount, positions, phaseOffset, speed, radius, width } = slot;
  const tFlow = time * speed + phaseOffset;
  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const ang = u * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    const jagR =
      Math.sin(ang * 11.0 - tFlow * 2.8) * 0.014 +
      Math.sin(ang * 23.0 + tFlow * 3.9) * 0.008;
    const waveZ =
      Math.cos(ang * 7.0 + tFlow * 2.4) * 0.018 +
      Math.sin(ang * 15.0 - tFlow * 3.3) * 0.009;

    const surge = 0.55 + 0.55 * (0.5 + 0.5 * Math.sin(ang * 3.0 - tFlow * 1.9));
    const r = radius * (1 + drawBoost * 0.08) + jagR;
    const halfW = width * surge * (1 + drawBoost * 0.35);

    const idx = i * 6;
    positions[idx] = cosA * (r - halfW);
    positions[idx + 1] = sinA * (r - halfW);
    positions[idx + 2] = waveZ - halfW * 0.35;

    positions[idx + 3] = cosA * (r + halfW);
    positions[idx + 4] = sinA * (r + halfW);
    positions[idx + 5] = waveZ + halfW * 0.35;
  }
  const attr = slot.geo.attributes.position as THREE.BufferAttribute;
  attr.needsUpdate = true;
}

export function createWhiteWeaponGlowShaderMaterial(isPurple = false): THREE.ShaderMaterial {
  const glowColor = isPurple ? new THREE.Vector3(0.68, 0.26, 1.38) : new THREE.Vector3(0.62, 1.06, 1.48);
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: glowColor },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        if (uIntensity <= 0.004) discard;
        float w1 = 0.5 + 0.5 * sin(vUv.y * 8.0 - uTime * 4.2);
        float w2 = 0.5 + 0.5 * sin(vUv.y * 14.0 + uTime * 5.8);
        float shimmer = mix(0.65, 1.28, w1 * 0.65 + w2 * 0.35);
        float edgeGlow = 1.0 - abs(vUv.x - 0.5) * 1.85;
        float ends = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
        float pulse = 0.78 + 0.22 * sin(uTime * 3.4);
        vec3 col = uColor * shimmer;
        float alpha = clamp(max(edgeGlow, 0.0) * ends * pulse * shimmer * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

export function createCurvedBowGlowShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Vector3(0.56, 0.96, 1.38) },
      uCoreColor: { value: new THREE.Vector3(0.95, 1.18, 1.38) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aShellWeight;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vShellWeight;
      void main() {
        vUv = uv;
        vShellWeight = aShellWeight;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vShellWeight;
      void main() {
        if (uIntensity <= 0.004) discard;
        // Organic flowing aura vapor drifting gently from riser outward to tips & around limbs
        float distFromGrip = abs(vUv.x - 0.5) * 2.0;
        float ang = vUv.y * 6.2831853;
        float w1 = 0.5 + 0.5 * sin(distFromGrip * 7.5 - uTime * 2.8 + sin(ang * 2.0 + uTime * 1.4) * 0.85);
        float w2 = 0.5 + 0.5 * cos(vUv.x * 13.0 + uTime * 3.6 - ang * 3.0);
        float w3 = 0.5 + 0.5 * sin(vUv.x * 21.0 - uTime * 4.4 + ang * 2.0);
        float mistPattern = mix(0.58, 1.28, w1 * 0.52 + w2 * 0.30 + w3 * 0.18);

        // Ultra-soft Gaussian-like silhouette falloff so zero stiff tube edges ever appear
        float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float falloffExp = vShellWeight > 0.32 ? 3.8 : (vShellWeight > 0.19 ? 4.8 : 5.8);
        float radialFalloff = pow(ndotv, falloffExp);

        // Soft organic fade out at both limb tips
        float ends = pow(max(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 0.0), 0.72);
        float pulse = 0.86 + 0.14 * sin(uTime * 2.6 + distFromGrip * 2.0);

        vec3 auraCol = mix(uColor * 1.15, uCoreColor, clamp(radialFalloff * 0.58 + w3 * 0.16, 0.0, 1.0)) * mistPattern;
        float alpha = clamp(radialFalloff * ends * pulse * mistPattern * vShellWeight * uIntensity * 1.35, 0.0, 0.78);
        gl_FragColor = vec4(clamp(auraCol, vec3(0.0), vec3(3.2)), alpha);
      }
    `,
  });
}

export function createSoftBowMistMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.34 },
      uOuterColor: { value: new THREE.Vector3(0.42, 0.82, 1.28) },
      uCoreColor: { value: new THREE.Vector3(0.82, 1.14, 1.48) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uOuterColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;

      void main() {
        if (uIntensity <= 0.004) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;

        float ang = (abs(p.x) + abs(p.y) > 1e-5) ? atan(p.y, p.x) : 0.0;
        float edgeFade = pow(1.0 - r, 2.6);
        float coreMist = exp(-r * r * 5.2);
        float outerMist = exp(-r * r * 2.1) * 0.62;
        float wisp = 0.80 + 0.20 * sin(ang * 3.0 - uTime * 2.4 + r * 4.5) * cos(ang * 2.0 + uTime * 1.9);

        vec3 col = mix(uOuterColor, uCoreColor, coreMist) * wisp;
        float alpha = clamp((coreMist * 0.52 + outerMist) * edgeFade * wisp * uIntensity, 0.0, 0.68);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.8)), alpha);
      }
    `,
  });
}

export function buildCurvedBowAuraMeshGroup(
  points: THREE.Vector3[],
  mat: THREE.ShaderMaterial,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const grp = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const layers: Array<{ radius: number; weight: number }> = [
    { radius: 0.044, weight: 0.40 },
    { radius: 0.094, weight: 0.25 },
    { radius: 0.158, weight: 0.15 },
  ];
  for (const layer of layers) {
    const geo = new THREE.TubeGeometry(curve, 44, layer.radius, 14, false);
    const posCount = geo.attributes.position.count;
    const weights = new Float32Array(posCount);
    weights.fill(layer.weight);
    geo.setAttribute('aShellWeight', new THREE.BufferAttribute(weights, 1));
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    grp.add(mesh);
  }
  return grp;
}

export function buildBowCurveLightningRibbon(
  segCount: number,
  colorHex: number,
  width: number,
  phaseOffset: number,
  speed: number,
  radius: number,
  isCore: boolean,
): BowCurveLightningSlot {
  const vertCount = (segCount + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isCore ? 0.94 : 0.86,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return {
    mesh,
    geo,
    mat,
    positions,
    segCount,
    phaseOffset,
    speed,
    radius,
    width,
    isCore,
  };
}

export function updateBowCurveLightningRibbon(
  slot: BowCurveLightningSlot,
  spinePts: readonly THREE.Vector3[],
  time: number,
  drawBoost = 0,
): void {
  const { segCount, positions, phaseOffset, speed, radius, width, isCore } = slot;
  const tick = Math.floor(time * 22 + phaseOffset * 3.7);
  const snapSeed = (Math.sin(tick * 12.9898 + phaseOffset * 78.233) * 43758.5453) % 1;
  const tFlow = time * speed * 1.25 + phaseOffset + snapSeed * 0.42;
  const travelWave = Math.sin(time * speed * 0.9 + phaseOffset);
  const surgeCenter = 0.5 + 0.46 * travelWave;

  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const uNext = Math.min(1, u + 0.02);
    const uPrev = Math.max(0, u - 0.02);
    sampleBowSpinePolyline(spinePts, u, _bowPtA);
    sampleBowSpinePolyline(spinePts, uPrev, _bowPtB);
    sampleBowSpinePolyline(spinePts, uNext, _bowTan);
    _bowTan.sub(_bowPtB);
    if (_bowTan.lengthSq() < 1e-6) _bowTan.set(0, 1, 0);
    else _bowTan.normalize();

    const refAxis = Math.abs(_bowTan.dot(_bowFallbackAxis)) > 0.92 ? _bowAltAxis : _bowFallbackAxis;
    _bowNorm.crossVectors(_bowTan, refAxis).normalize();
    _bowBinorm.crossVectors(_bowTan, _bowNorm).normalize();

    const endsTaper = Math.sin(u * Math.PI);
    const surgeEnv = 0.46 + 0.92 * Math.exp(-Math.pow((u - surgeCenter) * 3.6, 2));

    const spiralAng = u * 10.5 + tFlow * (isCore ? 1.55 : -1.35);
    const jagA =
      (Math.sin(u * 23.0 - tFlow * 3.1 + tick * 1.7) * 0.55 +
        Math.cos(u * 41.0 + tFlow * 4.4 + tick * 2.3) * 0.45) *
      endsTaper;
    const jagB =
      (Math.cos(u * 19.0 + tFlow * 2.7 + tick * 1.3) * 0.6 +
        Math.sin(u * 35.0 - tFlow * 3.8) * 0.4) *
      endsTaper;

    const r = radius * (0.52 + 0.68 * Math.abs(jagA) + drawBoost * 0.14) * endsTaper;
    const cosA = Math.cos(spiralAng);
    const sinA = Math.sin(spiralAng);

    const cx =
      _bowPtA.x +
      _bowNorm.x * (cosA * r + jagB * 0.016) +
      _bowBinorm.x * (sinA * r + jagA * 0.016);
    const cy =
      _bowPtA.y +
      _bowNorm.y * (cosA * r + jagB * 0.016) +
      _bowBinorm.y * (sinA * r + jagA * 0.016);
    const cz =
      _bowPtA.z +
      _bowNorm.z * (cosA * r + jagB * 0.016) +
      _bowBinorm.z * (sinA * r + jagA * 0.016);

    const halfW = width * (0.38 + 0.62 * endsTaper) * surgeEnv * (1 + drawBoost * 0.22);
    // Twist ribbon normal along arc so bolt stays bright and visible from all camera angles
    const twistCos = Math.cos(spiralAng + 1.15);
    const twistSin = Math.sin(spiralAng + 1.15);
    const wx = (_bowNorm.x * twistCos + _bowBinorm.x * twistSin) * halfW;
    const wy = (_bowNorm.y * twistCos + _bowBinorm.y * twistSin) * halfW;
    const wz = (_bowNorm.z * twistCos + _bowBinorm.z * twistSin) * halfW;

    const idx = i * 6;
    positions[idx] = cx - wx;
    positions[idx + 1] = cy - wy;
    positions[idx + 2] = cz - wz;
    positions[idx + 3] = cx + wx;
    positions[idx + 4] = cy + wy;
    positions[idx + 5] = cz + wz;
  }
  const attr = slot.geo.attributes.position as THREE.BufferAttribute;
  attr.needsUpdate = true;
}

export function createButterflyAuraShaderMaterial(colorHex: number): THREE.ShaderMaterial {
  const c = new THREE.Color(colorHex);
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: c },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.004) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = (abs(p.x) + abs(p.y) > 1e-5) ? atan(p.y, p.x) : 0.0;
        float flicker = 0.75 + 0.25 * sin(uTime * 11.5 + ang * 3.0) * cos(uTime * 7.2 - r * 5.0);
        float core = exp(-r * r * 5.2);
        float ringDist = (r - 0.56) * 5.4;
        float ring = exp(-(ringDist * ringDist)) * 0.55;
        float alpha = clamp((core * 0.75 + ring) * (1.0 - r) * flicker * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(clamp(uColor * (1.1 + core * 0.75), vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

export function buildBodyElectricRibbon(
  segCount: number,
  colorHex: number,
  width: number,
  phaseOffset: number,
  speed: number,
  baseRadius: number,
  minY: number,
  maxY: number,
  turns: number,
  isCore: boolean,
): BodyElectricSlot {
  const vertCount = (segCount + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isCore ? 0.58 : 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    geo,
    mat,
    positions,
    segCount,
    phaseOffset,
    speed,
    baseRadius,
    minY,
    maxY,
    turns,
    width,
    isCore,
  };
}

export function updateBodyElectricRibbon(
  slot: BodyElectricSlot,
  time: number,
  hoverLift: number,
  boost = 0,
): void {
  const { segCount, positions, phaseOffset, speed, baseRadius, minY, maxY, turns, width } = slot;
  const tick = Math.floor(time * 24 + phaseOffset * 3.1);
  const snapSeed = (Math.sin(tick * 12.9898 + phaseOffset * 78.233) * 43758.5453) % 1;
  const tFlow = time * speed + phaseOffset + snapSeed * 1.4;
  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const ang = phaseOffset + u * Math.PI * 2 * turns + time * speed * 0.45;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const endTaper = Math.sin(u * Math.PI);
    const jagR =
      (Math.sin(u * 29.0 + tFlow * 5.2 + tick * 1.7) * 0.048 +
        Math.cos(u * 47.0 - tFlow * 7.4 + tick * 2.3) * 0.030) *
      endTaper;
    const jagY =
      (Math.sin(u * 37.0 - tFlow * 4.8 + tick * 1.3) * 0.052 +
        Math.cos(u * 19.0 + tFlow * 3.6) * 0.028) *
      endTaper;
    const r = baseRadius + Math.sin(u * Math.PI) * 0.06 + jagR + boost * 0.04;
    const y = THREE.MathUtils.lerp(minY, maxY, u) + hoverLift * 0.65 + jagY;
    const halfW = width * (0.38 + 0.62 * endTaper) * (1 + boost * 0.15);
    const idx = i * 6;
    positions[idx] = cosA * (r - halfW * 0.45);
    positions[idx + 1] = y - halfW;
    positions[idx + 2] = sinA * (r - halfW * 0.45);
    positions[idx + 3] = cosA * (r + halfW * 0.45);
    positions[idx + 4] = y + halfW;
    positions[idx + 5] = sinA * (r + halfW * 0.45);
  }
  (slot.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
}

export function createWolfShadowCylinderMaterial(isInner = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uIntensity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: isInner ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewDir = dot(mvPos.xyz, mvPos.xyz) > 1e-6 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.002) discard;
        vec3 nv = dot(vNormalV, vNormalV) > 1e-6 ? normalize(vNormalV) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndotv = clamp(abs(dot(nv, vd)), 0.0, 1.0);
        float fresnel = pow(max(1.0 - ndotv, 1e-4), 1.45);
        float rise = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
        float w1 = 0.5 + 0.5 * sin(vUv.x * 18.8495 - uTime * 3.8 + vUv.y * 9.0);
        float w2 = 0.5 + 0.5 * sin(vUv.x * 31.4159 + uTime * 5.2 - vUv.y * 14.0);
        float wisps = mix(0.32, 1.0, w1 * 0.58 + w2 * 0.42);
        vec3 darkCol = vec3(0.06, 0.01, 0.03);
        vec3 crimsonCol = vec3(0.86, 0.12, 0.16) * uIntensity;
        vec3 col = mix(darkCol, crimsonCol, clamp(${isInner ? '0.68' : '0.32'} + fresnel * 0.42 + w2 * 0.18, 0.0, 1.0));
        float alpha = clamp((fresnel * 0.72 + 0.26) * rise * wisps * uOpacity * ${isInner ? '0.52' : '0.64'}, 0.0, 0.88);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.0)), alpha);
      }
    `,
  });
}

export function createWolfShadowPlumeMaterial(isCrimson = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uIntensity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: isCrimson ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float xFade = smoothstep(0.0, 0.42, vUv.x) * smoothstep(1.0, 0.58, vUv.x);
        float yFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
        float swirl = 0.5 + 0.5 * sin(vUv.y * 12.0 - uTime * 5.0 + vUv.x * 8.0);
        vec3 baseCol = ${isCrimson ? 'vec3(0.82, 0.10, 0.14)' : 'vec3(0.07, 0.015, 0.035)'} * uIntensity;
        vec3 rimCol = vec3(1.12, 0.22, 0.20) * uIntensity;
        vec3 col = mix(baseCol, rimCol, swirl * ${isCrimson ? '0.68' : '0.28'});
        float alpha = clamp(xFade * yFade * mix(0.45, 1.0, swirl) * uOpacity * ${isCrimson ? '0.58' : '0.72'}, 0.0, 0.85);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.0)), alpha);
      }
    `,
  });
}

export function createArmorPlus15AuraMaterials(): {
  bodyMat: THREE.ShaderMaterial;
  glowMat: THREE.ShaderMaterial;
} {
  const sharedUniforms = () => ({
    uTime: { value: 0 },
    uSlotOpacities: { value: new THREE.Vector3(0, 0, 0) },
    uPrimaryColor: { value: new THREE.Color(0xfde047) },
    uSecondaryColor: { value: new THREE.Color(0xffffff) },
    uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
  });

  const vertexShader = `
    attribute float aPhase;
    attribute float aKind;
    attribute float aSize;
    attribute float aSlot;
    attribute vec3 aDrift;
    uniform float uTime;
    uniform float uPixelRatio;
    uniform vec3 uSlotOpacities;
    varying float vPhase;
    varying float vKind;
    varying float vSlotOpacity;
    varying float vToneMix;
    varying float vLifeFade;
    varying float vCycle;
    void main() {
      vPhase = aPhase;
      vKind = aKind;
      vSlotOpacity = aSlot < 0.5 ? uSlotOpacities.x : (aSlot < 1.5 ? uSlotOpacities.y : uSlotOpacities.z);
      float t = uTime;
      float speed = aKind < 0.5 ? 0.34 : 0.48;
      float cycle = fract(t * speed + aPhase * 0.15915494);
      vCycle = cycle;
      float envelope = sin(cycle * 3.14159265);
      vLifeFade = pow(max(0.0, envelope), 0.72);

      vec3 p = position + aDrift * sin(t * (aKind < 0.5 ? 1.15 : 1.55) + aPhase);
      float riseH = aKind < 0.5 ? 0.22 : 0.30;
      p.y += (cycle - 0.18) * riseH;

      float swirlAmp = aKind < 0.5 ? (0.022 + cycle * 0.026) : (0.028 + cycle * 0.036);
      p.x += sin(t * 1.45 + aPhase + cycle * 4.4) * swirlAmp;
      p.z += cos(t * 1.25 + aPhase * 1.35 + cycle * 4.1) * swirlAmp;

      vToneMix = clamp(0.45 + 0.45 * sin(t * 0.95 + aPhase * 1.9 - cycle * 2.2), 0.0, 1.0);
      vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
      float dist = max(1.15, -mvPos.z);
      float scaleCurve = aKind < 0.5
        ? (0.78 + 0.44 * sin(cycle * 3.14159265) + 0.12 * sin(t * 1.8 + aPhase))
        : (0.74 + 0.36 * sin(t * 2.2 + aPhase * 2.1));
      gl_PointSize = clamp((aSize * scaleCurve * uPixelRatio * 295.0) / dist, 1.5, 108.0);
      gl_Position = projectionMatrix * mvPos;
    }
  `;

  // NormalBlending flame-vapor wisps driven by equipped armor primary + secondary colors
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms(),
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
    vertexShader,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      varying float vPhase;
      varying float vKind;
      varying float vSlotOpacity;
      varying float vToneMix;
      varying float vLifeFade;
      varying float vCycle;
      void main() {
        if (vSlotOpacity <= 0.004 || vKind >= 0.5 || vLifeFade <= 0.01) discard;
        vec2 rawP = (gl_PointCoord - 0.5) * 2.0;
        // Gently taper upward like a rising heat plume (gl_PointCoord.y = 0 at top)
        float flameTaper = mix(1.16, 0.88, gl_PointCoord.y);
        vec2 p = vec2(rawP.x * flameTaper, rawP.y * 0.88 + 0.06);
        float r = length(p);
        if (r >= 1.0) discard;

        float ang = (abs(p.x) + abs(p.y) > 1e-4) ? atan(p.y, p.x) : 0.0;
        float lick = 0.68 + 0.32 * sin(ang * 2.0 - uTime * 2.1 + p.y * 3.8 + vPhase);
        float curl = 0.5 + 0.5 * sin(ang * 3.0 + uTime * 1.35 - r * 3.2 + vPhase * 1.7);
        float cloud = exp(-r * r * 2.85) * pow(1.0 - r, 1.32) * lick;
        float breathe = 0.58 + 0.42 * (0.5 + 0.5 * sin(uTime * 1.4 + vPhase));
        float secLuma = dot(uSecondaryColor, vec3(0.299, 0.587, 0.114));
        float isDarkMist = step(secLuma, 0.08);
        float alpha = cloud * breathe * vLifeFade * mix(0.31, 0.50, isDarkMist) * vSlotOpacity;
        if (alpha <= 0.002) discard;

        float heatMix = clamp(mix(vToneMix, curl, 0.52) + (1.0 - vCycle) * 0.16, 0.0, 1.0);
        vec3 standardCol = mix(uSecondaryColor, uPrimaryColor, heatMix);
        vec3 darkMistCol = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.34, 0.90, heatMix));
        vec3 col = mix(standardCol, darkMistCol, isDarkMist);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // AdditiveBlending incandescent flame rim + spiralling hot embers/sparks
  const glowMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      varying float vPhase;
      varying float vKind;
      varying float vSlotOpacity;
      varying float vToneMix;
      varying float vLifeFade;
      varying float vCycle;
      void main() {
        if (vSlotOpacity <= 0.004 || vLifeFade <= 0.01) discard;
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;

        float secLuma = dot(uSecondaryColor, vec3(0.299, 0.587, 0.114));
        bool isDarkMist = secLuma < 0.08;
        vec3 additiveSec = isDarkMist ? uPrimaryColor * 0.65 : uSecondaryColor;

        if (vKind < 0.5) {
          float flameTaper = mix(1.15, 0.88, gl_PointCoord.y);
          vec2 q = vec2(p.x * flameTaper, p.y * 0.88 + 0.06);
          float rq = length(q);
          if (rq >= 1.0) discard;
          float ang = (abs(q.x) + abs(q.y) > 1e-4) ? atan(q.y, q.x) : 0.0;
          float wisp = 0.72 + 0.28 * sin(ang * 2.0 - uTime * 2.0 + q.y * 3.4 + vPhase);
          float cloud = exp(-rq * rq * 2.95) * pow(1.0 - rq, 1.38) * wisp;
          float breathe = 0.55 + 0.45 * (0.5 + 0.5 * sin(uTime * 1.45 + vPhase));
          float baseAlpha = isDarkMist ? 0.115 : 0.145;
          float alpha = cloud * breathe * vLifeFade * (baseAlpha + (1.0 - vCycle) * 0.032) * vSlotOpacity;
          if (alpha <= 0.002) discard;
          vec3 baseFlame = mix(uPrimaryColor, additiveSec, 0.42 * vToneMix);
          vec3 coreTint = isDarkMist ? min(uPrimaryColor * 1.18, vec3(1.0, 0.20, 0.16)) : vec3(1.0, 0.98, 0.92);
          vec3 col = mix(baseFlame, coreTint, exp(-rq * rq * 4.5) * (isDarkMist ? 0.16 : 0.18) * (1.0 - vCycle));
          gl_FragColor = vec4(col, alpha);
        } else {
          float core = exp(-r * r * 11.5);
          float halo = exp(-r * r * 4.2) * 0.42;
          float crossH = exp(-abs(p.y) * 10.0) * exp(-abs(p.x) * 3.0);
          float crossV = exp(-abs(p.x) * 10.0) * exp(-abs(p.y) * 3.0);
          float ember = clamp(core * 0.85 + halo + (crossH + crossV) * 0.42 * (1.0 - r), 0.0, 1.0);
          float blinkWave = 0.5 + 0.5 * sin(uTime * 2.1 + vPhase * 2.7);
          float subWave = 0.5 + 0.5 * cos(uTime * 1.15 + vPhase * 1.4);
          float blink = (0.24 + 0.76 * pow(blinkWave, 2.0)) * (0.62 + 0.38 * subWave);
          float alpha = ember * blink * vLifeFade * 0.68 * vSlotOpacity;
          if (alpha <= 0.003) discard;
          vec3 emberCol = mix(uPrimaryColor, additiveSec, 0.45 * vToneMix);
          vec3 sparkCore = isDarkMist ? min(uPrimaryColor * 1.32, vec3(1.0, 0.32, 0.24)) : vec3(1.0, 0.97, 0.90);
          vec3 col = mix(emberCol, sparkCore, core * (isDarkMist ? 0.40 : 0.52));
          gl_FragColor = vec4(col, alpha);
        }
      }
    `,
  });

  return { bodyMat, glowMat };
}


