/**
 * world_landmarks_meshes.js
 * Museum-Grade Architectural 3D Mesh Builders for all 18 Iconic World Landmarks:
 * - Eiffel Tower (4 curved lattice arches, 1st/2nd floor observation decks, tapered iron spire)
 * - Statue of Liberty (11-point star Fort Wood, neoclassical pedestal, LatheGeometry draped copper robe, 7-spike crown & golden torch)
 * - Burj Khalifa (authentic Y-shaped 3-wing spiraling 20-tier setbacks with reflective PBR curtain wall)
 * - Taj Mahal (marble plinth, 4 tiered minarets with balconies, pishtaq grand arch, LatheGeometry onion dome & golden finial)
 * - Golden Gate Bridge (twin Art-Deco International Orange towers with 4 cross-braces, parabolic catenary suspension cables & vertical suspenders)
 * - Great Pyramid of Giza (stepped textured limestone courses + white Tura capstone)
 * - Sydney Opera House (concrete harbour podium + sculpted curved white shell vaults with dark recessed glass)
 * - Big Ben (Gothic limestone shaft, 4 illuminated Roman-numeral clock faces, belfry arches & dark-slate faceted spire)
 * - Plus upgraded Colosseum, Empire State, Leaning Tower of Pisa, Tokyo Tower, N Seoul Tower, Christ the Redeemer, CN Tower, Parthenon, Brandenburg Gate & Chichen Itza.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function addCurvedTube(THREE, parent, pts, radius, mat, tubularSegs = 16, radialSegs = 6) {
    if (THREE.CatmullRomCurve3 && THREE.TubeGeometry) {
      const curve = new THREE.CatmullRomCurve3(pts);
      parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false), mat));
    }
  }

  function buildLandmarkMesh(THREE, id, s) {
    const g = new THREE.Group();
    const Mat = THREE.MeshStandardMaterial || THREE.MeshLambertMaterial;
    const stoneTex = DS.PBRTextures ? DS.PBRTextures.getStoneTexture("#d6c19c", "#a38a62") : null;
    const travertineTex = DS.PBRTextures ? DS.PBRTextures.getStoneTexture("#e2d4bc", "#b5a07d") : null;
    const facadeTex = DS.PBRTextures ? DS.PBRTextures.getBuildingFacadeTexture(1) : null;
    const clockTex = DS.PBRTextures ? DS.PBRTextures.getClockFaceTexture() : null;

    const stone = new Mat({ color: 0xe7dfd1, map: travertineTex, roughness: 0.82, metalness: 0.05 });
    const marble = new Mat({ color: 0xf8fafc, roughness: 0.32, metalness: 0.08 });
    const sand = new Mat({ color: 0xe0c088, map: stoneTex, roughness: 0.88, metalness: 0.02 });
    const iron = new Mat({ color: 0x4b433b, roughness: 0.55, metalness: 0.65 });
    const copper = new Mat({ color: 0x4eb89a, roughness: 0.45, metalness: 0.35 });
    const gold = new Mat({ color: 0xf59e0b, roughness: 0.25, metalness: 0.85 });
    const flame = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const orangeBridge = new Mat({ color: 0xc0392b, roughness: 0.48, metalness: 0.42 });
    const slate = new Mat({ color: 0x26323f, roughness: 0.55, metalness: 0.35 });
    const glass = new Mat({ color: 0x93c5fd, map: facadeTex, roughness: 0.16, metalness: 0.72 });
    const darkGlass = new Mat({ color: 0x1e293b, roughness: 0.15, metalness: 0.80 });
    const clockMat = new Mat({ color: 0xffffff, map: clockTex, roughness: 0.3, metalness: 0.1 });

    if (id === "eiffel") {
      // 4 Curved Sweeping Wrought-Iron Lattice Legs converging smoothly to the spire
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const legPts = [
          new THREE.Vector3(sx * 3.2 * s, 0, sz * 3.2 * s),
          new THREE.Vector3(sx * 2.15 * s, 3.6 * s, sz * 2.15 * s),
          new THREE.Vector3(sx * 1.25 * s, 7.2 * s, sz * 1.25 * s),
          new THREE.Vector3(sx * 0.48 * s, 12.8 * s, sz * 0.48 * s),
          new THREE.Vector3(sx * 0.22 * s, 16.5 * s, sz * 0.22 * s),
        ];
        addCurvedTube(THREE, g, legPts, 0.26 * s, iron, 18, 6);
        // Stone masonry foundation pier
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1 * s, 0.65 * s, 1.1 * s), stone);
        pier.position.set(sx * 3.2 * s, 0.32 * s, sz * 3.2 * s);
        g.add(pier);
      }
      // 4 Decorative Semicircular Base Arches between legs
      for (let side = 0; side < 4; side++) {
        const ang = (side * Math.PI) / 2;
        const archPts = [];
        for (let k = 0; k <= 10; k++) {
          const t = (k / 10) * Math.PI;
          const x = Math.cos(t) * 2.55 * s;
          const y = 0.8 * s + Math.sin(t) * 2.4 * s;
          const p = new THREE.Vector3(x, y, 2.55 * s);
          const rx = p.x * Math.cos(ang) - p.z * Math.sin(ang);
          const rz = p.x * Math.sin(ang) + p.z * Math.cos(ang);
          archPts.push(new THREE.Vector3(rx, p.y, rz));
        }
        addCurvedTube(THREE, g, archPts, 0.12 * s, iron, 12, 5);
      }
      // Horizontal Lattice Cross-Braces + 1st Floor, 2nd Floor & Top Observation Decks
      for (const [w, y, h] of [[4.8, 3.6, 0.55], [2.75, 7.2, 0.48], [1.1, 15.8, 0.72]]) {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(w * s, h * s, w * s), iron);
        deck.position.y = y * s;
        g.add(deck);
      }
      // Top cupola & tall broadcast antenna
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.18 * s, 2.6 * s, 8), iron);
      ant.position.y = 17.5 * s;
      g.add(ant);
    } else if (id === "liberty") {
      // 11-Point Star Fort Wood Base + Tiered Neoclassical Granite Pedestal
      const fort = new THREE.Mesh(new THREE.CylinderGeometry(3.2 * s, 3.6 * s, 1.4 * s, 11), stone);
      fort.position.y = 0.7 * s;
      g.add(fort);
      const ped = new THREE.Mesh(new THREE.BoxGeometry(3.2 * s, 4.4 * s, 3.2 * s), stone);
      ped.position.y = 3.6 * s;
      g.add(ped);
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(3.65 * s, 0.48 * s, 3.65 * s), stone);
      cornice.position.y = 5.9 * s;
      g.add(cornice);

      // Sculpted Draped Oxidized-Copper Robe (LatheGeometry)
      if (THREE.LatheGeometry && THREE.Vector2) {
        const pts = [
          new THREE.Vector2(1.25 * s, 0),
          new THREE.Vector2(1.05 * s, 1.8 * s),
          new THREE.Vector2(0.88 * s, 3.6 * s),
          new THREE.Vector2(0.72 * s, 5.2 * s),
          new THREE.Vector2(0.86 * s, 6.2 * s),
          new THREE.Vector2(0.45 * s, 6.8 * s),
        ];
        const robe = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), copper);
        robe.position.y = 6.1 * s;
        g.add(robe);
      } else {
        const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.65 * s, 1.2 * s, 6.6 * s, 14), copper);
        robe.position.y = 9.4 * s;
        g.add(robe);
      }

      // Sculpted Head + 7-Spike Radiant Crown
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.62 * s, 14, 12), copper);
      head.position.y = 13.4 * s;
      g.add(head);
      for (let k = -3; k <= 3; k++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07 * s, 0.85 * s, 5), copper);
        const ang = k * 0.36;
        spike.position.set(Math.sin(ang) * 0.72 * s, 13.85 * s + Math.cos(ang) * 0.32 * s, 0.15 * s);
        spike.rotation.z = -ang;
        g.add(spike);
      }

      // Raised Right Arm + Golden Flame Torch & Left Arm Holding Tablet
      const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.26 * s, 3.8 * s, 8), copper);
      armR.position.set(1.05 * s, 14.3 * s, 0);
      armR.rotation.z = -0.18;
      g.add(armR);
      const torchCup = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.22 * s, 0.65 * s, 10), gold);
      torchCup.position.set(1.42 * s, 16.3 * s, 0);
      g.add(torchCup);
      const torchFlame = new THREE.Mesh(new THREE.ConeGeometry(0.32 * s, 0.95 * s, 8), flame);
      torchFlame.position.set(1.42 * s, 17.05 * s, 0);
      g.add(torchFlame);
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.35 * s, 1.35 * s, 0.95 * s), copper);
      tablet.position.set(-0.92 * s, 11.4 * s, 0.38 * s);
      tablet.rotation.z = 0.22;
      g.add(tablet);
    } else if (id === "burj") {
      // Authentic Y-Shaped 3-Wing Spiraling Setbacks (Burj Khalifa)
      const tiers = 16;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * s, 1.25 * s, 21.5 * s, 12), glass);
      core.position.y = 10.75 * s;
      g.add(core);
      for (let t = 0; t < tiers; t++) {
        const wingIdx = t % 3;
        const ang = (wingIdx * Math.PI * 2) / 3;
        const h = (20.0 - t * 1.05) * s;
        const rad = (0.82 - t * 0.032) * s;
        const dist = (1.55 - t * 0.075) * s;
        const wing = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.86, rad, h, 10), glass);
        wing.position.set(Math.cos(ang) * dist, h * 0.5, Math.sin(ang) * dist);
        g.add(wing);
      }
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.22 * s, 5.5 * s, 8), marble);
      spire.position.y = 24.0 * s;
      g.add(spire);
    } else if (id === "tajmahal") {
      // Raised White Marble Plinth + Reflective Forecourt Steps
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.8 * s, 1.15 * s, 8.8 * s), marble);
      plinth.position.y = 0.575 * s;
      g.add(plinth);
      // Chamfered Main Mausoleum with Recessed Grand Pishtaq Arch
      const main = new THREE.Mesh(new THREE.BoxGeometry(4.8 * s, 3.6 * s, 4.8 * s), marble);
      main.position.y = 2.95 * s;
      g.add(main);
      for (let side = 0; side < 4; side++) {
        const ang = (side * Math.PI) / 2;
        const arch = new THREE.Mesh(new THREE.BoxGeometry(1.7 * s, 2.55 * s, 0.18 * s), darkGlass);
        arch.position.set(Math.sin(ang) * 2.38 * s, 2.65 * s, Math.cos(ang) * 2.38 * s);
        arch.rotation.y = ang;
        g.add(arch);
      }
      // Sculpted Onion Dome (LatheGeometry) + 4 Corner Chhatri Cupolas + Golden Lotus Finial
      if (THREE.LatheGeometry && THREE.Vector2) {
        const dPts = [
          new THREE.Vector2(1.45 * s, 0),
          new THREE.Vector2(1.55 * s, 0.7 * s),
          new THREE.Vector2(1.92 * s, 1.6 * s),
          new THREE.Vector2(1.62 * s, 2.55 * s),
          new THREE.Vector2(0.82 * s, 3.25 * s),
          new THREE.Vector2(0.05 * s, 3.75 * s),
        ];
        const dome = new THREE.Mesh(new THREE.LatheGeometry(dPts, 20), marble);
        dome.position.y = 4.75 * s;
        g.add(dome);
      } else {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.85 * s, 18, 14), marble);
        dome.position.y = 5.6 * s;
        g.add(dome);
      }
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.12 * s, 1.15 * s, 8), gold);
      finial.position.y = 8.95 * s;
      g.add(finial);
      // 4 Tall Tapered Corner Minarets with 3 Balconies & Cupola Roofs
      for (const [mx, mz] of [[-3.7, -3.7], [3.7, -3.7], [-3.7, 3.7], [3.7, 3.7]]) {
        const min = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.42 * s, 5.8 * s, 12), marble);
        min.position.set(mx * s, 4.05 * s, mz * s);
        g.add(min);
        for (const by of [2.8, 4.4, 5.9]) {
          const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.48 * s, 0.42 * s, 0.18 * s, 12), marble);
          bal.position.set(mx * s, by * s, mz * s);
          g.add(bal);
        }
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32 * s, 10, 8), marble);
        cap.position.set(mx * s, 7.15 * s, mz * s);
        g.add(cap);
      }
    } else if (id === "goldengate") {
      // Twin Art-Deco International Orange Towers with 4 Horizontal Cross-Braces
      for (const tx of [-5.2, 5.2]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.6 * s, 1.6 * s, 3.2 * s), stone);
        pier.position.set(tx * s, 0.8 * s, 0);
        g.add(pier);
        for (const tz of [-1.05, 1.05]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.68 * s, 11.2 * s, 0.68 * s), orangeBridge);
          leg.position.set(tx * s, 6.2 * s, tz * s);
          g.add(leg);
        }
        for (const cy of [4.8, 7.0, 9.2, 11.2]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.55 * s, 0.58 * s, 2.3 * s), orangeBridge);
          strut.position.set(tx * s, cy * s, 0);
          g.add(strut);
        }
      }
      // 6-Lane Suspension Roadway Deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(18.5 * s, 0.48 * s, 2.15 * s), slate);
      deck.position.y = 3.2 * s;
      g.add(deck);
      const truss = new THREE.Mesh(new THREE.BoxGeometry(18.5 * s, 0.35 * s, 2.25 * s), orangeBridge);
      truss.position.y = 2.85 * s;
      g.add(truss);
      // True Parabolic Catenary Main Suspension Cables + Vertical Suspender Ropes
      for (const cz of [-1.05, 1.05]) {
        const mainSpanPts = [];
        for (let k = 0; k <= 16; k++) {
          const u = (k / 16) * 2 - 1;
          const x = u * 5.2 * s;
          const y = (3.65 + u * u * 7.8) * s;
          mainSpanPts.push(new THREE.Vector3(x, y, cz * s));
          if (k > 0 && k < 16 && k % 2 === 0) {
            const ropeH = y - 3.2 * s;
            const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.03 * s, ropeH, 5), orangeBridge);
            rope.position.set(x, 3.2 * s + ropeH * 0.5, cz * s);
            g.add(rope);
          }
        }
        addCurvedTube(THREE, g, mainSpanPts, 0.14 * s, orangeBridge, 20, 6);
        // Side anchor cables
        addCurvedTube(THREE, g, [
          new THREE.Vector3(-9.2 * s, 3.2 * s, cz * s),
          new THREE.Vector3(-7.2 * s, 6.2 * s, cz * s),
          new THREE.Vector3(-5.2 * s, 11.45 * s, cz * s),
        ], 0.14 * s, orangeBridge, 10, 6);
        addCurvedTube(THREE, g, [
          new THREE.Vector3(5.2 * s, 11.45 * s, cz * s),
          new THREE.Vector3(7.2 * s, 6.2 * s, cz * s),
          new THREE.Vector3(9.2 * s, 3.2 * s, cz * s),
        ], 0.14 * s, orangeBridge, 10, 6);
      }
    } else if (id === "pyramid") {
      // Great Pyramid of Giza: Stepped Textured Limestone Courses + Polished White Capstone
      const courses = 14;
      for (let c = 0; c < courses; c++) {
        const t = c / courses;
        const w = (10.5 * (1 - t * 0.92)) * s;
        const h = 0.55 * s;
        const tier = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), c >= courses - 2 ? stone : sand);
        tier.position.y = (c + 0.5) * h;
        g.add(tier);
      }
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95 * s, 1.05 * s, 4), marble);
      cap.rotation.y = Math.PI / 4;
      cap.position.y = courses * 0.55 * s + 0.52 * s;
      g.add(cap);
    } else if (id === "opera") {
      // Sydney Opera House: Stepped Concrete Harbour Podium + Overlapping Curved Sail Vaults
      const podium = new THREE.Mesh(new THREE.BoxGeometry(10.2 * s, 1.1 * s, 6.8 * s), stone);
      podium.position.y = 0.55 * s;
      g.add(podium);
      const shells = [
        [-3.0, 1.1, -1.2, 2.2, 3.8, 0.28],
        [-0.8, 1.1, -1.0, 2.6, 4.6, 0.22],
        [1.8, 1.1, -0.8, 2.1, 3.4, 0.30],
        [-2.2, 1.1, 1.5, 1.9, 3.2, -0.25],
        [0.4, 1.1, 1.6, 2.3, 4.1, -0.20],
        [2.8, 1.1, 1.5, 1.7, 2.8, -0.28],
      ];
      for (const [sx, sy, sz, rad, h, tilt] of shells) {
        const sail = new THREE.Mesh(new THREE.SphereGeometry(rad * s, 14, 12, 0, Math.PI, 0, Math.PI * 0.55), marble);
        sail.scale.set(0.68, h / rad, 1.0);
        sail.position.set(sx * s, sy * s, sz * s);
        sail.rotation.z = tilt;
        g.add(sail);
        const win = new THREE.Mesh(new THREE.CircleGeometry ? new THREE.CircleGeometry(rad * 0.62 * s, 10) : new THREE.BoxGeometry(rad * s, h * 0.5 * s, 0.1 * s), darkGlass);
        win.position.set(sx * s, (sy + 0.85) * s, (sz + rad * 0.2) * s);
        g.add(win);
      }
    } else if (id === "bigben") {
      // Elizabeth Tower (Big Ben): Gothic Limestone Shaft, 4 Illuminated Roman-Numeral Clock Faces & Slate Spire
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.6 * s, 10.2 * s, 2.6 * s), sand);
      shaft.position.y = 5.1 * s;
      g.add(shaft);
      // Corner Gothic masonry buttresses
      for (const [bx, bz] of [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.28 * s, 12.6 * s, 0.28 * s), stone);
        rib.position.set(bx * s, 6.3 * s, bz * s);
        g.add(rib);
      }
      // Clock Room with 4 Real Roman-Numeral Clock Faces!
      const clockBox = new THREE.Mesh(
        new THREE.BoxGeometry(2.95 * s, 2.85 * s, 2.95 * s),
        [clockMat, clockMat, slate, slate, clockMat, clockMat]
      );
      clockBox.position.y = 11.45 * s;
      g.add(clockBox);
      // Belfry Lantern + Steep Dark-Slate Faceted Spire + Gold Finial
      const belfry = new THREE.Mesh(new THREE.BoxGeometry(2.25 * s, 1.35 * s, 2.25 * s), stone);
      belfry.position.y = 13.55 * s;
      g.add(belfry);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.75 * s, 4.4 * s, 4), slate);
      spire.rotation.y = Math.PI / 4;
      spire.position.y = 16.4 * s;
      g.add(spire);
      const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.08 * s, 1.1 * s, 6), gold);
      cross.position.y = 19.0 * s;
      g.add(cross);
    } else if (id === "empire") {
      for (const [w, d, y, h] of [[4.8, 4.2, 1.5, 3.0], [3.6, 3.2, 5.5, 5.2], [2.4, 2.2, 10.6, 5.2], [1.4, 1.4, 14.5, 2.6]]) {
        const tier = new THREE.Mesh(new THREE.BoxGeometry(w * s, h * s, d * s), [glass, glass, stone, stone, glass, glass]);
        tier.position.y = y * s;
        g.add(tier);
      }
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.42 * s, 4.8 * s, 10), marble);
      mast.position.y = 18.2 * s;
      g.add(mast);
    } else if (id === "colosseum") {
      for (let t = 0; t < 3; t++) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.6 * s, 4.8 * s, 1.45 * s, 24, 1, true), stone);
        ring.position.y = (0.75 + t * 1.48) * s;
        g.add(ring);
      }
    } else if (id === "pisa") {
      const tower = new THREE.Group();
      tower.rotation.z = 0.10;
      for (let t = 0; t < 7; t++) {
        const tier = new THREE.Mesh(new THREE.CylinderGeometry(1.45 * s, 1.48 * s, 1.35 * s, 18), marble);
        tier.position.y = (0.68 + t * 1.45) * s;
        tower.add(tier);
      }
      g.add(tower);
    } else if (id === "tokyotower") {
      const redTower = new THREE.Mesh(new THREE.ConeGeometry(2.8 * s, 14.5 * s, 4), orangeBridge);
      redTower.rotation.y = Math.PI / 4;
      redTower.position.y = 7.25 * s;
      g.add(redTower);
      const obs = new THREE.Mesh(new THREE.BoxGeometry(2.6 * s, 1.1 * s, 2.6 * s), marble);
      obs.position.y = 6.2 * s;
      g.add(obs);
    } else if (id === "seoultower" || id === "cntower") {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * s, 0.92 * s, 14.0 * s, 14), marble);
      shaft.position.y = 7.0 * s;
      g.add(shaft);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.95 * s, 1.65 * s, 1.45 * s, 18), glass);
      pod.position.y = 11.2 * s;
      g.add(pod);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.25 * s, 4.2 * s, 8), marble);
      ant.position.y = 16.0 * s;
      g.add(ant);
    } else if (id === "christ") {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(2.6 * s, 3.0 * s, 2.6 * s), stone);
      ped.position.y = 1.5 * s;
      g.add(ped);
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.7 * s, 1.25 * s, 7.6 * s, 12), marble);
      robe.position.y = 6.8 * s;
      g.add(robe);
      const arms = new THREE.Mesh(new THREE.BoxGeometry(8.2 * s, 0.78 * s, 0.78 * s), marble);
      arms.position.y = 9.4 * s;
      g.add(arms);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.68 * s, 12, 10), marble);
      head.position.y = 11.2 * s;
      g.add(head);
    } else if (id === "parthenon" || id === "brandenburg") {
      const base = new THREE.Mesh(new THREE.BoxGeometry(8.2 * s, 1.1 * s, 4.6 * s), marble);
      base.position.y = 0.55 * s;
      g.add(base);
      for (let i = -3; i <= 3; i++) {
        for (const cz of [-1.7, 1.7]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.30 * s, 3.8 * s, 10), marble);
          col.position.set(i * 1.12 * s, 3.0 * s, cz * s);
          g.add(col);
        }
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(8.6 * s, 1.0 * s, 5.0 * s), marble);
      roof.position.y = 5.4 * s;
      g.add(roof);
    } else {
      // Chichen Itza El Castillo stepped Mayan pyramid
      for (let t = 0; t < 9; t++) {
        const w = (8.8 - t * 0.78) * s;
        const step = new THREE.Mesh(new THREE.BoxGeometry(w, 0.65 * s, w), sand);
        step.position.y = (0.32 + t * 0.65) * s;
        g.add(step);
      }
      const temple = new THREE.Mesh(new THREE.BoxGeometry(2.1 * s, 1.45 * s, 2.1 * s), stone);
      temple.position.y = 6.5 * s;
      g.add(temple);
    }

    return g;
  }

  DS.buildLandmarkMesh = buildLandmarkMesh;
})(window);
