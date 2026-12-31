/**
 * custom_country_ui.js
 * Step-by-step "🏴 My Country" Shop Tab UI:
 * - Step 1: Buy & Draw Land on Map (with custom name & border color)
 * - Step 2: Paint Geography (FREE inside your country: Volcano, Mountains, Plains, Desert, Snow, Lake)
 * - Step 3: Build Places (City, Airport, Helipad, Parking Lot, Seaport)
 * - Step 4: Upgrade Military (Air Force, Army, Navy)
 * - Step 5: Declare War (Your Country vs. Any Nation) & Fast Travel to your Country
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function renderMyCountryShopTab(listEl, view3d, closeShop, rerenderShop) {
    if (!listEl || !DS.customCountry) return;
    listEl.innerHTML = "";
    const mgr = DS.customCountry;

    const addFullCard = (title, bodyHtml, actionsBuilder) => {
      const card = document.createElement("div");
      card.className = "shop-item";
      card.style.gridColumn = "1 / -1";
      card.style.flexDirection = "column";
      card.style.alignItems = "stretch";
      card.style.gap = "10px";
      const head = document.createElement("div");
      head.innerHTML = `<div class="shop-item-title">${title}</div><div class="shop-item-meta" style="color:#cbd5e1;">${bodyHtml}</div>`;
      card.appendChild(head);
      if (actionsBuilder) {
        const act = document.createElement("div");
        act.style.display = "flex";
        act.style.flexWrap = "wrap";
        act.style.gap = "8px";
        actionsBuilder(act);
        card.appendChild(act);
      }
      listEl.appendChild(card);
    };

    // STEP 1: No country yet -> Draw Land on Map!
    if (!mgr.hasCountry()) {
      addFullCard(
        "🏴 Step 1: Buy & Draw Your Own Country",
        "Draw your country's borders anywhere on Earth (ocean island or mainland). Price scales with land area (starting at 2,500 🪙).",
        (act) => {
          const nameInput = document.createElement("input");
          nameInput.type = "text";
          nameInput.value = "Nova Republic";
          nameInput.placeholder = "Country Name";
          nameInput.style.cssText = "padding:6px 10px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-weight:700;";
          const colorInput = document.createElement("input");
          colorInput.type = "color";
          colorInput.value = "#38bdf8";
          colorInput.style.cssText = "width:38px;height:32px;border:none;border-radius:6px;background:transparent;cursor:pointer;";
          const drawBtn = document.createElement("button");
          drawBtn.type = "button";
          drawBtn.className = "btn btn-primary btn-small";
          drawBtn.textContent = "🗺️ Draw Borders on Earth Map";
          drawBtn.addEventListener("click", () => {
            closeShop();
            if (DS.openCountryMapMode) {
              DS.openCountryMapMode("draw_land", { name: nameInput.value, color: colorInput.value });
            }
          });
          act.appendChild(nameInput);
          act.appendChild(colorInput);
          act.appendChild(drawBtn);
        }
      );
      return;
    }

    const c = mgr.country;
    const power = mgr.getPower();

    // Country Overview Banner
    addFullCard(
      `🏴 ${c.name} · ⚡ Military Power: ${power} · 📐 Area: ${c.area}°²`,
      `Places Built: ${(c.places || []).length} · Geography Zones: ${(c.geoZones || []).length} · Wars Won: ${c.warsWon || 0}`,
      (act) => {
        const visitBtn = document.createElement("button");
        visitBtn.type = "button";
        visitBtn.className = "btn btn-primary btn-small";
        visitBtn.textContent = "🧭 Fast Travel to My Country";
        visitBtn.addEventListener("click", () => {
          closeShop();
          if (DS.fastTravelToCountry) DS.fastTravelToCountry(c.center.lon, c.center.lat, c.name);
        });
        act.appendChild(visitBtn);
        if (mgr.activeWar) {
          const peaceBtn = document.createElement("button");
          peaceBtn.type = "button";
          peaceBtn.className = "btn btn-small";
          peaceBtn.textContent = `🕊️ Make Peace with ${mgr.activeWar.enemyName}`;
          peaceBtn.addEventListener("click", () => {
            mgr.makePeace(view3d);
            rerenderShop();
          });
          act.appendChild(peaceBtn);
        } else {
          const warBtn = document.createElement("button");
          warBtn.type = "button";
          warBtn.className = "btn btn-danger btn-small";
          warBtn.textContent = "⚔️ Step 5: Declare War on a Nation";
          warBtn.addEventListener("click", () => {
            closeShop();
            if (DS.openCountryMapMode) DS.openCountryMapMode("declare_war", {});
          });
          act.appendChild(warBtn);
        }
      }
    );

    // STEP 2: Geography Painter (FREE inside your country)
    addFullCard(
      "🌋 Step 2: Paint Geography (FREE inside your country)",
      "Pick a terrain type and click inside your country's borders on the Earth map to sculpt 3D terrain!",
      (act) => {
        for (const [key, g] of Object.entries(DS.COUNTRY_GEO_TYPES || {})) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-small";
          btn.textContent = `${g.icon} ${g.label} (Free)`;
          btn.addEventListener("click", () => {
            closeShop();
            if (DS.openCountryMapMode) DS.openCountryMapMode("paint_geo", { geoType: key });
          });
          act.appendChild(btn);
        }
      }
    );

    // STEP 3: Build Places (Cities, Airports, Helipads, Parking Lots, Seaports)
    addFullCard(
      "🏙️ Step 3: Build Places (Only inside your country)",
      "Each place spawns in 3D inside your borders and boosts your Country Power (+8 ⚡).",
      (act) => {
        for (const [key, p] of Object.entries(DS.COUNTRY_PLACE_COSTS || {})) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-primary btn-small";
          btn.textContent = `${p.icon} ${p.label} (${p.price.toLocaleString()} 🪙)`;
          btn.addEventListener("click", () => {
            closeShop();
            if (DS.openCountryMapMode) DS.openCountryMapMode("place_hub", { placeType: key });
          });
          act.appendChild(btn);
        }
      }
    );

    // STEP 4: Military Upgrades
    addFullCard(
      "🛡️ Step 4: Upgrade Military Power",
      "Stronger Air Force, Army & Navy increase your Country Power to challenge superpowers & help in future Boss Fights!",
      (act) => {
        for (const b of DS.COUNTRY_MILITARY_BRANCHES || []) {
          const lv = (c.military && c.military[b.key]) || 0;
          const cost = mgr.getMilitaryUpgradeCost(b.key);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = lv >= 5 ? "btn btn-small" : "btn btn-primary btn-small";
          btn.disabled = lv >= 5 || (DS.coins && DS.coins.balance < cost);
          btn.textContent = lv >= 5
            ? `${b.icon} ${b.label} · MAX (Lv.5)`
            : `${b.icon} ${b.label} · Lv.${lv} → ${lv + 1} (${cost.toLocaleString()} 🪙)`;
          btn.addEventListener("click", () => {
            const res = mgr.upgradeMilitary(b.key);
            if (res.ok) rerenderShop();
          });
          act.appendChild(btn);
        }
      }
    );
  }

  DS.renderMyCountryShopTab = renderMyCountryShopTab;
})(window);
