/**
 * terrain3d_playmode.js
 * Play Mode extension for Terrain3DView: exact infinite chunk height/fluid/wave samplers,
 * spawn point selector, 3rd-person camera, steep-mountain rope climbing, Spacebar jump,
 * mid-air raft deployment, and wave-crest jumping physics.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  Object.assign(DS.Terrain3DView.prototype, {
    /**
     * Computes real-life 1:1 human scale relative to the active terrain.
     * At default terrain scale 1.0 (~15.8-unit mountain = ~370m peak), returns 0.035
     * (~0.075 world units tall = 1.75m human against real-life scale mountains).
     */
    _computePlayerScale() {
      const terrainScale = this._tileSpan ? this._tileSpan / 64.0 : 1.0;
      return Math.max(0.02, Math.min(1.5, 0.1575 * terrainScale));
    },

    setPersonScaleMultiplier(mult) {
      const nextMult = Math.max(0.2, Math.min(6.0, Number(mult) || 1.0));
      const prevScale = this._playerScale || this._computePlayerScale();
      this._personScaleMult = nextMult;
      const newScale = this._computePlayerScale();
      this._playerScale = newScale;
      if (this.player) {
        this.player.setScale(newScale);
      }
      if (this.spawnBeacon) {
        this.spawnBeacon.scale.setScalar(Math.max(0.35, newScale * 2.4));
      }
      if (this.playModeState === "playing" && prevScale > 0) {
        const ratio = newScale / prevScale;
        this._camDist = Math.max(5.2 * newScale, Math.min(22.0 * newScale, this._camDist * ratio));
      }
    },

    setFirstPerson(enabled) {
      this._firstPerson = Boolean(enabled);
      this._fpPitch = 0;
      this._camYawOffset = 0;
      if (this.player && this.player.pelvis) {
        this.player.pelvis.visible = !this._firstPerson;
      }
      if (this.playModeState === "playing") {
        this._snapThirdPersonCamera();
      }
    },

    enterSpawnSelection() {
      if (!this.isInitialized) return;
      if (this.playModeState === "playing") {
        this.exitPlayMode();
      }
      this._playerScale = this._computePlayerScale();
      this.playModeState = "selecting";
      this.containerEl.classList.add("cursor-point-select");
      if (this.spawnBeacon) {
        this.spawnBeacon.scale.setScalar(Math.max(0.35, this._playerScale * 2.4));
        this.spawnBeacon.visible = false;
      }
      if (this.onPlayModeChange) this.onPlayModeChange("selecting");
    },

    spawnPlayerAt(wx, wz) {
      const groundY = this.sampleRenderedSurfaceY(wx, wz);
      if (groundY === null) return false;

      this._playerScale = this._computePlayerScale();
      if (!this.player) {
        this.player = new DS.PlayerCharacter3D(this.scene);
      }
      this.player.setScale(this._playerScale);
      this.player.root.visible = true;
      if (this.player.pelvis) this.player.pelvis.visible = !this._firstPerson;
      this.player.root.rotation.set(0, 0, 0);
      this.player.rope.hide();
      if (this.player.abandonedRaft) this.player.abandonedRaft.visible = false;
      this._playerPos.set(wx, groundY, wz);
      this.player.root.position.copy(this._playerPos);

      // Face away from current camera view so 3rd-person starts naturally behind the explorer
      const dx = wx - this.camera.position.x;
      const dz = wz - this.camera.position.z;
      this._playerYaw = Math.atan2(dx, dz);
      this.player.root.rotation.y = this._playerYaw;

      this._camYawOffset = 0;
      this._camPitch = 0.36;
      this._camDist = 11.0 * this._playerScale;
      this._ropeState = "none";
      this._throwTimer = 0;
      this._raftState = "none";
      this._raftTimer = 0;
      this._raftVelY = 0;
      this._raftAirborne = false;
      this._raftPitch = 0;
      this._raftRoll = 0;
      this._raftJumpCooldown = 0;
      this._raftLostToWhirlpool = false;
      this._activeWhirlpool = null;
      this._wpAngle = 0;
      this._wpRadius = 0;
      this._wpEscapeCooldown = 0;
      this._sinkingRaft = null; // { wp, angle, radius, y, life, maxLife }
      this._inAir = false;
      this._velY = 0;
      this._airVelX = 0;
      this._airVelZ = 0;
      this._midAirRaftProgress = 0;
      this._jumpQueued = false;
      this._smoothSlopeRad = 0;
      this._playKeys = { up: false, down: false, left: false, right: false, shift: false, jump: false, reverse: false };

      this.playModeState = "playing";
      this.containerEl.classList.remove("cursor-point-select");
      if (this.spawnBeacon) this.spawnBeacon.visible = false;
      if (this.controls) this.controls.enabled = false;

      // Snap camera immediately behind explorer on spawn
      this._snapThirdPersonCamera();

      if (this.onPlayModeChange) this.onPlayModeChange("playing");
      return true;
    },

    exitPlayMode() {
      this.playModeState = "off";
      this.containerEl.classList.remove("cursor-point-select");
      if (this.spawnBeacon) this.spawnBeacon.visible = false;
      if (this.player) {
        this.player.root.visible = false;
        if (this.player.pelvis) this.player.pelvis.visible = true;
        this.player.root.rotation.set(0, 0, 0);
        this.player.rope.hide();
        if (this.player.abandonedRaft) this.player.abandonedRaft.visible = false;
      }
      this._ropeState = "none";
      this._raftState = "none";
      this._activeAircraft = null;
      if (this._setFlightPrompt) this._setFlightPrompt("");
      this._raftAirborne = false;
      this._raftLostToWhirlpool = false;
      this._activeWhirlpool = null;
      this._sinkingRaft = null;
      this._wpEscapeCooldown = 0;
      this._inAir = false;
      this._velY = 0;
      this._midAirRaftProgress = 0;
      this._isDraggingPlayCam = false;
      this._playKeys = { up: false, down: false, left: false, right: false, shift: false };
      if (this.controls) {
        this.controls.enabled = true;
        this.controls.target.copy(this._playerPos);
        // Place overview camera cleanly above terrain so OrbitControls never snaps underground
        const exitX = this._playerPos.x + 18;
        const exitZ = this._playerPos.z + 18;
        const surfY = this.sampleRenderedSurfaceY(exitX, exitZ);
        const exitY = Math.max(this._playerPos.y + 14, (surfY !== null ? surfY : 0) + 10);
        this.camera.position.set(exitX, exitY, exitZ);
        this.controls.update();
      }
      if (this.onPlayModeChange) this.onPlayModeChange("off");
    },

    setPlayKey(key, pressed) {
      if (key === "jump" && pressed && !this._playKeys.jump) {
        this._jumpQueued = true;
      }
      if (key in this._playKeys) {
        this._playKeys[key] = pressed;
      }
    },

    _raycastTerrainPoint(clientX, clientY) {
      if (!this.renderer || !this.terrainGroup) return null;
      const rect = this.renderer.domElement.getBoundingClientRect();
      this._mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this._mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._mouseNdc, this.camera);
      const hits = this._raycaster.intersectObjects(this.terrainGroup.children, false);
      return hits.length > 0 ? hits[0].point : null;
    },

    _bindPlayPointerEvents() {
      const canvas = this.renderer.domElement;

      canvas.addEventListener("pointermove", (e) => {
        if (this.playModeState === "selecting") {
          const hit = this._raycastTerrainPoint(e.clientX, e.clientY);
          if (hit && this.spawnBeacon) {
            this.spawnBeacon.position.copy(hit);
            this.spawnBeacon.visible = true;
          } else if (this.spawnBeacon) {
            this.spawnBeacon.visible = false;
          }
        } else if (this.playModeState === "playing" && this._isDraggingPlayCam) {
          const dx = e.clientX - this._lastDragX;
          const dy = e.clientY - this._lastDragY;
          this._lastDragX = e.clientX;
          this._lastDragY = e.clientY;
          if (this._firstPerson) {
            this._playerYaw -= dx * 0.006;
            this._fpPitch = Math.max(-1.15, Math.min(1.15, (this._fpPitch || 0) - dy * 0.0055));
          } else {
            this._camYawOffset -= dx * 0.0065;
            this._camPitch = Math.max(0.14, Math.min(1.15, this._camPitch + dy * 0.0055));
          }
        }
      });

      let selectDownX = 0;
      let selectDownY = 0;
      let selectPointerDown = false;

      canvas.addEventListener("pointerdown", (e) => {
        if (this.playModeState === "selecting" && e.button === 0) {
          selectPointerDown = true;
          selectDownX = e.clientX;
          selectDownY = e.clientY;
        } else if (this.playModeState === "playing" && e.button === 0) {
          this._isDraggingPlayCam = true;
          this._lastDragX = e.clientX;
          this._lastDragY = e.clientY;
        }
      });

      window.addEventListener("pointerup", (e) => {
        if (this.playModeState === "selecting" && selectPointerDown && e.button === 0) {
          selectPointerDown = false;
          // Only spawn on clean click (not when orbiting camera while choosing a spot!)
          if (Math.hypot(e.clientX - selectDownX, e.clientY - selectDownY) < 6) {
            const hit = this._raycastTerrainPoint(e.clientX, e.clientY);
            if (hit) {
              this.spawnPlayerAt(hit.x, hit.z);
            }
          }
        }
        selectPointerDown = false;
        this._isDraggingPlayCam = false;
      });

      canvas.addEventListener(
        "wheel",
        (e) => {
          if (this.playModeState === "playing") {
            e.preventDefault();
            e.stopPropagation();
            const s = this._playerScale;
            const clampedDelta = Math.max(-35, Math.min(35, e.deltaY));
            this._camDist = Math.max(
              5.2 * s,
              Math.min(22.0 * s, this._camDist + clampedDelta * 0.00045 * (s / 0.035))
            );
          }
        },
        { passive: false }
      );
    },

    _clampCameraAboveSurface(x, y, z, s) {
      let safeY = y;
      const surfAtCam = this.sampleRenderedSurfaceY(x, z);
      if (surfAtCam !== null) {
        safeY = Math.max(safeY, surfAtCam + 2.4 * s);
      }
      // Also check midpoint between explorer and camera so hills/waves between them never occlude!
      const midX = (x + this._playerPos.x) * 0.5;
      const midZ = (z + this._playerPos.z) * 0.5;
      const surfAtMid = this.sampleRenderedSurfaceY(midX, midZ);
      if (surfAtMid !== null) {
        safeY = Math.max(safeY, surfAtMid + 2.0 * s);
      }
      return safeY;
    },

    _snapThirdPersonCamera() {
      const s = this._playerScale;
      const totalYaw = this._playerYaw + this._camYawOffset;
      const horiz = Math.cos(this._camPitch) * this._camDist;
      const vert = Math.sin(this._camPitch) * this._camDist;
      const camX = this._playerPos.x - Math.sin(totalYaw) * horiz;
      const camZ = this._playerPos.z - Math.cos(totalYaw) * horiz;
      const camY = this._clampCameraAboveSurface(camX, this._playerPos.y + 1.85 * s + vert, camZ, s);
      this.camera.position.set(camX, camY, camZ);
      this._camLookTarget.set(this._playerPos.x, this._playerPos.y + 1.65 * s, this._playerPos.z);
      this.camera.lookAt(this._camLookTarget);
    },

    _beginRopeThrow(dirX, dirZ) {
      const s = this._playerScale;
      // Find a solid anchor point up the steep mountain face proportional to explorer height
      let bestDist = 9.0 * s;
      let bestY = null;
      for (const mult of [11.0, 9.0, 7.0, 5.0]) {
        const dist = mult * s;
        const h = this.sampleWorldHeight(this._playerPos.x + dirX * dist, this._playerPos.z + dirZ * dist);
        if (h !== null && h > this._playerPos.y + 1.1 * s) {
          bestDist = dist;
          bestY = h;
          break;
        }
      }
      if (bestY === null) return false;

      this._ropeAnchor.set(
        this._playerPos.x + dirX * bestDist,
        bestY + 0.15 * s,
        this._playerPos.z + dirZ * bestDist
      );
      this._ropeState = "throwing";
      this._throwTimer = 0;
      return true;
    },

    _updatePlayMode(dt) {
      if (!this.player) return;
      if (this._updateDoomedAircraft) this._updateDoomedAircraft(dt);

      // Delegate to Airplane / Helicopter flight physics if boarded!
      if (this._activeAircraft && this._updateFlightMode) {
        this._updateFlightMode(dt);
        return;
      }
      if (this._checkNearbyAircraftPrompt) {
        this._checkNearbyAircraftPrompt();
      }

      const s = this._playerScale;
      const STEEP_ENTER_DEG = 34;
      const STEEP_EXIT_DEG = 26;

      // Steering with Left/Right arrows
      const turnSpeed = 2.35;
      if (this._playKeys.left) this._playerYaw += turnSpeed * dt;
      if (this._playKeys.right) this._playerYaw -= turnSpeed * dt;

      const moveDir = (this._playKeys.up ? 1 : 0) - (this._playKeys.down ? 1 : 0);
      const fwdX = Math.sin(this._playerYaw);
      const fwdZ = Math.cos(this._playerYaw);

      const currY = this.sampleWorldHeight(this._playerPos.x, this._playerPos.z);

      // Check if explorer is above/in water or lava (with shoreline hysteresis ONLY within same fluid biome)
      const rawFluid = this.sampleFluidInfo(this._playerPos.x, this._playerPos.z);
      let inFluid = rawFluid.inFluid;
      if (!inFluid && this._raftState !== "none" && rawFluid.regionFluidType === this._activeFluidType) {
        const thr = rawFluid.threshold || 0.3;
        if (this._activeFluidType === "lava" && rawFluid.normH >= thr - 0.014) {
          inFluid = true;
        } else if (this._activeFluidType === "water" && rawFluid.normH <= thr + 0.014) {
          inFluid = true;
        }
      }
      const fluidInfo = inFluid
        ? {
            inFluid: true,
            fluidType: rawFluid.fluidType || this._activeFluidType,
            regionFluidType: rawFluid.regionFluidType,
            normH: rawFluid.normH,
            threshold: rawFluid.threshold,
            waterOpenness: rawFluid.waterOpenness,
          }
        : rawFluid;

      // Probe slope ahead in the direction of travel & smoothly filter it so transitions never jitter
      const probeDist = Math.max(0.08, 3.0 * s);
      const travelSign = moveDir !== 0 ? moveDir : 1;
      const aheadY = this.sampleWorldHeight(
        this._playerPos.x + fwdX * travelSign * probeDist,
        this._playerPos.z + fwdZ * travelSign * probeDist
      );
      const rawSlopeRad = aheadY !== null && currY !== null ? Math.atan2(aheadY - currY, probeDist) : 0;
      this._smoothSlopeRad += (rawSlopeRad - this._smoothSlopeRad) * (1 - Math.exp(-dt * 12));
      const slopeRad = this._smoothSlopeRad;
      const slopeDeg = (slopeRad * 180) / Math.PI;

      let animState = "idle";
      let actualSpeed = 0;
      let throwProgress = 0;
      let raftProgress = 0;
      let isAirborne = false;

      // Consume queued Spacebar jump
      const wantJump = this._jumpQueued;
      this._jumpQueued = false;

      // Trigger Spacebar jump from solid land (or leap off a mountain cliff / climbing rope!)
      if (wantJump && !this._inAir && !fluidInfo.inFluid) {
        this._inAir = true;
        this._ropeState = "none";
        this.player.rope.hide();
        this._velY = 12.5 * s;
        const leapFwd = (moveDir > 0 ? (this._playKeys.shift ? 34.0 : 22.0) : 10.0) * s;
        this._airVelX = fwdX * leapFwd;
        this._airVelZ = fwdZ * leapFwd;
        this._midAirRaftProgress = 0;
      }

      // Always animate abandoned empty raft spiraling down & disappearing into the very center of the whirlpool
      // (runs even while the explorer is mid-air jumping away from it!)
      if (this._sinkingRaft && this.player.abandonedRaft) {
        const sr = this._sinkingRaft;
        sr.life -= dt;
        if (sr.life <= 0) {
          this.player.abandonedRaft.visible = false;
          this._sinkingRaft = null;
        } else {
          const p = 1.0 - sr.life / sr.maxLife; // 0 -> 1 as it gets swallowed into center
          sr.angle += (5.5 + p * 7.5) * dt;
          sr.radius = Math.max(0.0, sr.radius * Math.exp(-dt * 4.2));
          const rx = sr.wp.x + Math.cos(sr.angle) * sr.radius;
          const rz = sr.wp.z + Math.sin(sr.angle) * sr.radius;
          const ry = sr.y - p * 1.15;
          this.player.abandonedRaft.visible = true;
          this.player.abandonedRaft.position.set(rx, ry, rz);
          this.player.abandonedRaft.rotation.set(0.35 + p * 0.55, sr.angle * 1.8, 0.35);
          const shrink = Math.max(0.01, (1.0 - p * 0.9) * s);
          this.player.abandonedRaft.scale.setScalar(shrink);
        }
      }

      // 0) Airborne Jump, Parachute Glide & Mountain Free-Fall Physics
      if (this._inAir) {
        if (this._parachuteOpen) {
          this._parachuteDeploy = Math.min(1, (this._parachuteDeploy || 0) + dt / 0.45);
          const termVy = -13.5 * s;
          this._velY = Math.max(termVy, this._velY - 22.0 * s * dt);
          // Apply decaying explosion shockwave wind gust pushing the parachute!
          if (this._blastWindTimer > 0) {
            this._blastWindTimer = Math.max(0, this._blastWindTimer - dt);
            const wf = this._blastWindTimer / 2.4;
            this._airVelX += (this._blastWindX || 0) * wf * dt;
            this._airVelZ += (this._blastWindZ || 0) * wf * dt;
          }
        } else {
          const gravity = 28.0 * s;
          this._velY -= gravity * dt;
        }

        // Gentle mid-air / parachute canopy steering with arrow keys
        if (moveDir !== 0) {
          const airAccel = (this._parachuteOpen ? 22.0 : 14.0) * s * dt;
          this._airVelX += fwdX * moveDir * airAccel;
          this._airVelZ += fwdZ * moveDir * airAccel;
        }
        const drag = Math.exp(-dt * (this._parachuteOpen ? 1.8 : 0.45));
        this._airVelX *= drag;
        this._airVelZ *= drag;

        const nextX = this._playerPos.x + this._airVelX * dt;
        const nextZ = this._playerPos.z + this._airVelZ * dt;
        const nextGround = this.sampleWorldHeight(nextX, nextZ);
        if (nextGround !== null) {
          this._playerPos.x = nextX;
          this._playerPos.z = nextZ;
        }
        this._playerPos.y += this._velY * dt;

        const groundBelow = this.sampleWorldHeight(this._playerPos.x, this._playerPos.z);
        const fluidBelow = this.sampleFluidInfo(this._playerPos.x, this._playerPos.z);
        const waveBelow = fluidBelow.inFluid
          ? this.sampleWaveOffset(this._playerPos.x, this._playerPos.z, fluidBelow)
          : { dy: 0, vy: 0, crestFactor: 0 };
        const landingY = (groundBelow !== null ? groundBelow : this._playerPos.y) + waveBelow.dy;

        const isRealWorld = Boolean(this._heightData && this._heightData.biomeObj && this._heightData.biomeObj.isRealWorld);
        if (this._parachuteOpen) {
          animState = "parachute";
          raftProgress = this._parachuteDeploy || 1;
        } else if (fluidBelow.inFluid && !isRealWorld && !this._raftLostToWhirlpool && (this._velY < 2.0 * s || this._midAirRaftProgress > 0)) {
          this._activeFluidType = fluidBelow.fluidType;
          this._midAirRaftProgress = Math.min(1, this._midAirRaftProgress + dt / 0.65);
          raftProgress = this._midAirRaftProgress;
          animState = "fall_raft_deploy";
        } else {
          animState = "jump";
        }
        isAirborne = true;

        // Check landing on water/lava or solid ground
        if (this._playerPos.y <= landingY) {
          const impact = Math.abs(this._velY);
          this._playerPos.y = landingY;
          this._inAir = false;
          this._parachuteOpen = false;
          this._velY = 0;

          if (fluidBelow.inFluid) {
            this._activeFluidType = fluidBelow.fluidType;
            if (this._raftLostToWhirlpool || isRealWorld) {
              this._raftState = "none";
            } else {
              this._raftState = this._midAirRaftProgress >= 0.45 ? "rafting" : "deploying";
              this._raftTimer = this._midAirRaftProgress * this._raftDeployDuration;
            }
            this._raftVelY = 0;
            this._raftAirborne = false;
            this._raftJumpCooldown = 0.65;
            if (this.effects) {
              const splashInt = Math.min(3.4, Math.max(1.4, impact / (3.0 * s)));
              this.effects.emitRaftSplash(
                this._playerPos.x,
                landingY,
                this._playerPos.z,
                this._activeFluidType,
                s,
                splashInt
              );
            }
          } else {
            // Landed on solid ground -> raft restored for next water entry!
            this._raftLostToWhirlpool = false;
          }
          this._midAirRaftProgress = 0;
        }
      } else if (fluidInfo.inFluid) {
        // 1) Water / Lava: either Swimming (after whirlpool escape) or Rafting (with whirlpool spin!)
        this._activeFluidType = fluidInfo.fluidType;
        this._ropeState = "none";
        this.player.rope.hide();
        if (this._raftJumpCooldown > 0) this._raftJumpCooldown -= dt;
        if (this._wpEscapeCooldown > 0) this._wpEscapeCooldown -= dt;

        const isRealWorldWater = Boolean(this._heightData && this._heightData.biomeObj && this._heightData.biomeObj.isRealWorld);
        if (!isRealWorldWater && !this._raftLostToWhirlpool && !this._activeWhirlpool && this._wpEscapeCooldown <= 0 && this.effects && this.effects.whirlpools) {
          for (const wp of this.effects.whirlpools) {
            const distWp = Math.hypot(this._playerPos.x - wp.x, this._playerPos.z - wp.z);
            if (distWp < wp.radius * 1.95) {
              this._activeWhirlpool = wp;
              this._wpAngle = Math.atan2(this._playerPos.z - wp.z, this._playerPos.x - wp.x);
              this._wpRadius = Math.max(wp.radius * 0.35, distWp);
              this._raftState = "rafting";
              this._raftAirborne = false;
              break;
            }
          }
        }

        if (this._activeWhirlpool) {
          // Caught in whirlpool! Raft + explorer spiral from wide outer current all the way close to the vortex center!
          const wp = this._activeWhirlpool;
          animState = "raft";
          const pullFactor = 1.0 - Math.min(1, this._wpRadius / (wp.radius * 1.95));
          const sizeFactor = Math.max(0.85, wp.radius / 5.5);
          // Steep inward-plunging spiral path: calm angular orbit with a rapidly shrinking radius!
          this._wpAngle += (0.55 + pullFactor * 1.15) * dt;
          this._wpRadius -= (2.35 + pullFactor * 4.5) * sizeFactor * dt;

          // Spin the raft & explorer visually, but counter-rotate _camYawOffset so the camera stays rock-steady!
          const spinDelta = (1.1 + pullFactor * 2.2) * dt;
          this._playerYaw += spinDelta;
          this._camYawOffset -= spinDelta;

          this._playerPos.x = wp.x + Math.cos(this._wpAngle) * Math.max(0.08, this._wpRadius);
          this._playerPos.z = wp.z + Math.sin(this._wpAngle) * Math.max(0.08, this._wpRadius);
          const baseY = this.sampleWorldHeight(this._playerPos.x, this._playerPos.z);
          const wpWave = this.sampleWaveOffset(this._playerPos.x, this._playerPos.z, fluidInfo);
          this._playerPos.y = (baseY !== null ? baseY : wp.y) + wpWave.dy;
          this._raftPitch = 0.18 + pullFactor * 0.28;
          this._raftRoll = 0.22 + pullFactor * 0.28;
          actualSpeed = 16 * s;

          if (this.effects && Math.random() < dt * 16) {
            this.effects.emitRaftSplash(this._playerPos.x, this._playerPos.y, this._playerPos.z, "water", s, 1.2);
          }

          // At the LAST MOMENT right near the dark vortex center (0.14 * radius), leap realistically out of the raft!
          if (this._wpRadius <= wp.radius * 0.14 || wantJump) {
            const outAngle = this._wpAngle;
            // Leave the empty raft visibly behind to spiral down & disappear into the very center of the whirlpool!
            this._sinkingRaft = {
              wp,
              angle: this._wpAngle,
              radius: this._wpRadius,
              y: this._playerPos.y,
              life: 0.75,
              maxLife: 0.75,
            };
            this._activeWhirlpool = null;
            this._raftLostToWhirlpool = true; // Raft gets swallowed -> swim until reaching land!
            this._raftState = "none";
            this._wpEscapeCooldown = 5.0;
            this._inAir = true;
            // Realistic human upward & outward leap (~5 body-lengths out of the raft, NOT a cannonball!)
            this._velY = 17.5 * s;
            const launchSpeed = 19.0 * s;
            this._airVelX = Math.cos(outAngle) * launchSpeed;
            this._airVelZ = Math.sin(outAngle) * launchSpeed;
            this._playerYaw = Math.atan2(this._airVelX, this._airVelZ);
            this._camYawOffset = 0;
            this._raftPitch = 0;
            this._raftRoll = 0;
            if (this.effects) {
              this.effects.emitRaftSplash(this._playerPos.x, this._playerPos.y, this._playerPos.z, "water", s, 2.0);
            }
          }
        } else if (this._raftLostToWhirlpool || isRealWorldWater) {
          // Swimming in water (always in Real World mode, or after escaping a whirlpool in Mix mode)
          animState = "swim";
          this._raftState = "none";
          if (moveDir !== 0) {
            const swimSpeed = (this._playKeys.shift ? 22.0 : 12.0) * s * (moveDir < 0 ? 0.6 : 1.0);
            const stepX = this._playerPos.x + fwdX * moveDir * swimSpeed * dt;
            const stepZ = this._playerPos.z + fwdZ * moveDir * swimSpeed * dt;
            const nextGroundY = this.sampleWorldHeight(stepX, stepZ);
            if (nextGroundY !== null) {
              this._playerPos.x = stepX;
              this._playerPos.z = stepZ;
              actualSpeed = swimSpeed;
              if (this.effects && Math.random() < dt * 14) {
                this.effects.emitRaftSplash(stepX, this._playerPos.y, stepZ, this._activeFluidType, s, 0.75);
              }
            }
          }
          const baseGroundY = this.sampleWorldHeight(this._playerPos.x, this._playerPos.z);
          const wave = this.sampleWaveOffset(this._playerPos.x, this._playerPos.z, fluidInfo);
          const swimY = (baseGroundY !== null ? baseGroundY : this._playerPos.y) + wave.dy;
          this._playerPos.y += (swimY - this._playerPos.y) * (1 - Math.exp(-dt * 14));
          // Strictly prevent explorer from ever going underwater beneath rising waves!
          if (this._playerPos.y < swimY) {
            this._playerPos.y = swimY;
          }
        } else {
        // Allow Spacebar wave-hop while rafting!
        if (wantJump && this._raftState === "rafting" && !this._raftAirborne) {
          this._raftAirborne = true;
          this._raftVelY = 10.5 * s;
          this._raftJumpCooldown = 0.7;
          if (this.effects) {
            this.effects.emitRaftSplash(this._playerPos.x, this._playerPos.y, this._playerPos.z, this._activeFluidType, s, 1.8);
          }
        }

        if (this._raftState === "none") {
          this._raftState = "deploying";
          this._raftTimer = 0;
          this._raftVelY = 0;
          this._raftAirborne = false;
        }

        if (this._raftState === "deploying") {
          this._raftTimer += dt;
          raftProgress = Math.min(1, this._raftTimer / this._raftDeployDuration);
          animState = "raft_deploy";
          const wave = this.sampleWaveOffset(this._playerPos.x, this._playerPos.z, fluidInfo);
          if (currY !== null) {
            const targetY = currY + wave.dy;
            this._playerPos.y = Math.max(targetY, this._playerPos.y + (targetY - this._playerPos.y) * (1 - Math.exp(-dt * 14)));
          }
          if (raftProgress >= 1) {
            this._raftState = "rafting";
          }
        } else {
          animState = "raft";
          if (moveDir !== 0) {
            const raftSpeed = (this._playKeys.shift ? 40.0 : 18.0) * s * (moveDir < 0 ? 0.6 : 1.0);
            const stepX = this._playerPos.x + fwdX * moveDir * raftSpeed * dt;
            const stepZ = this._playerPos.z + fwdZ * moveDir * raftSpeed * dt;
            const nextGroundY = this.sampleWorldHeight(stepX, stepZ);
            if (nextGroundY !== null) {
              this._playerPos.x = stepX;
              this._playerPos.z = stepZ;
              actualSpeed = raftSpeed;
              if (this.effects && !this._raftAirborne && Math.random() < dt * 18) {
                this.effects.emitRaftSplash(stepX, this._playerPos.y, stepZ, this._activeFluidType, s, 0.85);
              }
            }
          }

          // Sample live animated wave height, velocity, and local pitch/roll slope
          const baseGroundY = this.sampleWorldHeight(this._playerPos.x, this._playerPos.z);
          const wave = this.sampleWaveOffset(this._playerPos.x, this._playerPos.z, fluidInfo);
          const surfaceY = (baseGroundY !== null ? baseGroundY : this._playerPos.y) + wave.dy;

          const rightX = Math.cos(this._playerYaw);
          const rightZ = -Math.sin(this._playerYaw);
          const dProbe = Math.max(0.18, 4.5 * s);
          const baseFwd = this.sampleWorldHeight(this._playerPos.x + fwdX * dProbe, this._playerPos.z + fwdZ * dProbe);
          const baseRight = this.sampleWorldHeight(
            this._playerPos.x + rightX * dProbe,
            this._playerPos.z + rightZ * dProbe
          );
          const waveFwd = this.sampleWaveOffset(
            this._playerPos.x + fwdX * dProbe,
            this._playerPos.z + fwdZ * dProbe,
            fluidInfo
          );
          const waveRight = this.sampleWaveOffset(
            this._playerPos.x + rightX * dProbe,
            this._playerPos.z + rightZ * dProbe,
            fluidInfo
          );

          const surfFwdY = (baseFwd !== null ? baseFwd : baseGroundY || 0) + waveFwd.dy;
          const surfRightY = (baseRight !== null ? baseRight : baseGroundY || 0) + waveRight.dy;
          const rawPitch = -Math.atan2(surfFwdY - surfaceY, dProbe);
          const rawRoll = Math.atan2(surfRightY - surfaceY, dProbe);

          const tNow = this._fxTime;
          const swellPitch =
            -Math.atan2(waveFwd.dy - wave.dy, dProbe) * 5.2 -
            wave.vy * 1.1 -
            Math.sin(tNow * 2.2 + this._playerPos.x * 0.7) * 0.22 * (0.4 + wave.crestFactor);
          const swellRoll =
            Math.atan2(waveRight.dy - wave.dy, dProbe) * 4.8 +
            Math.cos(tNow * 1.85 + this._playerPos.z * 0.65) * 0.28 * (0.4 + wave.crestFactor);

          const maxTilt = 0.80; // ~46 degrees
          const targetPitch = Math.max(-maxTilt, Math.min(maxTilt, rawPitch + swellPitch));
          const targetRoll = Math.max(-0.58, Math.min(0.58, rawRoll + swellRoll));

          const tiltLerp = 1 - Math.exp(-dt * 6.5);
          const gravity = 28.0 * s;

          if (this._raftAirborne) {
            // Smooth airborne arc over a big wave crest (no branch chattering!)
            this._raftVelY -= gravity * dt;
            this._playerPos.y += this._raftVelY * dt;
            isAirborne = true;

            const airPitch = Math.max(-0.78, Math.min(0.60, -this._raftVelY / (7.5 * s)));
            this._raftPitch += (airPitch - this._raftPitch) * tiltLerp;
            this._raftRoll += (targetRoll * 0.65 - this._raftRoll) * tiltLerp;

            if (this._playerPos.y <= surfaceY && this._raftVelY <= 0) {
              const impact = Math.abs(this._raftVelY);
              this._playerPos.y = surfaceY;
              this._raftAirborne = false;
              this._raftVelY = 0;
              isAirborne = false;
              if (impact > 2.2 * s && this.effects) {
                const intensity = Math.min(3.0, impact / (3.2 * s));
                this.effects.emitRaftSplash(
                  this._playerPos.x,
                  surfaceY,
                  this._playerPos.z,
                  this._activeFluidType,
                  s,
                  intensity
                );
              }
            }
          } else {
            // Smooth critically-damped floating on the wave surface — NEVER dips underwater!
            const floatLerp = 1 - Math.exp(-dt * 14.0);
            this._playerPos.y += (surfaceY - this._playerPos.y) * floatLerp;
            if (this._playerPos.y < surfaceY) {
              this._playerPos.y = surfaceY;
            }

            this._raftPitch += (targetPitch - this._raftPitch) * tiltLerp;
            this._raftRoll += (targetRoll - this._raftRoll) * tiltLerp;

            // Launch cleanly off a big surging wave crest!
            const movingBoost = actualSpeed > 0 ? 1.0 + (this._playKeys.shift ? 0.65 : 0.35) : 0.72;
            const bigWaveTrigger = wave.crestFactor > 0.56 && wave.vy > 0.16;
            if (bigWaveTrigger && this._raftJumpCooldown <= 0) {
              this._raftAirborne = true;
              this._raftVelY = (5.4 + wave.crestFactor * 3.8) * s * movingBoost;
              this._raftJumpCooldown = 1.2 + Math.random() * 0.6;
              isAirborne = true;
              if (this.effects) {
                this.effects.emitRaftSplash(
                  this._playerPos.x,
                  surfaceY,
                  this._playerPos.z,
                  this._activeFluidType,
                  s,
                  1.5
                );
              }
            }
          }
        }
        }
      } else {
        // Back on solid land -> smoothly follow ground height, stow raft & restore raft if lost in whirlpool!
        if (currY !== null) {
          this._playerPos.y += (currY - this._playerPos.y) * (1 - Math.exp(-dt * 22.0));
        }
        this._raftState = "none";
        this._raftTimer = 0;
        this._raftVelY = 0;
        this._raftAirborne = false;
        this._raftLostToWhirlpool = false;
        this._activeWhirlpool = null;
        this._raftPitch = 0;
        this._raftRoll = 0;

        if (this._ropeState === "throwing") {
          // Complete the rope-throwing wind-up & flying arc
          this._throwTimer += dt;
          throwProgress = Math.min(1, this._throwTimer / this._throwDuration);
          animState = "throw";

          this.player.getRopeHandWorldPos(this._ropeHandVec);
          const flyT = throwProgress < 0.35 ? 0 : (throwProgress - 0.35) / 0.65;
          if (flyT > 0.01) {
            this._ropeTipVec.lerpVectors(this._ropeHandVec, this._ropeAnchor, flyT);
            this._ropeTipVec.y += Math.sin(flyT * Math.PI) * (2.6 * s);
            this.player.rope.update(this._ropeHandVec, this._ropeTipVec, (1 - flyT) * (1.4 * s));
          } else {
            this.player.rope.hide();
          }

          if (throwProgress >= 1) {
            this._ropeState = "climbing";
          }
        } else if (this._ropeState === "climbing") {
          // Climbing up steep mountain with taut anchored rope
          if (moveDir < 0 || (moveDir > 0 && slopeDeg < STEEP_EXIT_DEG)) {
            this._ropeState = "none";
            this.player.rope.hide();
          } else {
            animState = "climb";
            if (moveDir > 0) {
              const climbSpeed = (this._playKeys.shift ? 20.0 : 11.0) * s;
              const stepX = this._playerPos.x + fwdX * climbSpeed * dt;
              const stepZ = this._playerPos.z + fwdZ * climbSpeed * dt;
              const nextY = this.sampleWorldHeight(stepX, stepZ);
              if (nextY !== null) {
                this._playerPos.set(stepX, nextY, stepZ);
                actualSpeed = climbSpeed;
              }

              const distToAnchor = Math.hypot(
                this._ropeAnchor.x - this._playerPos.x,
                this._ropeAnchor.z - this._playerPos.z
              );
              if (distToAnchor < 2.6 * s) {
                if (slopeDeg >= STEEP_EXIT_DEG + 4) {
                  if (!this._beginRopeThrow(fwdX, fwdZ)) {
                    this._ropeState = "none";
                    this.player.rope.hide();
                  }
                } else {
                  this._ropeState = "none";
                  this.player.rope.hide();
                }
              }
            }

            if (this._ropeState === "climbing") {
              this.player.getRopeHandWorldPos(this._ropeHandVec);
              this.player.rope.update(this._ropeHandVec, this._ropeAnchor, 0.06 * s);
            }
          }
        } else {
          // Normal walking / sprinting on flat ground and gentle hills (NO rope!)
          this.player.rope.hide();

          if (moveDir > 0 && slopeDeg >= STEEP_ENTER_DEG) {
            if (this._beginRopeThrow(fwdX, fwdZ)) {
              animState = "throw";
            }
          }

          if (this._ropeState === "none" && moveDir !== 0) {
            const baseSpeed = (this._playKeys.shift ? 32.0 : 16.0) * s;
            const slopeFactor = Math.max(0.65, Math.min(1.15, 1.0 - slopeRad * 0.35));
            const speed = baseSpeed * slopeFactor * (moveDir < 0 ? 0.65 : 1.0);
            const stepX = this._playerPos.x + fwdX * moveDir * speed * dt;
            const stepZ = this._playerPos.z + fwdZ * moveDir * speed * dt;
            const nextY = this.sampleWorldHeight(stepX, stepZ);
            if (nextY !== null) {
              this._playerPos.x = stepX;
              this._playerPos.z = stepZ;
              actualSpeed = speed;
            }
            animState = this._playKeys.shift && moveDir > 0 ? "sprint" : "walk";
          }
        }
      }

      if (this.resolveSolidCollisions) this.resolveSolidCollisions(this._playerPos, 0.55 * s);
      // Apply transform & animate explorer
      this.player.root.position.copy(this._playerPos);
      this.player.root.rotation.y = this._playerYaw;
      this.player.updateAnimation(dt, {
        state: animState,
        speed: actualSpeed,
        slopeRad,
        throwProgress,
        raftProgress,
        fluidType: this._activeFluidType,
        raftPitch: this._raftPitch,
        raftRoll: this._raftRoll,
        isAirborne,
      });

      // Keep infinite terrain centered around explorer so they can walk forever
      if (this._isActiveInfinite && this._tileSpan > 0) {
        this._recenterInfiniteTiles(this._playerPos.x, this._playerPos.z);
      }

      // Gently re-center camera behind explorer when moving & not dragging (never while spinning in whirlpool!)
      if (moveDir !== 0 && !this._isDraggingPlayCam && !this._activeWhirlpool) {
        this._camYawOffset *= Math.max(0, 1 - dt * 2.5);
      }

      if (this._firstPerson) {
        // 1st-Person eye-level camera (keeps raft & climbing rope visible, never clips underground/underwater!)
        const eyeH =
          animState === "swim" ? 0.58 * s : this._raftState === "rafting" ? 1.18 * s : 1.62 * s;
        const surfAtEye = this.sampleRenderedSurfaceY(this._playerPos.x, this._playerPos.z);
        const eyeY = Math.max(this._playerPos.y + eyeH, surfAtEye !== null ? surfAtEye + 0.45 * s : -999);
        this.camera.position.set(this._playerPos.x, eyeY, this._playerPos.z);

        const lookYaw = this._playerYaw + this._camYawOffset;
        const pitch = this._fpPitch || 0;
        const lookDist = 10.0 * s;
        const cosP = Math.cos(pitch);
        this._camLookTarget.set(
          this._playerPos.x + Math.sin(lookYaw) * cosP * lookDist,
          eyeY + Math.sin(pitch) * lookDist,
          this._playerPos.z + Math.cos(lookYaw) * cosP * lookDist
        );
        this.camera.lookAt(this._camLookTarget);
      } else {
        // 3rd-person smooth follow camera with strict surface & tall-wave collision!
        const totalYaw = this._playerYaw + this._camYawOffset;
        const viewDist = this._activeWhirlpool ? this._camDist * 1.55 : this._camDist;
        const viewPitch = this._activeWhirlpool
          ? Math.max(this._camPitch, 0.56)
          : this._raftState === "rafting"
            ? Math.max(this._camPitch, 0.44)
            : this._camPitch;
        const horiz = Math.cos(viewPitch) * viewDist;
        const vert = Math.sin(viewPitch) * viewDist;

        const desiredX = this._playerPos.x - Math.sin(totalYaw) * horiz;
        const desiredZ = this._playerPos.z - Math.cos(totalYaw) * horiz;
        const desiredY = this._clampCameraAboveSurface(desiredX, this._playerPos.y + 1.85 * s + vert, desiredZ, s);

        const camLerp = 1 - Math.exp(-dt * 8.0);
        this.camera.position.x += (desiredX - this.camera.position.x) * camLerp;
        this.camera.position.y += (desiredY - this.camera.position.y) * camLerp;
        this.camera.position.z += (desiredZ - this.camera.position.z) * camLerp;

        this.camera.position.y = this._clampCameraAboveSurface(
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          s
        );

        const lookLerp = 1 - Math.exp(-dt * 12.0);
        this._camLookTarget.x += (this._playerPos.x - this._camLookTarget.x) * lookLerp;
        this._camLookTarget.y += (this._playerPos.y + 1.65 * s - this._camLookTarget.y) * lookLerp;
        this._camLookTarget.z += (this._playerPos.z - this._camLookTarget.z) * lookLerp;
        this.camera.lookAt(this._camLookTarget);
      }

      // Periodic HUD callback (~10 Hz)
      this._hudAccum += dt;
      if (this._hudAccum >= 0.1 && this.onPlayHudUpdate) {
        this._hudAccum = 0;
        const fluidWord = this._activeFluidType === "lava" ? "Lava" : "Water";
        const statusLabel =
          this._activeWhirlpool
            ? "Caught in Whirlpool! (Spinning!)"
            : animState === "swim"
              ? `Swimming (${fluidWord})`
              : animState === "fall_raft_deploy"
                ? `Falling — Deploying Raft (${fluidWord})!`
                : animState === "jump"
                  ? "Jumping / Falling"
                  : this._raftState === "deploying"
                    ? `Inflating Raft (${fluidWord})...`
                    : this._raftState === "rafting"
                      ? isAirborne
                        ? `Jumping Wave (${fluidWord})!`
                        : `Rafting on ${fluidWord}`
                      : this._ropeState === "throwing"
                        ? "Throwing Rope..."
                        : this._ropeState === "climbing"
                          ? "Climbing Steep Mountain"
                          : animState === "sprint"
                            ? "Sprinting"
                            : animState === "walk"
                              ? "Walking"
                              : "Standing";
        this.onPlayHudUpdate({
          status: statusLabel,
          region: rawFluid.regionName || null,
          slopeDeg: Math.round(slopeDeg),
          x: this._playerPos.x,
          y: this._playerPos.y,
          z: this._playerPos.z,
        });
      }
    }

  });
})(window);
