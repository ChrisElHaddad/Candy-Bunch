/* =============================================================================
 * cake3d.js — Real-time PBR 3D cake engine (Three.js), studio-lit.
 * Consumes the SAME `state` object as the SVG preview (drop-in via
 * setPreviewRenderer). Procedural geometry, physically based materials, an
 * opaque studio backdrop, a 3-point light rig and a soft floating shadow.
 *
 *   const cake = new Cake3D(container, { interactive: true });
 *   cake.update(state);
 * ========================================================================== */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { CATALOG } from "./config.js";

const find = (arr, id) => arr.find((o) => String(o.id) === String(id)) || arr[0];
const SIZE_F = { s: 0.92, m: 1.0, l: 1.12 };

/* shared low-poly geometries reused across decorations (never disposed) */
const G = {
  ball: new THREE.IcosahedronGeometry(1, 2),
  ballLo: new THREE.IcosahedronGeometry(1, 1),
  disc: new THREE.CylinderGeometry(1, 1, 1, 24),
  box: new THREE.BoxGeometry(1, 1, 1),
  plane: new THREE.PlaneGeometry(1, 1),
};

function heartShape() {
  // fuller, symmetric heart: cleft at top, point at bottom
  const s = new THREE.Shape();
  s.moveTo(0, 0.35);
  s.bezierCurveTo(0.0, 0.5, -0.18, 0.62, -0.38, 0.62);
  s.bezierCurveTo(-0.62, 0.62, -0.62, 0.30, -0.62, 0.30);
  s.bezierCurveTo(-0.62, 0.05, -0.30, -0.12, 0.0, -0.5);
  s.bezierCurveTo(0.30, -0.12, 0.62, 0.05, 0.62, 0.30);
  s.bezierCurveTo(0.62, 0.62, 0.38, 0.62, 0.38, 0.62);
  s.bezierCurveTo(0.18, 0.62, 0.0, 0.5, 0.0, 0.35);
  return s;
}

/* world-space XZ outline of a heart tier of "radius" r (matches the geometry
   transform in _tierMesh so borders/drips hug the actual heart silhouette) */
function heartOutline(r, n) {
  const pts = heartShape().getPoints(Math.max(24, n));
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (const p of pts) { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); miny = Math.min(miny, p.y); maxy = Math.max(maxy, p.y); }
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2, span = Math.max(maxx - minx, maxy - miny), k = (r * 2.05) / span;
  // matches the geometry's transform incl. the rotateY(PI) flip in _tierMesh
  // (lobes face the viewer), so piping/drips hug the actual cake silhouette.
  return pts.map((p) => [-(p.x - cx) * k, (p.y - cy) * k]);
}

/* ---- parametric shape library: every new shape is a 2D outline at "radius" ~1,
   extruded into a tier and reused for piping/drip so borders hug the real edge ---- */
