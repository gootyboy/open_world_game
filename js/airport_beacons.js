/**
 * airport_beacons.js
 * Always-on physically attenuated Red Aviation Beacons for International Airports.
 * Airports themselves still stream in inside the fog, while their red tower beacons
 * remain visible far beyond the fog with inverse-square + Beer-Lambert atmospheric falloff:
 * blazing bright & large when flying near, smoothly fading to dull red pinpoints far away.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function createBrightRedBeaconTex() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
    g.addColorStop(0.14, "rgba(255, 90, 90, 1.0)");
    g.addColorStop(0.36, "rgba(255, 24, 24, 0.88)");
    g.addColorStop(0.68, "rgba(220, 10, 10, 0.30)");
    g.addColorStop(1.0, "rgba(180, 0, 0, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new global.THREE.CanvasTexture(c);
  }

  class AirportBeaconSystem {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this._tex = createBrightRedBeaconTex();
      this._time = 0;
      this._poolSize = 18;
      this._sprites = [];
      this._nearCol = new THREE.Color(0xff3838);
      this._farCol = new THREE.Color(0x7f1010);

      for (let i = 0; i < this._poolSize; i++) {
        const mat = new THREE.SpriteMaterial({
          map: this._tex,
          color: 0xff3838,
          transparent: true,
          opacity: 1.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          fog: false,
        });
        const sp = new THREE.Sprite(mat);
        sp.visible = false;
        sp.renderOrder = 900;
        this.group.add(sp);
        this._sprites.push(sp);
      }
    }

    update(dt, focus, view3d) {
      this._time += dt;
      const enabled = Boolean(
        focus &&
        view3d &&
        view3d.airports &&
        view3d.airports.enabled &&
        view3d._heightData &&
        view3d._heightData.biomeObj &&
        view3d._heightData.biomeObj.isRealWorld &&
        DS.GLOBAL_INTL_AIRPORTS
      );
      if (!enabled) {
        for (let i = 0; i < this._sprites.length; i++) this._sprites[i].visible = false;
        return;
      }

      const rw = view3d._heightData.biomeObj;
      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * tileSpan;
      const camPos = view3d.camera ? view3d.camera.position : focus;
      const camFar = view3d.camera ? view3d.camera.far : 900;
      const maxRealDist = 1150;

      // Gather closest International Airports (both spawned 3D towers & distant beyond-fog hubs)
      const list = [];
      for (let i = 0; i < DS.GLOBAL_INTL_AIRPORTS.length; i++) {
        const [lon, lat] = DS.GLOBAL_INTL_AIRPORTS[i];
        const base = rw.lonLatToWorldXZ(lon, lat, tileSpan);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        let bx = base.wx + wrapIdx * worldW;
        let bz = base.wz;
        let by = 9.0;

        // If this airport is currently spawned in 3D, lock onto its exact tower beacon position!
        const key = `rw_ap_${lon}_${lat}_${wrapIdx}`;
        if (view3d.airports.destroyedHubKeys && (view3d.airports.destroyedHubKeys.has(key) || view3d.airports.destroyedHubKeys.has(`rw_ap_${lon}_${lat}_0`))) continue;
        const loadedAp = view3d.airports.airports.get(key);
        if (loadedAp) {
          const apS = loadedAp.apScale || 1.0;
          const cosY = Math.cos(loadedAp.yaw || 0);
          const sinY = Math.sin(loadedAp.yaw || 0);
          const lx = 11.4 * apS;
          const lz = -15.8 * apS;
          bx = loadedAp.x + lx * cosY + lz * sinY;
          bz = loadedAp.z - lx * sinY + lz * cosY;
          by = loadedAp.y + 7.65 * apS;
        } else if (rw.earthHeight) {
          const uN = (lon + 180) / 360;
          const vN = (90 - lat) / 180;
          const hNorm = rw._sampleGrid(rw.earthHeight, uN, vN);
          by = Math.max(4.0, hNorm * 16.0) + 7.5;
        }

        const dx = bx - camPos.x;
        const dy = by - camPos.y;
        const dz = bz - camPos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > maxRealDist) continue;
        list.push({ bx, by, bz, dx, dy, dz, dist, phase: i * 1.17 });
      }

      list.sort((a, b) => a.dist - b.dist);

      const count = Math.min(this._poolSize, list.length);
      for (let i = 0; i < this._poolSize; i++) {
        const sp = this._sprites[i];
        if (i >= count) {
          sp.visible = false;
          continue;
        }
        const b = list[i];
        const d = b.dist;

        // Physically motivated inverse-square + Beer-Lambert atmospheric extinction
        const d0 = 115.0;
        const invSq = 1.0 / (1.0 + (d / d0) * (d / d0));
        const atm = Math.exp(-d / 480.0);
        const intensity = invSq * atm;

        const pulse = 0.86 + 0.14 * Math.sin(this._time * 4.6 + b.phase);
        const opacity = Math.max(0.05, Math.min(1.0, intensity * 1.75)) * pulse;

        // Keep beacon inside camera far clip plane while preserving exact distant direction & attenuated intensity
        const clampR = camFar * 0.82;
        if (d > clampR) {
          const scalePos = clampR / d;
          sp.position.set(camPos.x + b.dx * scalePos, camPos.y + b.dy * scalePos, camPos.z + b.dz * scalePos);
          const angularSize = (15.0 + Math.min(28.0, clampR * 0.085)) * (0.35 + 0.72 * Math.sqrt(intensity));
          sp.scale.set(angularSize, angularSize, 1);
        } else {
          sp.position.set(b.bx, b.by, b.bz);
          const worldSize = (15.0 + Math.min(28.0, d * 0.085)) * (0.38 + 0.72 * Math.sqrt(intensity));
          sp.scale.set(worldSize, worldSize, 1);
        }

        // Shift from blazing hot red (near) to dull deep crimson (far)
        sp.material.color.lerpColors(this._farCol, this._nearCol, Math.min(1, Math.sqrt(intensity) * 1.25));
        sp.material.opacity = opacity;
        sp.visible = true;
      }
    }
  }

  DS.AirportBeaconSystem = AirportBeaconSystem;
})(window);
