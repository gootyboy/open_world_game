/**
 * terrain3d_export_box.js
 * Interactive 3D Export Region Box (129x129) for Infinite Horizon mode.
 * Lets the user slide a glowing 3D bounding box anywhere over the infinite terrain
 * (by dragging or Arrow/WASD keys) and export that exact region as STL or OBJ+MTL
 * (terrain only — no airports, helipads, or floating regions).
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  Object.assign(DS.Terrain3DView.prototype, {
    _ensureExportBoxMesh() {
      if (this._exportBoxGroup) return;
      const THREE = global.THREE;

      const g = new THREE.Group();
      g.visible = false;

      // Unit 1 x 1 x 1 glowing translucent box + crisp wireframe edges (scaled to tileSpan x height x tileSpan)
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const fillMesh = new THREE.Mesh(boxGeo, fillMat);
      g.add(fillMesh);

      const edgesGeo = new THREE.EdgesGeometry(boxGeo);
      const edgeMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
      const edgeLines = new THREE.LineSegments(edgesGeo, edgeMat);
      g.add(edgeLines);

      // Bright gold bottom perimeter frame so the exact 129x129 footprint is super clear on the terrain
      const baseGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.02, 1));
      const baseMat = new THREE.LineBasicMaterial({ color: 0xfacc15 });
      const baseFrame = new THREE.LineSegments(baseGeo, baseMat);
      baseFrame.position.y = -0.49;
      g.add(baseFrame);

      this._exportBoxGroup = g;
      this.scene.add(g);

      // Bind pointer drag-to-move for the 3D export box
      this._bindExportBoxPointerEvents();
    },

    _bindExportBoxPointerEvents() {
      if (this._exportBoxEventsBound || !this.renderer) return;
      this._exportBoxEventsBound = true;
      const canvas = this.renderer.domElement;

      let draggingBox = false;
      let dragOffsetX = 0;
      let dragOffsetZ = 0;

      const hitOnExportBox = (clientX, clientY) => {
        const pt = this._raycastTerrainPoint(clientX, clientY);
        if (!pt || !this._exportBoxCenter) return null;
        const half = (this._tileSpan || 64) * 0.5;
        if (
          Math.abs(pt.x - this._exportBoxCenter.x) <= half &&
          Math.abs(pt.z - this._exportBoxCenter.z) <= half
        ) {
          return pt;
        }
        return null;
      };

      canvas.addEventListener(
        "pointerdown",
        (e) => {
          if (!this._exportBoxActive || e.button !== 0) return;
          const hit = hitOnExportBox(e.clientX, e.clientY);
          if (hit) {
            draggingBox = true;
            dragOffsetX = this._exportBoxCenter.x - hit.x;
            dragOffsetZ = this._exportBoxCenter.z - hit.z;
            if (this.controls) this.controls.enabled = false;
            e.stopPropagation();
          }
        },
        true
      );

      window.addEventListener("pointermove", (e) => {
        if (!this._exportBoxActive || !draggingBox) return;
        const pt = this._raycastTerrainPoint(e.clientX, e.clientY);
        if (pt) {
          this.setExportBoxCenter(pt.x + dragOffsetX, pt.z + dragOffsetZ);
        }
      });

      window.addEventListener("pointerup", () => {
        if (draggingBox) {
          draggingBox = false;
          if (this.controls && this.playModeState === "off") {
            this.controls.enabled = true;
          }
        }
      });
    },

    enterExportBoxMode(format = "stl") {
      if (!this.isInitialized) return;
      if (this.playModeState !== "off") {
        this.exitPlayMode();
      }
      this._ensureExportBoxMesh();
      this._exportBoxActive = true;
      this._exportBoxFormat = format;

      const cx = this.controls ? this.controls.target.x : 0;
      const cz = this.controls ? this.controls.target.z : 0;
      this._exportBoxCenter = { x: cx, z: cz };
      this._exportBoxGroup.visible = true;
      this._updateExportBoxTransform();

      if (this.onExportBoxChange) {
        this.onExportBoxChange(true, format);
      }
    },

    exitExportBoxMode() {
      this._exportBoxActive = false;
      if (this._exportBoxGroup) {
        this._exportBoxGroup.visible = false;
      }
      if (this.controls && this.playModeState === "off") {
        this.controls.enabled = true;
      }
      if (this.onExportBoxChange) {
        this.onExportBoxChange(false, null);
      }
    },

    setExportBoxCenter(wx, wz) {
      if (!this._exportBoxCenter) this._exportBoxCenter = { x: 0, z: 0 };
      this._exportBoxCenter.x = wx;
      this._exportBoxCenter.z = wz;
      if (this._isActiveInfinite && this._tileSpan > 0) {
        this._recenterInfiniteTiles(wx, wz);
      }
      this._updateExportBoxTransform();
    },

    nudgeExportBox(dx, dz) {
      if (!this._exportBoxActive || !this._exportBoxCenter) return;
      const step = Math.max(2.0, (this._tileSpan || 64) * 0.08);
      this.setExportBoxCenter(this._exportBoxCenter.x + dx * step, this._exportBoxCenter.z + dz * step);
      if (this.controls) {
        this.controls.target.x += dx * step;
        this.controls.target.z += dz * step;
        this.camera.position.x += dx * step;
        this.camera.position.z += dz * step;
        this.controls.update();
      }
    },

    _updateExportBoxTransform() {
      if (!this._exportBoxGroup || !this._exportBoxCenter) return;
      const span = this._tileSpan || 64;
      const boxH = Math.max(38, span * 0.65);
      const groundY = this.sampleWorldHeight(this._exportBoxCenter.x, this._exportBoxCenter.z);
      const baseY = groundY !== null ? Math.min(groundY, 4) : 0;

      this._exportBoxGroup.scale.set(span, boxH, span);
      this._exportBoxGroup.position.set(
        this._exportBoxCenter.x,
        baseY + boxH * 0.5 - 2.0,
        this._exportBoxCenter.z
      );
    },

    /**
     * Captures the exact 129x129 terrain inside the 3D export box across infinite chunks
     * (pure terrain only — zero airports, helipads, or aircraft!).
     */
    buildTerrainForExportBox(baseTerrain3d) {
      // Export at full 129x129 resolution regardless of fast 65x65 live render grid!
      const size = 129;
      const tileSpan = this._tileSpan || 64;
      const step = tileSpan / (size - 1);
      const scale = step * 2.0;
      const cx = this._exportBoxCenter ? this._exportBoxCenter.x : 0;
      const cz = this._exportBoxCenter ? this._exportBoxCenter.z : 0;

      // Ensure surrounding chunks covering the box footprint are generated
      if (this._isActiveInfinite && this._tileSpan > 0) {
        this._recenterInfiniteTiles(cx, cz, true);
        const half = tileSpan * 0.5;
        for (const ox of [-half, half]) {
          for (const oz of [-half, half]) {
            const tx = Math.round((cx + ox) / tileSpan);
            const tz = Math.round((cz + oz) / tileSpan);
            this._ensureChunk(tx, tz);
          }
        }
      }

      const wx0 = cx - tileSpan * 0.5;
      const wz0 = cz - tileSpan * 0.5;
      const heightMap = new Array(size);

      for (let y = 0; y < size; y++) {
        const row = new Float64Array(size);
        const wz = wz0 + y * step;
        for (let x = 0; x < size; x++) {
          const wx = wx0 + x * step;
          const info = this.sampleFluidInfo(wx, wz);
          row[x] = info ? info.normH : 0.5;
        }
        heightMap[y] = row;
      }

      // Offset MixBiome sampling coordinates so exported colors & 3D heights match the exact box location
      const offsetU = (wx0 + (size * step) * 0.5) / tileSpan;
      const offsetV = (wz0 + (size * step) * 0.5) / tileSpan;
      const baseBiome = baseTerrain3d.biome;
      const regionBiome = {
        name: baseBiome.name,
        isMix: Boolean(baseBiome.isMix),
        heightToColor: (h) => baseBiome.heightToColor(h),
        heightTo3d: (h) => baseBiome.heightTo3d(h),
        heightToColorAt: (h, u, v) => baseBiome.heightToColorAt(h, offsetU + u, offsetV + v),
        heightTo3dAt: (h, u, v) => baseBiome.heightTo3dAt(h, offsetU + u, offsetV + v),
      };

      return new DS.Terrain3D(size, regionBiome, baseTerrain3d.roughness, scale, [0, 0, 0], heightMap);
    },
  });
})(window);
