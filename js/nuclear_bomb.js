/**
 * nuclear_bomb.js
 * Localized Nuclear Bomb & Wasteland System (50,000 🪙 Endgame Special Item):
 * - Detonates at any target chosen on the Earth map with a massive circular blast zone (12° radius).
 * - Flattens ALL mountains & hills into a charred, desolate ashen wasteland ONLY inside that blast area.
 * - Permanently obliterates every Airport, Helipad, Parking Lot, Seaport, City, Landmark,
 *   Enemy Warship, Tank, and Command Base inside the blast radius (even unloaded ones on the map!).
 * - If the player is inside the blast radius, triggers the 1-second black respawn screen and
 *   evacuates them to a safe airport outside the blast zone!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const NUKE_RADIUS_DEG = 24.0;
  const MEGA_NUKE_RADIUS_DEG = 120.0; // 5x larger radius!

  function distDeg(lon1, lat1, lon2, lat2) {
    let dLon = Math.abs(lon1 - lon2);
    if (dLon > 180) dLon = 360 - dLon;
    const dLat = lat1 - lat2;
    return Math.hypot(dLon, dLat);
  }

  class NuclearBombManager {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.scene.add(this.group);

      // Array of active circular wasteland zones: [{ id, lon, lat, radiusDeg, name }]
      this.nukedZones = [];
      this.clouds = [];
      this._nextId = 1;
      this.playerHealth = 100;
      this.maxHealth = 100;
      this._inRadiation = false;
      this._radIntensity = 0;
      this._surgeState = "calm"; // "calm" | "warning" | "surge"
      this._surgeTimer = 14.0;
      this._stallAlertCooldown = 0;
      this._radImmuneTimer = 0;
      this._medCooldown = 0;
      this.wastelandDrops = DS.WastelandDropManager ? new DS.WastelandDropManager(this.scene) : null;
      this.wastelandHazards = DS.WastelandHazardManager ? new DS.WastelandHazardManager(this.scene) : null;
      DS.wastelandDrops = this.wastelandDrops;
      DS.wastelandHazards = this.wastelandHazards;
      DS.nukedZones = this.nukedZones;
    }

    useMedItem(kind, view3d) {
      if (this._medCooldown > 0) {
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "start", text: `⏳ Medpack cooldown (${Math.ceil(this._medCooldown)}s left)` });
        }
        return false;
      }
      if (!DS.inventory || !DS.inventory.removeOne(kind)) return false;
      this._medCooldown = 5.0;
      if (kind === "rad_away") {
        this.playerHealth = this.maxHealth;
        this._radImmuneTimer = 5.0;
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "end", text: "💉 RAD-AWAY USED! +100% Health & 5s Radiation Immunity!" });
        }
      } else {
        this.playerHealth = Math.min(this.maxHealth, this.playerHealth + 50);
        if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
          view3d.warZones.onWarAlert({ type: "end", text: "🩹 FIELD MEDPACK USED! (+50% Health)" });
        }
      }
      this._syncHealthHud(view3d);
      return true;
    }

    hasHazmatSuit() {
      if (DS.getEquippedArmor) {
        const eq = DS.getEquippedArmor();
        return eq === "hazmat" || eq === "armor_rad_exo";
      }
      return Boolean(DS.inventory && Array.isArray(DS.inventory.items) && DS.inventory.items.some((it) => it.kind === "hazmat" || it.kind === "armor_rad_exo"));
    }

    _syncHealthHud(view3d) {
      if (typeof document === "undefined" || !document.getElementById) return;
      const hud = document.getElementById("health-hud");
      const fill = document.getElementById("health-fill");
      const txt = document.getElementById("health-text");
      if (!hud || !fill || !txt) return;
      const pct = Math.max(0, Math.min(100, Math.round(this.playerHealth)));
      const haz = this.hasHazmatSuit();
      const maxA = DS.getPlayerMaxArmorHp ? DS.getPlayerMaxArmorHp() : 0;
      const curA = maxA > 0 && view3d ? (view3d._playerArmorHp !== undefined ? view3d._playerArmorHp : maxA) : 0;
      const armorTag = maxA > 0 ? ` · 🛡️ ${curA}/${maxA}` : "";
      fill.style.width = `${pct}%`;
      fill.style.background =
        pct <= 30 ? "#ef4444" : pct <= 60 ? "#f59e0b" : haz && this._inRadiation ? "#eab308" : "#22c55e";
      const radTag =
        this._radImmuneTimer > 0
          ? ` 💉${Math.ceil(this._radImmuneTimer)}s`
          : this._inRadiation
            ? this._surgeState === "surge"
              ? " ⚡SURGE!"
              : (this._radIntensity >= 1.55 ? " EXTREME" : this._radIntensity >= 0.75 ? " HIGH" : " LOW")
            : "";
      txt.textContent =
        (this._inRadiation
          ? (haz ? `🦺 ☢️ ${pct}%${radTag}` : `☢️ ${pct}%${radTag}`)
          : (haz ? `🦺 ${pct}%` : `❤️ ${pct}%`)) + armorTag;
      hud.classList.toggle("health-radiation", this._inRadiation);
    }

    isLonLatWasteland(lon, lat) {
      for (let i = 0; i < this.nukedZones.length; i++) {
        const z = this.nukedZones[i];
        if (distDeg(lon, lat, z.lon, z.lat) <= z.radiusDeg) return z;
      }
      return null;
    }

    _scorchAndFlattenChunk(chunk, zone, rw, tileSpan) {
      if (!chunk || !chunk.mesh || !chunk.mesh.geometry || !chunk.mesh.geometry.attributes) return;
      const colAttr = chunk.mesh.geometry.attributes.color;
      const posAttr = chunk.mesh.geometry.attributes.position;
      const aHeightAttr = chunk.mesh.geometry.attributes.aHeight;
      if (!posAttr) return;
      const cx = chunk.tx * tileSpan;
      const cz = chunk.tz * tileSpan;
      const hd = chunk.heightData;
      const flatH = 3.72; // Dead-flat scorched wasteland plain right above sea level
      const flatLandY = (hd ? hd.oz + hd.baseThickness : 0) + flatH * 0.5;
      let changed = false;

      for (let i = 0; i < posAttr.count; i++) {
        const wx = cx + posAttr.getX(i);
        const wz = cz + posAttr.getZ(i);
        const { lon, lat } = rw.worldXZToLonLat(wx, wz, tileSpan);
        const d = distDeg(lon, lat, zone.lon, zone.lat);
        if (d > zone.radiusDeg) continue;

        // 100% total flattening across the inner 85% of the blast zone (smooth rim only on outer 15%!)
        const edge = Math.max(0, Math.min(1, (zone.radiusDeg - d) / (zone.radiusDeg * 0.18)));
        const smooth = edge * edge * (3 - 2 * edge);
        const curY = posAttr.getY(i);

        // Obliterate ALL mountains, volcanoes & hills completely flat! (Keep ocean water below sea level)
        if (curY > flatLandY - 0.15) {
          // Subtle blasted crater depression in the center
          const craterDip = Math.max(0, 1 - d / (zone.radiusDeg * 0.55)) * 0.22;
          const targetY = Math.max(flatLandY - 0.25, flatLandY - craterDip);
          posAttr.setY(i, curY * (1 - smooth) + targetY * smooth);
          if (aHeightAttr && aHeightAttr.getX(i) > 0.31) {
            aHeightAttr.setX(i, aHeightAttr.getX(i) * (1 - smooth) + 0.315 * smooth);
          }
          changed = true;
        }
        if (colAttr) {
          const r = colAttr.getX(i), g = colAttr.getY(i), b = colAttr.getZ(i);
          if (!(b > r * 1.15 && b > g * 1.05)) {
            colAttr.setXYZ(i, r * (1 - smooth) + 0.10 * smooth, g * (1 - smooth) + 0.08 * smooth, b * (1 - smooth) + 0.07 * smooth);
            changed = true;
          }
        }
      }

      if (changed && hd && hd.heights && hd.cols && hd.rows) {
        const { cols, rows, step, ox, oy } = hd;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const wx = cx + ox + c * step;
            const wz = cz + oy + r * step;
            const { lon, lat } = rw.worldXZToLonLat(wx, wz, tileSpan);
            const d = distDeg(lon, lat, zone.lon, zone.lat);
            if (d <= zone.radiusDeg && hd.heights[idx] > flatH - 0.15) {
              const edge = Math.max(0, Math.min(1, (zone.radiusDeg - d) / (zone.radiusDeg * 0.18)));
              const smooth = edge * edge * (3 - 2 * edge);
              hd.heights[idx] = hd.heights[idx] * (1 - smooth) + flatH * smooth;
              if (hd.normHeights && hd.normHeights[idx] > 0.31) {
                hd.normHeights[idx] = hd.normHeights[idx] * (1 - smooth) + 0.315 * smooth;
              }
            }
          }
        }
      }

      if (changed) {
        posAttr.needsUpdate = true;
        if (aHeightAttr) aHeightAttr.needsUpdate = true;
        if (colAttr) colAttr.needsUpdate = true;
        if (chunk.mesh.geometry.computeVertexNormals) chunk.mesh.geometry.computeVertexNormals();
      }
    }

    _spawnMushroomCloud(x, y, z) {
      const THREE = global.THREE;
      const g = new THREE.Group();
      g.position.set(x, y, z);

      const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.96, fog: false });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xff6b00, transparent: true, opacity: 0.92, fog: false });
      const ashMat = new THREE.MeshLambertMaterial({ color: 0x3b332e, transparent: true, opacity: 0.94, fog: false });
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.85, fog: false });
      const shockMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: false });

      // 1. Flared ground debris & fire skirt at base
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 9.5, 6.5, 16), ashMat);
      skirt.position.y = 3.2;
      g.add(skirt);

      // 2. Towering glowing plasma stem (inner white-hot core + outer orange fire column)
      const innerStem = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.8, 36, 14), coreMat);
      innerStem.position.y = 19;
      g.add(innerStem);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.2, 36, 16), glowMat);
      stem.position.y = 19;
      g.add(stem);

      // 3. Iconic white Wilson condensation collar ring around mid-stem
      const wilson = new THREE.Mesh(new THREE.TorusGeometry(6.8, 1.35, 10, 24), ringMat);
      wilson.rotation.x = Math.PI / 2;
      wilson.position.y = 22;
      g.add(wilson);

      // 4. Classic billowing Mushroom Cap (glowing orange underside torus + huge billowing ash dome)
      const underCap = new THREE.Mesh(new THREE.TorusGeometry(12.5, 3.8, 12, 24), glowMat);
      underCap.rotation.x = Math.PI / 2;
      underCap.position.y = 35;
      g.add(underCap);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(17.5, 20, 16), ashMat);
      cap.scale.set(1.38, 0.62, 1.38);
      cap.position.y = 40;
      g.add(cap);

      const crown = new THREE.Mesh(new THREE.SphereGeometry(11.5, 16, 12), ashMat);
      crown.scale.set(1.25, 0.55, 1.25);
      crown.position.y = 47;
      g.add(crown);

      // 5. Expanding ground shockwave ring
      const shock = new THREE.Mesh(new THREE.RingGeometry(2.5, 6.0, 32), shockMat);
      shock.rotation.x = -Math.PI / 2;
      shock.position.y = 0.9;
      g.add(shock);

      this.group.add(g);
      this.clouds.push({ g, shock, life: 28.0, maxLife: 28.0 });
    }

    detonateAt(wx, wz, view3d, radiusDegOverride = null) {
      const rw = DS.REAL_WORLD_BIOME;
      const tileSpan = (view3d && view3d._tileSpan) || 64;
      const radDeg = radiusDegOverride || NUKE_RADIUS_DEG;
      const isMega = radDeg >= MEGA_NUKE_RADIUS_DEG * 0.8;
      const { lon, lat } = rw ? rw.worldXZToLonLat(wx, wz, tileSpan) : { lon: 0, lat: 0 };
      const locName = DS.getEarthLocationLabel ? DS.getEarthLocationLabel(lon, lat, false) : `${lat.toFixed(1)}°, ${lon.toFixed(1)}°`;
      const zone = { id: this._nextId++, lon, lat, radiusDeg: radDeg, name: locName, isMega };
      this.nukedZones.push(zone);

      // Spawn the towering 3D Mushroom Cloud in visible horizon range whenever the player is nearby!
      const pPosRef = view3d ? (view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos) : null;
      let cloudX = wx;
      let cloudZ = wz;
      if (pPosRef && rw) {
        const pLL = rw.worldXZToLonLat(pPosRef.x, pPosRef.z, tileSpan);
        const degToPlayer = distDeg(pLL.lon, pLL.lat, lon, lat);
        const worldDist = Math.hypot(wx - pPosRef.x, wz - pPosRef.z);
        if (degToPlayer <= 22.0) {
          // If blast is very close (<18 units), offset slightly ahead so you see the full mushroom silhouette!
          if (worldDist < 18.0) {
            const yaw = view3d._activeAircraft ? view3d._activeAircraft.yaw : (view3d._playerYaw || 0);
            cloudX = pPosRef.x + Math.sin(yaw) * 32.0;
            cloudZ = pPosRef.z + Math.cos(yaw) * 32.0;
          } else if (worldDist > 68.0) {
            // Pull onto the visible horizon in the exact compass direction of the blast
            const dirX = (wx - pPosRef.x) / worldDist;
            const dirZ = (wz - pPosRef.z) / worldDist;
            cloudX = pPosRef.x + dirX * 58.0;
            cloudZ = pPosRef.z + dirZ * 58.0;
          }
        }
      }
      const wy = view3d && view3d.sampleWorldHeight ? (view3d.sampleWorldHeight(cloudX, cloudZ) || 0) : 0;
      // 5 Simultaneous Nuclear Mushroom Clouds (or 9 colossal mega-clouds for Tsar Mega-Nuke!)
      const cluster = isMega
        ? [
            [0, 0, 2.3], [-28, -22, 1.6], [28, -22, 1.6], [-28, 22, 1.6], [28, 22, 1.6],
            [0, -34, 1.4], [0, 34, 1.4], [-38, 0, 1.4], [38, 0, 1.4],
          ]
        : [
            [0, 0, 1.55], [-22, -16, 1.15], [24, -14, 1.10], [-18, 22, 1.05], [20, 20, 1.20],
          ];
      for (const [ox, oz, scaleMul] of cluster) {
        this._spawnMushroomCloud(cloudX + ox, wy, cloudZ + oz);
        const last = this.clouds[this.clouds.length - 1];
        if (last) last.scaleMul = scaleMul;
      }

      // Blinding white nuclear flash overlay in DOM
      if (typeof document !== "undefined" && document.getElementById) {
        const flash = document.getElementById("nuke-flash");
        if (flash) {
          flash.classList.remove("hidden");
          flash.style.opacity = "1";
          setTimeout(() => { flash.style.opacity = "0"; }, isMega ? 450 : 180);
          setTimeout(() => { flash.classList.add("hidden"); }, isMega ? 3200 : 2200);
        }
      }

      const inBlast = (tLon, tLat) => distDeg(tLon, tLat, lon, lat) <= radDeg;
      if (DS.customCountry && DS.customCountry.onNuclearDetonation) {
        DS.customCountry.onNuclearDetonation(lon, lat, radDeg, view3d);
      }
      const inBlastXZ = (tx, tz) => {
        if (!rw) return false;
        const ll = rw.worldXZToLonLat(tx, tz, tileSpan);
        return inBlast(ll.lon, ll.lat);
      };

      // 1. Permanently wipe ALL Airports, Parking Lots, Helipads & Seaports inside the blast zone (loaded + map-wide!)
      if (view3d && view3d.airports) {
        const dh = view3d.airports.destroyedHubKeys;
        if (DS.GLOBAL_INTL_AIRPORTS) {
          for (const [aLon, aLat] of DS.GLOBAL_INTL_AIRPORTS) {
            if (inBlast(aLon, aLat)) dh.add(`rw_ap_${aLon}_${aLat}_0`);
          }
        }
        if (DS.GLOBAL_PARKING_LOTS) {
          for (const [pLon, pLat] of DS.GLOBAL_PARKING_LOTS) {
            if (inBlast(pLon, pLat)) dh.add(`rw_lot_${pLon}_${pLat}_0`);
          }
        }
        if (DS.GLOBAL_HELIPADS) {
          for (const [hLon, hLat] of DS.GLOBAL_HELIPADS) {
            if (inBlast(hLon, hLat)) dh.add(`rw_hp_${hLon}_${hLat}_0`);
          }
        }
        if (DS.GLOBAL_SEAPORTS) {
          for (const [sLon, sLat] of DS.GLOBAL_SEAPORTS) {
            if (inBlast(sLon, sLat)) dh.add(`rw_port_${sLon}_${sLat}_0`);
          }
        }
        for (const [k, ap] of [...view3d.airports.airports.entries()]) {
          if (inBlastXZ(ap.x, ap.z)) view3d.airports.destroyHubPermanently("airport", k);
        }
        for (const [k, hp] of [...view3d.airports.helipads.entries()]) {
          if (inBlastXZ(hp.x, hp.z)) view3d.airports.destroyHubPermanently("helipad", k);
        }
        for (const [k, lot] of [...view3d.airports.parkingLots.entries()]) {
          if (inBlastXZ(lot.x, lot.z)) view3d.airports.destroyHubPermanently("parking", k);
        }
        if (view3d.seaports) {
          for (const [k, sp] of [...view3d.seaports.seaports.entries()]) {
            if (inBlastXZ(sp.x, sp.z)) view3d.seaports.destroySeaportPermanently(k, view3d);
          }
        }
      }

      // 2. Collapse & permanently remove EVERY City & Iconic Landmark inside the blast zone ONLY!
      if (view3d && view3d.cities) {
        if (DS.GLOBAL_CITIES && view3d.cities.destroyedCityKeys) {
          for (const [cLon, cLat, cName] of DS.GLOBAL_CITIES) {
            if (inBlast(cLon, cLat)) view3d.cities.destroyedCityKeys.add(cName);
          }
        }
        for (const city of view3d.cities.cities.values()) {
          if (inBlastXZ(city.x, city.z)) {
            for (const b of city.buildings) { b.hp = 1; }
            view3d.cities.damageBuildingsInBlast(city.x, city.z, (city.boundRadius || 60) + 20, view3d);
          }
        }
      }
      if (view3d && view3d.landmarks) {
        if (DS.GLOBAL_LANDMARKS) {
          for (const [id, lLon, lLat] of DS.GLOBAL_LANDMARKS) {
            if (inBlast(lLon, lLat)) view3d.landmarks.destroyedLandmarkKeys.add(id);
          }
        }
        for (const lm of [...view3d.landmarks.landmarks.values()]) {
          if (inBlastXZ(lm.x, lm.z)) {
            lm.hp = 1;
            view3d.landmarks.damageLandmarksInBlast(lm.x, lm.z, 25, view3d);
          }
        }
      }

      // 3. Flatten mountains & scorch 3D terrain chunks ONLY inside the blast radius!
      if (view3d && view3d.chunkMap && rw) {
        for (const chunk of view3d.chunkMap.values()) {
          this._scorchAndFlattenChunk(chunk, zone, rw, tileSpan);
        }
      }

      // 3.5. Immediately end any active 2-country war whose country was nuked/partially nuked,
      // and rebuild Full World War overlay so nuked countries are excluded from war zones!
      if (view3d && view3d.warZones && Array.isArray(view3d.warZones.wars)) {
        for (let i = view3d.warZones.wars.length - 1; i >= 0; i--) {
          const w = view3d.warZones.wars[i];
          if (w.isFullWorldWar) {
            if (DS.buildFullWorldWarOverlay) w.overlayCanvas = DS.buildFullWorldWarOverlay();
            continue;
          }
          if (view3d.warZones.isCountryNuked(w.boxA) || view3d.warZones.isCountryNuked(w.boxB)) {
            view3d.warZones.wars.splice(i, 1);
            if (view3d.warObjectives && view3d.warObjectives.commandBases) {
              const base = view3d.warObjectives.commandBases.get(w.id);
              if (base && base.mesh) view3d.warObjectives.group.remove(base.mesh);
              view3d.warObjectives.commandBases.delete(w.id);
            }
          }
        }
      }
      if (view3d && view3d.warVehicles && Array.isArray(view3d.warVehicles.drops) && DS.isLonLatInNukedZone) {
        for (let i = view3d.warVehicles.drops.length - 1; i >= 0; i--) {
          const d = view3d.warVehicles.drops[i];
          if (DS.isLonLatInNukedZone(d.lon, d.lat)) {
            if (d.mesh) view3d.warVehicles.group.remove(d.mesh);
            view3d.warVehicles.drops.splice(i, 1);
          }
        }
      }
      if (DS.worldPersistence) DS.worldPersistence.saveFromView(view3d);

      if (view3d && view3d.warZones && view3d.warZones.onWarAlert) {
        view3d.warZones.onWarAlert({
          type: "hit",
          text: `☢️ NUCLEAR DETONATION near ${locName}! Everything & all mountains in the blast area flattened into a wasteland!`,
        });
      }

      // 4. If the player is INSIDE the blast zone -> respawn at a safe airport outside the wasteland!
      //    (Brief 2.6s delay in browser so you witness the towering mushroom cloud erupting first!)
      if (view3d && rw) {
        const pPos = view3d._activeAircraft ? view3d._activeAircraft.root.position : view3d._playerPos;
        if (pPos && inBlastXZ(pPos.x, pPos.z)) {
          const doEvac = () => {
            if (view3d._activeAircraft) {
              if (view3d._activeAircraft.setFirstPersonView) view3d._activeAircraft.setFirstPersonView(false);
              if (view3d.airports) view3d.airports.spawnCrashDebris(view3d._activeAircraft, true);
              view3d._activeAircraft = null;
              if (view3d.onFlightSpeedUpdate) view3d.onFlightSpeedUpdate(null);
            }
            if (view3d.warZones && view3d.warZones.onPlayerHit) {
              view3d.warZones.onPlayerHit({ a: "Nuclear", b: "Blast" });
            }
          };
          if (typeof document !== "undefined" && document.getElementById) {
            setTimeout(doEvac, 2600);
          } else {
            doEvac();
          }
        }
      }

      return zone;
    }

    update(dt, focus, view3d) {
      for (let i = this.clouds.length - 1; i >= 0; i--) {
        const c = this.clouds[i];
        c.life -= dt;
        const elapsed = c.maxLife - c.life;
        // Rapid dramatic 4-second rise into full towering mushroom shape, then lingers majestically!
        const riseT = Math.min(1.0, elapsed / 4.0);
        const ease = 1 - Math.pow(1 - riseT, 3);
        const mul = c.scaleMul || 1.0;
        const s = (0.24 + ease * 1.18) * mul;
        c.g.scale.set(s, (0.28 + ease * 1.32) * mul, s);
        c.shock.scale.setScalar((1 + Math.min(1, elapsed / 4.5) * 32.0) * mul);
        if (c.life <= 0) {
          this.group.remove(c.g);
          this.clouds.splice(i, 1);
        }
      }

      // Continuously flatten & scorch newly streamed chunks + update GLSL wasteland shader + radiation health drain!
      const rw = DS.REAL_WORLD_BIOME;
      const tileSpan = (view3d && view3d._tileSpan) || 64;
      let nearestZone = null;
      let nearestDist = Infinity;
      let nearestWx = 0;
      let nearestWz = 0;
      let nearestWorldRad = 1;

      if (this.nukedZones.length > 0 && view3d && rw) {
        if (view3d.chunkMap) {
          for (const chunk of view3d.chunkMap.values()) {
            if (chunk._nukeScorchedCount === this.nukedZones.length) continue;
            for (const zone of this.nukedZones) {
              this._scorchAndFlattenChunk(chunk, zone, rw, tileSpan);
            }
            chunk._nukeScorchedCount = this.nukedZones.length;
          }
        }
        let totalRadIntensity = 0;
        if (focus) {
          const worldW = (rw.worldChunksX || 128) * tileSpan;
          for (const zone of this.nukedZones) {
            const base = rw.lonLatToWorldXZ(zone.lon, zone.lat, tileSpan);
            const wrapIdx = Math.round((focus.x - base.wx) / worldW);
            const wx = base.wx + wrapIdx * worldW;
            const wz = base.wz;
            const d = Math.hypot(wx - focus.x, wz - focus.z);
            const zWorldRad = (zone.radiusDeg / 360) * worldW;
            if (d <= zWorldRad) {
              // Realistic radial falloff: mild (0.16x) at outer edge, intense (2.2x) at Ground Zero,
              // and STACKS across all overlapping Nuclear Wastelands!
              const closeness = Math.max(0, 1 - d / Math.max(1e-4, zWorldRad));
              totalRadIntensity += 0.16 + 2.04 * closeness * closeness;
            }
            if (d < nearestDist) {
              nearestDist = d;
              nearestZone = zone;
              nearestWx = wx;
              nearestWz = wz;
              nearestWorldRad = zWorldRad;
            }
          }
        }
        this._radIntensity = Math.min(4.5, totalRadIntensity);
      } else {
        this._radIntensity = 0;
      }

      // Push nearest wasteland zone into the smooth terrain GLSL shader so charred earth & glowing cracks render!
      if (view3d && view3d.smoothMaterial && view3d.smoothMaterial.uniforms && view3d.smoothMaterial.uniforms.uNukeZone) {
        if (nearestZone) {
          view3d.smoothMaterial.uniforms.uNukeZone.value.set(nearestWx, nearestWz, nearestWorldRad, 1.0);
        } else {
          view3d.smoothMaterial.uniforms.uNukeZone.value.set(0, 0, 1, 0.0);
        }
      }

      // Player radiation health drain, Periodic Radiation Surges, Thick Fallout Dust & Ash Engine Stall!
      const wasInRad = this._inRadiation;
      const inRad = this._radIntensity > 0.01;
      this._inRadiation = inRad;
      if (this._stallAlertCooldown > 0) this._stallAlertCooldown -= dt;
      if (this._radImmuneTimer > 0) this._radImmuneTimer = Math.max(0, this._radImmuneTimer - dt);
      if (this._medCooldown > 0) this._medCooldown = Math.max(0, this._medCooldown - dt);

      if (inRad) {
        this._surgeTimer -= dt;
        if (this._surgeTimer <= 0) {
          if (this._surgeState === "calm") {
            this._surgeState = "warning";
            this._surgeTimer = 3.0;
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({ type: "start", text: "⚠️ RADIATION SURGE INCOMING (3s) — 3× Radiation Spike!" });
            }
          } else if (this._surgeState === "warning") {
            this._surgeState = "surge";
            this._surgeTimer = 4.0;
            if (view3d.warZones && view3d.warZones.onWarAlert) {
              view3d.warZones.onWarAlert({ type: "hit", text: "🌪️ RADIATION SURGE ACTIVE! (3× Radiation Drain!)" });
            }
          } else {
            this._surgeState = "calm";
            this._surgeTimer = 15.0 + Math.random() * 5.0;
          }
        }
      } else {
        this._surgeState = "calm";
        this._surgeTimer = 14.0;
      }

      if (view3d && view3d.smoothMaterial && view3d.smoothMaterial.uniforms && view3d.smoothMaterial.uniforms.uFogColor) {
        const u = view3d.smoothMaterial.uniforms;
        if (inRad) {
          const isSurge = this._surgeState === "surge";
          const dustFrac = Math.min(1, (this._radIntensity || 0) / 2.0);
          u.uFogColor.value.setHex(isSurge ? 0x6e3b14 : 0x4a3828);
          if (u.uFogNear) u.uFogNear.value = 82 - dustFrac * 64; // Tightens down to 18 units at Ground Zero!
          if (u.uFogFar) u.uFogFar.value = 132 - dustFrac * 84;  // Thick eerie fallout dust (48 units at Ground Zero)!
          if (view3d.scene && view3d.scene.background && view3d.scene.background.setHex) {
            view3d.scene.background.setHex(isSurge ? 0x5c2e0e : 0x3f2e21);
          }
        } else if (wasInRad) {
          if (u.uFogNear) u.uFogNear.value = 120.0;
          if (u.uFogFar) u.uFogFar.value = 160.0;
          if (view3d.updateSun) view3d.updateSun();
        }
      }

      if (view3d && view3d.playModeState === "playing") {
        const eqSuit = DS.getEquippedArmor ? DS.getEquippedArmor() : (this.hasHazmatSuit() ? "hazmat" : null);
        const hasHazmat = eqSuit === "hazmat" || eqSuit === "armor_rad_exo";
        // Tint explorer's torso to match the currently equipped suit (only 1 suit worn at a time!)
        if (view3d.player && view3d.player._equippedSuitApplied !== eqSuit) {
          view3d.player._equippedSuitApplied = eqSuit;
          const suitHex =
            eqSuit === "hazmat" ? 0xfacc15 :
            eqSuit === "armor_rad_exo" ? 0xd97706 :
            eqSuit === "armor_tactical" ? 0x334155 :
            eqSuit === "armor_exo" ? 0x94a3b8 :
            eqSuit === "armor_juggernaut" ? 0x1e293b :
            null;
          if (view3d.player.torso && view3d.player.torso.traverse) {
            view3d.player.torso.traverse((c) => {
              if (c.isMesh && c.material && c.material.color) {
                if (!c.userData._origColor) c.userData._origColor = c.material.color.getHex();
                c.material.color.setHex(suitHex !== null ? suitHex : c.userData._origColor);
              }
            });
          }
        }
        if (inRad) {
          const ac = view3d._activeAircraft;
          const radImmune = Boolean((ac && ac.radiationImmune) || this._radImmuneTimer > 0);

          // Fallout Ash Engine Stall: non-radiation-immune aircraft & helicopters choke & stall in wasteland ash!
          const isAirVeh = ac && (ac.type === "airplane" || ac.type === "fighter" || ac.type === "helicopter" || ac.type === "attack_heli");
          if (isAirVeh && !radImmune && !ac.onGround && this._radIntensity >= 0.35) {
            const sc = ac.scale || 1.0;
            ac.speedFrozen = false;
            ac.throttle = 0;
            ac.speed *= Math.exp(-2.8 * dt);
            ac.velY = Math.min(ac.velY || 0, -9.8 * sc);
            if (this._stallAlertCooldown <= 0 && view3d.warZones && view3d.warZones.onWarAlert) {
              this._stallAlertCooldown = 3.5;
              view3d.warZones.onWarAlert({
                type: "hit",
                text: "🌫️ FALLOUT ASH ENGINE STALL! Turbines choking in radioactive ash — land outside the crater!",
              });
            }
          }

          const baseDrain = radImmune ? 0 : (ac ? 4.5 : 10.0);
          // Water shields radiation smoothly as a Submarine dives deeper (slows up to 80% when deep, still some fallout!)
          let depthShield = 1.0;
          if (ac && ac.canDive && (ac.diveDepth || 0) > 0.15) {
            const subFrac = Math.min(1, (ac.diveDepth || 0) / Math.max(1.0, 10.0 * (ac.scale || 1)));
            depthShield = 1.0 - 0.80 * subFrac;
          }
          const surgeMult = this._surgeState === "surge" ? 3.0 : 1.0;
          // Hazmat Suit slows radiation drain by 75%; Wasteland-Exclusive vehicles are 100% immune!
          // Scales smoothly with distance to Ground Zero, stacks across overlapping wastelands, & spikes 3x during Surges!
          const drainPerSec = (hasHazmat ? baseDrain * 0.25 : baseDrain) * depthShield * (this._radIntensity || 1.0) * surgeMult;
          this.playerHealth = Math.max(0, this.playerHealth - drainPerSec * dt);
          if (this.playerHealth <= 0) {
            this.playerHealth = this.maxHealth;
            if (view3d.warZones && view3d.warZones.onPlayerHit) {
              view3d.warZones.onPlayerHit({ a: "Radiation", b: "Wasteland" });
            }
          }
        } else if (this.playerHealth < this.maxHealth) {
          this.playerHealth = Math.min(this.maxHealth, this.playerHealth + 10.0 * dt);
        }
        // Auto-repair on-foot combat armor ONLY when safely outside BOTH War Zones and Nuclear Wastelands!
        const maxArmor = DS.getPlayerMaxArmorHp ? DS.getPlayerMaxArmorHp() : 0;
        if (maxArmor > 0) {
          if (view3d._playerArmorHp === undefined) view3d._playerArmorHp = maxArmor;
          const inWar = focus && view3d.warZones && view3d.warZones.getWarAtWorldXZ(focus.x, focus.z, tileSpan);
          if (!inWar && !inRad && view3d._playerArmorHp < maxArmor) {
            view3d._armorRepairTimer = (view3d._armorRepairTimer || 0) + dt;
            if (view3d._armorRepairTimer >= 2.2) {
              view3d._armorRepairTimer = 0;
              view3d._playerArmorHp = Math.min(maxArmor, view3d._playerArmorHp + 1);
            }
          } else {
            view3d._armorRepairTimer = 0;
          }
        }
        this._syncHealthHud(view3d);
      }
      if (this.wastelandDrops && focus) {
        this.wastelandDrops.update(dt, focus, view3d);
      }
      if (this.wastelandHazards && focus) {
        const krakenActive = Boolean(DS.bossManager && DS.bossManager.kraken && DS.bossManager.kraken.boss);
        this.wastelandHazards.update(dt, focus, view3d, inRad && !krakenActive);
      }
      if (DS.countryBattle && DS.countryBattle.active && focus) {
        DS.countryBattle.update(dt, focus, view3d);
      }
      if (DS.BossManager && view3d && view3d.scene && focus) {
        if (!DS.bossManager) DS.bossManager = new DS.BossManager(view3d.scene);
        DS.bossManager.update(dt, focus, view3d);
      }
    }
  }

  DS.NuclearBombManager = NuclearBombManager;
  DS.NUKE_RADIUS_DEG = NUKE_RADIUS_DEG;
  DS.MEGA_NUKE_RADIUS_DEG = MEGA_NUKE_RADIUS_DEG;
})(window);
