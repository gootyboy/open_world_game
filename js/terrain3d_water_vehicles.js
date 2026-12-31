/**
 * terrain3d_water_vehicles.js
 * Boat & Diveable Submarine physics, wave buoyancy, underwater diving/surfacing,
 * underwater deep-blue visual tint, and HUD updates for Terrain3DView.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  Object.assign(DS.Terrain3DView.prototype, {
    findCarrierDeckAt(wx, wz, requireStill = true) {
      if (this._skipCarrierDeck) return null;
      // 1. Check Player-Owned Aircraft Carriers (must be still when landing!)
      if (this.airports && this.airports.aircraft) {
        for (const ac of this.airports.aircraft) {
          if (!ac || !ac.isPlayerCarrier || !ac.root || !ac.root.visible) continue;
          const sc = ac.scale || 1.0;
          if (requireStill && Math.abs(ac.speed || 0) > 3.5 * sc) continue;
          const dx = wx - ac.root.position.x;
          const dz = wz - ac.root.position.z;
          const c = Math.cos(-(ac.yaw || 0));
          const s = Math.sin(-(ac.yaw || 0));
          const lx = dx * c - dz * s;
          const lz = dx * s + dz * c;
          const halfW = (ac.deckWid || 6.8) * sc * 0.62;
          const halfL = (ac.deckLen || 20.0) * sc * 0.56;
          if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL) {
            return { y: ac.root.position.y + (ac.deckY || 2.2) * sc + 0.08, isEnemy: false, ship: ac };
          }
        }
      }
      // 2. Check Enemy Aircraft Carriers (landable when still or moving slowly!)
      if (this.warships && this.warships.warships) {
        for (const ship of this.warships.warships) {
          if (!ship || ship.kind !== "carrier" || ship.sinking) continue;
          if (requireStill && Math.abs(ship.speed || 0) > 3.2) continue;
          const dx = wx - ship.x;
          const dz = wz - ship.z;
          const c = Math.cos(-(ship.yaw || 0));
          const s = Math.sin(-(ship.yaw || 0));
          const lx = dx * c - dz * s;
          const lz = dx * s + dz * c;
          const halfW = (ship.deckWid || 6.8) * 0.68;
          const halfL = (ship.deckLen || 20.0) * 0.58;
          if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL) {
            return { y: ship.y + (ship.deckY || 2.2) + 0.08, isEnemy: true, ship };
          }
        }
      }
      return null;
    },

    findNearbyEnemyWarship(x, y, z, maxDist) {
      if (!this.warships || !this.warships.warships) return null;
      let best = null;
      let bestDist = maxDist;
      for (const ship of this.warships.warships) {
        if (!ship || ship.sinking) continue;
        const hullPad = Math.max(4.5, (ship.deckLen || 14.0) * 0.54);
        const d = Math.max(0, Math.hypot(ship.x - x, ship.z - z) - hullPad);
        if (d < bestDist && Math.abs(ship.y + (ship.deckY || 1.5) - y) < maxDist * 2.2 + 6.0) {
          bestDist = d;
          best = ship;
        }
      }
      return best;
    },

    captureEnemyWarship(ship) {
      if (!ship || ship.sinking || !this.warships || !this.airports || !this.militaryVehicles) return false;
      const idx = this.warships.warships.indexOf(ship);
      if (idx < 0) return false;

      // Remove enemy warship & its hostile carrier jets
      this.warships.group.remove(ship.mesh);
      this.warships.warships.splice(idx, 1);
      if (this.warAirbaseAI && this.warAirbaseAI.jets) {
        for (let i = this.warAirbaseAI.jets.length - 1; i >= 0; i--) {
          if (this.warAirbaseAI.jets[i].homeRef === ship) {
            this.warAirbaseAI.group.remove(this.warAirbaseAI.jets[i].mesh);
            this.warAirbaseAI.jets.splice(i, 1);
          }
        }
      }

      // Spawn captured friendly Player Warship at the exact same spot & board it!
      const kind = ship.kind === "carrier" ? "carrier_player" : "destroyer_player";
      const captured = this.militaryVehicles._createMilitaryByKind(kind, this);
      if (!captured) return false;
      captured.movedByPlayer = true;
      captured.root.position.set(ship.x, ship.y, ship.z);
      captured.yaw = ship.yaw || 0;
      captured.root.rotation.y = captured.yaw;
      captured.speed = 0;
      this.airports.aircraft.push(captured);

      this._activeAircraft = captured;
      this._inAir = false;
      this._raftState = "none";
      this._ropeState = "none";
      this._camYawOffset = 0;
      this._fpPitch = 0;
      if (this.player) {
        this.player.root.visible = false;
        this.player.rope.hide();
      }
      if (DS.inventory) DS.inventory.add(kind, captured.label);
      if (this.warZones && this.warZones.onWarAlert) {
        this.warZones.onWarAlert({
          type: "end",
          text: `🏴‍☠️ CAPTURED! You took over the ${ship.label}! (Added to Inventory!)`,
        });
      }
      return true;
    },

    toggleSubmarinePeriscope() {
      const ac = this._activeAircraft;
      if (!ac || !ac.canDive) return false;
      ac.periscopeActive = !ac.periscopeActive;
      if (!ac.periscopeActive && this.onPeriscopeUpdate) {
        this.onPeriscopeUpdate(null);
      }
      return ac.periscopeActive;
    },

    _updateWaterVehicle(dt, ac, keys, isRealWorld) {
      const sc = ac.scale;
      const pos = ac.root.position;
      const fwdInput = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
      const revInput = Boolean(keys.reverse);
      const turnInput = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      const diveInput = (keys.shift ? 1 : 0) - (keys.jump ? 1 : 0);

      const cfgSpd = (DS.CONFIG && DS.CONFIG.speeds && DS.CONFIG.speeds[ac.type]) || {
        realWorld: 26.0,
        mix: 16.0,
        maxMphReal: 75,
        maxMphMix: 48,
        maxDiveDepth: 14.0,
      };
      const maxSpeed = (isRealWorld ? cfgSpd.realWorld : cfgSpd.mix) * sc;
      const maxRev = maxSpeed * 0.42;
      const accel = maxSpeed * 0.65;
      const brakeDecel = maxSpeed * 1.15;

      if ((fwdInput !== 0 || revInput) && ac.speedFrozen) {
        ac.speedFrozen = false;
      }

      if (ac.speedFrozen) {
        ac.speed = ac.frozenSpeed || 0;
      } else if (revInput) {
        ac.speed = Math.max(-maxRev, ac.speed - accel * 0.8 * dt);
      } else if (fwdInput > 0) {
        ac.speed = Math.min(maxSpeed, ac.speed + accel * dt);
      } else if (fwdInput < 0) {
        if (ac.speed > 0.2 * sc) ac.speed = Math.max(0, ac.speed - brakeDecel * dt);
        else ac.speed = Math.max(-maxRev, ac.speed - accel * 0.7 * dt);
      } else {
        ac.speed *= Math.exp(-1.15 * dt);
        if (Math.abs(ac.speed) < 0.06 * sc) ac.speed = 0;
      }

      const steerSign = ac.speed < -0.1 ? -1 : 1;
      const steerRate = ac.type === "speedboat" || ac.type === "patrol_boat" ? 1.85 : 1.25;
      const steerFactor = Math.max(0.35, Math.min(1, Math.abs(ac.speed) / Math.max(0.1, 4.0 * sc)));
      ac.yaw += turnInput * steerRate * steerFactor * steerSign * dt;

      const fwdX = Math.sin(ac.yaw);
      const fwdZ = Math.cos(ac.yaw);
      const nextX = pos.x + fwdX * ac.speed * dt;
      const nextZ = pos.z + fwdZ * ac.speed * dt;

      // Stay in water & enforce solid ship-to-ship collisions (never pass through other warships!)
      this._skipCarrierDeck = true;
      const nextFluid = this.sampleFluidInfo(nextX, nextZ);
      this._skipCarrierDeck = false;
      if (nextFluid.inFluid) {
        const myRad =
          ac.type === "carrier_player" ? 7.8 * sc
            : ac.type === "destroyer_player" ? 4.8 * sc
              : ac.type === "cargo_ship" ? 3.8 * sc
                : 2.0 * sc;
        let blocked = false;
        const checkShipHit = (ox, oy, oz, oRad) => {
          if (Math.abs(pos.y - oy) > 2.4 * sc) return;
          const dx = nextX - ox;
          const dz = nextZ - oz;
          const minD = myRad + oRad;
          const d = Math.hypot(dx, dz);
          if (d < minD) {
            blocked = true;
            const nx = d > 1e-4 ? dx / d : Math.sin(ac.yaw + Math.PI);
            const nz = d > 1e-4 ? dz / d : Math.cos(ac.yaw + Math.PI);
            pos.x = ox + nx * (minD + 0.08 * sc);
            pos.z = oz + nz * (minD + 0.08 * sc);
          }
        };
        if (this.warships && this.warships.warships) {
          for (const ws of this.warships.warships) {
            if (!ws || ws.sinking) continue;
            const wRad = Math.max(3.5, (ws.deckWid || 5.0) * 0.85);
            checkShipHit(ws.x, ws.y, ws.z, wRad);
          }
        }
        if (this.airports && this.airports.aircraft) {
          for (const other of this.airports.aircraft) {
            if (!other || other === ac || !other.isWaterVehicle || !other.root) continue;
            const osc = other.scale || 1.0;
            const oRad =
              other.type === "carrier_player" ? 7.8 * osc
                : other.type === "destroyer_player" ? 4.8 * osc
                  : other.type === "cargo_ship" ? 3.8 * osc
                    : 2.0 * osc;
            checkShipHit(other.root.position.x, other.root.position.y, other.root.position.z, oRad);
          }
        }
        if (blocked) {
          ac.speed *= 0.15;
          ac.speedFrozen = false;
        } else {
          pos.x = nextX;
          pos.z = nextZ;
        }
      } else {
        ac.speed = 0;
        ac.speedFrozen = false;
      }

      // Submarine Diving (Shift = Dive, Space = Surface) vs Surface Boat Wave Buoyancy!
      this._skipCarrierDeck = true;
      const baseWaterY = this.sampleRenderedSurfaceY(pos.x, pos.z);
      const surfY = baseWaterY !== null ? baseWaterY : pos.y;
      if (ac.canDive) {
        this._skipCarrierDeck = false;
        const maxDive = (cfgSpd.maxDiveDepth || 14.0) * sc;
        if (diveInput !== 0) {
          ac.diveDepth = Math.max(0, Math.min(maxDive, (ac.diveDepth || 0) + diveInput * 5.2 * sc * dt));
        }
        pos.y = surfY - (ac.diveDepth || 0);
        ac.pitch += (diveInput * 0.22 - ac.pitch) * Math.min(1, dt * 4.5);
        ac.roll += (-turnInput * 0.14 - ac.roll) * Math.min(1, dt * 4.5);
        ac.onGround = (ac.diveDepth || 0) < 0.8 * sc;
      } else {
        ac.diveDepth = 0;
        pos.y = surfY + 0.08 * sc;
        const probe = 1.6 * sc;
        const hF = this.sampleRenderedSurfaceY(pos.x + fwdX * probe, pos.z + fwdZ * probe);
        const hB = this.sampleRenderedSurfaceY(pos.x - fwdX * probe, pos.z - fwdZ * probe);
        this._skipCarrierDeck = false;
        const wavePitch = hF !== null && hB !== null ? Math.atan2(hB - hF, probe * 2) * 0.65 : 0;
        ac.pitch += (Math.max(-0.35, Math.min(0.35, wavePitch)) - ac.pitch) * Math.min(1, dt * 5.0);
        ac.roll += (-turnInput * steerFactor * 0.18 - ac.roll) * Math.min(1, dt * 5.0);
        ac.onGround = true;
      }

      // Wake spray particles on surface
      if (this.effects && (ac.diveDepth || 0) < 0.5 * sc && Math.abs(ac.speed) > 2.5 * sc && Math.random() < dt * 16) {
        this.effects.emitRaftSplash(pos.x - fwdX * 1.6 * sc, surfY, pos.z - fwdZ * 1.6 * sc, "water", sc * 0.5, 0.9);
      }

      // Underwater deep-blue tint when submerged in a Submarine (clear horizon sky when looking through Periscope!)
      const periscopeOn = Boolean(ac.canDive && ac.periscopeActive);
      if (this.scene && this.scene.background) {
        const subFactor = ac.canDive && !periscopeOn ? Math.min(1, (ac.diveDepth || 0) / Math.max(0.5, 2.5 * sc)) : 0;
        if (subFactor > 0.05) {
          this.scene.background.setRGB(0.02, 0.10 + (1 - subFactor) * 0.12, 0.24 + (1 - subFactor) * 0.16);
        } else if (periscopeOn) {
          this.scene.background.setHex(0x87b5d8);
        }
      }
      if (ac.canDive && ac.updatePeriscope) {
        const extendLocal = Math.max(1.2, ((surfY + 2.35 * sc) - pos.y) / Math.max(0.05, sc) - 1.95);
        ac.updatePeriscope(periscopeOn, extendLocal, this._camYawOffset || 0);
      }

      // Auto-repair armored water vehicles (Submarine / Patrol Boat) outside war zones
      let repairing = false;
      if (ac.isMilitary && ac.armorHp < ac.maxArmorHp) {
        const inWar = this.warZones && this.warZones.getWarAtWorldXZ(pos.x, pos.z, this._tileSpan || 64);
        const repInt = (DS.CONFIG && DS.CONFIG.armorHp && DS.CONFIG.armorHp.repairIntervalSec) || 2.2;
        if (!inWar) {
          repairing = true;
          ac._repairTimer = (ac._repairTimer || 0) + dt;
          if (ac._repairTimer >= repInt) {
            ac._repairTimer = 0;
            ac.armorHp = Math.min(ac.maxArmorHp, ac.armorHp + 1);
          }
        } else {
          ac._repairTimer = 0;
        }
      }

      // Sync player & infinite streaming
      this._playerPos.copy(pos);
      this._playerYaw = ac.yaw;
      if (this._isActiveInfinite && this._tileSpan > 0) {
        this._recenterInfiniteTiles(pos.x, pos.z);
      }

      // Speedometer Dial HUD
      if (this.onFlightSpeedUpdate) {
        const maxMph = isRealWorld ? cfgSpd.maxMphReal : cfgSpd.maxMphMix;
        const mph = Math.round(Math.min(maxMph, (Math.abs(ac.speed) / Math.max(1e-4, maxSpeed)) * maxMph));
        const depthM = Math.round((ac.diveDepth || 0) * 6.5);
        const status = ac.speedFrozen
          ? "Speed Freezed"
          : ac.speed < -0.15 * sc
            ? "REVERSE"
            : ac.canDive && depthM > 2
              ? `SUBMERGED ${depthM}m`
              : mph < 3
                ? "ANCHORED"
                : "SAILING";
        this.onFlightSpeedUpdate({ mph, maxMph, status, frozen: Boolean(ac.speedFrozen), type: ac.type });
      }

      // Prompt bar
      const armorTag = ac.isMilitary
        ? repairing
          ? `🔧 Repairing... (${ac.armorHp}/${ac.maxArmorHp} HP) · `
          : `🛡️ ${ac.armorHp}/${ac.maxArmorHp} HP · `
        : "";
      if (ac.canDive) {
        const periLabel = periscopeOn ? "🔭 PERISCOPE UP (P Lower) · " : "P Periscope · ";
        this._setFlightPrompt(`${armorTag}${ac.label} · ${periLabel}W/S Move · A/D Steer · Shift Dive · Space Surface · Q Torpedo · E Exit`);
      } else if (ac.type === "patrol_boat") {
        this._setFlightPrompt(`${armorTag}Missile Patrol Boat · W/S Throttle · A/D Steer · Q Fire Missile · R Reverse · F Freeze · E Exit`);
      } else {
        this._setFlightPrompt(`${ac.label} · W/S Throttle · A/D Steer · R Reverse · F Freeze · E Exit`);
      }

      // Camera (1st-person Periscope above water, 1st-person helm, OR 3rd-person chase)
      if (periscopeOn) {
        if (ac.exteriorGroup) ac.exteriorGroup.visible = false;
        if (ac.cockpitInterior) ac.cockpitInterior.visible = false;
        const lensY = Math.max(surfY + 2.35 * sc, pos.y + 3.6 * sc);
        const lookYaw = ac.yaw + (this._camYawOffset || 0);
        const pitch = Math.max(-0.32, Math.min(0.45, this._fpPitch || 0));
        const cosP = Math.cos(pitch);
        this.camera.position.set(pos.x, lensY, pos.z);
        this._camLookTarget.set(
          pos.x + Math.sin(lookYaw) * cosP * 32 * sc,
          lensY + Math.sin(pitch) * 32 * sc,
          pos.z + Math.cos(lookYaw) * cosP * 32 * sc
        );
        this.camera.lookAt(this._camLookTarget);
        if (this.onPeriscopeUpdate) {
          const hdg = ((Math.round((lookYaw * 180) / Math.PI) % 360) + 360) % 360;
          const depthM = Math.round((ac.diveDepth || 0) * 6.5);
          this.onPeriscopeUpdate({
            active: true,
            headingDeg: hdg,
            depthM,
            label: ac.label || "Submarine",
            isStealth: ac.type === "stealth_sub",
          });
        }
      } else {
        if (this.onPeriscopeUpdate) this.onPeriscopeUpdate(null);
        if (ac.setFirstPersonView) ac.setFirstPersonView(Boolean(this._firstPerson));
        if (this._firstPerson) {
          ac.root.updateMatrixWorld(true);
          const eyeWorld = ac.fpEyeLocal
            ? ac.fpEyeLocal.clone().applyMatrix4(ac.body.matrixWorld)
            : pos.clone().add(new global.THREE.Vector3(0, 1.2 * sc, 0));
          this.camera.position.copy(eyeWorld);
          const lookYaw = ac.yaw + this._camYawOffset;
          const pitch = (this._fpPitch || 0) - ac.pitch * 0.7;
          const cosP = Math.cos(pitch);
          this._camLookTarget.set(
            eyeWorld.x + Math.sin(lookYaw) * cosP * 24 * sc,
            eyeWorld.y + Math.sin(pitch) * 24 * sc,
            eyeWorld.z + Math.cos(lookYaw) * cosP * 24 * sc
          );
          this.camera.lookAt(this._camLookTarget);
        } else {
          if (!this._isDraggingPlayCam) this._camYawOffset *= Math.max(0, 1 - dt * 2.5);
          const totalYaw = ac.yaw + this._camYawOffset;
          const chaseDist =
            (ac.type === "carrier_player" ? 28.0
              : ac.type === "destroyer_player" ? 18.0
                : ac.type === "cargo_ship" ? 14.5
                  : 8.5) * sc;
          const chasePitch = Math.max(0.20, Math.min(0.85, this._camPitch));
          const horiz = Math.cos(chasePitch) * chaseDist;
          const vert = Math.sin(chasePitch) * chaseDist;
          const camBaseLift =
            (ac.type === "carrier_player" ? 3.8
              : ac.type === "destroyer_player" ? 2.5
                : 1.8) * sc;
          const lookLift =
            (ac.type === "carrier_player" ? 2.2
              : ac.type === "destroyer_player" ? 1.5
                : 0.9) * sc;
          const desiredX = pos.x - Math.sin(totalYaw) * horiz;
          const desiredZ = pos.z - Math.cos(totalYaw) * horiz;
          const desiredY = pos.y + camBaseLift + vert;
          const lerpK = 1 - Math.exp(-dt * 7.5);
          this.camera.position.x += (desiredX - this.camera.position.x) * lerpK;
          this.camera.position.y += (desiredY - this.camera.position.y) * lerpK;
          this.camera.position.z += (desiredZ - this.camera.position.z) * lerpK;
          this._camLookTarget.set(pos.x, pos.y + lookLift, pos.z);
          this.camera.lookAt(this._camLookTarget);
        }
      }
    },
  });
})(window);
