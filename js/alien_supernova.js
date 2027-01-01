/**
 * alien_supernova.js
 * Level 3 Boss Epic Defeat Sequence & Procedural Butterfly Nebula Sky:
 * 1. Outer shell collapses leaving the pulsing purple Antimatter Core suspended in the sky (3s)
 * 2. 30-second global countdown: "⚠️ ANTIMATTER CORE IMPLOSION — DIVE UNDERWATER! 30s..."
 * 3. Massive Earth-wide Supernova explosion scorching terrain & filling the sky
 * 4. Survival outcomes (always keeps Lv.3 Boss Victory!):
 *    - Underwater: safe, keeps vehicle & armor
 *    - Caught outside: vehicle & armor destroyed;
 *        * Sky -> freefalls to ground/water and chains into Land Crater or Underwater Plunge
 *        * Land -> ground collapses into a crater beneath you ("Press SPACE to climb out")
 *        * Water surface -> pulled deep underwater ("Press SPACE to swim back to the surface")
 * 5. Permanent procedural Butterfly Nebula shader dome across the entire Earth sky + +500,000 🪙
 *    + seeds the 5 ⭐ Alien Spaceship Parts & 🟣 Antimatter Core!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const NEBULA_KEY = "open_world_game_nebula_v1";
  const EARTH_RESTORED_KEY = "open_world_game_earth_restored_v1";

  // Procedural soft lacy nebula puff & pinpoint star textures (100% offline, zero external URLs!)
  function createNebulaPuffTexture(seed) {
    const THREE = global.THREE;
    if (!global.document || !THREE || !THREE.CanvasTexture) return null;
    const c = global.document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, 256, 256);
    let s = (seed || 1) * 9301 + 49297;
    const rand = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    // Layer 28 overlapping soft wispy puffs to create genuine Hubble-style lacy nebula filaments
    for (let i = 0; i < 28; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.7) * 68;
      const cx = 128 + Math.cos(ang) * dist;
      const cy = 128 + Math.sin(ang) * dist * 0.78;
      const r = 28 + rand() * 56;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, "rgba(255,255,255,0.22)");
      g.addColorStop(0.45, "rgba(255,255,255,0.09)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createStarDotTexture() {
    const THREE = global.THREE;
    if (!global.document || !THREE || !THREE.CanvasTexture) return null;
    const c = global.document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.85)");
    g.addColorStop(0.6, "rgba(200,230,255,0.22)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  class AlienSupernovaManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.state = "idle"; // idle | collapse | countdown | detonating | trapped | nebula
      this.timer = 0;
      this.corePos = { x: 0, y: 95, z: 0 };
      this.coreMesh = null;
      this.shellShards = [];
      this.shockMeshes = [];
      this.craterMesh = null;
      this.nebulaDome = null;
      this.nebulaActive = false;

      // Survival state if player missed the 30s underwater dive
      this.survivalMode = "none"; // none | freefall | crater | underwater_plunge
      this.trappedPos = { x: 0, y: 0, z: 0, exitY: 0 };
      this.readyToExitTrap = false;
      this._rewardGranted = false;
      this._globalWastelandApplied = false;
      this._flashEl = null;
      this._time = 0;

      // Restore Butterfly Nebula automatically if already unlocked in localStorage
      if (this.isNebulaUnlocked()) {
        this._ensureNebulaDome();
        this.nebulaActive = true;
        this.state = "nebula";
      }
    }

    isNebulaUnlocked() {
      try {
        return Boolean(global.localStorage && global.localStorage.getItem(NEBULA_KEY) === "1");
      } catch (_) {
        return false;
      }
    }

    _saveNebulaUnlocked() {
      try {
        if (global.localStorage) global.localStorage.setItem(NEBULA_KEY, "1");
      } catch (_) {}
    }

    isEarthRestored() {
      try {
        return Boolean(global.localStorage && global.localStorage.getItem(EARTH_RESTORED_KEY) === "1");
      } catch (_) {
        return false;
      }
    }

    restoreEntireEarth(view3d) {
      try { if (global.localStorage) global.localStorage.setItem(EARTH_RESTORED_KEY, "1"); } catch (_) {}
      this._globalWastelandApplied = true;
      if (DS.worldPersistence && DS.worldPersistence.resetWorld) {
        DS.worldPersistence.resetWorld(view3d);
      }
      if (view3d && view3d.nukes && Array.isArray(view3d.nukes.nukedZones)) {
        view3d.nukes.nukedZones.length = 0;
        DS.nukedZones = view3d.nukes.nukedZones;
        view3d.nukes._inRadiation = false;
      }
      if (view3d && view3d.chunkMap && view3d._rebuildChunk) {
        for (const [k, chunk] of [...view3d.chunkMap.entries()]) {
          view3d._rebuildChunk(chunk.tx, chunk.tz);
        }
      } else if (view3d && view3d._recenterInfiniteTiles && view3d._playerPos) {
        view3d._recenterInfiniteTiles(view3d._playerPos.x, view3d._playerPos.z, true);
      }
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: "🌎 EARTH RESTORED! Mountains, oceans, cities & landmarks have been reborn beneath the 3D Butterfly Nebula!",
        });
      }
    }

    isBlockingWars() {
      return this.state === "collapse" || this.state === "countdown" || this.state === "detonating";
    }

    isPlayerTrapped() {
      return this.survivalMode === "freefall" || this.survivalMode === "crater" || this.survivalMode === "underwater_plunge";
    }

    _ensureFlashOverlay() {
      if (this._flashEl || !global.document) return this._flashEl;
      const el = global.document.createElement("div");
      el.id = "supernova-flash-overlay";
      el.style.cssText =
        "position:fixed;inset:0;pointer-events:none;z-index:55;opacity:0;transition:opacity 0.25s ease;" +
        "background:radial-gradient(circle, #ffffff 0%, #f0abfc 35%, #7e22ce 75%, #090416 100%);";
      global.document.body.appendChild(el);
      this._flashEl = el;
      return el;
    }

    _setFlash(opacity) {
      const el = this._ensureFlashOverlay();
      if (el) el.style.opacity = String(Math.max(0, Math.min(1, opacity)));
    }

    _ensureNebulaDome() {
      if (this.nebulaDome) {
        this.nebulaDome.visible = true;
        return this.nebulaDome;
      }
      const THREE = global.THREE;
      const root = new THREE.Group();
      root.renderOrder = -20;

      // Headless Node test sandbox fallback
      if (!THREE || !THREE.Sprite || !THREE.BufferGeometry || !THREE.Points) {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(1950, 12, 8),
          new THREE.MeshBasicMaterial({ color: 0x160524, side: THREE.BackSide, fog: false })
        );
        root.add(m);
        this.group.add(root);
        this.nebulaDome = root;
        return root;
      }

      // 1. Deep-space black cosmic sphere backdrop
      const bgDome = new THREE.Mesh(
        new THREE.SphereGeometry(2050, 24, 16),
        new THREE.MeshBasicMaterial({ color: 0x03020a, side: THREE.BackSide, depthWrite: false, fog: false })
      );
      root.add(bgDome);

      // 2. 1,400 Crisp Pinpoint Circular Stars across the entire celestial sphere (ZERO blocky squares!)
      const starTex = createStarDotTexture();
      const starCount = 1400;
      const starPos = new Float32Array(starCount * 3);
      const starCol = new Float32Array(starCount * 3);
      let seed = 1337;
      const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      for (let i = 0; i < starCount; i++) {
        const u = rand() * Math.PI * 2;
        const v = Math.acos(2 * rand() - 1);
        const r = 1750 + rand() * 180;
        starPos[i * 3] = r * Math.sin(v) * Math.cos(u);
        starPos[i * 3 + 1] = Math.abs(r * Math.cos(v)) - 120;
        starPos[i * 3 + 2] = r * Math.sin(v) * Math.sin(u);
        const pick = rand();
        const c = pick > 0.72 ? [0.75, 0.90, 1.0] : pick > 0.45 ? [1.0, 0.93, 0.78] : [1.0, 1.0, 1.0];
        starCol[i * 3] = c[0]; starCol[i * 3 + 1] = c[1]; starCol[i * 3 + 2] = c[2];
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
      starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
      const starMat = new THREE.PointsMaterial({
        size: 16,
        map: starTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      root.add(new THREE.Points(starGeo, starMat));

      // 3. TRUE 3D VOLUMETRIC HUBBLE BUTTERFLY NEBULA (NGC 6302) — RIGHT AT CLOUD LEVEL (y=44u) so you fly THROUGH & OVER IT!
      const butterfly = new THREE.Group();
      butterfly.position.set(0, 44, 0); // Cloud-level altitude (~22..76u): dramatic overhead & instant fly-through on takeoff!
      butterfly.rotation.set(0.10, 0.22, -0.06);
      this.group.add(butterfly);

      const puffTexA = createNebulaPuffTexture(7);
      const puffTexB = createNebulaPuffTexture(23);
      const puffTexC = createNebulaPuffTexture(59);
      const textures = [puffTexA, puffTexB, puffTexC];

      const addCloud = (x, y, z, scale, colorHex, opacity, isDarkDust) => {
        const mat = new THREE.SpriteMaterial({
          map: textures[Math.floor(rand() * textures.length)],
          color: colorHex,
          transparent: true,
          opacity,
          blending: isDarkDust ? THREE.NormalBlending : THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(x, y, z);
        sp.scale.set(scale * (1.2 + rand() * 0.45), scale * (0.65 + rand() * 0.35), 1);
        butterfly.add(sp);
      };

      // Build both massive 3D symmetrical butterfly wings at cloud level (~300u wingspan, ~52u vertical thickness!)
      const innerCols = [0xfffbeb, 0x7dd3fc, 0x38bdf8, 0xc084fc];
      const midCols = [0xe879f9, 0xf43f5e, 0xfb923c, 0x38bdf8, 0xfacc15];
      const outerCols = [0xdc2626, 0xea580c, 0xdb2777, 0x9333ea, 0xf59e0b];

      for (const side of [-1, 1]) {
        for (let i = 0; i < 110; i++) {
          const t = Math.pow(rand(), 0.72); // 0 = pinched waist, 1 = sweeping outer wing tip
          const x = side * (10 + t * 150);
          // True NGC 6302 butterfly flare horizontally in Z & vertically in Y right at cloud level!
          const maxFlareZ = 12 + Math.pow(t, 0.85) * 105;
          const lobeBias = (rand() < 0.5 ? 1 : -1) * Math.pow(rand(), 0.65);
          const z = lobeBias * maxFlareZ;
          const y = (rand() - 0.5) * (14 + t * 38) + Math.sin(t * Math.PI) * 9;

          const pal = t < 0.28 ? innerCols : t < 0.68 ? midCols : outerCols;
          const col = pal[Math.floor(rand() * pal.length)];
          const size = (22 + t * 52) * (0.7 + rand() * 0.55);
          const op = (t < 0.28 ? 0.42 : t < 0.7 ? 0.30 : 0.24) * (0.7 + rand() * 0.5);
          addCloud(x, y, z, size, col, op, false);
        }
      }

      // Blazing central dying star core inside the waist
      for (let i = 0; i < 16; i++) {
        addCloud((rand() - 0.5) * 16, (rand() - 0.5) * 12, (rand() - 0.5) * 16, 26 + rand() * 20, i < 6 ? 0xffffff : 0x67e8f9, 0.52, false);
      }

      // Iconic dark pinched equatorial cosmic dust lane slicing across NGC 6302's center!
      for (let i = 0; i < 24; i++) {
        addCloud((rand() - 0.5) * 14, (rand() - 0.5) * 18, (rand() - 0.5) * 65, 22 + rand() * 18, 0x09040e, 0.62, true);
      }

      // 4. 2,400 Shimmering 3D Ionized Gas & Star-Dust Particles flowing along both Butterfly Wings!
      const pCount = 2400;
      const pPos = new Float32Array(pCount * 3);
      const pCol = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const t = Math.pow(rand(), 0.75);
        const x = side * (8 + t * 160);
        const maxFZ = 10 + Math.pow(t, 0.85) * 112;
        const z = (rand() * 2 - 1) * maxFZ;
        const y = (rand() - 0.5) * (14 + t * 42);
        pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
        const r = t < 0.3 ? 0.55 + t : 0.95;
        const g = t < 0.3 ? 0.92 : t < 0.65 ? 0.45 : 0.22;
        const b = t < 0.35 ? 1.0 : t < 0.65 ? 0.85 : 0.28;
        pCol[i * 3] = r; pCol[i * 3 + 1] = g; pCol[i * 3 + 2] = b;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
      const pMat = new THREE.PointsMaterial({
        size: 3.6,
        map: starTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      butterfly.add(new THREE.Points(pGeo, pMat));

      this.group.add(root);
      this.nebulaDome = root;
      this._butterflyGroup = butterfly;
      return root;
    }

    _turnEarthIntoWasteland(view3d) {
      if (this.isEarthRestored()) return;
      if (!view3d || !view3d.nukes || !Array.isArray(view3d.nukes.nukedZones)) return;
      const nukes = view3d.nukes;
      let zone = nukes.nukedZones.find((z) => z && z.radiusDeg >= 300);
      if (!zone) {
        zone = {
          id: (nukes._nextId || 1) + 1,
          lon: 0,
          lat: 0,
          radiusDeg: 360,
          name: "Antimatter Supernova Wasteland (All Earth)",
        };
        nukes.nukedZones.push(zone);
        nukes._nextId = (nukes._nextId || 1) + 2;
        DS.nukedZones = nukes.nukedZones;
        // Grant 30s post-supernova radiation grace so player can climb out & summon a vehicle safely!
        nukes._radImmuneTimer = Math.max(nukes._radImmuneTimer || 0, 30.0);
      }
      // 1. Flatten & scorch ALL mountains, volcanoes & terrain chunks
      const rw = DS.REAL_WORLD_BIOME;
      const span = view3d._tileSpan || 64;
      if (view3d.chunkMap && nukes._scorchAndFlattenChunk && rw) {
        for (const chunk of view3d.chunkMap.values()) {
          nukes._scorchAndFlattenChunk(chunk, zone, rw, span);
          chunk._nukeScorchedCount = nukes.nukedZones.length;
        }
      }
      // 2. Obliterate ALL Airports, Parking Lots, Helipads & Seaports across the entire Earth!
      if (view3d.airports && view3d.airports.destroyedHubKeys) {
        const dh = view3d.airports.destroyedHubKeys;
        if (DS.GLOBAL_INTL_AIRPORTS) for (const [aLon, aLat] of DS.GLOBAL_INTL_AIRPORTS) dh.add(`rw_ap_${aLon}_${aLat}_0`);
        if (DS.GLOBAL_PARKING_LOTS) for (const [pLon, pLat] of DS.GLOBAL_PARKING_LOTS) dh.add(`rw_lot_${pLon}_${pLat}_0`);
        if (DS.GLOBAL_HELIPADS) for (const [hLon, hLat] of DS.GLOBAL_HELIPADS) dh.add(`rw_hp_${hLon}_${hLat}_0`);
        if (DS.GLOBAL_SEAPORTS) for (const [sLon, sLat] of DS.GLOBAL_SEAPORTS) dh.add(`rw_port_${sLon}_${sLat}_0`);
        if (view3d.airports.airports) for (const k of [...view3d.airports.airports.keys()]) view3d.airports.destroyHubPermanently("airport", k);
        if (view3d.airports.helipads) for (const k of [...view3d.airports.helipads.keys()]) view3d.airports.destroyHubPermanently("helipad", k);
        if (view3d.airports.parkingLots) for (const k of [...view3d.airports.parkingLots.keys()]) view3d.airports.destroyHubPermanently("parking", k);
        if (view3d.seaports && view3d.seaports.seaports) {
          for (const k of [...view3d.seaports.seaports.keys()]) view3d.seaports.destroySeaportPermanently(k, view3d);
        }
      }
      // 3. Obliterate ALL Cities & Iconic Landmarks across the entire Earth!
      if (view3d.cities) {
        if (DS.GLOBAL_CITIES && view3d.cities.destroyedCityKeys) {
          for (const [, , cName] of DS.GLOBAL_CITIES) view3d.cities.destroyedCityKeys.add(cName);
        }
        if (view3d.cities.cities) {
          for (const city of view3d.cities.cities.values()) {
            for (const b of city.buildings) b.hp = 1;
            view3d.cities.damageBuildingsInBlast(city.x, city.z, (city.boundRadius || 60) + 25, view3d);
          }
        }
      }
      if (view3d.landmarks) {
        if (DS.GLOBAL_LANDMARKS && view3d.landmarks.destroyedLandmarkKeys) {
          for (const [id] of DS.GLOBAL_LANDMARKS) view3d.landmarks.destroyedLandmarkKeys.add(id);
        }
        if (view3d.landmarks.landmarks) {
          for (const lm of [...view3d.landmarks.landmarks.values()]) {
            lm.hp = 1;
            view3d.landmarks.damageLandmarksInBlast(lm.x, lm.z, 30, view3d);
          }
        }
      }
      if (DS.worldPersistence && DS.worldPersistence.saveFromView) {
        DS.worldPersistence.saveFromView(view3d);
      }
    }

    triggerDefeatSequence(pos, view3d) {
      const THREE = global.THREE;
      this._clearSequenceMeshes();
      this.corePos = { x: pos.x || 0, y: Math.max(pos.y || 90, 50), z: pos.z || 0 };
      this.state = "collapse";
      this.timer = 3.0;
      this.survivalMode = "none";
      this.readyToExitTrap = false;
      this._rewardGranted = false;

      // Pulsing purple Antimatter Core
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(7.5, 2),
        new THREE.MeshBasicMaterial({ color: 0xc026d3, fog: false })
      );
      core.position.set(this.corePos.x, this.corePos.y, this.corePos.z);
      this.group.add(core);
      this.coreMesh = core;

      // Falling outer shell shards
      const shardMat = new THREE.MeshStandardMaterial({ color: 0x312e4a, metalness: 0.85, roughness: 0.25 });
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const sh = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.0, 8.5), shardMat);
        sh.position.set(this.corePos.x + Math.cos(ang) * 18, this.corePos.y, this.corePos.z + Math.sin(ang) * 18);
        this.group.add(sh);
        this.shellShards.push({
          mesh: sh,
          vx: Math.cos(ang) * (14 + Math.random() * 12),
          vy: -4 - Math.random() * 8,
          vz: Math.sin(ang) * (14 + Math.random() * 12),
        });
      }

      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "hit",
          text: "💥 MOTHERSHIP SHELL COLLAPSING! Only the unstable Purple Antimatter Core remains...",
        });
      }
    }

    _clearSequenceMeshes() {
      if (this.coreMesh) { this.group.remove(this.coreMesh); this.coreMesh = null; }
      for (const s of this.shellShards) this.group.remove(s.mesh);
      for (const m of this.shockMeshes) this.group.remove(m.mesh);
      this.shellShards.length = 0;
      this.shockMeshes.length = 0;
    }

    isPlayerSafeUnderwater(view3d) {
      if (!view3d) return false;
      const ac = view3d._activeAircraft;
      if (ac && ac.canDive && (ac.diveDepth || 0) >= 2.0) return true;
      const focus = (ac && ac.root && ac.root.position) || view3d._playerPos;
      if (!focus) return false;
      const fluid = view3d.sampleFluidInfo ? view3d.sampleFluidInfo(focus.x, focus.z) : null;
      if (!fluid || !fluid.inFluid || fluid.fluidType !== "water") return false;
      const surfY = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(focus.x, focus.z) : 1.0;
      // Underwater if submerged below surface OR swimming in ocean with dive key / below water level
      return focus.y <= (surfY !== null ? surfY : 1.0) - 0.35 || Boolean(ac && ac.canDive);
    }

    _startDetonation(view3d) {
      const THREE = global.THREE;
      this.state = "detonating";
      this.timer = 4.5;
      this._setFlash(0.95);

      // Multi-layered Supernova Shockwave Spheres
      const cols = [0xffffff, 0xe879f9, 0x22d3ee, 0xfbbf24];
      for (let i = 0; i < cols.length; i++) {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(12, 24, 16),
          new THREE.MeshBasicMaterial({ color: cols[i], transparent: true, opacity: 0.72 - i * 0.12, side: THREE.DoubleSide, fog: false })
        );
        m.position.set(this.corePos.x, this.corePos.y, this.corePos.z);
        this.group.add(m);
        this.shockMeshes.push({ mesh: m, speed: 220 + i * 75, scale: 1 });
      }

      // Scorch the ENTIRE Earth into a Planetary Nuclear Wasteland!
      this._turnEarthIntoWasteland(view3d);
      const focus = (view3d && view3d._activeAircraft && view3d._activeAircraft.root.position) || (view3d && view3d._playerPos);
      if (focus && DS.bossManager && DS.bossManager._carveLaserDestruction) {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          DS.bossManager._carveLaserDestruction({ wx: focus.x, wz: focus.z }, Math.sin(ang), Math.cos(ang), 10, view3d);
        }
      }

      if (this.isPlayerSafeUnderwater(view3d)) {
        this.survivalMode = "none";
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "end", text: "🌊 SAFE UNDERWATER! The Antimatter Supernova rages above the ocean!" });
        }
        return;
      }

      // Player was caught outside underwater -> dramatic survival sequence (KEEPS Lv.3 Boss Victory!)
      this._triggerExposedSurvival(view3d);
    }

    _destroyActiveVehicleAndArmor(view3d) {
      if (!view3d) return { wasAirborne: false, x: 0, y: 2, z: 0 };
      const ac = view3d._activeAircraft;
      const p = (ac && ac.root && ac.root.position) || view3d._playerPos || { x: 0, y: 2, z: 0 };
      const pos = { x: p.x, y: p.y, z: p.z };
      const groundY = (view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(pos.x, pos.z)) || 0;
      const wasAirborne = Boolean((ac && !ac.isWaterVehicle && pos.y > groundY + 3.5) || (!ac && pos.y > groundY + 3.5));

      if (ac) {
        const invKind = ac.configKind || ac.kind || ac.type;
        if (DS.inventory && invKind) DS.inventory.removeOne(invKind);
        if (view3d.airports && view3d.airports.spawnCrashDebris) view3d.airports.spawnCrashDebris(ac, false);
        view3d._activeAircraft = null;
        if (view3d.player) view3d.player.root.visible = true;
        if (view3d.onFlightSpeedUpdate) view3d.onFlightSpeedUpdate(null);
      }

      // Strip equipped armor
      const eq = DS.getEquippedArmor && DS.getEquippedArmor();
      if (eq && DS.inventory) DS.inventory.removeOne(eq);
      if (DS.setEquippedArmor) DS.setEquippedArmor(null, view3d);

      if (view3d._playerPos && view3d._playerPos.set) {
        view3d._playerPos.set(pos.x, pos.y, pos.z);
      }
      return { wasAirborne, x: pos.x, y: pos.y, z: pos.z };
    }

    _triggerExposedSurvival(view3d) {
      const info = this._destroyActiveVehicleAndArmor(view3d);
      if (info.wasAirborne) {
        // Sky -> vehicle destroyed, freefall straight down to land (crater) or ocean (plunge)!
        this.survivalMode = "freefall";
        this.trappedPos = { x: info.x, y: info.y, z: info.z, exitY: info.y };
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "💥 SUPERNOVA SHATTERED YOUR AIRCRAFT & ARMOR! Freefalling through the blast!" });
        }
      } else {
        this._enterSurfaceTrap(info.x, info.z, view3d);
      }
    }

    _enterSurfaceTrap(x, z, view3d) {
      const THREE = global.THREE;
      const fluid = view3d && view3d.sampleFluidInfo ? view3d.sampleFluidInfo(x, z) : null;
      const surfY = (view3d && view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(x, z)) || 1.0;

      if (fluid && fluid.inFluid && fluid.fluidType === "water") {
        // Water surface -> pulled deep underwater!
        this.survivalMode = "underwater_plunge";
        this.trappedPos = { x, y: surfY - 12.0, z, exitY: surfY + 0.5 };
        if (view3d && view3d._playerPos && view3d._playerPos.set) {
          view3d._playerPos.set(x, this.trappedPos.y, z);
        }
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🌊 SHOCKWAVE PULLED YOU DEEP UNDERWATER! Hold on until the blast passes!" });
        }
      } else {
        // Land -> ground cracks & collapses into a sheltering crater hole beneath you!
        this.survivalMode = "crater";
        this.trappedPos = { x, y: surfY - 6.0, z, exitY: surfY + 0.5 };
        if (view3d && view3d._playerPos && view3d._playerPos.set) {
          view3d._playerPos.set(x, this.trappedPos.y, z);
        }
        if (this.craterMesh) this.group.remove(this.craterMesh);
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(2.6, 7.2, 20),
          new THREE.MeshBasicMaterial({ color: 0x1c1917, side: THREE.DoubleSide })
        );
        rim.rotation.x = -Math.PI / 2;
        rim.position.set(x, surfY + 0.15, z);
        this.group.add(rim);
        this.craterMesh = rim;
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🕳️ GROUND COLLAPSED INTO A CRATER BENEATH YOU! Sheltering from the Supernova!" });
        }
      }
    }

    tryExitTrap(view3d) {
      if (!this.readyToExitTrap || (this.survivalMode !== "crater" && this.survivalMode !== "underwater_plunge")) {
        return false;
      }
      const wasCrater = this.survivalMode === "crater";
      this.survivalMode = "none";
      this.readyToExitTrap = false;
      if (this.craterMesh) { this.group.remove(this.craterMesh); this.craterMesh = null; }
      if (view3d && view3d._playerPos && view3d._playerPos.set) {
        view3d._playerPos.set(this.trappedPos.x, this.trappedPos.exitY, this.trappedPos.z);
        if (view3d.player && view3d.player.root) view3d.player.root.position.copy(view3d._playerPos);
      }
      if (view3d && view3d._setFlightPrompt) view3d._setFlightPrompt("");
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: wasCrater
            ? "✨ Climbed out of the crater — behold the Butterfly Nebula across Earth's sky!"
            : "✨ Surfaced into the nebula-lit ocean — behold the Butterfly Nebula!",
        });
      }
      return true;
    }

    _finishSupernova(view3d) {
      this._clearSequenceMeshes();
      this._setFlash(0);
      this._ensureNebulaDome();
      this.nebulaActive = true;
      this._saveNebulaUnlocked();
      this.state = this.isPlayerTrapped() ? "trapped" : "nebula";

      if (!this._rewardGranted) {
        this._rewardGranted = true;
        if (DS.coins) DS.coins.add(500000, "Defeated Lv.3 Alien Mothership!");
        if (DS.alienFinale && DS.alienFinale.seedWorldParts) {
          DS.alienFinale.seedWorldParts(view3d);
        }
      }

      if (this.survivalMode === "crater" || this.survivalMode === "underwater_plunge") {
        this.readyToExitTrap = true;
        const prompt = this.survivalMode === "crater"
          ? "🕳️ Explosion is over — Press SPACE to climb out of the crater!"
          : "🌊 Explosion is over — Press SPACE to swim back to the surface!";
        if (view3d && view3d._setFlightPrompt) view3d._setFlightPrompt(prompt);
      }
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: "🦋 THE SUPERNOVA IS OVER! +500,000 🪙! Collect the 5 ⭐ Alien Spaceship Parts & 🟣 Antimatter Core on the Earth Map!",
        });
      }
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (this.nebulaActive && view3d) {
        if (!this._globalWastelandApplied) {
          this._globalWastelandApplied = true;
          this._turnEarthIntoWasteland(view3d);
        }
        if (view3d.skyDome) view3d.skyDome.visible = false;
        if (view3d.sunGroup) view3d.sunGroup.visible = false;
        if (view3d.scene && view3d.scene.background && view3d.scene.background.setHex) {
          view3d.scene.background.setHex(0x03020a);
        }
      }
      if (this.nebulaDome && view3d && view3d.camera) {
        this.nebulaDome.position.copy(view3d.camera.position);
        if (this._butterflyGroup) {
          // Horizontal X/Z follows Earth view so nebula spans the whole planet; Y stays FIXED at cloud-level 44u so you fly THROUGH & OVER it!
          this._butterflyGroup.position.set(view3d.camera.position.x, 44, view3d.camera.position.z);
          this._butterflyGroup.rotation.y = 0.22 + Math.sin(this._time * 0.03) * 0.03;
        }
      }

      // Freefall from sky -> chains into Land Crater or Underwater Plunge on impact!
      if (this.survivalMode === "freefall" && view3d && view3d._playerPos) {
        this.trappedPos.y -= 42.0 * dt;
        const surfY = (view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(this.trappedPos.x, this.trappedPos.z)) || 1.0;
        if (this.trappedPos.y <= surfY + 0.4) {
          this._enterSurfaceTrap(this.trappedPos.x, this.trappedPos.z, view3d);
          if (this.state === "trapped" || this.state === "nebula") {
            this.readyToExitTrap = true;
            if (view3d._setFlightPrompt) {
              view3d._setFlightPrompt(
                this.survivalMode === "crater"
                  ? "🕳️ Explosion is over — Press SPACE to climb out of the crater!"
                  : "🌊 Explosion is over — Press SPACE to swim back to the surface!"
              );
            }
          }
        } else {
          view3d._playerPos.set(this.trappedPos.x, this.trappedPos.y, this.trappedPos.z);
          if (view3d.player && view3d.player.root) view3d.player.root.position.copy(view3d._playerPos);
        }
      } else if ((this.survivalMode === "crater" || this.survivalMode === "underwater_plunge") && view3d && view3d._playerPos) {
        view3d._playerPos.set(this.trappedPos.x, this.trappedPos.y, this.trappedPos.z);
        if (view3d.player && view3d.player.root) view3d.player.root.position.copy(view3d._playerPos);
      }

      if (this.state === "collapse") {
        this.timer -= dt;
        for (const s of this.shellShards) {
          s.vy -= 16 * dt;
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          s.mesh.rotation.x += dt * 1.8;
          s.mesh.rotation.z += dt * 1.4;
        }
        if (this.coreMesh) {
          this.coreMesh.rotation.y += dt * 4.0;
          this.coreMesh.scale.setScalar(1.0 + 0.2 * Math.sin(this._time * 12));
        }
        if (this.timer <= 0) {
          this.state = "countdown";
          this.timer = 30.0;
          if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({
              type: "hit",
              text: "⚠️ ANTIMATTER CORE IMPLOSION IN 30 SECONDS! DIVE UNDERWATER — IT IS THE ONLY SAFE SPOT!",
            });
          }
        }
      } else if (this.state === "countdown") {
        this.timer -= dt;
        if (this.coreMesh) {
          this.coreMesh.rotation.y += dt * (4 + (30 - this.timer) * 0.6);
          const shrink = this.timer < 3.0 ? Math.max(0.15, this.timer / 3.0) : 1.0 + 0.25 * Math.sin(this._time * 14);
          this.coreMesh.scale.setScalar(shrink);
        }
        if (this.timer <= 0) {
          this._startDetonation(view3d);
        }
      } else if (this.state === "detonating") {
        this.timer -= dt;
        this._setFlash(Math.max(0, (this.timer / 4.5) * 0.92));
        for (const s of this.shockMeshes) {
          s.scale += (s.speed * dt) / 12;
          s.mesh.scale.setScalar(s.scale);
          s.mesh.material.opacity = Math.max(0, (this.timer / 4.5) * 0.72);
        }
        if (this.timer <= 0) {
          this._finishSupernova(view3d);
        }
      }
    }

    getHudRows() {
      const rows = [];
      if (this.state === "collapse") {
        rows.push(`<div class="timer-pill timer-surge"><span>💥 CORE COLLAPSING</span><span class="timer-clock">${Math.max(0, Math.ceil(this.timer))}s</span></div>`);
      } else if (this.state === "countdown") {
        rows.push(`<div class="timer-pill timer-surge" style="background:rgba(192,38,211,0.88);"><span>🌊 DIVE UNDERWATER!</span><span class="timer-clock">${Math.max(0, Math.ceil(this.timer))}s</span></div>`);
      } else if (this.state === "detonating") {
        rows.push(`<div class="timer-pill timer-surge" style="background:rgba(255,30,66,0.92);"><span>💥 SUPERNOVA BLAST!</span><span class="timer-clock">${Math.max(0, Math.ceil(this.timer))}s</span></div>`);
      } else if (this.readyToExitTrap) {
        const lbl = this.survivalMode === "crater" ? "🕳️ Press SPACE: Climb Out" : "🌊 Press SPACE: Surface";
        rows.push(`<div class="timer-pill timer-drop"><span>${lbl}</span><span class="timer-clock">SPACE</span></div>`);
      }
      return rows;
    }
  }

  DS.AlienSupernovaManager = AlienSupernovaManager;
})(window);
