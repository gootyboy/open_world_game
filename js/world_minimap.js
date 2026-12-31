/**
 * world_minimap.js
 * Detailed Corner Earth Minimap for "Real World?" mode:
 * - Shaded relief topography showing mountain ranges, deserts, rainforests, coastlines & ice caps
 * - Accurate country lookup (South Korea, North Korea, USA, Canada, India, Japan, UK, France, etc.)
 * - Live geographic landmark readout (Rocky Mountains, Himalayas, Andes, Alps, Sahara, Amazon, etc.)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  // Real-life major International Airports (actual coordinates worldwide — realistic hub distribution!)
  const GLOBAL_INTL_AIRPORTS = [
    // North & Central America
    [-73.78, 40.64, "JFK — New York International"], [-118.41, 33.94, "LAX — Los Angeles International"],
    [-87.90, 41.98, "ORD — Chicago O'Hare"], [-84.43, 33.64, "ATL — Atlanta International"],
    [-97.04, 32.90, "DFW — Dallas/Fort Worth"], [-80.29, 25.79, "MIA — Miami International"],
    [-122.31, 47.45, "SEA — Seattle-Tacoma"], [-122.38, 37.62, "SFO — San Francisco International"],
    [-104.67, 39.86, "DEN — Denver International"], [-149.99, 61.17, "ANC — Anchorage International"],
    [-157.92, 21.32, "HNL — Honolulu International (Hawaii)"], [-79.63, 43.68, "YYZ — Toronto Pearson"],
    [-123.18, 49.19, "YVR — Vancouver International"], [-73.74, 45.47, "YUL — Montreal-Trudeau"],
    [-99.07, 19.44, "MEX — Mexico City International"], [-86.87, 21.04, "CUN — Cancun International"],
    // South America
    [-46.47, -23.43, "GRU — Sao Paulo Guarulhos"], [-43.25, -22.81, "GIG — Rio de Janeiro"],
    [-58.54, -34.82, "EZE — Buenos Aires Ezeiza"], [-70.79, -33.39, "SCL — Santiago International"],
    [-77.11, -12.02, "LIM — Lima Jorge Chavez"], [-74.15, 4.70, "BOG — Bogota El Dorado"],
    // Europe
    [-0.45, 51.47, "LHR — London Heathrow"], [2.55, 49.01, "CDG — Paris Charles de Gaulle"],
    [8.56, 50.03, "FRA — Frankfurt International"], [4.76, 52.31, "AMS — Amsterdam Schiphol"],
    [-3.56, 40.47, "MAD — Madrid Barajas"], [12.24, 41.80, "FCO — Rome Fiumicino"],
    [8.55, 47.46, "ZRH — Zurich Airport"], [28.75, 41.26, "IST — Istanbul Airport"],
    [23.94, 37.94, "ATH — Athens International"], [-9.13, 38.77, "LIS — Lisbon Airport"],
    [-6.27, 53.42, "DUB — Dublin Airport"], [-22.62, 63.99, "KEF — Reykjavik Keflavik (Iceland)"],
    [17.92, 59.65, "ARN — Stockholm Arlanda"], [24.96, 60.32, "HEL — Helsinki Airport"],
    [20.97, 52.17, "WAW — Warsaw Chopin"], [37.41, 55.97, "SVO — Moscow Sheremetyevo"],
    [30.89, 50.34, "KBP — Kyiv Boryspil"],
    // Middle East & Africa
    [55.36, 25.25, "DXB — Dubai International"], [51.61, 25.27, "DOH — Doha Hamad"],
    [46.70, 24.96, "RUH — Riyadh King Khalid"], [34.89, 32.01, "TLV — Tel Aviv Ben Gurion"],
    [31.41, 30.12, "CAI — Cairo International"], [-7.59, 33.37, "CMN — Casablanca Mohammed V"],
    [3.32, 6.58, "LOS — Lagos Murtala Muhammed"], [38.80, 8.98, "ADD — Addis Ababa Bole"],
    [36.93, -1.32, "NBO — Nairobi Jomo Kenyatta"], [28.24, -26.14, "JNB — Johannesburg O.R. Tambo"],
    [18.60, -33.97, "CPT — Cape Town International"], [47.48, -18.80, "TNR — Antananarivo Ivato"],
    // Asia
    [77.10, 28.56, "DEL — New Delhi Indira Gandhi"], [72.87, 19.09, "BOM — Mumbai Chhatrapati Shivaji"],
    [77.71, 13.20, "BLR — Bengaluru Kempegowda"], [85.36, 27.70, "KTM — Kathmandu Tribhuvan"],
    [79.88, 7.18, "CMB — Colombo Bandaranaike"], [67.16, 24.91, "KHI — Karachi Jinnah"],
    [77.04, 43.35, "ALA — Almaty International"], [82.65, 55.01, "OVB — Novosibirsk Tolmachevo"],
    [132.15, 43.40, "VVO — Vladivostok International"], [116.60, 40.08, "PEK — Beijing Capital"],
    [121.81, 31.14, "PVG — Shanghai Pudong"], [113.91, 22.31, "HKG — Hong Kong International"],
    [126.44, 37.46, "ICN — Seoul Incheon International"], [139.78, 35.55, "HND — Tokyo Haneda"],
    [135.24, 34.43, "KIX — Osaka Kansai"], [121.23, 25.08, "TPE — Taipei Taoyuan"],
    [100.75, 13.69, "BKK — Bangkok Suvarnabhumi"], [103.99, 1.36, "SIN — Singapore Changi"],
    [101.71, 2.75, "KUL — Kuala Lumpur International"], [106.66, -6.13, "CGK — Jakarta Soekarno-Hatta"],
    [121.02, 14.51, "MNL — Manila Ninoy Aquino"], [106.65, 10.82, "SGN — Ho Chi Minh Tan Son Nhat"],
    // Oceania
    [151.18, -33.95, "SYD — Sydney Kingsford Smith"], [144.84, -37.67, "MEL — Melbourne International"],
    [153.12, -27.38, "BNE — Brisbane Airport"], [115.97, -31.94, "PER — Perth International"],
    [174.79, -37.01, "AKL — Auckland International"],
  ];

  // Real-life scenic mountain/volcano/expedition Helipads
  const GLOBAL_HELIPADS = [
    [-106.5, 39.6, "Colorado Rockies Helipad"], [-115.6, 51.2, "Banff / Canadian Rockies Helipad"],
    [-155.5, 19.5, "Hawaii Volcanoes Helipad"], [-70.6, -33.4, "Andes Mountains Helipad"],
    [7.75, 46.02, "Zermatt / Swiss Alps Helipad"], [-19.6, 63.6, "Iceland Volcano Helipad"],
    [37.35, -3.07, "Kilimanjaro Base Helipad"], [86.73, 27.69, "Lukla / Himalayas Helipad"],
    [138.73, 35.36, "Mount Fuji Helipad"], [168.74, -45.02, "Queenstown Alps Helipad"],
    [-51.72, 64.18, "Nuuk Greenland Helipad"], [166.67, -77.85, "McMurdo Antarctica Helipad"],
  ];

  // Standalone 20-Car Parking Lots: automatically placed to FILL empty land regions worldwide
  // while staying strictly AWAY from International Airports and Helipads!
  const GLOBAL_PARKING_LOTS = [];
  let _parkingLotsBuilt = false;

  function ensureGlobalParkingLots() {
    if (_parkingLotsBuilt) return GLOBAL_PARKING_LOTS;
    const rw = DS.REAL_WORLD_BIOME;
    if (!rw) return GLOBAL_PARKING_LOTS;
    rw._ensureBaked();
    _parkingLotsBuilt = true;

    // Great-circle-like angular distance in degrees (accounts for cos(lat) so high latitudes stay natural!)
    const degDist = (lon1, lat1, lon2, lat2) => {
      let dLon = Math.abs(lon1 - lon2);
      if (dLon > 180) dLon = 360 - dLon;
      const cosLat = Math.max(0.25, Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180));
      return Math.hypot(dLon * cosLat, lat1 - lat2);
    };

    const MIN_DIST_FROM_AIRPORT_OR_HELI = 7.5; // Stay clearly away from Airports & Helipads!
    const MIN_DIST_BETWEEN_LOTS = 9.2;        // Fill every empty land gap cleanly without clutter!

    // Collect valid land candidates across all continents (excluding Antarctica ice sheet)
    const candidates = [];
    for (let lat = -54; lat <= 70; lat += 3.0) {
      const cosLat = Math.max(0.28, Math.cos((lat * Math.PI) / 180));
      const lonStep = Math.max(3.0, 3.0 / cosLat);
      for (let lon = -178; lon < 180; lon += lonStep) {
        // Deterministic subtle organic jitter so lots look natural, not like a rigid ruler grid
        const j = Math.sin(lon * 12.9898 + lat * 78.233) * 43758.5453;
        const frac1 = j - Math.floor(j);
        const frac2 = (j * 1.618) - Math.floor(j * 1.618);
        const cLon = Math.max(-179, Math.min(179, lon + (frac1 - 0.5) * 1.8));
        const cLat = Math.max(-55, Math.min(72, lat + (frac2 - 0.5) * 1.6));

        const uNorm = (cLon + 180) / 360;
        const vNorm = (90 - cLat) / 180;
        const elev = rw._sampleGrid(rw.earthHeight, uNorm, vNorm);
        if (elev < 0.33) continue; // Solid land only (no ocean or coastline water!)

        // Compute distance to nearest Airport or Helipad
        let minHubDist = Infinity;
        for (let i = 0; i < GLOBAL_INTL_AIRPORTS.length; i++) {
          const d = degDist(cLon, cLat, GLOBAL_INTL_AIRPORTS[i][0], GLOBAL_INTL_AIRPORTS[i][1]);
          if (d < minHubDist) minHubDist = d;
        }
        for (let i = 0; i < GLOBAL_HELIPADS.length; i++) {
          const d = degDist(cLon, cLat, GLOBAL_HELIPADS[i][0], GLOBAL_HELIPADS[i][1]);
          if (d < minHubDist) minHubDist = d;
        }
        if (minHubDist < MIN_DIST_FROM_AIRPORT_OR_HELI) continue;
        candidates.push({ lon: Number(cLon.toFixed(2)), lat: Number(cLat.toFixed(2)), minHubDist });
      }
    }

    // Prioritize the MOST empty regions first (farthest from existing airports/helipads)
    candidates.sort((a, b) => b.minHubDist - a.minHubDist);

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      let tooClose = false;
      for (let k = 0; k < GLOBAL_PARKING_LOTS.length; k++) {
        if (degDist(c.lon, c.lat, GLOBAL_PARKING_LOTS[k][0], GLOBAL_PARKING_LOTS[k][1]) < MIN_DIST_BETWEEN_LOTS) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      const loc = getEarthLocationLabel(c.lon, c.lat, false);
      GLOBAL_PARKING_LOTS.push([c.lon, c.lat, `${loc} Parking Lot`]);
    }
    return GLOBAL_PARKING_LOTS;
  }

  // Ordered specific/smaller countries first so overlapping bounding boxes pick the exact country!
  const COUNTRY_BOXES = [
    // East & Southeast Asia
    ["South Korea", 125.0, 130.0, 33.0, 38.4],
    ["North Korea", 124.2, 130.8, 38.4, 43.0],
    ["Taiwan", 119.5, 122.5, 21.8, 25.4],
    ["Japan", 129.0, 146.0, 30.0, 45.8],
    ["Sri Lanka", 79.4, 82.0, 5.8, 9.9],
    ["Nepal", 80.0, 88.3, 26.3, 30.5],
    ["Bhutan", 88.7, 92.2, 26.7, 28.4],
    ["Bangladesh", 88.0, 92.7, 20.6, 26.6],
    ["Pakistan", 60.8, 75.5, 23.6, 37.0],
    ["Afghanistan", 60.5, 74.9, 29.3, 38.5],
    ["India", 68.1, 97.4, 6.7, 35.6],
    ["Vietnam", 102.1, 109.5, 8.4, 23.4],
    ["Thailand", 97.3, 105.6, 5.6, 20.5],
    ["Myanmar", 92.2, 101.2, 9.8, 28.5],
    ["Malaysia", 99.6, 119.3, 0.8, 7.4],
    ["Philippines", 117.0, 126.7, 4.6, 21.0],
    ["Indonesia", 95.0, 141.0, -11.0, 6.0],
    ["Mongolia", 87.7, 119.9, 41.6, 52.2],
    ["China", 73.5, 135.1, 18.0, 53.6],
    ["Kazakhstan", 46.5, 87.3, 40.5, 55.5],

    // Middle East
    ["Israel / Palestine", 34.2, 35.9, 29.5, 33.4],
    ["Jordan", 34.9, 39.3, 29.1, 33.4],
    ["Syria", 35.7, 42.4, 32.3, 37.3],
    ["Iraq", 38.8, 48.6, 29.0, 37.4],
    ["UAE", 51.5, 56.4, 22.6, 26.1],
    ["Oman", 52.0, 59.9, 16.6, 26.4],
    ["Yemen", 42.5, 54.0, 12.5, 19.0],
    ["Saudi Arabia", 34.5, 55.7, 16.3, 32.2],
    ["Iran", 44.0, 63.3, 25.0, 39.8],
    ["Turkey", 26.0, 44.8, 35.8, 42.1],

    // Europe
    ["Iceland", -24.6, -13.4, 63.3, 66.6],
    ["Ireland", -10.6, -5.9, 51.4, 55.5],
    ["United Kingdom", -8.2, 1.8, 49.9, 60.9],
    ["Portugal", -9.6, -6.2, 36.9, 42.2],
    ["Spain", -9.3, 3.4, 36.0, 43.8],
    ["Switzerland", 5.9, 10.5, 45.8, 47.8],
    ["Belgium / Netherlands", 2.5, 7.2, 49.5, 53.6],
    ["France", -5.2, 8.2, 42.3, 51.1],
    ["Italy", 6.6, 18.6, 36.6, 47.1],
    ["Austria", 9.5, 17.2, 46.3, 49.0],
    ["Germany", 5.8, 15.1, 47.2, 55.1],
    ["Czechia", 12.1, 18.9, 48.5, 51.1],
    ["Poland", 14.1, 24.2, 49.0, 54.9],
    ["Greece", 19.3, 28.3, 34.8, 41.8],
    ["Romania", 20.2, 29.7, 43.6, 48.3],
    ["Ukraine", 22.1, 40.2, 44.3, 52.4],
    ["Norway", 4.6, 31.2, 57.9, 71.2],
    ["Sweden", 11.0, 24.2, 55.3, 69.1],
    ["Finland", 20.5, 31.6, 59.8, 70.1],
    ["Russia", 27.0, 180.0, 48.0, 78.0],
    ["Europe", -10.0, 40.0, 36.0, 71.0],

    // North & Central America
    ["Hawaii (USA)", -161.0, -154.5, 18.7, 22.5],
    ["Cuba", -85.0, -74.1, 19.8, 23.3],
    ["Alaska (USA)", -169.0, -141.0, 54.0, 71.5],
    ["USA", -124.8, -66.9, 24.5, 49.0],
    ["Canada", -141.0, -52.6, 41.7, 75.5],
    ["Greenland", -73.0, -18.0, 59.8, 83.7],
    ["Mexico", -117.2, -86.7, 14.5, 32.7],
    ["Central America", -92.3, -77.2, 7.2, 18.5],

    // South America
    ["Ecuador", -81.1, -75.2, -5.0, 1.5],
    ["Colombia", -79.0, -66.9, -4.2, 12.5],
    ["Venezuela", -73.4, -59.8, 0.6, 12.2],
    ["Peru", -81.4, -68.6, -18.4, 0.0],
    ["Bolivia", -69.7, -57.5, -22.9, -9.7],
    ["Chile", -75.6, -66.9, -55.9, -17.5],
    ["Uruguay", -58.5, -53.1, -35.0, -30.1],
    ["Paraguay", -62.7, -54.2, -27.6, -19.3],
    ["Argentina", -73.6, -53.6, -55.1, -21.8],
    ["Brazil", -74.0, -34.7, -33.8, 5.3],
    ["South America", -82.0, -34.0, -56.0, 13.0],

    // Africa
    ["Morocco", -13.2, -1.0, 27.6, 36.0],
    ["Tunisia", 7.5, 11.6, 30.2, 37.5],
    ["Algeria", -8.7, 12.0, 18.9, 37.1],
    ["Libya", 9.3, 25.2, 19.5, 33.2],
    ["Egypt", 24.7, 36.9, 22.0, 31.7],
    ["Nigeria", 2.7, 14.7, 4.2, 13.9],
    ["Ethiopia", 33.0, 48.0, 3.4, 14.9],
    ["Kenya", 33.9, 41.9, -4.7, 5.1],
    ["Tanzania", 29.3, 40.5, -11.8, -1.0],
    ["DR Congo", 12.2, 31.3, -13.5, 5.4],
    ["Madagascar", 43.2, 50.5, -25.6, -11.9],
    ["South Africa", 16.4, 32.9, -34.9, -22.1],
    ["Namibia", 11.7, 25.3, -29.0, -16.9],
    ["Botswana", 20.0, 29.4, -26.9, -17.8],
    ["Africa", -18.0, 52.0, -35.0, 37.0],

    // Oceania & Antarctica
    ["Papua New Guinea", 141.0, 156.0, -11.7, -1.0],
    ["Australia", 112.9, 153.7, -43.7, -10.6],
    ["New Zealand", 166.4, 178.6, -47.3, -34.3],
    ["Antarctica", -180.0, 180.0, -90.0, -63.0],
  ];

  // Major physical landmarks (mountain ranges, deserts, rainforests) shown alongside the country!
  const LANDMARKS = [
    ["Himalayas", 76, 97, 26, 36],
    ["Rocky Mountains", -122, -104, 33, 59],
    ["Appalachians", -85, -72, 33, 45],
    ["Andes Mountains", -77, -65, -52, 8],
    ["Alps", 5, 16, 44.5, 48],
    ["Ural Mountains", 57, 64, 51, 68],
    ["Atlas Mountains", -9, 9, 30, 36],
    ["Sahara Desert", -14, 34, 15, 31],
    ["Arabian Desert", 36, 56, 15, 30],
    ["Gobi Desert", 92, 114, 39, 46],
    ["Australian Outback", 118, 142, -31, -19],
    ["Amazon Rainforest", -74, -49, -14, 4],
    ["Congo Basin", 14, 29, -6, 4],
  ];

  function getCountryAtLonLat(lonDeg, latDeg) {
    for (let i = 0; i < COUNTRY_BOXES.length; i++) {
      const [name, lon0, lon1, lat0, lat1] = COUNTRY_BOXES[i];
      if (lonDeg >= lon0 && lonDeg <= lon1 && latDeg >= lat0 && latDeg <= lat1) {
        return name;
      }
    }
    return null;
  }

  function getEarthLocationLabel(lonDeg, latDeg, isOcean) {
    if (isOcean) {
      if (latDeg > 66) return "Arctic Ocean";
      if (latDeg < -60) return "Southern Ocean";
      if (lonDeg > -70 && lonDeg < 20) return "Atlantic Ocean";
      if (lonDeg >= 20 && lonDeg < 115 && latDeg < 25) return "Indian Ocean";
      return "Pacific Ocean";
    }
    const country = getCountryAtLonLat(lonDeg, latDeg) || "Earth";
    for (let i = 0; i < LANDMARKS.length; i++) {
      const [lName, lon0, lon1, lat0, lat1] = LANDMARKS[i];
      if (lonDeg >= lon0 && lonDeg <= lon1 && latDeg >= lat0 && latDeg <= lat1) {
        return `${country} (${lName})`;
      }
    }
    return country;
  }

  class WorldMinimap {
    constructor(wrapEl, canvasEl, labelEl) {
      this.wrapEl = wrapEl;
      this.canvas = canvasEl;
      this.labelEl = labelEl;
      this.ctx = canvasEl ? canvasEl.getContext("2d") : null;
      this.baseImage = null;
      this.visible = false;
      this._lastUpdate = 0;
    }

    setVisible(vis) {
      this.visible = Boolean(vis);
      if (this.wrapEl) {
        this.wrapEl.classList.toggle("hidden", !this.visible);
      }
      if (this.visible && !this.baseImage) {
        this._renderBaseMap();
      }
    }

    _renderBaseMap() {
      const rw = DS.REAL_WORLD_BIOME;
      if (!this.ctx || !rw) return;
      rw._ensureBaked();

      const w = this.canvas.width;
      const h = this.canvas.height;
      const img = this.ctx.createImageData(w, h);
      const data = img.data;
      const du = 1 / w;
      const dv = 1 / h;

      for (let py = 0; py < h; py++) {
        const vNorm = (py + 0.5) / h;
        const lat = 90 - vNorm * 180;
        const vChunk = ((rw.originLatTopDeg - lat) / 180) * rw.worldChunksZ;
        for (let px = 0; px < w; px++) {
          const uNorm = (px + 0.5) / w;
          const lon = -180 + uNorm * 360;
          const uChunk = ((lon - rw.originLonDeg) / 360) * rw.worldChunksX;
          const elev = rw._sampleGrid(rw.earthHeight, uNorm, vNorm);
          let [r, g, b] = rw.heightToColorAt(elev, uChunk, vChunk);

          // Shaded relief hillshading on land so Rockies, Himalayas, Andes & Alps pop clearly!
          if (elev >= 0.30) {
            const ex = rw._sampleGrid(rw.earthHeight, uNorm + du, vNorm) - elev;
            const ey = rw._sampleGrid(rw.earthHeight, uNorm, Math.min(0.999, vNorm + dv)) - elev;
            const shade = Math.max(0.68, Math.min(1.32, 1.0 + (-ex * 5.5 - ey * 5.5)));
            r = Math.min(255, Math.trunc(r * shade));
            g = Math.min(255, Math.trunc(g * shade));
            b = Math.min(255, Math.trunc(b * shade));
          }

          const off = (py * w + px) * 4;
          data[off] = r;
          data[off + 1] = g;
          data[off + 2] = b;
          data[off + 3] = 255;
        }
      }
      this.baseImage = img;
      this.ctx.putImageData(img, 0, 0);
    }

    update(worldX, worldZ, yaw, tileSpan, wars = null, commandBases = null, specialDrops = null) {
      if (!this.visible || !this.ctx || !DS.REAL_WORLD_BIOME) return;
      const now = performance.now();
      if (now - this._lastUpdate < 125) return;
      this._lastUpdate = now;

      if (!this.baseImage) this._renderBaseMap();
      const rw = DS.REAL_WORLD_BIOME;
      const span = tileSpan || 64;
      const u = worldX / span + 0.5;
      const v = worldZ / span + 0.5;

      rw._uvToEarthInPlace(u, v);
      const uNorm = rw._tmpU;
      const vNorm = rw._tmpV;
      const lonDeg = uNorm * 360 - 180;
      const latDeg = rw._tmpLat;
      const elev = rw._sampleGrid(rw.earthHeight, uNorm, vNorm);

      const w = this.canvas.width;
      const h = this.canvas.height;
      this.ctx.putImageData(this.baseImage, 0, 0);

      // Draw exact coastline-accurate RED WAR ZONE country shapes on the corner minimap!
      if (wars && wars.length > 0) {
        const wPulse = 0.72 + 0.28 * Math.sin(now * 0.008);
        this.ctx.save();
        this.ctx.globalAlpha = wPulse;
        for (let wi = 0; wi < wars.length; wi++) {
          const war = wars[wi];
          if (war.overlayCanvas) {
            this.ctx.drawImage(war.overlayCanvas, 0, 0, w, h);
          }
        }
        this.ctx.restore();
      }

      // Draw Nuclear Wastelands on the corner minimap!
      if (DS.nukedZones && DS.nukedZones.length > 0) {
        this.ctx.save();
        this.ctx.fillStyle = "rgba(28, 16, 12, 0.78)";
        this.ctx.strokeStyle = "rgba(249, 115, 22, 0.85)";
        this.ctx.lineWidth = 1.2;
        for (const nz of DS.nukedZones) {
          const nx = ((nz.lon + 180) / 360) * w, ny = ((90 - nz.lat) / 180) * h, r = Math.max(4, (nz.radiusDeg / 360) * w);
          for (const wx of [-w, 0, w]) {
            if (nx + wx + r < 0 || nx + wx - r > w) continue;
            this.ctx.beginPath(); this.ctx.arc(nx + wx, ny, r, 0, Math.PI * 2); this.ctx.fill(); this.ctx.stroke();
          }
        }
        this.ctx.restore();
      }

      // Mark active War Command Bases & Supreme HQ on the corner minimap!
      if (commandBases && commandBases.size > 0) {
        const bPulse = 3.2 + Math.sin(now * 0.01) * 1.1;
        this.ctx.save();
        for (const base of commandBases.values()) {
          const bx = ((base.lon + 180) / 360) * w;
          const by = ((90 - base.lat) / 180) * h;
          this.ctx.strokeStyle = base.isSupreme ? "#f43f5e" : "#c084fc";
          this.ctx.fillStyle = base.isSupreme ? "#ffe4e6" : "#f3e8ff";
          this.ctx.lineWidth = 1.5;
          this.ctx.beginPath();
          this.ctx.arc(bx, by, bPulse, 0, Math.PI * 2);
          this.ctx.stroke();
          this.ctx.beginPath();
          this.ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
          this.ctx.fill();
        }
        this.ctx.restore();
      }

      // Mark rare gold Military Vehicle drops on the corner minimap!
      if (specialDrops && specialDrops.length > 0) {
        this.ctx.save();
        this.ctx.fillStyle = "#facc15";
        this.ctx.strokeStyle = "#ffffff";
        this.ctx.lineWidth = 1.0;
        for (let i = 0; i < specialDrops.length; i++) {
          const d = specialDrops[i];
          if (!d || d.claimed) continue;
          const sx = ((d.lon + 180) / 360) * w;
          const sy = ((90 - d.lat) / 180) * h;
          this.ctx.beginPath();
          this.ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
          this.ctx.fill();
          this.ctx.stroke();
        }
        this.ctx.restore();
      }

      // Subtle Equator & Prime Meridian graticule
      this.ctx.strokeStyle = "rgba(255,255,255,0.12)";
      this.ctx.lineWidth = 0.7;
      this.ctx.beginPath();
      this.ctx.moveTo(0, h * 0.5);
      this.ctx.lineTo(w, h * 0.5);
      this.ctx.moveTo(w * 0.5, 0);
      this.ctx.lineTo(w * 0.5, h);
      this.ctx.stroke();

      // Live player / aircraft marker with heading arrow
      const mx = uNorm * w;
      const my = vNorm * h;

      const pulse = 5.5 + Math.sin(now * 0.008) * 1.8;
      this.ctx.strokeStyle = "rgba(250, 204, 21, 0.88)";
      this.ctx.lineWidth = 1.6;
      this.ctx.beginPath();
      this.ctx.arc(mx, my, pulse, 0, Math.PI * 2);
      this.ctx.stroke();

      this.ctx.save();
      this.ctx.translate(mx, my);
      this.ctx.rotate(-yaw + Math.PI);
      this.ctx.fillStyle = "#ef4444";
      this.ctx.strokeStyle = "#ffffff";
      this.ctx.lineWidth = 1.2;
      this.ctx.beginPath();
      this.ctx.moveTo(0, -5.5);
      this.ctx.lineTo(3.8, 4.2);
      this.ctx.lineTo(0, 2.2);
      this.ctx.lineTo(-3.8, 4.2);
      this.ctx.closePath();
      this.ctx.fill();
      this.ctx.stroke();
      this.ctx.restore();

      if (this.labelEl) {
        const loc = getEarthLocationLabel(lonDeg, latDeg, elev < 0.30);
        const ns = latDeg >= 0 ? `${latDeg.toFixed(1)}°N` : `${Math.abs(latDeg).toFixed(1)}°S`;
        const ew = lonDeg >= 0 ? `${lonDeg.toFixed(1)}°E` : `${Math.abs(lonDeg).toFixed(1)}°W`;
        this.labelEl.textContent = `${loc} · ${ns}, ${ew}`;
      }
    }

    _ensureFullBaseCanvas() {
      if (this._fullBaseCanvas) return this._fullBaseCanvas;
      const rw = DS.REAL_WORLD_BIOME;
      if (!rw) return null;
      rw._ensureBaked();
      if (DS.buildHighDetailEarthCanvas) {
        this._fullBaseCanvas = DS.buildHighDetailEarthCanvas(rw);
        return this._fullBaseCanvas;
      }
      return null;
    }

    /**
     * Renders the completely edge-to-edge Full-Screen Earth Map with smooth zoom & pan,
     * keeping Airport (✈️), Helipad (🚁), and live player markers razor-sharp at any zoom!
     */
    renderFullMap(canvas, view3d, worldX, worldZ, yaw, tileSpan, viewState) {
      const rw = DS.REAL_WORLD_BIOME;
      const baseCanvas = this._ensureFullBaseCanvas();
      if (!canvas || !rw || !baseCanvas) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(300, Math.round(window.innerWidth * dpr));
      const ch = Math.max(200, Math.round(window.innerHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      const ctx = canvas.getContext("2d");
      const zoom = viewState ? viewState.zoom : 1.0;
      const centerU = viewState ? viewState.centerU : 0.5;
      const centerV = viewState ? viewState.centerV : 0.5;

      // Map covers the full screen cleanly while preserving 2:1 Earth proportions
      const baseScale = Math.min(cw / 2.0, ch) * 0.94;
      const mapW = baseScale * 2.0 * zoom;
      const mapH = baseScale * zoom;
      const originX = cw * 0.5 - centerU * mapW;
      const originY = ch * 0.5 - centerV * mapH;

      ctx.fillStyle = "#041630";
      ctx.fillRect(0, 0, cw, ch);

      // Draw wrapped Earth horizontally (previous, current, next globe copy so panning East/West is seamless!)
      ctx.imageSmoothingEnabled = true;
      for (const wrapOff of [-1, 0, 1]) {
        const dx = originX + wrapOff * mapW;
        if (dx + mapW < 0 || dx > cw) continue;
        ctx.drawImage(baseCanvas, dx, originY, mapW, mapH);
      }

      const toScreen = (uNorm, vNorm) => {
        // Pick the closest horizontal wrap copy to centerU
        let du = uNorm - centerU;
        if (du > 0.5) du -= 1.0;
        if (du < -0.5) du += 1.0;
        return {
          x: cw * 0.5 + du * mapW,
          y: originY + vNorm * mapH,
        };
      };

      // Clean lat/lon gridlines every 30°
      ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
      ctx.lineWidth = Math.max(1, dpr * 0.8);
      ctx.beginPath();
      for (let lon = -180; lon <= 180; lon += 30) {
        const p = toScreen((lon + 180) / 360, 0.5);
        ctx.moveTo(p.x, Math.max(0, originY));
        ctx.lineTo(p.x, Math.min(ch, originY + mapH));
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        const y = originY + ((90 - lat) / 180) * mapH;
        ctx.moveTo(0, y);
        ctx.lineTo(cw, y);
      }
      ctx.stroke();

      const span = tileSpan || 64;
      this._drawnMapIcons = [];
      const hoveredKey = viewState && viewState.hoveredIconKey ? viewState.hoveredIconKey : null;

      // Draw exact coastline-accurate RED WAR ZONE country shapes on the Full-Screen Map!
      if (view3d && view3d.warZones && view3d.warZones.wars && view3d.warZones.wars.length > 0) {
        const nowMs = Date.now();
        ctx.save();
        for (const war of view3d.warZones.wars) {
          if (war.overlayCanvas) {
            ctx.globalAlpha = 0.92;
            for (const wrapOff of [-1, 0, 1]) {
              const dx = originX + wrapOff * mapW;
              if (dx + mapW < 0 || dx > cw) continue;
              ctx.drawImage(war.overlayCanvas, dx, originY, mapW, mapH);
            }
            ctx.globalAlpha = 1.0;
          }
          const remStr = DS.formatWarTime ? DS.formatWarTime(war.endMs - nowMs) : "";
          for (const center of [war.centerA, war.centerB]) {
            if (!center) continue;
            const cp = toScreen((center.lon + 180) / 360, (90 - center.lat) / 180);
            ctx.font = `bold ${Math.round(11 * dpr)}px sans-serif`;
            ctx.fillStyle = "#fef2f2";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(`⚔️ WAR (${remStr})`, cp.x, cp.y);
          }
        }
        ctx.restore();
      }

      // Draw active GPS Directions Route (bright glowing blue path across the map!)
      if (view3d && view3d.gps && view3d.gps.active && view3d.gps.legs.length > 0) {
        ctx.save();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 3.2 * dpr;
        ctx.setLineDash([8 * dpr, 5 * dpr]);
        ctx.beginPath();
        for (let li = view3d.gps.currentLegIdx; li < view3d.gps.legs.length; li++) {
          const leg = view3d.gps.legs[li];
          const fromX = li === view3d.gps.currentLegIdx ? worldX : leg.from.x;
          const fromZ = li === view3d.gps.currentLegIdx ? worldZ : leg.from.z;
          rw._uvToEarthInPlace(fromX / span + 0.5, fromZ / span + 0.5);
          const p0 = toScreen(rw._tmpU, rw._tmpV);
          rw._uvToEarthInPlace(leg.to.x / span + 0.5, leg.to.z / span + 0.5);
          const p1 = toScreen(rw._tmpU, rw._tmpV);
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        // Destination blue target beacon ring on map
        const dPt = view3d.gps.dest;
        if (dPt) {
          rw._uvToEarthInPlace(dPt.x / span + 0.5, dPt.z / span + 0.5);
          const dp = toScreen(rw._tmpU, rw._tmpV);
          ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2.5 * dpr;
          ctx.beginPath();
          ctx.arc(dp.x, dp.y, 12 * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      const drawSelectableIcon = (uNorm, vNorm, emoji, sizePx, meta) => {
        const p = toScreen(uNorm, vNorm);
        if (p.x < -30 || p.x > cw + 30 || p.y < -30 || p.y > ch + 30) return;
        const isHov = hoveredKey && hoveredKey === meta.key;
        if (isHov) {
          ctx.fillStyle = "rgba(250, 204, 21, 0.28)";
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 2.4 * dpr;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 15 * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.font = `${Math.round((isHov ? sizePx + 4 : sizePx) * dpr)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(emoji, p.x, p.y);
        this._drawnMapIcons.push({
          sx: p.x,
          sy: p.y,
          key: meta.key,
          lon: meta.lon,
          lat: meta.lat,
          wx: meta.wx,
          wz: meta.wz,
          emoji,
          name: meta.name,
        });
      };

      ensureGlobalParkingLots();
      // Draw circular scorched desolate wasteland blast zones for any nuked areas!
      if (DS.nukedZones && DS.nukedZones.length > 0) {
        for (const z of DS.nukedZones) {
          const pc = toScreen((z.lon + 180) / 360, (90 - z.lat) / 180);
          const rad = Math.max(10 * dpr, (z.radiusDeg / 360) * mapW);
          const grad = ctx.createRadialGradient(pc.x, pc.y, rad * 0.1, pc.x, pc.y, rad);
          grad.addColorStop(0, "rgba(24, 20, 18, 0.88)");
          grad.addColorStop(0.75, "rgba(42, 34, 28, 0.72)");
          grad.addColorStop(1, "rgba(234, 88, 12, 0.18)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pc.x, pc.y, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(249, 115, 22, 0.85)";
          ctx.lineWidth = 2 * dpr;
          ctx.stroke();
          ctx.fillStyle = "#fdba74";
          ctx.font = `bold ${Math.round(11 * dpr)}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("☢️ WASTELAND", pc.x, pc.y);
        }
      }
      // Live Nuclear Targeting Blast-Radius Preview Circle following the mouse cursor!
      if (viewState && viewState.nukeCursorLon != null && viewState.nukeCursorLat != null) {
        const nRadDeg = viewState.nukeRadiusDeg || DS.NUKE_RADIUS_DEG || 24.0;
        const nc = toScreen((viewState.nukeCursorLon + 180) / 360, (90 - viewState.nukeCursorLat) / 180);
        const nRad = Math.max(14 * dpr, (nRadDeg / 360) * mapW);
        ctx.save();
        ctx.fillStyle = "rgba(239, 68, 68, 0.24)";
        ctx.beginPath();
        ctx.arc(nc.x, nc.y, nRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f97316";
        ctx.lineWidth = 2.6 * dpr;
        ctx.setLineDash([8 * dpr, 5 * dpr]);
        ctx.stroke();
        ctx.setLineDash([]);
        // Center crosshair lines inside the blast circle
        ctx.strokeStyle = "rgba(254, 240, 138, 0.9)";
        ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath();
        ctx.moveTo(nc.x - 10 * dpr, nc.y); ctx.lineTo(nc.x + 10 * dpr, nc.y);
        ctx.moveTo(nc.x, nc.y - 10 * dpr); ctx.lineTo(nc.x, nc.y + 10 * dpr);
        ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.font = `bold ${Math.round(12 * dpr)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("☢️ BLAST ZONE", nc.x, nc.y - 16 * dpr);
        ctx.restore();
      }
      const destroyedHubs = view3d && view3d.airports ? view3d.airports.destroyedHubKeys : null;
      const inWasteland = (lon, lat) => view3d && view3d.nukes && view3d.nukes.isLonLatWasteland(lon, lat);
      for (const [lon, lat, name] of GLOBAL_INTL_AIRPORTS) {
        if ((destroyedHubs && destroyedHubs.has(`rw_ap_${lon}_${lat}_0`)) || inWasteland(lon, lat)) continue;
        drawSelectableIcon((lon + 180) / 360, (90 - lat) / 180, "✈️", 16, {
          key: `gap_${lon}_${lat}`,
          lon,
          lat,
          name,
        });
      }
      for (const [lon, lat, name] of GLOBAL_PARKING_LOTS) {
        if ((destroyedHubs && destroyedHubs.has(`rw_lot_${lon}_${lat}_0`)) || inWasteland(lon, lat)) continue;
        drawSelectableIcon((lon + 180) / 360, (90 - lat) / 180, "🚗", 13, {
          key: `gcar_${lon}_${lat}`,
          lon,
          lat,
          name: `${name} (20 Cars)`,
        });
      }
      for (const [lon, lat, name] of GLOBAL_HELIPADS) {
        if ((destroyedHubs && destroyedHubs.has(`rw_hp_${lon}_${lat}_0`)) || inWasteland(lon, lat)) continue;
        drawSelectableIcon((lon + 180) / 360, (90 - lat) / 180, "🚁", 15, {
          key: `ghp_${lon}_${lat}`,
          lon,
          lat,
          name,
        });
      }
      if (DS.GLOBAL_SEAPORTS) {
        for (const [lon, lat, name] of DS.GLOBAL_SEAPORTS) {
          if ((destroyedHubs && destroyedHubs.has(`rw_port_${lon}_${lat}_0`)) || inWasteland(lon, lat)) continue;
          drawSelectableIcon((lon + 180) / 360, (90 - lat) / 180, "⚓", 14, {
            key: `gport_${lon}_${lat}`,
            lon,
            lat,
            name: `${name} (Boats & Submarine)`,
          });
        }
      }

      if (DS.drawFullMapPlaceLabels) {
        DS.drawFullMapPlaceLabels(ctx, toScreen, zoom, dpr, cw, ch, drawSelectableIcon);
      }
      if (DS.GLOBAL_LANDMARKS) {
        const destLm = view3d && view3d.landmarks ? view3d.landmarks.destroyedLandmarkKeys : null;
        for (const [id, lon, lat, name] of DS.GLOBAL_LANDMARKS) {
          if ((destLm && destLm.has(id)) || inWasteland(lon, lat)) continue;
          drawSelectableIcon((lon + 180) / 360, (90 - lat) / 180, "🏛️", 14, { key: `glm_${id}`, lon, lat, name });
        }
      }
      // Draw active Rare Military Vehicle drops as ⭐ markers on the Full-Screen Map!
      if (view3d && view3d.warVehicles && view3d.warVehicles.drops) {
        for (let i = 0; i < view3d.warVehicles.drops.length; i++) {
          const d = view3d.warVehicles.drops[i];
          if (!d || d.claimed) continue;
          drawSelectableIcon((d.lon + 180) / 360, (90 - d.lat) / 180, "⭐", 18, {
            key: `spec_${d.id}`,
            lon: d.lon,
            lat: d.lat,
            name: `Rare ${d.label} (War Zone Drop!)`,
          });
        }
      }
      if (view3d && view3d.warObjectives && view3d.warObjectives.commandBases) {
        for (const base of view3d.warObjectives.commandBases.values()) {
          drawSelectableIcon((base.lon + 180) / 360, (90 - base.lat) / 180, "🎯", 18, {
            key: `cmd_${base.warId}`,
            lon: base.lon,
            lat: base.lat,
            noFastTravel: true,
            name: `${base.label} (${base.hp}/${base.maxHp} HP — End War Early!)`,
          });
        }
      }

      // Live player / active vehicle marker prominently on top
      rw._uvToEarthInPlace(worldX / span + 0.5, worldZ / span + 0.5);
      const p = toScreen(rw._tmpU, rw._tmpV);

      ctx.strokeStyle = "rgba(250, 204, 21, 0.95)";
      ctx.lineWidth = 2.5 * dpr;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11 * dpr, 0, Math.PI * 2);
      ctx.stroke();

      const activeAc = view3d && view3d._activeAircraft;
      if (activeAc) {
        const badge =
          activeAc.type === "airplane" || activeAc.type === "fighter" ? "✈️" :
          activeAc.type === "helicopter" || activeAc.type === "attack_heli" ? "🚁" :
          activeAc.type === "tank" ? "🛡️" :
          activeAc.type === "submarine" || activeAc.type === "stealth_sub" ? "🤿" :
          activeAc.isPlayerCarrier ? "🛳️" :
          activeAc.isWaterVehicle ? "🚢" :
          "🚗";
        ctx.font = `${Math.round(14 * dpr)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badge, p.x, p.y);
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(-yaw + Math.PI);
        ctx.fillStyle = "#ef4444";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8 * dpr;
        ctx.beginPath();
        ctx.moveTo(0, -8.5 * dpr);
        ctx.lineTo(5.8 * dpr, 6.5 * dpr);
        ctx.lineTo(0, 3.2 * dpr);
        ctx.lineTo(-5.8 * dpr, 6.5 * dpr);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    pixelToLonLat(canvas, clientX, clientY, viewState) {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.width || rect.width * dpr;
      const ch = canvas.height || rect.height * dpr;
      const zoom = viewState ? viewState.zoom : 1.0;
      const centerU = viewState ? viewState.centerU : 0.5;
      const centerV = viewState ? viewState.centerV : 0.5;

      const baseScale = Math.min(cw / 2.0, ch) * 0.94;
      const mapW = baseScale * 2.0 * zoom;
      const mapH = baseScale * zoom;
      const originX = cw * 0.5 - centerU * mapW;
      const originY = ch * 0.5 - centerV * mapH;

      const sx = (clientX - rect.left) * (cw / Math.max(1, rect.width));
      const sy = (clientY - rect.top) * (ch / Math.max(1, rect.height));
      const uNorm = ((((sx - originX) / mapW) % 1) + 1) % 1;
      const vNorm = Math.max(0.001, Math.min(0.999, (sy - originY) / mapH));

      const lon = -180 + uNorm * 360;
      const lat = 90 - vNorm * 180;
      const rw = DS.REAL_WORLD_BIOME;
      const elev = rw && rw.earthHeight ? rw._sampleGrid(rw.earthHeight, uNorm, vNorm) : 0.5;
      const label = getEarthLocationLabel(lon, lat, elev < 0.30);
      return { lon, lat, uNorm, vNorm, label };
    }

    findHoveredMapIcon(canvas, clientX, clientY) {
      if (!canvas || !this._drawnMapIcons || this._drawnMapIcons.length === 0) return null;
      const rect = canvas.getBoundingClientRect();
      const cw = canvas.width || rect.width;
      const ch = canvas.height || rect.height;
      const scaleX = cw / Math.max(1, rect.width);
      const scaleY = ch / Math.max(1, rect.height);
      const sx = (clientX - rect.left) * scaleX;
      const sy = (clientY - rect.top) * scaleY;
      const hitRadius = 18 * Math.min(window.devicePixelRatio || 1, 2);

      let best = null;
      let bestDist = hitRadius;
      for (let i = this._drawnMapIcons.length - 1; i >= 0; i--) {
        const icon = this._drawnMapIcons[i];
        const d = Math.hypot(icon.sx - sx, icon.sy - sy);
        if (d < bestDist) {
          bestDist = d;
          best = icon;
        }
      }
      return best;
    }
  }

  // Fast-travel destination directory: [label, lon, lat]
  const FAST_TRAVEL_PLACES = [
    ["USA (New York)", -74.0, 40.7],
    ["USA (Rocky Mountains)", -106.5, 39.6],
    ["USA (California)", -119.5, 36.8],
    ["USA (Mount Rainier Volcano)", -121.76, 46.85],
    ["Hawaii (Volcanoes)", -155.5, 19.5],
    ["Alaska", -149.9, 62.5],
    ["Canada", -106.0, 54.0],
    ["Canada (Rocky Mountains)", -116.0, 51.4],
    ["Mexico", -99.1, 19.4],
    ["Mexico (Popocatepetl Volcano)", -98.62, 19.02],
    ["Greenland", -42.0, 71.0],
    ["Brazil (Amazon)", -60.0, -3.5],
    ["Argentina", -65.0, -35.0],
    ["Chile (Andes)", -70.6, -33.4],
    ["Peru", -75.0, -10.0],
    ["Ecuador (Cotopaxi Volcano)", -78.44, -0.68],
    ["United Kingdom", -1.5, 52.5],
    ["Ireland", -8.0, 53.3],
    ["Iceland (Volcano)", -19.6, 63.63],
    ["France", 2.3, 47.0],
    ["Spain", -3.7, 40.4],
    ["Portugal", -8.2, 39.6],
    ["Switzerland (Alps)", 8.2, 46.8],
    ["Germany", 10.4, 51.1],
    ["Italy (Mount Etna Volcano)", 15.0, 37.75],
    ["Norway", 10.7, 62.0],
    ["Sweden", 16.0, 62.0],
    ["Finland", 26.0, 64.0],
    ["Greece", 22.9, 39.0],
    ["Turkey", 35.0, 39.0],
    ["Russia", 90.0, 61.0],
    ["Egypt", 30.8, 26.8],
    ["Morocco", -7.0, 31.8],
    ["Algeria (Sahara)", 3.0, 27.0],
    ["Nigeria", 8.0, 9.5],
    ["Kenya", 37.9, 0.5],
    ["Tanzania (Kilimanjaro Volcano)", 37.35, -3.07],
    ["South Africa", 24.0, -29.0],
    ["Madagascar", 46.8, -19.0],
    ["Saudi Arabia", 45.0, 24.0],
    ["UAE", 54.4, 24.3],
    ["Iran", 53.7, 32.4],
    ["Pakistan", 69.3, 30.4],
    ["India", 78.9, 21.5],
    ["Nepal (Himalayas)", 85.3, 28.0],
    ["China", 104.2, 35.8],
    ["Mongolia", 103.8, 46.8],
    ["South Korea", 127.8, 36.5],
    ["North Korea", 127.5, 40.0],
    ["Japan (Mount Fuji Volcano)", 138.7, 35.36],
    ["Taiwan", 121.0, 23.7],
    ["Vietnam", 106.5, 16.0],
    ["Thailand", 100.9, 15.8],
    ["Indonesia (Merapi Volcano)", 110.44, -7.54],
    ["Philippines", 122.0, 12.8],
    ["Australia", 134.0, -25.0],
    ["New Zealand", 172.0, -41.5],
    ["Antarctica (Mount Erebus Volcano)", 167.15, -77.53],
  ];

  function findFastTravelTarget(query) {
    let q = String(query || "").trim().toLowerCase();
    if (!q) return null;
    if (q === "rockies") q = "rocky mountains";
    if (q === "uk") q = "united kingdom";
    if (q === "us" || q === "united states") q = "usa";
    for (let i = 0; i < FAST_TRAVEL_PLACES.length; i++) {
      if (FAST_TRAVEL_PLACES[i][0].toLowerCase() === q) {
        return { name: FAST_TRAVEL_PLACES[i][0], lon: FAST_TRAVEL_PLACES[i][1], lat: FAST_TRAVEL_PLACES[i][2] };
      }
    }
    for (let i = 0; i < FAST_TRAVEL_PLACES.length; i++) {
      if (FAST_TRAVEL_PLACES[i][0].toLowerCase().includes(q)) {
        return { name: FAST_TRAVEL_PLACES[i][0], lon: FAST_TRAVEL_PLACES[i][1], lat: FAST_TRAVEL_PLACES[i][2] };
      }
    }
    // Fallback to COUNTRY_BOXES center
    for (let i = 0; i < COUNTRY_BOXES.length; i++) {
      const [name, lon0, lon1, lat0, lat1] = COUNTRY_BOXES[i];
      if (name.toLowerCase().includes(q)) {
        return { name, lon: (lon0 + lon1) * 0.5, lat: (lat0 + lat1) * 0.5 };
      }
    }
    return null;
  }

  DS.WorldMinimap = WorldMinimap;
  DS.COUNTRY_BOXES = COUNTRY_BOXES;
  DS.getCountryAtLonLat = getCountryAtLonLat;
  DS.GLOBAL_INTL_AIRPORTS = GLOBAL_INTL_AIRPORTS;
  DS.GLOBAL_HELIPADS = GLOBAL_HELIPADS;
  DS.GLOBAL_PARKING_LOTS = GLOBAL_PARKING_LOTS;
  DS.ensureGlobalParkingLots = ensureGlobalParkingLots;
  DS.getEarthLocationLabel = getEarthLocationLabel;
  DS.FAST_TRAVEL_PLACES = FAST_TRAVEL_PLACES;
  DS.findFastTravelTarget = findFastTravelTarget;
})(window);
