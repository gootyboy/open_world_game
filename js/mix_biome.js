/**
 * mix_biome.js
 * Minecraft-style real-life multi-biome world generator (MixBiome) with:
 * - Infinite non-repeating ClimateField2D (Continentalness, Ocean Straits, Temperature, Moisture)
 * - Whole sculpted, craggy real-life volcanoes with radial gullies, jagged basalt ribs & sunken lava calderas
 * - Ridged alpine rock crags on high mountains so peaks and volcanoes look rugged and realistic
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function lerpNum(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function spatialHash2D(xi, yi, seed) {
    let h = (Math.imul(xi | 0, 374761393) + Math.imul(yi | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise2D(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = fade(x - xi);
    const yf = fade(y - yi);
    const v00 = spatialHash2D(xi, yi, seed);
    const v10 = spatialHash2D(xi + 1, yi, seed);
    const v01 = spatialHash2D(xi, yi + 1, seed);
    const v11 = spatialHash2D(xi + 1, yi + 1, seed);
    return lerpNum(lerpNum(v00, v10, xf), lerpNum(v01, v11, xf), yf);
  }

  /**
   * 3-octave ridged multifractal rock noise in [0, 1] for jagged alpine ridges & craggy volcanic slopes.
   */
  function ridgedRockNoise(u, v, seed) {
    let total = 0;
    let amp = 0.55;
    let freq = 14.0;
    let norm = 0;
    for (let o = 0; o < 3; o++) {
      const n = valueNoise2D(u * freq, v * freq, seed + o * 911);
      const ridge = 1.0 - Math.abs(n * 2.0 - 1.0); // sharp peaks along zero-crossings
      total += ridge * ridge * amp;
      norm += amp;
      amp *= 0.48;
      freq *= 2.15;
    }
    return total / norm;
  }

  /**
   * Smooth INFINITE non-repeating 2D multi-octave value noise field.
   */
  class ClimateField2D {
    constructor(baseFreq = 2.4, octaves = 2) {
      this.baseFreq = baseFreq;
      this.octaves = octaves;
      this.seeds = [];
      this.offsets = [];
      this.minVal = 0;
      this.maxVal = 1;
      this.regenerate();
    }

    regenerate() {
      this.seeds = [];
      this.offsets = [];
      for (let o = 0; o < this.octaves; o++) {
        this.seeds.push(Math.floor(Math.random() * 0x7fffffff));
        this.offsets.push([Math.random() * 100 - 50, Math.random() * 100 - 50]);
      }

      let minV = Infinity;
      let maxV = -Infinity;
      for (let y = 0; y <= 24; y++) {
        for (let x = 0; x <= 24; x++) {
          const v = this._rawSample(x / 24, y / 24);
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      this.minVal = minV;
      this.maxVal = maxV > minV + 1e-4 ? maxV : minV + 1;
    }

    _rawSample(u, v) {
      let total = 0;
      let amp = 1.0;
      let freq = this.baseFreq;
      let norm = 0;
      for (let o = 0; o < this.octaves; o++) {
        const [ox, oy] = this.offsets[o];
        total += valueNoise2D(u * freq + ox, v * freq + oy, this.seeds[o]) * amp;
        norm += amp;
        amp *= 0.22;
        freq *= 1.85;
      }
      return total / norm;
    }

    sample(u, v) {
      const raw = this._rawSample(u, v);
      return Math.max(0, Math.min(1, (raw - this.minVal) / (this.maxVal - this.minVal)));
    }
  }

  class MixBiome extends DS.Biome {
    constructor() {
      super("Mix", DS.biomeFuncs.defaultBiomeHtc, DS.biomeFuncs.defaultBiomeHt3d, { isBuiltin: true });
      this.isMix = true;
      this.continentalField = new ClimateField2D(0.75, 2);
      // Low-frequency ocean straits so oceans separate major multi-section continents instead of cutting everywhere
      this.straitField = new ClimateField2D(0.28, 2);
      this.temperatureField = new ClimateField2D(0.75, 2);
      this.moistureField = new ClimateField2D(0.85, 2);
      this.volcanoSeed = Math.floor(Math.random() * 0x7fffffff);
      this._volcanoCache = new Map();
      this.regenerateWorld();
    }

    sampleContinentalness(u, v) {
      const baseC = this.continentalField.sample(u, v);
      const sVal = this.straitField.sample(u, v);
      const distFromChannel = Math.abs(sVal - 0.5) * 2.0;
      const channelCarve = 1.0 - smoothstep(0.02, 0.10, distFromChannel);
      return Math.max(0, baseC * (1.0 - channelCarve * 0.72));
    }

    getVolcanoesForCell(tx, tz) {
      const key = `${tx},${tz}`;
      if (this._volcanoCache.has(key)) return this._volcanoCache.get(key);

      // Realistic volcanic distribution across ALL cells (including center 0,0):
      // ~42% chance of 0 volcanoes, ~38% chance of 1 volcano, ~20% chance of 2 volcanoes (volcanic chain/arc)!
      const presentHash = spatialHash2D(tx, tz, this.volcanoSeed + 101);
      let targetCount = 0;
      if (presentHash > 0.80) {
        targetCount = 2;
      } else if (presentHash > 0.42) {
        targetCount = 1;
      }

      if (targetCount === 0) {
        this._volcanoCache.set(key, []);
        return [];
      }

      // Gather viable land/island candidate sites in this cell
      const candidates = [];
      for (let i = 0; i < 18; i++) {
        const u = tx + 0.16 + spatialHash2D(tx * 13 + i, tz * 17 + i, this.volcanoSeed + 303) * 0.68;
        const v = tz + 0.16 + spatialHash2D(tx * 19 + i, tz * 23 + i, this.volcanoSeed + 709) * 0.68;
        const C = this.sampleContinentalness(u, v);
        if (C < 0.34) continue;
        const T = this.temperatureField.sample(u, v);
        candidates.push({ u, v, C, score: C * 2.0 + T * 1.1 });
      }
      candidates.sort((a, b) => b.score - a.score);

      const result = [];
      for (let idx = 0; idx < candidates.length && result.length < targetCount; idx++) {
        const cand = candidates[idx];
        // Keep twin volcanoes well-separated like a natural volcanic arc
        let tooClose = false;
        for (let k = 0; k < result.length; k++) {
          if (Math.hypot(cand.u - result[k].u, cand.v - result[k].v) < 0.36) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        const vIdx = result.length;
        const seedOff = vIdx * 577;
        const sizeScale = vIdx === 0 ? 1.0 : 0.78 + spatialHash2D(tx, tz, this.volcanoSeed + 1111) * 0.25;
        const radius = (0.22 + spatialHash2D(tx, tz, this.volcanoSeed + 997 + seedOff) * 0.08) * sizeScale;
        const peakHeight = (27.0 + spatialHash2D(tx, tz, this.volcanoSeed + 1231 + seedOff) * 10.0) * sizeScale;
        const lavaAngle = spatialHash2D(tx, tz, this.volcanoSeed + 1553 + seedOff) * Math.PI * 2;
        const lavaAngle2 = lavaAngle + 1.8 + spatialHash2D(tx, tz, this.volcanoSeed + 1877 + seedOff) * 1.8;
        const poolDist = radius * 1.06;
        const poolU = cand.u + Math.cos(lavaAngle) * poolDist;
        const poolV = cand.v + Math.sin(lavaAngle) * poolDist;
        const poolRadius = radius * 0.28;
        result.push({
          u: cand.u,
          v: cand.v,
          radius,
          peakHeight,
          lavaAngle,
          lavaAngle2,
          poolU,
          poolV,
          poolRadius,
          craterRatio: 0.22,
        });
      }

      this._volcanoCache.set(key, result);
      return result;
    }

    sampleVolcanoAt(u, v) {
      const cx = Math.floor(u);
      const cz = Math.floor(v);
      let closest = null;
      let bestD = Infinity;

      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const volcs = this.getVolcanoesForCell(cx + dx, cz + dz);
          for (let vi = 0; vi < volcs.length; vi++) {
          const volc = volcs[vi];

          // Check ground lava pool at the foot of the volcano first (including wide cooled/dried-up crust rim!)
          const pDist = Math.hypot(u - volc.poolU, v - volc.poolV);
          const pWarp = 1.0 + Math.sin(Math.atan2(v - volc.poolV, u - volc.poolU) * 4.0 + volc.lavaAngle) * 0.18;
          const poolEdge = pDist / (volc.poolRadius * pWarp);
          const inPoolZone = poolEdge < 1.42;

          const du = u - volc.u;
          const dv = v - volc.v;
          const rawDist = Math.hypot(du, dv);
          if (!inPoolZone && rawDist > volc.radius * 1.38) continue;

          const ang = Math.atan2(dv, du);
          const ridgeWarp =
            1.0 +
            Math.sin(ang * 5.0 + volc.lavaAngle) * 0.08 +
            Math.cos(ang * 11.0 - volc.lavaAngle * 1.7) * 0.055 +
            Math.sin(ang * 19.0 + volc.lavaAngle * 0.6) * 0.03;
          const d = rawDist / (volc.radius * ridgeWarp);

          if ((d < 1.18 || inPoolZone) && Math.min(d, poolEdge) < bestD) {
            bestD = Math.min(d, poolEdge);
            // Primary winding lava river flowing from crater rim to the ground lava pool (with cooled crust banks)
            const meander1 = Math.sin(d * 9.5) * 0.11;
            const angDiff1 = Math.abs(
              Math.atan2(Math.sin(ang - (volc.lavaAngle + meander1)), Math.cos(ang - (volc.lavaAngle + meander1)))
            );
            const river1Width = 0.145 * (1.0 - d * 0.22);
            const river1Edge = d >= volc.craterRatio * 0.85 && d < 1.12 ? angDiff1 / river1Width : 9.0;

            // Secondary shorter lava stream down another flank
            const meander2 = Math.cos(d * 8.0) * 0.10;
            const angDiff2 = Math.abs(
              Math.atan2(Math.sin(ang - (volc.lavaAngle2 + meander2)), Math.cos(ang - (volc.lavaAngle2 + meander2)))
            );
            const river2Width = 0.105 * (1.0 - d * 0.30);
            const river2Edge = d >= volc.craterRatio * 0.85 && d < 0.86 ? angDiff2 / river2Width : 9.0;

            const riverEdge = Math.min(river1Edge, river2Edge);
            const inCrater = d < volc.craterRatio;
            const onRiverZone = riverEdge < 1.50;

            // Compute continuous lava heat (0 = terrain, 0.05..0.42 = dried-up cooled lava crust, 0.42..1.0 = molten core)
            let lavaHeat = 0.0;
            let crustMask = 0.0;
            if (inCrater) {
              const craterNorm = d / volc.craterRatio;
              lavaHeat = Math.max(lavaHeat, 1.0 - smoothstep(0.55, 1.0, craterNorm) * 0.65);
              crustMask = Math.max(crustMask, smoothstep(0.60, 1.0, craterNorm));
            }
            if (onRiverZone) {
              const downCool = 1.0 - smoothstep(volc.craterRatio, 1.12, d) * 0.35;
              const rHeat = (1.0 - smoothstep(0.32, 0.95, riverEdge)) * downCool;
              lavaHeat = Math.max(lavaHeat, rHeat);
              crustMask = Math.max(crustMask, 1.0 - smoothstep(0.85, 1.50, riverEdge));
            }
            if (inPoolZone) {
              const pHeat = 1.0 - smoothstep(0.28, 0.88, poolEdge);
              lavaHeat = Math.max(lavaHeat, pHeat);
              crustMask = Math.max(crustMask, 1.0 - smoothstep(0.82, 1.42, poolEdge));
            }

            // Quench lava into dried-up blackened basalt/obsidian crust when meeting cold/icy mountains or water!
            if (lavaHeat > 0.0 && !inCrater) {
              const T = this.temperatureField.sample(u, v);
              const C = this.sampleContinentalness(u, v);
              const coldQuench = smoothstep(0.38, 0.16, T) * 0.68;
              const waterQuench = smoothstep(0.36, 0.22, C) * 0.82;
              const quench = Math.max(coldQuench, waterQuench);
              lavaHeat *= 1.0 - quench;
            }

            const gully = Math.pow(Math.abs(Math.sin(ang * 9.0 + volc.lavaAngle * 1.3)), 1.6);
            closest = {
              volcano: volc,
              d: Math.min(1.18, d),
              ang,
              gully,
              inCrater,
              onLavaFlow: riverEdge < 0.72 && lavaHeat >= 0.42,
              inLavaPool: poolEdge < 0.72 && lavaHeat >= 0.42,
              inPoolZone,
              poolEdge,
              riverEdge,
              lavaHeat,
              crustMask,
            };
          }
          }
        }
      }
      return closest;
    }

    regenerateWorld() {
      for (let attempt = 0; attempt < 30; attempt++) {
        this.continentalField.regenerate();
        this.straitField.regenerate();
        this.temperatureField.regenerate();
        this.moistureField.regenerate();
        this.volcanoSeed = Math.floor(Math.random() * 0x7fffffff);
        this._volcanoCache.clear();

        const counts = {};
        const N = 20;
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            const name = this.getBaseClimateRegionAt(x / (N - 1), y / (N - 1)).name;
            counts[name] = (counts[name] || 0) + 1;
          }
        }
        const biomeTypes = Object.keys(counts).filter((k) => counts[k] >= 20);
        const oceanCnt = counts.Ocean || 0;
        if ((counts.Swamp || 0) >= 20 && oceanCnt >= 16 && oceanCnt <= 110 && biomeTypes.length >= 4) {
          break;
        }
      }
    }

    sampleBaseClimateWeights(u, v) {
      const C = this.sampleContinentalness(u, v);
      const T = this.temperatureField.sample(u, v);
      const M = this.moistureField.sample(u, v);
      const k = 24.0;

      const affinity = (c0, t0, m0, wc, wt, wm, bias = 0) => {
        const dc = (C - c0) * wc;
        const dt = (T - t0) * wt;
        const dm = (M - m0) * wm;
        return -(dc * dc + dt * dt + dm * dm) * k + bias;
      };

      const entries = [
        {
          biome: DS.OCEAN_BIOME,
          heightScale: 0.24,
          score: affinity(0.05, 0.5, 0.7, 3.10, 0.0, 0.0, -0.55),
        },
        {
          biome: DS.TUNDRA_BIOME,
          heightScale: 0.78, // Realistic alpine height (tundraBiomeHt3d is already (h*10)^1.7!)
          score: affinity(0.68, 0.14, 0.45, 0.80, 1.95, 0.15, 0.45),
        },
        {
          biome: DS.DEFAULT_BIOME,
          heightScale: 0.96,
          score: affinity(0.62, 0.48, 0.52, 0.80, 1.30, 0.80, 0.75),
        },
        {
          biome: DS.TROPICAL_BIOME,
          heightScale: 0.54,
          score: affinity(0.46, 0.78, 0.78, 0.75, 1.50, 1.40, 0.60),
        },
        {
          biome: DS.SWAMP_BIOME,
          heightScale: 0.44,
          score: affinity(0.44, 0.45, 0.82, 0.80, 1.20, 1.45, 0.72),
        },
        {
          biome: DS.DESERT_BIOME,
          heightScale: 0.66,
          score: affinity(0.68, 0.76, 0.20, 0.80, 1.40, 1.55, 0.55),
        },
      ];

      let bestScore = -Infinity;
      let dominant = entries[0];
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].score > bestScore) {
          bestScore = entries[i].score;
          dominant = entries[i];
        }
      }

      let sumW = 0;
      const weights = [];
      for (let i = 0; i < entries.length; i++) {
        const diff = entries[i].score - bestScore;
        if (diff > -7.0) {
          const w = Math.exp(diff);
          sumW += w;
          weights.push({ seed: entries[i], w });
        }
      }
      for (let i = 0; i < weights.length; i++) {
        weights[i].w /= sumW;
      }

      return { dominant, weights };
    }

    getBaseClimateRegionAt(u, v) {
      return this.sampleBaseClimateWeights(u, v).dominant.biome;
    }

    getRegionAt(u, v) {
      const volcInfo = this.sampleVolcanoAt(u, v);
      if (volcInfo && volcInfo.d < 0.78) {
        return DS.VOLCANIC_BIOME;
      }
      return this.getBaseClimateRegionAt(u, v);
    }

    getLavaHeatAt(u, v) {
      const volcInfo = this.sampleVolcanoAt(u, v);
      return volcInfo ? volcInfo.lavaHeat : 0.0;
    }

    getLavaCrustAt(u, v) {
      const volcInfo = this.sampleVolcanoAt(u, v);
      return volcInfo ? volcInfo.crustMask : 0.0;
    }

    isLavaAt(u, v) {
      return this.getLavaHeatAt(u, v) >= 0.42;
    }

    heightToColorAt(h, u = 0.5, v = 0.5) {
      const { weights } = this.sampleBaseClimateWeights(u, v);
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < weights.length; i++) {
        const { seed, w } = weights[i];
        const col = seed.biome.heightToColor(h);
        r += col[0] * w;
        g += col[1] * w;
        b += col[2] * w;
      }

      const volcInfo = this.sampleVolcanoAt(u, v);
      if (!volcInfo) {
        return [Math.trunc(r), Math.trunc(g), Math.trunc(b)];
      }

      const { d, lavaHeat, crustMask, gully, volcano } = volcInfo;
      const cR = volcano.craterRatio;
      const crag = ridgedRockNoise(u, v, this.volcanoSeed + 4099);

      // Blend volcanic basalt rock onto the cone itself first
      let baseR = r;
      let baseG = g;
      let baseB = b;
      if (d < 1.0) {
        const rimGlow = d < cR + 0.08 ? 1.0 - (d - cR) / 0.08 : 0;
        const rockTone = 32 + crag * 34 + gully * 14 + h * 14;
        const br = Math.min(255, rockTone + 8 + rimGlow * 88);
        const bg = Math.max(0, rockTone + 2 - rimGlow * 14);
        const bb = Math.max(0, rockTone + 4 - rimGlow * 26);
        const blendT = 1.0 - smoothstep(0.62, 0.98, d);
        baseR = r + (br - r) * blendT;
        baseG = g + (bg - g) * blendT;
        baseB = b + (bb - b) * blendT;
      }

      // Apply dried-up cooled lava crust (pahoehoe/basalt) & glowing molten core gradient!
      if (crustMask > 0.01 || lavaHeat > 0.01) {
        // Dark cooled/dried-up volcanic basalt crust with subtle craggy glowing fissures
        const crackGlow = smoothstep(0.58, 0.92, crag) * smoothstep(0.10, 0.45, lavaHeat);
        const crustR = 30 + crag * 22 + crackGlow * 145;
        const crustG = 25 + crag * 16 + crackGlow * 34;
        const crustB = 26 + crag * 15 + crackGlow * 6;

        // Smooth transition from dried-up crust -> cooling crimson magma -> bright molten core
        let lr = crustR;
        let lg = crustG;
        let lb = crustB;
        if (lavaHeat > 0.30) {
          const mT = smoothstep(0.30, 0.65, lavaHeat);
          const hotT = smoothstep(0.62, 1.0, lavaHeat);
          const magR = 155 + mT * 75 + hotT * 25;
          const magG = 24 + mT * 52 + hotT * 88;
          const magB = 6 + mT * 6 + hotT * 22;
          lr = crustR + (magR - crustR) * mT;
          lg = crustG + (magG - crustG) * mT;
          lb = crustB + (magB - crustB) * mT;
        }

        const cover = Math.max(crustMask, smoothstep(0.05, 0.35, lavaHeat));
        return [
          Math.trunc(baseR + (lr - baseR) * cover),
          Math.trunc(baseG + (lg - baseG) * cover),
          Math.trunc(baseB + (lb - baseB) * cover),
        ];
      }

      return [Math.trunc(baseR), Math.trunc(baseG), Math.trunc(baseB)];
    }

    heightTo3dAt(h, u = 0.5, v = 0.5) {
      const { weights } = this.sampleBaseClimateWeights(u, v);
      let baseZ = 0;
      for (let i = 0; i < weights.length; i++) {
        const { seed, w } = weights[i];
        baseZ += seed.biome.heightTo3d(h) * seed.heightScale * w;
      }

      // Add crisp ridged alpine rock crags on high mountains (h > 0.55) without making peaks overly spiky
      const crag = ridgedRockNoise(u, v, this.volcanoSeed + 4099);
      if (h > 0.55) {
        const peakMask = smoothstep(0.55, 0.95, h);
        baseZ += (crag - 0.38) * 3.8 * peakMask;
      }

      const volcInfo = this.sampleVolcanoAt(u, v);
      if (!volcInfo) return Math.max(0, baseZ);

      const { d, inCrater, onLavaFlow, inLavaPool, poolEdge, gully, volcano } = volcInfo;
      const cR = volcano.craterRatio;
      const peakH = volcano.peakHeight;

      // Ground lava pool & hardened basalt rim at the base of the volcano
      if (volcInfo.inPoolZone && d >= 0.95) {
        if (poolEdge < 1.0) {
          const bowl = (1.0 - poolEdge * poolEdge) * 1.4;
          return Math.max(0.5, baseZ * 0.72 - bowl);
        }
        // Slight raised hardened dried-up lava rim around the pool perimeter
        const rimT = Math.sin(((poolEdge - 1.0) / 0.42) * Math.PI);
        return Math.max(0.5, baseZ * 0.85 + rimT * 0.65);
      }
      if (d >= 1.0) return Math.max(0, baseZ);

      const normOuter = Math.max(0, Math.min(1, (1.0 - d) / (1.0 - cR)));
      const ruggedMod = 0.80 + 0.36 * crag - 0.14 * (1.0 - gully) * smoothstep(cR, 0.85, d);
      let coneH = peakH * Math.pow(normOuter, 1.35) * ruggedMod;
      // Carve a slight rocky channel along active lava rivers flowing down the volcano
      if (onLavaFlow) {
        coneH = Math.max(0, coneH - 1.35);
      }

      if (inCrater) {
        // Sunken jagged caldera bowl filled with molten lava
        const craterDepth = peakH * 0.25;
        const rimSlope = Math.pow(d / cR, 2.2);
        const rimJagged = (crag - 0.4) * 3.5 * rimSlope;
        const calderaH = peakH * (0.94 + 0.10 * crag) - craterDepth * (1.0 - rimSlope) + rimJagged;
        return Math.max(0, baseZ * 0.35 + calderaH);
      }

      // Preserve underlying fractal rock relief so the volcano looks naturally craggy, not smooth!
      const footMask = smoothstep(1.0, 0.45, d);
      const texturedBase = baseZ * (1.0 - footMask * 0.22);
      return Math.max(0, texturedBase + coneH);
    }

    getAverageColor() {
      return [42, 138, 128];
    }
  }

  const MIX_BIOME = new MixBiome().addToBiomes();
  DS.MixBiome = MixBiome;
  DS.MIX_BIOME = MIX_BIOME;
})(window);
