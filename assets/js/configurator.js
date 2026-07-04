/* =============================================================================
 * configurator.js — The live "Build Your Cake" experience.
 * Renders controls from CATALOG, computes price + prep time on every change,
 * and re-renders the SVG preview. Handles presets, save, share, wishlist.
 * ========================================================================== */
import { BRAND, CATALOG as C } from "./config.js";
import { renderCake } from "./cake-preview.js";

const $ = (s, r = document) => r.querySelector(s);
const find = (arr, id) => arr.find((o) => String(o.id) === String(id)) || arr[0];

/* ----- default design ----- */
const DEFAULT = {
  shape: "round", tiers: 2, width: 1.0, length: 1.0, height: 1.0,
  sponge: "vanilla", filling: "vanillacream", spongeColor: null, fillingColor: null,
  frosting: "buttercream", frostingColor: "#f1d3d4", finish: "smooth", piping: "none",
  drip: "none", decorations: [], topper: "none",
  packaging: "standard", candles: 0, delivery: "pickup",
  message: "", messageFont: "'Fredoka'", messageColor: "#ff3f93", view: "whole",
};
const MESSAGE_FONTS = [
  { id: "'Fredoka'", label: "Playful" },
  { id: "'Pacifico'", label: "Script" },
  { id: "'Playfair Display'", label: "Elegant" },
  { id: "'Poppins'", label: "Clean" },
];
const SIZE_MULT = { s: 0.92, m: 1.0, l: 1.12 };
const num = (v, fb) => (typeof v === "number" && !Number.isNaN(v) ? v : fb);

/* ----- per-tier model: each level can have its own shape / colour / finish ----- */
const PER_TIER = ["shape", "frostingColor", "finish"];
let activeTier = "all";                      // editing scope: "all" tiers by default, or a 0-based tier index
function ensureLayers(s) {
  const n = Math.max(1, Math.round(num(s.tiers, 2)));
  if (!Array.isArray(s.layers)) s.layers = [];
  for (let i = 0; i < n; i++) {
    s.layers[i] = s.layers[i] || {};
    for (const k of PER_TIER) if (s.layers[i][k] === undefined) s.layers[i][k] = s[k];
  }
  s.layers.length = n;
  return s;
}
const tierIdx = () => (activeTier === "all" ? 0 : Math.min(activeTier, Math.max(0, Math.round(num(state.tiers, 2)) - 1)));
function gval(key) {                          // the value a control should display
  if (PER_TIER.includes(key) && Array.isArray(state.layers)) return state.layers[tierIdx()]?.[key] ?? state[key];
  return state[key];
}
function setKey(key, val) {                   // write a value (per-tier keys go to the active tier)
  if (PER_TIER.includes(key)) {
    ensureLayers(state);
    if (activeTier === "all") { state.layers.forEach((l) => (l[key] = val)); state[key] = val; }
    else state.layers[tierIdx()][key] = val;
  } else state[key] = val;
}

let state = (typeof location !== "undefined" && loadFromUrl()) || { ...DEFAULT };

/* ----- pricing + prep engine ----- */
export function quote(s) {
  const shape = find(C.shapes, s.shape);
  const sponge = find(C.sponges, s.sponge);
  const filling = find(C.fillings, s.filling);
  const frosting = find(C.frostings, s.frosting);
  const drip = find(C.drips, s.drip);
  const topper = find(C.toppers, s.topper);
  const pack = find(C.packaging, s.packaging);
  const candles = find(C.candles, s.candles);
  const delivery = find(C.delivery, s.delivery);
  const decos = (s.decorations || []).map((id) => find(C.decorations, id));
  const piping = find(C.pipings, s.piping);

  // free, continuous size + levels
  const tiers = Math.max(1, Math.round(num(s.tiers, 2)));
  const width = num(s.width, SIZE_MULT[s.size] || 1);
  const length = num(s.length, 1);
  const height = num(s.height, 1);

  let core = C.basePrice + shape.price + sponge.price + filling.price + frosting.price;
  const volume = width * length * height;                // relative to one standard tier
  core *= (0.55 + 0.45 * volume);                        // bigger cake → higher price
  let tierMult = 0; for (let t = 0; t < tiers; t++) tierMult += Math.pow(0.85, t);  // each extra tier adds, tapering
  core *= tierMult;

  const extras =
    drip.price + topper.price + pack.price + candles.price + delivery.price + piping.price +
    decos.reduce((a, d) => a + d.price, 0);

  const total = core + extras;

  let prep =
    C.basePrepHours + shape.prep + sponge.prep +
    filling.prep + frosting.prep + drip.prep + topper.prep + delivery.prep + piping.prep +
    decos.reduce((a, d) => a + d.prep, 0);
  prep += (tiers - 1) * 6 + Math.max(0, volume - 1) * 8;   // bigger/taller builds take longer

  // unusual builds: the shop confirms a final price
  const custom = tiers > 6 || width > 1.6 || length > 1.9 || height > 1.4 || (s.decorations || []).length > 8;
  return { total: Math.round(total), prep, custom };
}

