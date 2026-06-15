/*
 * app.js — Orchestration. Wires the DOM to the engine, parser, renderers,
 * step player, AI and OCR. State lives here; modules stay pure.
 */

import { t, setLang, getLang, applyI18n, LANGS, NF_THEORY } from "./i18n.js";
import { parseProblem, relationToText } from "./parser.js";
import { extractRelation } from "./nlu.js";
import { analyze } from "./engine/normalforms.js";
import { closure, candidateKeys, fmtSet, uniqueSorted } from "./engine/core.js";
import { synthesize3NF, bcnfDecompose, fourNFDecompose } from "./engine/decompose.js";
import { renderRelationalModel, renderER, renderDecomposition, svgToString } from "./viz/diagrams.js";
import { createGraph3D } from "./viz/graph3d.js";
import { buildSteps } from "./steps.js";
import * as AI from "./ai.js";

/* --------------------------------- state --------------------------------- */
const state = {
  lang: localStorage.getItem("norma.lang") || guessLang(),
  theme: localStorage.getItem("norma.theme") || "night",
  reduceMotion: localStorage.getItem("norma.reduce") === "1",
  analysis: null,
  steps: [],
  stepIndex: 0,
  stepTimer: null,
  graph: null,
  closureSel: new Set(),
  erSource: "original",
  lastSVG: null,
};

const $ = (id) => document.getElementById(id);
const EX = examples();

function guessLang() {
  const l = (navigator.language || "ru").slice(0, 2);
  return LANGS.includes(l) ? l : "en";
}

/* ------------------------------- bootstrap ------------------------------- */
init();

function init() {
  applyTheme(state.theme);
  document.body.classList.toggle("reduce-motion", state.reduceMotion);
  applyLang(state.lang, false);

  buildExamplesMenu();
  buildModelSelect();
  buildErSourceSelect();
  buildLearn();
  loadAiSettings();

  wireNav();
  wireInputTabs();
  wireText();
  wireImage();
  wireAi();
  wireResults();
  wireSteps();
  wireSettings();
  wireTopbar();

  // a friendly default so the app is never "empty"
  $("relName").value = "R";
  $("fdInput").value = "R(A, B, C, D)\nA, B → C\nC → D";

  // offline support + auto-update: when a newer service worker takes control
  // (e.g. after a deploy), reload once so users never get stuck on a stale build.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    if (navigator.serviceWorker.controller) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return; refreshing = true; location.reload();
      });
    }
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
}

/* -------------------------------- i18n ----------------------------------- */
function applyLang(lang, rerender = true) {
  state.lang = lang;
  setLang(lang);
  localStorage.setItem("norma.lang", lang);
  document.documentElement.lang = lang;
  applyI18n(document);
  document.querySelectorAll(".lang-btn").forEach((b) => b.classList.toggle("active", b.dataset.lang === lang));
  buildExamplesMenu();
  buildLearn();
  buildErSourceSelect();
  if (rerender && state.analysis) {
    renderResults();
    renderRelational();
    renderErCurrent();
    rebuildSteps();
  }
}

/* -------------------------------- theme ---------------------------------- */
function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("norma.theme", theme);
  const icon = document.querySelector(".theme-icon");
  if (icon) icon.textContent = theme === "night" ? "☾" : "☀";
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("active", b.dataset.themeSet === theme));
  if (state.graph) {
    // Re-render with the new palette (read from CSS vars) when there's a graph to recolor.
    if (state.analysis) renderGraph();
    else state.graph.setTheme(theme);
  }
}

function themeColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, d) => (cs.getPropertyValue(n).trim() || d);
  return {
    key: v("--c-key", "#d9b25a"),
    prime: v("--c-prime", "#36d6c3"),
    nonprime: v("--c-nonprime", "#8aa0c8"),
    edge: v("--c-edge", "#6f7fae"),
    mvd: v("--c-mvd", "#c77dff"),
    bg: v("--c-bg3d", "#0a0e1a"),
    label: v("--c-label", "#eef2ff"),
  };
}

