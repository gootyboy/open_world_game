/**
 * terrain_effects.js
 * Real-time procedural 3D biome special effects (100% serverless / file:// compatible):
 * - Volcanic: Active volcano eruptions (arcing lava bombs + rising ash/smoke plumes),
 *             molten lava bursts from lava pools, and glowing rising embers.
 * - Tundra: Swirling falling snow.
 * - Desert / Mars: Wind-blown sand & Martian dust storms.
 * - Swamp: Glowing drifting fireflies & low swamp mist.
 * - Default / Tropical / Ocean: Drifting volumetric sky clouds + sea mist + Play Mode raft splashes.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createSoftDiscTexture(innerRgba, outerRgba) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, innerRgba);
    g.addColorStop(0.45, innerRgba);
    g.addColorStop(1, outerRgba);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new global.THREE.CanvasTexture(c);
  }

  class TerrainEffects3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.enabled = true;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.biomeName = "Default";
      this.worldSize = 65;
      this.volcanoPeaks = []; // [{ x, y, z }]
      this.lavaSpots = [];    // [{ x, y, z }]
      this.whirlpools = [];   // [{ x, y, z, radius, mesh, foamRing, innerFunnel }]
      this._time = 0;

      // Shared procedural particle textures
      this.texGlow = createSoftDiscTexture("rgba(255,220,120,1)", "rgba(255,60,0,0)");
      this.texSmoke = createSoftDiscTexture("rgba(110,105,112,0.28)", "rgba(55,52,58,0)");
      this.texSoft = createSoftDiscTexture("rgba(255,255,255,0.95)", "rgba(255,255,255,0)");

      // Sub-systems
      this._initVolcanoSystems();
      this._initAmbientParticles();
      this._initClouds();
      this._initSplashSystem();
      this._initWhirlpoolMist();
    }

    _initWhirlpoolMist() {
      const THREE = global.THREE;
      // Swirling 3D sea-spray & mist orbiting above active whirlpool funnels (no flat drawn lines!)
      this.wpMistCount = 96;
      this.wpMistPos = new Float32Array(this.wpMistCount * 3);
      this.wpMistSeed = new Float32Array(this.wpMistCount * 3);
      for (let i = 0; i < this.wpMistCount; i++) {
        this.wpMistSeed[i * 3] = Math.random();
        this.wpMistSeed[i * 3 + 1] = Math.random();
        this.wpMistSeed[i * 3 + 2] = Math.random();
        this.wpMistPos[i * 3 + 1] = -9999;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(this.wpMistPos, 3));
      this.wpMistPoints = new THREE.Points(
        geo,
        new THREE.PointsMaterial({
          size: 1.45,
          map: this.texSoft,
          color: 0xdbeafe,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        })
      );
      this.wpMistPoints.frustumCulled = false;
      this.group.add(this.wpMistPoints);
    }

    _clearWhirlpools() {
      this.whirlpools = [];
      for (let i = 0; i < this.wpMistCount; i++) {
        this.wpMistPos[i * 3 + 1] = -9999;
      }
      if (this.wpMistPoints) {
        this.wpMistPoints.geometry.attributes.position.needsUpdate = true;
      }
    }

    _spawnWhirlpoolVisual(x, y, z, radius) {
      // Whirlpool geometry is now sculpted directly into the 3D ocean water shader!
      this.whirlpools.push({ x, y, z, radius });
    }

    _initVolcanoSystems() {
      const THREE = global.THREE;

      // 1) Lava bombs & lava burst droplets (gravity-driven arcs)
      this.maxBombs = 260;
      this.bombPos = new Float32Array(this.maxBombs * 3);
      this.bombCol = new Float32Array(this.maxBombs * 3);
      this.bombVel = new Float32Array(this.maxBombs * 3);
      this.bombLife = new Float32Array(this.maxBombs);
      this.bombMaxLife = new Float32Array(this.maxBombs);
      this.bombCursor = 0;

      const bombGeo = new THREE.BufferGeometry();
      bombGeo.setAttribute("position", new THREE.BufferAttribute(this.bombPos, 3));
      bombGeo.setAttribute("color", new THREE.BufferAttribute(this.bombCol, 3));
      this.bombPoints = new THREE.Points(
        bombGeo,
        new THREE.PointsMaterial({
          size: 1.35,
          map: this.texGlow,
          vertexColors: true,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      this.bombPoints.frustumCulled = false;
      this.group.add(this.bombPoints);

      // 2) Rising volcanic ash & smoke plumes
      this.maxSmoke = 180;
      this.smokePos = new Float32Array(this.maxSmoke * 3);
      this.smokeVel = new Float32Array(this.maxSmoke * 3);
      this.smokeLife = new Float32Array(this.maxSmoke);
      this.smokeMaxLife = new Float32Array(this.maxSmoke);
      this.smokeCursor = 0;

      const smokeGeo = new THREE.BufferGeometry();
      smokeGeo.setAttribute("position", new THREE.BufferAttribute(this.smokePos, 3));
      this.smokePoints = new THREE.Points(
        smokeGeo,
        new THREE.PointsMaterial({
          size: 3.6,
          map: this.texSmoke,
          color: 0x6b676e,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        })
      );
      this.smokePoints.frustumCulled = false;
      this.group.add(this.smokePoints);

      this._eruptionCooldown = 0.8;
      this._burstCooldown = 0.25;
    }

    _initAmbientParticles() {
      const THREE = global.THREE;
      // Generic biome ambient pool (snow, desert sand, Martian dust, swamp fireflies, volcanic embers)
      this.ambientCount = 420;
      this.ambPos = new Float32Array(this.ambientCount * 3);
      this.ambSeed = new Float32Array(this.ambientCount * 3);
      for (let i = 0; i < this.ambientCount; i++) {
        this.ambSeed[i * 3] = Math.random();
        this.ambSeed[i * 3 + 1] = Math.random();
        this.ambSeed[i * 3 + 2] = Math.random();
      }
      const ambGeo = new THREE.BufferGeometry();
      ambGeo.setAttribute("position", new THREE.BufferAttribute(this.ambPos, 3));
      this.ambientMat = new THREE.PointsMaterial({
        size: 0.75,
        map: this.texSoft,
        color: 0xffffff,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      });
      this.ambientPoints = new THREE.Points(ambGeo, this.ambientMat);
      this.ambientPoints.frustumCulled = false;
      this.group.add(this.ambientPoints);
    }

    _initClouds() {
      const THREE = global.THREE;
      this.cloudGroup = new THREE.Group();
      this.clouds = [];
      const cloudMat = new THREE.MeshLambertMaterial({
        color: 0xf1f5f9,
        transparent: true,
        opacity: 0.72,
      });
      const puffGeo = new THREE.SphereGeometry(1, 10, 8);

      for (let i = 0; i < 14; i++) {
        const c = new THREE.Group();
        const puffs = 3 + (i % 3);
        for (let p = 0; p < puffs; p++) {
          const m = new THREE.Mesh(puffGeo, cloudMat);
          const rx = 2.6 + (p % 2) * 1.4;
          const ry = 0.85 + (p === 1 ? 0.45 : 0);
          const rz = 2.0 + ((p + 1) % 2) * 1.1;
          m.scale.set(rx, ry, rz);
          m.position.set((p - (puffs - 1) / 2) * 2.4, (p % 2) * 0.35, ((p * 7) % 3 - 1) * 0.9);
          c.add(m);
        }
        const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
        const dist = 20 + Math.random() * 115;
        c.userData = {
          offsetX: Math.cos(angle) * dist,
          offsetZ: Math.sin(angle) * dist,
          height: 32 + Math.random() * 16,
          speed: 0.7 + Math.random() * 0.9,
        };
        c.position.set(c.userData.offsetX, c.userData.height, c.userData.offsetZ);
        this.cloudGroup.add(c);
        this.clouds.push(c);
      }
      this.group.add(this.cloudGroup);
    }

    _initSplashSystem() {
      const THREE = global.THREE;
      // Play Mode wake splashes (water spray / lava sparks around the raft)
      this.maxSplashes = 90;
      this.splashPos = new Float32Array(this.maxSplashes * 3);
      this.splashVel = new Float32Array(this.maxSplashes * 3);
      this.splashLife = new Float32Array(this.maxSplashes);
      this.splashCursor = 0;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(this.splashPos, 3));
      this.splashMat = new THREE.PointsMaterial({
        size: 0.14,
        map: this.texSoft,
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      this.splashPoints = new THREE.Points(geo, this.splashMat);
      this.splashPoints.frustumCulled = false;
      this.group.add(this.splashPoints);
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      this.group.visible = this.enabled;
    }

    /**
     * Reconfigures effects whenever terrain, biome, or size changes.
     * Scans the heightfield to locate volcanic vents (peaks) and hot lava basins.
     */
    configure(heightData) {
      if (!heightData) return;
      this.biomeName = heightData.biomeName || "Default";
      const b = this.biomeName.toLowerCase();
      const { rows, cols, step, ox, oy, oz, baseThickness, heights, normHeights, active } = heightData;
      this.worldSize = Math.max(20, (cols - 1) * step);

      // Reset transient volcano particles & whirlpools
      this._clearWhirlpools();
      this.bombLife.fill(0);
      this.smokeLife.fill(0);
      this.splashLife.fill(0);
      for (let i = 0; i < this.maxBombs; i++) this.bombPos[i * 3 + 1] = -9999;
      for (let i = 0; i < this.maxSmoke; i++) this.smokePos[i * 3 + 1] = -9999;
      for (let i = 0; i < this.maxSplashes; i++) this.splashPos[i * 3 + 1] = -9999;

      // Locate top volcanic peaks & lava spots for Volcanic biome (and volcanic zones inside Mix world!)
      this.volcanoPeaks = [];
      this.lavaSpots = [];
      const biomeObj = heightData.biomeObj;
      const hasVolcanoes = b === "volcanic" || b === "mix";
      if (hasVolcanoes) {
        if (b === "mix" && biomeObj && biomeObj.isMix && biomeObj.getVolcanoForCell) {
          // Place eruption vents directly inside the sculpted volcano calderas!
          const volc = biomeObj.getVolcanoForCell(0, 0);
          if (volc) {
            const gx = Math.max(0, Math.min(cols - 1, Math.round(volc.u * (cols - 1))));
            const gy = Math.max(0, Math.min(rows - 1, Math.round(volc.v * (rows - 1))));
            const idx = gy * cols + gx;
            const wy = oz + baseThickness + heights[idx] * 0.5;
            const wx = gx * step + ox;
            const wz = gy * step + oy;
            this.volcanoPeaks.push({ x: wx, y: wy, z: wz, h: 1.0 });
            this.lavaSpots.push({ x: wx, y: wy, z: wz });

            // Also register the ground lava pool at the volcano's base for bubbling lava bursts!
            if (volc.poolU !== undefined && volc.poolU >= 0 && volc.poolU <= 1 && volc.poolV >= 0 && volc.poolV <= 1) {
              const px = Math.max(0, Math.min(cols - 1, Math.round(volc.poolU * (cols - 1))));
              const py = Math.max(0, Math.min(rows - 1, Math.round(volc.poolV * (rows - 1))));
              const pIdx = py * cols + px;
              this.lavaSpots.push({
                x: px * step + ox,
                y: oz + baseThickness + heights[pIdx] * 0.5,
                z: py * step + oy,
              });
            }
          }
        } else {
          const candidates = [];
          const stride = Math.max(2, Math.floor(rows / 24));
          for (let y = stride; y < rows - stride; y += stride) {
            for (let x = stride; x < cols - stride; x += stride) {
              const idx = y * cols + x;
              if (!active[idx]) continue;
              const wy = oz + baseThickness + heights[idx] * 0.5;
              const wx = x * step + ox;
              const wz = y * step + oy;
              candidates.push({ x: wx, y: wy, z: wz, h: normHeights[idx] });
              if (normHeights[idx] >= 0.62) {
                this.lavaSpots.push({ x: wx, y: wy, z: wz });
              }
            }
          }
          // Pick up to 4 well-separated highest volcanic peaks as eruption vents
          candidates.sort((a, c) => c.y - a.y);
          const minSep = this.worldSize * 0.16;
          for (const cand of candidates) {
            if (this.volcanoPeaks.length >= 4) break;
            if (this.volcanoPeaks.every((p) => Math.hypot(p.x - cand.x, p.z - cand.z) > minSep)) {
              this.volcanoPeaks.push(cand);
            }
          }
        }
      }

      // Spawn occasional real-life ocean whirlpools ONLY in large, open ocean areas (high waterOpenness!)
      if (heightData.waterOpenness && (b === "ocean" || b === "mix" || b === "default" || b === "tropical")) {
        const openSpots = [];
        const stride = Math.max(3, Math.floor(rows / 18));
        for (let y = stride; y < rows - stride; y += stride) {
          for (let x = stride; x < cols - stride; x += stride) {
            const idx = y * cols + x;
            if (!active[idx]) continue;
            const openVal = heightData.waterOpenness[idx];
            if (openVal >= 0.58) {
              openSpots.push({
                x: x * step + ox,
                y: oz + baseThickness + heights[idx] * 0.5,
                z: y * step + oy,
                openVal,
              });
            }
          }
        }
        if (openSpots.length > 0) {
          // Real-life rarity: occasional in big oceans (~1 in Ocean/Mix open sea, up to 2 in huge Ocean biome)
          openSpots.sort((a, c) => c.openVal - a.openVal);
          const maxWp = b === "ocean" ? 2 : 1;
          const minSep = this.worldSize * 0.35;
          for (const spot of openSpots) {
            if (this.whirlpools.length >= maxWp) break;
            if (this.whirlpools.every((w) => Math.hypot(w.x - spot.x, w.z - spot.z) > minSep)) {
              const radius = Math.max(2.6, Math.min(5.2, this.worldSize * 0.068));
              this._spawnWhirlpoolVisual(spot.x, spot.y, spot.z, radius);
            }
          }
        }
      }

      // Configure ambient particle appearance per biome
      const THREE = global.THREE;
      this.bombPoints.visible = hasVolcanoes && (this.volcanoPeaks.length > 0 || this.lavaSpots.length > 0);
      this.smokePoints.visible = hasVolcanoes && this.volcanoPeaks.length > 0;
      this.cloudGroup.visible = b !== "mars" && b !== "volcanic";

      if (b === "tundra") {
        this.ambientPoints.visible = true;
        this.ambientMat.color.setHex(0xf8fafc);
        this.ambientMat.size = 0.55;
        this.ambientMat.opacity = 0.85;
        this.ambientMat.blending = THREE.NormalBlending;
        this.ambientMat.map = this.texSoft;
      } else if (b === "desert") {
        this.ambientPoints.visible = true;
        this.ambientMat.color.setHex(0xe7c89b);
        this.ambientMat.size = 0.85;
        this.ambientMat.opacity = 0.42;
        this.ambientMat.blending = THREE.NormalBlending;
        this.ambientMat.map = this.texSoft;
      } else if (b === "mars") {
        this.ambientPoints.visible = true;
        this.ambientMat.color.setHex(0xd97757);
        this.ambientMat.size = 0.95;
        this.ambientMat.opacity = 0.46;
        this.ambientMat.blending = THREE.NormalBlending;
        this.ambientMat.map = this.texSoft;
      } else if (b === "swamp") {
        this.ambientPoints.visible = true;
        this.ambientMat.color.setHex(0xd9f99d); // glowing fireflies!
        this.ambientMat.size = 0.65;
        this.ambientMat.opacity = 0.9;
        this.ambientMat.blending = THREE.AdditiveBlending;
        this.ambientMat.map = this.texGlow;
      } else if (b === "volcanic") {
        this.ambientPoints.visible = true;
        this.ambientMat.color.setHex(0xff8c32); // rising glowing embers!
        this.ambientMat.size = 0.75;
        this.ambientMat.opacity = 0.9;
        this.ambientMat.blending = THREE.AdditiveBlending;
        this.ambientMat.map = this.texGlow;
      } else if (b === "ocean" || b === "tropical" || b === "default") {
        this.ambientPoints.visible = true;
        this.ambientMat.color.setHex(0xe0f2fe); // light coastal mist / atmospheric motes
        this.ambientMat.size = 0.6;
        this.ambientMat.opacity = 0.25;
        this.ambientMat.blending = THREE.NormalBlending;
        this.ambientMat.map = this.texSoft;
      } else {
        this.ambientPoints.visible = false;
      }
      this.ambientMat.needsUpdate = true;
    }

    _spawnBomb(x, y, z, vx, vy, vz, maxLife, hotness = 1.0) {
      const i = this.bombCursor;
      this.bombCursor = (this.bombCursor + 1) % this.maxBombs;
      this.bombPos[i * 3] = x;
      this.bombPos[i * 3 + 1] = y;
      this.bombPos[i * 3 + 2] = z;
      this.bombVel[i * 3] = vx;
      this.bombVel[i * 3 + 1] = vy;
      this.bombVel[i * 3 + 2] = vz;
      this.bombCol[i * 3] = 1.0;
      this.bombCol[i * 3 + 1] = 0.35 + hotness * 0.55;
      this.bombCol[i * 3 + 2] = hotness * 0.2;
      this.bombLife[i] = maxLife;
      this.bombMaxLife[i] = maxLife;
    }

    _spawnSmoke(x, y, z) {
      const i = this.smokeCursor;
      this.smokeCursor = (this.smokeCursor + 1) % this.maxSmoke;
      this.smokePos[i * 3] = x + (Math.random() - 0.5) * 1.4;
      this.smokePos[i * 3 + 1] = y + 0.5;
      this.smokePos[i * 3 + 2] = z + (Math.random() - 0.5) * 1.4;
      this.smokeVel[i * 3] = (Math.random() - 0.5) * 1.6 + 0.6; // gentle wind drift
      this.smokeVel[i * 3 + 1] = 3.2 + Math.random() * 2.5;
      this.smokeVel[i * 3 + 2] = (Math.random() - 0.5) * 1.6;
      const life = 4.0 + Math.random() * 3.0;
      this.smokeLife[i] = life;
      this.smokeMaxLife[i] = life;
    }

    /**
     * Emits life-like water spray or lava sparks around the explorer's raft in Play Mode.
     * Higher intensity (e.g. on wave-jump splashdown) spawns a wider, taller burst of droplets!
     */
    emitRaftSplash(x, y, z, fluidType, scale, intensity = 1.0) {
      if (!this.enabled) return;
      this.splashMat.color.setHex(fluidType === "lava" ? 0xff922b : 0xe0f2fe);
      this.splashMat.size = Math.max(0.05, 2.4 * scale * (0.85 + 0.3 * intensity));

      const count = Math.min(18, Math.max(2, Math.round(2 * intensity)));
      for (let k = 0; k < count; k++) {
        const i = this.splashCursor;
        this.splashCursor = (this.splashCursor + 1) % this.maxSplashes;
        const a = Math.random() * Math.PI * 2;
        const spread = (0.55 + 0.35 * intensity) * scale;
        this.splashPos[i * 3] = x + Math.cos(a) * spread;
        this.splashPos[i * 3 + 1] = y + 0.12 * scale;
        this.splashPos[i * 3 + 2] = z + Math.sin(a) * spread;
        const hVel = (1.8 + Math.random() * 2.8) * scale * intensity;
        const vVel = (2.8 + Math.random() * 3.4) * scale * intensity;
        this.splashVel[i * 3] = Math.cos(a) * hVel;
        this.splashVel[i * 3 + 1] = vVel;
        this.splashVel[i * 3 + 2] = Math.sin(a) * hVel;
        this.splashLife[i] = 0.45 + Math.random() * 0.45 * intensity;
      }
    }

    update(dt, focusPos) {
      if (!this.enabled) return;
      this._time += dt;
      const b = this.biomeName.toLowerCase();
      const fx = focusPos ? focusPos.x : 0;
      const fy = focusPos ? focusPos.y : 5;
      const fz = focusPos ? focusPos.z : 0;

      // 1) Volcanic Eruptions & Lava Bursts (in Volcanic biome OR Volcanic zones of Mix world!)
      if (b === "volcanic" || (b === "mix" && (this.volcanoPeaks.length > 0 || this.lavaSpots.length > 0))) {
        // Periodic dramatic eruptions from volcanic peaks
        this._eruptionCooldown -= dt;
        if (this._eruptionCooldown <= 0 && this.volcanoPeaks.length > 0) {
          this._eruptionCooldown = 1.6 + Math.random() * 2.2;
          const peak = this.volcanoPeaks[Math.floor(Math.random() * this.volcanoPeaks.length)];
          const count = 18 + Math.floor(Math.random() * 14);
          for (let k = 0; k < count; k++) {
            const angle = Math.random() * Math.PI * 2;
            const horiz = 1.8 + Math.random() * 6.5;
            const up = 9.5 + Math.random() * 10.5;
            this._spawnBomb(
              peak.x + (Math.random() - 0.5) * 0.8,
              peak.y + 0.4,
              peak.z + (Math.random() - 0.5) * 0.8,
              Math.cos(angle) * horiz,
              up,
              Math.sin(angle) * horiz,
              1.6 + Math.random() * 1.4,
              0.7 + Math.random() * 0.3
            );
          }
          for (let s = 0; s < 5; s++) {
            this._spawnSmoke(peak.x, peak.y, peak.z);
          }
        }

        // Continuous steady smoke wisps from all volcanic vents
        if (this.volcanoPeaks.length > 0 && Math.random() < dt * 8) {
          const peak = this.volcanoPeaks[Math.floor(Math.random() * this.volcanoPeaks.length)];
          this._spawnSmoke(peak.x, peak.y, peak.z);
        }

        // Periodic bubbling lava bursts from molten basins
        this._burstCooldown -= dt;
        if (this._burstCooldown <= 0 && this.lavaSpots.length > 0) {
          this._burstCooldown = 0.22 + Math.random() * 0.35;
          const spot = this.lavaSpots[Math.floor(Math.random() * this.lavaSpots.length)];
          const count = 5 + Math.floor(Math.random() * 5);
          for (let k = 0; k < count; k++) {
            const angle = Math.random() * Math.PI * 2;
            const horiz = 0.6 + Math.random() * 2.2;
            const up = 3.8 + Math.random() * 4.2;
            this._spawnBomb(
              spot.x,
              spot.y + 0.2,
              spot.z,
              Math.cos(angle) * horiz,
              up,
              Math.sin(angle) * horiz,
              0.9 + Math.random() * 0.7,
              1.0
            );
          }
        }

        // Integrate lava bombs (gravity = -12)
        for (let i = 0; i < this.maxBombs; i++) {
          if (this.bombLife[i] <= 0) {
            this.bombPos[i * 3 + 1] = -9999;
            continue;
          }
          this.bombLife[i] -= dt;
          this.bombVel[i * 3 + 1] -= 12.0 * dt;
          this.bombPos[i * 3] += this.bombVel[i * 3] * dt;
          this.bombPos[i * 3 + 1] += this.bombVel[i * 3 + 1] * dt;
          this.bombPos[i * 3 + 2] += this.bombVel[i * 3 + 2] * dt;

          // Cool color from yellow-white to deep orange-red as it falls
          const ratio = Math.max(0, this.bombLife[i] / (this.bombMaxLife[i] || 1));
          this.bombCol[i * 3] = 1.0;
          this.bombCol[i * 3 + 1] = 0.12 + ratio * 0.72;
          this.bombCol[i * 3 + 2] = ratio * ratio * 0.25;
        }
        this.bombPoints.geometry.attributes.position.needsUpdate = true;
        this.bombPoints.geometry.attributes.color.needsUpdate = true;

        // Integrate smoke plumes
        for (let i = 0; i < this.maxSmoke; i++) {
          if (this.smokeLife[i] <= 0) {
            this.smokePos[i * 3 + 1] = -9999;
            continue;
          }
          this.smokeLife[i] -= dt;
          this.smokePos[i * 3] += this.smokeVel[i * 3] * dt;
          this.smokePos[i * 3 + 1] += this.smokeVel[i * 3 + 1] * dt;
          this.smokePos[i * 3 + 2] += this.smokeVel[i * 3 + 2] * dt;
        }
        this.smokePoints.geometry.attributes.position.needsUpdate = true;
      }

      // 2) Ambient Biome Particles (centered around camera/explorer focus so they work infinitely!)
      if (this.ambientPoints.visible) {
        const span = Math.min(85, this.worldSize * 1.15);
        const half = span * 0.5;
        const heightSpan = 28;
        const t = this._time;

        for (let i = 0; i < this.ambientCount; i++) {
          const sx = this.ambSeed[i * 3];
          const sy = this.ambSeed[i * 3 + 1];
          const sz = this.ambSeed[i * 3 + 2];

          let px, py, pz;
          if (b === "tundra") {
            // Gently swirling falling snow
            px = fx + (((sx * span + t * 1.4 + Math.sin(t + sy * 6.28) * 1.2) % span + span) % span) - half;
            py = fy - 4 + ((((sy * heightSpan - t * 2.6) % heightSpan) + heightSpan) % heightSpan);
            pz = fz + (((sz * span + Math.cos(t * 0.8 + sx * 6.28) * 1.0) % span + span) % span) - half;
          } else if (b === "desert" || b === "mars") {
            // Sweeping wind-blown sand / Martian dust
            px = fx + (((sx * span + t * 9.5) % span + span) % span) - half;
            py = fy - 2 + sy * 14 + Math.sin(t * 1.8 + sx * 10) * 0.8;
            pz = fz + (((sz * span + t * 2.4) % span + span) % span) - half;
          } else if (b === "volcanic") {
            // Rising glowing embers
            px = fx + (((sx * span + Math.sin(t * 1.3 + sy * 12) * 1.5) % span + span) % span) - half;
            py = fy - 2 + ((((sy * heightSpan + t * 2.4) % heightSpan) + heightSpan) % heightSpan);
            pz = fz + (((sz * span + Math.cos(t * 1.1 + sx * 12) * 1.5) % span + span) % span) - half;
          } else if (b === "swamp") {
            // Bobbing glowing fireflies
            px = fx + (sx - 0.5) * span + Math.sin(t * 1.1 + sy * 20) * 1.6;
            py = fy + 0.5 + sy * 9 + Math.sin(t * 2.2 + sx * 15) * 0.7;
            pz = fz + (sz - 0.5) * span + Math.cos(t * 0.9 + sz * 20) * 1.6;
          } else {
            // Light drifting coastal mist / breeze motes
            px = fx + (((sx * span + t * 1.8) % span + span) % span) - half;
            py = fy + sy * 16;
            pz = fz + (((sz * span + t * 0.6) % span + span) % span) - half;
          }

          this.ambPos[i * 3] = px;
          this.ambPos[i * 3 + 1] = py;
          this.ambPos[i * 3 + 2] = pz;
        }
        this.ambientPoints.geometry.attributes.position.needsUpdate = true;
      }

      // 3) Drifting Sky Clouds
      if (this.cloudGroup.visible) {
        const wrap = 160;
        for (let i = 0; i < this.clouds.length; i++) {
          const c = this.clouds[i];
          const u = c.userData;
          u.offsetX += u.speed * dt;
          if (u.offsetX > wrap) u.offsetX = -wrap;
          c.position.set(fx + u.offsetX, u.height, fz + u.offsetZ);
        }
      }

      // 4) Swirling 3D sea-spray mist orbiting active ocean whirlpool funnels
      if (this.whirlpools.length > 0 && this.wpMistPoints) {
        this.wpMistPoints.visible = true;
        const t = this._time;
        for (let i = 0; i < this.wpMistCount; i++) {
          const wp = this.whirlpools[i % this.whirlpools.length];
          const s0 = this.wpMistSeed[i * 3];
          const s1 = this.wpMistSeed[i * 3 + 1];
          const s2 = this.wpMistSeed[i * 3 + 2];
          // Orbit inward from rim toward vortex throat with swirling spray lift
          const cycle = ((s0 - t * (0.28 + s1 * 0.2)) % 1 + 1) % 1;
          const rad = wp.radius * (0.25 + cycle * 1.15);
          const ang = s2 * Math.PI * 2 + t * (2.2 + 2.8 * (1 - cycle));
          const funnelY = -wp.radius * 0.45 * Math.exp(-cycle * cycle * 2.2);
          this.wpMistPos[i * 3] = wp.x + Math.cos(ang) * rad;
          this.wpMistPos[i * 3 + 1] = wp.y + funnelY + 0.15 + Math.sin(cycle * Math.PI) * 0.45;
          this.wpMistPos[i * 3 + 2] = wp.z + Math.sin(ang) * rad;
        }
        this.wpMistPoints.geometry.attributes.position.needsUpdate = true;
      } else if (this.wpMistPoints) {
        this.wpMistPoints.visible = false;
      }

      // 5) Raft Splashes
      let anySplash = false;
      for (let i = 0; i < this.maxSplashes; i++) {
        if (this.splashLife[i] <= 0) {
          this.splashPos[i * 3 + 1] = -9999;
          continue;
        }
        anySplash = true;
        this.splashLife[i] -= dt;
        this.splashVel[i * 3 + 1] -= 0.45 * dt;
        this.splashPos[i * 3] += this.splashVel[i * 3] * dt;
        this.splashPos[i * 3 + 1] += this.splashVel[i * 3 + 1] * dt;
        this.splashPos[i * 3 + 2] += this.splashVel[i * 3 + 2] * dt;
      }
      if (anySplash) {
        this.splashPoints.geometry.attributes.position.needsUpdate = true;
      }
    }
  }

  DS.TerrainEffects3D = TerrainEffects3D;
})(window);
