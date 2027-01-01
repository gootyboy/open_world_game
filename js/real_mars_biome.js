/**
 * real_mars_biome.js
 * Real NASA MOLA Martian Geography + Diamond-Square 3D Terrain Generator:
 * - Models Mars's real crustal dichotomy (smooth Northern Lowlands vs. rugged Southern Highlands)
 * - Real towering shield volcanoes (Olympus Mons, Tharsis Montes, Elysium Mons, Alba Mons)
 * - Real mega-canyons & giant impact basins (Valles Marineris, Hellas Planitia, Argyre, Jezero, Gale Crater)
 * - Real North & South Polar Ice Caps (Planum Boreum / Australe) + deep-basin Martian water/brine ice pools
 * - Uses DS.chunkDiamondSquare for seamless 360° globe-wrapping fractal Martian ridges & craters!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // Real NASA MOLA Martian Shield Volcanoes & Mountain Ranges: [name, lon, lat, rxDeg, ryDeg, boost]
  const MARS_MOUNTAINS = [
    ["Olympus Mons",   -133.8,  18.65,  7.5,  7.0, 0.54], // Tallest volcano in the Solar System!
    ["Ascraeus Mons",  -104.1,  11.90,  5.0,  5.0, 0.44], // Tharsis Montes North
    ["Pavonis Mons",   -112.9,   1.50,  5.0,  5.0, 0.42], // Tharsis Montes Center
    ["Arsia Mons",     -120.1,  -8.30,  5.5,  5.5, 0.44], // Tharsis Montes South
    ["Tharsis Bulge",  -110.0,   2.00, 26.0, 22.0, 0.18], // Broad volcanic plateau
    ["Alba Mons",      -110.0,  40.50, 11.0,  9.0, 0.30], // Huge northern shield
    ["Elysium Mons",    147.2,  25.00,  7.5,  7.0, 0.38], // Eastern volcanic province
    ["Syrtis Major",     67.0,   8.40, 12.0, 10.0, 0.16], // Dark basaltic shield
    ["Mount Sharp",     137.4,  -5.40,  2.5,  2.5, 0.28], // Central peak of Gale Crater
  ];

  // Real Martian Deep Basins & Craters: [name, lon, lat, rxDeg, ryDeg, depth, hasWaterIce]
  const MARS_BASINS = [
    ["Hellas Planitia",  70.0, -42.4, 24.0, 18.0, 0.34, true],  // Deepest giant impact basin on Mars!
    ["Argyre Planitia", -43.0, -49.7, 14.0, 11.0, 0.24, false], // Southern impact basin
    ["Isidis Planitia",  87.0,  12.9, 11.0,  9.5, 0.18, false], // Equatorial basin
    ["Jezero Crater",    77.6,  18.4,  3.2,  3.2, 0.26, true],  // Ancient river delta & lakebed
    ["Gale Crater",     137.4,  -5.4,  4.2,  4.2, 0.20, false], // Curiosity landing crater
  ];

  const MARS_MAP_LABELS = [
    ["OLYMPUS MONS", -133.8, 18.6],
    ["THARSIS MONTES", -112.9, 1.5],
    ["VALLES MARINERIS", -68.0, -11.5],
    ["HELLAS BASIN", 70.0, -42.4],
    ["JEZERO CRATER", 77.6, 18.4],
    ["ELYSIUM MONS", 147.2, 25.0],
    ["ARGYRE BASIN", -43.0, -49.7],
    ["VASTITAS BOREALIS", 10.0, 62.0],
  ];

  class RealMarsBiome extends DS.Biome {
    constructor() {
      super("Real Mars", DS.biomeFuncs.marsBiomeHtc, DS.biomeFuncs.marsBiomeHt3d, { isBuiltin: true });
      this.isMix = true;
      this.isRealWorld = false;
      this.isRealMars = true;
      this.worldChunksX = 128;
      this.worldChunksZ = 64;
      this.originLonDeg = -133.8; // Start near Olympus Mons / Tharsis!
      this.originLatTopDeg = 22.0;
      this.gridW = 256;
      this.gridH = 128;
      this._baked = false;
      this.marsHeight = null;
      this.mtnField = null;
      this.waterField = null;
    }

    _ensureBaked() {
      if (this._baked) return;
      this._baked = true;
      const W = this.gridW, H = this.gridH;
      this.marsHeight = new Float32Array(W * H);
      this.mtnField = new Float32Array(W * H);
      this.waterField = new Float32Array(W * H);

      for (let y = 0; y < H; y++) {
        const lat = 90 - ((y + 0.5) / H) * 180;
        // Martian crustal dichotomy: Northern Lowlands (~0.36) vs. elevated Southern Highlands (~0.50)
        const dichotomy = 0.36 + 0.15 * smoothstep(18, -22, lat);
        const polarCap = smoothstep(78, 86, Math.abs(lat)) * 0.14;

        for (let x = 0; x < W; x++) {
          const lon = -180 + ((x + 0.5) / W) * 360;
          let h = dichotomy + polarCap;
          let mVal = 0;
          let wVal = 0;

          // 1. Valles Marineris mega-canyon (-95° to -40° lon, centered at -11° lat)
          if (lon >= -98 && lon <= -36 && lat >= -20 && lat <= -2) {
            const along = smoothstep(-98, -86, lon) * smoothstep(-36, -48, lon);
            const across = Math.exp(-Math.pow((lat + 11.2 + Math.sin(lon * 0.12) * 1.4) / 2.6, 2));
            const canyonDepth = along * across * 0.30;
            h -= canyonDepth;
            if (canyonDepth > 0.20) wVal = Math.max(wVal, (canyonDepth - 0.20) * 5.0);
          }

          // 2. Giant Impact Basins (Hellas, Argyre, Isidis, Jezero, Gale)
          for (let i = 0; i < MARS_BASINS.length; i++) {
            const [, blon, blat, rx, ry, depth, hasWater] = MARS_BASINS[i];
            let dLon = lon - blon;
            if (dLon > 180) dLon -= 360;
            if (dLon < -180) dLon += 360;
            const d2 = (dLon / rx) * (dLon / rx) + ((lat - blat) / ry) * ((lat - blat) / ry);
            if (d2 < 1.8) {
              const dip = depth * Math.exp(-d2 * 1.8);
              h -= dip;
              // Raised crater rim around basin edge
              const rim = Math.exp(-Math.pow(Math.sqrt(d2) - 1.0, 2) * 14.0) * depth * 0.25;
              h += rim;
              if (hasWater && d2 < 0.38) wVal = Math.max(wVal, (0.38 - d2) * 2.6);
            }
          }

          // 3. Towering Shield Volcanoes (Olympus Mons, Tharsis Montes, Elysium Mons...)
          for (let i = 0; i < MARS_MOUNTAINS.length; i++) {
            const [, mlon, mlat, rx, ry, boost] = MARS_MOUNTAINS[i];
            let dLon = lon - mlon;
            if (dLon > 180) dLon -= 360;
            if (dLon < -180) dLon += 360;
            const d2 = (dLon / rx) * (dLon / rx) + ((lat - mlat) / ry) * ((lat - mlat) / ry);
            if (d2 < 2.2) {
              const val = boost * Math.exp(-d2 * 1.5);
              mVal = Math.max(mVal, val);
              h += val * 0.65;
            }
          }

          const idx = y * W + x;
          // Deepest water-ice basins dip slightly below 0.30 sea-level threshold for icy Martian brine pools!
          if (wVal > 0.35) h = Math.min(h, 0.24);
          this.marsHeight[idx] = clamp(h, 0.05, 0.99);
          this.mtnField[idx] = mVal;
          this.waterField[idx] = clamp(wVal, 0, 1);
        }
      }
    }

    _uvToMarsInPlace(u, v) {
      let lonDeg = this.originLonDeg + (u / this.worldChunksX) * 360;
      let latDeg = this.originLatTopDeg - (v / this.worldChunksZ) * 180;
      let colat = (((90 - latDeg) % 360) + 360) % 360;
      if (colat > 180) { colat = 360 - colat; lonDeg += 180; }
      latDeg = 90 - colat;
      const lonWrapped = ((((lonDeg + 180) % 360) + 360) % 360) - 180;
      this._tmpU = (lonWrapped + 180) / 360;
      this._tmpV = colat / 180;
      this._tmpLat = latDeg;
    }

    _sampleGrid(arr, uNorm, vNorm) {
      const W = this.gridW, H = this.gridH;
      const gx = (((uNorm % 1) + 1) % 1) * W;
      const gy = clamp(vNorm, 0, 0.9999) * (H - 1);
      const x0 = Math.floor(gx) % W, x1 = (x0 + 1) % W;
      const y0 = Math.floor(gy), y1 = Math.min(H - 1, y0 + 1);
      const fx = gx - Math.floor(gx), fy = gy - y0;
      return (arr[y0 * W + x0] + (arr[y0 * W + x1] - arr[y0 * W + x0]) * fx) * (1 - fy) +
             (arr[y1 * W + x0] + (arr[y1 * W + x1] - arr[y1 * W + x0]) * fx) * fy;
    }

    generateChunkHeightMap(size, tx, tz) {
      this._ensureBaked();
      // Diamond-Square fractal terrain wrapping seamlessly around Mars (period = 128 chunks!)
      const ds = DS.chunkDiamondSquare(size, 0.64, 20270101, tx, tz, null, this.worldChunksX);
      const denom = Math.max(1, size - 1);
      const map = new Array(size);
      for (let y = 0; y < size; y++) {
        const row = new Float64Array(size);
        const dsRow = ds[y];
        const v = tz + y / denom;
        for (let x = 0; x < size; x++) {
          this._uvToMarsInPlace(tx + x / denom, v);
          const baseH = this._sampleGrid(this.marsHeight, this._tmpU, this._tmpV);
          const mtn = this._sampleGrid(this.mtnField, this._tmpU, this._tmpV);
          const dsVal = dsRow[x];
          // Sculpt craggy Martian hills, canyons & Olympus Mons peaks with Diamond-Square!
          const ridge = (dsVal - 0.45) * 0.14 + mtn * (0.25 + 1.15 * Math.pow(dsVal, 1.25));
          row[x] = clamp(baseH + ridge, 0.04, 0.99);
        }
        map[y] = row;
      }
      return map;
    }

    heightToColorAt(h, u = 0.5, v = 0.5) {
      this._ensureBaked();
      this._uvToMarsInPlace(u, v);
      const absLat = Math.abs(this._tmpLat);
      // Deep-basin Martian frozen water / brine ice pools
      if (h < 0.30) {
        const t = clamp(h / 0.30, 0, 1);
        return [Math.trunc(28 + t * 48), Math.trunc(74 + t * 65), Math.trunc(108 + t * 72)];
      }
      // Brilliant white North & South Polar CO2/Water Ice Caps
      const polar = smoothstep(78, 85, absLat);
      // Rich rusty-red Martian regolith -> dark basalt canyons -> dusty ochre highlands -> bright crater rims
      const e = clamp((h - 0.30) / 0.65, 0, 1);
      let r = 132 + e * 96;
      let g = 52 + e * 68;
      let b = 28 + e * 38;
      if (polar > 0.01) {
        r = r + (244 - r) * polar;
        g = g + (240 - g) * polar;
        b = b + (238 - b) * polar;
      }
      return [Math.trunc(clamp(r, 0, 255)), Math.trunc(clamp(g, 0, 255)), Math.trunc(clamp(b, 0, 255))];
    }

    heightTo3dAt(h) {
      if (h < 0.30) return Math.pow(h * 10, 1.15);
      return 3.65 + Math.pow((h - 0.30) * 16.0, 1.58);
    }

    getAverageColor() { return [168, 76, 44]; }
  }

  DS.REAL_MARS_BIOME = new RealMarsBiome();
  DS.MARS_MAP_LABELS = MARS_MAP_LABELS;
})(window);
