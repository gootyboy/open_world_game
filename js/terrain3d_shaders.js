/**
 * terrain3d_shaders.js
 * Heightfield smoothing, physical water openness (wind-fetch distance transform),
 * and Three.js GLSL shader materials (sky dome + per-pixel biome/wave/lava/fog terrain shader).
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  /**
   * Applies gentle 3x3 Gaussian-weighted smoothing passes over a 3D height array
   * (respecting the active filter mask so edges don't bleed toward zero).
   */
  function smoothHeightField(heights, active, rows, cols, passes = 1) {
    let curr = Float32Array.from(heights);
    if (passes <= 0) return curr;

    let next = new Float32Array(rows * cols);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          if (!active[idx]) {
            next[idx] = 0;
            continue;
          }
          let sum = curr[idx] * 4;
          let weight = 4;

          for (let dy = -1; dy <= 1; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= rows) continue;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = x + dx;
              if (nx < 0 || nx >= cols) continue;
              const nIdx = ny * cols + nx;
              if (!active[nIdx]) continue;
              const w = dx === 0 || dy === 0 ? 2 : 1;
              sum += curr[nIdx] * w;
              weight += w;
            }
          }
          next[idx] = sum / weight;
        }
      }
      const tmp = curr;
      curr = next;
      next = tmp;
    }
    return curr;
  }

  /**
   * Computes real-life water "openness" (wind fetch / distance to nearest surrounding land)
   * using a fast 2-pass Chamfer Euclidean distance transform in O(rows * cols).
   * - Small ponds, narrow channels & tightly surrounded coves -> openness ~0.0 (calm glassy water)
   * - Medium lakes & bays -> openness ~0.3..0.6 (moderate waves)
   * - Vast open oceans far from land -> openness ~1.0 (dramatically high rolling waves & whitecaps)
   */
  function computeWaterOpenness(isWater, rows, cols, isInfinite = false) {
    const n = rows * cols;
    const dist = new Float32Array(n);
    const INF = 1e5;

    for (let i = 0; i < n; i++) {
      dist[i] = isWater[i] ? INF : 0.0;
    }

    if (!isInfinite) {
      for (let x = 0; x < cols; x++) {
        dist[x] = Math.min(dist[x], 1.0);
        dist[(rows - 1) * cols + x] = Math.min(dist[(rows - 1) * cols + x], 1.0);
      }
      for (let y = 0; y < rows; y++) {
        dist[y * cols] = Math.min(dist[y * cols], 1.0);
        dist[y * cols + (cols - 1)] = Math.min(dist[y * cols + (cols - 1)], 1.0);
      }
    }

    const DIAG = 1.41421356;

    // Pass 1: top-left -> bottom-right
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        let d = dist[i];
        if (d === 0) continue;
        if (x > 0 && dist[i - 1] + 1 < d) d = dist[i - 1] + 1;
        if (y > 0 && dist[i - cols] + 1 < d) d = dist[i - cols] + 1;
        if (x > 0 && y > 0 && dist[i - cols - 1] + DIAG < d) d = dist[i - cols - 1] + DIAG;
        if (x + 1 < cols && y > 0 && dist[i - cols + 1] + DIAG < d) d = dist[i - cols + 1] + DIAG;
        dist[i] = d;
      }
    }

    // Pass 2: bottom-right -> top-left
    for (let y = rows - 1; y >= 0; y--) {
      for (let x = cols - 1; x >= 0; x--) {
        const i = y * cols + x;
        let d = dist[i];
        if (d === 0) continue;
        if (x + 1 < cols && dist[i + 1] + 1 < d) d = dist[i + 1] + 1;
        if (y + 1 < rows && dist[i + cols] + 1 < d) d = dist[i + cols] + 1;
        if (x + 1 < cols && y + 1 < rows && dist[i + cols + 1] + DIAG < d) d = dist[i + cols + 1] + DIAG;
        if (x > 0 && y + 1 < rows && dist[i + cols - 1] + DIAG < d) d = dist[i + cols - 1] + DIAG;
        dist[i] = d;
      }
    }

    const maxOpenDist = Math.max(8, Math.min(28, Math.min(rows, cols) * 0.22));
    const openness = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (!isWater[i]) {
        openness[i] = 0;
        continue;
      }
      const d = Math.min(dist[i], maxOpenDist);
      const t = Math.max(0, Math.min(1, (d - 1.5) / Math.max(1, maxOpenDist - 1.5)));
      openness[i] = t * t * (3 - 2 * t);
    }

    return openness;
  }

  /**
   * Gradient atmospheric Sky Dome shader material with warm sun halo.
   */
  function createSkyDomeMaterial() {
    const THREE = global.THREE;
    return new THREE.ShaderMaterial({
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x14284d) },
        uHorizonColor: { value: new THREE.Color(0x6e98c9) },
        uSunDir: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() },
        uSunColor: { value: new THREE.Color(0xfff4d6) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vDir;
        void main() {
          float elev = clamp(vDir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uZenithColor, pow(elev, 0.52));
          float sunDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          sky += uSunColor * pow(sunDot, 12.0) * 0.28;
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });
  }

  /**
   * Per-pixel biome LUT ShaderMaterial with dynamic Sun, wind-fetch water waves & whitecaps,
   * shoreline foam, pulsing molten lava, Mix World texture sampling, and atmospheric horizon fog.
   */
  function createTerrainSmoothMaterial() {
    const THREE = global.THREE;
    return new THREE.ShaderMaterial({
      uniforms: {
        uBiomeLut: { value: null },
        uWorldColorTex: { value: null },
        uMixMode: { value: 0.0 },
        uColorScale: { value: 1.0 },
        uLightDir1: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() },
        uLightDir2: { value: new THREE.Vector3(-0.6, 0.4, -0.7).normalize() },
        uSunColor: { value: new THREE.Color(0xfff4d6) },
        uSkyColor: { value: new THREE.Color(0x9ec5fe) },
        uGroundColor: { value: new THREE.Color(0x283044) },
        uFogColor: { value: new THREE.Color(0x6e98c9) },
        uFogNear: { value: 120.0 },
        uFogFar: { value: 160.0 },
        uFogEnabled: { value: 1.0 },
        uFocusPos: { value: new THREE.Vector3(0, 0, 0) },
        uTime: { value: 0.0 },
        uFluidMode: { value: 0.0 },
        uFluidThreshold: { value: 0.3 },
        uFxEnabled: { value: 1.0 },
        uWhirlpool0: { value: new THREE.Vector4(0, 0, 1, 0) }, // (x, z, radius, active)
        uWhirlpool1: { value: new THREE.Vector4(0, 0, 1, 0) },
        uNukeZone: { value: new THREE.Vector4(0, 0, 1, 0) }, // (wx, wz, worldRadius, active)
      },
      vertexShader: `
        attribute float aHeight;
        attribute float aSkirt;
        attribute vec2 aUv;
        attribute vec3 aFluid; // (fluidMode, fluidThreshold, waterOpenness)
        uniform float uTime;
        uniform float uFluidMode;
        uniform float uFluidThreshold;
        uniform float uMixMode;
        uniform float uFxEnabled;
        uniform vec4 uWhirlpool0;
        uniform vec4 uWhirlpool1;
        uniform vec4 uNukeZone;

        varying float vHeight;
        varying float vSkirt;
        varying vec2 vUv;
        varying vec3 vFluid;
        varying float vWaveCrest;
        varying float vStormZone;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;

        void applyWhirlpoolVertex(inout vec4 wpPos, vec4 wp, float depth) {
          if (wp.w < 0.5) return;
          vec2 diff = wpPos.xz - wp.xy;
          float dist = length(diff);
          float r = dist / max(0.5, wp.z);
          if (r < 2.6) {
            float influence = smoothstep(2.6, 0.0, r) * smoothstep(0.08, 0.35, depth);
            // Smooth deep hyperbolic 3D ocean funnel depression
            float funnel = -wp.z * 0.62 * exp(-r * r * 1.85) * influence;
            // Gentle inward-spiraling wave ridges (damped at center r=0 to avoid atan singularity)
            float ang = atan(diff.y, diff.x);
            float centerFade = smoothstep(0.08, 0.45, r);
            float spiralWave = sin(ang * 3.0 + 3.2 * log(r + 0.35) - uTime * 2.4) * 0.10 * exp(-r * 0.9) * influence * centerFade;
            wpPos.y += funnel + spiralWave;
          }
        }

        void main() {
          vHeight = aHeight;
          vSkirt = aSkirt;
          vUv = aUv;
          vFluid = aFluid;
          vWaveCrest = 0.0;
          vStormZone = 0.0;
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);

          float fMode = uMixMode > 0.5 ? aFluid.x : uFluidMode;
          float fThr = uMixMode > 0.5 ? aFluid.y : uFluidThreshold;
          float openness = aFluid.z;

          if (uFxEnabled > 0.5 && aSkirt < 0.05) {
            if (fMode > 0.5 && fMode < 1.5 && aHeight < fThr) {
              float depth = clamp((fThr - aHeight) / max(0.05, fThr), 0.0, 1.0);
              float swellVar = 0.72 + 0.28 * sin(worldPosition.x * 0.032 + worldPosition.z * 0.024);
              float seaEnergy = clamp(openness * swellVar, 0.0, 1.0);
              float wavePower = mix(0.05, 4.8, seaEnergy * smoothstep(0.04, 0.35, depth));
              vStormZone = seaEnergy;

              float s1 = 0.5 + 0.5 * sin(worldPosition.x * 0.20 + uTime * 1.50 - worldPosition.z * 0.15);
              float s2 = 0.5 + 0.5 * sin(worldPosition.z * 0.28 - uTime * 1.28 + worldPosition.x * 0.18);
              float bigSwell = pow(s1, 1.65) * 2.0 - 0.85;
              float crossSwell = pow(s2, 1.50) * 2.0 - 0.85;
              float chop = sin(worldPosition.x * 0.68 + uTime * 2.30 + worldPosition.z * 0.36);

              // Gently damp straight swells right inside a whirlpool so the vortex funnel dominates
              float wpCalm = 1.0;
              if (uWhirlpool0.w > 0.5) {
                float r0 = length(worldPosition.xz - uWhirlpool0.xy) / max(0.5, uWhirlpool0.z);
                wpCalm *= smoothstep(0.4, 1.6, r0);
              }
              if (uWhirlpool1.w > 0.5) {
                float r1 = length(worldPosition.xz - uWhirlpool1.xy) / max(0.5, uWhirlpool1.z);
                wpCalm *= smoothstep(0.4, 1.6, r1);
              }

              float disp = (bigSwell * 0.30 + crossSwell * 0.18 + chop * 0.06) * (0.35 + 0.65 * depth) * wavePower * wpCalm;
              worldPosition.y += disp;
              vWaveCrest = clamp(disp * 0.55 + 0.25, 0.0, 1.0);

              // Physically curve the surrounding 3D ocean surface down into active whirlpools!
              applyWhirlpoolVertex(worldPosition, uWhirlpool0, depth);
              applyWhirlpoolVertex(worldPosition, uWhirlpool1, depth);
            } else if (fMode > 1.5 && aHeight >= fThr) {
              float lavaDepth = clamp((aHeight - fThr) / 0.35, 0.0, 1.0);
              float swell = sin(worldPosition.x * 0.65 + uTime * 1.25) * cos(worldPosition.z * 0.65 - uTime * 1.0);
              float surge = sin(worldPosition.x * 0.3 + uTime * 1.6 + worldPosition.z * 0.25);
              worldPosition.y += (swell * 0.11 + surge * 0.08) * lavaDepth;
            }
          }

          vWorldPos = worldPosition.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uBiomeLut;
        uniform sampler2D uWorldColorTex;
        uniform float uMixMode;
        uniform float uColorScale;
        uniform vec3 uLightDir1;
        uniform vec3 uLightDir2;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uGroundColor;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform float uFogEnabled;
        uniform vec3 uFocusPos;
        uniform float uTime;
        uniform float uFluidMode;
        uniform float uFluidThreshold;
        uniform float uFxEnabled;
        uniform vec4 uWhirlpool0;
        uniform vec4 uWhirlpool1;
        uniform vec4 uNukeZone;

        varying float vHeight;
        varying float vSkirt;
        varying vec2 vUv;
        varying vec3 vFluid;
        varying float vWaveCrest;
        varying float vStormZone;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;

        void applyWhirlpoolFragment(vec2 p, vec4 wp, inout vec3 col, inout vec3 norm) {
          if (wp.w < 0.5) return;
          vec2 diff = p - wp.xy;
          float dist = length(diff);
          float r = dist / max(0.5, wp.z);
          if (r > 2.4) return;

          float ang = atan(diff.y, diff.x);
          // Time-invariant logarithmic spirals (never wind up or Moire-alias over time!)
          // Two constant-speed layers blended by radius give realistic faster inner rotation
          float logR = log(r + 0.28);
          float spiralOuter = ang + 2.35 * logR - uTime * 1.25;
          float spiralInner = ang + 2.85 * logR - uTime * 2.15;
          float innerBlend = smoothstep(1.35, 0.25, r);
          float centerSafe = smoothstep(0.06, 0.26, r);

          // Tilt surface normal smoothly inward along the curved 3D funnel walls + gentle fluid ripples
          vec2 radialDir = dist > 0.001 ? diff / dist : vec2(1.0, 0.0);
          float slopeMag = 1.55 * r * exp(-r * r * 1.65);
          float waveA = sin(spiralOuter * 2.0 + r * 2.2) * cos(spiralInner * 3.0 - r * 1.8);
          float waveB = sin(spiralInner * 3.0 + r * 3.0) * cos(spiralOuter * 2.0 + r * 1.4);
          float turbFade = exp(-r * 0.95) * centerSafe;
          norm = normalize(norm + vec3(
            -radialDir.x * slopeMag + waveA * 0.14 * turbFade,
            0.0,
            -radialDir.y * slopeMag + waveB * 0.14 * turbFade
          ));

          // Deep abyssal dark navy-black throat in the center of the whirlpool
          float coreDark = exp(-r * r * 3.6);
          col = mix(col, vec3(0.01, 0.04, 0.11), coreDark * 0.94);

          // Smooth organic swirling turquoise water & wispy foam ribbons (zero Moire/aliasing!)
          float ringMask = smoothstep(0.16, 0.52, r) * smoothstep(2.15, 0.65, r);
          float fOuter = 0.5 + 0.5 * sin(spiralOuter * 2.0 + sin(spiralOuter * 3.0 + r * 2.5) * 0.65);
          float fInner = 0.5 + 0.5 * sin(spiralInner * 3.0 + cos(spiralInner * 2.0 - r * 2.8) * 0.65);
          float swirlPattern = mix(fOuter, fInner, innerBlend);
          float wispyBreakup = 0.5 + 0.5 * sin(spiralOuter * 4.0 - spiralInner * 2.0 + r * 3.2);
          float foamMask = smoothstep(0.56, 0.92, swirlPattern * (0.55 + 0.45 * wispyBreakup)) * ringMask;

          // Aerated turquoise glow around the swirling walls + soft white sea foam streaks
          col = mix(col, vec3(0.07, 0.44, 0.60), ringMask * (0.24 + 0.22 * swirlPattern));
          col = mix(col, vec3(0.88, 0.96, 1.0), foamMask * 0.62);
        }

        void main() {
          float h = clamp(vHeight, 0.0, 1.0);
          vec3 baseColor = uMixMode > 0.5
            ? texture2D(uWorldColorTex, clamp(vUv, 0.0, 1.0)).rgb
            : texture2D(uBiomeLut, vec2(h, 0.5)).rgb;

          float fMode = uMixMode > 0.5 ? vFluid.x : uFluidMode;
          float fThr = uMixMode > 0.5 ? vFluid.y : uFluidThreshold;

          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float specPower = 36.0;
          float specStrength = 0.16;
          vec3 emissive = vec3(0.0);

          if (uFxEnabled > 0.5 && vSkirt < 0.05) {
            if (fMode > 0.5 && fMode < 1.5 && h < fThr) {
              vec2 p = vWorldPos.xz;
              float chop = mix(0.07, 0.26, vStormZone);
              float r1 = sin(p.x * 2.4 + uTime * 2.6 + p.y * 1.1);
              float r2 = cos(p.y * 2.9 - uTime * 2.2 - p.x * 0.9);
              float r3 = sin((p.x - p.y) * 4.5 + uTime * 3.4);
              N = normalize(N + vec3((r1 + r3 * 0.4) * chop, 0.0, (r2 - r3 * 0.4) * chop));

              specPower = mix(140.0, 56.0, vStormZone);
              specStrength = mix(0.88, 0.72, vStormZone);

              // Subsurface turquoise glow on tall sunlit crests + deeper navy in wave troughs
              float troughDark = mix(1.0, 0.76, (1.0 - vWaveCrest) * vStormZone);
              baseColor *= troughDark;
              float crestGlow = smoothstep(0.55, 0.90, vWaveCrest) * vStormZone;
              baseColor = mix(baseColor, vec3(0.06, 0.52, 0.68), crestGlow * 0.42);

              // Foamy whitecaps breaking along the tops of tall ocean waves!
              float whitecap = smoothstep(0.72, 0.98, vWaveCrest) * vStormZone;
              baseColor = mix(baseColor, vec3(0.92, 0.97, 1.0), whitecap * 0.78);

              float distToShore = fThr - h;
              float waveShore = 0.016 + 0.008 * sin(p.x * 1.8 + p.y * 1.4 - uTime * 3.2);
              float foam = smoothstep(waveShore, 0.0, distToShore);
              baseColor = mix(baseColor, vec3(0.92, 0.97, 1.0), foam * 0.72);

              // Real-life swirling ocean vortex shading & organic churning foam on the deformed 3D water!
              applyWhirlpoolFragment(p, uWhirlpool0, baseColor, N);
              applyWhirlpoolFragment(p, uWhirlpool1, baseColor, N);
            } else if (fMode > 1.5 && h >= fThr) {
              vec2 p = vWorldPos.xz;
              float flow = sin(p.x * 1.5 + uTime * 1.2 + sin(p.y * 1.2 - uTime * 0.8)) *
                           cos(p.y * 1.7 - uTime * 1.0 + cos(p.x * 1.1 + uTime * 0.7));
              float pulse = 0.5 + 0.5 * sin(uTime * 2.6 + p.x * 0.6 + p.y * 0.6);
              float heat = clamp((h - fThr) / 0.35, 0.0, 1.0);

              float crust = smoothstep(0.15, 0.75, flow);
              vec3 darkCrust = vec3(0.11, 0.08, 0.08);
              vec3 hotCore = mix(vec3(0.88, 0.24, 0.02), vec3(1.0, 0.72, 0.18), pulse * heat);
              float edgeMelt = smoothstep(0.0, 0.42, heat);
              baseColor = mix(mix(baseColor, darkCrust, 0.55), hotCore, edgeMelt * (0.35 + 0.55 * heat) * (1.0 - crust * 0.48));
              emissive = hotCore * edgeMelt * (0.14 + 0.36 * heat * (0.65 + 0.35 * pulse));
              specStrength = 0.05;
            } else {
              // Realistic per-pixel craggy rock, strata & basalt micro-relief on mountains & volcanoes!
              float steepness = clamp(1.0 - N.y, 0.0, 1.0);
              float rockMask = clamp(smoothstep(0.08, 0.42, steepness) + smoothstep(0.55, 0.85, h) * 0.55, 0.0, 1.0);
              if (rockMask > 0.02) {
                vec3 wp = vWorldPos;
                float g1 = sin(wp.x * 2.9 + sin(wp.z * 2.3) * 1.4) * cos(wp.y * 3.8 + wp.z * 2.7);
                float g2 = sin(wp.x * 7.8 - wp.z * 6.9 + wp.y * 5.2);
                float strata = sin(wp.y * 5.5 + g1 * 1.8);
                vec3 rockPerturb = vec3(g1 * 0.24 + g2 * 0.14, strata * 0.16, (g1 - g2 * 0.8) * 0.22);
                N = normalize(N + rockPerturb * rockMask * 0.85);
                // Subtle rocky mineral & crevice shading so cliffs & volcano slopes look rugged
                baseColor *= 1.0 + (g2 * 0.07 + strata * 0.05) * rockMask;
                specStrength = mix(specStrength, 0.04, rockMask);
              }
            }
          }

          // Severe 5-Nuke Apocalyptic Wasteland shader pass: glassed blackened ash on land + murky fallout sea on water!
          if (uNukeZone.w > 0.5) {
            float nd = length(vWorldPos.xz - uNukeZone.xy);
            float nw = smoothstep(uNukeZone.z, uNukeZone.z * 0.80, nd);
            if (nw > 0.005) {
              bool isOceanWater = (fMode > 0.5 && fMode < 1.5 && h < fThr);
              if (isOceanWater) {
                float swirl = 0.5 + 0.5 * sin(vWorldPos.x * 0.45 + uTime * 0.8) * cos(vWorldPos.z * 0.42 - uTime * 0.6);
                vec3 falloutSea = mix(vec3(0.06, 0.14, 0.11), vec3(0.16, 0.22, 0.10), swirl);
                baseColor = mix(baseColor, falloutSea, nw * 0.82);
                emissive += vec3(0.06, 0.22, 0.08) * nw * 0.22 * swirl;
              } else {
                vec2 np = vWorldPos.xz;
                float ashNoise = 0.5 + 0.5 * sin(np.x * 0.85 + sin(np.y * 0.65) * 1.6) * cos(np.y * 0.92 - sin(np.x * 0.55));
                vec3 charred = mix(vec3(0.06, 0.05, 0.05), vec3(0.17, 0.12, 0.09), ashNoise);
                baseColor = mix(baseColor, charred, nw * 0.98);
                specStrength *= (1.0 - nw * 0.9);
                float crack = sin(np.x * 0.68 + sin(np.y * 0.54) * 2.0) * cos(np.y * 0.72 - cos(np.x * 0.58) * 1.6);
                float fissure = smoothstep(0.76, 0.95, abs(crack));
                float pulse = 0.62 + 0.38 * sin(uTime * 2.6 + np.x * 0.35 + np.y * 0.35);
                emissive += vec3(1.0, 0.28, 0.02) * fissure * nw * 0.88 * pulse;
              }
            }
          }

          float hemiFactor = N.y * 0.5 + 0.5;
          vec3 ambient = mix(uGroundColor, uSkyColor, hemiFactor) * 0.62;

          float ndotl = dot(N, uLightDir1);
          float diff1 = max(ndotl, 0.0);
          float diff2 = max(dot(N, uLightDir2), 0.0);

          vec3 H = normalize(uLightDir1 + V);
          float spec = pow(max(dot(N, H), 0.0), specPower) * specStrength * smoothstep(0.0, 0.22, ndotl);

          vec3 light = ambient + uSunColor * (0.95 * diff1) + vec3(0.16, 0.22, 0.34) * diff2;
          float skirtShade = mix(1.0, 0.60, vSkirt);

          vec3 litColor = (baseColor * light + uSunColor * spec + emissive) * skirtShade;

          // Edge-only horizontal horizon fog: stays 100% clear when zooming out,
          // and begins right where the outer generated chunks end for a seamless infinite horizon!
          if (uFogEnabled > 0.5) {
            float dist = length(vWorldPos.xz - uFocusPos.xz);
            float fogFactor = smoothstep(uFogNear, uFogFar, dist);
            fogFactor = fogFactor * fogFactor;
            litColor = mix(litColor, uFogColor, fogFactor);
          }

          gl_FragColor = vec4(litColor * uColorScale, 1.0);
        }
      `,
      side: THREE.DoubleSide,
    });
  }

  DS.smoothHeightField = smoothHeightField;
  DS.computeWaterOpenness = computeWaterOpenness;
  DS.createSkyDomeMaterial = createSkyDomeMaterial;
  DS.createTerrainSmoothMaterial = createTerrainSmoothMaterial;
})(window);
