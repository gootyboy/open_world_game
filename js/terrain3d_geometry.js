/**
 * terrain3d_geometry.js
 * Smooth continuous heightfield and blocky voxel BufferGeometry builders for Terrain3DView.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  Object.assign(DS.Terrain3DView.prototype, {
    /**
     * Smooth continuous triangulated surface + optional solid outer skirt with per-pixel biome LUT shading.
     * Passing normalized height (aHeight) to the fragment shader keeps color contours razor-sharp at any zoom.
     */
    _buildSmoothGeometry(terrain3d, filterFunc, smoothPasses, includeSkirt = true, tx = 0, tz = 0) {
      const THREE = global.THREE;
      const heightMap = terrain3d.heightMap;
      const rows = heightMap.length;
      const cols = rows > 0 ? heightMap[0].length : 0;
      const step = terrain3d.scale * 0.5;
      // Center exact span [(cols-1)*step] around 0 so mirrored tiles meet with zero gap
      const ox = -((cols - 1) * step) / 2;
      const oy = -((rows - 1) * step) / 2;
      const oz = terrain3d.pos[2] || 0;
      const baseThickness = Math.max(0.25, step * 0.5);

      const rawNormH = new Float32Array(rows * cols);
      const rawHeights = new Float32Array(rows * cols);
      const fluidModes = new Float32Array(rows * cols);
      const fluidThrs = new Float32Array(rows * cols);
      const isWaterMask = new Uint8Array(rows * cols);
      const active = new Uint8Array(rows * cols);
      const rowDenom = Math.max(1, rows - 1);
      const colDenom = Math.max(1, cols - 1);
      const isMix = Boolean(terrain3d.biome && terrain3d.biome.isMix);
      const [singleFm, singleFt] = this._getFluidParamsForBiomeName(
        terrain3d.biome ? terrain3d.biome.name : "Default",
        false
      );

      for (let y = 0; y < rows; y++) {
        const wy = y * step + oy;
        const v = tz + y / rowDenom;
        const row = heightMap[y];
        for (let x = 0; x < cols; x++) {
          const wx = x * step + ox;
          const idx = y * cols + x;
          if (filterFunc && !filterFunc(terrain3d, [wx, wy])) {
            active[idx] = 0;
            continue;
          }
          active[idx] = 1;
          const u = tx + x / colDenom;
          const h = row[x];
          rawNormH[idx] = h;
          rawHeights[idx] = Math.max(0, terrain3d.biome.heightTo3dAt(h, u, v));
          if (isMix) {
            const lavaHeat = terrain3d.biome.getLavaHeatAt ? terrain3d.biome.getLavaHeatAt(u, v) : 0.0;
            if (lavaHeat >= 0.42) {
              fluidModes[idx] = 2.0;
              fluidThrs[idx] = Math.max(0.0, h - (lavaHeat - 0.42) * 0.58);
            } else {
              const lavaCrust = terrain3d.biome.getLavaCrustAt ? terrain3d.biome.getLavaCrustAt(u, v) : 0.0;
              if (lavaCrust > 0.35) {
                fluidModes[idx] = 0.0;
                fluidThrs[idx] = 0.3;
              } else {
                const reg = terrain3d.biome.getRegionAt(u, v);
                const regName = reg ? reg.name : "Default";
                const b = regName.toLowerCase();
                if (b === "volcanic" || b === "desert" || b === "mars") {
                  fluidModes[idx] = 0.0;
                  fluidThrs[idx] = 0.3;
                } else {
                  const ft = b === "tropical" ? 0.40 : b === "ocean" ? 0.90 : b === "tundra" ? 0.10 : b === "swamp" ? 0.20 : 0.30;
                  fluidModes[idx] = 1.0;
                  fluidThrs[idx] = ft;
                  if (h < ft) isWaterMask[idx] = 1;
                }
              }
            }
          } else {
            fluidModes[idx] = singleFm;
            fluidThrs[idx] = singleFt;
            if (singleFm === 1.0 && h < singleFt) isWaterMask[idx] = 1;
          }
        }
      }

      const heights = smoothPasses > 0 ? DS.smoothHeightField(rawHeights, active, rows, cols, smoothPasses) : rawHeights;
      const normHeights = smoothPasses > 0 ? DS.smoothHeightField(rawNormH, active, rows, cols, smoothPasses) : rawNormH;
      // Compute physical water openness (distance from surrounding land) so small ponds are calm & vast oceans have big waves!
      const waterOpenness = DS.computeWaterOpenness(isWaterMask, rows, cols, !includeSkirt);

      // Build heightData record for this chunk (used for Play Mode collision & water/lava detection)
      const heightData = {
        rows,
        cols,
        step,
        ox,
        oy,
        oz,
        baseThickness,
        heights,
        normHeights,
        waterOpenness,
        active,
        biomeName: terrain3d.biome ? terrain3d.biome.name : "Default",
        biomeObj: terrain3d.biome,
        smooth: true,
      };

      // Determine active 2x2 quads (all 4 corner vertices must be active)
      const qRows = Math.max(0, rows - 1);
      const qCols = Math.max(0, cols - 1);
      const activeQuad = new Uint8Array(qRows * qCols);
      let topQuadCount = 0;

      for (let y = 0; y < qRows; y++) {
        for (let x = 0; x < qCols; x++) {
          const i00 = y * cols + x;
          const i10 = i00 + 1;
          const i01 = i00 + cols;
          const i11 = i01 + 1;
          if (active[i00] && active[i10] && active[i01] && active[i11]) {
            activeQuad[y * qCols + x] = 1;
            topQuadCount++;
          }
        }
      }

      // Build shared top surface vertices so computeVertexNormals() averages across adjacent faces
      const positions = [];
      const aHeights = [];
      const aSkirts = [];
      const aUvs = [];
      const aFluids = [];
      const indices = [];

      const vertMap = new Int32Array(rows * cols).fill(-1);
      let nextVert = 0;

      function getTopVertex(x, y) {
        const idx = y * cols + x;
        if (vertMap[idx] !== -1) return vertMap[idx];
        const vx = x * step + ox;
        const vy = y * step + oy;
        const vz = oz + baseThickness + heights[idx] * 0.5;
        // Panda3D (x, y, z) -> Three.js Y-up (x, z, y)
        positions.push(vx, vz, vy);
        aHeights.push(normHeights[idx]);
        aSkirts.push(0.0);
        aUvs.push(x / colDenom, y / rowDenom);
        aFluids.push(fluidModes[idx], fluidThrs[idx], waterOpenness[idx]);
        vertMap[idx] = nextVert;
        return nextVert++;
      }

      for (let y = 0; y < qRows; y++) {
        for (let x = 0; x < qCols; x++) {
          if (!activeQuad[y * qCols + x]) continue;
          const v00 = getTopVertex(x, y);
          const v10 = getTopVertex(x + 1, y);
          const v11 = getTopVertex(x + 1, y + 1);
          const v01 = getTopVertex(x, y + 1);

          // Two triangles forming a smooth quad
          indices.push(v00, v01, v11, v00, v11, v10);
        }
      }

      // Add smooth outer skirt walls along boundary edges down to oz so it looks solid
      function addSkirtEdge(ax, ay, bx, by) {
        const ia = ay * cols + ax;
        const ib = by * cols + bx;
        const axW = ax * step + ox;
        const ayW = ay * step + oy;
        const azW = oz + baseThickness + heights[ia] * 0.5;

        const bxW = bx * step + ox;
        const byW = by * step + oy;
        const bzW = oz + baseThickness + heights[ib] * 0.5;

        const base = nextVert;
        // 4 dedicated skirt vertices so skirt normals stay crisp and don't bend top surface normals
        positions.push(
          axW, azW, ayW,
          bxW, bzW, byW,
          bxW, oz, byW,
          axW, oz, ayW
        );
        aHeights.push(normHeights[ia], normHeights[ib], normHeights[ib], normHeights[ia]);
        aSkirts.push(0.6, 0.6, 1.0, 1.0);
        aUvs.push(
          ax / colDenom, ay / rowDenom,
          bx / colDenom, by / rowDenom,
          bx / colDenom, by / rowDenom,
          ax / colDenom, ay / rowDenom
        );
        aFluids.push(0, 0.3, 0, 0, 0.3, 0, 0, 0.3, 0, 0, 0.3, 0);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        nextVert += 4;
      }

      let skirtCount = 0;
      if (includeSkirt) {
        for (let y = 0; y < qRows; y++) {
          for (let x = 0; x < qCols; x++) {
            const qi = y * qCols + x;
            if (!activeQuad[qi]) continue;

            if (y === 0 || !activeQuad[qi - qCols]) {
              addSkirtEdge(x, y, x + 1, y);
              skirtCount++;
            }
            if (y === qRows - 1 || !activeQuad[qi + qCols]) {
              addSkirtEdge(x + 1, y + 1, x, y + 1);
              skirtCount++;
            }
            if (x === 0 || !activeQuad[qi - 1]) {
              addSkirtEdge(x, y + 1, x, y);
              skirtCount++;
            }
            if (x === qCols - 1 || !activeQuad[qi + 1]) {
              addSkirtEdge(x + 1, y, x + 1, y + 1);
              skirtCount++;
            }
          }
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geom.setAttribute("aHeight", new THREE.Float32BufferAttribute(aHeights, 1));
      geom.setAttribute("aSkirt", new THREE.Float32BufferAttribute(aSkirts, 1));
      geom.setAttribute("aUv", new THREE.Float32BufferAttribute(aUvs, 2));
      geom.setAttribute("aFluid", new THREE.Float32BufferAttribute(aFluids, 3));
      geom.setIndex(indices);
      geom.computeVertexNormals();
      geom.computeBoundingSphere();

      const totalQuads = topQuadCount + skirtCount;
      return { geometry: geom, quadCount: totalQuads, triCount: totalQuads * 2, heightData };
    },

    /**
     * Exact blocky voxel merged-mesh builder ported from Terrain3D.draw_panda3d().
     * Maps Panda3D Z-up (x, y, z) -> Three.js Y-up (x, z, y).
     */
    _buildVoxelGeometry(terrain3d, filterFunc, tx = 0, tz = 0) {
      const THREE = global.THREE;
      const heightMap = terrain3d.heightMap;
      const rows = heightMap.length;
      const cols = rows > 0 ? heightMap[0].length : 0;
      const step = terrain3d.scale * 0.5;
      const [ox, oy, oz] = terrain3d.pos;

      const heights = new Float32Array(rows * cols);
      const colorsR = new Float32Array(rows * cols);
      const colorsG = new Float32Array(rows * cols);
      const colorsB = new Float32Array(rows * cols);
      const active = new Uint8Array(rows * cols);

      const rowDenom = Math.max(1, rows - 1);
      const colDenom = Math.max(1, cols - 1);

      for (let y = 0; y < rows; y++) {
        const wy = y * step + oy;
        const v = tz + y / rowDenom;
        const row = heightMap[y];
        for (let x = 0; x < cols; x++) {
          const wx = x * step + ox;
          const idx = y * cols + x;
          if (filterFunc && !filterFunc(terrain3d, [wx, wy])) {
            active[idx] = 0;
            continue;
          }
          active[idx] = 1;
          const u = tx + x / colDenom;
          const h = row[x];
          heights[idx] = Math.max(0, terrain3d.biome.heightTo3dAt(h, u, v));
          const [r, g, b] = terrain3d.biome.heightToColorAt(h, u, v);
          colorsR[idx] = r / 255.0;
          colorsG[idx] = g / 255.0;
          colorsB[idx] = b / 255.0;
        }
      }

      const rawNormH = new Float32Array(rows * cols);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          rawNormH[y * cols + x] = heightMap[y][x];
        }
      }

      const heightData = {
        rows,
        cols,
        step,
        ox,
        oy,
        oz,
        baseThickness: 0,
        heights,
        normHeights: rawNormH,
        active,
        biomeName: terrain3d.biome ? terrain3d.biome.name : "Default",
        biomeObj: terrain3d.biome,
        smooth: false,
      };

      // First pass: count quads so we can allocate exact typed arrays (fast & low GC)
      let quadCount = 0;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          if (!active[idx]) continue;
          quadCount++; // top face
          const hc = heights[idx];
          if (x === 0 || !active[idx - 1] || heights[idx - 1] < hc) quadCount++;
          if (x === cols - 1 || !active[idx + 1] || heights[idx + 1] < hc) quadCount++;
          if (y === 0 || !active[idx - cols] || heights[idx - cols] < hc) quadCount++;
          if (y === rows - 1 || !active[idx + cols] || heights[idx + cols] < hc) quadCount++;
        }
      }

      const positions = new Float32Array(quadCount * 4 * 3);
      const normals = new Float32Array(quadCount * 4 * 3);
      const colors = new Float32Array(quadCount * 4 * 3);
      const indices = new Uint32Array(quadCount * 6);

      let vPtr = 0;
      let iPtr = 0;
      let vIdx = 0;

      // Helper: convert Panda3D (px, py, pz) -> Three.js Y-up (px, pz, py)
      function addQuad(p0, p1, p2, p3, nx, ny, nz, cr, cg, cb) {
        const pts = [p0, p1, p2, p3];
        for (let k = 0; k < 4; k++) {
          const pt = pts[k];
          positions[vPtr] = pt[0];
          positions[vPtr + 1] = pt[2]; // Z -> Y up
          positions[vPtr + 2] = pt[1]; // Y -> Z depth

          normals[vPtr] = nx;
          normals[vPtr + 1] = nz;
          normals[vPtr + 2] = ny;

          colors[vPtr] = cr;
          colors[vPtr + 1] = cg;
          colors[vPtr + 2] = cb;
          vPtr += 3;
        }

        indices[iPtr++] = vIdx;
        indices[iPtr++] = vIdx + 1;
        indices[iPtr++] = vIdx + 2;
        indices[iPtr++] = vIdx;
        indices[iPtr++] = vIdx + 2;
        indices[iPtr++] = vIdx + 3;
        vIdx += 4;
      }

      for (let y = 0; y < rows; y++) {
        const y0 = y * step + oy;
        const y1 = y0 + step;
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          if (!active[idx]) continue;

          const x0 = x * step + ox;
          const x1 = x0 + step;
          const hCurr = heights[idx];
          const z1 = oz + hCurr * 0.5;
          const cr = colorsR[idx];
          const cg = colorsG[idx];
          const cb = colorsB[idx];

          // Top face (+Z in Panda3D -> +Y in Three.js)
          addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, cr, cg, cb);

          // -X side
          if (x === 0 || !active[idx - 1] || heights[idx - 1] < hCurr) {
            const zb = x === 0 || !active[idx - 1] ? oz : oz + heights[idx - 1] * 0.5;
            addQuad([x0, y1, zb], [x0, y0, zb], [x0, y0, z1], [x0, y1, z1], -1, 0, 0, cr, cg, cb);
          }

          // +X side
          if (x === cols - 1 || !active[idx + 1] || heights[idx + 1] < hCurr) {
            const zb = x === cols - 1 || !active[idx + 1] ? oz : oz + heights[idx + 1] * 0.5;
            addQuad([x1, y0, zb], [x1, y1, zb], [x1, y1, z1], [x1, y0, z1], 1, 0, 0, cr, cg, cb);
          }

          // -Y side
          if (y === 0 || !active[idx - cols] || heights[idx - cols] < hCurr) {
            const zb = y === 0 || !active[idx - cols] ? oz : oz + heights[idx - cols] * 0.5;
            addQuad([x0, y0, zb], [x1, y0, zb], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, cr, cg, cb);
          }

          // +Y side
          if (y === rows - 1 || !active[idx + cols] || heights[idx + cols] < hCurr) {
            const zb = y === rows - 1 || !active[idx + cols] ? oz : oz + heights[idx + cols] * 0.5;
            addQuad([x1, y1, zb], [x0, y1, zb], [x0, y1, z1], [x1, y1, z1], 0, 1, 0, cr, cg, cb);
          }
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geom.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geom.setIndex(new THREE.BufferAttribute(indices, 1));
      geom.computeBoundingSphere();

      return { geometry: geom, quadCount, triCount: quadCount * 2, heightData };
    }
  });
})(window);
