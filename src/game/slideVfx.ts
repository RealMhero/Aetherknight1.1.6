import * as THREE from 'three';
import type { CharacterClass } from './mapData';

interface ActiveSlideEffect {
  kind: 'ribbon' | 'groundMist' | 'shadowMirage' | 'magePortal' | 'particles';
  mesh: THREE.Object3D;
  mats: THREE.ShaderMaterial[];
  ownedGeos: THREE.BufferGeometry[];
  age: number;
  duration: number;
  velX: number;
  velY: number;
  velZ: number;
  rotSpeed: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  baseOpacities?: number[];
  isArrival?: boolean;
  cameraFace?: boolean;
}

const GLSL_NOISE_LIB = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return s;
}
`;

/**
 * Curved, billowing 3D streamer geometry (no flat plank silhouette).
 * Width tapers naturally at both head and tail along Z (-1..+1).
 */
function createCurvedRibbonGeometry(
  length = 2.6,
  maxWidth = 0.62,
  arcHeight = 0.22,
  lateralSway = 0.24,
  twist = 1.4,
  segments = 24,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments; // 0 (tail) -> 1 (leading edge)
    const z = (t - 0.5) * length;
    // Soft organic taper: wide near 65%, pointed/whispy at both ends
    const widthProfile = Math.sin(t * Math.PI) * (0.45 + 0.55 * Math.pow(t, 0.55));
    const halfW = maxWidth * 0.5 * widthProfile;

    // Gentle S-curve camber + axial twist in 3D space so ribbons wrap organically from any angle
    const yOff = Math.sin(t * Math.PI) * arcHeight;
    const xOff = Math.sin(t * Math.PI * 1.85) * lateralSway;
    const roll = (t - 0.5) * twist;
    const rx = Math.cos(roll) * halfW;
    const ry = Math.sin(roll) * halfW;

    positions.push(xOff - rx, yOff - ry, z);
    positions.push(xOff + rx, yOff + ry, z);

    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segments) {
      const row = i * 2;
      indices.push(row, row + 1, row + 2);
      indices.push(row + 1, row + 3, row + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved space-fold aurora ribbon connecting origin to destination for Mage blink.
 */
function createArcLinkRibbonGeometry(length: number, width = 0.56, segments = 28): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = (t - 0.5) * length;
    const envelope = Math.sin(t * Math.PI);
    const halfW = width * 0.5 * (0.25 + 0.75 * envelope);
    const liftY = Math.sin(t * Math.PI) * 0.28 + Math.sin(t * Math.PI * 3.0) * 0.06;
    const swayX = Math.sin(t * Math.PI * 2.0) * 0.22;
    const roll = (t - 0.5) * 1.4;
    const dx = Math.cos(roll) * halfW;
    const dy = Math.sin(roll) * halfW;

    positions.push(swayX - dx, liftY - dy, z);
    positions.push(swayX + dx, liftY + dy, z);
    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segments) {
      const row = i * 2;
      indices.push(row, row + 1, row + 2);
      indices.push(row + 1, row + 3, row + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createFlowingRibbonShaderMaterial(opts: {
  coreColor: number;
  midColor: number;
  edgeColor: number;
  flowSpeed: number;
  turbulence: number;
  seed: number;
  additive?: boolean;
  opacity?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: opts.opacity ?? 0.9 },
      uCoreColor: { value: new THREE.Color(opts.coreColor) },
      uMidColor: { value: new THREE.Color(opts.midColor) },
      uEdgeColor: { value: new THREE.Color(opts.edgeColor) },
      uFlowSpeed: { value: opts.flowSpeed },
      uTurbulence: { value: opts.turbulence },
      uSeed: { value: opts.seed },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uSeed;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float tailWeight = (1.0 - uv.y) * (0.45 + uProgress * 0.85);
        pos.x += sin(uv.y * 7.5 - uTime * 11.0 + uSeed) * 0.14 * tailWeight;
        pos.y += cos(uv.y * 6.0 - uTime * 9.0 + uSeed * 1.7) * 0.09 * tailWeight;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uEdgeColor;
      uniform float uFlowSpeed;
      uniform float uTurbulence;
      uniform float uSeed;
      varying vec2 vUv;

      ${GLSL_NOISE_LIB}

      void main() {
        // Distort transverse UV with organic flowing turbulence so no straight edge exists
        float flowT = uTime * uFlowSpeed;
        float warp = (fbm(vec2(vUv.x * 3.4 + uSeed, vUv.y * 4.5 - flowT)) - 0.5) * uTurbulence;
        float uCentered = abs((vUv.x + warp) * 2.0 - 1.0);

        float crossFade = exp(-uCentered * uCentered * 3.6);
        float headTailFade = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));

        // Wispy multi-strand fluid filaments streaming backward
        float strandA = fbm(vec2((vUv.x + warp * 0.6) * 5.5 + uSeed, vUv.y * 7.0 - flowT * 1.35));
        float strandB = fbm(vec2(vUv.x * 9.5 - uSeed * 0.7, vUv.y * 11.0 - flowT * 1.9));
        float filament = smoothstep(0.24, 0.86, strandA * 0.68 + strandB * 0.32);

        // Organic erosion dissolve over dash lifetime
        float dissolveGate = smoothstep(uProgress * 0.92, uProgress * 0.92 + 0.36, strandA * 0.75 + vUv.y * 0.32 + 0.12);

        float intensity = crossFade * headTailFade * (0.35 + 0.85 * filament) * dissolveGate;
        if (intensity < 0.01) discard;

        vec3 col = mix(uEdgeColor, uMidColor, smoothstep(0.15, 0.62, crossFade * filament + 0.15));
        col = mix(col, uCoreColor, smoothstep(0.52, 0.92, crossFade * (0.45 + 0.65 * strandB)));

        gl_FragColor = vec4(col, clamp(intensity, 0.0, 1.0) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Organic ground wake / mist swirl shader (replaces rigid flat RingGeometry & square smoke).
 */
function createGroundMistShaderMaterial(opts: {
  coreColor: number;
  outerColor: number;
  twist: number;
  ringRadius: number;
  ringWidth: number;
  seed: number;
  additive?: boolean;
  opacity?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: opts.opacity ?? 0.85 },
      uCoreColor: { value: new THREE.Color(opts.coreColor) },
      uOuterColor: { value: new THREE.Color(opts.outerColor) },
      uTwist: { value: opts.twist },
      uRingRadius: { value: opts.ringRadius },
      uRingWidth: { value: opts.ringWidth },
      uSeed: { value: opts.seed },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      uniform float uTwist;
      uniform float uRingRadius;
      uniform float uRingWidth;
      uniform float uSeed;
      varying vec2 vUv;

      ${GLSL_NOISE_LIB}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 0.98) discard;

        float ang = atan(p.y, p.x);
        vec2 swirlUv = vec2(
          cos(ang + r * uTwist - uTime * 2.4) * r,
          sin(ang + r * uTwist - uTime * 2.4) * r
        );
        float n1 = fbm(swirlUv * 3.8 + vec2(uSeed, -uTime * 1.4));
        float n2 = fbm(p * 6.2 - vec2(uTime * 1.8, uSeed * 2.1));

        // Irregular organic wake crest without crisp circular ring borders
        float warpedR = r + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.14;
        float distFromBand = abs(warpedR - uRingRadius);
        float waveMask = exp(-(distFromBand * distFromBand) / max(0.015, uRingWidth * uRingWidth));
        float mistBody = smoothstep(0.28, 0.85, n1 * 0.72 + n2 * 0.28);

        float outerCutoff = 1.0 - smoothstep(0.56, 0.96, r);
        float centerFill = exp(-r * r * 5.5) * 0.35 * n2;
        float lifeDissolve = 1.0 - smoothstep(0.25, 1.0, uProgress + (1.0 - n1) * 0.35);

        float alpha = (waveMask * (0.45 + 0.75 * mistBody) + centerFill) * outerCutoff * lifeDissolve;
        if (alpha < 0.01) discard;

        vec3 col = mix(uOuterColor, uCoreColor, clamp(waveMask * n2 + centerFill * 1.3, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Fluid shadow mirage shader for Assassin:
 * Auto-billboards vertically toward the camera in GLSL and sculpts a crouching/lunging ninja-cloak shadow
 * silhouette via SDF + animated FBM ink mist — completely free of geometric shapes.
 */
function createAssassinShadowMirageShaderMaterial(
  seed: number,
  isRimPass: boolean,
  layerOffset = 0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: isRimPass ? 0.86 : 0.92 },
      uSeed: { value: seed },
      uIsRim: { value: isRimPass ? 1.0 : 0.0 },
      uLayerOffset: { value: layerOffset },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uSeed;
      uniform float uLayerOffset;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 worldOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 toCam = vec3(cameraPosition.x - worldOrigin.x, 0.0, cameraPosition.z - worldOrigin.z);
        float toCamLen = length(toCam);
        vec3 fwd = toCamLen > 0.001 ? toCam / toCamLen : vec3(0.0, 0.0, 1.0);
        vec3 right = vec3(fwd.z, 0.0, -fwd.x);
        float sx = length(modelMatrix[0].xyz);
        float sy = length(modelMatrix[1].xyz);

        vec3 pos = position;
        // Billow top & rear edges gently like swirling shadow smoke in slipstream
        float topWeight = smoothstep(0.15, 0.95, uv.y);
        pos.x += sin(uv.y * 5.0 - uTime * 9.5 + uSeed) * (0.06 + uProgress * 0.14) * topWeight;

        vec3 worldPos =
          worldOrigin +
          right * (pos.x * sx) +
          vec3(0.0, pos.y * sy, 0.0) +
          fwd * uLayerOffset;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uSeed;
      uniform float uIsRim;
      varying vec2 vUv;

      ${GLSL_NOISE_LIB}

      float softEllipse(vec2 p, vec2 c, vec2 rad) {
        vec2 d = (p - c) / rad;
        return length(d);
      }

      void main() {
        // Normalize plane coordinates: x in [-1, 1], y in [0, 1] bottom-to-top
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);

        // Upward-sweeping & trailing ink turbulence
        float smokeA = fbm(vec2(p.x * 3.4 + uSeed, p.y * 4.5 - uTime * 3.8));
        float smokeB = fbm(vec2(p.x * 6.5 - uSeed * 1.3, p.y * 7.2 - uTime * 5.6));
        vec2 wp = p + vec2(smokeA - 0.5, smokeB - 0.5) * (0.18 + uProgress * 0.34);

        // Organic crouching forward-lunging assassin shadow silhouette (head/hood + lunging shoulders + billowing cloak tail)
        float hood = softEllipse(wp, vec2(0.05 * sin(uSeed), 0.72), vec2(0.17, 0.13));
        float torso = softEllipse(wp, vec2(-0.02, 0.52), vec2(0.28, 0.23));
        float cloakSweep = softEllipse(wp + vec2(-0.14 * (1.0 - wp.y), 0.0), vec2(-0.04, 0.33), vec2(0.42, 0.30));
        float dashLegL = softEllipse(wp, vec2(-0.18, 0.20), vec2(0.14, 0.18));
        float dashLegR = softEllipse(wp, vec2(0.16, 0.22), vec2(0.13, 0.16));

        float field = min(hood, min(torso, min(cloakSweep, min(dashLegL, dashLegR))));

        // Soft wispy tendrils rising from silhouette perimeter
        float wispCutoff = 1.05 - uProgress * 0.18 + (smokeA - 0.5) * 0.28;
        float bodyMask = 1.0 - smoothstep(0.55, wispCutoff, field);
        float smokeTendril = smoothstep(0.46, 0.88, smokeA * 0.6 + smokeB * 0.4) * (1.0 - smoothstep(0.75, 1.38, field));

        // Subtle curved crimson shadow-eye glint inside the hood
        float eyeDist = softEllipse(p, vec2(0.03, 0.73), vec2(0.075, 0.016));
        float eyeGlow = exp(-eyeDist * eyeDist * 5.2) * (1.0 - uProgress);

        // Smooth edge dissolve so quad borders never appear
        float quadEdgeX = 1.0 - smoothstep(0.58, 0.96, abs(p.x));
        float quadEdgeY = smoothstep(0.0, 0.12, p.y) * (1.0 - smoothstep(0.78, 0.99, p.y));
        float dissolve = 1.0 - smoothstep(0.18, 1.02, uProgress + (1.0 - smokeB) * 0.42);

        float silhouette = clamp(bodyMask + smokeTendril * 0.65, 0.0, 1.0) * quadEdgeX * quadEdgeY * dissolve;
        if (silhouette < 0.01 && eyeGlow < 0.01) discard;

        if (uIsRim > 0.5) {
          // Glowing crimson-scarlet aura rim hugging the shadow form + wispy crimson smoke
          float rimBand = smoothstep(0.45, 0.88, field) * (1.0 - smoothstep(0.88, 1.28, field));
          float auraAlpha = (rimBand * (0.45 + 0.75 * smokeB) + smokeTendril * 0.55) * quadEdgeX * quadEdgeY * dissolve;
          vec3 crimsonOuter = vec3(0.78, 0.06, 0.14);
          vec3 crimsonCore = vec3(1.0, 0.24, 0.30);
          vec3 hotEye = vec3(1.0, 0.58, 0.58);
          vec3 col = mix(crimsonOuter, crimsonCore, clamp(smokeB + rimBand * 0.5, 0.0, 1.0));
          col += hotEye * eyeGlow * 1.45;
          float totalA = clamp(auraAlpha + eyeGlow * 0.95, 0.0, 1.0) * uOpacity;
          gl_FragColor = vec4(col, totalA);
        } else {
          // Deep abyssal black-plum shadow ink body that blends smoothly into smoke
          vec3 inkBlack = vec3(0.018, 0.006, 0.028);
          vec3 bloodEdge = vec3(0.24, 0.02, 0.05);
          vec3 col = mix(inkBlack, bloodEdge, smoothstep(0.68, 1.1, field) * 0.65);
          gl_FragColor = vec4(col, silhouette * uOpacity);
        }
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: isRimPass ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
  });
}

/**
 * Ethereal organic dimensional rift shader for Mage (replaces geometric torus/rune rings & octahedron shards).
 * Uses multi-octave FBM nebula swirls + soft starry event-horizon void + completely dissolved irregular perimeter.
 */
function createMagePortalNebulaShaderMaterial(isArrival: boolean, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uDir: { value: isArrival ? 1.0 : -1.0 },
      uSeed: { value: seed },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float r = length(uv * 2.0 - 1.0);
        pos.z += sin(r * 6.0 - uTime * 7.0 + uSeed) * 0.06 * smoothstep(0.2, 0.9, r);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uDir;
      uniform float uSeed;
      varying vec2 vUv;

      ${GLSL_NOISE_LIB}

      void main() {
        // Gentle elliptical doorway proportions without hard perimeter
        vec2 p = (vUv * 2.0 - 1.0) * vec2(1.18, 0.88);
        float r = length(p);
        if (r > 0.98) discard;

        float angle = atan(p.y, p.x);

        // Multi-layered cosmic aurora swirl distorted with organic FBM noise
        vec2 swirlCoord = vec2(
          cos(angle + r * 3.8 * uDir - uTime * 2.8 * uDir) * r,
          sin(angle + r * 3.8 * uDir - uTime * 2.8 * uDir) * r
        );
        float nebA = fbm(swirlCoord * 3.6 + vec2(uSeed, uTime * 1.4));
        float nebB = fbm(p * 5.2 - vec2(uTime * 1.9 * uDir, uSeed * 1.9));

        float warpedR = r + (nebA - 0.5) * 0.28 + (nebB - 0.5) * 0.12;
        float voidCore = 1.0 - smoothstep(0.08, 0.44, warpedR);
        float auroraRing = exp(-pow((warpedR - 0.46) / 0.18, 2.0)) * (0.45 + 0.85 * nebA);
        float wispyTendrils = smoothstep(0.36, 0.88, nebA * 0.55 + nebB * 0.45) * (1.0 - smoothstep(0.34, 0.92, warpedR));

        // Subtle cosmic stardust shimmer inside the vortex
        float sparkleField = vnoise(swirlCoord * 14.0 + vec2(uTime * 3.2, -uTime * 2.1));
        float stars = pow(smoothstep(0.76, 0.99, sparkleField), 2.5) * (1.0 - smoothstep(0.42, 0.85, r));

        vec3 abyssVoid = vec3(0.028, 0.008, 0.09);
        vec3 deepAmethyst = vec3(0.34, 0.08, 0.68);
        vec3 orchidAurora = vec3(0.84, 0.36, 0.98);
        vec3 astralCyan = vec3(0.48, 0.86, 1.0);
        vec3 starWhite = vec3(0.98, 0.93, 1.0);

        vec3 col = mix(deepAmethyst, orchidAurora, clamp(nebA * 1.25, 0.0, 1.0));
        col = mix(col, astralCyan, smoothstep(0.62, 0.95, nebB) * 0.55);
        col = mix(col, abyssVoid, voidCore * 0.90);
        col += orchidAurora * auroraRing * 0.72 + starWhite * stars * 1.35;

        // Soft feathered edge dissolve long before quad boundary
        float quadEdge = 1.0 - smoothstep(0.54, 0.95, r);
        float portalAlpha = clamp(voidCore * 0.84 + auroraRing * 0.86 + wispyTendrils * 0.75 + stars * 0.6, 0.0, 1.0);
        gl_FragColor = vec4(col, portalAlpha * quadEdge * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
}

/**
 * GPU soft bokeh particle shader (zero square particles, zero GC in update loop).
 */
function createSoftParticleShaderMaterial(additive = true): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uScaleMult: { value: typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aVel;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;

      uniform float uTime;
      uniform float uProgress;
      uniform float uScaleMult;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        // Decelerating kinetic drift + gentle upward curl & flutter
        float dragT = 1.0 - pow(1.0 - clamp(uProgress, 0.0, 1.0), 2.1);
        vec3 p = position + aVel * dragT;
        p.x += sin(uTime * 6.5 + aPhase) * 0.14 * uProgress;
        p.y += cos(uTime * 5.2 + aPhase * 1.3) * 0.09 * uProgress + 0.22 * uProgress;
        p.z += cos(uTime * 6.0 + aPhase * 0.8) * 0.14 * uProgress;

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        float pulse = 0.72 + 0.28 * sin(uTime * 11.0 + aPhase);
        float lifeScale = smoothstep(0.0, 0.12, uProgress) * (1.0 - smoothstep(0.55, 1.0, uProgress));
        vAlpha = lifeScale * pulse;

        gl_PointSize = clamp((aSize * 210.0 * uScaleMult * (0.45 + 0.55 * lifeScale)) / max(0.8, -mvPosition.z), 2.0, 72.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(c, c);
        if (r2 > 1.0) discard;
        // Soft luminous core + silky halo bokeh (zero hard circle/square edges)
        float core = exp(-r2 * 6.5);
        float halo = exp(-r2 * 2.4) * 0.52;
        float glow = clamp(core + halo, 0.0, 1.0);
        vec3 col = mix(vColor, vec3(1.0), core * 0.42);
        gl_FragColor = vec4(col, glow * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
  });
}

function setMeshOrder(obj: THREE.Object3D, order: number): void {
  obj.renderOrder = order;
  obj.traverse((child) => {
    child.renderOrder = order;
  });
}

/**
 * Shared, lightweight GPU-friendly slide/dash VFX system for all 4 classes:
 * All classes render purely organic shader-sculpted light, curved silk/plasma ribbons,
 * turbulent shadow mist, and bokeh particles — zero sharp geometric shapes.
 */
export class ClassSlideVfxSystem {
  private readonly group = new THREE.Group();
  private readonly effects: ActiveSlideEffect[] = [];

  // Shared curved ribbon & soft quad geometries (reused across all spawns — zero runtime churn)
  private readonly groundQuadGeo = new THREE.PlaneGeometry(3.2, 3.2);
  private readonly uprightQuadGeo = new THREE.PlaneGeometry(2.6, 2.8);
  private readonly shadowMirageQuadGeo = new THREE.PlaneGeometry(1.9, 2.15);
  private readonly knightRibbonGeo = createCurvedRibbonGeometry(2.9, 0.68, 0.24, 0.22, 1.35, 22);
  private readonly elfGaleRibbonGeo = createCurvedRibbonGeometry(3.1, 0.56, 0.34, 0.34, 2.25, 24);
  private readonly assassinSlashRibbonGeo = createCurvedRibbonGeometry(2.65, 0.54, 0.28, 0.26, 1.85, 22);

  constructor(scene: THREE.Scene) {
    this.group.name = 'class_slide_vfx';
    this.group.renderOrder = 22;
    this.groundQuadGeo.rotateX(-Math.PI / 2);
    scene.add(this.group);
  }

  public spawnBurst(
    classId: CharacterClass,
    origin: THREE.Vector3,
    yaw: number,
    destination?: THREE.Vector3,
  ): void {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    if (classId === 'mage') {
      this.spawnMageNebulaPortal(origin.x, origin.y, origin.z, yaw, 0.52, false);
      this.spawnGroundMist(origin.x, origin.y + 0.06, origin.z, 0xf0abfc, 0x7e22ce, 0.44, 0.58, 1.35, 3.8, 0.32, 0.22, true, 0.78);
      this.spawnParticleSwirl(origin.x, origin.y + 0.95, origin.z, yaw, {
        count: 26,
        colors: [0xf5d0fe, 0xc084fc, 0x67e8f9],
        duration: 0.52,
        spreadRadius: 0.75,
        speedMin: 0.6,
        speedMax: 1.5,
        inward: true,
        sizeRange: [0.16, 0.34],
      });

      if (destination) {
        this.spawnMageNebulaPortal(destination.x, destination.y, destination.z, yaw, 0.60, true);
        this.spawnGroundMist(destination.x, destination.y + 0.06, destination.z, 0xa5f3fc, 0x9333ea, 0.50, 0.42, 1.48, -4.4, 0.28, 0.24, true, 0.85);
        this.spawnMageAuroraLink(origin, destination, 0.34);
        this.spawnParticleSwirl(destination.x, destination.y + 0.98, destination.z, yaw, {
          count: 30,
          colors: [0xfdf4ff, 0xe879f9, 0x67e8f9],
          duration: 0.58,
          spreadRadius: 0.42,
          speedMin: 0.9,
          speedMax: 2.2,
          inward: false,
          sizeRange: [0.18, 0.38],
        });
      }
      return;
    }

    if (classId === 'assassin') {
      // Fluid obsidian shadow mirage + glowing crimson mist wake & curved crimson-shadow ribbons
      this.spawnAssassinShadowMirage(origin.x, origin.y, origin.z, yaw, 0.64, 1.06);
      this.spawnGroundMist(origin.x, origin.y + 0.07, origin.z, 0x050208, 0x1c0614, 0.56, 0.58, 1.32, 4.6, 0.26, 0.26, false, 0.88);
      this.spawnGroundMist(origin.x, origin.y + 0.09, origin.z, 0xff2a44, 0x7f1d1d, 0.48, 0.52, 1.24, -5.2, 0.32, 0.20, true, 0.84);
      this.spawnFlowingRibbon(
        origin.x - fwdX * 0.25 + rightX * 0.22,
        origin.y + 0.78,
        origin.z - fwdZ * 0.25 + rightZ * 0.22,
        yaw,
        0.24,
        this.assassinSlashRibbonGeo,
        { coreColor: 0xff8a95, midColor: 0xef4444, edgeColor: 0x2a050b, flowSpeed: 3.4, turbulence: 0.44, duration: 0.42, startScale: 0.9, endScale: 1.38, opacity: 0.88 },
      );
      this.spawnFlowingRibbon(
        origin.x - fwdX * 0.28 - rightX * 0.22,
        origin.y + 0.64,
        origin.z - fwdZ * 0.28 - rightZ * 0.22,
        yaw,
        -0.28,
        this.assassinSlashRibbonGeo,
        { coreColor: 0x14040a, midColor: 0x450a18, edgeColor: 0x050206, flowSpeed: 3.1, turbulence: 0.52, duration: 0.46, startScale: 0.95, endScale: 1.45, additive: false, opacity: 0.88 },
      );
      this.spawnParticleSwirl(origin.x, origin.y + 0.55, origin.z, yaw, {
        count: 28,
        colors: [0xff4d64, 0xdc2626, 0x4c0519],
        duration: 0.54,
        spreadRadius: 0.65,
        speedMin: 0.8,
        speedMax: 2.3,
        inward: false,
        sizeRange: [0.16, 0.34],
      });
      return;
    }

    if (classId === 'knight') {
      // Radiant golden solar wake + dual undulating kinetic flame-light ribbons + warm ember swirl
      this.spawnGroundMist(origin.x, origin.y + 0.07, origin.z, 0xfef3c7, 0xf59e0b, 0.48, 0.52, 1.38, 3.2, 0.30, 0.22, true, 0.82);
      this.spawnGroundMist(origin.x, origin.y + 0.05, origin.z, 0x78350f, 0x451a03, 0.52, 0.64, 1.46, -2.0, 0.25, 0.28, false, 0.50);
      this.spawnFlowingRibbon(
        origin.x - fwdX * 0.32 + rightX * 0.28,
        origin.y + 0.58,
        origin.z - fwdZ * 0.32 + rightZ * 0.28,
        yaw,
        0.18,
        this.knightRibbonGeo,
        { coreColor: 0xfffbeb, midColor: 0xfde047, edgeColor: 0xea580c, flowSpeed: 3.6, turbulence: 0.36, duration: 0.44, startScale: 0.88, endScale: 1.42, opacity: 0.90 },
      );
      this.spawnFlowingRibbon(
        origin.x - fwdX * 0.42 - rightX * 0.28,
        origin.y + 0.92,
        origin.z - fwdZ * 0.42 - rightZ * 0.28,
        yaw,
        -0.24,
        this.knightRibbonGeo,
        { coreColor: 0xffffff, midColor: 0xfacc15, edgeColor: 0xd97706, flowSpeed: 4.1, turbulence: 0.42, duration: 0.40, startScale: 0.82, endScale: 1.34, opacity: 0.82 },
      );
      this.spawnParticleSwirl(origin.x, origin.y + 0.48, origin.z, yaw, {
        count: 30,
        colors: [0xfffbeb, 0xfde047, 0xf97316],
        duration: 0.52,
        spreadRadius: 0.58,
        speedMin: 1.1,
        speedMax: 2.6,
        inward: false,
        sizeRange: [0.15, 0.32],
      });
      return;
    }

    // Elf (bow): emerald-jade wind slipstream with helical gale ribbons & glowing spirit motes
    this.spawnGroundMist(origin.x, origin.y + 0.07, origin.z, 0xdcfce7, 0x10b981, 0.46, 0.50, 1.34, 5.4, 0.30, 0.22, true, 0.80);
    this.spawnFlowingRibbon(
      origin.x - fwdX * 0.3 + rightX * 0.25,
      origin.y + 0.62,
      origin.z - fwdZ * 0.3 + rightZ * 0.25,
      yaw,
      0.34,
      this.elfGaleRibbonGeo,
      { coreColor: 0xecfdf5, midColor: 0x4ade80, edgeColor: 0x0d9488, flowSpeed: 3.9, turbulence: 0.48, duration: 0.44, startScale: 0.88, endScale: 1.42, opacity: 0.88 },
    );
    this.spawnFlowingRibbon(
      origin.x - fwdX * 0.4 - rightX * 0.26,
      origin.y + 1.02,
      origin.z - fwdZ * 0.4 - rightZ * 0.26,
      yaw,
      -0.36,
      this.elfGaleRibbonGeo,
      { coreColor: 0xffffff, midColor: 0x86efac, edgeColor: 0x059669, flowSpeed: 4.3, turbulence: 0.52, duration: 0.40, startScale: 0.80, endScale: 1.32, opacity: 0.80 },
    );
    this.spawnParticleSwirl(origin.x, origin.y + 0.65, origin.z, yaw, {
      count: 28,
      colors: [0xecfdf5, 0x4ade80, 0x2dd4bf],
      duration: 0.54,
      spreadRadius: 0.62,
      speedMin: 0.9,
      speedMax: 2.4,
      inward: false,
      sizeRange: [0.15, 0.30],
    });
  }

  public spawnTrailStep(classId: CharacterClass, pos: THREE.Vector3, yaw: number): void {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const backX = pos.x - fwdX * 0.26;
    const backZ = pos.z - fwdZ * 0.26;
    const sideSign = Math.random() > 0.5 ? 1 : -1;

    if (classId === 'assassin') {
      // Smooth continuous dark-ink mirage silhouettes + billowing shadow-crimson wisps
      this.spawnAssassinShadowMirage(backX, pos.y, backZ, yaw, 0.54, 0.96);
      this.spawnGroundMist(backX, pos.y + 0.08, backZ, 0x060208, 0x2b0612, 0.44, 0.42, 1.05, 4.2 * sideSign, 0.24, 0.26, false, 0.78);
      this.spawnGroundMist(backX, pos.y + 0.11, backZ, 0xff2a44, 0x7f1d1d, 0.34, 0.36, 0.92, -4.8 * sideSign, 0.28, 0.22, true, 0.72);
      this.spawnFlowingRibbon(
        backX + rightX * 0.18 * sideSign,
        pos.y + 0.62,
        backZ + rightZ * 0.18 * sideSign,
        yaw,
        0.25 * sideSign,
        this.assassinSlashRibbonGeo,
        { coreColor: 0xff8a95, midColor: 0xef4444, edgeColor: 0x1e0308, flowSpeed: 3.4, turbulence: 0.48, duration: 0.30, startScale: 0.72, endScale: 1.15, opacity: 0.78 },
      );
      return;
    }

    if (classId === 'knight') {
      this.spawnFlowingRibbon(
        backX + rightX * 0.2 * sideSign,
        pos.y + 0.56,
        backZ + rightZ * 0.2 * sideSign,
        yaw,
        0.22 * sideSign,
        this.knightRibbonGeo,
        { coreColor: 0xfffbeb, midColor: 0xfde047, edgeColor: 0xd97706, flowSpeed: 3.8, turbulence: 0.38, duration: 0.30, startScale: 0.72, endScale: 1.16, opacity: 0.78 },
      );
      this.spawnGroundMist(backX, pos.y + 0.06, backZ, 0xfef08a, 0xd97706, 0.30, 0.36, 0.92, 3.0 * sideSign, 0.28, 0.24, true, 0.68);
      return;
    }

    if (classId === 'mage') {
      return;
    }

    // Elf wind slipstream trail
    this.spawnFlowingRibbon(
      backX + rightX * 0.2 * sideSign,
      pos.y + 0.64,
      backZ + rightZ * 0.2 * sideSign,
      yaw,
      0.34 * sideSign,
      this.elfGaleRibbonGeo,
      { coreColor: 0xecfdf5, midColor: 0x4ade80, edgeColor: 0x0d9488, flowSpeed: 4.1, turbulence: 0.50, duration: 0.30, startScale: 0.72, endScale: 1.14, opacity: 0.76 },
    );
    this.spawnGroundMist(backX, pos.y + 0.06, backZ, 0xbbf7d0, 0x10b981, 0.28, 0.34, 0.88, 5.2 * sideSign, 0.26, 0.24, true, 0.66);
  }

  private spawnFlowingRibbon(
    x: number,
    y: number,
    z: number,
    yaw: number,
    rollZ: number,
    geo: THREE.BufferGeometry,
    opts: {
      coreColor: number;
      midColor: number;
      edgeColor: number;
      flowSpeed: number;
      turbulence: number;
      duration: number;
      startScale: number;
      endScale: number;
      additive?: boolean;
      opacity?: number;
    },
  ): void {
    const mat = createFlowingRibbonShaderMaterial({
      coreColor: opts.coreColor,
      midColor: opts.midColor,
      edgeColor: opts.edgeColor,
      flowSpeed: opts.flowSpeed,
      turbulence: opts.turbulence,
      seed: Math.random() * 40,
      additive: opts.additive,
      opacity: opts.opacity,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set((Math.random() - 0.5) * 0.14, yaw + (Math.random() - 0.5) * 0.22, rollZ);
    mesh.scale.setScalar(opts.startScale);
    setMeshOrder(mesh, opts.additive === false ? 21 : 22);
    this.group.add(mesh);

    const baseOp = opts.opacity ?? 0.88;
    this.effects.push({
      kind: 'ribbon',
      mesh,
      mats: [mat],
      ownedGeos: [],
      baseOpacities: [baseOp],
      age: 0,
      duration: opts.duration,
      velX: -Math.sin(yaw) * 1.15,
      velY: 0.16,
      velZ: -Math.cos(yaw) * 1.15,
      rotSpeed: 0,
      startScale: opts.startScale,
      endScale: opts.endScale,
      baseOpacity: baseOp,
    });
  }

  private spawnGroundMist(
    x: number,
    y: number,
    z: number,
    coreColor: number,
    outerColor: number,
    duration: number,
    startScale: number,
    endScale: number,
    twist: number,
    ringRadius: number,
    ringWidth: number,
    additive: boolean,
    opacity: number,
  ): void {
    const mat = createGroundMistShaderMaterial({
      coreColor,
      outerColor,
      twist,
      ringRadius,
      ringWidth,
      seed: Math.random() * 50,
      additive,
      opacity,
    });
    const mesh = new THREE.Mesh(this.groundQuadGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(startScale);
    setMeshOrder(mesh, additive ? 22 : 21);
    this.group.add(mesh);

    this.effects.push({
      kind: 'groundMist',
      mesh,
      mats: [mat],
      ownedGeos: [],
      baseOpacities: [opacity],
      age: 0,
      duration,
      velX: 0,
      velY: 0.14,
      velZ: 0,
      rotSpeed: twist * 0.25,
      startScale,
      endScale,
      baseOpacity: opacity,
    });
  }

  private spawnAssassinShadowMirage(
    x: number,
    y: number,
    z: number,
    yaw: number,
    duration: number,
    scale = 1.0,
  ): void {
    const holder = new THREE.Group();
    holder.position.set(x, y + 1.02 * scale, z);

    const seed = Math.random() * 45;
    // Deep ink shadow silhouette pass (billboards automatically in GLSL toward cameraPosition)
    const inkMat = createAssassinShadowMirageShaderMaterial(seed, false, 0.0);
    const inkMesh = new THREE.Mesh(this.shadowMirageQuadGeo, inkMat);
    holder.add(inkMesh);

    // Crimson aura wisps + glowing eye glint pass layered gracefully slightly toward viewer
    const rimMat = createAssassinShadowMirageShaderMaterial(seed + 0.35, true, 0.035);
    const rimMesh = new THREE.Mesh(this.shadowMirageQuadGeo, rimMat);
    rimMesh.scale.set(1.07, 1.05, 1);
    holder.add(rimMesh);

    holder.scale.setScalar(scale);
    setMeshOrder(holder, 23);
    this.group.add(holder);

    this.effects.push({
      kind: 'shadowMirage',
      mesh: holder,
      mats: [inkMat, rimMat],
      ownedGeos: [],
      baseOpacities: [0.92, 0.86],
      age: 0,
      duration,
      velX: -Math.sin(yaw) * 0.95,
      velY: 0.12,
      velZ: -Math.cos(yaw) * 0.95,
      rotSpeed: 0,
      startScale: scale,
      endScale: scale * 1.18,
      baseOpacity: 0.92,
    });
  }

  private spawnMageNebulaPortal(
    x: number,
    y: number,
    z: number,
    yaw: number,
    duration: number,
    isArrival: boolean,
  ): void {
    const holder = new THREE.Group();
    holder.position.set(x, y + 1.08, z);
    holder.rotation.y = yaw;

    // Cross-angled billowing nebula planes give seamless volumetric doorway depth from any orbit angle
    const mainMat = createMagePortalNebulaShaderMaterial(isArrival, Math.random() * 20);
    const mainMesh = new THREE.Mesh(this.uprightQuadGeo, mainMat);
    holder.add(mainMesh);

    const depthMatA = createMagePortalNebulaShaderMaterial(isArrival, Math.random() * 20 + 9.5);
    const depthMeshA = new THREE.Mesh(this.uprightQuadGeo, depthMatA);
    depthMeshA.rotation.y = 0.62;
    depthMeshA.scale.setScalar(0.92);
    holder.add(depthMeshA);

    const depthMatB = createMagePortalNebulaShaderMaterial(isArrival, Math.random() * 20 + 18.2);
    const depthMeshB = new THREE.Mesh(this.uprightQuadGeo, depthMatB);
    depthMeshB.rotation.y = -0.62;
    depthMeshB.scale.setScalar(0.88);
    holder.add(depthMeshB);

    const startScale = isArrival ? 0.28 : 0.96;
    holder.scale.setScalar(startScale);
    setMeshOrder(holder, 23);
    this.group.add(holder);

    this.effects.push({
      kind: 'magePortal',
      mesh: holder,
      mats: [mainMat, depthMatA, depthMatB],
      ownedGeos: [],
      baseOpacities: [0.96, 0.56, 0.52],
      age: 0,
      duration,
      velX: 0,
      velY: 0,
      velZ: 0,
      rotSpeed: isArrival ? 0.65 : -0.75,
      startScale,
      endScale: isArrival ? 1.08 : 0.10,
      baseOpacity: 0.98,
      isArrival,
    });
  }

  private spawnMageAuroraLink(origin: THREE.Vector3, destination: THREE.Vector3, duration: number): void {
    const dx = destination.x - origin.x;
    const dy = destination.y - origin.y;
    const dz = destination.z - origin.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.35) return;

    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.atan2(dy, len);

    const linkGeo = createArcLinkRibbonGeometry(len, 0.64, 28);
    const auroraMat = createFlowingRibbonShaderMaterial({
      coreColor: 0xfdf4ff,
      midColor: 0xe879f9,
      edgeColor: 0x4f46e5,
      flowSpeed: 5.2,
      turbulence: 0.46,
      seed: Math.random() * 30,
      opacity: 0.88,
    });

    const mesh = new THREE.Mesh(linkGeo, auroraMat);
    mesh.position.set(
      (origin.x + destination.x) * 0.5,
      (origin.y + destination.y) * 0.5 + 1.04,
      (origin.z + destination.z) * 0.5,
    );
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(pitch, yaw, 0);
    setMeshOrder(mesh, 22);
    this.group.add(mesh);

    this.effects.push({
      kind: 'ribbon',
      mesh,
      mats: [auroraMat],
      ownedGeos: [linkGeo],
      baseOpacities: [0.88],
      age: 0,
      duration,
      velX: 0,
      velY: 0,
      velZ: 0,
      rotSpeed: 0,
      startScale: 1,
      endScale: 0.85,
      baseOpacity: 0.88,
    });
  }

  private spawnParticleSwirl(
    x: number,
    y: number,
    z: number,
    yaw: number,
    opts: {
      count: number;
      colors: number[];
      duration: number;
      spreadRadius: number;
      speedMin: number;
      speedMax: number;
      inward: boolean;
      sizeRange: [number, number];
    },
  ): void {
    const { count, colors, duration, spreadRadius, speedMin, speedMax, inward, sizeRange } = opts;
    const posArr = new Float32Array(count * 3);
    const velArr = new Float32Array(count * 3);
    const colArr = new Float32Array(count * 3);
    const sizeArr = new Float32Array(count);
    const phaseArr = new Float32Array(count);
    const tmpCol = new THREE.Color();

    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = (0.25 + Math.random() * 0.75) * spreadRadius;
      const px = Math.cos(a) * rad;
      const py = (Math.random() - 0.35) * 0.95;
      const pz = Math.sin(a) * rad;
      posArr[i * 3] = px;
      posArr[i * 3 + 1] = py;
      posArr[i * 3 + 2] = pz;

      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const dirSign = inward ? -1 : 1;
      const invR = 1 / Math.max(0.15, Math.hypot(px, pz));
      velArr[i * 3] = px * invR * spd * dirSign - fwdX * (inward ? 0.2 : 1.35);
      velArr[i * 3 + 1] = (Math.random() * 0.75 + 0.15) * (inward ? 0.3 : 1.0);
      velArr[i * 3 + 2] = pz * invR * spd * dirSign - fwdZ * (inward ? 0.2 : 1.35);

      tmpCol.setHex(colors[i % colors.length]);
      colArr[i * 3] = tmpCol.r;
      colArr[i * 3 + 1] = tmpCol.g;
      colArr[i * 3 + 2] = tmpCol.b;

      sizeArr[i] = sizeRange[0] + Math.random() * (sizeRange[1] - sizeRange[0]);
      phaseArr[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(velArr, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phaseArr, 1));

    const mat = createSoftParticleShaderMaterial(true);
    const pts = new THREE.Points(geo, mat);
    pts.position.set(x, y, z);
    pts.frustumCulled = false;
    setMeshOrder(pts, 24);
    this.group.add(pts);

    this.effects.push({
      kind: 'particles',
      mesh: pts,
      mats: [mat],
      ownedGeos: [geo],
      baseOpacities: [0.95],
      age: 0,
      duration,
      velX: 0,
      velY: 0,
      velZ: 0,
      rotSpeed: 0,
      startScale: 1,
      endScale: 1,
      baseOpacity: 0.95,
    });
  }

  public update(dt: number, cameraPos?: THREE.Vector3): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      const easeOut = 1 - (1 - t) * (1 - t);

      fx.mesh.position.x += fx.velX * dt;
      fx.mesh.position.y += fx.velY * dt;
      fx.mesh.position.z += fx.velZ * dt;

      if (fx.cameraFace && cameraPos) {
        fx.mesh.lookAt(cameraPos.x, fx.mesh.position.y, cameraPos.z);
      }

      const s = fx.startScale + (fx.endScale - fx.startScale) * easeOut;
      let customFade = 1 - t * t;

      if (fx.kind === 'ribbon') {
        fx.mesh.scale.set(s * 0.95, s * 0.95, s * 1.08);
      } else if (fx.kind === 'groundMist') {
        fx.mesh.scale.setScalar(s);
        fx.mesh.rotation.y += fx.rotSpeed * dt;
      } else if (fx.kind === 'shadowMirage') {
        fx.mesh.scale.set(fx.startScale * (1 + t * 0.14), s, fx.startScale);
      } else if (fx.kind === 'magePortal') {
        if (fx.isArrival) {
          const bloom = t < 0.24 ? 0.28 + (t / 0.24) * 0.80 : 1.08 - (t - 0.24) * 0.36;
          fx.mesh.scale.setScalar(Math.max(0.08, bloom));
          customFade = t < 0.12 ? t / 0.12 : 1 - Math.pow((t - 0.12) / 0.88, 1.75);
        } else {
          const pinch = t < 0.20 ? 0.78 + (t / 0.20) * 0.26 : Math.max(0.06, 1.04 * (1 - (t - 0.20) / 0.80));
          fx.mesh.scale.setScalar(pinch);
          customFade = t < 0.10 ? 0.72 + 0.28 * (t / 0.10) : 1 - Math.pow((t - 0.10) / 0.90, 1.55);
        }
        fx.mesh.rotation.y += fx.rotSpeed * dt * 0.25;
      } else if (fx.kind === 'particles') {
        customFade = 1;
      }

      for (let m = 0; m < fx.mats.length; m++) {
        const mat = fx.mats[m];
        const base = fx.baseOpacities ? fx.baseOpacities[m] ?? fx.baseOpacity : fx.baseOpacity;
        if (mat.uniforms.uTime) mat.uniforms.uTime.value = fx.age;
        if (mat.uniforms.uProgress) mat.uniforms.uProgress.value = t;
        if (mat.uniforms.uOpacity) mat.uniforms.uOpacity.value = Math.max(0, customFade * base);
      }

      if (t >= 1) {
        this.group.remove(fx.mesh);
        for (let m = 0; m < fx.mats.length; m++) fx.mats[m].dispose();
        for (let g = 0; g < fx.ownedGeos.length; g++) fx.ownedGeos[g].dispose();
        this.effects.splice(i, 1);
      }
    }
  }

  public dispose(): void {
    for (const fx of this.effects) {
      this.group.remove(fx.mesh);
      for (const m of fx.mats) m.dispose();
      for (const g of fx.ownedGeos) g.dispose();
    }
    this.effects.length = 0;
    this.groundQuadGeo.dispose();
    this.uprightQuadGeo.dispose();
    this.shadowMirageQuadGeo.dispose();
    this.knightRibbonGeo.dispose();
    this.elfGaleRibbonGeo.dispose();
    this.assassinSlashRibbonGeo.dispose();
    this.group.parent?.remove(this.group);
  }
}
