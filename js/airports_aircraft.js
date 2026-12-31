/**
 * airports_aircraft.js
 * JFK-style International Airports (parallel + crosswind runways, taxiways, glass concourse
 * terminals with jetbridges, hangars, flared control tower with radar dome) & separate Helipads
 * with strict zero-overlap clearance across all neighboring macro-cells.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createRedBeaconTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const grad = ctx.createRadialGradient(64, 64, 3, 64, 64, 64);
    grad.addColorStop(0.0, "rgba(255, 245, 245, 1.0)");
    grad.addColorStop(0.18, "rgba(255, 45, 45, 0.98)");
    grad.addColorStop(0.45, "rgba(239, 24, 24, 0.55)");
    grad.addColorStop(0.78, "rgba(220, 10, 10, 0.14)");
    grad.addColorStop(1.0, "rgba(220, 0, 0, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new global.THREE.CanvasTexture(c);
  }

  class AirportManager3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.airports = new Map();
      this.helipads = new Map();
      this.parkingLots = new Map();
      this._scannedCells = new Map();
      this.destroyedAircraftKeys = new Set(); // tracks crashed/self-destructed slots so they never respawn!
      this.destroyedHubKeys = new Set();      // tracks airports/helipads/parking lots blown up forever in war!
      this.aircraft = [];
      this.debris = [];
      this.enabled = true;
      this._nextId = 1;
      this._runwayTex = DS.createRunwayStripeTexture();
      this._helipadTex = DS.createHelipadTexture();
      this._redBeaconTex = createRedBeaconTexture();
      this._time = 0;
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      this.group.visible = this.enabled;
      if (!this.enabled) {
        this.clear();
      }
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
      for (const lot of this.parkingLots.values()) {
        if (lot.mesh) this.group.remove(lot.mesh);
      }
      this.parkingLots.clear();
      this._scannedCells.clear();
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
     * Scans loaded chunks:
     * - In Real World mode: spawns ONLY real-life International Airports (DS.GLOBAL_INTL_AIRPORTS)
     *   and scenic expedition Helipads (DS.GLOBAL_HELIPADS) at their actual Earth coordinates!
     * - In procedural Mix mode: spawns 1 Airport + 1 Helipad per 2x2 chunk macro-cell.
     */
    syncAirports(view3d) {
      if (!this.enabled || !view3d || !view3d._heightData) return;
      const tileSpan = view3d._tileSpan || 64;
      const rw =
        view3d._heightData.biomeObj && view3d._heightData.biomeObj.isRealWorld
          ? view3d._heightData.biomeObj
          : null;

      if (rw && DS.GLOBAL_INTL_AIRPORTS && view3d._isActiveInfinite) {
        this._syncRealWorldAirports(view3d, rw, tileSpan);
        return;
      }

      const cellCounts = new Map();
      if (view3d._isActiveInfinite && view3d.chunkMap && view3d.chunkMap.size > 0) {
        for (const chunk of view3d.chunkMap.values()) {
          const ax = Math.floor(chunk.tx / 2);
          const az = Math.floor(chunk.tz / 2);
          const k = `${ax},${az}`;
          cellCounts.set(k, (cellCounts.get(k) || 0) + 1);
        }
      } else {
        cellCounts.set("0,0", 1);
      }

      for (const [key, cnt] of cellCounts.entries()) {
        const hasAp = this.airports.has(key);
        const hasHp = this.helipads.has(key);
        const hasLot = this.parkingLots.has(key);
        if (hasAp && hasHp && hasLot) continue;
        if (this._scannedCells.get(key) === cnt) continue;
        this._scannedCells.set(key, cnt);

        const [ax, az] = key.split(",").map(Number);
        if (!hasAp) {
          this._trySpawnAirportInBounds(view3d, (ax * 2 - 0.85) * tileSpan, (ax * 2 + 1.85) * tileSpan, (az * 2 - 0.85) * tileSpan, (az * 2 + 1.85) * tileSpan, tileSpan, key, 9);
        }
        if (!hasHp) {
          this._trySpawnHelipadInBounds(view3d, (ax * 2 - 0.85) * tileSpan, (ax * 2 + 1.85) * tileSpan, (az * 2 - 0.85) * tileSpan, (az * 2 + 1.85) * tileSpan, tileSpan, key, 13);
        }
        if (!hasLot) {
          this._trySpawnParkingLotInBounds(view3d, (ax * 2 - 0.85) * tileSpan, (ax * 2 + 1.85) * tileSpan, (az * 2 - 0.85) * tileSpan, (az * 2 + 1.85) * tileSpan, tileSpan, key, 11);
        }
      }
    }

    _syncRealWorldAirports(view3d, rw, tileSpan) {
      const worldW = (rw.worldChunksX || 128) * tileSpan;
      let fx = 0;
      let fz = 0;
      if (view3d.chunkMap && view3d.chunkMap.size > 0) {
        let sumX = 0;
        let sumZ = 0;
        for (const c of view3d.chunkMap.values()) {
          sumX += c.tx * tileSpan;
          sumZ += c.tz * tileSpan;
        }
        fx = sumX / view3d.chunkMap.size;
        fz = sumZ / view3d.chunkMap.size;
      } else if (view3d._playerPos) {
        fx = view3d._playerPos.x;
        fz = view3d._playerPos.z;
      }
      const activeDist = tileSpan * 2.25;
      const searchR = tileSpan * 0.85;
      const apSearchR = tileSpan * 0.24;
      const loadedSig = view3d.chunkMap ? view3d.chunkMap.size : 1;

      for (let i = 0; i < DS.GLOBAL_INTL_AIRPORTS.length; i++) {
        const [lon, lat] = DS.GLOBAL_INTL_AIRPORTS[i];
        const base = rw.lonLatToWorldXZ(lon, lat, tileSpan);
        const wrapIdx = Math.round((fx - base.wx) / worldW);
        const wx = base.wx + wrapIdx * worldW;
        const wz = base.wz;
        if (Math.hypot(wx - fx, wz - fz) > activeDist) continue;
        const key = `rw_ap_${lon}_${lat}_${wrapIdx}`;
        if (this.airports.has(key) || this.destroyedHubKeys.has(key) || this._scannedCells.get(key) === loadedSig || (view3d.nukes && view3d.nukes.isLonLatWasteland(lon, lat))) continue;
        if (view3d.sampleWorldHeight(wx, wz) === null) continue;
        this._scannedCells.set(key, loadedSig);
        this._trySpawnAirportInBounds(view3d, wx - apSearchR, wx + apSearchR, wz - apSearchR, wz + apSearchR, tileSpan, key, 9, true);
      }

      if (DS.GLOBAL_HELIPADS) {
        for (let i = 0; i < DS.GLOBAL_HELIPADS.length; i++) {
          const [lon, lat] = DS.GLOBAL_HELIPADS[i];
          const base = rw.lonLatToWorldXZ(lon, lat, tileSpan);
          const wrapIdx = Math.round((fx - base.wx) / worldW);
          const wx = base.wx + wrapIdx * worldW;
          const wz = base.wz;
          if (Math.hypot(wx - fx, wz - fz) > activeDist) continue;
          const key = `rw_hp_${lon}_${lat}_${wrapIdx}`;
          if (this.helipads.has(key) || this.destroyedHubKeys.has(key) || this._scannedCells.get(key) === loadedSig || (view3d.nukes && view3d.nukes.isLonLatWasteland(lon, lat))) continue;
          if (view3d.sampleWorldHeight(wx, wz) === null) continue;
          this._scannedCells.set(key, loadedSig);
          this._trySpawnHelipadInBounds(view3d, wx - apSearchR, wx + apSearchR, wz - apSearchR, wz + apSearchR, tileSpan, key, 9);
        }
      }

      if (DS.ensureGlobalParkingLots) DS.ensureGlobalParkingLots();
      if (DS.GLOBAL_PARKING_LOTS) {
        for (let i = 0; i < DS.GLOBAL_PARKING_LOTS.length; i++) {
          const [lon, lat] = DS.GLOBAL_PARKING_LOTS[i];
          const base = rw.lonLatToWorldXZ(lon, lat, tileSpan);
          const wrapIdx = Math.round((fx - base.wx) / worldW);
          const wx = base.wx + wrapIdx * worldW;
          const wz = base.wz;
          if (Math.hypot(wx - fx, wz - fz) > activeDist) continue;
          const key = `rw_lot_${lon}_${lat}_${wrapIdx}`;
          if (this.parkingLots.has(key) || this.destroyedHubKeys.has(key) || this._scannedCells.get(key) === loadedSig || (view3d.nukes && view3d.nukes.isLonLatWasteland(lon, lat))) continue;
          if (view3d.sampleWorldHeight(wx, wz) === null) continue;
          this._scannedCells.set(key, loadedSig);
          this._trySpawnParkingLotInBounds(view3d, wx - apSearchR, wx + apSearchR, wz - apSearchR, wz + apSearchR, tileSpan, key, 9, true);
        }
      }
    }

    _isClearOfAllStructures(wx, wz, minRadius) {
      const lists = [this.airports, this.helipads, this.parkingLots, this._seaportsRef && this._seaportsRef.seaports];
      for (const map of lists) {
        if (!map) continue;
        for (const item of map.values()) {
          if (Math.hypot(wx - item.x, wz - item.z) < (item.radius || 18) + minRadius) return false;
        }
      }
      return true;
    }

    _trySpawnAirportInBounds(view3d, minX, maxX, minZ, maxZ, tileSpan, key, infGridN = 9, allowCoastalFallback = false) {
      if (view3d && view3d.seaports) this._seaportsRef = view3d.seaports;
      const s = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const apScale = Math.max(0.62, Math.min(1.65, s * 5.4));
      const clearance = 22.0 * apScale;

      const gridN = view3d._isActiveInfinite ? infGridN : 8;
      const probeR = 9.0 * apScale;
      const candidates = [];

      for (let gz = 0; gz < gridN; gz++) {
        for (let gx = 0; gx < gridN; gx++) {
          const wx = view3d._isActiveInfinite
            ? minX + ((gx + 0.5) / gridN) * (maxX - minX)
            : (gx / (gridN - 1) - 0.5) * tileSpan * 0.72;
          const wz = view3d._isActiveInfinite
            ? minZ + ((gz + 0.5) / gridN) * (maxZ - minZ)
            : (gz / (gridN - 1) - 0.5) * tileSpan * 0.72;

          if (!this._isClearOfAllStructures(wx, wz, clearance)) continue;
          const cY = view3d.sampleWorldHeight(wx, wz);
          if (cY === null || view3d.sampleFluidInfo(wx, wz).inFluid) continue;
          const h1 = view3d.sampleWorldHeight(wx + probeR, wz);
          const h2 = view3d.sampleWorldHeight(wx - probeR, wz);
          const h3 = view3d.sampleWorldHeight(wx, wz + probeR);
          const h4 = view3d.sampleWorldHeight(wx, wz - probeR);
          if (h1 === null || h2 === null || h3 === null || h4 === null) continue;
          const coarseSpread = Math.max(cY, h1, h2, h3, h4) - Math.min(cY, h1, h2, h3, h4);
          const centerDist = Math.hypot(wx - (minX + maxX) * 0.5, wz - (minZ + maxZ) * 0.5);
          candidates.push({ wx, wz, score: coarseSpread * 2.6 + cY * 0.28 + centerDist * 0.14 });
        }
      }
      if (candidates.length === 0) return;
      candidates.sort((a, b) => a.score - b.score);

      let best = null;
      let bestScore = Infinity;
      const headings = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75];
      const topK = Math.min(4, candidates.length);

      for (let ci = 0; ci < topK; ci++) {
        const { wx, wz } = candidates[ci];
        for (let hi = 0; hi < headings.length; hi++) {
          const yaw = headings[hi];
          const cosY = Math.cos(yaw);
          const sinY = Math.sin(yaw);

          let valid = true;
          let minH = Infinity;
          let maxH = -Infinity;
          let sumH = 0;
          let count = 0;

          for (let ix = 0; ix < 4 && valid; ix++) {
            const lx = (-20.0 + (ix / 3) * 38.0) * apScale;
            for (let iz = 0; iz < 4; iz++) {
              const lz = (-20.0 + (iz / 3) * 40.0) * apScale;
              const px = wx + lx * cosY + lz * sinY;
              const pz = wz - lx * sinY + lz * cosY;
              const hy = view3d.sampleWorldHeight(px, pz);
              if (hy === null || view3d.sampleFluidInfo(px, pz).inFluid) { valid = false; break; }
              if (hy < minH) minH = hy;
              if (hy > maxH) maxH = hy;
              sumH += hy;
              count++;
            }
          }
          if (!valid || count === 0) continue;

          const spread = maxH - minH;
          const meanH = sumH / count;
          const score = spread * 2.6 + meanH * 0.28;
          if (score < bestScore) {
            bestScore = score;
            const nearSea = view3d.sampleFluidInfo(wx + 24 * apScale, wz).inFluid || view3d.sampleFluidInfo(wx - 24 * apScale, wz).inFluid || view3d.sampleFluidInfo(wx, wz + 24 * apScale).inFluid || view3d.sampleFluidInfo(wx, wz - 24 * apScale).inFluid;
            best = { x: wx, y: nearSea ? Math.max(maxH + 0.65, minH + 2.45) : maxH + 0.65, z: wz, yaw, spread: Math.max(spread, nearSea ? 7.0 : spread) };
          }
        }
      }

      if (!best && allowCoastalFallback && candidates.length > 0) {
        const c = candidates[0];
        const cy = view3d.sampleWorldHeight(c.wx, c.wz);
        if (cy !== null) best = { x: c.wx, y: cy + 2.35, z: c.wz, yaw: 0, spread: 7.0 };
      }
      if (!best) return;
      const cosB = Math.cos(best.yaw), sinB = Math.sin(best.yaw);
      let trueMaxH = -Infinity, trueMinH = Infinity;
      for (let gx = -4; gx <= 4; gx++) for (let gz = -4; gz <= 4; gz++) {
        const lx = (-1.0 + gx * 5.05) * apScale, lz = gz * 5.2 * apScale;
        const hy = view3d.sampleWorldHeight(best.x + lx * cosB + lz * sinB, best.z - lx * sinB + lz * cosB);
        if (hy !== null) { if (hy > trueMaxH) trueMaxH = hy; if (hy < trueMinH) trueMinH = hy; }
      }
      if (trueMaxH > -Infinity) { best.y = Math.max(best.y, trueMaxH + 0.85); best.spread = Math.max(best.spread || 0, best.y - trueMinH + 2.5); }
      this.airports.set(key, this._buildAirportMesh(best.x, best.y, best.z, best.yaw, best.spread, apScale, key, view3d));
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
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.82 });
      const runwayMat = new THREE.MeshLambertMaterial({ map: this._runwayTex });

      // JFK-style International Airport: 5 parallel runways (3 open for landing + 2 departure lanes),
      // taxiways, extended glass terminal concourse with 7 jetbridges, twin hangars & flared JFK control tower!
      const rwLen = 36.0 * apScale;
      const rwWid = 3.8 * apScale;
      const padW = 39.0 * apScale;
      const padL = rwLen + 4.5 * apScale;
      const slabDepth = Math.max(8.5 * apScale, (spread || 0) + 4.5);
      const taxiMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

      const slab = new THREE.Mesh(new THREE.BoxGeometry(padW, slabDepth, padL), foundationMat);
      slab.position.set(-1.0 * apScale, -slabDepth * 0.5, 0);
      g.add(slab);

      // 5 Parallel Runways: Lanes 1-3 (-16, -11, -6) open for landing; Lanes 4-5 (-1, +4) departure ready!
      const laneXs = [-16.0, -11.0, -6.0, -1.0, 4.0];
      const lightPositions = [];
      const lightColors = [];

      for (let li = 0; li < laneXs.length; li++) {
        const lx = laneXs[li] * apScale;
        const runway = new THREE.Mesh(new THREE.BoxGeometry(rwWid, 0.14 * apScale, rwLen), runwayMat);
        runway.position.set(lx, 0.07 * apScale, 0);
        g.add(runway);

        for (let i = -6; i <= 6; i++) {
          const isEnd = Math.abs(i) === 6;
          const r = isEnd ? 0.29 : 0.99;
          const gg = isEnd ? 0.87 : 0.88;
          const b = isEnd ? 0.50 : 0.28;
          for (const side of [-1, 1]) {
            lightPositions.push(lx + side * 2.02 * apScale, 0.22 * apScale, i * 2.88 * apScale);
            lightColors.push(r, gg, b);
          }
        }
      }

      // Connecting asphalt taxiways between all 5 runways & terminal apron + yellow centerlines + blue taxiway lights
      for (const tz of [-13.5, 0.0, 13.5]) {
        const taxi = new THREE.Mesh(new THREE.BoxGeometry(28.5 * apScale, 0.10 * apScale, 1.8 * apScale), taxiMat);
        taxi.position.set(-2.5 * apScale, 0.05 * apScale, tz * apScale);
        g.add(taxi);
        const yLine = new THREE.Mesh(new THREE.BoxGeometry(28.0 * apScale, 0.11 * apScale, 0.14 * apScale), yellowLineMat);
        yLine.position.set(-2.5 * apScale, 0.06 * apScale, tz * apScale);
        g.add(yLine);
        for (let bx = -16; bx <= 10; bx += 5) {
          lightPositions.push(bx * apScale, 0.18 * apScale, (tz + 0.95) * apScale);
          lightColors.push(0.22, 0.74, 0.97);
        }
      }

      const lightGeo = new THREE.BufferGeometry();
      lightGeo.setAttribute("position", new THREE.Float32BufferAttribute(lightPositions, 3));
      lightGeo.setAttribute("color", new THREE.Float32BufferAttribute(lightColors, 3));
      g.add(new THREE.Points(lightGeo, new THREE.PointsMaterial({ size: 0.42 * apScale, vertexColors: true })));

      // Extended JFK-style Glass Terminal Concourse + 7 Boarding Jetbridges
      const mainTerm = new THREE.Mesh(new THREE.BoxGeometry(3.8 * apScale, 2.4 * apScale, 24.5 * apScale), wallMat);
      mainTerm.position.set(15.2 * apScale, 1.2 * apScale, 0);
      g.add(mainTerm);
      const termGlass = new THREE.Mesh(new THREE.BoxGeometry(0.22 * apScale, 1.5 * apScale, 23.0 * apScale), glassMat);
      termGlass.position.set(13.28 * apScale, 1.25 * apScale, 0);
      g.add(termGlass);
      const termRoof = new THREE.Mesh(new THREE.BoxGeometry(4.3 * apScale, 0.25 * apScale, 25.0 * apScale), roofMat);
      termRoof.position.set(15.2 * apScale, 2.5 * apScale, 0);
      g.add(termRoof);

      // 7 Boarding Jetbridges extending from the terminal gates toward the tarmac
      const gateZs = [-9.6, -6.4, -3.2, 0.0, 3.2, 6.4, 9.6];
      for (const jz of gateZs) {
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.1 * apScale, 0.65 * apScale, 0.55 * apScale), concreteMat);
        bridge.position.set(12.3 * apScale, 1.05 * apScale, jz * apScale);
        g.add(bridge);
      }

      // Twin Maintenance Hangars at north & south ends of the apron
      for (const hz of [-16.2, 16.2]) {
        const hangar = new THREE.Mesh(new THREE.BoxGeometry(3.8 * apScale, 2.0 * apScale, 4.8 * apScale), wallMat);
        hangar.position.set(15.2 * apScale, 1.0 * apScale, hz * apScale);
        g.add(hangar);
        const hRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.92 * apScale, 1.92 * apScale, 4.85 * apScale, 12, 1, false, 0, Math.PI), roofMat);
        hRoof.rotation.z = Math.PI / 2;
        hRoof.rotation.y = Math.PI / 2;
        hRoof.position.set(15.2 * apScale, 2.0 * apScale, hz * apScale);
        g.add(hRoof);
      }

      // Iconic Flared JFK-style Air Traffic Control Tower + Radar Dome + Beacon
      const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95 * apScale, 1.45 * apScale, 5.2 * apScale, 8), concreteMat);
      towerBase.position.set(11.4 * apScale, 2.6 * apScale, -15.8 * apScale);
      g.add(towerBase);
      const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(1.55 * apScale, 1.05 * apScale, 1.05 * apScale, 10), glassMat);
      towerCab.position.set(11.4 * apScale, 5.65 * apScale, -15.8 * apScale);
      g.add(towerCab);
      const towerRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.65 * apScale, 1.65 * apScale, 0.22 * apScale, 10), roofMat);
      towerRoof.position.set(11.4 * apScale, 6.25 * apScale, -15.8 * apScale);
      g.add(towerRoof);
      const radarDome = new THREE.Mesh(new THREE.SphereGeometry(0.55 * apScale, 10, 8), wallMat);
      radarDome.position.set(11.4 * apScale, 6.65 * apScale, -15.8 * apScale);
      g.add(radarDome);

      // Bright glowing RED aviation beacon on top of the control tower (visible right through the fog!)
      const beacon = new THREE.Group();
      beacon.position.set(11.4 * apScale, 7.65 * apScale, -15.8 * apScale);

      const beaconCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.55 * apScale, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xff2a2a, fog: false })
      );
      beacon.add(beaconCore);

      const beaconHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this._redBeaconTex,
          color: 0xff2828,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          fog: false,
        })
      );
      beaconHalo.scale.set(14.0 * apScale, 14.0 * apScale, 1);
      beacon.add(beaconHalo);
      g.add(beacon);

      this.group.add(g);

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const toWorld = (lx, lz) => ({
        wx: x + lx * cosY + lz * sinY,
        wz: z - lx * sinY + lz * cosY,
      });

      // Spawn 10 Passenger Jets per Airport:
      // - 2 planes READY TO GO on departure Lanes 4 & 5 (Lanes 1, 2, 3 remain wide open for landing!)
      // - 7 planes DOCKED at the 7 Terminal Jetbridge Gates
      // - 1 plane parked at the South Maintenance Hangar apron
      const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const vehicleScale = Math.max(0.32, Math.min(1.1, pScale * 2.4));
      const spawns = [
        { lx: -1.0, lz: -12.5, aYaw: yaw },
        { lx: 4.0, lz: -12.5, aYaw: yaw },
        { lx: 9.8, lz: -9.6, aYaw: yaw - Math.PI * 0.5 },
        { lx: 9.8, lz: -6.4, aYaw: yaw - Math.PI * 0.5 },
        { lx: 9.8, lz: -3.2, aYaw: yaw - Math.PI * 0.5 },
        { lx: 9.8, lz: 0.0, aYaw: yaw - Math.PI * 0.5 },
        { lx: 9.8, lz: 3.2, aYaw: yaw - Math.PI * 0.5 },
        { lx: 9.8, lz: 6.4, aYaw: yaw - Math.PI * 0.5 },
        { lx: 9.8, lz: 9.6, aYaw: yaw - Math.PI * 0.5 },
        { lx: 9.8, lz: 16.0, aYaw: yaw - Math.PI * 0.5 },
      ];
      for (let si = 0; si < spawns.length; si++) {
        const spawnKey = `${key}_plane_${si}`;
        if (this.destroyedAircraftKeys.has(spawnKey)) continue; // Crashed planes stay gone!
        const sp = spawns[si];
        const pos = toWorld(sp.lx * apScale, sp.lz * apScale);
        const plane = new DS.Airplane3D(this.scene, this._nextId++, key);
        plane.spawnKey = spawnKey;
        plane.setScale(vehicleScale);
        plane.root.position.set(pos.wx, y + 0.14 * apScale, pos.wz);
        plane.yaw = sp.aYaw;
        plane.root.rotation.y = sp.aYaw;
        this.aircraft.push(plane);
      }

      return {
        key,
        x,
        y: y + 0.14 * apScale,
        z,
        yaw,
        apScale,
        radius: 29.0 * apScale,
        mesh: g,
        beacon,
      };
    }

    _trySpawnParkingLotInBounds(view3d, minX, maxX, minZ, maxZ, tileSpan, key, infGridN = 11, allowCoastalFallback = false) {
      if (!DS.Car3D) return;
      const s = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const lotScale = Math.max(0.55, Math.min(1.45, s * 4.8));
      const minClearance = 15.0 * lotScale;
      const gridN = view3d._isActiveInfinite ? infGridN : 9;
      let best = null;
      let bestScore = Infinity;
      let fallback = null;

      for (let gz = 0; gz < gridN; gz++) {
        for (let gx = 0; gx < gridN; gx++) {
          const wx = view3d._isActiveInfinite
            ? minX + ((gx + 0.5) / gridN) * (maxX - minX)
            : (gx / (gridN - 1) - 0.5) * tileSpan * 0.76;
          const wz = view3d._isActiveInfinite
            ? minZ + ((gz + 0.5) / gridN) * (maxZ - minZ)
            : (gz / (gridN - 1) - 0.5) * tileSpan * 0.76;
          if (!this._isClearOfAllStructures(wx, wz, minClearance)) continue;
          const cY = view3d.sampleWorldHeight(wx, wz);
          if (cY === null || view3d.sampleFluidInfo(wx, wz).inFluid) continue;
          if (!fallback) fallback = { x: wx, y: cY + 2.35, z: wz, spread: 6.5 };
          let valid = true;
          let minH = cY;
          let maxH = cY;
          for (const dx of [-6.0 * lotScale, 0, 6.0 * lotScale]) {
            for (const dz of [-11.0 * lotScale, 0, 11.0 * lotScale]) {
              const hy = view3d.sampleWorldHeight(wx + dx, wz + dz);
              if (hy === null || view3d.sampleFluidInfo(wx + dx, wz + dz).inFluid) { valid = false; break; }
              if (hy < minH) minH = hy;
              if (hy > maxH) maxH = hy;
            }
            if (!valid) break;
          }
          if (!valid) continue;
          const spread = maxH - minH;
          const score = spread * 2.2 + cY * 0.18;
          if (score < bestScore) {
            bestScore = score;
            best = { x: wx, y: maxH + 0.16, z: wz, spread };
          }
        }
      }
      if (!best && allowCoastalFallback) best = fallback;
      if (!best) return;
      let lotMaxH = -Infinity, lotMinH = Infinity;
      for (let gx = -2; gx <= 2; gx++) for (let gz = -3; gz <= 3; gz++) {
        const hy = view3d.sampleWorldHeight(best.x + gx * 3.8 * lotScale, best.z + gz * 4.6 * lotScale);
        if (hy !== null) { if (hy > lotMaxH) lotMaxH = hy; if (hy < lotMinH) lotMinH = hy; }
      }
      if (lotMaxH > -Infinity) { best.y = Math.max(best.y, lotMaxH + 0.45); best.spread = Math.max(best.spread || 0, best.y - lotMinH + 2.0); }

      const THREE = global.THREE;
      const g = new THREE.Group();
      g.position.set(best.x, best.y, best.z);

      const lotW = 14.5 * lotScale;
      const lotL = 26.5 * lotScale;
      const slabDepth = Math.max(5.0 * lotScale, best.spread + 2.8);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(lotW, slabDepth, lotL), new THREE.MeshLambertMaterial({ color: 0x475569 }));
      slab.position.set(0, -slabDepth * 0.5, 0);
      g.add(slab);
      const asphalt = new THREE.Mesh(new THREE.BoxGeometry(lotW * 0.94, 0.12 * lotScale, lotL * 0.95), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
      asphalt.position.set(0, 0.06 * lotScale, 0);
      g.add(asphalt);

      // Painted white stall lines (2 rows x 10 spaces = 20 spaces!) + lamp posts + blue parking sign
      const whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      for (let si = 0; si <= 10; si++) {
        const sz = (-11.0 + si * 2.2) * lotScale;
        for (const rowX of [-4.2, 4.2]) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.4 * lotScale, 0.13 * lotScale, 0.10 * lotScale), whiteLineMat);
          stripe.position.set(rowX * lotScale, 0.07 * lotScale, sz);
          g.add(stripe);
        }
      }
      const poleMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      for (const lz of [-9.5, 0, 9.5]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10 * lotScale, 0.12 * lotScale, 3.2 * lotScale, 6), poleMat);
        pole.position.set(0, 1.6 * lotScale, lz * lotScale);
        g.add(pole);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24 * lotScale, 6, 6), glowMat);
        bulb.position.set(0, 3.25 * lotScale, lz * lotScale);
        g.add(bulb);
      }
      this.group.add(g);

      // Spawn 20 Parked Cars (2 neat rows of 10 cars!)
      const carScale = Math.max(0.28, Math.min(0.85, s * 1.9));
      let ci = 0;
      for (let row = 0; row < 2; row++) {
        const lx = (row === 0 ? -4.2 : 4.2) * lotScale;
        const cYaw = row === 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        for (let stall = 0; stall < 10; stall++) {
          const spawnKey = `${key}_car_${ci}`;
          const colorIdx = (ci * 3 + Math.abs(Math.round(best.x + best.z))) % 10;
          ci++;
          if (this.destroyedAircraftKeys.has(spawnKey)) continue;
          const lz = (-9.9 + stall * 2.2) * lotScale;
          const car = new DS.Car3D(this.scene, this._nextId++, key, colorIdx);
          car.spawnKey = spawnKey;
          car.setScale(carScale);
          car.root.position.set(best.x + lx, best.y + 0.12 * lotScale, best.z + lz);
          car.yaw = cYaw;
          car.root.rotation.y = cYaw;
          this.aircraft.push(car);
        }
      }

      this.parkingLots.set(key, {
        key,
        x: best.x,
        y: best.y + 0.12 * lotScale,
        z: best.z,
        radius: 15.0 * lotScale,
        mesh: g,
        visible: true,
      });
    }

    _trySpawnHelipadInBounds(view3d, minX, maxX, minZ, maxZ, tileSpan, key, infGridN = 13) {
      const s = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const apScale = Math.max(0.45, Math.min(1.4, s * 4.4));
      const padR = 3.2 * apScale;
      // Strict global clearance against ALL airports & helipads across neighboring cells (zero collisions!)
      const minClearance = 10.0 * apScale;

      let best = null;
      let bestScore = Infinity;
      const gridN = view3d._isActiveInfinite ? infGridN : 11;

      for (let gz = 0; gz < gridN; gz++) {
        for (let gx = 0; gx < gridN; gx++) {
          const wx = view3d._isActiveInfinite
            ? minX + ((gx + 0.5) / gridN) * (maxX - minX)
            : (gx / (gridN - 1) - 0.5) * tileSpan * 0.78;
          const wz = view3d._isActiveInfinite
            ? minZ + ((gz + 0.5) / gridN) * (maxZ - minZ)
            : (gz / (gridN - 1) - 0.5) * tileSpan * 0.78;

          if (!this._isClearOfAllStructures(wx, wz, minClearance)) {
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

      if (!best && allowCoastalFallback && candidates.length > 0) {
        // Coastal / island hub fallback (e.g. HNL, SIN, KIX, JFK): place concrete pier foundation on best dry center!
        const c = candidates[0];
        const cy = view3d.sampleWorldHeight(c.wx, c.wz);
        if (cy !== null) {
          best = { x: c.wx, y: cy + 2.35, z: c.wz, yaw: 0, spread: 7.0 };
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

      const heliSpawnKey = `${key}_heli`;
      if (!this.destroyedAircraftKeys.has(heliSpawnKey)) {
        const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
        const vehicleScale = Math.max(0.32, Math.min(1.1, pScale * 2.4));
        const heli = new DS.Helicopter3D(this.scene, this._nextId++, key);
        heli.spawnKey = heliSpawnKey;
        heli.setScale(vehicleScale * 0.92);
        heli.root.position.set(best.x, best.y + 0.14 * apScale, best.z);
        heli.yaw = ((Math.abs(Math.sin(best.x * 0.21 + best.z * 0.37)) * 4) | 0) * (Math.PI * 0.5);
        heli.root.rotation.y = heli.yaw;
        this.aircraft.push(heli);
      }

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
        const hullPad = ac.type === "carrier_player" ? 9.5 * (ac.scale || 1) : ac.type === "destroyer_player" ? 5.5 * (ac.scale || 1) : ac.type === "cargo_ship" ? 4.5 * (ac.scale || 1) : 0;
        const d = Math.max(0, Math.hypot(ac.root.position.x - x, ac.root.position.z - z) - hullPad);
        if (d < bestDist && Math.abs(ac.root.position.y - y) < maxDist * 1.6 + hullPad * 0.4) {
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

    findParkingLotAt(x, z) {
      for (const lot of this.parkingLots.values()) {
        if (Math.hypot(lot.x - x, lot.z - z) < lot.radius) {
          return lot;
        }
      }
      return null;
    }

    destroyHubPermanently(type, key) {
      const map = type === "airport" ? this.airports : type === "helipad" ? this.helipads : this.parkingLots;
      const pad = map.get(key);
      if (!pad) return false;
      this.destroyedHubKeys.add(key);
      if (pad.mesh) this.group.remove(pad.mesh);
      map.delete(key);
      for (let i = this.aircraft.length - 1; i >= 0; i--) {
        const ac = this.aircraft[i];
        if (ac.airportKey === key && !ac.movedByPlayer) this.spawnCrashDebris(ac, false);
      }
      return true;
    }

    findPadSurfaceAt(x, z) {
      return this.findAirportAt(x, z) || this.findHelipadAt(x, z) || this.findParkingLotAt(x, z);
    }

    /**
     * Breaks a crashed Airplane or Helicopter apart into tumbling 3D wreckage & fireballs!
     */
    spawnCrashDebris(ac, isBigBlast = false) {
      if (!ac) return;
      const THREE = global.THREE;
      const pos = ac.root.position;
      const sc = ac.scale || 0.6;
      const colors =
        ac.type === "airplane"
          ? [0xf1f5f9, 0xdc2626, 0x1e293b, 0x38bdf8, 0xf97316, 0xfacc15]
          : [0x0284c7, 0xfacc15, 0x1e293b, 0x7dd3fc, 0xf97316, 0xef4444];

      const totalPieces = isBigBlast ? 28 : 16;
      const fireStart = isBigBlast ? 14 : 10;
      const blastMult = isBigBlast ? 1.85 : 1.0;

      for (let i = 0; i < totalPieces; i++) {
        const isFire = i >= fireStart;
        const geo = isFire
          ? new THREE.SphereGeometry((0.42 + Math.random() * 0.65) * sc * blastMult, 8, 8)
          : new THREE.BoxGeometry(
              (0.4 + Math.random() * 1.4) * sc,
              (0.12 + Math.random() * 0.35) * sc,
              (0.35 + Math.random() * 1.1) * sc
            );
        const mat = isFire
          ? new THREE.MeshBasicMaterial({ color: colors[4 + (i % 2)], transparent: true, opacity: 0.95 })
          : new THREE.MeshLambertMaterial({ color: colors[i % 4] });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(
          pos.x + (Math.random() - 0.5) * 1.4 * sc,
          pos.y + (0.4 + Math.random() * 0.9) * sc,
          pos.z + (Math.random() - 0.5) * 1.4 * sc
        );
        this.group.add(mesh);

        const ang = Math.random() * Math.PI * 2;
        const horiz = (4.5 + Math.random() * 13.0) * sc * blastMult;
        this.debris.push({
          mesh,
          vx: Math.cos(ang) * horiz,
          vy: (isFire ? 6.0 + Math.random() * 10.0 : 7.0 + Math.random() * 12.0) * sc * blastMult,
          vz: Math.sin(ang) * horiz,
          rx: (Math.random() - 0.5) * 10.0,
          ry: (Math.random() - 0.5) * 10.0,
          rz: (Math.random() - 0.5) * 10.0,
          isFire,
          life: isFire ? (isBigBlast ? 1.6 : 1.1) + Math.random() * 0.8 : 3.8 + Math.random() * 1.6,
          maxLife: isFire ? (isBigBlast ? 2.4 : 1.8) : 5.4,
        });
      }

      // Permanently mark this aircraft slot as destroyed so it never magically respawns!
      if (ac.spawnKey) {
        this.destroyedAircraftKeys.add(ac.spawnKey);
      }
      // Remove destroyed aircraft cleanly
      ac.dispose();
      const idx = this.aircraft.indexOf(ac);
      if (idx >= 0) this.aircraft.splice(idx, 1);
    }

    update(dt, activeAircraft, focus, view3d) {
      this._time += dt;
      const tileSpan = view3d && view3d._tileSpan ? view3d._tileSpan : 64;
      const maxVisDist =
        view3d && view3d._isActiveInfinite ? tileSpan * 1.28 : Infinity;
      const pruneDist =
        view3d && view3d._isActiveInfinite ? tileSpan * 3.2 : Infinity;

      for (const [key, ap] of this.airports.entries()) {
        const dist = focus ? Math.hypot(ap.x - focus.x, ap.z - focus.z) : 0;
        if (focus && dist > pruneDist) {
          if (ap.mesh) this.group.remove(ap.mesh);
          this.airports.delete(key);
          this._scannedCells.delete(key);
          for (let i = this.aircraft.length - 1; i >= 0; i--) {
            const ac = this.aircraft[i];
            if (ac !== activeAircraft && !ac.movedByPlayer && ac.airportKey === key && ac.type === "airplane") {
              ac.dispose();
              this.aircraft.splice(i, 1);
            }
          }
          continue;
        }
        let visible = dist <= maxVisDist * 1.45;
        if (visible && view3d && view3d._isActiveInfinite && view3d.sampleWorldHeight(ap.x, ap.z) === null) {
          visible = false;
        }
        ap.visible = visible;
        if (ap.mesh) ap.mesh.visible = visible;
        if (visible && ap.beacon) {
          const pulse = 0.85 + 0.35 * Math.sin(this._time * 5.2);
          ap.beacon.scale.setScalar(pulse);
        }
      }

      for (const [key, hp] of this.helipads.entries()) {
        const dist = focus ? Math.hypot(hp.x - focus.x, hp.z - focus.z) : 0;
        if (focus && dist > pruneDist) {
          if (hp.mesh) this.group.remove(hp.mesh);
          this.helipads.delete(key);
          this._scannedCells.delete(key);
          for (let i = this.aircraft.length - 1; i >= 0; i--) {
            const ac = this.aircraft[i];
            if (ac !== activeAircraft && !ac.movedByPlayer && ac.airportKey === key && ac.type === "helicopter") {
              ac.dispose();
              this.aircraft.splice(i, 1);
            }
          }
          continue;
        }
        let visible = dist <= maxVisDist;
        if (visible && view3d && view3d._isActiveInfinite && view3d.sampleWorldHeight(hp.x, hp.z) === null) {
          visible = false;
        }
        hp.visible = visible;
        if (hp.mesh) hp.mesh.visible = visible;
      }

      for (const [key, lot] of this.parkingLots.entries()) {
        const dist = focus ? Math.hypot(lot.x - focus.x, lot.z - focus.z) : 0;
        if (focus && dist > pruneDist) {
          if (lot.mesh) this.group.remove(lot.mesh);
          this.parkingLots.delete(key);
          this._scannedCells.delete(key);
          for (let i = this.aircraft.length - 1; i >= 0; i--) {
            const ac = this.aircraft[i];
            if (ac !== activeAircraft && !ac.movedByPlayer && ac.airportKey === key && ac.type === "car") {
              ac.dispose();
              this.aircraft.splice(i, 1);
            }
          }
          continue;
        }
        let visible = dist <= maxVisDist;
        if (visible && view3d && view3d._isActiveInfinite && view3d.sampleWorldHeight(lot.x, lot.z) === null) {
          visible = false;
        }
        lot.visible = visible;
        if (lot.mesh) lot.mesh.visible = visible;
      }

      for (const ac of this.aircraft) {
        if (ac === activeAircraft) {
          ac.root.visible = true;
        } else if (!ac.movedByPlayer && ac.airportKey) {
          const homePad =
            ac.type === "helicopter"
              ? this.helipads.get(ac.airportKey)
              : ac.type === "car"
                ? this.parkingLots.get(ac.airportKey)
                : this.airports.get(ac.airportKey);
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

  DS.AirportManager3D = AirportManager3D;
})(window);
