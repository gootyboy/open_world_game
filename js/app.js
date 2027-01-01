/**
 * app.js
 * Homescreen + dual-mode controller:
 * 1) "Play Mode — Real World": No sidebar, always in Play Mode on a random Earth continent
 *    right beside an Airport or Helipad, with Earth Minimap & 1st-Person toggle.
 * 2) "Export & Terrain Studio": Full sidebar & 3D Export Region Box (no Play Mode / 1st Person / Fast Travel).
 * Silent non-blocking background preloading runs while the user is on the homescreen!
 */
(function (global) {
  "use strict";

  const DS = global.DiamondSquare;

  // Major real-life International Airport hubs across all continents for random Play Mode spawns
  const CONTINENT_HUBS = [
    { name: "JFK — New York International", lon: -73.78, lat: 40.64 },
    { name: "YYZ — Toronto Pearson", lon: -79.63, lat: 43.68 },
    { name: "GRU — Sao Paulo Guarulhos", lon: -46.47, lat: -23.43 },
    { name: "CDG — Paris Charles de Gaulle", lon: 2.55, lat: 49.01 },
    { name: "FCO — Rome Fiumicino", lon: 12.24, lat: 41.80 },
    { name: "NBO — Nairobi Jomo Kenyatta", lon: 36.93, lat: -1.32 },
    { name: "DEL — New Delhi Indira Gandhi", lon: 77.10, lat: 28.56 },
    { name: "ICN — Seoul Incheon International", lon: 126.44, lat: 37.46 },
    { name: "HND — Tokyo Haneda", lon: 139.78, lat: 35.55 },
    { name: "SYD — Sydney Kingsford Smith", lon: 151.18, lat: -33.95 },
  ];

  // Fast 65x65 live render grid (scale 2.0 -> exact 64x64 world span; STL/OBJ still export 129x129!)
  const state = {
    appMode: "home", // "home" | "play" | "export"
    size: 65,
    roughness: 0.6,
    scale3d: 2.0,
    smooth3d: true,
    smoothPasses: 0,
    infinite3d: true,
    realWorld: false,
    instructionsVisible: false,
    heightMap: null,
  };

  const dom = {
    homeScreen: document.getElementById("home-screen"),
    btnHomePlay: document.getElementById("btn-home-play"),
    btnHomeExport: document.getElementById("btn-home-export"),
    btnBackHome: document.getElementById("btn-back-home"),
    btnPauseGame: document.getElementById("btn-pause-game"),
    pauseOverlay: document.getElementById("pause-overlay"),
    btnResumeGame: document.getElementById("btn-resume-game"),
    timersHud: document.getElementById("timers-hud"),
    topbarSubtitle: document.getElementById("topbar-subtitle"),
    btnRemake: document.getElementById("btn-remake"),
    sidebar: document.querySelector(".sidebar"),

    chkInfinite3d: document.getElementById("chk-infinite-3d"),
    chkRealWorld: document.getElementById("chk-real-world"),
    loadingOverlay: document.getElementById("loading-overlay"),
    loadingText: document.getElementById("loading-text"),

    inputSunElev: document.getElementById("input-sun-elev"),
    labelSunElev: document.getElementById("label-sun-elev"),
    inputSunAzim: document.getElementById("input-sun-azim"),
    labelSunAzim: document.getElementById("label-sun-azim"),
    btnToggleSunOrbit: document.getElementById("btn-toggle-sun-orbit"),
    periscopeOverlay: document.getElementById("periscope-overlay"),
    periscopeReadout: document.getElementById("periscope-readout"),

    threeContainer: document.getElementById("three-container"),
    overlayInstructions: document.getElementById("overlay-instructions"),
    btnResetCam: document.getElementById("btn-reset-cam"),
    btnPlayMode: document.getElementById("btn-play-mode"),
    playSelectBanner: document.getElementById("play-select-banner"),
    btnFirstPerson: document.getElementById("btn-first-person"),
    exportBoxBanner: document.getElementById("export-box-banner"),
    btnConfirmExport: document.getElementById("btn-confirm-export"),
    btnCancelExport: document.getElementById("btn-cancel-export"),
    worldMinimap: document.getElementById("world-minimap"),
    minimapCanvas: document.getElementById("minimap-canvas"),
    minimapLabel: document.getElementById("minimap-label"),
    fullmapModal: document.getElementById("fullmap-modal"),
    fullmapCanvas: document.getElementById("fullmap-canvas"),
    fullmapHover: document.getElementById("fullmap-hover"),
    fullmapSearch: document.getElementById("fullmap-search"),
    fullmapList: document.getElementById("fullmap-list"),
    btnFullmapGo: document.getElementById("btn-fullmap-go"),
    btnFullmapPick: document.getElementById("btn-fullmap-pick"),
    btnFullmapDirections: document.getElementById("btn-fullmap-directions"),
    btnFullmapWar: document.getElementById("btn-fullmap-war"),
    btnFullmapWW: document.getElementById("btn-fullmap-ww"),
    btnFullmapClearRoute: document.getElementById("btn-fullmap-clear-route"),
    btnFullmapZoomIn: document.getElementById("btn-fullmap-zoom-in"),
    btnFullmapZoomOut: document.getElementById("btn-fullmap-zoom-out"),
    btnFullmapClose: document.getElementById("btn-fullmap-close"),
    gpsBanner: document.getElementById("gps-banner"),
    gpsBannerText: document.getElementById("gps-banner-text"),
    btnGpsClear: document.getElementById("btn-gps-clear"),
    warAlertBanner: document.getElementById("war-alert-banner"),
    warZoneBanner: document.getElementById("war-zone-banner"),
    respawnScreen: document.getElementById("respawn-screen"),
    respawnScreenSub: document.getElementById("respawn-screen-sub"),
    coinHud: document.getElementById("coin-hud"),
    healthHud: document.getElementById("health-hud"),
    coinCount: document.getElementById("coin-count"),
    coinPopup: document.getElementById("coin-popup"),
    btnInventory: document.getElementById("btn-inventory"),
    invCount: document.getElementById("inv-count"),
    invPanel: document.getElementById("inventory-panel"),
    invList: document.getElementById("inventory-list"),
    btnInvClose: document.getElementById("btn-inv-close"),
    btnShop: document.getElementById("btn-shop"),
    shopPanel: document.getElementById("shop-panel"),
    shopList: document.getElementById("shop-list"),
    shopBalance: document.getElementById("shop-balance"),
    shopTabs: document.getElementById("shop-tabs"),
    btnShopClose: document.getElementById("btn-shop-close"),
    flightPrompt: document.getElementById("flight-prompt"),
    flightSpeedHud: document.getElementById("flight-speed-hud"),
    flightSpeedMph: document.getElementById("flight-speed-mph"),
    flightSpeedStatus: document.getElementById("flight-speed-status"),
    flightSpeedArc: document.getElementById("flight-speed-arc"),
    flightSpeedNeedle: document.getElementById("flight-speed-needle"),
    btnToggleHelp: document.getElementById("btn-toggle-help"),

    btnExportStl: document.getElementById("btn-export-stl"),
    btnExportObj: document.getElementById("btn-export-obj"),

    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function showToast(msg, duration = 4000) {
    dom.toast.textContent = msg;
    dom.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.add("hidden"), duration);
  }
  DS.showWatercraftNotice = (msg) => showToast(msg, 3500);

  function getActiveBiome() {
    if (state.realWorld && DS.REAL_WORLD_BIOME) {
      return DS.REAL_WORLD_BIOME;
    }
    return DS.MIX_BIOME || DS.ADDED_BIOMES.get("Mix");
  }

  const view3d = new DS.Terrain3DView({
    containerEl: dom.threeContainer,
  });
  if (DS.coins) DS.coins.bindDom(dom.coinHud, dom.coinCount, dom.coinPopup);

  function renderInventoryUI() {
    if (!DS.inventory || !dom.invCount || !dom.invList) return;
    const items = DS.inventory.items;
    dom.invCount.textContent = String(items.length);
    dom.invList.innerHTML = "";
    if (items.length === 0) {
      dom.invList.innerHTML = `<div class="inv-empty">Collect ⭐ rare military vehicles inside War Zones to summon them anytime!</div>`;
      return;
    }
    // Group identical vehicle types cleanly with counts & a "Call Here" button!
    const counts = new Map();
    for (const it of items) {
      const prev = counts.get(it.kind) || { ...it, count: 0 };
      prev.count++;
      counts.set(it.kind, prev);
    }
    for (const entry of counts.values()) {
      const row = document.createElement("div");
      row.className = "inv-item";
      const enh = DS.getVehicleEnhancement ? DS.getVehicleEnhancement(entry.kind) : null;
      const enhTag = enh ? (enh === "antimatter" ? " [🟣 Antimatter]" : enh === "plutonium" ? " [🔵 Plutonium]" : " [🟢 Uranium]") : "";
      row.innerHTML = `<span>${entry.icon} ${entry.label}${enhTag} ×${entry.count}</span>`;
      const isCore = entry.kind === "uranium_core" || entry.kind === "plutonium_core" || entry.kind === "antimatter_core";
      const isAnyNuke = entry.kind === "nuke" || entry.kind === "mega_nuke";
      const isRestore = String(entry.kind || "").startsWith("restore_");
      const isMed = entry.kind === "medpack" || entry.kind === "rad_away";
      const isGear = entry.kind === "hazmat" || String(entry.kind || "").startsWith("armor_");
      const isEquipped = isGear && DS.getEquippedArmor && DS.getEquippedArmor() === entry.kind;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = isAnyNuke ? "btn btn-danger btn-small" : isEquipped ? "btn btn-small" : "btn btn-primary btn-small";
      const activeVeh = view3d._activeAircraft;
      btn.textContent = isCore
        ? (activeVeh ? "⚡ Enhance Current Vehicle" : "Sell in Shop / Enter Vehicle")
        : entry.kind === "rad_away" ? "Use (G)" : entry.kind === "medpack" ? "Use (H)" : entry.kind === "mega_nuke" ? "☄️ Detonate" : entry.kind === "nuke" ? "☢️ Detonate" : isRestore ? "🌱 Use on Map" : isGear ? (isEquipped ? "Equipped ✓" : "Equip") : "Call Here";
      if (isEquipped || (isCore && !activeVeh)) btn.disabled = true;
      btn.addEventListener("click", () => {
        if (isCore) {
          if (activeVeh && DS.enhanceVehicle) {
            const vKind = activeVeh.configKind || activeVeh.kind || activeVeh.type;
            const res = DS.enhanceVehicle(vKind, entry.kind, activeVeh, view3d);
            if (!res.ok) showToast(res.reason, 3500);
            else renderInventoryUI();
          }
          return;
        }
        if (isMed) {
          if (view3d.nukes && view3d.nukes.useMedItem) view3d.nukes.useMedItem(entry.kind, view3d);
          renderInventoryUI();
          return;
        }
        if (isGear) {
          if (DS.setEquippedArmor) DS.setEquippedArmor(entry.kind, view3d);
          renderInventoryUI();
          if (DS.shop) DS.shop.render();
          return;
        }
        if (isRestore) {
          closeInventory();
          if (DS.openRestoreTargetMap) DS.openRestoreTargetMap(entry.kind);
          return;
        }
        if (isAnyNuke) {
          closeInventory();
          if (DS.openNukeTargetMap) DS.openNukeTargetMap(entry.kind);
        } else if (view3d.warVehicles) {
          view3d.warVehicles.spawnVehicleForPlayer(entry.kind, view3d);
          closeInventory();
        }
      });
      row.appendChild(btn);
      if (!isCore && !isGear && !isMed && !isAnyNuke && !isRestore && DS.getVehicleEnhancement && DS.getVehicleEnhancement(entry.kind)) { const rmBtn = document.createElement("button"); rmBtn.className = "inv-call-btn"; rmBtn.textContent = "🔧 Remove Core"; rmBtn.addEventListener("click", () => { const r = DS.removeVehicleCore && DS.removeVehicleCore(entry.kind, view3d); if (r && !r.ok) showToast(r.reason, 3000); else renderInventoryUI(); }); row.appendChild(rmBtn); }
      dom.invList.appendChild(row);
    }
  }
  function closeInventory() {
    if (dom.invPanel) dom.invPanel.classList.add("hidden");
    if (view3d.setPauseReason) view3d.setPauseReason("inventory", false);
  }
  function toggleInventory() {
    if (!dom.invPanel) return;
    const opening = dom.invPanel.classList.contains("hidden");
    dom.invPanel.classList.toggle("hidden", !opening);
    if (view3d.setPauseReason) view3d.setPauseReason("inventory", opening);
    if (opening) renderInventoryUI();
  }
  if (DS.inventory) {
    DS.inventory.onChange = renderInventoryUI;
    renderInventoryUI();
  }
  if (dom.btnInventory) {
    dom.btnInventory.addEventListener("click", toggleInventory);
  }
  if (dom.btnInvClose) {
    dom.btnInvClose.addEventListener("click", closeInventory);
  }
  if (DS.shop) {
    DS.shop.bindDom({
      btnEl: dom.btnShop,
      panelEl: dom.shopPanel,
      listEl: dom.shopList,
      balanceEl: dom.shopBalance,
      closeBtnEl: dom.btnShopClose,
      tabsEl: dom.shopTabs,
      view3d,
    });
  }

  const minimap = DS.WorldMinimap
    ? new DS.WorldMinimap(dom.worldMinimap, dom.minimapCanvas, dom.minimapLabel)
    : null;

  const mapUI = DS.initAppMapUI({
    dom,
    state,
    view3d,
    minimap,
    showToast,
    runWithLoading: (msg, fn, onDone) => runWithLoading(msg, fn, onDone),
    findNearestPadSpawn: (wx, wz) => findNearestPadSpawn(wx, wz),
  });
  const { closeFullMap, bindWarZoneCallbacks, updateWarZoneBanner } = mapUI;

  let terrain3d = null;
  let isShowingLoading = false;
  let pendingPostLoad = null;

  function showLoading() {
    isShowingLoading = true;
    if (dom.loadingOverlay) {
      if (dom.loadingText) dom.loadingText.textContent = "Loading... 0%";
      dom.loadingOverlay.classList.remove("hidden");
    }
  }

  function hideLoading() {
    isShowingLoading = false;
    if (dom.loadingOverlay) dom.loadingOverlay.classList.add("hidden");
    if (pendingPostLoad) {
      const cb = pendingPostLoad;
      pendingPostLoad = null;
      cb();
    }
  }

  view3d.onChunkStreamProgress = (remaining, total) => {
    if (!isShowingLoading) return;
    if (remaining <= 0) {
      hideLoading();
    } else if (dom.loadingText && total > 0) {
      const pct = Math.min(99, Math.round(((total - remaining) / total) * 100));
      dom.loadingText.textContent = `Loading... ${pct}%`;
    }
  };

  function runWithLoading(_message, fn, onDone = null) {
    pendingPostLoad = onDone;
    showLoading();
    requestAnimationFrame(() => {
      setTimeout(() => {
        try {
          fn();
        } finally {
          if (!view3d._chunkQueue || view3d._chunkQueue.length === 0) {
            hideLoading();
          }
        }
      }, 16);
    });
  }

  function renderWorld() {
    const biome = getActiveBiome();
    terrain3d = new DS.Terrain3D(
      state.size,
      biome,
      state.roughness,
      state.scale3d,
      [0, 0, 0],
      state.heightMap
    );
    view3d.render(terrain3d, null, {
      smooth: state.smooth3d,
      smoothPasses: state.smoothPasses,
      infinite: state.infinite3d,
    });
    view3d.setDarkened(state.instructionsVisible);
  }

  function regenerateAndRender(loadingMsg = null) {
    const work = () => {
      const biome = getActiveBiome();
      if (biome && biome.generateChunkHeightMap) {
        state.heightMap = biome.generateChunkHeightMap(state.size, 0, 0);
      } else {
        if (biome && biome.regenerateWorld) biome.regenerateWorld();
        state.heightMap = DS.coreDiamondSquare(state.size, state.roughness);
      }
      renderWorld();
    };
    if (loadingMsg) {
      runWithLoading(loadingMsg, work);
    } else {
      work();
    }
  }

  // ---------------------------------------------------------------------------
  // Silent Background Preloading on Homescreen (never blocks button clicks!)
  // ---------------------------------------------------------------------------

  const bgPreload = { started: false, rendererReady: false, earthBaked: false, minimapReady: false };

  function scheduleBackgroundPreload() {
    if (bgPreload.started) return;
    bgPreload.started = true;
    // Yield cleanly between steps so homescreen paints immediately & buttons respond instantly
    setTimeout(() => {
      if (state.appMode !== "home") return;
      if (!view3d.isInitialized) {
        view3d.init();
      }
      bgPreload.rendererReady = true;
      setTimeout(() => {
        if (DS.REAL_WORLD_BIOME && !DS.REAL_WORLD_BIOME._baked) {
          DS.REAL_WORLD_BIOME._ensureBaked();
        }
        bgPreload.earthBaked = true;
        setTimeout(() => {
          if (minimap && minimap._ensureFullBaseCanvas) {
            minimap._ensureFullBaseCanvas();
          }
          bgPreload.minimapReady = true;
        }, 60);
      }, 60);
    }, 100);
  }

  // ---------------------------------------------------------------------------
  // Mode Entry: Play Mode (Real World) vs Export Studio vs Home
  // ---------------------------------------------------------------------------

  function findNearestPadSpawn(wx, wz, preferredType = null) {
    if (!view3d.airports) return { x: wx, z: wz, padType: null };
    const maxDist = (view3d._tileSpan || 64) * 1.45;
    const pickFrom = (map, padType, off = 0) => {
      if (!map) return null;
      let b = null;
      let bd = maxDist;
      for (const item of map.values()) {
        const d = Math.hypot(item.x - wx, item.z - wz);
        if (d < bd) { bd = d; b = { x: item.x + off, z: item.z + off, padType, dist: d }; }
      }
      return b;
    };
    const byType = {
      airport: () => pickFrom(view3d.airports.airports, "Airport", 0),
      helipad: () => pickFrom(view3d.airports.helipads, "Helipad", 0),
      parking: () => pickFrom(view3d.airports.parkingLots, "Parking Lot", 0),
      seaport: () => pickFrom(view3d.seaports && view3d.seaports.seaports, "Seaport", 0),
    };
    if (preferredType && byType[preferredType]) {
      const exact = byType[preferredType]();
      if (exact) return exact;
    }
    const all = [byType.airport(), byType.helipad(), byType.parking(), byType.seaport()].filter(Boolean);
    all.sort((a, b) => a.dist - b.dist);
    return all[0] || { x: wx, z: wz, padType: null };
  }

  function enterPlayRealWorldMode() {
    state.appMode = "play";
    state.realWorld = true;
    state.infinite3d = true;
    view3d.infiniteMode = true;
    if (dom.chkRealWorld) dom.chkRealWorld.checked = true;
    if (dom.chkInfinite3d) dom.chkInfinite3d.checked = true;

    // Hide homescreen, sidebar, remake button & reset-cam; show 1st Person & Minimap
    dom.homeScreen.classList.add("hidden");
    if (dom.sidebar) dom.sidebar.classList.add("hidden");
    if (dom.btnRemake) dom.btnRemake.classList.add("hidden");
    if (dom.btnResetCam) dom.btnResetCam.classList.add("hidden");
    if (dom.btnPlayMode) dom.btnPlayMode.classList.add("hidden");
    if (dom.playSelectBanner) dom.playSelectBanner.classList.add("hidden");
    if (dom.btnFirstPerson) dom.btnFirstPerson.classList.remove("hidden");
    if (dom.btnPauseGame) dom.btnPauseGame.classList.remove("hidden");
    setManualPaused(false);
    if (dom.topbarSubtitle) dom.topbarSubtitle.textContent = "Real World · Play Mode (Walk & Fly)";
    if (minimap) minimap.setVisible(true);
    if (view3d._exportBoxActive) view3d.exitExportBoxMode();
    if (view3d.airports) view3d.airports.setEnabled(true);
    if (view3d.warZones) { bindWarZoneCallbacks(); view3d.warZones.setEnabled(true); }
    if (DS.coins) DS.coins.setVisible(true);
    if (dom.healthHud) dom.healthHud.classList.remove("hidden");
    if (dom.btnInventory) dom.btnInventory.classList.remove("hidden");
    if (DS.shop) DS.shop.setVisible(true);

    const hub = CONTINENT_HUBS[Math.floor(Math.random() * CONTINENT_HUBS.length)];

    runWithLoading(
      `Loading ${hub.name}...`,
      () => {
        if (!view3d.isInitialized) view3d.init();
        if (view3d.setGameWorldEnabled) view3d.setGameWorldEnabled(true);
        if (view3d.warZones) { bindWarZoneCallbacks(); view3d.warZones.setEnabled(true); }
    if (DS.coins) DS.coins.setVisible(true);
    if (dom.healthHud) dom.healthHud.classList.remove("hidden");
    if (dom.btnInventory) dom.btnInventory.classList.remove("hidden");
    if (DS.shop) DS.shop.setVisible(true);
        view3d.resize();
        const rw = DS.REAL_WORLD_BIOME;
        rw._ensureBaked();
        state.heightMap = rw.generateChunkHeightMap(state.size, 0, 0);
        renderWorld();
        const { wx, wz } = rw.lonLatToWorldXZ(hub.lon, hub.lat, view3d._tileSpan || 64);
        view3d._recenterInfiniteTiles(wx, wz, true);
        if (view3d.airports) view3d.airports.syncAirports(view3d);
        view3d._pendingSpawnHub = { wx, wz, hub };
      },
      () => {
        // All chunks around the chosen continent are now loaded -> spawn right beside Airport/Helipad!
        if (view3d.airports) view3d.airports.syncAirports(view3d);
        const info = view3d._pendingSpawnHub || { wx: 0, wz: 0, hub };
        const spot = findNearestPadSpawn(info.wx, info.wz);
        view3d.spawnPlayerAt(spot.x, spot.z);
      }
    );
  }

  function enterExportStudioMode() {
    state.appMode = "export";
    if (view3d.playModeState !== "off") view3d.exitPlayMode();

    // Hide homescreen & 1st Person; show full Sidebar, Remake, Reset Camera & on-foot Play Mode (NO planes/helicopters!)
    dom.homeScreen.classList.add("hidden");
    if (dom.sidebar) dom.sidebar.classList.remove("hidden");
    if (dom.btnRemake) dom.btnRemake.classList.remove("hidden");
    if (dom.btnResetCam) dom.btnResetCam.classList.remove("hidden");
    if (dom.btnPlayMode) {
      dom.btnPlayMode.classList.remove("hidden", "active");
      dom.btnPlayMode.textContent = "▶ Play Mode";
    }
    if (dom.playSelectBanner) dom.playSelectBanner.classList.add("hidden");
    if (dom.btnFirstPerson) dom.btnFirstPerson.classList.add("hidden");
    if (dom.btnPauseGame) dom.btnPauseGame.classList.add("hidden");
    setManualPaused(false);
    if (dom.topbarSubtitle) dom.topbarSubtitle.textContent = "Terrain Studio & 3D Export";
    if (minimap) minimap.setVisible(state.realWorld);

    runWithLoading("Loading Terrain Studio...", () => {
      if (!view3d.isInitialized) view3d.init();
      // Keep Export & Terrain Studio 100% independent of Play Mode (zero nukes, wastelands, wars, cities, or hubs!)
      if (view3d.setGameWorldEnabled) view3d.setGameWorldEnabled(false);
      view3d.resize();
      const biome = getActiveBiome();
      if (biome && biome.generateChunkHeightMap) {
        state.heightMap = biome.generateChunkHeightMap(state.size, 0, 0);
      } else {
        if (biome && biome.regenerateWorld) biome.regenerateWorld();
        state.heightMap = DS.coreDiamondSquare(state.size, state.roughness);
      }
      renderWorld();
    });
  }

  function returnToHomeScreen() {
    state.appMode = "home";
    if (view3d.playModeState !== "off") view3d.exitPlayMode();
    if (view3d._exportBoxActive) view3d.exitExportBoxMode();
    hideLoading();
    if (minimap) minimap.setVisible(false);
    if (view3d.warZones) view3d.warZones.setEnabled(false);
    if (DS.coins) DS.coins.setVisible(false);
    if (dom.healthHud) dom.healthHud.classList.add("hidden");
    if (dom.btnInventory) dom.btnInventory.classList.add("hidden");
    closeInventory();
    if (dom.btnPauseGame) dom.btnPauseGame.classList.add("hidden");
    setManualPaused(false);
    if (view3d.setPauseReason) { view3d.setPauseReason("fullmap", false); view3d.setPauseReason("shop", false); view3d.setPauseReason("inventory", false); }
    if (DS.shop) DS.shop.setVisible(false);
    updateWarZoneBanner(null);
    if (dom.warAlertBanner) dom.warAlertBanner.classList.add("hidden");
    if (dom.timersHud) dom.timersHud.classList.add("hidden");
    if (dom.flightSpeedHud) dom.flightSpeedHud.classList.add("hidden");
    dom.homeScreen.classList.remove("hidden");
  }

  dom.btnHomePlay.addEventListener("click", enterPlayRealWorldMode);
  dom.btnHomeExport.addEventListener("click", enterExportStudioMode);
  dom.btnBackHome.addEventListener("click", returnToHomeScreen);
  function handleResetAllProgress() {
    if (!window.confirm("Are you sure you want to reset ALL progress?\n\nThis will permanently wipe your coins, inventory, armor, custom country, and world destruction.")) {
      return;
    }
    try {
      for (const k of Object.keys(window.localStorage)) {
        if (k.startsWith("open_world_game_")) window.localStorage.removeItem(k);
      }
    } catch (_e) {}
    if (DS.worldPersistence) DS.worldPersistence.resetWorld(view3d);
    if (DS.customCountry) DS.customCountry.reset();
    window.location.reload();
  }
  const btnHomeResetProgress = document.getElementById("btn-home-reset-progress");
  if (btnHomeResetProgress) btnHomeResetProgress.addEventListener("click", handleResetAllProgress);
  const btnPauseResetProgress = document.getElementById("btn-pause-reset-progress");
  if (btnPauseResetProgress) btnPauseResetProgress.addEventListener("click", handleResetAllProgress);
  const btnBossRetreat = document.getElementById("btn-boss-retreat");
  if (btnBossRetreat) {
    btnBossRetreat.addEventListener("click", () => {
      if (DS.bossManager && DS.bossManager.isEngaged()) DS.bossManager.retreat(view3d);
    });
  }
  window.addEventListener("beforeunload", () => {
    if (DS.worldPersistence && view3d && view3d.isInitialized) DS.worldPersistence.saveFromView(view3d);
  });

  // ---------------------------------------------------------------------------
  // World & Lighting Controls (Export Studio)
  // ---------------------------------------------------------------------------

  dom.btnRemake.addEventListener("click", () => regenerateAndRender("Generating New Terrain..."));

  dom.chkInfinite3d.addEventListener("change", () => {
    state.infinite3d = dom.chkInfinite3d.checked;
    view3d.infiniteMode = state.infinite3d;
    if (!state.infinite3d && view3d._exportBoxActive) {
      view3d.exitExportBoxMode();
    }
    runWithLoading("Updating Horizon...", () => renderWorld());
  });

  dom.chkRealWorld.addEventListener("change", () => {
    state.realWorld = dom.chkRealWorld.checked;
    if (minimap) minimap.setVisible(state.realWorld && state.appMode !== "home");
    regenerateAndRender(state.realWorld ? "Loading Real World (Earth)..." : "Loading Mix World...");
  });

  dom.inputSunElev.addEventListener("input", () => {
    const elev = Number(dom.inputSunElev.value);
    dom.labelSunElev.textContent = `${elev}°`;
    view3d.setSunPosition(elev, Number(dom.inputSunAzim.value));
  });

  dom.inputSunAzim.addEventListener("input", () => {
    const azim = Number(dom.inputSunAzim.value);
    dom.labelSunAzim.textContent = `${azim}°`;
    view3d.setSunPosition(Number(dom.inputSunElev.value), azim);
  });

  dom.btnToggleSunOrbit.addEventListener("click", () => {
    const next = !view3d.orbitSun;
    view3d.setOrbitSun(next);
    dom.btnToggleSunOrbit.classList.toggle("active", next);
  });

  // ---------------------------------------------------------------------------
  // Toolbar, 1st Person & Flight Prompts
  // ---------------------------------------------------------------------------

  dom.overlayInstructions.addEventListener("click", () => {
    state.instructionsVisible = false;
    dom.overlayInstructions.classList.add("hidden");
    view3d.setDarkened(false);
  });

  dom.btnResetCam.addEventListener("click", () => view3d.resetCamera());

  dom.btnToggleHelp.addEventListener("click", () => {
    state.instructionsVisible = !state.instructionsVisible;
    dom.overlayInstructions.classList.toggle("hidden", !state.instructionsVisible);
    view3d.setDarkened(state.instructionsVisible);
  });

  if (dom.btnFirstPerson) {
    dom.btnFirstPerson.addEventListener("click", () => {
      const next = !view3d._firstPerson;
      view3d.setFirstPerson(next);
      dom.btnFirstPerson.classList.toggle("active", next);
      dom.btnFirstPerson.blur();
    });
  }

  view3d.onPlayModeChange = (pmState) => {
    if (state.appMode !== "export") return;
    const isPlaying = pmState === "playing";
    const isSelecting = pmState === "selecting";
    if (dom.btnPlayMode) {
      dom.btnPlayMode.classList.toggle("active", isPlaying || isSelecting);
      dom.btnPlayMode.textContent = isPlaying
        ? "■ Exit Play"
        : isSelecting
          ? "✕ Cancel Spawn"
          : "▶ Play Mode";
    }
    if (dom.playSelectBanner) dom.playSelectBanner.classList.toggle("hidden", !isSelecting);
    if (dom.sidebar) dom.sidebar.classList.toggle("hidden", isPlaying);
    view3d.resize();
  };

  if (dom.btnPlayMode) {
    dom.btnPlayMode.addEventListener("click", () => {
      if (state.appMode !== "export") return;
      if (view3d._exportBoxActive) view3d.exitExportBoxMode();
      if (view3d.playModeState === "off") {
        view3d.enterSpawnSelection();
      } else {
        view3d.exitPlayMode();
      }
      dom.btnPlayMode.blur();
    });
  }

  view3d.onFlightPrompt = (text) => {
    if (!dom.flightPrompt) return;
    if (text) {
      dom.flightPrompt.textContent = text;
      dom.flightPrompt.classList.remove("hidden");
    } else {
      dom.flightPrompt.classList.add("hidden");
    }
  };
  view3d.onFlightToast = null;
  view3d.onPeriscopeUpdate = (info) => {
    if (!dom.periscopeOverlay) return;
    if (!info || !info.active) {
      dom.periscopeOverlay.classList.add("hidden");
      return;
    }
    dom.periscopeOverlay.classList.remove("hidden");
    if (dom.periscopeReadout) {
      const hdg = String(info.headingDeg || 0).padStart(3, "0");
      const tag = info.isStealth ? "STEALTH PERISCOPE" : "PERISCOPE";
      dom.periscopeReadout.textContent = `🔭 ${tag} · HDG ${hdg}° · DEPTH ${info.depthM || 0}m · Drag to Scan · [P] Lower`;
    }
  };
  view3d.onFlightSpeedUpdate = (info) => {
    if (!dom.flightSpeedHud) return;
    if (!info) {
      dom.flightSpeedHud.classList.add("hidden");
      if (dom.periscopeOverlay) dom.periscopeOverlay.classList.add("hidden");
      return;
    }
    dom.flightSpeedHud.classList.remove("hidden");
    if (dom.flightSpeedMph) dom.flightSpeedMph.textContent = String(info.mph);
    if (dom.flightSpeedStatus) {
      dom.flightSpeedStatus.textContent = info.status;
      dom.flightSpeedStatus.classList.toggle("frozen", Boolean(info.frozen));
    }
    const frac = Math.max(0, Math.min(1, info.mph / Math.max(1, info.maxMph)));
    if (dom.flightSpeedArc) {
      // 240-degree sweep = 201.1 arc length on r=48 circle
      dom.flightSpeedArc.setAttribute("stroke-dasharray", `${(frac * 201.1).toFixed(1)} 301.6`);
    }
    if (dom.flightSpeedNeedle) {
      const deg = -120 + frac * 240;
      dom.flightSpeedNeedle.setAttribute("transform", `rotate(${deg.toFixed(1)} 60 60)`);
    }
  };

  // ---------------------------------------------------------------------------
  // Keyboard Controls
  // ---------------------------------------------------------------------------

  let manualPaused = false;
  function setManualPaused(paused) {
    manualPaused = Boolean(paused);
    if (view3d.setPauseReason) view3d.setPauseReason("manual", manualPaused);
    if (dom.pauseOverlay) dom.pauseOverlay.classList.toggle("hidden", !manualPaused);
    if (dom.btnPauseGame) dom.btnPauseGame.textContent = manualPaused ? "▶️ Resume" : "⏸️ Pause";
  }
  if (dom.btnPauseGame) {
    dom.btnPauseGame.addEventListener("click", () => {
      if (state.appMode !== "play") return;
      setManualPaused(!manualPaused);
      dom.btnPauseGame.blur();
    });
  }
  if (dom.btnResumeGame) {
    dom.btnResumeGame.addEventListener("click", () => setManualPaused(false));
  }

  window.addEventListener("keydown", (e) => {
    if (state.appMode === "home") return;
    if (dom.fullmapModal && !dom.fullmapModal.classList.contains("hidden")) {
      if (e.key === "Escape") closeFullMap();
      return;
    }
    if (dom.shopPanel && !dom.shopPanel.classList.contains("hidden")) {
      if (e.key === "Escape" && DS.shop) DS.shop.close();
      return;
    }
    if (dom.invPanel && !dom.invPanel.classList.contains("hidden")) {
      if (e.key === "Escape" || e.key === "b" || e.key === "B") { e.preventDefault(); closeInventory(); }
      return;
    }
    if (manualPaused) {
      if (e.key === "Escape") setManualPaused(false);
      return;
    }
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;

    if (view3d._exportBoxActive) {
      if (e.key === "Escape") { view3d.exitExportBoxMode(); return; }
      if (e.key === "Enter") { e.preventDefault(); executeBoxExport(); return; }
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") { e.preventDefault(); view3d.nudgeExportBox(0, -1); return; }
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") { e.preventDefault(); view3d.nudgeExportBox(0, 1); return; }
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { e.preventDefault(); view3d.nudgeExportBox(-1, 0); return; }
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { e.preventDefault(); view3d.nudgeExportBox(1, 0); return; }
    }

    if (state.appMode === "export" && view3d.playModeState !== "off" && e.key === "Escape") {
      view3d.exitPlayMode();
      return;
    }

    if (view3d.playModeState === "playing") {
      // Pressing D while inside an Airplane/Fighter/Helicopter triggers Self-Destruct & Parachute Eject! (For Cars, Tanks & Boats, D steers right)
      if (state.appMode === "play" && (e.key === "d" || e.key === "D") && view3d._activeAircraft && view3d._activeAircraft.type !== "car" && view3d._activeAircraft.type !== "tank" && !view3d._activeAircraft.isWaterVehicle) {
        e.preventDefault();
        if (view3d.triggerAirplaneSelfDestruct) view3d.triggerAirplaneSelfDestruct();
        return;
      }
      // Military Vehicle Weapons: Q fires Homing Missile / Tank Cannon, X deploys Countermeasure Flares!
      if (state.appMode === "play" && (e.key === "q" || e.key === "Q") && view3d._activeAircraft && view3d._activeAircraft.isMilitary) {
        e.preventDefault();
        if (view3d.fireMilitaryWeapon) view3d.fireMilitaryWeapon();
        return;
      }
      if (state.appMode === "play" && (e.key === "x" || e.key === "X") && view3d._activeAircraft && view3d._activeAircraft.isMilitary) { e.preventDefault(); if (view3d.deployMilitaryFlares) view3d.deployMilitaryFlares(); return; }
      if (state.appMode === "play" && (e.key === "c" || e.key === "C")) { if (DS.alienFinale && DS.alienFinale.handleSpaceshipCKey && DS.alienFinale.handleSpaceshipCKey(view3d)) { e.preventDefault(); return; } if (DS.bossManager && DS.bossManager.krakenSub && DS.bossManager.krakenSub.triggerWhirlpool(view3d)) { e.preventDefault(); return; } if (DS.bossManager && DS.bossManager.getPlayerLaserTank && DS.bossManager.getPlayerLaserTank(view3d)) { e.preventDefault(); DS.bossManager.firePlayerSuperLaser(view3d); return; } }
      // Pressing H uses a Field Medpack (+50% HP)!
      if (state.appMode === "play" && (e.key === "h" || e.key === "H") && view3d.nukes && DS.inventory) {
        e.preventDefault();
        if (DS.inventory.items.some((it) => it.kind === "medpack")) {
          view3d.nukes.useMedItem("medpack", view3d);
          renderInventoryUI();
        }
        return;
      }
      // Pressing G uses a Rad-Away Pack (+100% HP & 5s Immunity) — zero conflict with R (Reverse)!
      if (state.appMode === "play" && (e.key === "g" || e.key === "G") && view3d.nukes && DS.inventory) {
        e.preventDefault();
        if (DS.inventory.items.some((it) => it.kind === "rad_away")) {
          view3d.nukes.useMedItem("rad_away", view3d);
          renderInventoryUI();
        }
        return;
      }
      // Pressing P while inside a Submarine / Stealth Sub raises or lowers the 1st-Person Periscope!
      if (state.appMode === "play" && (e.key === "p" || e.key === "P") && view3d._activeAircraft && view3d._activeAircraft.canDive) {
        e.preventDefault();
        if (view3d.toggleSubmarinePeriscope) view3d.toggleSubmarinePeriscope();
        return;
      }
      // Pressing F while inside an Airplane or Helicopter freezes/unfreezes current speed!
      if (state.appMode === "play" && (e.key === "f" || e.key === "F") && view3d._activeAircraft) {
        e.preventDefault();
        if (view3d.toggleSpeedFreeze) view3d.toggleSpeedFreeze();
        return;
      }
      // Pressing R while inside an Airplane or Helicopter reverses!
      if (state.appMode === "play" && (e.key === "r" || e.key === "R") && view3d._activeAircraft) {
        e.preventDefault();
        view3d.setPlayKey("reverse", true);
        return;
      }
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") { e.preventDefault(); view3d.setPlayKey("up", true); return; }
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") { e.preventDefault(); view3d.setPlayKey("down", true); return; }
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { e.preventDefault(); view3d.setPlayKey("left", true); return; }
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { e.preventDefault(); view3d.setPlayKey("right", true); return; }
      if (e.key === "Shift") { view3d.setPlayKey("shift", true); return; }
      if (e.code === "Space" || e.key === " ") { e.preventDefault(); if (DS.alienLiftoff && DS.alienLiftoff.tryReturnToEarth && DS.alienLiftoff.tryReturnToEarth(view3d)) return; if (DS.alienSupernova && DS.alienSupernova.tryExitTrap && DS.alienSupernova.tryExitTrap(view3d)) return; view3d.setPlayKey("jump", true); return; }
      if (state.appMode === "play" && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        toggleInventory();
        return;
      }
      if (state.appMode === "play" && (e.key === "e" || e.key === "E")) {
        e.preventDefault();
        if (view3d.warObjectives && view3d.warObjectives.trySabotageNearby(view3d)) return;
        if (view3d.tryToggleAircraft) view3d.tryToggleAircraft();
        return;
      }
    }

    if (e.key === "i" || e.key === "I") {
      state.instructionsVisible = !state.instructionsVisible;
      dom.overlayInstructions.classList.toggle("hidden", !state.instructionsVisible);
      view3d.setDarkened(state.instructionsVisible);
    }
  });

  window.addEventListener("keyup", (e) => {
    if (state.appMode === "home") return;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;

    if (view3d.playModeState === "playing") {
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") { view3d.setPlayKey("up", false); return; }
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") { view3d.setPlayKey("down", false); return; }
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { view3d.setPlayKey("left", false); return; }
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { view3d.setPlayKey("right", false); return; }
      if (e.key === "Shift") { view3d.setPlayKey("shift", false); return; }
      if (e.code === "Space" || e.key === " ") { view3d.setPlayKey("jump", false); return; }
      if (e.key === "r" || e.key === "R") { view3d.setPlayKey("reverse", false); return; }
    }

    if (state.appMode === "export" && (e.key === "r" || e.key === "R")) {
      if (state.instructionsVisible) return;
      regenerateAndRender("Generating New Terrain...");
    }
  });

  // ---------------------------------------------------------------------------
  // 3D Export Buttons (STL & OBJ+MTL with 3D Export Box when Infinite Horizon is on)
  // ---------------------------------------------------------------------------

  function runExport(targetTerrain, format) {
    if (!targetTerrain) return;
    if (format === "stl") {
      const stats = DS.TerrainSaving.saveAsStl(targetTerrain, "diamond_square_terrain.stl", null, {
        smooth: state.smooth3d,
        smoothPasses: state.smoothPasses,
      });
      const prunedMsg =
        stats.prunedCount > 0
          ? ` Removed ${stats.prunedCount} floating cell(s).`
          : " Single connected solid verified (0 floating regions, terrain only — no airports/helipads).";
      showToast(`Saved .stl (${stats.triCount.toLocaleString()} triangles).${prunedMsg}`, 5000);
    } else {
      const stats = DS.TerrainSaving.saveAsObj(targetTerrain, "diamond_square_terrain.obj", null, {
        smooth: state.smooth3d,
        smoothPasses: state.smoothPasses,
      });
      const prunedMsg =
        stats.prunedCount > 0
          ? ` Removed ${stats.prunedCount} floating cell(s).`
          : " Single connected solid verified (0 floating regions, terrain only — no airports/helipads).";
      showToast(`Saved .obj + .mtl (${stats.quadCount.toLocaleString()} faces).${prunedMsg}`, 5000);
    }
  }

  function executeBoxExport() {
    if (!terrain3d || !view3d._exportBoxActive) return;
    const fmt = view3d._exportBoxFormat || "stl";
    const regionTerrain = view3d.buildTerrainForExportBox(terrain3d);
    view3d.exitExportBoxMode();
    runExport(regionTerrain, fmt);
  }

  view3d.onExportBoxChange = (active, format) => {
    if (!dom.exportBoxBanner) return;
    dom.exportBoxBanner.classList.toggle("hidden", !active);
    if (active && dom.btnConfirmExport) {
      dom.btnConfirmExport.textContent = format === "obj" ? "Export OBJ + MTL" : "Export STL";
    }
  };

  if (dom.btnConfirmExport) dom.btnConfirmExport.addEventListener("click", executeBoxExport);
  if (dom.btnCancelExport) dom.btnCancelExport.addEventListener("click", () => view3d.exitExportBoxMode());

  dom.btnExportStl.addEventListener("click", () => {
    if (!terrain3d) return;
    if (state.infinite3d) {
      view3d.enterExportBoxMode("stl");
    } else {
      runExport(terrain3d, "stl");
    }
  });

  dom.btnExportObj.addEventListener("click", () => {
    if (!terrain3d) return;
    if (state.infinite3d) {
      view3d.enterExportBoxMode("obj");
    } else {
      runExport(terrain3d, "obj");
    }
  });

  // Live Right-Side Countdowns HUD (Wars, Wasteland Exclusive Drops & Radiation Surges)
  setInterval(() => {
    if (!dom.timersHud) return;
    if (state.appMode !== "play" || !view3d.isInitialized) {
      dom.timersHud.classList.add("hidden");
      return;
    }
    if (view3d._gamePaused) return;
    const nowMs = Date.now();
    const fmt = (ms) => {
      const s = Math.max(0, Math.ceil(ms / 1000));
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    };
    const rows = [];
    if (view3d.nukes && view3d.nukes._radImmuneTimer > 0) {
      rows.push(`<div class="timer-pill timer-drop"><span>💉 RAD-AWAY IMMUNE</span><span class="timer-clock">${Math.ceil(view3d.nukes._radImmuneTimer)}s</span></div>`);
    }
    if (view3d.nukes && view3d.nukes._inRadiation && view3d.nukes._surgeState !== "calm") {
      const sSec = Math.max(1, Math.ceil(view3d.nukes._surgeTimer || 0));
      const isAct = view3d.nukes._surgeState === "surge";
      rows.push(`<div class="timer-pill timer-surge"><span>${isAct ? "🌪️ RADIATION SURGE (3×)" : "⚠️ SURGE INCOMING"}</span><span class="timer-clock">${sSec}s</span></div>`);
    }
    if (view3d.warZones && Array.isArray(view3d.warZones.wars)) {
      for (const w of view3d.warZones.wars) {
        const lbl = w.isFullWorldWar ? "☢️ FULL WORLD WAR" : `⚔️ ${w.a} vs ${w.b}`;
        const clk = w.isPlayerCountryWar ? "∞" : fmt(w.endMs - nowMs);
        rows.push(`<div class="timer-pill timer-war"><span>${lbl}</span><span class="timer-clock">${clk}</span></div>`);
      }
    }
    if (DS.countryBattle && DS.countryBattle.active) {
      const mb = DS.countryBattle.myBase, eb = DS.countryBattle.enemyBase;
      if (mb) rows.push(`<div class="timer-pill timer-drop"><span>🏰 ${mb.name}</span><span class="timer-clock">${mb.hp}/${mb.maxHp} HP</span></div>`);
      if (eb) rows.push(`<div class="timer-pill timer-war"><span>🎯 ${eb.name}</span><span class="timer-clock">${eb.hp}/${eb.maxHp} HP</span></div>`);
    }
    if (DS.bossManager && DS.bossManager.getExtraHudRows) rows.push(...DS.bossManager.getExtraHudRows(view3d));
    if (DS.bossManager && DS.bossManager.kraken && DS.bossManager.kraken.boss) { const kb = DS.bossManager.kraken.boss, kPct = Math.min(100, Math.round(((kb.superBar || 0) / 30) * 100)); rows.push(`<div class="timer-pill timer-war"><span>🐙 LV.2 ${kb.name}</span><span class="timer-clock">${kb.hp}/${kb.maxHp} HP</span></div><div class="timer-pill timer-surge" style="background:linear-gradient(90deg,rgba(57,255,20,0.4) ${kPct}%,rgba(15,23,42,0.85) ${kPct}%);"><span>🌀 Whirlpool Super</span><span class="timer-clock">${kb.superState === "active" ? "ACTIVE!" : `${kPct}%`}</span></div>`); }
    if (DS.bossManager && DS.bossManager.boss) {
      const b = DS.bossManager.boss, bClk = b.engaged ? `${b.hp}/${b.maxHp} HP` : `Leaves ${fmt(b.despawnMs - nowMs)}`;
      rows.push(`<div class="timer-pill timer-war"><span>💀 LV.1 ${b.name} (${b.regionName})</span><span class="timer-clock">${bClk}</span></div>`);
      if (b.engaged) {
        const sPct = Math.min(100, Math.round(((b.superCharge || 0) / 30) * 100));
        rows.push(`<div class="timer-pill timer-surge" style="background:linear-gradient(90deg,rgba(239,68,68,0.45) ${sPct}%,rgba(15,23,42,0.85) ${sPct}%);"><span>⚡ Boss 360° Super</span><span class="timer-clock">${b.superState === "firing" ? "FIRING!" : b.superState === "warning" ? "FLY UP!" : `${sPct}%`}</span></div>`);
      }
    }
    if (DS.bossManager && DS.bossManager.getPlayerLaserTank && DS.bossManager.getPlayerLaserTank(view3d)) {
      const pPct = Math.min(100, Math.round(((DS.bossManager.playerSuperCharge || 0) / 30) * 100));
      rows.push(`<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(56,189,248,0.45) ${pPct}%,rgba(15,23,42,0.85) ${pPct}%);"><span>⚡ 360° Super [C]</span><span class="timer-clock">${pPct >= 100 ? "READY!" : `${pPct}%`}</span></div>`);
    }
    if (btnBossRetreat) {
      btnBossRetreat.classList.toggle("hidden", !(DS.bossManager && DS.bossManager.isEngaged && DS.bossManager.isEngaged()));
    }
    if (DS.wastelandDrops && Array.isArray(DS.wastelandDrops.drops)) {
      for (const d of DS.wastelandDrops.drops) {
        if (!d || d.claimed || !d.expiresMs) continue;
        const shortName = d.kind === "rad_rover" ? "Cyber-Rover" : d.kind === "railgun_tank" ? "Railgun Tank" : "Plasma Jet";
        rows.push(`<div class="timer-pill timer-drop"><span>☢️ ${shortName}</span><span class="timer-clock">${fmt(d.expiresMs - nowMs)}</span></div>`);
      }
    }
    if (rows.length === 0) {
      dom.timersHud.classList.add("hidden");
    } else {
      dom.timersHud.innerHTML = rows.join("");
      dom.timersHud.classList.remove("hidden");
    }
  }, 250);

  // Start silent non-blocking background preloading while user views the homescreen!
  scheduleBackgroundPreload();
})(window);
