/*
 * graph3d.js — Interactive 3D visualization of a relation's functional-dependency
 * structure for the NORMA app.
 *
 * Exposes a single factory `createGraph3D(container)`. The renderer fully owns the
 * given container element. Three.js is loaded lazily from an ESM CDN on the first
 * render(); if that import (or WebGL) is unavailable, we transparently fall back to a
 * pure 2D <canvas> renderer drawing the very same force-directed graph. Nothing in the
 * public API ever throws to the caller — all async work is wrapped in try/catch and
 * degrades gracefully.
 *
 * NOTE: We deliberately do NOT import three's OrbitControls. The stock controls module
 * uses a bare `import 'three'` specifier which fails in the browser without an import
 * map, and this app intentionally has no build step / no import map. Orbiting and
 * zooming are therefore implemented by hand with pointer + wheel events and spherical
 * camera coordinates (works for mouse and touch via Pointer Events).
 */

const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

/* Module-level cache: import the heavy Three.js bundle at most once per page. */
let threeModulePromise = null;
function loadThree() {
  if (!threeModulePromise) {
    threeModulePromise = import(/* @vite-ignore */ THREE_CDN);
  }
  return threeModulePromise;
}

/* Auto-rotation should default OFF when the user prefers reduced motion, else ON. */
function prefersReducedMotion() {
  try {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

/* ---------------------------------------------------------------------------
 * Shared helpers
 * ------------------------------------------------------------------------- */

const DEFAULT_COLORS = {
  key: "#d9b25a",
  prime: "#36d6c3",
  nonprime: "#8aa0c8",
  edge: "#6f7fae",
  mvd: "#c77dff",
  bg: "#0a0e1a",
  label: "#eef2ff",
};

function safeColors(opts) {
  return Object.assign({}, DEFAULT_COLORS, (opts && opts.colors) || {});
}

/** A tiny, dependency-free translator wrapper that never throws. */
function makeTranslator(opts) {
  const t = opts && typeof opts.t === "function" ? opts.t : null;
  return (key, fallback) => {
    try {
      if (t) {
        const v = t(key, fallback);
        if (v != null && v !== "") return v;
      }
    } catch {
      /* ignore translator failures */
    }
    return fallback != null ? fallback : key;
  };
}

/** Parse "#rrggbb" (or "#rgb") into {r,g,b} in 0..255. */
function hexToRgb(hex) {
  let h = String(hex || "").trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  if (!Number.isFinite(n) || h.length !== 6) return { r: 136, g: 160, b: 200 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Decide the visual role color of an attribute (key wins over prime). */
function roleColor(attr, keySet, primeSet, colors) {
  if (keySet.has(attr)) return colors.key;
  if (primeSet.has(attr)) return colors.prime;
  return colors.nonprime;
}

/* ---------------------------------------------------------------------------
 * Graph model + force-directed layout (shared by both renderers)
 * ------------------------------------------------------------------------- */

/**
 * Build an abstract graph (nodes + directed edges) from an analysis object.
 * Composite (multi-attribute) FD left-hand sides get a small intermediate hub node.
 * Returns { nodes, edges } where nodes have stable ids and edges reference ids.
 */
function buildGraph(analysis, mode, colors) {
  const a = analysis || {};
  const attributes = Array.isArray(a.attributes) ? a.attributes.slice() : [];
  const fds = Array.isArray(a.fds) ? a.fds : [];
  const mvds = Array.isArray(a.mvds) ? a.mvds : [];

  const keySet = new Set();
  if (Array.isArray(a.keys)) for (const k of a.keys) if (Array.isArray(k)) for (const x of k) keySet.add(x);
  const primeSet = new Set(Array.isArray(a.prime) ? a.prime : []);

  const nodes = [];
  const nodeById = new Map();

  function addAttrNode(attr) {
    const id = "a:" + attr;
    if (nodeById.has(id)) return nodeById.get(id);
    const node = {
      id,
      kind: "attr",
      label: attr,
      color: roleColor(attr, keySet, primeSet, colors),
      radius: 1.0,
      x: 0, y: 0, z: 0,
    };
    nodes.push(node);
    nodeById.set(id, node);
    return node;
  }

  // Ensure every declared attribute exists, even if it is isolated.
  for (const attr of attributes) addAttrNode(attr);

  const edges = [];
  let hubCounter = 0;

  function connect(from, to, type) {
    edges.push({ from: from.id, to: to.id, type });
  }

  function addDependencyEdges(dep, type) {
    const lhs = Array.isArray(dep.lhs) ? dep.lhs.filter((x) => x != null && x !== "") : [];
    const rhs = Array.isArray(dep.rhs) ? dep.rhs.filter((x) => x != null && x !== "") : [];
    if (!lhs.length || !rhs.length) return;

    const lhsNodes = lhs.map(addAttrNode);
    const rhsNodes = rhs.map(addAttrNode);

    if (lhsNodes.length === 1) {
      // Single determinant: connect directly to each RHS attribute.
      for (const r of rhsNodes) connect(lhsNodes[0], r, type);
    } else {
      // Composite determinant: a small dim hub conveys "these together imply".
      const hub = {
        id: "h:" + type + ":" + hubCounter++,
        kind: "hub",
        label: "",
        color: colors.edge,
        radius: 0.5,
        x: 0, y: 0, z: 0,
      };
      nodes.push(hub);
      nodeById.set(hub.id, hub);
      for (const l of lhsNodes) connect(l, hub, type);
      for (const r of rhsNodes) connect(hub, r, type);
    }
  }

  for (const fd of fds) addDependencyEdges(fd, "fd");
  if (mode === "all" && mvds.length) for (const mvd of mvds) addDependencyEdges(mvd, "mvd");

  return { nodes, edges };
}

/**
 * Deterministic-ish force-directed relaxation in `dims` dimensions (2 or 3).
 * Seeds initial positions on a sphere/circle, then runs a fixed iteration count of
 * repulsion (all pairs) + spring attraction (along edges), and recenters at origin.
 * Mutates node.x/.y/.z in place. Stable for up to ~30 nodes.
 */
function layoutGraph(nodes, edges, dims) {
  const n = nodes.length;
  if (!n) return;

  const SEED_RADIUS = 18;
  const ITERATIONS = 320;
  const REPULSION = 220;
  const SPRING_LEN = 9;
  const SPRING_K = 0.045;
  const CENTER_PULL = 0.012;
  const MAX_STEP = 2.2;

  // Seed on a deterministic spherical spiral so layouts are reproducible.
  for (let i = 0; i < n; i++) {
    const node = nodes[i];
    if (dims === 3) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / n);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      node.x = SEED_RADIUS * Math.sin(phi) * Math.cos(theta);
      node.y = SEED_RADIUS * Math.sin(phi) * Math.sin(theta);
      node.z = SEED_RADIUS * Math.cos(phi);
    } else {
      const ang = (2 * Math.PI * i) / n;
      node.x = SEED_RADIUS * Math.cos(ang);
      node.y = SEED_RADIUS * Math.sin(ang);
      node.z = 0;
    }
  }

  const idx = new Map();
  nodes.forEach((nd, i) => idx.set(nd.id, i));
  const links = edges
    .map((e) => [idx.get(e.from), idx.get(e.to)])
    .filter(([a, b]) => a != null && b != null);

  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  const dz = new Float64Array(n);

  for (let it = 0; it < ITERATIONS; it++) {
    dx.fill(0); dy.fill(0); dz.fill(0);

    // Pairwise repulsion.
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ddx = nodes[i].x - nodes[j].x;
        let ddy = nodes[i].y - nodes[j].y;
        let ddz = dims === 3 ? nodes[i].z - nodes[j].z : 0;
        let d2 = ddx * ddx + ddy * ddy + ddz * ddz + 0.01;
        const inv = 1 / d2;
        const f = REPULSION * inv;
        const d = Math.sqrt(d2);
        const ux = ddx / d, uy = ddy / d, uz = ddz / d;
        dx[i] += ux * f; dy[i] += uy * f; dz[i] += uz * f;
        dx[j] -= ux * f; dy[j] -= uy * f; dz[j] -= uz * f;
      }
    }

    // Spring attraction along edges.
    for (const [a, b] of links) {
      let ddx = nodes[b].x - nodes[a].x;
      let ddy = nodes[b].y - nodes[a].y;
      let ddz = dims === 3 ? nodes[b].z - nodes[a].z : 0;
      const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) + 0.001;
      const f = SPRING_K * (d - SPRING_LEN);
      const ux = ddx / d, uy = ddy / d, uz = ddz / d;
      dx[a] += ux * f; dy[a] += uy * f; dz[a] += uz * f;
      dx[b] -= ux * f; dy[b] -= uy * f; dz[b] -= uz * f;
    }

    // Gentle pull to origin keeps disconnected components from drifting away.
    const cooling = 1 - it / ITERATIONS;
    for (let i = 0; i < n; i++) {
      dx[i] -= nodes[i].x * CENTER_PULL;
      dy[i] -= nodes[i].y * CENTER_PULL;
      if (dims === 3) dz[i] -= nodes[i].z * CENTER_PULL;

      let sx = dx[i] * cooling, sy = dy[i] * cooling, sz = dz[i] * cooling;
      const mag = Math.sqrt(sx * sx + sy * sy + sz * sz);
      if (mag > MAX_STEP) {
        const s = MAX_STEP / mag;
        sx *= s; sy *= s; sz *= s;
      }
      nodes[i].x += sx;
      nodes[i].y += sy;
      if (dims === 3) nodes[i].z += sz;
    }
  }

  // Recenter at the origin.
  let cx = 0, cy = 0, cz = 0;
  for (const nd of nodes) { cx += nd.x; cy += nd.y; cz += nd.z; }
  cx /= n; cy /= n; cz /= n;
  for (const nd of nodes) { nd.x -= cx; nd.y -= cy; nd.z -= cz; }
}

