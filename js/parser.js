/*
 * parser.js — Turn free-form text (typed, pasted, or OCR'd) into a relation.
 *
 * FD notation is essentially language-independent, so the parser is liberal:
 * many arrow glyphs, brace/parenthesis grouping, comma/space separated
 * attributes, and RU/EN/DE keyword stripping ("Relation", "gegeben", "дано"…).
 *
 * The hard part is tokenizing a determinant like "AB". Under the single-letter
 * convention that dominates textbooks, "AB" means {A,B}; but "StudentID" is one
 * attribute. We resolve this in two passes: first learn the attribute alphabet
 * (from an explicit R(...) declaration when present, otherwise inferred), then
 * tokenize every dependency side against that alphabet.
 */

const FD_ARROWS = ["-->", "->", "→", "⟶", "⇒", "=>", "➜", "⇨"];
const MVD_ARROWS = ["->>", "→→", "↠", "⇉", "->->"];

// keyword words (RU/EN/DE) that students paste around the real schema.
// Matched token-wise (JS \b is ASCII-only and breaks on Cyrillic).
const KEYWORDS = new Set([
  "relation", "relación", "schema", "tabelle", "table", "gegeben", "given",
  "дано", "задание", "aufgabe", "task", "attribute", "attributes", "attributen",
  "атрибуты", "funktionale", "funktional", "abhängigkeiten", "dependencies",
  "зависимости", "функциональные", "fd", "fds", "mvd", "mvds", "let", "sei", "seien",
]);

function cleanLine(original) {
  let parts = original.trim().split(/\s+/);
  let i = 0;
  while (i < parts.length) {
    const norm = parts[i].toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (KEYWORDS.has(norm)) i++; else break;
  }
  let line = parts.slice(i).join(" ").trim();
  // strip a generic leading "Label:" (only when no arrow precedes the colon)
  line = line.replace(/^[\p{L}\p{N}][\p{L}\p{N} ]{0,29}:\s+/u, "");
  return line.replace(/^[\s:.–—\-]+/, "").trim();
}

export function parseProblem(text) {
  const warnings = [];
  if (!text || !text.trim()) return { name: "R", attributes: [], fds: [], mvds: [], warnings: ["empty"] };

  const lines = text.replace(/\r/g, "\n").split(/\n|;|•/).map((l) => l.trim()).filter(Boolean);

  let name = "R";
  const declaredAttrs = [];
  const rawFDs = [];   // { lhsRaw, rhsRaw }
  const rawMVDs = [];
  const bareLines = [];

  for (const original of lines) {
    const line = cleanLine(original);
    if (!line) continue;

    const decl = matchDeclaration(line);
    if (decl) {
      if (decl.name) name = decl.name;
      declaredAttrs.push(...decl.attrs);
      continue;
    }
    const mvdArrow = MVD_ARROWS.find((a) => line.includes(a));
    if (mvdArrow) {
      const i = line.indexOf(mvdArrow);
      rawMVDs.push({ lhsRaw: line.slice(0, i), rhsRaw: line.slice(i + mvdArrow.length) });
      continue;
    }
    const fdArrow = FD_ARROWS.find((a) => line.includes(a));
    if (fdArrow) {
      const i = line.indexOf(fdArrow);
      rawFDs.push({ lhsRaw: line.slice(0, i), rhsRaw: line.slice(i + fdArrow.length) });
      continue;
    }
    // Only treat an arrow-less line as an attribute list when it clearly is one:
    // it has commas, or every whitespace token is a single letter (A B C D).
    const wsTokens = line.split(/\s+/);
    const looksLikeAttrList = line.includes(",") || (wsTokens.length >= 1 && wsTokens.every((t) => /^[\p{L}\p{N}]$/u.test(t)));
    if (looksLikeAttrList) bareLines.push(line);
  }

  // ---- learn the attribute alphabet ----
  const depRawTokens = [];
  for (const d of [...rawFDs, ...rawMVDs]) depRawTokens.push(...rawTokens(d.lhsRaw), ...rawTokens(d.rhsRaw));
  for (const b of bareLines) depRawTokens.push(...rawTokens(b));

  let alphabet = uniq(declaredAttrs);
  let letterMode = false;
  if (!alphabet.length) {
    const allUpperLetters = depRawTokens.length > 0 && depRawTokens.every((t) => /^[A-ZА-Я]+$/u.test(t));
    const someMulti = depRawTokens.some((t) => t.length >= 2);
    letterMode = allUpperLetters && someMulti;
    if (letterMode) {
      const letters = [];
      for (const t of depRawTokens) letters.push(...t.split(""));
      alphabet = uniq(letters);
    } else {
      alphabet = uniq(depRawTokens);
    }
  }
  const alphaSorted = [...alphabet].sort((a, b) => b.length - a.length); // longest-match first

  const tok = (raw) => rawTokens(raw).flatMap((t) => segment(t, alphabet, alphaSorted, letterMode));
  const fds = dedupeDeps(rawFDs.map((d) => ({ lhs: tok(d.lhsRaw), rhs: tok(d.rhsRaw) })).filter((d) => d.lhs.length && d.rhs.length));
  const mvds = dedupeDeps(rawMVDs.map((d) => ({ lhs: tok(d.lhsRaw), rhs: tok(d.rhsRaw) })).filter((d) => d.lhs.length && d.rhs.length));

  const universe = new Set(declaredAttrs);
  for (const d of [...fds, ...mvds]) { d.lhs.forEach((a) => universe.add(a)); d.rhs.forEach((a) => universe.add(a)); }
  for (const b of bareLines) tok(b).forEach((a) => universe.add(a));
  const attributes = [...universe].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (!attributes.length) warnings.push("no-attributes");
  if (!fds.length && !mvds.length) warnings.push("no-dependencies");

  return { name, attributes, fds, mvds, warnings };
}

