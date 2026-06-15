/*
 * diagrams.js — SVG / DOM renderers for the relational model, the ER diagram,
 * and decomposition results. Pure presentation: each function takes a container
 * element, plain data, and a translator `t`. No external dependencies.
 */

import { fmtSet, fmtFD, uniqueSorted, intersect } from "../engine/core.js";

const SVGNS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* --------------------------- relational model ---------------------------- */
/*
 * Schema notation: R(A̲, B̲, C, D) with key attributes underlined and colored,
 * candidate keys, functional dependencies, minimal cover and the NF ladder.
 */
export function renderRelationalModel(container, analysis, t) {
  container.innerHTML = "";
  const keyAttrs = new Set(analysis.prime);
  const allKeyAttrs = new Set();
  analysis.keys.forEach((k) => k.forEach((a) => allKeyAttrs.add(a)));

  const card = el("div", "rm-card");
  // schema line
  const schema = el("div", "rm-schema");
  schema.append(el("span", "rm-relname", analysis.name));
  schema.append(document.createTextNode("("));
  analysis.attributes.forEach((a, i) => {
    const span = el("span", "rm-attr");
    span.textContent = a;
    if (allKeyAttrs.has(a)) span.classList.add("is-key");
    else if (keyAttrs.has(a)) span.classList.add("is-prime");
    else span.classList.add("is-nonprime");
    schema.append(span);
    if (i < analysis.attributes.length - 1) schema.append(document.createTextNode(", "));
  });
  schema.append(document.createTextNode(")"));
  card.append(schema);

  // candidate keys
  const keysRow = el("div", "rm-row");
  keysRow.append(el("span", "rm-label", t("res.candidateKeys")));
  const keysVal = el("span", "rm-value");
  analysis.keys.forEach((k, i) => {
    const chip = el("span", "chip chip-key", fmtSet(k));
    keysVal.append(chip);
  });
  keysRow.append(keysVal);
  card.append(keysRow);

  // prime / non-prime
  card.append(chipRow(t("res.prime"), analysis.prime, "chip-prime", t));
  card.append(chipRow(t("res.nonprime"), analysis.nonPrime, "chip-nonprime", t));

  // FDs
  const fdRow = el("div", "rm-row rm-col");
  fdRow.append(el("span", "rm-label", t("steps.s.fds")));
  const fdList = el("div", "fd-list");
  analysis.fds.forEach((fd) => fdList.append(el("span", "fd-pill", fmtFD(fd))));
  if (!analysis.fds.length) fdList.append(el("span", "muted", "—"));
  fdRow.append(fdList);
  card.append(fdRow);

  // minimal cover
  const mcRow = el("div", "rm-row rm-col");
  mcRow.append(el("span", "rm-label", t("res.minimalCover")));
  const mcList = el("div", "fd-list");
  analysis.minimalCover.forEach((fd) => mcList.append(el("span", "fd-pill fd-cover", fmtFD(fd))));
  if (!analysis.minimalCover.length) mcList.append(el("span", "muted", "—"));
  mcRow.append(mcList);
  card.append(mcRow);

  container.append(card);
  container.append(renderNFLadder(analysis, t));
}

function chipRow(label, items, cls, t) {
  const row = el("div", "rm-row");
  row.append(el("span", "rm-label", label));
  const val = el("span", "rm-value");
  if (!items.length) val.append(el("span", "muted", "—"));
  items.forEach((a) => val.append(el("span", `chip ${cls}`, a)));
  row.append(val);
  return row;
}

