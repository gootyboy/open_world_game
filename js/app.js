/**
 * app.js
 * Streamlined 3D Mix World controller wiring core_algorithm, MixBiome,
 * Three.js 3D renderer, Play Mode, Flight Mode, and STL/OBJ export.
 */
(function (global) {
  "use strict";

  const DS = global.DiamondSquare;

  // Fixed world defaults (Mix biome, 129x129, roughness 0.60, scale 1.0, 0 smoothing, no filter)
  const state = {
    size: 129,
    roughness: 0.6,
    scale3d: 1.0,
    smooth3d: true,
    smoothPasses: 0,
    infinite3d: true,
    instructionsVisible: true,
    heightMap: null,
  };

  const dom = {
    btnRemake: document.getElementById("btn-remake"),
    sidebar: document.querySelector(".sidebar"),

    chkInfinite3d: document.getElementById("chk-infinite-3d"),

    inputSunElev: document.getElementById("input-sun-elev"),
    labelSunElev: document.getElementById("label-sun-elev"),
    inputSunAzim: document.getElementById("input-sun-azim"),
    labelSunAzim: document.getElementById("label-sun-azim"),
    btnToggleSunOrbit: document.getElementById("btn-toggle-sun-orbit"),

    threeContainer: document.getElementById("three-container"),
    overlayInstructions: document.getElementById("overlay-instructions"),
    btnResetCam: document.getElementById("btn-reset-cam"),
    btnPlayMode: document.getElementById("btn-play-mode"),
    btnFirstPerson: document.getElementById("btn-first-person"),
    playSelectBanner: document.getElementById("play-select-banner"),
    exportBoxBanner: document.getElementById("export-box-banner"),
    btnConfirmExport: document.getElementById("btn-confirm-export"),
    btnCancelExport: document.getElementById("btn-cancel-export"),
    flightPrompt: document.getElementById("flight-prompt"),
    btnToggleHelp: document.getElementById("btn-toggle-help"),

    btnExportStl: document.getElementById("btn-export-stl"),
    btnExportObj: document.getElementById("btn-export-obj"),

    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function showToast(msg, duration = 3500) {
    dom.toast.textContent = msg;
    dom.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.add("hidden"), duration);
  }

  function getMixBiome() {
    return DS.MIX_BIOME || DS.ADDED_BIOMES.get("Mix");
  }

  const view3d = new DS.Terrain3DView({
    containerEl: dom.threeContainer,
  });

  let terrain3d = null;

  function renderWorld() {
    const biome = getMixBiome();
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

  function regenerateAndRender() {
    const biome = getMixBiome();
    if (biome && biome.regenerateWorld) {
      biome.regenerateWorld();
    }
    state.heightMap = DS.coreDiamondSquare(state.size, state.roughness);
    renderWorld();
  }

  // ---------------------------------------------------------------------------
  // World & Lighting Controls
  // ---------------------------------------------------------------------------

  dom.btnRemake.addEventListener("click", () => regenerateAndRender());

  dom.chkInfinite3d.addEventListener("change", () => {
    state.infinite3d = dom.chkInfinite3d.checked;
    view3d.infiniteMode = state.infinite3d;
    if (!state.infinite3d && view3d._exportBoxActive) {
      view3d.exitExportBoxMode();
    }
    renderWorld();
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
  // Play Mode, 1st Person & Flight Wiring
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

  view3d.onFlightPrompt = (text) => {
    if (!dom.flightPrompt) return;
    if (text) {
      dom.flightPrompt.textContent = text;
      dom.flightPrompt.classList.remove("hidden");
    } else {
      dom.flightPrompt.classList.add("hidden");
    }
  };
  view3d.onFlightToast = (msg) => showToast(msg, 4500);

  view3d.onPlayModeChange = (pmState) => {
    const isPlaying = pmState === "playing";
    const isSelecting = pmState === "selecting";

    dom.btnPlayMode.classList.toggle("active", isPlaying || isSelecting);
    dom.btnPlayMode.textContent = isPlaying
      ? "■ Exit Play"
      : isSelecting
        ? "✕ Cancel Spawn"
        : "▶ Play Mode";

    dom.playSelectBanner.classList.toggle("hidden", !isSelecting);
    if (dom.sidebar) dom.sidebar.classList.toggle("hidden", isPlaying);
    view3d.resize();
  };

  dom.btnPlayMode.addEventListener("click", () => {
    if (state.instructionsVisible) {
      state.instructionsVisible = false;
      dom.overlayInstructions.classList.add("hidden");
      view3d.setDarkened(false);
    }
    if (view3d.playModeState === "off") {
      view3d.enterSpawnSelection();
    } else {
      view3d.exitPlayMode();
    }
    dom.btnPlayMode.blur();
  });

  // ---------------------------------------------------------------------------
  // Keyboard Controls
  // ---------------------------------------------------------------------------

  window.addEventListener("keydown", (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
      return;
    }

    if (view3d._exportBoxActive) {
      if (e.key === "Escape") {
        view3d.exitExportBoxMode();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        executeBoxExport();
        return;
      }
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        view3d.nudgeExportBox(0, -1);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        view3d.nudgeExportBox(0, 1);
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        view3d.nudgeExportBox(-1, 0);
        return;
      }
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        view3d.nudgeExportBox(1, 0);
        return;
      }
    }

    if (view3d.playModeState !== "off") {
      if (e.key === "Escape") {
        view3d.exitPlayMode();
        return;
      }
      if (view3d.playModeState === "playing") {
        if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
          e.preventDefault();
          view3d.setPlayKey("up", true);
          return;
        }
        if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
          e.preventDefault();
          view3d.setPlayKey("down", true);
          return;
        }
        if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
          e.preventDefault();
          view3d.setPlayKey("left", true);
          return;
        }
        if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
          e.preventDefault();
          view3d.setPlayKey("right", true);
          return;
        }
        if (e.key === "Shift") {
          view3d.setPlayKey("shift", true);
          return;
        }
        if (e.code === "Space" || e.key === " ") {
          e.preventDefault();
          view3d.setPlayKey("jump", true);
          return;
        }
        if (e.key === "e" || e.key === "E") {
          e.preventDefault();
          if (view3d.tryToggleAircraft) view3d.tryToggleAircraft();
          return;
        }
      }
    }

    if (e.key === "i" || e.key === "I") {
      state.instructionsVisible = !state.instructionsVisible;
      dom.overlayInstructions.classList.toggle("hidden", !state.instructionsVisible);
      view3d.setDarkened(state.instructionsVisible);
    }
  });

  window.addEventListener("keyup", (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
      return;
    }

    if (view3d.playModeState === "playing") {
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        view3d.setPlayKey("up", false);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        view3d.setPlayKey("down", false);
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        view3d.setPlayKey("left", false);
        return;
      }
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        view3d.setPlayKey("right", false);
        return;
      }
      if (e.key === "Shift") {
        view3d.setPlayKey("shift", false);
        return;
      }
      if (e.code === "Space" || e.key === " ") {
        view3d.setPlayKey("jump", false);
        return;
      }
    }

    if (e.key === "r" || e.key === "R") {
      if (state.instructionsVisible) return;
      regenerateAndRender();
    }
  });

  // ---------------------------------------------------------------------------
  // 3D Export Buttons (STL & OBJ+MTL with No Floating Regions)
  // ---------------------------------------------------------------------------

  function runExport(targetTerrain, format) {
    if (!targetTerrain) return;
    if (format === "stl") {
      const stats = DS.TerrainSaving.saveAsStl(targetTerrain, "diamond_square_mix.stl", null, {
        smooth: state.smooth3d,
        smoothPasses: state.smoothPasses,
      });
      const prunedMsg =
        stats.prunedCount > 0
          ? ` Removed ${stats.prunedCount} floating cell(s).`
          : " Single connected solid verified (0 floating regions, terrain only — no airports/helipads).";
      showToast(`Saved .stl (${stats.triCount.toLocaleString()} triangles).${prunedMsg}`, 5000);
    } else {
      const stats = DS.TerrainSaving.saveAsObj(targetTerrain, "diamond_square_mix.obj", null, {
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

  if (dom.btnConfirmExport) {
    dom.btnConfirmExport.addEventListener("click", executeBoxExport);
  }
  if (dom.btnCancelExport) {
    dom.btnCancelExport.addEventListener("click", () => view3d.exitExportBoxMode());
  }

  dom.btnExportStl.addEventListener("click", () => {
    if (!terrain3d) return;
    if (state.infinite3d) {
      if (state.instructionsVisible) {
        state.instructionsVisible = false;
        dom.overlayInstructions.classList.add("hidden");
        view3d.setDarkened(false);
      }
      view3d.enterExportBoxMode("stl");
    } else {
      runExport(terrain3d, "stl");
    }
  });

  dom.btnExportObj.addEventListener("click", () => {
    if (!terrain3d) return;
    if (state.instructionsVisible) {
      state.instructionsVisible = false;
      dom.overlayInstructions.classList.add("hidden");
      view3d.setDarkened(false);
    }
    if (state.infinite3d) {
      view3d.enterExportBoxMode("obj");
    } else {
      runExport(terrain3d, "obj");
    }
  });

  // ---------------------------------------------------------------------------
  // Initial Boot (Straight into 3D Mix World!)
  // ---------------------------------------------------------------------------

  view3d.init();
  view3d.resize();
  regenerateAndRender();
})(window);
