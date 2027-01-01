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

  function createPlayerLaserTank(scene, id, hubKey) {
    const THREE = global.THREE;
    const v = new DS.ArmoredTank3D(scene, id, hubKey, true);
    v.kind = "laser_tank";
    v.configKind = "laser_tank";
    v.label = "Omega Laser Tank";
    v.isMilitary = true;
    v.hasWeapons = true;
    v.weaponDamage = 6;
    v.weaponDamageMult = 6;
    v.weaponColor = 0xff1e42;
    v.maxMph = 300;
    v.maxSpeed = 62;
    v.maxArmorHp = 100;
    v.armorHp = 100;

    if (v.exteriorGroup && v.exteriorGroup.clear) v.exteriorGroup.clear();
    const targetGroup = v.exteriorGroup || v.root;
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.30 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.45 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.82, roughness: 0.25 });
    const crimsonMat = new THREE.MeshBasicMaterial({ color: 0xff1e42 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.92, 4.8), armorMat);
    hull.position.y = 0.72;
    targetGroup.add(hull);
    const glacis = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.62, 1.35), accentMat);
    glacis.position.set(0, 0.68, 2.55);
    glacis.rotation.x = 0.55;
    targetGroup.add(glacis);
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.42, 1.42]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 5.1), darkMat);
      skirt.position.set(sx, 0.78, 0);
      targetGroup.add(skirt);
      for (let wi = -2; wi <= 2; wi++) {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.position.set(sx, 0.38, wi * 0.95);
        targetGroup.add(w);
      }
    }
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.45, 0.82, 6), accentMat);
    turret.position.set(0, 1.52, -0.2);
    targetGroup.add(turret);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.8, 12), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 1.58, 2.15);
    targetGroup.add(barrel);
    for (let ci = 0; ci < 4; ci++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 8, 14), crimsonMat);
      coil.position.set(0, 1.58, 1.1 + ci * 0.82);
      targetGroup.add(coil);
    }
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 1), crimsonMat);
    core.position.set(0, 2.08, -0.2);
    targetGroup.add(core);
    return v;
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
      this.playerSuperCharge = 0; // 0..30s filling bar for player's Omega Laser Tank 360° Super Laser!
      this.playerSuperMesh = null;
      this.playerSuperTimer = 0;
      this.playerSuperAng = 0;
      this._autoSpawnTimer = 12 * 60; // 12 minutes natural random spawn
      this._time = 0;
      this._allyTick = 0;
      this._minionSpawnTimer = 3.0;
      this._beamGeo = new THREE.CylinderGeometry(0.9, 1.5, 240, 12, 1, true);
      this._laserGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 20);
      this._laserGeo.rotateX(Math.PI / 2);
      this._laserGeo.translate(0, 0, 0.5);
      this._shellGeo = new THREE.SphereGeometry(0.55, 8, 6);
      this.kraken = DS.KrakenBossManager ? new DS.KrakenBossManager(scene) : null;
      this.krakenSub = DS.KrakenSubController ? new DS.KrakenSubController(scene) : null;
      this.alien = DS.AlienBossManager ? new DS.AlienBossManager(scene) : null;
      this.supernova = DS.AlienSupernovaManager ? new DS.AlienSupernovaManager(scene) : null;
      this.liftoff = DS.AlienLiftoffManager ? new DS.AlienLiftoffManager(scene) : null;
      this.finale = DS.AlienFinaleManager ? new DS.AlienFinaleManager(scene) : null;
      DS.alienSupernova = this.supernova;
      DS.alienLiftoff = this.liftoff;
      DS.alienFinale = this.finale;
      this.warshipDeck = DS.WarshipDeckManager ? new DS.WarshipDeckManager() : null;
    }

    isEngaged() {
      return Boolean((this.boss && this.boss.engaged) || (this.kraken && this.kraken.isEngaged()) || (this.alien && this.alien.isEngaged()));
    }

    _buildBossMesh() {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.30 });
      const plateMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.84, roughness: 0.24 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.45 });
      const redGlow = new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false });
      const coreWhite = new THREE.MeshBasicMaterial({ color: 0xffe4e6, fog: false });

      // 1. Sculpted Sloped Dreadnought Hull + Front Beveled Glacis + Rear Engine Deck
      const hull = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.5, 11.4), hullMat);
      hull.position.y = 1.9;
      g.add(hull);
      const glacis = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.8, 3.4), plateMat);
      glacis.position.set(0, 1.75, 6.2);
      glacis.rotation.x = 0.52;
      g.add(glacis);
      const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.4, 2.6), darkMat);
      rearDeck.position.set(0, 2.6, -5.6);
      g.add(rearDeck);
      // Glowing crimson cooling vents on hull sides
      for (const sx of [-3.85, 3.85]) {
        for (let vi = -1; vi <= 1; vi++) {
          const vent = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 2.2), redGlow);
          vent.position.set(sx, 2.2, vi * 3.1);
          g.add(vent);
        }
      }

      // 2. Armored Track Housings + 12 Heavy Caterpillar Road Wheels (6 per side)
      const wheelGeo = new THREE.CylinderGeometry(0.95, 0.95, 1.25, 14);
      wheelGeo.rotateZ(Math.PI / 2);
      for (const sx of [-4.45, 4.45]) {
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.45, 13.6), plateMat);
        skirt.position.set(sx, 2.05, 0);
        g.add(skirt);
        for (let wi = 0; wi < 6; wi++) {
          const w = new THREE.Mesh(wheelGeo, darkMat);
          w.position.set(sx, 0.98, -5.2 + wi * 2.08);
          g.add(w);
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.32, 8).rotateZ(Math.PI / 2), redGlow);
          hub.position.set(sx, 0.98, -5.2 + wi * 2.08);
          g.add(hub);
        }
      }

      // 3. Angular Hexagonal Stealth Turret + Dual Side Missile Pods + Containment Core + Coiled Rail-Laser Cannon
      const turret = new THREE.Group();
      turret.position.set(0, 3.85, -0.4);
      const tBase = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.2, 2.1, 6), plateMat);
      turret.add(tBase);
      for (const sx of [-3.6, 3.6]) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.5, 3.2), darkMat);
        pod.position.set(sx, 0.2, -0.3);
        turret.add(pod);
        const podFace = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.15), redGlow);
        podFace.position.set(sx, 0.2, 1.32);
        turret.add(podFace);
      }
      // Glowing Reactor Core with Twin Containment Rings
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 1), coreWhite);
      core.position.set(0, 1.7, -0.6);
      turret.add(core);
      for (let ri = 0; ri < 2; ri++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.14, 8, 20), redGlow);
        ring.position.set(0, 1.7, -0.6);
        ring.rotation.x = ri === 0 ? Math.PI * 0.35 : -Math.PI * 0.35;
        ring.rotation.y = ri * 1.1;
        turret.add(ring);
      }
      // Segmented Heavy Rail-Laser Cannon with 5 Accelerator Coils & Flared Emitter
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 9.6, 14), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.15, 6.0);
      turret.add(barrel);
      for (let ci = 0; ci < 5; ci++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.82 - ci * 0.04, 0.11, 8, 16), redGlow);
        coil.position.set(0, 0.15, 2.6 + ci * 1.85);
        turret.add(coil);
      }
      const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.58, 1.1, 14).rotateX(Math.PI / 2), plateMat);
      emitter.position.set(0, 0.15, 10.6);
      turret.add(emitter);
      const emitterGlow = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), coreWhite);
      emitterGlow.position.set(0, 0.15, 11.1);
      turret.add(emitterGlow);

      // Solid Crimson Laser Cylinder centered at the cannon emitter, with radius = exact cannon height above ground!
      const cannonH = turret.position.y + barrel.position.y;
      const laserBeam = new THREE.Mesh(
        this._laserGeo,
        new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false })
      );
      laserBeam.position.set(0, barrel.position.y, 11.1);
      laserBeam.userData.cannonH = cannonH;
      laserBeam.visible = false;
      turret.add(laserBeam);
      g.add(turret);

      // Tall Pulsing Red Sky Beacon
      const beacon = new THREE.Mesh(
        this._beamGeo,
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      beacon.position.y = 120;
      g.add(beacon);

      return { g, turret, laserBeam };
    }

    _buildMiniRoverMesh() {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.80, roughness: 0.28 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x090d16, metalness: 0.9, roughness: 0.12 });
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
      const redGlow = new THREE.MeshBasicMaterial({ color: 0xff1e42 });

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.65, 3.8), bodyMat);
      chassis.position.y = 0.65;
      g.add(chassis);
      const cabin = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.25, 0.68, 4).rotateY(Math.PI / 4), glassMat);
      cabin.scale.set(1.15, 1.0, 1.55);
      cabin.position.set(0, 1.25, -0.15);
      g.add(cabin);
      const lightbar = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.14, 0.16), redGlow);
      lightbar.position.set(0, 0.82, 1.92);
      g.add(lightbar);
      const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 12).rotateZ(Math.PI / 2);
      for (const sx of [-1.12, 1.12]) {
        for (const sz of [-1.25, 1.25]) {
          const w = new THREE.Mesh(wheelGeo, tireMat);
          w.position.set(sx, 0.42, sz);
          g.add(w);
          const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.38, 8).rotateZ(Math.PI / 2), redGlow);
          rim.position.set(sx, 0.42, sz);
          g.add(rim);
        }
      }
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
      if (DS.bossProgress && DS.bossProgress.isLv1Defeated()) {
        return { ok: false, reason: "🏆 Level 1 Boss already defeated! Spawn Level 2 Boss (Nuclear Abyssal Kraken) instead!" };
      }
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
        superCharge: 0,
        superState: "charging_bar",
        superTimer: 0,
        superRing: null,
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
      if (this.alien && this.alien.boss && this.alien.boss.engaged) return this.alien.retreat(view3d);
      if (this.kraken && this.kraken.boss && this.kraken.boss.engaged) return this.kraken.retreat(view3d);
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
      if (this.alien && this.alien.boss && this.alien.hitBossAt(sx, sy, sz, hitRad, dmg, view3d)) return true;
      if (this.kraken && this.kraken.boss && this.kraken.hitBossAt(sx, sy, sz, hitRad, dmg, view3d)) return true;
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
          if (DS.bossProgress) DS.bossProgress.markLv1Defeated();
          if (DS.coins) DS.coins.add(50000, "Defeated Lv.1 Boss: Omega Laser Tank!");
          if (DS.inventory) DS.inventory.add("laser_tank", "Omega Laser Tank (300 MPH · 100 HP · 6× Laser)");
          if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({
              type: "end",
              text: "🏆 LV.1 BOSS DEFEATED! +50,000 🪙, 🔴 Omega Laser Tank unlocked & 🐙 Lv.2 Kraken unlocked on Map!",
            });
          }
          this.clearBoss();
        }
        return true;
      }
      return false;
    }

    _carveLaserDestruction(b, fx, fz, r, view3d) {
      if (!view3d) return;
      const pts = [6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66];
      for (const dist of pts) {
        const bx = b.wx + fx * dist;
        const bz = b.wz + fz * dist;
        // 1. Blow up Cities & Landmarks/Monuments in the laser's path
        if (view3d.cities && view3d.cities.damageBuildingsInBlast) view3d.cities.damageBuildingsInBlast(bx, bz, r + 4, view3d);
        if (view3d.landmarks && view3d.landmarks.damageLandmarksInBlast) view3d.landmarks.damageLandmarksInBlast(bx, bz, r + 4, view3d);
        // 2. Blow up Airports, Helipads, Parking Lots & Seaports in the laser's path
        if (view3d.airports) {
          for (const [k, ap] of [...view3d.airports.airports.entries()]) {
            if (Math.hypot(ap.x - bx, ap.z - bz) < (ap.radius || 22) + r) view3d.airports.destroyHubPermanently("airport", k);
          }
          for (const [k, hp] of [...view3d.airports.helipads.entries()]) {
            if (Math.hypot(hp.x - bx, hp.z - bz) < (hp.radius || 10) + r) view3d.airports.destroyHubPermanently("helipad", k);
          }
          for (const [k, lot] of [...view3d.airports.parkingLots.entries()]) {
            if (Math.hypot(lot.x - bx, lot.z - bz) < (lot.radius || 12) + r) view3d.airports.destroyHubPermanently("parking", k);
          }
        }
        if (view3d.seaports && view3d.seaports.seaports) {
          for (const [k, sp] of [...view3d.seaports.seaports.entries()]) {
            if (Math.hypot(sp.x - bx, sp.z - bz) < (sp.radius || 16) + r) view3d.seaports.destroySeaportPermanently(k, view3d);
          }
        }
        // 3. Carve / collapse Mountains, Hills & Volcanoes along the beam (seamless across chunk borders!)
        if (view3d.chunkMap && view3d._tileSpan) {
          const span = view3d._tileSpan;
          const carveR = r + 3.2;
          const outerR = carveR * 1.85;
          for (const chunk of view3d.chunkMap.values()) {
            const cx = chunk.tx * span, cz = chunk.tz * span;
            if (Math.abs(cx - bx) > span * 0.5 + outerR || Math.abs(cz - bz) > span * 0.5 + outerR) continue;
            const geo = chunk.mesh && chunk.mesh.geometry;
            const posAttr = geo && geo.attributes && geo.attributes.position;
            const colAttr = geo && geo.attributes && geo.attributes.color;
            const aHeightAttr = geo && geo.attributes && geo.attributes.aHeight;
            const hd = chunk.heightData;
            if (!posAttr || !hd) continue;
            const minLandY = (hd.oz || 0) + (hd.baseThickness || 0.25) + 0.12;
            let changed = false;
            for (let i = 0; i < posAttr.count; i++) {
              const wx = cx + posAttr.getX(i), wz = cz + posAttr.getZ(i);
              const d = Math.hypot(wx - bx, wz - bz);
              if (d > outerR) continue;
              const cy = posAttr.getY(i);
              if (cy <= minLandY + 0.02) continue;
              const drop = d <= carveR
                ? Math.pow(1 - d / carveR, 1.4) * 6.5
                : (cy > minLandY + 0.4 ? (1 - (d - carveR) / (outerR - carveR)) * 3.8 : 0);
              if (drop <= 0) continue;
              const nextY = Math.max(minLandY, cy - drop);
              posAttr.setY(i, nextY);
              if (aHeightAttr && aHeightAttr.getX(i) > 0.315) {
                aHeightAttr.setX(i, Math.max(0.315, aHeightAttr.getX(i) - drop * 0.08));
              }
              if (colAttr && d <= carveR) colAttr.setXYZ(i, 0.14, 0.11, 0.10);
              changed = true;
            }
            if (changed) {
              posAttr.needsUpdate = true;
              if (colAttr) colAttr.needsUpdate = true;
              if (aHeightAttr) aHeightAttr.needsUpdate = true;
              if (geo.computeVertexNormals) geo.computeVertexNormals();
              if (geo.computeBoundingSphere) geo.computeBoundingSphere();
              // Sync heightData.heights identically so player & vehicle ground physics match 100%!
              if (hd.heights && hd.cols && hd.rows) {
                const { cols, rows, step, ox, oy, oz, baseThickness } = hd;
                for (let row = 0; row < rows; row++) {
                  for (let col = 0; col < cols; col++) {
                    const idx = row * cols + col;
                    const wx = cx + ox + col * step, wz = cz + oy + row * step;
                    const d = Math.hypot(wx - bx, wz - bz);
                    if (d > outerR) continue;
                    const curY = (oz || 0) + (baseThickness || 0.25) + hd.heights[idx] * 0.5;
                    if (curY <= minLandY + 0.02) continue;
                    const drop = d <= carveR
                      ? Math.pow(1 - d / carveR, 1.4) * 6.5
                      : (curY > minLandY + 0.4 ? (1 - (d - carveR) / (outerR - carveR)) * 3.8 : 0);
                    if (drop <= 0) continue;
                    const nextY = Math.max(minLandY, curY - drop);
                    hd.heights[idx] = (nextY - (oz || 0) - (baseThickness || 0.25)) * 2.0;
                  }
                }
              }
            }
          }
        }
      }
    }

    getPlayerLaserTank(view3d) {
      const ac = view3d && view3d._activeAircraft;
      if (!ac) return null;
      if (ac.kind === "laser_tank" || ac.type === "laser_tank") return ac;
      if (this.warshipDeck && this.warshipDeck.getDockedVehicles) {
        for (const lv of this.warshipDeck.getDockedVehicles(ac)) {
          if (lv && (lv.kind === "laser_tank" || lv.type === "laser_tank")) return lv;
        }
      }
      return null;
    }

    firePlayerSuperLaser(view3d) {
      const ac = this.getPlayerLaserTank(view3d);
      if (!ac || this.playerSuperCharge < 30.0) return false;
      this.playerSuperCharge = 0;
      const THREE = global.THREE;
      const p = ac.root.position;
      if (!this.playerSuperMesh) {
        const g = new THREE.CylinderGeometry(2.2, 2.2, 48, 16);
        g.rotateX(Math.PI / 2);
        g.translate(0, 0, 24);
        this.playerSuperMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false }));
        this.group.add(this.playerSuperMesh);
      }
      this.playerSuperMesh.position.set(p.x, p.y + 1.8, p.z);
      this.playerSuperMesh.visible = true;
      this.playerSuperTimer = 2.5; // 5 full 360° spins over 2.5s!
      this.playerSuperAng = ac.yaw || 0;
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        this._carveLaserDestruction({ wx: p.x, wz: p.z }, Math.sin(ang), Math.cos(ang), 6.5, view3d);
      }
      if (this.boss && this.boss.spawned3D && Math.hypot(this.boss.wx - p.x, this.boss.wz - p.z) <= 52) {
        this.hitBossAt(this.boss.wx, this.boss.wy + 2.5, this.boss.wz, 10, 30, view3d);
      }
      if (this.kraken && this.kraken.boss && this.kraken.boss.spawned3D && Math.hypot(this.kraken.boss.wx - p.x, this.kraken.boss.wz - p.z) <= 58) {
        this.kraken.hitKrakenAt(this.kraken.boss.wx, this.kraken.boss.wy + 6.0, this.kraken.boss.wz, 12, 45, view3d);
      }
      for (let i = this.minions.length - 1; i >= 0; i--) {
        if (Math.hypot(this.minions[i].x - p.x, this.minions[i].z - p.z) <= 52) {
          this.group.remove(this.minions[i].mesh);
          this.minions.splice(i, 1);
          if (DS.coins) DS.coins.add(200, "Mini-Cyber Rover Vaporized!");
        }
      }
      if (view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "end", text: "⚡ 5× 360° OMEGA SUPER LASER UNLEASHED!" });
      }
      return true;
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (!focus || !view3d) return;
      if (this.warshipDeck) this.warshipDeck.update(dt, view3d);
      if (this.kraken) this.kraken.update(dt, view3d);
      if (this.krakenSub) this.krakenSub.update(dt, view3d);
      if (this.alien) this.alien.update(dt, focus, view3d);
      if (this.supernova) this.supernova.update(dt, focus, view3d);
      if (this.liftoff) this.liftoff.update(dt, view3d);
      if (this.finale) this.finale.update(dt, focus, view3d);
      const laserTank = this.getPlayerLaserTank(view3d);
      if (laserTank) {
        this.playerSuperCharge = Math.min(30.0, this.playerSuperCharge + dt);
      }
      if (this.playerSuperTimer > 0) {
        this.playerSuperTimer -= dt;
        this.playerSuperAng += dt * Math.PI * 4.0; // 5 full 360° spins in 2.5s!
        if (this.playerSuperMesh) {
          if (laserTank) this.playerSuperMesh.position.set(laserTank.root.position.x, laserTank.root.position.y + 1.8, laserTank.root.position.z);
          this.playerSuperMesh.rotation.y = this.playerSuperAng;
          if (this.playerSuperTimer <= 0) this.playerSuperMesh.visible = false;
        }
      }
      if (!this.boss) {
        if (!(DS.bossProgress && DS.bossProgress.isLv1Defeated()) && !(this.kraken && this.kraken.boss)) {
          this._autoSpawnTimer -= dt;
          if (this._autoSpawnTimer <= 0) this.spawnLevel1Boss(view3d);
        }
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
          b.mesh = built.g; b.turret = built.turret; b.laserBeam = built.laserBeam;
          b.mesh.position.set(b.wx, b.wy, b.wz);
          this.group.add(b.mesh);
          b.spawned3D = true;
        }
      } else if (b.spawned3D && !b.engaged && distToPlayer > tileSpan * 2.6) {
        this.group.remove(b.mesh);
        b.mesh = null; b.spawned3D = false;
      }

      if (!b.engaged || !b.spawned3D) return;

      // 1. Smooth Land-Only Pursuit with Realistic Hill Pitch/Roll & Ground Following!
      const dx = focus.x - b.wx;
      const dz = focus.z - b.wz;
      const d = Math.hypot(dx, dz) || 1;
      const targetYaw = Math.atan2(dx, dz);
      // Smooth angular turn instead of snapping
      let yawDiff = Math.atan2(Math.sin(targetYaw - b.yaw), Math.cos(targetYaw - b.yaw));
      b.yaw += Math.max(-1.6 * dt, Math.min(1.6 * dt, yawDiff));
      if (d > 14 && d < 260) {
        const step = 11.5 * dt;
        const nx = b.wx + Math.sin(b.yaw) * step;
        const nz = b.wz + Math.cos(b.yaw) * step;
        const inWater = view3d.sampleFluidInfo && view3d.sampleFluidInfo(nx, nz).inFluid;
        if (!inWater) {
          const nh = view3d.sampleWorldHeight(nx, nz);
          if (nh !== null) {
            b.wx = nx; b.wz = nz;
            const ll = rw.worldXZToLonLat(b.wx, b.wz, tileSpan);
            b.lon = ll.lon; b.lat = ll.lat;
          }
        }
      }
      // Sample 4 footprint corners to smoothly match hill elevation, pitch (up/down slope), and roll (side tilt)!
      const sinY = Math.sin(b.yaw), cosY = Math.cos(b.yaw);
      const hC = view3d.sampleWorldHeight(b.wx, b.wz);
      const hF = view3d.sampleWorldHeight(b.wx + sinY * 5.0, b.wz + cosY * 5.0);
      const hB = view3d.sampleWorldHeight(b.wx - sinY * 5.0, b.wz - cosY * 5.0);
      const hL = view3d.sampleWorldHeight(b.wx - cosY * 3.5, b.wz + sinY * 3.5);
      const hR = view3d.sampleWorldHeight(b.wx + cosY * 3.5, b.wz - sinY * 3.5);
      const baseH = hC !== null ? hC : b.wy;
      const targetY = (baseH + (hF ?? baseH) + (hB ?? baseH)) / 3;
      const lerpK = 1 - Math.exp(-8.0 * dt);
      b.wy += (targetY - b.wy) * lerpK;
      const tPitch = Math.max(-0.55, Math.min(0.55, Math.atan2((hB ?? baseH) - (hF ?? baseH), 10.0)));
      const tRoll = Math.max(-0.42, Math.min(0.42, Math.atan2((hR ?? baseH) - (hL ?? baseH), 7.0)));
      b.pitch = (b.pitch || 0) + (tPitch - (b.pitch || 0)) * lerpK;
      b.roll = (b.roll || 0) + (tRoll - (b.roll || 0)) * lerpK;
      b.mesh.rotation.order = "YXZ";
      b.mesh.position.set(b.wx, b.wy, b.wz);
      b.mesh.rotation.set(b.pitch, b.yaw, b.roll);
      if (b.turret) b.turret.rotation.y = (b.laserState === "firing" ? b.fireYaw : targetYaw) - b.yaw;

      // Solid hull collision: prevent driving underneath or inside the colossal Boss tank!
      if (d < 10.5 && focus) {
        const pushX = b.wx + (dx / d) * 10.8;
        const pushZ = b.wz + (dz / d) * 10.8;
        focus.x = pushX;
        focus.z = pushZ;
      }

      // 2. Solid Ground-Reaching Crimson Laser Cylinder (locks aim when firing so you can dodge sideways!)
      b.laserTimer -= dt;
      if (b.laserState === "idle" && b.laserTimer <= 0 && d <= 65) {
        b.laserState = "charging";
        b.laserTimer = 1.4;
        if (b.laserBeam) { b.laserBeam.visible = true; b.laserBeam.scale.set(0.28, 0.28, Math.min(68, d + 4)); }
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "start", text: "🔴 MASSIVE OMEGA LASER CHARGING! Dodge sideways or get out of range!" });
        }
      } else if (b.laserState === "charging") {
        if (b.laserBeam) b.laserBeam.scale.set(0.45, 0.45, Math.min(68, d + 4));
        if (b.laserTimer <= 0) {
          b.laserState = "firing";
          b.laserTimer = 2.0;
          b.laserHitTick = 0;
          b.fireYaw = targetYaw;
          const r = (b.laserBeam && b.laserBeam.userData.cannonH) || 4.0;
          if (b.laserBeam) b.laserBeam.scale.set(r, r, 68);
        }
      } else if (b.laserState === "firing") {
        const r = (b.laserBeam && b.laserBeam.userData.cannonH) || 4.0;
        if (b.laserBeam) b.laserBeam.scale.set(r, r, 68);
        // Exact cylinder collision check: ONLY damage if player is actually IN FRONT & INSIDE the laser beam!
        const fx = Math.sin(b.fireYaw), fz = Math.cos(b.fireYaw);
        const along = dx * fx + dz * fz;
        const perp = Math.abs(dx * fz - dz * fx);
        const inLaserBeam = along > 2.0 && along <= 68.0 && perp <= r + 1.4;
        b.laserHitTick -= dt;
        if (b.laserHitTick <= 0) {
          b.laserHitTick = 0.40;
          this._carveLaserDestruction(b, fx, fz, r, view3d);
          if (inLaserBeam) {
            const ac = view3d._activeAircraft;
            if (ac && ac.armorHp > 6) {
              ac.armorHp -= 6;
              if (view3d.warZones && view3d.warZones.onWarAlert) {
                view3d.warZones.onWarAlert({ type: "hit", text: `🔴 OMEGA LASER BLAST! -6 HP (${ac.armorHp}/${ac.maxArmorHp} HP)` });
              }
            } else if (view3d.warZones && view3d.warZones._triggerPlayerHit) {
              if (ac) ac.armorHp = 0;
              view3d.warZones._triggerPlayerHit(view3d, null);
            }
          }
        }
        if (b.laserTimer <= 0) {
          b.laserState = "idle";
          b.laserTimer = 2.8;
          if (b.laserBeam) b.laserBeam.visible = false;
        }
      }

      // 2.5. Boss 5× 360° Spinning SUPER LASER every 30s (3.0s accelerating 5-spin dry wind-up -> 5 firing spins!)
      if (b.superState === "charging_bar") {
        b.superCharge = Math.min(30.0, (b.superCharge || 0) + dt);
        if (b.superCharge >= 30.0) {
          b.superState = "warning";
          b.superTimer = 3.0;
          b.superStartAng = targetYaw - b.yaw;
          if (b.laserBeam) b.laserBeam.visible = false;
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "hit", text: "☢️ BOSS 360° SUPER LASER SPOOLING UP (3s)! FLY UP OR BOOST OUT!" });
          }
        }
      } else if (b.superState === "warning") {
        b.superTimer -= dt;
        // Visually spool up: accelerate through 5 full 360° dry spins (no laser yet!) over 3.0s
        const prog = Math.max(0, Math.min(1, 1 - b.superTimer / 3.0));
        b.sweepAng = (b.superStartAng || 0) + (5 * Math.PI * 2) * prog * prog;
        if (b.turret) b.turret.rotation.y = b.sweepAng;
        if (b.superTimer <= 0) {
          b.superState = "firing";
          b.superTimer = 2.5; // 5 full 360° firing spins over 2.5s (1 spin every 0.5s)!
          b.superCharge = 0;
          b.superHitTick = 0;
          const r = (b.laserBeam && b.laserBeam.userData.cannonH) || 4.0;
          if (b.laserBeam) { b.laserBeam.visible = true; b.laserBeam.scale.set(r, r, 48); }
          for (let a = 0; a < 12; a++) {
            const ang = (a / 12) * Math.PI * 2;
            this._carveLaserDestruction(b, Math.sin(ang), Math.cos(ang), 6.5, view3d);
          }
        }
      } else if (b.superState === "firing") {
        b.superTimer -= dt;
        b.sweepAng += dt * Math.PI * 4.0; // 2 rotations/sec = 5 full 360° spins in 2.5s!
        if (b.turret) b.turret.rotation.y = b.sweepAng;
        const altAboveGround = focus.y - b.wy;
        b.superHitTick -= dt;
        // Stationary ground vehicle gets swept once per spin (5 hits max over 2.5s)!
        if (d <= 48 && altAboveGround <= 7.0 && b.superHitTick <= 0) {
          b.superHitTick = 0.50;
          const ac = view3d._activeAircraft;
          if (ac && ac.armorHp > 10) {
            ac.armorHp -= 10;
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({ type: "hit", text: `☢️ 360° SUPER LASER SWEEP! -10 HP (${ac.armorHp}/${ac.maxArmorHp}) — FLY UP!` });
            }
          } else if (view3d.warZones && view3d.warZones._triggerPlayerHit) {
            if (ac) ac.armorHp = 0;
            view3d.warZones._triggerPlayerHit(view3d, null);
          }
        }
        if (b.superTimer <= 0) {
          b.superState = "charging_bar";
          if (b.laserBeam && b.laserState !== "firing") b.laserBeam.visible = false;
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
            else if (view3d.warZones && view3d.warZones._triggerPlayerHit) {
              if (ac) ac.armorHp = 0;
              view3d.warZones._triggerPlayerHit(view3d, null);
            }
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

    drawOnMap(canvas, viewState, krakenPreview) {
      if (this.kraken && this.kraken.drawOnMap) this.kraken.drawOnMap(canvas, viewState, krakenPreview);
      if (this.alien && this.alien.drawOnMap) this.alien.drawOnMap(canvas, viewState);
      if (this.finale && this.finale.drawOnMap) this.finale.drawOnMap(canvas, viewState);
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
      if (this.kraken && this.kraken.drawOnCornerMinimap) this.kraken.drawOnCornerMinimap(canvas);
      if (this.alien && this.alien.drawOnCornerMinimap) this.alien.drawOnCornerMinimap(canvas);
      if (this.finale && this.finale.drawOnCornerMinimap) this.finale.drawOnCornerMinimap(canvas);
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

    getExtraHudRows(view3d) {
      const out = [];
      if (this.krakenSub && this.krakenSub.getHudRows) out.push(...this.krakenSub.getHudRows(view3d));
      if (this.alien && this.alien.getHudRows) out.push(...this.alien.getHudRows());
      if (this.supernova && this.supernova.getHudRows) out.push(...this.supernova.getHudRows());
      if (this.liftoff && this.liftoff.getHudRows) out.push(...this.liftoff.getHudRows());
      if (this.finale && this.finale.getHudRows) out.push(...this.finale.getHudRows(view3d));
      return out;
    }
  }

  DS.PlayerLaserTank3D = createPlayerLaserTank;
  DS.BossManager = BossManager;
})(window);
