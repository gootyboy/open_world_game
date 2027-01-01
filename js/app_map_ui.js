/**
 * app_map_ui.js
 * Full-Screen Interactive Earth Map controller, GPS Directions UI, Force War 2-country picker,
 * and War Zone Alert / Danger banners (extracted from app.js to keep all files <= 1,000 lines).
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  DS.initAppMapUI = function initAppMapUI(ctx) {
    const { dom, state, view3d, minimap, showToast, runWithLoading, findNearestPadSpawn } = ctx;

    let lastWorldPos = { wx: 0, wz: 0, yaw: 0, tileSpan: 64 };
    let fullmapPickMode = false;
    let fullmapDirectionsMode = false;
    let fullmapWarMode = false;
    let fullmapNukeMode = false;
    let fullmapNukeKind = "nuke";
    let fullmapRestoreMode = false;
    let fullmapRestoreKind = null;
    let fullmapKrakenMode = false;
    let krakenPreviewLonLat = null;
    let fullmapCountryMode = null;
    let fullmapCountryOpts = {};
    let fullmapWarFirstBox = null;
    const fullmapView = { zoom: 1.0, centerU: 0.5, centerV: 0.5, hoveredIconKey: null };
    if (view3d && view3d.cities) DS._activeCities = view3d.cities;

    function redrawFullMap() {
      if (!minimap || !dom.fullmapCanvas || !dom.fullmapModal || dom.fullmapModal.classList.contains("hidden")) return;
      if (DS.activePlanet === "mars" && DS.renderMarsMap) {
        DS.renderMarsMap(dom.fullmapCanvas, lastWorldPos.wx, lastWorldPos.wz, lastWorldPos.yaw, false);
        return;
      }
      if (view3d && view3d.cities) DS._activeCities = view3d.cities;
      minimap.renderFullMap(
        dom.fullmapCanvas,
        view3d,
        lastWorldPos.wx,
        lastWorldPos.wz,
        lastWorldPos.yaw,
        lastWorldPos.tileSpan,
        fullmapView
      );
      if (DS.customCountry && DS.customCountry.drawOnMap) {
        DS.customCountry.drawOnMap(dom.fullmapCanvas, fullmapView, fullmapCountryMode);
      }
      if (DS.bossManager && DS.bossManager.drawOnMap) {
        DS.bossManager.drawOnMap(dom.fullmapCanvas, fullmapView, fullmapKrakenMode ? krakenPreviewLonLat : null);
      }
      if (fullmapRestoreMode && DS.restoration && DS.restoration.drawRestoreOverlay) {
        DS.restoration.drawRestoreOverlay(dom.fullmapCanvas, fullmapView, view3d, fullmapRestoreKind);
      }
    }

    function applyFullMapZoom(factor, focusClientX = null, focusClientY = null) {
      const prevZoom = fullmapView.zoom;
      const nextZoom = Math.max(1.0, Math.min(14.0, prevZoom * factor));
      if (Math.abs(nextZoom - prevZoom) < 1e-4) return;
      if (focusClientX !== null && focusClientY !== null && minimap && dom.fullmapCanvas) {
        const before = minimap.pixelToLonLat(dom.fullmapCanvas, focusClientX, focusClientY, fullmapView);
        fullmapView.zoom = nextZoom;
        const after = minimap.pixelToLonLat(dom.fullmapCanvas, focusClientX, focusClientY, fullmapView);
        fullmapView.centerU = (((fullmapView.centerU + (before.uNorm - after.uNorm)) % 1) + 1) % 1;
        fullmapView.centerV = Math.max(0.05, Math.min(0.95, fullmapView.centerV + (before.vNorm - after.vNorm)));
      } else {
        fullmapView.zoom = nextZoom;
      }
      redrawFullMap();
    }

    view3d.onWorldPosUpdate = (wx, wz, yaw, tileSpan) => {
      lastWorldPos = { wx, wz, yaw, tileSpan };
      if (minimap && state.realWorld && state.appMode !== "home") {
        if (DS.activePlanet === "mars" && DS.renderMarsMap) {
          DS.renderMarsMap(dom.minimapCanvas, wx, wz, yaw, true);
          if (dom.minimapLabel) dom.minimapLabel.textContent = `🔴 Mars · X:${Math.round(wx)} Z:${Math.round(wz)}`;
          return;
        }
        minimap.update(
          wx,
          wz,
          yaw,
          tileSpan,
          view3d.warZones ? view3d.warZones.wars : null,
          view3d.warObjectives ? view3d.warObjectives.commandBases : null,
          view3d.warVehicles ? view3d.warVehicles.drops : null
        );
        if (DS.customCountry && DS.customCountry.drawOnCornerMinimap) {
          DS.customCountry.drawOnCornerMinimap(dom.minimapCanvas);
        }
        if (DS.bossManager && DS.bossManager.drawOnCornerMinimap) {
          DS.bossManager.drawOnCornerMinimap(dom.minimapCanvas);
        }
      }
    };

    // War Zone Alert & Live Danger Banners
    let warAlertTimeout = null;
    function showWarAlert(info) {
      if (!dom.warAlertBanner || !info) return;
      dom.warAlertBanner.textContent = info.text;
      dom.warAlertBanner.classList.toggle("peace", info.type === "end");
      dom.warAlertBanner.classList.remove("hidden");
      clearTimeout(warAlertTimeout);
      warAlertTimeout = setTimeout(() => {
        if (dom.warAlertBanner) dom.warAlertBanner.classList.add("hidden");
      }, 7500);
    }

    function updateWarZoneBanner(info) {
      if (!dom.warZoneBanner) return;
      if (!info || !info.inWar) {
        dom.warZoneBanner.classList.add("hidden");
        return;
      }
      dom.warZoneBanner.textContent = info.text;
      dom.warZoneBanner.classList.remove("hidden");
    }

    function bindWarZoneCallbacks() {
      if (!view3d.warZones || view3d.warZones._boundByApp) return;
      view3d.warZones._boundByApp = true;
      view3d.warZones.onWarAlert = showWarAlert;
      view3d.warZones.onZoneStatus = updateWarZoneBanner;
      view3d.warZones.onPlayerHit = () => {
        const safe = view3d.warZones.findSafeAirportOutsideWars(view3d);
        if (dom.respawnScreen) {
          if (dom.respawnScreenSub) dom.respawnScreenSub.textContent = `Respawning at ${safe.name}...`;
          dom.respawnScreen.classList.remove("hidden");
          setTimeout(() => {
            if (dom.respawnScreen) dom.respawnScreen.classList.add("hidden");
            fastTravelToLonLat(safe.lon, safe.lat, safe.name, safe.snapToPad !== false, null, true);
          }, 1000);
        } else {
          fastTravelToLonLat(safe.lon, safe.lat, safe.name, safe.snapToPad !== false, null, true);
        }
      };
    }

    // Populate full-screen map Fast Travel autocomplete list
    if (dom.fullmapList && DS.FAST_TRAVEL_PLACES) {
      DS.FAST_TRAVEL_PLACES.forEach(([name]) => {
        const opt = document.createElement("option");
        opt.value = name;
        dom.fullmapList.appendChild(opt);
      });
    }

    function syncMapModeButtons() {
      syncWarButtons();
      if (dom.btnFullmapPick) dom.btnFullmapPick.classList.toggle("active", fullmapPickMode);
      if (dom.btnFullmapDirections) dom.btnFullmapDirections.classList.toggle("active", fullmapDirectionsMode);
      if (dom.btnFullmapWar) dom.btnFullmapWar.classList.toggle("active", fullmapWarMode);
      const bBtn = document.getElementById("btn-fullmap-boss");
      if (bBtn) {
        const lv1Done = Boolean(DS.bossProgress && DS.bossProgress.isLv1Defeated());
        const lv2Done = Boolean(DS.bossProgress && DS.bossProgress.isLv2Defeated());
        const lv3Done = Boolean(DS.bossProgress && DS.bossProgress.isLv3Defeated && DS.bossProgress.isLv3Defeated());
        bBtn.classList.toggle("active", fullmapKrakenMode);
        if (lv3Done) { bBtn.textContent = "🏆 Earth Bosses Defeated"; bBtn.disabled = true; bBtn.style.opacity = "0.5"; }
        else if (lv2Done) { bBtn.textContent = "🛸 Spawn Lv.3 Boss"; bBtn.disabled = false; bBtn.style.opacity = ""; }
        else if (lv1Done) { bBtn.textContent = fullmapKrakenMode ? "🐙 Place Kraken..." : "🐙 Spawn Lv.2 Kraken"; bBtn.disabled = false; bBtn.style.opacity = ""; }
        else { bBtn.textContent = "💀 Spawn Lv.1 Boss"; bBtn.disabled = false; bBtn.style.opacity = ""; }
      }
      if (dom.fullmapCanvas) {
        dom.fullmapCanvas.classList.toggle(
          "cursor-map-crosshair",
          fullmapPickMode || fullmapDirectionsMode || fullmapWarMode || fullmapNukeMode || fullmapRestoreMode || fullmapKrakenMode || Boolean(fullmapCountryMode)
        );
      }
    }

    function setFullmapCountryMode(mode, opts = {}) {
      fullmapCountryMode = mode || null;
      fullmapCountryOpts = opts || {};
      if (fullmapCountryMode) {
        fullmapPickMode = false; fullmapDirectionsMode = false; fullmapWarMode = false; fullmapNukeMode = false; fullmapRestoreMode = false;
        if (mode === "draw_land" && DS.customCountry) DS.customCountry.draftPoints = [];
      }
      syncMapModeButtons();
      if (dom.fullmapHover) {
        dom.fullmapHover.textContent = !fullmapCountryMode
          ? "Scroll to Zoom · Drag to Pan · ✈️ Airport · 🚗 Parking Lot · 🚁 Helipad"
          : mode === "draw_land"
            ? "🏴 DRAW BORDERS: Click 3+ corners on the map, then click the GREEN 1st corner to buy & found your country!"
            : mode === "paint_geo"
              ? `🌋 PAINT ${(DS.COUNTRY_GEO_TYPES && DS.COUNTRY_GEO_TYPES[opts.geoType] ? DS.COUNTRY_GEO_TYPES[opts.geoType].label : opts.geoType).toUpperCase()} (FREE): Click inside your country borders!`
              : mode === "place_hub"
                ? `🏗️ BUILD ${(DS.COUNTRY_PLACE_COSTS && DS.COUNTRY_PLACE_COSTS[opts.placeType] ? DS.COUNTRY_PLACE_COSTS[opts.placeType].label : opts.placeType).toUpperCase()}: Click inside your country borders!`
                : "⚔️ DECLARE WAR: Click any rival country on the map to go to war!";
      }
      redrawFullMap();
    }

    function setFullmapRestoreMode(enabled, kind = null) {
      fullmapRestoreMode = Boolean(enabled);
      fullmapRestoreKind = enabled ? kind : null;
      if (fullmapRestoreMode) {
        fullmapPickMode = false; fullmapDirectionsMode = false; fullmapWarMode = false; fullmapNukeMode = false; fullmapWarFirstBox = null;
      }
      syncMapModeButtons();
      if (dom.fullmapHover) {
        dom.fullmapHover.textContent = !fullmapRestoreMode
          ? "Scroll to Zoom · Drag to Pan · ✈️ Airport · 🚗 Parking Lot · 🚁 Helipad"
          : kind === "restore_place"
            ? "🏗️ RESTORE PLACE: Click any green 🏚️ destroyed City, Landmark, Airport, Helipad, Seaport, or Parking Lot to rebuild it!"
            : kind === "restore_mega_nuke"
              ? "🌍 RESTORE TSAR WASTELAND: Click inside a dashed green Tsar Mega-Wasteland to cleanse its land & ocean!"
              : "🌿 RESTORE NUCLEAR WASTELAND: Click inside a dashed green Nuclear Wasteland to cleanse its land & ocean!";
      }
      redrawFullMap();
    }

    function setFullmapNukeMode(enabled, kind = "nuke") {
      fullmapNukeMode = Boolean(enabled);
      fullmapNukeKind = kind || "nuke";
      if (fullmapNukeMode) {
        fullmapPickMode = false; fullmapDirectionsMode = false; fullmapWarMode = false; fullmapWarFirstBox = null;
        fullmapView.nukeRadiusDeg = fullmapNukeKind === "mega_nuke" ? (DS.MEGA_NUKE_RADIUS_DEG || 120.0) : (DS.NUKE_RADIUS_DEG || 24.0);
      } else {
        fullmapView.nukeCursorLon = null;
        fullmapView.nukeCursorLat = null;
        fullmapView.nukeRadiusDeg = null;
      }
      syncMapModeButtons();
      if (dom.fullmapHover) {
        dom.fullmapHover.textContent = fullmapNukeMode
          ? fullmapNukeKind === "mega_nuke"
            ? "☄️ TSAR MEGA-NUKE TARGETING (5×): Hover to aim colossal blast circle & click to detonate!"
            : "☢️ NUCLEAR TARGETING: Hover to aim blast circle & click to drop the Nuclear Bomb!"
          : "Scroll to Zoom · Drag to Pan · ✈️ Airport · 🚗 Parking Lot · 🚁 Helipad";
      }
    }

    function setFullmapPickMode(enabled) {
      fullmapPickMode = Boolean(enabled);
      if (fullmapPickMode) { fullmapDirectionsMode = false; fullmapWarMode = false; fullmapWarFirstBox = null; }
      syncMapModeButtons();
      if (dom.fullmapHover) {
        dom.fullmapHover.textContent = fullmapPickMode
          ? "CROSSHAIR ACTIVE: Click anywhere on the map to Fast Travel there!"
          : "Scroll to Zoom · Drag to Pan · ✈️ Airport · 🚗 Parking Lot · 🚁 Helipad";
      }
    }

    function setFullmapDirectionsMode(enabled) {
      fullmapDirectionsMode = Boolean(enabled);
      if (fullmapDirectionsMode) { fullmapPickMode = false; fullmapWarMode = false; fullmapWarFirstBox = null; }
      syncMapModeButtons();
      if (dom.fullmapHover) {
        dom.fullmapHover.textContent = fullmapDirectionsMode
          ? "DIRECTIONS MODE: Click any destination on the map for smart GPS blue road & sky beacon!"
          : "Scroll to Zoom · Drag to Pan · ✈️ Airport · 🚗 Parking Lot · 🚁 Helipad";
      }
    }

    function setFullmapWarMode(enabled) {
      fullmapWarMode = Boolean(enabled);
      fullmapWarFirstBox = null;
      if (fullmapWarMode) { fullmapPickMode = false; fullmapDirectionsMode = false; }
      syncMapModeButtons();
      if (dom.fullmapHover) {
        dom.fullmapHover.textContent = fullmapWarMode
          ? "⚔️ FORCE WAR (1/2): Click the FIRST country on the map..."
          : "Scroll to Zoom · Drag to Pan · ✈️ Airport · 🚗 Parking Lot · 🚁 Helipad";
      }
    }

    function updateGpsBanner(info) {
      if (!dom.gpsBanner) return;
      if (!info || info.arrived) {
        dom.gpsBanner.classList.add("hidden");
        if (dom.btnFullmapClearRoute) dom.btnFullmapClearRoute.classList.add("hidden");
        return;
      }
      dom.gpsBanner.classList.remove("hidden");
      if (dom.gpsBannerText) dom.gpsBannerText.textContent = `🧭 ${info.stepText}`;
      if (dom.btnFullmapClearRoute) dom.btnFullmapClearRoute.classList.remove("hidden");
    }

    view3d.onGpsUpdate = updateGpsBanner;

    function clearDirectionsRoute() {
      if (view3d.gps) view3d.gps.clearRoute();
      updateGpsBanner(null);
      redrawFullMap();
    }

    function setDirectionsToLonLat(lon, lat, labelName) {
      closeFullMap();
      if (!view3d.gps) return;
      const summary = view3d.gps.setDestination(lastWorldPos.wx, lastWorldPos.wz, lon, lat, labelName, view3d);
      updateGpsBanner(summary);
    }

    function openFullMap() {
      if (state.appMode !== "play" || !state.realWorld || !dom.fullmapModal) return;
      if (view3d.setPauseReason) view3d.setPauseReason("fullmap", true);
      syncWarButtons();
      setFullmapPickMode(false);
      setFullmapDirectionsMode(false);
      setFullmapWarMode(false);
      if (dom.btnFullmapClearRoute) {
        dom.btnFullmapClearRoute.classList.toggle("hidden", !(view3d.gps && view3d.gps.active));
      }
      fullmapView.zoom = 1.0;
      fullmapView.centerU = 0.5;
      fullmapView.centerV = 0.5;
      dom.fullmapModal.classList.remove("hidden");
      redrawFullMap();
    }

    function closeFullMap() {
      setFullmapPickMode(false);
      setFullmapDirectionsMode(false);
      setFullmapWarMode(false);
      setFullmapNukeMode(false);
      setFullmapRestoreMode(false);
      setFullmapCountryMode(null);
      if (dom.fullmapModal) dom.fullmapModal.classList.add("hidden");
      if (view3d.setPauseReason) view3d.setPauseReason("fullmap", false);
    }

    function fastTravelToLonLat(lon, lat, labelName, snapToNearestPad = true, iconKey = null, bypassBossLock = false) {
      if (!bypassBossLock && DS.bossManager && DS.bossManager.isEngaged && DS.bossManager.isEngaged()) {
        if (dom.fullmapHover) dom.fullmapHover.textContent = "💀 FAST TRAVEL BLOCKED DURING BOSS FIGHT — Defeat the Boss or click 🏳️ Retreat!";
        if (showToast) showToast("💀 Fast Travel is disabled during an active Boss Fight! Click 🏳️ Retreat (-10,000 🪙) to leave.", 4000);
        return;
      }
      closeFullMap();
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return;
      const k = String(iconKey || "");
      const preferredType =
        k.startsWith("gap_") ? "airport" :
        k.startsWith("ghp_") ? "helipad" :
        k.startsWith("gcar_") ? "parking" :
        k.startsWith("gport_") ? "seaport" :
        null;
      runWithLoading(
        `Fast Traveling to ${labelName}...`,
        () => {
          const span = view3d._tileSpan || 64;
          const { wx, wz } = rw.lonLatToWorldXZ(lon, lat, span);
          view3d._recenterInfiniteTiles(wx, wz, true);
          // Synchronously ensure the 3x3 chunks around the destination exist so the target
          // Airport / Parking Lot / Helipad / Seaport spawns immediately and we land DIRECTLY ON IT!
          if (view3d._ensureChunk) {
            const ctx = Math.round(wx / span);
            const ctz = Math.round(wz / span);
            for (let dx = -1; dx <= 1; dx++) {
              for (let dz = -1; dz <= 1; dz++) view3d._ensureChunk(ctx + dx, ctz + dz);
            }
          }
          if (view3d.airports) view3d.airports.syncAirports(view3d);
          if (view3d.seaports) view3d.seaports.update(0, { x: wx, y: 0, z: wz }, view3d);
          view3d._pendingFastTravel = { wx, wz, labelName, snapToNearestPad, preferredType };
        },
        () => {
          const ft = view3d._pendingFastTravel;
          if (ft) {
            if (view3d.airports) view3d.airports.syncAirports(view3d);
            if (view3d.seaports) view3d.seaports.update(0, { x: ft.wx, y: 0, z: ft.wz }, view3d);
            const destSpot = ft.snapToNearestPad ? findNearestPadSpawn(ft.wx, ft.wz, ft.preferredType) : { x: ft.wx, z: ft.wz };
            view3d.teleportToWorldXZ(destSpot.x, destSpot.z);
            if (view3d.gps && view3d.gps.active && view3d.gps.recomputeFrom) {
              const summary = view3d.gps.recomputeFrom(destSpot.x, destSpot.z, view3d);
              if (summary) updateGpsBanner(summary);
            }
          }
        }
      );
    }

    if (dom.worldMinimap) dom.worldMinimap.addEventListener("click", openFullMap);
    if (dom.btnFullmapClose) dom.btnFullmapClose.addEventListener("click", closeFullMap);
    if (dom.btnFullmapPick) dom.btnFullmapPick.addEventListener("click", () => setFullmapPickMode(!fullmapPickMode));
    if (dom.btnFullmapDirections) dom.btnFullmapDirections.addEventListener("click", () => setFullmapDirectionsMode(!fullmapDirectionsMode));
    function syncWarButtons() {
      const onMars = DS.activePlanet === "mars";
      const peace = onMars || Boolean(DS.worldPeace && DS.worldPeace.isActive());
      const wwActive = peace || Boolean(view3d.warZones && view3d.warZones.hasFullWorldWar && view3d.warZones.hasFullWorldWar());
      if (wwActive && fullmapWarMode) setFullmapWarMode(false);
      for (const btn of [dom.btnFullmapWW, dom.btnFullmapWar]) {
        if (!btn) continue;
        btn.disabled = wwActive;
        btn.style.opacity = wwActive ? "0.45" : "";
        btn.style.cursor = wwActive ? "not-allowed" : "";
        if (peace) btn.title = onMars ? "🔴 No wars on Mars" : "🕊️ World Peace Active — Wars are prohibited on Earth";
      }
    }

    if (dom.btnFullmapWar) dom.btnFullmapWar.addEventListener("click", () => {
      if (view3d.warZones && view3d.warZones.hasFullWorldWar && view3d.warZones.hasFullWorldWar()) return;
      setFullmapWarMode(!fullmapWarMode);
    });
    const btnFullmapBoss = document.getElementById("btn-fullmap-boss");
    if (btnFullmapBoss) {
      btnFullmapBoss.addEventListener("click", () => {
        if (!DS.BossManager || !view3d.scene) return;
        if (!DS.bossManager) DS.bossManager = new DS.BossManager(view3d.scene);
        const lv1Done = Boolean(DS.bossProgress && DS.bossProgress.isLv1Defeated());
        const lv2Done = Boolean(DS.bossProgress && DS.bossProgress.isLv2Defeated());
        const lv3Done = Boolean(DS.bossProgress && DS.bossProgress.isLv3Defeated && DS.bossProgress.isLv3Defeated());
        if (lv3Done) return;
        if (lv2Done) {
          const res3 = DS.bossManager.alien ? DS.bossManager.alien.spawnLevel3Boss(view3d, false) : { ok: false, reason: "Lv.3 Boss unavailable" };
          if (!res3.ok && dom.fullmapHover) dom.fullmapHover.textContent = res3.reason;
          else closeFullMap();
          return;
        }
        if (lv1Done) {
          fullmapKrakenMode = !fullmapKrakenMode;
          krakenPreviewLonLat = null;
          if (fullmapKrakenMode) {
            fullmapPickMode = false; fullmapDirectionsMode = false; fullmapWarMode = false; fullmapNukeMode = false; fullmapRestoreMode = false; fullmapCountryMode = null;
          }
          syncMapModeButtons();
          if (dom.fullmapHover) {
            dom.fullmapHover.textContent = fullmapKrakenMode
              ? "🐙 MOVE CIRCLE & CLICK OCEAN: Choose where to spawn the Level 2 Nuclear Abyssal Kraken!"
              : "Scroll to Zoom · Drag to Pan · ✈️ Airport · 🚗 Parking Lot · 🚁 Helipad";
          }
          redrawFullMap();
          return;
        }
        const res = DS.bossManager.spawnLevel1Boss(view3d);
        if (!res.ok && dom.fullmapHover) dom.fullmapHover.textContent = res.reason;
        else redrawFullMap();
      });
    }
    if (dom.btnFullmapWW) {
      dom.btnFullmapWW.addEventListener("click", () => {
        if (!view3d.warZones) return;
        if (view3d.warZones.hasFullWorldWar && view3d.warZones.hasFullWorldWar()) return;
        const cost = (DS.CONFIG && DS.CONFIG.war && DS.CONFIG.war.fullWorldWarCost) || 2500;
        if (DS.coins && !DS.coins.spend(cost, "Launched Full World War!")) {
          if (dom.fullmapHover) {
            dom.fullmapHover.textContent = `☢️ Need ${cost.toLocaleString()} 🪙 to launch a Full World War! (You have ${DS.coins.balance.toLocaleString()} 🪙)`;
          }
          return;
        }
        setFullmapPickMode(false);
        setFullmapDirectionsMode(false);
        setFullmapWarMode(false);
        view3d.warZones.forceFullWorldWar();
        syncWarButtons();
        if (view3d.warObjectives) view3d.warObjectives.update(0, { x: lastWorldPos.wx, y: 0, z: lastWorldPos.wz }, view3d);
        if (view3d.warVehicles) view3d.warVehicles.update(0, { x: lastWorldPos.wx, y: 0, z: lastWorldPos.wz }, view3d);
        redrawFullMap();
      });
    }
    if (dom.btnFullmapClearRoute) dom.btnFullmapClearRoute.addEventListener("click", clearDirectionsRoute);
    if (dom.btnGpsClear) dom.btnGpsClear.addEventListener("click", clearDirectionsRoute);
    if (dom.btnFullmapZoomIn) dom.btnFullmapZoomIn.addEventListener("click", () => applyFullMapZoom(1.45));
    if (dom.btnFullmapZoomOut) dom.btnFullmapZoomOut.addEventListener("click", () => applyFullMapZoom(1 / 1.45));
    window.addEventListener("resize", redrawFullMap);

    if (dom.btnFullmapGo) {
      dom.btnFullmapGo.addEventListener("click", () => {
        if (!dom.fullmapSearch || !DS.findFastTravelTarget) return;
        const target = DS.findFastTravelTarget(dom.fullmapSearch.value);
        if (!target) {
          showToast("Place not found. Try: Hawaii, South Korea, India, Rockies, Japan, Iceland...");
          return;
        }
        if (view3d.nukes && view3d.nukes.isLonLatWasteland(target.lon, target.lat)) {
          showToast(`☢️ ${target.name} is a destroyed Nuclear Wasteland — cannot Fast Travel there!`);
          return;
        }
        dom.fullmapSearch.value = "";
        fastTravelToLonLat(target.lon, target.lat, target.name, true);
      });
    }
    if (dom.fullmapSearch) {
      dom.fullmapSearch.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (dom.btnFullmapGo) dom.btnFullmapGo.click();
        }
      });
    }

    if (dom.fullmapCanvas) {
      let mapDragging = false;
      let mapDownX = 0;
      let mapDownY = 0;
      let mapLastX = 0;
      let mapLastY = 0;

      dom.fullmapCanvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
          applyFullMapZoom(factor, e.clientX, e.clientY);
        },
        { passive: false }
      );

      dom.fullmapCanvas.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        mapDragging = true;
        mapDownX = mapLastX = e.clientX;
        mapDownY = mapLastY = e.clientY;
      });

      window.addEventListener("pointermove", (e) => {
        if (!dom.fullmapModal || dom.fullmapModal.classList.contains("hidden")) return;
        if (mapDragging && dom.fullmapCanvas) {
          const dx = e.clientX - mapLastX;
          const dy = e.clientY - mapLastY;
          mapLastX = e.clientX;
          mapLastY = e.clientY;
          const rect = dom.fullmapCanvas.getBoundingClientRect();
          const baseScale = Math.min(rect.width / 2.0, rect.height) * 0.94;
          const mapW = baseScale * 2.0 * fullmapView.zoom;
          const mapH = baseScale * fullmapView.zoom;
          fullmapView.centerU = (((fullmapView.centerU - dx / mapW) % 1) + 1) % 1;
          fullmapView.centerV = Math.max(0.05, Math.min(0.95, fullmapView.centerV - dy / mapH));
          redrawFullMap();
          return;
        }
        if (minimap && dom.fullmapHover && e.target === dom.fullmapCanvas) {
          if (fullmapCountryMode && DS.customCountry) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            if (fullmapCountryMode === "draw_land") {
              const pts = DS.customCountry.draftPoints || [];
              const previewPts = pts.concat([{ lon: info.lon, lat: info.lat }]);
              const estPrice = previewPts.length >= 3 && DS.calcLandPrice ? DS.calcLandPrice(previewPts) : 2500;
              dom.fullmapHover.textContent = pts.length >= 3
                ? `🏴 ${pts.length} corners · Est. Price: ${estPrice.toLocaleString()} 🪙 — Click GREEN 1st corner to Finish & Buy, or click to add more corners!`
                : `🏴 Click to place corner ${pts.length + 1} (need at least 3 corners)`;
            } else if (fullmapCountryMode === "declare_war" && view3d.warZones) {
              const box = view3d.warZones.findCountryBoxAtLonLat(info.lon, info.lat);
              const st = box && DS.getRivalCountryStats ? DS.getRivalCountryStats(box) : null;
              dom.fullmapHover.textContent = st
                ? `⚔️ ${st.name.toUpperCase()} — ⚡ Power ${st.power} · ✈️ Air Lv.${st.air} · 🛡️ Army Lv.${st.army} · ⚓ Navy Lv.${st.navy} · 🏰 Base ${st.baseHp} HP · 🏆 Win +${st.rewardCoins.toLocaleString()} 🪙 (Click to Declare War!)`
                : "⚔️ DECLARE WAR: Hover any rival country to inspect its stats & click to start an endless war!";
            } else {
              const inside = DS.customCountry.isInsideCountry(info.lon, info.lat);
              dom.fullmapHover.textContent = inside
                ? fullmapCountryMode === "paint_geo"
                  ? `✅ INSIDE YOUR COUNTRY — Click to paint ${fullmapCountryOpts.geoType} (FREE)!`
                  : `✅ INSIDE YOUR COUNTRY — Click to build ${fullmapCountryOpts.placeType}!`
                : "🚫 Outside your country borders — click inside your highlighted territory!";
            }
            return;
          }
          if (fullmapRestoreMode && DS.restoration) {
            if (fullmapRestoreKind === "restore_place") {
              const dp = DS.restoration.pickDestroyedPlaceAtPixel(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView, view3d);
              dom.fullmapCanvas.style.cursor = dp ? "pointer" : "";
              dom.fullmapHover.textContent = dp
                ? dp.blocked
                  ? `🔒 ${dp.name} — Inside active Nuclear Wasteland! Cleanse the wasteland first.`
                  : `🏗️ CLICK TO REBUILD → ${dp.icon} ${dp.name}`
                : "🏗️ RESTORE PLACE: Click any green 🏚️ destroyed City, Landmark, Airport, Helipad, Seaport, or Parking Lot!";
            } else {
              const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
              const z = DS.restoration.findMatchingWasteland(info.lon, info.lat, fullmapRestoreKind, view3d);
              dom.fullmapCanvas.style.cursor = z ? "pointer" : "";
              dom.fullmapHover.textContent = z
                ? `🌿 CLICK TO CLEANSE ${z.name.toUpperCase()} WASTELAND (Land & Ocean Only — Places Stay Ruins)`
                : fullmapRestoreKind === "restore_mega_nuke"
                  ? "🌍 Hover & click inside a Tsar Mega-Wasteland (dashed green ring) to cleanse it!"
                  : "🌿 Hover & click inside a Small Nuclear Wasteland (dashed green ring) to cleanse it!";
            }
            return;
          }
          if (fullmapKrakenMode) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            krakenPreviewLonLat = { lon: info.lon, lat: info.lat };
            redrawFullMap();
            dom.fullmapHover.textContent = `🐙 CLICK OCEAN TO SPAWN KRAKEN AT ${info.label.toUpperCase()} (${info.lat.toFixed(1)}°, ${info.lon.toFixed(1)}°)`;
            return;
          }
          if (fullmapNukeMode) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            fullmapView.nukeCursorLon = info.lon;
            fullmapView.nukeCursorLat = info.lat;
            redrawFullMap();
            const ns = info.lat >= 0 ? `${info.lat.toFixed(1)}°N` : `${Math.abs(info.lat).toFixed(1)}°S`;
            const ew = info.lon >= 0 ? `${info.lon.toFixed(1)}°E` : `${Math.abs(info.lon).toFixed(1)}°W`;
            dom.fullmapHover.textContent = `☢️ CLICK TO DROP NUCLEAR BOMB ON ${info.label.toUpperCase()} (${ns}, ${ew})`;
            return;
          }
          if (fullmapWarMode && view3d.warZones) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            const box = view3d.warZones.findCountryBoxAtLonLat(info.lon, info.lat);
            dom.fullmapHover.textContent = fullmapWarFirstBox
              ? box
                ? `⚔️ FORCE WAR (2/2): Click ${box[0]} to start war vs. ${fullmapWarFirstBox[0]}!`
                : `⚔️ FORCE WAR (2/2): ${fullmapWarFirstBox[0]} selected — Hover & click a SECOND country...`
              : box
                ? `⚔️ FORCE WAR (1/2): Click ${box[0]} as the FIRST country...`
                : "⚔️ FORCE WAR (1/2): Click the FIRST country on the map...";
            return;
          }
          const hovIcon = minimap.findHoveredMapIcon(dom.fullmapCanvas, e.clientX, e.clientY);
          const nextKey = hovIcon ? hovIcon.key : null;
          if (fullmapView.hoveredIconKey !== nextKey) {
            fullmapView.hoveredIconKey = nextKey;
            redrawFullMap();
          }
          if (hovIcon) {
            dom.fullmapCanvas.style.cursor = "pointer";
            const isCmd = String(hovIcon.key || "").startsWith("cmd_");
            const isSpec = String(hovIcon.key || "").startsWith("spec_");
            dom.fullmapHover.textContent = fullmapDirectionsMode
              ? `Click for Directions → ${hovIcon.emoji} ${hovIcon.name}`
              : isCmd || isSpec
                ? `${hovIcon.emoji} ${hovIcon.name} (No Fast Travel — use 🧭 Directions to reach it!)`
                : `Click to Fast Travel → ${hovIcon.emoji} ${hovIcon.name}`;
          } else {
            dom.fullmapCanvas.style.cursor = "";
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            const ns = info.lat >= 0 ? `${info.lat.toFixed(1)}°N` : `${Math.abs(info.lat).toFixed(1)}°S`;
            const ew = info.lon >= 0 ? `${info.lon.toFixed(1)}°E` : `${Math.abs(info.lon).toFixed(1)}°W`;
            dom.fullmapHover.textContent = fullmapDirectionsMode
              ? `Click for Smart GPS Directions → ${info.label} (${ns}, ${ew})`
              : fullmapPickMode
                ? `🎯 Click a marked place (✈️ 🚁 🚗 ⚓ 🏛️ City) to Fast Travel`
                : `${info.label} · ${ns}, ${ew} · Zoom ${fullmapView.zoom.toFixed(1)}× · Click any marked place to Fast Travel`;
          }
        }
      });

      window.addEventListener("pointerup", (e) => {
        if (!mapDragging) return;
        mapDragging = false;
        if (minimap && dom.fullmapCanvas && Math.hypot(e.clientX - mapDownX, e.clientY - mapDownY) < 14) {
          if (fullmapKrakenMode && DS.bossManager && DS.bossManager.kraken) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            const res = DS.bossManager.kraken.spawnAtLonLat(info.lon, info.lat, view3d);
            if (!res.ok) {
              if (dom.fullmapHover) dom.fullmapHover.textContent = res.reason;
              return;
            }
            fullmapKrakenMode = false;
            krakenPreviewLonLat = null;
            syncMapModeButtons();
            redrawFullMap();
            return;
          }
          if (fullmapCountryMode && DS.customCountry) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            if (fullmapCountryMode === "draw_land") {
              const pts = DS.customCountry.draftPoints;
              if (pts.length >= 3 && Math.hypot(info.lon - pts[0].lon, info.lat - pts[0].lat) < Math.max(2.5, 10 / fullmapView.zoom)) {
                const res = DS.customCountry.foundCountry(fullmapCountryOpts.name, fullmapCountryOpts.color, pts, view3d);
                if (!res.ok) { if (dom.fullmapHover) dom.fullmapHover.textContent = res.reason; return; }
                setFullmapCountryMode(null);
                closeFullMap();
                return;
              }
              pts.push({ lon: info.lon, lat: info.lat });
              redrawFullMap();
              return;
            }
            if (fullmapCountryMode === "paint_geo") {
              const res = DS.customCountry.paintGeography(info.lon, info.lat, fullmapCountryOpts.geoType, 2.2, view3d);
              if (!res.ok && dom.fullmapHover) dom.fullmapHover.textContent = res.reason;
              else redrawFullMap();
              return;
            }
            if (fullmapCountryMode === "place_hub") {
              const res = DS.customCountry.buildPlace(info.lon, info.lat, fullmapCountryOpts.placeType, view3d);
              if (!res.ok && dom.fullmapHover) dom.fullmapHover.textContent = res.reason;
              else { redrawFullMap(); if (dom.fullmapHover) dom.fullmapHover.textContent = `✅ Built ${fullmapCountryOpts.placeType}! Click to build another or close map.`; }
              return;
            }
            if (fullmapCountryMode === "declare_war" && view3d.warZones) {
              const box = view3d.warZones.findCountryBoxAtLonLat(info.lon, info.lat);
              const res = DS.customCountry.declareWar(box, view3d);
              if (!res.ok) { if (dom.fullmapHover) dom.fullmapHover.textContent = res.reason; return; }
              setFullmapCountryMode(null);
              closeFullMap();
              return;
            }
          }
          if (fullmapRestoreMode && DS.restoration) {
            if (fullmapRestoreKind === "restore_place") {
              const dp = DS.restoration.pickDestroyedPlaceAtPixel(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView, view3d);
              if (!dp) {
                if (dom.fullmapHover) dom.fullmapHover.textContent = "🏗️ Click directly on a green 🏚️ destroyed place marker to rebuild it!";
                return;
              }
              const res = DS.restoration.restorePlace(dp, view3d);
              if (!res.ok) {
                if (dom.fullmapHover) dom.fullmapHover.textContent = res.reason;
                return;
              }
              setFullmapRestoreMode(false);
              closeFullMap();
              return;
            }
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            const z = DS.restoration.findMatchingWasteland(info.lon, info.lat, fullmapRestoreKind, view3d);
            if (!z) {
              if (dom.fullmapHover) {
                dom.fullmapHover.textContent = fullmapRestoreKind === "restore_mega_nuke"
                  ? "🌍 Click inside a Tsar Mega-Wasteland (not a small nuclear wasteland or green land)!"
                  : "🌿 Click inside a Small Nuclear Wasteland (not a Tsar wasteland or green land)!";
              }
              return;
            }
            const res = DS.restoration.cleanseWasteland(z, fullmapRestoreKind, view3d);
            if (!res.ok) {
              if (dom.fullmapHover) dom.fullmapHover.textContent = res.reason;
              return;
            }
            setFullmapRestoreMode(false);
            closeFullMap();
            return;
          }
          if (fullmapKrakenMode) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            krakenPreviewLonLat = { lon: info.lon, lat: info.lat };
            redrawFullMap();
            dom.fullmapHover.textContent = `🐙 CLICK OCEAN TO SPAWN KRAKEN AT ${info.label.toUpperCase()} (${info.lat.toFixed(1)}°, ${info.lon.toFixed(1)}°)`;
            return;
          }
          if (fullmapNukeMode) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            const rw = DS.REAL_WORLD_BIOME;
            const nKind = fullmapNukeKind || "nuke";
            const radDeg = nKind === "mega_nuke" ? (DS.MEGA_NUKE_RADIUS_DEG || 120.0) : (DS.NUKE_RADIUS_DEG || 24.0);
            if (rw && view3d.nukes && DS.inventory && DS.inventory.removeOne(nKind)) {
              const p = rw.lonLatToWorldXZ(info.lon, info.lat, lastWorldPos.tileSpan || 64);
              setFullmapNukeMode(false);
              closeFullMap();
              view3d.nukes.detonateAt(p.wx, p.wz, view3d, radDeg);
            } else {
              setFullmapNukeMode(false);
            }
            return;
          }
          if (fullmapWarMode && view3d.warZones) {
            const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
            const box = view3d.warZones.findCountryBoxAtLonLat(info.lon, info.lat);
            if (!box) {
              if (dom.fullmapHover) dom.fullmapHover.textContent = "⚔️ FORCE WAR: Click on a country (not ocean)!";
              return;
            }
            if (view3d.warZones.isCountryNuked && view3d.warZones.isCountryNuked(box)) {
              if (dom.fullmapHover) dom.fullmapHover.textContent = `☢️ ${box[0]} is a nuclear wasteland and cannot participate in wars!`;
              return;
            }
            if (!fullmapWarFirstBox) {
              fullmapWarFirstBox = box;
              if (dom.fullmapHover) dom.fullmapHover.textContent = `⚔️ FORCE WAR (2/2): ${box[0]} selected — Now click the SECOND country!`;
            } else if (box[0] === fullmapWarFirstBox[0]) {
              if (dom.fullmapHover) dom.fullmapHover.textContent = `⚔️ Pick a DIFFERENT country than ${box[0]}!`;
            } else {
              view3d.warZones.forceStartWar(fullmapWarFirstBox, box);
              if (view3d.warObjectives) view3d.warObjectives.update(0, { x: lastWorldPos.wx, y: 0, z: lastWorldPos.wz }, view3d);
              if (view3d.warVehicles) view3d.warVehicles.update(0, { x: lastWorldPos.wx, y: 0, z: lastWorldPos.wz }, view3d);
              setFullmapWarMode(false);
              redrawFullMap();
            }
            return;
          }
          const hovIcon = minimap.findHoveredMapIcon(dom.fullmapCanvas, e.clientX, e.clientY);
          if (fullmapDirectionsMode) {
            if (hovIcon) {
              setDirectionsToLonLat(hovIcon.lon, hovIcon.lat, hovIcon.name);
            } else {
              const info = minimap.pixelToLonLat(dom.fullmapCanvas, e.clientX, e.clientY, fullmapView);
              setDirectionsToLonLat(info.lon, info.lat, info.label);
            }
            return;
          }
          if (hovIcon) {
            if (String(hovIcon.key || "").startsWith("cmd_") || String(hovIcon.key || "").startsWith("spec_")) {
              if (dom.fullmapHover) {
                dom.fullmapHover.textContent = "⚔️ No Fast Travel to War Objectives / Special Drops — use 🧭 Directions to travel there!";
              }
              return;
            }
            if (view3d.nukes && view3d.nukes.isLonLatWasteland(hovIcon.lon, hovIcon.lat)) {
              if (dom.fullmapHover) {
                dom.fullmapHover.textContent = `☢️ ${hovIcon.name} was destroyed in a nuclear wasteland — cannot Fast Travel there!`;
              }
              return;
            }
            fastTravelToLonLat(hovIcon.lon, hovIcon.lat, hovIcon.name, true, hovIcon.key);
            return;
          }
          if (fullmapPickMode) {
            if (dom.fullmapHover) {
              dom.fullmapHover.textContent = "🎯 You can only Fast Travel to a marked place (✈️ Airport, 🚁 Helipad, 🚗 Parking Lot, ⚓ Seaport, 🏛️ Landmark, or City)!";
            }
          }
        }
      });
    }

    DS.openNukeTargetMap = (kind = "nuke") => {
      openFullMap();
      setFullmapNukeMode(true, kind);
    };
    DS.openRestoreTargetMap = (kind = "restore_place") => {
      openFullMap();
      setFullmapRestoreMode(true, kind);
    };
    DS.openCountryMapMode = (mode, opts) => {
      openFullMap();
      setFullmapCountryMode(mode, opts);
    };
    DS.fastTravelToCountry = (lon, lat, name) => {
      fastTravelToLonLat(lon, lat, name, false);
    };

    return {
      openFullMap,
      closeFullMap,
      redrawFullMap,
      fastTravelToLonLat,
      bindWarZoneCallbacks,
      updateWarZoneBanner,
    };
  };
})(window);
