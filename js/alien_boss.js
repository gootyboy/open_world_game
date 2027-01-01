/**
 * alien_boss.js
 * Level 3 Earth Boss — 🛸 Alien Mothership (Whole-Earth Sky Boss):
 * - Unlocks after Level 2 Nuclear Abyssal Kraken is defeated; NEVER auto-spawns
 * - Summoned via World Map button ("🛸 Spawn Lv.3 Boss") or Shop item ("📡 Alien Signal Beacon", 35,000 🪙)
 * - Whole-Earth Arena: pauses all Country Wars & World Wars while active
 * - 800 HP + 150 regenerating Energy Shield (recharges after 8s out of combat)
 * - 3 Phases: P1 Patrol (800-450 HP, 500 MPH) · P2 Overdrive (450-150 HP, 750 MPH) · P3 Meltdown (150-0 HP, 950 MPH)
 * - Attacks: Mini-UFO Drone Swarm (3/5/6), Gravity Tractor Beam, EMP Shockwave Ring (P2/P3),
 *   Sweeping Orbital Plasma Beam(s) (P2 single, P3 twin scissor), and 15s/12s Timed Antimatter Detonation
 *   with blinking red blast circle on Minimap & Full Map!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const PROGRESS_KEY = "open_world_game_boss_progress_v1";

  // Extend DS.bossProgress with Level 3 tracking (safe even if kraken_boss.js loaded first)
  function ensureLv3Progress() {
    if (!DS.bossProgress) return;
    if (!DS.bossProgress.isLv3Defeated) {
      DS.bossProgress.isLv3Defeated = function () {
        const hasShip = Boolean(DS.inventory && Array.isArray(DS.inventory.items) && DS.inventory.items.some((it) => it && it.kind === "alien_spaceship"));
        return Boolean((this._load && this._load().lv3Defeated) || hasShip);
      };
    }
    if (!DS.bossProgress.markLv3Defeated) {
      DS.bossProgress.markLv3Defeated = function () {
        const d = this._load ? this._load() : {};
        d.lv3Defeated = true;
        if (this._save) this._save(d);
      };
    }
  }
  ensureLv3Progress();

  // Internal speed conversion: 2,000 MPH jet = 540 u/s in Real World -> 0.27 u/s per MPH
  const MPH_TO_UNITS = 0.27;
  const PHASE_CONFIG = {
    1: { mph: 500, speed: 500 * MPH_TO_UNITS, drones: 3, detCooldown: 75, detTime: 15, detRad: 140, detDeg: 11.0, empCd: 999 },
    2: { mph: 750, speed: 750 * MPH_TO_UNITS, drones: 5, detCooldown: 65, detTime: 15, detRad: 175, detDeg: 13.8, empCd: 22 },
    3: { mph: 950, speed: 950 * MPH_TO_UNITS, drones: 6, detCooldown: 55, detTime: 12, detRad: 210, detDeg: 16.5, empCd: 15 },
  };

  class AlienBossManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.boss = null;
      this.drones = [];
      this.bolts = [];
      this.empRings = [];
      this.detWaves = [];
      this.empTimer = 0; // Player HUD glitch + weapons disabled countdown
      this._time = 0;
      this._stormFlash = 0;
      this._boltGeo = new THREE.SphereGeometry(0.65, 8, 6);
      this._orbGeo = new THREE.SphereGeometry(1.45, 10, 8);
      this._beamGeo = new THREE.CylinderGeometry(1.0, 1.4, 220, 16, 1, true);
      this._beamGeo.translate(0, -110, 0);
      this._empGeo = new THREE.TorusGeometry(1.0, 0.22, 8, 36);
      this._empGeo.rotateX(Math.PI / 2);
      this._domeGeo = new THREE.SphereGeometry(1.0, 20, 14);
      this._empOverlayEl = null;
      ensureLv3Progress();
    }

    isEngaged() {
      return Boolean(this.boss && this.boss.engaged);
    }

    isWarPaused() {
      return Boolean(this.boss || (DS.alienSupernova && DS.alienSupernova.isBlockingWars && DS.alienSupernova.isBlockingWars()));
    }

    isPlayerEmpJammed() {
      return this.empTimer > 0;
    }

    _ensureEmpOverlay() {
      if (this._empOverlayEl || !global.document) return this._empOverlayEl;
      const el = global.document.createElement("div");
      el.id = "alien-emp-overlay";
      el.style.cssText =
        "position:fixed;inset:0;pointer-events:none;z-index:48;display:none;" +
        "background:repeating-linear-gradient(0deg,rgba(56,189,248,0.16) 0px,rgba(168,85,247,0.22) 3px,transparent 6px);" +
        "box-shadow:inset 0 0 80px rgba(56,189,248,0.65);";
      global.document.body.appendChild(el);
      this._empOverlayEl = el;
      return el;
    }

    _setEmpOverlay(active) {
      const el = this._ensureEmpOverlay();
      if (!el) return;
      el.style.display = active ? "block" : "none";
      if (active) el.style.opacity = String(0.55 + 0.35 * Math.sin(this._time * 38));
    }

    _buildMothershipMesh() {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e1b2e, metalness: 0.86, roughness: 0.24 });
      const armorMat = new THREE.MeshStandardMaterial({ color: 0x312e4a, metalness: 0.88, roughness: 0.22 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x090714, metalness: 0.72, roughness: 0.35 });
      const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x22d3ee, fog: false });
      const violetGlow = new THREE.MeshBasicMaterial({ color: 0xc026d3, fog: false });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, fog: false });

      // Main 50u-diameter sculpted saucer disc (upper & lower beveled hulls)
      const upperDisc = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 25.0, 5.2, 24), hullMat);
      upperDisc.position.y = 2.6;
      g.add(upperDisc);
      const lowerDisc = new THREE.Mesh(new THREE.CylinderGeometry(24.5, 9.0, 4.4, 24), darkMat);
      lowerDisc.position.y = -2.2;
      g.add(lowerDisc);

      // Command cupola & glowing viewport ring
      const cupola = new THREE.Mesh(new THREE.SphereGeometry(9.5, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), armorMat);
      cupola.position.y = 4.6;
      g.add(cupola);
      const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(24.8, 0.55, 8, 36), cyanGlow);
      rimGlow.rotation.x = Math.PI / 2;
      g.add(rimGlow);

      // 8 radial outer hull armor plates (slide open in Phase 2/3 to expose the Antimatter Core!)
      const plates = [];
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const p = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 9.0), armorMat);
        p.position.set(Math.sin(ang) * 16.5, 3.8, Math.cos(ang) * 16.5);
        p.rotation.y = ang;
        p.userData = { ang, baseR: 16.5 };
        g.add(p);
        plates.push(p);
      }

      // Counter-rotating energy rings
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(27.5, 0.42, 8, 40), violetGlow);
      ringA.rotation.x = Math.PI / 2;
      g.add(ringA);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(19.0, 0.35, 8, 32), cyanGlow);
      ringB.rotation.x = Math.PI / 2;
      ringB.position.y = -3.8;
      g.add(ringB);

      // Central pulsing Antimatter Core (exposed weak spot in Phase 3!)
      const coreGroup = new THREE.Group();
      coreGroup.position.y = 1.2;
      const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(5.2, 2), coreMat);
      coreGroup.add(coreMesh);
      const coreHalo = new THREE.Mesh(new THREE.TorusGeometry(7.0, 0.32, 8, 24), cyanGlow);
      coreGroup.add(coreHalo);
      g.add(coreGroup);

      // Translucent Energy Shield bubble
      const shieldMesh = new THREE.Mesh(
        new THREE.SphereGeometry(28.5, 20, 14),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, wireframe: true, fog: false })
      );
      g.add(shieldMesh);

      // Underside Gravity Tractor Beam Cone
      const tractorCone = new THREE.Mesh(
        new THREE.ConeGeometry(16, 95, 18, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      tractorCone.position.y = -50;
      tractorCone.visible = false;
      g.add(tractorCone);

      // Twin Orbital Plasma Beams (P2 uses beamA, P3 uses beamA + beamB scissor sweep)
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false, fog: false });
      const beamA = new THREE.Mesh(this._beamGeo, beamMat);
      beamA.position.y = -4.2;
      beamA.visible = false;
      g.add(beamA);
      const beamB = new THREE.Mesh(this._beamGeo, beamMat.clone());
      beamB.position.y = -4.2;
      beamB.visible = false;
      g.add(beamB);

      // Timed Detonation 3D Danger Dome
      const detDome = new THREE.Mesh(
        this._domeGeo,
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.16, wireframe: true, fog: false })
      );
      detDome.visible = false;
      g.add(detDome);

      return { g, plates, ringA, ringB, coreGroup, coreMesh, shieldMesh, tractorCone, beamA, beamB, detDome };
    }

    _buildMiniUfoMesh(phase) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: phase === 3 ? 0x3b0764 : 0x1e293b, metalness: 0.85, roughness: 0.25 });
      const glowMat = new THREE.MeshBasicMaterial({ color: phase === 3 ? 0xf43f5e : 0x22d3ee, fog: false });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.6, 1.1, 14), bodyMat);
      g.add(disc);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), glowMat);
      dome.position.y = 0.55;
      g.add(dome);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.16, 6, 18), glowMat);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      return g;
    }

    clearBoss() {
      if (this.boss && this.boss.mesh) this.group.remove(this.boss.mesh);
      for (const d of this.drones) this.group.remove(d.mesh);
      for (const b of this.bolts) this.group.remove(b.mesh);
      for (const r of this.empRings) this.group.remove(r.mesh);
      for (const w of this.detWaves) this.group.remove(w.mesh);
      this.drones.length = 0;
      this.bolts.length = 0;
      this.empRings.length = 0;
      this.detWaves.length = 0;
      this.empTimer = 0;
      this._setEmpOverlay(false);
      this.boss = null;
      DS.alienInvasionActive = false;
    }

    spawnLevel3Boss(view3d, fromBeacon) {
      ensureLv3Progress();
      if (DS.bossProgress && !DS.bossProgress.isLv2Defeated()) {
        return { ok: false, reason: "🔒 Defeat Level 2 Boss (Nuclear Abyssal Kraken) first to unlock the Alien Mothership!" };
      }
      if (DS.bossProgress && DS.bossProgress.isLv3Defeated()) {
        return { ok: false, reason: "🏆 Level 3 Alien Mothership already defeated! Collect the 5 ⭐ Alien Parts & 🟣 Core!" };
      }
      if (this.boss) return { ok: false, reason: "🛸 Alien Mothership is already invading Earth!" };
      if (fromBeacon && DS.inventory && !DS.inventory.removeOne("alien_beacon")) {
        return { ok: false, reason: "You need an 📡 Alien Signal Beacon!" };
      }

      const focus = (view3d && view3d._activeAircraft && view3d._activeAircraft.root.position) || (view3d && view3d._playerPos) || { x: 0, y: 5, z: 0 };
      const yaw = (view3d && view3d._activeAircraft && view3d._activeAircraft.yaw) || (view3d && view3d._playerYaw) || 0;
      const wx = focus.x + Math.sin(yaw) * 120;
      const wz = focus.z + Math.cos(yaw) * 120;
      const groundY = (view3d && view3d.sampleWorldHeight && view3d.sampleWorldHeight(wx, wz)) || 2.0;
      const wy = Math.max(groundY, 2.0) + 90.0;

      let lon = 0, lat = 0;
      const rw = DS.REAL_WORLD_BIOME;
      const span = (view3d && view3d._tileSpan) || 64;
      if (rw && rw.worldXZToLonLat) {
        const ll = rw.worldXZToLonLat(wx, wz, span);
        lon = ll.lon; lat = ll.lat;
      }

      const built = this._buildMothershipMesh();
      built.g.position.set(wx, wy, wz);
      this.group.add(built.g);

      this.boss = {
        level: 3,
        name: "Alien Mothership",
        hp: 1600,
        maxHp: 1600,
        shield: 300,
        maxShield: 300,
        lastHitTime: -99,
        phase: 1,
        engaged: true,
        spawned3D: true,
        wx, wy, wz, lon, lat,
        yaw: 0,
        orbitAng: Math.random() * Math.PI * 2,
        targetAlt: 90,
        mesh: built.g,
        parts: built,
        droneTimer: 3.0,
        turretTimer: 1.4,
        orbTimer: 4.5,
        empTimer: 14.0,
        beamState: "idle", // idle | charging | firing
        beamTimer: 8.5,
        beamSweep: 0,
        beamHitTick: 0,
        detState: "cooldown", // cooldown | charging
        detTimer: PHASE_CONFIG[1].detCooldown,
        detRadius: PHASE_CONFIG[1].detRad,
        detDeg: PHASE_CONFIG[1].detDeg,
        detOriginX: wx, detOriginZ: wz, detOriginLon: lon, detOriginLat: lat,
      };
      DS.alienInvasionActive = true;
      // Pause & clear active war visuals while the entire Earth faces the Alien Mothership!
      if (view3d && view3d.warZones && view3d.warZones.clearVisuals) view3d.warZones.clearVisuals();
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "hit",
          text: "🛸 LEVEL 3 BOSS: ALIEN MOTHERSHIP HAS ENTERED EARTH'S SKY! All wars paused — engage in the skies!",
        });
      }
      return { ok: true, boss: this.boss };
    }

    retreat(view3d) {
      if (!this.boss || !this.boss.engaged) return false;
      const penalty = DS.coins ? Math.min(10000, DS.coins.balance) : 0;
      if (penalty > 0 && DS.coins) DS.coins.spend(penalty, "Retreated from Lv.3 Alien Mothership");
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "start", text: `🏳️ RETREATED! Lost ${penalty.toLocaleString()} 🪙 — Alien Mothership withdrew to orbit.` });
      }
      this.clearBoss();
      return true;
    }

    _updatePhase(view3d) {
      const b = this.boss;
      if (!b) return;
      const nextPhase = b.hp <= 350 ? 3 : b.hp <= 950 ? 2 : 1;
      if (nextPhase !== b.phase) {
        b.phase = nextPhase;
        const cfg = PHASE_CONFIG[nextPhase];
        b.detRadius = cfg.detRad;
        b.detDeg = cfg.detDeg;
        if (b.detState === "cooldown") b.detTimer = Math.min(b.detTimer, cfg.detCooldown * 0.4);
        this._spawnEpicAntimatterBlast(b.wx, b.wy, b.wz, 95);
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "hit",
            text: nextPhase === 2
              ? "⚡ PHASE 2: OVERDRIVE (750 MPH)! Orbital Plasma Beam, Homing Orbs & EMP Shockwaves ONLINE!"
              : "🌌 PHASE 3: ANTIMATTER MELTDOWN (950 MPH)! Core exposed (1.5× DMG) — Twin Beams & 12s Detonation!",
          });
        }
      }
    }

    _spawnEpicAntimatterBlast(x, y, z, maxRad) {
      const THREE = global.THREE;
      const layers = [
        { col: 0xffffff, op: 0.92, spd: maxRad * 0.95 },
        { col: 0xe879f9, op: 0.72, spd: maxRad * 1.15 },
        { col: 0x22d3ee, op: 0.55, spd: maxRad * 1.35 },
      ];
      for (const l of layers) {
        const m = new THREE.Mesh(
          this._domeGeo,
          new THREE.MeshBasicMaterial({ color: l.col, transparent: true, opacity: l.op, side: THREE.DoubleSide, fog: false })
        );
        m.position.set(x, y, z);
        m.scale.setScalar(8);
        this.group.add(m);
        this.detWaves.push({ mesh: m, scale: 8, maxScale: maxRad, speed: l.spd, life: 2.2, maxLife: 2.2, baseOp: l.op });
      }
      const ring = new THREE.Mesh(
        this._empGeo,
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.95, fog: false })
      );
      ring.position.set(x, y, z);
      ring.scale.setScalar(10);
      this.group.add(ring);
      this.detWaves.push({ mesh: ring, scale: 10, maxScale: maxRad * 1.25, speed: maxRad * 1.4, life: 2.2, maxLife: 2.2, baseOp: 0.95 });
    }

    hitBossAt(sx, sy, sz, hitRad, dmg, view3d) {
      if (!this.boss || !this.boss.spawned3D) return false;
      // 1. Check Mini-UFO Drones first
      for (let i = this.drones.length - 1; i >= 0; i--) {
        const d = this.drones[i];
        if (Math.hypot(d.x - sx, d.y - sy, d.z - sz) < 4.5 + hitRad) {
          d.hp -= (dmg || 1);
          if (d.hp <= 0) {
            this.group.remove(d.mesh);
            this.drones.splice(i, 1);
            if (view3d && view3d.warZones) view3d.warZones._spawnExplosion(d.x, d.y, d.z, 6, true, view3d, null);
            if (DS.coins) DS.coins.add(250, "Alien Mini-UFO Destroyed!");
            const ac = view3d && view3d._activeAircraft;
            if (ac && ac.maxArmorHp) ac.armorHp = Math.min(ac.maxArmorHp, (ac.armorHp || 0) + Math.max(1, Math.round(ac.maxArmorHp * 0.1)));
          }
          return true;
        }
      }

      // 2. Check Mothership hull / Phase 3 exposed core (1.5× crit!)
      const b = this.boss;
      const distXZ = Math.hypot(b.wx - sx, b.wz - sz);
      const distY = Math.abs(b.wy - sy);
      if (distXZ < 27.0 + hitRad && distY < 13.0 + hitRad) {
        b.lastHitTime = this._time;
        let finalDmg = dmg || 1;
        const hitCore = b.phase === 3 && distXZ < 9.5 + hitRad && Math.abs((b.wy + 1.2) - sy) < 7.5 + hitRad;
        if (hitCore) finalDmg = Math.ceil(finalDmg * 1.5);

        if (b.shield > 0) {
          const absorbed = Math.min(b.shield, finalDmg);
          b.shield = Math.max(0, b.shield - absorbed);
          finalDmg -= absorbed;
        }
        if (finalDmg > 0) {
          b.hp = Math.max(0, b.hp - finalDmg);
        }
        this._updatePhase(view3d);

        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          const critTag = hitCore ? " 🎯 CORE CRIT 1.5×!" : "";
          const shTag = b.shield > 0 ? ` · 🛡️${Math.ceil(b.shield)}` : "";
          view3d.warZones.onWarAlert({ type: "start", text: `🛸 MOTHERSHIP HIT! (${Math.ceil(b.hp)}/${b.maxHp} HP${shTag})${critTag}` });
        }

        if (b.hp <= 0) {
          const deathPos = { x: b.wx, y: b.wy, z: b.wz, lon: b.lon, lat: b.lat };
          ensureLv3Progress();
          if (DS.bossProgress) DS.bossProgress.markLv3Defeated();
          this.clearBoss();
          if (DS.alienSupernova && DS.alienSupernova.triggerDefeatSequence) {
            DS.alienSupernova.triggerDefeatSequence(deathPos, view3d);
          }
        }
        return true;
      }
      return false;
    }

    _damagePlayer(amount, msg, view3d) {
      if (!view3d) return;
      const ac = view3d._activeAircraft;
      let rem = amount;
      if (ac && ac.energyShield > 0) {
        ac._shieldHitDelay = 4.0;
        const abs = Math.min(ac.energyShield, rem);
        ac.energyShield = Math.max(0, ac.energyShield - abs);
        rem -= abs;
      }
      if (rem <= 0) {
        if (view3d.warZones && view3d.warZones.onWarAlert && msg) {
          view3d.warZones.onWarAlert({ type: "start", text: `🛡️ ANTIMATTER SHIELD ABSORBED HIT! (${Math.ceil(ac.energyShield)}/${ac.maxEnergyShield} Shield)` });
        }
        return;
      }
      if (ac && ac.armorHp > rem) {
        ac.armorHp -= rem;
        if (view3d.warZones && view3d.warZones.onWarAlert && msg) {
          view3d.warZones.onWarAlert({ type: "hit", text: `${msg} (${Math.ceil(ac.armorHp)}/${ac.maxArmorHp} HP)` });
        }
      } else if (view3d.warZones && view3d.warZones._triggerPlayerHit) {
        if (ac) ac.armorHp = 0;
        view3d.warZones._triggerPlayerHit(view3d, null);
      }
    }

    _spawnDrones(count, b) {
      for (let i = 0; i < count && this.drones.length < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const x = b.wx + Math.cos(ang) * 24;
        const z = b.wz + Math.sin(ang) * 24;
        const y = b.wy - 4;
        const mesh = this._buildMiniUfoMesh(b.phase);
        mesh.position.set(x, y, z);
        this.group.add(mesh);
        this.drones.push({ mesh, x, y, z, hp: b.phase === 3 ? 6 : 4, fireTimer: 1.6 + Math.random() * 1.5 });
      }
    }

    _spawnEmpRing(b, view3d) {
      const THREE = global.THREE;
      const mesh = new THREE.Mesh(
        this._empGeo,
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, fog: false })
      );
      mesh.position.set(b.wx, b.wy, b.wz);
      this.group.add(mesh);
      this.empRings.push({ mesh, x: b.wx, y: b.wy, z: b.wz, radius: 12, maxRadius: 210, hitPlayer: false });
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "hit", text: "🌀 EMP SHOCKWAVE RING INCOMING! Climb above or dive below it!" });
      }
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (this.empTimer > 0) {
        this.empTimer = Math.max(0, this.empTimer - dt);
        this._setEmpOverlay(this.empTimer > 0);
      }
      if (!this.boss || !focus || !view3d) return;

      const b = this.boss;
      const cfg = PHASE_CONFIG[b.phase] || PHASE_CONFIG[1];
      const p = b.parts;

      // 1. Regenerating Energy Shield (recharges 25/s after 6s without taking a hit)
      if (b.shield < b.maxShield && this._time - b.lastHitTime >= 6.0) {
        b.shield = Math.min(b.maxShield, b.shield + 25.0 * dt);
      }
      // Animate epic Antimatter Detonation shockwave spheres
      for (let i = this.detWaves.length - 1; i >= 0; i--) {
        const w = this.detWaves[i];
        w.life -= dt;
        w.scale = Math.min(w.maxScale, w.scale + w.speed * dt);
        w.mesh.scale.setScalar(w.scale);
        w.mesh.material.opacity = Math.max(0, (w.life / w.maxLife) * w.baseOp);
        if (w.life <= 0) { this.group.remove(w.mesh); this.detWaves.splice(i, 1); }
      }
      if (p.shieldMesh) {
        p.shieldMesh.visible = b.shield > 0.5;
        p.shieldMesh.material.opacity = 0.08 + 0.16 * (b.shield / b.maxShield);
        p.shieldMesh.rotation.y += dt * 0.4;
      }

      // 2. Hull plate expansion & core pulse across phases
      const plateSpread = b.phase === 1 ? 0 : b.phase === 2 ? 3.5 : 7.5;
      for (const pl of p.plates) {
        const r = pl.userData.baseR + plateSpread;
        pl.position.x = Math.sin(pl.userData.ang) * r;
        pl.position.z = Math.cos(pl.userData.ang) * r;
      }
      p.ringA.rotation.z += dt * (b.detState === "charging" ? 6.5 : 0.9 + b.phase * 0.5);
      p.ringB.rotation.z -= dt * (b.detState === "charging" ? 8.0 : 1.2 + b.phase * 0.6);
      p.coreMesh.rotation.y += dt * 2.2;
      p.coreMesh.scale.setScalar(1.0 + 0.12 * Math.sin(this._time * (b.phase * 4)));

      // Phase 3 cosmic storm lighting pulse
      if (b.phase === 3 && view3d.scene && view3d.scene.background && view3d.scene.background.setHex) {
        this._stormFlash -= dt;
        const flash = this._stormFlash <= 0;
        if (flash) this._stormFlash = 2.8 + Math.random() * 3.5;
        view3d.scene.background.setHex(flash ? 0x581c87 : 0x160826);
      }

      // 3. Timed Antimatter Detonation (15s P1/P2, 12s P3 — Boss locks in place & spins!)
      b.detTimer -= dt;
      if (b.detState === "cooldown") {
        p.detDome.visible = false;
        if (b.detTimer <= 0) {
          b.detState = "charging";
          b.detTimer = cfg.detTime;
          b.detRadius = cfg.detRad;
          b.detDeg = cfg.detDeg;
          b.detOriginX = b.wx; b.detOriginZ = b.wz;
          b.detOriginLon = b.lon; b.detOriginLat = b.lat;
          p.detDome.visible = true;
          p.detDome.scale.setScalar(b.detRadius);
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({
              type: "hit",
              text: `☢️ ANTIMATTER DETONATION — GET OUT! ${cfg.detTime}s! Escape the blinking red circle on your minimap!`,
            });
          }
        }
      } else if (b.detState === "charging") {
        b.yaw += dt * 5.2;
        p.detDome.visible = true;
        p.detDome.material.opacity = 0.10 + 0.14 * Math.abs(Math.sin(this._time * 10));
        if (b.detTimer <= 0) {
          b.detState = "cooldown";
          b.detTimer = cfg.detCooldown;
          p.detDome.visible = false;
          this._spawnEpicAntimatterBlast(b.wx, b.wy, b.wz, b.detRadius);
          if (DS.alienSupernova && DS.alienSupernova._setFlash) {
            DS.alienSupernova._setFlash(0.85);
            setTimeout(() => { if (DS.alienSupernova && DS.alienSupernova.state !== "detonating") DS.alienSupernova._setFlash(0); }, 450);
          }
          if (view3d.warZones) view3d.warZones._spawnExplosion(b.wx, b.wy, b.wz, 36, true, view3d, null);
          const distFromBlast = Math.hypot(focus.x - b.wx, focus.z - b.wz);
          if (distFromBlast <= b.detRadius) {
            const ac = view3d._activeAircraft;
            const detDmg = ac && ac.maxArmorHp ? Math.max(60, Math.round(ac.maxArmorHp * 0.85)) : 60;
            this._damagePlayer(detDmg, `☢️ OBLITERATED BY ANTIMATTER DETONATION! -${detDmg} HP`, view3d);
          } else if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "end", text: "✅ ESCAPED THE ANTIMATTER DETONATION!" });
          }
        }
      }

      // 4. Whole-Earth Aerial Flight AI (stationary while charging Timed Detonation!)
      if (b.detState !== "charging") {
        b.orbitAng += dt * (0.45 + b.phase * 0.18);
        const desiredX = focus.x + Math.cos(b.orbitAng) * 85;
        const desiredZ = focus.z + Math.sin(b.orbitAng) * 85;
        const dx = desiredX - b.wx, dz = desiredZ - b.wz;
        const dist = Math.hypot(dx, dz) || 1;
        const step = Math.min(dist, cfg.speed * dt);
        b.wx += (dx / dist) * step;
        b.wz += (dz / dist) * step;
        const groundY = (view3d.sampleWorldHeight && view3d.sampleWorldHeight(b.wx, b.wz)) || 2.0;
        const desiredY = Math.max(groundY, 2.0) + 75 + Math.sin(this._time * 0.7) * 28;
        b.wy += (desiredY - b.wy) * Math.min(1, dt * 1.8);
        b.yaw += dt * 0.7;
      }

      b.mesh.position.set(b.wx, b.wy, b.wz);
      b.mesh.rotation.y = b.yaw;
      const rw = DS.REAL_WORLD_BIOME;
      if (rw && rw.worldXZToLonLat) {
        const ll = rw.worldXZToLonLat(b.wx, b.wz, view3d._tileSpan || 64);
        b.lon = ll.lon; b.lat = ll.lat;
      }

      // 5. Gravity Tractor Beam underneath Mothership
      const hDist = Math.hypot(focus.x - b.wx, focus.z - b.wz);
      const underShip = hDist < 26 && focus.y < b.wy && focus.y > b.wy - 95;
      p.tractorCone.visible = underShip || b.phase >= 2;
      if (underShip) {
        const ac = view3d._activeAircraft;
        if (ac && ac.root) {
          ac.root.position.x += (b.wx - ac.root.position.x) * Math.min(1, dt * 1.6);
          ac.root.position.z += (b.wz - ac.root.position.z) * Math.min(1, dt * 1.6);
          ac.root.position.y += Math.min(18 * dt, (b.wy - 12 - ac.root.position.y) * dt * 1.2);
          ac.speed = Math.max(0, (ac.speed || 0) * (1 - dt * 1.4));
        }
      }

      // 6. Sweeping Orbital Plasma Beam(s) — Phase 2 (1 beam) & Phase 3 (2 scissor beams)
      if (b.phase >= 2 && b.detState !== "charging") {
        b.beamTimer -= dt;
        if (b.beamState === "idle" && b.beamTimer <= 0) {
          b.beamState = "charging";
          b.beamTimer = 2.0;
          p.beamA.visible = true; p.beamA.scale.set(0.45, 1, 0.45);
          p.beamB.visible = b.phase === 3; p.beamB.scale.set(0.45, 1, 0.45);
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "start", text: b.phase === 3 ? "⚡ TWIN ORBITAL PLASMA BEAMS CHARGING!" : "⚡ ORBITAL PLASMA BEAM CHARGING!" });
          }
        } else if (b.beamState === "charging" && b.beamTimer <= 0) {
          b.beamState = "firing";
          b.beamTimer = 4.0;
          b.beamSweep = 0;
          p.beamA.scale.set(3.2, 1, 3.2);
          if (b.phase === 3) p.beamB.scale.set(3.2, 1, 3.2);
        } else if (b.beamState === "firing") {
          b.beamSweep += dt * 1.4;
          p.beamA.rotation.z = Math.sin(b.beamSweep) * 0.45;
          p.beamB.rotation.z = -Math.sin(b.beamSweep) * 0.45;
          b.beamHitTick -= dt;
          if (b.beamHitTick <= 0 && hDist < 42 && focus.y < b.wy) {
            b.beamHitTick = 0.45;
            this._damagePlayer(10, "⚡ HIT BY ORBITAL PLASMA BEAM! -10 HP", view3d);
          }
          if (b.beamTimer <= 0) {
            b.beamState = "idle";
            b.beamTimer = b.phase === 3 ? 7.5 : 10.5;
            p.beamA.visible = false; p.beamB.visible = false;
          }
        }
      } else {
        p.beamA.visible = false; p.beamB.visible = false;
      }

      // 7. EMP Shockwave Rings (Phase 2 & 3)
      if (b.phase >= 2) {
        b.empTimer -= dt;
        if (b.empTimer <= 0) {
          b.empTimer = cfg.empCd;
          this._spawnEmpRing(b, view3d);
        }
      }
      for (let i = this.empRings.length - 1; i >= 0; i--) {
        const r = this.empRings[i];
        r.radius += 115 * dt;
        r.mesh.scale.set(r.radius, r.radius, 1);
        r.mesh.material.opacity = Math.max(0, 0.9 * (1 - r.radius / r.maxRadius));
        if (!r.hitPlayer && Math.abs(Math.hypot(focus.x - r.x, focus.z - r.z) - r.radius) < 14 && Math.abs(focus.y - r.y) < 20) {
          r.hitPlayer = true;
          this.empTimer = 3.0;
          this._setEmpOverlay(true);
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "hit", text: "⚡ EMP HIT! HUD scrambled & weapons jammed for 3.0s!" });
          }
        }
        if (r.radius >= r.maxRadius) {
          this.group.remove(r.mesh);
          this.empRings.splice(i, 1);
        }
      }

      // 7.5. Mothership Point-Defense Plasma Turrets & Curving Homing Antimatter Orbs!
      const THREE = global.THREE;
      const dist3D = Math.hypot(focus.x - b.wx, focus.y - b.wy, focus.z - b.wz) || 1;
      b.turretTimer = (b.turretTimer || 1.2) - dt;
      if (b.turretTimer <= 0 && dist3D < 220) {
        b.turretTimer = b.phase === 3 ? 0.85 : b.phase === 2 ? 1.15 : 1.5;
        const dx = (focus.x - b.wx) / dist3D, dy = (focus.y - b.wy) / dist3D, dz = (focus.z - b.wz) / dist3D;
        for (const side of [-14, 14]) {
          const m = new THREE.Mesh(this._boltGeo, new THREE.MeshBasicMaterial({ color: 0xf43f5e, fog: false }));
          m.scale.setScalar(1.5);
          m.position.set(b.wx + side, b.wy - 2, b.wz);
          this.group.add(m);
          this.bolts.push({ mesh: m, vx: dx * 195, vy: dy * 195, vz: dz * 195, dmg: 6, life: 2.2, homing: false });
        }
      }
      b.orbTimer = (b.orbTimer || 4.0) - dt;
      if (b.orbTimer <= 0 && dist3D < 260) {
        b.orbTimer = b.phase === 3 ? 2.8 : b.phase === 2 ? 3.8 : 5.2;
        const m = new THREE.Mesh(this._orbGeo, new THREE.MeshBasicMaterial({ color: 0xd946ef, fog: false }));
        m.position.set(b.wx, b.wy - 5, b.wz);
        this.group.add(m);
        const dx = (focus.x - b.wx) / dist3D, dy = (focus.y - b.wy) / dist3D, dz = (focus.z - b.wz) / dist3D;
        this.bolts.push({ mesh: m, vx: dx * 135, vy: dy * 135, vz: dz * 135, dmg: 8, life: 4.5, homing: true });
      }

      // 8. Mini-UFO Drone Swarm
      b.droneTimer -= dt;
      if (b.droneTimer <= 0 && this.drones.length < cfg.drones) {
        b.droneTimer = 8.5;
        this._spawnDrones(cfg.drones, b);
      }
      for (const d of this.drones) {
        const ddx = focus.x - d.x, ddy = (focus.y + 8) - d.y, ddz = focus.z - d.z;
        const dd = Math.hypot(ddx, ddy, ddz) || 1;
        const dSpd = (b.phase === 3 ? 115 : b.phase === 2 ? 90 : 70) * dt;
        if (dd > 26) {
          d.x += (ddx / dd) * dSpd;
          d.y += (ddy / dd) * dSpd;
          d.z += (ddz / dd) * dSpd;
        }
        d.mesh.position.set(d.x, d.y, d.z);
        d.mesh.rotation.y += dt * 3.5;
        d.fireTimer -= dt;
        if (d.fireTimer <= 0 && dd < 140) {
          d.fireTimer = b.phase === 3 ? 1.5 : 2.1;
          const m = new THREE.Mesh(this._boltGeo, new THREE.MeshBasicMaterial({ color: 0x22d3ee, fog: false }));
          m.position.set(d.x, d.y, d.z);
          this.group.add(m);
          this.bolts.push({ mesh: m, vx: (ddx / dd) * 165, vy: (ddy / dd) * 165, vz: (ddz / dd) * 165, dmg: 4, life: 2.2, homing: false });
        }
      }
      for (let i = this.bolts.length - 1; i >= 0; i--) {
        const s = this.bolts[i];
        s.life -= dt;
        if (s.homing) {
          const hdx = focus.x - s.mesh.position.x, hdy = focus.y - s.mesh.position.y, hdz = focus.z - s.mesh.position.z;
          const hd = Math.hypot(hdx, hdy, hdz) || 1;
          const turn = Math.min(1, dt * 3.2);
          s.vx += ((hdx / hd) * 155 - s.vx) * turn;
          s.vy += ((hdy / hd) * 155 - s.vy) * turn;
          s.vz += ((hdz / hd) * 155 - s.vz) * turn;
        }
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        const hitR = s.homing ? 6.5 : 5.0;
        const hit = Math.hypot(s.mesh.position.x - focus.x, s.mesh.position.y - focus.y, s.mesh.position.z - focus.z) < hitR;
        if (hit || s.life <= 0) {
          this.group.remove(s.mesh);
          this.bolts.splice(i, 1);
          if (hit) this._damagePlayer(s.dmg || 4, s.homing ? `☄️ HIT BY HOMING ANTIMATTER ORB! -${s.dmg} HP` : `🛸 HIT BY ALIEN PLASMA! -${s.dmg || 4} HP`, view3d);
        }
      }
    }

    drawOnMap(canvas, viewState) {
      if (!canvas || !this.boss) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cw = canvas.width, ch = canvas.height;
      const zoom = (viewState && viewState.zoom) || 1.0;
      const centerU = viewState && viewState.centerU !== undefined ? viewState.centerU : 0.5;
      const centerV = viewState && viewState.centerV !== undefined ? viewState.centerV : 0.5;
      const baseScale = Math.min(cw / 2.0, ch) * 0.94;
      const mapW = baseScale * 2.0 * zoom, mapH = baseScale * zoom;
      const b = this.boss;
      let du = (b.lon + 180) / 360 - centerU;
      if (du > 0.5) du -= 1.0;
      if (du < -0.5) du += 1.0;
      const x = cw * 0.5 + du * mapW;
      const y = ch * 0.5 + ((90 - b.lat) / 180 - centerV) * mapH;

      ctx.save();
      // Blinking RED Detonation Circle during 15s/12s "GET OUT!" countdown!
      if (b.detState === "charging") {
        const blink = Math.floor(Date.now() / 220) % 2 === 0;
        const rx = Math.max(22 * dpr, (b.detDeg / 360) * mapW);
        const ry = Math.max(22 * dpr, (b.detDeg / 180) * mapH);
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = blink ? "rgba(239, 68, 68, 0.36)" : "rgba(239, 68, 68, 0.14)";
        ctx.fill();
        ctx.lineWidth = 3.2 * dpr;
        ctx.strokeStyle = blink ? "#ff1e42" : "#fca5a5";
        ctx.stroke();
      }
      ctx.font = `800 ${Math.round(13 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f0abfc";
      ctx.fillText(`🛸 LV.3 MOTHERSHIP P${b.phase} (${Math.ceil(b.hp)}/${b.maxHp})`, x, y);
      ctx.restore();
    }

    drawOnCornerMinimap(canvas) {
      if (!canvas || !this.boss) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const b = this.boss;
      const x = ((b.lon + 180) / 360) * canvas.width;
      const y = ((90 - b.lat) / 180) * canvas.height;
      ctx.save();
      if (b.detState === "charging") {
        const blink = Math.floor(Date.now() / 220) % 2 === 0;
        const rx = Math.max(10, (b.detDeg / 360) * canvas.width);
        const ry = Math.max(10, (b.detDeg / 180) * canvas.height);
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = blink ? "rgba(239, 68, 68, 0.45)" : "rgba(239, 68, 68, 0.15)";
        ctx.fill();
        ctx.lineWidth = 2.0;
        ctx.strokeStyle = blink ? "#ff1e42" : "#fecaca";
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = "#d946ef";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#22d3ee";
      ctx.stroke();
      ctx.restore();
    }

    getHudRows() {
      const rows = [];
      if (!this.boss) return rows;
      const b = this.boss;
      const shTxt = b.shield > 0 ? ` · 🛡️${Math.ceil(b.shield)}` : "";
      rows.push(`<div class="timer-pill timer-war"><span>🛸 LV.3 MOTHERSHIP (P${b.phase})</span><span class="timer-clock">${Math.ceil(b.hp)}/${b.maxHp}${shTxt}</span></div>`);
      if (b.detState === "charging") {
        rows.push(`<div class="timer-pill timer-surge" style="background:rgba(220,38,38,0.85);"><span>☢️ DETONATION — GET OUT!</span><span class="timer-clock">${Math.max(0, Math.ceil(b.detTimer))}s</span></div>`);
      }
      if (this.empTimer > 0) {
        rows.push(`<div class="timer-pill timer-surge"><span>⚡ EMP JAMMED</span><span class="timer-clock">${this.empTimer.toFixed(1)}s</span></div>`);
      }
      return rows;
    }
  }

  DS.AlienBossManager = AlienBossManager;
  DS.ALIEN_PHASE_CONFIG = PHASE_CONFIG;
})(window);
