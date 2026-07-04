/* =============================================================================
 * config.js — Single source of truth for the whole platform.
 * White-label a new bakery by editing ONLY this file:
 *   - brand (name, logo text, contact)
 *   - theme (colors, fonts) -> injected as CSS variables at runtime
 *   - catalog (every configurable option + its price + prep-time impact)
 * Everything else (UI, pricing engine, preview) reads from here.
 * ========================================================================== */

export const BRAND = {
  name: "The Candy Bunch",
  tagline: "Custom cakes, cupcakes & sweet tables — handmade with love.",
  logoMark: "C",            // fallback letter shown if the logo image is missing
  logo: "assets/img/logo.png", // real logo image — drops in automatically when present
  city: "Beirut, Lebanon",
  phone: "+961 70 000 000",
  email: "atelier@candybunch.example",
  instagram: "@thecandybunch",
  currency: "$",
};

/* Theme -> CSS custom properties. Change these to re-skin instantly.
   A bright, playful "candy" palette — colourful and fun, not muted/luxury. */
export const THEME = {
  "--c-bg": "#fff8fc",
  "--c-cream": "#ffeef6",
  "--c-beige": "#fff0da",
  "--c-blush": "#ffb0d6",
  "--c-blush-deep": "#ff6fb2",
  "--c-gold": "#ff3f93",          // primary accent (candy pink)
  "--c-gold-soft": "#ffaed7",
  "--c-ink": "#3d2440",           // deep berry instead of black — softer, fun
  "--c-ink-soft": "#8a6f86",
  "--c-line": "#f6dde9",
  "--c-white": "#ffffff",
  /* extra candy accents (used for the colourful category tabs) */
  "--c-mint": "#2fcca6",
  "--c-sky": "#4fb4f2",
  "--c-sun": "#ffc233",
  "--c-grape": "#b06ff0",
  "--font-display": "'Fredoka', system-ui, sans-serif",
  "--font-body": "'Poppins', system-ui, sans-serif",
};

/* -----------------------------------------------------------------------------
 * Catalog
 * Each option carries:
 *   id, label, price (added to base), prep (hours added), and optional
 *   visual hints consumed by the SVG preview (color, etc.).
 * -------------------------------------------------------------------------- */
