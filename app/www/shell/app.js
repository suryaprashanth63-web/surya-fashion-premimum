// Accounts are stored on this phone only. Replace with the MongoDB backend API before launch.
/* SURYA Fashion Premium — Mobile App Shell Router & Screen Logic */
(function () {
  "use strict";

  const products = window.SURYA_PRODUCTS || [];
  const categories = window.SURYA_CATEGORIES || [];
  const cartApi = window.SURYA_CART;
  const ORDERS_KEY = "surya_orders";
  const USERS_KEY = "surya_users";
  const SESSION_KEY = "surya_session";
  const PBKDF2_ITERATIONS = 100000;
  const BRAND_WELCOME_DURATION_MS = 1500;
  const INTERACTIVE_SCREENS = new Set(["home", "shop", "detail", "bag", "orders", "confirm", "track"]);
  const ORDER_STAGES = ["Order Placed", "Packed at Studio", "Shipped", "Delivered"];
  const isAdminMode = new URLSearchParams(window.location.search).get("admin") === "1";
  const canHoverFine = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);

  const SCREEN_TITLES = {
    auth: "Account",
    "brand-welcome": "Welcome",
    home: "Home",
    shop: "Shop",
    detail: "",
    bag: "Bag",
    orders: "Orders",
    confirm: "Order Confirmed",
    track: "Track Order"
  };

  let currentScreen = "brand-welcome";
  let navHistory = [];
  let activeCat = "all";
  let searchQuery = "";
  let currentPieceIdx = 0;
  let selectedSize = "M";
  let lastConfirmedId = "";
  let brandWelcomeTimerId = null;

  const wmEl = document.getElementById("app-wm");
  const wmText = document.getElementById("app-wm-text");
  const screenLabel = document.getElementById("shell-screen-label");

  function showToast(msg) {
    const t = document.getElementById("app-toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._tid);
    t._tid = setTimeout(() => t.classList.remove("show"), 1800);
  }

  function applyTheme(piece) {
    const root = document.documentElement;
    if (!piece) {
      ["--bg", "--panel", "--card", "--line", "--ink", "--mute", "--accent", "--accent-ink", "--wm"].forEach((prop) => {
        root.style.removeProperty(prop);
      });
      document.body.classList.remove("theme-dark");
      wmEl.classList.remove("on");
      return;
    }
    const t = window.SURYA_GET_THEME(piece);
    root.style.setProperty("--bg", t.bg);
    root.style.setProperty("--panel", t.panel);
    root.style.setProperty("--card", t.dark ? t.panel : "#fffdf8");
    root.style.setProperty("--line", t.line);
    root.style.setProperty("--ink", t.ink);
    root.style.setProperty("--mute", t.mute);
    root.style.setProperty("--accent", t.accent);
    root.style.setProperty("--accent-ink", t.accentInk);
    root.style.setProperty("--wm", t.wm);
    document.body.classList.toggle("theme-dark", !!t.dark);
    wmText.textContent = piece.name;
    wmEl.classList.add("on");
  }

  function syncBadges() {
    const count = cartApi ? cartApi.getCount() : 0;
    document.querySelectorAll("[data-cart-badge]").forEach((el) => {
      el.textContent = String(count);
    });
  }

  function showScreen(name, opts) {
    const prevScreen = currentScreen;
    currentScreen = name;
    if (name !== "brand-welcome" && brandWelcomeTimerId) {
      clearTimeout(brandWelcomeTimerId);
      brandWelcomeTimerId = null;
    }

    const hideChrome = name === "auth" || name === "brand-welcome";
    document.body.classList.toggle("shell-chrome-hidden", hideChrome);
    document.querySelectorAll(".app-screen").forEach((sec) => {
      sec.classList.toggle("active", sec.id === "screen-" + name);
    });
    const activeTab =
      (name === "confirm" || name === "track") ? "orders" :
      (name === "shop" || name === "detail" || hideChrome) ? "" :
      name;

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === activeTab);
    });
    screenLabel.textContent = (SCREEN_TITLES[name] !== undefined) ? SCREEN_TITLES[name] : "";

    if (name !== "detail") {
      stopSpin();
      applyTheme(null);
    }
    window.scrollTo(0, 0);

    if (name === "home" || name === "orders") {
      updateAccountDisplay();
    }
    if (name === "bag") renderBag();
    if (name === "orders") renderOrders();
    syncBadges();

    if (!(opts && opts.fromBack) && !(opts && opts.skipHistory)) {
      if (INTERACTIVE_SCREENS.has(prevScreen) && INTERACTIVE_SCREENS.has(name) && prevScreen !== name) {
        navHistory.push(prevScreen);
        if (window.history && window.history.pushState) {
          window.history.pushState({ screen: name, stackLen: navHistory.length }, "");
        }
      }
    }
  }

  /* TAB BAR & HOME CTA NAVIGATION */
  const shopSearchInput = document.getElementById("shop-search");
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => showScreen(btn.dataset.tab));
  });
  document.getElementById("brand-home-btn").addEventListener("click", () => showScreen("home"));
  document.getElementById("home-shop-btn").addEventListener("click", () => {
    activeCat = "all";
    searchQuery = "";
    if (shopSearchInput) shopSearchInput.value = "";
    renderShopGrid();
    showScreen("shop");
  });

  /* HOME: 6 CATEGORY CARDS */
  function renderHomeCategories() {
    const rail = document.getElementById("home-cat-rail");
    const cats = categories.filter((c) => c.key !== "all");
    rail.innerHTML = "";
    cats.forEach((c) => {
      const cnt = products.filter((p) => p.group === c.key).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cat-card";
      btn.innerHTML = `<b>${c.label}</b><span>${cnt} pieces</span>`;
      btn.addEventListener("click", () => {
        activeCat = c.key;
        searchQuery = "";
        if (shopSearchInput) shopSearchInput.value = "";
        renderShopGrid();
        showScreen("shop");
      });
      rail.appendChild(btn);
    });
  }

  /* SHOP: SEARCH, 2-COL GRID & FINE-POINTER HOVER THEMES */
  function tokenMatchesHaystack(haystack, token) {
    if (haystack.includes(token)) return true;
    if (token.length > 3 && token.endsWith("ies") && haystack.includes(token.slice(0, -3) + "y")) return true;
    if (token.length > 3 && token.endsWith("es") && haystack.includes(token.slice(0, -2))) return true;
    if (token.length > 2 && token.endsWith("s") && haystack.includes(token.slice(0, -1))) return true;
    if (token.length >= 2 && haystack.includes(token + "s")) return true;
    return false;
  }

  function matchesProductSearch(p, rawQuery) {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return activeCat === "all" || p.group === activeCat;
    const haystack = [
      p.name || "",
      p.category || ""
    ].join(" ").toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    return tokens.every((tok) => tokenMatchesHaystack(haystack, tok));
  }

  function renderShopGrid() {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => matchesProductSearch(p, q));
    document.getElementById("shop-count").textContent = `${list.length} ${list.length === 1 ? "piece" : "pieces"}`;
    const grid = document.getElementById("shop-grid");
    grid.innerHTML = "";

    if (!list.length) {
      grid.innerHTML = `<p style="grid-column:1/-1;color:var(--mute);padding:18px 0;">No pieces match your search.</p>`;
      return;
    }

    list.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "prod-tile";
      const cls = p.fitMode === "cover" ? "prod-tile-img cover" : "prod-tile-img contain";
      const bgStyle = (p.fitMode !== "cover" && p.bgMat && p.bgMat !== "none") ? ` style="background:${p.bgMat};"` : "";
      const imgSrc = cartApi ? cartApi.resolveAsset(p.image) : "../shared/" + p.image;
      btn.innerHTML = `
        <div class="${cls}"${bgStyle}><img src="${imgSrc}" alt="${p.name}" loading="lazy" decoding="async" /></div>
        <span class="prod-tile-name">${p.name}</span>
        <span class="prod-tile-price">${p.price}</span>
      `;
      if (canHoverFine) {
        btn.addEventListener("pointerenter", (e) => {
          if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
          const theme = window.SURYA_GET_THEME ? window.SURYA_GET_THEME(p) : null;
          if (theme) btn.style.setProperty("--hover-accent", theme.accent);
          applyTheme(p);
        });
        btn.addEventListener("pointerleave", (e) => {
          if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
          btn.style.removeProperty("--hover-accent");
          if (currentScreen === "shop") applyTheme(null);
        });
      }
      btn.addEventListener("click", () => {
        btn.style.removeProperty("--hover-accent");
        openProductDetail(p.id);
      });
      grid.appendChild(btn);
    });
  }

  shopSearchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    activeCat = "all";
    renderShopGrid();
  });

  /* PRODUCT DETAIL SCREEN + 3D STAGE */
  const stage = document.getElementById("app-stage");
  const slab = document.getElementById("app-slab");
  const spinBtn = document.getElementById("detail-spin-btn");
  let rx = 5, ry = -14;
  let dragging = false, sx = 0, sy = 0, brx = rx, bry = ry;
  let spinning = false, spinRaf = null;

  function applyRot(smooth) {
    slab.classList.toggle("smooth", !!smooth);
    slab.style.setProperty("--rx", rx.toFixed(1) + "deg");
    slab.style.setProperty("--ry", ry.toFixed(1) + "deg");
  }

  function stopSpin() {
    spinning = false;
    spinBtn.classList.remove("active");
    if (spinRaf) cancelAnimationFrame(spinRaf);
  }

  function startSpin() {
    spinning = true;
    spinBtn.classList.add("active");
    slab.classList.remove("smooth");
    const step = () => {
      if (!spinning) return;
      ry = (ry + 0.6) % 360;
      applyRot(false);
      spinRaf = requestAnimationFrame(step);
    };
    spinRaf = requestAnimationFrame(step);
  }

  stage.addEventListener("pointerdown", (e) => {
    stopSpin();
    dragging = true;
    sx = e.clientX;
    sy = e.clientY;
    brx = rx;
    bry = ry;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    ry = bry + (e.clientX - sx) * 0.55;
    rx = Math.max(-32, Math.min(32, brx - (e.clientY - sy) * 0.35));
    applyRot(false);
  });
  stage.addEventListener("pointerup", () => { dragging = false; });
  stage.addEventListener("pointercancel", () => { dragging = false; });

  spinBtn.addEventListener("click", () => { if (spinning) stopSpin(); else startSpin(); });
  document.getElementById("detail-flip-btn").addEventListener("click", () => {
    stopSpin();
    const norm = ((ry % 360) + 360) % 360;
    ry = (norm > 90 && norm < 270) ? -14 : 180;
    rx = 4;
    applyRot(true);
  });
  document.getElementById("detail-reset-btn").addEventListener("click", () => {
    stopSpin();
    rx = 5;
    ry = -14;
    applyRot(true);
  });

  function renderDetailSizes(p) {
    const info = window.SURYA_GET_SIZE_INFO ? window.SURYA_GET_SIZE_INFO(selectedSize) : "";
    document.getElementById("detail-size-info").textContent = info ? `${selectedSize} · ${info}` : selectedSize;
    const host = document.getElementById("detail-sizes");
    host.innerHTML = "";
    p.sizes.forEach((sz) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sz-btn" + (sz === selectedSize ? " active" : "");
      b.textContent = sz;
      b.addEventListener("click", () => {
        selectedSize = sz;
        renderDetailSizes(p);
      });
      host.appendChild(b);
    });
  }

  function openProductDetail(id) {
    const idx = products.findIndex((x) => x.id === id);
    if (idx < 0) return;
    currentPieceIdx = idx;
    const p = products[currentPieceIdx];

    applyTheme(p);
    document.getElementById("detail-slab-cat").textContent = p.category;
    document.getElementById("detail-back-cat").textContent = p.category;
    document.getElementById("detail-back-name").textContent = p.name;
    document.getElementById("detail-back-fabric").textContent = p.fabric;
    document.getElementById("detail-back-fit").textContent = p.fit;
    document.getElementById("detail-cat").textContent = p.category;
    document.getElementById("detail-name").textContent = p.name;
    document.getElementById("detail-price").textContent = p.price;
    document.getElementById("detail-desc").textContent = p.description;
    document.getElementById("detail-fabric").textContent = p.fabric;
    document.getElementById("detail-fit").textContent = p.fit;
    document.getElementById("detail-care").textContent = p.care;

    const art = document.getElementById("detail-art");
    art.className = "slab-art " + (p.fitMode === "cover" ? "cover" : "contain");
    art.style.background = (p.fitMode !== "cover" && p.bgMat && p.bgMat !== "none") ? p.bgMat : "";
    const img = document.getElementById("detail-img");
    img.src = cartApi ? cartApi.resolveAsset(p.image) : "../shared/" + p.image;
    img.alt = p.name;

    const col = (p.colors && p.colors[0]) || { name: "Signature", hex: "#1f1b16" };
    document.getElementById("detail-color").textContent = col.name;
    document.getElementById("detail-color-txt").textContent = col.name;
    document.getElementById("detail-swatch").style.background = col.hex;

    selectedSize = p.sizes[Math.min(1, p.sizes.length - 1)];
    renderDetailSizes(p);

    rx = 5;
    ry = -14;
    stopSpin();
    applyRot(false);
    showScreen("detail");
  }

  document.getElementById("detail-prev-btn").addEventListener("click", () => {
    const prevIdx = (currentPieceIdx - 1 + products.length) % products.length;
    openProductDetail(products[prevIdx].id);
  });
  document.getElementById("detail-next-btn").addEventListener("click", () => {
    const nextIdx = (currentPieceIdx + 1) % products.length;
    openProductDetail(products[nextIdx].id);
  });

  document.getElementById("detail-add-btn").addEventListener("click", () => {
    const p = products[currentPieceIdx];
    if (!p || !cartApi) return;
    const col = (p.colors && p.colors[0]) ? p.colors[0].name : "";
    cartApi.addItem({
      id: p.id,
      sku: p.sku,
      slug: p.slug,
      name: p.name,
      price: p.price,
      color: col,
      size: selectedSize,
      image: p.image,
      qty: 1
    });
    syncBadges();
    showToast(`Added ${p.name} (${selectedSize})`);
  });

  /* BAG SCREEN */
  function renderBag() {
    const items = cartApi ? cartApi.getItems() : [];
    const total = cartApi ? cartApi.getTotal() : 0;
    const host = document.getElementById("bag-items");
    const summaryCard = document.getElementById("bag-summary-card");
    syncBadges();

    if (!items.length) {
      host.innerHTML = `<div class="bag-empty">Your bag is empty.<br><br><button type="button" class="btn-primary app-cta" id="bag-browse-btn">Browse Shop</button></div>`;
      summaryCard.style.display = "none";
      document.getElementById("bag-browse-btn").addEventListener("click", () => showScreen("shop"));
      return;
    }

    summaryCard.style.display = "block";
    host.innerHTML = "";
    items.forEach((it, idx) => {
      const lineTotal = cartApi.formatINR(cartApi.parseINR(it.price) * (it.qty || 1));
      const row = document.createElement("div");
      row.className = "bag-card";
      row.innerHTML = `
        <img src="${cartApi.resolveAsset(it.image)}" alt="${it.name}" />
        <div>
          <div class="bag-card-title">${it.name}</div>
          <div class="bag-card-meta">Size ${it.size}${it.color ? " &middot; " + it.color : ""} &middot; <b>${lineTotal}</b></div>
          <div class="bag-card-actions">
            <div class="qty-bar">
              <button type="button" class="qty-btn" data-q="-1" aria-label="Decrease quantity">&minus;</button>
              <span>${it.qty || 1}</span>
              <button type="button" class="qty-btn" data-q="1" aria-label="Increase quantity">+</button>
            </div>
            <button type="button" class="rm-btn">Remove</button>
          </div>
        </div>
      `;
      row.querySelector('[data-q="-1"]').addEventListener("click", () => {
        cartApi.updateQuantity(idx, -1);
        renderBag();
      });
      row.querySelector('[data-q="1"]').addEventListener("click", () => {
        cartApi.updateQuantity(idx, 1);
        renderBag();
      });
      row.querySelector(".rm-btn").addEventListener("click", () => {
        cartApi.removeItem(idx);
        renderBag();
      });
      host.appendChild(row);
    });

    const formatted = cartApi.formatINR(total);
    document.getElementById("bag-subtotal").textContent = formatted;
    document.getElementById("bag-total").textContent = formatted;
  }

  document.getElementById("bag-clear-btn").addEventListener("click", () => {
    if (cartApi) cartApi.clearCart();
    renderBag();
  });
  document.getElementById("bag-checkout-btn").addEventListener("click", () => showScreen("orders"));

  /* ORDERS, CONFIRMATION & 4-STAGE TRACKING */
  function loadOrders() {
    try {
      const raw = JSON.parse(localStorage.getItem(ORDERS_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveOrders(list) {
    try { localStorage.setItem(ORDERS_KEY, JSON.stringify(list)); } catch (_) {}
  }

  function getOrderId(o) {
    return (o && (o.id || o.orderId)) || "";
  }

  function getOrderStatus(o) {
    if (!o) return ORDER_STAGES[0];
    if (o.status && ORDER_STAGES.includes(o.status)) return o.status;
    if (typeof o.stage === "number" && ORDER_STAGES[o.stage]) return ORDER_STAGES[o.stage];
    return ORDER_STAGES[0];
  }

  function getOrderDate(o) {
    return (o && (o.date || o.createdAt)) || "";
  }

  function getOrderCustomerName(o) {
    return (o && (o.customerName || (o.customer && o.customer.name))) || "";
  }

  function getOrderPhone(o) {
    return (o && (o.phone || (o.customer && o.customer.phone))) || "";
  }

  function generateUniqueOrderId(existingOrders) {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const taken = new Set(existingOrders.map((o) => getOrderId(o).toUpperCase()));
    let id = "";
    do {
      let code = "";
      for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      id = "ORD-2026-" + code;
    } while (taken.has(id));
    return id;
  }

  function updateOrderStatus(orderId, newStatus) {
    if (!ORDER_STAGES.includes(newStatus)) return;
    const all = loadOrders();
    const target = all.find((o) => getOrderId(o).toUpperCase() === orderId.toUpperCase());
    if (!target) return;
    target.status = newStatus;
    target.stage = ORDER_STAGES.indexOf(newStatus);
    saveOrders(all);
    showToast(`Status updated: ${newStatus}`);
    if (currentScreen === "orders") renderOrders();
    if (currentScreen === "track") renderTrackResult(orderId);
  }

  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt).catch(() => fallbackCopy(txt));
    }
    fallbackCopy(txt);
    return Promise.resolve();
  }

  function fallbackCopy(txt) {
    const ta = document.createElement("textarea");
    ta.value = txt;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (_) {}
    document.body.removeChild(ta);
  }

  function renderOrders() {
    const items = cartApi ? cartApi.getItems() : [];
    const total = cartApi ? cartApi.getTotal() : 0;
    const bagBox = document.getElementById("orders-bag-summary");
    const submitBtn = document.getElementById("ord-submit-btn");

    if (!items.length) {
      bagBox.innerHTML = `Your bag is currently empty. Add items in <b>Shop</b> before placing an order.`;
      submitBtn.disabled = true;
      submitBtn.style.opacity = "0.55";
    } else {
      submitBtn.disabled = false;
      submitBtn.style.opacity = "1";
      bagBox.innerHTML = `
        <b>Bag Summary (${cartApi.getCount()} items · ${cartApi.formatINR(total)})</b><br/>
        ${items.map((it) => `${it.name} (${it.size} × ${it.qty || 1})`).join("<br/>")}
      `;
    }

    const listHost = document.getElementById("app-saved-orders");
    const saved = loadOrders();
    if (!saved.length) {
      listHost.innerHTML = `<div class="saved-order-card" style="color:var(--mute);">No saved orders yet.</div>`;
      return;
    }

    listHost.innerHTML = "";
    saved.forEach((o) => {
      const oid = getOrderId(o);
      const st = getOrderStatus(o);
      const card = document.createElement("div");
      card.className = "saved-order-card";
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:8px;">
          <b>${oid}</b>
          <b>${cartApi.formatINR(o.total)}</b>
        </div>
        <div style="color:var(--mute);font-size:12px;">
          ${getOrderDate(o)} &middot; ${getOrderCustomerName(o)} (${getOrderPhone(o)})
        </div>
        <div class="saved-order-foot">
          <span class="status-pill">${st}</span>
          <button type="button" class="track-row-btn">Track</button>
        </div>
      `;
      card.querySelector(".track-row-btn").addEventListener("click", () => openTrackScreen(oid));

      if (isAdminMode) {
        const adm = document.createElement("div");
        adm.className = "admin-box";
        adm.innerHTML = `
          <label>Update status</label>
          <select aria-label="Update order status for ${oid}">
            ${ORDER_STAGES.map((stage) => `<option value="${stage}"${stage === st ? " selected" : ""}>${stage}</option>`).join("")}
          </select>
        `;
        adm.querySelector("select").addEventListener("change", (e) => updateOrderStatus(oid, e.target.value));
        card.appendChild(adm);
      }

      listHost.appendChild(card);
    });
  }

  function openConfirmationScreen(order) {
    const oid = getOrderId(order);
    lastConfirmedId = oid;
    document.getElementById("confirm-order-id").textContent = oid;
    document.getElementById("confirm-order-meta").textContent =
      `${getOrderCustomerName(order)} · ${cartApi.formatINR(order.total)} · Status: ${getOrderStatus(order)}`;
    document.getElementById("confirm-copy-btn").textContent = "Copy ID";
    showScreen("confirm");
  }

  document.getElementById("confirm-copy-btn").addEventListener("click", () => {
    if (!lastConfirmedId) return;
    copyText(lastConfirmedId).then(() => {
      document.getElementById("confirm-copy-btn").textContent = "Copied!";
      showToast(`Copied ${lastConfirmedId}`);
    });
  });
  document.getElementById("confirm-track-btn").addEventListener("click", () => {
    openTrackScreen(lastConfirmedId);
  });
  document.getElementById("confirm-orders-btn").addEventListener("click", () => showScreen("orders"));

  function openTrackScreen(prefillId) {
    const input = document.getElementById("track-input");
    input.value = prefillId ? String(prefillId).trim().toUpperCase() : "";
    showScreen("track");
    if (input.value) {
      renderTrackResult(input.value);
    } else {
      document.getElementById("track-result").innerHTML =
        `<div class="track-card" style="color:var(--mute);">Enter your Order ID (e.g. ORD-2026-4K9M) to view its progress.</div>`;
    }
  }

  function renderTrackResult(idInput) {
    const host = document.getElementById("track-result");
    const q = String(idInput || "").trim().toUpperCase();
    if (!q) {
      host.innerHTML = `<div class="track-card">Please enter an Order ID.</div>`;
      return;
    }

    const orders = loadOrders();
    const match = orders.find((o) => getOrderId(o).toUpperCase() === q);
    if (!match) {
      host.innerHTML = `<div class="track-card">No order found with this ID. Check the ID and try again.</div>`;
      return;
    }

    const oid = getOrderId(match);
    const curStatus = getOrderStatus(match);
    const curIdx = Math.max(0, ORDER_STAGES.indexOf(curStatus));

    const stepsHtml = ORDER_STAGES.map((stage, i) => {
      const cls = i < curIdx ? "track-step done" : (i === curIdx ? "track-step current" : "track-step");
      return `<div class="${cls}"><span class="dot">${i + 1}</span><span>${stage}</span></div>`;
    }).join("");

    const itemsSummary = (match.items || [])
      .map((it) => `${it.name} (${it.size} × ${it.qty || 1}, ${it.price})`)
      .join("<br/>");

    host.innerHTML = "";
    const card = document.createElement("div");
    card.className = "track-card";
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;">
        <div>
          <span class="eyebrow" style="margin-bottom:2px;">Order ID</span>
          <b style="font-size:1.15rem;">${oid}</b>
        </div>
        <b>${cartApi.formatINR(match.total)}</b>
      </div>
      <div style="font-size:12.5px;color:var(--mute);">
        Placed: ${getOrderDate(match)}<br/>
        Customer: ${getOrderCustomerName(match)} (${getOrderPhone(match)})<br/>
        ${itemsSummary}
      </div>
      <div class="track-steps">${stepsHtml}</div>
    `;

    if (isAdminMode) {
      const adm = document.createElement("div");
      adm.className = "admin-box";
      adm.innerHTML = `
        <label for="track-admin-status">Update status</label>
        <select id="track-admin-status">
          ${ORDER_STAGES.map((stage) => `<option value="${stage}"${stage === curStatus ? " selected" : ""}>${stage}</option>`).join("")}
        </select>
      `;
      adm.querySelector("select").addEventListener("change", (e) => updateOrderStatus(oid, e.target.value));
      card.appendChild(adm);
    }

    host.appendChild(card);
  }

  document.getElementById("orders-open-track-btn").addEventListener("click", () => {
    const saved = loadOrders();
    openTrackScreen(saved[0] ? getOrderId(saved[0]) : "");
  });
  document.getElementById("track-search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    renderTrackResult(document.getElementById("track-input").value);
  });

  document.getElementById("app-order-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!cartApi || !cartApi.getItems().length) {
      showToast("Add items to your Bag first");
      return;
    }
    const existingOrders = loadOrders();
    const rawItems = cartApi.getItems();
    const orderItems = rawItems.map((it) => ({
      sku: it.sku,
      name: it.name,
      size: it.size,
      qty: it.qty || 1,
      price: it.price
    }));
    const total = cartApi.getTotal();
    const id = generateUniqueOrderId(existingOrders);

    const order = {
      id,
      date: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      customerName: document.getElementById("ord-name").value.trim(),
      phone: document.getElementById("ord-phone").value.trim(),
      email: document.getElementById("ord-email").value.trim(),
      address: document.getElementById("ord-address").value.trim(),
      city: document.getElementById("ord-city").value.trim(),
      pin: document.getElementById("ord-pin").value.trim(),
      state: document.getElementById("ord-state").value.trim(),
      items: orderItems,
      total,
      status: ORDER_STAGES[0]
    };

    existingOrders.unshift(order);
    saveOrders(existingOrders);
    cartApi.clearCart();
    e.target.reset();
    syncBadges();
    openConfirmationScreen(order);
  });

  window.addEventListener("surya:cart-updated", () => {
    syncBadges();
    if (currentScreen === "bag") renderBag();
    if (currentScreen === "orders") renderOrders();
  });

  /* PICTURE WELCOME, LOGIN / SIGN UP & LOCAL PBKDF2 ACCOUNT STORAGE */
  const brandWelcomeEl = document.getElementById("screen-brand-welcome");
  const authErrorEl = document.getElementById("auth-error");
  const authSignupForm = document.getElementById("auth-signup-form");
  const authLoginForm = document.getElementById("auth-login-form");
  const authTabSignup = document.getElementById("auth-tab-signup");
  const authTabLogin = document.getElementById("auth-tab-login");
  const homeGreetingEl = document.getElementById("home-greeting");
  const ordersAccountBar = document.getElementById("orders-account-bar");
  const ordersAccountName = document.getElementById("orders-account-name");

  function loadUsers() {
    try {
      const parsed = JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }

  function loadSession() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (!parsed || typeof parsed !== "object" || !parsed.email || !parsed.fullName) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function saveSession(user) {
    const firstName = extractFirstName(user.fullName);
    const session = {
      id: user.id,
      fullName: user.fullName,
      firstName,
      phone: user.phone,
      email: user.email,
      loggedInAt: new Date().toISOString()
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  function extractFirstName(fullName) {
    const cleaned = String(fullName || "").trim();
    if (!cleaned) return "Guest";
    return cleaned.split(/\s+/)[0];
  }

  function updateAccountDisplay() {
    const session = loadSession();
    if (homeGreetingEl) {
      if (session) {
        homeGreetingEl.textContent = "Welcome back, " + (session.firstName || extractFirstName(session.fullName));
        homeGreetingEl.hidden = false;
      } else {
        homeGreetingEl.textContent = "";
        homeGreetingEl.hidden = true;
      }
    }
    if (ordersAccountBar && ordersAccountName) {
      if (session) {
        ordersAccountName.textContent = session.fullName + " (" + session.email + ")";
        ordersAccountBar.hidden = false;
      } else {
        ordersAccountName.textContent = "";
        ordersAccountBar.hidden = true;
      }
    }
  }

  function bytesToBase64(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function constantTimeEqual(a, b) {
    if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  async function hashPasswordPBKDF2(password, existingSaltB64, iterations) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("Secure password encryption requires HTTPS or localhost.");
    }
    const enc = new TextEncoder();
    const saltBytes = existingSaltB64
      ? base64ToBytes(existingSaltB64)
      : window.crypto.getRandomValues(new Uint8Array(16));
    const iter = iterations || PBKDF2_ITERATIONS;
    const keyMaterial = await window.crypto.subtle.importKey(
      "raw",
      enc.encode(password),
      { name: "PBKDF2" },
      false,
      ["deriveBits"]
    );
    const derivedBits = await window.crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: saltBytes,
        iterations: iter,
        hash: "SHA-256"
      },
      keyMaterial,
      256
    );
    return {
      salt: bytesToBase64(saltBytes),
      hash: bytesToBase64(new Uint8Array(derivedBits)),
      iterations: iter
    };
  }

  function showAuthError(msg) {
    if (!authErrorEl) return;
    authErrorEl.textContent = msg;
    authErrorEl.hidden = false;
  }

  function clearAuthError() {
    if (!authErrorEl) return;
    authErrorEl.textContent = "";
    authErrorEl.hidden = true;
  }

  function setAuthMode(mode) {
    const isSignup = mode === "signup";
    clearAuthError();
    authTabSignup.classList.toggle("active", isSignup);
    authTabSignup.setAttribute("aria-selected", isSignup ? "true" : "false");
    authTabLogin.classList.toggle("active", !isSignup);
    authTabLogin.setAttribute("aria-selected", !isSignup ? "true" : "false");
    authSignupForm.hidden = !isSignup;
    authLoginForm.hidden = isSignup;
  }

  function openAuthScreen(preferredMode, opts) {
    const mode = preferredMode || (loadUsers().length > 0 ? "login" : "signup");
    setAuthMode(mode);
    showScreen("auth", { skipHistory: true });
    if (!(opts && opts.skipHistory) && window.history && window.history.pushState) {
      window.history.pushState({ screen: "auth" }, "");
    }
  }

  function enterAuthenticatedHome() {
    navHistory = [];
    updateAccountDisplay();
    if (window.history && window.history.replaceState) {
      window.history.replaceState({ screen: "home", stackLen: 0 }, "");
    }
    showScreen("home", { fromBack: true, skipHistory: true });
  }

  function advanceFromBrandWelcome() {
    if (brandWelcomeTimerId) {
      clearTimeout(brandWelcomeTimerId);
      brandWelcomeTimerId = null;
    }
    if (loadSession()) {
      enterAuthenticatedHome();
    } else {
      openAuthScreen(null);
    }
  }

  function startBrandWelcome() {
    if (brandWelcomeTimerId) {
      clearTimeout(brandWelcomeTimerId);
      brandWelcomeTimerId = null;
    }
    navHistory = [];
    if (window.history && window.history.replaceState) {
      window.history.replaceState({ screen: "brand-welcome" }, "");
    }
    showScreen("brand-welcome", { skipHistory: true });
    if (brandWelcomeEl) {
      brandWelcomeEl.classList.remove("brand-animate");
      void brandWelcomeEl.offsetWidth;
      brandWelcomeEl.classList.add("brand-animate");
    }
    brandWelcomeTimerId = setTimeout(advanceFromBrandWelcome, BRAND_WELCOME_DURATION_MS);
  }

  function handleHardwareBack() {
    if (currentScreen === "brand-welcome" || currentScreen === "auth") {
      return true;
    }
    if (navHistory.length > 0) {
      const prev = navHistory.pop();
      showScreen(prev, { fromBack: true, skipHistory: true });
      return true;
    }
    if (currentScreen !== "home") {
      showScreen("home", { fromBack: true, skipHistory: true });
      return true;
    }
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App && typeof window.Capacitor.Plugins.App.exitApp === "function") {
      window.Capacitor.Plugins.App.exitApp();
    }
    return false;
  }

  window.suryaAppBack = handleHardwareBack;
  window.suryaGetNavHistory = () => navHistory.slice();

  document.querySelectorAll(".js-history-back").forEach((btn) => {
    btn.addEventListener("click", () => handleHardwareBack());
  });

  window.addEventListener("popstate", () => {
    if (currentScreen === "brand-welcome" || currentScreen === "auth") {
      if (window.history && window.history.pushState) {
        window.history.pushState({ screen: currentScreen }, "");
      }
      return;
    }
    if (navHistory.length > 0) {
      handleHardwareBack();
      return;
    }
    if (loadSession() && currentScreen !== "home") {
      showScreen("home", { fromBack: true, skipHistory: true });
    }
  });

  document.addEventListener("backbutton", (e) => {
    if (handleHardwareBack() && e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
  });

  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App && typeof window.Capacitor.Plugins.App.addListener === "function") {
    window.Capacitor.Plugins.App.addListener("backButton", () => {
      handleHardwareBack();
    });
  }

  /* LEFT-EDGE SWIPE-BACK GESTURE (starts <= 24px from left edge, moves >= 80px right) */
  let swipeStart = null;
  let lastSwipeAt = 0;

  function beginSwipe(x, y) {
    if (x <= 24 && INTERACTIVE_SCREENS.has(currentScreen)) {
      swipeStart = { x, y };
    } else {
      swipeStart = null;
    }
  }

  function endSwipe(x, y) {
    if (!swipeStart) return;
    const dx = x - swipeStart.x;
    const dy = Math.abs(y - swipeStart.y);
    swipeStart = null;
    if (dx >= 80 && dy < Math.max(60, dx * 0.75) && Date.now() - lastSwipeAt > 250) {
      lastSwipeAt = Date.now();
      handleHardwareBack();
    }
  }

  document.addEventListener("touchstart", (e) => {
    if (e.touches && e.touches.length === 1) {
      beginSwipe(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  document.addEventListener("touchend", (e) => {
    if (e.changedTouches && e.changedTouches.length === 1) {
      endSwipe(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }
  }, { passive: true });

  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") {
      beginSwipe(e.clientX, e.clientY);
    }
  });

  document.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "touch") {
      endSwipe(e.clientX, e.clientY);
    }
  });

  authTabSignup.addEventListener("click", () => setAuthMode("signup"));
  authTabLogin.addEventListener("click", () => setAuthMode("login"));

  authSignupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthError();

    const fullName = document.getElementById("su-name").value.trim();
    const phoneRaw = document.getElementById("su-phone").value.trim();
    const phoneDigits = phoneRaw.replace(/[\s\-()]/g, "");
    const email = document.getElementById("su-email").value.trim();
    const password = document.getElementById("su-password").value;
    const confirm = document.getElementById("su-confirm").value;

    if (!fullName) {
      showAuthError("Please enter your full name.");
      return;
    }
    if (!phoneRaw) {
      showAuthError("Please enter your phone number.");
      return;
    }
    if (!/^\d{10}$/.test(phoneDigits)) {
      showAuthError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!email) {
      showAuthError("Please enter your email address.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      showAuthError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      showAuthError("Please enter a password.");
      return;
    }
    if (password.length < 8) {
      showAuthError("Password must be at least 8 characters.");
      return;
    }
    if (!confirm) {
      showAuthError("Please confirm your password.");
      return;
    }
    if (password !== confirm) {
      showAuthError("Passwords do not match.");
      return;
    }

    const users = loadUsers();
    const normalizedEmail = email.toLowerCase();
    if (users.some((u) => String(u.email || "").toLowerCase() === normalizedEmail)) {
      showAuthError("This email is already registered. Please log in.");
      return;
    }

    try {
      const derived = await hashPasswordPBKDF2(password);
      const user = {
        id: "USR-" + Date.now().toString(36),
        fullName,
        phone: phoneDigits,
        email: normalizedEmail,
        salt: derived.salt,
        hash: derived.hash,
        iterations: derived.iterations,
        createdAt: new Date().toISOString()
      };
      users.push(user);
      saveUsers(users);
      saveSession(user);
      authSignupForm.reset();
      authLoginForm.reset();
      startBrandWelcome();
    } catch (err) {
      showAuthError(err && err.message ? err.message : "Could not create account.");
    }
  });

  authLoginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthError();

    const email = document.getElementById("li-email").value.trim().toLowerCase();
    const password = document.getElementById("li-password").value;

    if (!email) {
      showAuthError("Please enter your email address.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      showAuthError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      showAuthError("Please enter your password.");
      return;
    }

    const users = loadUsers();
    const user = users.find((u) => String(u.email || "").toLowerCase() === email);
    if (!user) {
      showAuthError("No account found with this email. Please sign up first.");
      return;
    }

    try {
      const derived = await hashPasswordPBKDF2(password, user.salt, user.iterations || PBKDF2_ITERATIONS);
      if (!constantTimeEqual(derived.hash, user.hash)) {
        showAuthError("Incorrect password.");
        return;
      }
      saveSession(user);
      authLoginForm.reset();
      startBrandWelcome();
    } catch (err) {
      showAuthError(err && err.message ? err.message : "Could not verify password.");
    }
  });

  document.getElementById("orders-logout-btn").addEventListener("click", () => {
    clearSession();
    navHistory = [];
    updateAccountDisplay();
    if (window.history && window.history.replaceState) {
      window.history.replaceState({ screen: "auth" }, "");
    }
    openAuthScreen("login", { skipHistory: true });
    showToast("Logged out");
  });

  renderHomeCategories();
  renderShopGrid();
  syncBadges();
  updateAccountDisplay();
  startBrandWelcome();
})();
