# SURYA Fashion Premium — Mobile App Shell (`app/shell/`)

Mobile-native single-page shell for Android WebView, consuming `../shared/` (`tokens.css`, `base.css`, `products.js`, `sizes.js`, `cart.js`, `assets/`).

## Screens & Bottom Navigation
- **Bottom Navigation Bar:** 3 evenly spaced tabs — **Home**, **Bag** (with live item count badge), and **Orders**.
- **Home:** Brand hero (*"Made to be lived in."*), 6 horizontal category cards + `View All (43)`, Our Philosophy card, and `SHOP NOW ->` CTA directly below Our Philosophy (opens Shop).
- **Shop:** Opened from Home (`SHOP NOW ->` or any category card). Live search, category chips, 2-column grid, and mouse-only (`@media (hover: hover) and (pointer: fine)`) garment theme transitions + watermark on `pointerenter`/`pointerleave`.
- **Piece Detail:** Interactive drag/spin/flip 3D card, colour & size selector with measurements, specs, and Add to Bag.
- **Bag & Orders:** `localStorage` shopping bag (`surya_cart`), delivery form, unique `ORD-2026-XXXX` order ID generation, confirmation screen with **Copy ID**, and 4-stage **Track Order** screen (`Order Placed`, `Packed at Studio`, `Shipped`, `Delivered`).

## Order Storage Note
Orders and tracking statuses are currently saved locally on the same device using browser/WebView `localStorage` (`surya_orders`). Real cross-device order lookup and fulfillment updates will require the planned MongoDB backend.

## Testing Status Update (`?admin=1`)
Append `?admin=1` to the app URL (`app/www/shell/index.html?admin=1`) to reveal an **Update status** dropdown on saved and tracked orders for verifying all 4 progress stages locally. Normal users do not see this control.
