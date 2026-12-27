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

      // If already flying -> attempt to exit on the ground
      if (this._activeAircraft) {
        const ac = this._activeAircraft;
        const speedLimit = ac.type === "airplane" ? 6.5 * ac.scale : 4.5 * ac.scale;
        if (!ac.onGround || ac.speed > speedLimit) {
          if (this.onFlightToast) {
            this.onFlightToast(`Slow down and land on the ground before exiting the ${ac.label}.`);
          }
          return;
        }

        // Step out cleanly right beside the cockpit door!
        const sideX = Math.cos(ac.yaw) * 2.4 * ac.scale;
        const sideZ = -Math.sin(ac.yaw) * 2.4 * ac.scale;
        const exitX = ac.root.position.x + sideX;
        const exitZ = ac.root.position.z + sideZ;
        const exitY = this.sampleRenderedSurfaceY(exitX, exitZ);
        this._playerPos.set(exitX, exitY !== null ? exitY : ac.root.position.y, exitZ);
        this._playerYaw = ac.yaw;
        this._activeAircraft = null;
        this._inAir = false;
        this._raftState = "none";
        this._ropeState = "none";
        if (this.player) {
          this.player.root.visible = true;
          if (this.player.pelvis) this.player.pelvis.visible = !this._firstPerson;
        }
        this._setFlightPrompt("");
        if (this.onFlightToast) {
          this.onFlightToast(`Exited ${ac.label}. Press E near it anytime to fly again!`);
        }
        return;
      }

      // On foot -> check if standing near any Airplane or Helicopter
      const interactDist = Math.max(3.6, 16.0 * s);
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

    _setFlightPrompt(text) {
      if (this._lastFlightPrompt === text) return;
      this._lastFlightPrompt = text;
      if (this.onFlightPrompt) this.onFlightPrompt(text);
    },

    _checkNearbyAircraftPrompt() {
      if (!this.airports || this.playModeState !== "playing" || this._activeAircraft) return;
      const s = this._playerScale || 0.1575;
      const interactDist = Math.max(3.6, 16.0 * s);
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

      const keys = this._playKeys;
      const sc = ac.scale;
      const climbInput = (keys.jump ? 1 : 0) - (keys.shift ? 1 : 0);
      const fwdInput = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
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

      if (ac.type === "airplane") {
        // --- FAST AIRPLANE FLIGHT PHYSICS ---
        const maxSpeed = 92.0 * sc;
        const takeoffSpeed = 16.0 * sc;

        if (fwdInput > 0) {
          ac.throttle = Math.min(1.0, ac.throttle + dt * 1.15);
        } else if (fwdInput < 0) {
          ac.throttle = Math.max(0.0, ac.throttle - dt * 1.35);
        }

        const targetSpeed = ac.throttle * maxSpeed;
        const accelRate = ac.onGround ? (fwdInput < 0 ? 3.5 : 1.75) : 1.45;
        ac.speed += (targetSpeed - ac.speed) * Math.min(1, dt * accelRate);
        if (ac.onGround && fwdInput < 0 && ac.speed < 1.5 * sc) {
          ac.speed = 0;
          ac.throttle = 0;
        }

        // Steering on runway & smooth banked turns in the air
        const turnRate = ac.onGround ? 1.15 * Math.min(1, ac.speed / (6.0 * sc)) : 1.45;
        ac.yaw += turnInput * turnRate * dt;

        const targetRoll = ac.onGround ? 0 : -turnInput * 0.65;
        ac.roll += (targetRoll - ac.roll) * Math.min(1, dt * 5.2);

        // Pitch & climb / descent
        let targetPitch = 0;
        if (ac.onGround) {
          if (climbInput > 0 && ac.speed >= takeoffSpeed) {
            ac.onGround = false;
            ac.velY = 9.0 * sc;
            targetPitch = -0.26;
          }
        } else {
          targetPitch = -climbInput * 0.38;
          const liftVel = climbInput * 24.0 * sc;
          const stallSink = ac.speed < takeoffSpeed * 0.72 ? -7.5 * sc : 0;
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
        const nowSurfY = this.sampleRenderedSurfaceY(pos.x, pos.z);
        const nowFloorY = nowOnAirport
          ? Math.max(nowOnAirport.y, nowSurfY !== null ? nowSurfY : nowOnAirport.y)
          : nowSurfY !== null
            ? nowSurfY
            : 0;

        if (!nowOnAirport && ((noseY !== null && pos.y < noseY - 0.12 * sc) || pos.y <= nowFloorY)) {
          // Collided with mountain / non-airport terrain / water -> plane breaks apart & explorer bails out!
          this._triggerAircraftCrash(ac);
          return;
        }

        if (nowOnAirport && pos.y <= nowFloorY) {
          const wasAir = !ac.onGround;
          pos.y = nowFloorY;
          ac.velY = 0;
          ac.onGround = true;
          ac.pitch *= Math.max(0, 1 - dt * 10);
          ac.roll *= Math.max(0, 1 - dt * 10);
          if (wasAir && this._flightWasAirborne) {
            this._onAircraftLanded(ac);
          }
        } else if (pos.y > nowFloorY + 1.4 * sc) {
          this._flightWasAirborne = true;
        }
      } else {
        // --- HELICOPTER VTOL FLIGHT PHYSICS (lands ONLY on Helipads!) ---
        const maxHoriz = 44.0 * sc;
        const maxVert = 19.0 * sc;

        ac.yaw += turnInput * 1.75 * dt;
        const fwdX = Math.sin(ac.yaw);
        const fwdZ = Math.cos(ac.yaw);

        const targetVy = climbInput * maxVert;
        ac.velY += (targetVy - ac.velY) * Math.min(1, dt * 4.4);
        if (ac.onGround && climbInput > 0) {
          ac.onGround = false;
        }

        const targetHoriz = ac.onGround ? 0 : fwdInput * maxHoriz;
        const damp = Math.min(1, dt * 3.2);
        ac.velX += (fwdX * targetHoriz - ac.velX) * damp;
        ac.velZ += (fwdZ * targetHoriz - ac.velZ) * damp;
        ac.speed = Math.hypot(ac.velX, ac.velZ);

        const targetPitch = ac.onGround ? 0 : fwdInput * 0.28;
        const targetRoll = ac.onGround ? 0 : -turnInput * 0.24;
        ac.pitch += (targetPitch - ac.pitch) * Math.min(1, dt * 5.0);
        ac.roll += (targetRoll - ac.roll) * Math.min(1, dt * 5.0);

        pos.x += ac.velX * dt;
        pos.z += ac.velZ * dt;
        pos.y += ac.velY * dt;

        const nowOnHelipad = this.airports ? this.airports.findHelipadAt(pos.x, pos.z) : null;
        const nowSurfY = this.sampleRenderedSurfaceY(pos.x, pos.z);
        const nowFloorY = nowOnHelipad
          ? Math.max(nowOnHelipad.y, nowSurfY !== null ? nowSurfY : nowOnHelipad.y)
          : nowSurfY !== null
            ? nowSurfY
            : 0;
        const noseY = this.sampleRenderedSurfaceY(pos.x + fwdX * 1.6 * sc, pos.z + fwdZ * 1.6 * sc);

        if (!nowOnHelipad && ((noseY !== null && pos.y < noseY - 0.12 * sc) || pos.y <= nowFloorY)) {
          // Collided with mountain / non-helipad ground / water -> breaks apart & explorer bails out!
          this._triggerAircraftCrash(ac);
          return;
        }

        if (nowOnHelipad && pos.y <= nowFloorY) {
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

      // Flight controls prompt
      const canExit = ac.onGround && ac.speed < (ac.type === "airplane" ? 6.5 : 4.5) * sc;
      if (canExit) {
        this._setFlightPrompt(
          ac.type === "airplane"
            ? "Airplane (Landed) · W Takeoff · E Exit"
            : "Helicopter (Landed) · Space Lift Off · E Exit"
        );
      } else {
        this._setFlightPrompt(
          ac.type === "airplane"
            ? "Flying Airplane · W/S Throttle · A/D Bank · Space Climb · Shift Descend"
            : "Flying Helicopter · Space Up · Shift Down · W/S Fly · A/D Turn"
        );
      }

      // Flight Camera (1st-person cockpit OR 3rd-person chase camera)
      if (this._firstPerson) {
        const eyeY = pos.y + (ac.type === "airplane" ? 1.15 : 1.08) * sc;
        const fwdOffset = (ac.type === "airplane" ? 0.55 : 0.95) * sc;
        const cx = pos.x + Math.sin(ac.yaw) * fwdOffset;
        const cz = pos.z + Math.cos(ac.yaw) * fwdOffset;
        this.camera.position.set(cx, eyeY, cz);

        const lookYaw = ac.yaw + this._camYawOffset;
        const pitch = (this._fpPitch || 0) - ac.pitch * 0.65;
        const lookDist = 24.0 * sc;
        const cosP = Math.cos(pitch);
        this._camLookTarget.set(
          cx + Math.sin(lookYaw) * cosP * lookDist,
          eyeY + Math.sin(pitch) * lookDist,
          cz + Math.cos(lookYaw) * cosP * lookDist
        );
        this.camera.lookAt(this._camLookTarget);
      } else {
        if (!this._isDraggingPlayCam) {
          this._camYawOffset *= Math.max(0, 1 - dt * 2.5);
        }
        const totalYaw = ac.yaw + this._camYawOffset;
        const chaseDist = 11.5 * sc;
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
