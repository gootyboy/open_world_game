/**
 * alien_liftoff.js
 * Interplanetary Liftoff Cinematic, Full 3D Solar System, 8-Planet Orbital Map & True Mars Terrain:
 * - First "C" press (in 🛸 Alien Spaceship with 🟣 Antimatter Core, before Mars is unlocked):
 *   1. Uncancellable 5..4..3..2..1 countdown — saucer stays level and spins like a classic UFO (slow -> blazing fast!)
 *   2. 2.8s blinding Antimatter Ignition Flash -> 6s dramatic ascent through the 3D Butterfly Nebula
 *   3. Deep Space wide-angle Solar System shot showing the Sun, ALL 8 3D planets (rotating Earth, Mars, ringed Saturn...)
 *   4. Lands on TRUE rusty-red Martian terrain (DS.MARS_BIOME, zero wars/bosses)
 *   5. AFTER landing, opens the 8-Planet Solar System Map showing Earth UNLOCKED & Mars LOCKED -> animated unlock!
 * - Every "C" press after Mars is unlocked: opens the 8-Planet Solar System Map to click Earth or Mars!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const PLANETS_KEY = "open_world_game_planets_v1";

  const SOLAR_PLANETS = [
    { id: "mercury", name: "Mercury", size: 22, grad: "radial-gradient(circle at 32% 32%,#d6d3d1,#78716c 65%,#292524)", playable: false },
    { id: "venus",   name: "Venus",   size: 32, grad: "radial-gradient(circle at 32% 32%,#fef08a,#d97706 65%,#78350f)", playable: false },
    { id: "earth",   name: "Earth",   size: 38, grad: "radial-gradient(circle at 30% 30%,#4ade80 12%,#2563eb 50%,#1e3a8a 82%,#0f172a)", playable: true },
    { id: "mars",    name: "Mars",    size: 30, grad: "radial-gradient(circle at 32% 30%,#fb923c,#c2410c 58%,#431407)", playable: true },
    { id: "jupiter", name: "Jupiter", size: 58, grad: "repeating-linear-gradient(-12deg,#fed7aa 0px,#c2410c 8px,#fdba74 16px,#9a3412 24px)", playable: false },
    { id: "saturn",  name: "Saturn",  size: 50, grad: "radial-gradient(circle at 32% 30%,#fef3c7,#ca8a04 65%,#713f12)", ring: true, playable: false },
    { id: "uranus",  name: "Uranus",  size: 36, grad: "radial-gradient(circle at 32% 30%,#a5f3fc,#06b6d4 65%,#164e63)", playable: false },
    { id: "neptune", name: "Neptune", size: 35, grad: "radial-gradient(circle at 32% 30%,#60a5fa,#1d4ed8 65%,#172554)", playable: false },
  ];

  class AlienLiftoffManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.active = false;
      this.phase = "idle"; // idle | countdown | launch | nebula | space_orbit | map_unlock
      this.elapsed = 0;
      this.countdown = 5.0;
      this.ship = null;
      this.savedPos = null;
      this.solarGroup = null;
      this.planetMeshes = {};
      this.earthMesh = null;
      this.atmoMesh = null;
      this.marsMesh = null;
      this.fromPlanet = "earth";
      this.targetPlanet = "mars";
      this.rings = [];
      this._ringGeo = new THREE.TorusGeometry(3.2, 0.22, 8, 28);
      this._ringGeo.rotateX(Math.PI / 2);
      this._countdownEl = null;
      this._flashEl = null;
      this._mapModalEl = null;
      DS.activePlanet = DS.activePlanet || "earth";
    }

    isMarsUnlocked() {
      try {
        const raw = global.localStorage && global.localStorage.getItem(PLANETS_KEY);
        return Boolean(raw && JSON.parse(raw).marsUnlocked);
      } catch (_) {
        return false;
      }
    }

    _markMarsUnlocked() {
      try {
        if (global.localStorage) global.localStorage.setItem(PLANETS_KEY, JSON.stringify({ marsUnlocked: true }));
      } catch (_) {}
    }

    _ensureCountdownOverlay() {
      if (this._countdownEl || !global.document || !global.document.body) return this._countdownEl;
      const el = global.document.createElement("div");
      el.id = "liftoff-countdown-overlay";
      el.style.cssText =
        "position:fixed;inset:0;pointer-events:none;z-index:60;display:none;align-items:center;justify-content:center;" +
        "flex-direction:column;font-family:system-ui,sans-serif;text-shadow:0 0 32px rgba(232,121,249,0.95);";
      global.document.body.appendChild(el);
      this._countdownEl = el;
      return el;
    }

    _setCountdownText(bigText, subText) {
      const el = this._ensureCountdownOverlay();
      if (!el) return;
      if (!bigText) { el.style.display = "none"; return; }
      el.style.display = "flex";
      el.innerHTML =
        `<div style="font-size:92px;font-weight:900;color:#f5d0fe;letter-spacing:4px;">${bigText}</div>` +
        `<div style="font-size:18px;font-weight:700;color:#67e8f9;margin-top:8px;">${subText || ""}</div>`;
    }

    _ensureFlashOverlay() {
      if (this._flashEl || !global.document || !global.document.body) return this._flashEl;
      const el = global.document.createElement("div");
      el.id = "liftoff-blinding-flash";
      el.style.cssText =
        "position:fixed;inset:0;pointer-events:none;z-index:58;opacity:0;transition:opacity 0.2s ease;" +
        "background:radial-gradient(circle,#ffffff 0%,#f5d0fe 40%,#38bdf8 78%,#090416 100%);";
      global.document.body.appendChild(el);
      this._flashEl = el;
      return el;
    }

    _setFlash(op) {
      const el = this._ensureFlashOverlay();
      if (el) el.style.opacity = String(Math.max(0, Math.min(1, op)));
    }

    _buildSpaceBodies(view3d) {
      if (this.solarGroup) return;
      const THREE = global.THREE;
      const sg = new THREE.Group();
      sg.visible = false;
      this.group.add(sg);
      this.solarGroup = sg;

      // Blazing Sun in the center of the 3D Solar System
      const sun = new THREE.Mesh(
        new THREE.SphereGeometry(52, 28, 20),
        new THREE.MeshBasicMaterial({ color: 0xfde047, fog: false })
      );
      sun.position.set(-280, 0, -260);
      sg.add(sun);

      // Textured 3D Planet Earth Globe
      let earthMat;
      const rw = DS.REAL_WORLD_BIOME;
      if (DS.buildHighDetailEarthCanvas && rw && THREE.CanvasTexture && global.document) {
        rw._ensureBaked();
        const tex = new THREE.CanvasTexture(DS.buildHighDetailEarthCanvas(rw));
        tex.needsUpdate = true;
        const isWasteland = Boolean(view3d && view3d.nukes && view3d.nukes.nukedZones && view3d.nukes.nukedZones.some((z) => z && z.radiusDeg >= 300));
        earthMat = new THREE.MeshBasicMaterial({ map: tex, color: isWasteland ? 0xa3b899 : 0xffffff, fog: false });
      } else {
        earthMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, fog: false });
      }

      const defs = [
        { name: "mercury", r: 9,  orbit: 95,  ang: 0.4,  col: 0xa8a29e },
        { name: "venus",   r: 14, orbit: 145, ang: 1.0,  col: 0xf59e0b },
        { name: "earth",   r: 22, orbit: 210, ang: 0.25, mat: earthMat },
        { name: "mars",    r: 16, orbit: 275, ang: -0.25, col: 0xd9532f },
        { name: "jupiter", r: 38, orbit: 365, ang: -0.7, col: 0xfb923c },
        { name: "saturn",  r: 32, orbit: 455, ang: 0.65, col: 0xeab308, ring: true },
        { name: "uranus",  r: 22, orbit: 535, ang: -0.45, col: 0x22d3ee },
        { name: "neptune", r: 21, orbit: 610, ang: 0.15, col: 0x3b82f6 },
      ];
      for (const d of defs) {
        const orbitRing = new THREE.Mesh(
          new THREE.TorusGeometry(d.orbit, 0.7, 6, 64),
          new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.42, fog: false })
        );
        orbitRing.rotation.x = Math.PI / 2;
        orbitRing.position.copy(sun.position);
        sg.add(orbitRing);

        const m = new THREE.Mesh(
          new THREE.SphereGeometry(d.r, 28, 20),
          d.mat || new THREE.MeshBasicMaterial({ color: d.col, fog: false })
        );
        m.position.set(sun.position.x + Math.cos(d.ang) * d.orbit, sun.position.y, sun.position.z + Math.sin(d.ang) * d.orbit);
        sg.add(m);
        this.planetMeshes[d.name] = m;

        if (d.name === "earth") {
          this.earthMesh = m;
          this.atmoMesh = new THREE.Mesh(
            new THREE.SphereGeometry(d.r + 2.5, 24, 16),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, side: THREE.BackSide, fog: false })
          );
          this.atmoMesh.position.copy(m.position);
          sg.add(this.atmoMesh);
        } else if (d.name === "mars") {
          this.marsMesh = m;
        } else if (d.ring) {
          const satRing = new THREE.Mesh(
            new THREE.RingGeometry(d.r * 1.35, d.r * 2.15, 36),
            new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.65, side: THREE.DoubleSide, fog: false })
          );
          satRing.rotation.x = Math.PI * 0.42;
          satRing.position.copy(m.position);
          sg.add(satRing);
        }
      }
    }

    startLiftoff(view3d, targetPlanet = null) {
      if (this.active || !view3d) return false;
      if (!targetPlanet && this.isMarsUnlocked()) {
        this.openSolarSystemMap(view3d, false);
        return true;
      }
      if (!view3d._activeAircraft) {
        if (targetPlanet) this.travelToPlanet(targetPlanet, view3d);
        return true;
      }
      const ac = view3d._activeAircraft;
      this.active = true;
      this.phase = "countdown";
      this.fromPlanet = DS.activePlanet || "earth";
      this.targetPlanet = targetPlanet || "mars";
      this.elapsed = 0;
      this.countdown = 5.0;
      this.ship = ac;
      this.savedPos = { x: ac.root.position.x, y: ac.root.position.y, z: ac.root.position.z, yaw: ac.yaw || 0 };
      ac.onGround = false;
      ac.speed = 0;
      ac.speedFrozen = false;
      ac.pitch = 0;
      ac.roll = 0;
      this._buildSpaceBodies(view3d);

      if (DS.alienSupernova && DS.alienSupernova._ensureNebulaDome) {
        DS.alienSupernova._ensureNebulaDome();
        DS.alienSupernova.nebulaActive = true;
      }
      return true;
    }

    openSolarSystemMap(view3d, isFirstUnlock) {
      if (view3d && view3d.setPauseReason) view3d.setPauseReason("solar_map", true);
      if (!global.document || !global.document.body || !global.document.getElementById) {
        if (isFirstUnlock) this._markMarsUnlocked();
        return;
      }
      if (this._mapModalEl) this._mapModalEl.remove();
      const modal = global.document.createElement("div");
      modal.id = "solar-system-modal";
      modal.style.cssText =
        "position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;" +
        "background:radial-gradient(circle at 12% 50%,#2e1065 0%,#09061a 48%,#020108 100%);color:#f8fafc;font-family:system-ui,sans-serif;";

      const marsUnlocked = this.isMarsUnlocked() && !isFirstUnlock;
      const planetsHtml = SOLAR_PLANETS.map((pl) => {
        const unlocked = pl.id === "earth" || (pl.id === "mars" && marsUnlocked);
        const cur = DS.activePlanet === pl.id;
        const ringHtml = pl.ring
          ? `<div style="position:absolute;left:-22%;top:38%;width:144%;height:24%;border-radius:50%;border:3px solid rgba(253,230,138,0.75);transform:rotate(-18deg);pointer-events:none;"></div>`
          : "";
        return (
          `<button id="btn-planet-${pl.id}" type="button" style="background:none;border:none;color:#f8fafc;display:flex;flex-direction:column;align-items:center;cursor:${unlocked ? "pointer" : "default"};opacity:${unlocked || pl.id === "mars" ? "1" : "0.52"};transition:transform 0.35s ease;">` +
          `<div id="orb-${pl.id}" style="position:relative;width:${pl.size}px;height:${pl.size}px;border-radius:50%;background:${pl.grad};box-shadow:inset -6px -6px 14px rgba(0,0,0,0.65),0 0 ${unlocked ? "22px" : "8px"} ${pl.id === "earth" ? "#38bdf8" : pl.id === "mars" ? "#f97316" : "rgba(255,255,255,0.2)"};">${ringHtml}</div>` +
          `<div style="font-size:13px;font-weight:800;margin-top:8px;">${pl.name}</div>` +
          `<div id="status-${pl.id}" style="font-size:11px;font-weight:700;color:${unlocked ? "#4ade80" : "#94a3b8"};">${unlocked ? (cur ? "★ HERE" : "✓ UNLOCKED") : "🔒 LOCKED"}</div>` +
          `</button>`
        );
      }).join("");

      modal.innerHTML =
        `<div style="max-width:960px;width:95%;padding:28px 22px;border-radius:20px;background:rgba(9,11,26,0.92);border:1px solid rgba(192,38,211,0.5);text-align:center;box-shadow:0 0 70px rgba(192,38,211,0.3);">` +
        `<div style="font-size:12px;letter-spacing:2.5px;color:#67e8f9;font-weight:800;">SOLAR SYSTEM MAP</div>` +
        `<h2 style="margin:6px 0 22px;font-size:26px;">🌌 Interplanetary Navigation</h2>` +
        `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:24px 16px;border-radius:16px;background:radial-gradient(circle at 0% 50%,rgba(253,224,71,0.28),transparent 32%);overflow-x:auto;">` +
        `<div style="min-width:68px;height:68px;border-radius:50%;background:radial-gradient(circle,#fffbeb 15%,#fde047 50%,#ea580c 100%);box-shadow:0 0 42px #f59e0b;flex-shrink:0;" title="Sun"></div>` +
        planetsHtml +
        `</div>` +
        `<div id="solar-unlock-msg" style="margin-top:18px;font-size:15px;font-weight:700;color:#f0abfc;">${isFirstUnlock ? "⚡ Mars Surface Reached — Unlocking Mars on Solar System Map..." : "Click any unlocked planet to travel there!"}</div>` +
        `${isFirstUnlock ? "" : `<button id="btn-solar-close" type="button" class="btn btn-secondary btn-small" style="margin-top:14px;">✕ Close</button>`}` +
        `</div>`;

      global.document.body.appendChild(modal);
      this._mapModalEl = modal;

      const closeMap = () => {
        if (this._mapModalEl) { this._mapModalEl.remove(); this._mapModalEl = null; }
        if (view3d && view3d.setPauseReason) view3d.setPauseReason("solar_map", false);
      };

      if (isFirstUnlock) {
        setTimeout(() => {
          this._markMarsUnlocked();
          const st = global.document.getElementById("status-mars");
          const orb = global.document.getElementById("orb-mars");
          const msg = global.document.getElementById("solar-unlock-msg");
          if (st) { st.textContent = "✨ UNLOCKED! ✨"; st.style.color = "#4ade80"; }
          if (orb) { orb.style.boxShadow = "0 0 40px #4ade80, 0 0 18px #f97316"; orb.style.transform = "scale(1.28)"; }
          if (msg) msg.textContent = "🔴 MARS UNLOCKED! Welcome to the Red Planet!";
        }, 1200);
        setTimeout(() => closeMap(), 3000);
      } else {
        const bEarth = global.document.getElementById("btn-planet-earth");
        const bMars = global.document.getElementById("btn-planet-mars");
        const bClose = global.document.getElementById("btn-solar-close");
        if (bEarth) bEarth.addEventListener("click", () => { closeMap(); if (DS.activePlanet !== "earth") this.startLiftoff(view3d, "earth"); });
        if (bMars && marsUnlocked) bMars.addEventListener("click", () => { closeMap(); if (DS.activePlanet !== "mars") this.startLiftoff(view3d, "mars"); });
        if (bClose) bClose.addEventListener("click", closeMap);
      }
    }

    travelToPlanet(planet, view3d) {
      this.active = false;
      this.phase = "idle";
      this._setCountdownText(null);
      this._setFlash(0);
      if (this.solarGroup) this.solarGroup.visible = false;
      for (const r of this.rings) this.group.remove(r.mesh);
      this.rings.length = 0;

      DS.activePlanet = planet;
      if (!view3d) return;
      if (view3d.terrainGroup) view3d.terrainGroup.visible = true;

      const onMars = planet === "mars";
      if (view3d.warZones && view3d.warZones.setEnabled) view3d.warZones.setEnabled(!onMars);
      if (view3d.cities && view3d.cities.group) view3d.cities.group.visible = !onMars;
      if (view3d.landmarks && view3d.landmarks.group) view3d.landmarks.group.visible = !onMars;
      if (view3d.seaports && view3d.seaports.group) view3d.seaports.group.visible = !onMars;
      if (view3d.nukes && view3d.nukes.group) {
        view3d.nukes.group.visible = !onMars;
        if (onMars) view3d.nukes._inRadiation = false;
      }
      if (DS.alienSupernova) {
        if (DS.alienSupernova.nebulaDome) DS.alienSupernova.nebulaDome.visible = !onMars && DS.alienSupernova.nebulaActive;
        if (DS.alienSupernova._butterflyGroup) DS.alienSupernova._butterflyGroup.visible = !onMars && DS.alienSupernova.nebulaActive;
      }

      const finishSwitch = () => {
        const biome = onMars ? (DS.REAL_MARS_BIOME || DS.MARS_BIOME || DS.DESERT_BIOME) : DS.REAL_WORLD_BIOME;
        if (biome && DS.Terrain3D && view3d.render) {
          // Use fast 33x33 Diamond-Square chunks on Mars (4x faster, zero freeze!)
          const t3d = new DS.Terrain3D(onMars ? 33 : 65, biome, 0.62, 1.0, [0, 0, 0], null);
          view3d.render(t3d, null, { smooth: true, smoothPasses: 0, infinite: true });
        }
        if (onMars && view3d.scene && view3d.scene.background && view3d.scene.background.setHex) {
          view3d.scene.background.setHex(0x6b2c1a); // Dusty rusty Martian sky
          if (view3d.skyDome) view3d.skyDome.visible = false;
        }
        if (view3d.warVehicles && view3d.warVehicles.spawnVehicleForPlayer) {
          const ship = view3d.warVehicles.spawnVehicleForPlayer("alien_spaceship", view3d);
          if (ship) {
            view3d._activeAircraft = ship;
            ship.root.position.set(0, 18, 0);
            ship.onGround = false;
          }
        }
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "end",
            text: onMars
              ? "🔴 LANDED ON MARS! Real NASA MOLA + Diamond-Square Martian terrain — press C anytime for the Solar System Map!"
              : "🌍 RETURNED TO EARTH! Press C anytime in your Alien Spaceship for the Solar System Map!",
          });
        }
        if (loadEl) loadEl.classList.add("hidden");
      };

      const loadEl = global.document && global.document.getElementById ? global.document.getElementById("loading-overlay") : null;
      const loadTxt = global.document && global.document.getElementById ? global.document.getElementById("loading-text") : null;
      if (loadEl) {
        if (loadTxt) loadTxt.textContent = onMars ? "🔴 Landing on Mars (Generating Real Martian Terrain)..." : "🌍 Returning to Earth...";
        loadEl.classList.remove("hidden");
        setTimeout(finishSwitch, 40);
      } else {
        finishSwitch();
      }
    }

    _spawnExhaustRing(x, y, z) {
      const THREE = global.THREE;
      const m = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xe879f9 : 0x22d3ee, transparent: true, opacity: 0.85, fog: false })
      );
      m.position.set(x, y, z);
      this.group.add(m);
      this.rings.push({ mesh: m, life: 1.1, maxLife: 1.1 });
    }

    update(dt, view3d) {
      if (!this.active || !this.ship || !view3d) return;
      this.elapsed += dt;
      const ac = this.ship;
      const p = ac.root.position;

      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        const prog = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(1 + prog * 4.5);
        r.mesh.material.opacity = Math.max(0, (1 - prog) * 0.85);
        if (r.life <= 0) { this.group.remove(r.mesh); this.rings.splice(i, 1); }
      }

      if (this.phase === "countdown") {
        // Classic UFO spin: saucer stays level (pitch=0, roll=0) and spins slowly at 5 -> super fast at 1!
        this.countdown -= dt;
        const progress = Math.max(0, Math.min(1, (5.0 - this.countdown) / 5.0));
        ac.yaw += (1.2 + progress * progress * 34.0) * dt;
        ac.pitch = 0;
        ac.roll = 0;
        if (Math.random() < dt * (4 + progress * 16)) this._spawnExhaustRing(p.x, p.y - 1.2, p.z);
        const sec = Math.max(1, Math.ceil(this.countdown));
        const subs = { 5: "🟣 IGNITING ANTIMATTER CORE...", 4: "⚡ RELEASING GRAVITY LOCK...", 3: "🛸 UFO HYPERDRIVE SPIN-UP...", 2: "🔥 ESCAPE VELOCITY CHARGED...", 1: "🚀 BRACE FOR LIFTOFF!" };
        this._setCountdownText(String(sec), subs[sec] || "🚀 LIFTOFF!");
        if (progress > 0.72) this._setFlash((progress - 0.72) * 1.4);
        if (this.countdown <= 0) {
          this.phase = "launch";
          this.elapsed = 0;
          this._setFlash(1.0);
          this._setCountdownText("LIFTOFF!", "🌌 BREAKING EARTH'S ATMOSPHERE...");
        }
      } else if (this.phase === "launch" || this.phase === "nebula") {
        if (this.elapsed < 2.8) this._setFlash(Math.max(0, 1 - Math.max(0, this.elapsed - 0.8) / 2.0));
        else { this._setFlash(0); if (this.elapsed > 3.2) this._setCountdownText(null); }
        if (Math.random() < dt * 14) this._spawnExhaustRing(p.x, p.y - 2.0, p.z);
        ac.pitch = 0; // Stay level like a true UFO ascending vertically!
        ac.roll = 0;
        if (this.elapsed < 3.6) {
          p.y += (14 + this.elapsed * 14) * dt;
          ac.yaw += 26.0 * dt;
        } else if (this.elapsed < 9.5) {
          this.phase = "nebula";
          p.y += 46 * dt;
          ac.yaw += 18.0 * dt;
          if (this.elapsed > 8.6) this._setFlash((this.elapsed - 8.6) * 0.95);
        } else {
          this.phase = "space_orbit";
          this._setFlash(0.85);
          if (view3d.terrainGroup) view3d.terrainGroup.visible = false;
          if (this.solarGroup) {
            this.solarGroup.visible = true;
            this.solarGroup.position.set(p.x, p.y - 60, p.z);
          }
          this._setCountdownText("THE SOLAR SYSTEM", `🚀 ${(this.fromPlanet || "earth").toUpperCase()} → ${(this.targetPlanet || "mars").toUpperCase()}`);
        }
      } else if (this.phase === "space_orbit") {
        const tSpace = this.elapsed - 9.5;
        this._setFlash(Math.max(0, 0.85 - tSpace * 0.7));
        if (tSpace > 3.5) this._setCountdownText(null);
        ac.yaw += dt * 8.0;
        if (this.earthMesh) this.earthMesh.rotation.y += dt * 0.25;
        if (this.marsMesh) this.marsMesh.rotation.y += dt * 0.2;

        // Fly the Alien Spaceship smoothly across the 3D Solar System from departure planet -> destination planet!
        const frac = Math.max(0, Math.min(1, tSpace / 8.5));
        const fromM = this.planetMeshes[this.fromPlanet] || this.earthMesh;
        const toM = this.planetMeshes[this.targetPlanet] || this.marsMesh;
        if (fromM && toM && this.solarGroup) {
          const sx = this.solarGroup.position.x + fromM.position.x;
          const sy = this.solarGroup.position.y + fromM.position.y + 28;
          const sz = this.solarGroup.position.z + fromM.position.z;
          const ex = this.solarGroup.position.x + toM.position.x;
          const ey = this.solarGroup.position.y + toM.position.y + 28;
          const ez = this.solarGroup.position.z + toM.position.z;
          p.set(sx + (ex - sx) * frac, sy + (ey - sy) * frac + Math.sin(frac * Math.PI) * 35, sz + (ez - sz) * frac);
        }

        // Land on Mars FIRST, then open the 8-Planet Solar System Map if this was the first unlock!
        if (tSpace >= 8.5) {
          const firstUnlock = !this.isMarsUnlocked();
          this.phase = "map_unlock";
          this.travelToPlanet(this.targetPlanet || "mars", view3d);
          if (firstUnlock) this.openSolarSystemMap(view3d, true);
          return;
        }
      }

      ac.root.rotation.y = ac.yaw;
      if (ac.body) { ac.body.rotation.x = ac.pitch; ac.body.rotation.z = ac.roll; }

      if (view3d.camera) {
        const shake = this.phase === "countdown" ? Math.max(0, (5 - this.countdown) / 5) * 0.85 : this.phase === "launch" ? 0.65 : 0;
        const sx = shake ? (Math.random() - 0.5) * shake : 0;
        const sy = shake ? (Math.random() - 0.5) * shake : 0;
        if (this.phase === "space_orbit" && this.solarGroup) {
          // Keep the SAME close-up zoom right behind your Alien Spaceship as you streak past the 3D Solar System planets!
          const toM = this.planetMeshes[this.targetPlanet] || this.marsMesh;
          const tx = toM ? this.solarGroup.position.x + toM.position.x : p.x;
          const ty = toM ? this.solarGroup.position.y + toM.position.y : p.y;
          const tz = toM ? this.solarGroup.position.z + toM.position.z : p.z;
          const ddx = tx - p.x, ddz = tz - p.z, dl = Math.hypot(ddx, ddz) || 1;
          view3d.camera.position.set(p.x - (ddx / dl) * 22, p.y + 8, p.z - (ddz / dl) * 22);
          view3d.camera.lookAt(tx, ty, tz);
        } else {
          const camAng = this.elapsed * 0.35;
          view3d.camera.position.set(p.x - Math.sin(camAng) * 20 + sx, p.y + 8 + sy, p.z - Math.cos(camAng) * 20);
          view3d.camera.lookAt(p.x, p.y + 2, p.z);
        }
      }
    }

    getHudRows() {
      if (!this.active) return [];
      const txt = this.phase === "countdown" ? `🛸 LIFTOFF IN ${Math.max(1, Math.ceil(this.countdown))}...` : "🌌 TRAVELING ACROSS THE SOLAR SYSTEM...";
      return [`<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(192,38,211,0.8),rgba(34,211,238,0.75));"><span>${txt}</span><span class="timer-clock">🛸</span></div>`];
    }
  }

  let _cachedMarsMapCanvas = null;
  DS.renderMarsMap = function renderMarsMap(canvas, wx, wz, yaw, isCorner) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = isCorner ? 1 : Math.min(global.devicePixelRatio || 1, 2);
    if (!isCorner) {
      const tw = Math.max(320, Math.round((global.innerWidth || 1280) * dpr));
      const th = Math.max(240, Math.round((global.innerHeight || 720) * dpr));
      if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; }
    }
    const cw = canvas.width, ch = canvas.height;
    const rm = DS.REAL_MARS_BIOME;
    if (rm && global.document && !_cachedMarsMapCanvas) {
      rm._ensureBaked();
      const off = global.document.createElement("canvas");
      off.width = rm.gridW; off.height = rm.gridH;
      const octx = off.getContext("2d");
      if (octx) {
        const img = octx.createImageData(rm.gridW, rm.gridH);
        for (let y = 0; y < rm.gridH; y++) {
          const lat = 90 - ((y + 0.5) / rm.gridH) * 180;
          const vChunk = ((rm.originLatTopDeg - lat) / 180) * rm.worldChunksZ;
          for (let x = 0; x < rm.gridW; x++) {
            const lon = -180 + ((x + 0.5) / rm.gridW) * 360;
            const uChunk = ((lon - rm.originLonDeg) / 360) * rm.worldChunksX;
            const h = rm.marsHeight[y * rm.gridW + x];
            const [r, g, b] = rm.heightToColorAt(h, uChunk, vChunk);
            const o = (y * rm.gridW + x) * 4;
            img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
          }
        }
        octx.putImageData(img, 0, 0);
        _cachedMarsMapCanvas = off;
      }
    }
    if (_cachedMarsMapCanvas) {
      ctx.drawImage(_cachedMarsMapCanvas, 0, 0, cw, ch);
    } else {
      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(0, 0, cw, ch);
    }

    // Real Martian geologic feature labels on expanded map (zero Earth places!)
    if (!isCorner && Array.isArray(DS.MARS_MAP_LABELS)) {
      ctx.font = `700 ${Math.round(11 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255, 237, 213, 0.88)";
      for (const [lbl, lon, lat] of DS.MARS_MAP_LABELS) {
        ctx.fillText(lbl, ((lon + 180) / 360) * cw, ((90 - lat) / 180) * ch);
      }
    }

    // Player live marker on Mars
    const px = ((((wx || 0) / 8192 + 0.5) % 1) + 1) % 1 * cw;
    const py = Math.max(0.06, Math.min(0.94, (wz || 0) / 4096 + 0.5)) * ch;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-(yaw || 0));
    ctx.beginPath();
    ctx.moveTo(0, -7 * dpr);
    ctx.lineTo(5 * dpr, 6 * dpr);
    ctx.lineTo(-5 * dpr, 6 * dpr);
    ctx.closePath();
    ctx.fillStyle = "#38bdf8";
    ctx.fill();
    ctx.restore();

    if (!isCorner) {
      ctx.font = `800 ${Math.round(16 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#fed7aa";
      ctx.fillText("🔴 REAL MARS (NASA MOLA + Diamond-Square) — Uncharted Red Planet", cw * 0.5, ch - 34 * dpr);
    }
  };

  DS.AlienLiftoffManager = AlienLiftoffManager;
})(window);
