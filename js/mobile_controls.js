/**
 * mobile_controls.js
 * Responsive Multi-Touch Virtual Joystick & Action Buttons for Phones & Tablets:
 * - Auto-activates on touchscreens (or narrow mobile viewports) when in Play Mode
 * - Left thumb virtual joystick maps smoothly to W/A/S/D + Shift (sprint when pushed full)
 * - Right thumb action buttons trigger E (Board/Exit), Space (Jump/Escape), Q (Fire),
 *   C (360° Super Laser), H (Medpack), G (Rad-Away), and P (Periscope)
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function isTouchDevice() {
    return (
      "ontouchstart" in global ||
      (global.navigator && global.navigator.maxTouchPoints > 0) ||
      (global.matchMedia && global.matchMedia("(pointer: coarse)").matches)
    );
  }

  function fireKey(key, code, down) {
    const ev = new KeyboardEvent(down ? "keydown" : "keyup", {
      key,
      code: code || key,
      bubbles: true,
      cancelable: true,
    });
    global.dispatchEvent(ev);
  }

  function initMobileControls() {
    const wrap = document.getElementById("mobile-controls");
    const joyBase = document.getElementById("touch-joy-base");
    const joyKnob = document.getElementById("touch-joy-knob");
    if (!wrap || !joyBase || !joyKnob) return;

    const touchEnabled = isTouchDevice();
    if (!touchEnabled) return;

    // Keep visibility & contextual buttons synced with Play Mode + Inventory + Active Vehicle!
    const btnMed = document.getElementById("tbtn-med");
    const btnRad = document.getElementById("tbtn-rad");
    const btnScope = document.getElementById("tbtn-scope");
    const btnSuper = document.getElementById("tbtn-super");
    const btnRev = document.getElementById("tbtn-rev");
    const btnDive = document.getElementById("tbtn-dive");
    const btnHold = document.getElementById("tbtn-hold");

    setInterval(() => {
      const home = document.getElementById("home-screen");
      const shop = document.getElementById("shop-panel");
      const inv = document.getElementById("inventory-panel");
      const map = document.getElementById("fullmap-modal");
      const pause = document.getElementById("pause-overlay");
      const blocked =
        (home && !home.classList.contains("hidden")) ||
        (shop && !shop.classList.contains("hidden")) ||
        (inv && !inv.classList.contains("hidden")) ||
        (map && !map.classList.contains("hidden")) ||
        (pause && !pause.classList.contains("hidden"));
      wrap.classList.toggle("hidden", blocked);
      if (blocked) return;

      const items = (DS.inventory && Array.isArray(DS.inventory.items)) ? DS.inventory.items : [];
      if (btnMed) btnMed.classList.toggle("hidden", !items.some((it) => it.kind === "medpack"));
      if (btnRad) btnRad.classList.toggle("hidden", !items.some((it) => it.kind === "rad_away"));

      const speedHud = document.getElementById("flight-speed-hud");
      const inVehicle = Boolean(speedHud && !speedHud.classList.contains("hidden"));
      const view = DS.shop && DS.shop._view3d;
      const ac = view ? view._activeAircraft : null;
      const isSub = Boolean(ac && ac.canDive);
      const isAir = Boolean(ac && (ac.type === "airplane" || ac.type === "fighter" || ac.type === "helicopter" || ac.type === "attack_heli"));
      const isLaserTank = Boolean(ac && ac.kind === "laser_tank");

      if (btnScope) btnScope.classList.toggle("hidden", !isSub);
      if (btnDive) btnDive.classList.toggle("hidden", !isSub);
      if (btnSuper) btnSuper.classList.toggle("hidden", !isLaserTank);
      if (btnRev) btnRev.classList.toggle("hidden", !inVehicle);
      if (btnHold) btnHold.classList.toggle("hidden", !isAir);
    }, 220);

    // Multi-touch Left Virtual Joystick
    let joyPointerId = null;
    let joyCenterX = 0, joyCenterY = 0;
    const maxR = 44;
    const activeDirs = { up: false, down: false, left: false, right: false, shift: false };

    function setDir(name, key, code, val) {
      if (activeDirs[name] === val) return;
      activeDirs[name] = val;
      fireKey(key, code, val);
    }

    function resetJoystick() {
      joyPointerId = null;
      joyKnob.style.transform = "translate(0px, 0px)";
      // Use Arrow keys (NOT "d"!) so steering right in a plane/heli NEVER triggers D (self-destruct eject)!
      setDir("up", "ArrowUp", "ArrowUp", false);
      setDir("down", "ArrowDown", "ArrowDown", false);
      setDir("left", "ArrowLeft", "ArrowLeft", false);
      setDir("right", "ArrowRight", "ArrowRight", false);
      setDir("shift", "Shift", "ShiftLeft", false);
    }

    function updateJoystick(clientX, clientY) {
      const dx = clientX - joyCenterX;
      const dy = clientY - joyCenterY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxR, dist);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      joyKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

      const nx = dx / maxR;
      const ny = dy / maxR;
      setDir("up", "ArrowUp", "ArrowUp", ny < -0.28);
      setDir("down", "ArrowDown", "ArrowDown", ny > 0.28);
      setDir("left", "ArrowLeft", "ArrowLeft", nx < -0.28);
      setDir("right", "ArrowRight", "ArrowRight", nx > 0.28);
      setDir("shift", "Shift", "ShiftLeft", dist > maxR * 0.88);
    }

    joyBase.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      joyPointerId = e.pointerId;
      const rect = joyBase.getBoundingClientRect();
      joyCenterX = rect.left + rect.width * 0.5;
      joyCenterY = rect.top + rect.height * 0.5;
      if (joyBase.setPointerCapture) joyBase.setPointerCapture(e.pointerId);
      updateJoystick(e.clientX, e.clientY);
    });

    joyBase.addEventListener("pointermove", (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      e.stopPropagation();
      updateJoystick(e.clientX, e.clientY);
    });

    joyBase.addEventListener("pointerup", (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      resetJoystick();
    });
    joyBase.addEventListener("pointercancel", resetJoystick);

    // Right-side Touch Action Buttons
    for (const btn of wrap.querySelectorAll("[data-touch-key]")) {
      const key = btn.getAttribute("data-touch-key");
      const code = btn.getAttribute("data-touch-code") || key;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add("pressed");
        fireKey(key, code, true);
      });
      const release = (e) => {
        e.preventDefault();
        btn.classList.remove("pressed");
        fireKey(key, code, false);
      };
      btn.addEventListener("pointerup", release);
      btn.addEventListener("pointercancel", release);
      btn.addEventListener("pointerleave", () => {
        if (btn.classList.contains("pressed")) {
          btn.classList.remove("pressed");
          fireKey(key, code, false);
        }
      });
    }

    // 2-Finger Pinch-to-Zoom on 3D Viewport & Full-Screen Earth Map (smooth zoom in/out on iPad/mobile!)
    const attachPinchZoom = (el, getTarget) => {
      if (!el) return;
      let lastDist = 0;
      el.addEventListener("touchmove", (e) => {
        if (e.touches.length === 2) {
          e.preventDefault();
          const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          if (lastDist > 0) {
            const delta = (lastDist - d) * 1.6;
            const mx = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
            const my = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
            const tgt = getTarget();
            if (tgt) tgt.dispatchEvent(new WheelEvent("wheel", { deltaY: delta, clientX: mx, clientY: my, bubbles: true, cancelable: true }));
          }
          lastDist = d;
        }
      }, { passive: false });
      el.addEventListener("touchend", () => { lastDist = 0; });
    };
    const threeWrap = document.getElementById("three-container");
    attachPinchZoom(threeWrap, () => threeWrap && threeWrap.querySelector("canvas"));
    const fullmapCanvas = document.getElementById("fullmap-canvas");
    attachPinchZoom(fullmapCanvas, () => fullmapCanvas);
  }

  DS.initMobileControls = initMobileControls;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initMobileControls);
    else initMobileControls();
  }
})(window);
