/**
 * vehicle_shop.js
 * Coin Vehicle Shop UI & purchase manager:
 * - Reads catalog, prices, icons & categories directly from DS.CONFIG.shop (config/game_config.json)
 * - Deducts coins via DS.coins.spend() and permanently adds purchased vehicles to DS.inventory
 * - Supports instant "Call Here" summoning of any owned Sea, Land, or Air vehicle!
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  class VehicleShop {
    constructor() {
      this._panelEl = null;
      this._listEl = null;
      this._balanceEl = null;
      this._btnEl = null;
      this._closeBtnEl = null;
      this._view3d = null;
      this._activeCategory = "All";
    }

    getCatalog() {
      const all = (DS.CONFIG && Array.isArray(DS.CONFIG.shop)) ? DS.CONFIG.shop : [];
      return all.filter((it) => {
        if (it.kind === "kraken_bait") {
          return Boolean(DS.bossProgress && DS.bossProgress.isLv1Defeated() && !DS.bossProgress.isLv2Defeated());
        }
        if (it.kind === "alien_beacon") {
          return Boolean(DS.bossProgress && DS.bossProgress.isLv2Defeated() && !(DS.bossProgress.isLv3Defeated && DS.bossProgress.isLv3Defeated()));
        }
        if (it.kind === "antimatter_core") {
          return Boolean(DS.bossProgress && DS.bossProgress.isLv3Defeated && DS.bossProgress.isLv3Defeated());
        }
        if (it.kind === "restore_earth") {
          return Boolean(DS.activePlanet !== "mars" && DS.alienSupernova && DS.alienSupernova.nebulaActive && !(DS.alienSupernova.isEarthRestored && DS.alienSupernova.isEarthRestored()));
        }
        if (it.kind === "world_peace") {
          return Boolean(DS.activePlanet !== "mars" && !(DS.worldPeace && DS.worldPeace.isActive()));
        }
        return true;
      });
    }

    isInWasteland() {
      // Unlock Shop in the post-Supernova planetary wasteland so players can buy items & choose to restore Earth!
      if (DS.alienSupernova && DS.alienSupernova.nebulaActive) return false;
      return Boolean(this._view3d && this._view3d.nukes && this._view3d.nukes._inRadiation);
    }

    buy(kind) {
      const item = this.getCatalog().find((x) => x.kind === kind);
      if (!item || !DS.coins || !DS.inventory) return { ok: false, reason: "Item unavailable" };
      if (this.isInWasteland()) return { ok: false, reason: "Cannot buy inside Nuclear Wasteland" };
      const maxCap = kind === "medpack" ? 3 : (kind === "rad_away" || kind === "kraken_bait" || kind === "alien_beacon") ? 1 : Infinity;
      if (maxCap < Infinity) {
        const curCnt = DS.inventory.items.filter((it) => it.kind === kind).length;
        if (curCnt >= maxCap) return { ok: false, reason: `Max ${maxCap} carried` };
      }
      if (DS.coins.balance < item.price) {
        return { ok: false, reason: `Need ${item.price.toLocaleString()} 🪙` };
      }
      const spent = DS.coins.spend(item.price, `Bought ${item.label}`);
      if (!spent) return { ok: false, reason: "Insufficient coins" };
      if (kind === "world_peace" && DS.worldPeace) {
        DS.worldPeace.activate(this._view3d);
        this.render();
        return { ok: true, item };
      }
      DS.inventory.add(item.kind, item.label);
      this.render();
      return { ok: true, item };
    }

    bindDom({ btnEl, panelEl, listEl, balanceEl, closeBtnEl, tabsEl, view3d }) {
      this._btnEl = btnEl;
      this._panelEl = panelEl;
      this._listEl = listEl;
      this._balanceEl = balanceEl;
      this._closeBtnEl = closeBtnEl;
      this._tabsEl = tabsEl;
      this._view3d = view3d;

      if (this._btnEl) {
        this._btnEl.addEventListener("click", () => {
          this.toggle();
        });
      }
      if (this._closeBtnEl) {
        this._closeBtnEl.addEventListener("click", () => this.close());
      }
      if (this._tabsEl) {
        this._tabsEl.addEventListener("click", (e) => {
          const tab = e.target.closest("[data-shop-cat]");
          if (!tab) return;
          this._activeCategory = tab.getAttribute("data-shop-cat") || "All";
          for (const b of this._tabsEl.querySelectorAll("[data-shop-cat]")) {
            b.classList.toggle("active", b === tab);
          }
          this.render();
        });
      }
      if (DS.coins) {
        const prev = DS.coins.onChange;
        DS.coins.onChange = (bal) => {
          if (prev) prev(bal);
          if (this._panelEl && !this._panelEl.classList.contains("hidden")) {
            this.render();
          }
        };
      }
      this.render();
    }

    setVisible(vis) {
      if (this._btnEl) this._btnEl.classList.toggle("hidden", !vis);
      if (!vis) this.close();
    }

    toggle() {
      if (!this._panelEl) return;
      const opening = this._panelEl.classList.contains("hidden");
      this._panelEl.classList.toggle("hidden", !opening);
      if (this._view3d && this._view3d.setPauseReason) {
        this._view3d.setPauseReason("shop", opening);
      }
      if (opening) this.render();
    }

    close() {
      if (this._panelEl) this._panelEl.classList.add("hidden");
      if (this._view3d && this._view3d.setPauseReason) {
        this._view3d.setPauseReason("shop", false);
      }
    }

    render() {
      if (!this._listEl) return;
      const bal = DS.coins ? DS.coins.balance : 0;
      if (this._balanceEl) this._balanceEl.textContent = bal.toLocaleString();

      if (this._activeCategory === "MyCountry" && DS.renderMyCountryShopTab) {
        DS.renderMyCountryShopTab(this._listEl, this._view3d, () => this.close(), () => this.render());
        return;
      }
      if (this._activeCategory === "Sell") {
        this._renderSellTab();
        return;
      }

      const items = this.getCatalog().filter(
        (it) => this._activeCategory === "All" || it.category === this._activeCategory
      );
      const ownedCounts = new Map();
      if (DS.inventory && Array.isArray(DS.inventory.items)) {
        for (const it of DS.inventory.items) {
          ownedCounts.set(it.kind, (ownedCounts.get(it.kind) || 0) + 1);
        }
      }

      this._listEl.innerHTML = "";
      const inWasteland = this.isInWasteland();
      if (inWasteland) {
        const warn = document.createElement("div");
        warn.className = "shop-item";
        warn.style.gridColumn = "1 / -1";
        warn.style.borderColor = "#f97316";
        warn.style.background = "rgba(67, 20, 7, 0.92)";
        warn.innerHTML = `<div class="shop-item-title" style="color:#fdba74;">☢️ SHOP PURCHASES LOCKED INSIDE NUCLEAR WASTELAND — Exit the radiation zone to buy new items or resupply!</div>`;
        this._listEl.appendChild(warn);
      }
      for (const item of items) {
        const canAfford = bal >= item.price;
        const owned = ownedCounts.get(item.kind) || 0;
        const row = document.createElement("div");
        row.className = "shop-item";

        const info = document.createElement("div");
        info.className = "shop-item-info";
        info.innerHTML =
          `<div class="shop-item-title">${item.icon} ${item.label}</div>` +
          `<div class="shop-item-meta">${item.category} · 🪙 ${item.price.toLocaleString()}${owned > 0 ? ` · Owned ×${owned}` : ""}</div>`;

        const actions = document.createElement("div");
        actions.className = "shop-item-actions";

        const buyBtn = document.createElement("button");
        buyBtn.type = "button";
        const isMedItem = item.kind === "medpack" || item.kind === "rad_away";
        const maxMedCap = item.kind === "medpack" ? 3 : item.kind === "rad_away" ? 1 : Infinity;
        const atMedCap = isMedItem && owned >= maxMedCap;
        const isGearItem = !isMedItem && (item.category === "Armor" || item.kind === "hazmat" || String(item.kind).startsWith("armor_"));
        const alreadyOwnedGear = isGearItem && owned > 0;
        const isEquippedGear = alreadyOwnedGear && DS.getEquippedArmor && DS.getEquippedArmor() === item.kind;
        const blockedByRad = inWasteland && !alreadyOwnedGear;
        buyBtn.className = (isEquippedGear || atMedCap) ? "btn btn-small" : (!blockedByRad && (alreadyOwnedGear || canAfford)) ? "btn btn-primary btn-small" : "btn btn-small shop-btn-locked";
        buyBtn.disabled = isEquippedGear || atMedCap || blockedByRad || (!alreadyOwnedGear && !canAfford);
        buyBtn.textContent = isEquippedGear ? "Equipped ✓" : atMedCap ? `Max (${owned}/${maxMedCap})` : alreadyOwnedGear ? "Equip" : blockedByRad ? "☢️ Locked" : canAfford ? `Buy` : `🔒 ${item.price.toLocaleString()}`;
        buyBtn.addEventListener("click", () => {
          if (alreadyOwnedGear) {
            if (DS.setEquippedArmor) DS.setEquippedArmor(item.kind, this._view3d);
            this.render();
            return;
          }
          const res = this.buy(item.kind);
          if (res.ok && isGearItem && DS.setEquippedArmor) {
            DS.setEquippedArmor(item.kind, this._view3d);
            this.render();
          }
        });
        actions.appendChild(buyBtn);

        if (owned > 0 && !isGearItem && this._view3d) {
          const isAnyNuke = item.kind === "nuke" || item.kind === "mega_nuke";
          const isRestore = String(item.kind).startsWith("restore_");
          const callBtn = document.createElement("button");
          callBtn.type = "button";
          callBtn.className = isAnyNuke ? "btn btn-small btn-danger" : isRestore ? "btn btn-small btn-primary" : "btn btn-small";
          callBtn.textContent = item.kind === "alien_beacon" ? "📡 Summon Lv.3" : item.kind === "kraken_bait" ? "🐙 Drop Bait" : item.kind === "rad_away" ? "Use (G)" : item.kind === "medpack" ? "Use (H)" : item.kind === "mega_nuke" ? "☄️ Detonate" : item.kind === "nuke" ? "☢️ Detonate" : isRestore ? "🌱 Use on Map" : "Call";
          callBtn.title = item.kind === "alien_beacon" ? "Summon the Level 3 Alien Mothership into Earth's sky!" : item.kind === "kraken_bait" ? "Drop into the ocean to lure the Level 2 Nuclear Abyssal Kraken!" : item.kind === "rad_away" ? "Use immediately (Hotkey: G)" : item.kind === "medpack" ? "Use immediately (Hotkey: H)" : isAnyNuke ? "Pick target on the Earth map to detonate!" : isRestore ? "Pick target on the Earth map to restore!" : "Summon right next to you";
          callBtn.addEventListener("click", () => {
            if (item.kind === "alien_beacon") {
              if (DS.bossManager && DS.bossManager.alien) {
                DS.bossManager.alien.spawnLevel3Boss(this._view3d, true);
              }
              this.close();
              return;
            }
            if (item.kind === "kraken_bait") {
              if (DS.bossManager && DS.bossManager.kraken) {
                DS.bossManager.kraken.dropBaitAtPlayer(this._view3d);
              }
              this.close();
              return;
            }
            if (isMedItem) {
              if (this._view3d.nukes && this._view3d.nukes.useMedItem) this._view3d.nukes.useMedItem(item.kind, this._view3d);
              this.render();
              return;
            }
            if (item.kind === "restore_earth") {
              if (DS.inventory && DS.inventory.removeOne("restore_earth") && DS.alienSupernova && DS.alienSupernova.restoreEntireEarth) {
                DS.alienSupernova.restoreEntireEarth(this._view3d);
              }
              this.close();
              return;
            }
            if (isRestore) {
              this.close();
              if (DS.openRestoreTargetMap) DS.openRestoreTargetMap(item.kind);
              return;
            }
            if (isAnyNuke) {
              if (DS.openNukeTargetMap) DS.openNukeTargetMap(item.kind);
            } else if (this._view3d.warVehicles) {
              this._view3d.warVehicles.spawnVehicleForPlayer(item.kind, this._view3d);
            }
            this.close();
          });
          actions.appendChild(callBtn);
        }

        row.appendChild(info);
        row.appendChild(actions);
        this._listEl.appendChild(row);
      }
    }

    _getSellPrice(kind) {
      if (kind === "uranium_core") return 10000;
      if (kind === "plutonium_core") return 30000;
      if (kind === "antimatter_core") return 80000;
      if (kind === "alien_spaceship") return 150000;
      if (kind === "laser_tank") return 50000;
      if (kind === "rad_rover") return 70000;
      if (kind === "railgun_tank") return 50000;
      if (kind === "plasma_jet") return 30000;
      const cat = this.getCatalog().find((x) => x.kind === kind);
      return cat ? Math.round(cat.price * 0.8) : 1000;
    }

    _renderSellTab() {
      this._listEl.innerHTML = "";
      const items = (DS.inventory && Array.isArray(DS.inventory.items)) ? DS.inventory.items : [];
      if (items.length === 0) {
        this._listEl.innerHTML = `<div class="inv-empty">No items in Inventory to sell!</div>`;
        return;
      }
      const counts = new Map();
      for (const it of items) {
        const prev = counts.get(it.kind) || { ...it, count: 0 };
        prev.count++;
        counts.set(it.kind, prev);
      }
      for (const entry of counts.values()) {
        const sellVal = this._getSellPrice(entry.kind);
        const enh = DS.getVehicleEnhancement ? DS.getVehicleEnhancement(entry.kind) : null;
        const enhTag = enh ? (enh === "antimatter" ? " · 🟣 Antimatter" : enh === "plutonium" ? " · 🔵 Plutonium" : " · 🟢 Uranium") : "";
        const row = document.createElement("div");
        row.className = "shop-item";
        row.innerHTML =
          `<div class="shop-item-info"><div class="shop-item-title">${entry.icon} ${entry.label}${enhTag} ×${entry.count}</div>` +
          `<div class="shop-item-meta">Sell Value: 🪙 ${sellVal.toLocaleString()} each</div></div>`;
        const actions = document.createElement("div");
        actions.className = "shop-item-actions";
        const sellBtn = document.createElement("button");
        sellBtn.type = "button";
        sellBtn.className = "btn btn-primary btn-small";
        sellBtn.textContent = `Sell 1 (+${sellVal.toLocaleString()} 🪙)`;
        sellBtn.addEventListener("click", () => {
          if (DS.inventory && DS.inventory.removeOne(entry.kind)) {
            if (DS.coins) DS.coins.add(sellVal, `Sold ${entry.label}`);
            if (DS.getEquippedArmor && DS.getEquippedArmor() === entry.kind && !DS.inventory.items.some((x) => x.kind === entry.kind)) {
              if (DS.setEquippedArmor) DS.setEquippedArmor(null, this._view3d);
            }
            this.render();
          }
        });
        actions.appendChild(sellBtn);
        row.appendChild(actions);
        this._listEl.appendChild(row);
      }
    }
  }

  DS.shop = new VehicleShop();
  DS.VehicleShop = VehicleShop;
})(window);
