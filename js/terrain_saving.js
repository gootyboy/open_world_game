/**
 * terrain_saving.js
 * Client-side exporters for PNG, STL, and OBJ+MTL (no server required).
 *
 * Guarantees NO FLOATING REGIONS for STL and OBJ exports:
 * 1. 4-neighbor connected-component flood-fill retains only the largest connected region,
 *    eliminating any detached islands produced by shape filters (e.g. Mandelbrot tendrils).
 * 2. Solid minimum base thickness (baseThickness > 0) ensures zero-height cells never
 *    create holes or disconnect adjacent columns.
 * 3. Gapless, edge-aligned, watertight surface shell with bottom faces and culled internal walls.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 250);
  }

  /**
   * Keeps only the largest 4-connected component in a boolean 2D grid.
   * Returns { active, keptCount, prunedCount, componentCount }.
   */
  function keepLargestConnectedComponent(active, rows, cols) {
    const visited = new Uint8Array(rows * cols);
    let bestComponent = null;
    let totalActive = 0;
    let componentCount = 0;

    const queue = new Int32Array(rows * cols);

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        if (!active[idx] || visited[idx]) continue;

        componentCount++;
        let head = 0;
        let tail = 0;
        queue[tail++] = idx;
        visited[idx] = 1;

        while (head < tail) {
          const curr = queue[head++];
          const cy = Math.floor(curr / cols);
          const cx = curr - cy * cols;

          // 4-connected neighbors (shared edges guarantee manifold connectivity)
          if (cx > 0) {
            const n = curr - 1;
            if (active[n] && !visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
          if (cx + 1 < cols) {
            const n = curr + 1;
            if (active[n] && !visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
          if (cy > 0) {
            const n = curr - cols;
            if (active[n] && !visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
          if (cy + 1 < rows) {
            const n = curr + cols;
            if (active[n] && !visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
        }

        totalActive += tail;
        if (!bestComponent || tail > bestComponent.length) {
          bestComponent = queue.slice(0, tail);
        }
      }
    }

    const cleaned = new Uint8Array(rows * cols);
    if (bestComponent) {
      for (let i = 0; i < bestComponent.length; i++) {
        cleaned[bestComponent[i]] = 1;
      }
    }

    const keptCount = bestComponent ? bestComponent.length : 0;
    return {
      active: cleaned,
      keptCount,
      prunedCount: totalActive - keptCount,
      componentCount,
    };
  }

  /**
   * Builds a guaranteed-connected, watertight, no-floating-regions quad mesh
   * from a Terrain3D-like object.
   */
  function buildConnectedExportMesh(terrainObj, filterFunc) {
    const heightMap = terrainObj.heightMap;
    const rows = heightMap.length;
    const cols = rows > 0 ? heightMap[0].length : 0;
    const step = terrainObj.scale * 0.5;
    const [ox, oy, oz] = terrainObj.pos;
    // Strictly positive solid base thickness so h == 0 cells never split the mesh
    const baseThickness = Math.max(0.25, step * 0.5);

    const rawActive = new Uint8Array(rows * cols);
    const zTops = new Float32Array(rows * cols);
    const colors = new Array(rows * cols);

    const rowDenom = Math.max(1, rows - 1);
    const colDenom = Math.max(1, cols - 1);

    for (let y = 0; y < rows; y++) {
      const wy = y * step + oy;
      const v = y / rowDenom;
      const row = heightMap[y];
      for (let x = 0; x < cols; x++) {
        const wx = x * step + ox;
        const idx = y * cols + x;
        if (filterFunc && !filterFunc(terrainObj, [wx, wy])) {
          rawActive[idx] = 0;
          continue;
        }
        rawActive[idx] = 1;
        const u = x / colDenom;
        const h = row[x];
        const h3d = Math.max(0, terrainObj.biome.heightTo3dAt(h, u, v));
        zTops[idx] = oz + baseThickness + h3d * 0.5;
        colors[idx] = terrainObj.biome.heightToColorAt(h, u, v);
      }
    }

    // Eliminate any floating / disconnected regions
    const { active, keptCount, prunedCount, componentCount } = keepLargestConnectedComponent(
      rawActive,
      rows,
      cols
    );

    // Emit watertight quads: top (+Z), bottom (-Z), and visible side walls
    const quads = [];

    for (let y = 0; y < rows; y++) {
      const y0 = y * step + oy;
      const y1 = y0 + step;
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        if (!active[idx]) continue;

        const x0 = x * step + ox;
        const x1 = x0 + step;
        const z0 = oz;
        const z1 = zTops[idx];
        const col = colors[idx];

        // Top face (+Z)
        quads.push({
          n: [0, 0, 1],
          p: [
            [x0, y0, z1],
            [x1, y0, z1],
            [x1, y1, z1],
            [x0, y1, z1],
          ],
          c: col,
        });

        // Bottom face (-Z) for a closed, watertight solid base
        quads.push({
          n: [0, 0, -1],
          p: [
            [x0, y1, z0],
            [x1, y1, z0],
            [x1, y0, z0],
            [x0, y0, z0],
          ],
          c: col,
        });

        // -X side face
        const leftIdx = x > 0 ? idx - 1 : -1;
        if (leftIdx === -1 || !active[leftIdx] || zTops[leftIdx] < z1) {
          const zb = leftIdx === -1 || !active[leftIdx] ? z0 : zTops[leftIdx];
          quads.push({
            n: [-1, 0, 0],
            p: [
              [x0, y1, zb],
              [x0, y0, zb],
              [x0, y0, z1],
              [x0, y1, z1],
            ],
            c: col,
          });
        }

        // +X side face
        const rightIdx = x + 1 < cols ? idx + 1 : -1;
        if (rightIdx === -1 || !active[rightIdx] || zTops[rightIdx] < z1) {
          const zb = rightIdx === -1 || !active[rightIdx] ? z0 : zTops[rightIdx];
          quads.push({
            n: [1, 0, 0],
            p: [
              [x1, y0, zb],
              [x1, y1, zb],
              [x1, y1, z1],
              [x1, y0, z1],
            ],
            c: col,
          });
        }

        // -Y side face
        const downIdx = y > 0 ? idx - cols : -1;
        if (downIdx === -1 || !active[downIdx] || zTops[downIdx] < z1) {
          const zb = downIdx === -1 || !active[downIdx] ? z0 : zTops[downIdx];
          quads.push({
            n: [0, -1, 0],
            p: [
              [x0, y0, zb],
              [x1, y0, zb],
              [x1, y0, z1],
              [x0, y0, z1],
            ],
            c: col,
          });
        }

        // +Y side face
        const upIdx = y + 1 < rows ? idx + cols : -1;
        if (upIdx === -1 || !active[upIdx] || zTops[upIdx] < z1) {
          const zb = upIdx === -1 || !active[upIdx] ? z0 : zTops[upIdx];
          quads.push({
            n: [0, 1, 0],
            p: [
              [x1, y1, zb],
              [x0, y1, zb],
              [x0, y1, z1],
              [x1, y1, z1],
            ],
            c: col,
          });
        }
      }
    }

    return { quads, keptCount, prunedCount, componentCount };
  }

  /**
   * Saves 2D terrain as a PNG image.
   */
  function saveAsImg(size, scale, heights, biomeObj, filename = "terrain.png", filterFunc = null, terrainObj = null) {
    const imgWidth = size * scale;
    const imgHeight = size * scale;
    const canvas = document.createElement("canvas");
    canvas.width = imgWidth;
    canvas.height = imgHeight;
    const ctx = canvas.getContext("2d");

    // Transparent background for filtered shapes
    ctx.clearRect(0, 0, imgWidth, imgHeight);
    const imgData = ctx.createImageData(imgWidth, imgHeight);
    const data = imgData.data;

    const filterTarget = terrainObj || { size, scale, pos: [0, 0] };

    const denom = Math.max(1, size - 1);
    for (let y = 0; y < size; y++) {
      const row = heights[y];
      const v = y / denom;
      for (let x = 0; x < size; x++) {
        if (filterFunc && !filterFunc(filterTarget, [x, y])) {
          continue;
        }
        const rgb = biomeObj.heightToColorAt(row[x], x / denom, v);
        const r = Math.max(0, Math.min(255, Math.trunc(rgb[0])));
        const g = Math.max(0, Math.min(255, Math.trunc(rgb[1])));
        const b = Math.max(0, Math.min(255, Math.trunc(rgb[2])));

        for (let dy = 0; dy < scale; dy++) {
          const py = y * scale + dy;
          for (let dx = 0; dx < scale; dx++) {
            const px = x * scale + dx;
            const offset = (py * imgWidth + px) * 4;
            data[offset] = r;
            data[offset + 1] = g;
            data[offset + 2] = b;
            data[offset + 3] = 255;
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) triggerDownload(blob, filename);
    }, "image/png");
  }

  function computeTriNormal(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  /**
   * Builds a guaranteed-connected, watertight, smooth triangulated mesh with zero floating regions.
   * Returns { tris: [{ n, a, b, c, color }], keptCount, prunedCount, componentCount }.
   */
  function buildConnectedSmoothExportMesh(terrainObj, filterFunc, smoothPasses = 1) {
    const heightMap = terrainObj.heightMap;
    const rows = heightMap.length;
    const cols = rows > 0 ? heightMap[0].length : 0;
    const step = terrainObj.scale * 0.5;
    const [ox, oy, oz] = terrainObj.pos;
    const baseThickness = Math.max(0.25, step * 0.5);

    const rawActive = new Uint8Array(rows * cols);
    const rawHeights = new Float32Array(rows * cols);
    const colors = new Array(rows * cols);

    const rowDenom = Math.max(1, rows - 1);
    const colDenom = Math.max(1, cols - 1);

    for (let y = 0; y < rows; y++) {
      const wy = y * step + oy;
      const v = y / rowDenom;
      const row = heightMap[y];
      for (let x = 0; x < cols; x++) {
        const wx = x * step + ox;
        const idx = y * cols + x;
        if (filterFunc && !filterFunc(terrainObj, [wx, wy])) {
          rawActive[idx] = 0;
          continue;
        }
        rawActive[idx] = 1;
        const u = x / colDenom;
        const h = row[x];
        rawHeights[idx] = Math.max(0, terrainObj.biome.heightTo3dAt(h, u, v));
        colors[idx] = terrainObj.biome.heightToColorAt(h, u, v);
      }
    }

    const smoothed = DS.smoothHeightField
      ? DS.smoothHeightField(rawHeights, rawActive, rows, cols, smoothPasses)
      : rawHeights;

    const qRows = Math.max(0, rows - 1);
    const qCols = Math.max(0, cols - 1);
    const rawQuads = new Uint8Array(qRows * qCols);

    for (let y = 0; y < qRows; y++) {
      for (let x = 0; x < qCols; x++) {
        const i00 = y * cols + x;
        if (rawActive[i00] && rawActive[i00 + 1] && rawActive[i00 + cols] && rawActive[i00 + cols + 1]) {
          rawQuads[y * qCols + x] = 1;
        }
      }
    }

    const { active: activeQuad, keptCount, prunedCount, componentCount } =
      keepLargestConnectedComponent(rawQuads, qRows, qCols);

    const tris = [];

    function topPt(x, y) {
      const idx = y * cols + x;
      return [x * step + ox, y * step + oy, oz + baseThickness + smoothed[idx] * 0.5];
    }

    function botPt(x, y) {
      return [x * step + ox, y * step + oy, oz];
    }

    function pushTri(a, b, c, color) {
      tris.push({ n: computeTriNormal(a, b, c), a, b, c, color });
    }

    for (let y = 0; y < qRows; y++) {
      for (let x = 0; x < qCols; x++) {
        const qi = y * qCols + x;
        if (!activeQuad[qi]) continue;

        const col = colors[y * cols + x];
        const t00 = topPt(x, y);
        const t10 = topPt(x + 1, y);
        const t11 = topPt(x + 1, y + 1);
        const t01 = topPt(x, y + 1);

        // Smooth top surface (+Z outward)
        pushTri(t00, t10, t11, col);
        pushTri(t00, t11, t01, col);

        // Flat solid bottom (-Z outward)
        const b00 = botPt(x, y);
        const b10 = botPt(x + 1, y);
        const b11 = botPt(x + 1, y + 1);
        const b01 = botPt(x, y + 1);
        pushTri(b00, b11, b10, col);
        pushTri(b00, b01, b11, col);

        // Outer vertical skirt edges (watertight closure)
        if (y === 0 || !activeQuad[qi - qCols]) {
          pushTri(b00, b10, t10, col);
          pushTri(b00, t10, t00, col);
        }
        if (y === qRows - 1 || !activeQuad[qi + qCols]) {
          pushTri(b11, b01, t01, col);
          pushTri(b11, t01, t11, col);
        }
        if (x === 0 || !activeQuad[qi - 1]) {
          pushTri(b01, b00, t00, col);
          pushTri(b01, t00, t01, col);
        }
        if (x === qCols - 1 || !activeQuad[qi + 1]) {
          pushTri(b10, b11, t11, col);
          pushTri(b10, t11, t10, col);
        }
      }
    }

    return { tris, keptCount, prunedCount, componentCount };
  }

  /**
   * Saves 3D terrain as a Binary STL file with zero floating regions.
   */
  function saveAsStl(terrainObj, filename = "terrain3d.stl", filterFunc = null, options = {}) {
    const smooth = options.smooth !== undefined ? options.smooth : true;
    const smoothPasses = options.smoothPasses !== undefined ? options.smoothPasses : 1;

    let tris = null;
    let keptCount = 0;
    let prunedCount = 0;
    let componentCount = 0;

    if (smooth) {
      const res = buildConnectedSmoothExportMesh(terrainObj, filterFunc, smoothPasses);
      tris = res.tris;
      keptCount = res.keptCount;
      prunedCount = res.prunedCount;
      componentCount = res.componentCount;
    } else {
      const res = buildConnectedExportMesh(terrainObj, filterFunc);
      keptCount = res.keptCount;
      prunedCount = res.prunedCount;
      componentCount = res.componentCount;
      tris = [];
      for (let i = 0; i < res.quads.length; i++) {
        const q = res.quads[i];
        tris.push({ n: q.n, a: q.p[0], b: q.p[1], c: q.p[2], color: q.c });
        tris.push({ n: q.n, a: q.p[0], b: q.p[2], c: q.p[3], color: q.c });
      }
    }

    const triCount = tris.length;
    const buffer = new ArrayBuffer(84 + triCount * 50);
    const view = new DataView(buffer);

    // 80-byte ASCII header
    const header = "DiamondSquare Web STL (Connected Solid - No Floating Regions)";
    for (let i = 0; i < header.length && i < 80; i++) {
      view.setUint8(i, header.charCodeAt(i));
    }

    view.setUint32(80, triCount, true);

    let offset = 84;
    for (let i = 0; i < triCount; i++) {
      const t = tris[i];
      view.setFloat32(offset, t.n[0], true);
      view.setFloat32(offset + 4, t.n[1], true);
      view.setFloat32(offset + 8, t.n[2], true);

      view.setFloat32(offset + 12, t.a[0], true);
      view.setFloat32(offset + 16, t.a[1], true);
      view.setFloat32(offset + 20, t.a[2], true);

      view.setFloat32(offset + 24, t.b[0], true);
      view.setFloat32(offset + 28, t.b[1], true);
      view.setFloat32(offset + 32, t.b[2], true);

      view.setFloat32(offset + 36, t.c[0], true);
      view.setFloat32(offset + 40, t.c[1], true);
      view.setFloat32(offset + 44, t.c[2], true);

      view.setUint16(offset + 48, 0, true);
      offset += 50;
    }

    const blob = new Blob([buffer], { type: "application/octet-stream" });
    triggerDownload(blob, filename.endsWith(".stl") ? filename : `${filename}.stl`);

    return { triCount, keptCount, prunedCount, componentCount };
  }

  /**
   * Saves 3D terrain as colored OBJ + MTL files with zero floating regions.
   */
  function saveAsObj(terrainObj, filename = "terrain3d.obj", filterFunc = null, options = {}) {
    const smooth = options.smooth !== undefined ? options.smooth : true;
    const smoothPasses = options.smoothPasses !== undefined ? options.smoothPasses : 1;

    const baseName = filename.replace(/\.(obj|mtl|stl)$/i, "");
    const objFilename = `${baseName}.obj`;
    const mtlFilename = `${baseName}.mtl`;

    const usedColors = new Map();
    const vertexLines = [];
    const faceChunks = [];

    let vIdx = 1;
    let currentMat = null;
    let faceCount = 0;
    let keptCount = 0;
    let prunedCount = 0;
    let componentCount = 0;

    function getMatKey(col) {
      const r = Math.max(0, Math.min(255, Math.trunc(col[0])));
      const g = Math.max(0, Math.min(255, Math.trunc(col[1])));
      const b = Math.max(0, Math.min(255, Math.trunc(col[2])));
      const matKey = `mat_${r}_${g}_${b}`;
      if (!usedColors.has(matKey)) {
        usedColors.set(matKey, [r / 255, g / 255, b / 255]);
      }
      return matKey;
    }

    if (smooth) {
      const res = buildConnectedSmoothExportMesh(terrainObj, filterFunc, smoothPasses);
      keptCount = res.keptCount;
      prunedCount = res.prunedCount;
      componentCount = res.componentCount;
      faceCount = res.tris.length;

      for (let i = 0; i < res.tris.length; i++) {
        const t = res.tris[i];
        const matKey = getMatKey(t.color);
        vertexLines.push(`v ${t.a[0].toFixed(4)} ${t.a[1].toFixed(4)} ${t.a[2].toFixed(4)}`);
        vertexLines.push(`v ${t.b[0].toFixed(4)} ${t.b[1].toFixed(4)} ${t.b[2].toFixed(4)}`);
        vertexLines.push(`v ${t.c[0].toFixed(4)} ${t.c[1].toFixed(4)} ${t.c[2].toFixed(4)}`);

        if (matKey !== currentMat) {
          faceChunks.push(`usemtl ${matKey}`);
          currentMat = matKey;
        }
        faceChunks.push(`f ${vIdx} ${vIdx + 1} ${vIdx + 2}`);
        vIdx += 3;
      }
    } else {
      const res = buildConnectedExportMesh(terrainObj, filterFunc);
      keptCount = res.keptCount;
      prunedCount = res.prunedCount;
      componentCount = res.componentCount;
      faceCount = res.quads.length;

      for (let i = 0; i < res.quads.length; i++) {
        const q = res.quads[i];
        const matKey = getMatKey(q.c);

        for (let k = 0; k < 4; k++) {
          const pt = q.p[k];
          vertexLines.push(`v ${pt[0].toFixed(4)} ${pt[1].toFixed(4)} ${pt[2].toFixed(4)}`);
        }

        if (matKey !== currentMat) {
          faceChunks.push(`usemtl ${matKey}`);
          currentMat = matKey;
        }

        faceChunks.push(`f ${vIdx} ${vIdx + 1} ${vIdx + 2} ${vIdx + 3}`);
        vIdx += 4;
      }
    }

    const mtlLines = ["# Terrain Biome Materials (No Floating Regions)", ""];
    for (const [matName, rgb] of usedColors.entries()) {
      mtlLines.push(`newmtl ${matName}`);
      mtlLines.push(`Kd ${rgb[0].toFixed(4)} ${rgb[1].toFixed(4)} ${rgb[2].toFixed(4)}`);
      mtlLines.push(`Ka ${(rgb[0] * 0.2).toFixed(4)} ${(rgb[1] * 0.2).toFixed(4)} ${(rgb[2] * 0.2).toFixed(4)}`);
      mtlLines.push("Illum 2");
      mtlLines.push("");
    }

    const objContent =
      `# Terrain 3D Mesh Export (Connected Solid - No Floating Regions)\n` +
      `mtllib ${mtlFilename}\n\n` +
      vertexLines.join("\n") +
      "\n\n" +
      faceChunks.join("\n") +
      "\n";

    const mtlContent = mtlLines.join("\n");

    triggerDownload(new Blob([mtlContent], { type: "text/plain" }), mtlFilename);
    setTimeout(() => {
      triggerDownload(new Blob([objContent], { type: "text/plain" }), objFilename);
    }, 150);

    return { quadCount: faceCount, keptCount, prunedCount, componentCount };
  }

  DS.TerrainSaving = {
    saveAsImg,
    saveAsStl,
    saveAsObj,
    keepLargestConnectedComponent,
    buildConnectedExportMesh,
    buildConnectedSmoothExportMesh,
  };
})(window);