export const CATALOG = {
  basePrice: 38,            // starting price before any options
  basePrepHours: 24,        // minimum lead time

  shapes: [
    { id: "round",     label: "Round",     price: 0,  prep: 0 },
    { id: "square",    label: "Square",    price: 6,  prep: 2 },
    { id: "rectangle", label: "Rectangle", price: 8,  prep: 2 },
    { id: "heart",     label: "Heart",     price: 12, prep: 4 },
    { id: "hexagon",   label: "Hexagon",   price: 10, prep: 3 },
    { id: "octagon",   label: "Octagon",   price: 10, prep: 3 },
    { id: "oval",      label: "Oval",      price: 8,  prep: 2 },
    { id: "star",      label: "Star",      price: 14, prep: 4 },
    { id: "flower",    label: "Flower",    price: 14, prep: 4 },
    { id: "petal",     label: "Petal",     price: 14, prep: 4 },
    { id: "vintage",   label: "Vintage",   price: 18, prep: 6 },
    { id: "custom",    label: "✏️ Draw your own", price: 20, prep: 6 },
  ],

  // tiers: multiplier on price + flat prep
  tiers: [
    { id: 1, label: "Single", mult: 1.0, prep: 0 },
    { id: 2, label: "Two",    mult: 1.9, prep: 8 },
    { id: 3, label: "Three",  mult: 2.7, prep: 16 },
  ],

  sizes: [
    { id: "s", label: '6" · serves 8',   mult: 1.0,  prep: 0 },
    { id: "m", label: '8" · serves 16',  mult: 1.35, prep: 2 },
    { id: "l", label: '10" · serves 30', mult: 1.8,  prep: 5 },
  ],

  sponges: [
    { id: "vanilla",   label: "Madagascar Vanilla", price: 0,  prep: 0, color: "#f3e2bf" },
    { id: "chocolate", label: "Belgian Chocolate",  price: 6,  prep: 0, color: "#7a4a2b" },
    { id: "redvelvet", label: "Red Velvet",         price: 8,  prep: 1, color: "#8e2f33" },
    { id: "pistachio", label: "Sicilian Pistachio", price: 12, prep: 2, color: "#bcd09a" },
  ],

  fillings: [
    { id: "none",       label: "No filling",        price: 0,  prep: 0, color: "#f3ead2" },
    { id: "vanillacream", label: "Vanilla Crème",   price: 5,  prep: 1, color: "#f6e7bf" },
    { id: "salted",     label: "Salted Caramel",    price: 8,  prep: 1, color: "#c5873e" },
    { id: "berry",      label: "Wild Berry Compote",price: 9,  prep: 2, color: "#9c2f50" },
    { id: "ganache",    label: "Dark Ganache",      price: 10, prep: 2, color: "#3a2014" },
  ],

  // presentation: whole cake, or cut open to reveal the sponge + filling inside
  views: [
    { id: "whole", label: "Whole" },
    { id: "cut",   label: "Cut open" },
  ],

  // cream piping styles (the "tip" used for the border)
  pipings: [
    { id: "none",    label: "None",    price: 0,  prep: 0 },
    { id: "swag",    label: "Garland", price: 16, prep: 3 },
    { id: "shell",   label: "Shell",   price: 9,  prep: 1 },
    { id: "rosette", label: "Rosette", price: 12, prep: 2 },
    { id: "ruffle",  label: "Ruffle",  price: 12, prep: 2 },
    { id: "beads",   label: "Pearls",  price: 6,  prep: 1 },
    { id: "rope",    label: "Rope",    price: 8,  prep: 1 },
  ],

  frostings: [
    { id: "buttercream", label: "Silk Buttercream", price: 0,  prep: 0 },
    { id: "fondant",     label: "Couture Fondant",  price: 14, prep: 6 },
    { id: "naked",       label: "Semi-Naked",       price: 4,  prep: 0 },
    { id: "mirror",      label: "Mirror Glaze",     price: 22, prep: 8 },
  ],

  // frosting finish / texture (the "design" of the frosting surface)
  finishes: [
    { id: "smooth",   label: "Smooth",   price: 0,  prep: 0 },
    { id: "matte",    label: "Matte",    price: 0,  prep: 0 },
    { id: "glossy",   label: "Glossy",   price: 6,  prep: 1 },
    { id: "ombre",    label: "Ombré",    price: 12, prep: 2 },
    { id: "textured", label: "Spatula",  price: 8,  prep: 1 },
  ],

  // frosting colors -> drive the preview directly
  frostingColors: [
    { id: "ivory",  label: "Ivory",        color: "#f6efe3" },
    { id: "blush",  label: "Blush",        color: "#f1d3d4" },
    { id: "sage",   label: "Sage",         color: "#cdd6c0" },
    { id: "powder", label: "Powder Blue",  color: "#cfdce4" },
    { id: "mocha",  label: "Mocha",        color: "#cbb094" },
    { id: "char",   label: "Charcoal",     color: "#4c4a47" },
  ],

  drips: [
    { id: "none",  label: "None",         price: 0,  prep: 0, color: null },
    { id: "gold",  label: "Liquid Gold",  price: 16, prep: 2, color: "#c8a24a" },
    { id: "choc",  label: "Chocolate",    price: 8,  prep: 1, color: "#5a3a2a" },
    { id: "white", label: "White Choc",   price: 8,  prep: 1, color: "#efe6d4" },
    { id: "ruby",  label: "Ruby",         price: 14, prep: 2, color: "#c75b66" },
  ],

  // decorations are multi-select; each is a chip the user toggles
  decorations: [
    { id: "flowers",    label: "Fresh Flowers",    price: 18, prep: 3, glyph: "✿", color: "#e7a7b1" },
    { id: "macarons",   label: "Macarons",         price: 14, prep: 2, glyph: "◓", color: "#f0c9a8" },
    { id: "chocolates", label: "Chocolates",       price: 12, prep: 2, glyph: "▰", color: "#6b4327" },
    { id: "fruit",      label: "Fresh Fruit",      price: 10, prep: 1, glyph: "❍", color: "#c8506a" },
    { id: "goldleaf",   label: "Gold Leaf",        price: 20, prep: 2, glyph: "❖", color: "#c8a24a" },
    { id: "sprinkles",  label: "Sprinkles",        price: 4,  prep: 0, glyph: "·", color: "#d98ca0" },
    { id: "pearls",     label: "Sugar Pearls",     price: 9,  prep: 1, glyph: "•", color: "#efe6d4" },
    { id: "figurine",   label: "Custom Figurine",  price: 28, prep: 6, glyph: "♚", color: "#b89968" },
  ],

  toppers: [
    { id: "none",   label: "None",           price: 0,  prep: 0 },
    { id: "text",   label: "✍️ Message sign", price: 10, prep: 1 },
    { id: "choc",   label: "🍫 Chocolate plaque", price: 14, prep: 2 },
    { id: "sugar",  label: "🍬 Sugar plaque", price: 12, prep: 2 },
    { id: "acrylic",label: "Acrylic Script", price: 12, prep: 2 },
    { id: "wood",   label: "Wooden Laser",   price: 14, prep: 3 },
    { id: "gold",   label: "Gilded Metal",   price: 22, prep: 3 },
  ],

  packaging: [
    { id: "standard", label: "Signature Box",   price: 0,  prep: 0 },
    { id: "luxe",     label: "Luxe Hat Box",    price: 14, prep: 0 },
    { id: "eco",      label: "Eco Kraft",       price: 4,  prep: 0 },
  ],

  candles: [
    { id: 0,  label: "None",       price: 0 },
    { id: 1,  label: "Single",     price: 3 },
    { id: 6,  label: "Half dozen", price: 7 },
    { id: 12, label: "Number set", price: 10 },
  ],

  delivery: [
    { id: "pickup",   label: "Atelier Pickup",   price: 0,  prep: 0 },
    { id: "standard", label: "City Delivery",    price: 15, prep: 4 },
    { id: "white",    label: "White-Glove",      price: 45, prep: 8 },
  ],
};

