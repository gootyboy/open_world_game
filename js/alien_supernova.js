/**
 * alien_supernova.js
 * Level 3 Boss Epic Defeat Sequence & Procedural Butterfly Nebula Sky:
 * 1. Outer shell collapses leaving the pulsing purple Antimatter Core suspended in the sky (3s)
 * 2. 30-second global countdown: "⚠️ ANTIMATTER CORE IMPLOSION — DIVE UNDERWATER! 30s..."
 * 3. Massive Earth-wide Supernova explosion scorching terrain & filling the sky
 * 4. Survival outcomes (always keeps Lv.3 Boss Victory!):
 *    - Underwater: safe, keeps vehicle & armor
 *    - Caught outside: vehicle & armor destroyed;
 *        * Sky -> freefalls to ground/water and chains into Land Crater or Underwater Plunge
 *        * Land -> ground collapses into a crater beneath you ("Press SPACE to climb out")
 *        * Water surface -> pulled deep underwater ("Press SPACE to swim back to the surface")
 * 5. Permanent procedural Butterfly Nebula shader dome across the entire Earth sky + +500,000 🪙
 *    + seeds the 5 ⭐ Alien Spaceship Parts & 🟣 Antimatter Core!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const NEBULA_KEY = "open_world_game_nebula_v1";

  const NEBULA_VERT = `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const NEBULA_FRAG = `
    uniform float uTime;
    uniform float uOpacity;
    varying vec3 vDir;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float noise(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
            mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
            mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }

    float fbm(vec3 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = p * 2.05 + vec3(0.37, 0.19, 0.51);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 d = normalize(vDir);
      // Deep space indigo backdrop
      vec3 col = mix(vec3(0.02, 0.015, 0.06), vec3(0.06, 0.02, 0.13), clamp(d.y * 0.5 + 0.5, 0.0, 1.0));

      // Bipolar Butterfly Nebula centered overhead (y > 0) with twin symmetrical luminous wings
      vec3 p = vec3(d.x, d.z, d.y - 0.58);
      float wingX = abs(p.x);
      float wingSpread = length(vec2((wingX - 0.28) * 1.45, p.y * 1.15 + p.z * 0.65));
      float pinch = smoothstep(0.02, 0.24, wingX);
      float n1 = fbm(d * 5.2 + vec3(0.0, uTime * 0.015, 0.0));
      float n2 = fbm(d * 11.0 - vec3(uTime * 0.02, 0.0, uTime * 0.01));

      float wingMask = exp(-wingSpread * 3.1) * (0.35 + 0.65 * pinch) * smoothstep(-0.1, 0.35, d.y);
      float filaments = smoothstep(0.32, 0.82, n1 * 0.72 + n2 * 0.42);
      float edgeGlow = exp(-abs(wingSpread - 0.42) * 7.5) * smoothstep(0.0, 0.3, d.y);

      vec3 magenta = vec3(0.92, 0.18, 0.78);
      vec3 cyan = vec3(0.14, 0.85, 0.98);
      vec3 gold = vec3(1.0, 0.74, 0.28);
      vec3 violet = vec3(0.48, 0.16, 0.95);

      vec3 wingCol = mix(violet, magenta, filaments);
      wingCol = mix(wingCol, cyan, smoothstep(0.48, 0.84, n2));
      wingCol += gold * edgeGlow * (0.45 + 0.55 * n2);

      // Central pinched glowing white-gold core star of the Butterfly Nebula
      float coreDist = length(vec2(p.x, p.y * 1.1) + vec2(0.0, p.z * 0.5));
      float coreGlow = exp(-coreDist * 9.5) * smoothstep(0.05, 0.5, d.y);
      col += wingCol * wingMask * 1.55;
      col += vec3(1.0, 0.92, 0.98) * coreGlow * 1.35;

      // Crisp twinkling starfield across the entire dome
      vec3 starCell = floor(d * 190.0);
      float starRand = hash(starCell);
      if (starRand > 0.992) {
        float twinkle = 0.6 + 0.4 * sin(uTime * 3.5 + starRand * 120.0);
        col += vec3(0.92, 0.96, 1.0) * twinkle * 1.1;
      }

      gl_FragColor = vec4(col, uOpacity);
    }
  `;

  class AlienSupernovaManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.state = "idle"; // idle | collapse | countdown | detonating | trapped | nebula
      this.timer = 0;
      this.corePos = { x: 0, y: 95, z: 0 };
      this.coreMesh = null;
      this.shellShards = [];
      this.shockMeshes = [];
      this.craterMesh = null;
      this.nebulaDome = null;
      this.nebulaActive = false;

      // Survival state if player missed the 30s underwater dive
      this.survivalMode = "none"; // none | freefall | crater | underwater_plunge
      this.trappedPos = { x: 0, y: 0, z: 0, exitY: 0 };
      this.readyToExitTrap = false;
      this._rewardGranted = false;
      this._flashEl = null;
      this._time = 0;

      // Restore Butterfly Nebula automatically if already unlocked in localStorage
      if (this.isNebulaUnlocked()) {
        this._ensureNebulaDome();
        this.nebulaActive = true;
        this.state = "nebula";
      }
    }

    isNebulaUnlocked() {
      try {
        return Boolean(global.localStorage && global.localStorage.getItem(NEBULA_KEY) === "1");
      } catch (_) {
        return false;
      }
    }

    _saveNebulaUnlocked() {
      try {
        if (global.localStorage) global.localStorage.setItem(NEBULA_KEY, "1");
      } catch (_) {}
    }

    isBlockingWars() {
      return this.state === "collapse" || this.state === "countdown" || this.state === "detonating";
    }

    isPlayerTrapped() {
      return this.survivalMode === "freefall" || this.survivalMode === "crater" || this.survivalMode === "underwater_plunge";
    }

    _ensureFlashOverlay() {
      if (this._flashEl || !global.document) return this._flashEl;
      const el = global.document.createElement("div");
      el.id = "supernova-flash-overlay";
      el.style.cssText =
        "position:fixed;inset:0;pointer-events:none;z-index:55;opacity:0;transition:opacity 0.25s ease;" +
        "background:radial-gradient(circle, #ffffff 0%, #f0abfc 35%, #7e22ce 75%, #090416 100%);";
      global.document.body.appendChild(el);
      this._flashEl = el;
      return el;
    }

    _setFlash(opacity) {
      const el = this._ensureFlashOverlay();
      if (el) el.style.opacity = String(Math.max(0, Math.min(1, opacity)));
    }

    _ensureNebulaDome() {
      if (this.nebulaDome) {
        this.nebulaDome.visible = true;
        return this.nebulaDome;
      }
      const THREE = global.THREE;
      if (!THREE || !THREE.ShaderMaterial) {
        // Headless fallback for Node test sandbox
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(2400, 12, 8),
          new THREE.MeshBasicMaterial({ color: 0x3b0764, side: THREE.BackSide, fog: false })
        );
        this.group.add(m);
        this.nebulaDome = m;
        return m;
      }
      const mat = new THREE.ShaderMaterial({
        vertexShader: NEBULA_VERT,
        fragmentShader: NEBULA_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 1.0 },
        },
        side: THREE.BackSide,
        depthWrite: false,
        transparent: true,
        fog: false,
      });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2400, 40, 28), mat);
      dome.renderOrder = -10;
      this.group.add(dome);
      this.nebulaDome = dome;
      return dome;
    }

    triggerDefeatSequence(pos, view3d) {
      const THREE = global.THREE;
      this._clearSequenceMeshes();
      this.corePos = { x: pos.x || 0, y: Math.max(pos.y || 90, 50), z: pos.z || 0 };
      this.state = "collapse";
      this.timer = 3.0;
      this.survivalMode = "none";
      this.readyToExitTrap = false;
      this._rewardGranted = false;

      // Pulsing purple Antimatter Core
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(7.5, 2),
        new THREE.MeshBasicMaterial({ color: 0xc026d3, fog: false })
      );
      core.position.set(this.corePos.x, this.corePos.y, this.corePos.z);
      this.group.add(core);
      this.coreMesh = core;

      // Falling outer shell shards
      const shardMat = new THREE.MeshStandardMaterial({ color: 0x312e4a, metalness: 0.85, roughness: 0.25 });
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const sh = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.0, 8.5), shardMat);
        sh.position.set(this.corePos.x + Math.cos(ang) * 18, this.corePos.y, this.corePos.z + Math.sin(ang) * 18);
        this.group.add(sh);
        this.shellShards.push({
          mesh: sh,
          vx: Math.cos(ang) * (14 + Math.random() * 12),
          vy: -4 - Math.random() * 8,
          vz: Math.sin(ang) * (14 + Math.random() * 12),
        });
      }

      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "hit",
          text: "💥 MOTHERSHIP SHELL COLLAPSING! Only the unstable Purple Antimatter Core remains...",
        });
      }
    }

    _clearSequenceMeshes() {
      if (this.coreMesh) { this.group.remove(this.coreMesh); this.coreMesh = null; }
      for (const s of this.shellShards) this.group.remove(s.mesh);
      for (const m of this.shockMeshes) this.group.remove(m.mesh);
      this.shellShards.length = 0;
      this.shockMeshes.length = 0;
    }

    isPlayerSafeUnderwater(view3d) {
      if (!view3d) return false;
      const ac = view3d._activeAircraft;
      if (ac && ac.canDive && (ac.diveDepth || 0) >= 2.0) return true;
      const focus = (ac && ac.root && ac.root.position) || view3d._playerPos;
      if (!focus) return false;
      const fluid = view3d.sampleFluidInfo ? view3d.sampleFluidInfo(focus.x, focus.z) : null;
      if (!fluid || !fluid.inFluid || fluid.fluidType !== "water") return false;
      const surfY = view3d.sampleRenderedSurfaceY ? view3d.sampleRenderedSurfaceY(focus.x, focus.z) : 1.0;
      // Underwater if submerged below surface OR swimming in ocean with dive key / below water level
      return focus.y <= (surfY !== null ? surfY : 1.0) - 0.35 || Boolean(ac && ac.canDive);
    }

    _startDetonation(view3d) {
      const THREE = global.THREE;
      this.state = "detonating";
      this.timer = 4.5;
      this._setFlash(0.95);

      // Multi-layered Supernova Shockwave Spheres
      const cols = [0xffffff, 0xe879f9, 0x22d3ee, 0xfbbf24];
      for (let i = 0; i < cols.length; i++) {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(12, 24, 16),
          new THREE.MeshBasicMaterial({ color: cols[i], transparent: true, opacity: 0.72 - i * 0.12, side: THREE.DoubleSide, fog: false })
        );
        m.position.set(this.corePos.x, this.corePos.y, this.corePos.z);
        this.group.add(m);
        this.shockMeshes.push({ mesh: m, speed: 220 + i * 75, scale: 1 });
      }

      // Scorch landscape around player for dramatic Earth-wide devastation
      const focus = (view3d && view3d._activeAircraft && view3d._activeAircraft.root.position) || (view3d && view3d._playerPos);
      if (focus && DS.bossManager && DS.bossManager._carveLaserDestruction) {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          DS.bossManager._carveLaserDestruction({ wx: focus.x, wz: focus.z }, Math.sin(ang), Math.cos(ang), 10, view3d);
        }
      }

      if (this.isPlayerSafeUnderwater(view3d)) {
        this.survivalMode = "none";
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "end", text: "🌊 SAFE UNDERWATER! The Antimatter Supernova rages above the ocean!" });
        }
        return;
      }

      // Player was caught outside underwater -> dramatic survival sequence (KEEPS Lv.3 Boss Victory!)
      this._triggerExposedSurvival(view3d);
    }

    _destroyActiveVehicleAndArmor(view3d) {
      if (!view3d) return { wasAirborne: false, x: 0, y: 2, z: 0 };
      const ac = view3d._activeAircraft;
      const p = (ac && ac.root && ac.root.position) || view3d._playerPos || { x: 0, y: 2, z: 0 };
      const pos = { x: p.x, y: p.y, z: p.z };
      const groundY = (view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(pos.x, pos.z)) || 0;
      const wasAirborne = Boolean((ac && !ac.isWaterVehicle && pos.y > groundY + 3.5) || (!ac && pos.y > groundY + 3.5));

      if (ac) {
        const invKind = ac.configKind || ac.kind || ac.type;
        if (DS.inventory && invKind) DS.inventory.removeOne(invKind);
        if (view3d.airports && view3d.airports.spawnCrashDebris) view3d.airports.spawnCrashDebris(ac, false);
        view3d._activeAircraft = null;
        if (view3d.player) view3d.player.root.visible = true;
        if (view3d.onFlightSpeedUpdate) view3d.onFlightSpeedUpdate(null);
      }

      // Strip equipped armor
      const eq = DS.getEquippedArmor && DS.getEquippedArmor();
      if (eq && DS.inventory) DS.inventory.removeOne(eq);
      if (DS.setEquippedArmor) DS.setEquippedArmor(null, view3d);

      if (view3d._playerPos && view3d._playerPos.set) {
        view3d._playerPos.set(pos.x, pos.y, pos.z);
      }
      return { wasAirborne, x: pos.x, y: pos.y, z: pos.z };
    }

    _triggerExposedSurvival(view3d) {
      const info = this._destroyActiveVehicleAndArmor(view3d);
      if (info.wasAirborne) {
        // Sky -> vehicle destroyed, freefall straight down to land (crater) or ocean (plunge)!
        this.survivalMode = "freefall";
        this.trappedPos = { x: info.x, y: info.y, z: info.z, exitY: info.y };
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "💥 SUPERNOVA SHATTERED YOUR AIRCRAFT & ARMOR! Freefalling through the blast!" });
        }
      } else {
        this._enterSurfaceTrap(info.x, info.z, view3d);
      }
    }

    _enterSurfaceTrap(x, z, view3d) {
      const THREE = global.THREE;
      const fluid = view3d && view3d.sampleFluidInfo ? view3d.sampleFluidInfo(x, z) : null;
      const surfY = (view3d && view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(x, z)) || 1.0;

      if (fluid && fluid.inFluid && fluid.fluidType === "water") {
        // Water surface -> pulled deep underwater!
        this.survivalMode = "underwater_plunge";
        this.trappedPos = { x, y: surfY - 12.0, z, exitY: surfY + 0.5 };
        if (view3d && view3d._playerPos && view3d._playerPos.set) {
          view3d._playerPos.set(x, this.trappedPos.y, z);
        }
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🌊 SHOCKWAVE PULLED YOU DEEP UNDERWATER! Hold on until the blast passes!" });
        }
      } else {
        // Land -> ground cracks & collapses into a sheltering crater hole beneath you!
        this.survivalMode = "crater";
        this.trappedPos = { x, y: surfY - 6.0, z, exitY: surfY + 0.5 };
        if (view3d && view3d._playerPos && view3d._playerPos.set) {
          view3d._playerPos.set(x, this.trappedPos.y, z);
        }
        if (this.craterMesh) this.group.remove(this.craterMesh);
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(2.6, 7.2, 20),
          new THREE.MeshBasicMaterial({ color: 0x1c1917, side: THREE.DoubleSide })
        );
        rim.rotation.x = -Math.PI / 2;
        rim.position.set(x, surfY + 0.15, z);
        this.group.add(rim);
        this.craterMesh = rim;
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "hit", text: "🕳️ GROUND COLLAPSED INTO A CRATER BENEATH YOU! Sheltering from the Supernova!" });
        }
      }
    }

    tryExitTrap(view3d) {
      if (!this.readyToExitTrap || (this.survivalMode !== "crater" && this.survivalMode !== "underwater_plunge")) {
        return false;
      }
      const wasCrater = this.survivalMode === "crater";
      this.survivalMode = "none";
      this.readyToExitTrap = false;
      if (this.craterMesh) { this.group.remove(this.craterMesh); this.craterMesh = null; }
      if (view3d && view3d._playerPos && view3d._playerPos.set) {
        view3d._playerPos.set(this.trappedPos.x, this.trappedPos.exitY, this.trappedPos.z);
        if (view3d.player && view3d.player.root) view3d.player.root.position.copy(view3d._playerPos);
      }
      if (view3d && view3d._setFlightPrompt) view3d._setFlightPrompt("");
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: wasCrater
            ? "✨ Climbed out of the crater — behold the Butterfly Nebula across Earth's sky!"
            : "✨ Surfaced into the nebula-lit ocean — behold the Butterfly Nebula!",
        });
      }
      return true;
    }

    _finishSupernova(view3d) {
      this._clearSequenceMeshes();
      this._setFlash(0);
      this._ensureNebulaDome();
      this.nebulaActive = true;
      this._saveNebulaUnlocked();
      this.state = this.isPlayerTrapped() ? "trapped" : "nebula";

      if (!this._rewardGranted) {
        this._rewardGranted = true;
        if (DS.coins) DS.coins.add(500000, "Defeated Lv.3 Alien Mothership!");
        if (DS.alienFinale && DS.alienFinale.seedWorldParts) {
          DS.alienFinale.seedWorldParts(view3d);
        }
      }

      if (this.survivalMode === "crater" || this.survivalMode === "underwater_plunge") {
        this.readyToExitTrap = true;
        const prompt = this.survivalMode === "crater"
          ? "🕳️ Explosion is over — Press SPACE to climb out of the crater!"
          : "🌊 Explosion is over — Press SPACE to swim back to the surface!";
        if (view3d && view3d._setFlightPrompt) view3d._setFlightPrompt(prompt);
      }
      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "end",
          text: "🦋 THE SUPERNOVA IS OVER! +500,000 🪙! Collect the 5 ⭐ Alien Spaceship Parts & 🟣 Antimatter Core on the Earth Map!",
        });
      }
    }

    update(dt, focus, view3d) {
      this._time += dt;
      if (this.nebulaDome && view3d && view3d.camera) {
        this.nebulaDome.position.copy(view3d.camera.position);
        if (this.nebulaDome.material && this.nebulaDome.material.uniforms) {
          this.nebulaDome.material.uniforms.uTime.value = this._time;
        }
      }

      // Freefall from sky -> chains into Land Crater or Underwater Plunge on impact!
      if (this.survivalMode === "freefall" && view3d && view3d._playerPos) {
        this.trappedPos.y -= 42.0 * dt;
        const surfY = (view3d.sampleRenderedSurfaceY && view3d.sampleRenderedSurfaceY(this.trappedPos.x, this.trappedPos.z)) || 1.0;
        if (this.trappedPos.y <= surfY + 0.4) {
          this._enterSurfaceTrap(this.trappedPos.x, this.trappedPos.z, view3d);
          if (this.state === "trapped" || this.state === "nebula") {
            this.readyToExitTrap = true;
            if (view3d._setFlightPrompt) {
              view3d._setFlightPrompt(
                this.survivalMode === "crater"
                  ? "🕳️ Explosion is over — Press SPACE to climb out of the crater!"
                  : "🌊 Explosion is over — Press SPACE to swim back to the surface!"
              );
            }
          }
        } else {
          view3d._playerPos.set(this.trappedPos.x, this.trappedPos.y, this.trappedPos.z);
          if (view3d.player && view3d.player.root) view3d.player.root.position.copy(view3d._playerPos);
        }
      } else if ((this.survivalMode === "crater" || this.survivalMode === "underwater_plunge") && view3d && view3d._playerPos) {
        view3d._playerPos.set(this.trappedPos.x, this.trappedPos.y, this.trappedPos.z);
        if (view3d.player && view3d.player.root) view3d.player.root.position.copy(view3d._playerPos);
      }

      if (this.state === "collapse") {
        this.timer -= dt;
        for (const s of this.shellShards) {
          s.vy -= 16 * dt;
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          s.mesh.rotation.x += dt * 1.8;
          s.mesh.rotation.z += dt * 1.4;
        }
        if (this.coreMesh) {
          this.coreMesh.rotation.y += dt * 4.0;
          this.coreMesh.scale.setScalar(1.0 + 0.2 * Math.sin(this._time * 12));
        }
        if (this.timer <= 0) {
          this.state = "countdown";
          this.timer = 30.0;
          if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
            view3d.warZones.onWarAlert({
              type: "hit",
              text: "⚠️ ANTIMATTER CORE IMPLOSION IN 30 SECONDS! DIVE UNDERWATER — IT IS THE ONLY SAFE SPOT!",
            });
          }
        }
      } else if (this.state === "countdown") {
        this.timer -= dt;
        if (this.coreMesh) {
          this.coreMesh.rotation.y += dt * (4 + (30 - this.timer) * 0.6);
          const shrink = this.timer < 3.0 ? Math.max(0.15, this.timer / 3.0) : 1.0 + 0.25 * Math.sin(this._time * 14);
          this.coreMesh.scale.setScalar(shrink);
        }
        if (this.timer <= 0) {
          this._startDetonation(view3d);
        }
      } else if (this.state === "detonating") {
        this.timer -= dt;
        this._setFlash(Math.max(0, (this.timer / 4.5) * 0.92));
        for (const s of this.shockMeshes) {
          s.scale += (s.speed * dt) / 12;
          s.mesh.scale.setScalar(s.scale);
          s.mesh.material.opacity = Math.max(0, (this.timer / 4.5) * 0.72);
        }
        if (this.timer <= 0) {
          this._finishSupernova(view3d);
        }
      }
    }

    getHudRows() {
      const rows = [];
      if (this.state === "collapse") {
        rows.push(`<div class="timer-pill timer-surge"><span>💥 CORE COLLAPSING</span><span class="timer-clock">${Math.max(0, Math.ceil(this.timer))}s</span></div>`);
      } else if (this.state === "countdown") {
        rows.push(`<div class="timer-pill timer-surge" style="background:rgba(192,38,211,0.88);"><span>🌊 DIVE UNDERWATER!</span><span class="timer-clock">${Math.max(0, Math.ceil(this.timer))}s</span></div>`);
      } else if (this.state === "detonating") {
        rows.push(`<div class="timer-pill timer-surge" style="background:rgba(255,30,66,0.92);"><span>💥 SUPERNOVA BLAST!</span><span class="timer-clock">${Math.max(0, Math.ceil(this.timer))}s</span></div>`);
      } else if (this.readyToExitTrap) {
        const lbl = this.survivalMode === "crater" ? "🕳️ Press SPACE: Climb Out" : "🌊 Press SPACE: Surface";
        rows.push(`<div class="timer-pill timer-drop"><span>${lbl}</span><span class="timer-clock">SPACE</span></div>`);
      }
      return rows;
    }
  }

  DS.AlienSupernovaManager = AlienSupernovaManager;
})(window);
