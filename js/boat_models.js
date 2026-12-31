/**
 * boat_models.js
 * High-detail 3D Watercraft & Diveable Submarine models:
 * - Speedboat3D, Yacht3D, CargoShip3D, PatrolBoat3D (military, Q weapons), Submarine3D (diveable!)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createHelmCockpit(THREE, accentHex, isSub = false) {
    const g = new THREE.Group();
    g.visible = false;
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const glowMat = new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.55), darkMat);
    dash.position.set(0, 0.65, 0.72);
    g.add(dash);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.20), glowMat);
    screen.position.set(0, 0.78, 0.44);
    screen.rotation.y = Math.PI;
    g.add(screen);
    if (isSub) {
      // Submarine periscope ring & glowing sonar crosshairs
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.21, 24), glowMat);
      ring.position.set(0, 1.05, 0.90);
      g.add(ring);
      const hBar = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.014), glowMat);
      hBar.position.set(0, 1.05, 0.90);
      g.add(hBar);
    }
    return g;
  }

  class BaseWaterVehicle3D {
    constructor(scene, id, hubKey, type, label) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.airportKey = hubKey;
      this.type = type;
      this.label = label;
      this.isWaterVehicle = true;
      this.isWatercraft = true;
      this.canDive = false;
      this.isMilitary = false;
      this.movedByPlayer = false;
      this.armorHp = 1;
      this.maxArmorHp = 1;

      this.root = new THREE.Group();
      this.body = new THREE.Group();
      this.root.add(this.body);
      this.exteriorGroup = new THREE.Group();
      this.body.add(this.exteriorGroup);

      this.yaw = 0; this.pitch = 0; this.roll = 0;
      this.speed = 0; this.velY = 0; this.diveDepth = 0;
      this.onGround = true; this.scale = 1.0;
      this.scene.add(this.root);
    }
    setScale(s) { this.scale = s; this.root.scale.setScalar(s); }
    setFirstPersonView(fp) {
      this.exteriorGroup.visible = !fp;
      if (this.cockpitInterior) this.cockpitInterior.visible = Boolean(fp);
    }
    updateVisuals(dt) {
      if (this.propeller && Math.abs(this.speed) > 0.1) {
        this.propeller.rotation.z += this.speed * 2.2 * dt;
      }
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
    }
    dispose() { this.scene.remove(this.root); }
  }

  class Speedboat3D extends BaseWaterVehicle3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey, "speedboat", "Speedboat");
      const THREE = global.THREE;
      const white = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const red = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const dark = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const glass = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 });

      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 3.8), white);
      hull.position.set(0, 0.28, 0);
      this.exteriorGroup.add(hull);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.5, 4), white);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.position.set(0, 0.28, 2.55);
      this.exteriorGroup.add(bow);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.16, 3.6), red);
      stripe.position.set(0, 0.42, 0);
      this.exteriorGroup.add(stripe);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.42, 0.10), glass);
      ws.position.set(0, 0.72, 0.75);
      ws.rotation.x = -0.45;
      this.exteriorGroup.add(ws);
      const motor = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, 0.45), dark);
      motor.position.set(0, 0.45, -2.05);
      this.exteriorGroup.add(motor);

      this.cockpitInterior = createHelmCockpit(THREE, 0x38bdf8, false);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 0.98, 0.15);
    }
  }

  class Yacht3D extends BaseWaterVehicle3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey, "yacht", "Luxury Yacht");
      const THREE = global.THREE;
      const white = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const navy = new THREE.MeshLambertMaterial({ color: 0x1e3a8a });
      const wood = new THREE.MeshLambertMaterial({ color: 0xb45309 });
      const glass = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.80 });

      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.75, 6.4), white);
      hull.position.set(0, 0.36, 0);
      this.exteriorGroup.add(hull);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.24, 6.2), navy);
      trim.position.set(0, 0.22, 0);
      this.exteriorGroup.add(trim);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 5.6), wood);
      deck.position.set(0, 0.76, -0.1);
      this.exteriorGroup.add(deck);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.85, 3.2), white);
      cabin.position.set(0, 1.18, -0.4);
      this.exteriorGroup.add(cabin);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.42, 2.5), glass);
      win.position.set(0, 1.24, -0.2);
      this.exteriorGroup.add(win);
      const fly = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.48, 1.7), white);
      fly.position.set(0, 1.82, -0.6);
      this.exteriorGroup.add(fly);

      this.cockpitInterior = createHelmCockpit(THREE, 0xfacc15, false);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.95, 0.2);
    }
  }

  class CargoShip3D extends BaseWaterVehicle3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey, "cargo_ship", "Cargo Freighter");
      const THREE = global.THREE;
      const hullMat = new THREE.MeshLambertMaterial({ color: 0x7f1d1d });
      const deckMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const white = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const cCols = [0xdc2626, 0x2563eb, 0x16a34a, 0xeab308, 0xea580c];

      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.05, 8.8), hullMat);
      hull.position.set(0, 0.48, 0);
      this.exteriorGroup.add(hull);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.14, 8.4), deckMat);
      deck.position.set(0, 1.04, 0);
      this.exteriorGroup.add(deck);
      // Stacked colorful shipping containers
      for (let iz = 0; iz < 3; iz++) {
        for (let ix = -1; ix <= 1; ix += 2) {
          const mat = new THREE.MeshLambertMaterial({ color: cCols[(iz * 2 + (ix > 0 ? 1 : 0)) % cCols.length] });
          const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 1.75), mat);
          box.position.set(ix * 0.62, 1.52, 2.2 - iz * 1.95);
          this.exteriorGroup.add(box);
        }
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 1.5), white);
      bridge.position.set(0, 2.15, -3.2);
      this.exteriorGroup.add(bridge);

      this.cockpitInterior = createHelmCockpit(THREE, 0x38bdf8, false);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 2.85, -2.5);
    }
  }

  class PatrolBoat3D extends BaseWaterVehicle3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey, "patrol_boat", "Missile Patrol Boat");
      const THREE = global.THREE;
      this.isMilitary = true;
      const cfgHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.patrol_boat) || 4;
      this.armorHp = cfgHp;
      this.maxArmorHp = cfgHp;

      const grey = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const dark = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const accent = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.68, 5.6), grey);
      hull.position.set(0, 0.34, 0);
      this.exteriorGroup.add(hull);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 2.2), dark);
      cabin.position.set(0, 1.05, -0.3);
      this.exteriorGroup.add(cabin);
      const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 1.6, 8), dark);
      gun.rotation.x = Math.PI / 2;
      gun.position.set(0, 0.92, 2.1);
      this.exteriorGroup.add(gun);
      const radar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.18), accent);
      radar.position.set(0, 1.78, -0.3);
      this.exteriorGroup.add(radar);

      this.cockpitInterior = createHelmCockpit(THREE, 0x22c55e, false);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.35, 0.45);
    }
  }

  class Submarine3D extends BaseWaterVehicle3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey, "submarine", "Deep-Dive Submarine");
      const THREE = global.THREE;
      this.canDive = true;
      this.isMilitary = true;
      const cfgHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.submarine) || 4;
      this.armorHp = cfgHp;
      this.maxArmorHp = cfgHp;

      const hullMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const goldMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

      // Hydrodynamic cylindrical pressure hull + rounded bow & tapered stern
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 5.4, 14), hullMat);
      hull.rotation.x = Math.PI / 2;
      hull.position.set(0, 0.35, 0);
      this.exteriorGroup.add(hull);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.88, 12, 10), hullMat);
      bow.position.set(0, 0.35, 2.7);
      this.exteriorGroup.add(bow);
      const stern = new THREE.Mesh(new THREE.ConeGeometry(0.88, 1.9, 12), darkMat);
      stern.rotation.x = -Math.PI / 2;
      stern.position.set(0, 0.35, -3.65);
      this.exteriorGroup.add(stern);

      // Conning tower (sail), diving hydroplanes & telescoping optical periscope mast
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.15, 1.85), darkMat);
      sail.position.set(0, 1.38, 0.45);
      this.exteriorGroup.add(sail);
      const divePlanes = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.48), hullMat);
      divePlanes.position.set(0, 1.35, 0.65);
      this.exteriorGroup.add(divePlanes);

      // Retractable / telescoping 3D periscope mast with angled optical prism head & glass lens
      this.periscopeMast = new THREE.Group();
      this.periscopeMast.position.set(0, 1.95, 0.65);
      const scopeMetal = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const scopeLensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      this.periscopeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.0, 8), scopeMetal);
      this.periscopeShaft.position.y = 0.5;
      this.periscopeMast.add(this.periscopeShaft);
      this.periscopeHead = new THREE.Group();
      this.periscopeHead.position.y = 1.0;
      const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.20, 0.30), darkMat);
      headBox.position.set(0, 0.06, 0.06);
      this.periscopeHead.add(headBox);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.04), scopeLensMat);
      lens.position.set(0, 0.07, 0.22);
      this.periscopeHead.add(lens);
      this.periscopeLensMat = scopeLensMat;
      this.periscopeMast.add(this.periscopeHead);
      this.exteriorGroup.add(this.periscopeMast);
      this.periscopeActive = false;

      const sonar = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), glowMat);
      sonar.position.set(0, 0.45, 3.55);
      this.exteriorGroup.add(sonar);

      // Rotating rear brass propeller
      this.propeller = new THREE.Group();
      this.propeller.position.set(0, 0.35, -4.65);
      this.propeller.add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.08), goldMat));
      this.propeller.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.08), goldMat));
      this.exteriorGroup.add(this.propeller);

      this.cockpitInterior = createHelmCockpit(THREE, 0x38bdf8, true);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.45, 0.85);
    }

    updatePeriscope(active, extendLocalY, lookYawOffset) {
      if (!this.periscopeShaft || !this.periscopeHead) return;
      const h = active ? Math.max(0.9, extendLocalY) : 0.72;
      this.periscopeShaft.scale.y = h;
      this.periscopeShaft.position.y = h * 0.5;
      this.periscopeHead.position.y = h;
      this.periscopeHead.rotation.y = active ? (lookYawOffset || 0) : 0;
    }
  }

  class StealthSub3D extends Submarine3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey);
      const THREE = global.THREE;
      this.type = "stealth_sub";
      this.label = "Nuclear Stealth Sub";
      const cfgHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.stealth_sub) || 8;
      this.armorHp = cfgHp;
      this.maxArmorHp = cfgHp;
      if (this.periscopeLensMat) this.periscopeLensMat.color.setHex(0x22d3ee);
      const neon = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 4.4), neon);
      stripL.position.set(-0.92, 0.42, 0);
      this.exteriorGroup.add(stripL);
      const stripR = stripL.clone();
      stripR.position.x = 0.92;
      this.exteriorGroup.add(stripR);
    }
  }

  class PlayerDestroyer3D extends BaseWaterVehicle3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey, "destroyer_player", "Guided-Missile Destroyer");
      const THREE = global.THREE;
      this.isMilitary = true;
      const cfgHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.destroyer_player) || 8;
      this.armorHp = cfgHp;
      this.maxArmorHp = cfgHp;

      const Mat = THREE.MeshStandardMaterial || THREE.MeshLambertMaterial;
      const steel = new Mat({ color: 0x64748b, metalness: 0.5, roughness: 0.45 });
      const dark = new Mat({ color: 0x1e293b, metalness: 0.55, roughness: 0.4 });
      const redHull = new Mat({ color: 0x7c1d1d, metalness: 0.2, roughness: 0.65 });
      const glass = new Mat({ color: 0x38bdf8, metalness: 0.85, roughness: 0.12 });

      const boot = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.65, 11.2), redHull);
      boot.position.y = 0.15;
      this.exteriorGroup.add(boot);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.15, 12.0), steel);
      hull.position.y = 0.95;
      this.exteriorGroup.add(hull);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.2, 4), steel);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.position.set(0, 0.95, 7.6);
      this.exteriorGroup.add(bow);

      const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 3.2), steel);
      bridge.position.set(0, 2.35, 0.6);
      this.exteriorGroup.add(bridge);
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.45, 1.2), glass);
      win.position.set(0, 2.75, 1.55);
      this.exteriorGroup.add(win);

      const turret = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 1.0), dark);
      turret.position.set(0, 1.85, 4.4);
      this.exteriorGroup.add(turret);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 2.1, 8), dark);
      barrel.rotation.x = Math.PI / 2 - 0.12;
      barrel.position.set(0, 2.02, 5.6);
      this.exteriorGroup.add(barrel);

      this.cockpitInterior = createHelmCockpit(THREE, 0xfacc15, false);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 2.95, 1.5);
    }
  }

  class PlayerCarrier3D extends BaseWaterVehicle3D {
    constructor(scene, id, hubKey) {
      super(scene, id, hubKey, "carrier_player", "Aircraft Carrier Warship");
      const THREE = global.THREE;
      this.isMilitary = true;
      this.isPlayerCarrier = true;
      const cfgHp = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.carrier_player) || 8;
      this.armorHp = cfgHp;
      this.maxArmorHp = cfgHp;

      // Reuse our production PBR Ford-Class Carrier mesh (CVN-78) scaled for player piloting!
      const built = DS.WarshipManager3D
        ? DS.WarshipManager3D.prototype._buildCarrierMesh.call({}, 0.65)
        : { g: new THREE.Group(), radar: null, deckLen: 20, deckWid: 6.8, deckY: 2.2 };
      this.exteriorGroup.add(built.g);
      this.radar = built.radar;
      this.deckLen = built.deckLen;
      this.deckWid = built.deckWid;
      this.deckY = built.deckY;
      this.jetScale = 0.65;

      // Friendly Allied Blue/Gold Flight Deck Status Lights
      const allyMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const allyLight = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), allyMat);
      allyLight.position.set(this.deckWid * 0.37, this.deckY + 4.4, -this.deckLen * 0.14);
      this.exteriorGroup.add(allyLight);

      this.cockpitInterior = createHelmCockpit(THREE, 0x38bdf8, false);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(this.deckWid * 0.37, this.deckY + 2.5, -this.deckLen * 0.08);
    }

    updateVisuals(dt, speedRatio) {
      super.updateVisuals(dt, speedRatio);
      if (this.radar) this.radar.rotation.y += dt * 2.4;
    }
  }

  DS.Speedboat3D = Speedboat3D;
  DS.Yacht3D = Yacht3D;
  DS.CargoShip3D = CargoShip3D;
  DS.PatrolBoat3D = PatrolBoat3D;
  DS.Submarine3D = Submarine3D;
  DS.StealthSub3D = StealthSub3D;
  DS.PlayerDestroyer3D = PlayerDestroyer3D;
  DS.PlayerCarrier3D = PlayerCarrier3D;
})(window);
