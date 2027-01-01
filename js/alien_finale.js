/**
 * alien_finale.js
 * Milestones 3 & 4 — Post-Supernova Scavenger Hunt, 🟣 Antimatter Core & 🛸 Player Alien Spaceship:
 * - Seeds 5 ⭐ Alien Spaceship Parts (3 land + 2 underwater, clearly marked on map) & 1 🟣 Antimatter Core (land)
 * - Persists collection progress in localStorage (open_world_game_alien_finale_v1)
 * - Collecting 5/5 ⭐ Parts unlocks 🛸 Player Alien Spaceship (VTOL + 3,000 MPH + Twin Antimatter Plasma)
 * - Collecting 🟣 Core grants 1× 🟣 Antimatter Core (2.5× dmg, +35% HP, +20% speed, free 🔧 Remove Core)
 * - Equipping 🟣 Antimatter Core on 🛸 Alien Spaceship displays 'Ready for Takeoff ("C")' (clean no-op on C for Mars later!)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const FINALE_KEY = "open_world_game_alien_finale_v1";

  function createAlienSpaceship(scene, id, hubKey) {
    const THREE = global.THREE;
    const v = new DS.FighterJet3D(scene, id, hubKey, true);
    v.kind = "alien_spaceship";
    v.configKind = "alien_spaceship";
    v.isAlienSpaceship = true;
    v.canHoverVtol = true;
    v.label = "Alien Spaceship (3,000 MPH · VTOL)";
    v.isMilitary = true;
    v.hasWeapons = true;
    v.radiationProof = true;
    v.radiationImmune = true;
    v.weaponDamage = 10;
    v.weaponDamageMult = 10;
    v.weaponColor = 0xe879f9;
    v.maxMph = 3000;
    v.maxSpeed = 810;
    v.maxArmorHp = 160;
    v.armorHp = 160;

    if (v.exteriorGroup && v.exteriorGroup.clear) v.exteriorGroup.clear();
    const g = v.exteriorGroup || v.root;
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e1b2e, metalness: 0.90, roughness: 0.18 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.88, roughness: 0.22 });
    const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x22d3ee, fog: false });
    const magGlow = new THREE.MeshBasicMaterial({ color: 0xe879f9, fog: false });
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });

    // Sculpted sleek alien saucer-starfighter body
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.6, 0.72, 20), hullMat);
    saucer.position.y = 0.82;
    g.add(saucer);
    const belly = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 1.1, 0.52, 20), trimMat);
    belly.position.y = 0.24;
    g.add(belly);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.45, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), glassMat);
    dome.position.set(0, 1.05, 0.25);
    g.add(dome);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.65, 0.14, 8, 28), cyanGlow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.55;
    g.add(ring);
    const thruster = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.16, 8, 20), magGlow);
    thruster.rotation.x = Math.PI / 2;
    thruster.position.y = 0.02;
    g.add(thruster);
    // Twin forward Antimatter Plasma Cannons
    for (const sx of [-2.1, 2.1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.8, 10), trimMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sx, 0.56, 2.0);
      g.add(pod);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), magGlow);
      tip.position.set(sx, 0.56, 3.45);
      g.add(tip);
    }
    return v;
  }

  class AlienFinaleManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.data = this._load();
      this.partMeshes = new Map();
      this.coreMesh = null;
      this.novaCharge = 25.0; // 0..25s charge for Antimatter Nova Pulse [C] (when no Antimatter Core equipped)
      this.novaShieldTimer = 0;
      this.novaMesh = null;
      this.novaAnimTimer = 0;
      this._time = 0;
      this._beamGeo = new THREE.CylinderGeometry(0.85, 1.35, 180, 10, 1, true);
    }

    _load() {
      try {
        const raw = global.localStorage && global.localStorage.getItem(FINALE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return { seeded: false, parts: [], core: null, spaceshipUnlocked: false };
    }

    _save() {
      try {
        if (global.localStorage) global.localStorage.setItem(FINALE_KEY, JSON.stringify(this.data));
      } catch (_) {}
    }

    reset() {
      for (const m of this.partMeshes.values()) this.group.remove(m);
      this.partMeshes.clear();
      if (this.coreMesh) { this.group.remove(this.coreMesh); this.coreMesh = null; }
      this.data = { seeded: false, parts: [], core: null, spaceshipUnlocked: false };
      try { if (global.localStorage) global.localStorage.removeItem(FINALE_KEY); } catch (_) {}
    }

    _pickEarthCoord(wantUnderwater) {
      const rw = DS.REAL_WORLD_BIOME;
      if (rw && rw._ensureBaked) rw._ensureBaked();
      for (let att = 0; att < 120; att++) {
        const lon = Number((-165 + Math.random() * 330).toFixed(1));
        const lat = Number((-50 + Math.random() * 115).toFixed(1));
        if (!rw || !rw._sampleGrid || !rw.earthHeight) return { lon, lat };
        const u = (((lon + 180) / 360) % 1 + 1) % 1;
        const v = Math.max(0.02, Math.min(0.98, (90 - lat) / 180));
        const h = rw._sampleGrid(rw.earthHeight, u, v);
        if (wantUnderwater ? h < 0.24 : h >= 0.36) return { lon, lat };
      }
      return wantUnderwater ? { lon: -140, lat: 15 } : { lon: 15, lat: 46 };
    }

    seedWorldParts() {
      if (this.data.seeded && this.data.parts.length === 5 && this.data.core) return this.data;
      const partNames = [
        "Hyperdrive Thruster Ring",
        "Quantum Hull Core",
        "Antimatter Containment Chamber",
        "Submerged Plasma Wing",
        "Abyssal Navigation Array",
      ];
      this.data.parts = [];
      for (let i = 0; i < 5; i++) {
        const underwater = i >= 3; // 3 on land + 2 underwater!
        const c = this._pickEarthCoord(underwater);
        this.data.parts.push({
          id: `alien_part_${i + 1}`,
          name: partNames[i],
          lon: c.lon,
          lat: c.lat,
          underwater,
          collected: false,
        });
      }
      const coreCoord = this._pickEarthCoord(false);
      this.data.core = { lon: coreCoord.lon, lat: coreCoord.lat, collected: false };
      this.data.seeded = true;
      this.data.spaceshipUnlocked = false;
      this._save();
      return this.data;
    }

    getCollectedPartsCount() {
      return (this.data.parts || []).filter((p) => p && p.collected).length;
    }

    collectPartById(partId, view3d) {
      const part = (this.data.parts || []).find((p) => p && p.id === partId && !p.collected);
      if (!part) return false;
      part.collected = true;
      const mesh = this.partMeshes.get(part.id);
      if (mesh) { this.group.remove(mesh); this.partMeshes.delete(part.id); }
      const cnt = this.getCollectedPartsCount();
      if (cnt >= 5 && !this.data.spaceshipUnlocked) {
        this.data.spaceshipUnlocked = true;
        if (DS.inventory) DS.inventory.add("alien_spaceship", "Alien Spaceship (3,000 MPH · VTOL)");
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "end",
            text: "🛸 ALL 5 ALIEN PARTS COLLECTED! Unlocked 🛸 ALIEN SPACESHIP in your Inventory!",
          });
        }
      } else if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: `⭐ Collected Alien Part (${cnt}/5): ${part.name}!`,
        });
      }
      this._save();
      return true;
    }

    collectAntimatterCore(view3d) {
      if (!this.data.core || this.data.core.collected) return false;
      this.data.core.collected = true;
      if (this.coreMesh) { this.group.remove(this.coreMesh); this.coreMesh = null; }
      if (DS.inventory) {
        DS.inventory.add("antimatter_core", "🟣 Antimatter Core (2.5× Dmg · 2× HP · 2× Speed · +50 Regen Shield)");
      }
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: "🟣 COLLECTED THE ANTIMATTER CORE! Equip it on your 🛸 Alien Spaceship to prepare for Takeoff!",
        });
      }
      this._save();
      return true;
    }

    isSpaceshipReadyForTakeoff(view3d) {
      const ac = view3d && view3d._activeAircraft;
      if (!ac) return false;
      const k = ac.configKind || ac.kind || ac.type;
      if (k !== "alien_spaceship") return false;
      return Boolean(DS.getVehicleEnhancement && DS.getVehicleEnhancement("alien_spaceship") === "antimatter");
    }

    handleSpaceshipCKey(view3d) {
      const ac = view3d && view3d._activeAircraft;
      if (!ac || (ac.configKind || ac.kind || ac.type) !== "alien_spaceship") return false;
      // When Antimatter Core is equipped on Alien Spaceship -> launch the epic Space Liftoff cinematic!
      if (this.isSpaceshipReadyForTakeoff(view3d)) {
        if (DS.alienLiftoff && DS.alienLiftoff.startLiftoff) {
          DS.alienLiftoff.startLiftoff(view3d);
        }
        return true;
      }
      // Without Antimatter Core equipped -> fire 🌌 Antimatter Nova Pulse (360° shockwave + 4s shield)
      if (this.novaCharge < 25.0) return true;
      this.novaCharge = 0;
      this.novaShieldTimer = 4.0;
      this.novaAnimTimer = 1.2;
      const THREE = global.THREE;
      const p = ac.root.position;
      if (!this.novaMesh) {
        this.novaMesh = new THREE.Mesh(
          new THREE.SphereGeometry(1, 18, 12),
          new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.45, wireframe: true, fog: false })
        );
        this.group.add(this.novaMesh);
      }
      this.novaMesh.position.copy(p);
      this.novaMesh.scale.setScalar(2);
      this.novaMesh.visible = true;
      if (DS.bossManager && DS.bossManager.hitBossAt) {
        DS.bossManager.hitBossAt(p.x, p.y, p.z, 65, 60, view3d);
      }
      if (view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "end", text: "🌌 ANTIMATTER NOVA PULSE UNLEASHED! (+4s Energy Shield)" });
      }
      return true;
    }

    _buildPickupMesh(isCore, underwater) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const col = isCore ? 0xc026d3 : underwater ? 0x22d3ee : 0xfacc15;
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(isCore ? 2.4 : 1.9, 1),
        new THREE.MeshBasicMaterial({ color: col, fog: false })
      );
      orb.position.y = 2.2;
      g.add(orb);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(isCore ? 3.8 : 3.0, 0.18, 8, 24),
        new THREE.MeshBasicMaterial({ color: isCore ? 0xf0abfc : 0xffffff, fog: false })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 2.2;
      g.add(ring);
      const beam = new THREE.Mesh(
        this._beamGeo,
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      beam.position.y = 90;
      g.add(beam);
      return g;
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (this.novaShieldTimer > 0) this.novaShieldTimer = Math.max(0, this.novaShieldTimer - dt);
      if (this.novaAnimTimer > 0) {
        this.novaAnimTimer -= dt;
        if (this.novaMesh) {
          const s = 2 + (1.2 - this.novaAnimTimer) * 55;
          this.novaMesh.scale.setScalar(s);
          this.novaMesh.material.opacity = Math.max(0, (this.novaAnimTimer / 1.2) * 0.5);
          if (this.novaAnimTimer <= 0) this.novaMesh.visible = false;
        }
      }
      const ac = view3d && view3d._activeAircraft;
      if (ac && (ac.configKind || ac.kind || ac.type) === "alien_spaceship") {
        this.novaCharge = Math.min(25.0, this.novaCharge + dt);
      }
      // Regenerate +50 Antimatter Energy Shield (+8/s) on any Antimatter-enhanced vehicle!
      if (ac && ac.maxEnergyShield > 0) {
        ac._shieldHitDelay = Math.max(0, (ac._shieldHitDelay || 0) - dt);
        if (ac._shieldHitDelay <= 0 && (ac.energyShield || 0) < ac.maxEnergyShield) {
          ac.energyShield = Math.min(ac.maxEnergyShield, (ac.energyShield || 0) + 8.0 * dt);
        }
      }

      if (!this.data.seeded || !focus || !view3d) return;
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw || !rw.lonLatToWorldXZ) return;
      const span = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * span;

      // Stream & check pickup of the 5 ⭐ Alien Parts
      for (const part of this.data.parts) {
        if (!part || part.collected) continue;
        const base = rw.lonLatToWorldXZ(part.lon, part.lat, span);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        const wx = base.wx + wrapIdx * worldW;
        const wz = base.wz;
        const dist = Math.hypot(wx - focus.x, wz - focus.z);

        if (dist < span * 2.2) {
          let m = this.partMeshes.get(part.id);
          if (!m) {
            m = this._buildPickupMesh(false, part.underwater);
            this.group.add(m);
            this.partMeshes.set(part.id, m);
          }
          const surfY = (view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(wx, wz)) || 1.5;
          const py = part.underwater ? surfY - 3.5 : surfY + 0.3;
          m.position.set(wx, py, wz);
          m.rotation.y += dt * 1.8;
          if (dist < 14.0) {
            this.collectPartById(part.id, view3d);
          }
        } else if (this.partMeshes.has(part.id) && dist > span * 2.8) {
          this.group.remove(this.partMeshes.get(part.id));
          this.partMeshes.delete(part.id);
        }
      }

      // Stream & check pickup of the 🟣 Antimatter Core
      const core = this.data.core;
      if (core && !core.collected) {
        const base = rw.lonLatToWorldXZ(core.lon, core.lat, span);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        const wx = base.wx + wrapIdx * worldW;
        const wz = base.wz;
        const dist = Math.hypot(wx - focus.x, wz - focus.z);
        if (dist < span * 2.2) {
          if (!this.coreMesh) {
            this.coreMesh = this._buildPickupMesh(true, false);
            this.group.add(this.coreMesh);
          }
          const surfY = (view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(wx, wz)) || 2.0;
          this.coreMesh.position.set(wx, surfY + 0.4, wz);
          this.coreMesh.rotation.y += dt * 2.4;
          if (dist < 14.0) {
            this.collectAntimatterCore(view3d);
          }
        } else if (this.coreMesh && dist > span * 2.8) {
          this.group.remove(this.coreMesh);
          this.coreMesh = null;
        }
      }
    }

    drawOnMap(canvas, viewState) {
      if (!canvas || !this.data.seeded) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cw = canvas.width, ch = canvas.height;
      const zoom = (viewState && viewState.zoom) || 1.0;
      const centerU = viewState && viewState.centerU !== undefined ? viewState.centerU : 0.5;
      const centerV = viewState && viewState.centerV !== undefined ? viewState.centerV : 0.5;
      const baseScale = Math.min(cw / 2.0, ch) * 0.94;
      const mapW = baseScale * 2.0 * zoom, mapH = baseScale * zoom;
      const project = (lon, lat) => {
        let du = (lon + 180) / 360 - centerU;
        if (du > 0.5) du -= 1.0;
        if (du < -0.5) du += 1.0;
        return { x: cw * 0.5 + du * mapW, y: ch * 0.5 + ((90 - lat) / 180 - centerV) * mapH };
      };

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const p of this.data.parts) {
        if (!p || p.collected) continue;
        const pt = project(p.lon, p.lat);
        ctx.font = `800 ${Math.round(16 * dpr)}px system-ui, sans-serif`;
        ctx.fillStyle = p.underwater ? "#22d3ee" : "#fde047";
        ctx.fillText(p.underwater ? "🌊⭐" : "⭐", pt.x, pt.y);
        ctx.font = `700 ${Math.round(10 * dpr)}px system-ui, sans-serif`;
        ctx.fillStyle = p.underwater ? "#a5f3fc" : "#fef08a";
        ctx.fillText(p.underwater ? "Underwater Alien Part" : "Alien Part", pt.x, pt.y + 15 * dpr);
      }
      if (this.data.core && !this.data.core.collected) {
        const pt = project(this.data.core.lon, this.data.core.lat);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 12 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(192, 38, 211, 0.42)";
        ctx.fill();
        ctx.lineWidth = 2.6 * dpr;
        ctx.strokeStyle = "#e879f9";
        ctx.stroke();
        ctx.font = `800 ${Math.round(10 * dpr)}px system-ui, sans-serif`;
        ctx.fillStyle = "#f5d0fe";
        ctx.fillText("🟣 Antimatter Core", pt.x, pt.y + 18 * dpr);
      }
      ctx.restore();
    }

    drawOnCornerMinimap(canvas) {
      if (!canvas || !this.data.seeded) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      for (const p of this.data.parts) {
        if (!p || p.collected) continue;
        const x = ((p.lon + 180) / 360) * canvas.width;
        const y = ((90 - p.lat) / 180) * canvas.height;
        ctx.beginPath();
        ctx.arc(x, y, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = p.underwater ? "#22d3ee" : "#facc15";
        ctx.fill();
      }
      if (this.data.core && !this.data.core.collected) {
        const x = ((this.data.core.lon + 180) / 360) * canvas.width;
        const y = ((90 - this.data.core.lat) / 180) * canvas.height;
        ctx.beginPath();
        ctx.arc(x, y, 5.0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(192, 38, 211, 0.65)";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#f0abfc";
        ctx.stroke();
      }
      ctx.restore();
    }

    getHudRows(view3d) {
      const rows = [];
      if (this.data.seeded && !this.data.spaceshipUnlocked) {
        rows.push(`<div class="timer-pill timer-drop"><span>⭐ Alien Ship Parts</span><span class="timer-clock">${this.getCollectedPartsCount()}/5</span></div>`);
      }
      if (this.data.seeded && this.data.core && !this.data.core.collected) {
        rows.push(`<div class="timer-pill timer-surge" style="background:rgba(147,51,234,0.75);"><span>🟣 Antimatter Core</span><span class="timer-clock">Find on Map</span></div>`);
      }
      const ac = view3d && view3d._activeAircraft;
      if (ac && ac.maxEnergyShield > 0) {
        const sPct = Math.min(100, Math.round(((ac.energyShield || 0) / ac.maxEnergyShield) * 100));
        rows.push(`<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(192,38,211,0.55) ${sPct}%,rgba(15,23,42,0.85) ${sPct}%);"><span>🛡️ Antimatter Shield</span><span class="timer-clock">${Math.ceil(ac.energyShield || 0)}/${ac.maxEnergyShield}</span></div>`);
      }
      if (ac && (ac.configKind || ac.kind || ac.type) === "alien_spaceship") {
        if (this.isSpaceshipReadyForTakeoff(view3d)) {
          rows.push(`<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(192,38,211,0.75),rgba(34,211,238,0.65));"><span>🚀 Ready for Takeoff ("C")</span><span class="timer-clock">READY</span></div>`);
        } else {
          const pct = Math.min(100, Math.round((this.novaCharge / 25) * 100));
          rows.push(`<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(192,38,211,0.5) ${pct}%,rgba(15,23,42,0.85) ${pct}%);"><span>🌌 Antimatter Nova [C]</span><span class="timer-clock">${pct >= 100 ? "READY!" : `${pct}%`}</span></div>`);
        }
      }
      return rows;
    }
  }

  DS.AlienSpaceship3D = createAlienSpaceship;
  DS.AlienFinaleManager = AlienFinaleManager;
})(window);
