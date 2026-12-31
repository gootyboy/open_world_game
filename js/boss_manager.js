/**
 * boss_manager.js
 * Level 1 Earth Boss — 💀 Omega Laser Tank (Land Boss):
 * - Spawns randomly every 12 minutes on dry land OR on-demand via "💀 Spawn Lv.1 Boss" on the Earth map
 * - Waits 5:00 in its marked red Boss Zone with ZERO off-screen destruction to cities/airports
 * - Entering its zone locks in the fight forever (blocks Fast Travel; chases you on dry land only,
 *   stops at coastlines, blasts you with Crimson Laser + Siege Shells within 65 units!)
 * - "🏳️ Retreat (-10,000 🪙)" button lets you disengage at any time
 * - Custom Country allied jets & tanks automatically deploy to help you fight!
 * - Victory awards +50,000 🪙 & permanently unlocks 🔴 Omega Laser Tank in Inventory!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  class PlayerLaserTank3D {
    constructor(scene, id, hubKey) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.hubKey = hubKey;
      this.type = "tank";
      this.kind = "laser_tank";
      this.label = "Omega Laser Tank";
      this.isMilitary = true;
      this.hasWeapons = true;
      this.weaponDamage = 6;
      this.maxMph = 300;
      this.maxSpeed = 62;
      this.maxArmorHp = 35;
      this.armorHp = 35;
      this.scale = 1.0;
      this.yaw = 0;
      this.speed = 0;
      this.velY = 0;
      this.onGround = true;
      this.speedFrozen = false;
      this.movedByPlayer = true;

      this.root = new THREE.Group();
      const bodyMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
      const crimsonMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.05, 5.2), bodyMat);
      hull.position.y = 0.72;
      this.root.add(hull);
      const turret = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.82, 2.5), bodyMat);
      turret.position.set(0, 1.55, -0.2);
      this.root.add(turret);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.8, 10), crimsonMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 1.62, 2.1);
      this.root.add(barrel);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), crimsonMat);
      core.position.set(0, 2.05, -0.2);
      this.root.add(core);
      this.scene.add(this.root);
    }
    setScale(s) { this.scale = s; this.root.scale.setScalar(s); }
    setFirstPersonView() {}
    dispose() { this.scene.remove(this.root); }
  }

  class BossManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.boss = null; // { level, name, lon, lat, wx, wy, wz, yaw, hp, maxHp, engaged, despawnMs, mesh, turret, laserBeam, spawned3D, chargeTimer, fireTimer, shellTimer }
      this.allies = [];
      this.minions = []; // Mini-Cyber Rovers deployed from the Boss!
      this.shells = [];
      this._autoSpawnTimer = 12 * 60; // 12 minutes natural random spawn
      this._time = 0;
      this._allyTick = 0;
      this._minionSpawnTimer = 3.0;
      this._beamGeo = new THREE.CylinderGeometry(0.9, 1.5, 240, 12, 1, true);
      this._laserGeo = new THREE.CylinderGeometry(0.32, 0.32, 1, 8);
      this._laserGeo.rotateX(Math.PI / 2);
      this._laserGeo.translate(0, 0, 0.5);
      this._shellGeo = new THREE.SphereGeometry(0.55, 8, 6);
    }

    isEngaged() {
      return Boolean(this.boss && this.boss.engaged);
    }

    _buildBossMesh() {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x090d16 });
      const plateMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const redGlow = new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false });

      // Colossal 3.5x Dreadnought Tank Hull & Tracks
      const hull = new THREE.Mesh(new THREE.BoxGeometry(7.8, 2.8, 12.6), darkMat);
      hull.position.y = 1.8;
      g.add(hull);
      for (const sx of [-4.4, 4.4]) {
        const tread = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.0, 13.4), plateMat);
        tread.position.set(sx, 1.1, 0);
        g.add(tread);
      }

      // Rotating Laser Turret + Crimson Reactor Core
      const turret = new THREE.Group();
      turret.position.set(0, 3.8, -0.4);
      turret.add(new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.2, 6.4), plateMat));
      const core = new THREE.Mesh(new THREE.SphereGeometry(1.35, 14, 10), redGlow);
      core.position.set(0, 1.4, -0.5);
      turret.add(core);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 9.5, 12), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.2, 6.0);
      turret.add(barrel);
      const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), redGlow);
      emitter.position.set(0, 0.2, 10.8);
      turret.add(emitter);

      // Dynamic Sweeping Crimson Laser Beam (angled from turret emitter down to ground!)
      const laserBeam = new THREE.Mesh(
        this._laserGeo,
        new THREE.MeshBasicMaterial({ color: 0xff1e42, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, fog: false })
      );
      laserBeam.position.set(0, 0.2, 10.8);
      laserBeam.rotation.x = 0.08;
      laserBeam.visible = false;
      turret.add(laserBeam);
      g.add(turret);

      // Sweeping Ground Scorch Plasma Ring (from emitter down to ground across full circle!)
      const sweepRing = new THREE.Mesh(
        new THREE.RingGeometry(4.0, 62.0, 36),
        new THREE.MeshBasicMaterial({ color: 0xff1e42, transparent: true, opacity: 0.22, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
      );
      sweepRing.rotation.x = -Math.PI / 2;
      sweepRing.position.y = 0.45;
      sweepRing.visible = false;
      g.add(sweepRing);

      // Tall Pulsing Red Sky Beacon
      const beacon = new THREE.Mesh(
        this._beamGeo,
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      beacon.position.y = 120;
      g.add(beacon);

      return { g, turret, laserBeam, sweepRing };
    }

    _buildMiniRoverMesh() {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 3.8), new THREE.MeshLambertMaterial({ color: 0x111827 }));
      body.position.y = 0.65;
      g.add(body);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 3.2), new THREE.MeshBasicMaterial({ color: 0xff1e42 }));
      stripe.position.y = 1.05;
      g.add(stripe);
      return g;
    }

    clearBoss() {
      if (this.boss && this.boss.mesh) this.group.remove(this.boss.mesh);
      for (const a of this.allies) this.group.remove(a.mesh);
      for (const m of this.minions) this.group.remove(m.mesh);
      for (const s of this.shells) this.group.remove(s.mesh);
      this.allies.length = 0;
      this.minions.length = 0;
      this.shells.length = 0;
      this.boss = null;
    }

    spawnLevel1Boss(view3d) {
      if (this.boss) return { ok: false, reason: "Level 1 Boss is already active on Earth!" };
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return { ok: false, reason: "World not loaded" };
      rw._ensureBaked();

      // Pick a dry-land location outside active Nuclear Wastelands!
      let lon = 10, lat = 45, regionName = "Europe";
      for (let att = 0; att < 60; att++) {
        const cLon = -150 + Math.random() * 300;
        const cLat = -45 + Math.random() * 110;
        const u = (((cLon + 180) / 360) % 1 + 1) % 1;
        const v = Math.max(0.02, Math.min(0.98, (90 - cLat) / 180));
        if (rw._sampleGrid(rw.earthHeight, u, v) < 0.34) continue;
        if (view3d && view3d.nukes && view3d.nukes.isLonLatWasteland(cLon, cLat)) continue;
        lon = Number(cLon.toFixed(1));
        lat = Number(cLat.toFixed(1));
        if (view3d && view3d.warZones && view3d.warZones.findCountryBoxAtLonLat) {
          const box = view3d.warZones.findCountryBoxAtLonLat(lon, lat);
          regionName = box ? box[0] : (rw.describeLocation ? rw.describeLocation(lon, lat) : "Earth");
        }
        break;
      }

      this.boss = {
        level: 1,
        name: "Omega Laser Tank",
        regionName,
        lon,
        lat,
        zoneRadiusDeg: 10.0,
        wx: 0, wy: 0, wz: 0,
        yaw: 0,
        hp: 180,
        maxHp: 180,
        engaged: false,
        despawnMs: Date.now() + 5 * 60 * 1000, // 5-minute wait window before leaving!
        mesh: null,
        turret: null,
        laserBeam: null,
        sweepRing: null,
        spawned3D: false,
        laserState: "idle", // "idle" | "charging" | "firing"
        laserTimer: 2.5,
        laserHitTick: 0,
        sweepAng: 0,
        shellTimer: 2.5,
      };
      this._autoSpawnTimer = 12 * 60;
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "hit",
          text: `💀 LEVEL 1 BOSS SPOTTED in ${regionName}! Enter its red zone within 5:00 to fight for +50,000 🪙 & the Omega Laser Tank!`,
        });
      }
      return { ok: true, boss: this.boss };
    }

    retreat(view3d) {
      if (!this.boss || !this.boss.engaged) return false;
      const penalty = DS.coins ? Math.min(10000, DS.coins.balance) : 0;
      if (penalty > 0 && DS.coins) DS.coins.spend(penalty, "Retreated from Lv.1 Boss");
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "start",
          text: `🏳️ RETREATED! Lost ${penalty.toLocaleString()} 🪙 — Omega Laser Tank has departed.`,
        });
      }
      this.clearBoss();
      return true;
    }

    hitBossAt(sx, sy, sz, hitRad, dmg, view3d) {
      if (!this.boss || !this.boss.spawned3D) return false;
      for (let i = this.minions.length - 1; i >= 0; i--) {
        const m = this.minions[i];
        if (Math.hypot(m.x - sx, m.z - sz) < 3.0 + hitRad && Math.abs(sy - (m.y + 0.8)) < 3.5) {
          m.hp -= (dmg || 1);
          if (m.hp <= 0) {
            this.group.remove(m.mesh);
            this.minions.splice(i, 1);
            if (view3d && view3d.warZones) view3d.warZones._spawnExplosion(m.x, m.y + 0.8, m.z, 5, true, view3d, null);
            if (DS.coins) DS.coins.add(200, "Mini-Cyber Rover Destroyed!");
          }
          return true;
        }
      }
      if (Math.hypot(this.boss.wx - sx, this.boss.wz - sz) < 7.5 + hitRad && Math.abs(sy - (this.boss.wy + 2.8)) < 6.5) {
        this.boss.engaged = true;
        this.boss.hp = Math.max(0, this.boss.hp - (dmg || 1));
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "start", text: `💥 OMEGA LASER TANK HIT! (${this.boss.hp}/${this.boss.maxHp} HP)` });
        }
        if (this.boss.hp <= 0) {
          if (view3d && view3d.warZones) view3d.warZones._spawnExplosion(this.boss.wx, this.boss.wy + 3, this.boss.wz, 14, true, view3d, null);
          if (DS.coins) DS.coins.add(50000, "Defeated Lv.1 Boss: Omega Laser Tank!");
          if (DS.inventory) DS.inventory.add("laser_tank", "Omega Laser Tank (300 MPH · 35 HP · 6× Laser)");
          if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({
              type: "end",
              text: "🏆 LEVEL 1 BOSS DEFEATED! +50,000 🪙 & 🔴 Omega Laser Tank unlocked in Inventory!",
            });
          }
          this.clearBoss();
        }
        return true;
      }
      return false;
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (!focus || !view3d) return;
      if (!this.boss) {
        this._autoSpawnTimer -= dt;
        if (this._autoSpawnTimer <= 0) this.spawnLevel1Boss(view3d);
        return;
      }

      const b = this.boss;
      // If NOT engaged yet and 5:00 wait window expired -> Boss leaves peacefully!
      if (!b.engaged && Date.now() >= b.despawnMs) {
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "end", text: "💀 Level 1 Boss (Omega Laser Tank) left after 5:00 without being challenged." });
        }
        this.clearBoss();
        return;
      }

      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return;
      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * tileSpan;

      if (!b.spawned3D) {
        const base = rw.lonLatToWorldXZ(b.lon, b.lat, tileSpan);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        b.wx = base.wx + wrapIdx * worldW;
        b.wz = base.wz;
      }

      const distToPlayer = Math.hypot(b.wx - focus.x, b.wz - focus.z);
      // Entering its marked zone (85 world units) locks in the fight forever!
      if (!b.engaged && distToPlayer < 85) {
        b.engaged = true;
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "hit",
            text: "💀 BOSS FIGHT LOCKED IN! Fast Travel disabled — defeat the Omega Laser Tank or click Retreat!",
          });
        }
      }

      // Stream 3D Boss mesh in/out
      if (distToPlayer < tileSpan * 2.2) {
        if (!b.spawned3D) {
          const hy = view3d.sampleWorldHeight(b.wx, b.wz);
          b.wy = hy !== null ? hy : 2;
          const built = this._buildBossMesh();
          b.mesh = built.g; b.turret = built.turret; b.laserBeam = built.laserBeam; b.sweepRing = built.sweepRing;
          b.mesh.position.set(b.wx, b.wy, b.wz);
          this.group.add(b.mesh);
          b.spawned3D = true;
        }
      } else if (b.spawned3D && !b.engaged && distToPlayer > tileSpan * 2.6) {
        this.group.remove(b.mesh);
        b.mesh = null; b.spawned3D = false;
      }

      if (!b.engaged || !b.spawned3D) return;

      // 1. Land-Only Pursuit: chases player on dry land, stops cleanly at coastlines!
      const dx = focus.x - b.wx;
      const dz = focus.z - b.wz;
      const d = Math.hypot(dx, dz) || 1;
      const targetYaw = Math.atan2(dx, dz);
      if (d > 14 && d < 260) {
        const step = 11.5 * dt;
        const nx = b.wx + (dx / d) * step;
        const nz = b.wz + (dz / d) * step;
        const inWater = view3d.sampleFluidInfo && view3d.sampleFluidInfo(nx, nz).inFluid;
        if (!inWater) {
          const nh = view3d.sampleWorldHeight(nx, nz);
          if (nh !== null) {
            b.wx = nx; b.wz = nz; b.wy = nh;
            b.yaw = targetYaw;
            // Update map lon/lat as boss chases you across land!
            const ll = rw.worldXZToLonLat(b.wx, b.wz, tileSpan);
            b.lon = ll.lon; b.lat = ll.lat;
          }
        }
      }
      b.mesh.position.set(b.wx, b.wy, b.wz);
      b.mesh.rotation.y = b.yaw;
      if (b.turret && b.laserState !== "firing") b.turret.rotation.y = targetYaw - b.yaw;

      // 2. 360° Sweeping Ground-to-Emitter Crimson Laser Attack (hits everything in its ground circle within 65 units!)
      b.laserTimer -= dt;
      if (b.laserState === "idle" && b.laserTimer <= 0 && d <= 65) {
        b.laserState = "charging";
        b.laserTimer = 1.4;
        b.sweepAng = targetYaw - b.yaw;
        if (b.laserBeam) { b.laserBeam.visible = true; b.laserBeam.scale.set(0.4, 0.4, 62); }
        if (b.sweepRing) { b.sweepRing.visible = true; b.sweepRing.material.opacity = 0.14; }
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "start", text: "🔴 360° OMEGA LASER SWEEP CHARGING! Get out of the red circle!" });
        }
      } else if (b.laserState === "charging") {
        if (b.laserBeam) b.laserBeam.scale.set(0.55, 0.55, 62);
        if (b.sweepRing) b.sweepRing.material.opacity = 0.12 + 0.12 * Math.sin(this._time * 16);
        if (b.laserTimer <= 0) {
          b.laserState = "firing";
          b.laserTimer = 2.2;
          b.laserHitTick = 0;
          if (b.laserBeam) b.laserBeam.scale.set(2.8, 2.8, 64);
          if (b.sweepRing) b.sweepRing.material.opacity = 0.34;
        }
      } else if (b.laserState === "firing") {
        // Sweep the turret & laser beam in a full 360° circle angled down to the ground!
        b.sweepAng += dt * Math.PI * 1.45;
        if (b.turret) b.turret.rotation.y = b.sweepAng;
        if (b.laserBeam) {
          b.laserBeam.rotation.x = 0.06 + 0.04 * Math.sin(this._time * 10);
          b.laserBeam.scale.set(2.6, 2.6, 64);
        }
        b.laserHitTick -= dt;
        if (b.laserHitTick <= 0 && d <= 65) {
          b.laserHitTick = 0.55;
          const ac = view3d._activeAircraft;
          if (ac && ac.armorHp > 3) {
            ac.armorHp -= 3;
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({ type: "hit", text: `🔴 OMEGA LASER SWEEP HIT! ${ac.label} (${ac.armorHp}/${ac.maxArmorHp} HP)` });
            }
          } else if (view3d.warZones && view3d.warZones._applyPlayerHit) {
            view3d.warZones._applyPlayerHit(view3d);
          }
          if (view3d.cities && view3d.cities.damageBuildingsInBlast) {
            view3d.cities.damageBuildingsInBlast(focus.x, focus.z, 14, view3d);
          }
        }
        if (b.laserTimer <= 0) {
          b.laserState = "idle";
          b.laserTimer = 2.8;
          if (b.laserBeam) b.laserBeam.visible = false;
          if (b.sweepRing) b.sweepRing.visible = false;
        }
      }

      // 3. Deploy Mini-Cyber Rovers out of the Omega Laser Tank to swarm & flank the player!
      const THREE = global.THREE;
      this._minionSpawnTimer -= dt;
      if (this._minionSpawnTimer <= 0 && this.minions.length < 5) {
        this._minionSpawnTimer = 8.5;
        for (let k = 0; k < 2 && this.minions.length < 5; k++) {
          const ang = b.yaw + Math.PI + (k === 0 ? -0.55 : 0.55);
          const mx = b.wx + Math.sin(ang) * 9.5, mz = b.wz + Math.cos(ang) * 9.5;
          const my = view3d.sampleWorldHeight(mx, mz);
          if (my === null) continue;
          const mesh = this._buildMiniRoverMesh();
          mesh.position.set(mx, my, mz);
          this.group.add(mesh);
          this.minions.push({ mesh, x: mx, y: my, z: mz, hp: 3, fireTimer: 2.0 + k * 0.8 });
        }
      }
      for (const m of this.minions) {
        const mdx = focus.x - m.x, mdz = focus.z - m.z;
        const md = Math.hypot(mdx, mdz) || 1;
        if (md > 11) {
          const nx = m.x + (mdx / md) * 16.5 * dt, nz = m.z + (mdz / md) * 16.5 * dt;
          if (!view3d.sampleFluidInfo || !view3d.sampleFluidInfo(nx, nz).inFluid) {
            const nh = view3d.sampleWorldHeight(nx, nz);
            if (nh !== null) { m.x = nx; m.z = nz; m.y = nh; }
          }
        }
        m.mesh.position.set(m.x, m.y, m.z);
        m.mesh.rotation.y = Math.atan2(mdx, mdz);
        m.fireTimer -= dt;
        if (m.fireTimer <= 0 && md < 55) {
          m.fireTimer = 2.6 + Math.random();
          const sMesh = new THREE.Mesh(this._shellGeo, new THREE.MeshBasicMaterial({ color: 0xff1e42 }));
          sMesh.position.set(m.x, m.y + 1.0, m.z);
          this.group.add(sMesh);
          this.shells.push({ mesh: sMesh, vx: (mdx / md) * 42, vy: 0, vz: (mdz / md) * 42, life: 1.8 });
        }
      }
      for (let i = this.shells.length - 1; i >= 0; i--) {
        const s = this.shells[i];
        s.life -= dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.z += s.vz * dt;
        const hitP = Math.hypot(s.mesh.position.x - focus.x, s.mesh.position.z - focus.z) < 2.6;
        if (hitP || s.life <= 0) {
          this.group.remove(s.mesh);
          this.shells.splice(i, 1);
          if (hitP) {
            const ac = view3d._activeAircraft;
            if (ac && ac.armorHp > 1) ac.armorHp -= 1;
            else if (view3d.warZones && view3d.warZones._applyPlayerHit) view3d.warZones._applyPlayerHit(view3d);
          }
        }
      }

      // 4. Custom Country Allied Reinforcements chip away at the Boss alongside you!
      if (DS.customCountry && DS.customCountry.hasCountry()) {
        this._allyTick += dt;
        if (this._allyTick >= 5.0) {
          this._allyTick = 0;
          const m = DS.customCountry.country.military || { air: 1, army: 1 };
          const allyDmg = Math.max(1, Math.floor(((m.air || 0) + (m.army || 0)) / 3));
          b.hp = Math.max(1, b.hp - allyDmg); // Allies chip down to 1 HP so player gets the epic finishing blow!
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
      let du = (this.boss.lon + 180) / 360 - centerU;
      if (du > 0.5) du -= 1.0;
      if (du < -0.5) du += 1.0;
      const x = cw * 0.5 + du * mapW;
      const y = ch * 0.5 + ((90 - this.boss.lat) / 180 - centerV) * mapH;
      const rx = (this.boss.zoneRadiusDeg / 360) * mapW;
      const ry = (this.boss.zoneRadiusDeg / 180) * mapH;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, Math.max(14 * dpr, rx), Math.max(14 * dpr, ry), 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(220, 38, 38, 0.22)";
      ctx.fill();
      ctx.lineWidth = 2.6 * dpr;
      ctx.strokeStyle = "#ef4444";
      ctx.stroke();
      ctx.font = `800 ${Math.round(13 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fef2f2";
      ctx.fillText(`💀 LV.1 BOSS (${this.boss.hp}/${this.boss.maxHp})`, x, y);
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
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(239, 68, 68, 0.45)";
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#ef4444";
      ctx.stroke();
      ctx.restore();
    }
  }

  DS.PlayerLaserTank3D = PlayerLaserTank3D;
  DS.BossManager = BossManager;
})(window);