function prepLabel(hours) {
  const days = Math.ceil(hours / 24);
  return days <= 1 ? "Ready in ~24 hrs" : `Ready in ~${days} days`;
}

/* ----- control schema: declarative, drives the whole right panel ----- */
const GROUPS = [
  { key: "view",          label: "Presentation",   type: "pill",   options: C.views },
  { key: "shape",         label: "Shape",          type: "swatch", options: C.shapes },
  { key: "tiers",         label: "Levels",         type: "stepper", min: 1, max: 8 },
  { key: "width",         label: "Width",          type: "slider", min: 0.6, max: 1.8, step: 0.05, kind: "width" },
  { key: "length",        label: "Length",         type: "slider", min: 0.6, max: 2.6, step: 0.05, kind: "length" },
  { key: "height",        label: "Height",         type: "slider", min: 0.6, max: 1.6, step: 0.05, kind: "height" },
  { key: "sponge",        label: "Sponge",         type: "pill",   options: C.sponges },
  { key: "spongeColor",   label: "Sponge colour",  type: "color",  options: C.sponges, free: true },
  { key: "filling",       label: "Filling",        type: "pill",   options: C.fillings },
  { key: "fillingColor",  label: "Filling colour", type: "color",  options: C.fillings, free: true },
  { key: "frosting",      label: "Frosting",       type: "pill",   options: C.frostings },
  { key: "frostingColor", label: "Frosting colour",type: "color",  options: C.frostingColors, free: true },
  { key: "finish",        label: "Frosting finish",type: "pill",   options: C.finishes },
  { key: "piping",        label: "Cream piping",   type: "pill",   options: C.pipings },
  { key: "drip",          label: "Drip",           type: "pill",   options: C.drips },
  { key: "decorations",   label: "Decorations",    type: "multi",  options: C.decorations },
  { key: "topper",        label: "Cake topper",    type: "pill",   options: C.toppers },
  { key: "candles",       label: "Candles",        type: "pill",   options: C.candles },
  { key: "packaging",     label: "Packaging",      type: "pill",   options: C.packaging },
  { key: "delivery",      label: "Pickup / delivery", type: "pill", options: C.delivery },
];

/* a size factor (1.0 ≈ a standard 8" wide / 5" tall tier) shown in inches */
function sizeLabel(kind, v) {
  const inches = Math.round((kind === "height" ? 5 : 8) * v);
  return `${inches}"`;
}

function priceTag(o, isMult) {
  if (isMult) return "";
  if (o.price === 0 || o.price == null) return "";
  return `<span class="opt-price">+${BRAND.currency}${o.price}</span>`;
}

/* ----- game-style categories: each tab shows a focused set of controls ----- */
let placingType = null;        // decoration type currently being placed
let decoTools = null;          // {pick(type), clear()} wired to the 3D engine
export function setDecoTools(t) { decoTools = t; }
let pipingTip = null;          // piping tip currently selected for drawing
let pipeTools = null;          // {pick(tip,color), clear()} wired to the 3D engine
export function setPipeTools(t) { pipeTools = t; }

