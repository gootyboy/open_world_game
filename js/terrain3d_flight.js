/**
 * terrain3d_flight.js
 * Flight Mode extension for Terrain3DView: boarding/exiting Airplanes & Helicopters,
 * realistic takeoff, banking, VTOL hover, landing anywhere (or at another airport),
 * and 3rd-person + 1st-person cockpit camera.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  Object.assign(DS.Terrain3DView.prototype, {
    /**
     * Enters the nearest parked Airplane or Helicopter, or exits when landed on the ground.
     */
    tryToggleAircraft() {
      if (this.playModeState !== "playing" || !this.airports) return;
      const s = this._playerScale || 0.1575;

      // If already flying/sailing -> attempt to exit
      if (this._activeAircraft) {
        const ac = this._activeAircraft;
        const isSurfaceShip = Boolean(ac.isWaterVehicle && !ac.canDive);
        const speedLimit = isSurfaceShip ? 9.0 * ac.scale : (ac.type === "airplane" ? 6.5 * ac.scale : 4.5 * ac.scale);
        if ((!ac.onGround && !isSurfaceShip) || Math.abs(ac.speed) > speedLimit) {
          if (this.onFlightToast) {
            this.onFlightToast(
              ac.canDive
                ? `Surface and slow down before exiting the ${ac.label}.`
                : `Slow down before exiting the ${ac.label}.`
            );
          }
          return;
        }

        // Step out cleanly right beside the cockpit / ship hull (wide clearance for Aircraft Carriers!)
        const sideOffset =
          ac.type === "carrier_player" ? 6.8 * ac.scale
            : ac.type === "destroyer_player" ? 4.5 * ac.scale
              : ac.type === "cargo_ship" ? 3.8 * ac.scale
                : 2.4 * ac.scale;
        const sideX = Math.cos(ac.yaw) * sideOffset;
        const sideZ = -Math.sin(ac.yaw) * sideOffset;
        const exitX = ac.root.position.x + sideX;
        const exitZ = ac.root.position.z + sideZ;
        const exitY = this.sampleRenderedSurfaceY(exitX, exitZ);
        this._playerPos.set(exitX, exitY !== null ? exitY : ac.root.position.y, exitZ);
        this._playerYaw = ac.yaw;
        if (ac.setFirstPersonView) ac.setFirstPersonView(false);
        ac.periscopeActive = false;
        if (this.onPeriscopeUpdate) this.onPeriscopeUpdate(null);
        if (isSurfaceShip) ac.speed = 0;
        ac.speedFrozen = false;
        // High-Stakes Wasteland Rule: exiting a normal (non-radiation-immune) vehicle inside a wasteland destroys it forever!
        const lostInWasteland = Boolean(this.nukes && this.nukes._inRadiation && !ac.radiationImmune);
        if (lostInWasteland) {
          const invKind = ac.configKind || ac.type;
          if (DS.inventory) DS.inventory.removeOne(invKind);
          if (this.airports) this.airports.spawnCrashDebris(ac, false);
          if (this.warZones && this.warZones.onWarAlert) {
            this.warZones.onWarAlert({ type: "hit", text: `☢️ VEHICLE LOST IN FALLOUT! Your ${ac.label} was destroyed in the wasteland!` });
          }
        }
        this._activeAircraft = null;
        this._inAir = false;
        this._raftState = "none";
        this._ropeState = "none";
        if (this.player) {
          this.player.root.visible = true;
          if (this.player.pelvis) this.player.pelvis.visible = !this._firstPerson;
        }
        this._setFlightPrompt("");
        if (this.onFlightSpeedUpdate) this.onFlightSpeedUpdate(null);
        if (this.onFlightToast) {
          this.onFlightToast(`Exited ${ac.label}. Press E near it anytime to fly again!`);
        }
        return;
      }

      // On foot -> first check if near/on an Enemy Warship to CAPTURE (hijack) it!
      const interactDist = Math.max(3.6, 16.0 * s);
      const enemyShip = this.findNearbyEnemyWarship
        ? this.findNearbyEnemyWarship(this._playerPos.x, this._playerPos.y, this._playerPos.z, interactDist + 2.5)
        : null;
      if (enemyShip && this.captureEnemyWarship && this.captureEnemyWarship(enemyShip)) {
        return;
      }

      // Otherwise check if standing near any friendly Airplane, Helicopter, Boat, or Warship
      const nearest = this.airports.findNearestAircraft(
        this._playerPos.x,
        this._playerPos.y,
        this._playerPos.z,
        interactDist
      );
      if (!nearest) return;

      this._activeAircraft = nearest;
      nearest.movedByPlayer = true;
      this._flightStartAirport = this.airports.findAirportAt(nearest.root.position.x, nearest.root.position.z);
      this._flightWasAirborne = false;
      this._inAir = false;
      this._raftState = "none";
      this._ropeState = "none";
      this._camYawOffset = 0;
      this._fpPitch = 0;
      if (this.player) {
        this.player.root.visible = false;
        this.player.rope.hide();
      }
      if (this.onFlightToast) {
        if (nearest.type === "airplane") {
          this.onFlightToast("Boarded Airplane! W/↑ Throttle · Space Climb/Takeoff · Shift Descend · A/D Bank · E Exit");
        } else {
          this.onFlightToast("Boarded Helicopter! Space Lift Off · Shift Descend · W/S Fly · A/D Turn · E Exit");
        }
      }
    },

    toggleSpeedFreeze() {
      const ac = this._activeAircraft;
      if (!ac) return;
      ac.speedFrozen = !ac.speedFrozen;
      if (ac.speedFrozen) {
        ac.frozenSpeed = ac.speed;
      }
    },

    fireMilitaryWeapon() {
      const ac = this._activeAircraft;
      if (!ac || !this.warZones) return;
      if (DS.bossManager && DS.bossManager.alien && DS.bossManager.alien.isPlayerEmpJammed()) return;
      const fwdX = Math.sin(ac.yaw);
      const fwdZ = Math.cos(ac.yaw);
      if (ac.isMilitary) {
        const pos = ac.root.position;
        const fwdY = ac.type === "tank" ? 0.14 : -Math.sin(ac.pitch || 0);
        this.warZones.firePlayerWeapon(pos.x, pos.y + 0.8 * ac.scale, pos.z, fwdX, fwdY, fwdZ, ac.type, this);
        if (ac.isKrakenSub && DS.bossManager && DS.bossManager.krakenSub) {
          DS.bossManager.krakenSub.fireAntiAirVolley(ac, this);
        }
      }
      // Also fire any docked land vehicle's cannon/laser on a warship deck!
      const deckMgr = DS.bossManager && DS.bossManager.warshipDeck;
      if (deckMgr && deckMgr.getDockedVehicles) {
        for (const lv of deckMgr.getDockedVehicles(ac)) {
          if (!lv || !lv.isMilitary || !lv.root) continue;
          const lp = lv.root.position;
          const lvType = lv.kind || lv.type || "tank";
          this.warZones.firePlayerWeapon(lp.x, lp.y + 1.1 * (lv.scale || 1), lp.z, fwdX, 0.08, fwdZ, lvType, this, lv);
        }
      }
    },

    deployMilitaryFlares() {
      const ac = this._activeAircraft;
      if (!ac || !ac.isMilitary || ac.type === "tank" || !this.warZones) return;
      const pos = ac.root.position;
      this.warZones.deployPlayerFlares(pos.x, pos.y, pos.z);
    },

    _setFlightPrompt(text) {
      if (this._lastFlightPrompt === text) return;
      this._lastFlightPrompt = text;
      if (this.onFlightPrompt) this.onFlightPrompt(text);
    },

    _checkNearbyAircraftPrompt() {
      if (!this.airports || this.playModeState !== "playing" || this._activeAircraft) return;
      const s = this._playerScale || 0.1575;
      const interactDist = Math.max(3.6, 16.0 * s);
      const enemyShip = this.findNearbyEnemyWarship
        ? this.findNearbyEnemyWarship(this._playerPos.x, this._playerPos.y, this._playerPos.z, interactDist + 2.5)
        : null;
      if (enemyShip) {
        this._setFlightPrompt(`⚓ Press E to CAPTURE ${enemyShip.label}!`);
        return;
      }
      const nearest = this.airports.findNearestAircraft(
        this._playerPos.x,
        this._playerPos.y,
        this._playerPos.z,
        interactDist
      );
      if (nearest) {
        this._setFlightPrompt(`Press E to board ${nearest.label}`);
      } else {
        this._setFlightPrompt("");
      }
    },

    /**
     * Per-frame flight physics & camera for Airplane and Helicopter.
     */
    _updateFlightMode(dt) {
      const ac = this._activeAircraft;
      if (!ac) return;
      if (DS.alienLiftoff && DS.alienLiftoff.active) return;

      const keys = this._playKeys;
      const sc = ac.scale;
      const climbInput = (keys.jump ? 1 : 0) - (keys.shift ? 1 : 0);
      const fwdInput = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
      const revInput = Boolean(keys.reverse);
      const turnInput = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);

      const pos = ac.root.position;
      const onAirport = this.airports ? this.airports.findAirportAt(pos.x, pos.z) : null;
      const onHelipad = this.airports ? this.airports.findHelipadAt(pos.x, pos.z) : null;
      const surfY = this.sampleRenderedSurfaceY(pos.x, pos.z);
      const validLandingPad = ac.type === "airplane" ? onAirport : onHelipad;
      const floorY = validLandingPad
        ? Math.max(validLandingPad.y, surfY !== null ? surfY : validLandingPad.y)
        : surfY !== null
          ? surfY
          : 0;

      const isRealWorld = Boolean(this._heightData && this._heightData.biomeObj && this._heightData.biomeObj.isRealWorld);

      if (ac.isWaterVehicle && this._updateWaterVehicle) {
        this._updateWaterVehicle(dt, ac, keys, isRealWorld);
        return;
      }

      const isGroundVeh = ac.type === "car" || ac.type === "tank";
      const isPlaneVeh = ac.type === "airplane" || ac.type === "fighter";

      if (isGroundVeh) {
        // --- 3D CAR & ARMORED / TITAN TANK GROUND DRIVING PHYSICS ---
        const isTank = ac.type === "tank";
        const spdKey = ac.configKind || (isTank ? (ac.isHyper ? "hyper_tank" : "tank") : "car");
        const cfgSpd = DS.CONFIG && DS.CONFIG.speeds && DS.CONFIG.speeds[spdKey];
        const maxSpeed = (cfgSpd ? (isRealWorld ? cfgSpd.realWorld : cfgSpd.mix) : (isTank ? (ac.isHyper ? (isRealWorld ? 50.0 : 26.0) : (isRealWorld ? 24.0 : 14.0)) : (isRealWorld ? 34.0 : 18.0))) * sc;
        const maxRev = (isRealWorld ? 14.0 : 8.0) * sc;
        const accel = (isRealWorld ? 16.0 : 11.0) * sc;
        const brakeDecel = (isRealWorld ? 28.0 : 18.0) * sc;

        if ((fwdInput !== 0 || revInput) && ac.speedFrozen) {
          ac.speedFrozen = false;
        }

        if (ac.speedFrozen) {
          ac.speed = ac.frozenSpeed || 0;
        } else if (revInput) {
          ac.speed = Math.max(-maxRev, ac.speed - accel * 0.85 * dt);
        } else if (fwdInput > 0) {
          ac.speed = Math.min(maxSpeed, ac.speed + accel * dt);
        } else if (fwdInput < 0) {
          if (ac.speed > 0.2 * sc) {
            ac.speed = Math.max(0, ac.speed - brakeDecel * dt);
          } else {
            ac.speed = Math.max(-maxRev, ac.speed - accel * 0.75 * dt);
          }
        } else {
          ac.speed *= Math.exp(-1.6 * dt);
          if (Math.abs(ac.speed) < 0.08 * sc) ac.speed = 0;
        }

        const steerSign = ac.speed < -0.1 ? -1 : 1;
        const steerScale = Math.min(1, Math.abs(ac.speed) / Math.max(0.1, 4.5 * sc));
        ac.steerAngle = turnInput * 0.65;
        ac.yaw += turnInput * 2.1 * steerScale * steerSign * dt;

        const fwdX = Math.sin(ac.yaw);
        const fwdZ = Math.cos(ac.yaw);
        const nextX = pos.x + fwdX * ac.speed * dt;
        const nextZ = pos.z + fwdZ * ac.speed * dt;

        // Prevent driving into deep ocean/water/lava (stop smoothly at the shoreline!)
        const nextOnPad = this.airports ? this.airports.findPadSurfaceAt(nextX, nextZ) : null;
        const nextFluid = this.sampleFluidInfo(nextX, nextZ);
        if (!nextOnPad && nextFluid.inFluid) {
          ac.speed = 0;
          ac.speedFrozen = false;
        } else {
          pos.x = nextX;
          pos.z = nextZ;
          if (this.resolveSolidCollisions && this.resolveSolidCollisions(pos, 1.35 * sc, ac)) {
            ac.speed *= 0.25;
            ac.speedFrozen = false;
          }
        }

        const curPad = this.airports ? this.airports.findPadSurfaceAt(pos.x, pos.z) : null;
        const curSurf = this.sampleRenderedSurfaceY(pos.x, pos.z);
        // When on a solid Airport / Parking Lot / Helipad slab, sit flat on concrete (never bob with waves underneath!)
        const groundY = curPad
          ? curPad.y
          : curSurf !== null
            ? curSurf
            : pos.y;
        pos.y = groundY;
        ac.velY = 0;
        ac.onGround = true;

        // Match terrain slope smoothly (pitch & roll)
        const probe = 1.2 * sc;
        const hF = this.sampleRenderedSurfaceY(pos.x + fwdX * probe, pos.z + fwdZ * probe);
        const hB = this.sampleRenderedSurfaceY(pos.x - fwdX * probe, pos.z - fwdZ * probe);
        const targetPitch = !curPad && hF !== null && hB !== null ? Math.atan2(hB - hF, probe * 2) : 0;
        ac.pitch += (Math.max(-0.48, Math.min(0.48, targetPitch)) - ac.pitch) * Math.min(1, dt * 8.0);
        ac.roll += (-turnInput * steerScale * 0.08 - ac.roll) * Math.min(1, dt * 8.0);
      } else if (isPlaneVeh) {
        // --- PROGRESSIVE ACCELERATION AIRPLANE, SUPERSONIC & HYPERSONIC FIGHTER JET PHYSICS ---
        const isFighter = ac.type === "fighter";
        const fKey = ac.configKind || (isFighter ? (ac.isHyper ? "hyper_fighter" : "fighter") : "airplane");
        const fCfg = DS.CONFIG && DS.CONFIG.speeds && DS.CONFIG.speeds[fKey];
        const maxSpeed = (fCfg ? (isRealWorld ? fCfg.realWorld : fCfg.mix) : (isFighter ? (ac.isHyper ? (isRealWorld ? 675.0 : 260.0) : (isRealWorld ? 390.0 : 155.0)) : (isRealWorld ? 240.0 : 96.0))) * sc;
        const takeoffSpeed = (isFighter ? 14.0 : 20.0) * sc;

        // Pressing Up/Down (W/S) or Reverse (R) immediately removes Speed Freeze!
        if ((fwdInput !== 0 || revInput) && ac.speedFrozen) {
          ac.speedFrozen = false;
        }

        if (ac.speedFrozen) {
          ac.speed = ac.frozenSpeed || 0;
          ac.throttle = Math.max(0, Math.min(1, Math.abs(ac.speed) / Math.max(1e-4, maxSpeed)));
        } else if (revInput && ac.onGround) {
          // Smooth reverse thrust / pushback on the ground only (backing out of terminal gates / runway!)
          const maxRev = -18.0 * sc;
          const revAccel = 42.0 * sc;
          ac.speed = Math.max(maxRev, ac.speed - revAccel * dt);
          ac.throttle = Math.max(0, Math.min(1, Math.abs(ac.speed) / Math.max(1e-4, maxSpeed)));
        } else if (fwdInput > 0) {
          // Smooth progressive engine spool-up (slower at low speed on runway, faster at cruise)
          const spoolRate = ac.onGround ? 0.32 : 0.42;
          ac.throttle = Math.min(1.0, ac.throttle + dt * spoolRate);
          const accel = ((ac.onGround ? 18.0 : 34.0) + ac.throttle * (isRealWorld ? 65.0 : 28.0)) * sc;
          ac.speed = Math.min(maxSpeed, ac.speed + accel * dt);
        } else if (fwdInput < 0) {
          // Crisp airbrakes in flight & strong wheel brakes on the runway for effortless landings!
          ac.throttle = Math.max(0.0, ac.throttle - dt * 1.6);
          const decel = (ac.onGround ? 72.0 : (isRealWorld ? 95.0 : 48.0)) * sc;
          if (ac.speed > 0) {
            ac.speed = Math.max(0, ac.speed - decel * dt);
          } else {
            ac.speed = Math.min(0, ac.speed + decel * dt);
          }
          if (ac.onGround && Math.abs(ac.speed) < 1.2 * sc) {
            ac.speed = 0;
            ac.throttle = 0;
          }
        } else {
          // Gentle natural aerodynamic drag / rolling friction when coasting
          const drag = ac.onGround ? 0.65 : 0.14;
          ac.speed *= Math.exp(-drag * dt);
          if (Math.abs(ac.speed) < 0.05 * sc) ac.speed = 0;
          ac.throttle = Math.max(0, Math.min(1, Math.abs(ac.speed) / Math.max(1e-4, maxSpeed)));
        }

        // Planes can never fly backwards in mid-air
        if (!ac.onGround && ac.speed < 0) ac.speed = 0;

        // Steering on runway (supports reversing!) & smooth banked turns in the air
        const steerSign = ac.speed < -0.1 ? -1 : 1;
        const turnRate = ac.onGround ? 1.15 * Math.min(1, Math.abs(ac.speed) / (6.0 * sc)) * steerSign : 1.38;
        ac.yaw += turnInput * turnRate * dt;

        const targetRoll = ac.onGround ? 0 : -turnInput * 0.62;
        ac.roll += (targetRoll - ac.roll) * Math.min(1, dt * 5.0);

        // Pitch & climb / gentle descent for easy runway alignment
        let targetPitch = 0;
        if (ac.onGround) {
          if (climbInput > 0 && (ac.canHoverVtol || ac.speed >= takeoffSpeed)) {
            ac.onGround = false;
            ac.velY = (ac.canHoverVtol ? 14.0 : 8.5) * sc;
            targetPitch = ac.canHoverVtol ? -0.10 : -0.24;
          }
        } else {
          targetPitch = -climbInput * (ac.canHoverVtol ? 0.22 : 0.34);
          const liftVel = climbInput * (ac.canHoverVtol ? 28.0 : 21.0) * sc;
          const stallSink = !ac.canHoverVtol && ac.speed < takeoffSpeed * 0.65 ? -6.5 * sc : 0;
          ac.velY += (liftVel + stallSink - ac.velY) * Math.min(1, dt * 4.2);
        }
        ac.pitch += (targetPitch - ac.pitch) * Math.min(1, dt * 4.8);

        const fwdX = Math.sin(ac.yaw);
        const fwdZ = Math.cos(ac.yaw);
        pos.x += fwdX * ac.speed * dt;
        pos.z += fwdZ * ac.speed * dt;
        pos.y += ac.velY * dt;

        // Forward nose mountain-cliff collision check (never push the plane up over mountains!)
        const noseY = this.sampleRenderedSurfaceY(pos.x + fwdX * 1.9 * sc, pos.z + fwdZ * 1.9 * sc);
        const nowOnAirport = this.airports ? this.airports.findAirportAt(pos.x, pos.z) : null;
        const onCarrierDeck = this.findCarrierDeckAt ? this.findCarrierDeckAt(pos.x, pos.z, true) : null;
        const nowSurfY = this.sampleRenderedSurfaceY(pos.x, pos.z);
        let nowFloorY = nowOnAirport
          ? Math.max(nowOnAirport.y, nowSurfY !== null ? nowSurfY : nowOnAirport.y)
          : nowSurfY !== null
            ? nowSurfY
            : 0;
        if (onCarrierDeck && onCarrierDeck.y > nowFloorY) nowFloorY = onCarrierDeck.y;

        const canLandHere = Boolean(nowOnAirport || onCarrierDeck) || (ac.type === "fighter" && !this.sampleFluidInfo(pos.x, pos.z).inFluid);
        if (!canLandHere && ((noseY !== null && pos.y < noseY - 0.12 * sc) || pos.y <= nowFloorY)) {
          this._triggerAircraftCrash(ac);
          return;
        }

        if (canLandHere && pos.y <= nowFloorY) {
          const wasAir = !ac.onGround;
          pos.y = nowFloorY;
          ac.velY = 0;
          ac.onGround = true;
          ac.pitch *= Math.max(0, 1 - dt * 10);
          ac.roll *= Math.max(0, 1 - dt * 10);
          if (wasAir && this._flightWasAirborne) {
            // Smooth wheel-braking / carrier arrestor-wire assist on touchdown!
            ac.speedFrozen = false;
            ac.speed *= onCarrierDeck ? 0.35 : 0.72;
            ac.throttle *= 0.35;
            this._onAircraftLanded(ac);
          }
        } else if (pos.y > nowFloorY + 1.4 * sc) {
          this._flightWasAirborne = true;
        }
      } else {
        // --- HELICOPTER, STEALTH ATTACK & HYPER ATTACK COPTER VTOL PHYSICS ---
        const isAttackHeli = ac.type === "attack_heli";
        const maxHoriz = (isAttackHeli ? (ac.isHyper ? (isRealWorld ? 175.0 : 75.0) : (isRealWorld ? 92.0 : 42.0)) : (isRealWorld ? 58.0 : 26.0)) * sc;
        const maxVert = (isAttackHeli ? (ac.isHyper ? (isRealWorld ? 30.0 : 20.0) : (isRealWorld ? 22.0 : 15.0)) : (isRealWorld ? 15.0 : 11.5)) * sc;

        ac.yaw += turnInput * 1.45 * dt;
        const fwdX = Math.sin(ac.yaw);
        const fwdZ = Math.cos(ac.yaw);

        // Smooth gradual collective climb & descent
        const targetVy = climbInput * maxVert;
        ac.velY += (targetVy - ac.velY) * Math.min(1, dt * 1.85);
        if (ac.onGround && climbInput > 0) {
          ac.onGround = false;
        }

        // Pressing Up/Down (W/S) or Reverse (R) immediately removes Speed Freeze!
        const heliMoveInput = revInput ? -1 : fwdInput;
        if (heliMoveInput !== 0 && ac.speedFrozen) {
          ac.speedFrozen = false;
        }

        // Smooth gradual horizontal acceleration & gentle deceleration into hover (or cruise lock!)
        if (ac.speedFrozen && !ac.onGround) {
          const fs = ac.frozenSpeed || 0;
          ac.velX = fwdX * fs;
          ac.velZ = fwdZ * fs;
          ac.speed = fs;
        } else {
          const targetHoriz = ac.onGround ? 0 : heliMoveInput * (revInput ? maxHoriz * 0.6 : maxHoriz);
          const horizRate = heliMoveInput !== 0 ? 1.05 : 1.25;
          const damp = Math.min(1, dt * horizRate);
          ac.velX += (fwdX * targetHoriz - ac.velX) * damp;
          ac.velZ += (fwdZ * targetHoriz - ac.velZ) * damp;
          ac.speed = Math.hypot(ac.velX, ac.velZ);
        }

        const targetPitch = ac.onGround ? 0 : heliMoveInput * 0.24;
        const targetRoll = ac.onGround ? 0 : -turnInput * 0.22;
        ac.pitch += (targetPitch - ac.pitch) * Math.min(1, dt * 3.2);
        ac.roll += (targetRoll - ac.roll) * Math.min(1, dt * 3.2);

        pos.x += ac.velX * dt;
        pos.z += ac.velZ * dt;
        pos.y += ac.velY * dt;

        const nowOnHelipad = this.airports ? this.airports.findHelipadAt(pos.x, pos.z) : null;
        const onCarrierDeck = this.findCarrierDeckAt ? this.findCarrierDeckAt(pos.x, pos.z, true) : null;
        const nowSurfY = this.sampleRenderedSurfaceY(pos.x, pos.z);
        let nowFloorY = nowOnHelipad
          ? Math.max(nowOnHelipad.y, nowSurfY !== null ? nowSurfY : nowOnHelipad.y)
          : nowSurfY !== null
            ? nowSurfY
            : 0;
        if (onCarrierDeck && onCarrierDeck.y > nowFloorY) nowFloorY = onCarrierDeck.y;
        const noseY = this.sampleRenderedSurfaceY(pos.x + fwdX * 1.6 * sc, pos.z + fwdZ * 1.6 * sc);

        const canLandHeli = Boolean(nowOnHelipad || onCarrierDeck) || (ac.type === "attack_heli" && !this.sampleFluidInfo(pos.x, pos.z).inFluid);
        if (!canLandHeli && ((noseY !== null && pos.y < noseY - 0.12 * sc) || pos.y <= nowFloorY)) {
          // Collided with mountain / non-helipad ground / water -> breaks apart & explorer bails out!
          this._triggerAircraftCrash(ac);
          return;
        }

        if (canLandHeli && pos.y <= nowFloorY) {
          const wasAir = !ac.onGround;
          pos.y = nowFloorY;
          ac.velY = 0;
          ac.velX *= 0.85;
          ac.velZ *= 0.85;
          ac.onGround = true;
          if (wasAir && this._flightWasAirborne) {
            this._onAircraftLanded(ac);
          }
        } else if (pos.y > nowFloorY + 1.4 * sc) {
          this._flightWasAirborne = true;
        }
      }

      // Sync player position with aircraft & stream infinite terrain + new 3x3 airports!
      this._playerPos.copy(pos);
      this._playerYaw = ac.yaw;
      if (this._isActiveInfinite && this._tileSpan > 0) {
        this._recenterInfiniteTiles(pos.x, pos.z);
      }

      // Live MPH speedometer & flight/drive state callback for the right-corner HUD
      if (this.onFlightSpeedUpdate) {
        const mphPerUnit =
          ac.type === "fighter"
            ? 3.7 / Math.max(0.05, sc)
            : ac.type === "attack_heli"
              ? 2.85 / Math.max(0.05, sc)
              : ac.type === "car" || ac.type === "tank"
                ? 4.0 / Math.max(0.05, sc)
                : ac.type === "airplane"
                  ? 3.2 / Math.max(0.05, sc)
                  : 2.6 / Math.max(0.05, sc);
        const mph = Math.min(2000, Math.round(Math.abs(ac.speed) * mphPerUnit));
        const cfgKey = ac.configKind || (ac.isHyper ? `hyper_${ac.type === "attack_heli" ? "heli" : ac.type}` : ac.type);
        const cfgS = DS.CONFIG && DS.CONFIG.speeds && DS.CONFIG.speeds[cfgKey];
        const maxMph = Math.min(
          2000,
          cfgS
            ? (isRealWorld ? cfgS.maxMphReal : cfgS.maxMphMix)
            : ac.type === "fighter"
              ? ac.isHyper ? (isRealWorld ? 1800 : 780) : (isRealWorld ? 1450 : 580)
              : ac.type === "attack_heli"
                ? ac.isHyper ? (isRealWorld ? 500 : 215) : (isRealWorld ? 260 : 120)
                : ac.type === "tank"
                  ? ac.isHyper ? (isRealWorld ? 200 : 104) : (isRealWorld ? 96 : 56)
                  : ac.type === "car"
                    ? isRealWorld ? 136 : 72
                    : ac.type === "airplane"
                      ? isRealWorld ? 768 : 307
                      : isRealWorld ? 160 : 73
        );
        const isReversing = revInput || ((isPlaneVeh || isGroundVeh) && ac.speed < -0.2 * sc);
        const status = ac.speedFrozen
          ? "Speed Freezed"
          : isReversing
            ? "REVERSE"
            : isGroundVeh
              ? mph < 3
                ? "PARKED"
                : fwdInput < 0
                  ? "BRAKING"
                  : "DRIVING"
              : isPlaneVeh
                ? ac.onGround
                  ? mph < 8
                    ? "PARKED"
                    : fwdInput < 0
                      ? "BRAKING"
                      : mph >= 64
                        ? "TAKEOFF READY"
                        : "TAXI / ACCEL"
                  : fwdInput < 0
                    ? "AIRBRAKE"
                    : ac.type === "fighter" && mph > 760
                      ? "SUPERSONIC"
                      : "AIRBORNE"
                : ac.onGround
                  ? "LANDED"
                  : mph < 6
                    ? "HOVER"
                    : "FLIGHT";
        this.onFlightSpeedUpdate({ mph, maxMph, status, frozen: Boolean(ac.speedFrozen), type: ac.type });
      }

      // Auto-Repair ANY damaged military vehicle once you leave a War Zone!
      let repairing = false;
      if (ac.isMilitary && ac.armorHp < ac.maxArmorHp) {
        const inWar = this.warZones && this.warZones.getWarAtWorldXZ(pos.x, pos.z, this._tileSpan || 64);
        if (!inWar) {
          repairing = true;
          ac._repairTimer = (ac._repairTimer || 0) + dt;
          if (ac._repairTimer >= 2.2) {
            ac._repairTimer = 0;
            ac.armorHp = Math.min(ac.maxArmorHp, ac.armorHp + 1);
          }
        } else {
          ac._repairTimer = 0;
        }
      }

      // Vehicle controls prompt (includes Armor HP, live "Repairing..." status, + Q Weapon & X Flares!)
      const canExit = ac.onGround && Math.abs(ac.speed) < (isPlaneVeh ? 6.5 : 4.5) * sc;
      const armorTag = ac.isMilitary
        ? repairing
          ? `🔧 Repairing... (${ac.armorHp}/${ac.maxArmorHp} HP) · `
          : `🛡️ ${ac.armorHp}/${ac.maxArmorHp} HP · `
        : "";
      if (ac.type === "tank") {
        this._setFlightPrompt(`${armorTag}${ac.label} · W/S Drive · A/D Steer · Q Fire Cannon · R Reverse · E Exit`);
      } else if (ac.type === "fighter") {
        this._setFlightPrompt(`${armorTag}${ac.label} · W/S Speed · Q Fire Missile · X Flares · Space Climb · F Freeze · D Eject`);
      } else if (ac.type === "attack_heli") {
        this._setFlightPrompt(`${armorTag}${ac.label} · Space/Shift Alt · W/S Fly · Q Rockets · X Flares · F Freeze · D Eject`);
      } else if (ac.type === "car") {
        this._setFlightPrompt(
          canExit
            ? "Car (Parked) · W/↑ Drive · S/↓ Brake · R Reverse · F Freeze · E Exit"
            : "Driving Car · W/↑ Gas · S/↓ Brake · A/D Steer · R Reverse · F Freeze · Slow down + E Exit"
        );
      } else if (canExit) {
        this._setFlightPrompt(
          ac.type === "airplane"
            ? "Airplane (Landed) · W Takeoff · R Reverse · E Exit"
            : "Helicopter (Landed) · Space Lift Off · E Exit"
        );
      } else {
        this._setFlightPrompt(
          ac.type === "airplane"
            ? "Flying Airplane · W/S Speed · ←/→ Bank · Space Climb · Shift Descend · F Freeze · D Self-Destruct"
            : "Flying Helicopter · Space Up · Shift Down · W/S Fly · R Reverse · ←/→ Turn · F Freeze · D Self-Destruct"
        );
      }

      // Toggle 3D cockpit window/dashboard interior vs exterior aircraft mesh cleanly!
      if (ac.setFirstPersonView) {
        ac.setFirstPersonView(Boolean(this._firstPerson));
      }

      // Flight Camera (1st-person pilot seat looking out the cockpit windshield OR 3rd-person chase camera)
      if (this._firstPerson) {
        ac.root.updateMatrixWorld(true);
        const eyeWorld = ac.fpEyeLocal
          ? ac.fpEyeLocal.clone().applyMatrix4(ac.body.matrixWorld)
          : pos.clone().add(new global.THREE.Vector3(0, 1.15 * sc, 0));
        this.camera.position.copy(eyeWorld);

        const lookYaw = ac.yaw + this._camYawOffset;
        const pitch = (this._fpPitch || 0) - ac.pitch * 0.85;
        const lookDist = 28.0 * sc;
        const cosP = Math.cos(pitch);
        this._camLookTarget.set(
          eyeWorld.x + Math.sin(lookYaw) * cosP * lookDist,
          eyeWorld.y + Math.sin(pitch) * lookDist,
          eyeWorld.z + Math.cos(lookYaw) * cosP * lookDist
        );
        this.camera.lookAt(this._camLookTarget);
      } else {
        if (!this._isDraggingPlayCam) {
          this._camYawOffset *= Math.max(0, 1 - dt * 2.5);
        }
        const totalYaw = ac.yaw + this._camYawOffset;
        const chaseDist = (ac.type === "car" || ac.type === "tank" ? 6.8 : 11.5) * sc;
        const chasePitch = Math.max(0.18, Math.min(0.95, this._camPitch));
        const horiz = Math.cos(chasePitch) * chaseDist;
        const vert = Math.sin(chasePitch) * chaseDist;

        const desiredX = pos.x - Math.sin(totalYaw) * horiz;
        const desiredZ = pos.z - Math.cos(totalYaw) * horiz;
        const desiredY = this._clampCameraAboveSurface(desiredX, pos.y + 1.6 * sc + vert, desiredZ, sc * 0.5);

        const lerpK = 1 - Math.exp(-dt * 7.5);
        this.camera.position.x += (desiredX - this.camera.position.x) * lerpK;
        this.camera.position.y += (desiredY - this.camera.position.y) * lerpK;
        this.camera.position.z += (desiredZ - this.camera.position.z) * lerpK;
        this.camera.position.y = this._clampCameraAboveSurface(
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          sc * 0.5
        );

        const lookK = 1 - Math.exp(-dt * 12.0);
        this._camLookTarget.x += (pos.x - this._camLookTarget.x) * lookK;
        this._camLookTarget.y += (pos.y + 1.0 * sc - this._camLookTarget.y) * lookK;
        this._camLookTarget.z += (pos.z - this._camLookTarget.z) * lookK;
        this.camera.lookAt(this._camLookTarget);
      }
    },

    /**
     * Self-Destruct (D key on Airplane): INSTANT BIG EXPLOSION!
     * Destroys the airplane immediately in a huge fiery blast while ejecting the explorer
     * with a 3D parachute pushed outward & upward by the explosion shockwave wind!
     */
    triggerAirplaneSelfDestruct() {
      const ac = this._activeAircraft;
      if (!ac) return;

      const s = this._playerScale || 0.1575;
      const pos = ac.root.position.clone();
      const blastYaw = ac.yaw;

      // Instant BIG explosion right where the plane was!
      if (this.nukes && this.nukes._inRadiation && !ac.radiationImmune && DS.inventory) {
        DS.inventory.removeOne(ac.configKind || ac.type);
        if (this.warZones && this.warZones.onWarAlert) {
          this.warZones.onWarAlert({ type: "hit", text: `☢️ VEHICLE LOST IN FALLOUT! Your ${ac.label} was destroyed in the wasteland!` });
        }
      }
      if (this.airports) {
        this.airports.spawnCrashDebris(ac, true);
      }
      if (this.effects) {
        this.effects.emitRaftSplash(pos.x, pos.y + 0.4 * s, pos.z, "lava", s * 4.5, 5.0);
        this.effects.emitRaftSplash(pos.x, pos.y + 0.8 * s, pos.z, "lava", s * 3.2, 4.0);
      }

      // Eject explorer with parachute open + strong explosion shockwave wind pushing the canopy!
      this._activeAircraft = null;
      this._doomedAircraft = null;
      this._flightWasAirborne = false;
      this._inAir = true;
      this._parachuteOpen = true;
      this._parachuteDeploy = 0.0;
      this._raftState = "none";
      this._ropeState = "none";
      this._midAirRaftProgress = 0;

      const pushAngle = blastYaw + Math.PI * 0.42;
      const dirX = Math.sin(pushAngle);
      const dirZ = Math.cos(pushAngle);
      this._playerPos.set(pos.x + dirX * 2.4 * s, pos.y + 2.2 * s, pos.z + dirZ * 2.4 * s);
      // Upward thermal lift + strong outward shockwave push into the parachute!
      this._velY = 14.5 * s;
      this._airVelX = dirX * 28.0 * s;
      this._airVelZ = dirZ * 28.0 * s;
      this._blastWindX = dirX * 36.0 * s;
      this._blastWindZ = dirZ * 36.0 * s;
      this._blastWindTimer = 2.4;
      this._playerYaw = pushAngle;
      this._camYawOffset = 0;

      if (this.player) {
        this.player.root.visible = true;
        if (this.player.pelvis) this.player.pelvis.visible = !this._firstPerson;
        this.player.root.position.copy(this._playerPos);
      }
      this._setFlightPrompt("");
      if (this.onFlightSpeedUpdate) this.onFlightSpeedUpdate(null);
      if (this.onFlightToast) {
        this.onFlightToast("BOOM! Airplane self-destructed — blast wind pushing your parachute!");
      }
    },

    _updateDoomedAircraft() {},

    _triggerAircraftCrash(ac) {
      const s = this._playerScale || 0.1575;
      const crashPos = ac.root.position.clone();
      const crashYaw = ac.yaw;

      // Break the aircraft apart into tumbling 3D wreckage & fiery explosion!
      if (this.airports) {
        this.airports.spawnCrashDebris(ac);
      }
      if (this.effects) {
        this.effects.emitRaftSplash(crashPos.x, crashPos.y + 0.3 * s, crashPos.z, "lava", s * 2.5, 3.2);
      }

      // Eject explorer upward & outward in an athletic bail-out jump!
      this._activeAircraft = null;
      this._flightWasAirborne = false;
      this._inAir = true;
      this._raftState = "none";
      this._ropeState = "none";
      this._midAirRaftProgress = 0;

      const bailAngle = crashYaw + Math.PI * 0.45;
      const bailOut = 18.0 * s;
      const surfHere = this.sampleRenderedSurfaceY(crashPos.x, crashPos.z);
      const startY = Math.max(crashPos.y + 1.2 * s, surfHere !== null ? surfHere + 1.4 * s : crashPos.y + 1.2 * s);
      this._playerPos.set(crashPos.x, startY, crashPos.z);
      this._velY = 18.5 * s;
      this._airVelX = Math.sin(bailAngle) * bailOut;
      this._airVelZ = Math.cos(bailAngle) * bailOut;
      this._playerYaw = Math.atan2(this._airVelX, this._airVelZ);
      this._camYawOffset = 0;

      if (this.player) {
        this.player.root.visible = true;
        if (this.player.pelvis) this.player.pelvis.visible = !this._firstPerson;
        this.player.root.position.copy(this._playerPos);
      }
      this._setFlightPrompt("");
      if (this.onFlightSpeedUpdate) this.onFlightSpeedUpdate(null);
      if (this.onFlightToast) {
        this.onFlightToast(`${ac.label} crashed! You jumped clear before impact!`);
      }
    },

    _onAircraftLanded(ac) {
      this._flightWasAirborne = false;
      const landedPad =
        ac.type === "airplane"
          ? this.airports && this.airports.findAirportAt(ac.root.position.x, ac.root.position.z)
          : this.airports && this.airports.findHelipadAt(ac.root.position.x, ac.root.position.z);
      if (this.onFlightToast && landedPad) {
        const padName = ac.type === "airplane" ? "Regional Airport" : "Helipad";
        this.onFlightToast(`Smooth landing at ${padName} (${landedPad.key})! Slow down & press E to exit.`);
      }
    },
  });
})(window);
