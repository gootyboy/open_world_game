/**
 * world_minimap_render.js
 * High-Detail 2048x1024 Satellite Topographic Earth Map Generator:
 * - Synthesizes crisp 3-octave fractal coastline & mountain ridge relief at full pixel resolution
 *   (completely eliminating 256x128 grid stair-stepping when zoomed in!)
 * - Adds directional NW relief hillshading, ocean continental-shelf bathymetry contours,
 *   anti-aliased bright shorelines, subtle lat/lon graticule, and crisp city & ocean labels.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function hash2(ix, iy) {
    let n = (ix * 374761393 + iy * 668265263) | 0;
    n = ((n ^ (n >>> 13)) * 1274126177) | 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function vnoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  function fbm3(u, v) {
    const x = u * 240;
    const y = v * 120;
    return (
      (vnoise(x, y) - 0.5) * 0.58 +
      (vnoise(x * 2.15, y * 2.15) - 0.5) * 0.28 +
      (vnoise(x * 4.4, y * 4.4) - 0.5) * 0.14
    );
  }

  function buildHighDetailEarthCanvas(rw) {
    const bw = 2048;
    const bh = 1024;
    const offCanvas = document.createElement("canvas");
    offCanvas.width = bw;
    offCanvas.height = bh;
    const octx = offCanvas.getContext("2d");
    const img = octx.createImageData(bw, bh);
    const data = img.data;
    const du = 1 / bw;
    const dv = 1 / bh;

    // Precompute high-res fractal-refined elevation field for razor-sharp coastlines & ridges
    const elevBuf = new Float32Array(bw * bh);
    for (let py = 0; py < bh; py++) {
      const vNorm = (py + 0.5) / bh;
      const rowOff = py * bw;
      for (let px = 0; px < bw; px++) {
        const uNorm = (px + 0.5) / bw;
        const baseE = rw._sampleGrid(rw.earthHeight, uNorm, vNorm);
        const n = fbm3(uNorm, vNorm);
        // Stronger fractal detail on mountains/hills, subtle organic micro-jaggedness along coastlines
        const amp = baseE >= 0.30 ? 0.036 + Math.max(0, baseE - 0.42) * 0.12 : 0.018;
        elevBuf[rowOff + px] = Math.max(0, Math.min(1, baseE + n * amp));
      }
    }

    for (let py = 0; py < bh; py++) {
      const vNorm = (py + 0.5) / bh;
      const lat = 90 - vNorm * 180;
      const vChunk = ((rw.originLatTopDeg - lat) / 180) * rw.worldChunksZ;
      const rowOff = py * bw;
      const nextRow = Math.min(bh - 1, py + 1) * bw;

      for (let px = 0; px < bw; px++) {
        const uNorm = (px + 0.5) / bw;
        const lon = -180 + uNorm * 360;
        const uChunk = ((lon - rw.originLonDeg) / 360) * rw.worldChunksX;
        const elev = elevBuf[rowOff + px];
        const eR = elevBuf[rowOff + ((px + 1) % bw)];
        const eD = elevBuf[nextRow + px];

        let [r, g, b] = rw.heightToColorAt(elev, uChunk, vChunk);
        const isLand = elev >= 0.30;

        if (isLand) {
          // Crisp NW-lit topographic hillshading + micro-texture relief
          const ex = eR - elev;
          const ey = eD - elev;
          const shade = Math.max(0.58, Math.min(1.42, 1.0 + (-ex * 16.5 - ey * 16.5)));
          r = Math.min(255, Math.trunc(r * shade));
          g = Math.min(255, Math.trunc(g * shade));
          b = Math.min(255, Math.trunc(b * shade));

          // Subtle topographic contour line every 0.12 elevation band
          if (Math.floor(elev * 14) !== Math.floor(eR * 14) || Math.floor(elev * 14) !== Math.floor(eD * 14)) {
            r = Math.trunc(r * 0.90);
            g = Math.trunc(g * 0.90);
            b = Math.trunc(b * 0.90);
          }

          // Razor-sharp coastal shoreline highlight
          if (eR < 0.30 || eD < 0.30) {
            r = Math.min(255, r + 42);
            g = Math.min(255, g + 46);
            b = Math.min(255, b + 36);
          }
        } else {
          // Rich ocean bathymetry (turquoise continental shelf -> deep sapphire abyss)
          const t = elev / 0.30;
          const shelf = t * t;
          r = Math.trunc(6 + shelf * 28);
          g = Math.trunc(24 + shelf * 78);
          b = Math.trunc(62 + shelf * 92);

          // Bathymetric depth contour lines
          if (Math.floor(t * 7) !== Math.floor((eR / 0.30) * 7) || Math.floor(t * 7) !== Math.floor((eD / 0.30) * 7)) {
            r += 6; g += 11; b += 15;
          }
          if (eR >= 0.30 || eD >= 0.30) {
            r = Math.min(255, r + 52);
            g = Math.min(255, g + 74);
            b = Math.min(255, b + 82);
          }
        }

        const off = (rowOff + px) * 4;
        data[off] = r;
        data[off + 1] = g;
        data[off + 2] = b;
        data[off + 3] = 255;
      }
    }

    octx.putImageData(img, 0, 0);

    // Subtle 15-degree latitude/longitude graticule lines
    octx.strokeStyle = "rgba(186, 230, 253, 0.08)";
    octx.lineWidth = 1;
    for (let lon = -165; lon <= 165; lon += 15) {
      const x = ((lon + 180) / 360) * bw;
      octx.beginPath(); octx.moveTo(x, 0); octx.lineTo(x, bh); octx.stroke();
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const y = ((90 - lat) / 180) * bh;
      octx.beginPath(); octx.moveTo(0, y); octx.lineTo(bw, y); octx.stroke();
    }

    // Crisp major city name labels directly on the high-res satellite atlas
    if (DS.GLOBAL_CITIES) {
      octx.font = "600 10px -apple-system, BlinkMacSystemFont, sans-serif";
      octx.textAlign = "left";
      octx.textBaseline = "middle";
      for (const [lon, lat, name, tier] of DS.GLOBAL_CITIES) {
        if (tier !== 1) continue;
        const x = ((lon + 180) / 360) * bw;
        const y = ((90 - lat) / 180) * bh;
        octx.fillStyle = "rgba(15, 23, 42, 0.72)";
        octx.fillText(name, x + 5, y + 1);
        octx.fillStyle = "rgba(241, 245, 249, 0.92)";
        octx.fillText(name, x + 4, y);
        octx.beginPath();
        octx.arc(x, y, 2.0, 0, Math.PI * 2);
        octx.fillStyle = "#fde047";
        octx.fill();
      }
    }

    return offCanvas;
  }

  const MAP_COUNTRY_LABELS = [
    ["USA", -98, 39], ["CANADA", -102, 58], ["MEXICO", -102, 23], ["BRAZIL", -52, -12],
    ["ARGENTINA", -65, -36], ["UK", -2, 54], ["FRANCE", 2, 46.5], ["GERMANY", 10.5, 51],
    ["SPAIN", -4, 40], ["ITALY", 12.5, 42.5], ["RUSSIA", 95, 62], ["EGYPT", 30, 26.5],
    ["NIGERIA", 8, 9], ["SOUTH AFRICA", 24, -29], ["SAUDI ARABIA", 45, 24], ["TURKEY", 35, 39],
    ["INDIA", 79, 22], ["CHINA", 104, 35], ["JAPAN", 138, 36], ["SOUTH KOREA", 127.8, 36.5],
    ["INDONESIA", 118, -2], ["AUSTRALIA", 134, -25], ["NEW ZEALAND", 172, -42],
    ["HAWAII", -157, 20.8], ["FIJI", 178, -17.5], ["TAHITI", -149.4, -17.6],
    ["SAMOA", -172, -13.8], ["PAPUA NEW GUINEA", 144, -6], ["GREENLAND", -42, 72],
  ];

  function drawFullMapPlaceLabels(ctx, toScreen, zoom, dpr, cw, ch, drawSelectableIcon) {
    ctx.save();
    // 1. Crisp Country Labels across the globe
    ctx.font = `700 ${Math.round(Math.min(13, 9.5 + zoom * 1.1) * dpr)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [label, lon, lat] of MAP_COUNTRY_LABELS) {
      const p = toScreen((lon + 180) / 360, (90 - lat) / 180);
      if (p.x < -40 || p.x > cw + 40 || p.y < -20 || p.y > ch + 20) continue;
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.fillText(label, p.x + 1 * dpr, p.y + 1 * dpr);
      ctx.fillStyle = "rgba(226, 232, 240, 0.82)";
      ctx.fillText(label, p.x, p.y);
    }

    // 2. Real-Life City Labels & clickable City dots (Tier-1 always visible; Tier-2 when zoomed >= 1.5x; skip nuked cities!)
    if (DS.GLOBAL_CITIES) {
      const isNukedPt = (cLon, cLat) => {
        if (!DS.nukedZones || DS.nukedZones.length === 0) return false;
        for (let i = 0; i < DS.nukedZones.length; i++) {
          const z = DS.nukedZones[i];
          let dLon = Math.abs(cLon - z.lon);
          if (dLon > 180) dLon = 360 - dLon;
          if (Math.hypot(dLon, cLat - z.lat) <= z.radiusDeg) return true;
        }
        return false;
      };
      ctx.font = `600 ${Math.round(Math.min(12, 8.5 + zoom * 0.9) * dpr)}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = "left";
      const destCities = DS._activeCities && DS._activeCities.destroyedCityKeys ? DS._activeCities.destroyedCityKeys : null;
      for (const [lon, lat, name, tier] of DS.GLOBAL_CITIES) {
        if (isNukedPt(lon, lat) || (destCities && destCities.has(name))) continue;
        if (tier > 1 && zoom < 1.5) continue;
        const p = toScreen((lon + 180) / 360, (90 - lat) / 180);
        if (p.x < -40 || p.x > cw + 40 || p.y < -20 || p.y > ch + 20) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = "#fde047";
        ctx.fill();
        ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
        ctx.fillText(name, p.x + 5 * dpr, p.y + 1 * dpr);
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(name, p.x + 4 * dpr, p.y);
        if (drawSelectableIcon && zoom >= 1.4) {
          drawSelectableIcon((lon + 180) / 360, (90 - lat) / 180, "🏙️", 12, {
            key: `gcity_${lon}_${lat}`,
            lon,
            lat,
            name: `${name} (City)`,
          });
        }
      }
    }

    // 3. Exclusive Wasteland Legendary Vehicle Drops (☢️ markers + live 5:00 countdown — No Fast Travel!)
    if (drawSelectableIcon && DS.wastelandDrops && Array.isArray(DS.wastelandDrops.drops)) {
      const nowMs = Date.now();
      for (const d of DS.wastelandDrops.drops) {
        if (!d || d.claimed) continue;
        const remSec = d.expiresMs ? Math.max(0, Math.ceil((d.expiresMs - nowMs) / 1000)) : 0;
        const tStr = `${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, "0")}`;
        drawSelectableIcon((d.lon + 180) / 360, (90 - d.lat) / 180, "☢️", 18, {
          key: `spec_rad_${d.id}`,
          lon: d.lon,
          lat: d.lat,
          name: `Wasteland Exclusive: ${d.label} (${tStr} left!)`,
        });
        const p = toScreen((d.lon + 180) / 360, (90 - d.lat) / 180);
        ctx.font = `bold ${Math.round(10 * dpr)}px ui-monospace, monospace`;
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
        ctx.fillText(tStr, p.x + 1, p.y + 17 * dpr + 1);
        ctx.fillStyle = "#4ade80";
        ctx.fillText(tStr, p.x, p.y + 17 * dpr);
      }
      if (Array.isArray(DS.wastelandDrops.cores)) {
        for (const c of DS.wastelandDrops.cores) {
          if (!c || c.collected) continue;
          drawSelectableIcon((c.lon + 180) / 360, (90 - c.lat) / 180, c.coreType === "plutonium" ? "🔵" : "🟢", 13, {
            key: `spec_core_${c.zoneId}_${c.id}`,
            lon: c.lon,
            lat: c.lat,
            name: `${c.label} (Sell ${c.value.toLocaleString()} 🪙 or Enhance Vehicle!)`,
          });
        }
      }
    }
    ctx.restore();
  }

  DS.buildHighDetailEarthCanvas = buildHighDetailEarthCanvas;
  DS.drawFullMapPlaceLabels = drawFullMapPlaceLabels;
})(window);
