/**
 * airports_aircraft.js
 * Procedural 3D Regional Airports (1 per 3x3 chunk region on the flattest land),
 * flyable Propeller Airplanes, and flyable Helicopters.
 * 100% serverless (file:// compatible, zero external assets).
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createRunwayStripeTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 512;
    const ctx = c.getContext("2d");

    // Dark weathered asphalt
    ctx.fillStyle = "#262b33";
    ctx.fillRect(0, 0, 128, 512);

    // Subtle asphalt grain
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    for (let i = 0; i < 600; i++) {
      ctx.fillRect((i * 37) % 128, (i * 91) % 512, 2, 2);
    }

    // Side edge lines
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(8, 0, 4, 512);
    ctx.fillRect(116, 0, 4, 512);

    // Threshold piano-key bars at both ends
    for (let k = 0; k < 5; k++) {
      const x = 18 + k * 20;
      ctx.fillRect(x, 14, 11, 40);
      ctx.fillRect(x, 458, 11, 40);
    }

    // Dashed centerline
    for (let y = 78; y < 430; y += 44) {
      ctx.fillRect(61, y, 6, 26);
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

    // Yellow circle
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.stroke();

    // Bold white 'H'
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(42, 34, 11, 60);
    ctx.fillRect(75, 34, 11, 60);
    ctx.fillRect(42, 58, 44, 11);

    const tex = new global.THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Procedural 3D Propeller Airplane (unit scale ~ 4.2 units long, 5.2 wingspan).
   */
  class Airplane3D {
    constructor(scene, id, airportKey) {
      const THREE = global.THREE;
      this.scene = scene;
      this.id = id;
      this.type = "airplane";
      this.label = "Airplane";
      this.airportKey = airportKey;
      this.movedByPlayer = false;

      this.root = new THREE.Group();
      this.body = new THREE.Group(); // inner group for pitch/roll banking
      this.root.add(this.body);

      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
      const accentMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 });
      const metalMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });

      // Fuselage (aligned along +Z forward)
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 3.3, 12), whiteMat);
      fuse.rotation.x = Math.PI / 2;
      fuse.position.set(0, 0.72, 0);
      this.body.add(fuse);

      // Tapered nose cone (+Z)
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.78, 12), accentMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 0.72, 2.02);
      this.body.add(nose);

      // Tail cone (-Z)
      const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.15, 10), whiteMat);
      tailCone.rotation.x = -Math.PI / 2;
      tailCone.position.set(0, 0.75, -2.2);
      this.body.add(tailCone);

      // Racing stripe along fuselage
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.1, 2.7), accentMat);
      stripe.position.set(0, 0.72, 0.1);
      this.body.add(stripe);

      // Cockpit canopy
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), glassMat);
      canopy.scale.set(0.95, 0.9, 1.75);
      canopy.position.set(0, 0.92, 0.45);
      this.body.add(canopy);

      // Main wings
      const wing = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.09, 0.92), whiteMat);
      wing.position.set(0, 0.76, 0.35);
      this.body.add(wing);

      const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.88), accentMat);
      wingTipL.position.set(-2.55, 0.77, 0.35);
      this.body.add(wingTipL);

      const wingTipR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.88), accentMat);
      wingTipR.position.set(2.55, 0.77, 0.35);
      this.body.add(wingTipR);

      // Wingtip navigation lights (Red port, Green starboard)
      const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
      navRed.position.set(2.68, 0.78, 0.5);
      this.body.add(navRed);
      const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22ff55 }));
      navGreen.position.set(-2.68, 0.78, 0.5);
      this.body.add(navGreen);

      // Horizontal & vertical tail stabilizers
      const hStab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.48), whiteMat);
      hStab.position.set(0, 0.82, -2.32);
      this.body.add(hStab);

      const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.62), accentMat);
      vStab.position.set(0, 1.24, -2.28);
      this.body.add(vStab);

      // Tricycle landing gear struts & wheels (rest at y = 0)
      const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.1, 10);
      wheelGeo.rotateZ(Math.PI / 2);
      const strutGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.56, 6);
      for (const [gx, gz] of [[-0.78, 0.25], [0.78, 0.25], [0, 1.48]]) {
        const strut = new THREE.Mesh(strutGeo, metalMat);
        strut.position.set(gx, 0.44, gz);
        this.body.add(strut);
        const wheel = new THREE.Mesh(wheelGeo, darkMat);
        wheel.position.set(gx, 0.16, gz);
        this.body.add(wheel);
      }

      // Spinning propeller at front nose
      this.propeller = new THREE.Group();
      this.propeller.position.set(0, 0.72, 2.42);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), darkMat);
      this.propeller.add(hub);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.11, 0.03), darkMat);
      this.propeller.add(blade);
      const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.45, 0.03), darkMat);
      this.propeller.add(blade2);
      this.body.add(this.propeller);

      // Flight state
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

    updateVisuals(dt, active) {
      const spinRate = active ? 8.0 + this.throttle * 26.0 : 0.0;
      if (spinRate > 0.01) {
        this.propeller.rotation.z += spinRate * dt;
      }
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
    }

    dispose() {
      this.scene.remove(this.root);
    }
  }

  /**
   * Procedural 3D Expedition Helicopter (unit scale ~ 4.4 units long).
   */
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

      const bodyMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
      const stripeMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.78 });
      const metalMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });

      // Rounded cabin body
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.02, 2.05), bodyMat);
      cabin.position.set(0, 0.92, 0.15);
      this.body.add(cabin);

      // Sloped glass cockpit nose (+Z)
      const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), glassMat);
      cockpit.scale.set(0.95, 0.82, 1.15);
      cockpit.position.set(0, 0.92, 1.15);
      this.body.add(cockpit);

      // High-vis yellow rescue stripe
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.16, 1.95), stripeMat);
      band.position.set(0, 0.72, 0.15);
      this.body.add(band);

      // Tapered tail boom (-Z)
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.24, 2.35, 8), bodyMat);
      boom.rotation.x = Math.PI / 2;
      boom.position.set(0, 1.05, -1.95);
      this.body.add(boom);

      // Vertical tail fin
      const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.42), stripeMat);
      tailFin.position.set(0, 1.25, -3.05);
      this.body.add(tailFin);

      // Landing skids (rest at y = 0)
      const skidGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.3, 8);
      skidGeo.rotateX(Math.PI / 2);
      const strutGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.56, 6);
      for (const sx of [-0.62, 0.62]) {
        const skid = new THREE.Mesh(skidGeo, darkMat);
        skid.position.set(sx, 0.06, 0.22);
        this.body.add(skid);
        for (const sz of [-0.38, 0.68]) {
          const strut = new THREE.Mesh(strutGeo, metalMat);
          strut.position.set(sx * 0.86, 0.34, sz);
          strut.rotation.z = sx > 0 ? 0.25 : -0.25;
          this.body.add(strut);
        }
      }

      // Main rotor mast & 4-blade main rotor
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 8), darkMat);
      mast.position.set(0, 1.62, 0.15);
      this.body.add(mast);

      this.mainRotor = new THREE.Group();
      this.mainRotor.position.set(0, 1.82, 0.15);
      const rBlade1 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.03, 0.16), darkMat);
      const rBlade2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 4.8), darkMat);
      this.mainRotor.add(rBlade1, rBlade2);
      this.body.add(this.mainRotor);

      // Tail rotor
      this.tailRotor = new THREE.Group();
      this.tailRotor.position.set(0.14, 1.26, -3.08);
      const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.88, 0.08), darkMat);
      this.tailRotor.add(tBlade);
      this.body.add(this.tailRotor);

      // Flight state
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

    updateVisuals(dt, active) {
      const targetSpin = active ? 22.0 : 0.0;
      this.rotorSpeed += (targetSpin - this.rotorSpeed) * Math.min(1, dt * 3.0);
      if (this.rotorSpeed > 0.05) {
        this.mainRotor.rotation.y += this.rotorSpeed * dt;
        this.tailRotor.rotation.x += this.rotorSpeed * 1.8 * dt;
      }
      this.root.rotation.y = this.yaw;
      this.body.rotation.x = this.pitch;
      this.body.rotation.z = this.roll;
    }

    dispose() {
      this.scene.remove(this.root);
    }
  }

  /**
   * Regional Airport Manager: spawns 1 airport per 3x3 chunk region on the flattest land,
   * complete with runway, helipad, control tower, hangar, 1 Airplane, and 1 Helicopter.
   */
  class AirportManager3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.airports = new Map(); // key "ax,az" -> airport object
      this.helipads = new Map(); // key "ax,az" -> standalone helipad object
      this.aircraft = []; // all Airplane3D & Helicopter3D instances
      this.debris = []; // tumbling 3D crash wreckage pieces
      this._nextId = 1;
      this._runwayTex = createRunwayStripeTexture();
      this._helipadTex = createHelipadTexture();
      this._time = 0;
    }

    clear() {
      for (const ap of this.airports.values()) {
        if (ap.mesh) this.group.remove(ap.mesh);
      }
      this.airports.clear();
      for (const hp of this.helipads.values()) {
        if (hp.mesh) this.group.remove(hp.mesh);
      }
      this.helipads.clear();
      for (const ac of this.aircraft) {
        ac.dispose();
      }
      this.aircraft = [];
      for (const d of this.debris) {
        this.group.remove(d.mesh);
      }
      this.debris = [];
    }

    /**
     * Scans loaded chunks and ensures every 3x3 chunk macro-cell (ax, az) has 1 airport
     * placed on its flattest non-fluid land area.
     */
    syncAirports(view3d) {
      if (!view3d || !view3d._heightData) return;
      const tileSpan = view3d._tileSpan || 64;
      const cellKeys = new Set();

      if (view3d._isActiveInfinite && view3d.chunkMap && view3d.chunkMap.size > 0) {
        for (const chunk of view3d.chunkMap.values()) {
          const ax = Math.floor((chunk.tx + 1) / 3);
          const az = Math.floor((chunk.tz + 1) / 3);
          cellKeys.add(`${ax},${az}`);
        }
      } else {
        cellKeys.add("0,0");
      }

      for (const key of cellKeys) {
        const [ax, az] = key.split(",").map(Number);
        if (!this.airports.has(key)) {
          this._trySpawnAirportForMacroCell(view3d, ax, az, tileSpan, key);
        }
        if (!this.helipads.has(key)) {
          this._trySpawnHelipadForMacroCell(view3d, ax, az, tileSpan, key);
        }
      }
    }

    _trySpawnAirportForMacroCell(view3d, ax, az, tileSpan, key) {
      // Macro-cell (ax, az) covers chunks [ax*3 - 1 .. ax*3 + 1] x [az*3 - 1 .. az*3 + 1]
      const minX = (ax * 3 - 1.35) * tileSpan;
      const maxX = (ax * 3 + 1.35) * tileSpan;
      const minZ = (az * 3 - 1.35) * tileSpan;
      const maxZ = (az * 3 + 1.35) * tileSpan;

      const s = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const apScale = Math.max(0.75, Math.min(2.2, s * 6.5));

      let best = null;
      let bestScore = Infinity;
      const gridN = view3d._isActiveInfinite ? 15 : 13;
      const headings = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75];

      for (let gz = 0; gz < gridN; gz++) {
        for (let gx = 0; gx < gridN; gx++) {
          const wx = view3d._isActiveInfinite
            ? minX + ((gx + 0.5) / gridN) * (maxX - minX)
            : (gx / (gridN - 1) - 0.5) * tileSpan * 0.78;
          const wz = view3d._isActiveInfinite
            ? minZ + ((gz + 0.5) / gridN) * (maxZ - minZ)
            : (gz / (gridN - 1) - 0.5) * tileSpan * 0.78;

          const cY = view3d.sampleWorldHeight(wx, wz);
          if (cY === null) continue;
          const cFluid = view3d.sampleFluidInfo(wx, wz);
          if (cFluid.inFluid) continue;

          // Test 4 runway headings and sample a dense 5x5 grid across the ENTIRE rotated airport footprint
          // so it picks genuinely flat lowland plains and NO mountain ridge ever pokes through the runway!
          for (let hi = 0; hi < headings.length; hi++) {
            const yaw = headings[hi];
            const cosY = Math.cos(yaw);
            const sinY = Math.sin(yaw);

            let valid = true;
            let minH = Infinity;
            let maxH = -Infinity;
            let sumH = 0;
            let count = 0;

            for (let ix = 0; ix < 5 && valid; ix++) {
              const lx = (-4.0 + (ix / 4) * 11.2) * apScale;
              for (let iz = 0; iz < 5; iz++) {
                const lz = (-10.4 + (iz / 4) * 20.8) * apScale;
                const px = wx + lx * cosY + lz * sinY;
                const pz = wz - lx * sinY + lz * cosY;
                const hy = view3d.sampleWorldHeight(px, pz);
                if (hy === null) { valid = false; break; }
                const fl = view3d.sampleFluidInfo(px, pz);
                if (fl.inFluid) { valid = false; break; }
                if (hy < minH) minH = hy;
                if (hy > maxH) maxH = hy;
                sumH += hy;
                count++;
              }
            }
            if (!valid || count === 0) continue;

            const spread = maxH - minH;
            const meanH = sumH / count;
            // Strongly prefer flat areas + lowland meadows/plains over rocky mountain ridges
            const score = spread * 2.6 + meanH * 0.28;
            if (score < bestScore) {
              bestScore = score;
              best = { x: wx, y: maxH + 0.16, z: wz, yaw, spread };
            }
          }
        }
      }

      if (!best) return; // Wait until more chunks in this 3x3 macro-cell load

      const ap = this._buildAirportMesh(best.x, best.y, best.z, best.yaw, best.spread, apScale, key, view3d);
      this.airports.set(key, ap);
    }

    _buildAirportMesh(x, y, z, yaw, spread, apScale, key, view3d) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = yaw;

      const concreteMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
      const foundationMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const wallMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const roofMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 });
      const runwayMat = new THREE.MeshLambertMaterial({ map: this._runwayTex });
      const helipadMat = new THREE.MeshLambertMaterial({ map: this._helipadTex });

      const rwLen = 18.0 * apScale;
      const rwWid = 3.6 * apScale;
      const padW = 10.5 * apScale;
      const padL = rwLen + 2.0 * apScale;
      const slabDepth = Math.max(6.5 * apScale, (spread || 0) + 3.0);

      // Deep concrete foundation pad so the airport sits solidly into hills (never floats!)
      const slab = new THREE.Mesh(new THREE.BoxGeometry(padW, slabDepth, padL), foundationMat);
      slab.position.set(1.6 * apScale, -slabDepth * 0.5, 0);
      g.add(slab);

      // Asphalt Runway
      const runway = new THREE.Mesh(new THREE.BoxGeometry(rwWid, 0.12 * apScale, rwLen), runwayMat);
      runway.position.set(-1.5 * apScale, 0.06 * apScale, 0);
      g.add(runway);

      // Runway edge beacon lights
      const lightGeo = new THREE.SphereGeometry(0.11 * apScale, 6, 6);
      const amberMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      for (let i = -3; i <= 3; i++) {
        for (const side of [-1, 1]) {
          const bulb = new THREE.Mesh(lightGeo, amberMat);
          bulb.position.set((-1.5 + side * 1.92) * apScale, 0.18 * apScale, i * 2.5 * apScale);
          g.add(bulb);
        }
      }

      // Hangar building
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(3.4 * apScale, 1.9 * apScale, 4.2 * apScale), wallMat);
      hangar.position.set(3.6 * apScale, 0.95 * apScale, -0.5 * apScale);
      g.add(hangar);
      const hangarRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.72 * apScale, 1.72 * apScale, 4.25 * apScale, 12, 1, false, 0, Math.PI), roofMat);
      hangarRoof.rotation.z = Math.PI / 2;
      hangarRoof.rotation.y = Math.PI / 2;
      hangarRoof.position.set(3.6 * apScale, 1.9 * apScale, -0.5 * apScale);
      g.add(hangarRoof);

      // Control Tower with glowing rotating beacon
      const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(1.15 * apScale, 3.6 * apScale, 1.15 * apScale), concreteMat);
      towerShaft.position.set(3.8 * apScale, 1.8 * apScale, -5.6 * apScale);
      g.add(towerShaft);
      const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(1.05 * apScale, 0.8 * apScale, 0.85 * apScale, 8), glassMat);
      towerCab.position.set(3.8 * apScale, 3.9 * apScale, -5.6 * apScale);
      g.add(towerCab);
      const towerRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * apScale, 1.15 * apScale, 0.18 * apScale, 8), roofMat);
      towerRoof.position.set(3.8 * apScale, 4.4 * apScale, -5.6 * apScale);
      g.add(towerRoof);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.18 * apScale, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      beacon.position.set(3.8 * apScale, 4.72 * apScale, -5.6 * apScale);
      g.add(beacon);

      this.group.add(g);

      // Helper to convert airport-local offset to world coordinates
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const toWorld = (lx, lz) => ({
        wx: x + lx * cosY + lz * sinY,
        wz: z - lx * sinY + lz * cosY,
      });

      // Spawn parked Airplane on the runway ready for takeoff! (Helipads & Helicopters are separate!)
      const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const vehicleScale = Math.max(0.45, Math.min(1.6, pScale * 3.6));

      const planePos = toWorld(-1.5 * apScale, -5.2 * apScale);
      const plane = new Airplane3D(this.scene, this._nextId++, key);
      plane.setScale(vehicleScale);
      plane.root.position.set(planePos.wx, y + 0.12 * apScale, planePos.wz);
      plane.yaw = yaw;
      plane.root.rotation.y = yaw;
      this.aircraft.push(plane);

      return {
        key,
        x,
        y: y + 0.12 * apScale,
        z,
        yaw,
        apScale,
        radius: 10.5 * apScale,
        mesh: g,
        beacon,
      };
    }

    _trySpawnHelipadForMacroCell(view3d, ax, az, tileSpan, key) {
      const minX = (ax * 3 - 1.35) * tileSpan;
      const maxX = (ax * 3 + 1.35) * tileSpan;
      const minZ = (az * 3 - 1.35) * tileSpan;
      const maxZ = (az * 3 + 1.35) * tileSpan;

      const s = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const apScale = Math.max(0.75, Math.min(2.2, s * 6.5));
      const padR = 3.2 * apScale;
      const existingAp = this.airports.get(key);
      const minDistFromAirport = existingAp ? 22.0 * apScale : 0;

      let best = null;
      let bestScore = Infinity;
      const gridN = view3d._isActiveInfinite ? 13 : 11;

      for (let gz = 0; gz < gridN; gz++) {
        for (let gx = 0; gx < gridN; gx++) {
          const wx = view3d._isActiveInfinite
            ? minX + ((gx + 0.5) / gridN) * (maxX - minX)
            : (gx / (gridN - 1) - 0.5) * tileSpan * 0.78;
          const wz = view3d._isActiveInfinite
            ? minZ + ((gz + 0.5) / gridN) * (maxZ - minZ)
            : (gz / (gridN - 1) - 0.5) * tileSpan * 0.78;

          if (existingAp && Math.hypot(wx - existingAp.x, wz - existingAp.z) < minDistFromAirport) {
            continue;
          }

          const cY = view3d.sampleWorldHeight(wx, wz);
          if (cY === null) continue;
          if (view3d.sampleFluidInfo(wx, wz).inFluid) continue;

          let valid = true;
          let minH = cY;
          let maxH = cY;
          for (let ix = -1; ix <= 1 && valid; ix++) {
            for (let iz = -1; iz <= 1; iz++) {
              const px = wx + ix * padR;
              const pz = wz + iz * padR;
              const hy = view3d.sampleWorldHeight(px, pz);
              if (hy === null || view3d.sampleFluidInfo(px, pz).inFluid) {
                valid = false;
                break;
              }
              if (hy < minH) minH = hy;
              if (hy > maxH) maxH = hy;
            }
          }
          if (!valid) continue;

          const spread = maxH - minH;
          const score = spread * 2.2 + cY * 0.12;
          if (score < bestScore) {
            bestScore = score;
            best = { x: wx, y: maxH + 0.16, z: wz, spread };
          }
        }
      }

      if (!best) return;

      const THREE = global.THREE;
      const g = new THREE.Group();
      g.position.set(best.x, best.y, best.z);

      const padSize = 5.4 * apScale;
      const slabDepth = Math.max(4.5 * apScale, best.spread + 2.5);
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(padSize, slabDepth, padSize),
        new THREE.MeshLambertMaterial({ color: 0x475569 })
      );
      slab.position.set(0, -slabDepth * 0.5, 0);
      g.add(slab);

      const padTop = new THREE.Mesh(
        new THREE.BoxGeometry(padSize * 0.92, 0.14 * apScale, padSize * 0.92),
        new THREE.MeshLambertMaterial({ map: this._helipadTex })
      );
      padTop.position.set(0, 0.07 * apScale, 0);
      g.add(padTop);

      // 4 glowing green perimeter beacon lights
      const lightGeo = new THREE.SphereGeometry(0.13 * apScale, 6, 6);
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const corner = padSize * 0.44;
      for (const sx of [-corner, corner]) {
        for (const sz of [-corner, corner]) {
          const bulb = new THREE.Mesh(lightGeo, greenMat);
          bulb.position.set(sx, 0.20 * apScale, sz);
          g.add(bulb);
        }
      }
      this.group.add(g);

      const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const vehicleScale = Math.max(0.45, Math.min(1.6, pScale * 3.6));
      const heli = new Helicopter3D(this.scene, this._nextId++, key);
      heli.setScale(vehicleScale * 0.92);
      heli.root.position.set(best.x, best.y + 0.14 * apScale, best.z);
      heli.yaw = ((Math.abs(Math.sin(best.x * 0.21 + best.z * 0.37)) * 4) | 0) * (Math.PI * 0.5);
      heli.root.rotation.y = heli.yaw;
      this.aircraft.push(heli);

      this.helipads.set(key, {
        key,
        x: best.x,
        y: best.y + 0.14 * apScale,
        z: best.z,
        radius: padSize * 0.62,
        mesh: g,
        visible: true,
      });
    }

    findNearestAircraft(x, y, z, maxDist) {
      let best = null;
      let bestDist = maxDist;
      for (const ac of this.aircraft) {
        if (!ac.root.visible) continue;
        const d = Math.hypot(ac.root.position.x - x, ac.root.position.z - z);
        if (d < bestDist && Math.abs(ac.root.position.y - y) < maxDist * 1.4) {
          bestDist = d;
          best = ac;
        }
      }
      return best;
    }

    findAirportAt(x, z) {
      for (const ap of this.airports.values()) {
        if (Math.hypot(ap.x - x, ap.z - z) < ap.radius) {
          return ap;
        }
      }
      return null;
    }

    findHelipadAt(x, z) {
      for (const hp of this.helipads.values()) {
        if (Math.hypot(hp.x - x, hp.z - z) < hp.radius) {
          return hp;
        }
      }
      return null;
    }

    findPadSurfaceAt(x, z) {
      return this.findAirportAt(x, z) || this.findHelipadAt(x, z);
    }

    /**
     * Breaks a crashed Airplane or Helicopter apart into tumbling 3D wreckage & fireballs!
     */
    spawnCrashDebris(ac) {
      if (!ac) return;
      const THREE = global.THREE;
      const pos = ac.root.position;
      const sc = ac.scale || 0.6;
      const colors =
        ac.type === "airplane"
          ? [0xf1f5f9, 0xdc2626, 0x1e293b, 0x38bdf8, 0xf97316, 0xfacc15]
          : [0x0284c7, 0xfacc15, 0x1e293b, 0x7dd3fc, 0xf97316, 0xef4444];

      for (let i = 0; i < 16; i++) {
        const isFire = i >= 10;
        const geo = isFire
          ? new THREE.SphereGeometry((0.35 + Math.random() * 0.45) * sc, 7, 7)
          : new THREE.BoxGeometry(
              (0.4 + Math.random() * 1.4) * sc,
              (0.12 + Math.random() * 0.35) * sc,
              (0.35 + Math.random() * 1.1) * sc
            );
        const mat = isFire
          ? new THREE.MeshBasicMaterial({ color: colors[4 + (i % 2)], transparent: true, opacity: 0.9 })
          : new THREE.MeshLambertMaterial({ color: colors[i % 4] });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(
          pos.x + (Math.random() - 0.5) * 1.2 * sc,
          pos.y + (0.4 + Math.random() * 0.8) * sc,
          pos.z + (Math.random() - 0.5) * 1.2 * sc
        );
        this.group.add(mesh);

        const ang = Math.random() * Math.PI * 2;
        const horiz = (4.0 + Math.random() * 11.0) * sc;
        this.debris.push({
          mesh,
          vx: Math.cos(ang) * horiz,
          vy: (isFire ? 5.0 + Math.random() * 8.0 : 6.0 + Math.random() * 10.0) * sc,
          vz: Math.sin(ang) * horiz,
          rx: (Math.random() - 0.5) * 9.0,
          ry: (Math.random() - 0.5) * 9.0,
          rz: (Math.random() - 0.5) * 9.0,
          isFire,
          life: isFire ? 1.1 + Math.random() * 0.7 : 3.8 + Math.random() * 1.6,
          maxLife: isFire ? 1.8 : 5.4,
        });
      }

      // Remove destroyed aircraft cleanly
      ac.dispose();
      const idx = this.aircraft.indexOf(ac);
      if (idx >= 0) this.aircraft.splice(idx, 1);
    }

    update(dt, activeAircraft, focus, view3d) {
      this._time += dt;
      const maxVisDist =
        view3d && view3d._isActiveInfinite && view3d._tileSpan
          ? view3d._tileSpan * 1.62
          : Infinity;

      for (const ap of this.airports.values()) {
        let visible = true;
        if (focus && maxVisDist < Infinity) {
          if (Math.hypot(ap.x - focus.x, ap.z - focus.z) > maxVisDist) visible = false;
        }
        if (visible && view3d && view3d._isActiveInfinite && view3d.sampleWorldHeight(ap.x, ap.z) === null) {
          visible = false;
        }
        ap.visible = visible;
        if (ap.mesh) ap.mesh.visible = visible;
        if (visible && ap.beacon) {
          ap.beacon.scale.setScalar(0.75 + 0.35 * Math.sin(this._time * 4.5));
        }
      }

      for (const hp of this.helipads.values()) {
        let visible = true;
        if (focus && maxVisDist < Infinity) {
          if (Math.hypot(hp.x - focus.x, hp.z - focus.z) > maxVisDist) visible = false;
        }
        if (visible && view3d && view3d._isActiveInfinite && view3d.sampleWorldHeight(hp.x, hp.z) === null) {
          visible = false;
        }
        hp.visible = visible;
        if (hp.mesh) hp.mesh.visible = visible;
      }

      for (const ac of this.aircraft) {
        if (ac === activeAircraft) {
          ac.root.visible = true;
        } else if (!ac.movedByPlayer && ac.airportKey) {
          const homePad = ac.type === "helicopter" ? this.helipads.get(ac.airportKey) : this.airports.get(ac.airportKey);
          ac.root.visible = homePad ? Boolean(homePad.visible) : false;
        } else if (focus && maxVisDist < Infinity) {
          const dist = Math.hypot(ac.root.position.x - focus.x, ac.root.position.z - focus.z);
          ac.root.visible = dist <= maxVisDist;
        }
        ac.updateVisuals(dt, ac === activeAircraft);
      }

      // Animate tumbling crash wreckage & explosion fireballs
      for (let i = this.debris.length - 1; i >= 0; i--) {
        const d = this.debris[i];
        d.life -= dt;
        if (d.life <= 0) {
          this.group.remove(d.mesh);
          this.debris.splice(i, 1);
          continue;
        }
        d.vy -= (d.isFire ? 2.5 : 16.0) * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += d.rx * dt;
        d.mesh.rotation.y += d.ry * dt;
        d.mesh.rotation.z += d.rz * dt;
        if (d.isFire) {
          const p = Math.max(0, d.life / d.maxLife);
          d.mesh.scale.setScalar(1.0 + (1.0 - p) * 1.4);
          d.mesh.material.opacity = p * 0.9;
        }
      }
    }
  }

  DS.Airplane3D = Airplane3D;
  DS.Helicopter3D = Helicopter3D;
  DS.AirportManager3D = AirportManager3D;
})(window);