const PIPE_TIPS = [
  { id: "swirl",  label: "Swirl",  ic: "🌀", hint: "Tap for a rosette · drag for a row of swirls" },
  { id: "shell",  label: "Shell",  ic: "🐚", hint: "Drag to pipe a classic shell border" },
  { id: "ruffle", label: "Ruffle", ic: "🎀", hint: "Drag to pipe a frilled ruffle" },
];
function pipeHtml() {
  const cur = PIPE_TIPS.find((t) => t.id === pipingTip);
  return `<div class="group"><span class="glabel">Pipe your own cream</span><div class="gbody">
    <div class="pills">${PIPE_TIPS.map((t) => `<button class="pill ${pipingTip === t.id ? "is-on" : ""}" data-pipe="${t.id}">${t.ic} ${t.label}</button>`).join("")}</div>
    <div class="pipe-row"><input type="color" id="pipeColor" value="#fff1d6" title="Cream colour"/>
      <button class="icon-btn" id="pipeClear">Clear piping</button></div>
    <p class="place-hint">${cur ? "👆 " + cur.hint : "Pick a pattern + a cream colour, then draw on the cake"}</p>
  </div></div>`;
}

const CATEGORIES = [
  { id: "cake",     icon: "🎂", label: "Cake",     color: "var(--c-gold)",  keys: ["shape", "tiers", "width", "length", "height"] },
  { id: "flavour",  icon: "🍓", label: "Flavour",  color: "var(--c-sun)",   keys: ["sponge", "spongeColor", "filling", "fillingColor", "view"] },
  { id: "frosting", icon: "🎨", label: "Frosting", color: "var(--c-mint)",  keys: ["frosting", "frostingColor", "finish", "piping", "drip"] },
  { id: "decorate", icon: "✨", label: "Decorate", color: "var(--c-grape)", keys: ["decorations", "topper", "candles", "message"] },
  { id: "order",    icon: "🎁", label: "Order",    color: "var(--c-sky)",   keys: ["packaging", "delivery"] },
];
let activeCat = "cake";

function tierSelectorHtml() {
  const n = Math.max(1, Math.round(num(state.tiers, 2)));
  if (n < 2) return "";
  let btns = "";
  for (let i = 0; i < n; i++) btns += `<button class="tiersel ${activeTier === i ? "is-on" : ""}" data-tier="${i}">Tier ${i + 1}</button>`;
  btns += `<button class="tiersel ${activeTier === "all" ? "is-on" : ""}" data-tier="all">All</button>`;
  return `<div class="tier-strip"><span class="tier-strip-lbl">Editing which level</span><div class="tiersel-row">${btns}</div></div>`;
}

function groupHtml(g) {
  const sel = gval(g.key);
  let body = "";
  if (g.type === "color") {
    // swatches store the colour hex directly; a free picker allows ANY colour
    const val = typeof sel === "string" ? sel : "";
    const swatches = g.options
      .map((o) => `<button class="swatch ${val.toLowerCase() === String(o.color).toLowerCase() ? "is-on" : ""}" data-group="${g.key}" data-id="${o.color}" title="${o.label}" style="--sw:${o.color}" aria-label="${o.label}"></button>`)
      .join("");
    const picker = g.free
      ? `<label class="swatch swatch-pick" title="Any colour"><input type="color" data-colorgroup="${g.key}" value="${/^#[0-9a-f]{6}$/i.test(val) ? val : "#ffffff"}"/></label>`
      : "";
    body = `<div class="swatches">${swatches}${picker}</div>`;
  } else if (g.type === "stepper") {
    const v = Math.round(num(sel, g.min));
    body = `<div class="stepper">
        <button class="step-btn" data-step="${g.key}" data-d="-1" ${v <= g.min ? "disabled" : ""}>−</button>
        <span class="step-val">${v}</span>
        <button class="step-btn" data-step="${g.key}" data-d="1" ${v >= g.max ? "disabled" : ""}>+</button>
      </div>`;
  } else if (g.type === "slider") {
    const v = num(sel, 1);
    body = `<div class="sliderctl">
        <input type="range" class="rng" data-slider="${g.key}" min="${g.min}" max="${g.max}" step="${g.step}" value="${v}"/>
        <span class="rng-val" data-rngval="${g.key}">${sizeLabel(g.kind, v)}</span>
      </div>`;
  } else if (g.type === "multi") {
    body = `<div class="pills">${g.options
      .map((o) => `<button class="pill chip ${placingType === o.id ? "is-on" : ""}" data-group="${g.key}" data-id="${o.id}"><span class="glyph" style="color:${o.color}">${o.glyph}</span>${o.label}</button>`)
      .join("")}</div>
      <p class="place-hint">${placingType ? "👆 Tap the cake to place · tap a piece to remove" : "Pick one, then tap the cake to place it where you like"}</p>
      <button class="icon-btn place-clear" id="clearDeco">Clear decorations</button>`;
  } else {
    const isMult = g.key === "size" || g.key === "tiers";
    body = `<div class="pills">${g.options
      .map((o) => `<button class="pill ${String(sel) === String(o.id) ? "is-on" : ""}" data-group="${g.key}" data-id="${o.id}">${o.label}${priceTag(o, isMult)}</button>`)
      .join("")}</div>`;
  }
  return `<div class="group" data-key="${g.key}"><span class="glabel">${g.label}</span><div class="gbody">${body}</div></div>`;
}