/* --------------------------------- nav ----------------------------------- */
function wireNav() {
  document.querySelectorAll(".rail-btn").forEach((btn) => {
    btn.addEventListener("click", () => showPanel(btn.dataset.panel));
  });
}
function showPanel(name) {
  document.querySelectorAll(".rail-btn").forEach((b) => b.classList.toggle("active", b.dataset.panel === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + name));
  if (name === "space") ensureGraph();
  if (name === "relational") renderRelational();
  if (name === "er") renderErCurrent();
  if (name === "steps") renderStep();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ----------------------------- input tabs -------------------------------- */
function wireInputTabs() {
  document.querySelectorAll("#inputTabs .seg-btn").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#inputTabs .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".itab").forEach((x) => x.classList.toggle("active", x.id === "itab-" + b.dataset.itab));
      if (b.dataset.itab === "ai") refreshAiKeyHint();
    });
  });
}

/* ------------------------------- text in --------------------------------- */
function wireText() {
  $("analyzeBtn").addEventListener("click", runAnalyzeFromText);
  $("clearBtn").addEventListener("click", () => { $("fdInput").value = ""; $("parsedPreview").hidden = true; });
  $("fdInput").addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") runAnalyzeFromText();
  });
}

async function runAnalyzeFromText() {
  const text = $("fdInput").value;
  let parsed = parseProblem(text);
  if ($("relName").value.trim()) parsed.name = $("relName").value.trim();
  // prose fallback: no symbolic dependencies found → free offline GPT, then free online AI
  if (!parsed.fds.length && !parsed.mvds.length && /\p{L}/u.test(text)) {
    let got = null;
    if (AI.freeAIEnabled()) {
      toast(t("gpt.online"));
      try { const rel = await AI.freeUnderstand(text); if (rel.fds.length) got = rel; } catch {}
    }
    if (!got) { const nlu = extractRelation(text, parsed.name); if (nlu.fds.length) got = nlu; }
    if (got) parsed = relToParsed(got);
  }
  showParsed(parsed);
  runAnalysis(parsed);
}
function relToParsed(r) {
  return { name: r.name || "R", attributes: r.attributes, fds: r.fds, mvds: r.mvds || [], warnings: [] };
}

function showParsed(parsed) {
  const box = $("parsedPreview");
  box.hidden = false;
  box.innerHTML = "";
  const head = document.createElement("div");
  head.className = "parsed-head";
  head.textContent = t("input.parsed");
  box.append(head);
  const pre = document.createElement("div");
  pre.className = "parsed-body";
  pre.textContent = relationToText(parsed);
  box.append(pre);
  (parsed.warnings || []).forEach((w) => {
    const key = "warn." + w;
    const msg = t(key, "");
    if (msg && msg !== key) {
      const warn = document.createElement("div");
      warn.className = "parsed-warn";
      warn.textContent = "⚠ " + msg;
      box.append(warn);
    }
  });
}

/* ------------------------------ analysis --------------------------------- */
function runAnalysis(relation) {
  if (!relation.attributes.length) { toast(t("warn.no-attributes")); }
  state.analysis = analyze(relation);
  state.closureSel = new Set();
  renderResults();
  renderRelational();
  renderErCurrent();
  rebuildSteps();
  if (state.graph) renderGraph();
  $("decOutput").innerHTML = "";
  $("aiExplain").hidden = true;
}

function renderResults() {
  const A = state.analysis;
  if (!A) return;
  $("resultEmpty").hidden = true;
  $("resultBody").hidden = false;
  const hi = $("hiBadge");
  hi.hidden = false; hi.textContent = A.highest;

  // summary grid
  const sum = $("resultSummary");
  sum.innerHTML = "";
  sum.append(kv(t("res.relation"), `${A.name}(${A.attributes.join(", ")})`));
  sum.append(kvChips(t("res.candidateKeys"), A.keys.map((k) => fmtSet(k)), "chip-key"));
  sum.append(kvChips(t("res.prime"), A.prime, "chip-prime"));
  sum.append(kvChips(t("res.nonprime"), A.nonPrime, "chip-nonprime"));
  sum.append(kvFds(t("res.minimalCover"), A.minimalCover));

  // NF ladder
  const ladder = document.createElement("div");
  ladder.className = "nf-inline";
  ["1NF", "2NF", "3NF", "BCNF", "4NF"].forEach((nf) => {
    const v = A.nf[nf];
    const chip = document.createElement("span");
    chip.className = "nf-chip " + (v.holds ? "ok" : "bad");
    chip.textContent = (v.holds ? "✓ " : "✕ ") + nf;
    chip.title = v.holds ? t("res.holds") : t("res.fails");
    ladder.append(chip);
  });
  sum.append(ladder);

  buildClosureTools();
}

