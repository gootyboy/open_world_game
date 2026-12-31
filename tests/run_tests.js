#!/usr/bin/env node
/**
 * tests/run_tests.js
 * Automated Simulation & Static Verification Test Suite for Diamond Square Open World Game.
 * Run: node "/Volumes/Samsung 990 1TB/projects/open_world_game/tests/run_tests.js"
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (err) {
    failed++;
    console.error(`  \x1b[31m✗\x1b[0m ${name}\n    ${err.stack || err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Minimal Three.js & Browser Sandbox Mock for Headless Simulation Tests
// ---------------------------------------------------------------------------
function createThreeMock() {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    clone() { return new Vec3(this.x, this.y, this.z); }
  }
  class Obj3D {
    constructor() {
      this.position = new Vec3();
      this.rotation = new Vec3();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.visible = true;
      this.userData = {};
    }
    add(...objs) { for (const o of objs) if (o) this.children.push(o); return this; }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); return this; }
    traverse(fn) { fn(this); for (const c of this.children) if (c.traverse) c.traverse(fn); }
    lookAt() {}
  }
  class Geo {
    constructor() { this._disposed = false; }
    dispose() { this._disposed = true; }
    rotateX() { return this; }
    rotateY() { return this; }
    rotateZ() { return this; }
    translate() { return this; }
  }
  class Mat {
    constructor(opts = {}) { Object.assign(this, opts); this.opacity = opts.opacity ?? 1; }
    dispose() {}
  }
  class Mesh extends Obj3D {
    constructor(geo, mat) { super(); this.geometry = geo || new Geo(); this.material = mat || new Mat(); }
  }
  return {
    Vector3: Vec3,
    Group: Obj3D,
    Scene: Obj3D,
    Object3D: Obj3D,
    Mesh,
    BoxGeometry: Geo,
    CylinderGeometry: Geo,
    ConeGeometry: Geo,
    SphereGeometry: Geo,
    PlaneGeometry: Geo,
    RingGeometry: Geo,
    TorusGeometry: Geo,
    DodecahedronGeometry: Geo,
    MeshLambertMaterial: Mat,
    MeshBasicMaterial: Mat,
    MeshStandardMaterial: Mat,
    MeshPhongMaterial: Mat,
    DoubleSide: 2,
    AdditiveBlending: 2,
    Color: class Color { constructor(c) { this.c = c; } },
  };
}

function createSandbox() {
  const store = new Map();
  const THREE = createThreeMock();
  const sandbox = {
    console,
    Math,
    Date,
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Float32Array,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int32Array,
    JSON,
    setTimeout: () => 1,
    clearTimeout: () => {},
    requestAnimationFrame: () => 1,
    THREE,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    location: { protocol: "file:" },
    document: {
      createElement: () => ({
        getContext: () => ({
          createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          createLinearGradient: () => ({ addColorStop: () => {} }),
          createRadialGradient: () => ({ addColorStop: () => {} }),
          closePath: () => {},
          putImageData: () => {},
          clearRect: () => {},
          fillRect: () => {},
          strokeRect: () => {},
          fillText: () => {},
          translate: () => {},
          rotate: () => {},
          setLineDash: () => {},
          beginPath: () => {},
          arc: () => {},
          fill: () => {},
          stroke: () => {},
          moveTo: () => {},
          lineTo: () => {},
          save: () => {},
          restore: () => {},
          drawImage: () => {},
        }),
        width: 0,
        height: 0,
        classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => true },
        addEventListener: () => {},
        querySelectorAll: () => [],
        appendChild: () => {},
      }),
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  return sandbox;
}

function loadScript(sandbox, relPath) {
  const full = path.join(ROOT, relPath);
  const code = fs.readFileSync(full, "utf8");
  vm.runInContext(code, sandbox, { filename: relPath });
}

// ===========================================================================
// 1. STATIC INTEGRITY & CONFIG TESTS
// ===========================================================================
console.log("\n[1] Static Integrity & Config");

test("config/game_config.json is valid JSON with all required sections", () => {
  const raw = fs.readFileSync(path.join(ROOT, "config/game_config.json"), "utf8");
  const cfg = JSON.parse(raw);
  for (const key of ["speeds", "armorHp", "war", "coins", "shop"]) {
    assert(cfg[key], `Missing top-level config key: ${key}`);
  }
  assert(cfg.shop.length >= 10, `Expected >= 10 shop items, got ${cfg.shop.length}`);
  assert.strictEqual(cfg.war.carrierLengthToJetRatio, 8.2);
  assert.strictEqual(cfg.war.carrierWidthToJetRatio, 2.4);
});

test("Every HTML, CSS, and JS file is strictly <= 1,000 lines", () => {
  const files = [
    "index.html",
    "styles.css",
    "home.css",
    ...fs.readdirSync(path.join(ROOT, "js")).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`),
  ];
  for (const rel of files) {
    const lines = fs.readFileSync(path.join(ROOT, rel), "utf8").split("\n").length;
    assert(lines <= 1000, `${rel} has ${lines} lines (limit 1,000)`);
  }
});

test("All JS files pass node --check syntax verification", () => {
  const jsFiles = fs.readdirSync(path.join(ROOT, "js")).filter((f) => f.endsWith(".js"));
  for (const f of jsFiles) {
    execFileSync(process.execPath, ["--check", path.join(ROOT, "js", f)]);
  }
});

test("All local <script src> references in index.html exist on disk", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const matches = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
  const localScripts = matches.filter((s) => !s.startsWith("http"));
  assert(localScripts.length >= 25, `Expected >= 25 local scripts, got ${localScripts.length}`);
  for (const s of localScripts) {
    assert(fs.existsSync(path.join(ROOT, s)), `Missing script file: ${s}`);
  }
});

// ===========================================================================
// 2. CORE DIAMOND-SQUARE & REAL WORLD CHUNK STITCHING
// ===========================================================================
console.log("\n[2] Core Diamond-Square & Real World Earth");

const sb = createSandbox();
loadScript(sb, "js/game_config.js");
loadScript(sb, "js/pbr_textures.js");
loadScript(sb, "js/core_algorithm.js");
loadScript(sb, "js/biomes.js");
loadScript(sb, "js/real_world_biome.js");
loadScript(sb, "js/world_minimap.js");
loadScript(sb, "js/boat_models.js");
loadScript(sb, "js/military_vehicles.js");
loadScript(sb, "js/seaports_boats.js");
loadScript(sb, "js/war_overlays.js");
loadScript(sb, "js/war_zones.js");
loadScript(sb, "js/war_objectives.js");
loadScript(sb, "js/warships.js");
loadScript(sb, "js/war_airbase_ai.js");
loadScript(sb, "js/world_cities.js");
loadScript(sb, "js/world_landmarks_meshes.js");
loadScript(sb, "js/world_landmarks.js");
loadScript(sb, "js/vehicle_shop.js");

const DS = sb.DiamondSquare;

test("DS.CONFIG matches config/game_config.json values", () => {
  const diskCfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config/game_config.json"), "utf8"));
  assert.strictEqual(DS.CONFIG.speeds.hyper_fighter.maxMphReal, diskCfg.speeds.hyper_fighter.maxMphReal);
  assert.strictEqual(DS.CONFIG.coins.enemyCarrier, diskCfg.coins.enemyCarrier);
  assert.strictEqual(DS.CONFIG.coins.carrierWarJet, diskCfg.coins.carrierWarJet);
  assert.strictEqual(DS.CONFIG.shop.length, diskCfg.shop.length);
});

test("coreDiamondSquare produces valid normalized 17x17 heightmap", () => {
  const hm = DS.coreDiamondSquare(17, 0.55);
  assert.strictEqual(hm.length, 17);
  assert.strictEqual(hm[0].length, 17);
  for (let r = 0; r < 17; r++) {
    for (let c = 0; c < 17; c++) {
      const v = hm[r][c];
      assert(Number.isFinite(v) && v >= 0 && v <= 1, `Out of range value ${v}`);
    }
  }
});

test("Real World Earth chunks stitch seamlessly across neighbors & Date Line", () => {
  const rw = DS.REAL_WORLD_BIOME;
  rw._ensureBaked();
  const c0 = rw.generateChunkHeightMap(17, 0, 32);
  const c1 = rw.generateChunkHeightMap(17, 1, 32);
  const cLast = rw.generateChunkHeightMap(17, rw.worldChunksX - 1, 32);

  let maxNeighborDiff = 0;
  let maxDateLineDiff = 0;
  for (let r = 0; r < 17; r++) {
    maxNeighborDiff = Math.max(maxNeighborDiff, Math.abs(c0[r][16] - c1[r][0]));
    maxDateLineDiff = Math.max(maxDateLineDiff, Math.abs(cLast[r][16] - c0[r][0]));
  }
  assert(maxNeighborDiff < 1e-6, `Neighbor seam diff too high: ${maxNeighborDiff}`);
  assert(maxDateLineDiff < 1e-6, `Date Line seam diff too high: ${maxDateLineDiff}`);
});

// ===========================================================================
// 3. SEAPORTS, BOATS, SUBMARINES, CITIES & LANDMARKS
// ===========================================================================
console.log("\n[3] Seaports, Submarines, Cities & Landmarks");

test("Global Seaports (28), Cities (42), and Landmarks (18) catalogs loaded", () => {
  assert(DS.GLOBAL_SEAPORTS.length >= 25, `Seaports: ${DS.GLOBAL_SEAPORTS.length}`);
  assert(DS.GLOBAL_CITIES.length >= 35, `Cities: ${DS.GLOBAL_CITIES.length}`);
  assert.strictEqual(DS.GLOBAL_LANDMARKS.length, 18, `Landmarks: ${DS.GLOBAL_LANDMARKS.length}`);
});

test("Submarine3D supports diving with config maxDiveDepth and military armor", () => {
  const scene = new sb.THREE.Scene();
  const sub = new DS.Submarine3D(scene, 1, null);
  assert.strictEqual(sub.canDive, true);
  assert.strictEqual(sub.isWatercraft, true);
  assert.strictEqual(sub.isMilitary, true);
  assert.strictEqual(sub.maxArmorHp, DS.CONFIG.armorHp.submarine);
  assert.strictEqual(DS.CONFIG.speeds.submarine.maxDiveDepth, 14.0);
});

test("Eiffel Tower takes 5 HP blast damage, topples, and persists in destroyedLandmarkKeys", () => {
  const scene = new sb.THREE.Scene();
  const lmMgr = new DS.WorldLandmarkManager3D(scene);
  const eiffelDef = DS.GLOBAL_LANDMARKS.find((l) => l[0] === "eiffel");
  assert(eiffelDef, "Eiffel Tower definition missing");

  const tileSpan = 64;
  const p = DS.REAL_WORLD_BIOME.lonLatToWorldXZ(eiffelDef[1], eiffelDef[2], tileSpan);
  let alertMsg = "";
  const mockView = {
    _tileSpan: tileSpan,
    _isActiveInfinite: true,
    _heightData: { biomeObj: DS.REAL_WORLD_BIOME },
    sampleWorldHeight: () => 2.0,
    warZones: {
      _spawnExplosion: () => {},
      onWarAlert: (a) => { alertMsg = a.text || ""; },
    },
  };

  lmMgr.update(0.016, { x: p.wx, z: p.wz }, mockView);
  const rec = [...lmMgr.landmarks.values()].find((l) => l.id === "eiffel");
  assert(rec, "Eiffel Tower did not spawn near Paris");
  assert.strictEqual(rec.toppling, false);

  for (let i = 0; i < 5; i++) {
    lmMgr.damageLandmarksInBlast(rec.x, rec.z, 10, mockView);
  }
  assert.strictEqual(rec.toppling, true);
  assert(lmMgr.destroyedLandmarkKeys.has("eiffel"), "Not persisted in destroyedLandmarkKeys");
  assert(alertMsg.includes("Eiffel Tower"), `Expected alert mentioning Eiffel Tower, got: ${alertMsg}`);

  // Simulate falling animation to 90 degrees and debris shatter
  for (let i = 0; i < 120; i++) lmMgr.update(0.05, { x: p.wx, z: p.wz }, mockView);
  assert.strictEqual(lmMgr.toppling.length, 0, "Eiffel Tower should finish toppling & shattering");
  assert(!lmMgr.landmarks.has(rec.key), "Shattered Eiffel Tower mesh should be removed");
});

// ===========================================================================
// 4. WAR ZONES, WARSHIPS, CARRIER AIR AI & COIN REWARDS
// ===========================================================================
console.log("\n[4] War Zones, Warships & Carrier Air AI");

test("2-country war & Full World War state, 5x calmer multiplier, and exact country match", () => {
  const scene = new sb.THREE.Scene();
  const wz = new DS.WarZoneManager(scene);
  wz.setEnabled(true);
  const usa = wz.findCountryBoxAtLonLat(-74.0, 40.7);
  const canada = wz.findCountryBoxAtLonLat(-75.7, 56.0);
  assert(usa && canada && usa[0] !== canada[0], "USA and Canada country boxes should resolve");
  const war = wz.forceStartWar(usa, canada);
  assert(war && !war.isFullWorldWar);
  assert(wz.getWarAtLonLat(-74.0, 40.7), "NYC should be inside USA-Canada war zone");
  assert.strictEqual(DS.CONFIG.war.twoCountryCalmMultiplier, 5.0);

  const fww = wz.forceFullWorldWar();
  assert(fww && fww.isFullWorldWar);
});

test("Aircraft Carrier is realistically scaled relative to Naval War Jets (8.2x len, 2.4x width)", () => {
  const scene = new sb.THREE.Scene();
  const wsMgr = new DS.WarshipManager3D(scene);
  const airAI = new DS.WarAirbaseAI(scene);
  const pScale = 0.1575;
  const jetScale = Math.max(0.35, Math.min(1.05, pScale * 2.2));
  const jetLen = 3.8 * jetScale;
  const jetSpan = 4.4 * jetScale;
  const carrier = wsMgr._buildCarrierMesh(jetScale);

  const lenRatio = carrier.deckLen / jetLen;
  const widRatio = carrier.deckWid / jetSpan;
  assert(Math.abs(lenRatio - 8.2) < 0.05, `Unexpected carrier/jet length ratio: ${lenRatio.toFixed(2)}`);
  assert(Math.abs(widRatio - 2.4) < 0.05, `Unexpected carrier/jet width ratio: ${widRatio.toFixed(2)}`);
  assert(airAI, "WarAirbaseAI instantiated");
});

test("Destroying Enemy Destroyer (+300), Aircraft Carrier (+600), and Carrier War Jet (+150) awards exact coins", () => {
  const scene = new sb.THREE.Scene();
  const wsMgr = new DS.WarshipManager3D(scene);
  const airAI = new DS.WarAirbaseAI(scene);
  DS.coins.balance = 0;
  const mockView = { warZones: { _spawnExplosion: () => {}, onWarAlert: () => {} } };

  const dObj = wsMgr._buildDestroyerMesh(0.4);
  const destroyer = {
    id: 1, kind: "destroyer", label: "Enemy Guided-Missile Destroyer", mesh: dObj.group, radar: dObj.radar,
    x: 10, y: 0, z: 10, yaw: 0, speed: 1, hp: 5, maxHp: 5,
    deckLen: dObj.deckLen, deckWid: dObj.deckWid, deckY: dObj.deckY, jetScale: 0.4, sinking: false, sinkTimer: 0,
  };
  wsMgr.warships.push(destroyer);
  for (let i = 0; i < 5; i++) wsMgr.hitWarship(destroyer, mockView);
  assert.strictEqual(DS.coins.balance, 300, `Expected 300 coins for Destroyer, got ${DS.coins.balance}`);

  const cObj = wsMgr._buildCarrierMesh(0.4);
  const carrier = {
    id: 2, kind: "carrier", label: "Enemy Aircraft Carrier", mesh: cObj.group, radar: cObj.radar,
    x: 40, y: 0, z: 40, yaw: 0, speed: 0.7, hp: 8, maxHp: 8,
    deckLen: cObj.deckLen, deckWid: cObj.deckWid, deckY: cObj.deckY, jetScale: 0.4, sinking: false, sinkTimer: 0,
  };
  wsMgr.warships.push(carrier);
  for (let i = 0; i < 8; i++) wsMgr.hitWarship(carrier, mockView);
  assert.strictEqual(DS.coins.balance, 900, `Expected 900 total coins (+600 Carrier), got ${DS.coins.balance}`);

  airAI._spawnJetOnCarrier(carrier);
  const jet = airAI.jets[0];
  assert.strictEqual(jet.state, "deck_ready");
  airAI.shootDownJet(jet, mockView);
  assert.strictEqual(DS.coins.balance, 1050, `Expected 1050 total coins (+150 Carrier Jet), got ${DS.coins.balance}`);
});

test("Carrier War Jet AI transitions deck_ready -> takeoff -> attack -> approach -> landing", () => {
  const scene = new sb.THREE.Scene();
  const wsMgr = new DS.WarshipManager3D(scene);
  const airAI = new DS.WarAirbaseAI(scene);
  const cObj = wsMgr._buildCarrierMesh(0.4);
  const carrier = {
    id: 99, kind: "carrier", label: "Enemy Aircraft Carrier", mesh: cObj.group, radar: cObj.radar,
    x: 0, y: 0, z: 0, yaw: 0, speed: 0.5, hp: 8, maxHp: 8,
    deckLen: cObj.deckLen, deckWid: cObj.deckWid, deckY: cObj.deckY, jetScale: 0.4, sinking: false, sinkTimer: 0,
  };
  wsMgr.warships.push(carrier);
  airAI._spawnJetOnCarrier(carrier);
  const jet = airAI.jets[0];
  const mockView = {
    warZones: { enabled: true, wars: [{ id: 1, isFullWorldWar: true }], _spawnExplosion: () => {}, _dropBombFromWarplane: () => {} },
    warships: wsMgr,
    airports: { airports: new Map() },
    _computePlayerScale: () => 0.1575,
  };

  const seenStates = new Set([jet.state]);
  for (let step = 0; step < 800; step++) {
    airAI.update(0.1, { x: 12, y: 4, z: 12 }, mockView);
    seenStates.add(jet.state);
    if (seenStates.size === 5) break;
  }
  for (const st of ["deck_ready", "takeoff", "attack", "approach", "landing"]) {
    assert(seenStates.has(st), `Carrier War Jet never reached state: ${st} (saw: ${[...seenStates].join(", ")})`);
  }
});

// ===========================================================================
// 5. COIN SHOP & VEHICLE INVENTORY
// ===========================================================================
console.log("\n[5] Coin Economy, City Foundations & Solid Collisions");

test("Data-driven city builds dense non-overlapping blocks with deep foundations on sloped terrain", () => {
  const scene = new sb.THREE.Scene();
  const cm = new DS.WorldCityManager3D(scene);
  const mockView = {
    _computePlayerScale: () => 0.16,
    sampleWorldHeight: (x, z) => 2.0 + Math.sin(x * 0.08) * 1.4 + Math.cos(z * 0.08) * 1.2,
    sampleFluidInfo: () => ({ inFluid: false }),
    airports: null,
  };
  const city = cm._buildCity(-74.01, 40.71, "New York City", 1, 0, 0, "city_nyc_test", mockView, 18.8, "mixed");
  assert(city && city.buildings.length >= 180, `Expected huge metropolis (>=180 buildings), got ${city ? city.buildings.length : 0}`);
  // Verify zero AABB overlaps between any pair of buildings
  for (let i = 0; i < city.buildings.length; i++) {
    for (let j = i + 1; j < city.buildings.length; j++) {
      const a = city.buildings[i];
      const b = city.buildings[j];
      const overlapX = Math.abs(a.x - b.x) < (a.halfW + b.halfW - 0.05);
      const overlapZ = Math.abs(a.z - b.z) < (a.halfD + b.halfD - 0.05);
      assert(!(overlapX && overlapZ), `Buildings ${a.key} and ${b.key} overlapped!`);
    }
  }
});

test("Solid collision engine pushes explorer out of buildings & landmarks cleanly", () => {
  sb.DiamondSquare.Terrain3DView = function () {};
  loadScript(sb, "js/world_collisions.js");
  const scene = new sb.THREE.Scene();
  const cm = new DS.WorldCityManager3D(scene);
  const b = { x: 10, z: 10, halfW: 2.0, halfD: 2.0, topY: 15, falling: false };
  cm.cities.set("c1", { x: 10, z: 10, boundRadius: 30, buildings: [b] });
  const fakeView = new sb.DiamondSquare.Terrain3DView();
  fakeView.cities = cm;
  const pos = new sb.THREE.Vector3(10.5, 1.0, 10.2);
  const collided = fakeView.resolveSolidCollisions(pos, 0.5);
  assert.strictEqual(collided, true, "Explorer inside building should trigger collision");
  const stillInside = Math.abs(pos.x - b.x) < (b.halfW + 0.49) && Math.abs(pos.z - b.z) < (b.halfD + 0.49);
  assert.strictEqual(stillInside, false, "Explorer should be pushed completely outside building wall");
});

test("Player Q free-fire weapon hits & collapses city skyscrapers", () => {
  loadScript(sb, "js/war_weapons.js");
  const scene = new sb.THREE.Scene();
  const wz = new DS.WarZoneManager(scene);
  const cm = new DS.WorldCityManager3D(scene);
  const b = { key: "b_shot", mesh: new sb.THREE.Group(), x: 0, y: 0, z: 18, halfW: 2.5, halfD: 2.5, topY: 16, hp: 2, falling: false };
  cm.cities.set("c_shot", { x: 0, z: 18, boundRadius: 30, group: new sb.THREE.Group(), buildings: [b] });
  const mockView = { cities: cm, landmarks: null, sampleWorldHeight: () => 0 };
  wz.firePlayerWeapon(0, 3, 0, 0, 0, 1, "tank", mockView);
  assert.strictEqual(b.hp, 1, "First Q shot should damage skyscraper from 2 HP -> 1 HP");
  wz.firePlayerWeapon(0, 3, 0, 0, 0, 1, "tank", mockView);
  assert.strictEqual(b.falling, true, "Second Q shot should collapse skyscraper!");
  assert(cm.destroyedBuildings.has("b_shot"), "Collapsed skyscraper should persist in destroyedBuildings");
});

test("Coin Shop blocks purchase when insufficient coins, succeeds when funded, and adds to Inventory", () => {
  DS.coins.balance = 0;
  DS.inventory.items = [];

  const failRes = DS.shop.buy("submarine");
  assert.strictEqual(failRes.ok, false, "Should reject submarine purchase with 0 coins");
  assert.strictEqual(DS.inventory.items.length, 0);

  DS.coins.add(5000, "Test Grant");
  const okRes = DS.shop.buy("submarine");
  assert.strictEqual(okRes.ok, true, "Should allow submarine purchase with 5,000 coins");
  assert.strictEqual(DS.coins.balance, 500, `Expected 500 remaining coins (5000 - 4500), got ${DS.coins.balance}`);
  assert.strictEqual(DS.inventory.items.length, 1);
  assert.strictEqual(DS.inventory.items[0].kind, "submarine");
  assert.strictEqual(DS.inventory.items[0].icon, "🤿");
  assert(DS.CONFIG.shop.length >= 19, `Expected >= 19 shop items, got ${DS.CONFIG.shop.length}`);
});

test("No vehicle exceeds 2,000 MPH cap, Player Carrier launches friendly jets, and Nuclear Bomb scorches continent", () => {
  // 1. Verify hard 2,000 MPH cap across all vehicles in DS.CONFIG.speeds
  for (const [k, v] of Object.entries(DS.CONFIG.speeds)) {
    if (v && typeof v === "object" && v.maxMphReal !== undefined) {
      assert(v.maxMphReal <= 2000, `${k} exceeds 2,000 MPH cap: ${v.maxMphReal}`);
    }
  }
  // 2. Verify Player Aircraft Carrier spawns friendly allied War Jets
  const scene = new sb.THREE.Scene();
  const carrierAc = new DS.PlayerCarrier3D(scene, 77, null);
  assert.strictEqual(carrierAc.isPlayerCarrier, true);
  assert.strictEqual(carrierAc.maxArmorHp, 8);
  const airAI = new DS.WarAirbaseAI(scene);
  airAI.update(0.1, { x: 0, y: 0, z: 0 }, {
    warZones: { enabled: true, wars: [] },
    airports: { aircraft: [carrierAc], airports: new Map() },
  });
  assert(airAI.jets.some((j) => j.isFriendly && j.homeRef === carrierAc), "Player Carrier should spawn friendly War Jet!");

  // 3. Verify Nuclear Bomb (50,000 coins) detonates, flattens ONLY that area, & respawns player if inside!
  loadScript(sb, "js/nuclear_bomb.js");
  const nukeMgr = new DS.NuclearBombManager(scene);
  DS.coins.balance = 50000;
  const buyNuke = DS.shop.buy("nuke");
  assert.strictEqual(buyNuke.ok, true);
  assert.strictEqual(DS.coins.balance, 0);
  assert.strictEqual(DS.inventory.removeOne("nuke"), true);
  const paris = DS.REAL_WORLD_BIOME.lonLatToWorldXZ(2.35, 48.86, 64);
  let respawned = false;
  const zone = nukeMgr.detonateAt(paris.wx, paris.wz, {
    _tileSpan: 64,
    _playerPos: new sb.THREE.Vector3(paris.wx, 2, paris.wz),
    sampleWorldHeight: () => 2.0,
    warZones: { onPlayerHit: () => { respawned = true; } },
  });
  assert(zone && zone.radiusDeg === 24.0, "Nuclear blast should have localized 24-degree radius");
  assert(nukeMgr.isLonLatWasteland(2.35, 48.86), "Paris should be a desolate wasteland");
  assert(!nukeMgr.isLonLatWasteland(139.69, 35.69), "Tokyo (outside blast area) must remain intact");
  const wzCheck = new DS.WarZoneManager(scene);
  const franceBox = wzCheck.findCountryBoxAtLonLat(2.35, 48.86);
  const usaBox = wzCheck.findCountryBoxAtLonLat(-98.0, 39.0);
  assert.strictEqual(wzCheck.forceStartWar(franceBox, usaBox), null, "Nuked country (France) must be blocked from wars!");
  assert.strictEqual(respawned, true, "Player inside blast zone must respawn at a safe airport");
  // Verify radiation drains player health inside wasteland & Hazmat Suit slows drain by 75%!
  nukeMgr.playerHealth = 100;
  nukeMgr.update(2.0, { x: paris.wx, z: paris.wz }, { _tileSpan: 64, playModeState: "playing" });
  const drainNoSuit = 100 - nukeMgr.playerHealth;
  assert(drainNoSuit >= 18, `Expected ~20 HP drain without suit, got ${drainNoSuit}`);
  DS.coins.balance = 8000;
  assert.strictEqual(DS.shop.buy("hazmat").ok, true, "Should be able to buy Hazmat Suit for 8,000 coins");
  const hpBefore = nukeMgr.playerHealth;
  nukeMgr.update(2.0, { x: paris.wx, z: paris.wz }, { _tileSpan: 64, playModeState: "playing" });
  const drainWithSuit = hpBefore - nukeMgr.playerHealth;
  assert(drainWithSuit > 0 && drainWithSuit < drainNoSuit * 0.4, `Hazmat Suit should slow radiation drain by 75% (got ${drainWithSuit} vs ${drainNoSuit})`);

  // 4. Verify renderFullMap draws all icons (Airports, Parking Lots, Helipads, Seaports, Landmarks) without throwing!
  loadScript(sb, "js/world_minimap_render.js");
  sb.innerWidth = 1280;
  sb.innerHeight = 720;
  sb.devicePixelRatio = 1;
  const fakeCanvas = sb.document.createElement("canvas");
  const mm = new DS.WorldMinimap(null, fakeCanvas, null);
  mm.renderFullMap(fakeCanvas, { airports: { destroyedHubKeys: new Set() }, landmarks: { destroyedLandmarkKeys: new Set() } }, 0, 0, 0, 64, { zoom: 1.0, centerU: 0.5, centerV: 0.5, nukeCursorLon: 2.35, nukeCursorLat: 48.86 });
  assert(mm._drawnMapIcons && mm._drawnMapIcons.length >= 50, `Expected >= 50 map icons drawn, got ${mm._drawnMapIcons ? mm._drawnMapIcons.length : 0}`);

  // 5. Verify Speedboat Call Here in Ocean spawns at valid finite Y (never NaN!) & WorldPersistence saves/restores wastelands!
  const spawner = new DS.WarVehicleSpawner(scene);
  const fakeAirports = { _nextId: 1, aircraft: [], destroyedHubKeys: new Set(["rw_ap_1"]), destroyedAircraftKeys: new Set(["ap_p1"]) };
  const fakeOceanView = {
    airports: fakeAirports,
    _playerPos: new sb.THREE.Vector3(10, 1.5, 10),
    _playerYaw: 0,
    sampleFluidInfo: () => ({ inFluid: true, fluidType: "water" }),
    sampleRenderedSurfaceY: () => 1.5,
  };
  const spawnedBoat = spawner.spawnVehicleForPlayer("speedboat", fakeOceanView);
  assert(spawnedBoat && Number.isFinite(spawnedBoat.root.position.y), `Speedboat in ocean must have finite Y, got ${spawnedBoat && spawnedBoat.root.position.y}`);
  let noticeMsg = "";
  DS.showWatercraftNotice = (m) => { noticeMsg = m; };
  const blockedBoat = spawner.spawnVehicleForPlayer("speedboat", {
    airports: fakeAirports,
    _playerPos: new sb.THREE.Vector3(10, 5.0, 10),
    _playerYaw: 0,
    sampleFluidInfo: () => ({ inFluid: false }),
    sampleRenderedSurfaceY: () => 5.0,
  });
  assert.strictEqual(blockedBoat, null, "Speedboat far inland must be blocked");
  assert.strictEqual(noticeMsg, "Must be on or next to water or seaport");

  loadScript(sb, "js/world_persistence.js");
  const mockSaveView = {
    nukes: nukeMgr,
    airports: fakeAirports,
    cities: { destroyedBuildings: new Set(["b_1"]) },
    landmarks: { destroyedLandmarkKeys: new Set(["eiffel"]) },
  };
  DS.worldPersistence.saveFromView(mockSaveView);
  const freshView = {
    nukes: { nukedZones: [], _nextId: 1 },
    airports: { destroyedHubKeys: new Set(), destroyedAircraftKeys: new Set() },
    cities: { destroyedBuildings: new Set() },
    landmarks: { destroyedLandmarkKeys: new Set() },
  };
  DS.worldPersistence.restoreIntoView(freshView);
  assert.strictEqual(freshView.nukes.nukedZones.length, nukeMgr.nukedZones.length, "Nuked wastelands must persist!");
  assert(freshView.airports.destroyedHubKeys.has("rw_ap_1"), "Destroyed hubs must persist!");
  assert(freshView.cities.destroyedBuildings.has("b_1"), "Destroyed buildings must persist!");
  assert(freshView.landmarks.destroyedLandmarkKeys.has("eiffel"), "Destroyed landmarks must persist!");
});

// Summary
console.log(`\n========================================`);
console.log(`Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
console.log(`========================================\n`);
process.exit(failed > 0 ? 1 : 0);
