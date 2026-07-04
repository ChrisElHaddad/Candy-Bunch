/* =============================================================================
 * main.js — Shared across all pages: injects the theme, fills brand text,
 * wires scroll-reveal animations and the home gallery.
 * ========================================================================== */
import { BRAND, THEME, IMAGES } from "./config.js";

/* 1. Inject theme variables so the whole site re-skins from config.js */
const root = document.documentElement;
Object.entries(THEME).forEach(([k, v]) => root.style.setProperty(k, v));

/* 2. Fill brand placeholders: any [data-brand="key"] gets BRAND[key] */
function fillBrand() {
  document.querySelectorAll("[data-brand]").forEach((el) => {
    const v = BRAND[el.dataset.brand];
    if (v != null) el.textContent = v;
  });
  // Logo: use the real image when it exists, else fall back to the "C" monogram.
  document.querySelectorAll("[data-logo]").forEach((el) => {
    el.textContent = BRAND.logoMark;               // fallback first (shows instantly)
    if (!BRAND.logo) return;
    const img = new Image();
    img.onload = () => {
      el.textContent = "";
      el.classList.add("has-logo");
      const logo = document.createElement("img");
      logo.src = BRAND.logo;
      logo.alt = BRAND.name;
      logo.className = "logo-img";
      el.appendChild(logo);
    };
    img.src = BRAND.logo;                           // if it 404s, onload never fires → keep "C"
  });
  document.title = document.title.replace("{{brand}}", BRAND.name);
}

/* 3. Scroll reveal */
function reveal() {
  const els = document.querySelectorAll("[data-reveal]");
  if (!("IntersectionObserver" in window)) {
    els.forEach((e) => e.classList.add("in"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
    }),
    { threshold: 0.16 }
  );
  els.forEach((e) => io.observe(e));
}

/* 4. Header shadow on scroll */
function header() {
  const h = document.querySelector(".nav");
  if (!h) return;
  const onScroll = () => h.classList.toggle("scrolled", window.scrollY > 24);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

/* 5. Home gallery — real cake photos, linking to the gallery page */
function gallery() {
  const grid = document.querySelector("#gallery-grid");
  if (!grid) return;
  const caps = ["Birthday", "Wedding", "Baby Shower", "Celebration", "Cupcakes", "Custom", "Sweet Table", "Anniversary"];
  grid.innerHTML = (IMAGES.gallery || []).slice(0, 8).map((src, i) =>
    `<a class="g-card" data-reveal href="gallery.html">
       <div class="g-art" style="aspect-ratio:1;overflow:hidden"><img loading="lazy" src="${src}" style="width:100%;height:100%;object-fit:cover" alt="${caps[i % caps.length]} cake by The Candy Bunch"/></div>
       <div class="g-meta"><span>${caps[i % caps.length]}</span><span class="g-cta">See more →</span></div>
     </a>`).join("");
  reveal();
}

document.addEventListener("DOMContentLoaded", () => {
  fillBrand();
  reveal();
  header();
  gallery();
});
