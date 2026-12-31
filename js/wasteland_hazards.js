/**
 * wasteland_hazards.js
 * Active Nuclear Wasteland Gauntlet Hazards (makes reaching Ground Zero a true skill challenge!):
 * 1) Shattered Concrete Debris & Twisted Steel Barricades (solid obstacles — slalom or blast with Q!)
 * 2) Rogue Wasteland Guardian Drones (orbit drops, fire plasma bolts, shoot down with Q for +250 coins!)
 * 3) Roaming Fire & Ash Tornadoes (Fire Whirlwinds — visible glowing core, pulls & spins vehicles!)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  class WastelandHazardManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.rubble = [];    // [{ mesh, x, y, z, rad, hp }]
      this.drones = [];    // [{ mesh, x, y, z, anchorX, anchorZ, ang, rad, hp, fireTimer }]
      this.bolts = [];     // [{ mesh, vx, vy, vz, life }]
      this.tornadoes = []; // [{ mesh, x, y, z, dirAng, turnTimer, spinPhase }]
      this._time = 0;
      this._seededAreaKey = "";
      this._trappedTornado = null;
      this._tornadoEscapeCooldown = 0;

      this._slabGeo = new THREE.BoxGeometry(1, 1, 1);
      this._boltGeo = new THREE.SphereGeometry(0.32, 6, 6);
    }

    clearAll() {
      for (const r of this.rubble) this.group.remove(r.mesh);
      for (const t of this.tornadoes) this.group.remove(t.mesh);
      this.rubble.length = 0;
      this.drones.length = 0;
      this.bolts.length = 0;
      this.tornadoes.length = 0;
      this._seededAreaKey = "";
      this._lastSeedX = undefined;
      this._lastSeedZ = undefined;
      this._trappedTornado = null;
    }

    _spawnRubbleNear(cx, cz, view3d) {
      const THREE = global.THREE;
      const concreteMat = new THREE.MeshLambertMaterial({ color: 0x292524 });
      const steelMat = new THREE.MeshLambertMaterial({ color: 0x57534e });
      const emberMat = new THREE.MeshBasicMaterial({ color: 0xea580c });

      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.35;
        const dist = 12 + Math.random() * 44;
        const rx = cx + Math.cos(ang) * dist;
        const rz = cz + Math.sin(ang) * dist;
        const ry = view3d.sampleWorldHeight(rx, rz);
        if (ry === null || (view3d.sampleFluidInfo && view3d.sampleFluidInfo(rx, rz).inFluid)) continue;

        const g = new THREE.Group();
        const w = 3.2 + Math.random() * 3.4;
        const h = 1.8 + Math.random() * 2.2;
        const d = 1.6 + Math.random() * 1.8;
        const slab = new THREE.Mesh(this._slabGeo, concreteMat);
        slab.scale.set(w, h, d);
        slab.position.y = h * 0.45;
        slab.rotation.z = (Math.random() - 0.5) * 0.35;
        g.add(slab);

        // Twisted steel girder sticking out of the shattered concrete
        const beam = new THREE.Mesh(this._slabGeo, steelMat);
        beam.scale.set(0.28, h * 1.45, 0.28);
        beam.position.set(w * 0.2, h * 0.85, 0);
        beam.rotation.z = 0.45;
        g.add(beam);

        const ember = new THREE.Mesh(this._slabGeo, emberMat);
        ember.scale.set(w * 0.5, 0.14, d * 0.5);
        ember.position.y = 0.08;
        g.add(ember);

        g.position.set(rx, ry, rz);
        g.rotation.y = Math.random() * Math.PI * 2;
        this.group.add(g);
        this.rubble.push({ mesh: g, x: rx, y: ry, z: rz, rad: Math.max(w, d) * 0.52, hp: 1 });
      }
    }

    _spawnDronesNear(cx, cz, view3d) {
      const THREE = global.THREE;
      const bodyMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2244 });
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(this._droneGeo, bodyMat));
        const eye = new THREE.Mesh(this._boltGeo, eyeMat);
        eye.position.set(0, 0, 0.85);
        g.add(eye);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 6, 14), ringMat);
        ring.rotation.x = Math.PI / 2;
        g.add(ring);

        const ang = (i / 3) * Math.PI * 2;
        const rad = 14 + i * 5;
        const dx = cx + Math.cos(ang) * rad;
        const dz = cz + Math.sin(ang) * rad;
        const sy = view3d.sampleWorldHeight(dx, dz);
        const dy = (sy !== null ? sy : 4) + 5.5 + i * 1.4;
        g.position.set(dx, dy, dz);
        this.group.add(g);
        this.drones.push({
          mesh: g, x: dx, y: dy, z: dz,
          anchorX: cx, anchorZ: cz, ang, rad,
          hp: 2, fireTimer: 1.6 + i * 0.9,
        });
      }
    }

    _getVortexTexture(isFire) {
      if (isFire && this._fireVortexTex) return this._fireVortexTex;
      if (!isFire && this._ashVortexTex) return this._ashVortexTex;
      if (typeof document === "undefined") return null;
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext("2d");
      ctx.clearRect(0, 0, 256, 256);
      // Streaked diagonal turbulent smoke/ash or glowing ember bands
      for (let i = 0; i < 42; i++) {
        const y0 = (i / 42) * 256;
        const grad = ctx.createLinearGradient(0, y0, 256, y0 + 52);
        if (isFire) {
          grad.addColorStop(0, "rgba(255, 115, 20, 0.0)");
          grad.addColorStop(0.45, "rgba(255, 140, 30, 0.65)");
          grad.addColorStop(0.7, "rgba(255, 220, 110, 0.85)");
          grad.addColorStop(1, "rgba(234, 88, 12, 0.0)");
        } else {
          const shade = 22 + (i % 5) * 10;
          grad.addColorStop(0, `rgba(${shade}, ${shade - 4}, ${shade - 6}, 0.12)`);
          grad.addColorStop(0.5, `rgba(${shade + 18}, ${shade + 8}, ${shade}, 0.78)`);
          grad.addColorStop(1, `rgba(${shade}, ${shade - 4}, ${shade - 6}, 0.18)`);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 4 + (i % 4) * 3;
        ctx.beginPath();
        ctx.moveTo(0, y0);
        ctx.bezierCurveTo(85, y0 + 22, 170, y0 + 38, 256, y0 + 58);
        ctx.stroke();
      }
      const tex = new global.THREE.CanvasTexture(c);
      tex.wrapS = global.THREE.RepeatWrapping;
      tex.wrapT = global.THREE.RepeatWrapping;
      tex.repeat.set(2, 3);
      if (isFire) this._fireVortexTex = tex;
      else this._ashVortexTex = tex;
      return tex;
    }

    _buildSculptedFunnelGeo(height, baseR, topExp, segments, isUnderwater) {
      const THREE = global.THREE;
      const pts = [];
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = isUnderwater ? -t * height : t * height;
        const r = isUnderwater
          ? baseR * (1.15 - t * 0.85) + Math.sin(t * Math.PI * 3) * 0.14
          : baseR + t * 1.4 + Math.pow(t, 2.35) * topExp + Math.sin(t * Math.PI * 5) * 0.18;
        pts.push(new THREE.Vector2(Math.max(0.18, r), y));
      }
      const geo = new THREE.LatheGeometry(pts, segments);
      // Add organic S-curve bend & spiral turbulence ribs so it looks like a real supercell vortex!
      const pos = geo.attributes && geo.attributes.position;
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const t = Math.abs(y) / Math.max(1, height);
          const ang = Math.atan2(z, x);
          const bendX = Math.sin(t * Math.PI * 1.25) * (isUnderwater ? 0.55 : 2.1) * t;
          const bendZ = Math.cos(t * Math.PI * 1.1) * (isUnderwater ? 0.45 : 1.5) * t;
          const rib = 1.0 + 0.08 * Math.sin(ang * 3.0 + t * 14.0);
          pos.setXYZ(i, x * rib + bendX, y, z * rib + bendZ);
        }
        pos.needsUpdate = true;
        if (geo.computeVertexNormals) geo.computeVertexNormals();
      }
      return geo;
    }

    _spawnTornadoesNear(cx, cz, view3d) {
      const THREE = global.THREE;
      if (!this._outerFunnelGeo) {
        this._outerFunnelGeo = this._buildSculptedFunnelGeo(32, 1.35, 11.5, 22, false);
        this._innerFunnelGeo = this._buildSculptedFunnelGeo(30, 0.72, 6.2, 18, false);
        this._underwaterGeo = this._buildSculptedFunnelGeo(11.5, 1.85, 0, 18, true);
      }
      const ashTex = this._getVortexTexture(false);
      const fireTex = this._getVortexTexture(true);
      const ashMat = new THREE.MeshLambertMaterial({
        color: 0x3b3532, map: ashTex, transparent: true, opacity: 0.76, side: THREE.DoubleSide, depthWrite: false,
      });
      const fireMat = new THREE.MeshBasicMaterial({
        color: 0xff7a1a, map: fireTex, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false,
      });
      const cloudMat = new THREE.MeshLambertMaterial({
        color: 0x1c1917, transparent: true, opacity: 0.84, depthWrite: false,
      });
      const waterTailMat = new THREE.MeshBasicMaterial({
        color: 0x5eead4, map: ashTex, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false,
      });
      const debrisMat = new THREE.MeshLambertMaterial({ color: 0x292524 });
      const emberMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, fog: false });

      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();

        // 1. Sculpted S-curved swirling outer ash funnel + counter-rotating glowing fire core
        const outer = new THREE.Mesh(this._outerFunnelGeo, ashMat);
        g.add(outer);
        const inner = new THREE.Mesh(this._innerFunnelGeo, fireMat);
        g.add(inner);

        // 2. Supercell Mesocyclone Wall Cloud cap at top of funnel
        const cap = new THREE.Group();
        cap.position.y = 31.0;
        for (let ci = 0; ci < 5; ci++) {
          const ca = (ci / 5) * Math.PI * 2;
          const puff = new THREE.Mesh(this._boltGeo, cloudMat);
          puff.scale.set(16 + (ci % 2) * 5, 5.5, 14 + (ci % 3) * 4);
          puff.position.set(Math.cos(ca) * 7.5, (ci % 2) * 1.4, Math.sin(ca) * 7.5);
          cap.add(puff);
        }
        g.add(cap);

        // 3. Swirling ground dust/spray collar at base
        const baseCollar = new THREE.Mesh(new THREE.TorusGeometry(3.1, 1.15, 8, 20), ashMat);
        baseCollar.rotation.x = Math.PI / 2;
        baseCollar.position.y = 0.85;
        g.add(baseCollar);

        // 4. 16 Orbiting 3D Debris Chunks & Glowing Fire Embers spiraling up the vortex
        const debrisRing = new THREE.Group();
        const particles = [];
        for (let di = 0; di < 16; di++) {
          const isEmber = di % 3 === 0;
          const chunk = new THREE.Mesh(isEmber ? this._boltGeo : this._slabGeo, isEmber ? emberMat : debrisMat);
          const hFrac = di / 16;
          const sc = isEmber ? 0.45 : (0.4 + (di % 3) * 0.25);
          chunk.scale.set(sc, sc * 0.7, sc * 1.3);
          debrisRing.add(chunk);
          particles.push({ mesh: chunk, phase: di * 1.37, hFrac, speed: 3.2 + (di % 4) * 0.9 });
        }
        g.add(debrisRing);

        // 5. Underwater Waterspout Tail (extends below surface when over water so diving submarines see it!)
        const underwaterTail = new THREE.Group();
        const tailMesh = new THREE.Mesh(this._underwaterGeo, waterTailMat);
        underwaterTail.add(tailMesh);
        for (let ri = 0; ri < 3; ri++) {
          const bubbleRing = new THREE.Mesh(new THREE.TorusGeometry(1.7 - ri * 0.42, 0.18, 6, 16), waterTailMat);
          bubbleRing.rotation.x = Math.PI / 2;
          bubbleRing.position.y = -2.2 - ri * 3.0;
          underwaterTail.add(bubbleRing);
        }
        underwaterTail.visible = false;
        g.add(underwaterTail);

        const ang = (i / 3) * Math.PI * 2 + Math.random() * 0.9;
        const tx = cx + Math.cos(ang) * 28;
        const tz = cz + Math.sin(ang) * 28;
        const ty = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(tx, tz) : view3d.sampleWorldHeight(tx, tz);
        g.position.set(tx, ty !== null ? ty : 2, tz);
        this.group.add(g);
        this.tornadoes.push({
          mesh: g, outer, inner, cap, baseCollar, underwaterTail, particles,
          x: tx, y: ty !== null ? ty : 2, z: tz,
          dirAng: Math.random() * Math.PI * 2,
          turnTimer: 2.5 + Math.random() * 2.0,
        });
      }
    }

    hitRubbleAt(sx, sz, hitRad, view3d) {
      for (let i = this.rubble.length - 1; i >= 0; i--) {
        const r = this.rubble[i];
        if (Math.hypot(r.x - sx, r.z - sz) < r.rad + hitRad) {
          this.group.remove(r.mesh);
          this.rubble.splice(i, 1);
          if (view3d && view3d.warZones) view3d.warZones._spawnExplosion(r.x, r.y + 1.0, r.z, 3.8, false, view3d, null);
          return true;
        }
      }
      return false;
    }

    hitDroneAt() {
      return false;
    }

    update(dt, focus, view3d, inRad) {
      this._time += dt;
      if (this._tornadoEscapeCooldown > 0) this._tornadoEscapeCooldown = Math.max(0, this._tornadoEscapeCooldown - dt);
      if (!inRad || !focus || !view3d) {
        if (this._trappedTornado && view3d && view3d.onFlightPrompt) view3d.onFlightPrompt(null);
        if (this.rubble.length > 0 || this.tornadoes.length > 0) this.clearAll();
        return;
      }

      // Continuously re-seed Fire & Ash Tornadoes (+ rubble) everywhere across the entire wasteland!
      const movedFar = this._lastSeedX === undefined || Math.hypot(focus.x - this._lastSeedX, focus.z - this._lastSeedZ) > 58;
      if (movedFar && !this._trappedTornado) {
        this.clearAll();
        this._lastSeedX = focus.x;
        this._lastSeedZ = focus.z;
        this._spawnRubbleNear(focus.x, focus.z, view3d);
        this._spawnTornadoesNear(focus.x, focus.z, view3d);
      }

      const ac = view3d._activeAircraft;
      const pPos = ac ? ac.root.position : view3d._playerPos;
      if (!pPos) return;
      if (ac && this._trappedTornado) {
        this._trappedTornado = null;
      }

      // 1. Solid collision against shattered concrete rubble (slalom around or blast with Q!)
      const pRad = ac ? 1.5 * (ac.scale || 1) : 0.65;
      for (const r of this.rubble) {
        if (ac && !ac.onGround) continue;
        const dx = pPos.x - r.x;
        const dz = pPos.z - r.z;
        const dist = Math.hypot(dx, dz);
        const minD = r.rad + pRad;
        if (dist < minD) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          pPos.x = r.x + nx * (minD + 0.05);
          pPos.z = r.z + nz * (minD + 0.05);
          if (ac) { ac.speed *= 0.25; ac.speedFrozen = false; }
        }
      }

      // 2. Roaming Fire & Ash Tornadoes / Waterspouts
      for (const t of this.tornadoes) {
        t.turnTimer -= dt;
        if (t.turnTimer <= 0) {
          t.turnTimer = 2.5 + Math.random() * 2.5;
          t.dirAng += (Math.random() - 0.5) * 2.2;
        }
        t.x += Math.sin(t.dirAng) * 9.5 * dt;
        t.z += Math.cos(t.dirAng) * 9.5 * dt;
        if (Math.hypot(t.x - focus.x, t.z - focus.z) > 65) {
          t.dirAng = Math.atan2(focus.x - t.x, focus.z - t.z);
        }
        const ty = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(t.x, t.z) : view3d.sampleWorldHeight(t.x, t.z);
        t.y = ty !== null ? ty : t.y;
        t.mesh.position.set(t.x, t.y, t.z);

        // Animate realistic counter-rotating vortex funnels, swaying wall cloud, spiraling debris & underwater tail!
        if (t.outer) t.outer.rotation.y += dt * 4.8;
        if (t.inner) t.inner.rotation.y -= dt * 7.2;
        if (t.cap) t.cap.rotation.y += dt * 0.8;
        if (t.baseCollar) {
          t.baseCollar.rotation.z += dt * 5.5;
          t.baseCollar.scale.setScalar(0.92 + 0.14 * Math.sin(this._time * 5.0));
        }
        if (t.particles) {
          for (const p of t.particles) {
            p.hFrac = (p.hFrac + dt * 0.24) % 1.0;
            const py = p.hFrac * 28.0;
            const rad = 1.9 + p.hFrac * 2.4 + Math.pow(p.hFrac, 2.2) * 9.0;
            const a = this._time * p.speed + p.phase;
            p.mesh.position.set(Math.cos(a) * rad, py, Math.sin(a) * rad);
            p.mesh.rotation.x += dt * 4.0;
            p.mesh.rotation.y += dt * 5.0;
          }
        }
        if (t.underwaterTail) {
          const inWater = Boolean(view3d.sampleFluidInfo && view3d.sampleFluidInfo(t.x, t.z).inFluid);
          t.underwaterTail.visible = inWater;
          if (inWater) t.underwaterTail.rotation.y -= dt * 5.4;
        }

        // If on-foot player is currently trapped inside this tornado -> swirl in funnel until SPACE is pressed!
        if (!ac && this._trappedTornado === t) {
          const spinA = this._time * 6.2;
          pPos.x = t.x + Math.cos(spinA) * 2.3;
          pPos.z = t.z + Math.sin(spinA) * 2.3;
          pPos.y = t.y + 3.6 + Math.sin(this._time * 4.5) * 0.8;
          view3d._playerYaw = (view3d._playerYaw || 0) + dt * 7.5;
          if (view3d.player && view3d.player.root) {
            view3d.player.root.position.copy(pPos);
            view3d.player.root.rotation.y = view3d._playerYaw;
          }
          if (view3d.onFlightPrompt) view3d.onFlightPrompt("🌪️ TRAPPED IN TORNADO! Press [SPACE] to break free!");
          if (view3d._playKeys && view3d._playKeys.jump) {
            const escAng = view3d._playerYaw || 0;
            pPos.x = t.x + Math.sin(escAng) * 19.0;
            pPos.z = t.z + Math.cos(escAng) * 19.0;
            const gy = view3d.sampleWorldHeight ? view3d.sampleWorldHeight(pPos.x, pPos.z) : t.y;
            pPos.y = gy !== null ? gy : t.y;
            this._trappedTornado = null;
            this._tornadoEscapeCooldown = 2.5;
            if (view3d.onFlightPrompt) view3d.onFlightPrompt(null);
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({ type: "end", text: "💨 Broke free from the tornado!" });
            }
          }
          continue;
        }

        const dx = t.x - pPos.x;
        const dz = t.z - pPos.z;
        const d = Math.hypot(dx, dz);
        // Wasteland-Exclusive vehicles have heavy magnetized chassis — 100% Fire-Tornado Immune!
        if (d < 16.0 && d > 0.1 && !(ac && ac.radiationImmune) && (ac || this._tornadoEscapeCooldown <= 0)) {
          const pull = (1 - d / 16.0) * 10.5 * dt;
          pPos.x += (dx / d) * pull;
          pPos.z += (dz / d) * pull;
          if (d < 5.8) {
            if (ac) {
              ac.yaw += dt * 4.2;
              if (view3d.nukes) view3d.nukes.playerHealth = Math.max(0, view3d.nukes.playerHealth - 15.0 * dt);
            } else if (!this._trappedTornado) {
              // On-foot player sucked into tornado: lose 1 Armor HP (or INSTANT DEATH if unprotected / 0 armor)!
              const maxA = DS.getPlayerMaxArmorHp ? DS.getPlayerMaxArmorHp() : 0;
              if (maxA > 0 && view3d._playerArmorHp === undefined) view3d._playerArmorHp = maxA;
              if (maxA > 0 && view3d._playerArmorHp > 0) {
                view3d._playerArmorHp -= 1;
                this._trappedTornado = t;
                if (view3d.warZones && view3d.warZones.onWarAlert) {
                  view3d.warZones.onWarAlert({
                    type: "start",
                    text: `🌪️ SUCKED INTO TORNADO! (-1 Armor HP · ${view3d._playerArmorHp}/${maxA} left) — Press [SPACE] to escape!`,
                  });
                }
              } else {
                // No armor protection (or armor broken) -> INSTANT DEATH!
                if (maxA > 0) view3d._playerArmorHp = maxA;
                this._tornadoEscapeCooldown = 3.0;
                if (view3d.warZones && view3d.warZones.onPlayerHit) {
                  view3d.warZones.onPlayerHit({ a: "Fire Tornado", b: "Wasteland" });
                }
              }
            }
          }
        }
      }
    }
  }

  DS.WastelandHazardManager = WastelandHazardManager;
})(window);
