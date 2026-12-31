/**
 * war_airbase_ai.js
 * Carrier & Runway War Jet Operations:
 * - War Jets realistically scaled to Aircraft Carrier flight decks & War-Zone Airport runways
 * - Full 5-phase AI: deck_ready -> takeoff (accelerate & pitch up off bow) -> attack sortie
 *   (drop bombs & chase player) -> approach -> landing back on the moving Carrier or Airport!
 * - Shooting down a Carrier War Jet with Q awards +150 🪙 (from DS.CONFIG.coins.carrierWarJet)!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  class WarAirbaseAI {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this.jets = []; // [{ id, mesh, homeType: 'carrier'|'airport', homeRef, state, stateTimer, x, y, z, yaw, pitch, speed, dropTimer, fromCarrier }]
      this._nextId = 1;
      this._spawnTimer = 2.5;
    }

    _buildCarrierJetMesh(scale, isFriendly = false) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      const Mat = THREE.MeshStandardMaterial || THREE.MeshLambertMaterial;
      const bodyMat = new Mat({ color: isFriendly ? 0x1e40af : 0x52606d, metalness: 0.55, roughness: 0.34 });
      const darkMat = new Mat({ color: 0x1e293b, metalness: 0.65, roughness: 0.30 });
      const accentMat = new Mat({ color: isFriendly ? 0xfacc15 : 0xb91c1c, metalness: 0.35, roughness: 0.45 });
      const canopyMat = new Mat({ color: 0xf59e0b, metalness: 0.92, roughness: 0.08, transparent: true, opacity: 0.86 });
      const nozzleMat = new Mat({ color: 0x334155, metalness: 0.85, roughness: 0.25 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const flameMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 });
      const missileMat = new Mat({ color: 0xe2e8f0, metalness: 0.3, roughness: 0.4 });

      // 1. Sleek Tapered Supersonic Fuselage + Sharp Nose Radome Cone
      const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.55, 14), bodyMat);
      fuselage.rotation.x = Math.PI / 2;
      fuselage.scale.set(1.35, 1.0, 0.72);
      g.add(fuselage);

      const radome = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.38, 14), darkMat);
      radome.rotation.x = Math.PI / 2;
      radome.scale.set(1.32, 1.0, 0.72);
      radome.position.set(0, -0.02, 1.94);
      g.add(radome);

      // Twin Side Supersonic Air Intakes & Chined Fuselage Shoulders
      for (const sx of [-1, 1]) {
        const intake = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.48), darkMat);
        intake.position.set(sx * 0.40, -0.06, 0.15);
        g.add(intake);
      }

      // 2. Sculpted Swept Trapezoidal Main Wings + Swept Horizontal Stabilators
      if (THREE.Shape && THREE.ExtrudeGeometry) {
        const wShape = new THREE.Shape();
        wShape.moveTo(0.32, 0.75);
        wShape.lineTo(2.25, -0.58);
        wShape.lineTo(2.25, -0.95);
        wShape.lineTo(0.32, -0.78);
        wShape.closePath();
        const wGeo = new THREE.ExtrudeGeometry(wShape, { depth: 0.065, bevelEnabled: false });
        wGeo.rotateX(-Math.PI / 2);

        const rightWing = new THREE.Mesh(wGeo, bodyMat);
        rightWing.position.set(0, -0.03, 0);
        g.add(rightWing);
        const leftWing = new THREE.Mesh(wGeo, bodyMat);
        leftWing.scale.x = -1;
        leftWing.position.set(0, -0.03, 0);
        g.add(leftWing);

        const hShape = new THREE.Shape();
        hShape.moveTo(0.25, -1.05);
        hShape.lineTo(1.22, -1.68);
        hShape.lineTo(1.22, -1.92);
        hShape.lineTo(0.25, -1.70);
        hShape.closePath();
        const hGeo = new THREE.ExtrudeGeometry(hShape, { depth: 0.05, bevelEnabled: false });
        hGeo.rotateX(-Math.PI / 2);
        g.add(new THREE.Mesh(hGeo, darkMat));
        const hLeft = new THREE.Mesh(hGeo, darkMat);
        hLeft.scale.x = -1;
        g.add(hLeft);
      } else {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.08, 1.35), bodyMat));
      }

      // Wingtip Sidewinder Missiles & Underwing Ordnance Pylons
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.92, 6), missileMat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(sx * 2.26, -0.02, -0.72);
        g.add(rail);
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.85, 6), accentMat);
        pylon.rotation.x = Math.PI / 2;
        pylon.position.set(sx * 1.15, -0.15, -0.35);
        g.add(pylon);
      }

      // 3. Twin Canted V-Tail Vertical Stabilizers (F/A-18E / F-35C Silhouette!)
      for (const sx of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.85), bodyMat);
        fin.position.set(sx * 0.44, 0.36, -1.35);
        fin.rotation.z = -sx * 0.28;
        fin.rotation.x = -0.22;
        g.add(fin);
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.58), accentMat);
        tip.position.set(sx * 0.52, 0.68, -1.42);
        tip.rotation.z = -sx * 0.28;
        g.add(tip);
      }

      // 4. Gold-Tinted Teardrop Bubble Canopy
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), canopyMat);
      canopy.scale.set(0.95, 0.78, 2.65);
      canopy.position.set(0, 0.23, 0.78);
      g.add(canopy);

      // 5. Twin Titanium Exhaust Nozzles + Glowing Supersonic Afterburner Plumes
      for (const nx of [-0.22, 0.22]) {
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.42, 10), nozzleMat);
        nozzle.rotation.x = Math.PI / 2;
        nozzle.position.set(nx, -0.02, -1.42);
        g.add(nozzle);
        const core = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.65, 8), glowMat);
        core.rotation.x = -Math.PI / 2;
        core.position.set(nx, -0.02, -1.85);
        g.add(core);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.95, 8), flameMat);
        flame.rotation.x = -Math.PI / 2;
        flame.position.set(nx, -0.02, -2.02);
        g.add(flame);
      }

      g.scale.setScalar(scale);
      return g;
    }

    _spawnJetOnCarrier(carrier) {
      const mesh = this._buildCarrierJetMesh(carrier.jetScale);
      this.group.add(mesh);
      this.jets.push({
        id: this._nextId++,
        mesh,
        homeType: "carrier",
        homeRef: carrier,
        fromCarrier: true,
        scale: carrier.jetScale,
        state: "deck_ready",
        stateTimer: 1.8 + Math.random() * 1.5,
        deckPos: -carrier.deckLen * 0.32,
        x: carrier.x,
        y: carrier.y + carrier.deckY + 0.35 * carrier.jetScale,
        z: carrier.z,
        yaw: carrier.yaw,
        pitch: 0,
        speed: 0,
        dropTimer: 1.2,
      });
    }

    _spawnJetOnAirport(ap, view3d) {
      const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
      const sc = Math.max(0.36, Math.min(1.0, pScale * 2.2));
      const mesh = this._buildCarrierJetMesh(sc);
      this.group.add(mesh);
      this.jets.push({
        id: this._nextId++,
        mesh,
        homeType: "airport",
        homeRef: ap,
        fromCarrier: false,
        scale: sc,
        state: "deck_ready",
        stateTimer: 2.0 + Math.random() * 2.0,
        deckPos: -12.0 * (ap.apScale || 1),
        x: ap.x,
        y: ap.y + 0.35 * sc,
        z: ap.z,
        yaw: ap.yaw || 0,
        pitch: 0,
        speed: 0,
        dropTimer: 1.4,
      });
    }

    _spawnFriendlyJetOnPlayerCarrier(carrierAc, slotIdx = 0) {
      const sc = (carrierAc.jetScale || 0.65) * (carrierAc.scale || 1.0);
      const mesh = this._buildCarrierJetMesh(sc, true);
      this.group.add(mesh);
      const pos = carrierAc.root.position;
      const deckLenW = (carrierAc.deckLen || 20) * (carrierAc.scale || 1);
      // Stagger along the flight deck queue so a constant line of jets launches one after another!
      const slotOffset = -deckLenW * (0.36 - (slotIdx % 3) * 0.09);
      this.jets.push({
        id: this._nextId++,
        mesh,
        homeType: "player_carrier",
        homeRef: carrierAc,
        fromCarrier: true,
        isFriendly: true,
        scale: sc,
        state: "deck_ready",
        stateTimer: 0.9 + slotIdx * 1.15,
        deckPos: slotOffset,
        x: pos.x,
        y: pos.y + (carrierAc.deckY * (carrierAc.scale || 1)) + 0.35 * sc,
        z: pos.z,
        yaw: carrierAc.yaw || 0,
        pitch: 0,
        speed: 0,
        dropTimer: 1.0,
      });
    }

    shootDownJet(jet, view3d) {
      const idx = this.jets.indexOf(jet);
      if (idx < 0) return;
      this.group.remove(jet.mesh);
      this.jets.splice(idx, 1);

      const cfgCoins = (DS.CONFIG && DS.CONFIG.coins) || {};
      const reward = jet.fromCarrier ? (cfgCoins.carrierWarJet || 150) : (cfgCoins.enemyPlane || 100);
      if (DS.coins) DS.coins.add(reward, jet.fromCarrier ? "Carrier War Jet Shot Down!" : "War Jet Shot Down!");
      if (view3d.warZones) {
        view3d.warZones._spawnExplosion(jet.x, jet.y, jet.z, 6.0, true, view3d, null);
        if (view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({
            type: "end",
            text: `🎯 SHOT DOWN ${jet.fromCarrier ? "CARRIER WAR JET" : "WAR JET"}! (+${reward} 🪙)`,
          });
        }
      }
    }

    update(dt, focus, view3d) {
      if (!focus || !view3d || !view3d.warZones || !view3d.warZones.enabled) return;
      const wars = view3d.warZones.wars || [];

      // Spawn enemy war jets on active Aircraft Carriers & War-Zone Airports!
      const enemyJetCount = this.jets.filter((j) => !j.isFriendly).length;
      this._spawnTimer -= dt;
      if (wars.length > 0 && this._spawnTimer <= 0 && enemyJetCount < 5) {
        this._spawnTimer = 4.0;
        if (view3d.warships) {
          for (const ship of view3d.warships.warships) {
            if (ship.kind === "carrier" && !ship.sinking) {
              const countOnShip = this.jets.filter((j) => j.homeRef === ship).length;
              if (countOnShip < 2) { this._spawnJetOnCarrier(ship); break; }
            }
          }
        }
        if (enemyJetCount < 4 && view3d.airports) {
          for (const ap of view3d.airports.airports.values()) {
            if (!ap.visible) continue;
            if (!view3d.warZones.getWarAtWorldXZ(ap.x, ap.z, view3d._tileSpan || 64)) continue;
            const countOnAp = this.jets.filter((j) => j.homeRef === ap).length;
            if (countOnAp < 1) { this._spawnJetOnAirport(ap, view3d); break; }
          }
        }
      }

      // Maintain a constant staggered line of 6 friendly Naval War Jets launching off Player Aircraft Carriers!
      this._playerLaunchTimer = (this._playerLaunchTimer || 0) - dt;
      if (this._playerLaunchTimer <= 0 && view3d.airports && view3d.airports.aircraft) {
        for (const ac of view3d.airports.aircraft) {
          if (!ac || !ac.isPlayerCarrier || !ac.root || !ac.root.visible) continue;
          const myJets = this.jets.filter((j) => j.homeRef === ac);
          if (myJets.length < 6) {
            this._spawnFriendlyJetOnPlayerCarrier(ac, myJets.length);
            this._playerLaunchTimer = 1.65;
            break;
          }
        }
      }

      const pPos = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;

      for (let i = this.jets.length - 1; i >= 0; i--) {
        const j = this.jets[i];
        const isPlayerHome = j.homeType === "player_carrier";
        const homeAlive =
          isPlayerHome
            ? Boolean(j.homeRef && j.homeRef.root && j.homeRef.root.visible && view3d.airports && view3d.airports.aircraft.includes(j.homeRef))
            : j.homeType === "carrier"
              ? Boolean(j.homeRef && !j.homeRef.sinking && view3d.warships && view3d.warships.warships.includes(j.homeRef))
              : Boolean(j.homeRef && view3d.airports && view3d.airports.airports.has(j.homeRef.key));

        if (!homeAlive && (j.state === "deck_ready" || j.state === "landing")) {
          this.group.remove(j.mesh);
          this.jets.splice(i, 1);
          continue;
        }

        const pMul = isPlayerHome ? (j.homeRef.scale || 1.0) : 1.0;
        const hx = homeAlive ? (isPlayerHome ? j.homeRef.root.position.x : j.homeRef.x) : focus.x;
        const hz = homeAlive ? (isPlayerHome ? j.homeRef.root.position.z : j.homeRef.z) : focus.z;
        const hy = homeAlive ? (isPlayerHome ? j.homeRef.root.position.y + j.homeRef.deckY * pMul : (j.homeType === "carrier" ? j.homeRef.y + j.homeRef.deckY : j.homeRef.y)) : 4.0;
        const hYaw = homeAlive ? (j.homeRef.yaw || 0) : j.yaw;
        const deckHalf = homeAlive ? (isPlayerHome ? j.homeRef.deckLen * pMul * 0.45 : (j.homeType === "carrier" ? j.homeRef.deckLen * 0.45 : 15.0 * (j.homeRef.apScale || 1))) : 14.0;

        if (j.state === "deck_ready") {
          // Sit cleanly on the moving Carrier catapult track / Airport runway
          j.yaw = hYaw;
          j.pitch = 0;
          j.x = hx + Math.sin(hYaw) * j.deckPos;
          j.z = hz + Math.cos(hYaw) * j.deckPos;
          j.y = hy + 0.35 * j.scale;
          j.stateTimer -= dt;
          if (j.stateTimer <= 0) {
            j.state = "takeoff";
            j.speed = 6.0;
          }
        } else if (j.state === "takeoff") {
          // Accelerate down the deck / runway, launch off the bow & climb!
          j.yaw = hYaw;
          j.speed = Math.min(44.0, j.speed + 24.0 * dt);
          j.deckPos += j.speed * dt;
          j.x = hx + Math.sin(hYaw) * j.deckPos;
          j.z = hz + Math.cos(hYaw) * j.deckPos;
          if (j.deckPos > deckHalf * 0.7) {
            j.pitch = Math.max(-0.34, j.pitch - 0.6 * dt);
            j.y += 14.0 * dt;
          } else {
            j.y = hy + 0.35 * j.scale;
          }
          if (j.y > hy + 18.0) {
            j.state = "attack";
            j.stateTimer = 14.0 + Math.random() * 6.0;
          }
        } else if (j.state === "attack") {
          // Fly attack sortie: friendly Carrier jets actively hunt enemies & earn YOU coins!
          j.stateTimer -= dt;
          let targetX = pPos ? pPos.x : hx;
          let targetZ = pPos ? pPos.z : hz;
          let targetY = pPos ? Math.max(hy + 16, pPos.y + 10) : hy + 20;

          if (j.isFriendly) {
            let bestDist = 180;
            const consider = (tx, ty, tz) => {
              const d = Math.hypot(tx - j.x, tz - j.z);
              if (d < bestDist) { bestDist = d; targetX = tx; targetZ = tz; targetY = Math.max(hy + 14, ty + 8); }
            };
            if (view3d.warZones && view3d.warZones.warplanes) {
              for (const wp of view3d.warZones.warplanes) consider(wp.mesh.position.x, wp.mesh.position.y, wp.mesh.position.z);
            }
            for (const other of this.jets) {
              if (!other.isFriendly) consider(other.x, other.y, other.z);
            }
            if (view3d.warships && view3d.warships.warships) {
              for (const s of view3d.warships.warships) if (!s.sinking) consider(s.x, s.y, s.z);
            }
            if (view3d.warObjectives && view3d.warObjectives.enemyTanks) {
              for (const t of view3d.warObjectives.enemyTanks) consider(t.x, t.y, t.z);
            }
            if (view3d.warObjectives && view3d.warObjectives.commandBases) {
              for (const b of view3d.warObjectives.commandBases.values()) if (b.spawned3D) consider(b.wx, b.wy, b.wz);
            }
          }

          const wantYaw = Math.atan2(targetX - j.x, targetZ - j.z);
          j.yaw += Math.sin(wantYaw - j.yaw) * Math.min(1, dt * 2.2);
          j.y += (targetY - j.y) * Math.min(1, dt * 1.5);
          j.pitch = 0;
          j.x += Math.sin(j.yaw) * 40.0 * dt;
          j.z += Math.cos(j.yaw) * 40.0 * dt;

          j.dropTimer -= dt;
          if (j.isFriendly) {
            if (j.dropTimer <= 0 && view3d.warZones) {
              j.dropTimer = 1.45;
              let attacked = false;
              if (view3d.warZones.warplanes && view3d.warZones.warplanes.length > 0) {
                const idx = view3d.warZones.warplanes.findIndex((wp) => Math.hypot(wp.mesh.position.x - j.x, wp.mesh.position.z - j.z) < 105);
                if (idx >= 0) {
                  const foe = view3d.warZones.warplanes[idx];
                  const fp = foe.mesh.position;
                  view3d.warZones.group.remove(foe.mesh);
                  view3d.warZones.warplanes.splice(idx, 1);
                  view3d.warZones._spawnExplosion(fp.x, fp.y, fp.z, 6.0, true, view3d, null);
                  if (DS.coins) DS.coins.add((DS.CONFIG && DS.CONFIG.coins && DS.CONFIG.coins.enemyPlane) || 100, "Your Carrier Jet Shot Down Enemy!");
                  attacked = true;
                }
              }
              if (!attacked) {
                const foeJet = this.jets.find((o) => !o.isFriendly && Math.hypot(o.x - j.x, o.z - j.z) < 105);
                if (foeJet) { this.shootDownJet(foeJet, view3d); attacked = true; }
              }
              if (!attacked && view3d.warships && view3d.warships.warships.length > 0) {
                const ship = view3d.warships.warships.find((s) => !s.sinking && Math.hypot(s.x - j.x, s.z - j.z) < 105);
                if (ship) { view3d.warships.hitWarship(ship, view3d); attacked = true; }
              }
              if (!attacked && view3d.warObjectives && view3d.warObjectives.enemyTanks.length > 0) {
                const tank = view3d.warObjectives.enemyTanks.find((t) => Math.hypot(t.x - j.x, t.z - j.z) < 105);
                if (tank) { view3d.warObjectives.hitEnemyTank(tank, view3d); attacked = true; }
              }
              if (!attacked && view3d.warObjectives && view3d.warObjectives.commandBases && view3d.warObjectives.hitCommandBase) {
                for (const base of view3d.warObjectives.commandBases.values()) {
                  if (base.spawned3D && Math.hypot(base.wx - j.x, base.wz - j.z) < 105) {
                    view3d.warObjectives.hitCommandBase(base, view3d);
                    break;
                  }
                }
              }
            }
          } else if (j.dropTimer <= 0 && view3d.warZones && wars.length > 0) {
            const pDist = pPos ? Math.hypot(pPos.x - j.x, pPos.z - j.z) : 999;
            j.dropTimer = pDist < 65 ? 1.5 + Math.random() * 0.9 : 2.4 + Math.random() * 1.8;
            view3d.warZones._dropBombFromWarplane({ mesh: j.mesh }, view3d);
          }
          if (j.stateTimer <= 0) {
            if (homeAlive) j.state = "approach";
            else { this.group.remove(j.mesh); this.jets.splice(i, 1); continue; }
          }
        } else if (j.state === "approach") {
          // Line up behind the moving Carrier / Airport runway and descend smoothly!
          const sternX = hx - Math.sin(hYaw) * (deckHalf * 0.9);
          const sternZ = hz - Math.cos(hYaw) * (deckHalf * 0.9);
          const dStern = Math.hypot(sternX - j.x, sternZ - j.z);
          const wantYaw = Math.atan2(sternX - j.x, sternZ - j.z);
          const diff = Math.atan2(Math.sin(wantYaw - j.yaw), Math.cos(wantYaw - j.yaw));
          j.yaw += Math.max(-3.6 * dt, Math.min(3.6 * dt, diff * 3.5 * dt));
          j.x += Math.sin(j.yaw) * 32.0 * dt;
          j.z += Math.cos(j.yaw) * 32.0 * dt;
          j.y += (hy + 2.2 - j.y) * Math.min(1, dt * 1.8);
          j.pitch = 0.14;
          if (dStern < 9.5) {
            j.state = "landing";
            j.deckPos = -deckHalf * 0.7;
            j.speed = 24.0;
          }
        } else if (j.state === "landing") {
          // Touch down on Carrier deck / Airport runway & catch arrestor wire!
          j.yaw = hYaw;
          j.pitch = 0;
          j.speed = Math.max(0, j.speed - 28.0 * dt);
          j.deckPos = Math.min(deckHalf * 0.25, j.deckPos + j.speed * dt);
          j.x = hx + Math.sin(hYaw) * j.deckPos;
          j.z = hz + Math.cos(hYaw) * j.deckPos;
          j.y = hy + 0.35 * j.scale;
          if (j.speed <= 0.5) {
            j.state = "deck_ready";
            j.deckPos = -deckHalf * 0.65;
            j.stateTimer = 3.0 + Math.random() * 2.0;
          }
        }

        j.mesh.position.set(j.x, j.y, j.z);
        j.mesh.rotation.y = j.yaw;
        j.mesh.rotation.x = j.pitch;
      }
    }
  }

  DS.WarAirbaseAI = WarAirbaseAI;
})(window);
