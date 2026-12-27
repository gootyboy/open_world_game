/**
 * biomes.js
 * Exact JavaScript port of src/diamond_square/biome_funcs.py and src/diamond_square/biomes.py.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  // ---------------------------------------------------------------------------
  // Smooth boundary gradient helper (smoothstep blending near color transitions)
  // ---------------------------------------------------------------------------

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function lerpColor(c1, c2, t) {
    return [
      Math.trunc(c1[0] + (c2[0] - c1[0]) * t),
      Math.trunc(c1[1] + (c2[1] - c1[1]) * t),
      Math.trunc(c1[2] + (c2[2] - c1[2]) * t),
    ];
  }

  function evalBandColor(band, h) {
    return typeof band.color === "function" ? band.color(h) : band.color;
  }

  /**
   * Evaluates a height-to-color mapping with smooth gradient transitions near
   * each band threshold (especially lush for water & lava transitions).
   * bands: [{ max: number, color: [r,g,b] | (h)=>[r,g,b], blend?: number }]
   * Last band has max: Infinity (or 1.0).
   */
  function evaluateGradientBands(h, bands) {
    const n = bands.length;
    if (n === 0) return [0, 0, 0];
    if (n === 1) return evalBandColor(bands[0], h);

    // Find which band h falls into
    let idx = n - 1;
    for (let i = 0; i < n - 1; i++) {
      if (h < bands[i].max) {
        idx = i;
        break;
      }
    }

    const baseColor = evalBandColor(bands[idx], h);

    // Check transition near the upper boundary of band idx (to band idx + 1)
    if (idx < n - 1) {
      const edge = bands[idx].max;
      const prevEdge = idx === 0 ? 0.0 : bands[idx - 1].max;
      const nextEdge = idx + 1 === n - 1 ? 1.0 : bands[idx + 1].max;
      const maxHalf = 0.45 * Math.min(edge - prevEdge, nextEdge - edge);
      const halfW = Math.min(bands[idx].blend !== undefined ? bands[idx].blend : 0.025, maxHalf);

      if (halfW > 0 && h > edge - halfW) {
        const t = smoothstep(edge - halfW, edge + halfW, h);
        return lerpColor(baseColor, evalBandColor(bands[idx + 1], h), t);
      }
    }

    // Check transition near the lower boundary of band idx (from band idx - 1)
    if (idx > 0) {
      const edge = bands[idx - 1].max;
      const prevEdge = idx - 1 === 0 ? 0.0 : bands[idx - 2].max;
      const nextEdge = idx === n - 1 ? 1.0 : bands[idx].max;
      const maxHalf = 0.45 * Math.min(edge - prevEdge, nextEdge - edge);
      const halfW = Math.min(bands[idx - 1].blend !== undefined ? bands[idx - 1].blend : 0.025, maxHalf);

      if (halfW > 0 && h < edge + halfW) {
        const t = smoothstep(edge - halfW, edge + halfW, h);
        return lerpColor(evalBandColor(bands[idx - 1], h), baseColor, t);
      }
    }

    return baseColor;
  }

  // ---------------------------------------------------------------------------
  // Built-in height-to-color (htc) functions with smooth water/lava gradients
  // ---------------------------------------------------------------------------

  const DEFAULT_BANDS = [
    { max: 0.2, color: (h) => [0, 0, Math.trunc(100 + h * 80)], blend: 0.045 },     // deep -> shallow water
    { max: 0.3, color: (h) => [0, 50, Math.trunc(150 + h * 80)], blend: 0.025 },    // shallow water -> sand
    { max: 0.35, color: [194, 178, 128], blend: 0.022 },                            // sand -> grass
    { max: 0.5, color: [34, 139, 34], blend: 0.025 },                               // grass -> forest
    { max: 0.6, color: [0, 100, 0], blend: 0.025 },                                 // forest -> rock
    { max: 0.75, color: [120, 110, 100], blend: 0.03 },                             // rock -> mountain
    { max: 0.9, color: [160, 160, 160], blend: 0.03 },                              // mountain -> snow
    { max: Infinity, color: [255, 255, 255] },
  ];

  const DESERT_BANDS = [
    { max: 0.3, color: [200, 171, 133], blend: 0.04 },
    { max: 0.5, color: [189, 162, 126], blend: 0.04 },
    { max: 0.8, color: [179, 153, 119], blend: 0.04 },
    { max: Infinity, color: [168, 144, 122] },
  ];

  const TUNDRA_BANDS = [
    { max: 0.05, color: [0, 0, 120], blend: 0.02 },     // deep icy water -> shallow water
    { max: 0.1, color: [0, 40, 140], blend: 0.02 },     // shallow water -> rock/ice
    { max: 0.3, color: [150, 150, 150], blend: 0.03 },
    { max: 0.4, color: [180, 180, 180], blend: 0.03 },
    { max: Infinity, color: [255, 255, 255] },
  ];

  const TROPICAL_BANDS = [
    { max: 0.3, color: [0, 30, 150], blend: 0.045 },    // deep ocean -> turquoise shallows
    { max: 0.4, color: [0, 80, 180], blend: 0.035 },    // shallows -> beach sand
    { max: 0.6, color: [240, 220, 130], blend: 0.028 }, // beach -> jungle
    { max: 0.8, color: [34, 180, 34], blend: 0.03 },    // jungle -> dense forest
    { max: Infinity, color: [0, 120, 0] },
  ];

  const VOLCANIC_BANDS = [
    { max: 0.2, color: [24, 22, 24], blend: 0.04 },     // obsidian -> dark basalt
    { max: 0.35, color: [42, 36, 36], blend: 0.055 },   // basalt -> dried-up lava crust
    { max: 0.52, color: [62, 20, 14], blend: 0.08 },    // dried-up crust -> cooling magma
    { max: 0.78, color: [195, 48, 6], blend: 0.08 },    // cooling magma -> glowing lava
    { max: Infinity, color: [248, 128, 32] },
  ];

  const SWAMP_BANDS = [
    { max: 0.2, color: [20, 40, 20], blend: 0.045 },    // murky water -> mire
    { max: 0.35, color: [40, 60, 30], blend: 0.04 },    // mire -> bog
    { max: 0.5, color: [70, 90, 50], blend: 0.035 },
    { max: 0.7, color: [90, 120, 70], blend: 0.035 },
    { max: Infinity, color: [130, 160, 110] },
  ];

  const OCEAN_BANDS = [
    { max: 0.2, color: [0, 10, 40], blend: 0.06 },      // abyssal -> deep ocean
    { max: 0.4, color: [0, 30, 80], blend: 0.07 },      // deep -> mid ocean
    { max: 0.7, color: [0, 60, 120], blend: 0.07 },     // mid -> shallow ocean
    { max: 0.9, color: [0, 100, 160], blend: 0.022 },   // shallow water -> shoreline
    { max: 0.95, color: [200, 190, 140], blend: 0.02 }, // shoreline -> dry sand
    { max: Infinity, color: [240, 220, 180] },
  ];

  const MARS_BANDS = [
    { max: 0.2, color: [60, 30, 20], blend: 0.035 },
    { max: 0.35, color: [110, 50, 30], blend: 0.035 },
    { max: 0.55, color: [160, 70, 40], blend: 0.035 },
    { max: 0.7, color: [200, 120, 80], blend: 0.035 },
    { max: 0.85, color: [230, 200, 170], blend: 0.03 },
    { max: Infinity, color: [240, 240, 240] },
  ];

  function defaultBiomeHtc(h) {
    return evaluateGradientBands(h, DEFAULT_BANDS);
  }

  function desertBiomeHtc(h) {
    return evaluateGradientBands(h, DESERT_BANDS);
  }

  function tundraBiomeHtc(h) {
    return evaluateGradientBands(h, TUNDRA_BANDS);
  }

  function tropicalBiomeHtc(h) {
    return evaluateGradientBands(h, TROPICAL_BANDS);
  }

  function volcanicBiomeHtc(h) {
    return evaluateGradientBands(h, VOLCANIC_BANDS);
  }

  function swampBiomeHtc(h) {
    return evaluateGradientBands(h, SWAMP_BANDS);
  }

  function oceanBiomeHtc(h) {
    return evaluateGradientBands(h, OCEAN_BANDS);
  }

  function marsBiomeHtc(h) {
    return evaluateGradientBands(h, MARS_BANDS);
  }

  // ---------------------------------------------------------------------------
  // Built-in height-to-3d (ht3d) functions
  // ---------------------------------------------------------------------------

  function defaultBiomeHt3d(h) {
    return Math.pow(h * 10, 1.5);
  }

  function desertBiomeHt3d(h) {
    return Math.pow(h * 10, 1.2);
  }

  function tundraBiomeHt3d(h) {
    return Math.pow(h * 10, 1.7);
  }

  function tropicalBiomeHt3d(h) {
    return Math.pow(h * 10, 1.35);
  }

  function volcanicBiomeHt3d(h) {
    const inv = 1 - h;
    return Math.pow(inv * 10, 1 + 0.5 * (inv * inv));
  }

  function swampBiomeHt3d(h) {
    return Math.pow(h * 10, 1.1);
  }

  function oceanBiomeHt3d(h) {
    return Math.pow(h * 10, 1.1);
  }

  function marsBiomeHt3d(h) {
    return Math.pow(h * 10, 1.15);
  }

  // ---------------------------------------------------------------------------
  // Biome registry (_BiomeDict) & Biome class
  // ---------------------------------------------------------------------------

  class BiomeDict {
    constructor() {
      this._map = new Map();
    }

    has(name) {
      return this._map.has(name);
    }

    get(name) {
      if (this._map.has(name)) return this._map.get(name);
      // Case-insensitive lookup fallback (e.g. "default" -> "Default")
      const lower = String(name).toLowerCase();
      for (const [k, v] of this._map.entries()) {
        if (k.toLowerCase() === lower) return v;
      }
      return null;
    }

    set(name, biome) {
      this._map.set(name, biome);
    }

    delete(name) {
      return this._map.delete(name);
    }

    names() {
      return Array.from(this._map.keys());
    }

    biomes() {
      return Array.from(this._map.values());
    }

    entries() {
      return Array.from(this._map.entries());
    }

    get size() {
      return this._map.size;
    }
  }

  const ADDED_BIOMES = new BiomeDict();

  class Biome {
    constructor(name = null, htcFunc = defaultBiomeHtc, heightTo3d = defaultBiomeHt3d, meta = {}) {
      if (name === null || name === undefined || String(name).trim() === "") {
        const nums = [-1];
        for (const existingName of ADDED_BIOMES.names()) {
          if (existingName.startsWith("Biome #")) {
            const suffix = existingName.slice("Biome #".length);
            if (/^\d+$/.test(suffix)) {
              nums.push(parseInt(suffix, 10));
            }
          }
        }
        const num = Math.max(...nums) + 1;
        name = `Biome #${num}`;
      }

      this.name = String(name).trim();
      this.heightToColor = htcFunc || defaultBiomeHtc;
      this.heightTo3d = heightTo3d || ((h) => Math.pow(h * 10, 1.4));
      this.isBuiltin = Boolean(meta.isBuiltin);
      this._avgColorCache = null;
    }

    addToBiomes() {
      if (ADDED_BIOMES.has(this.name)) {
        throw new TypeError(
          `You cannot add a biome with the same name as another biome in ADDED_BIOMES: [${ADDED_BIOMES.names().join(", ")}].`
        );
      }
      ADDED_BIOMES.set(this.name, this);
      if (typeof DS.onBiomesChanged === "function") {
        DS.onBiomesChanged("add", this);
      }
      return this;
    }

    removeFromBiomes() {
      if (!ADDED_BIOMES.has(this.name)) {
        throw new TypeError(
          `"${this.name}" biome is not in the list. Biomes must be added before they can be removed.`
        );
      }
      ADDED_BIOMES.delete(this.name);
      if (typeof DS.onBiomesChanged === "function") {
        DS.onBiomesChanged("remove", this);
      }
      return this;
    }

    getAverageColor() {
      if (this._avgColorCache) return this._avgColorCache;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      const steps = 1000;
      for (let i = 0; i < steps; i++) {
        const c = this.heightToColor(i / steps);
        rSum += c[0];
        gSum += c[1];
        bSum += c[2];
      }
      this._avgColorCache = [
        Math.trunc(rSum / steps),
        Math.trunc(gSum / steps),
        Math.trunc(bSum / steps),
      ];
      return this._avgColorCache;
    }

    getContrastingTextColor() {
      const [r, g, b] = this.getAverageColor();
      const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
      return luminance < 128 ? "#ffffff" : "#111111";
    }

    heightToColorAt(h, _u = 0.5, _v = 0.5) {
      return this.heightToColor(h);
    }

    heightTo3dAt(h, _u = 0.5, _v = 0.5) {
      return this.heightTo3d(h);
    }

    getRegionAt(_u = 0.5, _v = 0.5) {
      return this;
    }

    toString() {
      return this.name;
    }
  }

  /**
   * Helper to build a Biome from user-defined color stops [{ maxHeight, color: [r,g,b] }] and 3D exponent.
   */
  function createCustomBiome(name, stops, exponent = 1.4, invert3d = false) {
    const sorted = stops
      .map((s) => ({ max: Number(s.maxHeight), color: s.color.slice(0, 3), blend: 0.035 }))
      .sort((a, b) => a.max - b.max);
    if (sorted.length > 0) {
      sorted[sorted.length - 1].max = Infinity;
    }

    const htc = (h) => evaluateGradientBands(h, sorted);

    const expVal = Number(exponent);
    const ht3d = invert3d
      ? (h) => Math.pow((1 - h) * 10, expVal)
      : (h) => Math.pow(h * 10, expVal);

    return new Biome(name, htc, ht3d, { isBuiltin: false });
  }

  /**
   * Compiles and validates user-provided htc_func(h) and height_to_3d(h) function bodies,
   * matching the Biome(name, htc_func, height_to_3d) class API.
   */
  function compileBiomeFunctions(htcBody, ht3dBody) {
    let rawHtc;
    try {
      rawHtc = new Function("h", htcBody);
    } catch (err) {
      throw new Error(`htc_func(h) syntax error: ${err.message}`);
    }

    const htcFunc = (h) => {
      const res = rawHtc(h);
      if (!Array.isArray(res) || res.length < 3) {
        throw new Error("htc_func(h) must return an [r, g, b] array (0–255).");
      }
      const r = Number(res[0]);
      const g = Number(res[1]);
      const b = Number(res[2]);
      if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
        throw new Error("htc_func(h) returned non-numeric RGB values.");
      }
      return [
        Math.max(0, Math.min(255, Math.trunc(r))),
        Math.max(0, Math.min(255, Math.trunc(g))),
        Math.max(0, Math.min(255, Math.trunc(b))),
      ];
    };

    let heightTo3d = null;
    const trimmedHt3d = (ht3dBody || "").trim();
    if (trimmedHt3d.length > 0) {
      let rawHt3d;
      try {
        // Allow either a single expression like "(h * 10) ** 1.35" or a full body with "return ..."
        const body = /\breturn\b/.test(trimmedHt3d) ? trimmedHt3d : `return (${trimmedHt3d});`;
        rawHt3d = new Function("h", body);
      } catch (err) {
        throw new Error(`height_to_3d(h) syntax error: ${err.message}`);
      }
      heightTo3d = (h) => {
        const val = Number(rawHt3d(h));
        if (!Number.isFinite(val)) {
          throw new Error("height_to_3d(h) must return a finite number.");
        }
        return val;
      };
    }

    // Validate across sample heights in [0, 1]
    for (const sampleH of [0.0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0]) {
      htcFunc(sampleH);
      if (heightTo3d) heightTo3d(sampleH);
    }

    return { htcFunc, heightTo3d };
  }

  // Register all 8 built-in biomes in the exact same order as biomes.py
  const DEFAULT_BIOME = new Biome("Default", defaultBiomeHtc, defaultBiomeHt3d, { isBuiltin: true }).addToBiomes();
  const DESERT_BIOME = new Biome("Desert", desertBiomeHtc, desertBiomeHt3d, { isBuiltin: true }).addToBiomes();
  const TUNDRA_BIOME = new Biome("Tundra", tundraBiomeHtc, tundraBiomeHt3d, { isBuiltin: true }).addToBiomes();
  const TROPICAL_BIOME = new Biome("Tropical", tropicalBiomeHtc, tropicalBiomeHt3d, { isBuiltin: true }).addToBiomes();
  const VOLCANIC_BIOME = new Biome("Volcanic", volcanicBiomeHtc, volcanicBiomeHt3d, { isBuiltin: true }).addToBiomes();
  const SWAMP_BIOME = new Biome("Swamp", swampBiomeHtc, swampBiomeHt3d, { isBuiltin: true }).addToBiomes();
  const OCEAN_BIOME = new Biome("Ocean", oceanBiomeHtc, oceanBiomeHt3d, { isBuiltin: true }).addToBiomes();
  const MARS_BIOME = new Biome("Mars", marsBiomeHtc, marsBiomeHt3d, { isBuiltin: true }).addToBiomes();

  // Export
  DS.ADDED_BIOMES = ADDED_BIOMES;
  DS.Biome = Biome;
  DS.createCustomBiome = createCustomBiome;
  DS.compileBiomeFunctions = compileBiomeFunctions;
  DS.onBiomesChanged = null;

  // Also expose Biome & ADDED_BIOMES globally for direct console usage like the Python package
  global.Biome = Biome;
  global.ADDED_BIOMES = ADDED_BIOMES;

  DS.DEFAULT_BIOME = DEFAULT_BIOME;
  DS.DESERT_BIOME = DESERT_BIOME;
  DS.TUNDRA_BIOME = TUNDRA_BIOME;
  DS.TROPICAL_BIOME = TROPICAL_BIOME;
  DS.VOLCANIC_BIOME = VOLCANIC_BIOME;
  DS.SWAMP_BIOME = SWAMP_BIOME;
  DS.OCEAN_BIOME = OCEAN_BIOME;
  DS.MARS_BIOME = MARS_BIOME;

  DS.biomeFuncs = {
    defaultBiomeHtc,
    desertBiomeHtc,
    tundraBiomeHtc,
    tropicalBiomeHtc,
    volcanicBiomeHtc,
    swampBiomeHtc,
    oceanBiomeHtc,
    marsBiomeHtc,
    defaultBiomeHt3d,
    desertBiomeHt3d,
    tundraBiomeHt3d,
    tropicalBiomeHt3d,
    volcanicBiomeHt3d,
    swampBiomeHt3d,
    oceanBiomeHt3d,
    marsBiomeHt3d,
  };
})(window);