/* Bounding radius of laid-out nodes, used to frame the camera. */
function graphRadius(nodes) {
  let max = 1;
  for (const nd of nodes) {
    const d = Math.sqrt(nd.x * nd.x + nd.y * nd.y + nd.z * nd.z);
    if (d > max) max = d;
  }
  return max;
}

/* ---------------------------------------------------------------------------
 * Legend overlay (DOM, shared by both renderers)
 * ------------------------------------------------------------------------- */

function buildLegend(container, t, colors) {
  const box = document.createElement("div");
  box.setAttribute("data-graph3d-legend", "");
  Object.assign(box.style, {
    position: "absolute",
    left: "12px",
    bottom: "12px",
    padding: "10px 12px",
    borderRadius: "10px",
    font: "12px/1.45 system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    color: colors.label,
    background: rgba(colors.bg, 0.55),
    border: "1px solid " + rgba(colors.label, 0.14),
    backdropFilter: "blur(6px)",
    WebkitBackdropFilter: "blur(6px)",
    pointerEvents: "none",
    userSelect: "none",
    zIndex: "2",
    maxWidth: "60%",
  });

  const title = document.createElement("div");
  title.textContent = t("misc.legend", "Legend");
  Object.assign(title.style, {
    fontWeight: "600",
    marginBottom: "6px",
    letterSpacing: ".02em",
    opacity: "0.92",
  });
  box.appendChild(title);

  const rows = [
    [colors.key, t("misc.key", "key")],
    [colors.prime, t("res.prime", "prime")],
    [colors.nonprime, t("res.nonprime", "non-prime")],
  ];
  for (const [c, text] of rows) {
    const row = document.createElement("div");
    Object.assign(row.style, { display: "flex", alignItems: "center", gap: "8px", margin: "3px 0" });
    const sw = document.createElement("span");
    Object.assign(sw.style, {
      width: "11px",
      height: "11px",
      borderRadius: "50%",
      background: c,
      boxShadow: "0 0 7px " + rgba(c, 0.85),
      flex: "0 0 auto",
    });
    const lbl = document.createElement("span");
    lbl.textContent = text;
    lbl.style.whiteSpace = "nowrap";
    row.appendChild(sw);
    row.appendChild(lbl);
    box.appendChild(row);
  }

  container.appendChild(box);
  return box;
}

