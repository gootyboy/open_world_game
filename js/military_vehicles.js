/**
 * military_vehicles.js
 * Exclusive War-Zone Military Vehicles (only spawn inside active War Zones with Gold Sky Beacons!):
 * 1) FighterJet3D  — Supersonic 1,450 MPH Stealth Fighter Jet (3 HP Armor, Q Homing Missiles, X Flares)
 * 2) ArmoredTank3D — Heavy All-Terrain Battle Tank (5 HP Armor, Q Main Cannon)
 * 3) AttackHeli3D  — Fast 260 MPH Stealth Gunship Helicopter (3 HP Armor, Q Rockets, X Flares)
 * Plus WarVehicleSpawner that drops rare gold-beaconed military vehicles inside active war zones!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createMilitaryCockpit(THREE, accentColor) {
    const g = new THREE.Group();
    g.visible = false;
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const hudMat = new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.65), darkMat);
    dash.position.set(0, 0.62, 0.78);
    g.add(dash);
    // Glowing tactical HUD glass reticle
    const hudGlass = new THREE.Mesh(new THREE.RingGeometry(0.10, 0.125, 20), hudMat);
    hudGlass.position.set(0, 1.02, 0.92);
    g.add(hudGlass);
    const crossH = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.015), hudMat);
    crossH.position.set(0, 1.02, 0.92);
    g.add(crossH);
    const crossV = new THREE.Mesh(new THREE.PlaneGeometry(0.015, 0.24), hudMat);
    crossV.position.set(0, 1.02, 0.92);
    g.add(crossV);
    for (const sx of [-0.68, 0.68]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.07), darkMat);
      strut.position.set(sx, 1.02, 0.76);
      strut.rotation.x = -0.35;
      g.add(strut);
    }
    return g;
  }

  class FighterJet3D {
    constructor(scene, id, hubKey, isHyper = false) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.airportKey = hubKey;
      this.type = "fighter";
      this.isHyper = Boolean(isHyper);
      this.label = isHyper ? "Hypersonic Jet (2,500 MPH)" : "Supersonic Fighter Jet";
      this.isMilitary = true;
      this.movedByPlayer = false;
      this.armorHp = isHyper ? 5 : 3;
      this.maxArmorHp = isHyper ? 5 : 3;

      this.root = new THREE.Group();
      this.body = new THREE.Group();
      this.root.add(this.body);
      this.exteriorGroup = new THREE.Group();
      this.body.add(this.exteriorGroup);

      const stealthMat = new THREE.MeshLambertMaterial({ color: isHyper ? 0x111827 : 0x334155 });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const goldMat = new THREE.MeshBasicMaterial({ color: isHyper ? 0xf43f5e : 0xfacc15 });
      const glassMat = new THREE.MeshLambertMaterial({ color: isHyper ? 0xfacc15 : 0x38bdf8, transparent: true, opacity: 0.80 });
      const burnerMat = new THREE.MeshBasicMaterial({ color: isHyper ? 0xf43f5e : 0x38bdf8 });

      // Sleek needle fuselage & pointed nosecone
      const fuse = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 5.6), stealthMat);
      fuse.position.set(0, 0.72, 0);
      this.exteriorGroup.add(fuse);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.2, 6), darkMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 0.72, 3.85);
      this.exteriorGroup.add(nose);

      // Swept stealth delta wings + gold squadron stripes
      const wing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 2.4), stealthMat);
      wing.position.set(0, 0.66, -0.35);
      this.exteriorGroup.add(wing);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.85, 0.16, 0.28), goldMat);
      stripe.position.set(0, 0.67, 0.35);
      this.exteriorGroup.add(stripe);

      // Twin canted vertical tail stabilizers
      for (const sx of [-0.65, 0.65]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 1.4), darkMat);
        fin.position.set(sx, 1.38, -2.15);
        fin.rotation.z = sx > 0 ? -0.28 : 0.28;
        this.exteriorGroup.add(fin);
        // Twin supersonic afterburners
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.55, 8), darkMat);
        nozzle.rotation.x = Math.PI / 2;
        nozzle.position.set(sx * 0.55, 0.70, -2.95);
        this.exteriorGroup.add(nozzle);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 8), burnerMat);
        flame.rotation.x = -Math.PI / 2;
        flame.position.set(sx * 0.55, 0.70, -3.75);
        this.exteriorGroup.add(flame);
      }

      // Bubble fighter canopy
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.56, 10, 8), glassMat);
      canopy.scale.set(0.92, 0.72, 2.1);
      canopy.position.set(0, 1.12, 1.2);
      this.exteriorGroup.add(canopy);

      // Under-wing air-to-air missiles
      const misMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      for (const sx of [-2.4, -1.6, 1.6, 2.4]) {
        const mis = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6), misMat);
        mis.rotation.x = Math.PI / 2;
        mis.position.set(sx, 0.48, 0.1);
        this.exteriorGroup.add(mis);
      }

      this.cockpitInterior = createMilitaryCockpit(THREE, 0x22c55e);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.05, 0.22);

      this.yaw = 0; this.pitch = 0; this.roll = 0;
      this.speed = 0; this.velY = 0; this.throttle = 0;
      this.onGround = true; this.scale = 1.0;
      this.scene.add(this.root);
    }
    setScale(s) { this.scale = s; this.root.scale.setScalar(s); }
    setFirstPersonView(fp) { this.exteriorGroup.visible = !fp; this.cockpitInterior.visible = Boolean(fp); }
    updateVisuals() {
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
    }
    dispose() { this.scene.remove(this.root); }
  }

  class ArmoredTank3D {
    constructor(scene, id, hubKey, isHyper = false) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.airportKey = hubKey;
      this.type = "tank";
      this.isHyper = Boolean(isHyper);
      this.label = isHyper ? "Titan Battle Tank (200 MPH)" : "Armored Battle Tank";
      this.isMilitary = true;
      this.movedByPlayer = false;
      this.armorHp = isHyper ? 10 : 5;
      this.maxArmorHp = isHyper ? 10 : 5;

      this.root = new THREE.Group();
      this.body = new THREE.Group();
      this.root.add(this.body);
      this.exteriorGroup = new THREE.Group();
      this.body.add(this.exteriorGroup);

      const oliveMat = new THREE.MeshLambertMaterial({ color: isHyper ? 0x1e293b : 0x3f6212 });
      const darkOlive = new THREE.MeshLambertMaterial({ color: isHyper ? 0x0f172a : 0x365314 });
      const treadMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const goldStar = new THREE.MeshBasicMaterial({ color: isHyper ? 0xf43f5e : 0xfacc15 });

      // Heavy armored hull
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 3.8), oliveMat);
      hull.position.set(0, 0.62, 0);
      this.exteriorGroup.add(hull);

      // Left & right armored caterpillar treads
      for (const sx of [-1.08, 1.08]) {
        const tread = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 4.05), treadMat);
        tread.position.set(sx, 0.36, 0);
        this.exteriorGroup.add(tread);
      }

      // Armored turret + long main cannon barrel
      this.turret = new THREE.Group();
      this.turret.position.set(0, 1.18, -0.1);
      const tBox = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 1.85), darkOlive);
      this.turret.add(tBox);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 8), treadMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.04, 2.25);
      this.turret.add(barrel);
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.06), goldStar);
      badge.position.set(0, 0.06, 0.94);
      this.turret.add(badge);
      this.exteriorGroup.add(this.turret);

      this.cockpitInterior = createMilitaryCockpit(THREE, 0xfacc15);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.18, 0.18);

      this.yaw = 0; this.pitch = 0; this.roll = 0;
      this.speed = 0; this.velY = 0; this.steerAngle = 0;
      this.onGround = true; this.scale = 1.0;
      this.scene.add(this.root);
    }
    setScale(s) { this.scale = s; this.root.scale.setScalar(s); }
    setFirstPersonView(fp) { this.exteriorGroup.visible = !fp; this.cockpitInterior.visible = Boolean(fp); }
    updateVisuals() {
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
    }
    dispose() { this.scene.remove(this.root); }
  }

  class AttackHeli3D {
    constructor(scene, id, hubKey, isHyper = false) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.airportKey = hubKey;
      this.type = "attack_heli";
      this.isHyper = Boolean(isHyper);
      this.label = isHyper ? "Hyper Attack Copter (500 MPH)" : "Stealth Attack Helicopter";
      this.isMilitary = true;
      this.movedByPlayer = false;
      this.armorHp = isHyper ? 5 : 3;
      this.maxArmorHp = isHyper ? 5 : 3;

      this.root = new THREE.Group();
      this.body = new THREE.Group();
      this.root.add(this.body);
      this.exteriorGroup = new THREE.Group();
      this.body.add(this.exteriorGroup);

      const blackMat = new THREE.MeshLambertMaterial({ color: isHyper ? 0x111827 : 0x1e293b });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const goldMat = new THREE.MeshBasicMaterial({ color: isHyper ? 0xf43f5e : 0xfacc15 });
      const glassMat = new THREE.MeshLambertMaterial({ color: isHyper ? 0xfacc15 : 0x38bdf8, transparent: true, opacity: 0.78 });

      const fuse = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.95, 3.6), blackMat);
      fuse.position.set(0, 1.05, 0.2);
      this.exteriorGroup.add(fuse);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.56, 1.55), glassMat);
      canopy.position.set(0, 1.22, 1.35);
      canopy.rotation.x = 0.22;
      this.exteriorGroup.add(canopy);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 3.1), darkMat);
      boom.position.set(0, 1.20, -2.8);
      this.exteriorGroup.add(boom);

      // Stub weapon wings with rocket pods
      const stubWing = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.14, 0.75), darkMat);
      stubWing.position.set(0, 0.92, 0.4);
      this.exteriorGroup.add(stubWing);
      for (const sx of [-1.45, 1.45]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.15, 8), goldMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(sx, 0.76, 0.5);
        this.exteriorGroup.add(pod);
      }

      // Main & tail rotors (spin down completely when landed!)
      this.mainRotor = new THREE.Group();
      this.mainRotor.position.set(0, 1.88, 0.2);
      this.mainRotor.add(new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.06, 0.24), darkMat));
      this.mainRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 5.8), darkMat));
      this.exteriorGroup.add(this.mainRotor);

      this.tailRotor = new THREE.Group();
      this.tailRotor.position.set(0.22, 1.38, -4.15);
      this.tailRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.16), goldMat));
      this.exteriorGroup.add(this.tailRotor);

      this.cockpitInterior = createMilitaryCockpit(THREE, 0x38bdf8);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.22, 0.55);

      this.yaw = 0; this.pitch = 0; this.roll = 0;
      this.speed = 0; this.velX = 0; this.velY = 0; this.velZ = 0;
      this.rotorSpeed = 0; this.onGround = true; this.scale = 1.0;
      this.scene.add(this.root);
    }
    setScale(s) { this.scale = s; this.root.scale.setScalar(s); }
    setFirstPersonView(fp) { this.exteriorGroup.visible = !fp; this.cockpitInterior.visible = Boolean(fp); }
    updateVisuals(dt, active) {
      const isIdle = this.onGround && this.speed < 0.5 && Math.abs(this.velY) < 0.15;
      const targetSpin = active && !isIdle ? 24.0 : 0.0;
      this.rotorSpeed += (targetSpin - this.rotorSpeed) * Math.min(1, dt * 2.4);
      if (this.rotorSpeed > 0.08) {
        this.mainRotor.rotation.y += this.rotorSpeed * dt;
        this.tailRotor.rotation.x += this.rotorSpeed * 1.9 * dt;
      } else if (targetSpin === 0) {
        this.rotorSpeed = 0;
      }
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
    }
    dispose() { this.scene.remove(this.root); }
  }

  /**
   * Manages global War-Zone Rare Military Drops (Supersonic Fighter Jet, Armored Tank, Attack Heli):
   * - Immediately places rare drops on dry land inside every active war (6 across Earth in Full World War!)
   *   so they appear right away as ⭐ on the minimap & full-screen map!
   * - Streams the 3D military vehicle + tall pulsing Gold Sky Beacon into the world as you approach!
   */
  class WarVehicleSpawner {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this.drops = []; // [{ id, warId, kind, label, lon, lat, vehicle, mesh, spawned3D, claimed }]
      this._seededWars = new Set();
      this._nextDropId = 1;
      this._time = 0;
      this._beamGeo = new THREE.CylinderGeometry(0.55, 1.0, 180, 10, 1, true);
    }

    _createGoldBeacon(x, y, z) {
      const THREE = global.THREE;
      const beam = new THREE.Mesh(
        this._beamGeo,
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.50,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        })
      );
      beam.position.set(x, y + 90, z);
      this.group.add(beam);
      return beam;
    }

    _pickLandInWar(war, rw, warZones) {
      const boxes = war.isFullWorldWar
        ? (DS.COUNTRY_BOXES || []).filter((b) => !["Europe", "South America", "Africa", "Central America", "Antarctica"].includes(b[0]))
        : [war.boxA, war.boxB].filter(Boolean);
      for (let tries = 0; tries < 60; tries++) {
        const box = boxes[Math.floor(Math.random() * boxes.length)];
        if (!box) continue;
        const [, lon0, lon1, lat0, lat1] = box;
        const padLon = Math.min(1.2, (lon1 - lon0) * 0.15);
        const padLat = Math.min(1.2, (lat1 - lat0) * 0.15);
        const lon = (lon0 + padLon) + Math.random() * Math.max(0.2, (lon1 - lon0) - padLon * 2);
        const lat = Math.max(-58, Math.min(72, (lat0 + padLat) + Math.random() * Math.max(0.2, (lat1 - lat0) - padLat * 2)));
        const u = (((lon + 180) / 360) % 1 + 1) % 1;
        const v = Math.max(0.01, Math.min(0.99, (90 - lat) / 180));
        if (rw._sampleGrid(rw.earthHeight, u, v) < 0.34) continue;
        // Strictly guarantee the star falls INSIDE the exact red war country shape (never outside!)
        if (warZones && warZones.getWarAtLonLat && warZones.getWarAtLonLat(lon, lat) !== war) continue;
        return { lon: Number(lon.toFixed(2)), lat: Number(lat.toFixed(2)) };
      }
      const fallback = war.centerA || { lon: 10, lat: 30 };
      return { lon: fallback.lon, lat: fallback.lat };
    }

    _seedDropsForWar(war, rw, warZones) {
      if (this._seededWars.has(war.id)) return;
      this._seededWars.add(war.id);
      // Same drop count (6 in Full World War, 2 in 2-country war), but Full World War drops ULTRA-RARE Hyper items!
      const count = war.isFullWorldWar ? 6 : 2;
      const kinds = war.isFullWorldWar
        ? [
            ["hyper_fighter", "Hypersonic Jet (1,800 MPH · 5 HP)"],
            ["hyper_tank", "Titan Battle Tank (200 MPH · 10 HP)"],
            ["hyper_heli", "Hyper Attack Copter (500 MPH · 5 HP)"],
          ]
        : [
            ["fighter", "Supersonic Fighter Jet"],
            ["tank", "Armored Battle Tank"],
            ["attack_heli", "Stealth Attack Helicopter"],
          ];
      for (let i = 0; i < count; i++) {
        const pt = this._pickLandInWar(war, rw, warZones);
        const [kind, label] = kinds[(war.id + i) % kinds.length];
        this.drops.push({
          id: this._nextDropId++,
          warId: war.id,
          kind,
          label,
          lon: pt.lon,
          lat: pt.lat,
          vehicle: null,
          mesh: null,
          spawned3D: false,
          claimed: false,
        });
      }
    }

    _createMilitaryByKind(kind, view3d) {
      const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const isHyper = String(kind).startsWith("hyper_");
      let v;
      if (DS.WASTELAND_VEHICLE_KINDS && DS.WASTELAND_VEHICLE_KINDS.has(kind) && DS.createWastelandVehicle) {
        return DS.createWastelandVehicle(kind, this.scene, view3d.airports._nextId++, pScale);
      }
      if (kind === "speedboat" && DS.Speedboat3D) {
        v = new DS.Speedboat3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.32, Math.min(0.95, pScale * 2.1)));
      } else if (kind === "yacht" && DS.Yacht3D) {
        v = new DS.Yacht3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.35, Math.min(1.05, pScale * 2.2)));
      } else if (kind === "cargo_ship" && DS.CargoShip3D) {
        v = new DS.CargoShip3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.4, Math.min(1.2, pScale * 2.5)));
      } else if (kind === "patrol_boat" && DS.PatrolBoat3D) {
        v = new DS.PatrolBoat3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.35, Math.min(1.05, pScale * 2.2)));
      } else if (kind === "submarine" && DS.Submarine3D) {
        v = new DS.Submarine3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.36, Math.min(1.1, pScale * 2.3)));
      } else if (kind === "stealth_sub" && DS.StealthSub3D) {
        v = new DS.StealthSub3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.38, Math.min(1.15, pScale * 2.4)));
      } else if (kind === "kraken_sub" && DS.KrakenSub3D) {
        v = new DS.KrakenSub3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.42, Math.min(1.25, pScale * 2.6)));
      } else if (kind === "destroyer_player" && DS.PlayerDestroyer3D) {
        v = new DS.PlayerDestroyer3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.45, Math.min(1.3, pScale * 2.8)));
      } else if (kind === "carrier_player" && DS.PlayerCarrier3D) {
        v = new DS.PlayerCarrier3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.55, Math.min(1.35, pScale * 3.2)));
      } else if (kind === "car" && DS.Car3D) {
        v = new DS.Car3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.28, Math.min(0.85, pScale * 1.9)));
      } else if (kind === "helicopter" && DS.Helicopter3D) {
        v = new DS.Helicopter3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.34, Math.min(1.0, pScale * 2.2)));
      } else if (kind === "stealth_bomber") {
        v = new FighterJet3D(this.scene, view3d.airports._nextId++, null, true);
        v.label = "B-2 Stealth Bomber";
        v.configKind = "stealth_bomber";
        const cfgHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.stealth_bomber) || 8;
        v.armorHp = cfgHp;
        v.maxArmorHp = cfgHp;
        // Sculpted B-2 Flying-Wing carbon-black delta shroud!
        const THREE = global.THREE;
        const wingMat = new (THREE.MeshStandardMaterial || THREE.MeshLambertMaterial)({ color: 0x0f172a, metalness: 0.7, roughness: 0.25 });
        const b2Wing = new THREE.Mesh(new THREE.ConeGeometry(3.2, 3.6, 3), wingMat);
        b2Wing.rotation.x = Math.PI / 2;
        b2Wing.scale.set(1.35, 1.0, 0.08);
        b2Wing.position.set(0, 0.12, -0.2);
        v.exteriorGroup.add(b2Wing);
        v.setScale(Math.max(0.42, Math.min(1.25, pScale * 2.7)));
      } else if (kind === "mega_tank") {
        v = new ArmoredTank3D(this.scene, view3d.airports._nextId++, null, true);
        v.label = "Goliath Siege Tank";
        v.configKind = "mega_tank";
        const cfgHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.mega_tank) || 18;
        v.armorHp = cfgHp;
        v.maxArmorHp = cfgHp;
        v.setScale(Math.max(0.40, Math.min(1.15, pScale * 2.5)));
      } else if (kind === "alien_spaceship" && DS.AlienSpaceship3D) {
        v = DS.AlienSpaceship3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.45, Math.min(1.25, pScale * 2.6)));
      } else if (kind === "laser_tank" && DS.PlayerLaserTank3D) {
        v = DS.PlayerLaserTank3D(this.scene, view3d.airports._nextId++, null);
        v.setScale(Math.max(0.42, Math.min(1.15, pScale * 2.5)));
      } else if (kind === "fighter" || kind === "hyper_fighter") {
        v = new FighterJet3D(this.scene, view3d.airports._nextId++, null, isHyper);
        v.setScale(Math.max(0.35, Math.min(1.1, pScale * 2.4)));
      } else if (kind === "tank" || kind === "hyper_tank") {
        v = new ArmoredTank3D(this.scene, view3d.airports._nextId++, null, isHyper);
        v.setScale(Math.max(0.32, Math.min(0.95, pScale * 2.1)));
      } else {
        v = new AttackHeli3D(this.scene, view3d.airports._nextId++, null, isHyper);
        v.setScale(Math.max(0.35, Math.min(1.05, pScale * 2.3)));
      }
      return v;
    }

    spawnVehicleForPlayer(kind, view3d) {
      if (kind === "kraken_bait") {
        if (DS.bossManager && DS.bossManager.kraken) DS.bossManager.kraken.dropBaitAtPlayer(view3d);
        return true;
      }
      if (kind === "alien_beacon") {
        if (DS.bossManager && DS.bossManager.alien) DS.bossManager.alien.spawnLevel3Boss(view3d, true);
        return true;
      }
      if (!view3d || !view3d.airports || !view3d._playerPos) return null;
      const pPos = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;
      const yaw = view3d._activeAircraft ? view3d._activeAircraft.yaw : (view3d._playerYaw || 0);
      let sx = pPos.x + Math.sin(yaw) * 4.5;
      let sz = pPos.z + Math.cos(yaw) * 4.5;

      const v = this._createMilitaryByKind(kind, view3d);
      let y;
      if ((v.isWatercraft || v.isWaterVehicle) && view3d.sampleFluidInfo) {
        // Probe nearby water if on shore, and ALWAYS use sampleRenderedSurfaceY (never undefined fluidY!)
        let foundWater = false;
        const f0 = view3d.sampleFluidInfo(sx, sz);
        if (f0 && f0.inFluid) {
          const wy = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(sx, sz) : null;
          y = wy !== null ? wy : pPos.y;
          foundWater = true;
        } else {
          for (let r = 4; r <= 44 && !foundWater; r += 4) {
            for (let a = 0; a < 12; a++) {
              const ang = yaw + (a / 12) * Math.PI * 2;
              const tx = pPos.x + Math.sin(ang) * r;
              const tz = pPos.z + Math.cos(ang) * r;
              const fi = view3d.sampleFluidInfo(tx, tz);
              if (fi && fi.inFluid) {
                sx = tx;
                sz = tz;
                const wy = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(tx, tz) : null;
                y = wy !== null ? wy : pPos.y;
                foundWater = true;
                break;
              }
            }
          }
        }
        if (!foundWater) {
          // Also allow summoning right next to a Seaport (spawning in its harbor water!)
          const nearPort = view3d.seaports && view3d.seaports.seaports
            ? [...view3d.seaports.seaports.values()].find((sp) => Math.hypot(sp.x - pPos.x, sp.z - pPos.z) < 34)
            : null;
          if (nearPort) {
            sx = nearPort.x + Math.sin(nearPort.yaw || 0) * 10;
            sz = nearPort.z + Math.cos(nearPort.yaw || 0) * 10;
            const sy = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(sx, sz) : null;
            y = sy !== null ? sy : nearPort.y - 0.2;
          } else {
            if (v.dispose) v.dispose();
            if (DS.showWatercraftNotice) DS.showWatercraftNotice("Must be on or next to water or seaport");
            return null;
          }
        }
      } else {
        const sy = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(sx, sz) : null;
        y = sy !== null ? sy + 0.16 : pPos.y + 0.16;
      }

      v.kind = kind;
      v.movedByPlayer = true;
      v.root.position.set(sx, y, sz);
      v.yaw = yaw;
      v.root.rotation.y = yaw;
      if (DS.applyVehicleEnhancement) DS.applyVehicleEnhancement(v, kind);
      view3d.airports.aircraft.push(v);
      return v;
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (!focus || !view3d || !view3d.warZones || !view3d.warZones.enabled || !view3d.airports) return;
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return;
      rw._ensureBaked();

      const wars = view3d.warZones.wars || [];
      const activeWarIds = new Set(wars.map((w) => w.id));
      for (const war of wars) this._seedDropsForWar(war, rw, view3d.warZones);

      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * tileSpan;

      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        // Once player boards/collects the drop -> add permanently to Inventory & award +50 coins!
        if (d.vehicle && d.vehicle.movedByPlayer && !d.claimed) {
          d.claimed = true;
          if (d.mesh) { this.group.remove(d.mesh); d.mesh = null; }
          if (DS.inventory) DS.inventory.add(d.kind, d.label);
          if (DS.coins) DS.coins.add(50, `Collected ${d.label} (Added to Inventory!)`);
          this.drops.splice(i, 1);
          continue;
        }
        // If the spawned rare vehicle was blown up / destroyed, remove its ⭐ & gold beacon immediately!
        if (d.spawned3D && d.vehicle && !view3d.airports.aircraft.includes(d.vehicle)) {
          if (d.mesh) { this.group.remove(d.mesh); d.mesh = null; }
          d.vehicle = null;
          this.drops.splice(i, 1);
          continue;
        }
        // Clean up unclaimed ⭐ drops & beacons once their war finishes!
        if (!activeWarIds.has(d.warId)) {
          if (d.mesh) { this.group.remove(d.mesh); d.mesh = null; }
          if (d.vehicle && !d.vehicle.movedByPlayer) {
            d.vehicle.dispose();
            const idx = view3d.airports.aircraft.indexOf(d.vehicle);
            if (idx >= 0) view3d.airports.aircraft.splice(idx, 1);
            d.vehicle = null;
          }
          this.drops.splice(i, 1);
          continue;
        }

        const p = rw.lonLatToWorldXZ(d.lon, d.lat, tileSpan);
        const wrapIdx = Math.round((focus.x - p.wx) / worldW);
        const sx = p.wx + wrapIdx * worldW;
        const sz = p.wz;
        const dist = Math.hypot(sx - focus.x, sz - focus.z);

        if (dist < tileSpan * 1.8) {
          if (!d.spawned3D) {
            const sy = view3d.sampleWorldHeight(sx, sz);
            if (sy !== null) {
              const v = this._createMilitaryByKind(d.kind, view3d);
              v.root.position.set(sx, sy + 0.14, sz);
              v.yaw = Math.random() * Math.PI * 2;
              v.root.rotation.y = v.yaw;
              v._isVehicleDrop = true;
              view3d.airports.aircraft.push(v);
              d.vehicle = v;
              d.mesh = this._createGoldBeacon(sx, sy, sz);
              d.spawned3D = true;
            }
          } else if (d.mesh) {
            d.mesh.material.opacity = 0.38 + 0.22 * Math.sin(this._time * 5.0);
          }
        } else if (d.spawned3D && dist > tileSpan * 2.8) {
          if (d.mesh) { this.group.remove(d.mesh); d.mesh = null; }
          if (d.vehicle && !d.vehicle.movedByPlayer) {
            d.vehicle.dispose();
            const idx = view3d.airports.aircraft.indexOf(d.vehicle);
            if (idx >= 0) view3d.airports.aircraft.splice(idx, 1);
            d.vehicle = null;
          }
          d.spawned3D = false;
        }
      }
    }
  }

  const INV_STORAGE_KEY = "open_world_game_inventory_v25";
  try {
    global.localStorage.removeItem("open_world_game_inventory_v24");
  } catch (_e) {}

  class VehicleInventory {
    constructor() {
      this.items = []; // [{ kind, label, icon }]
      try {
        const raw = global.localStorage.getItem(INV_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) this.items = parsed;
        }
      } catch (_e) {}
      this.onChange = null;
    }

    _save() {
      try { global.localStorage.setItem(INV_STORAGE_KEY, JSON.stringify(this.items)); } catch (_e) {}
      if (this.onChange) this.onChange(this.items);
    }

    add(kind, label) {
      const k = String(kind || "");
      const icon =
        k === "hazmat" ? "🦺" :
        k === "mega_nuke" ? "☄️" :
        k === "nuke" ? "☢️" :
        k === "restore_place" ? "🏗️" :
        k === "restore_nuke" ? "🌿" :
        k === "restore_mega_nuke" ? "🌍" :
        k === "uranium_core" ? "🟢" :
        k === "plutonium_core" ? "🔵" :
        k === "antimatter_core" ? "🟣" :
        k === "alien_beacon" ? "📡" :
        k === "alien_spaceship" ? "🛸" :
        k === "laser_tank" ? "🔴" :
        k === "carrier_player" ? "🛳️" :
        k === "kraken_bait" ? "🥩" :
        k === "kraken_sub" ? "🐙" :
        k === "submarine" || k === "stealth_sub" ? "🤿" :
        k === "speedboat" ? "🚤" :
        k === "yacht" ? "🛥️" :
        k === "cargo_ship" || k === "destroyer_player" ? "🚢" :
        k === "patrol_boat" ? "⚓" :
        k === "car" ? "🚗" :
        k === "medpack" ? "🩹" :
        k === "rad_away" ? "💉" :
        k === "rad_rover" || k === "plasma_jet" || k === "railgun_tank" ? "☢️" :
        k === "armor_juggernaut" ? "🤖" :
        k === "armor_rad_exo" ? "☣️" :
        k.startsWith("armor_") ? "🛡️" :
        k.includes("fighter") || k === "stealth_bomber" ? "✈️" :
        k.includes("tank") ? "🛡️" :
        "🚁";
      this.items.push({ kind, label, icon });
      this._save();
    }

    removeOne(kind) {
      const idx = this.items.findIndex((it) => it.kind === kind);
      if (idx < 0) return false;
      this.items.splice(idx, 1);
      this._save();
      return true;
    }
  }

  DS.inventory = new VehicleInventory();
  try {
    if (global.location && global.location.protocol !== "file:" && global.localStorage && !global.localStorage.getItem("open_world_game_test_plut_grant_2027_v1")) {
      global.localStorage.setItem("open_world_game_test_plut_grant_2027_v1", "1");
      DS.inventory.add("plutonium_core", "🔵 Plutonium Core (Enhance Vehicle or Sell 30,000 🪙)");
    }
  } catch (_e) {}
  const EQUIPPED_ARMOR_KEY = "open_world_game_equipped_armor_v19";
  try { global.localStorage.removeItem("open_world_game_equipped_armor_v18"); } catch (_e) {}
  let _equippedArmor = null;
  try { _equippedArmor = global.localStorage.getItem(EQUIPPED_ARMOR_KEY) || null; } catch (_e) {}

  DS.getEquippedArmor = function () {
    if (!DS.inventory || !Array.isArray(DS.inventory.items)) return null;
    if (_equippedArmor && DS.inventory.items.some((it) => it.kind === _equippedArmor)) return _equippedArmor;
    // Fallback to the most recently added owned armor/hazmat suit if none explicitly chosen yet
    for (let i = DS.inventory.items.length - 1; i >= 0; i--) {
      const k = DS.inventory.items[i].kind;
      if (k === "hazmat" || String(k).startsWith("armor_")) {
        _equippedArmor = k;
        return k;
      }
    }
    return null;
  };

  DS.setEquippedArmor = function (kind, view3d) {
    _equippedArmor = kind || null;
    try {
      if (_equippedArmor) global.localStorage.setItem(EQUIPPED_ARMOR_KEY, _equippedArmor);
      else global.localStorage.removeItem(EQUIPPED_ARMOR_KEY);
    } catch (_e) {}
    if (view3d) {
      view3d._playerArmorHp = DS.getPlayerMaxArmorHp();
    }
  };

  DS.getPlayerMaxArmorHp = function () {
    const eq = DS.getEquippedArmor();
    if (eq === "armor_juggernaut") return 10;
    if (eq === "armor_exo" || eq === "armor_rad_exo") return 5;
    if (eq === "armor_tactical") return 3;
    return 0;
  };

  // Permanent single-use Uranium / Plutonium Vehicle Enhancements (max 1 enhance per vehicle!)
  const ENHANCE_STORAGE_KEY = "open_world_game_enhancements_v4";
  try { global.localStorage.removeItem("open_world_game_enhancements_v3"); } catch (_e) {}
  let _vehicleEnhancements = {};
  try {
    const rawEnh = global.localStorage.getItem(ENHANCE_STORAGE_KEY);
    if (rawEnh) _vehicleEnhancements = JSON.parse(rawEnh) || {};
  } catch (_e) {}

  DS.getVehicleEnhancement = function (kind) {
    return (kind && _vehicleEnhancements[kind]) || null;
  };

  DS.applyVehicleEnhancement = function (veh, kind) {
    if (!veh || veh._enhancedApplied) return;
    const tier = DS.getVehicleEnhancement(kind || veh.configKind || veh.kind || veh.type);
    if (!tier) return;
    veh._enhancedApplied = tier;
    const isAnti = tier === "antimatter";
    const isPlut = tier === "plutonium";
    const spdMul = isAnti ? 2.0 : isPlut ? 1.5 : 1.25;
    const hpMul = isAnti ? 2.0 : isPlut ? 2.0 : 1.5;
    const mphCap = isAnti ? 6000 : 2400;
    if (veh.maxMph) veh.maxMph = Math.min(mphCap, Math.round(veh.maxMph * spdMul));
    if (veh.maxSpeed) veh.maxSpeed *= spdMul;
    if (veh.maxArmorHp) {
      veh.maxArmorHp = Math.round(veh.maxArmorHp * hpMul);
      veh.armorHp = veh.maxArmorHp;
    }
    if (isAnti) {
      veh.weaponDamage = Math.round((veh.weaponDamage || 1) * 2.5);
      veh.weaponDamageMult = Math.round((veh.weaponDamageMult || 1) * 2.5);
      veh.maxEnergyShield = 50;
      veh.energyShield = 50;
    } else {
      const dmgAdd = isPlut ? 2 : 1;
      veh.weaponDamage = (veh.weaponDamage || 1) + dmgAdd;
    }
    if (veh.label && !veh.label.includes("Enhanced")) {
      veh.label = `${isAnti ? "🟣 Antimatter" : isPlut ? "🔵 Plutonium" : "🟢 Uranium"} ${veh.label}`;
    }
  };

  DS.enhanceVehicle = function (kind, coreKind, activeVeh, view3d) {
    if (!kind) return { ok: false, reason: "Select a vehicle first!" };
    if (_vehicleEnhancements[kind]) {
      return { ok: false, reason: "Already enhanced! Each vehicle can only be enhanced ONCE." };
    }
    const tier = coreKind === "antimatter_core" ? "antimatter" : coreKind === "plutonium_core" ? "plutonium" : coreKind === "uranium_core" ? "uranium" : null;
    if (!tier) return { ok: false, reason: "Invalid core type" };
    if (!DS.inventory || !DS.inventory.removeOne(coreKind)) {
      const labelName = tier === "antimatter" ? "Antimatter" : tier === "plutonium" ? "Plutonium" : "Uranium";
      return { ok: false, reason: `You don't have a ${labelName} Core!` };
    }
    _vehicleEnhancements[kind] = tier;
    try { global.localStorage.setItem(ENHANCE_STORAGE_KEY, JSON.stringify(_vehicleEnhancements)); } catch (_e) {}
    if (activeVeh) DS.applyVehicleEnhancement(activeVeh, kind);
    if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
      const desc = tier === "antimatter" ? "2.5× Dmg, 2× HP, 2× Speed, +50 Regen Shield" : tier === "plutonium" ? "+50% Speed, +100% HP, +2× Dmg" : "+25% Speed, +50% HP, +1× Dmg";
      view3d.warZones.onWarAlert({
        type: "end",
        text: `⚡ ENHANCED WITH ${tier.toUpperCase()} CORE! (${desc})`,
      });
    }
    return { ok: true, tier };
  };

  DS.removeVehicleCore = function (kind, view3d) {
    if (!kind || !_vehicleEnhancements[kind]) return { ok: false, reason: "No core installed on this vehicle!" };
    if (DS.bossManager && DS.bossManager.isEngaged && DS.bossManager.isEngaged()) {
      return { ok: false, reason: "Cannot remove a core during an active boss fight!" };
    }
    const tier = _vehicleEnhancements[kind];
    delete _vehicleEnhancements[kind];
    try { global.localStorage.setItem(ENHANCE_STORAGE_KEY, JSON.stringify(_vehicleEnhancements)); } catch (_e) {}
    const coreKind = tier === "antimatter" ? "antimatter_core" : tier === "plutonium" ? "plutonium_core" : "uranium_core";
    const coreLabel = tier === "antimatter"
      ? "🟣 Antimatter Core (2.5× Dmg · 2× HP · 2× Speed · +50 Regen Shield)"
      : tier === "plutonium"
        ? "🔵 Plutonium Core (Enhance Vehicle or Sell 30,000 🪙)"
        : "🟢 Uranium Core (Enhance Vehicle or Sell 10,000 🪙)";
    if (DS.inventory && DS.inventory.add) DS.inventory.add(coreKind, coreLabel);
    if (view3d && view3d.airports && view3d.airports.aircraft) {
      for (const v of view3d.airports.aircraft) {
        if (!v || (v.configKind || v.kind || v.type) !== kind) continue;
        v._enhancedApplied = null;
        v.enhancedTier = null;
        v.enhancedSpeedMult = 1.0;
        v.weaponDamageMult = kind === "alien_spaceship" ? 10 : kind === "laser_tank" ? 6 : kind === "kraken_sub" ? 7 : 1;
        v.weaponDamage = v.weaponDamageMult;
        v.weaponColor = kind === "alien_spaceship" ? 0xe879f9 : null;
        v.radiationProof = kind === "rad_rover" || kind === "kraken_sub" || kind === "alien_spaceship";
        const baseHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp[kind]) || v.maxArmorHp || 10;
        v.maxArmorHp = baseHp;
        v.armorHp = Math.min(v.armorHp || baseHp, baseHp);
        v.maxEnergyShield = 0;
        v.energyShield = 0;
        if (v.label) v.label = v.label.replace(/^(🟣 Antimatter |🔵 Plutonium |🟢 Uranium )/, "");
      }
    }
    if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
      view3d.warZones.onWarAlert({ type: "end", text: `🔧 Removed ${tier.toUpperCase()} Core! Returned to Inventory.` });
    }
    return { ok: true, tier };
  };
  DS.FighterJet3D = FighterJet3D;
  DS.ArmoredTank3D = ArmoredTank3D;
  DS.AttackHeli3D = AttackHeli3D;
  DS.WarVehicleSpawner = WarVehicleSpawner;
})(window);
