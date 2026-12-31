/**
 * kraken_sub.js
 * Playable Reward Vehicle: 🐙 Abyssal Kraken-Sub (looks & fights like a playable Lv.2 Kraken Boss!):
 * - Sculpted dark abyssal Kraken mantle, layered chitin plates, crown, twin lateral fins,
 *   glowing bio-reactor veins, fierce glowing eyes + slit pupils, and 8 articulated animated tentacles
 * - Passive Boiling Acid Aura ring (melts nearby enemy warships, drones, tanks & bosses!)
 * - Q Anti-Air Acid Shooters: fires 3-bolt radioactive anti-air plasma/acid volley at aerial/forward targets
 * - C Special Effect: 30s Abyssal Whirlpool Super — 5s spinning glowing vortex dealing heavy AoE damage!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createKrakenSub(scene, id, hubKey) {
    const THREE = global.THREE;
    const BaseCls = DS.StealthSub3D || DS.Submarine3D;
    const v = new BaseCls(scene, id, hubKey);
    v.kind = "kraken_sub";
    v.configKind = "kraken_sub";
    v.isKrakenSub = true;
    v.label = "Abyssal Kraken-Sub";
    v.isMilitary = true;
    v.hasWeapons = true;
    v.radiationProof = true;
    v.radiationImmune = true;
    v.weaponDamage = 7;
    v.weaponDamageMult = 7;
    v.weaponColor = 0x39ff14;
    v.maxMph = 340;
    v.maxSpeed = 70;
    v.maxArmorHp = 140;
    v.armorHp = 140;

    // Replace the plain submarine exterior completely with a sculpted miniature Kraken Boss!
    if (v.exteriorGroup && v.exteriorGroup.clear) v.exteriorGroup.clear();
    const g = v.exteriorGroup || v.root;
    const kGroup = new THREE.Group();
    kGroup.scale.setScalar(0.32); // Playable leviathan scale (~1/3 of giant boss)
    kGroup.position.set(0, -0.35, 0);
    g.add(kGroup);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0x071a18, metalness: 0.42, roughness: 0.36 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x0f2e28, metalness: 0.68, roughness: 0.28 });
    const darkPlate = new THREE.MeshStandardMaterial({ color: 0x050d0c, metalness: 0.80, roughness: 0.22 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, fog: false });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xc6ff00, fog: false });

    // 1. Armored Kraken Mantle, 4 Chitin Plates, Crown & Twin Lateral Fins
    const mantle = new THREE.Mesh(new THREE.SphereGeometry(7.2, 18, 14), skinMat);
    mantle.scale.set(1.05, 1.45, 1.2);
    mantle.position.set(0, 7.6, 0);
    kGroup.add(mantle);
    for (let p = 0; p < 4; p++) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(5.6 - p * 0.9, 6.4 - p * 0.9, 2.2, 8), p % 2 === 0 ? armorMat : darkPlate);
      plate.position.set(0, 9.2 + p * 2.4, -0.4 - p * 0.3);
      plate.rotation.x = -0.15;
      kGroup.add(plate);
    }
    const crown = new THREE.Mesh(new THREE.ConeGeometry(4.2, 7.2, 8), darkPlate);
    crown.position.set(0, 18.6, -1.4);
    crown.rotation.x = -0.22;
    kGroup.add(crown);
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(3.4, 9.2, 4), armorMat);
      fin.position.set(sx * 7.0, 13.0, -1.2);
      fin.rotation.z = sx * -1.05;
      fin.rotation.x = -0.25;
      kGroup.add(fin);
    }
    // Glowing Bio-Reactor Veins, Beak & Fierce Eyes + Slit Pupils
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const vent = new THREE.Mesh(new THREE.OctahedronGeometry(0.92, 1), glowMat);
      vent.position.set(Math.sin(ang) * 6.8, 8.2 + (i % 2) * 2.8, Math.cos(ang) * 7.4);
      kGroup.add(vent);
    }
    const beak = new THREE.Mesh(new THREE.ConeGeometry(2.5, 4.0, 6), darkPlate);
    beak.position.set(0, 2.4, 6.3);
    beak.rotation.x = Math.PI * 0.65;
    kGroup.add(beak);
    for (const sx of [-3.4, 3.4]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), eyeMat);
      eye.position.set(sx, 5.6, 6.2);
      kGroup.add(eye);
      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.8, 0.5), darkPlate);
      pupil.position.set(sx, 5.6, 7.55);
      kGroup.add(pupil);
    }

    // 2. 8 Articulated Multi-Segment Animated Tentacles with Glowing Suction Nodes
    const tentacles = [];
    for (let i = 0; i < 8; i++) {
      const baseAng = (i / 8) * Math.PI * 2;
      const tPivot = new THREE.Group();
      tPivot.position.set(Math.sin(baseAng) * 5.4, 1.8, Math.cos(baseAng) * 5.4);
      tPivot.rotation.y = baseAng;
      for (let seg = 0; seg < 4; seg++) {
        const rTop = 1.4 - seg * 0.26;
        const rBot = 1.7 - seg * 0.28;
        const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 4.2, 8), seg % 2 === 0 ? skinMat : armorMat);
        segMesh.position.set(0, 1.6 + seg * 2.8, 2.2 + seg * 3.2);
        segMesh.rotation.x = 0.68 + seg * 0.14;
        tPivot.add(segMesh);
        const node = new THREE.Mesh(new THREE.SphereGeometry(0.44 - seg * 0.06, 8, 8), glowMat);
        node.position.set(0, 1.1 + seg * 2.8, 3.2 + seg * 3.2);
        tPivot.add(node);
      }
      kGroup.add(tPivot);
      tentacles.push({ pivot: tPivot, baseAng });
    }

    // 3. Boiling Acid Aura Ring (permanent glowing green ring around the Kraken-Sub!)
    const acidRing = new THREE.Mesh(
      new THREE.RingGeometry(12, 34, 32),
      new THREE.MeshBasicMaterial({ color: 0xa3ff12, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false, fog: false })
    );
    acidRing.rotation.x = -Math.PI / 2;
    acidRing.position.y = 0.8;
    kGroup.add(acidRing);

    // 4. Spinning Abyssal Whirlpool Ring (activated on C Super Effect!)
    const whirlpoolRing = new THREE.Mesh(
      new THREE.TorusGeometry(42, 2.2, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.72, fog: false })
    );
    whirlpoolRing.rotation.x = Math.PI / 2;
    whirlpoolRing.position.y = 1.4;
    whirlpoolRing.visible = false;
    kGroup.add(whirlpoolRing);

    v.krakenParts = { kGroup, tentacles, acidRing, whirlpoolRing };
    v.whirlpoolCharge = 30.0; // Starts ready to test & unleash!
    v.whirlpoolTimer = 0;
    v._acidTick = 0;
    v._whirlTick = 0;
    v._tentacleTime = 0;
    return v;
  }

  class KrakenSubController {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this.acidBolts = [];
      this._boltGeo = new THREE.SphereGeometry(0.55, 8, 6);
    }

    getActiveKrakenSub(view3d) {
      const ac = view3d && view3d._activeAircraft;
      if (!ac) return null;
      return (ac.isKrakenSub || ac.kind === "kraken_sub" || ac.configKind === "kraken_sub") ? ac : null;
    }

    fireAntiAirVolley(ac, view3d) {
      if (!ac || !ac.root || !view3d) return false;
      const THREE = global.THREE;
      const p = ac.root.position;
      const fwdX = Math.sin(ac.yaw || 0), fwdZ = Math.cos(ac.yaw || 0);

      // Prefer aiming at nearby aerial boss (Lv.3 Alien Mothership) or aerial drones/warplanes; else shoot forward-upward!
      let tx = p.x + fwdX * 90, ty = p.y + 38, tz = p.z + fwdZ * 90;
      const alien = DS.bossManager && DS.bossManager.alien && DS.bossManager.alien.boss;
      if (alien && Math.hypot(alien.wx - p.x, alien.wz - p.z) < 260) {
        tx = alien.wx; ty = alien.wy; tz = alien.wz;
      } else if (DS.bossManager && DS.bossManager.alien && DS.bossManager.alien.drones.length > 0) {
        const d0 = DS.bossManager.alien.drones[0];
        tx = d0.x; ty = d0.y; tz = d0.z;
      } else if (view3d.warZones && view3d.warZones.warplanes && view3d.warZones.warplanes.length > 0) {
        const wp = view3d.warZones.warplanes[0].mesh.position;
        tx = wp.x; ty = wp.y; tz = wp.z;
      }

      const dmg = (ac.weaponDamageMult || 7);
      for (let i = -1; i <= 1; i++) {
        const sx = p.x + Math.cos(ac.yaw || 0) * i * 2.2;
        const sy = p.y + 3.2;
        const sz = p.z - Math.sin(ac.yaw || 0) * i * 2.2;
        const dx = tx - sx, dy = ty - sy, dz = tz - sz;
        const len = Math.hypot(dx, dy, dz) || 1;
        const spd = 155;
        const mesh = new THREE.Mesh(this._boltGeo, new THREE.MeshBasicMaterial({ color: 0x39ff14, fog: false }));
        mesh.position.set(sx, sy, sz);
        this.group.add(mesh);
        this.acidBolts.push({ mesh, vx: (dx / len) * spd, vy: (dy / len) * spd, vz: (dz / len) * spd, dmg, life: 2.2 });
      }
      return true;
    }

    triggerWhirlpool(view3d) {
      const ac = this.getActiveKrakenSub(view3d);
      if (!ac || (ac.whirlpoolCharge || 0) < 30.0) return false;
      ac.whirlpoolCharge = 0;
      ac.whirlpoolTimer = 5.0;
      ac._whirlTick = 0;
      if (ac.krakenParts && ac.krakenParts.whirlpoolRing) {
        ac.krakenParts.whirlpoolRing.visible = true;
      }
      if (view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "end", text: "🌀 ABYSSAL WHIRLPOOL UNLEASHED! Swirling radioactive vortex pulling in enemies!" });
      }
      return true;
    }

    _damageEnemiesInRadius(cx, cy, cz, rad, dmg, view3d) {
      if (!view3d) return;
      if (DS.bossManager && DS.bossManager.hitBossAt) {
        DS.bossManager.hitBossAt(cx, cy, cz, rad, dmg, view3d);
      }
      if (view3d.warships && Array.isArray(view3d.warships.warships)) {
        for (const ship of view3d.warships.warships) {
          if (ship.sinking) continue;
          if (Math.hypot(ship.x - cx, ship.z - cz) <= rad + 6) {
            view3d.warships.hitWarship(ship, view3d);
          }
        }
      }
      if (view3d.warObjectives && Array.isArray(view3d.warObjectives.enemyTanks)) {
        for (const t of [...view3d.warObjectives.enemyTanks]) {
          if (Math.hypot(t.x - cx, t.z - cz) <= rad + 4) {
            view3d.warObjectives.hitEnemyTank(t, view3d);
          }
        }
      }
    }

    update(dt, view3d) {
      // 1. Update airborne Anti-Air Acid Bolts
      for (let i = this.acidBolts.length - 1; i >= 0; i--) {
        const b = this.acidBolts[i];
        b.life -= dt;
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y += b.vy * dt;
        b.mesh.position.z += b.vz * dt;
        const bp = b.mesh.position;
        let hit = false;
        if (DS.bossManager && DS.bossManager.hitBossAt && DS.bossManager.hitBossAt(bp.x, bp.y, bp.z, 5.5, b.dmg, view3d)) {
          hit = true;
        }
        if (!hit && view3d && view3d.warZones && Array.isArray(view3d.warZones.warplanes)) {
          for (let j = view3d.warZones.warplanes.length - 1; j >= 0; j--) {
            const wp = view3d.warZones.warplanes[j];
            if (Math.hypot(wp.mesh.position.x - bp.x, wp.mesh.position.y - bp.y, wp.mesh.position.z - bp.z) < 6.5) {
              view3d.warZones.group.remove(wp.mesh);
              view3d.warZones.warplanes.splice(j, 1);
              hit = true;
              break;
            }
          }
        }
        if (hit || b.life <= 0) {
          this.group.remove(b.mesh);
          this.acidBolts.splice(i, 1);
        }
      }

      const ac = this.getActiveKrakenSub(view3d);
      if (!ac || !ac.krakenParts) return;

      // 2. Animate 8 sculpted tentacles & boiling acid ring
      ac._tentacleTime = (ac._tentacleTime || 0) + dt;
      const t = ac._tentacleTime;
      const thrash = ac.whirlpoolTimer > 0 ? 2.6 : 1.0;
      for (let i = 0; i < ac.krakenParts.tentacles.length; i++) {
        const tn = ac.krakenParts.tentacles[i];
        tn.pivot.rotation.x = Math.sin(t * 2.8 * thrash + i * 0.85) * (0.28 * thrash);
        tn.pivot.rotation.z = Math.cos(t * 2.1 * thrash + i * 1.1) * 0.16;
      }
      if (ac.krakenParts.acidRing) {
        ac.krakenParts.acidRing.rotation.z += dt * 0.9;
        ac.krakenParts.acidRing.material.opacity = 0.20 + 0.10 * Math.sin(t * 4.0);
      }

      const pos = ac.root.position;
      // 3. Passive Boiling Acid Aura melts nearby enemies every 0.6s
      ac._acidTick = (ac._acidTick || 0) - dt;
      if (ac._acidTick <= 0) {
        ac._acidTick = 0.6;
        this._damageEnemiesInRadius(pos.x, pos.y + 1.5, pos.z, 18.0, 4, view3d);
      }

      // 4. Charge & animate C Abyssal Whirlpool Super
      if (ac.whirlpoolTimer > 0) {
        ac.whirlpoolTimer = Math.max(0, ac.whirlpoolTimer - dt);
        if (ac.krakenParts.whirlpoolRing) {
          ac.krakenParts.whirlpoolRing.visible = true;
          ac.krakenParts.whirlpoolRing.rotation.z += dt * 9.0;
          if (ac.whirlpoolTimer <= 0) ac.krakenParts.whirlpoolRing.visible = false;
        }
        ac._whirlTick = (ac._whirlTick || 0) - dt;
        if (ac._whirlTick <= 0) {
          ac._whirlTick = 0.5;
          this._damageEnemiesInRadius(pos.x, pos.y + 2.0, pos.z, 42.0, 12, view3d);
        }
      } else {
        ac.whirlpoolCharge = Math.min(30.0, (ac.whirlpoolCharge || 0) + dt);
      }
    }

    getHudRows(view3d) {
      const ac = this.getActiveKrakenSub(view3d);
      if (!ac) return [];
      const pct = Math.min(100, Math.round(((ac.whirlpoolCharge || 0) / 30) * 100));
      const active = ac.whirlpoolTimer > 0;
      return [
        `<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(57,255,20,0.45) ${pct}%,rgba(15,23,42,0.85) ${pct}%);"><span>🌀 Kraken Whirlpool [C]</span><span class="timer-clock">${active ? "ACTIVE!" : pct >= 100 ? "READY!" : `${pct}%`}</span></div>`,
      ];
    }
  }

  DS.KrakenSub3D = createKrakenSub;
  DS.KrakenSubController = KrakenSubController;
})(window);
