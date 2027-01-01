/**
 * war_zones.js
 * Dynamic Probabilistic Global War Zones for Real World Play Mode:
 * - Multiple simultaneous wars (e.g. USA vs Canada AND India vs Brazil at the same time), 5 real-life min each
 * - Organic irregular war-front polygons (never rigid rectangles!) on minimap, full map & 3D boundary
 * - Intense combat inside war zones: cluster bomb salvos, streaking cruise missiles, rapid tracer fire,
 *   overhead warplanes, dense anti-air flak bursts, fiery shockwaves & burning smoke plumes
 * - Direct hits on Airports, Helipads, or Parking Lots BLOW THEM UP FOREVER (permanent destruction!)
 * - Getting hit by a bomb/missile respawns you randomly near a safe airport outside all war zones
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const PEACE_KEY = "open_world_game_world_peace_v1";
  DS.worldPeace = { isActive() { try { return Boolean(global.localStorage && global.localStorage.getItem(PEACE_KEY) === "1"); } catch (_) { return false; } }, activate(v) { try { if (global.localStorage) global.localStorage.setItem(PEACE_KEY, "1"); } catch (_) {} if (v && v.warZones) { v.warZones.clearAll(); if (v.warZones.onWarAlert) v.warZones.onWarAlert({ type: "end", text: "🕊️ WORLD PEACE ACHIEVED! All wars on Earth have ended forever!" }); } } };

  const WAR_DURATION_MS = 5 * 60 * 1000; // 5 real-life minutes
  const MAX_SIMULTANEOUS_WARS = 3;

  const EXCLUDED_COUNTRIES = new Set([
    "Europe", "South America", "Africa", "Central America", "Antarctica",
  ]);

  class WarZoneManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      this.enabled = false;
      this.wars = [];
      this._nextWarId = 1;
      this._time = 0;
      this._checkTimer = 18.0;
      this._remoteStrikeTimer = 14.0;
      this._bombTimer = 0.8;
      this._missileTimer = 1.2;
      this._laserTimer = 2.4;
      this._mortarTimer = 1.1;
      this._tracerTimer = 0.30;
      this._flakTimer = 0.6;
      this._jetTimer = 2.5;
      this._hitCooldown = 0;

      // Active 3D war entities
      this.bombs = [];
      this.missiles = [];
      this.lasers = [];
      this.mortars = [];
      this.tracers = [];
      this.warplanes = [];
      this.explosions = [];

      // Callbacks wired by app_map_ui.js
      this.onWarAlert = null;
      this.onZoneStatus = null;
      this.onPlayerHit = null;
      this._lastZoneKey = "";

      // Shared lightweight geometries for high-intensity 60 FPS chaos
      this._bombGeo = new THREE.ConeGeometry(0.32, 1.35, 7);
      this._bombGeo.rotateX(Math.PI);
      this._missileGeo = new THREE.CylinderGeometry(0.16, 0.22, 2.2, 6);
      this._missileGeo.rotateX(Math.PI / 2);
      this._tracerGeo = new THREE.BoxGeometry(0.10, 0.10, 2.6);
      this._ringGeo = new THREE.RingGeometry(1.8, 2.5, 22);
      this._ringGeo.rotateX(-Math.PI / 2);
      this._sphereGeo = new THREE.SphereGeometry(1.0, 9, 7);
      this._shockGeo = new THREE.RingGeometry(0.85, 1.25, 22);
      this._shockGeo.rotateX(-Math.PI / 2);
      this._chunkGeo = new THREE.BoxGeometry(1.0, 0.6, 1.0);
      this._laserGeo = new THREE.CylinderGeometry(0.55, 0.85, 140, 10, 1, true);
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      this.group.visible = this.enabled;
      if (!this.enabled) this.clearVisuals();
    }

    clearVisuals() {
      for (const b of this.bombs) { this.group.remove(b.mesh); if (b.ring) this.group.remove(b.ring); }
      this.bombs = [];
      for (const m of this.missiles) { this.group.remove(m.mesh); if (m.ring) this.group.remove(m.ring); }
      this.missiles = [];
      for (const l of this.lasers) { this.group.remove(l.beam); if (l.ring) this.group.remove(l.ring); }
      this.lasers = [];
      for (const a of this.mortars) { this.group.remove(a.mesh); if (a.ring) this.group.remove(a.ring); }
      this.mortars = [];
      for (const t of this.tracers) this.group.remove(t.mesh);
      this.tracers = [];
      for (const j of this.warplanes) this.group.remove(j.mesh);
      this.warplanes = [];
      for (const ex of this.explosions) this.group.remove(ex.mesh);
      this.explosions = [];
    }

    clearAll() {
      this.clearVisuals();
      this.wars = [];
      this._lastZoneKey = "";
      if (this.onZoneStatus) this.onZoneStatus(null);
    }

    isCountryNuked(box) {
      return DS.isCountryNuked ? DS.isCountryNuked(box) : false;
    }

    _getEligibleCountries() {
      const boxes = DS.COUNTRY_BOXES || [];
      const inWarNames = new Set();
      for (const w of this.wars) { inWarNames.add(w.a); inWarNames.add(w.b); }
      const list = [];
      for (let i = 0; i < boxes.length; i++) {
        if (EXCLUDED_COUNTRIES.has(boxes[i][0]) || inWarNames.has(boxes[i][0])) continue;
        if (this.isCountryNuked(boxes[i])) continue;
        list.push(boxes[i]);
      }
      return list;
    }

    _createWarRecord(boxA, boxB, nowMs) {
      const id = this._nextWarId++;
      const built = DS.buildExactCountryWarOverlay(boxA, boxB);
      return {
        id,
        a: boxA[0],
        b: boxB[0],
        boxA,
        boxB,
        overlayCanvas: built.overlayCanvas,
        centerA: built.centerA,
        centerB: built.centerB,
        startMs: nowMs,
        endMs: nowMs + WAR_DURATION_MS,
      };
    }

    hasFullWorldWar() {
      return this.wars.some((w) => w.isFullWorldWar);
    }

    _tryStartRandomWar(nowMs) {
      if (this.hasFullWorldWar() || this.wars.length >= MAX_SIMULTANEOUS_WARS) return null;
      const eligible = this._getEligibleCountries();
      if (eligible.length < 2) return null;
      const idxA = Math.floor(Math.random() * eligible.length);
      const boxA = eligible.splice(idxA, 1)[0];
      const boxB = eligible[Math.floor(Math.random() * eligible.length)];
      const war = this._createWarRecord(boxA, boxB, nowMs);
      this.wars.push(war);
      if (this.onWarAlert) {
        this.onWarAlert({
          type: "start",
          text: `⚠️ WAR ALERT: ${war.a} vs. ${war.b} have gone to war! Avoid red war zones (5:00)`,
        });
      }
      return war;
    }

    findCountryBoxAtLonLat(lon, lat) {
      const boxes = DS.COUNTRY_BOXES || [];
      for (let i = 0; i < boxes.length; i++) {
        const [name, lon0, lon1, lat0, lat1] = boxes[i];
        if (EXCLUDED_COUNTRIES.has(name)) continue;
        if (lon >= lon0 && lon <= lon1 && lat >= lat0 && lat <= lat1) return boxes[i];
      }
      return null;
    }

    forceStartWar(boxA, boxB) {
      if (this.hasFullWorldWar()) return null;
      if (!boxA || !boxB || boxA[0] === boxB[0]) return null;
      if (this.isCountryNuked(boxA) || this.isCountryNuked(boxB)) return null;
      const war = this._createWarRecord(boxA, boxB, Date.now());
      this.wars.push(war);
      if (this.onWarAlert) {
        this.onWarAlert({
          type: "start",
          text: `⚠️ WAR ALERT: ${war.a} vs. ${war.b} have gone to war! Avoid red war zones (5:00)`,
        });
      }
      return war;
    }

    forceFullWorldWar() {
      if (this.hasFullWorldWar()) return null;
      const nowMs = Date.now();
      // End all active 2-country wars instantly when Full World War begins!
      this.wars.length = 0;
      const wwDurMs = ((DS.CONFIG && DS.CONFIG.war && DS.CONFIG.war.fullWorldWarDurationSec) || 600) * 1000;
      const war = {
        id: this._nextWarId++,
        isFullWorldWar: true,
        a: "ALL NATIONS",
        b: "EVERY COUNTRY FOR THEMSELVES",
        overlayCanvas: DS.buildFullWorldWarOverlay(),
        centerA: { lon: 15, lat: 24 },
        centerB: { lon: -95, lat: 38 },
        startMs: nowMs,
        endMs: nowMs + wwDurMs,
      };
      this.wars.push(war);
      if (this.onWarAlert) {
        this.onWarAlert({
          type: "start",
          text: "☢️ FULL WORLD WAR: Every country is at war with every other country! (10:00)",
        });
      }
      return war;
    }

    getWarAtLonLat(lon, lat) {
      if (this.wars.length === 0) return null;
      if (DS.isLonLatInNukedZone && DS.isLonLatInNukedZone(lon, lat)) return null;
      const rw = DS.REAL_WORLD_BIOME;
      if (rw && rw.earthHeight) {
        const uN = (((lon + 180) / 360) % 1 + 1) % 1;
        const vN = Math.max(0.001, Math.min(0.999, (90 - lat) / 180));
        if (rw._sampleGrid(rw.earthHeight, uN, vN) < 0.30) return null; // Ocean is safe neutral water!
      }
      for (let i = 0; i < this.wars.length; i++) {
        if (this.wars[i].isFullWorldWar && lat >= -62) return this.wars[i];
      }
      const country = DS.getCountryAtLonLat ? DS.getCountryAtLonLat(lon, lat) : null;
      if (!country) return null;
      for (let i = 0; i < this.wars.length; i++) {
        const w = this.wars[i];
        if (w.a === country || w.b === country) return w;
      }
      return null;
    }

    getWarAtWorldXZ(wx, wz, tileSpan) {
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw || this.wars.length === 0) return null;
      const span = tileSpan || 64;
      rw._uvToEarthInPlace(wx / span + 0.5, wz / span + 0.5);
      return this.getWarAtLonLat(rw._tmpU * 360 - 180, rw._tmpLat);
    }

    findSafeAirportOutsideWars(view3d) {
      const list = DS.GLOBAL_INTL_AIRPORTS || [];
      const destroyed = view3d && view3d.airports ? view3d.airports.destroyedHubKeys : null;
      const safe = [];
      const intact = [];
      for (let i = 0; i < list.length; i++) {
        const [lon, lat, name] = list[i];
        if (destroyed && destroyed.has(`rw_ap_${lon}_${lat}_0`)) continue;
        intact.push({ lon, lat, name });
        if (!this.getWarAtLonLat(lon, lat)) {
          safe.push({ lon, lat, name, snapToPad: true });
        }
      }
      if (safe.length > 0) return safe[Math.floor(Math.random() * safe.length)];

      // Full World War fallback: every country is at war -> find the closest safe neutral ocean edge
      // right next to an intact coastal International Airport!
      const rw = DS.REAL_WORLD_BIOME;
      if (rw && rw.earthHeight && intact.length > 0) {
        const pick = intact[Math.floor(Math.random() * intact.length)];
        for (let r = 0.6; r <= 6.0; r += 0.6) {
          for (let a = 0; a < 12; a++) {
            const ang = (a / 12) * Math.PI * 2;
            const tLon = pick.lon + Math.cos(ang) * r;
            const tLat = Math.max(-80, Math.min(80, pick.lat + Math.sin(ang) * r));
            if (!this.getWarAtLonLat(tLon, tLat)) {
              return { lon: tLon, lat: tLat, name: `Safe Zone near ${pick.name}`, snapToPad: false };
            }
          }
        }
      }
      return { lon: -73.78, lat: 40.64, name: "JFK — New York International", snapToPad: true };
    }

    _pickTargetNearFocus(focus, view3d, padBias = 0.06) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 5.0 + Math.random() * 34.0;
      let tx = focus.x + Math.cos(ang) * dist;
      let tz = focus.z + Math.sin(ang) * dist;
      if (Math.random() < padBias && view3d.airports) {
        const targets = [];
        for (const ap of view3d.airports.airports.values()) if (Math.hypot(ap.x - focus.x, ap.z - focus.z) < 52) targets.push(ap);
        for (const hp of view3d.airports.helipads.values()) if (Math.hypot(hp.x - focus.x, hp.z - focus.z) < 52) targets.push(hp);
        if (view3d.airports.parkingLots) {
          for (const lot of view3d.airports.parkingLots.values()) if (Math.hypot(lot.x - focus.x, lot.z - focus.z) < 52) targets.push(lot);
        }
        if (targets.length > 0) {
          const pad = targets[Math.floor(Math.random() * targets.length)];
          tx = pad.x + (Math.random() - 0.5) * pad.radius * 0.85;
          tz = pad.z + (Math.random() - 0.5) * pad.radius * 0.85;
        }
      }
      const surfY = view3d.sampleRenderedSurfaceY(tx, tz);
      return { tx, ty: surfY !== null ? surfY : focus.y, tz };
    }

    _spawnClusterBombSalvo(focus, view3d) {
      if (view3d && view3d.nukes && view3d.nukes._inRadiation) return;
      const THREE = global.THREE;
      const count = Math.random() < 0.45 ? 3 : 2; // Crazy multi-bomb cluster drops!
      const base = this._pickTargetNearFocus(focus, view3d, 0.06);

      for (let ci = 0; ci < count; ci++) {
        if (this.bombs.length >= 16) break;
        const tx = base.tx + (ci === 0 ? 0 : (Math.random() - 0.5) * 9.0);
        const tz = base.tz + (ci === 0 ? 0 : (Math.random() - 0.5) * 9.0);
        const surfY = view3d.sampleRenderedSurfaceY(tx, tz);
        const ty = surfY !== null ? surfY : base.ty;
        const startY = ty + 36.0 + Math.random() * 18.0;

        const g = new THREE.Group();
        g.add(new THREE.Mesh(this._bombGeo, new THREE.MeshLambertMaterial({ color: 0x1e293b })));
        const glow = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xff5500 }));
        glow.scale.setScalar(0.38);
        glow.position.y = 0.72;
        g.add(glow);
        g.position.set(tx, startY, tz);
        this.group.add(g);

        const ring = new THREE.Mesh(
          this._ringGeo,
          new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false })
        );
        ring.position.set(tx, ty + 0.30, tz);
        this.group.add(ring);

        this.bombs.push({ mesh: g, ring, tx, ty, tz, vy: -(28.0 + Math.random() * 12.0) });
      }
    }

    _spawnCruiseMissile(focus, view3d) {
      if (view3d && view3d.nukes && view3d.nukes._inRadiation) return;
      const THREE = global.THREE;
      if (this.missiles.length >= 5) return;
      const { tx, ty, tz } = this._pickTargetNearFocus(focus, view3d, 0.08);
      const fromAng = Math.random() * Math.PI * 2;
      const dist = 55.0 + Math.random() * 25.0;
      const sx = tx + Math.cos(fromAng) * dist;
      const sz = tz + Math.sin(fromAng) * dist;
      const sy = ty + 24.0 + Math.random() * 14.0;

      const g = new THREE.Group();
      g.add(new THREE.Mesh(this._missileGeo, new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })));
      const tip = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
      tip.scale.setScalar(0.24);
      tip.position.z = 1.1;
      g.add(tip);
      const exhaust = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xff8800 }));
      exhaust.scale.setScalar(0.45);
      exhaust.position.z = -1.25;
      g.add(exhaust);
      g.position.set(sx, sy, sz);
      g.lookAt(tx, ty, tz);
      this.group.add(g);

      const ring = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.position.set(tx, ty + 0.34, tz);
      ring.scale.setScalar(1.35);
      this.group.add(ring);

      const ddx = tx - sx, ddy = ty - sy, ddz = tz - sz;
      const len = Math.hypot(ddx, ddy, ddz) || 1;
      const speed = 44.0 + Math.random() * 14.0;
      this.missiles.push({
        mesh: g, ring, tx, ty, tz,
        vx: (ddx / len) * speed, vy: (ddy / len) * speed, vz: (ddz / len) * speed,
        life: 3.5,
      });
    }

    // _spawnLaserStrike, _spawnArtilleryMortar, _spawnTracerBurst, firePlayerWeapon, deployPlayerFlares
    // are attached in js/war_weapons.js to keep every file <= 1,000 lines!

    _spawnOverheadWarplane(focus) {
      const THREE = global.THREE;
      if (this.warplanes.length >= 5) return;
      const ang = Math.random() * Math.PI * 2;
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const stripeMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 5.2), bodyMat));
      const wing = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 1.9), bodyMat);
      wing.position.z = -0.3;
      g.add(wing);
      const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.16, 0.35), stripeMat);
      wingStripe.position.z = 0.25;
      g.add(wingStripe);
      const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 1.2), stripeMat);
      tailFin.position.set(0, 0.65, -2.1);
      g.add(tailFin);
      for (const sx of [-0.32, 0.32]) {
        const glow = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xff6600 }));
        glow.scale.setScalar(0.38);
        glow.position.set(sx, 0, -2.75);
        g.add(glow);
      }

      const dist = 78.0;
      const sx = focus.x + Math.cos(ang) * dist;
      const sz = focus.z + Math.sin(ang) * dist;
      const sy = focus.y + 18.0 + Math.random() * 14.0;
      const tx = focus.x - Math.cos(ang) * dist + (Math.random() - 0.5) * 26;
      const tz = focus.z - Math.sin(ang) * dist + (Math.random() - 0.5) * 26;
      g.position.set(sx, sy, sz);
      g.lookAt(tx, sy, tz);
      this.group.add(g);

      const ddx = tx - sx, ddz = tz - sz;
      const len = Math.hypot(ddx, ddz) || 1;
      const spd = 44.0;
      this.warplanes.push({
        mesh: g,
        vx: (ddx / len) * spd,
        vy: 0,
        vz: (ddz / len) * spd,
        speed: spd,
        dropTimer: 0.45,
        fireTimer: 1.0,
        life: 6.0,
      });
    }

    _fireAirToAirRocket(plane, targetPos) {
      const THREE = global.THREE;
      if (this.missiles.length >= 8) return;
      const p = plane.mesh.position;
      const g = new THREE.Group();
      g.add(new THREE.Mesh(this._missileGeo, new THREE.MeshBasicMaterial({ color: 0xff2222 })));
      const glow = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      glow.scale.setScalar(0.45);
      glow.position.z = -1.2;
      g.add(glow);
      g.position.copy(p);
      g.lookAt(targetPos.x, targetPos.y, targetPos.z);
      this.group.add(g);

      const ddx = targetPos.x - p.x;
      const ddy = targetPos.y - p.y;
      const ddz = targetPos.z - p.z;
      const len = Math.hypot(ddx, ddy, ddz) || 1;
      const rSpd = 64.0;
      this.missiles.push({
        mesh: g,
        ring: null,
        tx: targetPos.x,
        ty: targetPos.y - 40,
        tz: targetPos.z,
        vx: (ddx / len) * rSpd,
        vy: (ddy / len) * rSpd,
        vz: (ddz / len) * rSpd,
        homing: true,
        life: 2.8,
      });
    }

    _dropBombFromWarplane(plane, view3d) {
      if (view3d && view3d.nukes && view3d.nukes._inRadiation) return;
      const THREE = global.THREE;
      if (this.bombs.length >= 18) return;
      const px = plane.mesh.position.x;
      const py = plane.mesh.position.y - 0.6;
      const pz = plane.mesh.position.z;
      const surfY = view3d.sampleRenderedSurfaceY(px, pz);
      const ty = surfY !== null ? surfY : py - 20.0;

      const g = new THREE.Group();
      g.add(new THREE.Mesh(this._bombGeo, new THREE.MeshLambertMaterial({ color: 0x0f172a })));
      const glow = new THREE.Mesh(this._sphereGeo, new THREE.MeshBasicMaterial({ color: 0xff2200 }));
      glow.scale.setScalar(0.40);
      glow.position.y = 0.72;
      g.add(glow);
      g.position.set(px, py, pz);
      this.group.add(g);

      const ring = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.position.set(px, ty + 0.30, pz);
      this.group.add(ring);

      this.bombs.push({ mesh: g, ring, tx: px, ty, tz: pz, vy: -30.0 });
    }

    /**
     * Damages an Airport (4 direct hits to destroy), Helipad or Parking Lot (2 hits),
     * blowing it up FOREVER once its structural integrity hits 0!
     */
    _blowUpHubForever(type, pad, view3d) {
      const THREE = global.THREE;
      if (!view3d || !view3d.airports) return;
      if (pad._warHp === undefined) {
        pad._warHp = type === "airport" ? 4 : 2;
      }
      pad._warHp -= 1;
      if (pad._warHp > 0) return; // Survived hit — gives you time to escape or take off!
      const removed = view3d.airports.destroyHubPermanently(type, pad.key);
      if (!removed) return;

      const label = type === "airport" ? "International Airport" : type === "helipad" ? "Helipad" : "Parking Lot";
      if (this.onWarAlert) {
        this.onWarAlert({
          type: "hit",
          text: `💥 ${label.toUpperCase()} DESTROYED FOREVER by war bombing!`,
        });
      }

      // Massive chain-reaction fireballs & flying concrete/steel chunks!
      for (let i = 0; i < 6; i++) {
        const fx = pad.x + (Math.random() - 0.5) * pad.radius * 0.9;
        const fz = pad.z + (Math.random() - 0.5) * pad.radius * 0.9;
        const fire = new THREE.Mesh(
          this._sphereGeo,
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff3b00 : 0xfacc15, transparent: true, opacity: 0.95 })
        );
        fire.position.set(fx, pad.y + 1.2 + Math.random() * 2.0, fz);
        this.group.add(fire);
        this.explosions.push({ mesh: fire, kind: "fire", life: 1.8 + Math.random() * 0.8, maxLife: 2.6, maxScale: 6.5 + Math.random() * 4.0 });
      }
      for (let i = 0; i < 18; i++) {
        const chunk = new THREE.Mesh(
          this._chunkGeo,
          new THREE.MeshLambertMaterial({ color: i % 3 === 0 ? 0x475569 : i % 3 === 1 ? 0x1e293b : 0x94a3b8 })
        );
        chunk.position.set(pad.x + (Math.random() - 0.5) * pad.radius * 0.8, pad.y + 1.0, pad.z + (Math.random() - 0.5) * pad.radius * 0.8);
        chunk.scale.set(0.7 + Math.random() * 1.4, 0.4 + Math.random() * 0.9, 0.7 + Math.random() * 1.4);
        this.group.add(chunk);
        const a = Math.random() * Math.PI * 2;
        const hSpd = 6.0 + Math.random() * 14.0;
        this.explosions.push({
          mesh: chunk, kind: "debris",
          vx: Math.cos(a) * hSpd, vy: 10.0 + Math.random() * 14.0, vz: Math.sin(a) * hSpd,
          life: 3.5 + Math.random() * 1.5, maxLife: 5.0,
        });
      }
    }

    _nearestCountryLabel(wx, wz, view3d) {
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw || !rw.worldXZToLonLat) return "the ocean";
      const { lon, lat } = rw.worldXZToLonLat(wx, wz, (view3d && view3d._tileSpan) || 64);
      const exact = this.findCountryBoxAtLonLat(lon, lat);
      if (exact) return exact.name;
      let bestName = "the ocean";
      let bestDist = Infinity;
      for (const c of COUNTRY_BOXES) {
        const cx = (c.minLon + c.maxLon) * 0.5;
        const cy = (c.minLat + c.maxLat) * 0.5;
        const d = Math.hypot(lon - cx, lat - cy);
        if (d < bestDist) { bestDist = d; bestName = c.name; }
      }
      return bestName;
    }

    _triggerPlayerHit(view3d, activeWar) {
      if (this._hitCooldown > 0 || !view3d) return;
      // Military vehicles absorb multiple hits with their Armor HP!
      const ac = view3d._activeAircraft;
      if (ac && ac.armorHp > 1) {
        ac.armorHp -= 1;
        this._hitCooldown = 1.6;
        if (this.onWarAlert) {
          this.onWarAlert({
            type: "start",
            text: `🛡️ ARMOR HIT! ${ac.label} (${ac.armorHp}/${ac.maxArmorHp} HP left)`,
          });
        }
        return;
      }
      if (!ac && DS.getPlayerMaxArmorHp) {
        const maxA = DS.getPlayerMaxArmorHp();
        if (maxA > 0) {
          if (view3d._playerArmorHp === undefined) view3d._playerArmorHp = maxA;
          if (view3d._playerArmorHp > 0) {
            view3d._playerArmorHp -= 1;
            this._hitCooldown = 1.6;
            if (this.onWarAlert) {
              this.onWarAlert({
                type: "start",
                text: `🛡️ ON-FOOT ARMOR HIT! (${view3d._playerArmorHp}/${maxA} HP left)`,
              });
            }
            return;
          }
          view3d._playerArmorHp = maxA;
        }
      }
      this._hitCooldown = 5.0;
      if (ac) {
        const isWarship = ac.type === "carrier_player" || ac.type === "destroyer_player";
        const nearPlace = isWarship ? this._nearestCountryLabel(ac.root.position.x, ac.root.position.z, view3d) : null;
        if (ac.setFirstPersonView) ac.setFirstPersonView(false);
        if (view3d.airports) view3d.airports.spawnCrashDebris(ac, true);
        view3d._activeAircraft = null;
        if (view3d.onFlightSpeedUpdate) view3d.onFlightSpeedUpdate(null);
        if (isWarship && this.onWarAlert) {
          this.onWarAlert({
            type: "hit",
            text: `⚓ Your ${ac.label} near ${nearPlace} was destroyed! You may call it again from Inventory.`,
          });
          if (this.onPlayerHit) this.onPlayerHit(activeWar);
          return;
        }
      }
      if (this.onWarAlert) {
        this.onWarAlert({
          type: "hit",
          text: `💥 HIT IN WAR ZONE (${activeWar ? `${activeWar.a} vs. ${activeWar.b}` : "Combat"})! Evacuating to safe airport...`,
        });
      }
      if (this.onPlayerHit) this.onPlayerHit(activeWar);
    }

    _spawnExplosion(x, y, z, radius, isFlak, view3d, activeWar) {
      const THREE = global.THREE;
      const fireMesh = new THREE.Mesh(
        this._sphereGeo,
        new THREE.MeshBasicMaterial({ color: isFlak ? 0xf97316 : 0xff3b00, transparent: true, opacity: 0.95 })
      );
      fireMesh.position.set(x, y + (isFlak ? 0 : 0.7), z);
      this.group.add(fireMesh);
      this.explosions.push({
        mesh: fireMesh, kind: "fire",
        life: isFlak ? 0.55 : 1.35, maxLife: isFlak ? 0.55 : 1.35,
        maxScale: isFlak ? 3.2 : radius * 1.1,
      });

      if (!isFlak) {
        const shock = new THREE.Mesh(
          this._shockGeo,
          new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
        );
        shock.position.set(x, y + 0.35, z);
        this.group.add(shock);
        this.explosions.push({ mesh: shock, kind: "shock", life: 0.85, maxLife: 0.85, maxScale: radius * 1.65 });

        for (let si = 0; si < 4; si++) {
          const smoke = new THREE.Mesh(
            this._sphereGeo,
            new THREE.MeshLambertMaterial({ color: 0x111827, transparent: true, opacity: 0.72 })
          );
          smoke.position.set(x + (Math.random() - 0.5) * 1.8, y + 0.8 + si * 0.8, z + (Math.random() - 0.5) * 1.8);
          this.group.add(smoke);
          this.explosions.push({
            mesh: smoke, kind: "smoke", vy: 2.5 + Math.random() * 1.8,
            life: 5.5 + Math.random() * 2.5, maxLife: 8.0, maxScale: 3.4 + si * 0.9,
          });
        }

        // Direct hit on an Airport, Helipad, or Parking Lot -> BLOW IT UP FOREVER!
        if (view3d && view3d.airports) {
          const hitAp = view3d.airports.findAirportAt(x, z);
          if (hitAp) this._blowUpHubForever("airport", hitAp, view3d);
          const hitHp = view3d.airports.findHelipadAt(x, z);
          if (hitHp) this._blowUpHubForever("helipad", hitHp, view3d);
          const hitLot = view3d.airports.findParkingLotAt ? view3d.airports.findParkingLotAt(x, z) : null;
          if (hitLot) this._blowUpHubForever("parking", hitLot, view3d);
          if (view3d.seaports) {
            const hitPort = view3d.seaports.findSeaportAt(x, z);
            if (hitPort) {
              if (hitPort._warHp === undefined) hitPort._warHp = 3;
              hitPort._warHp -= 1;
              if (hitPort._warHp <= 0) view3d.seaports.destroySeaportPermanently(hitPort.key, view3d);
            }
          }
          // Also damage/destroy loose parked vehicles caught in the blast (respecting Warship 8 HP armor!)
          const hitList = [];
          for (const ac of view3d.airports.aircraft) {
            if (ac === view3d._activeAircraft || ac.onWarshipDeck || (ac._isVehicleDrop && !ac.movedByPlayer)) continue;
            const isWarship = ac.type === "carrier_player" || ac.type === "destroyer_player";
            const hitR = isWarship ? Math.max(radius * 1.45, 7.5 * (ac.scale || 1)) : radius * 1.45;
            if (Math.hypot(ac.root.position.x - x, ac.root.position.z - z) < hitR) {
              if (isWarship && ac.armorHp > 1) {
                ac.armorHp -= 1;
              } else {
                hitList.push(ac);
              }
            }
          }
          for (const ac of hitList) {
            const isWarship = ac.type === "carrier_player" || ac.type === "destroyer_player";
            const nearPlace = isWarship ? this._nearestCountryLabel(ac.root.position.x, ac.root.position.z, view3d) : null;
            view3d.airports.spawnCrashDebris(ac, false);
            if (isWarship && this.onWarAlert) {
              this.onWarAlert({
                type: "hit",
                text: `⚓ Your ${ac.label} near ${nearPlace} was destroyed! You may call it again from Inventory.`,
              });
            }
          }
        }
        if (view3d && view3d.cities) view3d.cities.damageBuildingsInBlast(x, z, radius, view3d);
        if (view3d && view3d.landmarks) view3d.landmarks.damageLandmarksInBlast(x, z, radius, view3d);
      }

      // Check player hit (on foot, in car, or flying airplane/helicopter) — NEVER hurt the player with their own Q shots!
      if (activeWar !== "player_shot" && this._hitCooldown <= 0 && view3d) {
        const pPos = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;
        const lethalR = isFlak ? 5.8 : view3d._activeAircraft ? radius * 1.35 : radius * 0.95;
        if (pPos && Math.hypot(pPos.x - x, pPos.y - y, pPos.z - z) < lethalR) {
          this._triggerPlayerHit(view3d, activeWar);
        }
      }
    }

    update(dt, focus, view3d) {
      if (!this.enabled || !focus || !view3d) return;
      const warPaused = Boolean((DS.worldPeace && DS.worldPeace.isActive()) || (DS.bossManager && DS.bossManager.alien && DS.bossManager.alien.isWarPaused()));
      this._time += dt;
      if (this._hitCooldown > 0) this._hitCooldown -= dt;
      const nowMs = Date.now();

      if (!warPaused) {
        for (let i = this.wars.length - 1; i >= 0; i--) {
          if (nowMs >= this.wars[i].endMs) {
            const ended = this.wars.splice(i, 1)[0];
            if (this.onWarAlert) this.onWarAlert({ type: "end", text: `🕊️ CEASEFIRE: ${ended.a} and ${ended.b} ended their war.` });
          }
        }

        this._checkTimer -= dt;
        if (this._checkTimer <= 0) {
          this._checkTimer = 24.0 + Math.random() * 18.0;
          const prob = this.wars.length === 0 ? 0.55 : this.wars.length === 1 ? 0.30 : 0.14;
          if (Math.random() < prob) this._tryStartRandomWar(nowMs);
        }

        // Background global war strikes: ANY airport, helipad, or parking lot inside ANY active war zone
        // anywhere on Earth can be bombed & permanently destroyed, not just the one near you!
        if (this.wars.length > 0 && view3d.airports) {
          this._remoteStrikeTimer -= dt;
          if (this._remoteStrikeTimer <= 0) {
            const isWW = this.wars.some((w) => w.isFullWorldWar);
            this._remoteStrikeTimer = isWW ? 7.0 + Math.random() * 6.0 : 14.0 + Math.random() * 12.0;
            this._simulateRemoteWarStrike(view3d);
          }
        }
      }

      const activeWar = warPaused ? null : this.getWarAtWorldXZ(focus.x, focus.z, view3d._tileSpan || 64);

      if (activeWar) {
        const remMs = activeWar.endMs - nowMs;
        const zoneKey = `${activeWar.id}_${Math.ceil(remMs / 1000)}`;
        if (zoneKey !== this._lastZoneKey) {
          this._lastZoneKey = zoneKey;
          if (this.onZoneStatus) {
            this.onZoneStatus({
              inWar: true,
              text: `⚔️ WAR ZONE: ${activeWar.a} vs. ${activeWar.b} · ${DS.formatWarTime(remMs)} left — HEAVY BOMBARDMENT!`,
              remainingMs: remMs,
            });
          }
        }

        // 2-country wars have 5x fewer attacks so collecting vehicles & raiding bases is fair & fun;
        // Full World War keeps full crazy intensity!
        const calmMult = activeWar.isFullWorldWar ? 1.0 : activeWar.isPlayerCountryWar ? 10.0 : 5.0;

        this._bombTimer -= dt;
        if (this._bombTimer <= 0) { this._bombTimer = (0.50 + Math.random() * 0.55) * calmMult; this._spawnClusterBombSalvo(focus, view3d); }

        this._missileTimer -= dt;
        if (this._missileTimer <= 0) { this._missileTimer = (1.15 + Math.random() * 1.1) * calmMult; this._spawnCruiseMissile(focus, view3d); }

        this._laserTimer -= dt;
        if (this._laserTimer <= 0) { this._laserTimer = (2.4 + Math.random() * 2.2) * calmMult; this._spawnLaserStrike(focus, view3d); }

        this._mortarTimer -= dt;
        if (this._mortarTimer <= 0) { this._mortarTimer = (0.85 + Math.random() * 0.85) * calmMult; this._spawnArtilleryMortar(focus, view3d); }

        this._tracerTimer -= dt;
        if (this._tracerTimer <= 0) { this._tracerTimer = (0.14 + Math.random() * 0.18) * calmMult; this._spawnTracerBurst(focus); }

        this._jetTimer -= dt;
        if (this._jetTimer <= 0) { this._jetTimer = (1.4 + Math.random() * 1.4) * calmMult; this._spawnOverheadWarplane(focus); }

        const flying = Boolean(view3d._activeAircraft && view3d._activeAircraft.type !== "car" && view3d._activeAircraft.type !== "tank" && !view3d._activeAircraft.onGround);
        this._flakTimer -= dt;
        if (this._flakTimer <= 0) {
          this._flakTimer = (flying ? 0.28 + Math.random() * 0.35 : 0.85 + Math.random() * 0.85) * calmMult;
          const fa = Math.random() * Math.PI * 2;
          const fd = flying ? (Math.random() < 0.30 ? 3.5 + Math.random() * 8.5 : 9.0 + Math.random() * 20.0) : 14.0 + Math.random() * 32.0;
          this._spawnExplosion(focus.x + Math.cos(fa) * fd, flying ? focus.y + (Math.random() - 0.5) * 7 : focus.y + 10 + Math.random() * 14, focus.z + Math.sin(fa) * fd, 3.8, true, view3d, activeWar);
        }
      } else if (this._lastZoneKey !== "") {
        this._lastZoneKey = "";
        if (this.onZoneStatus) this.onZoneStatus(null);
      }

      // Update falling cluster bombs (including mid-air collisions with flying airplanes/helicopters!)
      const pPosLive = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;
      for (let i = this.bombs.length - 1; i >= 0; i--) {
        const b = this.bombs[i];
        b.mesh.position.y += b.vy * dt;
        if (b.ring) b.ring.scale.setScalar(0.82 + 0.32 * Math.sin(this._time * 18.0));
        const hitAir = pPosLive && Math.hypot(b.mesh.position.x - pPosLive.x, b.mesh.position.y - pPosLive.y, b.mesh.position.z - pPosLive.z) < 4.2;
        if (hitAir || b.mesh.position.y <= b.ty) {
          const exY = hitAir ? b.mesh.position.y : b.ty;
          this.group.remove(b.mesh); if (b.ring) this.group.remove(b.ring);
          this.bombs.splice(i, 1);
          this._spawnExplosion(b.tx, exY, b.tz, 5.4, false, view3d, activeWar);
        }
      }

      // Update streaking cruise missiles & enemy air-to-air homing rockets!
      for (let i = this.missiles.length - 1; i >= 0; i--) {
        const m = this.missiles[i];
        m.life -= dt;
        if (m.homing && pPosLive && activeWar && view3d._activeAircraft) {
          const hdx = pPosLive.x - m.mesh.position.x;
          const hdy = pPosLive.y - m.mesh.position.y;
          const hdz = pPosLive.z - m.mesh.position.z;
          const hLen = Math.hypot(hdx, hdy, hdz) || 1;
          const rSpd = 64.0;
          const steer = Math.min(1, dt * 3.8);
          m.vx += ((hdx / hLen) * rSpd - m.vx) * steer;
          m.vy += ((hdy / hLen) * rSpd - m.vy) * steer;
          m.vz += ((hdz / hLen) * rSpd - m.vz) * steer;
          m.mesh.lookAt(m.mesh.position.x + m.vx, m.mesh.position.y + m.vy, m.mesh.position.z + m.vz);
        }
        m.mesh.position.x += m.vx * dt;
        m.mesh.position.y += m.vy * dt;
        m.mesh.position.z += m.vz * dt;
        if (m.ring) m.ring.scale.setScalar(1.1 + 0.35 * Math.sin(this._time * 22.0));
        const hitAir = pPosLive && Math.hypot(m.mesh.position.x - pPosLive.x, m.mesh.position.y - pPosLive.y, m.mesh.position.z - pPosLive.z) < 4.8;
        if (hitAir || m.life <= 0 || (!m.homing && (m.mesh.position.y <= m.ty || Math.hypot(m.mesh.position.x - m.tx, m.mesh.position.z - m.tz) < 2.2))) {
          const exX = hitAir || m.homing ? m.mesh.position.x : m.tx;
          const exY = hitAir || m.homing ? m.mesh.position.y : m.ty;
          const exZ = hitAir || m.homing ? m.mesh.position.z : m.tz;
          this.group.remove(m.mesh); if (m.ring) this.group.remove(m.ring);
          this.missiles.splice(i, 1);
          this._spawnExplosion(exX, exY, exZ, 7.2, false, view3d, activeWar);
        }
      }

      // Update tactical sky laser strikes (vertical beam hits airplanes at ANY altitude!)
      for (let i = this.lasers.length - 1; i >= 0; i--) {
        const l = this.lasers[i];
        l.phase += dt;
        if (!l.fired && l.phase >= l.chargeTime) {
          l.fired = true;
          l.beam.scale.set(2.4, 1, 2.4);
          l.beam.material.opacity = 0.95;
          l.beam.material.color.setHex(0xff55aa);
          this._spawnExplosion(l.tx, l.ty, l.tz, 6.8, false, view3d, activeWar);
        } else if (l.fired) {
          const fade = Math.max(0, 1 - (l.phase - l.chargeTime) / (l.totalTime - l.chargeTime));
          l.beam.scale.set(2.4 * fade + 0.2, 1, 2.4 * fade + 0.2);
          l.beam.material.opacity = fade * 0.95;
          if (pPosLive && Math.hypot(pPosLive.x - l.tx, pPosLive.z - l.tz) < 5.5) {
            this._triggerPlayerHit(view3d, activeWar);
          }
        } else if (l.ring) {
          l.ring.scale.setScalar(0.6 + 0.6 * Math.sin(this._time * 24));
        }
        if (l.phase >= l.totalTime) {
          this.group.remove(l.beam); if (l.ring) this.group.remove(l.ring);
          this.lasers.splice(i, 1);
        }
      }

      // Update high-arcing artillery mortar shells
      for (let i = this.mortars.length - 1; i >= 0; i--) {
        const a = this.mortars[i];
        a.life -= dt;
        a.vy -= a.gAcc * dt;
        a.mesh.position.x += a.vx * dt;
        a.mesh.position.y += a.vy * dt;
        a.mesh.position.z += a.vz * dt;
        if (a.life <= 0 || a.mesh.position.y <= a.ty) {
          this.group.remove(a.mesh); if (a.ring) this.group.remove(a.ring);
          this.mortars.splice(i, 1);
          this._spawnExplosion(a.tx, a.ty, a.tz, 5.8, false, view3d, activeWar);
        }
      }

      // Update tracer rounds & overhead warplanes
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const t = this.tracers[i];
        t.life -= dt;
        t.mesh.position.x += t.vx * dt; t.mesh.position.y += t.vy * dt; t.mesh.position.z += t.vz * dt;
        if (t.life <= 0) { this.group.remove(t.mesh); this.tracers.splice(i, 1); }
      }
      const playerInPlane = Boolean(activeWar && view3d._activeAircraft && view3d._activeAircraft.type !== "car" && view3d._activeAircraft.type !== "tank");
      for (let i = this.warplanes.length - 1; i >= 0; i--) {
        const j = this.warplanes[i];
        if (playerInPlane && pPosLive) {
          // Actively CHASE the player's plane as long as they stay in the plane & inside the war zone!
          j.life = Math.max(j.life, 2.5);
          const pdx = pPosLive.x - j.mesh.position.x;
          const pdy = (pPosLive.y + 1.5) - j.mesh.position.y;
          const pdz = pPosLive.z - j.mesh.position.z;
          const pDist = Math.hypot(pdx, pdy, pdz) || 1;
          const chaseSpd = Math.min(54.0, Math.max(36.0, pDist * 1.15));
          const turnK = Math.min(1, dt * 2.6);
          j.vx += ((pdx / pDist) * chaseSpd - j.vx) * turnK;
          j.vy += ((pdy / pDist) * chaseSpd - j.vy) * turnK;
          j.vz += ((pdz / pDist) * chaseSpd - j.vz) * turnK;
          j.mesh.lookAt(j.mesh.position.x + j.vx, j.mesh.position.y + j.vy, j.mesh.position.z + j.vz);

          j.fireTimer -= dt;
          if (j.fireTimer <= 0 && pDist < 55.0) {
            j.fireTimer = 1.6 + Math.random() * 1.2;
            this._fireAirToAirRocket(j, pPosLive);
          }
          if (pDist < 4.5) {
            this._spawnExplosion(pPosLive.x, pPosLive.y, pPosLive.z, 6.0, false, view3d, activeWar);
          }
        } else {
          j.life -= dt;
        }
        j.mesh.position.x += j.vx * dt;
        j.mesh.position.y += (j.vy || 0) * dt;
        j.mesh.position.z += j.vz * dt;
        j.dropTimer -= dt;
        if (j.dropTimer <= 0 && activeWar) {
          j.dropTimer = 0.65 + Math.random() * 0.45;
          this._dropBombFromWarplane(j, view3d);
        }
        if (j.life <= 0) { this.group.remove(j.mesh); this.warplanes.splice(i, 1); }
      }

      // Animate explosions, shockwaves, smoke & flying concrete debris
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const ex = this.explosions[i];
        ex.life -= dt;
        if (ex.life <= 0) { this.group.remove(ex.mesh); this.explosions.splice(i, 1); continue; }
        const p = 1.0 - ex.life / ex.maxLife;
        if (ex.kind === "fire") {
          ex.mesh.scale.setScalar(Math.max(0.2, 0.9 + Math.sin(p * Math.PI) * ex.maxScale));
          ex.mesh.material.opacity = (1.0 - p) * 0.95;
        } else if (ex.kind === "shock") {
          ex.mesh.scale.setScalar(0.5 + p * ex.maxScale);
          ex.mesh.material.opacity = (1.0 - p) * 0.85;
        } else if (ex.kind === "smoke") {
          ex.mesh.position.y += ex.vy * dt;
          ex.mesh.scale.setScalar(0.8 + p * ex.maxScale);
          ex.mesh.material.opacity = (1.0 - p) * 0.62;
        } else if (ex.kind === "debris") {
          ex.vy -= 18.0 * dt;
          ex.mesh.position.x += ex.vx * dt; ex.mesh.position.y += ex.vy * dt; ex.mesh.position.z += ex.vz * dt;
          ex.mesh.rotation.x += 5.0 * dt; ex.mesh.rotation.z += 4.0 * dt;
        }
      }
    }
    /**
     * Simulates active war strikes on Airports, Helipads, and Parking Lots across ALL active
     * war zones worldwide — even far away from the player!
     */
    _simulateRemoteWarStrike(view3d) {
      if (!view3d || !view3d.airports) return;
      if (DS.ensureGlobalParkingLots) DS.ensureGlobalParkingLots();
      const destroyed = view3d.airports.destroyedHubKeys;
      const candidates = [];

      const pushFrom = (list, type, prefix) => {
        if (!list) return;
        for (let i = 0; i < list.length; i++) {
          const [lon, lat, name] = list[i];
          const key = `${prefix}_${lon}_${lat}_0`;
          if (destroyed && destroyed.has(key)) continue;
          if (!this.getWarAtLonLat(lon, lat)) continue;
          candidates.push({ type, key, name });
        }
      };
      pushFrom(DS.GLOBAL_INTL_AIRPORTS, "airport", "rw_ap");
      pushFrom(DS.GLOBAL_HELIPADS, "helipad", "rw_hp");
      pushFrom(DS.GLOBAL_PARKING_LOTS, "parking", "rw_lot");

      if (candidates.length === 0) return;
      const target = candidates[Math.floor(Math.random() * candidates.length)];

      // Permanently destroy the target hub (if currently loaded in 3D, blow up its mesh too!)
      if (destroyed) destroyed.add(target.key);
      view3d.airports.destroyHubPermanently(target.type, target.key);
      if (this.onWarAlert) {
        this.onWarAlert({
          type: "hit",
          text: `💥 WAR STRIKE: ${target.name} was destroyed forever!`,
        });
      }
    }
  }

  DS.WarZoneManager = WarZoneManager;
})(window);
