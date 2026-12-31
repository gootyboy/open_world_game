/**
 * world_restoration.js
 * Two-Step World Restoration System (Shop -> 🌱 Restoration tab):
 * 1) restore_place (10,000 coins): Rebuild 1 destroyed City, Landmark, Airport, Helipad, Seaport, or Parking Lot
 *    (ONLY outside active Nuclear Wastelands — war damage or cleansed land!)
 * 2) restore_nuke (40,000 coins): Cleanse 1 small Nuclear Bomb wasteland (land, mountains, ocean & radiation ONLY — places stay ruins!)
 * 3) restore_mega_nuke (600,000 coins): Cleanse 1 Tsar Mega-Nuke wasteland (land, mountains, ocean & radiation ONLY — places stay ruins!)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function distDeg(lon1, lat1, lon2, lat2) {
    let dLon = Math.abs(lon1 - lon2);
    if (dLon > 180) dLon = 360 - dLon;
    return Math.hypot(dLon, lat1 - lat2);
  }

  function isWastelandAt(lon, lat, view3d) {
    return Boolean(view3d && view3d.nukes && view3d.nukes.isLonLatWasteland && view3d.nukes.isLonLatWasteland(lon, lat));
  }

  function listDestroyedPlaces(view3d) {
    const out = [];
    if (!view3d) return out;
    const dh = view3d.airports && view3d.airports.destroyedHubKeys ? view3d.airports.destroyedHubKeys : null;
    const hasHubPrefix = (prefix) => {
      if (!dh) return false;
      if (dh.has(`${prefix}_0`)) return true;
      for (const k of dh) if (k.startsWith(`${prefix}_`)) return true;
      return false;
    };

    if (dh && DS.GLOBAL_INTL_AIRPORTS) {
      for (const [lon, lat, name] of DS.GLOBAL_INTL_AIRPORTS) {
        const prefix = `rw_ap_${lon}_${lat}`;
        if (hasHubPrefix(prefix)) {
          out.push({ type: "airport", keyPrefix: prefix, lon, lat, name: `${name} (Airport)`, icon: "✈️", blocked: isWastelandAt(lon, lat, view3d) });
        }
      }
    }
    if (dh && DS.GLOBAL_HELIPADS) {
      for (const [lon, lat, name] of DS.GLOBAL_HELIPADS) {
        const prefix = `rw_hp_${lon}_${lat}`;
        if (hasHubPrefix(prefix)) {
          out.push({ type: "helipad", keyPrefix: prefix, lon, lat, name: `${name} (Helipad)`, icon: "🚁", blocked: isWastelandAt(lon, lat, view3d) });
        }
      }
    }
    if (dh && DS.GLOBAL_PARKING_LOTS) {
      for (const [lon, lat, name] of DS.GLOBAL_PARKING_LOTS) {
        const prefix = `rw_lot_${lon}_${lat}`;
        if (hasHubPrefix(prefix)) {
          out.push({ type: "parking", keyPrefix: prefix, lon, lat, name: `${name} (Parking Lot)`, icon: "🚗", blocked: isWastelandAt(lon, lat, view3d) });
        }
      }
    }
    if (dh && DS.GLOBAL_SEAPORTS) {
      for (const [lon, lat, name] of DS.GLOBAL_SEAPORTS) {
        const prefix = `rw_port_${lon}_${lat}`;
        if (hasHubPrefix(prefix)) {
          out.push({ type: "seaport", keyPrefix: prefix, lon, lat, name: `${name} (Seaport)`, icon: "⚓", blocked: isWastelandAt(lon, lat, view3d) });
        }
      }
    }
    const dlm = view3d.landmarks && view3d.landmarks.destroyedLandmarkKeys ? view3d.landmarks.destroyedLandmarkKeys : null;
    if (dlm && DS.GLOBAL_LANDMARKS) {
      for (const [id, lon, lat, name] of DS.GLOBAL_LANDMARKS) {
        if (dlm.has(id)) {
          out.push({ type: "landmark", id, lon, lat, name: `${name} (Landmark)`, icon: "🏛️", blocked: isWastelandAt(lon, lat, view3d) });
        }
      }
    }
    const dc = view3d.cities && view3d.cities.destroyedCityKeys ? view3d.cities.destroyedCityKeys : null;
    const db = view3d.cities && view3d.cities.destroyedBuildings ? view3d.cities.destroyedBuildings : null;
    if (DS.GLOBAL_CITIES) {
      for (let i = 0; i < DS.GLOBAL_CITIES.length; i++) {
        const [lon, lat, name] = DS.GLOBAL_CITIES[i];
        let damaged = Boolean(dc && dc.has(name));
        if (!damaged && db && db.size > 0) {
          const pref = `city_${i}_`;
          for (const k of db) { if (k.startsWith(pref)) { damaged = true; break; } }
        }
        if (damaged) {
          out.push({ type: "city", cityIdx: i, cityName: name, lon, lat, name: `${name} (City)`, icon: "🏙️", blocked: isWastelandAt(lon, lat, view3d) });
        }
      }
    }
    return out;
  }

  function restorePlace(place, view3d) {
    if (!place || !view3d) return { ok: false, reason: "Invalid target" };
    if (place.blocked || isWastelandAt(place.lon, place.lat, view3d)) {
      return { ok: false, reason: `☢️ ${place.name} is still inside an active Nuclear Wasteland — cleanse the wasteland first!` };
    }
    if (!DS.inventory || !DS.inventory.removeOne("restore_place")) {
      return { ok: false, reason: "No Restore Individual Place item in Inventory!" };
    }

    if (place.type === "airport" || place.type === "helipad" || place.type === "parking" || place.type === "seaport") {
      const dh = view3d.airports && view3d.airports.destroyedHubKeys;
      const da = view3d.airports && view3d.airports.destroyedAircraftKeys;
      const sc = view3d.airports && view3d.airports._scannedCells;
      const pref = `${place.keyPrefix}_`;
      if (dh) for (const k of [...dh]) if (k.startsWith(pref)) dh.delete(k);
      if (da) for (const k of [...da]) if (k.startsWith(pref)) da.delete(k);
      if (sc) for (const k of [...sc.keys()]) if (k.startsWith(pref)) sc.delete(k);
      if (view3d.airports && view3d.airports.syncAirports) view3d.airports.syncAirports(view3d);
      if (view3d.seaports && view3d._playerPos) view3d.seaports.update(0, view3d._playerPos, view3d);
    } else if (place.type === "landmark") {
      if (view3d.landmarks && view3d.landmarks.destroyedLandmarkKeys) {
        view3d.landmarks.destroyedLandmarkKeys.delete(place.id);
        if (view3d._playerPos) view3d.landmarks.update(0, view3d._playerPos, view3d);
      }
    } else if (place.type === "city") {
      if (view3d.cities) {
        if (view3d.cities.destroyedCityKeys) view3d.cities.destroyedCityKeys.delete(place.cityName);
        const pref = `city_${place.cityIdx}_`;
        if (view3d.cities.destroyedBuildings) {
          for (const k of [...view3d.cities.destroyedBuildings]) if (k.startsWith(pref)) view3d.cities.destroyedBuildings.delete(k);
        }
        // Remove any existing damaged 3D city group so it rebuilds cleanly on next update
        for (const [k, c] of [...view3d.cities.cities.entries()]) {
          if (k.startsWith(pref)) {
            view3d.cities.group.remove(c.group);
            view3d.cities.cities.delete(k);
          }
        }
        if (view3d._playerPos) view3d.cities.update(0, view3d._playerPos, view3d);
      }
    }

    if (DS.worldPersistence) DS.worldPersistence.saveFromView(view3d);
    if (view3d.warZones && view3d.warZones.onWarAlert) {
      view3d.warZones.onWarAlert({ type: "end", text: `🏗️ RESTORED: ${place.name} has been rebuilt!` });
    }
    return { ok: true };
  }

  function findMatchingWasteland(lon, lat, kind, view3d) {
    if (!view3d || !view3d.nukes || !Array.isArray(view3d.nukes.nukedZones)) return null;
    const wantTsar = kind === "restore_mega_nuke";
    let best = null;
    let bestD = Infinity;
    for (const z of view3d.nukes.nukedZones) {
      const isTsar = (z.radiusDeg || 24) > 35.0;
      if (isTsar !== wantTsar) continue;
      const d = distDeg(lon, lat, z.lon, z.lat);
      if (d <= z.radiusDeg && d < bestD) {
        bestD = d;
        best = z;
      }
    }
    return best;
  }

  function cleanseWasteland(zone, kind, view3d) {
    if (!zone || !view3d || !view3d.nukes) return { ok: false, reason: "No matching wasteland selected" };
    if (!DS.inventory || !DS.inventory.removeOne(kind)) {
      return { ok: false, reason: "Restoration item not found in Inventory!" };
    }
    const zones = view3d.nukes.nukedZones;
    const idx = zones.indexOf(zone);
    if (idx >= 0) zones.splice(idx, 1);

    // Clear any wasteland vehicle drops inside the cleansed zone
    if (DS.wastelandDrops && Array.isArray(DS.wastelandDrops.drops)) {
      for (let i = DS.wastelandDrops.drops.length - 1; i >= 0; i--) {
        const d = DS.wastelandDrops.drops[i];
        if (d && distDeg(d.lon, d.lat, zone.lon, zone.lat) <= zone.radiusDeg) {
          if (d.beacon) DS.wastelandDrops.group.remove(d.beacon);
          if (d.vehicle && !d.claimed && d.vehicle.dispose) d.vehicle.dispose();
          DS.wastelandDrops.drops.splice(i, 1);
        }
      }
    }

    // Rebuild loaded 3D terrain chunks cleanly so mountains, hills & green land return!
    // (Destroyed hubs, cities & landmarks stay in destroyed*Keys so they remain ruins until rebuilt individually!)
    if (view3d.chunkMap && view3d.chunkGroup) {
      for (const ch of view3d.chunkMap.values()) {
        if (ch.mesh) {
          view3d.chunkGroup.remove(ch.mesh);
          if (ch.mesh.geometry) ch.mesh.geometry.dispose();
        }
      }
      view3d.chunkMap.clear();
      if (view3d._chunkQueue) view3d._chunkQueue.length = 0;
      const focus = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;
      if (focus && view3d._recenterInfiniteTiles) {
        view3d._recenterInfiniteTiles(focus.x, focus.z, true);
      }
    }

    // Rebuild Full World War overlay if active so newly cleansed countries are active again
    if (view3d.warZones && Array.isArray(view3d.warZones.wars)) {
      for (const w of view3d.warZones.wars) {
        if (w.isFullWorldWar && DS.buildFullWorldWarOverlay) w.overlayCanvas = DS.buildFullWorldWarOverlay();
      }
    }

    if (DS.worldPersistence) DS.worldPersistence.saveFromView(view3d);
    const label = kind === "restore_mega_nuke" ? "Tsar Mega-Wasteland" : "Nuclear Wasteland";
    if (view3d.warZones && view3d.warZones.onWarAlert) {
      view3d.warZones.onWarAlert({
        type: "end",
        text: `🌿 CLEANSED ${label} (${zone.name})! Land & ocean restored — rebuild destroyed places individually.`,
      });
    }
    return { ok: true };
  }

  function _mapProj(canvas, viewState) {
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    const cw = canvas.width;
    const ch = canvas.height;
    const zoom = (viewState && viewState.zoom) || 1.0;
    const centerU = viewState && viewState.centerU !== undefined ? viewState.centerU : 0.5;
    const centerV = viewState && viewState.centerV !== undefined ? viewState.centerV : 0.5;
    const baseScale = Math.min(cw / 2.0, ch) * 0.94;
    const mapW = baseScale * 2.0 * zoom;
    const mapH = baseScale * zoom;
    const toScreen = (u, v) => {
      let du = u - centerU;
      if (du > 0.5) du -= 1.0;
      if (du < -0.5) du += 1.0;
      return { x: cw * 0.5 + du * mapW, y: ch * 0.5 + (v - centerV) * mapH };
    };
    return { dpr, cw, ch, mapW, mapH, toScreen };
  }

  function drawRestoreOverlay(canvas, viewState, view3d, restoreKind) {
    if (!canvas || !view3d || !restoreKind) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { dpr, mapW, mapH, toScreen } = _mapProj(canvas, viewState);

    if (restoreKind === "restore_place") {
      const places = listDestroyedPlaces(view3d);
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const p of places) {
        const u = (p.lon + 180) / 360;
        const v = (90 - p.lat) / 180;
        const pt = toScreen(u, v);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 13 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = p.blocked ? "rgba(124, 45, 18, 0.72)" : "rgba(6, 78, 59, 0.85)";
        ctx.fill();
        ctx.lineWidth = 2.2 * dpr;
        ctx.strokeStyle = p.blocked ? "#fb923c" : "#34d399";
        ctx.stroke();
        ctx.font = `${Math.round(13 * dpr)}px system-ui, sans-serif`;
        ctx.fillText(p.blocked ? "🔒" : "🏚️", pt.x, pt.y + 0.5 * dpr);
      }
      ctx.restore();
    } else if (restoreKind === "restore_nuke" || restoreKind === "restore_mega_nuke") {
      const wantTsar = restoreKind === "restore_mega_nuke";
      const zones = (view3d.nukes && view3d.nukes.nukedZones) || [];
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const z of zones) {
        const isTsar = (z.radiusDeg || 24) > 35.0;
        if (isTsar !== wantTsar) continue;
        const u = (z.lon + 180) / 360;
        const v = (90 - z.lat) / 180;
        const pt = toScreen(u, v);
        const rx = (z.radiusDeg / 360) * mapW;
        const ry = (z.radiusDeg / 180) * mapH;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, Math.max(12 * dpr, rx), Math.max(12 * dpr, ry), 0, 0, Math.PI * 2);
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 3 * dpr;
        ctx.setLineDash([8 * dpr, 5 * dpr]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `800 ${Math.round(12 * dpr)}px system-ui, sans-serif`;
        ctx.fillStyle = "#6ee7b7";
        ctx.fillText(wantTsar ? "🌍 CLICK TO CLEANSE TSAR" : "🌿 CLICK TO CLEANSE", pt.x, pt.y + 18 * dpr);
      }
      ctx.restore();
    }
  }

  function pickDestroyedPlaceAtPixel(canvas, clientX, clientY, viewState, view3d) {
    if (!canvas || !view3d) return null;
    const rect = canvas.getBoundingClientRect();
    const { dpr, toScreen } = _mapProj(canvas, viewState);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    const places = listDestroyedPlaces(view3d);
    let best = null;
    let bestD = 20 * dpr;
    for (const p of places) {
      const pt = toScreen((p.lon + 180) / 360, (90 - p.lat) / 180);
      const d = Math.hypot(pt.x - px, pt.y - py);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  DS.restoration = {
    listDestroyedPlaces,
    restorePlace,
    findMatchingWasteland,
    cleanseWasteland,
    drawRestoreOverlay,
    pickDestroyedPlaceAtPixel,
  };
})(window);
