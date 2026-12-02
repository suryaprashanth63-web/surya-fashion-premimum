# SURYA Fashion Premium — Android App (`app/`)

`app/shell/` holds the mobile-only Android WebView interface (`index.html`, `app.css`, `app.js`), using `../shared/` (`tokens.css`, `base.css`, `products.js`, `sizes.js`, `cart.js`, `assets/`) as its single source of truth.

`app/www/` is a mirrored build bundle created by `sync-www.ps1`. Do **not** edit files inside `app/www/` directly.

## Refreshing `app/www/` after editing `shared/`, `web/`, or `app/shell/`

From `surya/app/`, run:

```powershell
powershell -ExecutionPolicy Bypass -File sync-www.ps1
```

This copies `../web/*` into `www/web/`, `../shared/*` into `www/shared/`, and `shell/*` into `www/shell/`, with `www/index.html` redirecting cleanly to `shell/index.html`.

## Entry Point

- App shell: `app/www/shell/index.html` (or `app/www/index.html`).

## APK Build Steps

APK compilation, signing (`debug.keystore` / release `.jks`), and packaging steps are intentionally left for a later milestone.