function messageHtml() {
  const font = state.messageFont || "'Fredoka'";
  const color = /^#[0-9a-f]{6}$/i.test(state.messageColor) ? state.messageColor : "#ff3f93";
  const fonts = MESSAGE_FONTS.map((f) =>
    `<button class="pill ${font === f.id ? "is-on" : ""}" data-msgfont="${f.id}" style="font-family:${f.id}">${f.label}</button>`).join("");
  return `<div class="group"><span class="glabel">Message</span><div class="gbody">
     <input id="msg" class="text-input" maxlength="24" placeholder="e.g. Happy Birthday Sarah"
        value="${(state.message || "").replace(/"/g, "&quot;")}"/>
     <div class="msg-style"><div class="pills">${fonts}</div>
       <label class="swatch swatch-pick" title="Text colour"><input type="color" id="msgColor" value="${color}"/></label></div>
     <p class="place-hint">Pick the <b>✍️ Message sign</b> topper below to stand it on the cake.</p>
   </div></div>`;
}

function renderControls() {
  const root = $("#options");
  const n = Math.max(1, Math.round(num(state.tiers, 2)));
  if (activeTier !== "all" && activeTier >= n) activeTier = 0;      // tier count shrank
  const dock = CATEGORIES.map((c) =>
    `<button class="cat ${c.id === activeCat ? "is-on" : ""}" data-cat="${c.id}" style="--catc:${c.color}">
       <span class="cat-ic">${c.icon}</span><span class="cat-lbl">${c.label}</span></button>`).join("");
  const cat = CATEGORIES.find((c) => c.id === activeCat) || CATEGORIES[0];
  const tierSel = cat.keys.some((k) => PER_TIER.includes(k)) ? tierSelectorHtml() : "";
  const panel = cat.keys.map((key) => {
    if (key === "message") return messageHtml();
    if (key === "pipe") return pipeHtml();
    const g = GROUPS.find((gg) => gg.key === key);
    return g ? groupHtml(g) : "";
  }).join("");
  root.innerHTML =
    `<div class="cat-dock">${dock}</div>
     <div class="cat-panel">${tierSel}${panel}
       <button class="btn btn-ghost surprise" id="surprise">🎲 Surprise me</button>
     </div>`;
}

function surprise() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)].id;
  const rnd = (a, b) => Math.round((a + Math.random() * (b - a)) * 20) / 20;
  const pool = C.decorations.map((d) => d.id);
  const decorations = [...new Set(Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => pool[Math.floor(Math.random() * pool.length)]))];
  state = { ...state,
    shape: pick(C.shapes.filter((x) => x.id !== "custom")), tiers: 1 + Math.floor(Math.random() * 4), width: rnd(0.8, 1.4), length: rnd(0.8, 1.6), height: rnd(0.8, 1.3),
    sponge: pick(C.sponges), filling: pick(C.fillings), spongeColor: null, fillingColor: null,
    frosting: pick(C.frostings), frostingColor: find(C.frostingColors, pick(C.frostingColors)).color,
    finish: pick(C.finishes), piping: pick(C.pipings), drip: pick(C.drips),
    decorations, topper: pick(C.toppers),
  };
  state.layers = null; ensureLayers(state);
  // show off mixing: give each level its own random shape + colour
  state.layers.forEach((l) => { l.shape = pick(C.shapes.filter((x) => x.id !== "custom")); l.frostingColor = find(C.frostingColors, pick(C.frostingColors)).color; });
  renderControls(); render();
  flash("🎲 Surprise design!");
}