function matchDeclaration(line) {
  let m = line.match(/^\s*([A-Za-zА-Яа-я_][\w]*)\s*\(([^)]*)\)\s*$/u);
  if (m) {
    const attrs = rawTokens(m[2]);
    if (attrs.length) return { name: m[1], attrs };
  }
  m = line.match(/^\s*([A-Za-zА-Яа-я_][\w]*)\s*=\s*\{?([^}]*)\}?\s*$/u);
  if (m && !FD_ARROWS.some((a) => line.includes(a)) && !MVD_ARROWS.some((a) => line.includes(a))) {
    const attrs = rawTokens(m[2]);
    if (attrs.length >= 2) return { name: m[1], attrs };
  }
  return null;
}

/** Split a chunk into subtokens on explicit separators or whitespace. No alphabet splitting. */
function rawTokens(chunk) {
  let s = (chunk || "").replace(/[{}()[\]]/g, " ").trim();
  if (!s) return [];
  const parts = /[,;·]/.test(s) ? s.split(/[,;·]/) : s.split(/\s+/);
  const out = [];
  for (let p of parts) {
    p = p.trim().replace(/^[^\wА-Яа-я]+|[^\wА-Яа-я]+$/gu, "");
    if (p) out.push(p);
  }
  return out;
}

/** Resolve a single subtoken into one or more attributes using the alphabet. */
function segment(tok, alphabetSet, alphaSorted, letterMode) {
  const set = new Set(alphabetSet);
  if (set.has(tok)) return [tok];
  // greedy longest-match segmentation against known attributes ("AB"→A,B when A,B known)
  if (alphaSorted.length) {
    const seg = greedySegment(tok, alphaSorted, set);
    if (seg) return seg;
  }
  if (letterMode && /^[A-ZА-Я]{2,}$/u.test(tok)) return tok.split("");
  return [tok];
}

function greedySegment(tok, alphaSorted, set) {
  const out = [];
  let i = 0;
  while (i < tok.length) {
    let matched = null;
    for (const a of alphaSorted) {
      if (a.length && tok.startsWith(a, i)) { matched = a; break; }
    }
    if (!matched) return null;
    out.push(matched);
    i += matched.length;
  }
  return out.length ? out : null;
}

function uniq(arr) { return [...new Set(arr)]; }

function dedupeDeps(deps) {
  const seen = new Set();
  const out = [];
  for (const d of deps) {
    const lhs = uniq(d.lhs).sort();
    const rhs = uniq(d.rhs).sort();
    if (!lhs.length || !rhs.length) continue;
    const k = lhs.join(",") + "=>" + rhs.join(",");
    if (!seen.has(k)) { seen.add(k); out.push({ lhs, rhs }); }
  }
  return out;
}

/** Render a relation back to canonical text (used after AI/OCR extraction). */
export function relationToText(rel) {
  const lines = [];
  lines.push(`${rel.name || "R"}(${(rel.attributes || []).join(", ")})`);
  for (const fd of rel.fds || []) lines.push(`${fd.lhs.join(", ")} → ${fd.rhs.join(", ")}`);
  for (const m of rel.mvds || []) lines.push(`${m.lhs.join(", ")} ↠ ${m.rhs.join(", ")}`);
  return lines.join("\n");
}
