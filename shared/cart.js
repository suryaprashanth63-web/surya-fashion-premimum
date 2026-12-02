/* SURYA Fashion Premium — Shared Local Cart (localStorage, no backend) */
(function (root) {
  "use strict";

  const STORAGE_KEY = "surya_cart";

  function getSharedBase() {
    return root.SURYA_SHARED_BASE || "../shared/";
  }

  function resolveAsset(path) {
    if (!path) return "";
    if (/^(https?:|data:|\/|\.\.)/.test(path)) return path;
    return getSharedBase() + path;
  }

  function parseINR(str) {
    const n = parseInt(String(str || "0").replace(/[^\d]/g, ""), 10);
    return Number.isNaN(n) ? 0 : n;
  }

  function formatINR(num) {
    return "₹" + Number(num || 0).toLocaleString("en-IN");
  }

  function getItems() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveItems(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (_) {}
    renderDrawer();
    root.dispatchEvent(new CustomEvent("surya:cart-updated", { detail: { items } }));
  }

  function addItem(entry) {
    const items = getItems();
    const existing = items.find(
      (it) => it.id === entry.id && it.sku === entry.sku && it.size === entry.size && it.color === entry.color
    );
    if (existing) {
      existing.qty = (existing.qty || 1) + (entry.qty || 1);
    } else {
      items.push({
        id: entry.id,
        sku: entry.sku,
        slug: entry.slug,
        name: entry.name,
        price: entry.price,
        color: entry.color || "",
        size: entry.size || "",
        image: entry.image || "",
        qty: entry.qty || 1
      });
    }
    saveItems(items);
  }

  function updateQuantity(index, delta) {
    const items = getItems();
    if (!items[index]) return;
    const next = (items[index].qty || 1) + delta;
    if (next <= 0) items.splice(index, 1);
    else items[index].qty = next;
    saveItems(items);
  }

  function removeItem(index) {
    const items = getItems();
    if (!items[index]) return;
    items.splice(index, 1);
    saveItems(items);
  }

  function clearCart() {
    saveItems([]);
  }

  function getCount() {
    return getItems().reduce((sum, it) => sum + (it.qty || 1), 0);
  }

  function getTotal() {
    return getItems().reduce((sum, it) => sum + parseINR(it.price) * (it.qty || 1), 0);
  }

  /* Inject Cart Drawer styles + DOM once */
  const style = document.createElement("style");
  style.textContent = `
    .cart-nav-btn {
      height: 36px; padding: 0 14px; border-radius: 99px;
      border: 1px solid var(--ink, #1f1b16); background: transparent;
      color: var(--ink, #1f1b16); font-family: inherit;
      font-size: 11px; letter-spacing: .14em; text-transform: uppercase; font-weight: 600;
      display: inline-flex; align-items: center; gap: 7px; cursor: pointer;
    }
    .cart-nav-btn:hover { background: var(--ink, #1f1b16); color: var(--bg, #f7f5ef); }
    .cart-badge {
      display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px;
      border-radius: 99px; background: var(--gold, #c4a35a); color: #1f1b16;
      font-size: 10px; font-weight: 700;
    }
    .cart-backdrop {
      position: fixed; inset: 0; z-index: 100; background: rgba(31, 27, 22, .48);
      opacity: 0; pointer-events: none; transition: opacity .28s ease;
    }
    .cart-backdrop.open { opacity: 1; pointer-events: auto; }
    .cart-drawer {
      --bg: #f7f5ef; --ink: #1f1b16; --mute: #7a7266; --line: #e4ddcc; --card: #fffdf8;
      position: fixed; top: 0; right: 0; bottom: 0; z-index: 101;
      width: min(410px, 94vw); background: var(--bg); color: var(--ink);
      border-left: 1px solid var(--line);
      box-shadow: -16px 0 42px rgba(31, 27, 22, .22);
      transform: translateX(100%); transition: transform .36s cubic-bezier(.2,.8,.2,1);
      display: flex; flex-direction: column;
    }
    .cart-drawer.open { transform: translateX(0); }
    .cart-head {
      padding: 18px 20px; border-bottom: 1px solid var(--line);
      display: flex; justify-content: space-between; align-items: center;
    }
    .cart-head h3 {
      font-family: var(--font-display, Georgia, serif); font-style: italic; font-weight: 400; font-size: 1.55rem;
    }
    .cart-close {
      width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--line);
      background: var(--card); color: var(--ink); font-size: 18px; cursor: pointer;
    }
    .cart-body { flex: 1; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; }
    .cart-empty { text-align: center; padding: 40px 14px; color: var(--mute); font-size: 14px; }
    .cart-item {
      display: grid; grid-template-columns: 60px 1fr; gap: 12px;
      padding-bottom: 12px; border-bottom: 1px solid var(--line);
    }
    .cart-thumb {
      width: 60px; height: 74px; border-radius: 8px; overflow: hidden;
      border: 1px solid var(--line); background: var(--card);
    }
    .cart-thumb img { width: 100%; height: 100%; object-fit: cover; }
    .cart-meta-top { display: flex; justify-content: space-between; gap: 8px; font-size: 13.5px; }
    .cart-meta-top a {
      font-family: var(--font-display, Georgia, serif); font-style: italic; font-size: 1.1rem; text-decoration: none;
    }
    .cart-meta-sub { font-size: 11px; color: var(--mute); margin: 3px 0 8px; }
    .cart-meta-bot { display: flex; justify-content: space-between; align-items: center; }
    .cart-qty {
      display: inline-flex; align-items: center; border: 1px solid var(--line);
      border-radius: 8px; background: var(--card);
    }
    .cart-qty button {
      width: 26px; height: 26px; border: none; background: none; cursor: pointer; font-size: 14px; color: var(--ink);
    }
    .cart-qty span { min-width: 22px; text-align: center; font-size: 12px; }
    .cart-rm {
      background: none; border: none; font-size: 11px; letter-spacing: .1em;
      text-transform: uppercase; color: var(--mute); text-decoration: underline; cursor: pointer;
    }
    .cart-foot { padding: 16px 20px 20px; border-top: 1px solid var(--line); background: var(--card); }
    .cart-total-row { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; }
    .cart-total-row span { font-size: 11px; letter-spacing: .16em; text-transform: uppercase; color: var(--mute); }
    .cart-total-row b { font-size: 1.2rem; }
  `;
  document.head.appendChild(style);

  let drawerEl = null;
  let backdropEl = null;

  function ensureDrawer() {
    if (drawerEl) return;
    backdropEl = document.createElement("div");
    backdropEl.className = "cart-backdrop";
    drawerEl = document.createElement("aside");
    drawerEl.className = "cart-drawer";
    drawerEl.setAttribute("aria-label", "Shopping Bag");
    drawerEl.innerHTML = `
      <div class="cart-head">
        <h3>Your Bag (<span id="surya-drawer-count">0</span>)</h3>
        <button class="cart-close" id="surya-cart-close" type="button" aria-label="Close bag">&times;</button>
      </div>
      <div class="cart-body" id="surya-cart-body"></div>
      <div class="cart-foot" id="surya-cart-foot">
        <div class="cart-total-row">
          <span>Subtotal</span>
          <b id="surya-cart-subtotal">₹0</b>
        </div>
        <div style="display:grid;gap:8px;">
          <a class="pill full" href="orders.html">Proceed to Order Summary &rarr;</a>
          <button class="pill outline full" id="surya-cart-clear" type="button">Clear Bag</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdropEl);
    document.body.appendChild(drawerEl);

    backdropEl.addEventListener("click", closeDrawer);
    drawerEl.querySelector("#surya-cart-close").addEventListener("click", closeDrawer);
    drawerEl.querySelector("#surya-cart-clear").addEventListener("click", clearCart);
  }

  function openDrawer() {
    ensureDrawer();
    backdropEl.classList.add("open");
    drawerEl.classList.add("open");
    renderDrawer();
  }

  function closeDrawer() {
    if (!drawerEl) return;
    backdropEl.classList.remove("open");
    drawerEl.classList.remove("open");
  }

  function renderDrawer() {
    const count = getCount();
    const total = getTotal();
    document.querySelectorAll("[data-cart-badge]").forEach((el) => {
      el.textContent = String(count);
    });
    if (!drawerEl) return;

    drawerEl.querySelector("#surya-drawer-count").textContent = String(count);
    drawerEl.querySelector("#surya-cart-subtotal").textContent = formatINR(total);

    const body = drawerEl.querySelector("#surya-cart-body");
    const foot = drawerEl.querySelector("#surya-cart-foot");
    const items = getItems();

    if (!items.length) {
      body.innerHTML = `<div class="cart-empty">Your bag is empty.<br><br><a class="pill outline" href="collection.html">Browse Collection</a></div>`;
      foot.style.display = "none";
      return;
    }

    foot.style.display = "block";
    body.innerHTML = "";
    items.forEach((it, idx) => {
      const row = document.createElement("div");
      row.className = "cart-item";
      row.innerHTML = `
        <div class="cart-thumb"><img src="${resolveAsset(it.image)}" alt="${it.name}" /></div>
        <div>
          <div class="cart-meta-top">
            <a href="piece.html?id=${it.id}">${it.name}</a>
            <b>${formatINR(parseINR(it.price) * (it.qty || 1))}</b>
          </div>
          <div class="cart-meta-sub">${it.sku} &middot; Size ${it.size}${it.color ? " &middot; " + it.color : ""}</div>
          <div class="cart-meta-bot">
            <div class="cart-qty">
              <button type="button" data-q="-1" aria-label="Decrease quantity">&minus;</button>
              <span>${it.qty || 1}</span>
              <button type="button" data-q="1" aria-label="Increase quantity">+</button>
            </div>
            <button type="button" class="cart-rm">Remove</button>
          </div>
        </div>
      `;
      row.querySelector('[data-q="-1"]').addEventListener("click", () => updateQuantity(idx, -1));
      row.querySelector('[data-q="1"]').addEventListener("click", () => updateQuantity(idx, 1));
      row.querySelector(".cart-rm").addEventListener("click", () => removeItem(idx));
      body.appendChild(row);
    });
  }

  function initHeaderNav() {
    document.querySelectorAll("[data-open-cart]").forEach((btn) => {
      btn.addEventListener("click", openDrawer);
    });
    const mobBtn = document.getElementById("mob-menu-toggle");
    const mobPanel = document.getElementById("mob-nav-panel");
    if (mobBtn && mobPanel) {
      mobBtn.addEventListener("click", () => {
        const open = mobPanel.classList.toggle("open");
        mobBtn.setAttribute("aria-expanded", String(open));
        mobBtn.textContent = open ? "Close" : "Menu";
      });
    }
    renderDrawer();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeaderNav);
  } else {
    initHeaderNav();
  }

  root.SURYA_CART = {
    getItems,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
    getCount,
    getTotal,
    parseINR,
    formatINR,
    openDrawer,
    closeDrawer,
    resolveAsset
  };
})(window);
