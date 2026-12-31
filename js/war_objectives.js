/**
 * war_objectives.js
 * Coin Economy, Enemy Tanks (2 HP), and Enemy Command Bases / Supreme HQ (End Wars Early!):
 * - Persistent Coin HUD (localStorage) + floating +🪙 popups (zero death penalty!)
 * - Enemy Tanks (dark charcoal/red armor, 2 HP) roam war zones & fire tank shells (+75 🪙)
 * - Enemy Command Base (5 HP for 2-country war; 8 HP Supreme HQ for Full World War):
 *   - Hit with Q weapons: +25 🪙/hit + finish bonus (500 🪙 total / 1,500 🪙 Full World War)
 *   - On-foot sabotage (E at bunker door): +1,000 🪙 (2-country) / +2,500 🪙 (Full World War)
 *   - Ends the war immediately & saves all remaining airports in those countries!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const COIN_STORAGE_KEY = "open_world_game_coins_v23";
  try {
    global.localStorage.removeItem("open_world_game_coins_v22");
    global.localStorage.removeItem("open_world_game_grant_50k_v1");
  } catch (_e) {}

  class CoinManager {
    constructor() {
      this.balance = 3000;
      try {
        const raw = global.localStorage.getItem(COIN_STORAGE_KEY);
        if (raw !== null) {
          const saved = Number(raw);
          if (Number.isFinite(saved) && saved >= 0) this.balance = Math.floor(saved);
        } else {
          global.localStorage.setItem(COIN_STORAGE_KEY, String(this.balance));
        }
      } catch (_e) {}
      this._hudEl = null;
      this._countEl = null;
      this._popupEl = null;
      this._popupTimer = null;
      this.onChange = null;
    }

    bindDom(hudEl, countEl, popupEl) {
      this._hudEl = hudEl;
      this._countEl = countEl;
      this._popupEl = popupEl;
      this._syncHud();
    }

    setVisible(vis) {
      if (this._hudEl) this._hudEl.classList.toggle("hidden", !vis);
    }

    _syncHud() {
      if (this._countEl) this._countEl.textContent = this.balance.toLocaleString();
      if (this.onChange) this.onChange(this.balance);
    }

    add(amount, reason = "") {
      const pts = Math.max(0, Math.round(amount || 0));
      if (pts <= 0) return;
      this.balance += pts;
      try { global.localStorage.setItem(COIN_STORAGE_KEY, String(this.balance)); } catch (_e) {}
      this._syncHud();
      if (this._popupEl) {
        this._popupEl.textContent = reason ? `+${pts.toLocaleString()} 🪙 · ${reason}` : `+${pts.toLocaleString()} 🪙`;
        this._popupEl.classList.remove("hidden");
        clearTimeout(this._popupTimer);
        this._popupTimer = setTimeout(() => {
          if (this._popupEl) this._popupEl.classList.add("hidden");
        }, 2800);
      }
    }

    spend(amount, reason = "") {
      const cost = Math.max(0, Math.round(amount || 0));
      if (cost <= 0 || this.balance < cost) return false;
      this.balance -= cost;
      try { global.localStorage.setItem(COIN_STORAGE_KEY, String(this.balance)); } catch (_e) {}
      this._syncHud();
      if (this._popupEl) {
        this._popupEl.textContent = reason ? `-${cost.toLocaleString()} 🪙 · ${reason}` : `-${cost.toLocaleString()} 🪙`;
        this._popupEl.classList.remove("hidden");
        clearTimeout(this._popupTimer);
        this._popupTimer = setTimeout(() => {
          if (this._popupEl) this._popupEl.classList.add("hidden");
        }, 2800);
      }
      return true;
    }
  }

  DS.coins = new CoinManager();

  class WarObjectivesManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.enemyTanks = [];   // [{ mesh, turret, x, y, z, yaw, hp, maxHp, fireTimer, moveTimer }]
      this.tankShells = [];   // [{ mesh, vx, vy, vz, life }]
      this.commandBases = new Map(); // warId -> { warId, isSupreme, lon, lat, wx, wy, wz, hp, maxHp, mesh, radar, beacon, spawned3D }

      this._time = 0;
      this._tankSpawnTimer = 4.0;
      this._survivalTimer = 0;

      this._sphereGeo = new THREE.SphereGeometry(0.42, 8, 6);
      this._beamGeo = new THREE.CylinderGeometry(0.75, 1.35, 220, 12, 1, true);
    }

    _buildEnemyTankMesh(scale) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
      const redMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
      const treadMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });

      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 3.8), darkMat);
      hull.position.set(0, 0.62, 0);
      g.add(hull);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 1.2), redMat);
      stripe.position.set(0, 0.75, 0.4);
      g.add(stripe);
      for (const sx of [-1.08, 1.08]) {
        const tread = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 4.05), treadMat);
        tread.position.set(sx, 0.36, 0);
        g.add(tread);
      }
      const turret = new THREE.Group();
      turret.position.set(0, 1.18, -0.1);
      turret.add(new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 1.85), darkMat));
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 8), treadMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.04, 2.25);
      turret.add(barrel);
      const beacon = new THREE.Mesh(this._sphereGeo, redMat);
      beacon.scale.setScalar(0.65);
      beacon.position.set(0, 0.55, 0);
      turret.add(beacon);
      g.add(turret);
      g.scale.setScalar(scale);
      return { g, turret };
    }

    _buildCommandBaseMesh(isSupreme, scale) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const bunkerMat = new THREE.MeshLambertMaterial({ color: isSupreme ? 0x3b0764 : 0x334155 });
      const wallMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const accentMat = new THREE.MeshBasicMaterial({ color: isSupreme ? 0xf43f5e : 0xa855f7 });
      const siloMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });

      const s = isSupreme ? scale * 1.35 : scale;
      // Foundation & fortified command bunker
      const slab = new THREE.Mesh(new THREE.BoxGeometry(11.0 * s, 4.0 * s, 11.0 * s), wallMat);
      slab.position.set(0, -2.0 * s, 0);
      g.add(slab);
      const bunker = new THREE.Mesh(new THREE.BoxGeometry(7.2 * s, 2.8 * s, 6.2 * s), bunkerMat);
      bunker.position.set(0, 1.4 * s, 0);
      g.add(bunker);
      // Glowing sabotage door on front
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.6 * s, 1.8 * s, 0.25 * s), accentMat);
      door.position.set(0, 0.9 * s, 3.12 * s);
      g.add(door);
      // Twin missile silos
      for (const sx of [-4.0 * s, 4.0 * s]) {
        const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.0 * s, 1.15 * s, 3.4 * s, 10), siloMat);
        silo.position.set(sx, 1.7 * s, -2.0 * s);
        g.add(silo);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.9 * s, 1.4 * s, 8), accentMat);
        cap.position.set(sx, 4.1 * s, -2.0 * s);
        g.add(cap);
      }
      // Rotating radar dish on bunker roof
      const radar = new THREE.Group();
      radar.position.set(0, 3.4 * s, -0.5 * s);
      radar.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.28 * s, 1.2 * s, 8), wallMat));
      const dish = new THREE.Mesh(new THREE.BoxGeometry(2.6 * s, 0.9 * s, 0.25 * s), accentMat);
      dish.position.set(0, 0.7 * s, 0);
      radar.add(dish);
      g.add(radar);

      // Tall pulsing PURPLE/CRIMSON sky beacon visible from afar!
      const beam = new THREE.Mesh(
        this._beamGeo,
        new THREE.MeshBasicMaterial({
          color: isSupreme ? 0xf43f5e : 0xa855f7,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        })
      );
      beam.position.set(0, 110, 0);
      g.add(beam);

      return { g, radar, beam };
    }

    _ensureCommandBaseForWar(war, view3d) {
      if (this.commandBases.has(war.id)) return;
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return;
      rw._ensureBaked();

      // Pick a solid land coordinate inside the warring country (or central continent for Supreme HQ)
      let lon = war.centerA ? war.centerA.lon : 15;
      let lat = war.centerA ? war.centerA.lat : 30;
      if (war.isFullWorldWar) {
        // Place Supreme HQ in a non-nuked central land spot!
        const allSpots = [[12.5, 48.0], [45.0, 29.0], [-98.0, 39.0], [78.0, 24.0], [106.0, 34.0], [134.0, -25.0], [90.0, 60.0]];
        const safeSpots = DS.isLonLatInNukedZone ? allSpots.filter((s) => !DS.isLonLatInNukedZone(s[0], s[1])) : allSpots;
        const pool = safeSpots.length > 0 ? safeSpots : allSpots;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        lon = pick[0]; lat = pick[1];
      } else {
        // Verify solid land near centerA (or centerB)
        for (const c of [war.centerA, war.centerB]) {
          if (!c) continue;
          const u = (((c.lon + 180) / 360) % 1 + 1) % 1;
          const v = Math.max(0.01, Math.min(0.99, (90 - c.lat) / 180));
          if (rw._sampleGrid(rw.earthHeight, u, v) >= 0.32) { lon = c.lon; lat = c.lat; break; }
        }
      }

      const maxHp = war.isFullWorldWar ? 8 : 5;
      this.commandBases.set(war.id, {
        warId: war.id,
        isSupreme: Boolean(war.isFullWorldWar),
        label: war.isFullWorldWar ? "Supreme World HQ" : `${war.a} Command Base`,
        lon,
        lat,
        wx: 0,
        wy: 0,
        wz: 0,
        hp: maxHp,
        maxHp,
        mesh: null,
        radar: null,
        beam: null,
        spawned3D: false,
      });
    }

    _spawnEnemyTank(focus, view3d) {
      if (this.enemyTanks.length >= 3) return;
      for (let attempt = 0; attempt < 8; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 16.0 + Math.random() * 24.0;
        const tx = focus.x + Math.cos(ang) * dist;
        const tz = focus.z + Math.sin(ang) * dist;
        const ty = view3d.sampleWorldHeight(tx, tz);
        if (ty === null || view3d.sampleFluidInfo(tx, tz).inFluid) continue;

        const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
        const sc = Math.max(0.32, Math.min(0.95, pScale * 2.1));
        const { g, turret } = this._buildEnemyTankMesh(sc);
        g.position.set(tx, ty + 0.08, tz);
        const yaw = Math.random() * Math.PI * 2;
        g.rotation.y = yaw;
        this.group.add(g);

        this.enemyTanks.push({
          mesh: g,
          turret,
          x: tx,
          y: ty + 0.08,
          z: tz,
          yaw,
          hp: 2,
          maxHp: 2,
          fireTimer: 1.8 + Math.random() * 1.6,
        });
        break;
      }
    }

    hitEnemyTank(tank, view3d) {
      if (!tank) return;
      tank.hp -= 1;
      if (tank.hp > 0) {
        if (view3d.warZones) view3d.warZones._spawnExplosion(tank.x, tank.y + 0.8, tank.z, 2.2, true, view3d, null);
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "start", text: "💥 Enemy Tank Hit! (1/2 HP left)" });
        }
        return;
      }
      this.group.remove(tank.mesh);
      const idx = this.enemyTanks.indexOf(tank);
      if (idx >= 0) this.enemyTanks.splice(idx, 1);
      if (view3d.warZones) view3d.warZones._spawnExplosion(tank.x, tank.y + 0.6, tank.z, 5.2, false, view3d, null);
      DS.coins.add(75, "Enemy Tank Destroyed!");
    }

    _endWarByCommandBase(base, byOnFoot, view3d) {
      if (base.mesh) this.group.remove(base.mesh);
      this.commandBases.delete(base.warId);

      // End the war immediately!
      let warLabel = base.label;
      if (view3d.warZones) {
        const wIdx = view3d.warZones.wars.findIndex((w) => w.id === base.warId);
        if (wIdx >= 0) {
          const w = view3d.warZones.wars.splice(wIdx, 1)[0];
          warLabel = w.isFullWorldWar ? "FULL WORLD WAR" : `${w.a} vs. ${w.b}`;
        }
        view3d.warZones._spawnExplosion(base.wx, base.wy + 1.2, base.wz, 9.5, false, view3d, null);
        if (view3d.warZones.onZoneStatus) view3d.warZones.onZoneStatus(null);
      }

      const bonus = base.isSupreme
        ? (byOnFoot ? 2500 : 1300)
        : (byOnFoot ? 1000 : 375);
      const method = byOnFoot ? "On-Foot Sabotage!" : "Command Base Destroyed!";
      DS.coins.add(bonus, `${method} Ended ${warLabel}`);

      if (view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: `🕊️ PEACEKEEPER VICTORY! ${warLabel} ENDED EARLY! (+${bonus.toLocaleString()} 🪙)`,
        });
      }
    }

    hitCommandBase(base, view3d) {
      if (!base) return;
      base.hp -= 1;
      DS.coins.add(25, `${base.label} Hit (${Math.max(0, base.hp)}/${base.maxHp} HP)`);
      if (view3d.warZones) view3d.warZones._spawnExplosion(base.wx, base.wy + 2.0, base.wz, 4.0, true, view3d, null);
      if (base.hp <= 0) {
        this._endWarByCommandBase(base, false, view3d);
      }
    }

    findNearbyCommandBaseForSabotage(playerPos) {
      if (!playerPos) return null;
      for (const base of this.commandBases.values()) {
        if (!base.spawned3D) continue;
        if (Math.hypot(base.wx - playerPos.x, base.wz - playerPos.z) < 10.5) {
          return base;
        }
      }
      return null;
    }

    trySabotageNearby(view3d) {
      if (!view3d || view3d._activeAircraft || !view3d._playerPos) return false;
      const base = this.findNearbyCommandBaseForSabotage(view3d._playerPos);
      if (!base) return false;
      this._endWarByCommandBase(base, true, view3d);
      return true;
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (!focus || !view3d || !view3d.warZones || !view3d.warZones.enabled) return;

      const wars = view3d.warZones.wars || [];
      const activeIds = new Set(wars.map((w) => w.id));

      // Remove command bases for wars that expired naturally
      for (const [id, base] of this.commandBases.entries()) {
        if (!activeIds.has(id)) {
          if (base.mesh) this.group.remove(base.mesh);
          this.commandBases.delete(id);
        }
      }

      // Ensure every active war has a Command Base / Supreme HQ & stream its 3D bunker when near!
      const rw = DS.REAL_WORLD_BIOME;
      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw ? rw.worldChunksX : 128) * tileSpan;
      for (const war of wars) {
        this._ensureCommandBaseForWar(war, view3d);
      }

      for (const base of this.commandBases.values()) {
        if (!rw) continue;
        const p = rw.lonLatToWorldXZ(base.lon, base.lat, tileSpan);
        const wrapIdx = Math.round((focus.x - p.wx) / worldW);
        const bx = p.wx + wrapIdx * worldW;
        const bz = p.wz;
        const dist = Math.hypot(bx - focus.x, bz - focus.z);

        if (dist < tileSpan * 1.8) {
          if (!base.spawned3D) {
            const by = view3d.sampleWorldHeight(bx, bz);
            if (by !== null) {
              const sc = Math.max(0.55, Math.min(1.4, (view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575) * 4.5));
              const built = this._buildCommandBaseMesh(base.isSupreme, sc);
              built.g.position.set(bx, by + 0.1, bz);
              this.group.add(built.g);
              base.wx = bx; base.wy = by + 0.1; base.wz = bz;
              base.mesh = built.g; base.radar = built.radar; base.beam = built.beam;
              base.spawned3D = true;
            }
          } else {
            if (base.radar) base.radar.rotation.y += dt * 1.6;
            if (base.beam) base.beam.material.opacity = 0.35 + 0.20 * Math.sin(this._time * 4.5);
          }
        } else if (base.spawned3D && dist > tileSpan * 2.8) {
          if (base.mesh) this.group.remove(base.mesh);
          base.mesh = null; base.radar = null; base.beam = null;
          base.spawned3D = false;
        }
      }

      // On-foot sabotage prompt when standing near a Command Base
      if (!view3d._activeAircraft && view3d._playerPos && view3d._setFlightPrompt) {
        const nearBase = this.findNearbyCommandBaseForSabotage(view3d._playerPos);
        if (nearBase) {
          const reward = nearBase.isSupreme ? "2,500" : "1,000";
          view3d._setFlightPrompt(`🎯 Press E to Sabotage ${nearBase.label} & End War Early (+${reward} 🪙)`);
        }
      }

      // War Zone survival coin drip (+20 🪙 every 30s) & Enemy Tank spawning/combat
      const activeWar = view3d.warZones.getWarAtWorldXZ(focus.x, focus.z, tileSpan);
      if (activeWar) {
        this._survivalTimer += dt;
        if (this._survivalTimer >= 30.0) {
          this._survivalTimer = 0;
          DS.coins.add(20, "War Zone Survival");
        }
        this._tankSpawnTimer -= dt;
        if (this._tankSpawnTimer <= 0) {
          const tMult = activeWar.isFullWorldWar ? 1.0 : 5.0;
          this._tankSpawnTimer = (5.5 + Math.random() * 4.0) * tMult;
          this._spawnEnemyTank(focus, view3d);
        }
      } else {
        this._survivalTimer = 0;
      }

      // Update roaming Enemy Tanks & their shell attacks
      const pPos = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;
      for (let i = this.enemyTanks.length - 1; i >= 0; i--) {
        const t = this.enemyTanks[i];
        const dist = Math.hypot(t.x - focus.x, t.z - focus.z);
        if (!activeWar || dist > tileSpan * 1.6) {
          this.group.remove(t.mesh);
          this.enemyTanks.splice(i, 1);
          continue;
        }
        // Slowly crawl toward player while keeping distance
        if (pPos && dist > 10.0) {
          const wantYaw = Math.atan2(pPos.x - t.x, pPos.z - t.z);
          t.yaw += Math.sin(wantYaw - t.yaw) * Math.min(1, dt * 1.5);
          const nx = t.x + Math.sin(t.yaw) * 3.4 * dt;
          const nz = t.z + Math.cos(t.yaw) * 3.4 * dt;
          const ny = view3d.sampleWorldHeight(nx, nz);
          if (ny !== null && !view3d.sampleFluidInfo(nx, nz).inFluid) {
            t.x = nx; t.y = ny + 0.08; t.z = nz;
            t.mesh.position.set(t.x, t.y, t.z);
            t.mesh.rotation.y = t.yaw;
          }
        }
        // Aim turret & fire shells at player
        if (pPos && dist < 44.0) {
          const aimYaw = Math.atan2(pPos.x - t.x, pPos.z - t.z) - t.yaw;
          t.turret.rotation.y = aimYaw;
          t.fireTimer -= dt;
          if (t.fireTimer <= 0) {
            t.fireTimer = 2.6 + Math.random() * 1.6;
            const THREE = global.THREE;
            const sh = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xff5500 }));
            sh.position.set(t.x, t.y + 1.1, t.z);
            this.group.add(sh);
            const ddx = pPos.x - t.x, ddy = (pPos.y + 0.4) - (t.y + 1.1), ddz = pPos.z - t.z;
            const len = Math.hypot(ddx, ddy, ddz) || 1;
            const spd = 34.0;
            this.tankShells.push({ mesh: sh, vx: (ddx / len) * spd, vy: (ddy / len) * spd, vz: (ddz / len) * spd, life: 2.2 });
          }
        }
      }

      // Update enemy tank shells
      for (let i = this.tankShells.length - 1; i >= 0; i--) {
        const s = this.tankShells[i];
        s.life -= dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        const surfY = view3d.sampleRenderedSurfaceY(s.mesh.position.x, s.mesh.position.z);
        const hitPlayer = pPos && Math.hypot(s.mesh.position.x - pPos.x, s.mesh.position.y - pPos.y, s.mesh.position.z - pPos.z) < 3.2;
        if (hitPlayer || s.life <= 0 || (surfY !== null && s.mesh.position.y <= surfY)) {
          const ex = s.mesh.position;
          this.group.remove(s.mesh);
          this.tankShells.splice(i, 1);
          if (view3d.warZones) view3d.warZones._spawnExplosion(ex.x, ex.y, ex.z, 3.8, false, view3d, activeWar);
        }
      }
    }
  }

  DS.WarObjectivesManager = WarObjectivesManager;
})(window);
