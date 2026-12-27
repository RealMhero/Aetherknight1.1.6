import * as THREE from 'three';
import type { BodyElectricSlot, CircleLightningSlot, LightningRibbonSlot } from './types';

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
      uTrailSpan: { value: 0.56 },
      uCoreColor: { value: new THREE.Color(0.82, 1.05, 1.32) },
      uEdgeColor: { value: new THREE.Color(0.14, 0.38, 0.78) },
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

        float head = mix(-0.10, 1.34, uProgress);
        float behind = head - vUv.x;
        float leadMask = smoothstep(-0.035, 0.075, behind);
        float tailMask = 1.0 - smoothstep(0.04, uTrailSpan, behind);
        float sweepMask = leadMask * tailMask;

        float endFade = pow(max(clamp(sin(vUv.x * 3.14159265), 0.0, 1.0), 1e-4), 0.42);

        float outerFeather = smoothstep(1.0, 0.76, vUv.y);
        float innerFeather = smoothstep(0.0, 0.68, vUv.y);
        float radialProfile = pow(max(clamp(outerFeather * innerFeather * 2.1, 0.0, 1.0), 1e-4), 1.55);
        float razorDist = (vUv.y - 0.82) * 7.2;
        float razorCore = exp(-(razorDist * razorDist));

        float streak1 = 0.5 + 0.5 * sin(vUv.y * 24.0 - vUv.x * 10.0 + uTime * 18.0);
        float streak2 = 0.5 + 0.5 * sin(vUv.y * 38.0 + vUv.x * 15.0 - uTime * 24.0);
        float wisp = mix(0.62, 1.04, streak1 * 0.65 + streak2 * 0.35);
        float tailBreakup = smoothstep(0.0, 0.58, tailMask + (streak1 - 0.45) * 0.30);

        float alpha = clamp(sweepMask * endFade * radialProfile * wisp * tailBreakup * uOpacity * 0.88, 0.0, 0.94);
        vec3 deepEdge = uEdgeColor * 0.34;
        vec3 midCol = mix(deepEdge, uEdgeColor * 1.06, radialProfile);
        vec3 col = mix(midCol, uCoreColor, clamp(pow(max(razorCore, 1e-4), 1.45) * 0.82 + leadMask * (1.0 - tailMask) * 0.14, 0.0, 1.0));
        col *= (0.48 + razorCore * 0.84);

        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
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
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vShellWeight;
      void main() {
        if (uIntensity <= 0.004) discard;
        // Soft breathing mist flowing gently from riser center (0.5) toward both bow tips
        float distFromGrip = abs(vUv.x - 0.5) * 2.0;
        float w1 = 0.5 + 0.5 * sin(distFromGrip * 8.5 - uTime * 3.4);
        float w2 = 0.5 + 0.5 * sin(vUv.x * 16.0 + uTime * 4.6);
        float shimmer = mix(0.76, 1.18, w1 * 0.65 + w2 * 0.35);

        // Deep Gaussian-like edge feathering so the aura never looks like a hard glowing tube
        float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float radialFalloff = pow(ndotv, vShellWeight > 0.45 ? 2.55 : 3.55);

        // Smooth fade out toward both bow tips
        float ends = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float pulse = 0.88 + 0.12 * sin(uTime * 2.9);

        vec3 coreHighlight = mix(uColor, vec3(0.95, 1.24, 1.52), radialFalloff * 0.28);
        vec3 col = coreHighlight * shimmer;
        float alpha = clamp(radialFalloff * ends * pulse * shimmer * vShellWeight * uIntensity, 0.0, 0.82);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.2)), alpha);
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
        float edgeFade = pow(1.0 - r, 2.4);
        float coreMist = exp(-r * r * 5.2);
        float outerMist = exp(-r * r * 2.3) * 0.58;
        float wisp = 0.82 + 0.18 * sin(ang * 3.0 - uTime * 2.4 + r * 4.5) * cos(ang * 2.0 + uTime * 1.9);

        vec3 col = mix(uOuterColor, uCoreColor, coreMist) * wisp;
        float alpha = clamp((coreMist * 0.58 + outerMist) * edgeFade * wisp * uIntensity, 0.0, 0.72);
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
    { radius: 0.036, weight: 0.52 },
    { radius: 0.072, weight: 0.24 },
  ];
  for (const layer of layers) {
    const geo = new THREE.TubeGeometry(curve, 44, layer.radius, 12, false);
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

export function createArmorPlus15AuraPointsMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uArmorColor: { value: new THREE.Color(0x93c5fd) },
      uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      attribute float aPhase;
      attribute float aKind;
      attribute float aSize;
      attribute vec3 aDrift;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vPhase;
      varying float vKind;
      void main() {
        vPhase = aPhase;
        vKind = aKind;
        float t = uTime;
        vec3 p = position + aDrift * sin(t * (aKind < 0.5 ? 0.72 : 1.05) + aPhase);
        if (aKind < 0.5) {
          p.y += sin(t * 0.62 + aPhase * 1.3) * 0.028;
        }
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        float dist = max(1.15, -mvPos.z);
        float breath = aKind < 0.5
          ? (0.90 + 0.14 * sin(t * 1.1 + aPhase))
          : (0.82 + 0.28 * sin(t * 1.65 + aPhase * 2.1));
        gl_PointSize = clamp((aSize * breath * uPixelRatio * 290.0) / dist, 1.5, 96.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uArmorColor;
      varying float vPhase;
      varying float vKind;
      void main() {
        if (uOpacity <= 0.004) discard;
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;

        vec3 tint = clamp(uArmorColor, vec3(0.08), vec3(1.0));
        vec3 brightTint = mix(tint, vec3(1.0), 0.52);

        if (vKind < 0.5) {
          // Soft translucent dimensional vapor mist: never covers sculpted armor details
          float ang = (abs(p.x) + abs(p.y) > 1e-4) ? atan(p.y, p.x) : 0.0;
          float wisp = 0.76 + 0.24 * sin(ang * 2.0 - uTime * 0.85 + r * 3.4 + vPhase);
          float cloud = exp(-r * r * 3.2) * pow(1.0 - r, 1.45) * wisp;
          float slowBreathe = 0.40 + 0.60 * (0.5 + 0.5 * sin(uTime * 1.15 + vPhase));
          float alpha = cloud * slowBreathe * 0.115 * uOpacity;
          if (alpha <= 0.002) discard;
          vec3 col = mix(tint, brightTint, cloud * 0.42);
          gl_FragColor = vec4(col, alpha);
        } else {
          // Crisp yet delicate starlight sparkle that slowly blinks in and out
          float core = exp(-r * r * 11.0);
          float crossH = exp(-abs(p.y) * 10.5) * exp(-abs(p.x) * 2.6);
          float crossV = exp(-abs(p.x) * 10.5) * exp(-abs(p.y) * 2.6);
          float star = clamp(core * 0.85 + (crossH + crossV) * 0.55 * (1.0 - r), 0.0, 1.0);
          float blinkWave = 0.5 + 0.5 * sin(uTime * 1.55 + vPhase * 2.7);
          float subWave = 0.5 + 0.5 * cos(uTime * 0.82 + vPhase * 1.4);
          float blink = (0.14 + 0.86 * pow(blinkWave, 2.8)) * (0.55 + 0.45 * subWave);
          float alpha = star * blink * 0.64 * uOpacity;
          if (alpha <= 0.003) discard;
          vec3 col = mix(brightTint, vec3(1.0), core * 0.68);
          gl_FragColor = vec4(col, alpha);
        }
      }
    `,
  });
}