function kv(label, value) {
  const row = document.createElement("div");
  row.className = "kv";
  row.append(span("kv-k", label));
  row.append(span("kv-v mono", value));
  return row;
}
function kvChips(label, items, cls) {
  const row = document.createElement("div");
  row.className = "kv";
  row.append(span("kv-k", label));
  const v = document.createElement("div");
  v.className = "kv-v chips";
  if (!items.length) v.append(span("muted", "∅"));
  items.forEach((a) => v.append(span("chip " + cls, a)));
  row.append(v);
  return row;
}
function kvFds(label, fds) {
  const row = document.createElement("div");
  row.className = "kv";
  row.append(span("kv-k", label));
  const v = document.createElement("div");
  v.className = "kv-v fd-list small";
  if (!fds.length) v.append(span("muted", "—"));
  fds.forEach((fd) => v.append(span("fd-pill", `${fmtSet(fd.lhs)} → ${fmtSet(fd.rhs)}`)));
  row.append(v);
  return row;
}
function span(cls, text) { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

/* ----------------------------- closure calc ------------------------------ */
function buildClosureTools() {
  const A = state.analysis;
  const tools = $("closureTools");
  tools.innerHTML = "";
  A.attributes.forEach((a) => {
    const b = document.createElement("button");
    b.className = "attr-toggle";
    b.textContent = a;
    b.addEventListener("click", () => {
      if (state.closureSel.has(a)) { state.closureSel.delete(a); b.classList.remove("on"); }
      else { state.closureSel.add(a); b.classList.add("on"); }
      computeClosure();
    });
    tools.append(b);
  });
  computeClosure();
}
function computeClosure() {
  const A = state.analysis;
  const out = $("closureOutput");
  const X = [...state.closureSel];
  if (!X.length) { out.innerHTML = `<span class="muted">${t("res.closureHint")}</span>`; return; }
  const cl = closure(X, A.fds);
  const isKey = cl.length === A.attributes.length;
  out.innerHTML = "";
  const line = document.createElement("div");
  line.className = "closure-line";
  line.append(span("chip chip-attr", fmtSet(X)));
  line.append(span("closure-eq", "⁺ ="));
  line.append(span("closure-result", fmtSet(cl)));
  if (isKey) line.append(span("badge badge-ok", t("misc.key")));
  out.append(line);
}

/* ----------------------------- decomposition ----------------------------- */
function wireResults() {
  document.querySelectorAll("[data-dec]").forEach((b) => {
    b.addEventListener("click", () => runDecomposition(b.dataset.dec));
  });
  $("aiExplainBtn").addEventListener("click", runExplain);
}

function decompose(target) {
  const A = state.analysis;
  const rel = { name: A.name, attributes: A.attributes, fds: A.fds, mvds: A.mvds };
  if (target === "3nf") return synthesize3NF(rel);
  if (target === "bcnf") return bcnfDecompose(rel);
  if (target === "4nf") return fourNFDecompose(rel);
}
function runDecomposition(target) {
  if (!state.analysis) return;
  const result = decompose(target);
  renderDecomposition($("decOutput"), result, t);
  // make it available in the ER source dropdown
  state[`dec_${target}`] = result;
  buildErSourceSelect();
}

/* ----------------------------- relational -------------------------------- */
function renderRelational() {
  const c = $("relationalView");
  if (!state.analysis) { c.innerHTML = `<p class="muted">${t("res.empty")}</p>`; return; }
  renderRelationalModel(c, state.analysis, t);
}

/* -------------------------------- ER ------------------------------------- */
function buildErSourceSelect() {
  const sel = $("erSource");
  if (!sel) return;
  const cur = sel.value || state.erSource;
  sel.innerHTML = "";
  const opts = [["original", t("misc.original")]];
  if (state.dec_3nf) opts.push(["3nf", "3NF"]);
  if (state.dec_bcnf) opts.push(["bcnf", "BCNF"]);
  if (state.dec_4nf) opts.push(["4nf", "4NF"]);
  opts.forEach(([v, label]) => {
    const o = document.createElement("option");
    o.value = v; o.textContent = label;
    sel.append(o);
  });
  sel.value = opts.some((o) => o[0] === cur) ? cur : "original";
  state.erSource = sel.value;
  sel.onchange = () => { state.erSource = sel.value; renderErCurrent(); };
}

function toERRelations(relations) {
  return relations.map((r) => {
    const keys = candidateKeys(uniqueSorted(r.attributes), r.fds || []);
    const keyAttrs = new Set();
    keys.forEach((k) => k.forEach((a) => keyAttrs.add(a)));
    return { name: r.name, attributes: r.attributes, keyAttrs: [...keyAttrs] };
  });
}

function renderErCurrent() {
  const c = $("erView");
  if (!state.analysis) { c.innerHTML = `<p class="muted">${t("res.empty")}</p>`; return; }
  let relations;
  const src = state.erSource;
  if (src !== "original" && state[`dec_${src}`]) {
    relations = toERRelations(state[`dec_${src}`].relations);
  } else {
    const A = state.analysis;
    const keyAttrs = new Set(); A.keys.forEach((k) => k.forEach((a) => keyAttrs.add(a)));
    relations = [{ name: A.name, attributes: A.attributes, keyAttrs: [...keyAttrs] }];
  }
  const svg = renderER(c, relations, t);
  state.lastSVG = svg;
}

/* --------------------------------- 3D ------------------------------------ */
function ensureGraph() {
  if (!state.graph) {
    state.graph = createGraph3D($("space3d"));
    $("rotateToggle").addEventListener("change", (e) => state.graph.setAutoRotate(e.target.checked));
    $("resetView").addEventListener("click", () => state.graph.resetView());
  }
  if (state.analysis) renderGraph();
  state.graph.resize();
}
function renderGraph() {
  if (!state.graph || !state.analysis) return;
  state.graph.render(state.analysis, {
    t, theme: state.theme, mode: state.analysis.mvds.length ? "all" : "fd", colors: themeColors(),
  });
  const rotate = $("rotateToggle");
  rotate.checked = !state.reduceMotion;
  state.graph.setAutoRotate(rotate.checked);
}

/* -------------------------------- steps ---------------------------------- */
function rebuildSteps() {
  if (!state.analysis) { state.steps = []; return; }
  state.steps = buildSteps(state.analysis, t);
  state.stepIndex = 0;
  renderStep();
}
function wireSteps() {
  $("stepPrev").addEventListener("click", () => { stopAuto(); gotoStep(state.stepIndex - 1); });
  $("stepNext").addEventListener("click", () => { stopAuto(); gotoStep(state.stepIndex + 1); });
  $("stepPlay").addEventListener("click", toggleAuto);
}
function gotoStep(i) {
  if (!state.steps.length) return;
  state.stepIndex = Math.max(0, Math.min(i, state.steps.length - 1));
  renderStep();
}
function renderStep() {
  const stage = $("stepStage");
  const controls = $("stepControls");
  if (!state.steps.length) {
    stage.innerHTML = `<p class="muted">${t("steps.empty")}</p>`;
    controls.hidden = true;
    $("stepCounter").textContent = "";
    $("stepProgressBar").style.width = "0%";
    return;
  }
  controls.hidden = false;
  const step = state.steps[state.stepIndex];
  stage.innerHTML = "";
  const h = document.createElement("h3");
  h.className = "step-title";
  h.textContent = `${state.stepIndex + 1}. ${step.title}`;
  stage.append(h);
  const body = document.createElement("div");
  body.className = "step-body anim-in";
  body.append(step.build());
  stage.append(body);
  $("stepCounter").textContent = `${state.stepIndex + 1} ${t("steps.of")} ${state.steps.length}`;
  $("stepProgressBar").style.width = `${((state.stepIndex + 1) / state.steps.length) * 100}%`;
}
function toggleAuto() {
  if (state.stepTimer) stopAuto();
  else {
    $("stepPlay").textContent = t("steps.pause");
    state.stepTimer = setInterval(() => {
      if (state.stepIndex >= state.steps.length - 1) { stopAuto(); return; }
      gotoStep(state.stepIndex + 1);
    }, 2600);
  }
}
function stopAuto() {
  if (state.stepTimer) { clearInterval(state.stepTimer); state.stepTimer = null; }
  $("stepPlay").textContent = t("steps.play");
}

/* -------------------------------- image ---------------------------------- */
function wireImage() {
  const dz = $("dropzone"), file = $("imgFile");
  dz.addEventListener("click", () => file.click());
  dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") file.click(); });
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("drag"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("drag"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault(); dz.classList.remove("drag");
    if (e.dataTransfer.files[0]) loadImage(e.dataTransfer.files[0]);
  });
  file.addEventListener("change", () => { if (file.files[0]) loadImage(file.files[0]); });
  $("ocrBtn").addEventListener("click", runOcr);
}
let currentImageDataUrl = null;
function loadImage(f) {
  const reader = new FileReader();
  reader.onload = () => {
    currentImageDataUrl = reader.result;
    const img = $("imgPreview");
    img.src = reader.result; img.hidden = false;
    $("ocrBtn").disabled = false;
  };
  reader.readAsDataURL(f);
}
async function runOcr() {
  if (!currentImageDataUrl) return;
  const btn = $("ocrBtn");
  const prog = $("ocrProgress"), bar = $("ocrBar");
  btn.disabled = true; btn.textContent = t("image.ocrRunning"); prog.hidden = false;
  try {
    const text = await AI.recognizeImage(currentImageDataUrl, "rus+eng+deu", (p) => { bar.style.width = Math.round(p * 100) + "%"; });
    if (text) {
      switchToTextTab(text);
      runAnalyzeFromText();   // symbolic parse, with free GPT fallback for prose
      toast("OCR ✓");
    } else toast(t("err.ocr"));
  } catch (e) {
    toast(t("err.ocr") + ": " + (e.message || e));
  } finally {
    btn.disabled = false; btn.textContent = t("image.ocr"); prog.hidden = true; bar.style.width = "0%";
  }
}
function switchToTextTab(text) {
  $("fdInput").value = text;
  document.querySelector('#inputTabs .seg-btn[data-itab="text"]').click();
}

/* ---------------------------------- AI ----------------------------------- */
function wireAi() {
  $("aiSmartBtn").addEventListener("click", runSmart);
  $("aiUnderstandBtn").addEventListener("click", runUnderstand);
  refreshAiKeyHint();
}
function refreshAiKeyHint() {
  // the free local GPT always works; the Claude "deep parse" button only when a key is set
  $("aiUnderstandBtn").hidden = !AI.hasKey();
}

/**
 * Free relationship extraction: instant offline analyzer first; if that finds
 * nothing, the free keyless online AI (when enabled). Always gives feedback.
 */
async function runSmart() {
  const text = $("aiInput").value.trim() || $("fdInput").value.trim();
  if (!text) { toast(t("warn.no-dependencies")); return; }
  const name = $("relName").value.trim() || "R";
  const status = $("aiStatus");
  const hasArrows = /[→↠]|->|=>/.test(text);

  const local = extractRelation(text, name);

  // Symbolic input, or online disabled → offline analyzer only.
  if (hasArrows || !AI.freeAIEnabled()) {
    if (local.fds.length) { setStatus(status, "ok", "✓ " + t("gpt.local")); useExtracted(local); }
    else { showDetected(local); setStatus(status, "err", t("gpt.none")); }
    return;
  }

  // Prose + free online AI on → the online LLM is the primary brain; offline is
  // an instant preview and the fallback if the service can't be reached.
  if (local.entities.length || local.fds.length) showDetected(local);
  setStatus(status, "loading", t("gpt.online"));
  const btn = $("aiSmartBtn"); btn.disabled = true;
  try {
    const rel = await AI.freeUnderstand(text);
    if (rel.fds.length) { setStatus(status, "ok", "✓ " + t("gpt.onlineOk")); useExtracted(rel); return; }
    if (local.fds.length) { setStatus(status, "ok", "✓ " + t("gpt.local")); useExtracted(local); return; }
    showDetected(local); setStatus(status, "err", t("gpt.none"));
  } catch {
    if (local.fds.length) { setStatus(status, "warn", "⚠ " + t("gpt.onlineUsedOffline")); useExtracted(local); return; }
    showDetected(local); setStatus(status, "err", t("gpt.onlineFail"));
  } finally { btn.disabled = false; }
}

function useExtracted(r) {
  showDetected(r);
  applyRelationToInputs(r);
  runAnalysis(relToParsed(r));
}
function setStatus(box, cls, text) { box.hidden = false; box.className = "ai-status " + cls; box.textContent = text; }

function showDetected(r) {
  const entities = r.entities || r.attributes || [];
  const relations = r.relations || (r.fds || []).map((f) => `${f.lhs.join(", ")} → ${f.rhs.join(", ")}`);
  const box = $("detected");
  box.hidden = false; box.innerHTML = "";
  box.append(el("div", "detected-head", t("gpt.detected")));
  const er = el("div", "detected-row");
  er.append(el("span", "detected-label", t("gpt.entities")));
  const ec = el("div", "chips");
  if (entities.length) entities.forEach((a) => ec.append(el("span", "chip chip-attr", a)));
  else ec.append(el("span", "muted", "∅"));
  er.append(ec); box.append(er);
  const rr = el("div", "detected-row");
  rr.append(el("span", "detected-label", t("gpt.relations")));
  const rc = el("div", "fd-list");
  if (relations.length) relations.forEach((s) => rc.append(el("span", "fd-pill", s)));
  else rc.append(el("span", "muted", t("gpt.none")));
  rr.append(rc); box.append(rr);
}

function applyRelationToInputs(rel) {
  $("relName").value = rel.name || "R";
  $("fdInput").value = relationToText(rel);
}
async function runUnderstand() {
  if (!AI.hasKey()) { refreshAiKeyHint(); showPanel("settings"); return; }
  const text = $("aiInput").value.trim() || $("fdInput").value.trim();
  if (!text && !currentImageDataUrl) { toast(t("warn.no-dependencies")); return; }
  const status = $("aiStatus");
  status.hidden = false; status.className = "ai-status loading"; status.textContent = t("ai.running");
  const btn = $("aiUnderstandBtn"); btn.disabled = true;
  try {
    const rel = text ? await AI.understandText(text) : await AI.understandImage(currentImageDataUrl);
    status.className = "ai-status ok"; status.textContent = "✓ " + relationToText(rel).split("\n")[0];
    applyRelationToInputs(rel);
    runAnalysis({ name: rel.name || "R", attributes: rel.attributes, fds: rel.fds, mvds: rel.mvds, warnings: [] });
  } catch (e) {
    status.className = "ai-status err"; status.textContent = t("err.ai") + ": " + (e.message || e);
  } finally { btn.disabled = false; }
}
async function runExplain() {
  if (!state.analysis) return;
  if (!AI.hasKey()) { showPanel("settings"); return; }
  const box = $("aiExplain"); box.hidden = false; box.className = "ai-explain loading"; box.textContent = t("ai.explaining");
  try {
    const text = await AI.explainSolution(state.analysis, state.lang);
    box.className = "ai-explain"; box.innerHTML = markdownish(text);
  } catch (e) {
    box.className = "ai-explain err"; box.textContent = t("err.ai") + ": " + (e.message || e);
  }
}
function markdownish(s) {
  return s
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\n{2,}/g, "</p><p>")
    .replace(/\n/g, "<br>")
    .replace(/^/, "<p>").replace(/$/, "</p>");
}