function restyleLegend(box, t, colors) {
  if (!box) return;
  box.style.color = colors.label;
  box.style.background = rgba(colors.bg, 0.55);
  box.style.border = "1px solid " + rgba(colors.label, 0.14);
  const swatches = box.querySelectorAll("span");
  const order = [colors.key, colors.prime, colors.nonprime];
  let si = 0;
  swatches.forEach((el) => {
    // swatches are the round dots (have border-radius 50%)
    if (el.style.borderRadius === "50%") {
      const c = order[si++] || colors.nonprime;
      el.style.background = c;
      el.style.boxShadow = "0 0 7px " + rgba(c, 0.85);
    }
  });
}

/* ===========================================================================
 * 3D renderer (Three.js)
 * ========================================================================= */

function createThreeRenderer(THREE, container) {
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 4000);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  container.appendChild(canvas);

  // Lighting: an ambient fill plus a camera-following point light for the glow.
  const ambient = new THREE.AmbientLight(0xffffff, 0.55);
  scene.add(ambient);
  const point = new THREE.PointLight(0xffffff, 0.9);
  scene.add(point);

  const root = new THREE.Group(); // everything we rebuild lives here
  scene.add(root);

  // Spherical camera state (we drive the camera by hand — see file header).
  const cam = { radius: 60, theta: Math.PI * 0.25, phi: Math.PI * 0.32, target: new THREE.Vector3(0, 0, 0) };
  const home = { radius: 60, theta: Math.PI * 0.25, phi: Math.PI * 0.32 };

  let autoRotate = !prefersReducedMotion();
  let rafId = 0;
  let disposed = false;
  const disposables = []; // geometries / materials / textures to free on rebuild
  let labelSprites = []; // {sprite, text} so we can restyle label color on theme change
  let currentColors = DEFAULT_COLORS;

  function track(obj) { disposables.push(obj); return obj; }

  function clampPhi() {
    const eps = 0.05;
    cam.phi = Math.max(eps, Math.min(Math.PI - eps, cam.phi));
  }

  function applyCamera() {
    clampPhi();
    const r = cam.radius;
    const sinPhi = Math.sin(cam.phi);
    camera.position.set(
      cam.target.x + r * sinPhi * Math.sin(cam.theta),
      cam.target.y + r * Math.cos(cam.phi),
      cam.target.z + r * sinPhi * Math.cos(cam.theta)
    );
    camera.lookAt(cam.target);
    point.position.copy(camera.position);
  }

  /* ---- text label as a billboard sprite that always faces the camera ---- */
  function makeLabelSprite(text, colorHex) {
    const pad = 16;
    const fontPx = 64;
    const measureCanvas = document.createElement("canvas");
    const mctx = measureCanvas.getContext("2d");
    mctx.font = `600 ${fontPx}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    const wText = Math.ceil(mctx.measureText(text).width);

    const cw = wText + pad * 2;
    const ch = fontPx + pad * 2;
    const canvasEl = document.createElement("canvas");
    canvasEl.width = cw;
    canvasEl.height = ch;
    const ctx = canvasEl.getContext("2d");
    ctx.font = `600 ${fontPx}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // subtle dark halo so labels read against bright nodes and light themes
    ctx.lineWidth = 8;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.strokeText(text, cw / 2, ch / 2);
    ctx.fillStyle = colorHex;
    ctx.fillText(text, cw / 2, ch / 2);

    const tex = new THREE.CanvasTexture(canvasEl);
    tex.anisotropy = 2;
    tex.needsUpdate = true;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    const scale = 0.06; // world units per pixel
    sprite.scale.set(cw * scale, ch * scale, 1);
    track(tex); track(mat);
    return { sprite, w: cw, h: ch };
  }

  function clearRoot() {
    while (root.children.length) root.remove(root.children[0]);
    for (const d of disposables) {
      try { if (d && d.dispose) d.dispose(); } catch { /* ignore */ }
    }
    disposables.length = 0;
    labelSprites = [];
  }

  function buildScene(graph, opts, colors) {
    clearRoot();
    currentColors = colors;
    scene.background = new THREE.Color(colors.bg);

    // Nodes as glowing spheres.
    const sphereGeo = track(new THREE.SphereGeometry(1, 24, 18));
    for (const nd of graph.nodes) {
      const isHub = nd.kind === "hub";
      const col = new THREE.Color(nd.color);
      const mat = track(new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: isHub ? 0.25 : 0.6,
        roughness: 0.35,
        metalness: 0.1,
        transparent: isHub,
        opacity: isHub ? 0.7 : 1,
      }));
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.scale.setScalar(nd.radius);
      mesh.position.set(nd.x, nd.y, nd.z);
      root.add(mesh);

      if (nd.kind === "attr" && nd.label) {
        const { sprite } = makeLabelSprite(nd.label, colors.label);
        sprite.position.set(nd.x, nd.y + nd.radius + 1.6, nd.z);
        root.add(sprite);
        labelSprites.push({ sprite, text: nd.label });
      }
    }

    // Edges (cylinders) + arrow heads (cones). Dashed look for MVDs via segments.
    const idx = new Map();
    graph.nodes.forEach((nd) => idx.set(nd.id, nd));
    for (const e of graph.edges) {
      const a = idx.get(e.from), b = idx.get(e.to);
      if (!a || !b) continue;
      const colHex = e.type === "mvd" ? colors.mvd : colors.edge;
      buildEdge(a, b, e.type, colHex);
    }

    applyCamera();
  }

  function buildEdge(a, b, type, colHex) {
    const start = new THREE.Vector3(a.x, a.y, a.z);
    const end = new THREE.Vector3(b.x, b.y, b.z);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 1e-3) return;
    dir.normalize();

    // Stop the shaft a bit short of the target sphere so the arrow head shows.
    const headLen = Math.min(1.6, len * 0.28);
    const gap = (b.radius || 1) + headLen;
    const shaftLen = Math.max(0.001, len - gap);
    const col = new THREE.Color(colHex);

    if (type === "mvd") {
      // Dashed: a row of short cylinders standing in for a dashed line.
      const dash = 0.9, space = 0.7;
      const step = dash + space;
      const segGeoCache = track(new THREE.CylinderGeometry(0.05, 0.05, dash, 6, 1));
      const segMat = track(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9 }));
      const up = new THREE.Vector3(0, 1, 0);
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);
      let d = (a.radius || 1) + 0.2;
      while (d < shaftLen + (a.radius || 1)) {
        const seg = new THREE.Mesh(segGeoCache, segMat);
        const mid = start.clone().add(dir.clone().multiplyScalar(d + dash / 2));
        seg.position.copy(mid);
        seg.quaternion.copy(quat);
        root.add(seg);
        d += step;
      }
    } else {
      const shaftGeo = track(new THREE.CylinderGeometry(0.07, 0.07, shaftLen, 7, 1));
      const shaftMat = track(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }));
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      const up = new THREE.Vector3(0, 1, 0);
      shaft.quaternion.setFromUnitVectors(up, dir);
      // Center the shaft between the start node and where the arrow head begins.
      const shaftCenter = start.clone().add(dir.clone().multiplyScalar(shaftLen / 2));
      shaft.position.copy(shaftCenter);
      root.add(shaft);
    }

    // Arrow head (cone) points toward the target.
    const coneGeo = track(new THREE.ConeGeometry(0.32, headLen, 10));
    const coneMat = track(new THREE.MeshBasicMaterial({ color: col }));
    const cone = new THREE.Mesh(coneGeo, coneMat);
    const up = new THREE.Vector3(0, 1, 0);
    cone.quaternion.setFromUnitVectors(up, dir);
    const tip = end.clone().sub(dir.clone().multiplyScalar((b.radius || 1)));
    const coneCenter = tip.clone().sub(dir.clone().multiplyScalar(headLen / 2));
    cone.position.copy(coneCenter);
    root.add(cone);
  }

  /* ---- render loop ---- */
  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (autoRotate) {
      cam.theta += 0.0025;
    }
    applyCamera();
    renderer.render(scene, camera);
  }

  /* ---- interaction (orbit + zoom) ---- */
  const pointers = new Map();
  let lastPinchDist = 0;

  function onPointerDown(ev) {
    canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  }
  function onPointerMove(ev) {
    if (!pointers.has(ev.pointerId)) return;
    const prev = pointers.get(ev.pointerId);
    const cur = { x: ev.clientX, y: ev.clientY };
    pointers.set(ev.pointerId, cur);

    if (pointers.size === 1) {
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      cam.theta -= dx * 0.006;
      cam.phi -= dy * 0.006;
      clampPhi();
    } else if (pointers.size === 2) {
      // Pinch zoom.
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist) {
        const factor = lastPinchDist / dist;
        cam.radius = clampRadius(cam.radius * factor);
      }
      lastPinchDist = dist;
    }
  }
  function onPointerUp(ev) {
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
    try { canvas.releasePointerCapture && canvas.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
  }
  function onWheel(ev) {
    ev.preventDefault();
    const factor = Math.exp(ev.deltaY * 0.0012);
    cam.radius = clampRadius(cam.radius * factor);
  }
  function clampRadius(r) {
    return Math.max(8, Math.min(600, r));
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  function resize() {
    const w = Math.max(1, container.clientWidth || 1);
    const h = Math.max(1, container.clientHeight || 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function frameToGraph(nodes) {
    const r = graphRadius(nodes);
    const fitted = r * 2.4 + 12;
    cam.radius = clampRadius(fitted);
    home.radius = cam.radius;
  }

  function setTheme(colors) {
    currentColors = colors;
    scene.background = new THREE.Color(colors.bg);
  }

  function restyleLabels(colors) {
    // Rebuild each label's texture in the new label color, freeing the old one.
    for (const item of labelSprites) {
      const old = item.sprite.material;
      const built = makeLabelSprite(item.text, colors.label);
      item.sprite.material = built.sprite.material;
      item.sprite.scale.copy(built.sprite.scale); // keep proportions from the rebuild
      try { if (old && old.map && old.map.dispose) old.map.dispose(); } catch { /* ignore */ }
      try { if (old && old.dispose) old.dispose(); } catch { /* ignore */ }
    }
  }

  function setAutoRotate(on) { autoRotate = !!on; }

  function resetView() {
    cam.theta = home.theta;
    cam.phi = home.phi;
    cam.radius = home.radius;
    applyCamera();
  }

  function start() {
    if (!rafId) animate();
  }

  function dispose() {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
    canvas.removeEventListener("pointerleave", onPointerUp);
    canvas.removeEventListener("wheel", onWheel);
    clearRoot();
    try { renderer.dispose(); } catch { /* ignore */ }
    try { if (canvas.parentNode) canvas.parentNode.removeChild(canvas); } catch { /* ignore */ }
  }

  return {
    type: "3d",
    buildScene,
    setTheme,
    restyleLabels,
    setAutoRotate,
    resetView,
    resize,
    frameToGraph,
    start,
    dispose,
    setInitialAutoRotate(on) { autoRotate = !!on; },
  };
}

/* ===========================================================================
 * 2D fallback renderer (Canvas 2D)
 * ========================================================================= */

function createCanvas2DRenderer(container) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  let graph = { nodes: [], edges: [] };
  let colors = DEFAULT_COLORS;
  let autoRotate = !prefersReducedMotion();
  let rafId = 0;
  let disposed = false;

  // We rotate the 2D layout (yaw/pitch around origin) to give an orbit "feel".
  const view = { yaw: 0.4, pitch: 0.3, zoom: 1, baseZoom: 1 };
  const home = { yaw: 0.4, pitch: 0.3, zoom: 1 };
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let cssW = 1, cssH = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssW = Math.max(1, container.clientWidth || 1);
    cssH = Math.max(1, container.clientHeight || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  // Project a node (x,y,z) into 2D screen space using the current yaw/pitch.
  function project(nd) {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
    let x = nd.x * cy - nd.z * sy;
    let z = nd.x * sy + nd.z * cy;
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    let y = nd.y * cp - z * sp;
    z = nd.y * sp + z * cp;
    return { x, y, depth: z };
  }

  function fitScale() {
    const r = graphRadius(graph.nodes) || 1;
    const minSide = Math.min(cssW, cssH);
    view.baseZoom = (minSide * 0.4) / r;
  }

  function draw() {
    if (disposed) return;
    rafId = requestAnimationFrame(draw);
    if (autoRotate) view.yaw += 0.004;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, cssW, cssH);

    const cxp = cssW / 2, cyp = cssH / 2;
    const scale = view.baseZoom * view.zoom;

    const idx = new Map();
    graph.nodes.forEach((nd) => idx.set(nd.id, nd));

    // Edges first (so nodes sit on top).
    for (const e of graph.edges) {
      const a = idx.get(e.from), b = idx.get(e.to);
      if (!a || !b) continue;
      const pa = project(a), pb = project(b);
      const ax = cxp + pa.x * scale, ay = cyp - pa.y * scale;
      const bx = cxp + pb.x * scale, by = cyp - pb.y * scale;
      const colHex = e.type === "mvd" ? colors.mvd : colors.edge;
      drawArrow(ax, ay, bx, by, colHex, e.type === "mvd", (b.radius || 1) * scale * 0.6 + 6);
    }

    // Nodes sorted back-to-front for a faint depth cue.
    const order = graph.nodes
      .map((nd) => ({ nd, p: project(nd) }))
      .sort((u, v) => u.p.depth - v.p.depth);

    for (const { nd, p } of order) {
      const sx = cxp + p.x * scale, sy = cyp - p.y * scale;
      const rad = (nd.kind === "hub" ? 5 : 9) * Math.max(0.6, view.zoom);
      // glow
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad * 2.4);
      grad.addColorStop(0, rgba(nd.color, nd.kind === "hub" ? 0.5 : 0.85));
      grad.addColorStop(1, rgba(nd.color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, rad * 2.4, 0, Math.PI * 2);
      ctx.fill();
      // core
      ctx.fillStyle = nd.color;
      ctx.globalAlpha = nd.kind === "hub" ? 0.75 : 1;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (nd.kind === "attr" && nd.label) {
        ctx.font = "600 13px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(0,0,0,0.55)";
        ctx.strokeText(nd.label, sx, sy - rad - 3);
        ctx.fillStyle = colors.label;
        ctx.fillText(nd.label, sx, sy - rad - 3);
      }
    }
  }

  function drawArrow(ax, ay, bx, by, colHex, dashed, backoff) {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const ex = bx - ux * backoff, ey = by - uy * backoff;

    ctx.strokeStyle = colHex;
    ctx.lineWidth = 1.6;
    if (dashed) ctx.setLineDash([6, 5]); else ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);

    // arrow head
    const head = 8;
    const ang = Math.atan2(uy, ux);
    ctx.fillStyle = colHex;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - head * Math.cos(ang - 0.4), ey - head * Math.sin(ang - 0.4));
    ctx.lineTo(ex - head * Math.cos(ang + 0.4), ey - head * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
  }

  /* interaction: drag rotates the layout, wheel/pinch zooms */
  const pointers = new Map();
  let lastPinch = 0;
  function onDown(ev) {
    canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  }
  function onMove(ev) {
    if (!pointers.has(ev.pointerId)) return;
    const prev = pointers.get(ev.pointerId);
    const cur = { x: ev.clientX, y: ev.clientY };
    pointers.set(ev.pointerId, cur);
    if (pointers.size === 1) {
      view.yaw += (cur.x - prev.x) * 0.008;
      view.pitch += (cur.y - prev.y) * 0.008;
      const lim = Math.PI / 2 - 0.05;
      view.pitch = Math.max(-lim, Math.min(lim, view.pitch));
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinch) view.zoom = clampZoom(view.zoom * (dist / lastPinch));
      lastPinch = dist;
    }
  }
  function onUp(ev) {
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) lastPinch = 0;
    try { canvas.releasePointerCapture && canvas.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
  }
  function onWheel(ev) {
    ev.preventDefault();
    view.zoom = clampZoom(view.zoom * Math.exp(-ev.deltaY * 0.0012));
  }
  function clampZoom(z) { return Math.max(0.25, Math.min(6, z)); }

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  function buildScene(g, opts, cols) {
    graph = g;
    colors = cols;
    fitScale();
  }
  function setTheme(cols) { colors = cols; }
  function restyleLabels() { /* labels are drawn each frame from `colors` */ }
  function setAutoRotate(on) { autoRotate = !!on; }
  function resetView() {
    view.yaw = home.yaw;
    view.pitch = home.pitch;
    view.zoom = home.zoom;
  }
  function frameToGraph() { fitScale(); }
  function start() { if (!rafId) draw(); }
  function dispose() {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onUp);
    canvas.removeEventListener("pointerleave", onUp);
    canvas.removeEventListener("wheel", onWheel);
    try { if (canvas.parentNode) canvas.parentNode.removeChild(canvas); } catch { /* ignore */ }
  }

  return {
    type: "2d",
    buildScene,
    setTheme,
    restyleLabels,
    setAutoRotate,
    resetView,
    resize,
    frameToGraph,
    start,
    dispose,
    setInitialAutoRotate(on) { autoRotate = !!on; },
  };
}

