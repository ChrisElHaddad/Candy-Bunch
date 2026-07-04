# Candy Bunch — Premium 3D Cake Configurator

A luxury, zero-build cake-shop website with a **real-time 3D "Build Your Cake" configurator**,
live pricing, and an owner dashboard. Pure HTML/CSS/vanilla JS — no install, no bundler.

3D is powered by **Three.js loaded via CDN importmap** (no build step). That means the 3D
preview needs an **internet connection** the first time it loads the library; if WebGL or the
CDN is unavailable, the site **automatically falls back to the layered-SVG preview**, so it
always works.

## Run it

The site uses native ES modules, which browsers **block over `file://`**. Serve it over
`http://` with any one-liner (run from this folder):

```powershell
# Option A — Python (you have 3.10)
python -m http.server 8080

# Option B — Node
npx serve .
```

Then open <http://localhost:8080>.

- `index.html` — cinematic home page + occasion gallery
- `configurator.html` — the live configurator (the centerpiece)
- `admin.html` — owner dashboard (orders, pricing, inventory, customer designs)

Orders / saved designs / wishlists persist in the browser via `localStorage`.

## White-label a new bakery (single file)

Everything brand- and price-related lives in **`assets/js/config.js`**:

- `BRAND` — name, logo monogram, contact, currency
- `THEME` — colours + fonts, injected as CSS variables at runtime (re-skins the whole site)
- `CATALOG` — every option a customer can pick, its add-on price, and its prep-time impact
- `PRESETS` — the one-click occasion designs (Birthday, Wedding, Eid, …)

Change those and the storefront, configurator, gallery, and pricing all update. No other edits needed.

## Architecture

```
config.js        data + theme (single source of truth)
cake3d.js        Three.js PBR 3D engine: state -> rotatable photoreal cake
cake-preview.js  pure function: state -> layered SVG illustration (fallback + gallery)
configurator.js  pricing engine + live controls + pluggable preview + save/share/AI
fx.js            site-wide 3D tilt / parallax / magnetic-button micro-interactions
main.js          theme injection, brand text, scroll reveal, home gallery
styles.css       luxury design system (palette/fonts from config)
```

The 3D and SVG previews consume the **same `state` object**, so `cake3d.js` is a drop-in
swap via `setPreviewRenderer()` in `configurator.js`.

### 3D engine highlights (`cake3d.js`)
Procedural geometry (round / square / heart / vintage tiers) · physically based materials
(frosting sheen, metallic gold leaf, glossy drips, iridescent pearls) · generated room
environment for soft reflections · key/rim light rig with soft shadows · `OrbitControls`
for 360° rotate + zoom · `UnrealBloom` glow on candle flames & gold · spring intro animation ·
auto-rotate that pauses while you drag · disposes GPU resources on every rebuild · graceful
SVG fallback when WebGL is absent.

### Performance note
The site uses **one WebGL context on the home hero and one in the configurator** — the rest of
the depth (floating cards, parallax, magnetic buttons) is cheap CSS 3D transforms via `fx.js`.
Running many live WebGL canvases would tank mobile performance, so this is a deliberate choice.

## Implemented now

Home (hero, features, configurator teaser, occasion gallery, steps, CTA) · full configurator
(shape, tiers, size, sponge, filling, frosting, frosting colour, drip, 8 decorations, topper,
candles, packaging, delivery, personalised message) with **live SVG preview + live price + live
prep time** · occasion presets · save / share-link / wishlist / heuristic AI stylist · owner
dashboard (stats, orders with status toggle, editable pricing, inventory, customer designs) ·
responsive + reduced-motion support.

## Suggested next steps

1. **True 3D** preview with Three.js (swap `cake-preview.js`; keep the same `state` contract).
2. **Real backend** (orders, auth, payments) — the `quote()` engine and state shape are
   backend-ready as the API contract.
3. **Real photography** layered over/under the SVG for hyper-realism.
4. **LLM-powered AI stylist** (Claude) replacing the current heuristic in `configurator.js`.
5. **Multi-tenant** theming so each bakery loads its own `config.js`.
