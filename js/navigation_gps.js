/**
 * navigation_gps.js
 * Smart Multi-Modal GPS Directions & 3D Terrain-Hugging Blue Route Road + Sky Beacon.
 * Plans the fastest route (Walk -> Helipad -> Airport -> Jet -> Destination) and renders:
 * - A glowing blue 3D road ribbon hugging terrain hills/valleys (or elevated sky corridor while flying)
 * - A tall glowing cyan-blue sky beacon at the destination + waypoint ring at active stop
 * - Live turn-by-turn leg progression
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  class NavigationGPS3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.active = false;
      this.legs = []; // [{ mode: 'walk'|'heli'|'jet', instruction, from, to, requireSelfDestruct?, targetHubKey?, targetHubType? }]
      this.currentLegIdx = 0;
      this.dest = null; // { x, z, lon, lat, label }
      this._lastVehicleState = "none";
      this._time = 0;
      this._lastRebuildTime = 0;
      this._lastRibbonKey = "";

      // 1) Terrain-hugging glowing blue GPS road ribbon (dynamically updated mesh)
      this.roadGeo = new THREE.BufferGeometry();
      this.roadMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.roadMesh = new THREE.Mesh(this.roadGeo, this.roadMat);
      this.roadMesh.frustumCulled = false;
      this.roadMesh.visible = false;
      this.group.add(this.roadMesh);

      // Bright inner white-cyan center stripe along the blue road
      this.stripeGeo = new THREE.BufferGeometry();
      this.stripeMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.stripeMesh = new THREE.Mesh(this.stripeGeo, this.stripeMat);
      this.stripeMesh.frustumCulled = false;
      this.stripeMesh.visible = false;
      this.group.add(this.stripeMesh);

      // 2) Tall Sky-High Destination Beacon (visible from far away through fog!)
      this.destBeacon = new THREE.Group();
      this.destBeacon.visible = false;
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      });
      const outerBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 280, 14, 1, true), beamMat);
      outerBeam.position.y = 140;
      this.destBeacon.add(outerBeam);

      const coreBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.7, 280, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        })
      );
      coreBeam.position.y = 140;
      this.destBeacon.add(coreBeam);

      const ringGeo = new THREE.RingGeometry(2.2, 3.6, 28);
      ringGeo.rotateX(-Math.PI / 2);
      this.destRing = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, fog: false })
      );
      this.destRing.position.y = 0.6;
      this.destBeacon.add(this.destRing);
      this.group.add(this.destBeacon);

      // 3) Intermediate Waypoint Beacon (smaller golden-cyan beam for Airport/Helipad stops)
      this.wpBeacon = new THREE.Group();
      this.wpBeacon.visible = false;
      const wpBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 1.0, 140, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          side: THREE.DoubleSide,
        })
      );
      wpBeam.position.y = 70;
      this.wpBeacon.add(wpBeam);
      this.group.add(this.wpBeacon);
    }

    clearRoute() {
      this.active = false;
      this.legs = [];
      this.currentLegIdx = 0;
      this.dest = null;
      this._lastVehicleState = "none";
      this.roadMesh.visible = false;
      this.stripeMesh.visible = false;
      this.destBeacon.visible = false;
      this.wpBeacon.visible = false;
    }

    _airportHasPlanes(apKey, apX, apZ, view3d) {
      if (!view3d || !view3d.airports) return true;
      const mgr = view3d.airports;
      if (mgr.destroyedHubKeys && (mgr.destroyedHubKeys.has(apKey) || mgr.destroyedHubKeys.has(apKey.replace(/_-?\d+$/, "_0")))) return false;
      if (mgr.airports.has(apKey)) {
        const ap = mgr.airports.get(apKey);
        return mgr.aircraft.some(
          (ac) =>
            ac.type === "airplane" &&
            (ac.airportKey === apKey || Math.hypot(ac.root.position.x - ap.x, ac.root.position.z - ap.z) < ap.radius * 1.15)
        );
      }
      // Unloaded global hub: check if all 10 plane slots were permanently destroyed on a previous visit
      const d = mgr.destroyedAircraftKeys;
      if (d) {
        let allDestroyed = true;
        for (let si = 0; si < 10; si++) {
          if (!d.has(`${apKey}_plane_${si}`)) {
            allDestroyed = false;
            break;
          }
        }
        if (allDestroyed) return false;
      }
      return true;
    }

    _helipadHasHeli(hpKey, hpX, hpZ, view3d) {
      if (!view3d || !view3d.airports) return true;
      const mgr = view3d.airports;
      if (mgr.destroyedHubKeys && (mgr.destroyedHubKeys.has(hpKey) || mgr.destroyedHubKeys.has(hpKey.replace(/_-?\d+$/, "_0")))) return false;
      if (mgr.helipads.has(hpKey)) {
        const hp = mgr.helipads.get(hpKey);
        return mgr.aircraft.some(
          (ac) =>
            ac.type === "helicopter" &&
            (ac.airportKey === hpKey || Math.hypot(ac.root.position.x - hp.x, ac.root.position.z - hp.z) < hp.radius * 1.4)
        );
      }
      const d = mgr.destroyedAircraftKeys;
      if (d && d.has(`${hpKey}_heli`)) return false;
      return true;
    }

    _airportHasCars(lotKey, lotX, lotZ, view3d) {
      if (!view3d || !view3d.airports) return true;
      const mgr = view3d.airports;
      if (mgr.destroyedHubKeys && (mgr.destroyedHubKeys.has(lotKey) || mgr.destroyedHubKeys.has(lotKey.replace(/_-?\d+$/, "_0")))) return false;
      if (mgr.parkingLots && mgr.parkingLots.has(lotKey)) {
        const lot = mgr.parkingLots.get(lotKey);
        return mgr.aircraft.some(
          (ac) =>
            ac.type === "car" &&
            (ac.airportKey === lotKey || Math.hypot(ac.root.position.x - lot.x, ac.root.position.z - lot.z) < lot.radius * 1.3)
        );
      }
      const d = mgr.destroyedAircraftKeys;
      if (d) {
        for (let ci = 0; ci < 20; ci++) {
          if (!d.has(`${lotKey}_car_${ci}`)) return true;
        }
        return false;
      }
      return true;
    }

    _isOverlandRoute(x0, z0, x1, z1, rw, tileSpan) {
      if (!rw || !rw.earthHeight) return true;
      const span = tileSpan || 64;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const dist = Math.hypot(dx, dz);
      if (dist < 1e-3) return true;
      const perpX = (-dz / dist) * span * 0.85;
      const perpZ = (dx / dist) * span * 0.85;

      // Sample 10 points along the route (with coastal-bypass probes left/right so bays don't block cars!).
      // Only treat as impassable ocean if >=3 consecutive samples are open water across all 3 probes.
      const steps = 10;
      let consecWater = 0;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const cx = x0 + dx * t;
        const cz = z0 + dz * t;
        let hasLand = false;
        for (const side of [0, -1, 1]) {
          rw._uvToEarthInPlace((cx + perpX * side) / span + 0.5, (cz + perpZ * side) / span + 0.5);
          if (rw._sampleGrid(rw.earthHeight, rw._tmpU, rw._tmpV) >= 0.27) {
            hasLand = true;
            break;
          }
        }
        if (hasLand) {
          consecWater = 0;
        } else {
          consecWater++;
          if (consecWater >= 3) return false;
        }
      }
      return true;
    }

    _findNearestPadToPoint(x, z, type, rw, tileSpan, worldW, view3d) {
      let best = null;
      let bestDist = Infinity;
      if (view3d && view3d.airports) {
        const map = type === "airport" ? view3d.airports.airports : view3d.airports.helipads;
        for (const pad of map.values()) {
          const d = Math.hypot(pad.x - x, pad.z - z);
          if (d < bestDist) {
            bestDist = d;
            best = { x: pad.x, z: pad.z, name: type === "airport" ? "International Airport" : "Helipad" };
          }
        }
      }
      const list = type === "airport" ? DS.GLOBAL_INTL_AIRPORTS : DS.GLOBAL_HELIPADS;
      if (rw && list) {
        for (const [lon, lat, name] of list) {
          const p = rw.lonLatToWorldXZ(lon, lat, tileSpan);
          let dx = p.wx - x;
          if (dx > worldW * 0.5) dx -= worldW;
          if (dx < -worldW * 0.5) dx += worldW;
          const px = x + dx;
          const d = Math.hypot(px - x, p.wz - z);
          if (d < bestDist) {
            bestDist = d;
            best = { x: px, z: p.wz, name };
          }
        }
      }
      return best ? { ...best, dist: bestDist } : { dist: Infinity, name: null };
    }

    replan(curX, curZ, view3d) {
      if (!this.active || !this.dest) return null;
      return this.setDestination(curX, curZ, this.dest.lon, this.dest.lat, this.dest.label, view3d);
    }

    /**
     * Plans the smartest, fastest multi-modal route from startXZ to destLonLat:
     * - Skips any Airport with 0 planes left or Helipad with 0 helicopters left!
     * - Tells you to Land if the destination has an Airport/Helipad, or "(Self-Destruct [D] to parachute)" if it doesn't!
     * - Automatically replans whenever you crash, self-destruct, board, or disembark.
     */
    setDestination(startX, startZ, destLon, destLat, destLabel, view3d) {
      const rw = DS.REAL_WORLD_BIOME;
      const tileSpan = (view3d && view3d._tileSpan) || 64;
      const destPos = rw ? rw.lonLatToWorldXZ(destLon, destLat, tileSpan) : { wx: startX + 80, wz: startZ };

      // Shortest horizontal wrapped delta on the repeating Earth!
      const worldW = (rw ? rw.worldChunksX : 128) * tileSpan;
      let dx = destPos.wx - startX;
      if (dx > worldW * 0.5) dx -= worldW;
      if (dx < -worldW * 0.5) dx += worldW;
      const destX = startX + dx;
      const destZ = destPos.wz;
      const totalDist = Math.hypot(destX - startX, destZ - startZ);

      // Find nearest AVAILABLE International Airport (with >=1 plane), Parking Lot (with >=1 car) & Helipad (with >=1 heli)
      let nearAp = null;
      let nearApDist = Infinity;
      let nearCarLot = null;
      let nearCarDist = Infinity;
      let nearHp = null;
      let nearHpDist = Infinity;
      const checkedKeys = new Set();

      if (view3d && view3d.airports) {
        for (const ap of view3d.airports.airports.values()) {
          checkedKeys.add(ap.key);
          const d = Math.hypot(ap.x - startX, ap.z - startZ);
          if (this._airportHasPlanes(ap.key, ap.x, ap.z, view3d) && d < nearApDist) {
            nearApDist = d;
            nearAp = { x: ap.x, z: ap.z, key: ap.key, name: "International Airport" };
          }
        }
        if (view3d.airports.parkingLots) {
          for (const lot of view3d.airports.parkingLots.values()) {
            checkedKeys.add(lot.key);
            const d = Math.hypot(lot.x - startX, lot.z - startZ);
            if (this._airportHasCars(lot.key, lot.x, lot.z, view3d) && d < nearCarDist) {
              nearCarDist = d;
              nearCarLot = { x: lot.x, z: lot.z, key: lot.key, name: "Parking Lot" };
            }
          }
        }
        for (const hp of view3d.airports.helipads.values()) {
          checkedKeys.add(hp.key);
          if (!this._helipadHasHeli(hp.key, hp.x, hp.z, view3d)) continue;
          const d = Math.hypot(hp.x - startX, hp.z - startZ);
          if (d < nearHpDist) { nearHpDist = d; nearHp = { x: hp.x, z: hp.z, key: hp.key, name: "Helipad" }; }
        }
      }
      if (rw && DS.GLOBAL_INTL_AIRPORTS) {
        for (const [lon, lat, name] of DS.GLOBAL_INTL_AIRPORTS) {
          const p = rw.lonLatToWorldXZ(lon, lat, tileSpan);
          const wrapIdx = Math.round((startX - p.wx) / worldW);
          const ax = p.wx + wrapIdx * worldW;
          const key = `rw_ap_${lon}_${lat}_${wrapIdx}`;
          if (checkedKeys.has(key)) continue;
          const d = Math.hypot(ax - startX, p.wz - startZ);
          if (this._airportHasPlanes(key, ax, p.wz, view3d) && d < nearApDist - 12) {
            nearApDist = d;
            nearAp = { x: ax, z: p.wz, key, name };
          }
        }
      }
      if (DS.ensureGlobalParkingLots) DS.ensureGlobalParkingLots();
      if (rw && DS.GLOBAL_PARKING_LOTS) {
        for (const [lon, lat, name] of DS.GLOBAL_PARKING_LOTS) {
          const p = rw.lonLatToWorldXZ(lon, lat, tileSpan);
          const wrapIdx = Math.round((startX - p.wx) / worldW);
          const lx = p.wx + wrapIdx * worldW;
          const key = `rw_lot_${lon}_${lat}_${wrapIdx}`;
          if (checkedKeys.has(key)) continue;
          const d = Math.hypot(lx - startX, p.wz - startZ);
          if (this._airportHasCars(key, lx, p.wz, view3d) && d < nearCarDist - 12) {
            nearCarDist = d;
            nearCarLot = { x: lx, z: p.wz, key, name };
          }
        }
      }
      if (rw && DS.GLOBAL_HELIPADS) {
        for (const [lon, lat, name] of DS.GLOBAL_HELIPADS) {
          const p = rw.lonLatToWorldXZ(lon, lat, tileSpan);
          const wrapIdx = Math.round((startX - p.wx) / worldW);
          const hx = p.wx + wrapIdx * worldW;
          const key = `rw_hp_${lon}_${lat}_${wrapIdx}`;
          if (checkedKeys.has(key)) continue;
          if (!this._helipadHasHeli(key, hx, p.wz, view3d)) continue;
          const d = Math.hypot(hx - startX, p.wz - startZ);
          if (d < nearHpDist - 12) { nearHpDist = d; nearHp = { x: hx, z: p.wz, key, name }; }
        }
      }

      // Check whether the destination has an Airport or Helipad to land at, or requires Self-Destruct & Parachute!
      const destAp = this._findNearestPadToPoint(destX, destZ, "airport", rw, tileSpan, worldW, view3d);
      const destHp = this._findNearestPadToPoint(destX, destZ, "helipad", rw, tileSpan, worldW, view3d);
      const destHasAirport = destAp.dist <= 38;
      const destHasHelipad = destHp.dist <= 34;

      const inRad = Boolean(view3d && view3d.nukes && view3d.nukes._inRadiation);
      const destInWasteland = Boolean(view3d && view3d.nukes && view3d.nukes.isLonLatWasteland(destLon, destLat));
      const makeJetLegs = (fromX, fromZ, prefix = "Fly ✈️ Jet") => {
        const res = [{
          mode: "jet",
          requireSelfDestruct: !destHasAirport,
          instruction: destHasAirport
            ? `${prefix} & Land at ${destAp.name || destLabel}`
            : destInWasteland
              ? `${prefix} toward ${destLabel} (Bail/Land before fallout ash stalls engines, then push in!)`
              : `${prefix} to ${destLabel} (Self-Destruct [D] to parachute)`,
          from: { x: fromX, z: fromZ },
          to: { x: destHasAirport ? destAp.x : destX, z: destHasAirport ? destAp.z : destZ },
        }];
        if (destHasAirport && destAp.dist > 8 && !String(destLabel).includes(destAp.name || "__")) {
          res.push({ mode: "walk", instruction: `Walk to ${destLabel}`, from: { x: destAp.x, z: destAp.z }, to: { x: destX, z: destZ } });
        }
        return res;
      };

      const makeHeliLegs = (fromX, fromZ, prefix = "Fly 🚁 Helicopter") => {
        const res = [{
          mode: "heli",
          requireSelfDestruct: !destHasHelipad,
          instruction: destHasHelipad
            ? `${prefix} & Land at ${destHp.name || destLabel}`
            : `${prefix} to ${destLabel} (Self-Destruct [D] to parachute)`,
          from: { x: fromX, z: fromZ },
          to: { x: destHasHelipad ? destHp.x : destX, z: destHasHelipad ? destHp.z : destZ },
        }];
        if (destHasHelipad && destHp.dist > 8 && !String(destLabel).includes(destHp.name || "__")) {
          res.push({ mode: "walk", instruction: `Walk to ${destLabel}`, from: { x: destHp.x, z: destHp.z }, to: { x: destX, z: destZ } });
        }
        return res;
      };

      const ac = view3d && view3d._activeAircraft;
      const alreadyInJet = ac && (ac.type === "airplane" || ac.type === "fighter");
      const alreadyInHeli = ac && (ac.type === "helicopter" || ac.type === "attack_heli");
      const alreadyInCar = ac && (ac.type === "car" || ac.type === "tank");
      const alreadyInBoat = ac && Boolean(ac.isWaterVehicle);
      this._lastVehicleState = alreadyInJet ? "jet" : alreadyInHeli ? "heli" : alreadyInCar ? "car" : alreadyInBoat ? "boat" : "none";

      // Calibrated to actual vehicle max speeds: Walk (1x), Car (136 MPH -> 5.5x), Helicopter (151 MPH -> 6.5x), Jet (768 MPH -> 24x)
      const WALK_SPD = 1.0;
      const CAR_SPD = 5.5;
      const HELI_SPD = 6.5;
      const JET_SPD = 24.0;
      const BOARD_COST = 14.0;
      const CAR_BOARD_COST = 6.0;

      let bestTime = Infinity;
      let legs = [];

      const consider = (time, candidateLegs) => {
        if (time < bestTime) {
          bestTime = time;
          legs = candidateLegs;
        }
      };

      const apLabel = nearAp ? nearAp.name : "Airport";
      const carLotLabel = nearCarLot ? nearCarLot.name : "Parking Lot";
      const hpLabel = nearHp ? nearHp.name : "Helipad";

      if (alreadyInJet) {
        const jLabel = ac.label ? `Fly ✈️ ${ac.label}` : "Fly ✈️ Jet";
        consider(totalDist / JET_SPD, makeJetLegs(startX, startZ, jLabel));
      } else if (alreadyInBoat) {
        const bLabel = ac.label ? `Sail 🚢 ${ac.label}` : "Sail 🚤 Boat";
        consider(totalDist / CAR_SPD, [{ mode: "boat", instruction: `${bLabel} toward ${destLabel}`, from: { x: startX, z: startZ }, to: { x: destX, z: destZ } }]);
      } else if (alreadyInCar) {
        const cLabel = ac.type === "tank" ? `Drive 🛡️ ${ac.label || "Tank"}` : "Drive 🚗 Car";
        if (this._isOverlandRoute(startX, startZ, destX, destZ, rw, tileSpan)) {
          consider(totalDist / CAR_SPD, [
            {
              mode: "car",
              instruction: `${cLabel} to ${destLabel}`,
              from: { x: startX, z: startZ },
              to: { x: destX, z: destZ },
            },
          ]);
        }
        if (nearAp) {
          const apToDest = Math.hypot(destX - nearAp.x, destZ - nearAp.z);
          consider(nearApDist / CAR_SPD + BOARD_COST + apToDest / JET_SPD, [
            {
              mode: "car",
              targetHubKey: nearAp.key,
              targetHubType: "airport",
              instruction: `${cLabel} to ${apLabel}`,
              from: { x: startX, z: startZ },
              to: { x: nearAp.x, z: nearAp.z },
            },
            ...makeJetLegs(nearAp.x, nearAp.z, "Board ✈️ Jet & Fly"),
          ]);
        }
        if (nearHp) {
          const hpToDest = Math.hypot(destX - nearHp.x, destZ - nearHp.z);
          consider(nearHpDist / CAR_SPD + BOARD_COST + hpToDest / HELI_SPD, [
            {
              mode: "car",
              targetHubKey: nearHp.key,
              targetHubType: "helipad",
              instruction: `${cLabel} to ${hpLabel}`,
              from: { x: startX, z: startZ },
              to: { x: nearHp.x, z: nearHp.z },
            },
            ...makeHeliLegs(nearHp.x, nearHp.z, "Board 🚁 & Fly"),
          ]);
        }
      } else if (alreadyInHeli) {
        const hLabel = ac.label ? `Fly 🚁 ${ac.label}` : "Fly 🚁 Helicopter";
        // Option A: Fly Helicopter directly to destination
        consider(totalDist / HELI_SPD, makeHeliLegs(startX, startZ, hLabel));
        // Option B: Fly Helicopter to nearest Airport with planes -> Switch to Jet (only if actually faster!)
        if (nearAp) {
          const apToDest = Math.hypot(destX - nearAp.x, destZ - nearAp.z);
          const tHeliJet = nearApDist / HELI_SPD + BOARD_COST + apToDest / JET_SPD;
          consider(tHeliJet, [
            {
              mode: "heli",
              requireSelfDestruct: true,
              targetHubKey: nearAp.key,
              targetHubType: "airport",
              instruction: `Fly 🚁 to ${apLabel} (Self-Destruct [D] to parachute & board ✈️)`,
              from: { x: startX, z: startZ },
              to: { x: nearAp.x, z: nearAp.z },
            },
            ...makeJetLegs(nearAp.x, nearAp.z, "Board ✈️ Jet & Fly"),
          ]);
        }
      } else {
        // Option 1: Walk directly to destination (always wins if walking is faster than walking to an airport/helipad!)
        consider(totalDist / WALK_SPD, [
          {
            mode: "walk",
            instruction: `Walk to ${destLabel}`,
            from: { x: startX, z: startZ },
            to: { x: destX, z: destZ },
          },
        ]);

        // Option 2: Walk to Parking Lot -> Drive Car (never tell player to walk BACK out of a wasteland!)
        if (nearCarLot && !(inRad && destInWasteland)) {
          const lotToDest = Math.hypot(destX - nearCarLot.x, destZ - nearCarLot.z);
          if (this._isOverlandRoute(nearCarLot.x, nearCarLot.z, destX, destZ, rw, tileSpan)) {
            const tWalkCar = nearCarDist / WALK_SPD + CAR_BOARD_COST + lotToDest / CAR_SPD;
            consider(tWalkCar, [
              {
                mode: "walk",
                targetHubKey: nearCarLot.key,
                targetHubType: "parking",
                instruction: `Walk to ${carLotLabel} (🚗)`,
                from: { x: startX, z: startZ },
                to: { x: nearCarLot.x, z: nearCarLot.z },
              },
              {
                mode: "car",
                instruction: `Drive 🚗 Car to ${destLabel}`,
                from: { x: nearCarLot.x, z: nearCarLot.z },
                to: { x: destX, z: destZ },
              },
            ]);
          }
          // If local airport has 0 planes left, drive a Car from its Parking Lot to the next Airport with planes!
          if (nearAp && nearAp.key !== nearCarLot.key && this._isOverlandRoute(nearCarLot.x, nearCarLot.z, nearAp.x, nearAp.z, rw, tileSpan)) {
            const lotToAp = Math.hypot(nearAp.x - nearCarLot.x, nearAp.z - nearCarLot.z);
            const apToDest = Math.hypot(destX - nearAp.x, destZ - nearAp.z);
            const tCarJet = nearCarDist / WALK_SPD + CAR_BOARD_COST + lotToAp / CAR_SPD + BOARD_COST + apToDest / JET_SPD;
            consider(tCarJet, [
              {
                mode: "walk",
                targetHubKey: nearCarLot.key,
                targetHubType: "parking",
                instruction: `Walk to ${carLotLabel} (🚗)`,
                from: { x: startX, z: startZ },
                to: { x: nearCarLot.x, z: nearCarLot.z },
              },
              {
                mode: "car",
                targetHubKey: nearAp.key,
                targetHubType: "airport",
                instruction: `Drive 🚗 Car to ${apLabel}`,
                from: { x: nearCarLot.x, z: nearCarLot.z },
                to: { x: nearAp.x, z: nearAp.z },
              },
              ...makeJetLegs(nearAp.x, nearAp.z, "Board ✈️ Jet & Fly"),
            ]);
          }
        }

        // Option 3: Walk to nearest Airport (never tell player to walk BACK out of a wasteland to a plane!)
        if (nearAp && !(inRad && destInWasteland)) {
          const apToDest = Math.hypot(destX - nearAp.x, destZ - nearAp.z);
          const tWalkJet = nearApDist / WALK_SPD + BOARD_COST + apToDest / JET_SPD;
          consider(tWalkJet, [
            {
              mode: "walk",
              targetHubKey: nearAp.key,
              targetHubType: "airport",
              instruction: `Walk to ${apLabel}`,
              from: { x: startX, z: startZ },
              to: { x: nearAp.x, z: nearAp.z },
            },
            ...makeJetLegs(nearAp.x, nearAp.z, "Board ✈️ Jet & Fly"),
          ]);
        }

        // Option 3: Walk to nearest Helipad (never tell player to walk BACK out of a wasteland!)
        if (nearHp && !(inRad && destInWasteland)) {
          const hpToDest = Math.hypot(destX - nearHp.x, destZ - nearHp.z);
          const tWalkHeli = nearHpDist / WALK_SPD + BOARD_COST + hpToDest / HELI_SPD;
          consider(tWalkHeli, [
            {
              mode: "walk",
              targetHubKey: nearHp.key,
              targetHubType: "helipad",
              instruction: `Walk to ${hpLabel}`,
              from: { x: startX, z: startZ },
              to: { x: nearHp.x, z: nearHp.z },
            },
            ...makeHeliLegs(nearHp.x, nearHp.z, "Board 🚁 & Fly"),
          ]);

          // Option 4: Walk to Helipad -> Fly Helicopter to nearest Airport (with planes) -> Fly Jet
          if (nearAp) {
            const hpToAp = Math.hypot(nearAp.x - nearHp.x, nearAp.z - nearHp.z);
            const apToDest = Math.hypot(destX - nearAp.x, destZ - nearAp.z);
            const tMulti = nearHpDist / WALK_SPD + BOARD_COST + hpToAp / HELI_SPD + BOARD_COST + apToDest / JET_SPD;
            consider(tMulti, [
              {
                mode: "walk",
                targetHubKey: nearHp.key,
                targetHubType: "helipad",
                instruction: `Walk to ${hpLabel}`,
                from: { x: startX, z: startZ },
                to: { x: nearHp.x, z: nearHp.z },
              },
              {
                mode: "heli",
                requireSelfDestruct: true,
                targetHubKey: nearAp.key,
                targetHubType: "airport",
                instruction: `Fly 🚁 to ${apLabel} (Self-Destruct [D] to parachute & board ✈️)`,
                from: { x: nearHp.x, z: nearHp.z },
                to: { x: nearAp.x, z: nearAp.z },
              },
              ...makeJetLegs(nearAp.x, nearAp.z, "Board ✈️ Jet & Fly"),
            ]);
          }
        }
      }

      this.legs = legs;
      this.currentLegIdx = 0;
      this.dest = { x: destX, z: destZ, lon: destLon, lat: destLat, label: destLabel };
      this.active = true;
      this._lastRebuildTime = 0;
      return this.getHudSummary(startX, startZ, view3d ? view3d._activeAircraft : null);
    }

    getHudSummary(curX, curZ, activeAircraft) {
      if (!this.active || !this.dest || this.legs.length === 0) return null;
      const leg = this.legs[Math.min(this.currentLegIdx, this.legs.length - 1)];
      const legDist = Math.hypot(leg.to.x - curX, leg.to.z - curZ);
      const totalDist = Math.hypot(this.dest.x - curX, this.dest.z - curZ);
      const distStr = legDist > 30 ? `${(legDist * 0.12).toFixed(1)} km` : `${Math.round(legDist * 120)} m`;

      let text = leg.instruction;
      if (leg.requireSelfDestruct && activeAircraft && activeAircraft.type !== "car" && legDist < 32) {
        text = `PRESS D to Self-Destruct & Parachute down to ${this.dest.label}!`;
      } else if (leg.mode === "jet" && activeAircraft && activeAircraft.type === "car") {
        text = `Exit Car [E] → Walk to ✈️ Airplane & Take Off toward ${this.dest.label}`;
      } else if (leg.mode === "heli" && activeAircraft && activeAircraft.type === "car") {
        text = `Exit Car [E] → Board 🚁 Helicopter & Fly toward ${this.dest.label}`;
      } else if (leg.mode === "jet" && !activeAircraft && legDist > 30) {
        text = `Walk to ✈️ Airplane [E] & Take Off toward ${this.dest.label}`;
      }

      return {
        stepText: `Step ${this.currentLegIdx + 1}/${this.legs.length}: ${text} (${distStr})`,
        destLabel: this.dest.label,
        totalDist,
        legMode: leg.mode,
      };
    }

    /**
     * Rebuilds the 3D terrain-hugging blue GPS road ribbon from player toward active waypoint.
     */
    _rebuildRoadRibbon(px, py, pz, targetX, targetZ, isAirLeg, view3d) {
      const THREE = global.THREE;
      const dx = targetX - px;
      const dz = targetZ - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.8) {
        this.roadMesh.visible = false;
        this.stripeMesh.visible = false;
        return;
      }

      // Draw up to 90 units ahead along the active leg so it stays crisp and fast!
      const drawLen = Math.min(dist, 95);
      const segs = Math.max(10, Math.min(48, Math.round(drawLen / 2.2)));
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const perpX = -dirZ;
      const perpZ = dirX;

      const halfW = isAirLeg ? 1.15 : 0.72;
      const stripeW = halfW * 0.28;
      const roadPos = new Float32Array((segs + 1) * 2 * 3);
      const stripePos = new Float32Array((segs + 1) * 2 * 3);
      const indices = [];

      // Build center polyline; on ground legs (Car / Walk), curve smoothly onto dry land around bays & lakes!
      const ptsX = new Float32Array(segs + 1);
      const ptsZ = new Float32Array(segs + 1);
      const probeOffsets = [2, -2, 4.5, -4.5, 8, -8, 12.5, -12.5, 18, -18, 25, -25, 34, -34];

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const along = t * drawLen;
        let wx = px + dirX * along;
        let wz = pz + dirZ * along;

        if (!isAirLeg && i > 0 && i < segs) {
          const onPad = view3d.airports && view3d.airports.findPadSurfaceAt(wx, wz);
          const fl = view3d.sampleFluidInfo ? view3d.sampleFluidInfo(wx, wz) : { inFluid: false };
          if (!onPad && fl.inFluid) {
            for (let pi = 0; pi < probeOffsets.length; pi++) {
              const off = probeOffsets[pi];
              const cx = wx + perpX * off;
              const cz = wz + perpZ * off;
              const cPad = view3d.airports && view3d.airports.findPadSurfaceAt(cx, cz);
              const cFl = view3d.sampleFluidInfo(cx, cz);
              if (cPad || !cFl.inFluid) {
                // Step 1.2 units further inland from the shoreline so the car stays comfortably dry!
                const push = off > 0 ? 1.2 : -1.2;
                wx = cx + perpX * push;
                wz = cz + perpZ * push;
                break;
              }
            }
          }
        }
        ptsX[i] = wx;
        ptsZ[i] = wz;
      }

      // Smooth curved path gently so coastal detours look like a natural highway road!
      if (!isAirLeg) {
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 1; i < segs; i++) {
            const sx = (ptsX[i - 1] + ptsX[i] * 2 + ptsX[i + 1]) * 0.25;
            const sz = (ptsZ[i - 1] + ptsZ[i] * 2 + ptsZ[i + 1]) * 0.25;
            const sFl = view3d.sampleFluidInfo ? view3d.sampleFluidInfo(sx, sz) : { inFluid: false };
            if (!sFl.inFluid) {
              ptsX[i] = sx;
              ptsZ[i] = sz;
            }
          }
        }
      }

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const wx = ptsX[i];
        const wz = ptsZ[i];

        // Compute local road tangent perpendicular so curved segments never pinch!
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(segs, i + 1);
        const tdx = ptsX[i1] - ptsX[i0];
        const tdz = ptsZ[i1] - ptsZ[i0];
        const tLen = Math.hypot(tdx, tdz) || 1;
        const lPerpX = -tdz / tLen;
        const lPerpZ = tdx / tLen;

        const surfY = view3d.sampleRenderedSurfaceY(wx, wz);
        let wy;
        if (isAirLeg) {
          const cruiseY = Math.max(py, (surfY !== null ? surfY : py) + 9.0);
          wy = py + (cruiseY - py) * Math.min(1, t * 3.0);
        } else {
          wy = (surfY !== null ? surfY : py) + 0.34;
        }

        const vOff = i * 6;
        roadPos[vOff] = wx - lPerpX * halfW;
        roadPos[vOff + 1] = wy;
        roadPos[vOff + 2] = wz - lPerpZ * halfW;
        roadPos[vOff + 3] = wx + lPerpX * halfW;
        roadPos[vOff + 4] = wy;
        roadPos[vOff + 5] = wz + lPerpZ * halfW;

        stripePos[vOff] = wx - lPerpX * stripeW;
        stripePos[vOff + 1] = wy + 0.05;
        stripePos[vOff + 2] = wz - lPerpZ * stripeW;
        stripePos[vOff + 3] = wx + lPerpX * stripeW;
        stripePos[vOff + 4] = wy + 0.05;
        stripePos[vOff + 5] = wz + lPerpZ * stripeW;

        if (i < segs) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }

      this.roadGeo.setAttribute("position", new THREE.BufferAttribute(roadPos, 3));
      this.roadGeo.setIndex(indices);
      this.roadGeo.computeBoundingSphere();
      this.roadMesh.visible = true;

      this.stripeGeo.setAttribute("position", new THREE.BufferAttribute(stripePos, 3));
      this.stripeGeo.setIndex(indices);
      this.stripeGeo.computeBoundingSphere();
      this.stripeMesh.visible = true;
    }

    update(dt, focusPos, activeAircraft, view3d) {
      if (!this.active || !focusPos || !this.dest) return null;
      this._time += dt;

      // 1) Handle vehicle transitions cleanly: advance planned steps (Step 1/3 -> 2/3 -> 3/3) when
      // following the route, and only replan if you crashed, self-destructed, or went off-plan!
      const curVehicle = !activeAircraft ? "none"
        : (activeAircraft.type === "airplane" || activeAircraft.type === "fighter") ? "jet"
        : (activeAircraft.type === "helicopter" || activeAircraft.type === "attack_heli") ? "heli"
        : (activeAircraft.type === "car" || activeAircraft.type === "tank") ? "car"
        : activeAircraft.isWaterVehicle ? "boat" : "none";
      if (curVehicle !== this._lastVehicleState) {
        const prevVehicle = this._lastVehicleState;
        this._lastVehicleState = curVehicle;

        const modeMatches = (mode, veh) => mode === veh;

        const curL = this.legs[this.currentLegIdx];
        const nextL = this.legs[this.currentLegIdx + 1];

        if (curL && modeMatches(curL.mode, curVehicle)) {
          // Boarded the exact vehicle for the current step -> keep exact Step X/N!
        } else if (nextL && modeMatches(nextL.mode, curVehicle)) {
          // Boarded the vehicle for the next step -> advance smoothly (e.g. Step 1/3 -> 2/3 -> 3/3)!
          this.currentLegIdx++;
        } else if (
          curVehicle === "none" &&
          prevVehicle === "car" &&
          ((curL && (curL.mode === "jet" || curL.mode === "heli")) ||
            (nextL && (nextL.mode === "jet" || nextL.mode === "heli") && Math.hypot(curL.to.x - focusPos.x, curL.to.z - focusPos.z) < 48))
        ) {
          // Exited the Car at the Airport/Helipad to board the Plane/Heli -> advance to final step, don't reset!
          if (nextL && (nextL.mode === "jet" || nextL.mode === "heli")) {
            this.currentLegIdx++;
          }
        } else {
          // Crashed, self-destructed, or exited mid-trip -> replan a fresh route from here!
          this.replan(focusPos.x, focusPos.z, view3d);
        }
      }

      const leg = this.legs[this.currentLegIdx];
      if (!leg) {
        this.clearRoute();
        return null;
      }

      // 2) If heading to an Airport/Parking Lot/Helipad that turns out to have 0 vehicles left, replan immediately!
      if (leg.targetHubKey && leg.targetHubType === "airport" && !this._airportHasPlanes(leg.targetHubKey, leg.to.x, leg.to.z, view3d)) {
        this.replan(focusPos.x, focusPos.z, view3d);
      } else if (leg.targetHubKey && leg.targetHubType === "parking" && !this._airportHasCars(leg.targetHubKey, leg.to.x, leg.to.z, view3d)) {
        this.replan(focusPos.x, focusPos.z, view3d);
      } else if (leg.targetHubKey && leg.targetHubType === "helipad" && !this._helipadHasHeli(leg.targetHubKey, leg.to.x, leg.to.z, view3d)) {
        this.replan(focusPos.x, focusPos.z, view3d);
      }

      const activeLeg = this.legs[this.currentLegIdx];
      if (!activeLeg) {
        this.clearRoute();
        return null;
      }

      // Snap waypoint & final destination onto the actual spawned 3D Airport / Parking Lot / Helipad once loaded!
      if (view3d && view3d.airports) {
        if (activeLeg.targetHubKey) {
          const loadedPad =
            activeLeg.targetHubType === "airport"
              ? view3d.airports.airports.get(activeLeg.targetHubKey)
              : activeLeg.targetHubType === "parking" && view3d.airports.parkingLots
                ? view3d.airports.parkingLots.get(activeLeg.targetHubKey)
                : activeLeg.targetHubType === "helipad"
                  ? view3d.airports.helipads.get(activeLeg.targetHubKey)
                  : null;
          if (loadedPad) {
            activeLeg.to.x = loadedPad.x;
            activeLeg.to.z = loadedPad.z;
          }
        }
        // If the final destination itself is an Airport / Parking Lot / Helipad (e.g. "DFW — Dallas/Fort Worth"),
        // snap the destination beacon & final leg directly onto the actual 3D spawned pad so it never floats on an empty hill!
        if (this.dest && !this.dest._snappedTo3D) {
          const lbl = String(this.dest.label || "");
          const isApDest = lbl.includes("—") || lbl.includes("Airport") || lbl.includes("International");
          const isLotDest = lbl.includes("Parking Lot");
          const isHpDest = lbl.includes("Helipad");
          const padMap = isLotDest
            ? view3d.airports.parkingLots
            : isHpDest
              ? view3d.airports.helipads
              : isApDest
                ? view3d.airports.airports
                : null;
          if (padMap) {
            let bestPad = null;
            let bestD = (view3d._tileSpan || 64) * 1.1;
            for (const pad of padMap.values()) {
              const d = Math.hypot(pad.x - this.dest.x, pad.z - this.dest.z);
              if (d < bestD) { bestD = d; bestPad = pad; }
            }
            if (bestPad) {
              this.dest.x = bestPad.x;
              this.dest.z = bestPad.z;
              this.dest._snappedTo3D = true;
              const lastLeg = this.legs[this.legs.length - 1];
              if (lastLeg) {
                lastLeg.to.x = bestPad.x;
                lastLeg.to.z = bestPad.z;
              }
            }
          }
        }
      }

      const distToLegTarget = Math.hypot(activeLeg.to.x - focusPos.x, activeLeg.to.z - focusPos.z);
      const isFinalLeg = this.currentLegIdx === this.legs.length - 1;

      // Auto-advance legs when reaching an airport/helipad or boarding the target aircraft!
      if (!isFinalLeg) {
        const nextLeg = this.legs[this.currentLegIdx + 1];
        const boardedNext =
          activeAircraft &&
          ((nextLeg.mode === "jet" && activeAircraft.type === "airplane") ||
            (nextLeg.mode === "heli" && activeAircraft.type === "helicopter") ||
            (nextLeg.mode === "car" && activeAircraft.type === "car"));
        if (distToLegTarget < 11.0 || boardedNext) {
          this.currentLegIdx++;
        }
      } else if (
        (distToLegTarget < 10.0 && !activeAircraft) ||
        (activeAircraft && activeAircraft.onGround && !activeLeg.requireSelfDestruct && distToLegTarget < 22.0)
      ) {
        // Arrived on foot or landed at the destination Airport/Helipad!
        this.clearRoute();
        return { arrived: true };
      }

      const curLeg = this.legs[this.currentLegIdx];
      const inTargetAirVehicle =
        (curLeg.mode === "jet" && activeAircraft && activeAircraft.type === "airplane") ||
        (curLeg.mode === "heli" && activeAircraft && activeAircraft.type === "helicopter");
      const isAirLeg = Boolean(inTargetAirVehicle);

      // If this leg says "Board Jet / Helicopter / Car" and the player hasn't boarded yet,
      // guide the blue ground road straight to the nearest parked vehicle instead of shooting off into the ocean!
      let ribbonTargetX = curLeg.to.x;
      let ribbonTargetZ = curLeg.to.z;
      const needVehicleType =
        curLeg.mode === "jet" && (!activeAircraft || activeAircraft.type !== "airplane")
          ? "airplane"
          : curLeg.mode === "heli" && (!activeAircraft || activeAircraft.type !== "helicopter")
            ? "helicopter"
            : curLeg.mode === "car" && (!activeAircraft || activeAircraft.type !== "car")
              ? "car"
              : null;

      if (needVehicleType && view3d && view3d.airports) {
        let bestV = null;
        let bestD = 90;
        for (const v of view3d.airports.aircraft) {
          if (v.type !== needVehicleType || !v.root.visible) continue;
          const d = Math.hypot(v.root.position.x - focusPos.x, v.root.position.z - focusPos.z);
          if (d < bestD) { bestD = d; bestV = v; }
        }
        if (bestV) {
          ribbonTargetX = bestV.root.position.x;
          ribbonTargetZ = bestV.root.position.z;
        }
      }

      // Position tall sky-high destination beacon at final destination
      const destSurfY = view3d.sampleRenderedSurfaceY(this.dest.x, this.dest.z);
      this.destBeacon.position.set(this.dest.x, destSurfY !== null ? destSurfY : 0, this.dest.z);
      this.destBeacon.visible = true;
      const pulse = 1.0 + 0.18 * Math.sin(this._time * 4.0);
      this.destRing.scale.setScalar(pulse);

      // Position golden waypoint beam if on an intermediate stop (or pointing to the vehicle to board!)
      if (this.currentLegIdx < this.legs.length - 1 || needVehicleType) {
        const wpSurfY = view3d.sampleRenderedSurfaceY(ribbonTargetX, ribbonTargetZ);
        this.wpBeacon.position.set(ribbonTargetX, wpSurfY !== null ? wpSurfY : 0, ribbonTargetZ);
        this.wpBeacon.visible = true;
      } else {
        this.wpBeacon.visible = false;
      }

      // Always rebuild the 3D blue road ribbon ~10 times/sec so it stays live & accurate!
      if (this._time - this._lastRebuildTime > 0.10) {
        this._lastRebuildTime = this._time;
        this._rebuildRoadRibbon(
          focusPos.x,
          focusPos.y,
          focusPos.z,
          ribbonTargetX,
          ribbonTargetZ,
          isAirLeg,
          view3d
        );
      }

      return this.getHudSummary(focusPos.x, focusPos.z, activeAircraft);
    }
  }

  DS.NavigationGPS3D = NavigationGPS3D;
})(window);