/* ----- pluggable preview: SVG by default, swapped for 3D when available ----- */
let previewRenderer = (s) => { const el = $("#preview"); if (el) el.innerHTML = renderCake(s); };
export function setPreviewRenderer(fn) { previewRenderer = fn; if (booted) previewRenderer(state); }

/* ----- smoothly count the price between values ----- */
let _priceRaf;
function animatePrice(to) {
  const el = $("#price"); if (!el) return;
  const from = parseFloat((el.textContent || "0").replace(/[^0-9.]/g, "")) || 0;
  if (from === to) { el.textContent = `${BRAND.currency}${to}`; return; }
  cancelAnimationFrame(_priceRaf);
  const start = performance.now(), dur = 420;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const k = 1 - Math.pow(1 - t, 3);
    el.textContent = `${BRAND.currency}${Math.round(from + (to - from) * k)}`;
    if (t < 1) _priceRaf = requestAnimationFrame(step);
  };
  _priceRaf = requestAnimationFrame(step);
}

/* ----- render everything ----- */
function render() {
  previewRenderer(state);
  const q = quote(state);
  animatePrice(q.total);
  $("#prep").textContent = prepLabel(q.prep) + (q.custom ? " · we'll confirm final price" : "");
  syncUrl();
}

function update(patch) {
  state = { ...state, ...patch };
  ensureLayers(state);
  renderControls();
  render();
}

/* ----- event handling (delegated) ----- */
function onClick(e) {
  const catBtn = e.target.closest("[data-cat]");
  if (catBtn) { activeCat = catBtn.dataset.cat; renderControls(); return; }
  if (e.target.closest("#surprise")) { surprise(); return; }
  if (e.target.closest("#clearDeco")) { placingType = null; decoTools?.clear(); decoTools?.pick(null); renderControls(); return; }
  const pipeBtn = e.target.closest("[data-pipe]");
  if (pipeBtn) { placingType = null; decoTools?.pick(null); pipingTip = pipingTip === pipeBtn.dataset.pipe ? null : pipeBtn.dataset.pipe; pipeTools?.pick(pipingTip, $("#pipeColor")?.value || "#fff1d6"); renderControls(); return; }
  if (e.target.closest("#pipeClear")) { pipingTip = null; pipeTools?.clear(); pipeTools?.pick(null); renderControls(); return; }
  const stepBtn = e.target.closest("[data-step]");
  if (stepBtn) {
    const key = stepBtn.dataset.step, g = GROUPS.find((x) => x.key === key);
    let v = Math.round(num(state[key], g.min)) + Number(stepBtn.dataset.d);
    v = Math.max(g.min, Math.min(g.max, v));
    update({ [key]: v });
    return;
  }
  const fontBtn = e.target.closest("[data-msgfont]");
  if (fontBtn) { state.messageFont = fontBtn.dataset.msgfont; previewRenderer(state); renderControls(); syncUrl(); return; }
  const tierBtn = e.target.closest("[data-tier]");
  if (tierBtn) { activeTier = tierBtn.dataset.tier === "all" ? "all" : Number(tierBtn.dataset.tier); renderControls(); return; }
  const btn = e.target.closest("[data-group]");
  if (!btn) return;
  const { group, id } = btn.dataset;
  if (group === "shape" && id === "custom") { openDrawPad(); return; }   // draw-your-own
  if (group === "decorations") {
    placingType = placingType === id ? null : id;   // pick a decoration to place (tap cake to place)
    decoTools?.pick(placingType);
    renderControls();
  } else if (PER_TIER.includes(group)) {
    setKey(group, id); update({});                  // shape / colour / finish → the active tier
  } else {
    // numeric groups (tiers, candles) keep number type
    const numeric = group === "tiers" || group === "candles";
    update({ [group]: numeric ? Number(id) : id });
  }
}

