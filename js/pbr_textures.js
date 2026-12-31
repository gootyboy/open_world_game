/**
 * pbr_textures.js
 * Procedural PBR CanvasTexture & Material Generator (100% offline / file:// compatible).
 * Generates crisp, high-resolution textures once and caches them for 60 FPS rendering:
 * - Aircraft Carrier flight deck (non-skid asphalt, hull #78, catapults, angled landing zone, arresting wires, tire marks)
 * - Naval warship hull plating (steel panels, seams, red waterline boot-top)
 * - 4 Architectural skyscraper curtain-wall & limestone window-grid facades (lit offices, mullions, spandrels)
 * - Big Ben illuminated Roman-numeral clock face, Limestone blocks, Wrought-iron lattice, Marble arches
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});
  const cache = new Map();

  function makeCanvas(w, h) {
    if (typeof document === "undefined" || !document.createElement) return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function toTexture(canvas, repeatX = 1, repeatY = 1) {
    const THREE = global.THREE;
    if (!canvas || !THREE || !THREE.CanvasTexture) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping || 1000;
    tex.wrapT = THREE.RepeatWrapping || 1000;
    if (tex.repeat) tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  function getCached(key, builder) {
    if (cache.has(key)) return cache.get(key);
    const val = builder();
    cache.set(key, val);
    return val;
  }

  // 1. Aircraft Carrier Flight Deck (Ford-Class CVN-78)
  function getCarrierDeckTexture() {
    return getCached("carrier_deck", () => {
      const c = makeCanvas(512, 1024);
      if (!c) return null;
      const ctx = c.getContext("2d");

      // Non-skid weathered dark asphalt steel base
      ctx.fillStyle = "#262d36";
      ctx.fillRect(0, 0, 512, 1024);
      for (let i = 0; i < 6000; i++) {
        const v = 32 + ((i * 37) % 24);
        ctx.fillStyle = `rgba(${v},${v + 5},${v + 12},0.35)`;
        ctx.fillRect((i * 73) % 512, (i * 197) % 1024, 3, 3);
      }

      // Subtle deck plate seams
      ctx.strokeStyle = "rgba(15,23,42,0.45)";
      ctx.lineWidth = 1;
      for (let y = 0; y < 1024; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
      }

      // Outer perimeter safety stripes (yellow/white)
      ctx.strokeStyle = "#eab308";
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 18, 476, 988);

      // Forward bow catapult tracks (2 parallel tracks)
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 4;
      for (const cx of [185, 295]) {
        ctx.beginPath(); ctx.moveTo(cx, 55); ctx.lineTo(cx, 440); ctx.stroke();
        // Jet blast deflector (JBD) hatch behind catapult
        ctx.fillStyle = "#475569";
        ctx.fillRect(cx - 24, 448, 48, 22);
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 24, 448, 48, 22);
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 4;
      }

      // Angled landing runway (port-side canted 9 degrees)
      ctx.save();
      ctx.translate(210, 660);
      ctx.rotate(-0.15);
      // Tire rubber skid zone
      const skid = ctx.createLinearGradient(0, -240, 0, 260);
      skid.addColorStop(0, "rgba(10,12,16,0.0)");
      skid.addColorStop(0.5, "rgba(10,12,16,0.48)");
      skid.addColorStop(1, "rgba(10,12,16,0.18)");
      ctx.fillStyle = skid;
      ctx.fillRect(-75, -240, 150, 500);

      // Red/white foul lines
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 5;
      ctx.strokeRect(-92, -290, 184, 580);
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 3;
      ctx.setLineDash([16, 12]);
      ctx.beginPath(); ctx.moveTo(-98, -290); ctx.lineTo(-98, 290); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(98, -290); ctx.lineTo(98, 290); ctx.stroke();

      // Dashed white runway centerline
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 6;
      ctx.setLineDash([28, 22]);
      ctx.beginPath(); ctx.moveTo(0, -280); ctx.lineTo(0, 280); ctx.stroke();
      ctx.setLineDash([]);

      // 4 Steel arresting wires across landing zone
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 3;
      for (let w = 0; w < 4; w++) {
        const wy = 90 + w * 40;
        ctx.beginPath(); ctx.moveTo(-88, wy); ctx.lineTo(88, wy); ctx.stroke();
      }
      ctx.restore();

      // Large painted bow hull number "78"
      ctx.save();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "900 84px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("78", 256, 130);
      ctx.restore();

      return toTexture(c, 1, 1);
    });
  }

  // 2. Skyscraper Curtain-Wall Window Grid Texture (4 realistic variants)
  function getBuildingFacadeTexture(variant = 0) {
    return getCached(`facade_${variant}`, () => {
      const c = makeCanvas(256, 512);
      if (!c) return null;
      const ctx = c.getContext("2d");

      const styles = [
        { wall: "#1e293b", glass: "#386b99", lit: "#fef08a", mullion: "#0f172a", spandrel: "#334155" },
        { wall: "#334155", glass: "#4b83b3", lit: "#e0f2fe", mullion: "#1e293b", spandrel: "#475569" },
        { wall: "#94a3b8", glass: "#2c4c6b", lit: "#fde68a", mullion: "#64748b", spandrel: "#cbd5e1" },
        { wall: "#78716c", glass: "#2b3e50", lit: "#fef3c7", mullion: "#57534e", spandrel: "#a8a29e" },
      ];
      const st = styles[variant % styles.length];
      ctx.fillStyle = st.wall;
      ctx.fillRect(0, 0, 256, 512);

      const cols = 8;
      const rows = 20;
      const cw = 256 / cols;
      const rh = 512 / rows;

      for (let r = 0; r < rows; r++) {
        // Horizontal floor spandrel band
        ctx.fillStyle = st.spandrel;
        ctx.fillRect(0, r * rh, 256, rh * 0.30);

        for (let col = 0; col < cols; col++) {
          const hash = ((r * 31 + col * 17 + variant * 53) * 2654435761) >>> 0;
          const isLit = (hash % 100) < 28;
          const x = col * cw + 3;
          const y = r * rh + rh * 0.30 + 1;
          const w = cw - 6;
          const h = rh * 0.64;

          // Window pane gradient (sky reflection + interior depth)
          const grad = ctx.createLinearGradient(x, y, x, y + h);
          if (isLit) {
            grad.addColorStop(0, st.lit);
            grad.addColorStop(1, "#cbd5e1");
          } else {
            grad.addColorStop(0, st.glass);
            grad.addColorStop(1, "#172538");
          }
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, w, h);

          // Window blinds on some offices
          if ((hash % 7) === 0) {
            ctx.fillStyle = "rgba(15,23,42,0.45)";
            ctx.fillRect(x, y, w, h * 0.42);
          }
        }
      }

      // Vertical steel mullions
      ctx.fillStyle = st.mullion;
      for (let col = 0; col <= cols; col++) {
        ctx.fillRect(col * cw - 1, 0, 2, 512);
      }

      return toTexture(c, 1, 1);
    });
  }

  // 3. Limestone Masonry Block Texture (Pyramids, Colosseum, Parthenon, Big Ben)
  function getStoneTexture(baseHex = "#d6be96", darkHex = "#a68b62") {
    return getCached(`stone_${baseHex}`, () => {
      const c = makeCanvas(256, 256);
      if (!c) return null;
      const ctx = c.getContext("2d");
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);

      const rows = 16;
      const rh = 256 / rows;
      ctx.strokeStyle = darkHex;
      ctx.lineWidth = 1.5;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
        const offset = (r % 2) * 16;
        for (let x = offset; x < 256; x += 32) {
          ctx.fillStyle = ((r * 13 + x) % 3 === 0) ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.05)";
          ctx.fillRect(x + 1, y + 1, 30, rh - 2);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rh); ctx.stroke();
        }
      }
      return toTexture(c, 2, 2);
    });
  }

  // 4. Big Ben Illuminated Clock Dial Texture (Roman Numerals & Hands)
  function getClockFaceTexture() {
    return getCached("bigben_clock", () => {
      const c = makeCanvas(256, 256);
      if (!c) return null;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#574736";
      ctx.fillRect(0, 0, 256, 256);

      // Ornate gold outer frame & illuminated opal dial
      ctx.beginPath();
      ctx.arc(128, 128, 108, 0, Math.PI * 2);
      ctx.fillStyle = "#fef9e7";
      ctx.fill();
      ctx.lineWidth = 14;
      ctx.strokeStyle = "#b45309";
      ctx.stroke();

      // Inner minute ring
      ctx.beginPath();
      ctx.arc(128, 128, 86, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#1e293b";
      ctx.stroke();

      // 12 Roman numerals
      const nums = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 18px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
        ctx.fillText(nums[i], 128 + Math.cos(ang) * 70, 128 + Math.sin(ang) * 70);
      }

      // Hour & minute hands (10:10 iconic pose)
      ctx.strokeStyle = "#0f172a";
      ctx.lineCap = "round";
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(94, 98); ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(176, 86); ctx.stroke();
      ctx.beginPath(); ctx.arc(128, 128, 7, 0, Math.PI * 2); ctx.fillStyle = "#b45309"; ctx.fill();

      return toTexture(c, 1, 1);
    });
  }

  // 5. Naval Steel Hull Texture
  function getNavalSteelTexture() {
    return getCached("naval_steel", () => {
      const c = makeCanvas(256, 256);
      if (!c) return null;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#5c6b7a";
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "rgba(30,41,59,0.35)";
      ctx.lineWidth = 1;
      for (let y = 0; y < 256; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
      }
      for (let x = 0; x < 256; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
      }
      return toTexture(c, 2, 1);
    });
  }

  // 6. Urban Asphalt Street Texture (dark asphalt, double-yellow centerline, white dashed lane lines)
  function getRoadTexture() {
    return getCached("urban_road", () => {
      const c = makeCanvas(256, 256);
      if (!c) return null;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#2b3038";
      ctx.fillRect(0, 0, 256, 256);
      // Subtle aggregate grain
      for (let i = 0; i < 1200; i++) {
        const v = 36 + ((i * 29) % 18);
        ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
        ctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
      }
      // Concrete sidewalks along both outer edges
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(0, 0, 28, 256);
      ctx.fillRect(228, 0, 28, 256);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(26, 0, 3, 256);
      ctx.fillRect(227, 0, 3, 256);
      // Double yellow center stripe
      ctx.fillStyle = "#eab308";
      ctx.fillRect(123, 0, 4, 256);
      ctx.fillRect(129, 0, 4, 256);
      // White dashed lane dividers
      ctx.fillStyle = "#e2e8f0";
      for (let y = 12; y < 256; y += 44) {
        ctx.fillRect(76, y, 3, 22);
        ctx.fillRect(177, y, 3, 22);
      }
      return toTexture(c, 1, 2);
    });
  }

  // 7. 4-Way Asphalt Intersection Texture (clean dark asphalt + crisp white zebra crosswalks on all 4 sides)
  function getIntersectionTexture() {
    return getCached("urban_intersection", () => {
      const c = makeCanvas(256, 256);
      if (!c) return null;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#2b3038";
      ctx.fillRect(0, 0, 256, 256);
      // Corner sidewalk aprons
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(0, 0, 28, 28);
      ctx.fillRect(228, 0, 28, 28);
      ctx.fillRect(0, 228, 28, 28);
      ctx.fillRect(228, 228, 28, 28);
      // 4 crisp white zebra crosswalks + stop bars
      ctx.fillStyle = "#f1f5f9";
      for (let i = 36; i <= 204; i += 20) {
        ctx.fillRect(i, 6, 11, 22);     // North crosswalk
        ctx.fillRect(i, 228, 11, 22);   // South crosswalk
        ctx.fillRect(6, i, 22, 11);     // West crosswalk
        ctx.fillRect(228, i, 22, 11);   // East crosswalk
      }
      return toTexture(c, 1, 1);
    });
  }

  // 8. Urban Concrete Sidewalk Paving Grid Texture (for city blocks between avenues)
  function getSidewalkTexture() {
    return getCached("urban_sidewalk", () => {
      const c = makeCanvas(256, 256);
      if (!c) return null;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 32) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
      return toTexture(c, 2, 2);
    });
  }

  DS.PBRTextures = {
    getCarrierDeckTexture,
    getBuildingFacadeTexture,
    getStoneTexture,
    getClockFaceTexture,
    getNavalSteelTexture,
    getRoadTexture,
    getIntersectionTexture,
    getSidewalkTexture,
  };
})(window);
