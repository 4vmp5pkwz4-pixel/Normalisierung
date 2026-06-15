/*
 * ai.js — Optional "built-in GPT": natural-language & image understanding via
 * Anthropic Claude (browser-direct), plus offline OCR via Tesseract.js.
 *
 * The app works fully without any of this — the engine and parser are local.
 * The AI is an enhancement for messy prose, photos and explanations. The user
 * supplies their own Anthropic API key; it lives only in this browser.
 */

const LS_KEY = "norma.ai.settings";
const API_URL = "https://api.anthropic.com/v1/messages";
const VERSION = "2023-06-01";

export const AI_MODELS = [
  { id: "claude-opus-4-8", label: "Claude Opus 4.8 (vision)" },
  { id: "claude-fable-5", label: "Claude Fable 5 (most capable)" },
  { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6 (fast)" },
  { id: "claude-haiku-4-5", label: "Claude Haiku 4.5 (lightweight)" },
];

export function getSettings() {
  try {
    return Object.assign({ apiKey: "", model: "claude-opus-4-8", freeAI: true }, JSON.parse(localStorage.getItem(LS_KEY) || "{}"));
  } catch {
    return { apiKey: "", model: "claude-opus-4-8", freeAI: true };
  }
}
export function saveSettings(s) {
  const cur = getSettings();
  localStorage.setItem(LS_KEY, JSON.stringify(Object.assign(cur, s)));
}
export function clearKey() {
  const s = getSettings();
  s.apiKey = "";
  localStorage.setItem(LS_KEY, JSON.stringify(s));
}
export function hasKey() {
  return !!getSettings().apiKey.trim();
}

const EXTRACT_SYSTEM =
  "You are a precise database-modeling assistant. The user gives a database task in ANY language " +
  "(Russian, English, German, …) and ANY form: prose, an ER description, cardinalities (1:n, n:m), a " +
  "list of tables, exam instructions, or a photo. Your job: recover the UNIVERSAL RELATION and its " +
  "functional dependencies so a normalizer can process it.\n" +
  "Steps: (1) identify every entity, attribute and primary key; give self-explanatory names (single " +
  "tokens, e.g. StudentId, CourseTitle). (2) Treat single uppercase letters as separate attributes " +
  "('AB' = A and B); keep multi-word names intact. (3) Derive ALL functional dependencies that hold, " +
  "INCLUDING those implied by: primary keys (key → all attributes of its table), and relationship " +
  "cardinalities — a 1:n relationship means the key on the many-side determines the key/attributes on " +
  "the one-side; 1:1 gives FDs both ways; n:m gives none. If an entity has no explicit attributes, " +
  "invent a key id for it. Put every attribute into one universal relation.\n" +
  "Respond with ONLY a JSON object, no prose, no markdown fences:\n" +
  '{"name":"R","attributes":["A","B"],"fds":[{"lhs":["A"],"rhs":["B"]}],"mvds":[{"lhs":["A"],"rhs":["B"]}]}\n' +
  "Include every attribute that appears anywhere. Use [] for mvds if there are none. If the text truly " +
  "contains no entities or dependencies, return attributes:[] and fds:[].";

/** Ask Claude to extract a relation from free text. Returns {name, attributes, fds, mvds}. */
export async function understandText(text) {
  const content = [{ type: "text", text: "Task:\n" + text }];
  const out = await callClaude({ system: EXTRACT_SYSTEM, content, maxTokens: 2048 });
  return parseRelationJSON(out);
}

/** Ask Claude to extract a relation from an image (data URL). */
export async function understandImage(dataUrl, note = "") {
  const m = /^data:(image\/[a-zA-Z+]+);base64,(.+)$/s.exec(dataUrl);
  if (!m) throw new Error("bad-image");
  const content = [
    { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } },
    { type: "text", text: "Extract the relation and dependencies from this image of a database task." + (note ? "\nHint: " + note : "") },
  ];
  const out = await callClaude({ system: EXTRACT_SYSTEM, content, maxTokens: 2048 });
  return parseRelationJSON(out);
}

/** Ask Claude to explain the normalization result in the chosen language. */
export async function explainSolution(analysis, lang) {
  const langName = { ru: "Russian", en: "English", de: "German" }[lang] || "English";
  const summary = JSON.stringify({
    relation: analysis.name,
    attributes: analysis.attributes,
    fds: analysis.fds.map((f) => `${f.lhs.join("")}->${f.rhs.join("")}`),
    candidateKeys: analysis.keys.map((k) => k.join("")),
    prime: analysis.prime,
    nonPrime: analysis.nonPrime,
    highestNormalForm: analysis.highest,
    violations: Object.fromEntries(Object.entries(analysis.nf).map(([k, v]) => [k, v.holds ? "ok" : (v.violations || []).map((x) => `${(x.determinant || []).join("")}->${x.attribute || (x.multi || []).join("")}`)])),
  });
  const sys = `You are an expert database lecturer. Explain the normalization analysis below clearly and pedagogically in ${langName}. ` +
    "Cover: the candidate keys and why, prime vs non-prime attributes, which normal forms hold and which fail (with the exact offending dependency), and how to decompose to fix the highest failing form. Use short paragraphs and the standard arrow notation. Do not invent facts beyond the data.";
  const content = [{ type: "text", text: "Analysis JSON:\n" + summary }];
  return await callClaude({ system: sys, content, maxTokens: 1800 });
}