const regPoly = (n, r, rot = 0) => Array.from({ length: n }, (_, i) => {
  const a = rot + (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r];
});
const starVerts = (points, ro, ri, rot = -Math.PI / 2) => Array.from({ length: points * 2 }, (_, i) => {
  const a = rot + (i / (points * 2)) * Math.PI * 2, rr = i % 2 ? ri : ro; return [Math.cos(a) * rr, Math.sin(a) * rr];
});
const rectVerts = (hw, hd, c = 0.12) => [            // rounded-ish rectangle via chamfered corners
  [-hw + c, -hd], [hw - c, -hd], [hw, -hd + c], [hw, hd - c],
  [hw - c, hd], [-hw + c, hd], [-hw, hd - c], [-hw, -hd + c],
];
const SHAPE_DEFS = {
  rectangle: { poly: rectVerts(1.42, 0.82) },        // long sheet cake
  hexagon:   { poly: regPoly(6, 1.05, Math.PI / 6) },
  octagon:   { poly: regPoly(8, 1.04, Math.PI / 8) },
  oval:      { aspect: [1.32, 0.82] },
  star:      { poly: starVerts(5, 1.12, 0.56) },
  flower:    { r: (t) => 1 + 0.17 * Math.cos(6 * t) },
  petal:     { r: (t) => 1 + 0.24 * Math.cos(5 * t) },
};
const isOutlineShape = (shape) => !!SHAPE_DEFS[shape];
// a closed loop of [x,z] points tracing the outline at scale `r` (points lie ON
// the edges, so a hexagon's sides stay straight and piping hugs them exactly)
function shapeLoop(shape, r, samples = 128, custom = null) {
  const def = custom ? { poly: custom } : SHAPE_DEFS[shape];
  if (!def) return null;
  const out = [];
  if (def.poly) {
    const V = def.poly, seg = [];
    let per = 0;
    for (let i = 0; i < V.length; i++) { const a = V[i], b = V[(i + 1) % V.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push(l); per += l; }
    for (let s = 0; s < samples; s++) {
      let d = (s / samples) * per, i = 0;
      while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
      const a = V[i], b = V[(i + 1) % V.length], f = seg[i] ? d / seg[i] : 0;
      out.push([(a[0] + (b[0] - a[0]) * f) * r, (a[1] + (b[1] - a[1]) * f) * r]);
    }
  } else {
    const ax = def.aspect ? def.aspect[0] : 1, az = def.aspect ? def.aspect[1] : 1;
    for (let s = 0; s < samples; s++) {
      const t = (s / samples) * Math.PI * 2, rr = def.r ? def.r(t) : 1;
      out.push([Math.cos(t) * rr * ax * r, Math.sin(t) * rr * az * r]);
    }
  }
  return out;
}

export class Cake3D {
  constructor(container, opts = {}) {
    this.container = container;
    this.interactive = opts.interactive !== false;
    this.autoRotateSpeed = opts.autoRotate ?? (this.interactive ? 0.6 : 1.0);
    this.cakeGroup = null;
    this.flames = [];
    this._t = 0;
    // --- top-surface design (photos + brush painting), persists across rebuilds ---
    this.designCanvas = document.createElement("canvas");
    this.designCanvas.width = this.designCanvas.height = 1024;
    this.designCtx = this.designCanvas.getContext("2d");
    this.designTexture = new THREE.CanvasTexture(this.designCanvas);
    this.designTexture.colorSpace = THREE.SRGBColorSpace;
    this.designTexture.anisotropy = 4;
    this.brush = { color: "#d2436a", size: 30, erase: false };
    this.paintMode = false;
    this._painting = false;
    this.raycaster = new THREE.Raycaster();
    this.placed = [];          // manually-placed decorations: {type, pos, normal}
    this.placeType = null;     // currently selected decoration to place (null = off)
    this.piping = [];          // hand-piped cream strokes: {tip, color, points[]}
    this.pipeTip = null;       // open-star "cream swirl" tip selected, null = off
    this.pipeColor = "#fff1d6";
    this._stroke = null;
    this._setup();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
    // re-render once web fonts finish loading so message signs use the right font
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (this._lastState) this.update(this._lastState); });
  }

  /* warm photographic studio sweep used as the scene background */
  _studioBg() {
    const c = document.createElement("canvas");
    c.width = c.height = 640;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(320, 250, 40, 320, 360, 640);
    g.addColorStop(0, "#fffafd");
    g.addColorStop(0.45, "#fff0f7");
    g.addColorStop(0.8, "#ffe2f0");
    g.addColorStop(1, "#ffd2e7");
    x.fillStyle = g;
    x.fillRect(0, 0, 640, 640);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _setup() {
    const w = this.container.clientWidth || 600;
    const h = this.container.clientHeight || 600;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true; // for the "cut open" cross-section
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this._studioBg();

    // environment map (reflections only — not lighting the whole frame flat)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 100);
    this.camera.position.set(0, 1.25, 3.7);

    // --- 3-point rig tuned for form + contrast on a near-white subject ---
    this.scene.add(new THREE.HemisphereLight(0xfff4e6, 0xcdbb9f, 0.35));

    this.key = new THREE.DirectionalLight(0xfff3e0, 2.2);
    this.key.position.set(3.2, 5.5, 3.4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 22;
    this.key.shadow.camera.left = this.key.shadow.camera.bottom = -4;
    this.key.shadow.camera.right = this.key.shadow.camera.top = 4;
    this.key.shadow.bias = -0.0005;
    this.key.shadow.radius = 12;
    this.scene.add(this.key);

    const fill = new THREE.DirectionalLight(0xffffff, 0.45);
    fill.position.set(-3.6, 2.4, 3.2);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffe6c0, 1.6); // separates cake from backdrop
    rim.position.set(-2.2, 3.6, -4.2);
    this.scene.add(rim);

    // soft floating contact shadow
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.3 }));
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);

    // porcelain cake stand
    const plateMat = new THREE.MeshPhysicalMaterial({ color: 0xf7f1e8, roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.25, envMapIntensity: 1 });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.58, 0.08, 80), plateMat);
    plate.position.y = 0.04; plate.castShadow = plate.receiveShadow = true;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 0.2, 56), plateMat);
    foot.position.y = -0.1;
    this.plate = new THREE.Group();
    this.plate.add(plate, foot);
    this.scene.add(this.plate);

    if (this.interactive) {
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.07;
      this.controls.minDistance = 2.6;
      this.controls.maxDistance = 7;
      this.controls.minPolarAngle = 0.4;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
      this.controls.target.set(0, 0.7, 0);
      this.controls.enablePan = false;
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = this.autoRotateSpeed;
      this.renderer.domElement.addEventListener("pointerdown", () => (this.controls.autoRotate = false));
      window.addEventListener("pointerup", () => { if (this.controls) this.controls.autoRotate = true; });
    } else {
      this.camera.position.set(0, 1.2, 3.9);
      this.camera.lookAt(0, 0.72, 0);
    }

    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this.container);

    // brush painting + decoration placing (when those modes are on)
    const dom = this.renderer.domElement;
    dom.addEventListener("pointerdown", (e) => {
      if (this.paintMode) { this._painting = true; this._paintAt(e.clientX, e.clientY); }
      else if (this.placeType) { this._placeAt(e.clientX, e.clientY); }
      else if (this.pipeTip) { this._stroke = { tip: this.pipeTip, color: this.pipeColor, points: [] }; this._piping = true; this._pipeAdd(e.clientX, e.clientY); }
    });
    dom.addEventListener("pointermove", (e) => {
      if (this.paintMode && this._painting) this._paintAt(e.clientX, e.clientY);
      else if (this.pipeTip && this._piping) this._pipeAdd(e.clientX, e.clientY);
    });
    window.addEventListener("pointerup", () => {
      this._painting = false;
      if (this._stroke) {
        this._tempClear();
        if (this._stroke.points.length >= 1) this.piping.push(this._stroke);
        this._stroke = null; this._piping = false;
        if (this._lastState) this.update(this._lastState);
      }
    });
  }

  /* ---------- hand-piping: drag to draw cream with different tips ---------- */
  enablePiping(tip, color) {
    this.pipeTip = tip || null;
    if (color) this.pipeColor = color;
    if (this.paintMode) this.enablePaint(false);
    this.placeType = null;
    if (this.controls) this.controls.enabled = !this.pipeTip;
    this.renderer.domElement.style.cursor = this.pipeTip ? "crosshair" : "grab";
  }
  clearPiping() { this.piping = []; this._tempClear(); if (this._lastState) this.update(this._lastState); }
  _tempClear() { if (this._tempMesh) { this.scene.remove(this._tempMesh); this._dispose(this._tempMesh); this._tempMesh = null; } }
  _pipeAdd(clientX, clientY) {
    if (!this.cakeGroup || !this._stroke) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const hit = this.raycaster.intersectObject(this.cakeGroup, true).find((h) => h.face);
    if (!hit) return;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    const p = hit.point.clone().addScaledVector(n, 0.02);
    const pts = this._stroke.points;
    this._stroke.normals = this._stroke.normals || [];
    if (!pts.length || p.distanceTo(pts[pts.length - 1]) > 0.03) {
      pts.push(p); this._stroke.normals.push(n);
      this._tempClear();
      this._tempMesh = this._buildStroke(this._stroke);
      this.scene.add(this._tempMesh);            // live preview while dragging
    }
  }
  _buildStroke(stroke) {
    const pts = stroke.points, g = new THREE.Group();
    const mat = this._creamMat(stroke.color);
    const UP = new THREE.Vector3(0, 1, 0);
    const tip = stroke.tip;
    const normAt = (i) => {
      const nl = stroke.normals; if (!nl || !nl.length) return UP.clone();
      return nl[Math.min(nl.length - 1, i)].clone().normalize();
    };

    if (tip === "ruffle") {                       // classic frilled ruffle border (one flowing ribbon)
      if (pts.length < 2) { g.add(this._rosetteSwirl(pts[0] || new THREE.Vector3(), normAt(0), mat, 0.7)); return g; }
      g.add(this._ruffleRibbon(pts, stroke.normals, mat)); return g;
    }
    if (tip === "shell") {                        // classic shell border (a rope of fluted shells)
      if (pts.length < 2) { g.add(this._shell(pts[0] || new THREE.Vector3(), new THREE.Vector3(1, 0, 0), normAt(0), mat)); return g; }
      const curve = new THREE.CatmullRomCurve3(pts);
      const n = Math.max(1, Math.round(curve.getLength() / 0.14));   // overlapping shells
      for (let i = 0; i <= n; i++) {
        const t = i / n, idx = Math.min(pts.length - 1, Math.round(t * (pts.length - 1)));
        g.add(this._shell(curve.getPointAt(t), curve.getTangentAt(t), normAt(idx), mat));
      }
      return g;
    }
    // default — open-star rosette swirl: tap = one swirl, drag = a row of swirls
    if (pts.length < 2) { g.add(this._rosetteSwirl(pts[0] || new THREE.Vector3(), normAt(0), mat)); return g; }
    const curve = new THREE.CatmullRomCurve3(pts);
    const n = Math.round(curve.getLength() / 0.24);
    if (n < 1) { const mid = Math.floor(pts.length / 2); g.add(this._rosetteSwirl(pts[mid], normAt(mid), mat)); return g; }
    for (let i = 0; i <= n; i++) {
      const t = i / n, idx = Math.min(pts.length - 1, Math.round(t * (pts.length - 1)));
      g.add(this._rosetteSwirl(curve.getPointAt(t), normAt(idx), mat));
    }
    return g;
  }
  // one fluted shell: a fat ridged head tapering to a trailing point, lying on the surface
  _shell(center, dir, up, mat, size = 1) {
    const u = up.clone().normalize();
    const d = dir.clone(); d.addScaledVector(u, -d.dot(u)); if (d.lengthSq() < 1e-6) d.set(1, 0, 0); d.normalize();
    const L = 0.2 * size, H = 0.16 * size;
    const sp = [
      center.clone().addScaledVector(d, 0.5 * L).addScaledVector(u, 0.02),     // fat nose, near surface
      center.clone().addScaledVector(d, 0.16 * L).addScaledVector(u, H),        // raised head
      center.clone().addScaledVector(d, -0.25 * L).addScaledVector(u, 0.5 * H), // sloping down
      center.clone().addScaledVector(d, -0.7 * L).addScaledVector(u, 0.008),    // trailing tail point
    ];
    const taperFn = (t) => Math.max(0.04, Math.sin(Math.pow(1 - t, 0.62) * Math.PI)); // fat head → point tail
    return this._flutedTube(new THREE.CatmullRomCurve3(sp), mat, { radius: 0.085 * size, petals: 7, amp: 0.26, taperFn });
  }
  // one continuous frilled ribbon standing on the surface, gathered side-to-side (ruffle tip)
  _ruffleRibbon(points, normals, mat) {
    const UP = new THREE.Vector3(0, 1, 0);
    const curve = new THREE.CatmullRomCurve3(points);
    const len = curve.getLength();
    const segs = Math.max(16, Math.round(len / 0.013));
    const folds = Math.max(4, Math.round(len / 0.15));   // tighter, daintier frills
    const nAt = (t) => { if (!normals || !normals.length) return UP.clone(); return normals[Math.min(normals.length - 1, Math.round(t * (normals.length - 1)))].clone().normalize(); };
    const pos = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, p = curve.getPointAt(t), tan = curve.getTangentAt(t).normalize(), up = nAt(t);
      const side = new THREE.Vector3().crossVectors(tan, up).normalize();
      const ph = t * folds * Math.PI * 2;
      const sway = Math.sin(ph), curl = Math.sin(ph + 1.1);  // top curls ahead of base = gathered fabric
      const h = 0.11;                                         // shorter → a soft frill hugging the base, not a tall crown
      const B = p.clone().addScaledVector(up, 0.008).addScaledVector(side, sway * 0.02);
      const T = p.clone().addScaledVector(up, h).addScaledVector(side, curl * 0.075);
      pos.push(B.x, B.y, B.z, T.x, T.y, T.z);
    }
    for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const rm = mat.clone(); rm.side = THREE.DoubleSide;
    const m = new THREE.Mesh(geo, rm); m.castShadow = true; return m;
  }
  // a single piped rosette: cream coils outward→up→inward to a peak (classic star-tip swirl)
  _rosetteSwirl(center, normal, mat, size = 1) {
    const up = normal.clone().normalize();
    let t1 = Math.abs(up.x) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    t1.crossVectors(up, t1).normalize();
    const t2 = new THREE.Vector3().crossVectors(up, t1).normalize();
    const R = 0.135 * size, H = 0.33 * size, turns = 2.6, steps = 48, sp = [];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, ang = f * turns * Math.PI * 2;
      const rad = R * Math.pow(1 - f, 0.65) + 0.006, h = H * Math.pow(f, 0.82);
      sp.push(center.clone().addScaledVector(up, h + 0.03)
        .addScaledVector(t1, Math.cos(ang) * rad).addScaledVector(t2, Math.sin(ang) * rad));
    }
    return this._flutedTube(new THREE.CatmullRomCurve3(sp), mat, { radius: 0.05 * size, petals: 6, amp: 0.22 });
  }
  // ridged "open-star" cream rope: a tube with a fluted cross-section, tapered ends + peak
  _flutedTube(curve, mat, { radius = 0.075, petals = 7, amp = 0.34, radial = 28, taperFn = null } = {}) {
    const segs = Math.min(100, Math.max(20, Math.round(curve.getLength() / 0.018)));
    const frames = curve.computeFrenetFrames(segs, false);
    const pos = [], idx = [], P = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs; curve.getPointAt(t, P);
      const N = frames.normals[i], B = frames.binormals[i];
      let rs;
      if (taperFn) rs = taperFn(t);
      else if (t < 0.12) rs = 0.45 + (t / 0.12) * 0.55;  // rounded start, pointed tail (swirl peak)
      else if (t > 0.8) rs = Math.max(0.04, (1 - t) / 0.2);
      else rs = 1;
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const r = radius * rs * (1 + amp * Math.cos(petals * a));   // flutes = ridges
        const cx = Math.cos(a), cy = Math.sin(a);
        pos.push(
          P.x + r * (cx * N.x + cy * B.x),
          P.y + r * (cx * N.y + cy * B.y),
          P.z + r * (cx * N.z + cy * B.z));
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = (i + 1) * (radial + 1) + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m;
  }
  // soft matte buttercream — less plastic than the glossy decoration material
  _creamMat(color) {
    const c = new THREE.Color(color);
    return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.72, clearcoat: 0.12, clearcoatRoughness: 0.5,
      sheen: 0.45, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffffff),
      emissive: c, emissiveIntensity: 0.05, envMapIntensity: 0.5 });
  }

  /* ---------- interactive decoration placement (tap to place / tap to remove) ---------- */
  enablePlace(type) {
    this.placeType = type || null;
    if (this.paintMode) this.enablePaint(false);
    if (this.controls) this.controls.enabled = !this.placeType;
    this.renderer.domElement.style.cursor = this.placeType ? "copy" : "grab";
  }
  clearPlaced() { this.placed = []; if (this._lastState) this.update(this._lastState); }
  _placeAt(clientX, clientY) {
    if (!this.cakeGroup) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const hit = this.raycaster.intersectObject(this.cakeGroup, true).find((h) => h.face && !h.object.userData.noplace);
    if (!hit) return;
    const idx = hit.object.userData.placedIndex;
    if (idx != null) this.placed.splice(idx, 1);                       // tapped an existing piece -> remove it
    else {
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
      this.placed.push({ type: this.placeType, pos: hit.point.clone(), normal });
    }
    this.update(this._lastState);
  }
  // build a single decoration of a given type at the local origin (base on the surface)
  _decoMesh(type) {
    const up = (m) => { m.traverse?.((o) => (o.castShadow = true)); m.castShadow = true; return m; };
    if (type === "macarons") return this._macaron((this.placed.length) % 4);
    if (type === "flowers") return this._flower(find(CATALOG.decorations, "flowers").color);
    if (type === "chocolates") { const m = new THREE.Mesh(G.box, this._glossMat(0x4a2c17)); m.scale.set(0.12, 0.09, 0.12); m.position.y = 0.045; return up(m); }
    if (type === "fruit") { const c = [0xc8506a, 0x7b2d4a, 0xb0204a][this.placed.length % 3]; const m = new THREE.Mesh(G.ball, this._glossMat(c)); m.scale.setScalar(0.075); m.position.y = 0.06; return up(m); }
    if (type === "pearls") { const m = new THREE.Mesh(G.ball, this._pearlMat()); m.scale.setScalar(0.05); m.position.y = 0.04; return up(m); }
    if (type === "goldleaf") { const m = new THREE.Mesh(G.box, this._goldMat()); m.scale.set(0.06, 0.008, 0.05); m.position.y = 0.004; return up(m); }
    if (type === "sprinkles") { const cols = [0xe7a7b1, 0xcdd6c0, 0xcfdce4, 0xe3cd95, 0xd98ca0]; const m = new THREE.Mesh(G.disc, this._glossMat(cols[this.placed.length % 5])); m.scale.set(0.02, 0.07, 0.02); m.position.y = 0.035; return up(m); }
    if (type === "figurine") {
      const g = new THREE.Group(); const mat = this._goldMat();
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.07, 16, 1, true), mat); band.position.y = 0.06; g.add(band);
      for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.075, 8), mat); const a = (i / 6) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.085, 0.13, Math.sin(a) * 0.085); g.add(sp); }
      return up(g);
    }
    const m = new THREE.Mesh(G.ball, this._glossMat(0xc8506a)); m.scale.setScalar(0.06); m.position.y = 0.05; return up(m);
  }

  /* ---------- top-surface design API ---------- */
  enablePaint(on) {
    this.paintMode = on;
    if (this.controls) this.controls.enabled = !on;
    this.renderer.domElement.style.cursor = on ? "crosshair" : "grab";
  }
  setBrush(opts) { Object.assign(this.brush, opts); }
  clearDesign() {
    this.designCtx.clearRect(0, 0, this.designCanvas.width, this.designCanvas.height);
    this.designTexture.needsUpdate = true;
  }
  addImage(src) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const cw = this.designCanvas.width, ctx = this.designCtx;
      const s = Math.min((cw * 0.82) / img.width, (cw * 0.82) / img.height);
      const w = img.width * s, h = img.height * s;
      ctx.drawImage(img, (cw - w) / 2, (cw - h) / 2, w, h);
      this.designTexture.needsUpdate = true;
      if (this._imgUrl) { URL.revokeObjectURL(this._imgUrl); this._imgUrl = null; }
    };
    img.src = src;
  }
  addImageFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    this._imgUrl = URL.createObjectURL(file);
    this.addImage(this._imgUrl);
  }
  _paintAt(clientX, clientY) {
    if (!this.designDisc) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const hit = this.raycaster.intersectObject(this.designDisc, false)[0];
    if (!hit || !hit.uv) return;
    const cw = this.designCanvas.width, ctx = this.designCtx;
    const px = hit.uv.x * cw, py = (1 - hit.uv.y) * cw;
    ctx.globalCompositeOperation = this.brush.erase ? "destination-out" : "source-over";
    ctx.fillStyle = this.brush.color;
    ctx.beginPath(); ctx.arc(px, py, this.brush.size, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    this.designTexture.needsUpdate = true;
  }

  _resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /* ---------- materials ---------- */
  _frostingMat(color, finish = "smooth") {
    // soft, matte buttercream: high roughness, low clearcoat, gentle sheen
    const m = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.78, clearcoat: 0.06, clearcoatRoughness: 0.8,
      sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.35,
    });
    if (finish === "matte") { m.roughness = 1.0; m.clearcoat = 0; m.sheen = 0.1; m.envMapIntensity = 0.1; }
    else if (finish === "glossy") { m.roughness = 0.08; m.clearcoat = 1; m.clearcoatRoughness = 0.04; m.sheen = 0; m.envMapIntensity = 1.9; }
    else if (finish === "ombre") { m.map = this._ombreTex(color); m.roughness = 0.55; m.sheen = 0.7; }
    // buttercream micro-texture — strong for "spatula", subtle for smooth/matte, none for glossy/ombré
    if (finish !== "glossy" && finish !== "ombre") {
      m.normalMap = this._stuccoNormal();
      m.normalScale = new THREE.Vector2(finish === "textured" ? 2.4 : 0.18, finish === "textured" ? 2.4 : 0.18);
      if (finish === "textured") { m.roughness = 0.92; m.clearcoat = 0; }
    }
    return m;
  }
  // vertical gradient (deeper at the base -> lighter at the top) for an ombré finish
  _ombreTex(color) {
    const c = document.createElement("canvas"); c.width = 8; c.height = 256;
    const x = c.getContext("2d");
    const base = new THREE.Color(color);
    const top = base.clone().offsetHSL(0, -0.06, 0.3);
    const g = x.createLinearGradient(0, 256, 0, 0);            // canvas y=256 (bottom) -> 0 (top)
    g.addColorStop(0, "#" + base.getHexString());
    g.addColorStop(1, "#" + top.getHexString());
    x.fillStyle = g; x.fillRect(0, 0, 8, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  // cached procedural normal map — soft random buttercream bumps (not lines)
  _stuccoNormal() {
    if (this._stucco) return this._stucco;
    const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
    const x = c.getContext("2d");
    x.fillStyle = "#8080ff"; x.fillRect(0, 0, N, N);          // neutral normal (0,0,1)
    for (let i = 0; i < 900; i++) {
      const px = Math.random() * N, py = Math.random() * N, r = 4 + Math.random() * 12;
      const nx = Math.round(128 + (Math.random() - 0.5) * 110);
      const ny = Math.round(128 + (Math.random() - 0.5) * 110);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(${nx},${ny},255,0.5)`);
      g.addColorStop(1, "rgba(128,128,255,0)");
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4);
    this._stucco = t; return t;
  }
  // soft radial contact-shadow blob (fake AO) to ground the cake on the plate
  _contactBlob() {
    if (this._blob) return this._blob;
    const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(N / 2, N / 2, N * 0.12, N / 2, N / 2, N / 2);
    g.addColorStop(0, "rgba(45,33,22,0.45)");
    g.addColorStop(0.6, "rgba(45,33,22,0.22)");
    g.addColorStop(1, "rgba(45,33,22,0)");
    x.fillStyle = g; x.fillRect(0, 0, N, N);
    this._blob = new THREE.CanvasTexture(c); return this._blob;
  }
  _glossMat(color, { metal = 0 } = {}) {
    return new THREE.MeshPhysicalMaterial({
      color, metalness: metal, roughness: metal ? 0.22 : 0.3,
      clearcoat: metal ? 0 : 0.7, clearcoatRoughness: 0.2, envMapIntensity: metal ? 1.4 : 1.0,
    });
  }
  _goldMat() {
    return new THREE.MeshStandardMaterial({ color: 0xcaa24a, metalness: 1, roughness: 0.32, envMapIntensity: 1.5 });
  }
  _pearlMat() {
    return new THREE.MeshPhysicalMaterial({ color: 0xf3ead8, metalness: 0.2, roughness: 0.14, clearcoat: 1, iridescence: 0.5, envMapIntensity: 1.2 });
  }
  // material for cut-cake interior: porous sponge / softer filling / frosting
  _spongeMat(color, kind) {
    if (kind === "frost") { const m = this._frostingMat(color); m.side = THREE.DoubleSide; return m; }
    return new THREE.MeshStandardMaterial({
      color, metalness: 0, roughness: kind === "filling" ? 0.55 : 0.95,
      envMapIntensity: 0.3, side: THREE.DoubleSide,
    });
  }

  /* layer plan for a tier (bottom -> top): sponge / filling / sponge / filling / sponge / frosting */
  _layerBands(baseY, hgt, frostColor, spongeColor, fillingColor) {
    const topFrost = Math.min(0.06, hgt * 0.16);
    const interiorH = hgt - topFrost;
    const fillingH = Math.min(0.05, interiorH * 0.09);
    const spongeH = (interiorH - 2 * fillingH) / 3;
    const bands = [];
    let y = baseY;
    const push = (h, color, kind) => { bands.push({ y0: y, y1: y + h, color, kind }); y += h; };
    push(spongeH, spongeColor, "sponge");
    push(fillingH, fillingColor, "filling");
    push(spongeH, spongeColor, "sponge");
    push(fillingH, fillingColor, "filling");
    push(spongeH, spongeColor, "sponge");
    push(topFrost, frostColor, "frostTop");
    return bands;
  }

  /* Build one tier with a single wedge slice removed from the front (+Z),
     revealing the layered cross-section. The cake stays whole otherwise.
     Universal: clips the whole-tier geometry by the union of two half-spaces
     (= everything except the front wedge), then caps the two cut walls. */
  _cutTier(group, shape, r, hgt, baseY, frostColor, spongeColor, fillingColor, zStop, multiTier) {
    if (shape === "square") {
      this._cutRect(group, shape, r, hgt, baseY, frostColor, spongeColor, fillingColor, zStop);
      return;
    }
    // round / vintage / heart: a RADIAL pie wedge (follows the round shape).
    //  - multi-tier: truncated at the upper tier (curved inner wall) => trapezoid sector
    //  - single tier: a narrower wedge toward the centre (a normal slice)
    // A solid core keeps the cake's middle filled (no see-through).
    const g = multiTier ? 0.42 : 0.3;                // half-angle of the removed slice
    const rStop = zStop;                             // radius the slice stops at (= next tier edge)
    const planeA = new THREE.Plane(new THREE.Vector3(Math.cos(g), 0, -Math.sin(g)), 0);
    const planeB = new THREE.Plane(new THREE.Vector3(-Math.cos(g), 0, -Math.sin(g)), 0);
    const geo = this._tierMesh(shape, r, hgt, frostColor).geometry;
    const y = baseY + hgt / 2;
    [planeA, planeB].forEach((pl, i) => {            // remove the full angular wedge
      const m = this._frostingMat(frostColor);
      m.clippingPlanes = [pl]; m.clipShadows = true; m.side = THREE.DoubleSide;
      if (i) { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1; }
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.y = y; mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    });
    // solid core (radius < rStop) so the centre stays filled under the next tier
    const core = new THREE.Mesh(new THREE.CylinderGeometry(rStop, rStop, hgt, 48, 1, false, -g, 2 * g), this._frostingMat(frostColor));
    core.position.y = y; core.castShadow = core.receiveShadow = true;
    group.add(core);
    const bands = this._layerBands(baseY, hgt, frostColor, spongeColor, fillingColor);
    this._radialFace(group, this._boundaryR(shape, r, g), g, bands, frostColor, spongeColor, rStop);
    this._radialFace(group, this._boundaryR(shape, r, -g), -g, bands, frostColor, spongeColor, rStop);
    this._curvedBack(group, rStop, -g, 2 * g, bands, frostColor, spongeColor); // flush against next tier
  }

  /* curved layered inner wall of a wedge slice (a cylinder arc) */
  _curvedBack(group, rStop, thetaStart, thetaLen, bands, frostColor, spongeColor) {
    const R = rStop + 0.004;
    const arc = (rad, h, cy, color, kind) => {
      const m = this._spongeMat(color, kind); m.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 40, 1, true, thetaStart, thetaLen), m);
      mesh.position.y = cy; group.add(mesh);
    };
    for (const b of bands) arc(R, b.y1 - b.y0, (b.y0 + b.y1) / 2, b.color, b.kind === "frostTop" ? "frost" : b.kind);
    const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(spongeColor).offsetHSL(0, 0.05, -0.22).getHex(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < bands.length - 1; i++) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.012, 40, 1, true, thetaStart, thetaLen), lineMat);
      mesh.position.y = bands[i].y1; group.add(mesh);
    }
  }

  /* distance from the cake axis to the outline, in azimuth theta (x=sinθ, z=cosθ) */
  _boundaryR(shape, r, theta) {
    if (shape === "heart") {
      const dx = Math.sin(theta), dz = Math.cos(theta);
      let best = r, bestDot = -2;
      for (const [x, z] of heartOutline(r, 160)) {
        const len = Math.hypot(x, z); if (len < 1e-3) continue;
        const dot = (x * dx + z * dz) / len;
        if (dot > bestDot) { bestDot = dot; best = len; }
      }
      return best;
    }
    return r; // round / vintage
  }

  /* Rectangular slice removed from the front (natural for square cakes):
     cake minus the slab {|x|<w/2, z>zBack}; capped with 3 layered walls. */
  _cutRect(group, shape, r, hgt, baseY, frostColor, spongeColor, fillingColor, zStop) {
    const a = r * 0.86;                       // square half-side
    const w = Math.min(0.62, a * 0.6);        // slice width
    const zBack = zStop, zFront = a;          // slice stops at the next tier's edge
    const geo = this._tierMesh(shape, r, hgt, frostColor).geometry;
    const y = baseY + hgt / 2;
    const planes = [
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), -w / 2), // keep x <= -w/2
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -w / 2),  // keep x >=  w/2
      new THREE.Plane(new THREE.Vector3(0, 0, -1), zBack),  // keep z <= zBack
    ];
    planes.forEach((pl, i) => {
      const m = this._frostingMat(frostColor);
      m.clippingPlanes = [pl]; m.clipShadows = true; m.side = THREE.DoubleSide;
      m.polygonOffset = true; m.polygonOffsetFactor = i; m.polygonOffsetUnits = i;
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.y = y; mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    });
    const bands = this._layerBands(baseY, hgt, frostColor, spongeColor, fillingColor);
    this._wall(group, bands, w, 0, zBack, 0, frostColor, spongeColor);                     // back wall (faces viewer)
    this._wall(group, bands, zFront - zBack, -w / 2, (zBack + zFront) / 2, -Math.PI / 2, frostColor, spongeColor); // left
    this._wall(group, bands, zFront - zBack, w / 2, (zBack + zFront) / 2, Math.PI / 2, frostColor, spongeColor);   // right
  }

  /* generic vertical layered wall at (cx,*,cz), rotated rotY about Y */
  _wall(group, bands, width, cx, cz, rotY, frostColor, spongeColor) {
    const sideFrost = Math.min(0.03, width * 0.06);
    const mk = (wd, h, cy, color, kind) => {
      if (h <= 0 || wd <= 0) return;
      const q = new THREE.Mesh(new THREE.PlaneGeometry(wd, h), this._spongeMat(color, kind));
      q.position.set(cx, cy, cz); q.rotation.y = rotY; group.add(q);
    };
    for (const b of bands) {
      const h = b.y1 - b.y0, cy = (b.y0 + b.y1) / 2;
      mk(b.kind === "frostTop" ? width : width - 2 * sideFrost, h, cy, b.color, b.kind === "frostTop" ? "frost" : b.kind);
    }
    const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(spongeColor).offsetHSL(0, 0.05, -0.22).getHex(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < bands.length - 1; i++) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(width - 2 * sideFrost, 0.012), lineMat);
      q.position.set(cx, bands[i].y1, cz); q.rotation.y = rotY; group.add(q);
    }
  }

  /* a flat layered wall running radially from rInner out to faceR, at azimuth theta */
  _radialFace(group, faceR, theta, bands, frostColor, spongeColor, rInner = 0) {
    const sideFrost = Math.min(0.03, faceR * 0.06);
    const sinT = Math.sin(theta), cosT = Math.cos(theta), rotY = theta - Math.PI / 2;
    const mk = (a, b2, cy, color, kind) => {           // span radius a..b2
      const width = b2 - a; if (b2 <= a) return;
      const q = new THREE.Mesh(new THREE.PlaneGeometry(width, cy.h), this._spongeMat(color, kind));
      q.position.set(sinT * (a + b2) / 2, cy.y, cosT * (a + b2) / 2);
      q.rotation.y = rotY;
      group.add(q);
    };
    for (const b of bands) {
      const cy = { y: (b.y0 + b.y1) / 2, h: b.y1 - b.y0 };
      if (b.kind === "frostTop") mk(rInner, faceR, cy, b.color, "frost");
      else mk(rInner, faceR - sideFrost, cy, b.color, b.kind);
    }
    const y0 = bands[0].y0, y1 = bands[bands.length - 1].y1;
    mk(faceR - sideFrost, faceR, { y: (y0 + y1) / 2, h: y1 - y0 }, frostColor, "frost"); // outer frosting edge
    const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(spongeColor).offsetHSL(0, 0.05, -0.22).getHex(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < bands.length - 1; i++) {
      const rc = (rInner + faceR - sideFrost) / 2;
      const q = new THREE.Mesh(new THREE.PlaneGeometry(faceR - sideFrost - rInner, 0.012), lineMat);
      q.position.set(sinT * rc, bands[i].y1, cosT * rc);
      q.rotation.y = rotY;
      group.add(q);
    }
  }

  /* ---------- piping helpers ---------- */
  // points evenly around a tier's outline (circle, or rounded square)
  _perimeter(shape, r, n) {
    if (shape === "heart") return heartOutline(r, n);
    // NB: _extrudeTier's rotateX(-90°) flips the outline's 2nd coord to world -Z,
    // so the piping outline must negate it too or it ends up mirrored off the cake.
    if (shape === "custom" && this._customOutline) return shapeLoop(null, r, n, this._customOutline).map(([x, z]) => [x, -z]);
    if (isOutlineShape(shape)) return shapeLoop(shape, r, n).map(([x, z]) => [x, -z]);
    const pts = [];
    if (shape === "square") {
      const a = r * 0.87;
      for (let i = 0; i < n; i++) {
        const t = (i / n) * 4, side = Math.floor(t), f = t - side;
        let x, z;
        if (side === 0) { x = -a + 2 * a * f; z = -a; }
        else if (side === 1) { x = a; z = -a + 2 * a * f; }
        else if (side === 2) { x = a - 2 * a * f; z = a; }
        else { x = -a; z = a - 2 * a * f; }
        pts.push([x, z]);
      }
    } else {
      for (let i = 0; i < n; i++) { const ang = (i / n) * Math.PI * 2; pts.push([Math.cos(ang) * r, Math.sin(ang) * r]); }
    }
    return pts;
  }
  // piping must CONTRAST the cake or it disappears (cream-on-cream). Go a shade
  // deeper + warmer on light cakes, lighter on dark cakes, so the relief reads.
  _pipeMat(frostColor) {
    const fc = new THREE.Color(frostColor);
    const lum = 0.299 * fc.r + 0.587 * fc.g + 0.114 * fc.b;
    const pc = lum > 0.5 ? fc.clone().offsetHSL(0.02, 0.12, -0.16) : fc.clone().offsetHSL(0, 0.05, 0.22);
    return this._creamMat(pc.getHex());
  }
  /* one-tap cream piping: a professionally-piped border at the base of every
     tier — each tier uses its OWN shape + colour so mixed cakes still hug */
  _addPiping(group, tierGeo, style) {
    const up = new THREE.Vector3(0, 1, 0);
    if (style === "swag") {                          // draped garland at the base of every tier
      const base = tierGeo[0];
      tierGeo.forEach((tg) => {
        const sc = 0.62 + 0.5 * (tg.r / base.r);
        const baseY = tg.top - tg.h;
        this._swagBorder(group, tg.shape, tg.r, baseY + 0.19 * sc, this._pipeMat(tg.frostColor), sc);
      });
      // crowning rosette swirl on top of the top tier
      const tp = tierGeo[tierGeo.length - 1];
      group.add(this._rosetteSwirl(new THREE.Vector3(0, tp.top + 0.005, 0), up, this._pipeMat(tp.frostColor), 0.85));
      return;
    }
    // other styles: a single border at the base (beginning) of every tier (hugs the real edge)
    for (const tg of tierGeo) {
      const s = tg.shape === "heart" && style === "rope" ? "beads" : style;   // rope tube on heart is fiddly
      this._pipingRing(group, tg.shape, tg.r, tg.top - tg.h, s, this._pipeMat(tg.frostColor));
    }
  }
  // outward unit normals (perpendicular to the local edge) for any closed loop —
  // this is what makes piping hug a star/rectangle/custom edge, not just a circle
  _edgeNormals(pts) {
    const n = pts.length; let cx = 0, cz = 0;
    pts.forEach(([x, z]) => { cx += x; cz += z; }); cx /= n; cz /= n;
    return pts.map((p, i) => {
      const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      let nx = tz, nz = -tx;                                  // perpendicular to the tangent
      if (nx * (p[0] - cx) + nz * (p[1] - cz) < 0) { nx = -nx; nz = -nz; }   // orient outward
      return [nx, nz];
    });
  }
  _pipingRing(group, shape, r, y, style, mat) {
    const perim = shape === "square" ? 8 * r * 0.87 : 2 * Math.PI * r * (shape === "heart" ? 1.15 : 1);
    const up = new THREE.Vector3(0, 1, 0);

    if (style === "rope") { this._border(group, shape, r, y, 0.055, mat); return; }
    if (style === "ruffle") {                       // continuous frilled ribbon around the rim
      const n = Math.max(40, Math.round(perim / 0.05));
      const ring = this._perimeter(shape, r, n), nrm = this._edgeNormals(ring);
      const pts = ring.map(([x, z], i) => new THREE.Vector3(x + nrm[i][0] * 0.04, y + 0.005, z + nrm[i][1] * 0.04));
      pts.push(pts[0].clone());                     // close the loop
      group.add(this._ruffleRibbon(pts, pts.map(() => up), mat));
      return;
    }
    // shell / rosette / beads: drop a piped unit at each step around the rim
    const step = style === "rosette" ? 0.19 : style === "shell" ? 0.15 : 0.11;   // rosettes sit close, no gaps
    const pd = style === "rosette" ? 0.06 : style === "shell" ? 0.055 : 0.04;
    const n = Math.max(8, Math.round(perim / step));
    const ring = this._perimeter(shape, r, n), nrm = this._edgeNormals(ring);
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i], [nx, nz] = nrm[i];
      const c = new THREE.Vector3(x + nx * pd, y + 0.005, z + nz * pd);   // pushed along the edge normal
      if (style === "rosette") {
        group.add(this._rosetteSwirl(c, up, mat, 0.74));
      } else if (style === "shell") {
        const [bx, bz] = ring[(i + 1) % ring.length];
        const tan = new THREE.Vector3(bx - x, 0, bz - z);   // tangent = toward next point
        if (tan.lengthSq() < 1e-6) tan.set(1, 0, 0);
        group.add(this._shell(c, tan, up, mat, 0.82));
      } else {                                              // beads / pearls
        const b = new THREE.Mesh(G.ballLo, mat); b.scale.set(0.052, 0.045, 0.052);
        b.position.copy(c).addScaledVector(up, 0.03); b.castShadow = true; group.add(b);
      }
    }
  }

  // draped garland: scalloped swags hugging the wall, a teardrop drop at each
  // low point and a pearl where swags meet (classic wedding-cake string work)
  _swagBorder(group, shape, r, y, mat, sc = 1) {
    const perim = shape === "square" ? 8 * r * 0.87 : 2 * Math.PI * r * (shape === "heart" ? 1.15 : 1);
    const K = Math.max(5, Math.round(perim / (0.62 * sc)));   // number of swags
    const SUB = 10, N = K * SUB;
    const ring = this._perimeter(shape, r, N), nrm = this._edgeNormals(ring);
    const drop = 0.19 * sc, rope = 0.05 * sc, up = new THREE.Vector3(0, 1, 0);
    const out = rope * 1.4;                                   // push proud of the edge so it's visible
    const push = (i) => { const [x, z] = ring[i], [nx, nz] = nrm[i]; return [x + nx * out, z + nz * out]; };
    for (let k = 0; k < K; k++) {
      const pts = [];
      for (let s = 0; s <= SUB; s++) {
        const [x, z] = push((k * SUB + s) % N);
        const droop = Math.sin(Math.PI * (s / SUB));         // sag lowest in the middle
        pts.push(new THREE.Vector3(x, y - drop * droop, z));
      }
      group.add(this._flutedTube(new THREE.CatmullRomCurve3(pts), mat, { radius: rope, petals: 6, amp: 0.16, taperFn: () => 1 }));
      // teardrop drop hanging from the lowest point of the swag
      const mid = pts[Math.round(SUB / 2)];
      group.add(this._flutedTube(
        new THREE.CatmullRomCurve3([mid.clone().addScaledVector(up, 0.012), mid.clone().addScaledVector(up, -0.17 * sc)]),
        mat, { radius: 0.065 * sc, petals: 6, amp: 0.2, taperFn: (t) => Math.max(0.05, Math.cos(t * Math.PI * 0.5)) }));
      // pearl where this swag meets the next
      const [ax, az] = push((k * SUB) % N);
      const b = new THREE.Mesh(G.ballLo, mat); b.scale.setScalar(0.055 * sc); b.position.set(ax, y, az); b.castShadow = true; group.add(b);
    }
  }

  // smooth continuous piped border (a rope of frosting) following the outline
  _border(group, shape, r, y, beadR, mat) {
    const perim = shape === "square" ? 8 * r * 0.87 : 2 * Math.PI * r * (shape === "heart" ? 1.15 : 1);
    const n = Math.max(40, Math.round(perim / (beadR * 1.2)));
    const cy = y + beadR * 0.85;
    const ring = this._perimeter(shape, r, n), nrm = this._edgeNormals(ring);
    const v = ring.map(([x, z], i) => new THREE.Vector3(x + nrm[i][0] * beadR, cy, z + nrm[i][1] * beadR));  // proud of the edge
    if (v.length > 1 && v[0].distanceTo(v[v.length - 1]) < 1e-3) v.pop(); // drop duplicate closing point
    const curve = new THREE.CatmullRomCurve3(v, true, "catmullrom", 0.5);
    const geo = new THREE.TubeGeometry(curve, Math.max(64, n), beadR, 12, true);
    const tube = new THREE.Mesh(geo, mat);
    tube.castShadow = true;
    group.add(tube);
  }
  // faint recessed horizontal lines suggesting stacked sponge layers (not a piped border)
  _layerSeams(group, shape, r, baseY, hgt, frostColor) {
    const mat = this._frostingMat(new THREE.Color(frostColor).offsetHSL(0, 0, -0.05).getHex());
    const seamR = r * (shape === "square" ? 0.995 : 0.99);
    const perim = shape === "square" ? 8 * seamR * 0.87 : 2 * Math.PI * seamR;
    for (const fr of [0.36, 0.64]) {
      const y = baseY + hgt * fr;
      const n = Math.max(48, Math.round(perim / 0.05));
      const v = this._perimeter(shape, seamR, n).map(([x, z]) => new THREE.Vector3(x, y, z));
      if (v.length > 1 && v[0].distanceTo(v[v.length - 1]) < 1e-3) v.pop();
      const curve = new THREE.CatmullRomCurve3(v, true, "catmullrom", 0.5);
      const geo = new THREE.TubeGeometry(curve, Math.max(80, n), 0.013, 6, true);
      group.add(new THREE.Mesh(geo, mat));
    }
  }

  // vintage rosettes (squashed swirl cones) ringing the top edge
  _rosettes(group, top, frostColor) {
    const mat = this._frostingMat(new THREE.Color(frostColor).offsetHSL(0, 0, 0.09).getHex());
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const ros = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.075, 12), mat);
      ros.scale.set(1, 0.75, 1);
      ros.position.set(Math.cos(a) * top.r * 0.84, top.top + 0.03, Math.sin(a) * top.r * 0.84);
      ros.castShadow = true;
      group.add(ros);
    }
  }

  /* ---------- one tier ---------- */
  _tierMesh(shape, r, hgt, mat) {
    let geo;
    if (isOutlineShape(shape) || (shape === "custom" && this._customOutline)) {
      geo = this._extrudeTier(shape, r, hgt);
    } else if (shape === "square") geo = new RoundedBoxGeometry(r * 1.72, hgt, r * 1.72, 2, 0.022);
    else if (shape === "heart") {
      geo = new THREE.ExtrudeGeometry(heartShape(), { depth: hgt, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 28 });
      geo.rotateX(-Math.PI / 2);
      geo.computeBoundingBox();
      const bb = geo.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      // center vertically (like the cylinder/box) so position.y = baseY+hgt/2 seats it on the plate
      geo.translate(-cx, -(bb.min.y + bb.max.y) / 2, -cz);
      const span = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
      const k = (r * 2.05) / span;
      geo.scale(k, 1, k);
      geo.rotateY(Math.PI); // turn the lobes toward the viewer
    } else if (shape === "vintage") {
      // fluted / scalloped column — the classic vintage jelly-mould look
      const flutes = Math.max(14, Math.round(r * 18)), amp = 0.045;
      geo = new THREE.CylinderGeometry(r * 0.97, r, hgt, 200, 1);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const f = 1 + amp * Math.cos(Math.atan2(z, x) * flutes);
        pos.setX(i, x * f); pos.setZ(i, z * f);
      }
      geo.computeVertexNormals();
    } else {
      // gentle buttercream taper, rounded top edge
      geo = new THREE.CylinderGeometry(r * 0.97, r, hgt, 72);
    }
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // extrude any parametric / custom 2D outline into a cake tier (flat top, soft edge)
  _extrudeTier(shape, r, hgt) {
    const loop = shape === "custom" ? shapeLoop(null, r, 160, this._customOutline) : shapeLoop(shape, r, 140);
    const s = new THREE.Shape();
    s.moveTo(loop[0][0], loop[0][1]);
    for (let i = 1; i < loop.length; i++) s.lineTo(loop[i][0], loop[i][1]);
    s.closePath();
    // tiny top/bottom bevel only (keeps the side wall at full radius so piping hugs it)
    const bev = Math.min(0.018, hgt * 0.04);
    const geo = new THREE.ExtrudeGeometry(s, { depth: hgt - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, steps: 1 });
    geo.rotateX(-Math.PI / 2);
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    geo.translate(0, -(bb.min.y + bb.max.y) / 2, 0);   // centre vertically like the other tiers
    geo.computeVertexNormals();
    return geo;
  }

  /* ---------- build from state ---------- */
  update(state) {
    this._lastState = state;
    const C = CATALOG;
    this._customOutline = Array.isArray(state.customOutline) && state.customOutline.length > 4 ? state.customOutline : null;
    const shape = find(C.shapes, state.shape).id;
    const tiers = Math.max(1, Math.min(8, Math.round(state.tiers ?? 2)));      // free level count
    const sizeF = (typeof state.width === "number" ? state.width : SIZE_F[find(C.sizes, state.size).id]) || 1;
    const heightF = (typeof state.height === "number" ? state.height : 1);
    const lengthF = (typeof state.length === "number" ? state.length : 1);   // extra stretch along Z = "length"
    // colours may be a free hex ("#..") or a catalog id — resolve either
    const col = (v, arr, fb) => (typeof v === "string" && v[0] === "#") ? v : ((find(arr, v) || {}).color || fb);
    const frostColor = col(state.frostingColor, C.frostingColors, "#f1d3d4");
    const drip = find(C.drips, state.drip);
    const decoIds = state.decorations || [];
    const open = state.view === "cut";
    const spongeColor = col(state.spongeColor ?? state.sponge, C.sponges, "#f3e6c8");
    const fillingColor = col(state.fillingColor ?? state.filling, C.fillings, "#f3ead2");

    const old = this.cakeGroup;
    const group = new THREE.Group();
    this.flames = [];
    const layers = Array.isArray(state.layers) ? state.layers : [];   // per-tier overrides

    let baseY = 0.08;
    const tierGeo = [];
    // cakes are wider than tall (a block of butter is not) — keep tiers fairly low
    const baseR = (tiers === 1 ? 1.1 : 1.14) * sizeF;
    for (let t = 0; t < tiers; t++) {
      const L = layers[t] || {};                          // this tier's own shape/colour/finish
      const shp = L.shape || shape;
      const fcol = col(L.frostingColor ?? state.frostingColor, C.frostingColors, "#f1d3d4");
      const fmat = this._frostingMat(fcol, L.finish || state.finish || "smooth");
      const r = baseR * Math.pow(0.72, t) * (shp === "heart" ? 1.12 : 1);
      let hgt = (tiers === 1 ? 0.78 : 0.72) * Math.pow(0.94, t) * heightF;
      if (shp === "heart") hgt *= 0.62;   // flatter so the heart silhouette reads
      if (open && t === 0 && !isOutlineShape(shp) && shp !== "custom") {
        // only the bottom tier is cut open. The slice stops where the next
        // tier sits on it (or, for a single tier, partway toward the centre).
        const rNext = baseR * 0.72 * (shp === "heart" ? 1.12 : 1);
        const fr0 = shp === "square" ? r * 0.86 : this._boundaryR(shp, r, 0);
        const zStop = tiers > 1
          ? (shp === "square" ? rNext * 0.86 : this._boundaryR(shp, rNext, 0))
          : fr0 * 0.34;
        this._cutTier(group, shp, r, hgt, baseY, fcol, spongeColor, fillingColor, zStop, tiers > 1);
      } else {
        const tier = this._tierMesh(shp, r, hgt, fmat);
        tier.position.y = baseY + hgt / 2;
        group.add(tier);
      }
      tierGeo.push({ r, top: baseY + hgt, h: hgt, shape: shp, frostColor: fcol });
      baseY += hgt;
    }
    const top = tierGeo[tierGeo.length - 1];

    const piping = find(C.pipings, state.piping);
    if (piping && piping.id !== "none") this._addPiping(group, tierGeo, piping.id);
    if (drip.color) this._addDrip(group, drip, top, top.shape);
    if (state.candles) this._addCandles(group, state.candles, top);
    if (state.topper && state.topper !== "none") this._addTopper(group, state.topper, top, state);

    // hand-piped cream strokes
    this.piping.forEach((st) => { const m = this._buildStroke(st); m.traverse((o) => (o.userData.noplace = true)); group.add(m); });

    // manually-placed decorations (tap-to-place), oriented to the surface
    const upV = new THREE.Vector3(0, 1, 0);
    this.placed.forEach((pd, i) => {
      const m = this._decoMesh(pd.type);
      m.quaternion.setFromUnitVectors(upV, pd.normal);
      m.position.copy(pd.pos).addScaledVector(pd.normal, 0.005);
      m.traverse((o) => (o.userData.placedIndex = i));
      m.userData.placedIndex = i;
      group.add(m);
    });

    // design surface on the top tier (photos + brush painting), using the
    // persistent design texture so artwork survives option changes
    let discGeo;
    if (top.shape === "square") { discGeo = new THREE.PlaneGeometry(top.r * 1.66, top.r * 1.66); discGeo.rotateX(-Math.PI / 2); }
    else { discGeo = new THREE.CircleGeometry(top.r * 0.95, 72); discGeo.rotateX(-Math.PI / 2); }
    const disc = new THREE.Mesh(discGeo, new THREE.MeshStandardMaterial({ map: this.designTexture, transparent: true, roughness: 0.55, depthWrite: false }));
    disc.position.y = top.top + 0.012;
    disc.renderOrder = 3;
    disc.userData.noplace = true;
    this.designDisc = disc;
    group.add(disc);

    // soft contact shadow grounding the cake on the plate
    const blob = new THREE.Mesh(new THREE.CircleGeometry(baseR * 1.18, 48),
      new THREE.MeshBasicMaterial({ map: this._contactBlob(), transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.086;
    blob.userData.noplace = true;
    group.add(blob);

    this.scene.add(group);
    this.cakeGroup = group;
    this._baseScale = new THREE.Vector3(1, 1, lengthF);   // stretch the whole cake (incl. piping) along Z
    group.scale.copy(this._baseScale);
    this._frame(tiers);

    // gentle settle-in on every change (eased, premium feel — not a hard pop)
    group.scale.copy(this._baseScale).multiplyScalar(0.975);
    group.position.y = 0.045;
    this._animIn = { t: 0 };

    if (old) { this.scene.remove(old); this._dispose(old); }
  }

  /* Fit the camera to the cake's bounding sphere (the approach proven in the
     studio harness). Only re-distances when the tier count changes, so it
     never fights the user's current rotation/zoom. */
  _frame(tiers) {
    const box = new THREE.Box3().setFromObject(this.cakeGroup);
    const cy = (box.min.y + box.max.y) / 2;            // target the cake's true centre
    box.expandByPoint(new THREE.Vector3(0, -0.18, 0)); // include the stand in the framing size
    const size = box.getSize(new THREE.Vector3());
    // fit the bounding BOX (not a sphere) so a short, wide cake still fills the
    // frame in a wide stage instead of floating small in empty space
    const fovV = (this.camera.fov * Math.PI) / 180;
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * this.camera.aspect);
    const halfH = size.y / 2, halfW = Math.max(size.x, size.z) / 2;
    const dist = Math.max(halfH / Math.tan(fovV / 2), halfW / Math.tan(fovH / 2)) * 1.5;
    if (this.controls) {
      this.controls.target.x = 0; this.controls.target.z = 0;
      this.controls.minDistance = dist * 0.5;
      this.controls.maxDistance = dist * 2;
      if (this._lastTiers === undefined) {              // first build: snap into place
        this.controls.target.y = cy;
        let dir = this.camera.position.clone().sub(this.controls.target);
        if (dir.lengthSq() < 0.01) dir.set(0.32, 0.2, 1);
        this.camera.position.copy(this.controls.target).addScaledVector(dir.normalize(), dist);
        this._goalDist = null;
      } else {                                           // later changes: glide (see _loop)
        this._goalTargetY = cy;
        if (this._lastTiers !== tiers) this._goalDist = dist;
      }
    } else {
      this.camera.position.set(0, cy + size.y * 0.18, dist);
      this.camera.lookAt(0, cy, 0);
    }
    this._lastTiers = tiers;
  }

  _addDrip(group, drip, top, shape) {
    const metal = drip.id === "gold";
    const mat = metal ? this._goldMat() : this._glossMat(drip.color);
    mat.side = THREE.DoubleSide;

    // non-circular shapes: drip follows the outline as a piped collar + teardrops
    if (shape !== "round" && shape !== "vintage") {
      const pts = this._perimeter(shape, top.r * 1.0, Math.round((shape === "square" ? 8 * top.r * 0.87 : 2 * Math.PI * top.r) / 0.1));
      pts.forEach(([x, z], i) => {
        const collar = new THREE.Mesh(G.ballLo, mat);
        collar.scale.set(0.05, 0.045, 0.05);
        collar.position.set(x, top.top, z);
        collar.castShadow = true; group.add(collar);
        if (i % 3 === 0) {
          const len = 0.12 + (i % 4) * 0.05;
          const d = new THREE.Mesh(G.disc, mat); d.scale.set(0.045, len, 0.045); d.position.set(x, top.top - len / 2, z);
          const blob = new THREE.Mesh(G.ball, mat); blob.scale.set(0.05, 0.066, 0.05); blob.position.set(x, top.top - len, z);
          d.castShadow = blob.castShadow = true; group.add(d, blob);
        }
      });
      return;
    }

    const R = top.r * 1.015;
    const topY = top.top + 0.02;
    const F = 6;                                  // 12 flowing tongues
    const maxLen = Math.min(0.62, top.h * 0.62);  // drips ~60% down the side
    // rounded tongues, each tongue a different length for an organic pour
    const dripLen = (a) => 0.07 + Math.pow(Math.abs(Math.sin(a * F)), 2.2)
      * maxLen * (0.62 + 0.38 * Math.sin(a * F * 0.5 + 1.3));

    // continuous ribbon: top edge straight, bottom edge wavy, tips bulge outward
    const N = 240, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const len = dripLen(a);
      const bulge = 1 + 0.04 * (len / maxLen);    // tongue tips swell out a touch
      pos.push(Math.cos(a) * R, topY, Math.sin(a) * R,
               Math.cos(a) * R * bulge, topY - len, Math.sin(a) * R * bulge);
    }
    for (let i = 0; i < N; i++) { const a0 = i * 2, b0 = a0 + 1, a1 = a0 + 2, b1 = a0 + 3; idx.push(a0, b0, a1, b0, b1, a1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const band = new THREE.Mesh(geo, mat); band.castShadow = true; group.add(band);

    // glossy glaze rim pooled on the top edge
    const collar = new THREE.Mesh(new THREE.TorusGeometry(R, 0.06, 16, 160), mat);
    collar.rotation.x = Math.PI / 2; collar.position.y = topY; collar.castShadow = true;
    group.add(collar);

    // teardrop bead at the tip of each tongue
    for (let n = 0; n < 2 * F; n++) {
      const a = (Math.PI / 2 + n * Math.PI) / F;
      const len = dripLen(a);
      const blob = new THREE.Mesh(G.ball, mat);
      blob.scale.set(0.055, 0.075, 0.055);
      blob.position.set(Math.cos(a) * R * 1.04, topY - len, Math.sin(a) * R * 1.04);
      blob.castShadow = true; group.add(blob);
    }
  }

  _addDecorations(group, ids, top, tierGeo, shape) {
    // keep top decorations inside the actual top surface (circle / inscribed area)
    const safeR = top.r * (shape === "square" ? 0.6 : shape === "heart" ? 0.5 : 0.82);
    const place = (mesh, _ring, yOff, idx, count) => {
      const a = (idx / count) * Math.PI * 2 + idx * 0.7;
      const rr = safeR * (0.36 + 0.52 * ((idx % 3) / 2));
      mesh.position.set(Math.cos(a) * rr, top.top + yOff, Math.sin(a) * rr);
      group.add(mesh);
    };
    ids.forEach((id) => {
      const d = find(CATALOG.decorations, id);
      if (id === "flowers") for (let i = 0; i < 5; i++) place(this._flower(d.color), top.r, 0.03, i + 1, 6);
      else if (id === "macarons") for (let i = 0; i < 6; i++) place(this._macaron(i), top.r, 0.06, i, 6);
      else if (id === "chocolates") { const m0 = this._glossMat(0x4a2c17); for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(G.box, m0); m.scale.set(0.13, 0.1, 0.13); m.rotation.y = i; m.castShadow = true; place(m, top.r, 0.05, i, 6); } }
      else if (id === "fruit") { const cols = [0xc8506a, 0x7b2d4a, 0xb0204a]; for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(G.ball, this._glossMat(cols[i % 3])); m.scale.setScalar(0.075 + (i % 2) * 0.02); m.castShadow = true; place(m, top.r, 0.07, i, 7); } }
      else if (id === "goldleaf") {
        // thin, bright, irregular foil flecks in patches, hugging each tier's
        // actual outline (works for round, square, heart and vintage)
        const mat = new THREE.MeshStandardMaterial({ color: 0xd9b65c, metalness: 1, roughness: 0.24, envMapIntensity: 1.9, side: THREE.DoubleSide });
        tierGeo.forEach((tg, ti) => {
          const yb = ti === 0 ? 0.14 : tierGeo[ti - 1].top;
          const pts = this._perimeter(shape, tg.r, 40);
          for (let pch = 0; pch < 2; pch++) {
            const start = Math.floor((ti * 7 + pch * 19) % pts.length);
            const baseYY = yb + (0.34 + 0.4 * pch) * (tg.top - yb);
            for (let i = 0; i < 6; i++) {
              const [x, z] = pts[(start + i) % pts.length];
              const yy = baseYY + (((i * 0.37) % 1) - 0.5) * 0.12;
              const f = new THREE.Mesh(G.plane, mat);
              f.scale.set(0.03 + (i % 3) * 0.018, 0.035 + (i % 2) * 0.022, 1);
              f.position.set(x, yy, z);
              f.lookAt(0, yy, 0);
              f.rotateZ(i * 1.2);
              group.add(f);
            }
          }
        });
      }
      else if (id === "sprinkles") { const cols = [0xe7a7b1, 0xcdd6c0, 0xcfdce4, 0xe3cd95, 0xd98ca0]; for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(G.disc, this._glossMat(cols[i % 5])); m.scale.set(0.02, 0.07, 0.02); const a = (i * 137.5) * Math.PI / 180, rr = safeR * Math.sqrt((i % 10) / 10); m.position.set(Math.cos(a) * rr, top.top + 0.035, Math.sin(a) * rr); m.rotation.set(i, i * 2, i); group.add(m); } }
      else if (id === "pearls") { const mat = this._pearlMat(); for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(G.ball, mat); m.scale.setScalar(0.052); m.castShadow = true; place(m, top.r, 0.05, i, 12); } }
      else if (id === "figurine") group.add(this._crown(top));
    });
  }

  _flower(color) {
    const g = new THREE.Group();
    const petal = this._glossMat(color);
    for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(G.ball, petal); p.scale.set(0.055, 0.028, 0.078); const a = (i / 6) * Math.PI * 2; p.position.set(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06); p.rotation.y = a; p.castShadow = true; g.add(p); }
    const c = new THREE.Mesh(G.ball, this._goldMat()); c.scale.setScalar(0.038); c.position.y = 0.01; g.add(c);
    return g;
  }
  _macaron(i) {
    const g = new THREE.Group();
    const cols = [0xf0c9a8, 0xe7a7b1, 0xcdd6c0, 0xe3cd95];
    const shell = this._frostingMat(cols[i % cols.length]);
    const a = new THREE.Mesh(G.disc, shell); a.scale.set(0.11, 0.05, 0.11); a.position.y = 0.065;
    const b = new THREE.Mesh(G.disc, shell); b.scale.set(0.11, 0.05, 0.11);
    const fill = new THREE.Mesh(G.disc, this._glossMat(0xfff3e0)); fill.scale.set(0.1, 0.035, 0.1); fill.position.y = 0.033;
    a.castShadow = b.castShadow = true;
    g.add(a, b, fill);
    return g;
  }
  _crown(top) {
    const g = new THREE.Group(); const mat = this._goldMat();
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 20, 1, true), mat); band.position.y = top.top + 0.13; g.add(band);
    for (let i = 0; i < 7; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.11, 8), mat); const a = (i / 7) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.13, top.top + 0.22, Math.sin(a) * 0.13); g.add(sp); }
    g.traverse((m) => (m.castShadow = true));
    return g;
  }
  _addCandles(group, count, top) {
    const n = Math.min(count, 12), cols = [0xe7a7b1, 0xcdd6c0, 0xcfdce4, 0xe3cd95];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, rr = top.r * 0.42, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.36, 12), this._glossMat(cols[i % 4]));
      stick.position.set(x, top.top + 0.18, z); stick.castShadow = true;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.11, 10),
        new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xff8a1e, emissiveIntensity: 2.6, toneMapped: false }));
      flame.position.set(x, top.top + 0.42, z);
      this.flames.push(flame);
      group.add(stick, flame);
    }
  }
  // a personalised message on a sign standing on the top tier (any font + colour)
  _textTopper(group, message, top, opts = {}) {
    const text = (message && message.trim() ? message.trim() : "Your text").slice(0, 24);
    const family = opts.font || "'Fredoka'";
    const color = opts.color || "#ff3f93";
    const fontPx = 130, pad = 44;
    const cv = document.createElement("canvas");
    let ctx = cv.getContext("2d");
    ctx.font = `600 ${fontPx}px ${family}, sans-serif`;
    const w = Math.ceil(ctx.measureText(text).width) + pad * 2, h = fontPx + pad * 2;
    cv.width = w; cv.height = h; ctx = cv.getContext("2d");
    ctx.font = `600 ${fontPx}px ${family}, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineJoin = "round"; ctx.lineWidth = 14; ctx.strokeStyle = "rgba(255,255,255,.92)";
    ctx.strokeText(text, w / 2, h / 2 + 6);                // soft white outline for legibility
    ctx.fillStyle = color; ctx.fillText(text, w / 2, h / 2 + 6);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const aspect = w / h;
    // EVERYTHING scales with the tier the sign sits on — so on a small cake it
    // shrinks and stays low instead of floating (no absolute sizes).
    const S = Math.max(0.18, top.r);
    let signH = S * 0.46, signW = signH * aspect; const maxW = S * 2.1;   // ≈ the cake's own width
    if (signW > maxW) { signW = maxW; signH = signW / aspect; }            // long message → text scales down to fit
    const signBottom = top.top + S * 0.42, signCY = signBottom + signH / 2;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    plane.position.set(0, signCY, 0); plane.castShadow = true; plane.userData.noplace = true;
    const pickMat = this._glossMat(0xcaa765, { metal: 1 }), pickH = signBottom - top.top;
    const pickX = Math.min(signW * 0.4, S * 0.82), pr = Math.max(0.006, S * 0.02);
    [-pickX, pickX].forEach((x) => {
      const pick = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, pickH, 8), pickMat);
      pick.position.set(x, top.top + pickH / 2, 0); pick.castShadow = true; pick.userData.noplace = true; group.add(pick);
    });
    group.add(plane);
  }
  // an edible chocolate / sugar plaque lying on the cake, with the message iced on it
  _plaque(group, message, top, kind, font, color) {
    const text = (message && message.trim() ? message.trim() : "Happy Birthday").slice(0, 24);
    const family = font || "'Fredoka'";
    const writeCol = color || (kind === "choc" ? "#fff4ea" : "#c0508a");
    const fontPx = 120, pad = 46;
    const cv = document.createElement("canvas"); let ctx = cv.getContext("2d");
    ctx.font = `600 ${fontPx}px ${family}, sans-serif`;
    const tw = Math.ceil(ctx.measureText(text).width), W = tw + pad * 2, H = fontPx + pad * 2;
    cv.width = W; cv.height = H; ctx = cv.getContext("2d");
    ctx.font = `600 ${fontPx}px ${family}, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineJoin = "round"; ctx.lineWidth = 10; ctx.strokeStyle = "rgba(0,0,0,.18)"; ctx.strokeText(text, W / 2, H / 2);
    ctx.fillStyle = writeCol; ctx.fillText(text, W / 2, H / 2);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const aspect = W / H;
    // a solid plaque standing on the cake — sized to the tier so it never floats/oversizes
    const S = Math.max(0.18, top.r);
    let plH = S * 0.5, plW = plH * aspect; const maxW = S * 2.0;   // never wider than the cake
    if (plW > maxW) { plW = maxW; plH = plW / aspect; }
    const th = Math.max(0.03, S * 0.05);
    const baseMat = kind === "choc" ? this._glossMat(0x33200d) : this._glossMat(0xfff2ea);
    const g2 = new THREE.Group();
    const slab = new THREE.Mesh(new RoundedBoxGeometry(plW, plH, th, 3, Math.min(0.03, plH * 0.22)), baseMat);
    slab.castShadow = true; slab.userData.noplace = true;
    const txt = new THREE.Mesh(new THREE.PlaneGeometry(plW * 0.9, plH * 0.82),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    txt.position.z = th / 2 + 0.002; txt.renderOrder = 2; txt.userData.noplace = true;
    g2.add(slab, txt);
    const lean = 0.28;                                   // gentle backward tilt
    g2.rotation.x = -lean;
    g2.position.set(0, top.top + 0.01 + (plH / 2) * Math.cos(lean), -(plH / 2) * Math.sin(lean) + 0.02);
    group.add(g2);
  }
  _addTopper(group, id, top, state = {}) {
    // toppers sit in a holder that undoes the cake's length-stretch so they stay proportional
    const holder = new THREE.Group();
    const lz = (typeof state.length === "number" ? state.length : 1) || 1;
    holder.scale.z = 1 / lz;
    group.add(holder);
    if (id === "text") return this._textTopper(holder, state.message, top, { font: state.messageFont, color: state.messageColor });
    if (id === "choc" || id === "sugar") return this._plaque(holder, state.message, top, id === "choc" ? "choc" : "sugar", state.messageFont, state.messageColor);
    // decorative star topper — scaled to the tier it stands on
    const S = Math.max(0.22, top.r);
    const mat = id === "gold" ? this._goldMat() : this._glossMat(id === "wood" ? 0x8a5a30 : 0xb98ce0);
    const stickH = S * 0.9, pr = S * 0.026;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, stickH, 8), this._glossMat(0xcaa765, { metal: 1 }));
    stick.position.y = top.top + stickH / 2;
    const star = new THREE.Shape(), ro = S * 0.3, ri = S * 0.12;
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const rad = i % 2 ? ri : ro; const x = Math.cos(a) * rad, y = Math.sin(a) * rad; i ? star.lineTo(x, y) : star.moveTo(x, y); }
    star.closePath();
    const plaque = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: S * 0.045, bevelEnabled: true, bevelThickness: S * 0.02, bevelSize: S * 0.02, bevelSegments: 1 }), mat);
    plaque.position.set(0, top.top + stickH + ro * 0.5, 0);
    plaque.castShadow = stick.castShadow = true;
    holder.add(stick, plaque);
  }

  _dispose(obj) {
    obj.traverse((o) => {
      if (o.geometry && !Object.values(G).includes(o.geometry)) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
  }

  _loop() {
    this._raf = requestAnimationFrame(this._loop);
    this._t += 0.016;
    if (this._animIn && this.cakeGroup) {
      this._animIn.t = Math.min(1, this._animIn.t + 0.055);
      const k = 1 - Math.pow(1 - this._animIn.t, 3);
      const bs = this._baseScale || new THREE.Vector3(1, 1, 1), s = 0.975 + 0.025 * k;
      this.cakeGroup.scale.set(bs.x * s, bs.y * s, bs.z * s);   // gentle settle, keeps the length stretch
      this.cakeGroup.position.y = 0.045 * (1 - k);
      if (this._animIn.t >= 1) { this._animIn = null; this.cakeGroup.position.y = 0; }
    }
    // glide the camera target / distance instead of snapping
    if (this.controls) {
      if (this._goalTargetY != null) {
        this.controls.target.y += (this._goalTargetY - this.controls.target.y) * 0.1;
        if (Math.abs(this._goalTargetY - this.controls.target.y) < 0.002) this._goalTargetY = null;
      }
      if (this._goalDist != null) {
        const off = this.camera.position.clone().sub(this.controls.target);
        const nr = off.length() + (this._goalDist - off.length()) * 0.1;
        this.camera.position.copy(this.controls.target).add(off.setLength(nr));
        if (Math.abs(nr - this._goalDist) < 0.004) this._goalDist = null;
      }
    }
    if (!this.controls && this.cakeGroup) this.cakeGroup.rotation.y += 0.0045 * this.autoRotateSpeed;
    for (const f of this.flames) {
      const s = 0.85 + Math.sin(this._t * 18 + f.position.x * 9) * 0.18;
      f.scale.set(s, 1 + (1 - s) * 0.6, s);
      f.material.emissiveIntensity = 2.2 + Math.sin(this._t * 22 + f.position.z) * 0.7;
    }
    this.controls?.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    this._ro?.disconnect();
    if (this.cakeGroup) this._dispose(this.cakeGroup);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
