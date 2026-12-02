import http.server
import json
import os
import re
import socketserver
import threading
import time
import urllib.parse
from pathlib import Path

from playwright.sync_api import sync_playwright

WORKSPACE_ROOT = Path(r"c:\projects\surya fashion")
SURYA_ROOT = WORKSPACE_ROOT / "surya"
TESTS_DIR = SURYA_ROOT / "tests"
SHOT_DIR = TESTS_DIR / "screenshots"
SHOT_DIR.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WORKSPACE_ROOT), **kwargs)

    def log_message(self, format, *args):
        pass


class ThreadingHTTP(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def start_server():
    # Always start an isolated local HTTP server inside this process so sandboxed Chromium reaches it reliably
    for port in (8000, 0):
        try:
            srv = ThreadingHTTP(("127.0.0.1", port), QuietHandler)
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()
            return srv, srv.server_address[1]
        except OSError:
            continue
    raise RuntimeError("Could not bind local HTTP server")


def run_all():
    srv, port = start_server()
    base = f"http://localhost:{port}/surya"
    results = []

    def add_result(tid, size_label, passed, note="", fail_info=None):
        results.append({
            "id": tid,
            "size": size_label,
            "status": "PASS" if passed else "FAIL",
            "note": note,
            "fail": fail_info,
        })

    def is_allowed_host(url: str) -> bool:
        if not url.startswith("http"):
            return True
        host = (urllib.parse.urlparse(url).hostname or "").lower()
        return host in ("localhost", "127.0.0.1", "fonts.googleapis.com", "fonts.gstatic.com")

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)

            configs = [
                ("390x844", {"viewport": {"width": 390, "height": 844}, "has_touch": True, "is_mobile": True}),
                ("1280x800", {"viewport": {"width": 1280, "height": 800}, "has_touch": False, "is_mobile": False}),
            ]

            for size_label, ctx_opts in configs:
                ctx = browser.new_context(**ctx_opts)
                page = ctx.new_page()

                console_errors = []
                page_errors = []
                bad_hosts = []
                local_failed = []
                font_blocked_in_sandbox = []

                def on_console(msg):
                    if msg.type == "error":
                        txt = msg.text
                        # Ignore offline sandbox blocked font network message if reported cleanly as font resource failure
                        if "ERR_NAME_RESOLVED" in txt or "ERR_INTERNET_DISCONNECTED" in txt or "Failed to load resource" in txt:
                            font_blocked_in_sandbox.append(txt)
                        else:
                            console_errors.append(txt)

                def on_pageerror(err):
                    page_errors.append(str(err))

                def on_request(req):
                    u = req.url
                    if not is_allowed_host(u):
                        bad_hosts.append(u)

                def on_req_failed(req):
                    u = req.url
                    host = (urllib.parse.urlparse(u).hostname or "").lower()
                    if host in ("localhost", "127.0.0.1"):
                        local_failed.append(f"{u} ({req.failure})")
                    elif host in ("fonts.googleapis.com", "fonts.gstatic.com"):
                        font_blocked_in_sandbox.append(f"{u} ({req.failure})")
                    else:
                        bad_hosts.append(f"{u} ({req.failure})")

                page.on("console", on_console)
                page.on("pageerror", on_pageerror)
                page.on("request", on_request)
                page.on("requestfailed", on_req_failed)

                def snap(name):
                    p = SHOT_DIR / f"{size_label}_{name}.png"
                    page.screenshot(path=str(p), full_page=False)
                    return str(p)

                def check_overflow():
                    return page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")

                def reset_errs():
                    console_errors.clear()
                    page_errors.clear()
                    local_failed.clear()

                # ==================== WEBSITE TESTS (W1 - W5) ====================
                # W1: web/index.html
                reset_errs()
                try:
                    page.goto(f"{base}/web/index.html", wait_until="load", timeout=15000)
                    page.evaluate("localStorage.clear()")
                    page.reload(wait_until="load")
                    page.wait_for_timeout(400)
                    w1 = page.evaluate("""() => {
                        const logo = document.querySelector('.brand img');
                        const h1 = document.querySelector('h1');
                        return {
                            logoOk: !!(logo && logo.complete && logo.naturalWidth > 0),
                            h1: h1 ? h1.textContent.trim() : '',
                            sw: document.documentElement.scrollWidth,
                            iw: window.innerWidth
                        };
                    }""")
                    ok = w1["logoOk"] and ("Made to be lived in." in w1["h1"]) and (w1["sw"] <= w1["iw"]) and not console_errors and not page_errors and not local_failed
                    add_result("W1", size_label, ok, f"h1='{w1['h1']}', scroll={w1['sw']}/{w1['iw']}", None if ok else {
                        "steps": "Open web/index.html", "expected": "Logo + Made to be lived in. + no overflow/errors",
                        "actual": f"{w1}, console={console_errors}, pageerr={page_errors}, localfail={local_failed}",
                        "console": console_errors + page_errors, "screenshot": snap("W1_fail")
                    })
                except Exception as ex:
                    add_result("W1", size_label, False, str(ex), {"steps": "Open web/index.html", "expected": "Loads cleanly", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("W1_exc")})

                # W2: web/collection.html
                reset_errs()
                try:
                    page.goto(f"{base}/web/collection.html", wait_until="domcontentloaded", timeout=15000)
                    page.wait_for_timeout(400)
                    all_cnt = page.locator(".prod-card").count()
                    expected_tabs = {"Shirts": 9, "T-Shirts": 8, "Hoodies": 5, "Pants": 8, "Shoes": 7, "Sets": 6}
                    got_tabs = {}
                    for lbl in expected_tabs:
                        page.locator(".cat-tab", has_text=re.compile(f"^{lbl} \\(")).click()
                        page.wait_for_timeout(80)
                        got_tabs[lbl] = page.locator(".prod-card").count()
                    page.locator(".cat-tab", has_text=re.compile(r"^All \(")).click()
                    page.fill("#col-search", "Stealth Black Cargo Set")
                    page.wait_for_timeout(120)
                    srch_cnt = page.locator(".prod-card").count()
                    srch_txt = page.locator(".prod-card").first.inner_text() if srch_cnt else ""
                    ov = check_overflow()
                    ok = (all_cnt == 43) and (got_tabs == expected_tabs) and (srch_cnt == 1) and ("SRY-01" in srch_txt) and (ov["sw"] <= ov["iw"]) and not console_errors and not page_errors
                    add_result("W2", size_label, ok, f"all={all_cnt}, tabs={got_tabs}, search={srch_cnt} (SRY-01)", None if ok else {
                        "steps": "Check All(43), each tab count, and search Stealth Black Cargo Set",
                        "expected": f"43, {expected_tabs}, 1 card with SRY-01",
                        "actual": f"all={all_cnt}, got_tabs={got_tabs}, srch={srch_cnt}, txt={srch_txt!r}, ov={ov}",
                        "console": console_errors + page_errors, "screenshot": snap("W2_fail")
                    })
                except Exception as ex:
                    add_result("W2", size_label, False, str(ex), {"steps": "collection.html checks", "expected": "43 items & tab counts", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("W2_exc")})

                # W3: web/piece.html (open first visible card from search -> Stealth Black Cargo Set SRY-01)
                reset_errs()
                try:
                    page.locator(".prod-card").first.click()
                    page.wait_for_url("**/piece.html*", timeout=10000)
                    page.wait_for_timeout(300)
                    w3 = page.evaluate("""() => ({
                        name: document.getElementById('piece-name').textContent.trim(),
                        sku: document.getElementById('sku-label').textContent.trim(),
                        price: document.getElementById('piece-price').textContent.trim(),
                        fabric: document.getElementById('spec-fabric').textContent.trim(),
                        fit: document.getElementById('spec-fit').textContent.trim(),
                        care: document.getElementById('spec-care').textContent.trim(),
                        sizes: [...document.querySelectorAll('#size-row .sz-btn')].map(b => b.textContent.trim()),
                        sw: document.documentElement.scrollWidth, iw: window.innerWidth
                    })""")
                    page.locator("#size-row .sz-btn", has_text=re.compile("^L$")).click()
                    page.click("#add-bag-btn")
                    page.wait_for_timeout(150)
                    badge = page.locator("[data-cart-badge]").first.inner_text().strip()
                    ok = (
                        bool(w3["name"]) and ("₹" in w3["price"]) and ("L" in w3["sizes"]) and
                        bool(w3["fabric"] and w3["fit"] and w3["care"]) and (badge == "1") and
                        (w3["sw"] <= w3["iw"]) and not console_errors and not page_errors
                    )
                    add_result("W3", size_label, ok, f"{w3['sku']} {w3['name']} {w3['price']}, badge={badge}", None if ok else {
                        "steps": "Click card -> piece.html -> pick L -> Add to Bag",
                        "expected": "Name, ₹ price, sizes, specs, badge=1",
                        "actual": f"{w3}, badge={badge}", "console": console_errors + page_errors, "screenshot": snap("W3_fail")
                    })
                except Exception as ex:
                    add_result("W3", size_label, False, str(ex), {"steps": "Open piece.html & Add to Bag", "expected": "Adds size L", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("W3_exc")})

                # W4: Website Bag (+/- , remove, re-add + reload persistence)
                reset_errs()
                try:
                    page.locator("[data-open-cart]").first.click()
                    page.wait_for_timeout(250)
                    page.locator('#surya-cart-body [data-q="1"]').first.click()
                    page.wait_for_timeout(100)
                    sub_2 = page.locator("#surya-cart-subtotal").inner_text().strip()
                    qty_2 = page.locator("#surya-cart-body .cart-qty span").first.inner_text().strip()
                    page.locator('#surya-cart-body [data-q="-1"]').first.click()
                    page.wait_for_timeout(100)
                    sub_1 = page.locator("#surya-cart-subtotal").inner_text().strip()
                    page.locator("#surya-cart-body .cart-rm").first.click()
                    page.wait_for_timeout(100)
                    empty_vis = page.locator("#surya-cart-body .cart-empty").is_visible()
                    page.click("#surya-cart-close")
                    page.wait_for_timeout(200)
                    page.click("#add-bag-btn")
                    page.wait_for_timeout(150)
                    page.reload(wait_until="domcontentloaded")
                    page.wait_for_timeout(300)
                    badge_reload = page.locator("[data-cart-badge]").first.inner_text().strip()
                    ok = (qty_2 == "2") and ("₹" in sub_2) and (sub_2 != sub_1) and empty_vis and (badge_reload == "1") and not console_errors and not page_errors
                    add_result("W4", size_label, ok, f"qty2 sub={sub_2}, qty1 sub={sub_1}, empty={empty_vis}, reload badge={badge_reload}", None if ok else {
                        "steps": "Cart +, -, Remove, re-add, reload",
                        "expected": "qty 2 updated total, empty after remove, persists after reload",
                        "actual": f"qty2={qty_2}, sub2={sub_2}, sub1={sub_1}, empty={empty_vis}, reload={badge_reload}",
                        "console": console_errors + page_errors, "screenshot": snap("W4_fail")
                    })
                except Exception as ex:
                    add_result("W4", size_label, False, str(ex), {"steps": "Bag drawer tests", "expected": "Qty/remove/reload persist", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("W4_exc")})

                # W5: web/orders.html
                reset_errs()
                try:
                    page.goto(f"{base}/web/orders.html", wait_until="domcontentloaded", timeout=15000)
                    page.wait_for_timeout(300)
                    page.click("#save-order-btn")
                    page.wait_for_timeout(120)
                    blocked = page.evaluate("() => !document.getElementById('delivery-form').checkValidity() && JSON.parse(localStorage.getItem('surya_orders') || '[]').length === 0")
                    page.fill("#d-name", "Aarav Rao")
                    page.fill("#d-phone", "9876543210")
                    page.fill("#d-email", "aarav@example.com")
                    page.fill("#d-address", "12 MG Road")
                    page.fill("#d-city", "Bengaluru")
                    page.fill("#d-pin", "560001")
                    page.fill("#d-state", "Karnataka")
                    page.click("#save-order-btn")
                    page.wait_for_timeout(200)
                    saved_txt = page.locator("#saved-orders").inner_text()
                    m = re.search(r"SRY-2026-[A-Z0-9]{4}", saved_txt)
                    ov = check_overflow()
                    ok = blocked and bool(m) and (ov["sw"] <= ov["iw"]) and not console_errors and not page_errors
                    add_result("W5", size_label, ok, f"blocked_empty={blocked}, order_id={m.group(0) if m else None}", None if ok else {
                        "steps": "Submit empty form -> fill fields -> submit order",
                        "expected": "Blocks empty, saves SRY-2026-XXXX under Saved Orders",
                        "actual": f"blocked={blocked}, saved={saved_txt!r}, ov={ov}",
                        "console": console_errors + page_errors, "screenshot": snap("W5_fail")
                    })
                except Exception as ex:
                    add_result("W5", size_label, False, str(ex), {"steps": "orders.html submit", "expected": "Valid order saved", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("W5_exc")})

                # ==================== APP SHELL TESTS (A1 - A11) ====================
                reset_errs()
                page.goto(f"{base}/app/www/shell/index.html", wait_until="load", timeout=15000)
                page.evaluate("localStorage.clear()")
                page.reload(wait_until="load")
                page.wait_for_timeout(400)

                # A1: Bottom bar 3 tabs equal width, active #c4a35a, no hidden bottom elements
                try:
                    a1 = page.evaluate("""() => {
                        const tabs = [...document.querySelectorAll('.app-tabs .tab-btn')];
                        const labels = tabs.map(t => t.innerText.replace(/\\d+/g, '').trim().toUpperCase());
                        const widths = tabs.map(t => t.getBoundingClientRect().width);
                        const activeColor = getComputedStyle(document.querySelector('.app-tabs .tab-btn.active')).color;
                        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
                        const tabTop = document.querySelector('.app-tabs').getBoundingClientRect().top;
                        const lastRect = document.querySelector('#screen-home').lastElementChild.getBoundingClientRect();
                        window.scrollTo({ top: 0, behavior: 'instant' });
                        return {
                            labels, widths,
                            widthDiff: Math.max(...widths) - Math.min(...widths),
                            activeColor,
                            homeBottomClear: lastRect.bottom <= tabTop + 1,
                            lastBottom: lastRect.bottom, tabTop,
                            sw: document.documentElement.scrollWidth, iw: window.innerWidth
                        };
                    }""")
                    ok = (a1["labels"] == ["HOME", "BAG", "ORDERS"]) and (a1["widthDiff"] <= 2.0) and (a1["activeColor"] == "rgb(196, 163, 90)") and a1["homeBottomClear"] and (a1["sw"] <= a1["iw"])
                    add_result("A1", size_label, ok, f"tabs={a1['labels']}, diff={a1['widthDiff']:.1f}px, active={a1['activeColor']}", None if ok else {
                        "steps": "Check bottom tabs on app/www/shell/index.html",
                        "expected": "3 equal tabs HOME/BAG/ORDERS, active rgb(196, 163, 90), bottom clearance",
                        "actual": f"{a1}", "console": console_errors + page_errors, "screenshot": snap("A1_fail")
                    })
                except Exception as ex:
                    add_result("A1", size_label, False, str(ex), {"steps": "Check A1 bottom bar", "expected": "3 tabs equal", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A1_exc")})

                # A2: Home screen layout & triggers
                try:
                    a2_home = page.evaluate("""() => {
                        const heroBtns = document.querySelectorAll('.app-hero button, .app-hero a').length;
                        const storyBottom = document.querySelector('.app-story').getBoundingClientRect().bottom;
                        const ctaTop = document.getElementById('home-shop-btn').getBoundingClientRect().top;
                        return { heroBtns, belowPhilosophy: ctaTop >= storyBottom - 1 };
                    }""")
                    page.click("#home-shop-btn")
                    page.wait_for_timeout(150)
                    shop_from_cta = page.locator("#screen-shop.active").is_visible()

                    page.click('[data-tab="home"]')
                    page.locator("#home-cat-rail .cat-card", has_text="Hoodies").click()
                    page.wait_for_timeout(150)
                    hoodies_active = page.locator("#shop-cats .cat-chip.active").inner_text()
                    hoodies_cnt = page.locator("#shop-grid .prod-tile").count()

                    page.click('[data-tab="home"]')
                    page.click("#home-see-all")
                    page.wait_for_timeout(150)
                    all_cnt_app = page.locator("#shop-grid .prod-tile").count()

                    ok = (a2_home["heroBtns"] == 0) and a2_home["belowPhilosophy"] and shop_from_cta and ("hoodies" in hoodies_active.lower()) and (hoodies_cnt == 5) and (all_cnt_app == 43)
                    add_result("A2", size_label, ok, f"heroBtns={a2_home['heroBtns']}, belowPhil={a2_home['belowPhilosophy']}, hoodies={hoodies_cnt}, all={all_cnt_app}", None if ok else {
                        "steps": "Check Home SHOP NOW placement, tap CTA, tap Hoodies card, tap View All (43)",
                        "expected": "0 hero btns, CTA below philosophy, Shop opens, Hoodies=5, View All=43",
                        "actual": f"{a2_home}, shop_from_cta={shop_from_cta}, hoodies={hoodies_active}/{hoodies_cnt}, all={all_cnt_app}",
                        "console": console_errors + page_errors, "screenshot": snap("A2_fail")
                    })
                except Exception as ex:
                    add_result("A2", size_label, False, str(ex), {"steps": "Check Home A2", "expected": "Home triggers open Shop", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A2_exc")})

                # A3: Shop search, chips, open detail, Back returns to Shop
                try:
                    page.fill("#shop-search", "Stealth Black Cargo Set")
                    page.wait_for_timeout(120)
                    search_cnt = page.locator("#shop-grid .prod-tile").count()
                    page.fill("#shop-search", "")
                    page.locator("#shop-cats .cat-chip", has_text=re.compile(r"^Shirts \(")).click()
                    page.wait_for_timeout(100)
                    shirts_cnt = page.locator("#shop-grid .prod-tile").count()
                    page.locator("#shop-cats .cat-chip", has_text=re.compile(r"^Sets \(")).click()
                    page.wait_for_timeout(100)
                    page.locator("#shop-grid .prod-tile", has_text="Stealth Black Cargo Set").click()
                    page.wait_for_timeout(200)
                    in_detail = page.locator("#screen-detail.active").is_visible()
                    page.click("#detail-back-btn")
                    page.wait_for_timeout(150)
                    back_shop = page.locator("#screen-shop.active").is_visible()
                    ok = (search_cnt == 1) and (shirts_cnt == 9) and in_detail and back_shop
                    add_result("A3", size_label, ok, f"search={search_cnt}, shirts={shirts_cnt}, detail={in_detail}, back={back_shop}", None if ok else {
                        "steps": "Search, tap Shirts chip, tap Stealth Black Cargo Set, tap Back",
                        "expected": "search=1, shirts=9, detail opens, back returns to Shop",
                        "actual": f"search={search_cnt}, shirts={shirts_cnt}, detail={in_detail}, back={back_shop}",
                        "console": console_errors + page_errors, "screenshot": snap("A3_fail")
                    })
                except Exception as ex:
                    add_result("A3", size_label, False, str(ex), {"steps": "Shop A3", "expected": "Filter/detail/back", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A3_exc")})

                # A4: Product Detail (size L, Add to Bag, Spin 360, Flip Back, Reset)
                try:
                    page.locator("#shop-grid .prod-tile", has_text="Stealth Black Cargo Set").click()
                    page.wait_for_timeout(200)
                    page.locator("#detail-sizes .sz-btn", has_text=re.compile("^L$")).click()
                    sz_active = "active" in (page.locator("#detail-sizes .sz-btn", has_text=re.compile("^L$")).get_attribute("class") or "")
                    page.click("#detail-spin-btn")
                    page.wait_for_timeout(120)
                    page.click("#detail-flip-btn")
                    page.wait_for_timeout(120)
                    page.click("#detail-reset-btn")
                    page.wait_for_timeout(120)
                    page.click("#detail-add-btn")
                    page.wait_for_timeout(150)
                    badge_a4 = page.locator("#tab-bag-badge").inner_text().strip()
                    stored_sz = page.evaluate("() => (JSON.parse(localStorage.getItem('surya_cart')||'[]')[0]||{}).size")
                    ok = sz_active and (badge_a4 == "1") and (stored_sz == "L") and not console_errors and not page_errors
                    add_result("A4", size_label, ok, f"sizeL={sz_active}, badge={badge_a4}, stored_sz={stored_sz}", None if ok else {
                        "steps": "Select L, Spin/Flip/Reset, Add to Bag",
                        "expected": "L selected, no errors, badge=1",
                        "actual": f"sz_active={sz_active}, badge={badge_a4}, stored_sz={stored_sz}, errs={console_errors + page_errors}",
                        "console": console_errors + page_errors, "screenshot": snap("A4_fail")
                    })
                except Exception as ex:
                    add_result("A4", size_label, False, str(ex), {"steps": "Detail A4", "expected": "3D buttons + Add to Bag", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A4_exc")})

                # A5: Hover (desktop mouse vs phone touch)
                try:
                    page.click("#detail-back-btn")
                    page.locator("#shop-cats .cat-chip", has_text=re.compile(r"^All \(")).click()
                    page.wait_for_timeout(500)
                    base_bg = page.evaluate("() => getComputedStyle(document.body).backgroundColor")

                    if size_label == "1280x800":
                        def hover_card_bg(cat_name):
                            page.locator("#shop-cats .cat-chip", has_text=re.compile(f"^{cat_name} \\(")).click()
                            page.wait_for_timeout(100)
                            card = page.locator("#shop-grid .prod-tile").first
                            card.scroll_into_view_if_needed()
                            box = card.bounding_box()
                            page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                            page.wait_for_timeout(500)
                            return page.evaluate("() => getComputedStyle(document.body).backgroundColor")

                        bg_pants = hover_card_bg("Pants")
                        bg_shirts = hover_card_bg("Shirts")
                        bg_shoes = hover_card_bg("Shoes")
                        # Move mouse out of grid onto empty header/top area
                        page.mouse.move(5, 5)
                        page.wait_for_timeout(550)
                        bg_reset = page.evaluate("() => getComputedStyle(document.body).backgroundColor")
                        ok = (bg_pants != base_bg) and (bg_shirts != base_bg) and (bg_shoes != base_bg) and (len({bg_pants, bg_shirts, bg_shoes}) >= 2) and (bg_reset == base_bg)
                        add_result("A5", size_label, ok, f"base={base_bg}, pants={bg_pants}, shirts={bg_shirts}, shoes={bg_shoes}, reset={bg_reset}", None if ok else {
                            "steps": "Hover Pants, Shirts, Shoes first cards, then move mouse away",
                            "expected": "Body bg changes per piece and returns to base",
                            "actual": f"base={base_bg}, pants={bg_pants}, shirts={bg_shirts}, shoes={bg_shoes}, reset={bg_reset}",
                            "console": console_errors + page_errors, "screenshot": snap("A5_fail")
                        })
                    else:
                        # Phone touch test: tap Pants card -> Detail opens; Back -> no sticky hover bg
                        page.locator("#shop-cats .cat-chip", has_text=re.compile(r"^Pants \(")).click()
                        page.wait_for_timeout(100)
                        page.locator("#shop-grid .prod-tile").first.tap()
                        page.wait_for_timeout(250)
                        opened_detail = page.locator("#screen-detail.active").is_visible()
                        page.click("#detail-back-btn")
                        page.wait_for_timeout(500)
                        bg_after_back = page.evaluate("() => getComputedStyle(document.body).backgroundColor")
                        ok = opened_detail and (bg_after_back == base_bg)
                        add_result("A5", size_label, ok, f"tap_opened={opened_detail}, bg_restored={bg_after_back == base_bg}", None if ok else {
                            "steps": "Tap Pants card on phone touch, then tap Back",
                            "expected": "Opens detail, no sticky hover bg on Shop",
                            "actual": f"opened={opened_detail}, base={base_bg}, after={bg_after_back}",
                            "console": console_errors + page_errors, "screenshot": snap("A5_fail")
                        })
                except Exception as ex:
                    add_result("A5", size_label, False, str(ex), {"steps": "Hover/Tap A5", "expected": "Desktop hover & mobile tap", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A5_exc")})

                # A6: Bag (+, -, Remove, total in ₹, badge matches, re-add -> Checkout opens Orders)
                try:
                    page.click('[data-tab="bag"]')
                    page.wait_for_timeout(150)
                    page.locator('#bag-items [data-q="1"]').first.click()
                    page.wait_for_timeout(100)
                    tot_2 = page.locator("#bag-total").inner_text().strip()
                    badge_2 = page.locator("#tab-bag-badge").inner_text().strip()
                    page.locator('#bag-items [data-q="-1"]').first.click()
                    page.wait_for_timeout(100)
                    tot_1 = page.locator("#bag-total").inner_text().strip()
                    page.locator("#bag-items .rm-btn").first.click()
                    page.wait_for_timeout(100)
                    empty_bag = page.locator("#bag-items .bag-empty").is_visible()
                    badge_0 = page.locator("#tab-bag-badge").inner_text().strip()

                    # Re-add item from Shop for Checkout -> Orders -> A7
                    page.click("#bag-browse-btn")
                    page.wait_for_timeout(150)
                    page.locator("#shop-grid .prod-tile").first.click()
                    page.wait_for_timeout(150)
                    page.click("#detail-add-btn")
                    page.wait_for_timeout(150)
                    page.click('[data-tab="bag"]')
                    page.wait_for_timeout(150)
                    # Check bottom bar does not hide Checkout button
                    checkout_clear = page.evaluate("""() => {
                        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
                        const c = document.getElementById('bag-checkout-btn').getBoundingClientRect();
                        const t = document.querySelector('.app-tabs').getBoundingClientRect();
                        return c.bottom <= t.top + 1;
                    }""")
                    page.click("#bag-checkout-btn")
                    page.wait_for_timeout(150)
                    opened_orders = page.locator("#screen-orders.active").is_visible()
                    ok = ("₹" in tot_2) and (tot_2 != tot_1) and (badge_2 == "2") and empty_bag and (badge_0 == "0") and checkout_clear and opened_orders
                    add_result("A6", size_label, ok, f"tot2={tot_2}, badge2={badge_2}, empty={empty_bag}, clear={checkout_clear}, orders={opened_orders}", None if ok else {
                        "steps": "Bag +, -, Remove, re-add, Checkout",
                        "expected": "₹ totals, badge matches, bottom bar clears Checkout, opens Orders",
                        "actual": f"tot2={tot_2}, tot1={tot_1}, b2={badge_2}, b0={badge_0}, empty={empty_bag}, clear={checkout_clear}, orders={opened_orders}",
                        "console": console_errors + page_errors, "screenshot": snap("A6_fail")
                    })
                except Exception as ex:
                    add_result("A6", size_label, False, str(ex), {"steps": "Bag A6", "expected": "Qty/remove/checkout", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A6_exc")})

                # A7: Orders (required validation, place order -> confirm SRY-2026-XXXX, Copy ID, Saved Orders)
                order_id = ""
                try:
                    page.click("#ord-submit-btn")
                    page.wait_for_timeout(120)
                    empty_blocked = page.evaluate("""() => {
                        const req = ['ord-name','ord-phone','ord-email','ord-address','ord-city','ord-pin','ord-state'];
                        const hasAllReq = req.every(id => document.getElementById(id).hasAttribute('required'));
                        return hasAllReq && !document.getElementById('app-order-form').checkValidity() && JSON.parse(localStorage.getItem('surya_orders')||'[]').length === 0;
                    }""")
                    page.fill("#ord-name", "Aarav Rao")
                    page.fill("#ord-phone", "9876543210")
                    page.fill("#ord-email", "aarav@example.com")
                    page.fill("#ord-address", "12 MG Road")
                    page.fill("#ord-city", "Bengaluru")
                    page.fill("#ord-pin", "560001")
                    page.fill("#ord-state", "Karnataka")
                    page.click("#ord-submit-btn")
                    page.wait_for_timeout(200)
                    confirm_vis = page.locator("#screen-confirm.active").is_visible()
                    order_id = page.locator("#confirm-order-id").inner_text().strip()
                    id_ok = bool(re.match(r"^SRY-2026-[A-Z0-9]{4}$", order_id))
                    page.click("#confirm-copy-btn")
                    page.wait_for_timeout(150)
                    copy_txt = page.locator("#confirm-copy-btn").inner_text().strip()
                    page.click("#confirm-orders-btn")
                    page.wait_for_timeout(150)
                    saved_txt = page.locator("#app-saved-orders").inner_text()
                    ok = empty_blocked and confirm_vis and id_ok and (copy_txt.upper() == "COPIED!") and (order_id in saved_txt) and ("Order Placed" in saved_txt)
                    add_result("A7", size_label, ok, f"req={empty_blocked}, id={order_id}, copy={copy_txt}", None if ok else {
                        "steps": "Submit empty, submit valid order, click Copy ID, view Saved Orders",
                        "expected": "7 required fields, confirm SRY-2026-XXXX, Copy ID, Order Placed in list",
                        "actual": f"empty_blocked={empty_blocked}, confirm={confirm_vis}, id={order_id}, copy={copy_txt}, saved={saved_txt!r}",
                        "console": console_errors + page_errors, "screenshot": snap("A7_fail")
                    })
                except Exception as ex:
                    add_result("A7", size_label, False, str(ex), {"steps": "Orders A7", "expected": "Validates & creates order", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A7_exc")})

                # A8: Track Order (valid ID -> stage 1, SRY-2026-NONE -> not found message)
                try:
                    page.click("#orders-open-track-btn")
                    page.wait_for_timeout(150)
                    page.fill("#track-input", order_id)
                    page.click("#track-submit-btn")
                    page.wait_for_timeout(120)
                    cur_stage = page.locator("#track-result .track-step.current").inner_text()
                    page.fill("#track-input", "SRY-2026-NONE")
                    page.click("#track-submit-btn")
                    page.wait_for_timeout(120)
                    not_found = page.locator("#track-result").inner_text().strip()
                    ok = ("Order Placed" in cur_stage) and (not_found == "No order found with this ID. Check the ID and try again.")
                    add_result("A8", size_label, ok, f"stage1='{cur_stage}', none='{not_found}'", None if ok else {
                        "steps": "Track created order ID then track SRY-2026-NONE",
                        "expected": "Stage 1 highlighted; exact not-found text",
                        "actual": f"cur_stage={cur_stage!r}, not_found={not_found!r}",
                        "console": console_errors + page_errors, "screenshot": snap("A8_fail")
                    })
                except Exception as ex:
                    add_result("A8", size_label, False, str(ex), {"steps": "Track A8", "expected": "Progress bar & not found", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A8_exc")})

                # A9: Admin (?admin=1 cycle all 4 stages & verify Track shows each)
                try:
                    page.goto(f"{base}/app/www/shell/index.html?admin=1", wait_until="domcontentloaded", timeout=15000)
                    page.wait_for_timeout(300)
                    page.click('[data-tab="orders"]')
                    page.wait_for_timeout(150)
                    stages_ok = True
                    stage_log = []
                    for st in ["Order Placed", "Packed at Studio", "Shipped", "Delivered"]:
                        page.select_option("#app-saved-orders .admin-box select", st)
                        page.wait_for_timeout(80)
                        page.locator("#app-saved-orders .track-row-btn").first.click()
                        page.wait_for_timeout(120)
                        cur = page.locator("#track-result .track-step.current").inner_text()
                        stage_log.append(f"{st}->{cur}")
                        if st not in cur:
                            stages_ok = False
                        page.click("#track-back-btn")
                        page.wait_for_timeout(100)
                    add_result("A9", size_label, stages_ok, "; ".join(stage_log), None if stages_ok else {
                        "steps": "Open ?admin=1, cycle all 4 statuses, verify Track",
                        "expected": "All 4 stages highlighted on Track",
                        "actual": f"{stage_log}", "console": console_errors + page_errors, "screenshot": snap("A9_fail")
                    })
                except Exception as ex:
                    add_result("A9", size_label, False, str(ex), {"steps": "Admin A9", "expected": "4 stages update", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A9_exc")})

                # A10: Persistence across reload (bag + saved orders)
                try:
                    # Add 1 item to bag on ?admin=1 -> reload -> verify bag badge=1 & saved order persists
                    page.click('[data-tab="home"]')
                    page.click("#home-shop-btn")
                    page.wait_for_timeout(150)
                    page.locator("#shop-grid .prod-tile").first.click()
                    page.wait_for_timeout(150)
                    page.click("#detail-add-btn")
                    page.wait_for_timeout(150)
                    page.reload(wait_until="domcontentloaded")
                    page.wait_for_timeout(300)
                    b_persist = page.locator("#tab-bag-badge").inner_text().strip()
                    page.click('[data-tab="orders"]')
                    page.wait_for_timeout(150)
                    o_persist = page.locator("#app-saved-orders").inner_text()
                    ok = (b_persist == "1") and (order_id in o_persist)
                    add_result("A10", size_label, ok, f"bag_badge={b_persist}, has_order={order_id in o_persist}", None if ok else {
                        "steps": "Add item, reload page, check bag badge & Saved Orders",
                        "expected": "Bag badge=1 and saved order still present",
                        "actual": f"badge={b_persist}, saved={o_persist!r}",
                        "console": console_errors + page_errors, "screenshot": snap("A10_fail")
                    })
                except Exception as ex:
                    add_result("A10", size_label, False, str(ex), {"steps": "Persistence A10", "expected": "Bag + orders survive reload", "actual": str(ex), "console": console_errors + page_errors, "screenshot": snap("A10_exc")})

                # A11: Console errors & disallowed external requests across entire run
                ok_a11 = (not console_errors) and (not page_errors) and (not bad_hosts) and (not local_failed)
                add_result(
                    "A11",
                    size_label,
                    ok_a11,
                    f"console_errs={len(console_errors)}, page_errs={len(page_errors)}, bad_hosts={len(bad_hosts)}, local_fails={len(local_failed)}",
                    None if ok_a11 else {
                        "steps": "Audit console, pageerror, external hosts, local assets",
                        "expected": "0 non-font errors, 0 disallowed hosts",
                        "actual": f"console={console_errors}, pageerr={page_errors}, bad_hosts={bad_hosts}, local={local_failed}",
                        "console": console_errors + page_errors, "screenshot": snap("A11_fail")
                    }
                )

                ctx.close()
            browser.close()
    finally:
        srv.shutdown()

    out_path = Path(r"C:\Users\DELL\.gemini\antigravity\brain\a92f0690-a26a-4b4c-90da-ac40fd8da5ec\scratch\playwright_report.json")
    out_path.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    passes = sum(1 for r in results if r["status"] == "PASS")
    fails = sum(1 for r in results if r["status"] == "FAIL")
    print(f"DONE: passes={passes}, fails={fails}, total={len(results)}")
    for r in results:
        print(f"{r['id']:4s} | {r['size']:8s} | {r['status']:4s} | {r['note']}")


if __name__ == "__main__":
    run_all()
