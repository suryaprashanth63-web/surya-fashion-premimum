/* SURYA Fashion Premium — Complete Size & Measurement Guide (Brand Book Section 01) */
(function (root) {
  "use strict";

  const SURYA_SIZE_GUIDE = {
    "XS":    "Chest 36\" · Shoulder 17\" · Length 25.5\"",
    "S":     "Chest 38\" · Shoulder 18\" · Length 26.5\"",
    "M":     "Chest 40\" · Shoulder 19\" · Length 27.5\"",
    "L":     "Chest 42\" · Shoulder 20\" · Length 28.5\"",
    "XL":    "Chest 44\" · Shoulder 21\" · Length 29.5\"",
    "28":    "Waist 28\" · Rise 12\" · Length 40\"",
    "30":    "Waist 30\" · Rise 12.5\" · Length 41\"",
    "32":    "Waist 32\" · Rise 13\" · Length 41.5\"",
    "34":    "Waist 34\" · Rise 13.5\" · Length 42\"",
    "36":    "Waist 36\" · Rise 14\" · Length 42.5\"",
    "UK 6":  "EU 40 · Foot length 24.8 cm",
    "UK 7":  "EU 41 · Foot length 25.4 cm",
    "UK 8":  "EU 42 · Foot length 26.2 cm",
    "UK 9":  "EU 43 · Foot length 27.1 cm",
    "UK 10": "EU 44 · Foot length 27.9 cm"
  };

  root.SURYA_SIZE_GUIDE = SURYA_SIZE_GUIDE;

  root.SURYA_GET_SIZE_INFO = function (sizeCode) {
    return SURYA_SIZE_GUIDE[sizeCode] || "";
  };
})(window);
