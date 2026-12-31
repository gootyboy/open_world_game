/**
 * country_war_battle.js
 * Two-Sided Custom Country War Battle Engine:
 * - Both Your Country and the Enemy Country have a 3D Home Base (with sky beacons & live HP bars)
 * - Allied Troops (friendly tanks & jets scaled by your Air Force & Army levels) defend your Home Base
 *   and attack the Enemy Home Base!
 * - Enemy Invaders attack your Home Base while you can defend it OR fly to destroy/capture the Enemy Home Base!
 * - War lasts FOREVER until Victory (Enemy Base destroyed), Defeat (Your Base destroyed or self-nuked),
 *   or you declare Peace!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function getRivalCountryStats(box) {
    if (!box) return { name: "Unknown", power: 50, air: 1, army: 1, navy: 1, baseHp: 12, rewardCoins: 6000 };
    const name = box[0];
    const w = Math.abs((box[2] || 0) - (box[1] || 0));
    const h = Math.abs((box[4] || 0) - (box[3] || 0));
    const area = Math.max(4, w * h);
    const power = Math.max(35, Math.min(350, Math.round(25 + Math.sqrt(area) * 7.5)));
    const tier = Math.max(1, Math.min(5, Math.round(power / 55)));
    const baseHp = Math.max(10, Math.min(40, Math.round(8 + power * 0.085)));
    const rewardCoins = Math.round((power * 140) / 500) * 500;
    return {
      name,
      power,
      air: tier,
      army: tier,
      navy: Math.max(1, Math.min(5, Math.round(tier * 0.9))),
      baseHp,
      rewardCoins,
    };
  }

  class CountryWarBattleManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.active = false;
      this.myBase = null;    // { lon, lat, wx, wy, wz, hp, maxHp, mesh, spawned3D }
      this.enemyBase = null; // { lon, lat, wx, wy, wz, hp, maxHp, mesh, spawned3D }
      this.allies = [];      // [{ mesh, kind, x, y, z, yaw, hp, targetType, fireTimer }]
      this.invaders = [];    // [{ mesh, kind, x, y, z, yaw, hp, fireTimer }]
      this._simTimer = 0;
      this._spawnTimer = 0;
      this._time = 0;
      this._beamGeo = new THREE.CylinderGeometry(0.7, 1.25, 220, 10, 1, true);
    }

    _buildBaseMesh(isFriendly) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const baseColor = isFriendly ? 0x0284c7 : 0xb91c1c;
      const accentColor = isFriendly ? 0x38bdf8 : 0xf87171;
      const wallMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const roofMat = new THREE.MeshLambertMaterial({ color: baseColor });
      const glowMat = new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });

      const bunker = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.2, 7.2), wallMat);
      bunker.position.y = 1.6;
      g.add(bunker);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 7.6), roofMat);
      roof.position.y = 3.4;
      g.add(roof);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 5.0, 8), roofMat);
      tower.position.set(2.2, 4.8, 2.2);
      g.add(tower);
      const beam = new THREE.Mesh(this._beamGeo, glowMat);
      beam.position.y = 110;
      g.add(beam);
      return g;
    }

    _buildUnitMesh(isFriendly, isJet) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({ color: isFriendly ? 0x0ea5e9 : 0xdc2626 });
      const dark = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      if (isJet) {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 2.4), mat));
        g.add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.8), dark));
      } else {
        const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 2.8), mat);
        hull.position.y = 0.4;
        g.add(hull);
        const tur = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 1.1), dark);
        tur.position.y = 0.9;
        g.add(tur);
      }
      return g;
    }

    clearAll() {
      if (this.myBase && this.myBase.mesh) this.group.remove(this.myBase.mesh);
      if (this.enemyBase && this.enemyBase.mesh) this.group.remove(this.enemyBase.mesh);
      for (const u of this.allies) this.group.remove(u.mesh);
      for (const u of this.invaders) this.group.remove(u.mesh);
      this.allies.length = 0;
      this.invaders.length = 0;
      this.myBase = null;
      this.enemyBase = null;
      this.active = false;
    }

    startBattle(country, enemyBox, stats, view3d) {
      this.clearAll();
      if (!country || !enemyBox) return;
      const myPower = DS.customCountry ? DS.customCountry.getPower() : 50;
      const myMaxHp = Math.max(15, Math.min(45, Math.round(12 + myPower * 0.10)));
      const eLon = ((enemyBox[1] || 0) + (enemyBox[2] || 0)) * 0.5;
      const eLat = ((enemyBox[3] || 0) + (enemyBox[4] || 0)) * 0.5;

      this.myBase = {
        name: `${country.name} Home Base`,
        lon: country.center.lon,
        lat: country.center.lat,
        hp: myMaxHp,
        maxHp: myMaxHp,
        wx: 0, wy: 0, wz: 0,
        mesh: null,
        spawned3D: false,
      };
      this.enemyBase = {
        name: `${stats.name} Home Base`,
        lon: eLon,
        lat: eLat,
        hp: stats.baseHp,
        maxHp: stats.baseHp,
        wx: 0, wy: 0, wz: 0,
        mesh: null,
        spawned3D: false,
      };
      this.active = true;
      this._simTimer = 4.0;
      this._spawnTimer = 1.5;
      if (view3d) this.update(0.016, view3d._playerPos, view3d);
    }

    endBattle(outcome, view3d) {
      if (!this.active) return;
      const aw = DS.customCountry && DS.customCountry.activeWar;
      const enemyName = aw ? aw.enemyName : (this.enemyBase ? this.enemyBase.name : "Enemy");
      const reward = aw ? aw.rewardCoins : 5000;

      // End the corresponding war in warZones
      if (view3d && view3d.warZones && Array.isArray(view3d.warZones.wars)) {
        for (let i = view3d.warZones.wars.length - 1; i >= 0; i--) {
          if (view3d.warZones.wars[i].isPlayerCountryWar) view3d.warZones.wars.splice(i, 1);
        }
      }
      if (DS.customCountry) {
        if (outcome === "win" && DS.customCountry.country) {
          DS.customCountry.country.warsWon = (DS.customCountry.country.warsWon || 0) + 1;
          DS.customCountry.save();
          if (DS.coins) DS.coins.add(reward, `Victory over ${enemyName}!`);
        }
        DS.customCountry.activeWar = null;
      }
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        if (outcome === "win") {
          view3d.warZones.onWarAlert({ type: "end", text: `🏆 VICTORY! Captured ${enemyName}'s Home Base (+${reward.toLocaleString()} 🪙)!` });
        } else if (outcome === "lose") {
          view3d.warZones.onWarAlert({ type: "hit", text: `💥 DEFEAT! Your Home Base was captured by ${enemyName}!` });
        } else {
          view3d.warZones.onWarAlert({ type: "end", text: `🕊️ PEACE TREATY SIGNED with ${enemyName}. War ended.` });
        }
      }
      this.clearAll();
    }

    damageEnemyBase(dmg, view3d) {
      if (!this.active || !this.enemyBase) return false;
      this.enemyBase.hp = Math.max(0, this.enemyBase.hp - (dmg || 1));
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "start", text: `🎯 ENEMY HOME BASE HIT! (${this.enemyBase.hp}/${this.enemyBase.maxHp} HP)` });
      }
      if (this.enemyBase.hp <= 0) this.endBattle("win", view3d);
      return true;
    }

    hitAt(sx, sy, sz, hitRad, view3d) {
      if (!this.active) return false;
      if (this.enemyBase && this.enemyBase.spawned3D) {
        if (Math.hypot(this.enemyBase.wx - sx, this.enemyBase.wz - sz) < 6.5 + hitRad && Math.abs(sy - (this.enemyBase.wy + 2.0)) < 6.0) {
          this.damageEnemyBase(1, view3d);
          return true;
        }
      }
      for (let i = this.invaders.length - 1; i >= 0; i--) {
        const u = this.invaders[i];
        if (Math.hypot(u.x - sx, u.y - sy, u.z - sz) < 2.8 + hitRad) {
          u.hp -= 1;
          if (u.hp <= 0) {
            this.group.remove(u.mesh);
            this.invaders.splice(i, 1);
            if (DS.coins) DS.coins.add(100, "Enemy Invader Destroyed!");
          }
          return true;
        }
      }
      return false;
    }

    _syncBase3D(base, isFriendly, focus, rw, tileSpan, worldW, view3d) {
      if (!base) return;
      const bXZ = rw.lonLatToWorldXZ(base.lon, base.lat, tileSpan);
      const wrapIdx = Math.round((focus.x - bXZ.wx) / worldW);
      base.wx = bXZ.wx + wrapIdx * worldW;
      base.wz = bXZ.wz;
      const d = Math.hypot(base.wx - focus.x, base.wz - focus.z);
      if (d < tileSpan * 1.9) {
        if (!base.spawned3D) {
          const hy = view3d.sampleWorldHeight(base.wx, base.wz);
          base.wy = hy !== null ? hy : 2;
          base.mesh = this._buildBaseMesh(isFriendly);
          base.mesh.position.set(base.wx, base.wy, base.wz);
          this.group.add(base.mesh);
          base.spawned3D = true;
        }
      } else if (base.spawned3D && d > tileSpan * 2.5) {
        if (base.mesh) this.group.remove(base.mesh);
        base.mesh = null;
        base.spawned3D = false;
      }
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (!this.active || !focus || !view3d) return;
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return;
      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * tileSpan;

      this._syncBase3D(this.myBase, true, focus, rw, tileSpan, worldW, view3d);
      this._syncBase3D(this.enemyBase, false, focus, rw, tileSpan, worldW, view3d);

      // Background frontline simulation (allies vs enemy invaders fighting around both Home Bases!)
      this._simTimer -= dt;
      if (this._simTimer <= 0) {
        this._simTimer = 6.5;
        const aw = DS.customCountry && DS.customCountry.activeWar;
        const myP = aw ? aw.myPower : 50;
        const enP = aw ? aw.enemyPower : 50;
        const total = Math.max(1, myP + enP);
        if (Math.random() < enP / total * 0.65 && this.myBase) {
          this.myBase.hp = Math.max(0, this.myBase.hp - 1);
          if (this.myBase.hp <= 0) { this.endBattle("lose", view3d); return; }
        }
        if (Math.random() < myP / total * 0.55 && this.enemyBase) {
          this.enemyBase.hp = Math.max(1, this.enemyBase.hp - 1); // Player delivers final blow or allies push!
        }
      }

      // Spawn visible 3D allied defenders & enemy invaders near whichever Home Base the player is visiting!
      this._spawnTimer -= dt;
      if (this._spawnTimer <= 0) {
        this._spawnTimer = 4.5;
        const nearMy = this.myBase && this.myBase.spawned3D;
        const nearEn = this.enemyBase && this.enemyBase.spawned3D;
        const anchor = nearMy ? this.myBase : nearEn ? this.enemyBase : null;
        if (anchor) {
          const maxAllies = Math.min(6, 1 + ((DS.customCountry && DS.customCountry.country && DS.customCountry.country.military) ? (DS.customCountry.country.military.air + DS.customCountry.country.military.army) : 2));
          if (this.allies.length < maxAllies) {
            const isJet = Math.random() < 0.5;
            const ang = Math.random() * Math.PI * 2;
            const x = anchor.wx + Math.cos(ang) * 18, z = anchor.wz + Math.sin(ang) * 18;
            const y = (view3d.sampleWorldHeight(x, z) || anchor.wy) + (isJet ? 12 : 0.3);
            const mesh = this._buildUnitMesh(true, isJet);
            mesh.position.set(x, y, z);
            this.group.add(mesh);
            this.allies.push({ mesh, isJet, x, y, z, ang, hp: 2 });
          }
          if (this.invaders.length < 4) {
            const isJet = Math.random() < 0.45;
            const ang = Math.random() * Math.PI * 2;
            const x = anchor.wx + Math.cos(ang) * 34, z = anchor.wz + Math.sin(ang) * 34;
            const y = (view3d.sampleWorldHeight(x, z) || anchor.wy) + (isJet ? 11 : 0.3);
            const mesh = this._buildUnitMesh(false, isJet);
            mesh.position.set(x, y, z);
            this.group.add(mesh);
            this.invaders.push({ mesh, isJet, x, y, z, ang, hp: 2 });
          }
        }
      }

      // Animate allies orbiting/defending & invaders pushing toward base
      const anchor = (this.myBase && this.myBase.spawned3D) ? this.myBase : (this.enemyBase && this.enemyBase.spawned3D) ? this.enemyBase : null;
      if (anchor) {
        for (const u of this.allies) {
          u.ang += dt * (u.isJet ? 1.1 : 0.45);
          const r = u.isJet ? 22 : 14;
          u.x = anchor.wx + Math.cos(u.ang) * r;
          u.z = anchor.wz + Math.sin(u.ang) * r;
          u.y = (view3d.sampleWorldHeight(u.x, u.z) || anchor.wy) + (u.isJet ? 12 : 0.25);
          u.mesh.position.set(u.x, u.y, u.z);
          u.mesh.rotation.y = -u.ang;
        }
        for (const u of this.invaders) {
          const dx = anchor.wx - u.x, dz = anchor.wz - u.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 9) {
            const spd = u.isJet ? 12 : 5.5;
            u.x += (dx / d) * spd * dt;
            u.z += (dz / d) * spd * dt;
          }
          u.y = (view3d.sampleWorldHeight(u.x, u.z) || anchor.wy) + (u.isJet ? 11 : 0.25);
          u.mesh.position.set(u.x, u.y, u.z);
          u.mesh.rotation.y = Math.atan2(dx, dz);
        }
      }
    }
  }

  DS.getRivalCountryStats = getRivalCountryStats;
  DS.CountryWarBattleManager = CountryWarBattleManager;
})(window);
