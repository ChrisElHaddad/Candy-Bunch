/* =============================================================================
 * cake-preview.js — Pure function that turns configurator state into a
 * layered SVG illustration. No DOM dependency: renderCake() returns a string.
 * ========================================================================== */
import { CATALOG } from "./config.js";

const find = (arr, id) => arr.find((o) => String(o.id) === String(id)) || arr[0];

/* darken/lighten a hex by amount (-1..1) for shading tier edges */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + 255 * amt)));
  return `#${((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1)}`;
}

/* Build one tier as an SVG group. cx = center x, baseY = bottom y. */
function tier({ cx, baseY, w, h, shape, frostColor, dripColor, spongeColor, decos, isTop }) {
  const left = cx - w / 2;
  const top = baseY - h;
  const edge = shade(frostColor, -0.06);
  const hi = shade(frostColor, 0.12);
  let body = "";

  if (shape === "heart" && isTop) {
    // heart only sculpts the very top tier silhouette
    const p = `M ${cx} ${top + h * 0.28}
      C ${cx - w * 0.55} ${top - h * 0.18}, ${left - w * 0.05} ${top + h * 0.55}, ${cx} ${baseY}
      C ${left + w * 1.05} ${top + h * 0.55}, ${cx + w * 0.55} ${top - h * 0.18}, ${cx} ${top + h * 0.28} Z`;
    body = `<path d="${p}" fill="${frostColor}" stroke="${edge}" stroke-width="1.5"/>`;
  } else {
    const rx = shape === "square" ? 8 : w / 2;       // rounded-rect vs pill
    const ellipseRy = shape === "square" ? 6 : 12;
    body = `
      <rect x="${left}" y="${top}" width="${w}" height="${h}" rx="${rx === w/2 ? 18 : rx}"
            fill="${frostColor}" stroke="${edge}" stroke-width="1.5"/>
      <ellipse cx="${cx}" cy="${top}" rx="${w/2}" ry="${ellipseRy}" fill="${hi}" stroke="${edge}" stroke-width="1.5"/>`;
    if (shape === "vintage") {
      // piped "lambeth" scallops along the bottom
      const n = Math.round(w / 16);
      let scallops = "";
      for (let i = 0; i < n; i++) {
        const x = left + (i + 0.5) * (w / n);
        scallops += `<circle cx="${x}" cy="${baseY}" r="${w / n / 2}" fill="${hi}" stroke="${edge}" stroke-width="1"/>`;
      }
      body += scallops;
    }
  }

  // drip from the top edge
  let drip = "";
  if (dripColor) {
    const n = Math.round(w / 14);
    for (let i = 0; i < n; i++) {
      const x = left + (i + 0.5) * (w / n);
      const len = 8 + ((i * 7) % 14);
      drip += `<path d="M ${x - 4} ${top} q 4 ${len} 8 0 Z" fill="${dripColor}"/>
               <circle cx="${x}" cy="${top + len}" r="3.4" fill="${dripColor}"/>`;
    }
  }

  return `<g>${body}${drip}</g>`;
}

/* Scatter decorations across the cake surface deterministically. */
function decorations(decos, cx, topY, w) {
  if (!decos.length) return "";
  let out = "";
  const items = decos.flatMap((d) => Array.from({ length: d.id === "sprinkles" ? 18 : 5 }, (_, i) => ({ d, i })));
  items.forEach(({ d, i }, k) => {
    const angle = (k * 137.5) * (Math.PI / 180);     // golden-angle spread
    const rad = (w * 0.42) * Math.sqrt(((k % 9) + 1) / 9);
    const x = cx + Math.cos(angle) * rad;
    const y = topY - 6 - Math.abs(Math.sin(angle)) * 14 - (k % 5);
    const size = d.id === "sprinkles" ? 5 : 13;
    out += `<text x="${x}" y="${y}" font-size="${size}" fill="${d.color}"
              text-anchor="middle" dominant-baseline="middle"
              transform="rotate(${(k * 31) % 60 - 30} ${x} ${y})">${d.glyph}</text>`;
  });
  return out;
}

