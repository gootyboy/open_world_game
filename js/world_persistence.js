/**
 * world_persistence.js
 * Saves and restores persistent Real World destruction & wastelands to localStorage:
 * - Nuclear Wastelands (nukedZones — flattened mountains, scorched craters & map overlays)
 * - Destroyed Airports, Helipads, Parking Lots & Seaports (destroyedHubKeys)
 * - Destroyed Planes, Helis, Cars & Boats (destroyedAircraftKeys)
 * - Collapsed City Skyscrapers (destroyedBuildings)
 * - Collapsed Iconic World Landmarks (destroyedLandmarkKeys)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const WORLD_STORAGE_KEY = "open_world_game_world_v17";
  try { global.localStorage.removeItem("open_world_game_world_v16"); } catch (_e) {}

  class WorldPersistence {
    constructor() {
      this.data = this._load();
    }

    _empty() {
      return {
        nukedZones: [],
        destroyedHubKeys: [],
        destroyedAircraftKeys: [],
        destroyedBuildings: [],
        destroyedCityKeys: [],
        destroyedLandmarkKeys: [],
      };
    }

    _load() {
      try {
        const raw = global.localStorage.getItem(WORLD_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return {
              nukedZones: Array.isArray(parsed.nukedZones) ? parsed.nukedZones : [],
              destroyedHubKeys: Array.isArray(parsed.destroyedHubKeys) ? parsed.destroyedHubKeys : [],
              destroyedAircraftKeys: Array.isArray(parsed.destroyedAircraftKeys) ? parsed.destroyedAircraftKeys : [],
              destroyedBuildings: Array.isArray(parsed.destroyedBuildings) ? parsed.destroyedBuildings : [],
              destroyedCityKeys: Array.isArray(parsed.destroyedCityKeys) ? parsed.destroyedCityKeys : [],
              destroyedLandmarkKeys: Array.isArray(parsed.destroyedLandmarkKeys) ? parsed.destroyedLandmarkKeys : [],
            };
          }
        }
      } catch (_e) {}
      return this._empty();
    }

    saveFromView(view3d) {
      if (!view3d) return;
      try {
        if (view3d.nukes && Array.isArray(view3d.nukes.nukedZones)) {
          this.data.nukedZones = view3d.nukes.nukedZones.slice();
        }
        if (view3d.airports) {
          if (view3d.airports.destroyedHubKeys) this.data.destroyedHubKeys = [...view3d.airports.destroyedHubKeys];
          if (view3d.airports.destroyedAircraftKeys) this.data.destroyedAircraftKeys = [...view3d.airports.destroyedAircraftKeys];
        }
        if (view3d.cities && view3d.cities.destroyedBuildings) {
          this.data.destroyedBuildings = [...view3d.cities.destroyedBuildings];
        }
        if (view3d.cities && view3d.cities.destroyedCityKeys) {
          this.data.destroyedCityKeys = [...view3d.cities.destroyedCityKeys];
        }
        if (view3d.landmarks && view3d.landmarks.destroyedLandmarkKeys) {
          this.data.destroyedLandmarkKeys = [...view3d.landmarks.destroyedLandmarkKeys];
        }
        global.localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify(this.data));
      } catch (_e) {}
    }

    restoreIntoView(view3d) {
      if (!view3d) return;
      this.data = this._load();
      if (view3d.nukes) {
        view3d.nukes.nukedZones.length = 0;
        for (const z of this.data.nukedZones) view3d.nukes.nukedZones.push(z);
        view3d.nukes._nextId = Math.max(1, this.data.nukedZones.length + 1);
        DS.nukedZones = view3d.nukes.nukedZones;
      }
      if (view3d.airports) {
        for (const k of this.data.destroyedHubKeys) view3d.airports.destroyedHubKeys.add(k);
        for (const k of this.data.destroyedAircraftKeys) view3d.airports.destroyedAircraftKeys.add(k);
        // Also ensure every hub inside any restored Nuclear Wasteland stays permanently destroyed!
        if (this.data.nukedZones.length > 0) {
          const inAnyNuke = (lon, lat) => this.data.nukedZones.some((z) => {
            let dLon = Math.abs(lon - z.lon);
            if (dLon > 180) dLon = 360 - dLon;
            return Math.hypot(dLon, lat - z.lat) <= z.radiusDeg;
          });
          const dh = view3d.airports.destroyedHubKeys;
          if (DS.GLOBAL_INTL_AIRPORTS) for (const [lon, lat] of DS.GLOBAL_INTL_AIRPORTS) if (inAnyNuke(lon, lat)) dh.add(`rw_ap_${lon}_${lat}_0`);
          if (DS.GLOBAL_PARKING_LOTS) for (const [lon, lat] of DS.GLOBAL_PARKING_LOTS) if (inAnyNuke(lon, lat)) dh.add(`rw_lot_${lon}_${lat}_0`);
          if (DS.GLOBAL_HELIPADS) for (const [lon, lat] of DS.GLOBAL_HELIPADS) if (inAnyNuke(lon, lat)) dh.add(`rw_hp_${lon}_${lat}_0`);
          if (DS.GLOBAL_SEAPORTS) for (const [lon, lat] of DS.GLOBAL_SEAPORTS) if (inAnyNuke(lon, lat)) dh.add(`rw_port_${lon}_${lat}_0`);
          if (view3d.landmarks && DS.GLOBAL_LANDMARKS) {
            for (const [id, lon, lat] of DS.GLOBAL_LANDMARKS) if (inAnyNuke(lon, lat)) view3d.landmarks.destroyedLandmarkKeys.add(id);
          }
          if (view3d.cities && view3d.cities.destroyedCityKeys && DS.GLOBAL_CITIES) {
            for (const [lon, lat, name] of DS.GLOBAL_CITIES) if (inAnyNuke(lon, lat)) view3d.cities.destroyedCityKeys.add(name);
          }
        }
      }
      if (view3d.cities) {
        for (const k of this.data.destroyedBuildings) view3d.cities.destroyedBuildings.add(k);
        if (view3d.cities.destroyedCityKeys && Array.isArray(this.data.destroyedCityKeys)) {
          for (const k of this.data.destroyedCityKeys) view3d.cities.destroyedCityKeys.add(k);
        }
      }
      if (view3d.landmarks) {
        for (const k of this.data.destroyedLandmarkKeys) view3d.landmarks.destroyedLandmarkKeys.add(k);
      }
    }

    resetWorld(view3d) {
      this.data = this._empty();
      try { global.localStorage.removeItem(WORLD_STORAGE_KEY); } catch (_e) {}
      if (!view3d) return;
      if (view3d.nukes) { view3d.nukes.nukedZones.length = 0; DS.nukedZones = view3d.nukes.nukedZones; }
      if (view3d.airports) {
        view3d.airports.destroyedHubKeys.clear();
        view3d.airports.destroyedAircraftKeys.clear();
      }
      if (view3d.cities) {
        view3d.cities.destroyedBuildings.clear();
        if (view3d.cities.destroyedCityKeys) view3d.cities.destroyedCityKeys.clear();
      }
      if (view3d.landmarks) view3d.landmarks.destroyedLandmarkKeys.clear();
    }
  }

  DS.worldPersistence = new WorldPersistence();
  DS.WorldPersistence = WorldPersistence;
})(window);
