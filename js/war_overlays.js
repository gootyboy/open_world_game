/**
 * war_overlays.js
 * Pixel-exact coastline-accurate red war-zone overlay canvas generators for
 * single-country wars and Full World War (extracted from war_zones.js).
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function formatWarTime(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  /**
   * Builds a pixel-exact coastline-accurate red overlay canvas (512x256) matching the EXACT
   * shape & coastline of the two warring countries on Earth's heightmap.
   */
  function buildExactCountryWarOverlay(boxA, boxB) {
    const rw = DS.REAL_WORLD_BIOME;
    const getCountry = DS.getCountryAtLonLat;
    if (!rw || !getCountry || typeof document === "undefined") {
      return {
        overlayCanvas: null,
        centerA: { lon: (boxA[1] + boxA[2]) * 0.5, lat: (boxA[3] + boxA[4]) * 0.5 },
        centerB: { lon: (boxB[1] + boxB[2]) * 0.5, lat: (boxB[3] + boxB[4]) * 0.5 },
      };
    }
    rw._ensureBaked();

    const W = 1024;
    const H = 512;
    const mask = new Uint8Array(W * H);
    const nameA = boxA[0];
    const nameB = boxB[0];

    let sumLonA = 0, sumLatA = 0, cntA = 0;
    let sumLonB = 0, sumLatB = 0, cntB = 0;

    const scanBox = (box, tag) => {
      const [, lon0, lon1, lat0, lat1] = box;
      const px0 = Math.max(0, Math.floor(((lon0 + 180) / 360) * W) - 1);
      const px1 = Math.min(W - 1, Math.ceil(((lon1 + 180) / 360) * W) + 1);
      const py0 = Math.max(0, Math.floor(((90 - lat1) / 180) * H) - 1);
      const py1 = Math.min(H - 1, Math.ceil(((90 - lat0) / 180) * H) + 1);
      const targetName = tag === 1 ? nameA : nameB;

      for (let py = py0; py <= py1; py++) {
        const vNorm = (py + 0.5) / H;
        const lat = 90 - vNorm * 180;
        for (let px = px0; px <= px1; px++) {
          const uNorm = (px + 0.5) / W;
          const lon = -180 + uNorm * 360;
          if (rw._sampleGrid(rw.earthHeight, uNorm, vNorm) < 0.30) continue;
          if (getCountry(lon, lat) !== targetName) continue;
          mask[py * W + px] = tag;
          if (tag === 1) { sumLonA += lon; sumLatA += lat; cntA++; }
          else { sumLonB += lon; sumLatB += lat; cntB++; }
        }
      }
    };

    scanBox(boxA, 1);
    scanBox(boxB, 2);

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(W, H);
    const data = img.data;

    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const idx = py * W + px;
        const tag = mask[idx];
        if (!tag) continue;
        const isEdge =
          px === 0 || px === W - 1 || py === 0 || py === H - 1 ||
          mask[idx - 1] !== tag || mask[idx + 1] !== tag ||
          mask[idx - W] !== tag || mask[idx + W] !== tag;
        const off = idx * 4;
        data[off] = isEdge ? 255 : 239;
        data[off + 1] = isEdge ? 85 : 44;
        data[off + 2] = isEdge ? 85 : 44;
        data[off + 3] = isEdge ? 240 : 128;
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      overlayCanvas: canvas,
      centerA: cntA > 0 ? { lon: sumLonA / cntA, lat: sumLatA / cntA } : { lon: (boxA[1] + boxA[2]) * 0.5, lat: (boxA[3] + boxA[4]) * 0.5 },
      centerB: cntB > 0 ? { lon: sumLonB / cntB, lat: sumLatB / cntB } : { lon: (boxB[1] + boxB[2]) * 0.5, lat: (boxB[3] + boxB[4]) * 0.5 },
    };
  }

  function isCountryNuked(box) {
    if (!box || !DS.nukedZones || DS.nukedZones.length === 0) return false;
    const lon0 = box[1], lon1 = box[2], lat0 = box[3], lat1 = box[4];
    for (let i = 0; i < DS.nukedZones.length; i++) {
      const z = DS.nukedZones[i];
      // Closest point inside country bounding box to nuke center (catches BOTH full & partial detonation!)
      let nearLon = Math.max(lon0, Math.min(lon1, z.lon));
      if (Math.abs(z.lon - nearLon) > 180) {
        const altLon = z.lon > 0 ? z.lon - 360 : z.lon + 360;
        nearLon = Math.max(lon0, Math.min(lon1, altLon));
      }
      const nearLat = Math.max(lat0, Math.min(lat1, z.lat));
      let dLon = Math.abs(nearLon - z.lon);
      if (dLon > 180) dLon = 360 - dLon;
      if (Math.hypot(dLon, nearLat - z.lat) <= z.radiusDeg) return true;
    }
    return false;
  }

  function isLonLatInNukedZone(lon, lat) {
    if (!DS.nukedZones || DS.nukedZones.length === 0) return false;
    for (let i = 0; i < DS.nukedZones.length; i++) {
      const z = DS.nukedZones[i];
      let dLon = Math.abs(lon - z.lon);
      if (dLon > 180) dLon = 360 - dLon;
      if (Math.hypot(dLon, lat - z.lat) <= z.radiusDeg) return true;
    }
    const boxes = DS.COUNTRY_BOXES || [];
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (lon >= b[1] && lon <= b[2] && lat >= b[3] && lat <= b[4] && isCountryNuked(b)) return true;
    }
    return false;
  }

  /**
   * Builds a global coastline-exact red overlay covering EVERY non-nuked country on Earth (excluding Antarctica).
   */
  function buildFullWorldWarOverlay() {
    const rw = DS.REAL_WORLD_BIOME;
    if (!rw || typeof document === "undefined") return null;
    rw._ensureBaked();
    const W = 1024;
    const H = 512;
    const mask = new Uint8Array(W * H);
    for (let py = 0; py < H; py++) {
      const vNorm = (py + 0.5) / H;
      const lat = 90 - vNorm * 180;
      if (lat < -62) continue;
      for (let px = 0; px < W; px++) {
        const uNorm = (px + 0.5) / W;
        const lon = uNorm * 360 - 180;
        if (isLonLatInNukedZone(lon, lat)) continue;
        if (rw._sampleGrid(rw.earthHeight, uNorm, vNorm) >= 0.30) {
          mask[py * W + px] = 1;
        }
      }
    }
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(W, H);
    const data = img.data;
    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const idx = py * W + px;
        if (!mask[idx]) continue;
        const isEdge =
          px === 0 || px === W - 1 || py === 0 || py === H - 1 ||
          !mask[idx - 1] || !mask[idx + 1] || !mask[idx - W] || !mask[idx + W];
        const off = idx * 4;
        data[off] = isEdge ? 255 : 239;
        data[off + 1] = isEdge ? 85 : 36;
        data[off + 2] = isEdge ? 85 : 36;
        data[off + 3] = isEdge ? 240 : 126;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  DS.formatWarTime = formatWarTime;
  DS.isCountryNuked = isCountryNuked;
  DS.isLonLatInNukedZone = isLonLatInNukedZone;
  DS.buildExactCountryWarOverlay = buildExactCountryWarOverlay;
  DS.buildFullWorldWarOverlay = buildFullWorldWarOverlay;
})(window);