/* ------------------------------- settings -------------------------------- */
function wireSettings() {
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.addEventListener("click", () => applyTheme(b.dataset.themeSet)));
  $("reduceMotion").checked = state.reduceMotion;
  $("reduceMotion").addEventListener("change", (e) => {
    state.reduceMotion = e.target.checked;
    localStorage.setItem("norma.reduce", state.reduceMotion ? "1" : "0");
    document.body.classList.toggle("reduce-motion", state.reduceMotion);
    if (state.graph) state.graph.setAutoRotate(!state.reduceMotion && $("rotateToggle").checked);
  });
  $("freeAi").addEventListener("change", (e) => { AI.saveSettings({ freeAI: e.target.checked }); flashSaved(); });
  $("saveAi").addEventListener("click", () => {
    AI.saveSettings({ apiKey: $("apiKey").value.trim(), model: $("aiModel").value });
    flashSaved(); refreshAiKeyHint();
  });
  $("clearAi").addEventListener("click", () => { AI.clearKey(); $("apiKey").value = ""; refreshAiKeyHint(); flashSaved(); });
}
function loadAiSettings() {
  const s = AI.getSettings();
  $("apiKey").value = s.apiKey || "";
  if ($("aiModel")) $("aiModel").value = s.model || "claude-opus-4-8";
  if ($("freeAi")) $("freeAi").checked = s.freeAI !== false;
}
function flashSaved() {
  const f = $("savedFlag"); f.hidden = false;
  setTimeout(() => { f.hidden = true; }, 1600);
}