function onInput(e) {
  if (e.target.id === "msg") {
    state.message = e.target.value;
    previewRenderer(state);
    syncUrl();
  } else if (e.target.id === "msgColor") {
    state.messageColor = e.target.value;
    previewRenderer(state);
    syncUrl();
  } else if (e.target.id === "pipeColor" && pipingTip) {
    pipeTools?.pick(pipingTip, e.target.value);
  } else if (e.target.matches("[data-slider]")) {
    // live size update without rebuilding the panel (keeps the slider under your finger)
    const key = e.target.dataset.slider, v = Number(e.target.value), g = GROUPS.find((x) => x.key === key);
    state[key] = v;
    const lbl = $(`[data-rngval="${key}"]`); if (lbl && g) lbl.textContent = sizeLabel(g.kind, v);
    render();
  } else if (e.target.matches("[data-colorgroup]")) {
    // free colour picker — live update (per-tier keys go to the active tier)
    setKey(e.target.dataset.colorgroup, e.target.value);
    render();
  }
}

/* ----- save / share / wishlist ----- */
function syncUrl() {
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
  history.replaceState(null, "", `#d=${enc}`);
}
function loadFromUrl() {
  try {
    const m = location.hash.match(/d=([^&]+)/);
    if (!m) return null;
    return JSON.parse(decodeURIComponent(escape(atob(m[1]))));
  } catch { return null; }
}

function actions() {
  $("#save")?.addEventListener("click", () => {
    const saved = JSON.parse(localStorage.getItem("cb_saved") || "[]");
    saved.unshift({ state, quote: quote(state), at: Date.now() });
    localStorage.setItem("cb_saved", JSON.stringify(saved.slice(0, 24)));
    flash("Design saved to your atelier");
  });
  $("#share")?.addEventListener("click", async () => {
    syncUrl();
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: "My cake design", url });
      else { await navigator.clipboard.writeText(url); flash("Share link copied"); }
    } catch { /* user dismissed */ }
  });
  $("#wishlist")?.addEventListener("click", () => {
    const w = JSON.parse(localStorage.getItem("cb_wishlist") || "[]");
    w.unshift({ state, at: Date.now() });
    localStorage.setItem("cb_wishlist", JSON.stringify(w.slice(0, 50)));
    flash("Added to wishlist ♡");
  });
  $("#order")?.addEventListener("click", () => {
    const orders = JSON.parse(localStorage.getItem("cb_orders") || "[]");
    orders.unshift({ id: "CB" + Date.now().toString().slice(-6), state, quote: quote(state), status: "new", at: Date.now() });
    localStorage.setItem("cb_orders", JSON.stringify(orders));
    flash("Order placed — the atelier has your design ✦");
  });
  $("#reset")?.addEventListener("click", () => { state = { ...DEFAULT }; state.layers = null; activeTier = "all"; ensureLayers(state); renderControls(); render(); });
}

/* ----- AI suggestion (heuristic, offline) ----- */
function aiSuggest() {
  $("#ai")?.addEventListener("click", () => {
    const palettes = ["#f1d3d4", "#cdd6c0", "#f6efe3", "#cfdce4", "#cbb094"];
    const pick = (arr) => arr[Math.floor((Date.now() / 137) % arr.length)];
    const decoPool = C.decorations.map((d) => d.id);
    const chosen = [pick(decoPool), pick(decoPool.slice().reverse()), "goldleaf"];
    update({
      frostingColor: pick(palettes),
      drip: pick(["gold", "white", "ruby"]),
      decorations: [...new Set(chosen)],
      topper: "gold",
    });
    flash("AI styled your cake ✦");
  });
}