/** The NF ladder: 1NF→2NF→3NF→BCNF→4NF with pass/fail + violation details. */
export function renderNFLadder(analysis, t) {
  const wrap = el("div", "nf-ladder");
  const order = ["1NF", "2NF", "3NF", "BCNF", "4NF"];
  for (const nf of order) {
    const v = analysis.nf[nf];
    const step = el("div", "nf-step " + (v.holds ? "ok" : "bad"));
    const head = el("div", "nf-step-head");
    head.append(el("span", "nf-name", nf));
    head.append(el("span", "nf-verdict", v.holds ? "✓ " + t("res.holds") : "✕ " + t("res.fails")));
    step.append(head);
    if (!v.holds && v.violations && v.violations.length) {
      const list = el("ul", "nf-violations");
      v.violations.slice(0, 8).forEach((viol) => {
        list.append(el("li", null, formatViolation(nf, viol)));
      });
      step.append(list);
    }
    if (nf === "4NF" && v.requiresBCNF) {
      step.append(el("div", "nf-note", "BCNF ⇒ 4NF"));
    }
    wrap.append(step);
  }
  return wrap;
}

function formatViolation(nf, v) {
  if (nf === "2NF") return `${fmtSet(v.determinant)} → ${v.attribute}  (⊂ ${fmtSet(v.key)})`;
  if (nf === "4NF" && v.multi) return `${fmtSet(v.determinant)} ↠ ${fmtSet(v.multi)}`;
  return `${fmtSet(v.determinant)} → ${v.attribute}`;
}

/* ------------------------------- ER diagram ------------------------------ */
/*
 * relations: [{ name, attributes, keyAttrs: Set|array, primeAttrs: array }]
 * Draws entity boxes with key attributes underlined and connector lines
 * between entities that share attributes (foreign-key relationships).
 */
export function renderER(container, relations, t, opts = {}) {
  container.innerHTML = "";
  const PAD = 28, BOX_W = 188, HEADER_H = 34, ROW_H = 24, GAP_X = 90, GAP_Y = 70;

  const boxes = relations.map((r) => {
    const attrs = uniqueSorted(r.attributes);
    return {
      name: r.name,
      attrs,
      keySet: new Set(r.keyAttrs || []),
      h: HEADER_H + attrs.length * ROW_H + 10,
    };
  });

  const cols = Math.max(1, Math.round(Math.sqrt(boxes.length)));
  const colW = BOX_W + GAP_X;
  let rowHeights = [];
  boxes.forEach((b, i) => {
    const r = Math.floor(i / cols);
    rowHeights[r] = Math.max(rowHeights[r] || 0, b.h);
  });
  const rowY = [];
  let acc = PAD;
  rowHeights.forEach((h) => { rowY.push(acc); acc += h + GAP_Y; });

  boxes.forEach((b, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    b.x = PAD + c * colW;
    b.y = rowY[r];
    b.w = BOX_W;
  });

  const totalW = PAD * 2 + cols * BOX_W + (cols - 1) * GAP_X;
  const totalH = acc + PAD - GAP_Y;
  const root = svg("svg", {
    viewBox: `0 0 ${totalW} ${Math.max(totalH, 120)}`,
    class: "er-svg", preserveAspectRatio: "xMidYMid meet",
  });

  // connectors first (under boxes)
  const links = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const shared = intersect(boxes[i].attrs, boxes[j].attrs);
      if (!shared.length) continue;
      links.push({ a: boxes[i], b: boxes[j], shared });
    }
  }
  for (const lk of links) {
    const a = lk.a, b = lk.b;
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
    const bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const line = svg("line", { x1: ax, y1: ay, x2: bx, y2: by, class: "er-link" });
    root.append(line);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const lbl = svg("text", { x: mx, y: my - 4, class: "er-link-label", "text-anchor": "middle" });
    lbl.textContent = lk.shared.join(", ");
    const bg = svg("rect", { x: mx - lk.shared.join(", ").length * 3.4 - 4, y: my - 16, width: lk.shared.join(", ").length * 6.8 + 8, height: 16, rx: 4, class: "er-link-bg" });
    root.append(bg); root.append(lbl);
  }

  // boxes
  for (const b of boxes) {
    const g = svg("g", { class: "er-entity", transform: `translate(${b.x},${b.y})` });
    g.append(svg("rect", { x: 0, y: 0, width: b.w, height: b.h, rx: 12, class: "er-box" }));
    g.append(svg("rect", { x: 0, y: 0, width: b.w, height: HEADER_H, rx: 12, class: "er-box-header" }));
    g.append(svg("rect", { x: 0, y: HEADER_H - 12, width: b.w, height: 12, class: "er-box-header-fill" }));
    const title = svg("text", { x: b.w / 2, y: HEADER_H / 2 + 5, class: "er-title", "text-anchor": "middle" });
    title.textContent = b.name;
    g.append(title);
    b.attrs.forEach((a, idx) => {
      const y = HEADER_H + idx * ROW_H + ROW_H / 2 + 4;
      const isKey = b.keySet.has(a);
      const tx = svg("text", { x: 16, y, class: "er-attr" + (isKey ? " er-key" : "") });
      tx.textContent = (isKey ? "🔑 " : "") + a;
      g.append(tx);
      if (isKey) {
        const w = a.length * 7 + 20;
        g.append(svg("line", { x1: 16, y1: y + 4, x2: Math.min(16 + w, b.w - 12), y2: y + 4, class: "er-underline" }));
      }
    });
    root.append(g);
  }

  container.append(root);
  return root;
}

