/**
 * world_landmarks.js
 * 18 Custom-Sculpted Iconic 3D World Landmarks at exact real-world (lon, lat) coordinates:
 * Statue of Liberty, Eiffel Tower, Empire State, Golden Gate Bridge, Big Ben, Colosseum,
 * Leaning Tower of Pisa, Great Pyramid of Giza, Burj Khalifa, Taj Mahal, Tokyo Tower,
 * N Seoul Tower, Sydney Opera House, Christ the Redeemer, CN Tower, Parthenon,
 * Brandenburg Gate, Chichen Itza — ALL destructible with dramatic toppling & shatter physics!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  // [id, lon, lat, name]
  const GLOBAL_LANDMARKS = [
    ["liberty", -74.04, 40.69, "Statue of Liberty"],
    ["empire", -73.98, 40.75, "Empire State Building"],
    ["goldengate", -122.48, 37.82, "Golden Gate Bridge"],
    ["eiffel", 2.29, 48.86, "Eiffel Tower"],
    ["bigben", -0.12, 51.50, "Big Ben"],
    ["colosseum", 12.49, 41.89, "Colosseum"],
    ["pisa", 10.40, 43.72, "Leaning Tower of Pisa"],
    ["pyramid", 31.13, 29.98, "Great Pyramid of Giza"],
    ["burj", 55.27, 25.20, "Burj Khalifa"],
    ["tajmahal", 78.04, 27.17, "Taj Mahal"],
    ["tokyotower", 139.75, 35.66, "Tokyo Tower"],
    ["seoultower", 126.99, 37.55, "N Seoul Tower"],
    ["opera", 151.22, -33.86, "Sydney Opera House"],
    ["christ", -43.21, -22.95, "Christ the Redeemer"],
    ["cntower", -79.39, 43.64, "CN Tower"],
    ["parthenon", 23.73, 37.97, "Parthenon"],
    ["brandenburg", 13.38, 52.52, "Brandenburg Gate"],
    ["chichen", -88.57, 20.68, "Chichen Itza"],
  ];

  class WorldLandmarkManager3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.landmarks = new Map();
      this.destroyedLandmarkKeys = new Set();
      this.toppling = [];
      this.debris = [];
      this.enabled = true;
      this._chunkGeo = new THREE.BoxGeometry(1.0, 0.7, 1.0);
    }

    damageLandmarksInBlast(x, z, radius, view3d) {
      for (const lm of this.landmarks.values()) {
        if (lm.toppling || this.destroyedLandmarkKeys.has(lm.id)) continue;
        if (Math.hypot(lm.x - x, lm.z - z) < radius + 5.5) {
          lm.hp -= 1;
          if (lm.hp <= 0) {
            lm.toppling = true;
            this.destroyedLandmarkKeys.add(lm.id);
            if (DS.worldPersistence) DS.worldPersistence.saveFromView(view3d);
            this.toppling.push({
              lm,
              angle: 0,
              angVel: 0.35,
              axis: Math.random() < 0.5 ? "x" : "z",
              dir: Math.random() < 0.5 ? 1 : -1,
              view3d,
            });
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({
                type: "hit",
                text: `💥 BREAKING: ${lm.name} is collapsing in the war!!`,
              });
            }
          }
        }
      }
    }

    _shatterLandmark(lm, view3d) {
      const THREE = global.THREE;
      this.group.remove(lm.mesh);
      this.landmarks.delete(lm.key);
      if (view3d && view3d.warZones) {
        view3d.warZones._spawnExplosion(lm.x, lm.y + 2.0, lm.z, 7.5, false, view3d, null);
      }
      for (let i = 0; i < 20; i++) {
        const chunk = new THREE.Mesh(
          this._chunkGeo,
          new THREE.MeshLambertMaterial({ color: i % 2 === 0 ? 0x64748b : 0x334155 })
        );
        chunk.position.set(
          lm.x + (Math.random() - 0.5) * 4.0,
          lm.y + 1.5 + Math.random() * 4.0,
          lm.z + (Math.random() - 0.5) * 4.0
        );
        chunk.scale.set(0.5 + Math.random() * 1.1, 0.4 + Math.random() * 0.9, 0.5 + Math.random() * 1.1);
        this.group.add(chunk);
        const ang = Math.random() * Math.PI * 2;
        const hSpd = 5.0 + Math.random() * 12.0;
        this.debris.push({
          mesh: chunk,
          vx: Math.cos(ang) * hSpd,
          vy: 8.0 + Math.random() * 12.0,
          vz: Math.sin(ang) * hSpd,
          life: 4.0 + Math.random() * 1.5,
        });
      }
    }

    _isClearForLandmark(tx, tz, sc, view3d, id) {
      if (view3d.sampleWorldHeight(tx, tz) === null) return false;
      if (id !== "goldengate" && view3d.sampleFluidInfo && view3d.sampleFluidInfo(tx, tz).inFluid) return false;
      if (view3d.airports) {
        if (view3d.airports.airports) {
          for (const ap of view3d.airports.airports.values()) {
            if (Math.hypot(tx - ap.x, tz - ap.z) < (ap.radius || 28) + 12.0 * sc) return false;
          }
        }
        if (view3d.airports.helipads) {
          for (const hp of view3d.airports.helipads.values()) {
            if (Math.hypot(tx - hp.x, tz - hp.z) < (hp.radius || 10) + 8.0 * sc) return false;
          }
        }
        if (view3d.airports.parkingLots) {
          for (const lt of view3d.airports.parkingLots.values()) {
            if (Math.hypot(tx - lt.x, tz - lt.z) < (lt.radius || 14) + 8.0 * sc) return false;
          }
        }
      }
      if (view3d.seaports && view3d.seaports.seaports) {
        for (const sp of view3d.seaports.seaports.values()) {
          if (Math.hypot(tx - sp.x, tz - sp.z) < (sp.radius || 18) + 10.0 * sc) return false;
        }
      }
      for (const other of this.landmarks.values()) {
        if (other.id !== id && Math.hypot(tx - other.x, tz - other.z) < 16.0 * sc) return false;
      }
      return true;
    }

    _findClearLandmarkPos(wx, wz, sc, view3d, id) {
      if (this._isClearForLandmark(wx, wz, sc, view3d, id)) return { x: wx, z: wz };
      for (let r = 14; r <= 62; r += 8) {
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const tx = wx + Math.cos(ang) * r;
          const tz = wz + Math.sin(ang) * r;
          if (this._isClearForLandmark(tx, tz, sc, view3d, id)) return { x: tx, z: tz };
        }
      }
      return null;
    }

    update(dt, focus, view3d) {
      if (!this.enabled || !focus || !view3d || !view3d._heightData) return;
      const rw = view3d._heightData.biomeObj && view3d._heightData.biomeObj.isRealWorld ? view3d._heightData.biomeObj : null;
      if (!rw || !view3d._isActiveInfinite) return;

      for (let i = this.toppling.length - 1; i >= 0; i--) {
        const t = this.toppling[i];
        t.angVel += 2.2 * dt;
        t.angle += t.angVel * dt;
        t.lm.mesh.rotation[t.axis] = t.angle * t.dir;
        if (t.angle >= Math.PI * 0.48) {
          this._shatterLandmark(t.lm, t.view3d);
          this.toppling.splice(i, 1);
        }
      }
      for (let i = this.debris.length - 1; i >= 0; i--) {
        const d = this.debris[i];
        d.life -= dt;
        if (d.life <= 0) { this.group.remove(d.mesh); this.debris.splice(i, 1); continue; }
        d.vy -= 18.0 * dt;
        d.mesh.position.x += d.vx * dt; d.mesh.position.y += d.vy * dt; d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += 4.5 * dt; d.mesh.rotation.z += 3.8 * dt;
      }

      const tileSpan = view3d._tileSpan || 64;
      const worldW = (rw.worldChunksX || 128) * tileSpan;
      const activeDist = tileSpan * 1.9;
      const pruneDist = tileSpan * 3.0;
      const cfgHp = (DS.CONFIG && DS.CONFIG.war && DS.CONFIG.war.landmarkHp) || 5;

      for (let i = 0; i < GLOBAL_LANDMARKS.length; i++) {
        const [id, lon, lat, name] = GLOBAL_LANDMARKS[i];
        if (this.destroyedLandmarkKeys.has(id)) continue;
        if (view3d.nukes && view3d.nukes.isLonLatWasteland(lon, lat)) continue;
        const base = rw.lonLatToWorldXZ(lon, lat, tileSpan);
        const wrapIdx = Math.round((focus.x - base.wx) / worldW);
        const rawWx = base.wx + wrapIdx * worldW;
        const rawWz = base.wz;
        if (Math.hypot(rawWx - focus.x, rawWz - focus.z) > activeDist) continue;
        const key = `lm_${id}_${wrapIdx}`;
        if (this.landmarks.has(key)) continue;

        const pScale = view3d._computePlayerScale ? view3d._computePlayerScale() : 0.1575;
        const sc = Math.max(0.55, Math.min(1.4, pScale * 4.5));
        const clearPos = this._findClearLandmarkPos(rawWx, rawWz, sc, view3d, id);
        if (!clearPos) continue;
        const wx = clearPos.x;
        const wz = clearPos.z;
        const wy = view3d.sampleWorldHeight(wx, wz);
        if (wy === null) continue;
        // Sample 4 footprint corners + center so the landmark NEVER floats on slopes & grass NEVER pokes through!
        const footRad = 4.2 * sc;
        let minY = wy;
        let maxY = wy;
        for (const [ox, oz] of [[-footRad, -footRad], [footRad, -footRad], [-footRad, footRad], [footRad, footRad]]) {
          const hy = view3d.sampleWorldHeight(wx + ox, wz + oz);
          if (hy !== null) {
            if (hy < minY) minY = hy;
            if (hy > maxY) maxY = hy;
          }
        }
        const baseY = maxY + 0.15 * sc;
        const skirtH = Math.max(1.2 * sc, baseY - (minY - 3.2 * sc));
        const mesh = DS.buildLandmarkMesh ? DS.buildLandmarkMesh(global.THREE, id, sc) : new global.THREE.Group();
        const skirtMat = new (global.THREE.MeshStandardMaterial || global.THREE.MeshLambertMaterial)({ color: 0x64748b, roughness: 0.88, metalness: 0.08 });
        const skirt = new global.THREE.Mesh(new global.THREE.BoxGeometry(footRad * 1.8, skirtH, footRad * 1.8), skirtMat);
        skirt.position.y = -skirtH * 0.5;
        mesh.add(skirt);
        mesh.position.set(wx, baseY, wz);
        this.group.add(mesh);
        this.landmarks.set(key, {
          key, id, name, x: wx, y: baseY, z: wz, sc,
          colliderRadius: footRad * 0.88,
          topY: baseY + 22.0 * sc,
          hp: cfgHp, maxHp: cfgHp, mesh, toppling: false,
        });
      }

      for (const [key, lm] of this.landmarks.entries()) {
        const d = Math.hypot(lm.x - focus.x, lm.z - focus.z);
        if (d > pruneDist && !lm.toppling) {
          this.group.remove(lm.mesh);
          this.landmarks.delete(key);
        } else {
          if (!lm.toppling && !this._isClearForLandmark(lm.x, lm.z, lm.sc || 1.0, view3d, lm.id)) {
            const moved = this._findClearLandmarkPos(lm.x, lm.z, lm.sc || 1.0, view3d, lm.id);
            if (moved) {
              const my = view3d.sampleWorldHeight(moved.x, moved.z);
              if (my !== null) {
                lm.x = moved.x; lm.z = moved.z; lm.y = my + 0.15 * (lm.sc || 1.0);
                lm.mesh.position.set(lm.x, lm.y, lm.z);
              }
            }
          }
          lm.mesh.visible = d <= tileSpan * 1.45;
        }
      }
    }
  }

  DS.GLOBAL_LANDMARKS = GLOBAL_LANDMARKS;
  DS.WorldLandmarkManager3D = WorldLandmarkManager3D;
})(window);
