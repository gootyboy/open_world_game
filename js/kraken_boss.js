/**
 * kraken_boss.js
 * Level 2 Earth Boss — ☢️ Nuclear Abyssal Kraken (Ocean Boss):
 * - Unlocks after Level 1 Boss (Omega Laser Tank) is defeated; NEVER auto-spawns
 * - Player places its ocean spawn zone manually by moving the circle on the Full-Screen Map
 * - 300 HP sculpted PBR Kraken with 8 articulated glowing tentacles, temporary Nuclear Sea Aura,
 *   Tentacle Smash (massive damage), Radioactive Ink Blast (covers screen 4.5s), Anti-Air Acid Spit,
 *   2-3 HP Radioactive Sea Mines (shootable for +150 coins), and 30s Abyssal Whirlpool Super Attack
 * - Victory awards +100,000 coins & permanently unlocks ☢️ Abyssal Kraken-Sub in Inventory!
 * - Also includes Warship Deck Vehicle Carrying (load land vehicles onto Carrier/Destroyer/Cargo Ship!)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const PROGRESS_KEY = "open_world_game_boss_progress_v1";

  const bossProgress = {
    _load() {
      try {
        const raw = global.localStorage && global.localStorage.getItem(PROGRESS_KEY);
        return raw ? JSON.parse(raw) : { lv1Defeated: false, lv2Defeated: false };
      } catch (_) {
        return { lv1Defeated: false, lv2Defeated: false };
      }
    },
    _save(data) {
      try {
        if (global.localStorage) global.localStorage.setItem(PROGRESS_KEY, JSON.stringify(data));
      } catch (_) {}
    },
    isLv1Defeated() {
      const hasTank = Boolean(DS.inventory && Array.isArray(DS.inventory.items) && DS.inventory.items.some((it) => it && it.kind === "laser_tank"));
      return Boolean(this._load().lv1Defeated || hasTank);
    },
    isLv2Defeated() {
      const hasSub = Boolean(DS.inventory && Array.isArray(DS.inventory.items) && DS.inventory.items.some((it) => it && it.kind === "kraken_sub"));
      return Boolean(this._load().lv2Defeated || hasSub);
    },
    markLv1Defeated() { const d = this._load(); d.lv1Defeated = true; this._save(d); },
    markLv2Defeated() { const d = this._load(); d.lv2Defeated = true; this._save(d); },
    reset() {
      try { if (global.localStorage) global.localStorage.removeItem(PROGRESS_KEY); } catch (_) {}
    },
  };
  DS.bossProgress = bossProgress;

  // Player Reward Vehicle: ☢️ Abyssal Kraken-Sub
  function createKrakenSub(scene, id, hubKey) {
    const THREE = global.THREE;
    const BaseCls = DS.StealthSub3D || DS.Submarine3D;
    const v = new BaseCls(scene, id, hubKey);
    v.kind = "kraken_sub";
    v.configKind = "kraken_sub";
    v.label = "Abyssal Kraken-Sub";
    v.isMilitary = true;
    v.hasWeapons = true;
    v.radiationProof = true;
    v.weaponDamage = 7;
    v.weaponDamageMult = 7;
    v.weaponColor = 0x39ff14;
    v.maxMph = 340;
    v.maxSpeed = 70;
    v.maxArmorHp = 140;
    v.armorHp = 140;

    if (v.exteriorGroup) {
      const bioMat = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x062016, metalness: 0.78, roughness: 0.28 });
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 4.4), darkMat);
      spine.position.set(0, 0.95, 0);
      v.exteriorGroup.add(spine);
      for (let i = -2; i <= 2; i++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 6, 12), bioMat);
        rib.position.set(0, 0.35, i * 0.95);
        v.exteriorGroup.add(rib);
      }
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), bioMat);
      orb.position.set(0, 1.35, 0.9);
      v.exteriorGroup.add(orb);
    }
    return v;
  }

  // Warship Deck Vehicle Carrying (load land vehicles onto Carrier / Destroyer / Cargo Ship!)
  const CARRIER_KINDS = new Set(["carrier_player", "destroyer_player", "cargo_ship"]);
  const LAND_KINDS = new Set([
    "car", "tank", "mega_tank", "laser_tank", "cyber_rover", "railgun_tank",
    "hyper_car", "hyper_tank",
  ]);
  const DECK_HEIGHT = { carrier_player: 3.1, destroyer_player: 2.1, cargo_ship: 2.3 };

  class WarshipDeckManager {
    constructor() {
      this.docked = new Map(); // landVehicle -> { ship, localX, localZ, localYaw }
    }

    getDockedVehicles(ship) {
      if (!ship) return [];
      const out = [];
      for (const [lv, info] of this.docked.entries()) {
        if (info && info.ship === ship && lv && !lv.destroyed) out.push(lv);
      }
      return out;
    }

    update(dt, view3d) {
      if (!view3d || !view3d.airports || !view3d.airports.aircraft) return;
      const list = view3d.airports.aircraft;
      const getKind = (v) => (v && (v.type || v.kind || v.configKind)) || "";
      const ships = list.filter((v) => v && !v.destroyed && CARRIER_KINDS.has(getKind(v)));
      if (!ships.length) return;

      // 1. Auto-dock land vehicles driven onto/beside a warship deck
      for (const lv of list) {
        if (!lv || lv.destroyed || !LAND_KINDS.has(getKind(lv))) continue;
        if (this.docked.has(lv)) continue;
        const p = lv.root && lv.root.position;
        if (!p) continue;
        for (const ship of ships) {
          const sp = ship.root && ship.root.position;
          if (!sp) continue;
          const dist = Math.hypot(p.x - sp.x, p.z - sp.z);
          const dockR = (getKind(ship) === "carrier_player" ? 18.0 : 12.5);
          if (dist < dockR) {
            this.docked.set(lv, { ship, localX: 0, localZ: 1.5, localYaw: 0 });
            lv.onWarshipDeck = ship;
            lv.speed = 0;
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({
                type: "start",
                text: `⚓ ${lv.label || "Vehicle"} docked on ${ship.label || "Warship"} deck! Press E to switch between Ship & Tank.`,
              });
            }
            break;
          }
        }
      }

      // 2. Sync docked vehicles with their carrier ship (and allow driving off onto land!)
      for (const [lv, info] of [...this.docked.entries()]) {
        const ship = info.ship;
        if (!lv || lv.destroyed || !ship || ship.destroyed) {
          if (lv) lv.onWarshipDeck = null;
          this.docked.delete(lv);
          continue;
        }
        const sp = ship.root.position;
        const syaw = ship.yaw || 0;
        const cos = Math.cos(syaw), sin = Math.sin(syaw);
        const wx = sp.x + info.localX * cos + info.localZ * sin;
        const wz = sp.z - info.localX * sin + info.localZ * cos;
        const sc = ship.scale || 1.0;
        const deckY = sp.y + (ship.deckY ? ship.deckY * sc + 0.08 : (DECK_HEIGHT[getKind(ship)] || 2.5) * sc);

        // If player is driving the docked tank forward and shore is right beside the ship, undock onto land!
        if (view3d._activeAircraft === lv && Math.abs(lv.speed || 0) > 6) {
          const fwdX = wx + Math.sin(lv.yaw || syaw) * 14;
          const fwdZ = wz + Math.cos(lv.yaw || syaw) * 14;
          const inWater = view3d.sampleFluidInfo && view3d.sampleFluidInfo(fwdX, fwdZ).inFluid;
          if (!inWater) {
            const landY = view3d.sampleWorldHeight ? view3d.sampleWorldHeight(fwdX, fwdZ) : sp.y;
            lv.root.position.set(fwdX, landY !== null ? landY : sp.y, fwdZ);
            lv.onWarshipDeck = null;
            this.docked.delete(lv);
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({ type: "end", text: `🏝️ ${lv.label || "Vehicle"} unloaded onto land!` });
            }
            continue;
          }
          // Out at sea: tank cannot drive off into ocean, keep it locked on deck so player swaps to ship to move!
          lv.speed = 0;
        }

        lv.root.position.set(wx, deckY, wz);
        if (view3d._activeAircraft !== lv) {
          lv.yaw = syaw + info.localYaw;
          lv.root.rotation.y = lv.yaw;
        }
      }
    }
  }

  class KrakenBossManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this.boss = null;
      this.mines = [];
      this.projectiles = [];
      this.ripples = [];
      this.hurricanes = [];
      this.inkTimer = 0;
      this._time = 0;
      this._radTick = 0;
      this._mineGeo = new THREE.IcosahedronGeometry(1.1, 0);
      this._projGeo = new THREE.SphereGeometry(0.95, 10, 8);
    }

    isEngaged() { return Boolean(this.boss && this.boss.engaged); }

    _setInkOverlay(alpha) {
      const el = document.getElementById("kraken-ink-overlay");
      if (!el) return;
      if (alpha <= 0.02) {
        el.classList.add("hidden");
        el.style.opacity = "0";
      } else {
        el.classList.remove("hidden");
        el.style.opacity = String(Math.min(1.0, alpha));
      }
    }

    _buildKrakenMesh() {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const skinMat = new THREE.MeshStandardMaterial({ color: 0x071a18, metalness: 0.42, roughness: 0.36 });
      const armorMat = new THREE.MeshStandardMaterial({ color: 0x0f2e28, metalness: 0.68, roughness: 0.28 });
      const darkPlate = new THREE.MeshStandardMaterial({ color: 0x050d0c, metalness: 0.80, roughness: 0.22 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, fog: false });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xc6ff00, fog: false });

      // 1. Sculpted Armored Mantle + Layered Chitin Plates + Dorsal Bio-Reactor Fins
      const mantle = new THREE.Mesh(new THREE.SphereGeometry(7.2, 20, 16), skinMat);
      mantle.scale.set(1.05, 1.5, 1.2);
      mantle.position.set(0, 8.0, 0);
      g.add(mantle);
      for (let p = 0; p < 4; p++) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(5.6 - p * 0.9, 6.4 - p * 0.9, 2.2, 8), p % 2 === 0 ? armorMat : darkPlate);
        plate.position.set(0, 9.5 + p * 2.5, -0.4 - p * 0.3);
        plate.rotation.x = -0.15;
        g.add(plate);
      }
      const crown = new THREE.Mesh(new THREE.ConeGeometry(4.2, 7.5, 8), darkPlate);
      crown.position.set(0, 19.2, -1.4);
      crown.rotation.x = -0.22;
      g.add(crown);
      // Twin Lateral Armored Fins
      for (const sx of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.ConeGeometry(3.4, 9.5, 4), armorMat);
        fin.position.set(sx * 7.2, 13.5, -1.2);
        fin.rotation.z = sx * -1.05;
        fin.rotation.x = -0.25;
        g.add(fin);
      }
      // Glowing Radioactive Bio-Reactor Veins + Armored Beak
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const vent = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), glowMat);
        vent.position.set(Math.sin(ang) * 6.8, 8.5 + (i % 2) * 3.0, Math.cos(ang) * 7.4);
        g.add(vent);
      }
      const beak = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.2, 6), darkPlate);
      beak.position.set(0, 2.4, 6.4);
      beak.rotation.x = Math.PI * 0.65;
      g.add(beak);
      // Twin Fierce Glowing Eyes + Slit Pupils
      for (const sx of [-3.4, 3.4]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 12), eyeMat);
        eye.position.set(sx, 5.6, 6.2);
        g.add(eye);
        const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.8, 0.5), darkPlate);
        pupil.position.set(sx, 5.6, 7.55);
        g.add(pupil);
      }

      // 2. 8 Articulated Multi-Segment Tentacles with Glowing Suction Nodes
      const tentacles = [];
      for (let i = 0; i < 8; i++) {
        const baseAng = (i / 8) * Math.PI * 2;
        const tPivot = new THREE.Group();
        tPivot.position.set(Math.sin(baseAng) * 5.6, 1.8, Math.cos(baseAng) * 5.6);
        tPivot.rotation.y = baseAng;
        for (let seg = 0; seg < 5; seg++) {
          const rTop = 1.45 - seg * 0.24;
          const rBot = 1.75 - seg * 0.26;
          const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 4.6, 10), seg % 2 === 0 ? skinMat : armorMat);
          segMesh.position.set(0, 1.8 + seg * 3.0, 2.4 + seg * 3.4);
          segMesh.rotation.x = 0.68 + seg * 0.14;
          tPivot.add(segMesh);
          const node = new THREE.Mesh(new THREE.SphereGeometry(0.46 - seg * 0.05, 8, 8), glowMat);
          node.position.set(0, 1.3 + seg * 3.0, 3.5 + seg * 3.4);
          tPivot.add(node);
        }
        g.add(tPivot);
        tentacles.push({ pivot: tPivot, baseAng, smashing: false });
      }

      // 3. Boiling Acid Core Ring (34u) + Clean Glowing Nuclear Sea Boundary Ring (180u, zero z-fighting!)
      const acidRing = new THREE.Mesh(
        new THREE.RingGeometry(10, 34, 40),
        new THREE.MeshBasicMaterial({ color: 0xa3ff12, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      acidRing.rotation.x = -Math.PI / 2;
      acidRing.position.y = 0.65;
      g.add(acidRing);

      const auraRing = new THREE.Mesh(
        new THREE.TorusGeometry(180, 1.6, 8, 64),
        new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.55, depthWrite: false, fog: false })
      );
      auraRing.rotation.x = Math.PI / 2;
      auraRing.position.y = 0.85;
      g.add(auraRing);

      // 4. Whirlpool Super Ring (hidden until 30s Super Attack!)
      const whirlpool = new THREE.Mesh(
        new THREE.TorusGeometry(28, 2.0, 12, 40),
        new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.78, fog: false })
      );
      whirlpool.rotation.x = Math.PI / 2;
      whirlpool.position.y = 1.0;
      whirlpool.visible = false;
      g.add(whirlpool);

      return { root: g, tentacles, auraRing, whirlpool, mantle, eyes: g.children.filter((c) => c.material === eyeMat), eyeMat };
    }

    spawnAtLonLat(lon, lat, view3d) {
      if (!bossProgress.isLv1Defeated()) {
        return { ok: false, reason: "Defeat Level 1 Boss (Omega Laser Tank) first to unlock Level 2 Boss!" };
      }
      if (bossProgress.isLv2Defeated()) {
        return { ok: false, reason: "Level 2 Boss (Nuclear Abyssal Kraken) is already defeated!" };
      }
      if (this.boss) return { ok: false, reason: "Nuclear Abyssal Kraken is already active!" };
      if (DS.bossManager && DS.bossManager.boss) {
        return { ok: false, reason: "Defeat or retreat from the active boss first!" };
      }
      // Ensure ocean placement
      if (DS.sampleRealWorldBiome) {
        const b = DS.sampleRealWorldBiome(lon, lat);
        if (b && b.elev > 0.31) {
          return { ok: false, reason: "Click an OCEAN location (blue water) to spawn the Nuclear Abyssal Kraken!" };
        }
      }
      const rw = DS.REAL_WORLD_BIOME;
      const tileSpan = (view3d && view3d._tileSpan) || 64;
      const base = rw && rw.lonLatToWorldXZ ? rw.lonLatToWorldXZ(lon, lat, tileSpan) : { wx: 0, wz: 0 };
      const waterY = (view3d && view3d.waterLevel !== undefined) ? view3d.waterLevel : 0;
      this.boss = {
        level: 2,
        name: "☢️ Nuclear Abyssal Kraken",
        lon, lat,
        wx: base.wx, wy: waterY, wz: base.wz,
        zoneRadiusDeg: 48.0,
        hp: 700, maxHp: 700,
        engaged: false,
        despawnMs: Date.now() + 5 * 60 * 1000,
        spawned3D: false,
        mesh: null, tentacles: null, auraRing: null, whirlpool: null,
        smashTimer: 4.5, smashState: "idle", smashTargetX: pos.x, smashTargetZ: pos.z,
        inkTimer: 6.5,
        acidTimer: 2.8,
        superBar: 0, superState: "charging", superTimer: 0,
      };
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "start",
          text: `🐙☢️ LEVEL 2 BOSS SPAWNED: Nuclear Abyssal Kraken! Sail or fly to the green ocean zone within 5:00!`,
        });
      }
      return { ok: true, boss: this.boss };
    }

    dropBaitAtPlayer(view3d) {
      if (!view3d) return { ok: false, reason: "World not ready" };
      if (!bossProgress.isLv1Defeated()) return { ok: false, reason: "Defeat Level 1 Boss first!" };
      if (bossProgress.isLv2Defeated()) return { ok: false, reason: "Level 2 Kraken is already defeated!" };
      if (this.boss) return { ok: false, reason: "Nuclear Abyssal Kraken is already active!" };
      const focus = view3d._activeAircraft ? view3d._activeAircraft.root.position : (view3d.player ? view3d.player.root.position : null);
      if (!focus) return { ok: false, reason: "Enter Play Mode first!" };
      const yaw = view3d._activeAircraft ? (view3d._activeAircraft.yaw || 0) : (view3d._playerYaw || 0);
      const tx = focus.x + Math.sin(yaw) * 78;
      const tz = focus.z + Math.cos(yaw) * 78;
      const inWater = (view3d.sampleFluidInfo && (view3d.sampleFluidInfo(focus.x, focus.z).inFluid || view3d.sampleFluidInfo(tx, tz).inFluid));
      if (!inWater) {
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🌊 Sail into the OCEAN first before dropping Kraken Bait!" });
        }
        return { ok: false, reason: "Must be in the ocean to drop Kraken Bait!" };
      }
      if (DS.inventory && DS.inventory.removeOne) DS.inventory.removeOne("kraken_bait");
      const rw = DS.REAL_WORLD_BIOME;
      const tileSpan = view3d._tileSpan || 64;
      let lon = 0, lat = 0;
      if (rw && rw.worldXZToLonLat) {
        const ll = rw.worldXZToLonLat(tx, tz, tileSpan);
        lon = ll.lon; lat = ll.lat;
      }
      const sy = view3d.sampleWorldHeight ? view3d.sampleWorldHeight(tx, tz) : 0;
      const waterY = sy !== null ? sy : (view3d.waterLevel || 0);
      this.boss = {
        level: 2,
        name: "☢️ Nuclear Abyssal Kraken",
        lon, lat,
        wx: tx, wy: waterY, wz: tz,
        zoneRadiusDeg: 48.0,
        hp: 700, maxHp: 700,
        engaged: true,
        despawnMs: Date.now() + 60 * 60 * 1000,
        spawned3D: false,
        mesh: null, tentacles: null, auraRing: null, whirlpool: null,
        smashTimer: 4.0, smashState: "idle", smashTargetX: tx, smashTargetZ: tz,
        inkTimer: 6.0, acidTimer: 2.8,
        superBar: 0, superState: "charging", superTimer: 0,
      };
      this._lastView3d = view3d;
      this._syncKrakenNukeZone(view3d, true);
      if (view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "hit",
          text: "🥩☢️ KRAKEN BAIT DROPPED! A 2× Nuclear Sea Zone erupts as the Kraken rises right in front of you!",
        });
      }
      return { ok: true, boss: this.boss };
    }

    _syncKrakenNukeZone(view3d, add) {
      if (!view3d || !view3d.nukes || !Array.isArray(view3d.nukes.nukedZones)) return;
      const zones = view3d.nukes.nukedZones;
      for (let i = zones.length - 1; i >= 0; i--) {
        if (zones[i] && zones[i].isKrakenZone) zones.splice(i, 1);
      }
      if (add && this.boss) {
        zones.push({
          id: "kraken_rad_zone",
          lon: this.boss.lon,
          lat: this.boss.lat,
          radiusDeg: 48.0, // 2× Small Nuclear Bomb radius!
          name: "☢️ Kraken Nuclear Abyss",
          isKrakenZone: true,
        });
      }
    }

    clearBoss(view3d) {
      this._syncKrakenNukeZone(view3d || this._lastView3d, false);
      if (this.boss && this.boss.mesh) this.group.remove(this.boss.mesh);
      if (this._smashTargetRing) { this.group.remove(this._smashTargetRing); this._smashTargetRing = null; }
      for (const m of this.mines) this.group.remove(m.mesh);
      for (const p of this.projectiles) this.group.remove(p.mesh);
      for (const r of this.ripples) this.group.remove(r.mesh);
      for (const h of this.hurricanes) this.group.remove(h.mesh);
      this.mines = [];
      this.projectiles = [];
      this.ripples = [];
      this.hurricanes = [];
      this.boss = null;
      this.inkTimer = 0;
      this._setInkOverlay(0);
    }

    retreat(view3d) {
      if (!this.boss) return false;
      if (DS.coins && DS.coins.get() >= 10000) DS.coins.spend(10000);
      else if (DS.coins && DS.coins.get() > 0) DS.coins.spend(DS.coins.get());
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "end", text: "🏳️ Retreated from Nuclear Abyssal Kraken (-10,000 🪙). The sea is calm again." });
      }
      this.clearBoss();
      return true;
    }

    _spawnRipples(x, y, z, colorHex = 0x39ff14, count = 3, maxScale = 38) {
      const THREE = global.THREE;
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85, fog: false });
        const mesh = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.22, 8, 32), mat);
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(x, y + 0.55 + i * 0.12, z);
        this.group.add(mesh);
        this.ripples.push({ mesh, age: -i * 0.18, maxAge: 1.55, maxScale });
      }
    }

    _spawnHurricanes(b) {
      const THREE = global.THREE;
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        const funnelMat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.42, side: THREE.DoubleSide, fog: false });
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.55, fog: false });
        for (let s = 0; s < 6; s++) {
          const rBot = 1.6 + s * 1.15;
          const rTop = 2.6 + s * 1.45;
          const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 5.2, 12, 1, true), funnelMat);
          seg.position.set(Math.sin(s * 0.65) * 1.6, 2.6 + s * 4.8, Math.cos(s * 0.65) * 1.6);
          g.add(seg);
        }
        const baseRing = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.55, 8, 24), ringMat);
        baseRing.rotation.x = Math.PI / 2;
        baseRing.position.y = 0.7;
        g.add(baseRing);
        const ang = (i / 3) * Math.PI * 2;
        const rad = 42 + i * 18;
        const hx = b.wx + Math.sin(ang) * rad;
        const hz = b.wz + Math.cos(ang) * rad;
        g.position.set(hx, b.wy, hz);
        this.group.add(g);
        this.hurricanes.push({ mesh: g, ang, rad, speed: 0.35 + i * 0.12, hitCd: 0 });
      }
    }

    _spawnMines(b) {
      const THREE = global.THREE;
      const mineMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35, emissive: 0x16a34a, emissiveIntensity: 0.65 });
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + Math.random() * 0.35;
        const rad = 18 + Math.random() * 155; // Spread across the entire nuclear sea zone!
        const mx = b.wx + Math.sin(ang) * rad;
        const mz = b.wz + Math.cos(ang) * rad;
        const my = b.wy + (i % 4 === 0 ? -3.2 : 0.35);
        const mesh = new THREE.Mesh(this._mineGeo, mineMat);
        mesh.position.set(mx, my, mz);
        this.group.add(mesh);
        this.mines.push({ mesh, x: mx, y: my, z: mz, baseY: my, phase: i * 0.9 });
      }
    }

    hitBossAt(sx, sy, sz, hitRad, dmg, view3d) {
      if (!this.boss || !this.boss.spawned3D) return false;
      // 1. Check Sea Mines first (+150 coins + bonus splash damage to Kraken if close!)
      for (let i = this.mines.length - 1; i >= 0; i--) {
        const m = this.mines[i];
        if (Math.hypot(m.x - sx, m.z - sz) < 2.5 + hitRad && Math.abs(sy - m.y) < 3.5) {
          this.group.remove(m.mesh);
          this.mines.splice(i, 1);
          if (view3d && view3d.warZones) view3d.warZones._spawnExplosion(m.x, m.y, m.z, 5, true, view3d, null);
          if (DS.coins) DS.coins.add(150, "Radioactive Sea Mine Cleared!");
          if (Math.hypot(this.boss.wx - m.x, this.boss.wz - m.z) < 24) {
            this.boss.hp = Math.max(1, this.boss.hp - 6);
          }
          return true;
        }
      }
      // 2. Check Kraken Hitbox (with crisp hit-flash feedback!)
      if (Math.hypot(this.boss.wx - sx, this.boss.wz - sz) < 12.5 + hitRad && Math.abs(sy - (this.boss.wy + 8.0)) < 15.0) {
        this.boss.engaged = true;
        this.boss.hp = Math.max(0, this.boss.hp - (dmg || 1));
        this.boss.hitFlash = 0.14;
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "start", text: `💥 NUCLEAR ABYSSAL KRAKEN HIT! (${this.boss.hp}/${this.boss.maxHp} HP)` });
        }
        if (this.boss.hp <= 0) {
          if (view3d && view3d.warZones) view3d.warZones._spawnExplosion(this.boss.wx, this.boss.wy + 6, this.boss.wz, 18, true, view3d, null);
          bossProgress.markLv2Defeated();
          if (DS.coins) DS.coins.add(100000, "Defeated Lv.2 Boss: Nuclear Abyssal Kraken!");
          if (DS.inventory) DS.inventory.add("kraken_sub", "☢️ Abyssal Kraken-Sub (340 MPH · 140 HP · Rad-Proof)");
          if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({
              type: "end",
              text: "🏆 LEVEL 2 BOSS DEFEATED! +100,000 🪙 & ☢️ Abyssal Kraken-Sub unlocked in Inventory!",
            });
          }
          this.clearBoss();
        }
        return true;
      }
      return false;
    }

    _damagePlayer(dmg, msg, view3d) {
      const ac = view3d && view3d._activeAircraft;
      if (ac && ac.armorHp > dmg) {
        ac.armorHp -= dmg;
        if (msg && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: `${msg} -${dmg} HP (${ac.armorHp}/${ac.maxArmorHp})` });
        }
      } else if (view3d && view3d.warZones && view3d.warZones._triggerPlayerHit) {
        if (ac) ac.armorHp = 0;
        view3d.warZones._triggerPlayerHit(view3d, null);
      }
    }

    update(dt, view3d) {
      this._time += dt;
      if (this.inkTimer > 0) {
        this.inkTimer = Math.max(0, this.inkTimer - dt);
        // Stay 100% pitch black (opacity 1.0) for 3.5s, only fade during final 1.0s!
        this._setInkOverlay(this.inkTimer > 1.0 ? 1.0 : this.inkTimer);
      }
      const b = this.boss;
      if (!b || !view3d) return;

      this._lastView3d = view3d;
      if (!b.engaged && Date.now() >= b.despawnMs) {
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "end", text: "🐙 The Nuclear Abyssal Kraken dove back into the abyss." });
        }
        this.clearBoss();
        return;
      }

      const focus = view3d._activeAircraft ? view3d._activeAircraft.root.position : (view3d.player ? view3d.player.root.position : null);
      if (!focus) return;

      const rw = DS.REAL_WORLD_BIOME;
      const tileSpan = view3d._tileSpan || 64;
      if (rw && rw.lonLatToWorldXZ && !b.spawned3D) {
        const worldW = (rw.worldChunksX || 128) * tileSpan;
        const base = rw.lonLatToWorldXZ(b.lon, b.lat, tileSpan);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        b.wx = base.wx + wrapIdx * worldW;
        b.wz = base.wz;
      }

      const dist = Math.hypot(focus.x - b.wx, focus.z - b.wz);
      if (!b.engaged && dist < 140) {
        b.engaged = true;
        this._syncKrakenNukeZone(view3d, true);
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "hit",
            text: "🐙☢️ NUCLEAR ABYSSAL KRAKEN ENGAGED! 2× Nuclear Sea Zone active — Fast Travel locked!",
          });
        }
      }

      if (!b.spawned3D && dist < tileSpan * 2.5) {
        const built = this._buildKrakenMesh();
        b.mesh = built.root;
        b.tentacles = built.tentacles;
        b.auraRing = built.auraRing;
        b.whirlpool = built.whirlpool;
        b.mantle = built.mantle;
        b.eyeMat = built.eyeMat;
        b.riseOffset = -22.0; // Dramatic eruption from beneath the waves!
        b.yaw = 0;
        b.hitFlash = 0;
        const sy = view3d.sampleWorldHeight ? view3d.sampleWorldHeight(b.wx, b.wz) : null;
        b.wy = sy !== null ? sy : (view3d.waterLevel !== undefined ? view3d.waterLevel : 0);
        b.mesh.position.set(b.wx, b.wy + b.riseOffset, b.wz);
        this.group.add(b.mesh);
        this._spawnMines(b);
        this._spawnHurricanes(b);
        this._spawnRipples(b.wx, b.wy, b.wz, 0x39ff14, 4, 48);
        b.spawned3D = true;
      }
      // Update expanding ocean shockwave ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.age += dt;
        if (r.age < 0) { r.mesh.visible = false; continue; }
        r.mesh.visible = true;
        const t = r.age / r.maxAge;
        if (t >= 1) { this.group.remove(r.mesh); this.ripples.splice(i, 1); continue; }
        const sc = 3.0 + t * r.maxScale;
        r.mesh.scale.set(sc, sc, 1.0 + (1 - t) * 2.5);
        r.mesh.material.opacity = (1 - t) * 0.85;
      }
      if (!b.spawned3D || !b.engaged) return;

      // Phase 2 Enrage (< 50% HP) -> eyes turn blazing crimson, faster attacks, fresh sea mines & dramatic eruption ripples!
      if (!b.enraged && b.hp <= b.maxHp * 0.5) {
        b.enraged = true;
        if (b.eyeMat) b.eyeMat.color.setHex(0xff1e42);
        this._spawnMines(b);
        this._spawnRipples(b.wx, b.wy, b.wz, 0xff1e42, 4, 54);
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🐙☢️ KRAKEN ENRAGED (<50% HP)! Eyes turn crimson — faster smashes & fresh minefield!" });
        }
      }
      const pace = b.enraged ? 1.45 : 1.0;

      // Dramatic rise from the deep + hit-flash visual feedback
      if (b.riseOffset < 0) b.riseOffset = Math.min(0, b.riseOffset + dt * 13.0);
      if (b.hitFlash > 0) {
        b.hitFlash = Math.max(0, b.hitFlash - dt);
        if (b.mantle && b.mantle.material && b.mantle.material.emissive) {
          b.mantle.material.emissive.setHex(b.hitFlash > 0 ? 0x4ade80 : 0x000000);
          b.mantle.material.emissiveIntensity = b.hitFlash > 0 ? 0.85 : 0;
        }
      }

      // Fast, relentless ocean pursuit (surges aggressively across the ocean!)
      if (dist < 480) {
        const spd = (b.enraged ? 48.0 : 34.0) * dt;
        const dirX = (focus.x - b.wx) / (dist || 1);
        const dirZ = (focus.z - b.wz) / (dist || 1);
        // Surge straight in when > 18u, weave/flank around player when close!
        const strafe = dist <= 22 ? Math.sin(this._time * 1.6) * 0.85 : 0.15 * Math.sin(this._time * 1.2);
        const mx = (dist > 14 ? dirX : 0) - dirZ * strafe;
        const mz = (dist > 14 ? dirZ : 0) + dirX * strafe;
        const nx = b.wx + mx * spd;
        const nz = b.wz + mz * spd;
        if (!view3d.sampleFluidInfo || view3d.sampleFluidInfo(nx, nz).inFluid) {
          b.wx = nx; b.wz = nz;
          if (rw && rw.worldXZToLonLat) {
            const ll = rw.worldXZToLonLat(b.wx, b.wz, tileSpan);
            b.lon = ll.lon; b.lat = ll.lat;
          }
        }
      }

      // Smooth yaw tracking + bobbing + pulsing smash danger ring
      const targetYaw = Math.atan2(focus.x - b.wx, focus.z - b.wz);
      const yawDiff = Math.atan2(Math.sin(targetYaw - (b.yaw || 0)), Math.cos(targetYaw - (b.yaw || 0)));
      b.yaw = (b.yaw || 0) + Math.max(-2.6 * dt, Math.min(2.6 * dt, yawDiff));
      b.mesh.position.set(b.wx, b.wy + (b.riseOffset || 0) + Math.sin(this._time * 1.8 * pace) * 0.9, b.wz);
      b.mesh.rotation.y = b.yaw;
      if (this._smashTargetRing && this._smashTargetRing.visible) {
        const pulse = 0.9 + Math.sin(this._time * 14) * 0.14;
        this._smashTargetRing.scale.set(pulse, pulse, 1);
      }
      if (b.auraRing) b.auraRing.material.opacity = 0.18 + Math.sin(this._time * 3.5 * pace) * 0.09;
      for (let i = 0; i < b.tentacles.length; i++) {
        const t = b.tentacles[i];
        const isFront = (i === 0 || i === 1 || i === 7);
        if (b.smashState === "windup" && isFront) {
          t.pivot.rotation.x = -1.25;
          t.pivot.scale.set(1.2, 1.45, 1.45);
        } else if (b.smashState === "slam" && isFront) {
          t.pivot.rotation.x = 0.95;
          t.pivot.scale.set(1.3, 1.85, 2.2);
        } else {
          t.pivot.rotation.x = Math.sin(this._time * 2.8 * pace + i) * 0.32;
          t.pivot.scale.set(1, 1, 1);
        }
      }

      // 1. Boiling Acid Core near Kraken (36u, melts non-rad-proof vehicles in 5s!)
      const ac = view3d._activeAircraft;
      const radProof = Boolean(ac && ac.radiationProof);
      const nukes = view3d.nukes;
      if (dist < 36 && focus.y < b.wy + 6.5 && !radProof) {
        this._radTick += dt;
        if (this._radTick >= 0.5) {
          this._radTick = 0;
          if (ac) {
            const meltDmg = Math.max(1, Math.ceil((ac.maxArmorHp || 10) * 0.10));
            this._damagePlayer(meltDmg, "🧪 BOILING KRAKEN ACID! Hull melting (5s) — pull back!", view3d);
          } else if (nukes) {
            nukes.playerHealth = Math.max(0, (nukes.playerHealth || 100) - 20);
            if (nukes.updateHealthHud) nukes.updateHealthHud(view3d);
            if (nukes.playerHealth <= 0 && view3d.warZones && view3d.warZones._triggerPlayerHit) {
              nukes.playerHealth = 100;
              view3d.warZones._triggerPlayerHit(view3d, null);
            }
          }
        }
      }

      // 2b. Abyssal Hurricanes / Waterspouts orbiting the Kraken arena!
      for (const h of this.hurricanes) {
        h.ang += dt * h.speed * pace;
        const hx = b.wx + Math.sin(h.ang) * h.rad;
        const hz = b.wz + Math.cos(h.ang) * h.rad;
        h.mesh.position.set(hx, b.wy, hz);
        h.mesh.rotation.y += dt * 4.8 * pace;
        h.hitCd = Math.max(0, h.hitCd - dt);
        const hd = Math.hypot(hx - focus.x, hz - focus.z);
        if (hd < 11.0 && focus.y < b.wy + 34 && h.hitCd <= 0) {
          h.hitCd = 1.6;
          focus.x += ((focus.x - hx) / (hd || 1)) * 9.0;
          focus.z += ((focus.z - hz) / (hd || 1)) * 9.0;
          this._damagePlayer(4, "🌀 ABYSSAL HURRICANE VORTEX!", view3d);
        }
      }

      // 2. Sea Mines bobbing + collision (2-3 HP)
      for (let i = this.mines.length - 1; i >= 0; i--) {
        const m = this.mines[i];
        m.y = m.baseY + Math.sin(this._time * 2.4 + m.phase) * 0.35;
        m.mesh.position.y = m.y;
        m.mesh.rotation.y += dt * 0.8;
        if (Math.hypot(m.x - focus.x, m.z - focus.z) < 3.2 && Math.abs(m.y - focus.y) < 3.8) {
          this.group.remove(m.mesh);
          this.mines.splice(i, 1);
          if (view3d.warZones) view3d.warZones._spawnExplosion(m.x, m.y, m.z, 5, true, view3d, null);
          this._damagePlayer(2 + Math.floor(Math.random() * 2), "💣 RADIOACTIVE SEA MINE!", view3d);
        }
      }

      // 3. Targeted Tentacle Smash (red danger ring directly under player -> tentacles extend & SLAM!)
      const THREE = global.THREE;
      b.smashTimer -= dt * pace;
      if (b.smashState === "idle" && b.smashTimer <= 0 && dist < 85) {
        b.smashState = "windup";
        b.smashTimer = 1.4;
        b.smashTargetX = focus.x;
        b.smashTargetZ = focus.z;
        if (!this._smashTargetRing) {
          this._smashTargetRing = new THREE.Mesh(
            new THREE.RingGeometry(2.5, 13.5, 32),
            new THREE.MeshBasicMaterial({ color: 0xff1e42, transparent: true, opacity: 0.55, side: THREE.DoubleSide, fog: false })
          );
          this._smashTargetRing.rotation.x = -Math.PI / 2;
          this.group.add(this._smashTargetRing);
        }
        this._smashTargetRing.position.set(b.smashTargetX, b.wy + 0.65, b.smashTargetZ);
        this._smashTargetRing.visible = true;
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🦑 TENTACLE SMASH LOCKED ON YOU! Escape the red ring!" });
        }
      } else if (b.smashState === "windup" && b.smashTimer <= 0) {
        b.smashState = "slam";
        b.smashTimer = 0.55;
        if (this._smashTargetRing) this._smashTargetRing.visible = false;
        this._spawnRipples(b.smashTargetX, b.wy, b.smashTargetZ, 0x39ff14, 4, 48);
        if (view3d.warZones) view3d.warZones._spawnExplosion(b.smashTargetX, b.wy + 1.0, b.smashTargetZ, 13, true, view3d, null);
        if (Math.hypot(focus.x - b.smashTargetX, focus.z - b.smashTargetZ) < 14.0 && focus.y < b.wy + 10) {
          this._damagePlayer(14, "🦑 MASSIVE TENTACLE SMASH!", view3d);
        }
      } else if (b.smashState === "slam" && b.smashTimer <= 0) {
        b.smashState = "idle";
        b.smashTimer = 3.8;
      }

      // 4. Radioactive Ink Blast (giant black blob on screen for 5s) + Anti-Air Acid Spit
      b.inkTimer -= dt * pace;
      if (b.inkTimer <= 0 && dist < 110) {
        b.inkTimer = 7.5;
        const dx = focus.x - b.wx, dy = (focus.y + 1.2) - (b.wy + 7.5), dz = focus.z - b.wz;
        const len = Math.hypot(dx, dy, dz) || 1;
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 10), new THREE.MeshBasicMaterial({ color: 0x020608 }));
        mesh.position.set(b.wx, b.wy + 7.5, b.wz);
        this.group.add(mesh);
        this.projectiles.push({ kind: "ink", mesh, vx: (dx / len) * 56, vy: (dy / len) * 56, vz: (dz / len) * 56, life: 2.8 });
      }
      b.acidTimer -= dt * pace;
      if (b.acidTimer <= 0 && dist < 165 && focus.y > b.wy + 5.0) {
        b.acidTimer = 1.15;
        const dx = focus.x - b.wx, dy = focus.y - (b.wy + 8.5), dz = focus.z - b.wz;
        const len = Math.hypot(dx, dy, dz) || 1;
        // 3-bolt High-Velocity Homing Anti-Air Plasma Barrage (counters Hypersonic Jets!)
        for (let k = -1; k <= 1; k++) {
          const mesh = new THREE.Mesh(this._projGeo, new THREE.MeshBasicMaterial({ color: 0x39ff14 }));
          mesh.position.set(b.wx + k * 3.5, b.wy + 8.5, b.wz);
          this.group.add(mesh);
          this.projectiles.push({
            kind: "acid", mesh, homing: true, speed: 125,
            vx: (dx / len) * 125 + k * 14, vy: (dy / len) * 125, vz: (dz / len) * 125, life: 2.8,
          });
        }
      }
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.life -= dt;
        if (p.homing && p.life > 0.8) {
          const hx = focus.x - p.mesh.position.x, hy = focus.y - p.mesh.position.y, hz = focus.z - p.mesh.position.z;
          const hl = Math.hypot(hx, hy, hz) || 1;
          p.vx += ((hx / hl) * (p.speed || 110) - p.vx) * Math.min(1, dt * 3.2);
          p.vy += ((hy / hl) * (p.speed || 110) - p.vy) * Math.min(1, dt * 3.2);
          p.vz += ((hz / hl) * (p.speed || 110) - p.vz) * Math.min(1, dt * 3.2);
        }
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const hit = Math.hypot(p.mesh.position.x - focus.x, p.mesh.position.y - focus.y, p.mesh.position.z - focus.z) < 5.5;
        if (hit || p.life <= 0) {
          this.group.remove(p.mesh);
          this.projectiles.splice(i, 1);
          if (hit) {
            if (p.kind === "ink") {
              this.inkTimer = 4.5;
              this._setInkOverlay(1.0);
              if (view3d.warZones && view3d.warZones.onWarAlert) {
                view3d.warZones.onWarAlert({ type: "hit", text: "🖤☢️ PITCH-BLACK INK SPLAT! Vision blocked!" });
              }
            } else {
              this._damagePlayer(7, "☢️ ANTI-AIR KRAKEN PLASMA!", view3d);
            }
          }
        }
      }

      // 5. 30s Super Attack — 🌀 Abyssal Whirlpool
      if (b.superState === "charging") {
        b.superBar = Math.min(30, b.superBar + dt);
        if (b.superBar >= 30) {
          b.superState = "windup";
          b.superTimer = 3.0;
          b.superBar = 0;
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "hit", text: "🌀 ABYSSAL WHIRLPOOL CHARGING (3s)! Sail away, dive deep, or fly high!" });
          }
        }
      } else if (b.superState === "windup") {
        b.superTimer -= dt;
        b.mesh.rotation.y += dt * 4.5;
        if (b.superTimer <= 0) {
          b.superState = "active";
          b.superTimer = 4.5;
          if (b.whirlpool) b.whirlpool.visible = true;
        }
      } else if (b.superState === "active") {
        b.superTimer -= dt;
        b.mesh.rotation.y += dt * 7.5;
        if (b.whirlpool) b.whirlpool.rotation.z += dt * 5.0;
        if (dist < 42 && focus.y < b.wy + 8 && focus.y > b.wy - 8) {
          const pullX = (b.wx - focus.x) / (dist || 1);
          const pullZ = (b.wz - focus.z) / (dist || 1);
          focus.x += pullX * 14 * dt;
          focus.z += pullZ * 14 * dt;
          if (Math.random() < dt * 1.4) this._damagePlayer(6, "🌀 ABYSSAL WHIRLPOOL!", view3d);
        }
        if (b.superTimer <= 0) {
          b.superState = "charging";
          if (b.whirlpool) b.whirlpool.visible = false;
        }
      }
    }

    drawOnMap(canvas, viewState, previewLonLat) {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cw = canvas.width, ch = canvas.height;
      const zoom = (viewState && viewState.zoom) || 1.0;
      const centerU = viewState && viewState.centerU !== undefined ? viewState.centerU : 0.5;
      const centerV = viewState && viewState.centerV !== undefined ? viewState.centerV : 0.5;
      const baseScale = Math.min(cw / 2.0, ch) * 0.94;
      const mapW = baseScale * 2.0 * zoom, mapH = baseScale * zoom;

      const target = this.boss || (previewLonLat ? { lon: previewLonLat.lon, lat: previewLonLat.lat, zoneRadiusDeg: 7.0, isPreview: true } : null);
      if (!target) return;
      let du = (target.lon + 180) / 360 - centerU;
      if (du > 0.5) du -= 1.0;
      if (du < -0.5) du += 1.0;
      const x = cw * 0.5 + du * mapW;
      const y = ch * 0.5 + ((90 - target.lat) / 180 - centerV) * mapH;
      const rx = (target.zoneRadiusDeg / 360) * mapW;
      const ry = (target.zoneRadiusDeg / 180) * mapH;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, Math.max(16 * dpr, rx), Math.max(16 * dpr, ry), 0, 0, Math.PI * 2);
      ctx.fillStyle = target.isPreview ? "rgba(57, 255, 20, 0.18)" : "rgba(34, 197, 94, 0.28)";
      ctx.fill();
      ctx.lineWidth = 2.6 * dpr;
      if (target.isPreview) ctx.setLineDash([8 * dpr, 5 * dpr]);
      ctx.strokeStyle = "#39ff14";
      ctx.stroke();
      ctx.font = `800 ${Math.round(13 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ecfdf5";
      ctx.fillText(target.isPreview ? "🐙 CLICK OCEAN TO SPAWN KRAKEN" : `🐙☢️ LV.2 KRAKEN (${target.hp}/${target.maxHp})`, x, y);
      ctx.restore();
    }

    drawOnCornerMinimap(canvas) {
      if (!canvas || !this.boss) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const x = ((this.boss.lon + 180) / 360) * canvas.width;
      const y = ((90 - this.boss.lat) / 180) * canvas.height;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(57, 255, 20, 0.45)";
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#39ff14";
      ctx.stroke();
      ctx.restore();
    }
  }

  // One-time testing grant (+100,000 coins + 2 Plutonium Cores) — strip after boss testing
  try {
    const GRANT_KEY = "open_world_game_test_grant_kraken_v1";
    if (global.localStorage && !global.localStorage.getItem(GRANT_KEY)) {
      global.localStorage.setItem(GRANT_KEY, "1");
      setTimeout(() => {
        if (DS.coins && DS.coins.add) DS.coins.add(100000, "One-time Kraken test grant (+100,000 🪙)");
        if (DS.inventory && DS.inventory.add) {
          DS.inventory.add("plutonium_core", "🔵 Plutonium Core (Enhance Vehicle or Sell 30,000 🪙)");
          DS.inventory.add("plutonium_core", "🔵 Plutonium Core (Enhance Vehicle or Sell 30,000 🪙)");
        }
      }, 600);
    }
  } catch (_) {}

  DS.KrakenSub3D = createKrakenSub;
  DS.WarshipDeckManager = WarshipDeckManager;
  DS.KrakenBossManager = KrakenBossManager;
})(window);
