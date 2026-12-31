/**
 * seaports_boats.js
 * 28 Real-Life Major Seaports worldwide with high-detail piers, container gantry cranes,
 * stacked colorful shipping containers, harbor lights, and docked Speedboats, Luxury Yachts,
 * Cargo Freighters, and Diveable Submarines!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  // 28 Major Real-Life International Seaports [lon, lat, name]
  const GLOBAL_SEAPORTS = [
    [121.85, 30.88, "Port of Shanghai"], [103.75, 1.26, "Port of Singapore"],
    [4.05, 51.95, "Port of Rotterdam"], [-118.26, 33.74, "Port of Los Angeles"],
    [-74.14, 40.66, "Port of New York / NJ"], [129.05, 35.10, "Port of Busan"],
    [114.13, 22.33, "Port of Hong Kong"], [139.78, 35.61, "Port of Tokyo"],
    [9.92, 53.52, "Port of Hamburg"], [4.35, 51.28, "Port of Antwerp"],
    [55.06, 24.98, "Port of Jebel Ali (Dubai)"], [151.22, -33.85, "Port of Sydney"],
    [144.91, -37.84, "Port of Melbourne"], [-46.31, -23.96, "Port of Santos (Brazil)"],
    [72.95, 18.95, "Port of Mumbai (JNPT)"], [18.43, -33.90, "Port of Cape Town"],
    [29.88, 31.19, "Port of Alexandria"], [5.35, 43.31, "Port of Marseille"],
    [23.62, 37.94, "Port of Piraeus (Athens)"], [-123.10, 49.29, "Port of Vancouver"],
    [-80.16, 25.77, "Port of Miami"], [139.66, 35.44, "Port of Yokohama"],
    [120.95, 14.59, "Port of Manila"], [174.78, -36.84, "Port of Auckland"],
    [-58.36, -34.59, "Port of Buenos Aires"], [39.66, -4.06, "Port of Mombasa"],
    [8.91, 44.40, "Port of Genoa"], [-122.35, 47.58, "Port of Seattle"],
  ];

  class SeaportManager3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this.seaports = new Map();
      this._scanned = new Map();
      this.enabled = true;
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      this.group.visible = this.enabled;
      if (!this.enabled) this.clear();
    }

    clear() {
      for (const sp of this.seaports.values()) {
        if (sp.mesh) this.group.remove(sp.mesh);
      }
      this.seaports.clear();
      this._scanned.clear();
    }

    findSeaportAt(x, z) {
      for (const sp of this.seaports.values()) {
        if (Math.hypot(sp.x - x, sp.z - z) < sp.radius) return sp;
      }
      return null;
    }

    /**
     * Returns { y, padType: "seaport" } when (wx, wz) is on top of a concrete Seaport wharf
     * or either of its twin finger piers — so the explorer walks cleanly ON TOP of piers!
     */
    findPierSurfaceAt(wx, wz) {
      for (const sp of this.seaports.values()) {
        if (sp.mesh && !sp.mesh.visible) continue;
        const s = sp.scale || 0.7;
        if (Math.hypot(wx - sp.x, wz - sp.z) > 22.0 * s) continue;
        // Inverse Y rotation to seaport local coordinates (xRight, zWaterForward)
        const cosY = Math.cos(sp.yaw || 0);
        const sinY = Math.sin(sp.yaw || 0);
        const dx = wx - sp.x;
        const dz = wz - sp.z;
        const lx = dx * cosY - dz * sinY;
        const lz = dx * sinY + dz * cosY;
        // Main concrete wharf: width 22*s (|lx| <= 11*s), depth 8.5*s centered at z = -3.0*s
        const onWharf = Math.abs(lx) <= 11.1 * s && lz >= -7.3 * s && lz <= 1.3 * s;
        // Twin finger piers at x = +/- 7.5*s, width 3.4*s, depth 16.0*s centered at z = 8.5*s
        const onPier =
          (Math.abs(lx + 7.5 * s) <= 1.75 * s || Math.abs(lx - 7.5 * s) <= 1.75 * s) &&
          lz >= 0.4 * s && lz <= 16.6 * s;
        if (onWharf || onPier) {
          return { y: sp.y, padType: "seaport", sp };
        }
      }
      return null;
    }

    destroySeaportPermanently(key, view3d) {
      const sp = this.seaports.get(key);
      if (!sp) return false;
      if (view3d && view3d.airports && view3d.airports.destroyedHubKeys) {
        view3d.airports.destroyedHubKeys.add(key);
        if (DS.worldPersistence) DS.worldPersistence.saveFromView(view3d);
      }
      if (sp.mesh) this.group.remove(sp.mesh);
      this.seaports.delete(key);
      if (view3d && view3d.airports) {
        for (let i = view3d.airports.aircraft.length - 1; i >= 0; i--) {
          const ac = view3d.airports.aircraft[i];
          if (ac.airportKey === key && ac !== view3d._activeAircraft) {
            view3d.airports.spawnCrashDebris(ac, false);
          }
        }
      }
      return true;
    }

    _buildSeaportMesh(x, y, z, waterDirX, waterDirZ, scale, key, view3d) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const yaw = Math.atan2(waterDirX, waterDirZ);
      g.position.set(x, y, z);
      g.rotation.y = yaw;

      const concMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
      const darkMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const craneRed = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const craneWhite = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 });
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const cCols = [0xdc2626, 0x2563eb, 0x16a34a, 0xeab308, 0xea580c];

      // Main coastal concrete wharf + twin finger piers jutting out into the harbor water!
      const wharf = new THREE.Mesh(new THREE.BoxGeometry(22.0 * scale, 5.5 * scale, 8.5 * scale), concMat);
      wharf.position.set(0, -2.5 * scale, -3.0 * scale);
      g.add(wharf);

      for (const px of [-7.5, 7.5]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(3.4 * scale, 5.0 * scale, 16.0 * scale), concMat);
        pier.position.set(px * scale, -2.4 * scale, 8.5 * scale);
        g.add(pier);
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.32 * scale, 8, 8), beaconMat);
        light.position.set(px * scale, 0.9 * scale, 16.0 * scale);
        g.add(light);
      }

      // 3 Towering Red/White Container Gantry Cranes along the wharf!
      for (const cx of [-6.5, 0, 6.5]) {
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.38 * scale, 6.2 * scale, 0.38 * scale), craneRed);
        legL.position.set((cx - 1.1) * scale, 3.1 * scale, 0.6 * scale);
        g.add(legL);
        const legR = new THREE.Mesh(new THREE.BoxGeometry(0.38 * scale, 6.2 * scale, 0.38 * scale), craneRed);
        legR.position.set((cx + 1.1) * scale, 3.1 * scale, 0.6 * scale);
        g.add(legR);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.55 * scale, 0.45 * scale, 10.5 * scale), craneWhite);
        boom.position.set(cx * scale, 5.9 * scale, 3.4 * scale);
        g.add(boom);
      }

      // Colorful Container Yard stacks behind the cranes (stops at ix = 1 so zero overlap with Harbor Master HQ!)
      for (let ix = -3; ix <= 1; ix++) {
        for (let st = 0; st < 2; st++) {
          const cMat = new THREE.MeshLambertMaterial({ color: cCols[Math.abs(ix * 3 + st) % cCols.length] });
          const box = new THREE.Mesh(new THREE.BoxGeometry(1.8 * scale, 0.95 * scale, 2.8 * scale), cMat);
          box.position.set(ix * 2.4 * scale, (0.65 + st * 0.96) * scale, -4.5 * scale);
          g.add(box);
        }
      }

      // Harbor Master Control Building (cleanly separated on east side of wharf)
      const hq = new THREE.Mesh(new THREE.BoxGeometry(4.2 * scale, 2.4 * scale, 2.8 * scale), darkMat);
      hq.position.set(8.2 * scale, 1.3 * scale, -4.8 * scale);
      g.add(hq);
      const hqWin = new THREE.Mesh(new THREE.BoxGeometry(3.6 * scale, 0.9 * scale, 0.12 * scale), glassMat);
      hqWin.position.set(8.2 * scale, 1.7 * scale, -3.76 * scale);
      g.add(hqWin);

      this.group.add(g);

      // Spawn 4 docked watercraft in the harbor basin (Speedboat, Luxury Yacht, Cargo Freighter, Deep-Dive Submarine!)
      if (view3d && view3d.airports) {
        const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
        const toW = (lx, lz) => ({ wx: x + lx * cosY + lz * sinY, wz: z - lx * sinY + lz * cosY });
        const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
        const bScale = Math.max(0.32, Math.min(0.95, pScale * 2.2));
        const slots = [
          { Cls: DS.Speedboat3D, lx: -3.2, lz: 6.5, sKey: `${key}_boat_0` },
          { Cls: DS.Yacht3D, lx: 3.2, lz: 8.0, sKey: `${key}_boat_1` },
          { Cls: DS.CargoShip3D, lx: -11.5, lz: 10.0, sKey: `${key}_boat_2` },
          { Cls: DS.Submarine3D, lx: 11.5, lz: 9.5, sKey: `${key}_sub_0` },
        ];
        for (const sl of slots) {
          if (!sl.Cls || view3d.airports.destroyedAircraftKeys.has(sl.sKey)) continue;
          const pos = toW(sl.lx * scale, sl.lz * scale);
          const wy = view3d.sampleWorldHeight(pos.wx, pos.wz);
          const boat = new sl.Cls(this.scene, view3d.airports._nextId++, key);
          boat.spawnKey = sl.sKey;
          boat.setScale(bScale);
          boat.root.position.set(pos.wx, wy !== null ? wy : y - 0.2, pos.wz);
          boat.yaw = yaw;
          boat.root.rotation.y = yaw;
          view3d.airports.aircraft.push(boat);
        }
      }

      return { key, x, y: y + 0.25 * scale, z, yaw, scale, radius: 17.5 * scale, mesh: g, visible: true };
    }

    update(dt, focus, view3d) {
      if (!this.enabled || !focus || !view3d || !view3d._heightData) return;
      const rw = view3d._heightData.biomeObj && view3d._heightData.biomeObj.isRealWorld ? view3d._heightData.biomeObj : null;
      if (!rw || !view3d._isActiveInfinite) return;

      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * tileSpan;
      const activeDist = tileSpan * 2.1;
      const pruneDist = tileSpan * 3.2;
      const loadedSig = view3d.chunkMap ? view3d.chunkMap.size : 1;
      const destroyed = view3d.airports ? view3d.airports.destroyedHubKeys : null;

      // Stream seaports near player
      for (let i = 0; i < GLOBAL_SEAPORTS.length; i++) {
        const [lon, lat] = GLOBAL_SEAPORTS[i];
        const base = rw.lonLatToWorldXZ(lon, lat, tileSpan);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        const wx = base.wx + wrapIdx * worldW;
        const wz = base.wz;
        if (Math.hypot(wx - focus.x, wz - focus.z) > activeDist) continue;
        const key = `rw_port_${lon}_${lat}_${wrapIdx}`;
        if (this.seaports.has(key) || (destroyed && (destroyed.has(key) || destroyed.has(`rw_port_${lon}_${lat}_0`)))) continue;
        if (this._scanned.get(key) === loadedSig) continue;
        if (view3d.sampleWorldHeight(wx, wz) === null) continue;
        this._scanned.set(key, loadedSig);

        // Find coastal shoreline point (land next to ocean water!)
        let found = null;
        const searchR = tileSpan * 0.65;
        for (let a = 0; a < 12 && !found; a++) {
          const ang = (a / 12) * Math.PI * 2;
          for (let r = 0; r <= searchR; r += 6.0) {
            const cx = wx + Math.cos(ang) * r;
            const cz = wz + Math.sin(ang) * r;
            const cy = view3d.sampleWorldHeight(cx, cz);
            if (cy === null || view3d.sampleFluidInfo(cx, cz).inFluid) continue;
            // NEVER spawn a seaport overlapping an Airport, Helipad, Parking Lot, or another Seaport!
            if (view3d.airports && view3d.airports._isClearOfAllStructures && !view3d.airports._isClearOfAllStructures(cx, cz, 28.0)) {
              continue;
            }
            let tooClosePort = false;
            for (const sp of this.seaports.values()) {
              if (Math.hypot(cx - sp.x, cz - sp.z) < (sp.radius || 18) + 22.0) { tooClosePort = true; break; }
            }
            if (tooClosePort) continue;
            // Check which direction faces open water
            for (let wa = 0; wa < 8; wa++) {
              const wAng = (wa / 8) * Math.PI * 2;
              const dx = Math.cos(wAng), dz = Math.sin(wAng);
              if (view3d.sampleFluidInfo(cx + dx * 12, cz + dz * 12).inFluid) {
                found = { x: cx, y: cy + 0.25, z: cz, wdx: dx, wdz: dz };
                break;
              }
            }
            if (found) break;
          }
        }
        if (found) {
          const s = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
          const sc = Math.max(0.55, Math.min(1.4, s * 4.8));
          const sp = this._buildSeaportMesh(found.x, found.y, found.z, found.wdx, found.wdz, sc, key, view3d);
          this.seaports.set(key, sp);
        }
      }

      // Prune distant seaports
      for (const [key, sp] of this.seaports.entries()) {
        const dist = Math.hypot(sp.x - focus.x, sp.z - focus.z);
        if (dist > pruneDist) {
          if (sp.mesh) this.group.remove(sp.mesh);
          this.seaports.delete(key);
          this._scanned.delete(key);
          continue;
        }
        sp.visible = dist <= tileSpan * 1.45;
        if (sp.mesh) sp.mesh.visible = sp.visible;
      }
    }
  }

  DS.GLOBAL_SEAPORTS = GLOBAL_SEAPORTS;
  DS.SeaportManager3D = SeaportManager3D;
})(window);
