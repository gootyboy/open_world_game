/**
 * alien_liftoff.js
 * Interplanetary Liftoff Cinematic, Solar System Map & Mars Terrain Landing:
 * - First "C" press (in 🛸 Alien Spaceship with 🟣 Antimatter Core, before Mars is unlocked):
 *   1. Uncancellable 5..4..3..2..1 countdown — spaceship starts spinning slowly at 5 and accelerates to super-fast at 1
 *   2. Blasts straight through the cloud-level 3D Butterfly Nebula into Outer Space
 *   3. Reveals the WHOLE 3D rotating Planet Earth globe shrinking beneath you as you fly toward Mars
 *   4. Opens the Solar System Map (Earth UNLOCKED, Mars LOCKED -> animated unlock -> lands on Mars!)
 * - Mars Surface: pure red Martian terrain (DS.MARS_BIOME), zero wars/bosses/cities for now
 * - Every "C" press after Mars is unlocked: opens the Solar System Map to click Earth or Mars!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const PLANETS_KEY = "open_world_game_planets_v1";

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
      this.earthMesh = null;
      this.atmoMesh = null;
      this.marsMesh = null;
      this.rings = [];
      this._ringGeo = new THREE.TorusGeometry(3.2, 0.22, 8, 28);
      this._ringGeo.rotateX(Math.PI / 2);
      this._countdownEl = null;
      this._flashEl = null;
      this._mapModalEl = null;
      DS.activePlanet = DS.activePlanet || "earth";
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
      if (this._countdownEl || !global.document) return this._countdownEl;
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

    _buildSpaceBodies(view3d) {
      if (this.earthMesh) return;
      const THREE = global.THREE;
      let earthMat;
      const rw = DS.REAL_WORLD_BIOME;
      if (DS.buildHighDetailEarthCanvas && rw && THREE.CanvasTexture && global.document) {
        rw._ensureBaked();
        const canvas = DS.buildHighDetailEarthCanvas(rw);
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        const isWasteland = Boolean(view3d && view3d.nukes && view3d.nukes.nukedZones && view3d.nukes.nukedZones.some((z) => z && z.radiusDeg >= 300));
        earthMat = new THREE.MeshBasicMaterial({ map: tex, color: isWasteland ? 0xa3b899 : 0xffffff, fog: false });
      } else {
        earthMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, fog: false });
      }

      this.earthMesh = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), earthMat);
      this.earthMesh.visible = false;
      this.group.add(this.earthMesh);

      this.atmoMesh = new THREE.Mesh(
        new THREE.SphereGeometry(188, 36, 24),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: THREE.BackSide, fog: false })
      );
      this.atmoMesh.visible = false;
      this.group.add(this.atmoMesh);

      this.marsMesh = new THREE.Mesh(
        new THREE.SphereGeometry(28, 24, 16),
        new THREE.MeshBasicMaterial({ color: 0xd9532f, fog: false })
      );
      this.marsMesh.visible = false;
      this.group.add(this.marsMesh);
    }

    startLiftoff(view3d) {
      if (this.active || !view3d) return false;
      // After Mars is already unlocked, pressing C immediately opens the Solar System Map!
      if (this.isMarsUnlocked()) {
        this.openSolarSystemMap(view3d, false);
        return true;
      }
      if (!view3d._activeAircraft) return false;
      const ac = view3d._activeAircraft;
      this.active = true;
      this.phase = "countdown";
      this.elapsed = 0;
      this.countdown = 5.0;
      this.ship = ac;
      this.savedPos = { x: ac.root.position.x, y: ac.root.position.y, z: ac.root.position.z, yaw: ac.yaw || 0 };
      ac.onGround = false;
      ac.speed = 0;
      ac.speedFrozen = false;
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
        // Headless Node test sandbox
        if (isFirstUnlock) {
          this._markMarsUnlocked();
          this.travelToPlanet("mars", view3d);
        }
        return;
      }
      if (this._mapModalEl) this._mapModalEl.remove();
      const modal = global.document.createElement("div");
      modal.id = "solar-system-modal";
      modal.style.cssText =
        "position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;" +
        "background:radial-gradient(circle at center,#11102a 0%,#03020a 100%);color:#f8fafc;font-family:system-ui,sans-serif;";

      const marsUnlocked = this.isMarsUnlocked() && !isFirstUnlock;
      modal.innerHTML =
        `<div style="max-width:680px;width:92%;padding:28px;border-radius:18px;background:rgba(15,23,42,0.92);border:1px solid rgba(192,38,211,0.55);text-align:center;box-shadow:0 0 60px rgba(192,38,211,0.35);">` +
        `<div style="font-size:13px;letter-spacing:2px;color:#67e8f9;font-weight:700;">SOLAR SYSTEM NAVIGATION</div>` +
        `<h2 style="margin:8px 0 22px;font-size:28px;">🌌 Choose Your Planet</h2>` +
        `<div style="display:flex;gap:22px;justify-content:center;flex-wrap:wrap;margin-bottom:22px;">` +
        `<button id="btn-planet-earth" type="button" style="flex:1;min-width:210px;padding:22px;border-radius:14px;cursor:pointer;background:rgba(30,58,138,0.45);border:2px solid #38bdf8;color:#f8fafc;">` +
        `<div style="font-size:52px;">🌍</div><div style="font-size:20px;font-weight:800;margin-top:8px;">EARTH</div>` +
        `<div style="font-size:13px;color:#4ade80;margin-top:4px;">✓ UNLOCKED${DS.activePlanet === "earth" ? " · CURRENT" : ""}</div></button>` +
        `<button id="btn-planet-mars" type="button" style="flex:1;min-width:210px;padding:22px;border-radius:14px;cursor:${marsUnlocked ? "pointer" : "default"};background:rgba(124,45,18,0.45);border:2px solid ${marsUnlocked ? "#f97316" : "#64748b"};color:#f8fafc;transition:all 0.5s ease;">` +
        `<div style="font-size:52px;">🔴</div><div style="font-size:20px;font-weight:800;margin-top:8px;">MARS</div>` +
        `<div id="mars-lock-status" style="font-size:13px;color:${marsUnlocked ? "#4ade80" : "#f87171"};margin-top:4px;">${marsUnlocked ? `✓ UNLOCKED${DS.activePlanet === "mars" ? " · CURRENT" : ""}` : "🔒 LOCKED"}</div></button>` +
        `</div>` +
        `${isFirstUnlock ? `<div id="solar-unlock-msg" style="color:#f0abfc;font-weight:700;font-size:15px;">⚡ Decrypting Mars Orbital Coordinates...</div>` : `<button id="btn-solar-close" type="button" class="btn btn-secondary btn-small">✕ Close</button>`}` +
        `</div>`;

      global.document.body.appendChild(modal);
      this._mapModalEl = modal;

      const closeMap = () => {
        if (this._mapModalEl) { this._mapModalEl.remove(); this._mapModalEl = null; }
        if (view3d && view3d.setPauseReason) view3d.setPauseReason("solar_map", false);
      };

      if (isFirstUnlock) {
        // Animated Mars Unlock sequence -> automatically lands on Mars!
        setTimeout(() => {
          const st = global.document.getElementById("mars-lock-status");
          const btnM = global.document.getElementById("btn-planet-mars");
          const msg = global.document.getElementById("solar-unlock-msg");
          this._markMarsUnlocked();
          if (st) { st.textContent = "✨ UNLOCKED! ✨"; st.style.color = "#4ade80"; }
          if (btnM) { btnM.style.borderColor = "#4ade80"; btnM.style.boxShadow = "0 0 36px rgba(74,222,128,0.85)"; btnM.style.transform = "scale(1.06)"; }
          if (msg) msg.textContent = "🚀 MARS UNLOCKED! Descending to Martian surface...";
        }, 1100);
        setTimeout(() => {
          closeMap();
          this.travelToPlanet("mars", view3d);
        }, 2700);
      } else {
        const bEarth = global.document.getElementById("btn-planet-earth");
        const bMars = global.document.getElementById("btn-planet-mars");
        const bClose = global.document.getElementById("btn-solar-close");
        if (bEarth) bEarth.addEventListener("click", () => { closeMap(); this.travelToPlanet("earth", view3d); });
        if (bMars) bMars.addEventListener("click", () => { closeMap(); this.travelToPlanet("mars", view3d); });
        if (bClose) bClose.addEventListener("click", closeMap);
      }
    }

    travelToPlanet(planet, view3d) {
      this.active = false;
      this.phase = "idle";
      this._setCountdownText(null);
      this._setFlash(0);
      if (this.earthMesh) this.earthMesh.visible = false;
      if (this.atmoMesh) this.atmoMesh.visible = false;
      if (this.marsMesh) this.marsMesh.visible = false;
      for (const r of this.rings) this.group.remove(r.mesh);
      this.rings.length = 0;

      DS.activePlanet = planet;
      if (!view3d) return;
      if (view3d.terrainGroup) view3d.terrainGroup.visible = true;

      const onMars = planet === "mars";
      // Toggle Earth-only systems cleanly off on Mars (pure red Martian terrain for now!)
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

      const biome = onMars ? (DS.MARS_BIOME || DS.DESERT_BIOME) : DS.REAL_WORLD_BIOME;
      if (biome && DS.Terrain3D && view3d.render) {
        const t3d = new DS.Terrain3D(biome, 65, 1.0);
        t3d.generate(0.55);
        view3d.render(t3d, null, { smooth: true, infinite: true });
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
            ? "🔴 LANDED ON MARS! Pure Martian terrain unlocked — press C anytime for the Solar System Map!"
            : "🌍 RETURNED TO EARTH! Press C anytime in your Alien Spaceship for the Solar System Map!",
        });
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

      // Animate pulsing antimatter exhaust rings
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        const prog = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(1 + prog * 4.5);
        r.mesh.material.opacity = Math.max(0, (1 - prog) * 0.85);
        if (r.life <= 0) { this.group.remove(r.mesh); this.rings.splice(i, 1); }
      }

      if (this.phase === "countdown") {
        // 5... 4... 3... 2... 1... — slow spin at 5, accelerating to ferocious hyperdrive spin at 1 + camera shake!
        this.countdown -= dt;
        const progress = Math.max(0, Math.min(1, (5.0 - this.countdown) / 5.0));
        const spinRate = 1.0 + progress * progress * 28.0;
        ac.yaw += spinRate * dt;
        if (Math.random() < dt * (4 + progress * 16)) this._spawnExhaustRing(p.x, p.y - 1.5, p.z);
        const sec = Math.max(1, Math.ceil(this.countdown));
        const subs = {
          5: "🟣 IGNITING ANTIMATTER CORE...",
          4: "⚡ RELEASING PLANETARY GRAVITY LOCK...",
          3: "🌀 HYPERDRIVE SPIN-UP ACCELERATING...",
          2: "🔥 ESCAPE VELOCITY CHARGED...",
          1: "🚀 BRACE FOR INTERPLANETARY LIFTOFF!",
        };
        this._setCountdownText(String(sec), subs[sec] || "🚀 LIFTOFF!");
        if (progress > 0.72) this._setFlash((progress - 0.72) * 1.4);
        if (this.countdown <= 0) {
          this.phase = "launch";
          this.elapsed = 0;
          this._setFlash(1.0); // Blinding white-violet-cyan ignition flash!
          this._setCountdownText("LIFTOFF!", "🌌 BREAKING EARTH'S ATMOSPHERE...");
        }
      } else if (this.phase === "launch" || this.phase === "nebula") {
        // Lingering 2.8-second blinding Antimatter Flash that slowly blooms away into the 3D Butterfly Nebula!
        if (this.elapsed < 2.8) {
          const fade = Math.max(0, 1 - Math.max(0, this.elapsed - 0.8) / 2.0);
          this._setFlash(fade);
        } else {
          this._setFlash(0);
          if (this.elapsed > 3.2) this._setCountdownText(null);
        }
        if (Math.random() < dt * 14) this._spawnExhaustRing(p.x, p.y - 2.2, p.z);
        if (this.elapsed < 3.6) {
          p.y += (14 + this.elapsed * 14) * dt;
          ac.pitch = -0.38 * Math.min(1, this.elapsed / 1.5);
          ac.yaw += 16.0 * dt;
        } else if (this.elapsed < 9.5) {
          // 6 full dramatic seconds soaring straight THROUGH the glowing 3D Butterfly Nebula!
          this.phase = "nebula";
          p.y += 46 * dt;
          ac.pitch = -0.45;
          ac.yaw += 7.5 * dt;
          if (this.elapsed > 8.6) this._setFlash((this.elapsed - 8.6) * 0.95);
        } else {
          this.phase = "space_orbit";
          this._setFlash(0.85);
          if (view3d.terrainGroup) view3d.terrainGroup.visible = false;
          if (this.earthMesh) this.earthMesh.visible = true;
          if (this.atmoMesh) this.atmoMesh.visible = true;
          if (this.marsMesh) this.marsMesh.visible = true;
          this._setCountdownText("DEEP SPACE", "🌍 EARTH LEFT BEHIND · 🔴 APPROACHING MARS ORBIT...");
        }
      } else if (this.phase === "space_orbit") {
        const tSpace = this.elapsed - 9.5;
        this._setFlash(Math.max(0, 0.85 - tSpace * 0.7));
        if (tSpace > 3.5) this._setCountdownText(null);
        p.y += Math.max(5, 34 * Math.exp(-tSpace * 0.22)) * dt;
        ac.pitch = -0.15;
        ac.yaw += dt * 1.1;

        const earthDrop = 230 + Math.min(420, tSpace * 44);
        if (this.earthMesh) {
          this.earthMesh.position.set(p.x, p.y - earthDrop, p.z + 115);
          this.earthMesh.rotation.y += dt * 0.08;
        }
        if (this.atmoMesh && this.earthMesh) this.atmoMesh.position.copy(this.earthMesh.position);
        if (this.marsMesh) {
          this.marsMesh.position.set(p.x + 140, p.y + 90, p.z - Math.max(110, 520 - tSpace * 46));
          this.marsMesh.rotation.y += dt * 0.14;
        }
        // Full 8.5s in awe-inspiring Deep Space admiring the whole 3D Earth before opening Solar System Map!
        if (tSpace >= 8.5) {
          this.phase = "map_unlock";
          this._setFlash(0);
          this._setCountdownText(null);
          this.openSolarSystemMap(view3d, true);
        }
      }

      ac.root.rotation.y = ac.yaw;
      if (ac.body) ac.body.rotation.x = ac.pitch;

      if (view3d.camera) {
        const shake = this.phase === "countdown" ? Math.max(0, (5 - this.countdown) / 5) * 0.85 : this.phase === "launch" ? 0.65 : 0;
        const sx = shake ? (Math.random() - 0.5) * shake : 0;
        const sy = shake ? (Math.random() - 0.5) * shake : 0;
        if (this.phase === "space_orbit" && this.earthMesh) {
          view3d.camera.position.set(p.x + 22, p.y + 16, p.z - 34);
          view3d.camera.lookAt(p.x, p.y - 42, p.z + 38);
        } else {
          const camAng = this.elapsed * 0.35;
          view3d.camera.position.set(p.x - Math.sin(camAng) * 20 + sx, p.y + 8 + sy, p.z - Math.cos(camAng) * 20);
          view3d.camera.lookAt(p.x, p.y + 3, p.z);
        }
      }
    }

    getHudRows() {
      if (!this.active) return [];
      const txt = this.phase === "countdown" ? `🚀 LIFTOFF IN ${Math.max(1, Math.ceil(this.countdown))}...` : "🌌 TRAVELING TO MARS...";
      return [`<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(192,38,211,0.8),rgba(34,211,238,0.75));"><span>${txt}</span><span class="timer-clock">🚀</span></div>`];
    }
  }

  DS.AlienLiftoffManager = AlienLiftoffManager;
})(window);
