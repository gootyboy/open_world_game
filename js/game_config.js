/**
 * game_config.js
 * Central editable game balance & physics config (synced with config/game_config.json).
 * - When served over HTTP/HTTPS, automatically fetches `config/game_config.json` so edits
 *   to the JSON file take effect live on reload!
 * - When opened directly via `file://`, uses the embedded defaults seamlessly with zero CORS errors.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  const DEFAULT_CONFIG = {
    speeds: {
      walk: 16.0,
      run: 32.0,
      car: { realWorld: 34.0, mix: 18.0, maxMphReal: 136, maxMphMix: 72 },
      airplane: { realWorld: 240.0, mix: 96.0, maxMphReal: 768, maxMphMix: 307 },
      helicopter: { realWorld: 58.0, mix: 26.0, maxMphReal: 160, maxMphMix: 73 },
      fighter: { realWorld: 390.0, mix: 155.0, maxMphReal: 1450, maxMphMix: 580 },
      hyper_fighter: { realWorld: 486.0, mix: 210.0, maxMphReal: 1800, maxMphMix: 780 },
      stealth_bomber: { realWorld: 540.0, mix: 235.0, maxMphReal: 2000, maxMphMix: 860 },
      plasma_jet: { realWorld: 540.0, mix: 245.0, maxMphReal: 2000, maxMphMix: 900 },
      alien_spaceship: { realWorld: 810.0, mix: 340.0, maxMphReal: 3000, maxMphMix: 1250 },
      tank: { realWorld: 24.0, mix: 14.0, maxMphReal: 96, maxMphMix: 56 },
      hyper_tank: { realWorld: 50.0, mix: 26.0, maxMphReal: 200, maxMphMix: 104 },
      mega_tank: { realWorld: 65.0, mix: 34.0, maxMphReal: 260, maxMphMix: 136 },
      railgun_tank: { realWorld: 90.0, mix: 46.0, maxMphReal: 360, maxMphMix: 185 },
      rad_rover: { realWorld: 112.0, mix: 56.0, maxMphReal: 450, maxMphMix: 225 },
      attack_heli: { realWorld: 92.0, mix: 42.0, maxMphReal: 260, maxMphMix: 120 },
      hyper_heli: { realWorld: 175.0, mix: 75.0, maxMphReal: 500, maxMphMix: 215 },
      speedboat: { realWorld: 30.0, mix: 18.0, maxMphReal: 95, maxMphMix: 58 },
      yacht: { realWorld: 21.0, mix: 13.0, maxMphReal: 65, maxMphMix: 42 },
      cargo_ship: { realWorld: 16.0, mix: 10.0, maxMphReal: 50, maxMphMix: 32 },
      patrol_boat: { realWorld: 36.0, mix: 22.0, maxMphReal: 115, maxMphMix: 70 },
      submarine: { realWorld: 24.0, mix: 15.0, maxMphReal: 75, maxMphMix: 48, maxDiveDepth: 14.0 },
      stealth_sub: { realWorld: 42.0, mix: 24.0, maxMphReal: 135, maxMphMix: 78, maxDiveDepth: 22.0 },
      destroyer_player: { realWorld: 33.0, mix: 20.0, maxMphReal: 105, maxMphMix: 64 },
      carrier_player: { realWorld: 25.0, mix: 15.0, maxMphReal: 80, maxMphMix: 48 },
    },
    armorHp: {
      fighter: 3,
      hyper_fighter: 5,
      stealth_bomber: 8,
      tank: 5,
      hyper_tank: 10,
      mega_tank: 18,
      attack_heli: 3,
      hyper_heli: 5,
      patrol_boat: 4,
      submarine: 4,
      stealth_sub: 8,
      destroyer_player: 8,
      carrier_player: 8,
      rad_rover: 50,
      plasma_jet: 35,
      railgun_tank: 60,
      alien_spaceship: 160,
      repairIntervalSec: 2.2,
    },
    war: {
      durationSec: 300,
      fullWorldWarDurationSec: 600,
      maxSimultaneousWars: 3,
      twoCountryCalmMultiplier: 5.0,
      fullWorldWarCost: 2500,
      enemyTankHp: 2,
      commandBaseHp: 5,
      supremeHqHp: 8,
      destroyerHp: 5,
      carrierHp: 8,
      landmarkHp: 5,
      buildingHp: 2,
      carrierLengthToJetRatio: 8.2,
      carrierWidthToJetRatio: 2.4,
    },
    coins: {
      enemyPlane: 100,
      carrierWarJet: 150,
      enemyTank: 75,
      enemyDestroyer: 300,
      enemyCarrier: 600,
      claimRareDrop: 50,
      warSurvival30s: 20,
      commandBaseHit: 25,
      commandBaseFinishWeapon: 375,
      commandBaseSabotageOnFoot: 1000,
      supremeHqFinishWeapon: 1300,
      supremeHqSabotageOnFoot: 2500,
    },
    shop: [
      { kind: "speedboat", label: "Speedboat (95 MPH)", category: "Sea", icon: "🚤", price: 1000 },
      { kind: "yacht", label: "Luxury Yacht (65 MPH)", category: "Sea", icon: "🛥️", price: 2000 },
      { kind: "cargo_ship", label: "Cargo Freighter (50 MPH)", category: "Sea", icon: "🚢", price: 3000 },
      { kind: "submarine", label: "Deep-Dive Submarine (75 MPH · 4 HP)", category: "Sea", icon: "🤿", price: 4500 },
      { kind: "patrol_boat", label: "Missile Patrol Boat (115 MPH · 4 HP)", category: "Sea", icon: "⚓", price: 6500 },
      { kind: "stealth_sub", label: "Nuclear Stealth Sub (135 MPH · 8 HP)", category: "Sea", icon: "🤿", price: 14000 },
      { kind: "destroyer_player", label: "Guided-Missile Destroyer (105 MPH · 8 HP)", category: "Sea", icon: "🚢", price: 22000 },
      { kind: "carrier_player", label: "Aircraft Carrier Warship (80 MPH · 8 HP · Own Jets)", category: "Sea", icon: "🛳️", price: 35000 },
      { kind: "car", label: "Sports Coupe (136 MPH)", category: "Land", icon: "🚗", price: 1200 },
      { kind: "tank", label: "Armored Battle Tank (96 MPH · 5 HP)", category: "Land", icon: "🛡️", price: 3500 },
      { kind: "hyper_tank", label: "Titan Battle Tank (200 MPH · 10 HP)", category: "Land", icon: "🛡️", price: 10000 },
      { kind: "mega_tank", label: "Goliath Siege Tank (260 MPH · 18 HP)", category: "Land", icon: "🛡️", price: 18000 },
      { kind: "helicopter", label: "Utility Helicopter (160 MPH)", category: "Air", icon: "🚁", price: 2500 },
      { kind: "attack_heli", label: "Stealth Attack Helicopter (260 MPH · 3 HP)", category: "Air", icon: "🚁", price: 5000 },
      { kind: "fighter", label: "Supersonic Fighter Jet (1,450 MPH · 3 HP)", category: "Air", icon: "✈️", price: 7500 },
      { kind: "hyper_heli", label: "Hyper Attack Copter (500 MPH · 5 HP)", category: "Air", icon: "🚁", price: 12000 },
      { kind: "hyper_fighter", label: "Hypersonic Jet (1,800 MPH · 5 HP)", category: "Air", icon: "✈️", price: 16000 },
      { kind: "stealth_bomber", label: "B-2 Stealth Bomber (2,000 MPH · 8 HP)", category: "Air", icon: "✈️", price: 28000 },
      { kind: "armor_tactical", label: "Tactical Kevlar Vest (3 HP On-Foot Armor)", category: "Armor", icon: "🦺", price: 2500 },
      { kind: "armor_exo", label: "Titanium Exo-Armor (5 HP On-Foot Armor)", category: "Armor", icon: "🛡️", price: 7500 },
      { kind: "medpack", label: "Field Medpack (+50% HP · Max 3 · H)", category: "Armor", icon: "🩹", price: 7500 },
      { kind: "hazmat", label: "Hazmat Radiation Suit (75% Slower Radiation)", category: "Armor", icon: "☣️", price: 8000 },
      { kind: "rad_away", label: "Rad-Away Pack (+100% HP & 5s Rad Immunity · Max 1 · G)", category: "Armor", icon: "💉", price: 17500 },
      { kind: "armor_juggernaut", label: "Juggernaut Power Suit (10 HP On-Foot Armor)", category: "Armor", icon: "🤖", price: 20000 },
      { kind: "armor_rad_exo", label: "Rad-Shield Exo Suit (5 HP Armor · 75% Slower Radiation)", category: "Armor", icon: "☣️", price: 20000 },
      { kind: "nuke", label: "Nuclear Bomb (Destroys Entire Area!)", category: "Special", icon: "☢️", price: 50000 },
      { kind: "mega_nuke", label: "Tsar Mega-Nuke (5× Bigger — Planetary Wasteland!)", category: "Special", icon: "☄️", price: 250000 },
      { kind: "kraken_bait", label: "Kraken Bait (Drop in Ocean to Lure Lv.2 Nuclear Abyssal Kraken!)", category: "Special", icon: "🥩", price: 20000 },
      { kind: "alien_beacon", label: "Alien Signal Beacon (Summon Lv.3 Alien Mothership!)", category: "Special", icon: "📡", price: 35000 },
      { kind: "antimatter_core", label: "Antimatter Core (2.5× Dmg · 2× HP · 2× Speed · +50 Regen Shield)", category: "Special", icon: "🟣", price: 120000 },
      { kind: "restore_place", label: "Restore Individual Place (1 Destroyed City/Landmark/Hub · Outside Wasteland)", category: "Restoration", icon: "🏗️", price: 5000 },
      { kind: "restore_nuke", label: "Restore Small Nuclear Wasteland (Land & Water Only — Not Places)", category: "Restoration", icon: "🌿", price: 15000 },
      { kind: "restore_mega_nuke", label: "Restore Tsar Mega-Wasteland (Land & Water Only — Not Places)", category: "Restoration", icon: "🌍", price: 60000 },
      { kind: "restore_earth", label: "Restore Entire Earth (Cleanse Planetary Supernova Wasteland & Rebuild All Places!)", category: "Restoration", icon: "🌎", price: 250000 },
      { kind: "world_peace", label: "World Peace (Ends All Wars on Earth Forever — Prohibits Starting Any More Wars)", category: "Restoration", icon: "🕊️", price: 100000 },
    ],
  };

  function deepMerge(target, src) {
    if (!src || typeof src !== "object") return target;
    for (const k of Object.keys(src)) {
      if (src[k] && typeof src[k] === "object" && !Array.isArray(src[k])) {
        target[k] = deepMerge(target[k] || {}, src[k]);
      } else {
        target[k] = src[k];
      }
    }
    return target;
  }

  DS.CONFIG = deepMerge({}, DEFAULT_CONFIG);

  // If served over HTTP/HTTPS, live-load config/game_config.json so user edits take effect immediately!
  if (typeof global.fetch === "function" && global.location && global.location.protocol !== "file:") {
    global
      .fetch("config/game_config.json", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json) deepMerge(DS.CONFIG, json);
      })
      .catch(() => {});
  }
})(window);