/* -------------------- free keyless online GPT (pollinations) -------------- */
/*
 * A genuinely free, no-key, no-signup LLM via pollinations.ai (CORS-enabled).
 * Best-effort: may be slow or briefly unavailable, so callers fall back to the
 * offline analyzer. The task text is sent to that third-party service.
 */
const FREE_URL = "https://text.pollinations.ai/openai";

export function freeAIEnabled() {
  return getSettings().freeAI !== false;
}

export async function freeUnderstand(text) {
  try {
    return await freeViaPost(text);
  } catch {
    return await freeViaGet(text); // some deployments only serve the GET text endpoint
  }
}

async function freeViaPost(text) {
  const body = {
    model: "openai",
    referrer: "norma",
    private: true,
    messages: [
      { role: "system", content: EXTRACT_SYSTEM },
      { role: "user", content: "Task:\n" + text },
    ],
  };
  const resp = await withTimeout((signal) =>
    fetch(FREE_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal }), 45000);
  if (!resp.ok) throw new Error("free-api: " + resp.status);
  const ct = resp.headers.get("content-type") || "";
  let content;
  if (ct.includes("application/json")) {
    const data = await resp.json();
    content = data?.choices?.[0]?.message?.content ?? (typeof data === "string" ? data : JSON.stringify(data));
  } else {
    content = await resp.text();
  }
  if (!content) throw new Error("empty");
  return parseRelationJSON(content);
}

async function freeViaGet(text) {
  const prompt = EXTRACT_SYSTEM + "\n\nTask:\n" + text + "\n\nReturn only the JSON object.";
  const url = "https://text.pollinations.ai/" + encodeURIComponent(prompt) + "?model=openai&referrer=norma";
  const resp = await withTimeout((signal) => fetch(url, { signal }), 45000);
  if (!resp.ok) throw new Error("free-api-get: " + resp.status);
  const content = await resp.text();
  if (!content) throw new Error("empty");
  return parseRelationJSON(content);
}

function withTimeout(make, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return Promise.resolve(make(ctrl.signal)).finally(() => clearTimeout(timer));
}

/* ------------------------------ HTTP plumbing ----------------------------- */
async function callClaude({ system, content, maxTokens }) {
  const { apiKey, model } = getSettings();
  if (!apiKey) throw new Error("no-key");

  const headers = {
    "content-type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": VERSION,
    "anthropic-dangerous-direct-browser-access": "true",
  };
  const body = {
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content }],
  };
  // Fable 5: opt into a server-side fallback so a benign false-positive refusal
  // doesn't fail the request outright (per Anthropic guidance for fable-5 code).
  if (model === "claude-fable-5") {
    headers["anthropic-beta"] = "server-side-fallback-2026-06-01";
    body.fallbacks = [{ model: "claude-opus-4-8" }];
  }

  let resp;
  try {
    resp = await fetch(API_URL, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (e) {
    throw new Error("network: " + (e && e.message ? e.message : e));
  }
  if (!resp.ok) {
    let detail = resp.status + "";
    try { const j = await resp.json(); detail = (j.error && j.error.message) || detail; } catch {}
    throw new Error("api: " + detail);
  }
  const data = await resp.json();
  if (data.stop_reason === "refusal") throw new Error("refusal");
  const textBlock = (data.content || []).find((b) => b.type === "text");
  if (!textBlock) throw new Error("empty");
  return textBlock.text;
}

function parseRelationJSON(text) {
  let raw = text.trim();
  // tolerate accidental markdown fences
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fence) raw = fence[1].trim();
  // extract the first balanced { ... }
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1);
  let obj;
  try { obj = JSON.parse(raw); } catch { throw new Error("parse"); }

  const norm = (arr) => (Array.isArray(arr) ? arr : []).map((d) => ({
    lhs: toArr(d.lhs), rhs: toArr(d.rhs),
  })).filter((d) => d.lhs.length && d.rhs.length);

  const attributes = toArr(obj.attributes);
  const fds = norm(obj.fds);
  const mvds = norm(obj.mvds);
  const universe = new Set(attributes);
  for (const d of [...fds, ...mvds]) { d.lhs.forEach((a) => universe.add(a)); d.rhs.forEach((a) => universe.add(a)); }
  return {
    name: typeof obj.name === "string" && obj.name ? obj.name : "R",
    attributes: [...universe],
    fds, mvds,
  };
}
function toArr(x) {
  if (Array.isArray(x)) return x.map((s) => String(s).trim()).filter(Boolean);
  if (typeof x === "string") return x.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  return [];
}

/* -------------------------------- OCR ------------------------------------ */
let tesseractMod = null;
async function loadTesseract() {
  if (tesseractMod) return tesseractMod;
  const url = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js";
  const mod = await import(/* @vite-ignore */ url);
  tesseractMod = mod.default || mod;
  return tesseractMod;
}

/**
 * Recognize text from an image File/Blob/dataURL offline.
 * onProgress(fraction 0..1, statusString) is called during recognition.
 */
export async function recognizeImage(image, langs = "rus+eng+deu", onProgress) {
  const T = await loadTesseract();
  const logger = (m) => {
    if (onProgress && m && typeof m.progress === "number") onProgress(m.progress, m.status || "");
  };
  const res = await T.recognize(image, langs, { logger });
  return (res && res.data && res.data.text ? res.data.text : "").trim();
}
