/**
 * aircraft_models.js
 * Procedural 3D Commercial Passenger Jetliner (JFK Boeing/Airbus style with swept wings,
 * twin under-wing turbofan jet engines, passenger windows, airline tail livery & 3D pilot cockpit),
 * plus Helicopter3D with cockpit frame, and runway/helipad canvas textures.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createRunwayStripeTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 512;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#262b33";
    ctx.fillRect(0, 0, 128, 512);

    ctx.fillStyle = "rgba(255,255,255,0.04)";
    for (let i = 0; i < 600; i++) {
      ctx.fillRect((i * 37) % 128, (i * 91) % 512, 2, 2);
    }

    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(8, 0, 4, 512);
    ctx.fillRect(116, 0, 4, 512);

    for (let k = 0; k < 5; k++) {
      const x = 18 + k * 20;
      ctx.fillRect(x, 14, 11, 40);
      ctx.fillRect(x, 458, 11, 40);
    }

    ctx.fillRect(26, 86, 18, 32);
    ctx.fillRect(84, 86, 18, 32);
    ctx.fillRect(26, 394, 18, 32);
    ctx.fillRect(84, 394, 18, 32);

    for (let y = 74; y < 436; y += 40) {
      ctx.fillRect(61, y, 6, 24);
    }

    const tex = new global.THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  function createHelipadTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#2b323c";
    ctx.fillRect(0, 0, 128, 128);

    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(42, 34, 11, 60);
    ctx.fillRect(75, 34, 11, 60);
    ctx.fillRect(42, 58, 44, 11);

    const tex = new global.THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  function createFuselageWindowTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(0, 0, 256, 64);
    // Blue airline livery stripe along lower hull
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(0, 38, 256, 9);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(0, 47, 256, 3);
    // Row of passenger cabin windows
    ctx.fillStyle = "#0f172a";
    for (let x = 22; x < 236; x += 11) {
      ctx.fillRect(x, 22, 5, 8);
    }
    const tex = new global.THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Builds a 3D Pilot Cockpit Interior (windshield pillars, dashboard, glowing avionics screens & yoke)
   * shown cleanly in 1st-Person mode so the player sits in the pilot's seat looking out the windshield!
   */
  function buildCockpitInterior(THREE, isJet) {
    const g = new THREE.Group();
    g.visible = false;

    const dashMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const pfdMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const mfdMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const glassMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.08, side: THREE.DoubleSide });

    // Lower dashboard & glare shield right in front of the pilot's seat (+Z)
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.45), dashMat);
    dash.position.set(0, -0.34, 0.62);
    g.add(dash);

    // Glowing Primary Flight Display (left) + Navigation Display (center) + Engine Gauges (right)
    const pfd = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.20, 0.02), pfdMat);
    pfd.position.set(-0.28, -0.26, 0.39);
    g.add(pfd);
    const mfd = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.20, 0.02), mfdMat);
    mfd.position.set(0.08, -0.26, 0.39);
    g.add(mfd);
    const eicas = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.02), warnMat);
    eicas.position.set(0.40, -0.26, 0.39);
    g.add(eicas);

    // Pilot Control Yoke (rotates when banking!)
    const yokeGroup = new THREE.Group();
    yokeGroup.position.set(-0.24, -0.38, 0.34);
    const yokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.045, 0.04), frameMat);
    const yokeL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.04), frameMat);
    yokeL.position.set(-0.16, 0.08, 0);
    const yokeR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.04), frameMat);
    yokeR.position.set(0.16, 0.08, 0);
    yokeGroup.add(yokeBar, yokeL, yokeR);
    g.add(yokeGroup);
    g.userData.yoke = yokeGroup;

    // Windshield frame: overhead console bar, center divider pillar, left & right A-pillars
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 0.35), frameMat);
    topBar.position.set(0, 0.42, 0.56);
    g.add(topBar);

    const centerPillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.72, 0.06), frameMat);
    centerPillar.position.set(0, 0.08, 0.70);
    centerPillar.rotation.x = -0.32;
    g.add(centerPillar);

    for (const side of [-1, 1]) {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.76, 0.08), frameMat);
      aPillar.position.set(side * 0.72, 0.08, 0.62);
      aPillar.rotation.x = -0.28;
      aPillar.rotation.z = side * 0.12;
      g.add(aPillar);
    }

    // Subtle tinted windshield pane
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.66), glassMat);
    pane.position.set(0, 0.08, 0.68);
    pane.rotation.x = -0.30;
    g.add(pane);

    // Subtle wingtip reference visible far to sides in jetliner
    if (isJet) {
      const sideSillL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.9), frameMat);
      sideSillL.position.set(-0.74, -0.22, 0.25);
      const sideSillR = sideSillL.clone();
      sideSillR.position.x = 0.74;
      g.add(sideSillL, sideSillR);
    }

    return g;
  }

  /**
   * Procedural 3D Commercial Passenger Jetliner (JFK Boeing 737 / A320 style).
   */
  class Airplane3D {
    constructor(scene, id, airportKey) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.type = "airplane";
      this.label = "Passenger Jet";
      this.airportKey = airportKey;
      this.movedByPlayer = false;

      this.root = new THREE.Group();
      this.body = new THREE.Group();
      this.root.add(this.body);

      this.exteriorGroup = new THREE.Group();
      this.body.add(this.exteriorGroup);

      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
      const bellyMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
      const airlineBlue = new THREE.MeshLambertMaterial({ color: 0x1d4ed8 });
      const airlineRed = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const metalMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      const winTex = createFuselageWindowTexture();
      const hullWinMat = new THREE.MeshLambertMaterial({ map: winTex });

      // Long passenger fuselage (+Z forward)
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.45, 4.6, 16), whiteMat);
      fuse.rotation.x = Math.PI / 2;
      fuse.position.set(0, 0.96, 0.0);
      this.exteriorGroup.add(fuse);

      // Side passenger window strips & airline livery
      const winBox = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.34, 3.65), hullWinMat);
      winBox.position.set(0, 0.98, 0.05);
      this.exteriorGroup.add(winBox);

      // Rounded aerodynamic nose cone (+Z)
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), whiteMat);
      nose.scale.set(1.0, 0.95, 1.85);
      nose.position.set(0, 0.94, 2.30);
      this.exteriorGroup.add(nose);

      // Wrap-around dark cockpit windshield
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.42), glassMat);
      windshield.position.set(0, 1.15, 2.48);
      windshield.rotation.x = 0.34;
      this.exteriorGroup.add(windshield);

      // Tapered tail cone (-Z)
      const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.65, 14), whiteMat);
      tailCone.rotation.x = -Math.PI / 2;
      tailCone.position.set(0, 1.02, -3.12);
      this.exteriorGroup.add(tailCone);

      // Swept-back jet wings (left & right) + upturned winglets!
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.10, 1.08), bellyMat);
        wing.position.set(side * 1.85, 0.80, -0.05);
        wing.rotation.y = side * -0.34;
        this.exteriorGroup.add(wing);

        const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.44), airlineBlue);
        winglet.position.set(side * 3.28, 1.02, -0.58);
        winglet.rotation.z = side * -0.22;
        this.exteriorGroup.add(winglet);

        // Wingtip nav light (Red port, Green starboard)
        const nav = new THREE.Mesh(
          new THREE.SphereGeometry(0.06, 6, 6),
          new THREE.MeshBasicMaterial({ color: side > 0 ? 0xff2222 : 0x22ff55 })
        );
        nav.position.set(side * 3.34, 1.04, -0.42);
        this.exteriorGroup.add(nav);

        // Under-wing Turbofan Jet Engine nacelle!
        const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.92, 12), whiteMat);
        nacelle.rotation.x = Math.PI / 2;
        nacelle.position.set(side * 1.25, 0.54, 0.35);
        this.exteriorGroup.add(nacelle);

        const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 12), darkMat);
        intake.rotation.x = Math.PI / 2;
        intake.position.set(side * 1.25, 0.54, 0.80);
        this.exteriorGroup.add(intake);

        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.24, 0.55), metalMat);
        pylon.position.set(side * 1.25, 0.70, 0.25);
        this.exteriorGroup.add(pylon);
      }

      // Tall swept airline vertical tail fin + horizontal stabilizers
      const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.48, 1.05), airlineBlue);
      vStab.position.set(0, 1.72, -3.10);
      vStab.rotation.x = -0.32;
      this.exteriorGroup.add(vStab);

      const tailStripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.32, 0.95), airlineRed);
      tailStripe.position.set(0, 1.65, -3.08);
      tailStripe.rotation.x = -0.32;
      this.exteriorGroup.add(tailStripe);

      for (const side of [-1, 1]) {
        const hStab = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.07, 0.52), bellyMat);
        hStab.position.set(side * 0.78, 1.05, -3.32);
        hStab.rotation.y = side * -0.30;
        this.exteriorGroup.add(hStab);
      }

      // Tricycle landing gear struts & wheels (rest at y = 0)
      const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10);
      wheelGeo.rotateZ(Math.PI / 2);
      const strutGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.68, 6);
      for (const [gx, gz] of [[-0.82, -0.05], [0.82, -0.05], [0, 2.05]]) {
        const strut = new THREE.Mesh(strutGeo, metalMat);
        strut.position.set(gx, 0.46, gz);
        this.exteriorGroup.add(strut);
        const wheel = new THREE.Mesh(wheelGeo, darkMat);
        wheel.position.set(gx, 0.16, gz);
        this.exteriorGroup.add(wheel);
      }

      // 1st-Person Pilot Cockpit Interior (placed at the nose cockpit!)
      this.cockpitInterior = buildCockpitInterior(THREE, true);
      this.cockpitInterior.position.set(0, 1.14, 2.15);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.16, 2.12);

      this.yaw = 0;
      this.pitch = 0;
      this.roll = 0;
      this.speed = 0;
      this.velY = 0;
      this.throttle = 0;
      this.onGround = true;
      this.scale = 1.0;

      this.scene.add(this.root);
    }

    setScale(s) {
      this.scale = s;
      this.root.scale.setScalar(s);
    }

    setFirstPersonView(fp) {
      const isFp = Boolean(fp);
      this.exteriorGroup.visible = !isFp;
      this.cockpitInterior.visible = isFp;
    }

    updateVisuals(dt, active) {
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
      if (this.cockpitInterior.userData.yoke) {
        this.cockpitInterior.userData.yoke.rotation.z = this.roll * 0.9;
      }
    }

    dispose() {
      this.scene.remove(this.root);
    }
  }

  class Helicopter3D {
    constructor(scene, id, airportKey) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.type = "helicopter";
      this.label = "Helicopter";
      this.airportKey = airportKey;
      this.movedByPlayer = false;

      this.root = new THREE.Group();
      this.body = new THREE.Group();
      this.root.add(this.body);

      this.exteriorGroup = new THREE.Group();
      this.body.add(this.exteriorGroup);

      const bodyMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
      const stripeMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.78 });
      const metalMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.02, 2.05), bodyMat);
      cabin.position.set(0, 0.92, 0.15);
      this.exteriorGroup.add(cabin);

      const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), glassMat);
      cockpit.scale.set(0.95, 0.82, 1.15);
      cockpit.position.set(0, 0.92, 1.15);
      this.exteriorGroup.add(cockpit);

      const band = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.16, 1.95), stripeMat);
      band.position.set(0, 0.72, 0.15);
      this.exteriorGroup.add(band);

      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.24, 2.35, 8), bodyMat);
      boom.rotation.x = Math.PI / 2;
      boom.position.set(0, 1.05, -1.95);
      this.exteriorGroup.add(boom);

      const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.42), stripeMat);
      tailFin.position.set(0, 1.25, -3.05);
      this.exteriorGroup.add(tailFin);

      const skidGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.3, 8);
      skidGeo.rotateX(Math.PI / 2);
      const strutGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.56, 6);
      for (const sx of [-0.62, 0.62]) {
        const skid = new THREE.Mesh(skidGeo, darkMat);
        skid.position.set(sx, 0.06, 0.22);
        this.exteriorGroup.add(skid);
        for (const sz of [-0.38, 0.68]) {
          const strut = new THREE.Mesh(strutGeo, metalMat);
          strut.position.set(sx * 0.86, 0.34, sz);
          strut.rotation.z = sx > 0 ? 0.25 : -0.25;
          this.exteriorGroup.add(strut);
        }
      }

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 8), darkMat);
      mast.position.set(0, 1.62, 0.15);
      this.body.add(mast);

      this.mainRotor = new THREE.Group();
      this.mainRotor.position.set(0, 1.82, 0.15);
      const rBlade1 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.03, 0.16), darkMat);
      const rBlade2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 4.8), darkMat);
      this.mainRotor.add(rBlade1, rBlade2);
      this.body.add(this.mainRotor);

      this.tailRotor = new THREE.Group();
      this.tailRotor.position.set(0.14, 1.26, -3.08);
      const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.88, 0.08), darkMat);
      this.tailRotor.add(tBlade);
      this.exteriorGroup.add(this.tailRotor);

      // 1st-Person Helicopter Cockpit Interior
      this.cockpitInterior = buildCockpitInterior(THREE, false);
      this.cockpitInterior.position.set(0, 1.05, 0.95);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 1.08, 0.92);

      this.yaw = 0;
      this.pitch = 0;
      this.roll = 0;
      this.speed = 0;
      this.velX = 0;
      this.velY = 0;
      this.velZ = 0;
      this.rotorSpeed = 0;
      this.onGround = true;
      this.scale = 1.0;

      this.scene.add(this.root);
    }

    setScale(s) {
      this.scale = s;
      this.root.scale.setScalar(s);
    }

    setFirstPersonView(fp) {
      const isFp = Boolean(fp);
      this.exteriorGroup.visible = !isFp;
      this.cockpitInterior.visible = isFp;
    }

    updateVisuals(dt, active) {
      // Spin down rotors smoothly to a complete stop once landed on the helipad!
      const isIdleLanded = this.onGround && this.speed < 0.5 && Math.abs(this.velY) < 0.15;
      const targetSpin = active && !isIdleLanded ? 22.0 : 0.0;
      this.rotorSpeed += (targetSpin - this.rotorSpeed) * Math.min(1, dt * 2.2);
      if (this.rotorSpeed > 0.08) {
        this.mainRotor.rotation.y += this.rotorSpeed * dt;
        this.tailRotor.rotation.x += this.rotorSpeed * 1.8 * dt;
      } else if (targetSpin === 0) {
        this.rotorSpeed = 0;
      }
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
      if (this.cockpitInterior.userData.yoke) {
        this.cockpitInterior.userData.yoke.rotation.z = this.roll * 0.9;
      }
    }

    dispose() {
      this.scene.remove(this.root);
    }
  }

  const CAR_COLORS = [
    0xdc2626, 0x2563eb, 0xf8fafc, 0x94a3b8, 0x1e293b,
    0xeab308, 0x16a34a, 0xea580c, 0x475569, 0x0d9488,
  ];

  /**
   * 3D Car with rotating wheels, headlights/taillights, tinted cabin & 1st-person driver's seat interior.
   */
  class Car3D {
    constructor(scene, id, airportKey, colorIdx = 0) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.airportKey = airportKey;
      this.type = "car";
      this.label = "Car";
      this.movedByPlayer = false;

      this.root = new THREE.Group();
      this.body = new THREE.Group();
      this.root.add(this.body);

      this.exteriorGroup = new THREE.Group();
      this.body.add(this.exteriorGroup);

      const paintHex = CAR_COLORS[Math.abs(colorIdx) % CAR_COLORS.length];
      const paintMat = new THREE.MeshLambertMaterial({ color: paintHex });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
      const tireMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const rimMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

      // Lower sculpted chassis + hood + trunk
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.44, 3.05), paintMat);
      chassis.position.set(0, 0.46, 0);
      this.exteriorGroup.add(chassis);

      // Front & rear bumpers
      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.22, 0.22), darkMat);
      fBumper.position.set(0, 0.34, 1.48);
      this.exteriorGroup.add(fBumper);
      const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.22, 0.22), darkMat);
      rBumper.position.set(0, 0.34, -1.48);
      this.exteriorGroup.add(rBumper);

      // Cabin greenhouse & roof
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.42, 1.55), paintMat);
      cabin.position.set(0, 0.86, -0.14);
      this.exteriorGroup.add(cabin);
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.34, 0.08), glassMat);
      windshield.position.set(0, 0.86, 0.65);
      windshield.rotation.x = -0.35;
      this.exteriorGroup.add(windshield);
      const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.32, 0.08), glassMat);
      rearGlass.position.set(0, 0.86, -0.92);
      rearGlass.rotation.x = 0.32;
      this.exteriorGroup.add(rearGlass);
      const sideWindows = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.28, 1.24), glassMat);
      sideWindows.position.set(0, 0.87, -0.14);
      this.exteriorGroup.add(sideWindows);

      // Headlights & Taillights
      for (const sx of [-0.46, 0.46]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), headMat);
        hl.position.set(sx, 0.52, 1.53);
        this.exteriorGroup.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.14, 0.08), tailMat);
        tl.position.set(sx, 0.52, -1.53);
        this.exteriorGroup.add(tl);
      }

      // 4 Rotating Wheels with silver rims
      this.wheels = [];
      const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.20, 10);
      wheelGeo.rotateZ(Math.PI / 2);
      const rimGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.22, 8);
      rimGeo.rotateZ(Math.PI / 2);
      for (const [wx, wz] of [[-0.72, 0.94], [0.72, 0.94], [-0.72, -0.94], [0.72, -0.94]]) {
        const wg = new THREE.Group();
        wg.position.set(wx, 0.28, wz);
        wg.add(new THREE.Mesh(wheelGeo, tireMat));
        wg.add(new THREE.Mesh(rimGeo, rimMat));
        this.exteriorGroup.add(wg);
        this.wheels.push(wg);
      }

      // 1st-Person Driver's Seat Interior (dashboard, steering wheel, windshield A-pillars, hood!)
      this.cockpitInterior = new THREE.Group();
      this.cockpitInterior.visible = false;
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.30, 0.52), darkMat);
      dash.position.set(0, 0.62, 0.72);
      this.cockpitInterior.add(dash);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.16, 1.10), paintMat);
      hood.position.set(0, 0.56, 1.48);
      this.cockpitInterior.add(hood);
      const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.14), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      cluster.position.set(0, 0.74, 0.45);
      cluster.rotation.y = Math.PI;
      this.cockpitInterior.add(cluster);
      const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 8, 18), darkMat);
      steerWheel.position.set(0, 0.72, 0.40);
      steerWheel.rotation.x = 0.32;
      this.cockpitInterior.add(steerWheel);
      this.cockpitInterior.userData.steerWheel = steerWheel;
      for (const sx of [-0.64, 0.64]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, 0.07), darkMat);
        pillar.position.set(sx, 1.00, 0.72);
        pillar.rotation.x = -0.35;
        this.cockpitInterior.add(pillar);
      }
      const roofBeam = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.07, 0.18), darkMat);
      roofBeam.position.set(0, 1.24, 0.58);
      this.cockpitInterior.add(roofBeam);
      this.body.add(this.cockpitInterior);
      this.fpEyeLocal = new THREE.Vector3(0, 0.96, 0.02);

      this.yaw = 0;
      this.pitch = 0;
      this.roll = 0;
      this.steerAngle = 0;
      this.speed = 0;
      this.velX = 0;
      this.velY = 0;
      this.velZ = 0;
      this.onGround = true;
      this.scale = 1.0;

      this.scene.add(this.root);
    }

    setScale(s) {
      this.scale = s;
      this.root.scale.setScalar(s);
    }

    setFirstPersonView(fp) {
      const isFp = Boolean(fp);
      this.exteriorGroup.visible = !isFp;
      this.cockpitInterior.visible = isFp;
    }

    updateVisuals(dt) {
      if (Math.abs(this.speed) > 0.05) {
        const spin = (this.speed / Math.max(0.2, 0.28 * this.scale)) * dt;
        for (let i = 0; i < this.wheels.length; i++) {
          this.wheels[i].rotation.x += spin;
        }
      }
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
      if (this.cockpitInterior.userData.steerWheel) {
        this.cockpitInterior.userData.steerWheel.rotation.z = (this.steerAngle || 0) * 1.6;
      }
    }

    dispose() {
      this.scene.remove(this.root);
    }
  }

  DS.createRunwayStripeTexture = createRunwayStripeTexture;
  DS.createHelipadTexture = createHelipadTexture;
  DS.Airplane3D = Airplane3D;
  DS.Helicopter3D = Helicopter3D;
  DS.Car3D = Car3D;
})(window);
