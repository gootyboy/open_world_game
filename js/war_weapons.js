/**
 * war_weapons.js
 * Player military weapon countermeasures (Q Homing Missiles / Tank Cannon, X Countermeasure Flares)
 * and extra war-zone weapon spawners (Tactical Sky Lasers, Artillery Mortars, Tracer Bursts)
 * attached to WarZoneManager.prototype to keep all files <= 1,000 lines.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  Object.assign(DS.WarZoneManager.prototype, {
    _spawnLaserStrike(focus, view3d) {
      const THREE = global.THREE;
      if (this.lasers.length >= 3) return;
      const { tx, ty, tz } = this._pickTargetNearFocus(focus, view3d, 0.07);
      const beam = new THREE.Mesh(
        this._laserGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff1e56,
          transparent: true,
          opacity: 0.35,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        })
      );
      beam.position.set(tx, ty + 70, tz);
      beam.scale.set(0.18, 1, 0.18);
      this.group.add(beam);

      const ring = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xff1e56, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.position.set(tx, ty + 0.36, tz);
      this.group.add(ring);

      this.lasers.push({ beam, ring, tx, ty, tz, phase: 0, fired: false, chargeTime: 0.95, totalTime: 1.75 });
    },

    _spawnArtilleryMortar(focus, view3d) {
      const THREE = global.THREE;
      if (this.mortars.length >= 8) return;
      const { tx, ty, tz } = this._pickTargetNearFocus(focus, view3d, 0.05);
      const fromAng = Math.random() * Math.PI * 2;
      const dist = 42.0 + Math.random() * 24.0;
      const sx = tx + Math.cos(fromAng) * dist;
      const sz = tz + Math.sin(fromAng) * dist;
      const sy = ty + 2.0;

      const mesh = new THREE.Mesh(
        this._sphereGeo,
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      mesh.scale.setScalar(0.55);
      mesh.position.set(sx, sy, sz);
      this.group.add(mesh);

      const ring = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.position.set(tx, ty + 0.32, tz);
      this.group.add(ring);

      const flightTime = 1.65 + Math.random() * 0.65;
      const gAcc = 32.0;
      this.mortars.push({
        mesh, ring, tx, ty, tz,
        vx: (tx - sx) / flightTime,
        vz: (tz - sz) / flightTime,
        vy: (ty - sy + 0.5 * gAcc * flightTime * flightTime) / flightTime,
        gAcc,
        life: flightTime,
      });
    },

    _spawnTracerBurst(focus) {
      const THREE = global.THREE;
      if (this.tracers.length >= 18) return;
      const ang = Math.random() * Math.PI * 2;
      const r = 12.0 + Math.random() * 26.0;
      const sx = focus.x + Math.cos(ang) * r;
      const sz = focus.z + Math.sin(ang) * r;
      const sy = focus.y + 1.5 + Math.random() * 4.0;
      const dirAng = ang + Math.PI + (Math.random() - 0.5) * 1.4;
      const pitch = 0.25 + Math.random() * 0.55;
      const speed = 68.0;

      const mesh = new THREE.Mesh(
        this._tracerGeo,
        new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xfef08a : 0xff4444 })
      );
      mesh.position.set(sx, sy, sz);
      const vx = Math.cos(dirAng) * Math.cos(pitch) * speed;
      const vy = Math.sin(pitch) * speed;
      const vz = Math.sin(dirAng) * Math.cos(pitch) * speed;
      mesh.lookAt(sx + vx, sy + vy, sz + vz);
      this.group.add(mesh);
      this.tracers.push({ mesh, vx, vy, vz, life: 0.9 + Math.random() * 0.5 });
    },

    firePlayerWeapon(px, py, pz, dx, dy, dz, vehType, view3d, sourceVeh) {
      const THREE = global.THREE;
      // Pure manual forward aim along (dx, dy, dz) — NO auto-aim or lock-on!
      const dLen = Math.hypot(dx, dy, dz) || 1;
      const ndx = dx / dLen, ndy = dy / dLen, ndz = dz / dLen;

      const ac = sourceVeh || (view3d && view3d._activeAircraft);
      const isLaserTank = vehType === "laser_tank" || Boolean(ac && ac.kind === "laser_tank");
      const shotCol = (ac && ac.weaponColor) || (vehType === "tank" ? 0xfacc15 : 0x38bdf8);
      const dmgMult = (ac && ac.weaponDamageMult) || 1;
      const sc = ac ? Math.max(0.25, ac.scale || 1) : 1;
      const carrierSpd = ac ? Math.max(0, ac.speed || 0) : 0;
      const noseOffset = ac ? Math.max(2.6, 5.2 * sc) : 1.5;
      const sx0 = px + ndx * noseOffset;
      const sy0 = py + ndy * noseOffset;
      const sz0 = pz + ndz * noseOffset;
      if (isLaserTank) {
        // Full-length solid Crimson Laser Cylinder firing straight out of the Omega Laser Tank cannon!
        const beamLen = 72;
        const beamR = Math.max(0.55, 1.45 * (ac.scale || 1));
        const beamGeo = new THREE.CylinderGeometry(beamR, beamR, beamLen, 16);
        beamGeo.rotateX(Math.PI / 2);
        beamGeo.translate(0, 0, beamLen * 0.5);
        const beamMesh = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false }));
        beamMesh.position.set(sx0, sy0, sz0);
        beamMesh.lookAt(sx0 + ndx * 40, sy0 + ndy * 40, sz0 + ndz * 40);
        this.group.add(beamMesh);
        this.tracers.push({ mesh: beamMesh, vx: 0, vy: 0, vz: 0, life: 0.36 });
        if (DS.bossManager && DS.bossManager._carveLaserDestruction) {
          DS.bossManager._carveLaserDestruction({ wx: sx0, wz: sz0 }, ndx, ndz, beamR + 2.2, view3d);
        }
      } else {
        const shot = new THREE.Mesh(
          this._missileGeo,
          new THREE.MeshBasicMaterial({ color: shotCol, fog: false })
        );
        shot.scale.set(0.32 * sc, 0.32 * sc, 1.65 * sc);
        shot.position.set(sx0, sy0, sz0);
        const spd = Math.max(220.0, carrierSpd * 2.2 + 180.0);
        shot.lookAt(sx0 + ndx * 40, sy0 + ndy * 40, sz0 + ndz * 40);
        this.group.add(shot);
        this.tracers.push({ mesh: shot, vx: ndx * spd, vy: ndy * spd, vz: ndz * spd, life: 0.65 });
      }

      if (!view3d) return;

      // Ray-march strictly along your manual forward aim vector up to 90 units
      let hitX = px + ndx * 70;
      let hitY = py + ndy * 70;
      let hitZ = pz + ndz * 70;
      let hitAny = false;

      for (let dist = 3; dist <= 90; dist += 2.0) {
        const sx = px + ndx * dist;
        const sy = py + ndy * dist;
        const sz = pz + ndz * dist;

        // 1. Enemy Fighter Jets in front of aim
        for (let i = 0; i < this.warplanes.length; i++) {
          const j = this.warplanes[i];
          const jp = j.mesh.position;
          if (Math.hypot(jp.x - sx, jp.y - sy, jp.z - sz) < 4.8) {
            this.group.remove(j.mesh);
            this.warplanes.splice(i, 1);
            this._spawnExplosion(jp.x, jp.y, jp.z, 6.5, true, view3d, "player_shot");
            const pts = (DS.CONFIG && DS.CONFIG.coins && DS.CONFIG.coins.enemyPlane) || 100;
            if (DS.coins) DS.coins.add(pts, "Enemy Fighter Jet Shot Down!");
            if (this.onWarAlert) this.onWarAlert({ type: "end", text: `🎯 SPLASH ONE! Shot down Enemy Fighter Jet (+${pts} 🪙)` });
            return;
          }
        }

        // 1.5. Wasteland Guardian Drones & Blastable Concrete Rubble Barricades
        if (DS.wastelandHazards) {
          if (DS.wastelandHazards.hitDroneAt(sx, sy, sz, 2.4, view3d)) return;
          if (DS.wastelandHazards.hitRubbleAt(sx, sz, 2.2, view3d)) return;
        }

        // 2. Enemy Carrier War Jets in front of aim (skip friendly jets!)
        if (view3d.warAirbase) {
          for (const jet of view3d.warAirbase.jets) {
            if (jet.isFriendly) continue;
            if (Math.hypot(jet.x - sx, jet.y - sy, jet.z - sz) < 4.8) {
              view3d.warAirbase.shootDownJet(jet, view3d);
              return;
            }
          }
        }

        // 3. Enemy Warships (Destroyers & Aircraft Carriers) in front of aim
        if (view3d.warships) {
          for (const ship of view3d.warships.warships) {
            if (ship.sinking) continue;
            const shipR = ship.kind === "carrier" ? 9.5 : 5.5;
            if (Math.hypot(ship.x - sx, ship.z - sz) < shipR && Math.abs(sy - (ship.y + ship.deckY * 0.5)) < 6.0) {
              for (let k = 0; k < dmgMult && !ship.sinking; k++) view3d.warships.hitWarship(ship, view3d);
              return;
            }
          }
        }

        // 4. Enemy Tanks, Command Bases / Supreme HQ, Country War Home Bases & Bosses in front of aim
        if (DS.bossManager && DS.bossManager.hitBossAt(sx, sy, sz, 2.5, dmgMult, view3d)) return;
        if (DS.countryBattle && DS.countryBattle.active && DS.countryBattle.hitAt(sx, sy, sz, 2.5, view3d)) return;
        if (view3d.warObjectives) {
          for (const t of view3d.warObjectives.enemyTanks) {
            if (Math.hypot(t.x - sx, t.z - sz) < 3.6 && Math.abs(sy - (t.y + 0.8)) < 3.2) {
              for (let k = 0; k < dmgMult && view3d.warObjectives.enemyTanks.includes(t); k++) view3d.warObjectives.hitEnemyTank(t, view3d);
              return;
            }
          }
          for (const b of view3d.warObjectives.commandBases.values()) {
            if (!b.spawned3D) continue;
            if (Math.hypot(b.wx - sx, b.wz - sz) < 6.0 && Math.abs(sy - (b.wy + 2.0)) < 5.5) {
              for (let k = 0; k < dmgMult && view3d.warObjectives.commandBases.has(b.warId); k++) view3d.warObjectives.hitCommandBase(b, view3d);
              return;
            }
          }
        }

        // 5. City Buildings in front of aim
        if (view3d.cities && view3d.cities.cities) {
          for (const city of view3d.cities.cities.values()) {
            if (Math.hypot(sx - city.x, sz - city.z) > (city.boundRadius || 60)) continue;
            for (const b of city.buildings) {
              if (b.falling) continue;
              if (Math.abs(sx - b.x) < b.halfW + 1.4 && Math.abs(sz - b.z) < b.halfD + 1.4 && sy <= b.topY + 1.5) {
                hitX = b.x; hitY = Math.max(b.y + 1.0, sy); hitZ = b.z; hitAny = true; break;
              }
            }
            if (hitAny) break;
          }
        }

        // 6. Iconic World Landmarks in front of aim
        if (!hitAny && view3d.landmarks && view3d.landmarks.landmarks) {
          for (const lm of view3d.landmarks.landmarks.values()) {
            if (lm.toppling) continue;
            if (Math.hypot(sx - lm.x, sz - lm.z) < (lm.colliderRadius || 4.0) + 2.0 && sy <= (lm.topY || lm.y + 22)) {
              hitX = lm.x; hitY = Math.max(lm.y + 1.5, sy); hitZ = lm.z; hitAny = true; break;
            }
          }
        }

        // 7. Terrain ground impact
        if (!hitAny && view3d.sampleWorldHeight) {
          const gy = view3d.sampleWorldHeight(sx, sz);
          if (gy !== null && sy <= gy + 0.6) {
            hitX = sx; hitY = gy + 0.3; hitZ = sz; hitAny = true;
          }
        }
        if (hitAny) break;
      }

      if (hitAny) {
        this._spawnExplosion(hitX, hitY, hitZ, 6.0, false, view3d, "player_shot");
      }
    },

    deployPlayerFlares(px, py, pz) {
      const THREE = global.THREE;
      for (let i = 0; i < 6; i++) {
        const flare = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }));
        flare.position.set(px + (Math.random() - 0.5) * 2.5, py - 0.5, pz + (Math.random() - 0.5) * 2.5);
        flare.scale.setScalar(0.55);
        this.group.add(flare);
        this.explosions.push({ mesh: flare, kind: "smoke", vy: -4.0, life: 1.4, maxLife: 1.4, maxScale: 1.1 });
      }
      let decoyed = 0;
      for (let i = this.missiles.length - 1; i >= 0; i--) {
        if (this.missiles[i].homing) {
          this.group.remove(this.missiles[i].mesh);
          this.missiles.splice(i, 1);
          decoyed++;
        }
      }
      if (decoyed > 0 && this.onWarAlert) {
        this.onWarAlert({ type: "end", text: `✨ FLARES DEPLOYED! Deflected ${decoyed} enemy homing rocket(s)!` });
      }
    },
  });
})(window);