/* Occasion presets — one click loads a curated, sellable design. */
export const PRESETS = {
  birthday: { label: "Birthday", state: { shape:"round", tiers:2, width:1, height:1, sponge:"chocolate", filling:"salted", frosting:"buttercream", frostingColor:"#ff6fb2", drip:"ruby", decorations:["sprinkles","macarons"], topper:"text", message:"Happy Birthday", messageColor:"#ff3f93" } },
  wedding:  { label: "Wedding",  state: { shape:"round", tiers:3, width:1.1, height:1, sponge:"vanilla", filling:"berry", frosting:"fondant", frostingColor:"#fff2ea", drip:"none", decorations:["flowers","pearls"], topper:"gold", candles:0, message:"Forever" } },
  baby:     { label: "Baby Shower", state: { shape:"round", tiers:2, width:1, height:1, sponge:"vanilla", filling:"vanillacream", frosting:"buttercream", frostingColor:"#8fd6f5", drip:"white", decorations:["pearls","sprinkles"], topper:"text", message:"Welcome Baby", messageColor:"#4fb4f2" } },
  graduation:{ label: "Graduation", state: { shape:"square", tiers:1, width:1.1, height:1, sponge:"redvelvet", filling:"ganache", frosting:"buttercream", frostingColor:"#b06ff0", drip:"gold", decorations:["sprinkles","chocolates"], topper:"text", message:"Congrats!", messageColor:"#8b3fd6" } },
  heart:    { label: "Love", state: { shape:"heart", tiers:1, width:1, height:1, sponge:"redvelvet", filling:"berry", frosting:"buttercream", frostingColor:"#ff8fc2", drip:"ruby", decorations:["flowers","sprinkles"], topper:"text", message:"I Love You", messageColor:"#ff3f93" } },
  rainbow:  { label: "Rainbow Fun", state: { shape:"round", tiers:3, width:1, height:1, sponge:"vanilla", filling:"berry", frosting:"buttercream", frostingColor:"#ffd24a", piping:"swag", drip:"none", decorations:["sprinkles"], topper:"text", message:"Yay!", messageColor:"#ff3f93", layers:[{shape:"round",frostingColor:"#ff8fc2"},{shape:"round",frostingColor:"#8fd6f5"},{shape:"star",frostingColor:"#ffd24a"}] } },
  eid:      { label: "Eid", state: { shape:"vintage", tiers:2, width:1, height:1, sponge:"pistachio", filling:"ganache", frosting:"buttercream", frostingColor:"#2fcca6", drip:"gold", decorations:["pearls","flowers"], topper:"text", message:"Eid Mubarak", messageColor:"#188a6c" } },
  cupcake:  { label: "Sweet & Simple", state: { shape:"round", tiers:1, width:0.85, height:1.1, sponge:"vanilla", filling:"vanillacream", frosting:"buttercream", frostingColor:"#ffb0d6", piping:"rosette", drip:"none", decorations:["sprinkles"], topper:"none", message:"" } },
};

/* -----------------------------------------------------------------------------
 * Photos — free, commercially-licensed stock (Unsplash) used as placeholders.
 * TO USE YOUR OWN: drop files in assets/img/ and replace each URL with e.g.
 * "assets/img/my-cake.jpg". Everything else updates automatically.
 * -------------------------------------------------------------------------- */
const U = (id, w = 900) => `https://images.unsplash.com/photo-${id}?w=${w}&q=80&auto=format&fit=crop`;
export const IMAGES = {
  hero:  U("1621303837174-89787a7d4729", 1000),
  about: U("1578922864601-79dcc7cbcea9", 900),
  treats: {
    cakes:    U("1606983340126-99ab4feaa64a"),
    cupcakes: U("1563729784474-d77dbb933a9e"),
    tables:   U("1602351447937-745cb720612f"),
    occasion: U("1610670444950-0b29430891b4"),
  },
  gallery: [
    U("1606983340126-99ab4feaa64a"), U("1558301211-0d8c8ddee6ec"), U("1588195538326-c5b1e9f80a1b"),
    U("1577998474517-7eeeed4e448a"), U("1545696563-af8f6ec2295a"),  U("1610670444950-0b29430891b4"),
    U("1606890737304-57a1ca8a5b62"), U("1602351447937-745cb720612f"), U("1578922864601-79dcc7cbcea9"),
    U("1563729784474-d77dbb933a9e"), U("1614707267537-b85aaf00c4b7"), U("1603532648955-039310d9ed75"),
    U("1486427944299-d1955d23e34d"), U("1599785209707-a456fc1337bb"), U("1621303837174-89787a7d4729"),
  ],
};
