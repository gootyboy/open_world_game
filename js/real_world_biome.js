/**
 * real_world_biome.js
 * Serverless 3D Real Earth Map ("Real World?" mode).
 * Generates a continuous, horizontally repeating equirectangular Earth heightfield & climate map
 * (USA, Canada, Mexico, South America, Europe, Africa, India, Himalayas, China, Russia,
 * Australia, Japan, Greenland, Antarctica) with zero visible curvature — flying all the way
 * East or West seamlessly wraps around the globe and repeats!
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

  // Deterministic 2D value noise periodic in X with period `periodX` so Earth wraps seamlessly!
  function hashPeriodic(ix, iy, periodX, seed) {
    const wx = ((ix % periodX) + periodX) % periodX;
    let h = Math.imul(wx, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function periodicNoise2D(uNorm, vNorm, freqX, freqY, seed) {
    const px = ((uNorm % 1) + 1) % 1 * freqX;
    const py = vNorm * freqY;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const fx = px - x0;
    const fy = py - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);

    const n00 = hashPeriodic(x0, y0, freqX, seed);
    const n10 = hashPeriodic(x0 + 1, y0, freqX, seed);
    const n01 = hashPeriodic(x0, y0 + 1, freqX, seed);
    const n11 = hashPeriodic(x0 + 1, y0 + 1, freqX, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  }

  function periodicFbm(uNorm, vNorm, baseFreqX, seed) {
    let val = 0;
    let amp = 0.55;
    let norm = 0;
    let fx = baseFreqX;
    let fy = Math.max(4, Math.round(baseFreqX * 0.5));
    for (let o = 0; o < 4; o++) {
      val += periodicNoise2D(uNorm, vNorm, fx, fy, seed + o * 97) * amp;
      norm += amp;
      amp *= 0.5;
      fx *= 2;
      fy *= 2;
    }
    return val / norm;
  }

  // Real-world continent & major landmass outlines in [lon, lat] degrees
  const LAND_POLYGONS = [
    // North America (Alaska, Canada, USA, Mexico, Central America)
    [
      [-168, 66], [-162, 70], [-141, 70], [-125, 70], [-110, 68], [-94, 68],
      [-82, 64], [-78, 62], [-79, 55], [-85, 52], [-92, 57], [-95, 62],
      [-76, 62], [-64, 60], [-55, 52], [-60, 46], [-67, 45], [-70, 42],
      [-75, 38], [-76, 35], [-81, 31], [-80, 25], [-82, 26], [-84, 30],
      [-90, 29], [-97, 26], [-96, 19], [-90, 21], [-87, 21], [-88, 16],
      [-83, 15], [-83, 10], [-78, 8], [-81, 7], [-86, 11], [-92, 14],
      [-105, 20], [-110, 24], [-112, 29], [-114, 32], [-117, 32], [-121, 35],
      [-124, 40], [-124, 48], [-131, 54], [-138, 59], [-150, 60], [-156, 56],
      [-163, 55], [-166, 60], [-168, 66],
    ],
    // Canadian Arctic Islands (Baffin / Victoria)
    [[-86, 73], [-68, 72], [-62, 66], [-72, 63], [-80, 66], [-86, 73]],
    [[-118, 73], [-102, 73], [-100, 69], [-116, 69], [-118, 73]],
    // Greenland
    [
      [-52, 60], [-42, 60], [-32, 68], [-20, 74], [-18, 81], [-36, 83],
      [-56, 81], [-70, 77], [-56, 70], [-52, 60],
    ],
    // Hawaii Archipelago (Big Island, Maui, Oahu, Kauai — also reinforced by ISLAND_STAMPS!)
    [[-156.1, 19.0], [-154.8, 19.5], [-155.1, 20.1], [-155.9, 20.2], [-156.1, 19.0]],
    [[-156.7, 20.6], [-156.0, 20.7], [-156.2, 21.0], [-156.7, 20.9], [-156.7, 20.6]],
    [[-158.3, 21.3], [-157.6, 21.3], [-157.8, 21.7], [-158.3, 21.6], [-158.3, 21.3]],
    [[-159.8, 21.85], [-159.2, 21.9], [-159.3, 22.25], [-159.8, 22.2], [-159.8, 21.85]],
    // Cuba, Hispaniola, Jamaica, Puerto Rico (Caribbean)
    [[-84, 22], [-75, 20], [-76, 22], [-84, 23]],
    [[-74.5, 18.2], [-68.4, 18.3], [-69.2, 19.9], [-73.8, 20.0], [-74.5, 18.2]],
    // Iceland & Svalbard
    [[-24, 64], [-14, 64], [-14, 66], [-24, 66]],
    [[11, 77], [24, 77], [26, 80], [12, 80], [11, 77]],
    // South America
    [
      [-78, 9], [-72, 12], [-62, 10], [-50, 1], [-35, -6], [-38, -14],
      [-41, -22], [-48, -26], [-53, -34], [-60, -39], [-65, -43], [-68, -54],
      [-74, -52], [-73, -42], [-71, -30], [-70, -18], [-81, -5], [-79, 2], [-78, 9],
    ],
    // Eurasia (Europe, Russia/Siberia, Middle East, India, China, SE Asia)
    [
      [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [10, 58],
      [5, 61], [12, 66], [20, 70], [31, 70], [42, 68], [60, 70], [74, 73],
      [104, 77], [136, 73], [170, 69], [179, 66], [170, 60], [160, 56],
      [156, 51], [142, 54], [138, 46], [131, 42], [129, 35], [126, 37],
      [121, 39], [118, 39], [122, 36], [121, 31], [120, 26], [114, 22],
      [108, 21], [109, 12], [105, 9], [100, 13], [103, 2], [100, 5],
      [98, 16], [92, 22], [88, 22], [85, 19], [80, 13], [77, 8], [73, 19],
      [68, 24], [62, 25], [56, 26], [49, 30], [50, 26], [59, 22], [53, 16],
      [44, 13], [39, 21], [35, 29], [36, 36], [27, 37], [26, 41], [23, 37],
      [19, 40], [14, 45], [16, 40], [12, 42], [9, 44], [3, 43], [-5, 36], [-9, 37],
    ],
    // UK & Ireland
    [[-6, 50], [2, 51], [-2, 58], [-6, 57], [-6, 50]],
    [[-10, 52], [-6, 52], [-6, 55], [-10, 55]],
    // Sri Lanka
    [[79.5, 9.5], [81.8, 7.5], [80.5, 6.0], [79.6, 7.5]],
    // Japan
    [[130, 31], [136, 34], [141, 36], [145, 44], [141, 45], [139, 39], [133, 35], [130, 31]],
    // Philippines
    [[120, 18], [126, 12], [124, 6], [120, 10], [120, 18]],
    // Borneo, Sumatra, Java, Sulawesi, Taiwan, New Guinea
    [[109, 2], [118, 6], [117, -3], [111, -3], [109, 2]],
    [[95, 5], [100, 2], [105, -6], [102, -6], [95, 5]],
    [[106, -6], [114, -8], [114, -7], [106, -5]],
    [[119, 1], [125, 1.5], [122, -5], [119, -5], [119, 1]],
    [[120.2, 22.0], [122.0, 25.2], [121.4, 25.3], [120.0, 22.6], [120.2, 22.0]],
    [[131, -2], [141, -3], [150, -10], [143, -9], [136, -5], [131, -2]],
    // Africa
    [
      [-17, 15], [-16, 21], [-10, 31], [-5, 36], [10, 37], [12, 33],
      [25, 32], [33, 31], [35, 25], [43, 12], [51, 11], [41, -2],
      [40, -11], [35, -20], [33, -26], [28, -33], [18, -34], [15, -26],
      [12, -16], [12, -6], [9, 4], [2, 6], [-8, 4], [-15, 11], [-17, 15],
    ],
    // Madagascar
    [[44, -25], [49, -12], [50, -16], [47, -25], [44, -25]],
    // Australia
    [
      [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -18],
      [153, -27], [150, -37], [141, -38], [136, -35], [129, -32], [115, -34],
      [113, -26], [114, -22],
    ],
    // Tasmania & New Zealand (Distinct South Island + North Island)
    [[144.8, -41.0], [148.2, -41.0], [147.6, -43.5], [145.2, -43.2], [144.8, -41.0]],
    [[166.5, -46.2], [173.8, -41.2], [171.6, -41.0], [167.2, -45.5], [166.5, -46.2]],
    [[173.0, -35.0], [178.4, -37.8], [175.4, -41.3], [173.5, -39.2], [173.0, -35.0]],
    // Antarctica
    [
      [-180, -72], [-140, -74], [-100, -73], [-64, -64], [-55, -65], [-30, -72],
      [0, -70], [45, -68], [90, -67], [135, -67], [170, -72], [180, -72],
      [180, -90], [-180, -90],
    ],
  ];

  // Crisp Real-World Island Archipelagos: [lon, lat, rxDeg, ryDeg, peakBoost]
  // Stamped directly onto the 512x256 Earth grid so small volcanic & Oceania islands stay distinct!
  const ISLAND_STAMPS = [
    // Hawaii Archipelago (5 distinct islands: Big Island, Maui, Molokai, Oahu, Kauai)
    [-155.4, 19.55, 0.95, 0.85, 0.24],  // Big Island (Hawaii)
    [-156.35, 20.80, 0.55, 0.45, 0.16], // Maui
    [-157.05, 21.14, 0.42, 0.30, 0.10], // Molokai
    [-157.95, 21.48, 0.52, 0.44, 0.14], // Oahu (Honolulu)
    [-159.52, 22.06, 0.50, 0.44, 0.15], // Kauai
    // Oceania & South Pacific Archipelagos
    [177.9, -17.8, 1.05, 0.85, 0.16],   // Fiji (Viti Levu)
    [179.3, -16.6, 0.78, 0.58, 0.12],   // Fiji (Vanua Levu)
    [165.6, -21.3, 1.45, 0.75, 0.16],   // New Caledonia
    [167.2, -16.0, 0.75, 1.15, 0.14],   // Vanuatu (North)
    [168.4, -17.8, 0.65, 0.75, 0.12],   // Vanuatu (Efate)
    [159.9, -9.5, 1.55, 0.80, 0.16],    // Solomon Islands (Guadalcanal)
    [156.8, -7.8, 1.15, 0.75, 0.14],    // Solomon Islands (New Georgia)
    [-172.1, -13.8, 0.82, 0.58, 0.14],  // Samoa (Savaii / Upolu)
    [-175.2, -21.1, 0.68, 0.78, 0.10],  // Tonga
    [-149.4, -17.6, 0.82, 0.68, 0.18],  // Tahiti (French Polynesia)
    [-151.7, -16.5, 0.58, 0.52, 0.14],  // Bora Bora / Society Islands
    [-139.5, -9.4, 0.70, 0.65, 0.14],   // Marquesas Islands
    [-159.8, -21.2, 0.65, 0.58, 0.10],  // Cook Islands (Rarotonga)
    [144.8, 13.5, 0.65, 0.78, 0.12],    // Guam / Mariana Islands
    [134.5, 7.5, 0.65, 0.72, 0.10],     // Palau
    [158.2, 6.9, 0.72, 0.58, 0.10],     // Micronesia (Pohnpei)
    [171.2, 7.1, 0.78, 0.62, 0.08],     // Marshall Islands
    [173.0, 1.4, 0.75, 0.60, 0.08],     // Kiribati
    [-109.35, -27.12, 0.68, 0.58, 0.14],// Easter Island (Rapa Nui)
    [-90.9, -0.6, 0.95, 0.85, 0.18],    // Galapagos Islands
    // Caribbean, Atlantic, Mediterranean & Indian Ocean Islands
    [-77.3, 18.1, 0.88, 0.52, 0.14],    // Jamaica
    [-66.5, 18.2, 0.78, 0.48, 0.12],    // Puerto Rico
    [-77.5, 24.6, 0.95, 0.95, 0.08],    // Bahamas
    [-28.0, 38.6, 0.85, 0.58, 0.14],    // Azores
    [-16.2, 28.3, 1.05, 0.62, 0.18],    // Canary Islands (Tenerife)
    [-23.6, 15.1, 0.78, 0.62, 0.12],    // Cape Verde
    [-59.2, -51.8, 1.35, 0.85, 0.12],   // Falkland Islands
    [14.1, 37.6, 1.05, 0.72, 0.16],     // Sicily
    [9.0, 40.1, 0.78, 1.15, 0.14],      // Sardinia
    [9.1, 42.1, 0.58, 0.82, 0.14],      // Corsica
    [24.9, 35.2, 1.35, 0.55, 0.14],     // Crete
    [33.3, 35.1, 0.95, 0.55, 0.12],     // Cyprus
    [73.2, 3.2, 0.72, 1.25, 0.08],      // Maldives
    [55.5, -4.6, 0.65, 0.60, 0.10],     // Seychelles
    [57.5, -20.2, 0.68, 0.62, 0.12],    // Mauritius / Reunion
  ];

  // Major real-world mountain ranges: [lon, lat, rxDeg, ryDeg, heightBoost]
  const MOUNTAIN_RANGES = [
    [86, 29, 14, 5, 0.58],    // Himalayas & Tibetan Plateau (tallest on Earth!)
    [76, 35, 9, 5, 0.50],     // Karakoram / Hindu Kush
    [-113, 47, 7, 15, 0.52],  // Northern & Canadian Rocky Mountains
    [-107, 39, 6, 8, 0.50],   // Colorado / US Rocky Mountains
    [-119, 37, 3, 6, 0.36],   // Sierra Nevada (California)
    [-79, 37, 4, 8, 0.24],    // Appalachian Mountains (Eastern USA)
    [-149, 63, 10, 4, 0.44],  // Alaska Range (Denali)
    [-70, -18, 4, 24, 0.52],  // Andes Mountains (South America)
    [-71, -38, 3, 14, 0.44],  // Southern Andes / Patagonia
    [10, 46, 8, 3, 0.42],     // European Alps
    [14, 63, 4, 8, 0.28],     // Scandinavian Mountains
    [44, 42, 7, 3, 0.36],     // Caucasus Mountains
    [60, 60, 3, 12, 0.24],    // Ural Mountains
    [38, 7, 5, 11, 0.34],     // East African Highlands / Ethiopian Plateau
    [-5, 32, 8, 3, 0.28],     // Atlas Mountains
    [149, -32, 3, 10, 0.22],  // Great Dividing Range (Australia)
    [138, 36, 3, 5, 0.32],    // Japanese Alps
    [-42, 72, 16, 9, 0.28],   // Greenland Ice Cap Dome
  ];

  // Real-world active volcanoes: [name, lon, lat, radiusDeg, peakBoost]
  const REAL_VOLCANOES = [
    ["Mauna Loa / Kilauea (Hawaii)", -155.5, 19.5, 1.15, 0.55],
    ["Mount Fuji (Japan)", 138.7, 35.36, 1.10, 0.54],
    ["Mount Etna (Italy)", 15.0, 37.75, 1.05, 0.48],
    ["Eyjafjallajokull (Iceland)", -19.6, 63.63, 1.15, 0.46],
    ["Mount Rainier (USA)", -121.76, 46.85, 1.10, 0.50],
    ["Popocatepetl (Mexico)", -98.62, 19.02, 1.10, 0.50],
    ["Cotopaxi (Ecuador)", -78.44, -0.68, 1.10, 0.52],
    ["Mount Merapi (Indonesia)", 110.44, -7.54, 1.05, 0.48],
    ["Mount Kilimanjaro (Tanzania)", 37.35, -3.07, 1.25, 0.54],
    ["Mount Erebus (Antarctica)", 167.15, -77.53, 1.35, 0.48],
  ];

  // Major real-world desert regions: [lon, lat, rxDeg, ryDeg]
  const DESERT_ZONES = [
    [11, 23, 24, 9],    // Sahara Desert
    [46, 23, 10, 7],    // Arabian Desert
    [102, 42, 14, 5],   // Gobi / Taklamakan Desert
    [133, -25, 14, 7],  // Australian Outback
    [-112, 32, 8, 6],   // Mojave / Sonoran / Chihuahuan (SW USA & N Mexico)
    [20, -25, 6, 6],    // Kalahari / Namib
    [71, 27, 5, 4],     // Thar Desert (NW India / Pakistan)
  ];

  // Major tropical rainforest zones: [lon, lat, rxDeg, ryDeg]
  const JUNGLE_ZONES = [
    [-61, -5, 15, 10],  // Amazon Basin
    [20, 0, 11, 7],     // Congo Basin
    [104, 10, 14, 12],  // SE Asia / Indonesia
    [79, 17, 7, 9],     // India Monsoon Plains & Western Ghats
    [-86, 13, 8, 6],    // Central America
  ];

  function pointInPolygon(lon, lat, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const intersect =
        yi > lat !== yj > lat &&
        lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  class RealWorldBiome extends DS.Biome {
    constructor() {
      super("Real World", DS.biomeFuncs.defaultBiomeHtc, DS.biomeFuncs.defaultBiomeHt3d, { isBuiltin: true });
      this.isMix = true;
      this.isRealWorld = true;

      // Accurate regional-scale Earth: 128 chunks East-West (360° lon, ~2.8°/chunk) x 64 chunks North-South!
      // You can no longer see Canada from New York — continents feel genuinely vast!
      this.worldChunksX = 128;
      this.worldChunksZ = 64;
      // Offset so chunk (0, 0) starts right around New York / US East Coast!
      this.originLonDeg = -75.5;
      this.originLatTopDeg = 41.8;

      this.gridW = 512;
      this.gridH = 256;
      this._baked = false;
      this.earthHeight = null;
      this.landMask = null;
      this.mtnField = null;
      this.desertField = null;
      this.jungleField = null;
    }

    _ensureBaked() {
      if (this._baked) return;
      this._baked = true;
      const W = this.gridW;
      const H = this.gridH;
      this.landMask = new Float32Array(W * H);
      this.mtnField = new Float32Array(W * H);
      this.desertField = new Float32Array(W * H);
      this.jungleField = new Float32Array(W * H);
      this.earthHeight = new Float32Array(W * H);

      const rawLand = new Float32Array(W * H);
      const mtnField = this.mtnField;

      // Precompute bounding boxes for every polygon so _ensureBaked runs in ~18ms instead of 550ms!
      const polyBoxes = LAND_POLYGONS.map((poly) => {
        let minX = 180, maxX = -180, minY = 90, maxY = -90;
        for (let i = 0; i < poly.length; i++) {
          const [px, py] = poly[i];
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        return [minX, maxX, minY, maxY, poly];
      });

      for (let y = 0; y < H; y++) {
        const lat = 90 - ((y + 0.5) / H) * 180;
        for (let x = 0; x < W; x++) {
          const lon = -180 + ((x + 0.5) / W) * 360;
          let isLand = 0;
          for (let p = 0; p < polyBoxes.length; p++) {
            const [minX, maxX, minY, maxY, poly] = polyBoxes[p];
            if (lon >= minX && lon <= maxX && lat >= minY && lat <= maxY && pointInPolygon(lon, lat, poly)) {
              isLand = 1;
              break;
            }
          }
          const idx = y * W + x;
          rawLand[idx] = isLand;

          let mVal = 0;
          for (let m = 0; m < MOUNTAIN_RANGES.length; m++) {
            const [mlon, mlat, rx, ry, boost] = MOUNTAIN_RANGES[m];
            const dx = (lon - mlon) / rx;
            const dy = (lat - mlat) / ry;
            const d2 = dx * dx + dy * dy;
            if (d2 < 2.2) {
              mVal = Math.max(mVal, boost * Math.exp(-d2 * 1.4));
            }
          }
          mtnField[idx] = mVal;

          let dVal = 0;
          for (let d = 0; d < DESERT_ZONES.length; d++) {
            const [dlon, dlat, rx, ry] = DESERT_ZONES[d];
            const dx = (lon - dlon) / rx;
            const dy = (lat - dlat) / ry;
            const d2 = dx * dx + dy * dy;
            if (d2 < 2.5) dVal = Math.max(dVal, Math.exp(-d2 * 1.3));
          }
          this.desertField[idx] = dVal;

          let jVal = 0;
          for (let j = 0; j < JUNGLE_ZONES.length; j++) {
            const [jlon, jlat, rx, ry] = JUNGLE_ZONES[j];
            const dx = (lon - jlon) / rx;
            const dy = (lat - jlat) / ry;
            const d2 = dx * dx + dy * dy;
            if (d2 < 2.5) jVal = Math.max(jVal, Math.exp(-d2 * 1.3));
          }
          this.jungleField[idx] = jVal;
        }
      }

      // 2-pass periodic box blur on landMask for silky smooth coastlines (~4x faster bake!)
      let src = rawLand;
      let dst = new Float32Array(W * H);
      for (let pass = 0; pass < 2; pass++) {
        for (let y = 0; y < H; y++) {
          const ym = Math.max(0, y - 1);
          const yp = Math.min(H - 1, y + 1);
          for (let x = 0; x < W; x++) {
            const xm = (x - 1 + W) % W;
            const xp = (x + 1) % W;
            dst[y * W + x] =
              (src[ym * W + xm] + src[ym * W + x] + src[ym * W + xp] +
               src[y * W + xm] + src[y * W + x] * 2 + src[y * W + xp] +
               src[yp * W + xm] + src[yp * W + x] + src[yp * W + xp]) / 10;
          }
        }
        const tmp = src;
        src = dst;
        dst = tmp;
      }
      this.landMask.set(src);

      // Stamp crisp individual island archipelagos AFTER blur so small islands (Hawaii, Fiji, Tahiti, etc.) stay distinct!
      for (let s = 0; s < ISLAND_STAMPS.length; s++) {
        const [ilon, ilat, rawRx, rawRy, boost] = ISLAND_STAMPS[s];
        const rx = Math.max(rawRx, 0.72);
        const ry = Math.max(rawRy, 0.68);
        const xMin = Math.max(0, Math.floor(((ilon - rx * 1.5 + 180) / 360) * W));
        const xMax = Math.min(W - 1, Math.ceil(((ilon + rx * 1.5 + 180) / 360) * W));
        const yMin = Math.max(0, Math.floor(((90 - (ilat + ry * 1.5)) / 180) * H));
        const yMax = Math.min(H - 1, Math.ceil(((90 - (ilat - ry * 1.5)) / 180) * H));
        for (let y = yMin; y <= yMax; y++) {
          const lat = 90 - ((y + 0.5) / H) * 180;
          const dy = (lat - ilat) / ry;
          for (let x = xMin; x <= xMax; x++) {
            const lon = -180 + ((x + 0.5) / W) * 360;
            const dx = (lon - ilon) / rx;
            const d2 = dx * dx + dy * dy;
            if (d2 < 1.35) {
              const idx = y * W + x;
              const mask = d2 < 0.55 ? 0.96 : Math.exp(-(d2 - 0.55) * 2.4);
              if (mask > this.landMask[idx]) this.landMask[idx] = mask;
              if (d2 < 0.9 && boost > this.mtnField[idx]) this.mtnField[idx] = boost * (1 - d2 * 0.55);
            }
          }
        }
      }

      // Fast macro-only base elevation for minimap & region queries (zero periodicNoise2D loops!
      // All actual 3D mountain peaks, coastlines, hills & craggy volcano slopes are generated by Diamond-Square!)
      for (let y = 0; y < H; y++) {
        const vNorm = (y + 0.5) / H;
        const lat = 90 - vNorm * 180;
        const arcticCap = smoothstep(79, 85, lat) * 0.52;
        for (let x = 0; x < W; x++) {
          const idx = y * W + x;
          const effectiveLand = clamp(Math.max(this.landMask[idx], arcticCap), 0, 1);
          const seaT = smoothstep(0.02, 0.50, effectiveLand);
          const landT = smoothstep(0.50, 0.90, effectiveLand);
          const seaH = 0.04 + seaT * 0.26;
          const landBoost = landT * 0.16 + mtnField[idx] * 0.72 * smoothstep(0.45, 0.65, effectiveLand);
          this.earthHeight[idx] = clamp(seaH + landBoost, 0.01, 0.99);
        }
      }
    }

    /**
     * Converts infinite chunk (u, v) to true spherical Earth coordinates (zero allocations!).
     * - East/West: wraps seamlessly every 360° (32 chunks).
     * - North/South: crossing the South Pole (-90°) or North Pole (+90°) passes OVER the pole
     *   onto the opposite meridian (lon + 180°), so Antarctica & the Arctic are finite continents!
     */
    _uvToEarthInPlace(u, v) {
      let lonDeg = this.originLonDeg + (u / this.worldChunksX) * 360;
      let latDeg = this.originLatTopDeg - (v / this.worldChunksZ) * 180;

      // Wrap latitude smoothly over the North (+90°) and South (-90°) poles with 180° longitude flip
      // Shift to [0, 360) cycle where 0..180 is +90 -> -90 and 180..360 is -90 -> +90 on opposite meridian
      let colat = (((90 - latDeg) % 360) + 360) % 360;
      if (colat > 180) {
        colat = 360 - colat;
        lonDeg += 180;
      }
      latDeg = 90 - colat;
      const lonWrapped = ((((lonDeg + 180) % 360) + 360) % 360) - 180;

      this._tmpU = (lonWrapped + 180) / 360;
      this._tmpV = colat / 180;
      this._tmpLat = latDeg;
    }

    _sampleGrid(arr, uNorm, vNorm) {
      const W = this.gridW;
      const H = this.gridH;
      const gx = (((uNorm % 1) + 1) % 1) * W;
      const gy = clamp(vNorm, 0, 0.9999) * (H - 1);
      const x0 = Math.floor(gx) % W;
      const x1 = (x0 + 1) % W;
      const y0 = Math.floor(gy);
      const y1 = Math.min(H - 1, y0 + 1);
      const fx = gx - Math.floor(gx);
      const fy = gy - y0;

      const v00 = arr[y0 * W + x0];
      const v10 = arr[y0 * W + x1];
      const v01 = arr[y1 * W + x0];
      const v11 = arr[y1 * W + x1];
      return (v00 + (v10 - v00) * fx) * (1 - fy) + (v01 + (v11 - v01) * fx) * fy;
    }

    /**
     * Evaluates proximity to any real-world active volcano (Hawaii, Fuji, Etna, Iceland, Rainier, etc.).
     * Returns { d, lavaHeat, crustMask, peakBoost } or null.
     */
    _sampleVolcanoLonLat(lonDeg, latDeg) {
      let best = null;
      const customVolcs = (DS.customCountry && DS.customCountry.hasCountry() && DS.customCountry.country.geoZones)
        ? DS.customCountry.country.geoZones.filter((z) => z.type === "volcano")
        : [];
      const totalVolcs = REAL_VOLCANOES.length + customVolcs.length;
      for (let i = 0; i < totalVolcs; i++) {
        let vLon, vLat, vRad, vPeak;
        if (i < REAL_VOLCANOES.length) {
          [, vLon, vLat, vRad, vPeak] = REAL_VOLCANOES[i];
        } else {
          const cv = customVolcs[i - REAL_VOLCANOES.length];
          vLon = cv.lon; vLat = cv.lat; vRad = cv.radiusDeg || 2.2; vPeak = 0.56;
        }
        const dLon = lonDeg - vLon;
        const dLat = latDeg - vLat;
        if (Math.abs(dLon) > vRad * 1.4 || Math.abs(dLat) > vRad * 1.4) continue;
        const d = Math.hypot(dLon, dLat) / vRad;
        if (d < 1.15 && (!best || d < best.d)) {
          const craterR = 0.24;
          const ang = Math.atan2(dLat, dLon);
          const riverAng = (i * 1.73) % (Math.PI * 2) - Math.PI;
          const angDiff = Math.abs(Math.atan2(Math.sin(ang - riverAng), Math.cos(ang - riverAng)));
          const onRiver = d >= craterR * 0.8 && d < 0.95 && angDiff < 0.16;
          let lavaHeat = 0;
          let crustMask = 0;
          if (d < craterR) {
            lavaHeat = 1.0 - smoothstep(0.55, 1.0, d / craterR) * 0.55;
            crustMask = smoothstep(0.55, 1.0, d / craterR);
          } else if (onRiver) {
            lavaHeat = (1.0 - smoothstep(0.05, 0.16, angDiff)) * (1.0 - smoothstep(craterR, 0.95, d) * 0.45);
            crustMask = 1.0 - smoothstep(0.11, 0.22, angDiff);
          }
          best = { d, craterR, lavaHeat, crustMask, peakBoost: vPeak };
        }
      }
      return best;
    }

    lonLatToWorldXZ(lonDeg, latDeg, tileSpan) {
      const span = tileSpan || 64;
      const u = ((lonDeg - this.originLonDeg) / 360) * this.worldChunksX;
      const v = ((this.originLatTopDeg - latDeg) / 180) * this.worldChunksZ;
      return { wx: (u - 0.5) * span, wz: (v - 0.5) * span };
    }

    worldXZToLonLat(wx, wz, tileSpan) {
      const span = tileSpan || 64;
      const u = wx / span + 0.5;
      const v = wz / span + 0.5;
      let lon = this.originLonDeg + (u / this.worldChunksX) * 360;
      lon = ((((lon + 180) % 360) + 360) % 360) - 180;
      const lat = Math.max(-90, Math.min(90, this.originLatTopDeg - (v / this.worldChunksZ) * 180));
      return { lon, lat };
    }

    /**
     * Fast macro Earth height lookup (for minimap & quick queries).
     */
    sampleEarthHeight(u, v) {
      this._ensureBaked();
      this._uvToEarthInPlace(u, v);
      return this._sampleGrid(this.earthHeight, this._tmpU, this._tmpV);
    }

    /**
     * Generates a seamless, globe-wrapping Earth chunk using the user's Diamond-Square algorithm
     * (DS.chunkDiamondSquare) to sculpt all mountains (Rockies, Himalayas, Andes, Alps),
     * fractal coastlines, rolling hills, and craggy active volcanoes!
     */
    generateChunkHeightMap(size, tx, tz) {
      this._ensureBaked();
      // Run user's border-stitched Diamond-Square with periodic horizontal globe wrap (period = 128 chunks)
      const ds = DS.chunkDiamondSquare(size, 0.62, 20261229, tx, tz, null, this.worldChunksX);
      const denom = Math.max(1, size - 1);
      const map = new Array(size);

      for (let y = 0; y < size; y++) {
        const row = new Float64Array(size);
        const dsRow = ds[y];
        const v = tz + y / denom;
        for (let x = 0; x < size; x++) {
          this._uvToEarthInPlace(tx + x / denom, v);
          const uNorm = this._tmpU;
          const vNorm = this._tmpV;
          const lonDeg = uNorm * 360 - 180;
          const latDeg = this._tmpLat;

          const dsVal = dsRow[x]; // [0, 1] Diamond-Square fractal terrain value!
          const landRaw = this._sampleGrid(this.landMask, uNorm, vNorm);
          const mtnMask = this._sampleGrid(this.mtnField, uNorm, vNorm);
          const arcticCap = smoothstep(79, 85, latDeg) * 0.52;

          // Diamond-Square shapes natural coastlines, rolling hills & dramatic multi-peak mountain ranges!
          const effectiveLand = clamp(Math.max(landRaw + (dsVal - 0.5) * 0.20, arcticCap), 0, 1);
          const seaT = smoothstep(0.02, 0.50, effectiveLand);
          const landT = smoothstep(0.50, 0.90, effectiveLand);
          const seaH = 0.04 + seaT * 0.26;
          const hillBoost = landT * (0.09 + dsVal * 0.16);
          const dsPeaks = Math.pow(dsVal, 1.25);
          const mtnBoost = mtnMask * (0.18 + 1.25 * dsPeaks) * smoothstep(0.45, 0.65, effectiveLand);
          let h = clamp(seaH + hillBoost + mtnBoost, 0.01, 0.99);

          // Real-world active volcanoes sculpted with Diamond-Square craggy flanks & molten calderas!
          const volc = this._sampleVolcanoLonLat(lonDeg, latDeg);
          if (volc && volc.d < 1.0) {
            const cone = Math.pow(1.0 - volc.d, 1.35) * volc.peakBoost * (0.78 + dsVal * 0.44);
            const craterDip = volc.d < volc.craterR ? (1.0 - Math.pow(volc.d / volc.craterR, 2.0)) * 0.14 : 0;
            h = clamp(Math.max(h, 0.34) + cone - craterDip, 0.32, 0.99);
          }

          if (DS.customCountry && DS.customCountry.hasCountry()) {
            h = DS.customCountry.modifyElevationAt(lonDeg, latDeg, h, dsVal);
          }

          row[x] = h;
        }
        map[y] = row;
      }
      return map;
    }

    regenerateWorld() {
      // Real World Earth geography is deterministic and consistent!
    }

    getLavaHeatAt(u, v) {
      this._uvToEarthInPlace(u, v);
      const volc = this._sampleVolcanoLonLat(this._tmpU * 360 - 180, this._tmpLat);
      return volc ? volc.lavaHeat : 0.0;
    }

    getLavaCrustAt(u, v) {
      this._uvToEarthInPlace(u, v);
      const volc = this._sampleVolcanoLonLat(this._tmpU * 360 - 180, this._tmpLat);
      return volc ? volc.crustMask : 0.0;
    }

    isLavaAt(u, v) {
      return this.getLavaHeatAt(u, v) >= 0.42;
    }

    getRegionAt(u, v) {
      this._ensureBaked();
      this._uvToEarthInPlace(u, v);
      const uNorm = this._tmpU;
      const vNorm = this._tmpV;
      const h = this._sampleGrid(this.earthHeight, uNorm, vNorm);
      if (h < 0.30) return DS.DEFAULT_BIOME;
      if (this._sampleGrid(this.desertField, uNorm, vNorm) > 0.42) return DS.DESERT_BIOME;
      return DS.DEFAULT_BIOME;
    }

    heightToColorAt(h, u = 0.5, v = 0.5) {
      this._ensureBaked();
      this._uvToEarthInPlace(u, v);
      const uNorm = this._tmpU;
      const vNorm = this._tmpV;
      const latDeg = this._tmpLat;
      const absLat = Math.abs(latDeg);

      // Ocean gradient (deep navy -> mid blue -> turquoise coastal shelf)
      if (h < 0.30) {
        const t = clamp(h / 0.30, 0, 1);
        const iceTint = smoothstep(66, 80, absLat) * 0.35;
        const r = 4 + t * 18 + iceTint * 165;
        const g = 22 + t * 88 + iceTint * 145;
        const b = 68 + t * 112 + iceTint * 65;
        return [Math.trunc(r), Math.trunc(g), Math.trunc(b)];
      }

      const desert = this._sampleGrid(this.desertField, uNorm, vNorm);
      const jungle = this._sampleGrid(this.jungleField, uNorm, vNorm);
      const polar = smoothstep(56, 69, absLat);
      const alpineSnow = smoothstep(0.68, 0.84, h);
      const rockMask = smoothstep(0.54, 0.72, h);

      // Base temperate green -> upland olive
      const elevLand = clamp((h - 0.30) / 0.45, 0, 1);
      let r = 42 + elevLand * 46;
      let g = 132 - elevLand * 18;
      let b = 48 + elevLand * 14;

      // Coastal beach sand near sea level
      const beach = 1.0 - smoothstep(0.30, 0.335, h);
      r = r + (214 - r) * beach * (1 - polar);
      g = g + (196 - g) * beach * (1 - polar);
      b = b + (142 - b) * beach * (1 - polar);

      // Tropical rainforest (Amazon, Congo, India, SE Asia)
      if (jungle > 0.05) {
        const jt = clamp(jungle * 1.15, 0, 1);
        r = r + (20 - r) * jt;
        g = g + (116 - g) * jt;
        b = b + (36 - b) * jt;
      }

      // Deserts (Sahara, Arabia, Outback, Gobi, SW USA)
      if (desert > 0.05) {
        const dt = clamp(desert * 1.25, 0, 1);
        r = r + (212 - r) * dt;
        g = g + (176 - g) * dt;
        b = b + (118 - b) * dt;
      }

      // Rocky mountain slopes
      if (rockMask > 0.01) {
        r = r + (116 - r) * rockMask * 0.85;
        g = g + (112 - g) * rockMask * 0.85;
        b = b + (108 - b) * rockMask * 0.85;
      }

      // Active volcano basalt slopes, dried-up crust & glowing molten caldera/lava flows!
      const volc = this._sampleVolcanoLonLat(uNorm * 360 - 180, latDeg);
      if (volc && volc.d < 1.05) {
        const coneT = 1.0 - smoothstep(0.55, 1.02, volc.d);
        r = r + (38 - r) * coneT;
        g = g + (34 - g) * coneT;
        b = b + (36 - b) * coneT;
        if (volc.lavaHeat > 0.35) {
          const hot = smoothstep(0.35, 0.95, volc.lavaHeat);
          r = 165 + hot * 90;
          g = 32 + hot * 135;
          b = 8 + hot * 28;
        } else if (volc.crustMask > 0.1) {
          r = 34 + volc.lavaHeat * 110;
          g = 24 + volc.lavaHeat * 25;
          b = 24;
        }
        return [Math.trunc(clamp(r, 0, 255)), Math.trunc(clamp(g, 0, 255)), Math.trunc(clamp(b, 0, 255))];
      }

      // Polar tundra/ice & high alpine snowcaps (Himalayas, Andes, Rockies, Alps, Antarctica, Greenland)
      const snow = Math.max(polar, alpineSnow);
      if (snow > 0.01) {
        r = r + (242 - r) * snow;
        g = g + (246 - g) * snow;
        b = b + (252 - b) * snow;
      }

      return [Math.trunc(clamp(r, 0, 255)), Math.trunc(clamp(g, 0, 255)), Math.trunc(clamp(b, 0, 255))];
    }

    heightTo3dAt(h) {
      if (h < 0.30) {
        return Math.pow(h * 10, 1.18);
      }
      // Dramatic towering mountain ranges (Rockies, Himalayas, Andes, Alps, Volcanoes!)
      return 3.65 + Math.pow((h - 0.30) * 16.5, 1.62);
    }

    getAverageColor() {
      return [38, 122, 168];
    }
  }

  const REAL_WORLD_BIOME = new RealWorldBiome();
  DS.RealWorldBiome = RealWorldBiome;
  DS.REAL_WORLD_BIOME = REAL_WORLD_BIOME;
})(window);