function candlesSvg(count, cx, topY, w) {
  if (!count) return "";
  const n = Math.min(count, 12);
  let out = "";
  for (let i = 0; i < n; i++) {
    const x = cx - w * 0.28 + (i / Math.max(1, n - 1)) * w * 0.56;
    const y = topY - 22;
    const hue = ["#e7a7b1", "#cdd6c0", "#cfdce4", "#e3cd95"][i % 4];
    out += `<rect x="${x - 1.6}" y="${y}" width="3.2" height="20" rx="1.4" fill="${hue}"/>
            <path d="M ${x} ${y - 9} q 4 5 0 9 q -4 -4 0 -9 Z" fill="#f6b73c"/>
            <circle cx="${x}" cy="${y - 4}" r="2" fill="#ffe08a"/>`;
  }
  return out;
}

export function renderCake(state) {
  const C = CATALOG;
  const col = (v, arr, fb) => (typeof v === "string" && v[0] === "#") ? v : ((find(arr, v) || {}).color || fb);
  const shape = find(C.shapes, state.shape).id;
  const tiers = Math.max(1, Math.min(8, Math.round(Number(state.tiers) || 1)));
  const frostColor = col(state.frostingColor, C.frostingColors, "#f1d3d4");
  const spongeColor = col(state.spongeColor ?? state.sponge, C.sponges, "#f3e6c8");
  const dripColor = find(C.drips, state.drip).color;
  const decos = (state.decorations || []).map((id) => find(C.decorations, id)).filter(Boolean);

  const cx = 200;
  const plateY = 408;
  const tierGeo = [];
  // bottom tier widest; each tier ~26% narrower, ~14% shorter
  const baseW = tiers === 1 ? 188 : tiers === 2 ? 210 : 224;
  const baseH = tiers === 1 ? 150 : 116;
  let baseY = plateY;
  for (let t = 0; t < tiers; t++) {
    const w = baseW * Math.pow(0.74, t);
    const h = baseH * Math.pow(0.9, t);
    tierGeo.push({ w, h, baseY, top: baseY - h });
    baseY = baseY - h + 2;
  }

  const tiersSvg = tierGeo
    .map((g, idx) =>
      tier({
        cx, baseY: g.baseY, w: g.w, h: g.h, shape,
        frostColor, dripColor, spongeColor, decos,
        isTop: idx === tierGeo.length - 1,
      })
    )
    .reverse() // draw back/bottom first
    .join("");

  const topTier = tierGeo[tierGeo.length - 1];
  const decoSvg = decorations(decos, cx, topTier.top, topTier.w);
  const candleSvg = candlesSvg(state.candles, cx, topTier.top, topTier.w);

  const topper = find(C.toppers, state.topper);
  const topperSvg =
    topper.id !== "none"
      ? `<g transform="translate(${cx}, ${topTier.top - 34})">
           <rect x="-2" y="6" width="4" height="22" fill="#caa765"/>
           <text x="0" y="0" text-anchor="middle" font-family="var(--font-display)"
             font-size="22" fill="${topper.id === "gold" ? "#c8a24a" : "#5a4a36"}"
             font-style="italic">${escapeXml(state.message || topper.label)}</text>
         </g>`
      : state.message
      ? `<text x="${cx}" y="${topTier.top + topTier.h * 0.5}" text-anchor="middle"
           font-family="var(--font-display)" font-style="italic" font-size="17"
           fill="${shade(frostColor, -0.4)}">${escapeXml(state.message)}</text>`
      : "";

  return `
  <svg viewBox="0 0 400 460" xmlns="http://www.w3.org/2000/svg" role="img"
       aria-label="Live preview of your custom cake">
    <defs>
      <radialGradient id="halo" cx="50%" cy="38%" r="65%">
        <stop offset="0%" stop-color="#fffdf9"/>
        <stop offset="100%" stop-color="#f4ece1"/>
      </radialGradient>
      <linearGradient id="plate" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="#fbf6ee"/>
        <stop offset="100%" stop-color="#e3d6c2"/>
      </linearGradient>
    </defs>
    <rect width="400" height="460" fill="url(#halo)"/>
    <ellipse cx="200" cy="425" rx="160" ry="20" fill="#000" opacity="0.05"/>
    ${tiersSvg}
    ${decoSvg}
    ${candleSvg}
    ${topperSvg}
    <ellipse cx="200" cy="412" rx="150" ry="16" fill="url(#plate)" stroke="#d8c7ac" stroke-width="1.5"/>
    <ellipse cx="200" cy="409" rx="150" ry="16" fill="none" stroke="#fff" stroke-width="1" opacity="0.6"/>
  </svg>`;
}

function escapeXml(s = "") {
  return String(s).replace(/[<>&'"]/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c])
  );
}
