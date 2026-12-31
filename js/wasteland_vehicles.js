/**
 * wasteland_vehicles.js
 * Exclusive Legendary Vehicles found ONLY inside Nuclear Wastelands (NEVER sold in the Shop!):
 * 1) Radiation-Proof Cyber-Rover (320 MPH · 25 HP · 100% Radiation Immune · Rapid Plasma Cannon)
 * 2) Nuclear Plasma Jet (2,000 MPH · 15 HP · 100% Radiation Immune · 3x Splash Plasma Missiles)
 * 3) Irradiated Railgun Tank (280 MPH · 30 HP · 100% Radiation Immune · 1-Shot Railgun Beam)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  const WASTELAND_CATALOG = [
    { kind: "rad_rover", label: "Radiation-Proof Cyber-Rover (450 MPH · 50 HP)" },
    { kind: "plasma_jet", label: "Nuclear Plasma Jet (2,000 MPH · 35 HP)" },
    { kind: "railgun_tank", label: "Irradiated Railgun Tank (360 MPH · 60 HP)" },
  ];

  function createWastelandVehicle(kind, scene, id, pScale) {
    const THREE = global.THREE;
    const Mat = THREE.MeshStandardMaterial || THREE.MeshLambertMaterial;
    const obsidian = new Mat({ color: 0x0b1120, metalness: 0.72, roughness: 0.24 });
    const gunmetal = new Mat({ color: 0x1e293b, metalness: 0.65, roughness: 0.3 });
    const neonGreen = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const toxicGlow = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const cyanVisor = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

    let v;
    if (kind === "plasma_jet") {
      v = new DS.FighterJet3D(scene, id, null, true);
      v.label = "Nuclear Plasma Jet";
      v.configKind = "plasma_jet";
      v.isWastelandExclusive = true;
      v.radiationImmune = true;
      v.weaponDamageMult = 5;
      v.weaponColor = 0x4ade80;
      const hp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.plasma_jet) || 35;
      v.armorHp = hp;
      v.maxArmorHp = hp;

      // Forward-swept dark-obsidian stealth delta wings + glowing green plasma nacelles
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.16, 2.2), obsidian);
      shroud.position.set(0, 0.18, -0.1);
      v.exteriorGroup.add(shroud);
      const coreL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 3.8), neonGreen);
      coreL.position.set(-1.35, 0.24, 0.2);
      v.exteriorGroup.add(coreL);
      const coreR = coreL.clone();
      coreR.position.x = 1.35;
      v.exteriorGroup.add(coreR);
      const noseGlow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.4, 8), toxicGlow);
      noseGlow.rotation.x = Math.PI / 2;
      noseGlow.position.set(0, 0.2, 2.9);
      v.exteriorGroup.add(noseGlow);
      v.setScale(Math.max(0.42, Math.min(1.25, pScale * 2.7)));
    } else if (kind === "railgun_tank") {
      v = new DS.ArmoredTank3D(scene, id, null, true);
      v.label = "Irradiated Railgun Tank";
      v.configKind = "railgun_tank";
      v.isWastelandExclusive = true;
      v.radiationImmune = true;
      v.weaponDamageMult = 8; // 1-shots Enemy Destroyers, Carriers & Tanks!
      v.weaponColor = 0x22c55e;
      const hp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.railgun_tank) || 60;
      v.armorHp = hp;
      v.maxArmorHp = hp;

      // Heavy obsidian reactive armor + elongated twin electromagnetic railgun rails
      const armor = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.55, 4.35), obsidian);
      armor.position.set(0, 0.72, 0);
      v.exteriorGroup.add(armor);
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 4.6), neonGreen);
      railL.position.set(-0.22, 1.55, 2.4);
      v.exteriorGroup.add(railL);
      const railR = railL.clone();
      railR.position.x = 0.22;
      v.exteriorGroup.add(railR);
      const reactor = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.35, 10), toxicGlow);
      reactor.position.set(0, 1.22, -1.5);
      v.exteriorGroup.add(reactor);
      v.setScale(Math.max(0.42, Math.min(1.2, pScale * 2.55)));
    } else {
      // Radiation-Proof Cyber-Rover (320 MPH, 25 HP, 100% Radiation Immune!)
      v = new DS.ArmoredTank3D(scene, id, null, true);
      v.label = "Radiation-Proof Cyber-Rover";
      v.configKind = "rad_rover";
      v.isWastelandExclusive = true;
      v.radiationImmune = true;
      v.weaponDamageMult = 4;
      v.weaponColor = 0x4ade80;
      const hp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.rad_rover) || 50;
      v.armorHp = hp;
      v.maxArmorHp = hp;

      // Sculpted 6x6 Armored Cyber-Rover (replaces tank shell with sleek sloped cyber-chassis & 6 off-road wheels!)
      if (v.exteriorGroup && v.exteriorGroup.clear) v.exteriorGroup.clear();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.78, 4.4), gunmetal);
      body.position.set(0, 0.88, 0);
      v.exteriorGroup.add(body);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 1.3), obsidian);
      hood.position.set(0, 0.92, 2.25);
      hood.rotation.x = 0.35;
      v.exteriorGroup.add(hood);
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 0.72, 4).rotateY(Math.PI / 4), cyanVisor);
      canopy.scale.set(1.12, 1.0, 1.65);
      canopy.position.set(0, 1.56, 0.15);
      v.exteriorGroup.add(canopy);
      const lightbar = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.14, 0.16), toxicGlow);
      lightbar.position.set(0, 0.95, 2.82);
      v.exteriorGroup.add(lightbar);
      // 6 Rugged Off-Road Tires with glowing neon-green wheel hubs
      const tireGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.42, 14).rotateZ(Math.PI / 2);
      const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.45, 8).rotateZ(Math.PI / 2);
      for (const sx of [-1.28, 1.28]) {
        for (const sz of [-1.55, 0.0, 1.55]) {
          const tire = new THREE.Mesh(tireGeo, obsidian);
          tire.position.set(sx, 0.52, sz);
          v.exteriorGroup.add(tire);
          const hub = new THREE.Mesh(hubGeo, neonGreen);
          hub.position.set(sx, 0.52, sz);
          v.exteriorGroup.add(hub);
        }
      }
      // Roof Twin-Plasma Turret + Rear Thruster Exhausts
      const tur = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.32, 8), gunmetal);
      tur.position.set(0, 2.02, -0.75);
      v.exteriorGroup.add(tur);
      for (const tx of [-0.16, 0.16]) {
        const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.5, 8).rotateX(Math.PI / 2), neonGreen);
        brl.position.set(tx, 2.06, 0.05);
        v.exteriorGroup.add(brl);
      }
      for (const ex of [-0.65, 0.65]) {
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.45, 10).rotateX(Math.PI / 2), cyanVisor);
        exh.position.set(ex, 0.85, -2.3);
        v.exteriorGroup.add(exh);
      }
      v.setScale(Math.max(0.38, Math.min(1.12, pScale * 2.35)));
    }
    return v;
  }

  class WastelandDropManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this.drops = []; // [{ id, zoneId, kind, label, lon, lat, vehicle, mesh, spawned3D, claimed }]
      this.cores = []; // [{ id, zoneId, coreType, label, value, lon, lat, expiresMs, mesh, spawned3D, collected }]
      this._nextId = 1;
      this._seededZones = new Set();
      this._beamGeo = new THREE.CylinderGeometry(0.55, 1.05, 195, 10, 1, true);
      this._ringGeo = new THREE.RingGeometry(1.8, 3.0, 20);
      this._ringGeo.rotateX(-Math.PI / 2);
      this._coreGeo = new THREE.OctahedronGeometry(1.15, 0);
    }

    _createCoreMesh(isPlutonium) {
      const THREE = global.THREE;
      const col = isPlutonium ? 0x38bdf8 : 0x4ade80;
      const g = new THREE.Group();
      const core = new THREE.Mesh(this._coreGeo, new THREE.MeshBasicMaterial({ color: col, fog: false }));
      core.position.y = 1.8;
      g.add(core);
      const beam = new THREE.Mesh(
        this._beamGeo,
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      beam.position.y = 97.5;
      g.add(beam);
      this.group.add(g);
      return g;
    }

    _createRadBeacon(x, y, z) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const beam = new THREE.Mesh(
        this._beamGeo,
        new THREE.MeshBasicMaterial({
          color: 0x22c55e,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        })
      );
      beam.position.y = 97.5;
      g.add(beam);
      const ring = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
      );
      ring.position.y = 0.25;
      g.add(ring);
      this.group.add(g);
      return g;
    }

    _seedForZone(zone, rw) {
      if (!zone || this._seededZones.has(zone.id)) return;
      this._seededZones.add(zone.id);
      const nowMs = Date.now();
      const DROP_LIFETIME_MS = 10 * 60 * 1000; // 10 minutes to brave Ground Zero and claim!
      // If this wasteland's 5-minute window already expired before a page reload, NEVER respawn its drops!
      if (zone.dropsExpiresMs && nowMs >= zone.dropsExpiresMs) return;
      if (!zone.dropsExpiresMs) zone.dropsExpiresMs = nowMs + DROP_LIFETIME_MS;
      if (!Array.isArray(zone.dropsClaimed)) zone.dropsClaimed = [];
      const expiresMs = zone.dropsExpiresMs;

      const isTsar = (zone.radiusDeg || 24) >= 80;
      // Tsar Mega-Nuke -> ALL 3 exclusive vehicles;
      // Small Nuclear Bomb -> weighted rarity: Plasma Jet (55%, highest) > Railgun Tank (30%) > Cyber-Rover (15%, rarest)!
      let picks;
      if (isTsar) {
        picks = WASTELAND_CATALOG.slice();
      } else {
        const roll = Math.random();
        const chosenKind = zone.chosenDropKind || (roll < 0.15 ? "rad_rover" : roll < 0.45 ? "railgun_tank" : "plasma_jet");
        zone.chosenDropKind = chosenKind;
        picks = [WASTELAND_CATALOG.find((w) => w.kind === chosenKind) || WASTELAND_CATALOG[1]];
      }
      picks = picks.filter((spec) => !zone.dropsClaimed.includes(spec.kind));
      if (!Array.isArray(zone.coresCollected)) zone.coresCollected = [];

      const isDryLandCore = (cLon, cLat) => {
        const u = (((cLon + 180) / 360) % 1 + 1) % 1;
        const v = Math.max(0.01, Math.min(0.99, (90 - cLat) / 180));
        const inCustomLand = Boolean(DS.customCountry && DS.customCountry.isInsideCountry && DS.customCountry.isInsideCountry(cLon, cLat));
        return inCustomLand || Boolean(rw && rw.earthHeight && rw._sampleGrid(rw.earthHeight, u, v) >= 0.32);
      };
      // Seed Uranium (10,000 coins) & Plutonium (30,000 coins) Cores on dry land!
      const coreSpecs = isTsar
        ? [
            ...Array.from({ length: 3 }, (_, i) => ({ id: `u_${i}`, coreType: "uranium", kind: "uranium_core", label: "Uranium Core", value: 10000, minF: 0.28, maxF: 0.60 })),
            ...Array.from({ length: 5 }, (_, i) => ({ id: `p_${i}`, coreType: "plutonium", kind: "plutonium_core", label: "Plutonium Core", value: 30000, minF: 0.02, maxF: 0.26 })),
          ]
        : [
            { id: "u_0", coreType: "uranium", kind: "uranium_core", label: "Uranium Core", value: 10000, minF: 0.25, maxF: 0.55 },
            { id: "p_0", coreType: "plutonium", kind: "plutonium_core", label: "Plutonium Core", value: 30000, minF: 0.02, maxF: 0.22 },
          ];
      const radDegC = zone.radiusDeg || 24;
      for (let ci = 0; ci < coreSpecs.length; ci++) {
        const cs = coreSpecs[ci];
        if (zone.coresCollected.includes(cs.id)) continue;
        let cLon = null, cLat = null;
        for (let att = 0; att < 28; att++) {
          const ang = ci * 1.9 + Math.random() * Math.PI * 2;
          const r = radDegC * (cs.minF + Math.random() * (cs.maxF - cs.minF));
          const tl = (((zone.lon + Math.cos(ang) * r + 180) % 360) + 360) % 360 - 180;
          const ta = Math.max(-58, Math.min(72, zone.lat + Math.sin(ang) * r));
          if (isDryLandCore(tl, ta)) { cLon = tl; cLat = ta; break; }
        }
        if (cLon !== null) {
          this.cores.push({ id: cs.id, zoneId: zone.id, coreType: cs.coreType, kind: cs.kind, label: cs.label, value: cs.value, lon: cLon, lat: cLat, expiresMs, mesh: null, spawned3D: false, collected: false });
        }
      }
      if (picks.length === 0) return;

      for (let pi = 0; pi < picks.length; pi++) {
        const spec = picks[pi];
        let lon = null;
        let lat = null;
        // Rarer items spawn closer to Ground Zero (EXTREME radiation core!):
        // rad_rover (rarest): 0-10% | railgun_tank (rare): 10-24% | plasma_jet (common): 22-40%
        const radDeg = zone.radiusDeg || 24;
        const [minFrac, maxFrac] =
          spec.kind === "rad_rover" ? [0.0, 0.10] :
          spec.kind === "railgun_tank" ? [0.10, 0.24] :
          [0.22, 0.40];
        const minR = Math.min(2.5, radDeg * minFrac);
        const targetR = Math.min(18.0, radDeg * maxFrac);
        const isDryLand = (cLon, cLat) => {
          const u = (((cLon + 180) / 360) % 1 + 1) % 1;
          const v = Math.max(0.01, Math.min(0.99, (90 - cLat) / 180));
          const inCustomLand = Boolean(DS.customCountry && DS.customCountry.isInsideCountry && DS.customCountry.isInsideCountry(cLon, cLat));
          if (!inCustomLand && (!rw || !rw.earthHeight || rw._sampleGrid(rw.earthHeight, u, v) < 0.32)) return false;
          // Keep all wasteland drops clearly separated (>= 7.5 deg apart) so icons never stack on top of each other!
          return !this.drops.some((o) => Math.hypot(o.lon - cLon, o.lat - cLat) < 7.5);
        };
        // 1. Try preferred rarity ring near Ground Zero first
        for (let attempt = 0; attempt < 36; attempt++) {
          const ang = (pi * 2.1) + Math.random() * Math.PI * 2;
          const r = minR + Math.random() * Math.max(0.5, targetR - minR);
          const cLon = (((zone.lon + Math.cos(ang) * r + 180) % 360) + 360) % 360 - 180;
          const cLat = Math.max(-58, Math.min(72, zone.lat + Math.sin(ang) * r));
          if (isDryLand(cLon, cLat)) { lon = cLon; lat = cLat; break; }
        }
        // 2. If Ground Zero is offshore (ocean), deterministically spiral outward to closest dry land inside blast!
        if (lon === null) {
          const maxScanR = radDeg * 0.85;
          const stepR = Math.max(2.0, maxScanR / 22);
          for (let r = Math.max(2.0, minR); r <= maxScanR && lon === null; r += stepR) {
            for (let a = 0; a < 24; a++) {
              const ang = pi * 2.1 + (a / 24) * Math.PI * 2;
              const cLon = (((zone.lon + Math.cos(ang) * r + 180) % 360) + 360) % 360 - 180;
              const cLat = Math.max(-58, Math.min(72, zone.lat + Math.sin(ang) * r));
              if (isDryLand(cLon, cLat)) { lon = cLon; lat = cLat; break; }
            }
          }
        }
        if (lon === null || lat === null) continue;
        this.drops.push({
          id: this._nextId++,
          zoneId: zone.id,
          kind: spec.kind,
          label: spec.label,
          lon,
          lat,
          expiresMs,
          vehicle: null,
          mesh: null,
          spawned3D: false,
          claimed: false,
        });
      }
    }

    update(dt, focus, view3d) {
      if (!focus || !view3d || !view3d.nukes || !view3d.airports) return;
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return;
      rw._ensureBaked();

      const zones = view3d.nukes.nukedZones || [];
      if (zones.length === 0) {
        if (this.drops.length > 0 || this.cores.length > 0) {
          for (const d of this.drops) if (d.mesh) this.group.remove(d.mesh);
          for (const c of this.cores) if (c.mesh) this.group.remove(c.mesh);
          this.drops.length = 0;
          this.cores.length = 0;
          this._seededZones.clear();
        }
        return;
      }
      for (const z of zones) this._seedForZone(z, rw);

      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * tileSpan;
      const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;

      const nowMs = Date.now();
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        if (d.vehicle && d.vehicle.movedByPlayer && !d.claimed) {
          d.claimed = true;
          const z = zones.find((zz) => zz.id === d.zoneId);
          if (z) {
            if (!Array.isArray(z.dropsClaimed)) z.dropsClaimed = [];
            if (!z.dropsClaimed.includes(d.kind)) z.dropsClaimed.push(d.kind);
          }
          if (d.mesh) { this.group.remove(d.mesh); d.mesh = null; }
          if (DS.inventory) DS.inventory.add(d.kind, d.label);
          if (DS.coins) DS.coins.add(500, `Claimed Wasteland-Exclusive ${d.label}!`);
          if (DS.worldPersistence) DS.worldPersistence.saveFromView(view3d);
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "end", text: `☢️ UNLOCKED! ${d.label} added permanently to Inventory! (+500 🪙)` });
          }
          this.drops.splice(i, 1);
          continue;
        }
        // Despawn unclaimed wasteland-exclusive drops after 5 minutes!
        if (d.expiresMs && nowMs >= d.expiresMs) {
          if (d.mesh) { this.group.remove(d.mesh); d.mesh = null; }
          if (d.vehicle && !d.vehicle.movedByPlayer) {
            d.vehicle.dispose();
            const idx = view3d.airports.aircraft.indexOf(d.vehicle);
            if (idx >= 0) view3d.airports.aircraft.splice(idx, 1);
          }
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "hit", text: `☢️ EXPIRED: ${d.label} disappeared in the wasteland!` });
          }
          this.drops.splice(i, 1);
          continue;
        }
        if (d.spawned3D && d.vehicle && !view3d.airports.aircraft.includes(d.vehicle)) {
          if (d.mesh) { this.group.remove(d.mesh); d.mesh = null; }
          d.vehicle = null;
          this.drops.splice(i, 1);
          continue;
        }
        const base = rw.lonLatToWorldXZ(d.lon, d.lat, tileSpan);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        const wx = base.wx + wrapIdx * worldW;
        const wz = base.wz;
        const dist = Math.hypot(wx - focus.x, wz - focus.z);

        if (!d.spawned3D && dist < tileSpan * 1.4) {
          const sy = view3d.sampleWorldHeight(wx, wz);
          if (sy !== null && (!view3d.sampleFluidInfo || !view3d.sampleFluidInfo(wx, wz).inFluid)) {
            const v = createWastelandVehicle(d.kind, this.scene, view3d.airports._nextId++, pScale);
            v._isVehicleDrop = true;
            v.root.position.set(wx, sy + 0.14, wz);
            v.yaw = Math.random() * Math.PI * 2;
            v.root.rotation.y = v.yaw;
            view3d.airports.aircraft.push(v);
            d.vehicle = v;
            d.mesh = this._createRadBeacon(wx, sy, wz);
            d.spawned3D = true;
          }
        }
        if (d.mesh) {
          d.mesh.rotation.y += dt * 1.4;
          d.mesh.visible = dist < tileSpan * 2.2;
        }
      }
      // Update & collect Uranium & Plutonium Cores into Inventory (sell for coins OR enhance a vehicle!)
      for (let i = this.cores.length - 1; i >= 0; i--) {
        const c = this.cores[i];
        if (c.collected || (c.expiresMs && nowMs >= c.expiresMs)) {
          if (c.mesh) { this.group.remove(c.mesh); c.mesh = null; }
          this.cores.splice(i, 1);
          continue;
        }
        const base = rw.lonLatToWorldXZ(c.lon, c.lat, tileSpan);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        const wx = base.wx + wrapIdx * worldW, wz = base.wz;
        const dist = Math.hypot(wx - focus.x, wz - focus.z);
        if (dist < 6.5) {
          c.collected = true;
          if (c.mesh) { this.group.remove(c.mesh); c.mesh = null; }
          const z = zones.find((zz) => zz.id === c.zoneId);
          if (z) { if (!Array.isArray(z.coresCollected)) z.coresCollected = []; z.coresCollected.push(c.id); }
          if (DS.inventory) DS.inventory.add(c.kind, c.label);
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({ type: "end", text: `⚡ COLLECTED ${c.label.toUpperCase()}! Sell in Shop or Enhance a vehicle!` });
          }
          if (DS.worldPersistence) DS.worldPersistence.saveFromView(view3d);
          this.cores.splice(i, 1);
          continue;
        }
        if (dist < tileSpan * 1.9) {
          if (!c.spawned3D) {
            const hy = view3d.sampleWorldHeight(wx, wz);
            if (hy !== null) {
              c.mesh = this._createCoreMesh(c.coreType === "plutonium");
              c.mesh.position.set(wx, hy, wz);
              c.spawned3D = true;
            }
          } else if (c.mesh && c.mesh.children[0]) {
            c.mesh.children[0].rotation.y += dt * 2.5;
          }
        } else if (c.spawned3D && dist > tileSpan * 2.4) {
          if (c.mesh) { this.group.remove(c.mesh); c.mesh = null; }
          c.spawned3D = false;
        }
      }
    }
  }

  DS.WASTELAND_VEHICLE_KINDS = new Set(WASTELAND_CATALOG.map((w) => w.kind));
  DS.createWastelandVehicle = createWastelandVehicle;
  DS.WastelandDropManager = WastelandDropManager;
})(window);
