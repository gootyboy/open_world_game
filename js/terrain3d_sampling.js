/**
 * terrain3d_sampling.js
 * Exact world-space height, fluid (water/lava), wind-fetch wave, and rendered-surface
 * samplers for Terrain3DView across unique infinite chunks and single/filtered terrains.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  Object.assign(DS.Terrain3DView.prototype, {
    setGameWorldEnabled(enabled) {
      this._gameWorldEnabled = Boolean(enabled);
      const groups = [
        this.airports, this.seaports, this.beacons, this.warZones, this.warVehicles,
        this.warObjectives, this.warships, this.warAirbase, this.cities, this.landmarks,
        this.nukes, this.nukes && this.nukes.wastelandDrops, this.nukes && this.nukes.wastelandHazards, this.gps,
      ];
      for (const sys of groups) {
        if (sys && sys.group) sys.group.visible = this._gameWorldEnabled;
      }
      if (this.airports && this.airports.setEnabled) this.airports.setEnabled(this._gameWorldEnabled);
      if (this.warZones && this.warZones.setEnabled) this.warZones.setEnabled(this._gameWorldEnabled);
      if (this.cities) this.cities.enabled = this._gameWorldEnabled;
      if (this.landmarks) this.landmarks.enabled = this._gameWorldEnabled;
      if (!this._gameWorldEnabled && this.smoothMaterial && this.smoothMaterial.uniforms) {
        const u = this.smoothMaterial.uniforms;
        if (u.uNukeZone) u.uNukeZone.value.set(0, 0, 1, 0);
        if (u.uFogNear) u.uFogNear.value = 120.0;
        if (u.uFogFar) u.uFogFar.value = 160.0;
        if (this.updateSun) this.updateSun();
      }
    },

    setPauseReason(reason, active) {
      if (!this._pauseReasons) this._pauseReasons = new Set();
      const wasPaused = this._pauseReasons.size > 0;
      if (active) this._pauseReasons.add(reason);
      else this._pauseReasons.delete(reason);
      const isPaused = this._pauseReasons.size > 0;
      if (!wasPaused && isPaused) {
        this._pauseStartMs = Date.now();
      } else if (wasPaused && !isPaused && this._pauseStartMs) {
        const pausedMs = Math.max(0, Date.now() - this._pauseStartMs);
        this._pauseStartMs = 0;
        if (this.warZones && this.warZones.wars) {
          for (const w of this.warZones.wars) {
            w.startMs += pausedMs;
            w.endMs += pausedMs;
          }
        }
        if (DS.wastelandDrops && Array.isArray(DS.wastelandDrops.drops)) {
          for (const d of DS.wastelandDrops.drops) {
            if (d.expiresMs) d.expiresMs += pausedMs;
          }
        }
      }
      this._gamePaused = isPaused;
      return isPaused;
    },

    _resolveChunkAndLocal(wx, wz) {
      if (this._isActiveInfinite && this._tileSpan > 0) {
        const span = this._tileSpan;
        const tx = Math.round(wx / span);
        const tz = Math.round(wz / span);
        const chunk = this._ensureChunk(tx, tz);
        if (!chunk || !chunk.heightData) return null;
        return { hd: chunk.heightData, lx: wx - tx * span, lz: wz - tz * span, tx, tz };
      }
      if (!this._heightData) return null;
      return { hd: this._heightData, lx: wx, lz: wz, tx: 0, tz: 0 };
    },

    /**
     * Samples the exact base 3D terrain elevation Y at any world (wx, wz).
     */
    sampleWorldHeight(wx, wz) {
      const resolved = this._resolveChunkAndLocal(wx, wz);
      if (!resolved) return null;

      const { hd, lx, lz } = resolved;
      const { rows, cols, step, ox, oy, oz, baseThickness, heights, active, smooth } = hd;

      const fx = (lx - ox) / step;
      const fy = (lz - oy) / step;

      if (!smooth) {
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        if (ix < 0 || iy < 0 || ix >= cols || iy >= rows) return null;
        const idx = iy * cols + ix;
        if (!active[idx]) return null;
        return oz + heights[idx] * 0.5;
      }

      if (fx < -0.01 || fy < -0.01 || fx > cols - 0.99 || fy > rows - 0.99) return null;

      const cFx = Math.max(0, Math.min(cols - 1, fx));
      const cFy = Math.max(0, Math.min(rows - 1, fy));
      const x0 = Math.min(cols - 2, Math.max(0, Math.floor(cFx)));
      const y0 = Math.min(rows - 2, Math.max(0, Math.floor(cFy)));
      const u = Math.max(0, Math.min(1, cFx - x0));
      const v = Math.max(0, Math.min(1, cFy - y0));

      const i00 = y0 * cols + x0;
      const i10 = i00 + 1;
      const i01 = i00 + cols;
      const i11 = i01 + 1;

      if (!active[i00] || !active[i10] || !active[i01] || !active[i11]) {
        return null;
      }

      const h00 = heights[i00];
      const h10 = heights[i10];
      const h01 = heights[i01];
      const h11 = heights[i11];

      const hInterp =
        u <= v
          ? h00 + u * (h11 - h01) + v * (h01 - h00)
          : h00 + u * (h10 - h00) + v * (h11 - h10);

      let surfY = oz + baseThickness + hInterp * 0.5;
      if (this.airports) {
        const pad = this.airports.findPadSurfaceAt(wx, wz);
        if (pad && pad.y > surfY) surfY = pad.y;
      }
      if (this.seaports && this.seaports.findPierSurfaceAt) {
        const pier = this.seaports.findPierSurfaceAt(wx, wz);
        if (pier && pier.y > surfY) surfY = pier.y;
      }
      if (this.findCarrierDeckAt) {
        const deck = this.findCarrierDeckAt(wx, wz, false);
        if (deck && deck.y > surfY) surfY = deck.y;
      }
      // Keep explorer's boots flush ON TOP of terrain-conforming city sidewalks & asphalt streets!
      if (this.cities && this.cities.cities) {
        for (const city of this.cities.cities.values()) {
          if (city.group && !city.group.visible) continue;
          const r = city.boundRadius || 40;
          if (Math.abs(wx - city.x) <= r && Math.abs(wz - city.z) <= r) {
            surfY += 0.065;
            break;
          }
        }
      }
      return surfY;
    },

    /**
     * Samples the normalized height h in [0, 1], physical water openness, and fluid state
     * (water / lava / dry land) at any world (wx, wz).
     */
    sampleFluidInfo(wx, wz) {
      // Solid concrete Airports, Helipads, Parking Lots & Seaport Piers are ALWAYS dry solid ground!
      if (this.airports && this.airports.findPadSurfaceAt(wx, wz)) {
        return { inFluid: false, fluidType: null, regionFluidType: null, normH: 0.5, threshold: 0.30, waterOpenness: 0, regionName: null };
      }
      if (this.seaports && this.seaports.findPierSurfaceAt && this.seaports.findPierSurfaceAt(wx, wz)) {
        return { inFluid: false, fluidType: null, regionFluidType: null, normH: 0.5, threshold: 0.30, waterOpenness: 0, regionName: null };
      }
      if (this.findCarrierDeckAt && this.findCarrierDeckAt(wx, wz, false)) {
        return { inFluid: false, fluidType: null, regionFluidType: null, normH: 0.5, threshold: 0.30, waterOpenness: 0, regionName: null };
      }

      const resolved = this._resolveChunkAndLocal(wx, wz);
      if (!resolved || !resolved.hd.normHeights) {
        return { inFluid: false, fluidType: null, regionFluidType: null, normH: 0.5, threshold: 0.30, waterOpenness: 0, regionName: null };
      }

      const { hd, lx, lz, tx, tz } = resolved;
      const { rows, cols, step, ox, oy, normHeights, active, biomeName } = hd;

      const fx = (lx - ox) / step;
      const fy = (lz - oy) / step;
      if (fx < -0.01 || fy < -0.01 || fx > cols - 0.99 || fy > rows - 0.99) {
        return { inFluid: false, fluidType: null, regionFluidType: null, normH: 0.5, threshold: 0.30, waterOpenness: 0, regionName: null };
      }

      const cFx = Math.max(0, Math.min(cols - 1, fx));
      const cFy = Math.max(0, Math.min(rows - 1, fy));
      const x0 = Math.min(cols - 2, Math.max(0, Math.floor(cFx)));
      const y0 = Math.min(rows - 2, Math.max(0, Math.floor(cFy)));
      const u = Math.max(0, Math.min(1, cFx - x0));
      const v = Math.max(0, Math.min(1, cFy - y0));

      const i00 = y0 * cols + x0;
      if (!active[i00]) {
        return { inFluid: false, fluidType: null, regionFluidType: null, normH: 0.5, threshold: 0.30, waterOpenness: 0, regionName: null };
      }

      const h00 = normHeights[i00];
      const h10 = normHeights[i00 + 1];
      const h01 = normHeights[i00 + cols];
      const h11 = normHeights[i00 + cols + 1];

      const normH =
        u <= v
          ? h00 + u * (h11 - h01) + v * (h01 - h00)
          : h00 + u * (h10 - h00) + v * (h11 - h10);

      let waterOpenness = 0.5;
      if (hd.waterOpenness) {
        const o00 = hd.waterOpenness[i00];
        const o10 = hd.waterOpenness[i00 + 1];
        const o01 = hd.waterOpenness[i00 + cols];
        const o11 = hd.waterOpenness[i00 + cols + 1];
        waterOpenness =
          u <= v
            ? o00 + u * (o11 - o01) + v * (o01 - o00)
            : o00 + u * (o10 - o00) + v * (o11 - o10);
      }

      let effectiveBiomeName = biomeName || "";
      let regionName = null;
      if (hd.biomeObj && hd.biomeObj.isMix) {
        const uu = tx + cFx / Math.max(1, cols - 1);
        const vv = tz + cFy / Math.max(1, rows - 1);
        if (hd.biomeObj.isLavaAt && hd.biomeObj.isLavaAt(uu, vv)) {
          return { inFluid: true, fluidType: "lava", regionFluidType: "lava", normH: 0.9, threshold: 0.50, waterOpenness: 0.6, regionName: "Volcano Crater" };
        }
        const reg = hd.biomeObj.getRegionAt(uu, vv);
        effectiveBiomeName = reg ? reg.name : "Default";
        regionName = effectiveBiomeName;
        if (effectiveBiomeName.toLowerCase() === "volcanic") {
          return { inFluid: false, fluidType: null, regionFluidType: null, normH, threshold: 0.50, waterOpenness: 0, regionName: "Volcano" };
        }
      }

      const b = effectiveBiomeName.toLowerCase();
      const isMixWorld = Boolean(hd.biomeObj && hd.biomeObj.isMix);
      if (b === "default") {
        return { inFluid: normH < 0.30, fluidType: normH < 0.30 ? "water" : null, regionFluidType: "water", normH, threshold: 0.30, waterOpenness, regionName };
      }
      if (b === "tropical") {
        return { inFluid: normH < 0.40, fluidType: normH < 0.40 ? "water" : null, regionFluidType: "water", normH, threshold: 0.40, waterOpenness, regionName };
      }
      if (b === "ocean") {
        return { inFluid: normH < 0.90, fluidType: normH < 0.90 ? "water" : null, regionFluidType: "water", normH, threshold: 0.90, waterOpenness, regionName };
      }
      if (b === "tundra") {
        return { inFluid: normH < 0.10, fluidType: normH < 0.10 ? "water" : null, regionFluidType: "water", normH, threshold: 0.10, waterOpenness, regionName };
      }
      if (b === "swamp") {
        return { inFluid: normH < 0.20, fluidType: normH < 0.20 ? "water" : null, regionFluidType: "water", normH, threshold: 0.20, waterOpenness, regionName };
      }
      if (b === "volcanic") {
        const lavaThr = isMixWorld ? 0.72 : 0.50;
        return { inFluid: normH >= lavaThr, fluidType: normH >= lavaThr ? "lava" : null, regionFluidType: "lava", normH, threshold: lavaThr, waterOpenness: 0.6, regionName };
      }

      return { inFluid: false, fluidType: null, regionFluidType: null, normH, threshold: 0.30, waterOpenness: 0, regionName };
    },

    /**
     * Evaluates the exact live trochoidal wave displacement & vertical velocity driven by
     * real water openness (matching the GLSL vertex shader).
     */
    sampleWaveOffset(wx, wz, fluidInfo, t = this._fxTime) {
      if (!this.fxEnabled || !fluidInfo || !fluidInfo.inFluid) {
        return { dy: 0, vy: 0, crestFactor: 0, stormZone: 0 };
      }
      const thr = fluidInfo.threshold || 0.3;
      if (fluidInfo.fluidType === "water") {
        const depth = Math.max(0, Math.min(1, (thr - fluidInfo.normH) / Math.max(0.05, thr)));
        const openness = fluidInfo.waterOpenness !== undefined ? fluidInfo.waterOpenness : 0.5;
        const swellVar = 0.72 + 0.28 * Math.sin(wx * 0.032 + wz * 0.024);
        const seaEnergy = Math.max(0, Math.min(1, openness * swellVar));
        const dT = Math.max(0, Math.min(1, (depth - 0.04) / 0.31));
        const deepMask = dT * dT * (3 - 2 * dT);
        const wavePower = 0.05 + (4.8 - 0.05) * seaEnergy * deepMask;

        const p1 = wx * 0.20 + t * 1.50 - wz * 0.15;
        const p2 = wz * 0.28 - t * 1.28 + wx * 0.18;
        const p3 = wx * 0.68 + t * 2.30 + wz * 0.36;

        const s1 = 0.5 + 0.5 * Math.sin(p1);
        const s2 = 0.5 + 0.5 * Math.sin(p2);
        const bigSwell = Math.pow(s1, 1.65) * 2.0 - 0.85;
        const crossSwell = Math.pow(s2, 1.50) * 2.0 - 0.85;
        const chop = Math.sin(p3);

        const depthScale = (0.35 + 0.65 * depth) * wavePower;
        let wpCalm = 1.0;
        let funnelDrop = 0.0;
        if (this.effects && this.effects.whirlpools) {
          for (const wp of this.effects.whirlpools) {
            const r = Math.hypot(wx - wp.x, wz - wp.z) / Math.max(0.5, wp.radius);
            if (r < 2.6) {
              const sC = Math.max(0, Math.min(1, (r - 0.4) / 1.2));
              wpCalm *= sC * sC * (3 - 2 * sC);
              const inf = Math.max(0, Math.min(1, (2.6 - r) / 2.6));
              const dMask = Math.max(0, Math.min(1, (depth - 0.08) / 0.27));
              funnelDrop += -wp.radius * 0.62 * Math.exp(-r * r * 1.85) * inf * dMask;
            }
          }
        }
        const dy = (bigSwell * 0.30 + crossSwell * 0.18 + chop * 0.06) * depthScale * wpCalm + funnelDrop;

        const ds1dt = 0.5 * Math.cos(p1) * 1.50;
        const ds2dt = 0.5 * Math.cos(p2) * -1.28;
        const dBig = 2.0 * 1.65 * Math.pow(Math.max(1e-4, s1), 0.65) * ds1dt;
        const dCross = 2.0 * 1.50 * Math.pow(Math.max(1e-4, s2), 0.50) * ds2dt;
        const dChop = Math.cos(p3) * 2.30;
        const vy = (dBig * 0.30 + dCross * 0.18 + dChop * 0.06) * depthScale;

        const crestFactor = Math.max(0, bigSwell) * seaEnergy;
        return { dy, vy, crestFactor, stormZone: seaEnergy };
      } else {
        const lavaDepth = Math.max(0, Math.min(1, (fluidInfo.normH - thr) / 0.35));
        const px = wx * 0.65 + t * 1.25;
        const pz = wz * 0.65 - t * 1.0;
        const ps = wx * 0.3 + t * 1.6 + wz * 0.25;
        const dy = (Math.sin(px) * Math.cos(pz) * 0.11 + Math.sin(ps) * 0.08) * lavaDepth;
        const vy =
          ((Math.cos(px) * 1.25 * Math.cos(pz) + Math.sin(px) * Math.sin(pz) * 1.0) * 0.11 +
            Math.cos(ps) * 0.08 * 1.6) *
          lavaDepth;
        const crestFactor = Math.max(0, Math.sin(ps)) * lavaDepth;
        return { dy, vy, crestFactor, stormZone: 0.6 };
      }
    },

    /**
     * Samples the true rendered surface Y (base terrain + live animated ocean/lava wave height)
     * so cameras and spawns never clip underground or underwater beneath tall waves!
     */
    sampleRenderedSurfaceY(wx, wz) {
      const baseY = this.sampleWorldHeight(wx, wz);
      if (baseY === null) return null;
      const fluid = this.sampleFluidInfo(wx, wz);
      if (!fluid.inFluid) return baseY;
      const wave = this.sampleWaveOffset(wx, wz, fluid);
      return baseY + Math.max(0, wave.dy);
    },
  });
})(window);
