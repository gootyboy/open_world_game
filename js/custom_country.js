/**
 * custom_country.js
 * Player-Owned Custom Mini-Country System (1 country per player):
 * - Step 1: Draw custom polygon borders on the Earth map (ocean island or mainland), priced by area
 * - Step 2: Paint Geography inside your borders for FREE (Volcano, Mountains, Plains, Desert, Snow, Lake)
 * - Step 3: Build Places inside your borders (City, Airport, Helipad, Parking Lot, Seaport)
 * - Step 4: Upgrade Military (Air Force, Army, Navy) to boost Country Power & spawn allied units
 * - Step 5: Go to War (Your Country vs. Any Nation) — win big coins or lose if wiped out / self-nuked!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const COUNTRY_STORAGE_KEY = "open_world_game_country_v7";
  try { global.localStorage.removeItem("open_world_game_country_v6"); } catch (_e) {}

  const PLACE_COSTS = {
    city: { label: "City", icon: "🏙️", price: 2500 },
    airport: { label: "Airport", icon: "✈️", price: 3000 },
    helipad: { label: "Helipad", icon: "🚁", price: 1500 },
    parking: { label: "Parking Lot", icon: "🚗", price: 1000 },
    seaport: { label: "Seaport", icon: "⚓", price: 2500 },
  };

  const GEO_TYPES = {
    volcano: { label: "Volcano", icon: "🌋", color: "#ef4444" },
    mountains: { label: "Mountains", icon: "⛰️", color: "#94a3b8" },
    plains: { label: "Plains", icon: "🌾", color: "#4ade80" },
    desert: { label: "Desert", icon: "🏜️", color: "#fbbf24" },
    snow: { label: "Snow Peaks", icon: "❄️", color: "#e2e8f0" },
    lake: { label: "Lake", icon: "🌊", color: "#38bdf8" },
  };

  const MILITARY_BRANCHES = [
    { key: "air", label: "Air Force (Allied Jets)", icon: "✈️", basePrice: 4000, powerPerLv: 25 },
    { key: "army", label: "Army (Allied Tanks)", icon: "🛡️", basePrice: 3500, powerPerLv: 20 },
    { key: "navy", label: "Navy (Allied Warships)", icon: "⚓", basePrice: 4500, powerPerLv: 25 },
  ];

  function polygonAreaDeg2(pts) {
    if (!pts || pts.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a.lon * b.lat - b.lon * a.lat;
    }
    return Math.abs(sum) * 0.5;
  }

  function pointInPolygon(lon, lat, pts) {
    if (!pts || pts.length < 3) return false;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].lon, yi = pts[i].lat;
      const xj = pts[j].lon, yj = pts[j].lat;
      const intersect = ((yi > lat) !== (yj > lat)) && (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function distToPolygonEdge(lon, lat, pts) {
    let minD = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b.lon - a.lon, dy = b.lat - a.lat;
      const len2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((lon - a.lon) * dx + (lat - a.lat) * dy) / len2));
      const d = Math.hypot(lon - (a.lon + t * dx), lat - (a.lat + t * dy));
      if (d < minD) minD = d;
    }
    return minD;
  }

  function calcLandPrice(pts) {
    const area = polygonAreaDeg2(pts);
    return Math.max(2500, Math.round((2500 + area * 150) / 500) * 500);
  }

  function calcCentroid(pts) {
    if (!pts || pts.length === 0) return { lon: 0, lat: 0 };
    let slon = 0, slat = 0;
    for (const p of pts) { slon += p.lon; slat += p.lat; }
    return { lon: slon / pts.length, lat: slat / pts.length };
  }

  function calcCountryBoxPower(box) {
    if (!box) return 50;
    const w = Math.abs((box[2] || 0) - (box[1] || 0));
    const h = Math.abs((box[4] || 0) - (box[3] || 0));
    return Math.max(30, Math.min(350, Math.round(25 + Math.sqrt(w * h) * 7.5)));
  }

  class CustomCountryManager {
    constructor() {
      this.country = this._load();
      this.draftPoints = [];
      this.activeWar = null; // { enemyName, enemyBox, enemyPower, rewardCoins, startMs, endMs }
    }

    _load() {
      try {
        const raw = global.localStorage.getItem(COUNTRY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.polygon) && parsed.polygon.length >= 3) return parsed;
        }
      } catch (_e) {}
      return null;
    }

    save() {
      try {
        if (this.country) global.localStorage.setItem(COUNTRY_STORAGE_KEY, JSON.stringify(this.country));
        else global.localStorage.removeItem(COUNTRY_STORAGE_KEY);
      } catch (_e) {}
    }

    reset() {
      this.country = null;
      this.draftPoints = [];
      this.activeWar = null;
      this.save();
    }

    hasCountry() {
      return Boolean(this.country && this.country.polygon && this.country.polygon.length >= 3);
    }

    isInsideCountry(lon, lat) {
      return this.hasCountry() && pointInPolygon(lon, lat, this.country.polygon);
    }

    getPower() {
      if (!this.hasCountry()) return 0;
      const m = this.country.military || { air: 0, army: 0, navy: 0 };
      const placesBonus = (this.country.places || []).length * 8;
      return 20 + (m.air || 0) * 25 + (m.army || 0) * 20 + (m.navy || 0) * 25 + placesBonus;
    }

    getMilitaryUpgradeCost(branchKey) {
      const b = MILITARY_BRANCHES.find((x) => x.key === branchKey);
      if (!b || !this.hasCountry()) return Infinity;
      const lv = (this.country.military && this.country.military[branchKey]) || 0;
      if (lv >= 5) return Infinity;
      return Math.round(b.basePrice * Math.pow(1.65, lv) / 100) * 100;
    }

    upgradeMilitary(branchKey) {
      if (!this.hasCountry()) return { ok: false, reason: "Create your country first!" };
      const lv = (this.country.military && this.country.military[branchKey]) || 0;
      if (lv >= 5) return { ok: false, reason: "Already Max Level (5)" };
      const cost = this.getMilitaryUpgradeCost(branchKey);
      if (!DS.coins || !DS.coins.spend(cost, `Upgraded ${branchKey.toUpperCase()} to Lv.${lv + 1}`)) {
        return { ok: false, reason: `Need ${cost.toLocaleString()} 🪙` };
      }
      this.country.military[branchKey] = lv + 1;
      this.save();
      return { ok: true, level: lv + 1 };
    }

    foundCountry(name, color, pts, view3d) {
      if (!pts || pts.length < 3) return { ok: false, reason: "Click at least 3 corners on the map!" };
      const price = calcLandPrice(pts);
      if (!DS.coins || !DS.coins.spend(price, `Founded ${name}!`)) {
        return { ok: false, reason: `Need ${price.toLocaleString()} 🪙 to buy this land!` };
      }
      const center = calcCentroid(pts);
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (const p of pts) {
        if (p.lon < minLon) minLon = p.lon;
        if (p.lon > maxLon) maxLon = p.lon;
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
      }
      this.country = {
        name: String(name || "New Republic").trim().slice(0, 24) || "New Republic",
        color: color || "#38bdf8",
        polygon: pts.map((p) => ({ lon: Number(p.lon.toFixed(2)), lat: Number(p.lat.toFixed(2)) })),
        bounds: { minLon, maxLon, minLat, maxLat },
        center,
        area: Number(polygonAreaDeg2(pts).toFixed(1)),
        geoZones: [],
        places: [],
        military: { air: 1, army: 1, navy: 0 },
        warsWon: 0,
      };
      this.draftPoints = [];
      this.save();
      this._refreshLoadedChunks(view3d);
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "end", text: `🏴 FOUNDED ${this.country.name.toUpperCase()}! Paint geography & build places in Shop → My Country!` });
      }
      return { ok: true, country: this.country };
    }

    paintGeography(lon, lat, geoType, radiusDeg, view3d) {
      if (!this.hasCountry()) return { ok: false, reason: "Create your country first!" };
      if (!this.isInsideCountry(lon, lat)) return { ok: false, reason: "You can only paint geography INSIDE your own country borders!" };
      if (!GEO_TYPES[geoType]) return { ok: false, reason: "Invalid geography type" };
      this.country.geoZones.push({
        type: geoType,
        lon: Number(lon.toFixed(2)),
        lat: Number(lat.toFixed(2)),
        radiusDeg: Math.max(0.8, Math.min(6.0, radiusDeg || 2.0)),
      });
      this.save();
      this._refreshLoadedChunks(view3d);
      return { ok: true };
    }

    buildPlace(lon, lat, placeType, view3d) {
      if (!this.hasCountry()) return { ok: false, reason: "Create your country first!" };
      if (!this.isInsideCountry(lon, lat)) return { ok: false, reason: "You can only build places INSIDE your own country borders!" };
      const spec = PLACE_COSTS[placeType];
      if (!spec) return { ok: false, reason: "Invalid place type" };
      if (!DS.coins || !DS.coins.spend(spec.price, `Built ${spec.label} in ${this.country.name}`)) {
        return { ok: false, reason: `Need ${spec.price.toLocaleString()} 🪙` };
      }
      const id = `cp_${Date.now()}_${Math.floor(Math.random() * 999)}`;
      const entry = {
        id,
        type: placeType,
        lon: Number(lon.toFixed(2)),
        lat: Number(lat.toFixed(2)),
        name: `${this.country.name} ${spec.label}`,
        destroyed: false,
      };
      this.country.places.push(entry);
      this._registerPlaceInWorldCatalogs(entry);
      this.save();
      if (view3d && view3d.airports) view3d.airports.syncAirports(view3d);
      return { ok: true, place: entry };
    }

    _registerPlaceInWorldCatalogs(p) {
      if (!p || p.destroyed) return;
      if (p.type === "airport" && DS.GLOBAL_INTL_AIRPORTS && !DS.GLOBAL_INTL_AIRPORTS.some((x) => x[0] === p.lon && x[1] === p.lat)) {
        DS.GLOBAL_INTL_AIRPORTS.push([p.lon, p.lat, p.name]);
      } else if (p.type === "helipad" && DS.GLOBAL_HELIPADS && !DS.GLOBAL_HELIPADS.some((x) => x[0] === p.lon && x[1] === p.lat)) {
        DS.GLOBAL_HELIPADS.push([p.lon, p.lat, p.name]);
      } else if (p.type === "parking" && DS.GLOBAL_PARKING_LOTS && !DS.GLOBAL_PARKING_LOTS.some((x) => x[0] === p.lon && x[1] === p.lat)) {
        DS.GLOBAL_PARKING_LOTS.push([p.lon, p.lat, p.name]);
      } else if (p.type === "seaport" && DS.GLOBAL_SEAPORTS && !DS.GLOBAL_SEAPORTS.some((x) => x[0] === p.lon && x[1] === p.lat)) {
        DS.GLOBAL_SEAPORTS.push([p.lon, p.lat, p.name]);
      } else if (p.type === "city" && DS.GLOBAL_CITIES && !DS.GLOBAL_CITIES.some((x) => x[0] === p.lon && x[1] === p.lat)) {
        DS.GLOBAL_CITIES.push([p.lon, p.lat, p.name, 1, 2.5, "modern"]);
      }
    }

    syncCatalogsOnLoad() {
      if (!this.hasCountry() || !Array.isArray(this.country.places)) return;
      for (const p of this.country.places) this._registerPlaceInWorldCatalogs(p);
    }

    declareWar(enemyBox, view3d) {
      if (!this.hasCountry()) return { ok: false, reason: "Create your country first!" };
      if (!enemyBox || !view3d || !view3d.warZones) return { ok: false, reason: "Pick a valid rival country on the map!" };
      if (view3d.warZones.isCountryNuked && view3d.warZones.isCountryNuked(enemyBox)) {
        return { ok: false, reason: `☢️ ${enemyBox[0]} is a nuclear wasteland and cannot go to war!` };
      }
      const b = this.country.bounds;
      const myBox = [this.country.name, b.minLon, b.maxLon, b.minLat, b.maxLat];
      const stats = DS.getRivalCountryStats ? DS.getRivalCountryStats(enemyBox) : { name: enemyBox[0], power: calcCountryBoxPower(enemyBox), baseHp: 15, rewardCoins: 10000 };
      const myPower = this.getPower();
      const war = view3d.warZones.forceStartWar(myBox, enemyBox);
      if (war) {
        war.isPlayerCountryWar = true;
        war.endMs = Number.MAX_SAFE_INTEGER; // Lasts forever until Victory, Defeat, or Peace!
      }
      this.activeWar = {
        warId: war ? war.id : null,
        enemyName: stats.name,
        enemyPower: stats.power,
        myPower,
        rewardCoins: stats.rewardCoins,
      };
      if (DS.CountryWarBattleManager && view3d.scene) {
        if (!DS.countryBattle) DS.countryBattle = new DS.CountryWarBattleManager(view3d.scene);
        DS.countryBattle.startBattle(this.country, enemyBox, stats, view3d);
      }
      if (view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "start",
          text: `⚔️ ${this.country.name.toUpperCase()} (⚡${myPower}) vs ${stats.name.toUpperCase()} (⚡${stats.power}) — Protect your Home Base or capture theirs! (+${stats.rewardCoins.toLocaleString()} 🪙)`,
        });
      }
      return { ok: true, war: this.activeWar };
    }

    makePeace(view3d) {
      if (DS.countryBattle && DS.countryBattle.active) {
        DS.countryBattle.endBattle("peace", view3d);
      } else {
        this.activeWar = null;
      }
    }

    onNuclearDetonation(lon, lat, radiusDeg, view3d) {
      if (!this.hasCountry()) return;
      const c = this.country.center;
      let dLon = Math.abs(lon - c.lon);
      if (dLon > 180) dLon = 360 - dLon;
      if (Math.hypot(dLon, lat - c.lat) <= radiusDeg) {
        if (DS.countryBattle && DS.countryBattle.active) {
          DS.countryBattle.endBattle("lose", view3d);
        }
        this.activeWar = null;
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "hit",
            text: `☢️ DISASTER! You nuked your own country (${this.country.name}) — War Lost!`,
          });
        }
      }
    }

    // Terrain height modifier called by real_world_biome.js so custom land & painted geography
    // look 100% like real Diamond-Square countries (beaches, organic coastlines, rolling hills & craggy peaks)!
    modifyElevationAt(lon, lat, baseElev, dsVal = 0.5) {
      if (!this.hasCountry()) return baseElev;
      const b = this.country.bounds;
      if (b && (lon < b.minLon - 1.2 || lon > b.maxLon + 1.2 || lat < b.minLat - 1.2 || lat > b.maxLat + 1.2)) return baseElev;
      if (!pointInPolygon(lon, lat, this.country.polygon)) return baseElev;

      // Smoothly blend shoreline from sea -> sandy beach -> rolling Diamond-Square green hills!
      const edgeDist = distToPolygonEdge(lon, lat, this.country.polygon);
      const coastT = Math.max(0, Math.min(1, (edgeDist + (dsVal - 0.5) * 0.28) / 0.55));
      const smoothCoast = coastT * coastT * (3 - 2 * coastT);
      const naturalLandH = 0.305 + smoothCoast * (0.045 + dsVal * 0.165);
      let h = Math.max(baseElev, naturalLandH);

      const zones = this.country.geoZones || [];
      for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        const d = Math.hypot(lon - z.lon, lat - z.lat);
        if (d > z.radiusDeg) continue;
        const f = 1 - d / z.radiusDeg;
        const sm = f * f * (3 - 2 * f);
        const crag = 0.78 + dsVal * 0.44;
        if (z.type === "volcano") continue; // Handled identically to real Earth volcanoes by real_world_biome.js (_sampleVolcanoLonLat + Diamond-Square)!
        else if (z.type === "mountains") h = Math.max(h, 0.36 + sm * 0.44 * crag);
        else if (z.type === "snow") h = Math.max(h, 0.40 + sm * 0.48 * crag);
        else if (z.type === "plains") h = h * (1 - sm) + (0.335 + dsVal * 0.045) * sm;
        else if (z.type === "desert") h = h * (1 - sm) + (0.365 + dsVal * 0.075) * sm;
        else if (z.type === "lake") h = h * (1 - sm) + 0.22 * sm;
      }
      return Math.max(0.05, Math.min(0.98, h));
    }

    _refreshLoadedChunks(view3d) {
      if (!view3d || !view3d.chunkMap || !view3d.chunkGroup) return;
      for (const ch of view3d.chunkMap.values()) {
        if (ch.mesh) {
          view3d.chunkGroup.remove(ch.mesh);
          if (ch.mesh.geometry) ch.mesh.geometry.dispose();
        }
      }
      view3d.chunkMap.clear();
      if (view3d._chunkQueue) view3d._chunkQueue.length = 0;
      const focus = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;
      if (focus && view3d._recenterInfiniteTiles) view3d._recenterInfiniteTiles(focus.x, focus.z, true);
    }

    drawOnMap(canvas, viewState, countryMode) {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cw = canvas.width, ch = canvas.height;
      const zoom = (viewState && viewState.zoom) || 1.0;
      const centerU = viewState && viewState.centerU !== undefined ? viewState.centerU : 0.5;
      const centerV = viewState && viewState.centerV !== undefined ? viewState.centerV : 0.5;
      const baseScale = Math.min(cw / 2.0, ch) * 0.94;
      const mapW = baseScale * 2.0 * zoom;
      const mapH = baseScale * zoom;
      const toScreen = (lon, lat) => {
        let du = (lon + 180) / 360 - centerU;
        if (du > 0.5) du -= 1.0;
        if (du < -0.5) du += 1.0;
        return { x: cw * 0.5 + du * mapW, y: ch * 0.5 + ((90 - lat) / 180 - centerV) * mapH };
      };

      ctx.save();
      // 1. Draw founded custom country as real lush green landmass + colored border + geography zones + label
      if (this.hasCountry()) {
        const c = this.country;
        ctx.beginPath();
        c.polygon.forEach((p, idx) => {
          const pt = toScreen(p.lon, p.lat);
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        ctx.fillStyle = "rgba(56, 136, 68, 0.86)";
        ctx.fill();
        ctx.lineWidth = 2.6 * dpr;
        ctx.strokeStyle = c.color;
        ctx.stroke();

        for (const z of c.geoZones || []) {
          const spec = GEO_TYPES[z.type];
          const pt = toScreen(z.lon, z.lat);
          const rx = (z.radiusDeg / 360) * mapW;
          const ry = (z.radiusDeg / 180) * mapH;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, Math.max(5 * dpr, rx), Math.max(5 * dpr, ry), 0, 0, Math.PI * 2);
          ctx.fillStyle = `${(spec && spec.color) || "#4ade80"}55`;
          ctx.fill();
          if (spec && spec.icon) {
            ctx.font = `${Math.round(13 * dpr)}px system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(spec.icon, pt.x, pt.y);
          }
        }
        const cp = toScreen(c.center.lon, c.center.lat);
        ctx.font = `800 ${Math.round(12 * dpr)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
        ctx.fillText(`🏴 ${c.name.toUpperCase()}`, cp.x + 1, cp.y + 1);
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(`🏴 ${c.name.toUpperCase()}`, cp.x, cp.y);
      }

      // 2. Draw in-progress polygon draft when in draw_land mode
      if (countryMode === "draw_land" && this.draftPoints.length > 0) {
        ctx.beginPath();
        this.draftPoints.forEach((p, idx) => {
          const pt = toScreen(p.lon, p.lat);
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        if (this.draftPoints.length >= 3) ctx.closePath();
        ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
        ctx.fill();
        ctx.lineWidth = 2.6 * dpr;
        ctx.strokeStyle = "#38bdf8";
        ctx.setLineDash([6 * dpr, 4 * dpr]);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < this.draftPoints.length; i++) {
          const pt = toScreen(this.draftPoints[i].lon, this.draftPoints[i].lat);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, (i === 0 ? 7 : 5) * dpr, 0, Math.PI * 2);
          ctx.fillStyle = i === 0 ? "#4ade80" : "#38bdf8";
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawOnCornerMinimap(canvas) {
      if (!canvas || !this.hasCountry()) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const cw = canvas.width, ch = canvas.height;
      const c = this.country;
      ctx.save();
      ctx.beginPath();
      c.polygon.forEach((p, idx) => {
        const x = ((p.lon + 180) / 360) * cw;
        const y = ((90 - p.lat) / 180) * ch;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(74, 175, 86, 0.92)";
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = c.color || "#38bdf8";
      ctx.stroke();
      ctx.restore();
    }
  }

  DS.customCountry = new CustomCountryManager();
  DS.COUNTRY_PLACE_COSTS = PLACE_COSTS;
  DS.COUNTRY_GEO_TYPES = GEO_TYPES;
  DS.COUNTRY_MILITARY_BRANCHES = MILITARY_BRANCHES;
  DS.calcLandPrice = calcLandPrice;
  DS.calcCountryBoxPower = calcCountryBoxPower;
  setTimeout(() => DS.customCountry.syncCatalogsOnLoad(), 50);
})(window);