/* -------------------------------- topbar --------------------------------- */
function wireTopbar() {
  document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));
  $("themeToggle").addEventListener("click", () => applyTheme(state.theme === "night" ? "day" : "night"));
}

/* ------------------------------- builders -------------------------------- */
function buildExamplesMenu() {
  const menu = $("examplesMenu");
  menu.innerHTML = "";
  EX.forEach((ex) => {
    const b = document.createElement("button");
    b.className = "dropdown-item";
    b.textContent = ex.label[state.lang] || ex.label.en;
    b.addEventListener("click", () => {
      $("relName").value = ex.name;
      $("fdInput").value = ex.text;
      menu.classList.remove("open");
      const parsed = parseProblem(ex.text); parsed.name = ex.name;
      showParsed(parsed); runAnalysis(parsed);
    });
    menu.append(b);
  });
  const btn = $("examplesBtn");
  btn.onclick = (e) => { e.stopPropagation(); menu.classList.toggle("open"); };
  document.addEventListener("click", () => menu.classList.remove("open"));
}

function buildModelSelect() {
  const sel = $("aiModel");
  if (!sel) return;
  sel.innerHTML = "";
  AI.AI_MODELS.forEach((m) => {
    const o = document.createElement("option");
    o.value = m.id; o.textContent = m.label;
    sel.append(o);
  });
}