/* ===========================================================================
 * Public factory
 * ========================================================================= */

export function createGraph3D(container) {
  // Defensive: tolerate a missing/invalid container so we never throw upward.
  if (!container || typeof container.appendChild !== "function") {
    const noop = () => {};
    return {
      render: noop,
      setTheme: noop,
      setAutoRotate: noop,
      resetView: noop,
      resize: noop,
      dispose: noop,
    };
  }

  // The container hosts an absolutely-positioned canvas + legend overlay.
  const prevPosition = container.style.position;
  if (!prevPosition || prevPosition === "static") container.style.position = "relative";
  container.style.overflow = container.style.overflow || "hidden";

  let renderer = null;          // active 3d or 2d renderer
  let legendBox = null;
  let disposed = false;

  // Latest render() request — used to re-apply args once the async import resolves
  // and to avoid building duplicate scenes if render() is called repeatedly.
  let pending = null;           // { analysis, opts }
  let loading = false;          // a Three.js import is in flight
  let triedThree = false;       // have we attempted (and possibly failed) the 3D path
  let lastTheme = "night";
  let lastColors = DEFAULT_COLORS;
  let lastT = makeTranslator(null);
  let autoRotateUser = null;    // explicit user override of auto-rotate, if any

  function ensureLegend(t, colors) {
    if (!legendBox) legendBox = buildLegend(container, t, colors);
    else restyleLegend(legendBox, t, colors);
  }

  function applyArgsToRenderer(args) {
    if (!renderer || disposed) return;
    const { analysis, opts } = args;
    const colors = safeColors(opts);
    const t = makeTranslator(opts);
    const mode = opts && opts.mode === "all" ? "all" : "fd";
    lastColors = colors;
    lastT = t;
    lastTheme = (opts && opts.theme) || lastTheme;

    const dims = renderer.type === "3d" ? 3 : 2;
    const graph = buildGraph(analysis, mode, colors);
    layoutGraph(graph.nodes, graph.edges, dims);

    // Honor explicit user auto-rotate choice across re-renders; else use the default.
    if (autoRotateUser !== null) renderer.setInitialAutoRotate(autoRotateUser);

    renderer.resize();
    renderer.buildScene(graph, opts, colors);
    renderer.frameToGraph(graph.nodes);
    renderer.start();

    ensureLegend(t, colors);
  }

  function buildFallback(args) {
    try {
      renderer = createCanvas2DRenderer(container);
      applyArgsToRenderer(args);
    } catch {
      // Last-resort: give up silently rather than throw to the caller.
      renderer = null;
    }
  }

  async function buildThreeThenRender(args) {
    loading = true;
    try {
      // Early bail if WebGL clearly isn't available.
      const hasWebGL = typeof window !== "undefined" &&
        (typeof window.WebGLRenderingContext !== "undefined" || typeof window.WebGL2RenderingContext !== "undefined");
      if (!hasWebGL) throw new Error("WebGL unavailable");

      const THREE = await loadThree();
      if (disposed) return;

      renderer = createThreeRenderer(THREE, container);
      applyArgsToRenderer(pending || args);
    } catch {
      // Import failed, WebGL missing, or renderer creation threw -> 2D fallback.
      if (disposed) return;
      buildFallback(pending || args);
    } finally {
      loading = false;
    }
  }

  /* ---- public API ---- */

  function render(analysis, opts) {
    if (disposed) return;
    try {
      pending = { analysis, opts: opts || {} };
      lastTheme = (opts && opts.theme) || lastTheme;

      if (renderer) {
        // Renderer already exists: just rebuild with the newest args.
        applyArgsToRenderer(pending);
        return;
      }
      if (loading) {
        // An import is in flight; buildThreeThenRender() will pick up `pending`.
        return;
      }
      if (!triedThree) {
        triedThree = true;
        // Fire and forget; render() stays sync-safe and returns immediately.
        buildThreeThenRender(pending);
        return;
      }
      // We already tried 3D before and have no renderer -> go straight to 2D.
      buildFallback(pending);
    } catch {
      // Absolutely never throw to the caller.
      try { if (!renderer) buildFallback(pending); } catch { /* ignore */ }
    }
  }

  function setTheme(theme) {
    if (disposed) return;
    try {
      lastTheme = theme === "day" ? "day" : "night";
      // The app passes themed colors via opts.colors on render(); for a standalone
      // setTheme we restyle using the most recent colors we were given. If a fresh
      // palette is needed the app will call render() again — but per the contract we
      // restyle what we can without a new render.
      if (renderer) {
        renderer.setTheme(lastColors);
        renderer.restyleLabels(lastColors);
      }
      ensureLegend(lastT, lastColors);
    } catch { /* ignore */ }
  }

  function setAutoRotate(on) {
    if (disposed) return;
    try {
      autoRotateUser = !!on;
      if (renderer) renderer.setAutoRotate(autoRotateUser);
    } catch { /* ignore */ }
  }

  function resetView() {
    if (disposed) return;
    try { if (renderer) renderer.resetView(); } catch { /* ignore */ }
  }

  function resize() {
    if (disposed) return;
    try { if (renderer) renderer.resize(); } catch { /* ignore */ }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { if (renderer) renderer.dispose(); } catch { /* ignore */ }
    renderer = null;
    try { if (legendBox && legendBox.parentNode) legendBox.parentNode.removeChild(legendBox); } catch { /* ignore */ }
    legendBox = null;
    // Restore container styles we may have set.
    try { container.style.position = prevPosition; } catch { /* ignore */ }
  }

  return { render, setTheme, setAutoRotate, resetView, resize, dispose };
}

export default createGraph3D;
