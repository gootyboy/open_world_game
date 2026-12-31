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

    update(dt, view3d) {
      if (!view3d || !view3d.airports || !view3d.airports.aircraft) return;
      const list = view3d.airports.aircraft;
      const ships = list.filter((v) => v && !v.destroyed && CARRIER_KINDS.has(v.kind || v.configKind));
      if (!ships.length) return;

      // 1. Auto-dock land vehicles driven onto/beside a warship deck
      for (const lv of list) {
        if (!lv || lv.destroyed || !LAND_KINDS.has(lv.kind || lv.configKind)) continue;
        if (this.docked.has(lv)) continue;
        const p = lv.root && lv.root.position;
        if (!p) continue;
        for (const ship of ships) {
          const sp = ship.root && ship.root.position;
          if (!sp) continue;
          const dist = Math.hypot(p.x - sp.x, p.z - sp.z);
          const dockR = (ship.kind === "carrier_player" ? 13.5 : 10.5);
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
        const deckY = sp.y + (DECK_HEIGHT[ship.kind || ship.configKind] || 2.5);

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
        el.style.opacity = String(Math.min(0.92, alpha));
      }
    }

    _buildKrakenMesh() {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const skinMat = new THREE.MeshStandardMaterial({ color: 0x0b2622, metalness: 0.35, roughness: 0.45 });
      const armorMat = new THREE.MeshStandardMaterial({ color: 0x123b32, metalness: 0.55, roughness: 0.35 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, fog: false });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xa3ff12, fog: false });

      // 1. Massive Bulbous Mantle Head + Armored Dorsal Ridge
      const mantle = new THREE.Mesh(new THREE.SphereGeometry(6.8, 16, 14), skinMat);
      mantle.scale.set(1.0, 1.45, 1.15);
      mantle.position.set(0, 7.2, 0);
      g.add(mantle);

      const crown = new THREE.Mesh(new THREE.ConeGeometry(5.6, 8.5, 8), armorMat);
      crown.position.set(0, 15.8, -0.8);
      crown.rotation.x = -0.18;
      g.add(crown);

      // Glowing radioactive bio-vents along the mantle
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const vent = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), glowMat);
        vent.position.set(Math.sin(ang) * 6.2, 8.5 + (i % 2) * 2.2, Math.cos(ang) * 6.6);
        g.add(vent);
      }

      // Twin fierce glowing neon-green eyes
      for (const sx of [-3.2, 3.2]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 10), eyeMat);
        eye.position.set(sx, 5.2, 5.8);
        g.add(eye);
      }

      // 2. 8 Articulated Multi-Segment Tentacles
      const tentacles = [];
      for (let i = 0; i < 8; i++) {
        const baseAng = (i / 8) * Math.PI * 2;
        const tPivot = new THREE.Group();
        tPivot.position.set(Math.sin(baseAng) * 5.2, 1.8, Math.cos(baseAng) * 5.2);
        tPivot.rotation.y = baseAng;
        for (let seg = 0; seg < 4; seg++) {
          const rTop = 1.35 - seg * 0.28;
          const rBot = 1.65 - seg * 0.30;
          const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 4.4, 8), seg % 2 === 0 ? skinMat : armorMat);
          segMesh.position.set(0, 1.6 + seg * 3.1, 2.2 + seg * 3.2);
          segMesh.rotation.x = 0.72 + seg * 0.14;
          tPivot.add(segMesh);
          const node = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), glowMat);
          node.position.set(0, 1.2 + seg * 3.1, 3.2 + seg * 3.2);
          tPivot.add(node);
        }
        g.add(tPivot);
        tentacles.push({ pivot: tPivot, baseAng, smashing: false });
      }

      // 3. Temporary Radioactive Sea Aura Ring
      const auraRing = new THREE.Mesh(
        new THREE.RingGeometry(12, 58, 40),
        new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.22, side: THREE.DoubleSide, fog: false })
      );
      auraRing.rotation.x = -Math.PI / 2;
      auraRing.position.y = 0.35;
      g.add(auraRing);

      // 4. Whirlpool Super Ring (hidden until 30s Super Attack!)
      const whirlpool = new THREE.Mesh(
        new THREE.TorusGeometry(26, 1.8, 10, 36),
        new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.75, fog: false })
      );
      whirlpool.rotation.x = Math.PI / 2;
      whirlpool.position.y = 0.9;
      whirlpool.visible = false;
      g.add(whirlpool);

      return { root: g, tentacles, auraRing, whirlpool };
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
        zoneRadiusDeg: 7.0,
        hp: 300, maxHp: 300,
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
      const tx = focus.x + Math.sin(yaw) * 42;
      const tz = focus.z + Math.cos(yaw) * 42;
      const inWater = (view3d.sampleFluidInfo && (view3d.sampleFluidInfo(focus.x, focus.z).inFluid || view3d.sampleFluidInfo(tx, tz).inFluid));
      if (!inWater) {
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🌊 Sail into the OCEAN first before dropping Kraken Bait!" });
        }
        return { ok: false, reason: "Must be in the ocean to drop Kraken Bait!" };
      }
      if (DS.inventory && DS.inventory.consume) DS.inventory.consume("kraken_bait");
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
        zoneRadiusDeg: 7.0,
        hp: 300, maxHp: 300,
        engaged: true,
        despawnMs: Date.now() + 60 * 60 * 1000,
        spawned3D: false,
        mesh: null, tentacles: null, auraRing: null, whirlpool: null,
        smashTimer: 4.0, smashState: "idle", smashTargetX: tx, smashTargetZ: tz,
        inkTimer: 6.0, acidTimer: 2.8,
        superBar: 0, superState: "charging", superTimer: 0,
      };
      if (view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "hit",
          text: "🥩☢️ KRAKEN BAIT DROPPED! The Nuclear Abyssal Kraken rises right in front of you!",
        });
      }
      return { ok: true, boss: this.boss };
    }

    clearBoss() {
      if (this.boss && this.boss.mesh) this.group.remove(this.boss.mesh);
      for (const m of this.mines) this.group.remove(m.mesh);
      for (const p of this.projectiles) this.group.remove(p.mesh);
      this.mines = [];
      this.projectiles = [];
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

    _spawnMines(b) {
      const THREE = global.THREE;
      const mineMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35, emissive: 0x16a34a, emissiveIntensity: 0.65 });
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
        const rad = 18 + Math.random() * 36;
        const mx = b.wx + Math.sin(ang) * rad;
        const mz = b.wz + Math.cos(ang) * rad;
        const my = b.wy + (i % 3 === 0 ? -3.2 : 0.35);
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
      // 2. Check Kraken Hitbox
      if (Math.hypot(this.boss.wx - sx, this.boss.wz - sz) < 12.0 + hitRad && Math.abs(sy - (this.boss.wy + 7.5)) < 14.0) {
        this.boss.engaged = true;
        this.boss.hp = Math.max(0, this.boss.hp - (dmg || 1));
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
        this._setInkOverlay(this.inkTimer / 4.5);
      }
      const b = this.boss;
      if (!b || !view3d) return;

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
      if (!b.engaged && dist < 95) {
        b.engaged = true;
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "hit",
            text: "🐙☢️ NUCLEAR ABYSSAL KRAKEN ENGAGED! Dodge tentacles, ink & sea mines! Fast Travel locked.",
          });
        }
      }

      if (!b.spawned3D && dist < tileSpan * 2.5) {
        const built = this._buildKrakenMesh();
        b.mesh = built.root;
        b.tentacles = built.tentacles;
        b.auraRing = built.auraRing;
        b.whirlpool = built.whirlpool;
        const sy = view3d.sampleWorldHeight ? view3d.sampleWorldHeight(b.wx, b.wz) : null;
        b.wy = sy !== null ? sy : (view3d.waterLevel !== undefined ? view3d.waterLevel : 0);
        b.mesh.position.set(b.wx, b.wy, b.wz);
        this.group.add(b.mesh);
        this._spawnMines(b);
        b.spawned3D = true;
      }
      if (!b.spawned3D || !b.engaged) return;

      // Animate Kraken bobbing, tentacles, and pulsing aura
      b.mesh.position.set(b.wx, b.wy + Math.sin(this._time * 1.4) * 0.65, b.wz);
      b.mesh.rotation.y = Math.atan2(focus.x - b.wx, focus.z - b.wz);
      if (b.auraRing) b.auraRing.material.opacity = 0.16 + Math.sin(this._time * 3.2) * 0.08;
      for (let i = 0; i < b.tentacles.length; i++) {
        const t = b.tentacles[i];
        const lift = b.smashState === "windup" && i < 2 ? -0.95 : (b.smashState === "slam" && i < 2 ? 0.55 : Math.sin(this._time * 2.2 + i) * 0.22);
        t.pivot.rotation.x = lift;
      }

      // 1. Temporary Nuclear Sea Aura radiation drain (within 58u)
      if (dist < 58) {
        this._radTick += dt;
        const ac = view3d._activeAircraft;
        const radProof = Boolean(ac && ac.radiationProof);
        if (!radProof && this._radTick >= 2.2) {
          this._radTick = 0;
          if (DS.nukes && DS.nukes.applyExternalRadiation) {
            DS.nukes.applyExternalRadiation(4, view3d);
          } else if (ac && ac.armorHp > 1) {
            ac.armorHp -= 1;
          }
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

      // 3. Tentacle Smash (1.6s windup -> massive 12 HP slam!)
      b.smashTimer -= dt;
      if (b.smashState === "idle" && b.smashTimer <= 0 && dist < 56) {
        b.smashState = "windup";
        b.smashTimer = 1.6;
        b.smashTargetX = focus.x;
        b.smashTargetZ = focus.z;
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🦑 TENTACLE SMASH INCOMING! Dodge sideways or sail away!" });
        }
      } else if (b.smashState === "windup" && b.smashTimer <= 0) {
        b.smashState = "slam";
        b.smashTimer = 0.5;
        if (view3d.warZones) view3d.warZones._spawnExplosion(b.smashTargetX, b.wy + 1.0, b.smashTargetZ, 10, true, view3d, null);
        if (Math.hypot(focus.x - b.smashTargetX, focus.z - b.smashTargetZ) < 11.5 && focus.y < b.wy + 9) {
          this._damagePlayer(12, "🦑 MASSIVE TENTACLE SMASH!", view3d);
        }
      } else if (b.smashState === "slam" && b.smashTimer <= 0) {
        b.smashState = "idle";
        b.smashTimer = 5.2;
      }

      // 4. Radioactive Ink Blast (covers screen for 4.5s) + Anti-Air Acid Spit
      const THREE = global.THREE;
      b.inkTimer -= dt;
      if (b.inkTimer <= 0 && dist < 85) {
        b.inkTimer = 9.0;
        const dx = focus.x - b.wx, dy = (focus.y + 1.2) - (b.wy + 7.5), dz = focus.z - b.wz;
        const len = Math.hypot(dx, dy, dz) || 1;
        const mesh = new THREE.Mesh(this._projGeo, new THREE.MeshBasicMaterial({ color: 0x052e16 }));
        mesh.position.set(b.wx, b.wy + 7.5, b.wz);
        this.group.add(mesh);
        this.projectiles.push({ kind: "ink", mesh, vx: (dx / len) * 44, vy: (dy / len) * 44, vz: (dz / len) * 44, life: 2.6 });
      }
      b.acidTimer -= dt;
      if (b.acidTimer <= 0 && dist < 95 && focus.y > b.wy + 5.5) {
        b.acidTimer = 2.4;
        const dx = focus.x - b.wx, dy = focus.y - (b.wy + 8.5), dz = focus.z - b.wz;
        const len = Math.hypot(dx, dy, dz) || 1;
        const mesh = new THREE.Mesh(this._projGeo, new THREE.MeshBasicMaterial({ color: 0x39ff14 }));
        mesh.position.set(b.wx, b.wy + 8.5, b.wz);
        this.group.add(mesh);
        this.projectiles.push({ kind: "acid", mesh, vx: (dx / len) * 58, vy: (dy / len) * 58, vz: (dz / len) * 58, life: 2.2 });
      }
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.life -= dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const hit = Math.hypot(p.mesh.position.x - focus.x, p.mesh.position.y - focus.y, p.mesh.position.z - focus.z) < 4.5;
        if (hit || p.life <= 0) {
          this.group.remove(p.mesh);
          this.projectiles.splice(i, 1);
          if (hit) {
            if (p.kind === "ink") {
              this.inkTimer = 4.5;
              this._setInkOverlay(0.9);
              if (view3d.warZones && view3d.warZones.onWarAlert) {
                view3d.warZones.onWarAlert({ type: "hit", text: "🖤☢️ RADIOACTIVE INK BLAST! Vision obscured!" });
              }
            } else {
              this._damagePlayer(5, "☢️ KRAKEN ACID SPIT!", view3d);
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

  DS.KrakenSub3D = createKrakenSub;
  DS.WarshipDeckManager = WarshipDeckManager;
  DS.KrakenBossManager = KrakenBossManager;
})(window);
