/**
 * world_collisions.js
 * Solid Object Collision Engine for Terrain3DView:
 * Prevents the explorer (on foot) and ground vehicles (cars, tanks) from walking or driving
 * through visible solid city buildings and world landmarks — pushing smoothly along the
 * shortest axis with ZERO invisible barriers on runways, aprons, or culled areas!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function pushOutAABB(pos, radius, cx, cz, halfW, halfD) {
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const ox = halfW + radius - Math.abs(dx);
    const oz = halfD + radius - Math.abs(dz);
    if (ox > 0 && oz > 0) {
      if (ox < oz) {
        pos.x += dx >= 0 ? ox : -ox;
      } else {
        pos.z += dz >= 0 ? oz : -oz;
      }
      return true;
    }
    return false;
  }

  function pushOutCircle(pos, radius, cx, cz, objRadius) {
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const dist = Math.hypot(dx, dz);
    const minDist = radius + objRadius;
    if (dist < minDist) {
      if (dist > 1e-4) {
        const push = minDist - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      } else {
        pos.x += minDist;
      }
      return true;
    }
    return false;
  }

  Object.assign(DS.Terrain3DView.prototype, {
    /**
     * Resolves solid collisions in-place on `pos` (THREE.Vector3) for an entity of `radius`.
     * Only checks VISIBLE, standing 3D buildings & landmarks so there are NEVER invisible barriers!
     */
    resolveSolidCollisions(pos, radius = 0.22) {
      if (!pos) return false;
      let hit = false;
      const py = pos.y;

      // 1. Visible Real-Life City Skyscrapers & Buildings (AABB per standing building)
      const cityMgr = this.cities || this.worldCities;
      if (cityMgr && cityMgr.cities) {
        for (const city of cityMgr.cities.values()) {
          if (city.group && !city.group.visible) continue;
          if (Math.abs(pos.x - city.x) > (city.boundRadius || 60) + radius) continue;
          if (Math.abs(pos.z - city.z) > (city.boundRadius || 60) + radius) continue;
          for (const b of city.buildings) {
            if (b.falling || (b.mesh && !b.mesh.visible)) continue;
            if (py > b.topY + 0.5) continue;
            if (pushOutAABB(pos, radius, b.x, b.z, b.halfW, b.halfD)) {
              hit = true;
            }
          }
        }
      }

      // 2. Visible Iconic World Landmarks (solid monument footprint)
      const lmMgr = this.landmarks || this.worldLandmarks;
      if (lmMgr && lmMgr.landmarks) {
        for (const lm of lmMgr.landmarks.values()) {
          if (lm.toppling || (lm.mesh && !lm.mesh.visible)) continue;
          const lmRad = lm.colliderRadius || 2.8;
          if (Math.abs(pos.x - lm.x) > lmRad + radius + 2 || Math.abs(pos.z - lm.z) > lmRad + radius + 2) continue;
          if (py > (lm.topY || lm.y + 18)) continue;
          if (pushOutCircle(pos, radius, lm.x, lm.z, lmRad)) {
            hit = true;
          }
        }
      }

      // 3. Visible Seaport Harbor Master HQ & Container Yard Stacks (exact local-space AABBs!)
      if (this.seaports && this.seaports.seaports) {
        for (const sp of this.seaports.seaports.values()) {
          if (sp.mesh && !sp.mesh.visible) continue;
          const s = sp.scale || 0.7;
          if (Math.hypot(pos.x - sp.x, pos.z - sp.z) > 16.0 * s) continue;
          if (py > sp.y + 3.5 * s) continue;
          const cosY = Math.cos(sp.yaw || 0);
          const sinY = Math.sin(sp.yaw || 0);
          const dx = pos.x - sp.x;
          const dz = pos.z - sp.z;
          const local = { x: dx * cosY - dz * sinY, z: dx * sinY + dz * cosY };
          let localHit = false;
          // Harbor Master Control HQ at (8.2*s, -4.8*s), size (4.2*s, 2.8*s)
          if (pushOutAABB(local, radius, 8.2 * s, -4.8 * s, 2.15 * s, 1.45 * s)) localHit = true;
          // Container Yard row (ix = -3..1 -> x from -8.1*s to 3.3*s, z = -4.5*s +/- 1.4*s)
          if (pushOutAABB(local, radius, -2.4 * s, -4.5 * s, 5.75 * s, 1.45 * s)) localHit = true;
          if (localHit) {
            pos.x = sp.x + local.x * cosY + local.z * sinY;
            pos.z = sp.z - local.x * sinY + local.z * cosY;
            hit = true;
          }
        }
      }

      return hit;
    },
  });
})(window);
