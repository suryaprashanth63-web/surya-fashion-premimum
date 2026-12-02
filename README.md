# SURYA Fashion Premium

Offline-first, zero-framework storefront (`web/`) and shared Android bundle (`app/www/`) powered by a single source of truth in `shared/`. Built directly from `SURYA_Fashion_Premium_Brand_Book.pdf`.

## Folder Structure

```text
surya/
├── shared/
│   ├── tokens.css    <- Brand colours & typography variables (Section 01)
│   ├── base.css      <- Shared layout, header, footer, buttons & cards
│   ├── products.js   <- All 43 SKUs, categories & 9 garment color themes (Section 02)
│   ├── sizes.js      <- Complete measurement guide (XS–XL, 28–36, UK 6–10)
│   ├── cart.js       <- LocalStorage shopping bag (`surya_cart`) & slide-out drawer
│   └── assets/       <- `logo.png` + 45 brand & product photos
├── web/
│   ├── index.html      <- Home page (Hero, Story, Collection CTA, Categories, Contact)
│   ├── collection.html <- 43-piece grid with category tabs, search & hover themes
│   ├── piece.html      <- Single product details, measurements & Add to Bag
│   └── orders.html     <- Local delivery details form, bag summary & saved orders
├── app/
│   ├── www/            <- Mirrored copy of `web/` and `shared/` for the Android app
│   ├── sync-www.ps1    <- Helper script to sync `web/` and `shared/` into `app/www/`
│   └── README.md       <- App folder notes (APK build steps deferred)
├── NAME_REVIEW.md      <- Product names/motifs flagged for pre-launch brand review
└── .gitignore
```

## How to Run Locally

1. Open `web/index.html` directly in your browser, **or** serve `surya/` cleanly via Python:
   ```powershell
   cd surya
   python -m http.server 8080
   ```
   Then visit `http://localhost:8080/web/index.html`.
2. Any edits in `shared/` automatically update the website. After editing `shared/` or `web/`, run `app/sync-www.ps1` so `app/www/` stays in sync.

## Where to Edit Content

- **Products, prices, SKUs, fabrics, descriptions:** `shared/products.js`
- **Measurements / size chart:** `shared/sizes.js`
- **Brand colours & fonts:** `shared/tokens.css`
- **Images:** `shared/assets/`

## Studio Contact

- **WhatsApp:** +91 88843 31086
- **Email:** suryaprashnth63@gmail.com
- **Instagram:** `@softdev.jack`
