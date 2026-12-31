/**
 * core_algorithm.js
 * Exact JavaScript port of src/diamond_square/core_algorithm.c and core_algorithm.py.
 * Supports arbitrary dynamic sizes (not just 2^n + 1) and custom corner heights.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function randomCustom() {
    return Math.random();
  }

  function randomUniform(min, max) {
    if (min > max) {
      const temp = min;
      min = max;
      max = temp;
    }
    return min + randomCustom() * (max - min);
  }

  function createArray2D(rows, cols) {
    const arr = new Array(rows);
    for (let y = 0; y < rows; y++) {
      arr[y] = new Float64Array(cols);
    }
    return arr;
  }

  /**
   * Core Diamond-Square algorithm on a (2^n + 1) x (2^n + 1) grid.
   * Mirrors diamond_square_algorithm() in core_algorithm.c.
   */
  function diamondSquareAlgorithm(size, roughness, topleft, topright, bottomleft, bottomright) {
    const hMap = createArray2D(size, size);

    hMap[0][0] = topleft;
    hMap[0][size - 1] = topright;
    hMap[size - 1][0] = bottomleft;
    hMap[size - 1][size - 1] = bottomright;

    let step = size - 1;
    let s = roughness;

    while (step > 1) {
      const half = step >> 1;

      // Square step
      for (let y = half; y < size - 1; y += step) {
        for (let x = half; x < size - 1; x += step) {
          const avg =
            (hMap[y - half][x - half] +
              hMap[y - half][x + half] +
              hMap[y + half][x - half] +
              hMap[y + half][x + half]) /
            4.0;
          hMap[y][x] = avg + randomUniform(-s, s);
        }
      }

      // Diamond step
      for (let y = 0; y < size; y += half) {
        const startX = (y + half) % step;
        for (let x = startX; x < size; x += step) {
          let total = 0.0;
          let count = 0;

          if (y - half >= 0) {
            total += hMap[y - half][x];
            count++;
          }
          if (y + half < size) {
            total += hMap[y + half][x];
            count++;
          }
          if (x - half >= 0) {
            total += hMap[y][x - half];
            count++;
          }
          if (x + half < size) {
            total += hMap[y][x + half];
            count++;
          }

          hMap[y][x] = total / count + randomUniform(-s, s);
        }
      }

      step = half;
      s *= roughness;
    }

    // Normalize to [0, 1] matching core_algorithm.c
    let minv = hMap[0][0];
    let maxv = hMap[0][0];

    for (let y = 0; y < size; y++) {
      const row = hMap[y];
      for (let x = 0; x < size; x++) {
        const v = row[x];
        if (v < minv) minv = v;
        if (v > maxv) maxv = v;
      }
    }

    const range = maxv - minv + 0.0001;
    for (let y = 0; y < size; y++) {
      const row = hMap[y];
      for (let x = 0; x < size; x++) {
        row[x] = (row[x] - minv) / range;
      }
    }

    return hMap;
  }

  /**
   * Generates a height map of any positive integer size with customizable corner heights.
   * Mirrors custom_diamond_square() in core_algorithm.c.
   */
  function customDiamondSquare(size, roughness, topleft, topright, bottomleft, bottomright) {
    size = Math.floor(size);
    if (size <= 0) {
      return [];
    }

    if (size === 1) {
      const larger = diamondSquareAlgorithm(2, roughness, topleft, topright, bottomleft, bottomright);
      const cropped = createArray2D(1, 1);
      cropped[0][0] = larger[0][0];
      return cropped;
    }

    const n = Math.ceil(Math.log2(size - 1));
    const validSize = (1 << n) + 1;

    const larger = diamondSquareAlgorithm(validSize, roughness, topleft, topright, bottomleft, bottomright);

    if (validSize === size) {
      return larger;
    }

    const cropped = createArray2D(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        cropped[y][x] = larger[y][x];
      }
    }
    return cropped;
  }

  /**
   * Generates a height map of any positive integer size with random corners.
   * Mirrors core_diamond_square() with full dynamic size support.
   */
  function coreDiamondSquare(size, roughness) {
    return customDiamondSquare(
      size,
      roughness,
      randomCustom(),
      randomCustom(),
      randomCustom(),
      randomCustom()
    );
  }

  // ---------------------------------------------------------------------------
  // Deterministic Seeded Infinite Chunk Generator (Unique chunks, 0-seam edges)
  // ---------------------------------------------------------------------------

  function hashInt(x, y, seed) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Deterministic 1D fractal curve along a world chunk border line so adjacent chunks
   * always agree bit-for-bit on their shared edge vertices without mirroring!
   */
  function sampleBorderNoise(worldIdx, fixedLine, isHorizontal, worldSeed) {
    const s = isHorizontal ? worldSeed + 1013 : worldSeed + 7919;
    let total = 0;
    let amp = 0.5;
    let freq = 0.035;
    let norm = 0;
    for (let o = 0; o < 4; o++) {
      const p = worldIdx * freq;
      const i0 = Math.floor(p);
      const f = p - i0;
      const u = f * f * (3 - 2 * f);
      const v0 = isHorizontal ? hashInt(i0, fixedLine + o * 31, s) : hashInt(fixedLine + o * 31, i0, s);
      const v1 = isHorizontal ? hashInt(i0 + 1, fixedLine + o * 31, s) : hashInt(fixedLine + o * 31, i0 + 1, s);
      total += (v0 + (v1 - v0) * u) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.0;
    }
    return Math.max(0.02, Math.min(0.98, total / norm));
  }

  /**
   * Generates a UNIQUE seeded Diamond-Square chunk for tile (tx, tz) that stitches
   * seamlessly (zero cliff seams) to all 4 neighboring chunks and to centerHeightMap at (0, 0).
   */
  function chunkDiamondSquare(size, roughness, worldSeed, tx, tz, centerHeightMap = null, wrapX = 0) {
    if (wrapX > 0) {
      tx = ((tx % wrapX) + wrapX) % wrapX;
    }
    if (tx === 0 && tz === 0 && centerHeightMap) {
      return centerHeightMap;
    }

    size = Math.max(2, Math.floor(size));
    const span = size - 1;
    const n = Math.ceil(Math.log2(span));
    const validSize = (1 << n) + 1;
    const txNext = wrapX > 0 ? (tx + 1) % wrapX : tx + 1;

    // Seed unique PRNG for this chunk's interior
    const chunkSeed =
      (Math.imul(tx | 0, 73856093) ^ Math.imul(tz | 0, 19349663) ^ Math.imul(worldSeed | 0, 83492791)) >>> 0;
    const rand = mulberry32(chunkSeed || 1);
    const randUniform = (min, max) => min + rand() * (max - min);

    // 1) Run full seeded Diamond-Square for unique interior fractal relief
    const hMap = createArray2D(validSize, validSize);
    hMap[0][0] = hashInt(tx, tz, worldSeed);
    hMap[0][validSize - 1] = hashInt(txNext, tz, worldSeed);
    hMap[validSize - 1][0] = hashInt(tx, tz + 1, worldSeed);
    hMap[validSize - 1][validSize - 1] = hashInt(txNext, tz + 1, worldSeed);

    let step = validSize - 1;
    let s = roughness;
    while (step > 1) {
      const half = step >> 1;
      for (let y = half; y < validSize - 1; y += step) {
        for (let x = half; x < validSize - 1; x += step) {
          const avg =
            (hMap[y - half][x - half] +
              hMap[y - half][x + half] +
              hMap[y + half][x - half] +
              hMap[y + half][x + half]) /
            4.0;
          hMap[y][x] = avg + randUniform(-s, s);
        }
      }
      for (let y = 0; y < validSize; y += half) {
        const startX = (y + half) % step;
        for (let x = startX; x < validSize; x += step) {
          let total = 0;
          let count = 0;
          if (y - half >= 0) { total += hMap[y - half][x]; count++; }
          if (y + half < validSize) { total += hMap[y + half][x]; count++; }
          if (x - half >= 0) { total += hMap[y][x - half]; count++; }
          if (x + half < validSize) { total += hMap[y][x + half]; count++; }
          hMap[y][x] = total / count + randUniform(-s, s);
        }
      }
      step = half;
      s *= roughness;
    }

    // Normalize interior to [0, 1]
    let minv = Infinity;
    let maxv = -Infinity;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = hMap[y][x];
        if (v < minv) minv = v;
        if (v > maxv) maxv = v;
      }
    }
    const range = maxv - minv + 0.0001;
    const result = createArray2D(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        result[y][x] = (hMap[y][x] - minv) / range;
      }
    }

    // 2) Compute exact shared edge heights so every adjacent chunk matches bit-for-bit
    const topEdge = new Float64Array(size);
    const botEdge = new Float64Array(size);
    const leftEdge = new Float64Array(size);
    const rightEdge = new Float64Array(size);

    const wxPeriod = wrapX > 0 ? wrapX * span : 0;
    for (let i = 0; i < size; i++) {
      const wxRaw = tx * span + i;
      const wx = wxPeriod > 0 ? ((wxRaw % wxPeriod) + wxPeriod) % wxPeriod : wxRaw;
      const wz = tz * span + i;

      // Top edge (y = 0, touches (tx, tz - 1))
      if (centerHeightMap && tx === 0 && tz === 1) {
        topEdge[i] = centerHeightMap[span][i];
      } else {
        topEdge[i] = sampleBorderNoise(wx, tz, true, worldSeed);
      }

      // Bottom edge (y = span, touches (tx, tz + 1))
      if (centerHeightMap && tx === 0 && tz === -1) {
        botEdge[i] = centerHeightMap[0][i];
      } else {
        botEdge[i] = sampleBorderNoise(wx, tz + 1, true, worldSeed);
      }

      // Left edge (x = 0, touches (tx - 1, tz))
      if (centerHeightMap && tx === 1 && tz === 0) {
        leftEdge[i] = centerHeightMap[i][span];
      } else {
        leftEdge[i] = sampleBorderNoise(wz, tx, false, worldSeed);
      }

      // Right edge (x = span, touches (tx + 1, tz))
      if (centerHeightMap && tx === -1 && tz === 0) {
        rightEdge[i] = centerHeightMap[i][0];
      } else {
        rightEdge[i] = sampleBorderNoise(wz, txNext, false, worldSeed);
      }
    }

    // Pin exact 4 corner values identically across all 4 chunks meeting at a corner
    const cornerVal = (cx, cz) => {
      if (centerHeightMap) {
        if (cx === 0 && cz === 0) return centerHeightMap[0][0];
        if (cx === 1 && cz === 0) return centerHeightMap[0][span];
        if (cx === 0 && cz === 1) return centerHeightMap[span][0];
        if (cx === 1 && cz === 1) return centerHeightMap[span][span];
      }
      return hashInt(cx * 17, cz * 17, worldSeed + 4242);
    };
    const cTL = cornerVal(tx, tz);
    const cTR = cornerVal(txNext, tz);
    const cBL = cornerVal(tx, tz + 1);
    const cBR = cornerVal(txNext, tz + 1);

    // Smoothly reconcile procedural border ends to exact corner heights
    // (skip edges copied directly from centerHeightMap since they already match its exact corners!)
    const topFromCenter = Boolean(centerHeightMap && tx === 0 && tz === 1);
    const botFromCenter = Boolean(centerHeightMap && tx === 0 && tz === -1);
    const leftFromCenter = Boolean(centerHeightMap && tx === 1 && tz === 0);
    const rightFromCenter = Boolean(centerHeightMap && tx === -1 && tz === 0);

    const cornerBlend = Math.min(10, Math.floor(span / 4));
    for (let i = 0; i <= cornerBlend; i++) {
      const t = i / Math.max(1, cornerBlend);
      const w = t * t * (3 - 2 * t);
      if (!topFromCenter) {
        topEdge[i] = cTL + (topEdge[i] - cTL) * w;
        topEdge[span - i] = cTR + (topEdge[span - i] - cTR) * w;
      }
      if (!botFromCenter) {
        botEdge[i] = cBL + (botEdge[i] - cBL) * w;
        botEdge[span - i] = cBR + (botEdge[span - i] - cBR) * w;
      }
      if (!leftFromCenter) {
        leftEdge[i] = cTL + (leftEdge[i] - cTL) * w;
        leftEdge[span - i] = cBL + (leftEdge[span - i] - cBL) * w;
      }
      if (!rightFromCenter) {
        rightEdge[i] = cTR + (rightEdge[i] - cTR) * w;
        rightEdge[span - i] = cBR + (rightEdge[span - i] - cBR) * w;
      }
    }

    // 3) Smoothly feather the chunk's unique interior onto the exact shared borders (Coons-style blend)
    const feather = Math.max(4, Math.min(18, Math.floor(span * 0.22)));
    for (let y = 0; y < size; y++) {
      const dyTop = y / feather;
      const dyBot = (span - y) / feather;
      const wyTop = dyTop < 1 ? (1 - dyTop) * (1 - dyTop) * (3 - 2 * (1 - dyTop)) : 0;
      const wyBot = dyBot < 1 ? (1 - dyBot) * (1 - dyBot) * (3 - 2 * (1 - dyBot)) : 0;

      for (let x = 0; x < size; x++) {
        if (y === 0) { result[y][x] = topEdge[x]; continue; }
        if (y === span) { result[y][x] = botEdge[x]; continue; }
        if (x === 0) { result[y][x] = leftEdge[y]; continue; }
        if (x === span) { result[y][x] = rightEdge[y]; continue; }

        const dxLeft = x / feather;
        const dxRight = (span - x) / feather;
        const wxLeft = dxLeft < 1 ? (1 - dxLeft) * (1 - dxLeft) * (3 - 2 * (1 - dxLeft)) : 0;
        const wxRight = dxRight < 1 ? (1 - dxRight) * (1 - dxRight) * (3 - 2 * (1 - dxRight)) : 0;

        const wEdge = Math.max(wyTop, wyBot, wxLeft, wxRight);
        if (wEdge <= 0) continue;

        // Weighted blend of active border targets
        let targetSum = 0;
        let wSum = 0;
        if (wyTop > 0) { targetSum += topEdge[x] * wyTop; wSum += wyTop; }
        if (wyBot > 0) { targetSum += botEdge[x] * wyBot; wSum += wyBot; }
        if (wxLeft > 0) { targetSum += leftEdge[y] * wxLeft; wSum += wxLeft; }
        if (wxRight > 0) { targetSum += rightEdge[y] * wxRight; wSum += wxRight; }

        const edgeTarget = targetSum / wSum;
        result[y][x] = result[y][x] * (1 - wEdge) + edgeTarget * wEdge;
      }
    }

    return result;
  }

  DS.diamondSquareAlgorithm = diamondSquareAlgorithm;
  DS.customDiamondSquare = customDiamondSquare;
  DS.coreDiamondSquare = coreDiamondSquare;
  DS.chunkDiamondSquare = chunkDiamondSquare;
})(window);
