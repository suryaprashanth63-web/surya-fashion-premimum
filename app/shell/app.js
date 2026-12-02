/* SURYA Fashion Premium — Mobile App Shell Router & Screen Logic */
(function () {
  "use strict";

  const products = window.SURYA_PRODUCTS || [];
  const categories = window.SURYA_CATEGORIES || [];
  const cartApi = window.SURYA_CART;
  const ORDERS_KEY = "surya_orders";
  const ORDER_STAGES = ["Order Placed", "Packed at Studio", "Shipped", "Delivered"];
  const isAdminMode = new URLSearchParams(window.location.search).get("admin") === "1";
  const canHoverFine = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);

  const SCREEN_TITLES = {
    home: "Home",
    shop: "Shop",
    detail: "Piece Detail",
    bag: "Bag",
    orders: "Orders",
    confirm: "Order Confirmed",
    track: "Track Order"
  };

  let currentScreen = "home";
  let activeCat = "all";
  let searchQuery = "";
  let currentPieceIdx = 0;
  let selectedSize = "M";
  let lastConfirmedId = "";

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

  function showScreen(name) {
    currentScreen = name;
    document.querySelectorAll(".app-screen").forEach((sec) => {
      sec.classList.toggle("active", sec.id === "screen-" + name);
    });
    const activeTab =
      (name === "confirm" || name === "track") ? "orders" :
      (name === "shop" || name === "detail") ? "" :
      name;

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === activeTab);
    });
    screenLabel.textContent = SCREEN_TITLES[name] || "SURYA";

    if (name !== "detail") {
      stopSpin();
      applyTheme(null);
    }
    window.scrollTo(0, 0);

    if (name === "bag") renderBag();
    if (name === "orders") renderOrders();
    syncBadges();
  }

  /* TAB BAR & HOME CTA NAVIGATION */
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => showScreen(btn.dataset.tab));
  });
  document.getElementById("brand-home-btn").addEventListener("click", () => showScreen("home"));
  document.getElementById("home-shop-btn").addEventListener("click", () => {
    activeCat = "all";
    renderShopCats();
    renderShopGrid();
    showScreen("shop");
  });
  document.getElementById("home-see-all").addEventListener("click", () => {
    activeCat = "all";
    renderShopCats();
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
        renderShopCats();
        renderShopGrid();
        showScreen("shop");
      });
      rail.appendChild(btn);
    });
  }

  /* SHOP: CATEGORY CHIPS, SEARCH, 2-COL GRID & FINE-POINTER HOVER THEMES */
  function renderShopCats() {
    const host = document.getElementById("shop-cats");
    host.innerHTML = "";
    categories.forEach((c) => {
      const cnt = c.key === "all" ? products.length : products.filter((p) => p.group === c.key).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cat-chip" + (c.key === activeCat ? " active" : "");
      btn.textContent = `${c.label} (${cnt})`;
      btn.addEventListener("click", () => {
        activeCat = c.key;
        renderShopCats();
        renderShopGrid();
      });
      host.appendChild(btn);
    });
  }

  function renderShopGrid() {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      const catOk = activeCat === "all" || p.group === activeCat;
      const qOk = !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.fabric.toLowerCase().includes(q);
      return catOk && qOk;
    });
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
        <span class="prod-tile-sku">${p.sku}</span>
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

  document.getElementById("shop-search").addEventListener("input", (e) => {
    searchQuery = e.target.value;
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
    document.getElementById("detail-sku").textContent = p.sku;
    document.getElementById("detail-slab-cat").textContent = p.category;
    document.getElementById("detail-back-sku").textContent = p.sku;
    document.getElementById("detail-back-name").textContent = p.name;
    document.getElementById("detail-back-fabric").textContent = p.fabric;
    document.getElementById("detail-back-fit").textContent = p.fit;
    document.getElementById("detail-cat").textContent = `${p.category} · ${p.sku}`;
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

  document.getElementById("detail-back-btn").addEventListener("click", () => showScreen("shop"));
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
          <div class="bag-card-meta">${it.sku} &middot; Size ${it.size}${it.color ? " &middot; " + it.color : ""} &middot; <b>${lineTotal}</b></div>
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
      id = "SRY-2026-" + code;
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
        ${items.map((it) => `${it.name} (${it.sku}, ${it.size} × ${it.qty || 1})`).join("<br/>")}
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
        `<div class="track-card" style="color:var(--mute);">Enter your Order ID (e.g. SRY-2026-4K9M) to view its progress.</div>`;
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
      .map((it) => `${it.name} (${it.sku}, ${it.size} × ${it.qty || 1}, ${it.price})`)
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
  document.getElementById("track-back-btn").addEventListener("click", () => showScreen("orders"));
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

  renderHomeCategories();
  renderShopCats();
  renderShopGrid();
  syncBadges();
})();