/* ---------------------------- decomposition ------------------------------ */
export function renderDecomposition(container, decomposition, t) {
  container.innerHTML = "";
  if (!decomposition) { container.append(el("p", "muted", t("steps.empty"))); return; }

  const head = el("div", "dec-head");
  head.append(el("h3", null, t("dec.result") + " — " + decomposition.target));
  const badges = el("div", "dec-badges");
  badges.append(el("span", "badge " + (decomposition.lossless ? "badge-ok" : "badge-bad"),
    decomposition.lossless ? "✓ " + t("dec.lossless") : "✕ " + t("dec.lossy")));
  if (decomposition.dependencyPreserving != null) {
    badges.append(el("span", "badge " + (decomposition.dependencyPreserving ? "badge-ok" : "badge-warn"),
      decomposition.dependencyPreserving ? "✓ " + t("dec.preserving") : "✕ " + t("dec.notPreserving")));
  }
  head.append(badges);
  container.append(head);

  // resulting relations as cards
  const grid = el("div", "dec-grid");
  decomposition.relations.forEach((r) => {
    const c = el("div", "dec-relcard");
    const line = el("div", "dec-relline");
    line.append(el("span", "rm-relname", r.name));
    line.append(document.createTextNode("(" + r.attributes.join(", ") + ")"));
    c.append(line);
    if (r.fds && r.fds.length) {
      const fl = el("div", "fd-list small");
      r.fds.forEach((fd) => fl.append(el("span", "fd-pill", fmtFD(fd))));
      c.append(fl);
    }
    grid.append(c);
  });
  container.append(grid);

  // split steps
  if (decomposition.steps && decomposition.steps.length) {
    const stepsWrap = el("div", "dec-steps");
    decomposition.steps.forEach((s, i) => {
      const sx = el("div", "dec-step");
      const v = s.violation ? `${fmtSet(s.violation.lhs)} → ${fmtSet(s.violation.rhs)}` : "";
      sx.append(el("div", "dec-step-n", "" + (i + 1)));
      const body = el("div", "dec-step-body");
      body.append(el("div", "dec-step-from", `${s.from}(${(s.fromAttrs || []).join(", ")})`));
      if (v) body.append(el("div", "dec-step-split", t("dec.splitOn") + " " + v));
      const into = el("div", "dec-step-into");
      (s.into || []).forEach((x) => into.append(el("span", "chip chip-key", `${x.name}(${x.attributes.join(", ")})`)));
      body.append(into);
      sx.append(body);
      stepsWrap.append(sx);
    });
    container.append(stepsWrap);
  }
}

/** Serialize an SVG element to a downloadable string. */
export function svgToString(svgEl) {
  const clone = svgEl.cloneNode(true);
  clone.setAttribute("xmlns", SVGNS);
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}
