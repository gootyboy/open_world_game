/**
 * warships.js
 * Production-grade Naval Warships during active War Zones:
 * 1) Ford-Class Aircraft Carrier (CVN-78): flared sculpted hull, cantilevered angled flight deck
 *    with PBR non-skid texture (#78, catapults, arresting wires, skid marks), aircraft elevators,
 *    hangar bays, CIWS turrets, and stealth multi-tier Island with SPY-6 radar & spinning mast.
 *    (8.2x jet length x 2.4x jet wingspan, 8 HP -> +600 🪙)
 * 2) Arleigh Burke-Class Guided-Missile Destroyer (DDG-51): flared V-hull, Mk 45 5" gun turret,
 *    32-cell VLS missile bay, stealth deckhouse with octagonal SPY-1D radars, dual exhaust stacks,
 *    lattice mast & stern helipad (5 HP -> +300 🪙).
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createTaperedHull(THREE, len, wid, height, bowSharpness = 0.25) {
    if (!THREE.Shape || !THREE.ExtrudeGeometry) {
      const geo = new THREE.BoxGeometry(wid, height, len);
      return geo;
    }
    const hl = len * 0.5;
    const hw = wid * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hw * 0.78, -hl);
    shape.lineTo(hw * 0.78, -hl);
    shape.lineTo(hw, -hl * 0.35);
    shape.lineTo(hw * 0.94, hl * 0.48);
    shape.lineTo(hw * bowSharpness, hl * 0.88);
    shape.lineTo(0, hl);
    shape.lineTo(-hw * bowSharpness, hl * 0.88);
    shape.lineTo(-hw * 0.94, hl * 0.48);
    shape.lineTo(-hw, -hl * 0.35);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: true,
      bevelThickness: height * 0.04,
      bevelSize: wid * 0.02,
      bevelSegments: 2,
    });
    geo.rotateX(-Math.PI / 2);
    return geo;
  }

  class WarshipManager3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.warships = [];
      this._nextId = 1;
      this._spawnTimer = 5.0;
      this._time = 0;
    }

    _buildCarrierMesh(jetScale) {
      const THREE = global.THREE;
      const cfgWar = (DS.CONFIG && DS.CONFIG.war) || {};
      const lenRatio = cfgWar.carrierLengthToJetRatio || 8.2;
      const widRatio = cfgWar.carrierWidthToJetRatio || 2.4;

      const deckLen = 3.8 * jetScale * lenRatio;
      const deckWid = 4.4 * jetScale * widRatio;
      const hullH = 3.2 * jetScale;

      const g = new THREE.Group();
      const steelTex = DS.PBRTextures ? DS.PBRTextures.getNavalSteelTexture() : null;
      const deckTex = DS.PBRTextures ? DS.PBRTextures.getCarrierDeckTexture() : null;

      const Mat = THREE.MeshStandardMaterial || THREE.MeshLambertMaterial;
      const steel = new Mat({ color: 0x64748b, map: steelTex, metalness: 0.45, roughness: 0.52 });
      const darkSteel = new Mat({ color: 0x334155, metalness: 0.5, roughness: 0.48 });
      const redHull = new Mat({ color: 0x7c1d1d, metalness: 0.2, roughness: 0.65 });
      const deckMat = new Mat({ color: 0xffffff, map: deckTex, metalness: 0.15, roughness: 0.78 });
      const glassMat = new Mat({ color: 0x0ea5e9, metalness: 0.85, roughness: 0.12 });
      const spyPanelMat = new Mat({ color: 0x94a3b8, metalness: 0.6, roughness: 0.35 });
      const whiteMat = new Mat({ color: 0xe2e8f0, metalness: 0.2, roughness: 0.5 });
      const redBeacon = new THREE.MeshBasicMaterial({ color: 0xff2a2a });

      // 1. Sculpted Tapered Waterline Red Boot-Top + Flared Armored Steel Hull
      const lowerGeo = createTaperedHull(THREE, deckLen * 0.90, deckWid * 0.64, hullH * 0.36, 0.16);
      const lower = new THREE.Mesh(lowerGeo, redHull);
      lower.position.y = 0;
      g.add(lower);

      const mainGeo = createTaperedHull(THREE, deckLen * 0.94, deckWid * 0.74, hullH * 0.68, 0.20);
      const mainHull = new THREE.Mesh(mainGeo, steel);
      mainHull.position.y = hullH * 0.34;
      g.add(mainHull);

      // Hangar bay recesses on starboard/port sides + 3 protruding aircraft elevators
      const deckY = hullH * 1.02;
      for (const ez of [-0.26, 0.08, 0.28]) {
        const elev = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.16, 0.22 * jetScale, deckLen * 0.095), darkSteel);
        elev.position.set(deckWid * 0.48, deckY - 0.18 * jetScale, deckLen * ez);
        g.add(elev);
      }
      // Port-side angled sponson flare supporting angled landing strip
      const sponson = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.22, hullH * 0.32, deckLen * 0.62), darkSteel);
      sponson.position.set(-deckWid * 0.40, deckY - hullH * 0.20, -deckLen * 0.08);
      g.add(sponson);

      // 2. Cantilevered Textured Flight Deck (non-skid, #78, catapults, angled landing zone, arresting wires)
      const deck = new THREE.Mesh(new THREE.BoxGeometry(deckWid, 0.30 * jetScale, deckLen), deckMat);
      deck.position.set(0, deckY, 0);
      g.add(deck);

      // Raised Jet Blast Deflectors (2 angled shields behind bow catapults)
      for (const bx of [-0.14, 0.08]) {
        const jbd = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.12, 0.42 * jetScale, 0.12 * jetScale), darkSteel);
        jbd.position.set(deckWid * bx, deckY + 0.25 * jetScale, deckLen * 0.05);
        jbd.rotation.x = -0.55;
        g.add(jbd);
      }

      // 3. Multi-Tier Stealth Island Superstructure (Ford-Class Aft-Starboard)
      const ix = deckWid * 0.37;
      const iz = -deckLen * 0.14;
      const islandBase = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.17, 2.2 * jetScale, deckLen * 0.15), steel);
      islandBase.position.set(ix, deckY + 1.15 * jetScale, iz);
      g.add(islandBase);

      const islandMid = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.15, 1.5 * jetScale, deckLen * 0.115), steel);
      islandMid.position.set(ix, deckY + 2.9 * jetScale, iz + deckLen * 0.01);
      g.add(islandMid);

      // Wraparound Primary Flight Control (PriFly) & Admiral Bridge glass
      const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.16, 0.48 * jetScale, deckLen * 0.12), glassMat);
      bridgeWin.position.set(ix, deckY + 2.65 * jetScale, iz + deckLen * 0.012);
      g.add(bridgeWin);
      const priFly = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.16, 0.38 * jetScale, deckLen * 0.075), glassMat);
      priFly.position.set(ix, deckY + 3.4 * jetScale, iz - deckLen * 0.005);
      g.add(priFly);

      // 3 SPY-6 Phased Array Radar Panels on Island faces
      for (const rz of [deckLen * 0.06, -deckLen * 0.05]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(deckWid * 0.09, 0.65 * jetScale, 0.10 * jetScale), spyPanelMat);
        panel.position.set(ix, deckY + 1.85 * jetScale, iz + rz);
        g.add(panel);
      }

      // Tall Tapered Stealth Mast + Rotating SPS-49 Radar Dish + White Satcom Radomes
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * jetScale, 0.42 * jetScale, 2.4 * jetScale, 6), darkSteel);
      mast.position.set(ix, deckY + 4.7 * jetScale, iz);
      g.add(mast);

      const radar = new THREE.Group();
      radar.position.set(ix, deckY + 5.95 * jetScale, iz);
      radar.add(new THREE.Mesh(new THREE.BoxGeometry(2.1 * jetScale, 0.36 * jetScale, 0.14 * jetScale), whiteMat));
      const topLight = new THREE.Mesh(new THREE.SphereGeometry(0.18 * jetScale, 8, 8), redBeacon);
      topLight.position.y = 0.55 * jetScale;
      radar.add(topLight);
      g.add(radar);

      // 2 White Satcom Radome spheres + 2 Phalanx CIWS point-defense turrets on deck sponsons
      for (const [rx, rz] of [[ix - deckWid * 0.06, iz - deckLen * 0.06], [ix + deckWid * 0.05, iz + deckLen * 0.06]]) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38 * jetScale, 10, 8), whiteMat);
        dome.position.set(rx, deckY + 3.85 * jetScale, rz);
        g.add(dome);
      }
      for (const [cx, cz] of [[-deckWid * 0.48, deckLen * 0.35], [deckWid * 0.48, -deckLen * 0.42]]) {
        const ciws = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * jetScale, 0.25 * jetScale, 0.72 * jetScale, 8), whiteMat);
        ciws.position.set(cx, deckY + 0.45 * jetScale, cz);
        g.add(ciws);
      }

      return { g, radar, deckLen, deckWid, deckY: deckY + 0.18 * jetScale };
    }

    _buildDestroyerMesh(jetScale) {
      const THREE = global.THREE;
      const shipLen = 19.5 * jetScale;
      const shipWid = 3.3 * jetScale;
      const hullH = 1.85 * jetScale;

      const g = new THREE.Group();
      const steelTex = DS.PBRTextures ? DS.PBRTextures.getNavalSteelTexture() : null;
      const Mat = THREE.MeshStandardMaterial || THREE.MeshLambertMaterial;
      const steel = new Mat({ color: 0x6b7c8c, map: steelTex, metalness: 0.48, roughness: 0.48 });
      const dark = new Mat({ color: 0x334155, metalness: 0.55, roughness: 0.42 });
      const redHull = new Mat({ color: 0x7c1d1d, metalness: 0.2, roughness: 0.65 });
      const glass = new Mat({ color: 0x0ea5e9, metalness: 0.88, roughness: 0.10 });
      const spyMat = new Mat({ color: 0x94a3b8, metalness: 0.6, roughness: 0.32 });
      const whiteMat = new Mat({ color: 0xf1f5f9, metalness: 0.2, roughness: 0.5 });

      // 1. Sleek Flared Arleigh Burke V-Hull + Red Boot-Top
      const redBoot = new THREE.Mesh(createTaperedHull(THREE, shipLen * 0.94, shipWid * 0.86, hullH * 0.35, 0.08), redHull);
      redBoot.position.y = 0;
      g.add(redBoot);

      const mainHull = new THREE.Mesh(createTaperedHull(THREE, shipLen, shipWid, hullH * 0.72, 0.06), steel);
      mainHull.position.y = hullH * 0.34;
      g.add(mainHull);

      const deckY = hullH * 1.06;

      // 2. Forward 5-inch Mk 45 Naval Gun Turret + Long Rifled Barrel
      const turret = new THREE.Mesh(new THREE.BoxGeometry(0.95 * jetScale, 0.72 * jetScale, 1.15 * jetScale), dark);
      turret.position.set(0, deckY + 0.35 * jetScale, shipLen * 0.32);
      g.add(turret);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * jetScale, 0.11 * jetScale, 2.3 * jetScale, 8), dark);
      barrel.rotation.x = Math.PI / 2 - 0.14;
      barrel.position.set(0, deckY + 0.55 * jetScale, shipLen * 0.32 + 1.35 * jetScale);
      g.add(barrel);

      // 3. Recessed 32-Cell VLS Missile Deck (with grid hatch lines)
      const vls = new THREE.Mesh(new THREE.BoxGeometry(1.65 * jetScale, 0.22 * jetScale, 2.1 * jetScale), dark);
      vls.position.set(0, deckY + 0.12 * jetScale, shipLen * 0.18);
      g.add(vls);

      // 4. Sloped Stealth Deckhouse + Wraparound Bridge + Octagonal SPY-1D Radar Panels
      const house = new THREE.Mesh(new THREE.BoxGeometry(shipWid * 0.74, 1.85 * jetScale, shipLen * 0.24), steel);
      house.position.set(0, deckY + 0.92 * jetScale, shipLen * 0.02);
      g.add(house);
      const upperBridge = new THREE.Mesh(new THREE.BoxGeometry(shipWid * 0.62, 1.1 * jetScale, shipLen * 0.14), steel);
      upperBridge.position.set(0, deckY + 2.3 * jetScale, shipLen * 0.05);
      g.add(upperBridge);
      const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(shipWid * 0.66, 0.42 * jetScale, shipLen * 0.08), glass);
      bridgeGlass.position.set(0, deckY + 2.45 * jetScale, shipLen * 0.09);
      g.add(bridgeGlass);

      // SPY-1D Phased Array Panels (port & starboard)
      for (const sx of [-1, 1]) {
        const spy = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * jetScale, 0.45 * jetScale, 0.10 * jetScale, 8), spyMat);
        spy.rotation.z = Math.PI / 2;
        spy.position.set(sx * shipWid * 0.38, deckY + 1.35 * jetScale, shipLen * 0.07);
        g.add(spy);
      }

      // 5. Dual Angled Exhaust Funnels + Aft Helicopter Hangar + Stern Helipad Circle
      for (const fz of [-shipLen * 0.06, -shipLen * 0.18]) {
        const funnel = new THREE.Mesh(new THREE.BoxGeometry(1.15 * jetScale, 1.45 * jetScale, 1.35 * jetScale), dark);
        funnel.position.set(0, deckY + 1.7 * jetScale, fz);
        funnel.rotation.x = -0.18;
        g.add(funnel);
      }
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(shipWid * 0.68, 1.45 * jetScale, shipLen * 0.16), steel);
      hangar.position.set(0, deckY + 0.72 * jetScale, -shipLen * 0.24);
      g.add(hangar);
      const helipad = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * jetScale, 1.15 * jetScale, 0.08 * jetScale, 18), dark);
      helipad.position.set(0, deckY + 0.05 * jetScale, -shipLen * 0.40);
      g.add(helipad);

      // 6. Raked Lattice Main Mast + Spinning Radar & Satcom Dome
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.10 * jetScale, 0.28 * jetScale, 3.0 * jetScale, 6), dark);
      mast.position.set(0, deckY + 4.15 * jetScale, shipLen * 0.03);
      mast.rotation.x = -0.14;
      g.add(mast);
      const radar = new THREE.Group();
      radar.position.set(0, deckY + 5.65 * jetScale, shipLen * 0.01);
      radar.add(new THREE.Mesh(new THREE.BoxGeometry(1.65 * jetScale, 0.24 * jetScale, 0.12 * jetScale), whiteMat));
      g.add(radar);

      return { g, radar, deckLen: shipLen, deckWid: shipWid, deckY: deckY + 0.2 };
    }

    _spawnWarshipNearWater(focus, view3d) {
      const tileSpan = view3d._tileSpan || 64;
      const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const jetScale = Math.max(0.35, Math.min(1.05, pScale * 2.2));
      const cfgWar = (DS.CONFIG && DS.CONFIG.war) || {};

      for (let attempt = 0; attempt < 18; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 28 + Math.random() * (tileSpan * 0.95);
        const wx = focus.x + Math.cos(ang) * dist;
        const wz = focus.z + Math.sin(ang) * dist;
        const fluid = view3d.sampleFluidInfo(wx, wz);
        if (!fluid || !fluid.inFluid) continue;
        if (!view3d.sampleFluidInfo(wx + 12, wz).inFluid || !view3d.sampleFluidInfo(wx - 12, wz).inFluid) continue;

        const hasCarrier = this.warships.some((w) => w.kind === "carrier" && !w.sinking);
        const kind = !hasCarrier ? "carrier" : "destroyer";
        const built = kind === "carrier" ? this._buildCarrierMesh(jetScale) : this._buildDestroyerMesh(jetScale);
        const wy = view3d.sampleRenderedSurfaceY ? (view3d.sampleRenderedSurfaceY(wx, wz) || 0) : 0;
        const yaw = Math.random() * Math.PI * 2;
        built.g.position.set(wx, wy, wz);
        built.g.rotation.y = yaw;
        this.group.add(built.g);

        const maxHp = kind === "carrier" ? (cfgWar.carrierHp || 8) : (cfgWar.destroyerHp || 5);
        this.warships.push({
          id: this._nextId++,
          kind,
          label: kind === "carrier" ? "Enemy Aircraft Carrier" : "Enemy Guided-Missile Destroyer",
          mesh: built.g,
          radar: built.radar,
          x: wx,
          y: wy,
          z: wz,
          yaw,
          speed: kind === "carrier" ? 2.4 : 4.2,
          hp: maxHp,
          maxHp,
          deckLen: built.deckLen,
          deckWid: built.deckWid,
          deckY: built.deckY,
          jetScale,
          fireTimer: 3.0 + Math.random() * 2.5,
          sinking: false,
          sinkTimer: 0,
        });
        break;
      }
    }

    hitWarship(ship, view3d) {
      if (!ship || ship.sinking) return;
      ship.hp -= 1;
      if (view3d.warZones) {
        view3d.warZones._spawnExplosion(ship.x, ship.y + ship.deckY, ship.z, 4.5, true, view3d, null);
      }
      if (ship.hp > 0) {
        if (view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "start", text: `💥 ${ship.label} Hit! (${ship.hp}/${ship.maxHp} HP left)` });
        }
        return;
      }

      ship.sinking = true;
      ship.sinkTimer = 4.5;
      const cfgCoins = (DS.CONFIG && DS.CONFIG.coins) || {};
      const reward = ship.kind === "carrier" ? (cfgCoins.enemyCarrier || 600) : (cfgCoins.enemyDestroyer || 300);
      if (DS.coins) DS.coins.add(reward, `${ship.label} Sunk!`);
      if (view3d.warZones) {
        view3d.warZones._spawnExplosion(ship.x, ship.y + ship.deckY, ship.z, 8.5, false, view3d, null);
        if (view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "end", text: `⚓ SUNK! ${ship.label} destroyed! (+${reward} 🪙)` });
        }
      }
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (!focus || !view3d || !view3d.warZones || !view3d.warZones.enabled) return;

      const wars = view3d.warZones.wars || [];
      const hasWars = wars.length > 0;
      const tileSpan = view3d._tileSpan || 64;
      const activeWar = view3d.warZones.getWarAtWorldXZ(focus.x, focus.z, tileSpan);
      const nearWar = Boolean(activeWar || (hasWars && view3d.sampleFluidInfo(focus.x, focus.z).inFluid));

      if (nearWar) {
        this._spawnTimer -= dt;
        const maxShips = wars.some((w) => w.isFullWorldWar) ? 3 : 2;
        if (this._spawnTimer <= 0 && this.warships.length < maxShips) {
          this._spawnTimer = 10.0;
          this._spawnWarshipNearWater(focus, view3d);
        }
      }

      for (let i = this.warships.length - 1; i >= 0; i--) {
        const s = this.warships[i];
        const dist = Math.hypot(s.x - focus.x, s.z - focus.z);

        if (s.sinking) {
          s.sinkTimer -= dt;
          s.mesh.position.y -= 1.8 * dt;
          s.mesh.rotation.z += 0.22 * dt;
          s.mesh.rotation.x += 0.08 * dt;
          if (s.sinkTimer <= 0) {
            this.group.remove(s.mesh);
            this.warships.splice(i, 1);
          }
          continue;
        }

        if (!hasWars || dist > tileSpan * 2.4) {
          this.group.remove(s.mesh);
          this.warships.splice(i, 1);
          continue;
        }

        if (s.radar) s.radar.rotation.y += dt * 2.2;

        const fwdX = Math.sin(s.yaw);
        const fwdZ = Math.cos(s.yaw);
        const aheadFluid = view3d.sampleFluidInfo(s.x + fwdX * 14, s.z + fwdZ * 14);
        const nextX = s.x + fwdX * s.speed * dt;
        const nextZ = s.z + fwdZ * s.speed * dt;
        const sRad = Math.max(3.8, (s.deckWid || 5.0) * 0.9);
        let shipBlocked = false;
        for (const other of this.warships) {
          if (!other || other === s || other.sinking) continue;
          const oRad = Math.max(3.8, (other.deckWid || 5.0) * 0.9);
          if (Math.hypot(nextX - other.x, nextZ - other.z) < sRad + oRad) { shipBlocked = true; break; }
        }
        if (!shipBlocked && view3d.airports && view3d.airports.aircraft) {
          for (const ac of view3d.airports.aircraft) {
            if (!ac || !ac.isWaterVehicle || !ac.root) continue;
            const osc = ac.scale || 1.0;
            const oRad = ac.type === "carrier_player" ? 7.8 * osc : ac.type === "destroyer_player" ? 4.8 * osc : 2.2 * osc;
            if (Math.hypot(nextX - ac.root.position.x, nextZ - ac.root.position.z) < sRad + oRad) { shipBlocked = true; break; }
          }
        }
        if (!aheadFluid.inFluid || shipBlocked) {
          s.yaw += dt * 1.1;
        } else {
          s.x = nextX;
          s.z = nextZ;
        }
        const surfY = view3d.sampleRenderedSurfaceY(s.x, s.z);
        s.y = surfY !== null ? surfY : s.y;
        s.mesh.position.set(s.x, s.y, s.z);
        s.mesh.rotation.y = s.yaw;
        s.mesh.rotation.z = Math.sin(this._time * 1.4 + s.id) * 0.04;

        const pPos = view3d._activeAircraft ? view3d._activeAircraft.root.position : (view3d._playerPos || focus);
        const playerDist = pPos ? Math.hypot(s.x - pPos.x, s.z - pPos.z) : dist;
        s.fireTimer -= dt;
        // When you are near an enemy warship, it locks onto and targets ONLY you!
        if (s.fireTimer <= 0 && playerDist < 95 && view3d.warZones) {
          const isWW = wars.some((w) => w.isFullWorldWar);
          s.fireTimer = playerDist < 48 ? 2.4 + Math.random() * 1.6 : (isWW ? 3.2 : 6.0) + Math.random() * 2.5;
          view3d.warZones._spawnCruiseMissile(pPos, view3d);
        }
      }
    }
  }

  DS.WarshipManager3D = WarshipManager3D;
})(window);