function buildLearn() {
  const grid = $("learnGrid");
  if (!grid) return;
  grid.innerHTML = "";
  ["1NF", "2NF", "3NF", "BCNF", "4NF", "5NF"].forEach((nf) => {
    const data = NF_THEORY[nf][state.lang] || NF_THEORY[nf].en;
    const card = document.createElement("div");
    card.className = "learn-card";
    card.innerHTML = `
      <div class="learn-badge">${nf}</div>
      <h3>${escapeHtml(data.name)}</h3>
      <p class="learn-def"><strong>${escapeHtml(t("learn.def"))}:</strong> ${escapeHtml(data.def)}</p>
      <p class="learn-ex"><strong>${escapeHtml(t("learn.example"))}:</strong> ${escapeHtml(data.ex)}</p>`;
    grid.append(card);
  });
}

function wireErDownload() {
  $("erDownload").addEventListener("click", () => {
    if (!state.lastSVG) return;
    const blob = new Blob([svgToString(state.lastSVG)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${state.analysis ? state.analysis.name : "relation"}-er.svg`;
    a.click(); URL.revokeObjectURL(url);
  });
}
wireErDownloadDeferred();
function wireErDownloadDeferred() {
  if ($("erDownload")) wireErDownload();
}

/* -------------------------------- toast ---------------------------------- */
let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg; el.hidden = false; el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove("show"); setTimeout(() => (el.hidden = true), 300); }, 3200);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ------------------------------- examples -------------------------------- */
function examples() {
  return [
    {
      name: "R",
      label: { ru: "Транзитивная цепочка (3НФ)", en: "Transitive chain (3NF)", de: "Transitive Kette (3NF)" },
      text: "R(A, B, C, D)\nA → B\nB → C\nC → D",
    },
    {
      name: "R",
      label: { ru: "Частичная зависимость (2НФ)", en: "Partial dependency (2NF)", de: "Partielle Abhängigkeit (2NF)" },
      text: "R(A, B, C, D)\nA, B → C\nA → D",
    },
    {
      name: "R",
      label: { ru: "Нарушение НФБК", en: "BCNF violation", de: "BCNF-Verletzung" },
      text: "R(A, B, C)\nA, B → C\nC → B",
    },
    {
      name: "R",
      label: { ru: "Несколько ключей", en: "Multiple candidate keys", de: "Mehrere Schlüssel" },
      text: "R(A, B, C, D, E)\nA → B, C\nC, D → E\nB → D\nE → A",
    },
    {
      name: "Enroll",
      label: { ru: "Именованные атрибуты", en: "Named attributes", de: "Benannte Attribute" },
      text: "Enroll(StudentID, Course, Grade, Instructor, Dept)\nStudentID, Course → Grade\nCourse → Instructor\nInstructor → Dept",
    },
    {
      name: "R",
      label: { ru: "Многозначная зависимость (4НФ)", en: "Multivalued dependency (4NF)", de: "Mehrwertige Abhängigkeit (4NF)" },
      text: "R(Emp, Skill, Project)\nEmp ↠ Skill\nEmp ↠ Project",
    },
  ];
}
