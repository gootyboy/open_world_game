/**
 * alien_liftoff.js
 * Epic Mars Liftoff Cinematic (Triggered by pressing "C" in 🛸 Alien Spaceship with 🟣 Antimatter Core):
 * 1. Ignition & vertical launch with pulsing purple/cyan antimatter exhaust rings
 * 2. Blasts straight through the cloud-level 3D Butterfly Nebula
 * 3. Breaks into Outer Space revealing the WHOLE 3D rotating Planet Earth globe shrinking beneath you
 *    (textured from DS.buildHighDetailEarthCanvas + glowing atmosphere halo + distant red Mars ahead!)
 * 4. Press SPACE anytime once in orbit to return smoothly to Earth (Mars landing coming in next chapter!)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  class AlienLiftoffManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.active = false;
      this.phase = "idle"; // idle | launch | nebula | space_orbit
      this.elapsed = 0;
      this.ship = null;
      this.savedPos = null;
      this.earthMesh = null;
      this.atmoMesh = null;
      this.marsMesh = null;
      this.rings = [];
      this._ringGeo = new THREE.TorusGeometry(3.2, 0.22, 8, 28);
      this._ringGeo.rotateX(Math.PI / 2);
    }

    _buildSpaceBodies(view3d) {
      if (this.earthMesh) return;
      const THREE = global.THREE;

      // Build crisp Planet Earth texture from our own high-detail Earth map canvas (100% offline!)
      let earthMat;
      const rw = DS.REAL_WORLD_BIOME;
      if (DS.buildHighDetailEarthCanvas && rw && THREE.CanvasTexture && global.document) {
        rw._ensureBaked();
        const canvas = DS.buildHighDetailEarthCanvas(rw);
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        const isWasteland = Boolean(view3d && view3d.nukes && view3d.nukes.nukedZones && view3d.nukes.nukedZones.some((z) => z && z.radiusDeg >= 300));
        earthMat = new THREE.MeshBasicMaterial({
          map: tex,
          color: isWasteland ? 0xa3b899 : 0xffffff,
          fog: false,
        });
      } else {
        earthMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, fog: false });
      }

      // Whole 3D Planet Earth Globe
      this.earthMesh = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), earthMat);
      this.earthMesh.visible = false;
      this.group.add(this.earthMesh);

      // Glowing Cyan/Blue Atmospheric Halo around Earth
      this.atmoMesh = new THREE.Mesh(
        new THREE.SphereGeometry(188, 36, 24),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.22,
          side: THREE.BackSide,
          fog: false,
        })
      );
      this.atmoMesh.visible = false;
      this.group.add(this.atmoMesh);

      // Distant Red Planet Mars glowing ahead in the Solar System!
      this.marsMesh = new THREE.Mesh(
        new THREE.SphereGeometry(22, 24, 16),
        new THREE.MeshBasicMaterial({ color: 0xd9532f, fog: false })
      );
      this.marsMesh.visible = false;
      this.group.add(this.marsMesh);
    }

    startLiftoff(view3d) {
      if (this.active || !view3d || !view3d._activeAircraft) return false;
      const ac = view3d._activeAircraft;
      this.active = true;
      this.phase = "launch";
      this.elapsed = 0;
      this.ship = ac;
      this.savedPos = {
        x: ac.root.position.x,
        y: ac.root.position.y,
        z: ac.root.position.z,
        yaw: ac.yaw || 0,
      };
      ac.onGround = false;
      ac.speed = 0;
      ac.speedFrozen = false;
      this._buildSpaceBodies(view3d);

      // Ensure 3D Butterfly Nebula & deep-space starfield are visible during liftoff!
      if (DS.alienSupernova && DS.alienSupernova._ensureNebulaDome) {
        DS.alienSupernova._ensureNebulaDome();
        DS.alienSupernova.nebulaActive = true;
      }
      if (view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: "🚀 ANTIMATTER LIFTOFF INITIATED! Ascending through the 3D Butterfly Nebula into Deep Space...",
        });
      }
      return true;
    }

    tryReturnToEarth(view3d) {
      if (!this.active || this.phase !== "space_orbit") return false;
      this.active = false;
      this.phase = "idle";
      if (this.earthMesh) this.earthMesh.visible = false;
      if (this.atmoMesh) this.atmoMesh.visible = false;
      if (this.marsMesh) this.marsMesh.visible = false;
      for (const r of this.rings) this.group.remove(r.mesh);
      this.rings.length = 0;
      if (view3d && view3d.terrainGroup) view3d.terrainGroup.visible = true;
      if (this.ship && this.savedPos) {
        this.ship.root.position.set(this.savedPos.x, Math.max(this.savedPos.y, 18), this.savedPos.z);
        this.ship.pitch = 0;
        this.ship.roll = 0;
        this.ship.speed = 0;
      }
      if (view3d && view3d._setFlightPrompt) view3d._setFlightPrompt("");
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({ type: "end", text: "🌍 Returned to Earth orbit!" });
      }
      return true;
    }

    _spawnExhaustRing(x, y, z) {
      const THREE = global.THREE;
      const m = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xe879f9 : 0x22d3ee, transparent: true, opacity: 0.85, fog: false })
      );
      m.position.set(x, y, z);
      this.group.add(m);
      this.rings.push({ mesh: m, life: 1.1, maxLife: 1.1 });
    }

    update(dt, view3d) {
      if (!this.active || !this.ship || !view3d) return;
      this.elapsed += dt;
      const ac = this.ship;
      const p = ac.root.position;

      // Animate pulsing antimatter exhaust rings
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        const prog = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(1 + prog * 4.5);
        r.mesh.material.opacity = Math.max(0, (1 - prog) * 0.85);
        if (r.life <= 0) { this.group.remove(r.mesh); this.rings.splice(i, 1); }
      }
      if (this.elapsed < 10.0 && Math.random() < dt * 8) {
        this._spawnExhaustRing(p.x, p.y - 2.0, p.z);
      }

      if (this.elapsed < 3.5) {
        // Stage 1: Ignition & vertical acceleration toward cloud-level Butterfly Nebula
        this.phase = "launch";
        const climbSpd = 12 + this.elapsed * 14;
        p.y += climbSpd * dt;
        ac.pitch = -0.35 * Math.min(1, this.elapsed / 1.2);
        ac.yaw += dt * 0.45;
      } else if (this.elapsed < 7.5) {
        // Stage 2: Blasting straight THROUGH the glowing 3D Butterfly Nebula!
        this.phase = "nebula";
        p.y += 68 * dt;
        ac.pitch = -0.45;
        ac.yaw += dt * 0.8;
      } else {
        // Stage 3: Outer Space — hide flat terrain & reveal the WHOLE 3D rotating Planet Earth shrinking below!
        if (this.phase !== "space_orbit") {
          this.phase = "space_orbit";
          if (view3d.terrainGroup) view3d.terrainGroup.visible = false;
          if (this.earthMesh) this.earthMesh.visible = true;
          if (this.atmoMesh) this.atmoMesh.visible = true;
          if (this.marsMesh) this.marsMesh.visible = true;
          if (view3d._setFlightPrompt) {
            view3d._setFlightPrompt("🌌 DEEP SPACE · Whole Earth Below · 🔴 Mars Ahead (Coming Soon!) · Press SPACE to Return to Earth");
          }
          if (view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({
              type: "end",
              text: "🌌 YOU HAVE LEFT EARTH! Look back at the whole planet — 🔴 Mars awaits in the next update!",
            });
          }
        }
        const tSpace = this.elapsed - 7.5;
        p.y += Math.max(4, 32 * Math.exp(-tSpace * 0.25)) * dt;
        ac.pitch = -0.15;
        ac.yaw += dt * 0.22;

        // Position the whole 3D Earth shrinking smoothly below & behind the spaceship!
        const earthDrop = 235 + Math.min(340, tSpace * 42);
        if (this.earthMesh) {
          this.earthMesh.position.set(p.x, p.y - earthDrop, p.z + 110);
          this.earthMesh.rotation.y += dt * 0.08;
        }
        if (this.atmoMesh && this.earthMesh) {
          this.atmoMesh.position.copy(this.earthMesh.position);
        }
        if (this.marsMesh) {
          this.marsMesh.position.set(p.x + 180, p.y + 140, p.z - 520);
          this.marsMesh.rotation.y += dt * 0.12;
        }
      }

      ac.root.rotation.y = ac.yaw;
      if (ac.body) ac.body.rotation.x = ac.pitch;

      // Dramatic sweeping cinematic camera looking past the spaceship toward the whole Earth & Nebula!
      if (view3d.camera) {
        if (this.phase === "space_orbit" && this.earthMesh) {
          view3d.camera.position.set(p.x + 18, p.y + 14, p.z - 28);
          view3d.camera.lookAt(p.x, p.y - 38, p.z + 35);
        } else {
          view3d.camera.position.set(p.x - Math.sin(ac.yaw) * 20, p.y + 8, p.z - Math.cos(ac.yaw) * 20);
          view3d.camera.lookAt(p.x, p.y + 4, p.z);
        }
      }
    }

    getHudRows() {
      if (!this.active) return [];
      const txt = this.phase === "space_orbit" ? "🌌 IN DEEP SPACE · [SPACE] Return" : "🚀 LIFTOFF IN PROGRESS...";
      return [`<div class="timer-pill timer-drop" style="background:linear-gradient(90deg,rgba(192,38,211,0.8),rgba(34,211,238,0.75));"><span>${txt}</span><span class="timer-clock">🚀</span></div>`];
    }
  }

  DS.AlienLiftoffManager = AlienLiftoffManager;
})(window);
