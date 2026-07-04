/* =============================================================================
 * fx.js — Site-wide luxury micro-interactions (no WebGL): 3D pointer-tilt with
 * parallax depth on cards, and a subtle "magnetic" pull on primary buttons.
 * Cheap, GPU-composited transforms only. Disabled under reduced-motion.
 * ========================================================================== */
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function bindTilt(el) {
  if (el.__tilt) return;
  el.__tilt = true;
  el.style.transformStyle = "preserve-3d";
  el.style.willChange = "transform";
  const max = Number(el.dataset.tilt || 8);

  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform =
      `perspective(900px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg) translateY(-6px)`;
    // parallax inner art if present
    const art = el.querySelector(".g-art, svg");
    if (art) art.style.transform = `translate(${px * 10}px, ${py * 10}px)`;
  });
  el.addEventListener("pointerleave", () => {
    el.style.transform = "";
    const art = el.querySelector(".g-art, svg");
    if (art) art.style.transform = "";
  });
}

function magnetic(btn) {
  if (btn.__mag) return;
  btn.__mag = true;
  btn.addEventListener("pointermove", (e) => {
    const r = btn.getBoundingClientRect();
    const x = (e.clientX - r.left - r.width / 2) * 0.25;
    const y = (e.clientY - r.top - r.height / 2) * 0.35;
    btn.style.transform = `translate(${x}px, ${y}px)`;
  });
  btn.addEventListener("pointerleave", () => (btn.style.transform = ""));
}

function scan() {
  document.querySelectorAll(".feature, .g-card, [data-tilt]").forEach(bindTilt);
  document.querySelectorAll(".hero-cta .btn, .band .btn").forEach(magnetic);
}

if (!reduce) {
  document.addEventListener("DOMContentLoaded", scan);
  // gallery cards are injected asynchronously — rebind when the DOM grows
  const mo = new MutationObserver(scan);
  document.addEventListener("DOMContentLoaded", () =>
    mo.observe(document.body, { childList: true, subtree: true })
  );
}