/* ----- draw-your-own shape ----- */
// turn a freehand canvas path into a clean, centred, unit-scaled cake outline
function normalizeOutline(raw) {
  if (!raw || raw.length < 8) return null;
  const pts = raw.concat([raw[0]]);                 // close the loop
  const seg = []; let per = 0;
  for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(d); per += d; }
  if (per < 60) return null;                         // too small / a stray tap
  const N = 88, res = [];
  for (let s = 0; s < N; s++) {                      // resample evenly by arc length
    let d = (s / N) * per, i = 0;
    while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
    const f = seg[i] ? d / seg[i] : 0;
    res.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]);
  }
  const sm = res.map((p, i) => { const a = res[(i - 1 + N) % N], b = res[(i + 1) % N]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; }); // soften
  let cx = 0, cy = 0; sm.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= N; cy /= N;
  let ext = 0; sm.forEach((p) => { ext = Math.max(ext, Math.abs(p[0] - cx), Math.abs(p[1] - cy)); });
  if (ext <= 0) return null;
  const out = sm.map((p) => [(p[0] - cx) / ext, -(p[1] - cy) / ext]);   // centre, unit-scale, flip y (canvas is y-down)
  let area = 0; for (let i = 0; i < N; i++) { const a = out[i], b = out[(i + 1) % N]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) out.reverse();                       // keep CCW winding so the extrude faces out
  return out;
}

function openDrawPad() {
  document.getElementById("drawpad")?.remove();
  const ov = document.createElement("div");
  ov.id = "drawpad"; ov.className = "drawpad";
  ov.innerHTML = `<div class="drawpad-card">
      <h3>Draw your cake shape</h3>
      <p class="muted">Draw one closed outline — it becomes your cake's shape, seen from above.</p>
      <canvas id="drawcanvas" width="380" height="380"></canvas>
      <div class="drawpad-actions">
        <button class="icon-btn" id="drawClear">Clear</button>
        <button class="icon-btn" id="drawCancel">Cancel</button>
        <button class="btn btn-gold" id="drawUse">Use this shape</button>
      </div></div>`;
  document.body.appendChild(ov);
  const cv = $("#drawcanvas", ov), ctx = cv.getContext("2d");
  let raw = [], drawing = false;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
  function redraw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#fff6fb"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = "#f3cfe1"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(190, 24); ctx.lineTo(190, 356); ctx.moveTo(24, 190); ctx.lineTo(356, 190); ctx.stroke();
    if (raw.length > 1) {
      ctx.strokeStyle = "#ff3f93"; ctx.lineWidth = 5; ctx.lineJoin = ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(raw[0][0], raw[0][1]); raw.forEach((p) => ctx.lineTo(p[0], p[1]));
      if (!drawing) { ctx.closePath(); ctx.fillStyle = "rgba(255,63,147,.12)"; ctx.fill(); }
      ctx.stroke();
    }
  }
  redraw();
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); drawing = true; raw = [pos(e)]; cv.setPointerCapture?.(e.pointerId); });
  cv.addEventListener("pointermove", (e) => { if (!drawing) return; const p = pos(e), l = raw[raw.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 4) { raw.push(p); redraw(); } });
  window.addEventListener("pointerup", () => { if (drawing) { drawing = false; redraw(); } });
  $("#drawClear", ov).onclick = () => { raw = []; redraw(); };
  $("#drawCancel", ov).onclick = () => ov.remove();
  $("#drawUse", ov).onclick = () => {
    const o = normalizeOutline(raw);
    if (!o) { flash("Draw a bigger closed shape ✏️"); return; }
    ov.remove();
    setKey("shape", "custom"); state.customOutline = o; update({});
    flash("Your shape is on the cake ✨");
  };
}

/* ----- toast ----- */
let toastTimer;
function flash(msg) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2400);
}

/* ----- boot ----- */
let booted = false;
export const getState = () => state;
export function initConfigurator() {
  if (booted || !$("#options")) return;
  booted = true;
  ensureLayers(state);
  renderControls();
  render();
  actions();
  aiSuggest();
  $("#options").addEventListener("click", onClick);
  $("#options").addEventListener("input", onInput);
}

/* NOTE: initialization is driven explicitly by the page bootstrap (which first
   sets the 3D preview renderer, then calls initConfigurator). We deliberately
   do NOT auto-init on DOMContentLoaded — doing so during the async 3D import
   would paint a stale SVG that then sits on top of the live 3D canvas. */
