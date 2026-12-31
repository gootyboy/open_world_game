/**
 * terrain3d.js
 * Exact Three.js port of src/diamond_square/terrain3d.py and panda_3d_interactive.py.
 *
 * - Terrain3D: mirrors Terrain3D class (size, biome, roughness, scale, spacing, worldSize, pos, heightMap).
 * - Terrain3DView: builds a single merged THREE.BufferGeometry with culled internal side faces
 *   (matching Terrain3D.draw_panda3d), OrbitControls (matching Panda3DBase), and keyboard/HUD
 *   interactions (matching Panda3DInteractive).
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  class Terrain3D {
    constructor(size, biome = DS.DEFAULT_BIOME, roughness = 0.6, scale = 1.0, pos = [0, 0, 0], heightMap = null) {
      this._size = Math.max(2, Math.floor(size));
      this.biome = biome instanceof DS.Biome ? biome : DS.ADDED_BIOMES.get(biome) || DS.DEFAULT_BIOME;
      this._roughness = roughness;
      this._scale = scale;
      this.basePos = [pos[0] || 0, pos[1] || 0, pos[2] || 0];
      this._updateGeometryMetrics();
      this.heightMap = heightMap || DS.coreDiamondSquare(this._size, this._roughness);
    }

    _updateGeometryMetrics() {
      this.spacing = 0.5 * this._scale;
      this.worldSize = this._size * this.spacing;
      const center = -(this._size * this.spacing) / 2;
      this.pos = [center + this.basePos[0], center + this.basePos[1], this.basePos[2]];
    }

    get size() {
      return this._size;
    }

    set size(val) {
      this._size = Math.max(2, Math.floor(val));
      this._updateGeometryMetrics();
      this.reGenerate();
    }

    get scale() {
      return this._scale;
    }

    set scale(val) {
      this._scale = Math.max(0.05, Number(val));
      this._updateGeometryMetrics();
    }

    get roughness() {
      return this._roughness;
    }

    set roughness(val) {
      this._roughness = val;
      this.reGenerate();
    }

    reGenerate(customCorners = null) {
      if (customCorners) {
        this.heightMap = DS.customDiamondSquare(
          this._size,
          this._roughness,
          customCorners.tl,
          customCorners.tr,
          customCorners.bl,
          customCorners.br
        );
      } else {
        this.heightMap = DS.coreDiamondSquare(this._size, this._roughness);
      }
    }

    saveAsStl(filename = "terrain3d.stl", filterFunc = null, options = {}) {
      return DS.TerrainSaving.saveAsStl(this, filename, filterFunc, options);
    }

    saveAsObj(filename = "terrain3d.obj", filterFunc = null, options = {}) {
      return DS.TerrainSaving.saveAsObj(this, filename, filterFunc, options);
    }
  }


  class Terrain3DView {
    constructor({ containerEl }) {
      this.containerEl = containerEl;
      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.controls = null;
      this.terrainMesh = null;
      this.material = null;
      this.isInitialized = false;
      this.isDarkened = false;
      this.wireframe = false;
      this.flatShading = false;
      this.infiniteMode = true;
      this.fxEnabled = true;
      this.effects = null;
      this._fxTime = 0;
      this.sunElevation = 42; // degrees (5..85)
      this.sunAzimuth = 45;   // degrees (0..360)
      this.orbitSun = false;
      this.sunGroup = null;
      this.sunCore = null;
      this.sunHalo = null;
      this.skyDome = null;
      this.sunLight = null;
      this.hemiLight = null;
      this.fillLight = null;
      this.terrainGroup = null;
      this.tileMeshes = [];
      this.chunkMap = new Map();
      this._chunkQueue = [];
      this._chunkRadius = 2;
      this._worldSeed = 1337;
      this._activeRenderParams = null;
      this._tileSpan = 0;
      this._centerTileX = 0;
      this._centerTileZ = 0;
      this._isActiveInfinite = false;
      this._animId = null;
      this._lastWorldSize = null;
      this._lastFrameTime = performance.now();

      // Heightfield cache for exact terrain collision in Play Mode
      this._heightData = null;

      // Play Mode state: "off" | "selecting" | "playing"
      this.playModeState = "off";
      this.onPlayModeChange = null;
      this.onPlayHudUpdate = null;
      this.player = null;
      this.spawnBeacon = null;
      this._raycaster = null;
      this._mouseNdc = null;
      this._playKeys = { up: false, down: false, left: false, right: false, shift: false, jump: false };
      this._playerPos = null;
      this._playerYaw = 0;
      this._playerScale = 0.035;
      this._camYawOffset = 0;
      this._camPitch = 0.34;
      this._camDist = 0.42;
      this._isDraggingPlayCam = false;
      this._lastDragX = 0;
      this._lastDragY = 0;
      this._ropeState = "none"; // "none" | "throwing" | "climbing"
      this._throwTimer = 0;
      this._throwDuration = 0.45;
      this._raftState = "none"; // "none" | "deploying" | "rafting"
      this._raftTimer = 0;
      this._raftDeployDuration = 0.55;
      this._activeFluidType = "water";
      this._raftVelY = 0;
      this._raftAirborne = false;
      this._raftPitch = 0;
      this._raftRoll = 0;
      this._raftJumpCooldown = 0;
      // Jump, mountain free-fall & smooth camera damping state
      this._inAir = false;
      this._velY = 0;
      this._airVelX = 0;
      this._airVelZ = 0;
      this._midAirRaftProgress = 0;
      this._jumpQueued = false;
      this._smoothSlopeRad = 0;
      this._camLookTarget = null;
      this._ropeAnchor = null;
      this._ropeHandVec = null;
      this._ropeTipVec = null;
      this._hudAccum = 0;
    }

    init() {
      if (this.isInitialized) return;
      const THREE = global.THREE;
      if (!THREE) {
        throw new Error("Three.js is not loaded. Check internet connection or CDN script tag.");
      }

      const w = Math.max(300, this.containerEl.clientWidth);
      const h = Math.max(300, this.containerEl.clientHeight);

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x162642);
      this.scene.fog = null;

      this.camera = new THREE.PerspectiveCamera(50, w / h, 0.005, 3000);
      this.camera.position.set(0, 65, 85);

      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.containerEl.appendChild(this.renderer.domElement);

      // Gradient Sky Dome so the infinite terrain melts seamlessly into the horizon
      const skyGeo = new THREE.SphereGeometry(2200, 32, 20);
      const skyMat = DS.createSkyDomeMaterial();

      this.terrainGroup = new THREE.Group();
      this.scene.add(this.terrainGroup);

      // Lighting (for blocky voxel material & scene illumination)
      this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x2a2f3a, 0.55);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.05);
      this.scene.add(this.sunLight);

      this.fillLight = new THREE.DirectionalLight(0x7aa7ff, 0.25);
      this.fillLight.position.set(-70, 50, -80);
      this.scene.add(this.fillLight);

      // Visible 3D Sun (glowing core + soft radial halo sprite)
      this.sunGroup = new THREE.Group();
      const sunGeo = new THREE.SphereGeometry(4.2, 24, 24);
      const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
      this.sunCore = new THREE.Mesh(sunGeo, sunMat);
      this.sunGroup.add(this.sunCore);

      // Procedural radial glow texture for the sun halo (works 100% offline / file://)
      const glowCanvas = document.createElement("canvas");
      glowCanvas.width = 128;
      glowCanvas.height = 128;
      const gCtx = glowCanvas.getContext("2d");
      const grad = gCtx.createRadialGradient(64, 64, 6, 64, 64, 64);
      grad.addColorStop(0.0, "rgba(255, 250, 220, 1.0)");
      grad.addColorStop(0.22, "rgba(255, 220, 130, 0.72)");
      grad.addColorStop(0.55, "rgba(255, 165, 70, 0.22)");
      grad.addColorStop(1.0, "rgba(255, 140, 40, 0.0)");
      gCtx.fillStyle = grad;
      gCtx.fillRect(0, 0, 128, 128);

      const glowTex = new THREE.CanvasTexture(glowCanvas);
      const haloMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffdf91,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.sunHalo = new THREE.Sprite(haloMat);
      this.sunHalo.scale.set(34, 34, 1);
      this.sunGroup.add(this.sunHalo);
      this.scene.add(this.sunGroup);

      // OrbitControls matching Panda3DBase (left rotate, right pan, scroll zoom)
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.maxDistance = 2000;
      this.controls.minDistance = 2;
      this.controls.maxPolarAngle = Math.PI * 0.485; // Prevent orbiting below the terrain underground!

      this.voxelMaterial = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      });

      // Per-pixel biome LUT ShaderMaterial with dynamic Sun, animated water waves/foam, pulsing lava, Mix World & horizon fog
      this.smoothMaterial = DS.createTerrainSmoothMaterial();
      if (DS.TerrainEffects3D) {
        this.effects = new DS.TerrainEffects3D(this.scene);
        this.effects.setEnabled(this.fxEnabled);
      }
      if (DS.AirportManager3D) {
        this.airports = new DS.AirportManager3D(this.scene);
      }
      if (DS.SeaportManager3D) {
        this.seaports = new DS.SeaportManager3D(this.scene);
      }
      if (DS.AirportBeaconSystem) {
        this.beacons = new DS.AirportBeaconSystem(this.scene);
      }
      if (DS.WarZoneManager) {
        this.warZones = new DS.WarZoneManager(this.scene);
      }
      if (DS.WarVehicleSpawner) {
        this.warVehicles = new DS.WarVehicleSpawner(this.scene);
      }
      if (DS.WarObjectivesManager) {
        this.warObjectives = new DS.WarObjectivesManager(this.scene);
      }
      if (DS.WarshipManager3D) {
        this.warships = new DS.WarshipManager3D(this.scene);
      }
      if (DS.WarAirbaseAI) this.warAirbase = new DS.WarAirbaseAI(this.scene);
      if (DS.WorldCityManager3D) this.cities = new DS.WorldCityManager3D(this.scene);
      if (DS.WorldLandmarkManager3D) this.landmarks = new DS.WorldLandmarkManager3D(this.scene);
      if (DS.NuclearBombManager) this.nukes = new DS.NuclearBombManager(this.scene);
      if (DS.worldPersistence) DS.worldPersistence.restoreIntoView(this);
      if (DS.NavigationGPS3D) {
        this.gps = new DS.NavigationGPS3D(this.scene);
      }

      // Spawn target beacon (visible while selecting spawn point in Play Mode)
      this._raycaster = new THREE.Raycaster();
      this._mouseNdc = new THREE.Vector2();
      this._playerPos = new THREE.Vector3();
      this._camLookTarget = new THREE.Vector3();
      this._ropeAnchor = new THREE.Vector3();
      this._ropeHandVec = new THREE.Vector3();
      this._ropeTipVec = new THREE.Vector3();

      this.spawnBeacon = new THREE.Group();
      const ringGeo = new THREE.RingGeometry(0.65, 1.05, 32);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.14;
      this.spawnBeacon.add(ringMesh);

      const pinMesh = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 1.15, 12),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      pinMesh.rotation.x = Math.PI;
      pinMesh.position.y = 1.25;
      this.spawnBeacon.add(pinMesh);
      this.spawnBeacon.visible = false;
      this.scene.add(this.spawnBeacon);

      this._bindPlayPointerEvents();

      window.addEventListener("resize", () => this.resize());
      this.isInitialized = true;
      this._lastFrameTime = performance.now();
      this._startLoop();
    }

    resize() {
      if (!this.isInitialized || !this.containerEl) return;
      const w = this.containerEl.clientWidth;
      const h = this.containerEl.clientHeight;
      if (w <= 0 || h <= 0) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    _startLoop() {
      const tick = (now) => {
        this._animId = requestAnimationFrame(tick);
        const dt = Math.min(0.05, Math.max(0.001, ((now || performance.now()) - this._lastFrameTime) / 1000));
        this._lastFrameTime = now || performance.now();
        if (this._gamePaused) {
          if (this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera);
          return;
        }
        this._fxTime += dt;

        if (this.smoothMaterial) {
          this.smoothMaterial.uniforms.uTime.value = this._fxTime;
        }

        if (this.orbitSun && !this.isDarkened) {
          this.sunAzimuth = (this.sunAzimuth + 0.35) % 360;
          this.updateSun();
        }

        if (this.playModeState === "playing") {
          this._updatePlayMode(dt);
        } else if (this.controls) {
          this.controls.update();
          // Prevent Orbit camera from ever dipping underground below terrain or tall waves!
          const orbitSurfY = this.sampleRenderedSurfaceY(this.camera.position.x, this.camera.position.z);
          if (orbitSurfY !== null && this.camera.position.y < orbitSurfY + 1.5) {
            this.camera.position.y = orbitSurfY + 1.5;
          }
          if (this._isActiveInfinite && this._tileSpan > 0) {
            this._recenterInfiniteTiles(this.controls.target.x, this.controls.target.z);
          }
        }

        // Stream 1 queued unique chunk every 2 frames while flying (or 1/frame while loading) for buttery 60 FPS!
        if (this._isActiveInfinite && this._chunkQueue.length > 0) {
          this._streamTick = (this._streamTick || 0) + 1;
          if (!this._activeAircraft || this._streamTick % 2 === 0) {
            const [qtx, qtz] = this._chunkQueue.shift();
            this._ensureChunk(qtx, qtz);
            if (this.airports) this.airports.syncAirports(this);
            if (this.onChunkStreamProgress) {
              this.onChunkStreamProgress(this._chunkQueue.length, this._chunkBatchTotal || 8);
            }
          }
        }

        const focus =
          this.playModeState === "playing" && this._playerPos
            ? this._playerPos
            : this.controls
              ? this.controls.target
              : null;

        if (this.smoothMaterial && focus) {
          this.smoothMaterial.uniforms.uFocusPos.value.copy(focus);
        }

        if (this.effects) {
          this.effects.update(dt, focus);
        }
        if (this._gameWorldEnabled !== false) {
          if (this.airports) this.airports.update(dt, this._activeAircraft, focus, this);
          if (this.seaports && focus) this.seaports.update(dt, focus, this);
          if (this.beacons) this.beacons.update(dt, focus, this);
          if (this.warZones && focus) this.warZones.update(dt, focus, this);
          if (this.warVehicles && focus) this.warVehicles.update(dt, focus, this);
          if (this.warObjectives && focus) this.warObjectives.update(dt, focus, this);
          if (this.warships && focus) this.warships.update(dt, focus, this);
          if (this.warAirbase && focus) this.warAirbase.update(dt, focus, this);
          if (this.cities && focus) this.cities.update(dt, focus, this);
          if (this.landmarks && focus) this.landmarks.update(dt, focus, this);
          if (this.nukes && focus) this.nukes.update(dt, focus, this);
          if (this.gps && focus) {
            const gpsInfo = this.gps.update(dt, focus, this._activeAircraft, this);
            if (this.onGpsUpdate) this.onGpsUpdate(gpsInfo);
          }
        }
        if (this.onWorldPosUpdate && focus) {
          const yaw = this.playModeState === "playing" ? this._playerYaw || 0 : 0;
          this.onWorldPosUpdate(focus.x, focus.z, yaw, this._tileSpan || 64);
        }

        // Keep sky dome & distant sun centered on camera so horizon never moves closer
        if (this.skyDome && this.camera) {
          this.skyDome.position.copy(this.camera.position);
        }
        if (this.sunGroup && this.camera && this._sunDir) {
          const ws = this._lastWorldSize || 65;
          const sunDist = Math.max(220, ws * 3.8);
          this.sunGroup.position.set(
            this.camera.position.x + this._sunDir.x * sunDist,
            this.camera.position.y + this._sunDir.y * sunDist,
            this.camera.position.z + this._sunDir.z * sunDist
          );
        }

        if (this.renderer && this.scene && this.camera) {
          this.renderer.render(this.scene, this.camera);
        }
      };
      tick(performance.now());
    }

    /**
     * Dynamically streams UNIQUE border-stitched chunks around (focusX, focusZ)
     * and disposes far-away chunks so the world extends infinitely with zero copies!
     */
    _recenterInfiniteTiles(focusX = 0, focusZ = 0, force = false) {
      const span = this._tileSpan;
      if (span <= 0 || !this._activeRenderParams) return;
      const cx = Math.round(focusX / span);
      const cz = Math.round(focusZ / span);
      if (!force && cx === this._centerTileX && cz === this._centerTileZ) return;

      this._centerTileX = cx;
      this._centerTileZ = cz;
      const r = this._chunkRadius;

      // Dispose chunks outside (r + 1) to keep GPU memory flat
      for (const [key, chunk] of this.chunkMap.entries()) {
        if (Math.abs(chunk.tx - cx) > r + 1 || Math.abs(chunk.tz - cz) > r + 1) {
          this._disposeChunk(chunk);
          this.chunkMap.delete(key);
        }
      }

      // Queue missing chunks sorted closest-first
      const needed = [];
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const tx = cx + dx;
          const tz = cz + dz;
          const key = `${tx},${tz}`;
          if (!this.chunkMap.has(key)) {
            needed.push({ tx, tz, dist2: dx * dx + dz * dz });
          }
        }
      }
      needed.sort((a, b) => a.dist2 - b.dist2);

      // Build only the immediate center chunk synchronously if forced; stream outer chunks smoothly 1/frame
      this._chunkQueue = [];
      for (const item of needed) {
        if (force && item.dist2 === 0) {
          this._ensureChunk(item.tx, item.tz);
        } else {
          this._chunkQueue.push([item.tx, item.tz]);
        }
      }
      if (force) {
        this._chunkBatchTotal = Math.max(1, this._chunkQueue.length);
        if (this.onChunkStreamProgress) {
          this.onChunkStreamProgress(this._chunkQueue.length, this._chunkBatchTotal);
        }
      }
    }

    _disposeChunk(chunk) {
      if (!chunk) return;
      if (chunk.mesh && this.terrainGroup) {
        this.terrainGroup.remove(chunk.mesh);
      }
      if (chunk.geometry) chunk.geometry.dispose();
      if (chunk.colorTex) chunk.colorTex.dispose();
      if (chunk.ownsMaterial && chunk.material) chunk.material.dispose();
    }

    _clearAllChunks() {
      this._chunkQueue = [];
      for (const chunk of this.chunkMap.values()) {
        this._disposeChunk(chunk);
      }
      this.chunkMap.clear();
      if (this.terrainMesh) {
        if (this.terrainGroup) this.terrainGroup.remove(this.terrainMesh);
        if (this.terrainMesh.geometry) this.terrainMesh.geometry.dispose();
        this.terrainMesh = null;
      }
      if (this.terrainGroup) {
        while (this.terrainGroup.children.length > 0) {
          this.terrainGroup.remove(this.terrainGroup.children[0]);
        }
      }
      this.tileMeshes = [];
    }

    _ensureChunk(tx, tz) {
      const key = `${tx},${tz}`;
      if (this.chunkMap.has(key)) return this.chunkMap.get(key);
      const params = this._activeRenderParams;
      if (!params) return null;

      const THREE = global.THREE;
      const { terrain3d, smooth, smoothPasses } = params;
      const chunkHMap =
        terrain3d.biome && terrain3d.biome.generateChunkHeightMap
          ? terrain3d.biome.generateChunkHeightMap(terrain3d.size, tx, tz)
          : DS.chunkDiamondSquare(
              terrain3d.size,
              terrain3d.roughness,
              this._worldSeed,
              tx,
              tz,
              terrain3d.heightMap
            );

      const chunkTerrain = {
        size: terrain3d.size,
        scale: terrain3d.scale,
        pos: terrain3d.pos,
        biome: terrain3d.biome,
        heightMap: chunkHMap,
      };

      const built = smooth
        ? this._buildSmoothGeometry(chunkTerrain, null, smoothPasses, false, tx, tz)
        : this._buildVoxelGeometry(chunkTerrain, null, tx, tz);

      let mat = smooth ? this.smoothMaterial : this.voxelMaterial;
      let colorTex = null;
      let ownsMaterial = false;

      if (smooth && terrain3d.biome && terrain3d.biome.isMix) {
        colorTex = this._createWorldColorTexture(chunkTerrain, tx, tz);
        // Share all live sun/fog/time uniform objects with smoothMaterial, overriding only uWorldColorTex!
        mat = new THREE.ShaderMaterial({
          uniforms: Object.assign({}, this.smoothMaterial.uniforms, {
            uWorldColorTex: { value: colorTex },
          }),
          vertexShader: this.smoothMaterial.vertexShader,
          fragmentShader: this.smoothMaterial.fragmentShader,
          side: THREE.DoubleSide,
          wireframe: this.wireframe,
        });
        ownsMaterial = true;
      }

      const mesh = new THREE.Mesh(built.geometry, mat);
      mesh.position.set(tx * this._tileSpan, 0, tz * this._tileSpan);
      this.terrainGroup.add(mesh);

      const chunk = {
        tx,
        tz,
        mesh,
        geometry: built.geometry,
        colorTex,
        material: mat,
        ownsMaterial,
        heightData: built.heightData,
      };
      this.chunkMap.set(key, chunk);
      return chunk;
    }


    setSunPosition(elevationDeg, azimuthDeg) {
      this.sunElevation = Math.max(5, Math.min(85, Number(elevationDeg)));
      this.sunAzimuth = ((Number(azimuthDeg) % 360) + 360) % 360;
      this.updateSun();
    }

    setOrbitSun(enabled) {
      this.orbitSun = Boolean(enabled);
    }

    setEffectsEnabled(enabled) {
      this.fxEnabled = Boolean(enabled);
      if (this.smoothMaterial) {
        this.smoothMaterial.uniforms.uFxEnabled.value = this.fxEnabled ? 1.0 : 0.0;
      }
      if (this.effects) {
        this.effects.setEnabled(this.fxEnabled);
      }
    }

    _getFluidParamsForBiomeName(name, isMixWorld = false) {
      const b = (name || "").toLowerCase();
      if (b === "default") return [1.0, 0.30];
      if (b === "tropical") return [1.0, 0.40];
      if (b === "ocean") return [1.0, 0.90];
      if (b === "tundra") return [1.0, 0.10];
      if (b === "swamp") return [1.0, 0.20];
      if (b === "volcanic") return [2.0, isMixWorld ? 0.72 : 0.50];
      return [0.0, 0.30];
    }

    _updateFluidShaderUniforms(biome) {
      if (!this.smoothMaterial) return;
      const isMix = Boolean(biome && biome.isMix);
      this.smoothMaterial.uniforms.uMixMode.value = isMix ? 1.0 : 0.0;
      const [mode, threshold] = this._getFluidParamsForBiomeName(biome ? biome.name : "Default");
      this.smoothMaterial.uniforms.uFluidMode.value = mode;
      this.smoothMaterial.uniforms.uFluidThreshold.value = threshold;
      this.smoothMaterial.uniforms.uFxEnabled.value = this.fxEnabled ? 1.0 : 0.0;
    }

    _createWorldColorTexture(terrain3d, tx = 0, tz = 0) {
      const THREE = global.THREE;
      const heightMap = terrain3d.heightMap;
      const rows = heightMap.length;
      const cols = rows > 0 ? heightMap[0].length : 0;
      const data = new Uint8Array(rows * cols * 4);
      const rowDenom = Math.max(1, rows - 1);
      const colDenom = Math.max(1, cols - 1);

      for (let y = 0; y < rows; y++) {
        const v = tz + y / rowDenom;
        const row = heightMap[y];
        for (let x = 0; x < cols; x++) {
          const [r, g, b] = terrain3d.biome.heightToColorAt(row[x], tx + x / colDenom, v);
          const off = (y * cols + x) * 4;
          data[off] = Math.max(0, Math.min(255, Math.trunc(r)));
          data[off + 1] = Math.max(0, Math.min(255, Math.trunc(g)));
          data[off + 2] = Math.max(0, Math.min(255, Math.trunc(b)));
          data[off + 3] = 255;
        }
      }

      const tex = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    }

    _updateWorldColorTexture(terrain3d) {
      if (this._worldColorTexture) {
        this._worldColorTexture.dispose();
      }
      this._worldColorTexture = this._createWorldColorTexture(terrain3d, 0, 0);
      this.smoothMaterial.uniforms.uWorldColorTex.value = this._worldColorTexture;
    }

    updateSun() {
      if (!this.scene || !this.sunGroup) return;
      const THREE = global.THREE;
      const elev = (this.sunElevation * Math.PI) / 180;
      const azim = (this.sunAzimuth * Math.PI) / 180;

      const dirX = Math.cos(elev) * Math.sin(azim);
      const dirY = Math.sin(elev);
      const dirZ = Math.cos(elev) * Math.cos(azim);
      this._sunDir = { x: dirX, y: dirY, z: dirZ };

      const ws = this._lastWorldSize || 65;
      const sunDist = Math.max(220, ws * 3.8);
      const camPos = this.camera ? this.camera.position : { x: 0, y: 0, z: 0 };

      this.sunGroup.position.set(
        camPos.x + dirX * sunDist,
        camPos.y + dirY * sunDist,
        camPos.z + dirZ * sunDist
      );
      const sunScale = Math.max(1.2, sunDist / 160);
      this.sunGroup.scale.setScalar(sunScale);

      // Warm sunset/golden-hour color at low elevation, crisp warm-white daylight at high elevation
      const dayFactor = Math.max(0, Math.min(1, (this.sunElevation - 5) / 40));
      const sunCol = new THREE.Color().lerpColors(
        new THREE.Color(0xff8c42), // golden sunset
        new THREE.Color(0xfff7e6), // bright daylight sun
        dayFactor
      );
      const skyCol = new THREE.Color().lerpColors(
        new THREE.Color(0x7c6382), // dusk sky
        new THREE.Color(0xaed4ff), // daytime sky
        dayFactor
      );
      const horizonCol = new THREE.Color().lerpColors(
        new THREE.Color(0x8a5146), // warm sunset horizon haze
        new THREE.Color(0x739bc9), // crisp atmospheric blue horizon
        dayFactor
      );
      const zenithCol = new THREE.Color().lerpColors(
        new THREE.Color(0x14132b), // twilight zenith
        new THREE.Color(0x163161), // clear blue zenith
        dayFactor
      );

      this.scene.background.copy(horizonCol);
      if (this.scene.fog) {
        this.scene.fog.color.copy(horizonCol);
      }
      if (this.skyDome) {
        this.skyDome.material.uniforms.uZenithColor.value.copy(zenithCol);
        this.skyDome.material.uniforms.uHorizonColor.value.copy(horizonCol);
        this.skyDome.material.uniforms.uSunDir.value.set(dirX, dirY, dirZ).normalize();
        this.skyDome.material.uniforms.uSunColor.value.copy(sunCol);
      }
      this.sunCore.material.color.copy(sunCol);
      this.sunHalo.material.color.copy(sunCol);

      if (this.sunLight) {
        this.sunLight.position.set(dirX * sunDist, dirY * sunDist, dirZ * sunDist);
        this.sunLight.color.copy(sunCol);
        this.sunLight.intensity = 0.85 + 0.3 * dayFactor;
      }
      if (this.hemiLight) {
        this.hemiLight.color.copy(skyCol);
      }
      if (this.smoothMaterial) {
        this.smoothMaterial.uniforms.uLightDir1.value.set(dirX, dirY, dirZ).normalize();
        this.smoothMaterial.uniforms.uLightDir2.value.set(-dirX, 0.35, -dirZ).normalize();
        this.smoothMaterial.uniforms.uSunColor.value.copy(sunCol);
        this.smoothMaterial.uniforms.uSkyColor.value.copy(skyCol);
        this.smoothMaterial.uniforms.uFogColor.value.copy(horizonCol);
      }
    }

    setDarkened(dark) {
      this.isDarkened = dark;
      if (this.voxelMaterial) {
        if (dark) {
          this.voxelMaterial.color.setRGB(0.25, 0.25, 0.25);
        } else {
          this.voxelMaterial.color.setRGB(1, 1, 1);
        }
      }
      if (this.smoothMaterial) {
        this.smoothMaterial.uniforms.uColorScale.value = dark ? 0.25 : 1.0;
      }
    }

    setWireframe(enabled) {
      this.wireframe = enabled;
      if (this.voxelMaterial) this.voxelMaterial.wireframe = enabled;
      if (this.smoothMaterial) this.smoothMaterial.wireframe = enabled;
      for (const chunk of this.chunkMap.values()) {
        if (chunk.ownsMaterial && chunk.material) {
          chunk.material.wireframe = enabled;
        }
      }
    }

    _updateBiomeLut(biome) {
      const THREE = global.THREE;
      const lutSize = 1024;
      const data = new Uint8Array(lutSize * 4);
      for (let i = 0; i < lutSize; i++) {
        const h = i / (lutSize - 1);
        const [r, g, b] = biome.heightToColor(h);
        data[i * 4] = Math.max(0, Math.min(255, Math.trunc(r)));
        data[i * 4 + 1] = Math.max(0, Math.min(255, Math.trunc(g)));
        data[i * 4 + 2] = Math.max(0, Math.min(255, Math.trunc(b)));
        data[i * 4 + 3] = 255;
      }
      if (this._biomeLutTexture) {
        this._biomeLutTexture.dispose();
      }
      const tex = new THREE.DataTexture(data, lutSize, 1, THREE.RGBAFormat);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      this._biomeLutTexture = tex;
      this.smoothMaterial.uniforms.uBiomeLut.value = tex;
    }

    resetCamera(worldSize = null) {
      const ws = worldSize || this._lastWorldSize || 65;
      const dist = Math.max(20, ws * 1.15);
      this.camera.position.set(dist * 0.72, dist * 0.68, dist * 0.72);
      if (this.controls) {
        this.controls.target.set(0, ws * 0.08, 0);
        this.controls.update();
      }
    }

    /**
     * Fast-travels the camera (or explorer) cleanly to any world (wx, wz) coordinate.
     */
    teleportToWorldXZ(wx, wz) {
      if (!this.isInitialized) return;
      if (this._isActiveInfinite && this._tileSpan > 0) {
        this._recenterInfiniteTiles(wx, wz, true);
      }
      const surfY = this.sampleRenderedSurfaceY(wx, wz);
      const y = surfY !== null ? surfY : 4.0;
      if (this.playModeState === "playing" && this.player) {
        this._activeAircraft = null;
        this._inAir = false;
        this._raftState = "none";
        this._ropeState = "none";
        this.player.root.visible = true;
        this._playerPos.set(wx, y, wz);
        this.player.root.position.copy(this._playerPos);
        this._snapThirdPersonCamera();
      } else if (this.controls) {
        const ws = this._lastWorldSize || 65;
        const dist = Math.max(24, ws * 0.85);
        this.controls.target.set(wx, y + 3.0, wz);
        this.camera.position.set(wx + dist * 0.55, y + dist * 0.55, wz + dist * 0.55);
        this.controls.update();
      }
      if (this.airports) {
        this.airports.syncAirports(this);
      }
    }

    /**
     * Renders the 3D terrain either as a smooth continuous heightfield mesh (default)
     * or as blocky voxel columns (exact Panda3D port).
     * When infinite === true (and no shape filter is active), streams UNIQUE border-stitched
     * procedural chunks around the camera/player so every region is unique with zero copying!
     */
    render(terrain3d, filterFunc = null, options = {}) {
      if (!this.isInitialized) this.init();
      const THREE = global.THREE;

      const smooth = options.smooth !== undefined ? options.smooth : true;
      const smoothPasses = options.smoothPasses !== undefined ? options.smoothPasses : 0;
      const wantInfinite = options.infinite !== undefined ? options.infinite : this.infiniteMode;
      const useInfinite = Boolean(wantInfinite && !filterFunc);
      this._isActiveInfinite = useInfinite;

      this._clearAllChunks();
      if (this.airports) this.airports.clear();
      if (this.gps) this.gps.clearRoute();
      this._activeAircraft = null;
      this._worldSeed = Math.floor(Math.random() * 0x7fffffff) || 1337;

      if (smooth) {
        this._updateBiomeLut(terrain3d.biome);
        this._updateFluidShaderUniforms(terrain3d.biome);
        this.material = this.smoothMaterial;
      } else {
        this.material = this.voxelMaterial;
      }

      const step = terrain3d.scale * 0.5;
      const tileSpan = smooth ? (terrain3d.size - 1) * step : terrain3d.size * step;
      this._tileSpan = tileSpan;

      let quadCount = 0;
      let triCount = 0;

      if (useInfinite) {
        // Stream 3x3 unique chunks around focus (64% fewer triangles & 3x faster streaming with seamless fog horizon!)
        this._chunkRadius = 1;
        this._activeRenderParams = { terrain3d, smooth, smoothPasses };

        const focusX = this.playModeState === "playing" && this._playerPos ? this._playerPos.x : this.controls ? this.controls.target.x : 0;
        const focusZ = this.playModeState === "playing" && this._playerPos ? this._playerPos.z : this.controls ? this.controls.target.z : 0;
        this._recenterInfiniteTiles(focusX, focusZ, true);

        const centerChunk = this._ensureChunk(0, 0);
        if (centerChunk) {
          this._heightData = centerChunk.heightData;
        }

        // Smooth edge-only horizon fog matching 3x3 chunk radius so the world still looks completely infinite
        const fogNear = tileSpan * 0.72;
        const fogFar = tileSpan * 1.38;
        if (this.smoothMaterial) {
          this.smoothMaterial.uniforms.uFogEnabled.value = 1.0;
          this.smoothMaterial.uniforms.uFogNear.value = fogNear;
          this.smoothMaterial.uniforms.uFogFar.value = fogFar;
        }
        this.scene.fog = null;
      } else {
        this._activeRenderParams = null;
        if (smooth && terrain3d.biome && terrain3d.biome.isMix) {
          this._updateWorldColorTexture(terrain3d);
        }
        const result = smooth
          ? this._buildSmoothGeometry(terrain3d, filterFunc, smoothPasses, true, 0, 0)
          : this._buildVoxelGeometry(terrain3d, filterFunc, 0, 0);
        this._heightData = result.heightData;
        quadCount = result.quadCount;
        triCount = result.triCount;

        this.terrainMesh = new THREE.Mesh(result.geometry, this.material);
        this.terrainGroup.add(this.terrainMesh);
        if (this.smoothMaterial) {
          this.smoothMaterial.uniforms.uFogEnabled.value = 0.0;
        }
        if (this.scene.fog) {
          this.scene.fog.density = 0.0;
        }
      }

      this.setDarkened(this.isDarkened);

      // Keep explorer & 3rd-person camera scaled and grounded if terrain/biome changes in Play Mode
      if (this.playModeState === "playing" && this.player) {
        const nextScale = this._computePlayerScale();
        if (Math.abs(nextScale - this._playerScale) > 1e-4) {
          this._playerScale = nextScale;
          this.player.setScale(nextScale);
          this._camDist = 11.5 * nextScale;
        }
        const gY = this.sampleWorldHeight(this._playerPos.x, this._playerPos.z);
        if (gY !== null) {
          this._playerPos.y = gY;
        }
        this._inAir = false;
        this._raftAirborne = false;
        this._raftState = "none";
        this._ropeState = "none";
        this.player.rope.hide();
      }

      if (this._lastWorldSize === null || Math.abs(this._lastWorldSize - terrain3d.worldSize) > 10) {
        this._lastWorldSize = terrain3d.worldSize;
        this.resetCamera(terrain3d.worldSize);
      }
      this.updateSun();
      if (this.effects && this._heightData) {
        this.effects.configure(this._heightData);
        // Sync active whirlpools into the 3D water shader so the ocean surface bends & swirls physically!
        if (this.smoothMaterial) {
          const wps = this.effects.whirlpools || [];
          const u0 = this.smoothMaterial.uniforms.uWhirlpool0.value;
          const u1 = this.smoothMaterial.uniforms.uWhirlpool1.value;
          if (wps[0]) u0.set(wps[0].x, wps[0].z, wps[0].radius, 1.0);
          else u0.set(0, 0, 1, 0.0);
          if (wps[1]) u1.set(wps[1].x, wps[1].z, wps[1].radius, 1.0);
          else u1.set(0, 0, 1, 0.0);
        }
      }
      if (this.airports) {
        this.airports.syncAirports(this);
      }

      return { quadCount, triCount };
    }

  }

  DS.Terrain3D = Terrain3D;
  DS.Terrain3DView = Terrain3DView;
})(window);
