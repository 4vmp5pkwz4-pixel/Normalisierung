/*
 * nlu.js — Free, offline natural-language understanding for database tasks.
 *
 * No API key, no registration, no network: a rule-based multilingual (RU/EN/DE)
 * extractor that reads a problem stated in prose and recovers the relation —
 * entities/attributes, functional dependencies and declared keys — which then
 * drives the same engine that powers normalization and every diagram.
 *
 * It is heuristic, not a neural model: it recognizes the standard ways FDs and
 * keys are phrased in textbooks. The result is always shown for the user to
 * confirm or edit, and the optional Claude path remains for unusual prose.
 */

const STOP = new Set([
  // articles / determiners
  "the", "a", "an", "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "eines",
  // pronouns / possessives
  "its", "his", "her", "their", "our", "your", "sein", "seine", "seinen", "ihr", "ihre", "ihren", "dessen", "deren",
  "его", "её", "ее", "их", "свой", "своя", "своё", "свои",
  // fillers
  "value", "values", "attribute", "attributes", "field", "fields", "data", "information",
  "значение", "значения", "атрибут", "атрибута", "атрибуты", "поле", "данные",
  "wert", "werte", "attributwert", "feld", "felder", "daten",
  // number / quantity words left over from patterns
  "one", "single", "exactly", "only", "at", "most", "ровно", "только", "единственный", "единственное",
  "genau", "nur", "ein", "einzige", "einzigen", "ab", "durch", "von", "zu", "of", "to", "for",
]);

/* cue verbs that mean "left determines right" */
const FWD = [
  "uniquely identifies", "uniquely identify", "functionally determines", "functionally determine",
  "determines", "determine", "identifies", "identify", "defines", "define", "fixes", "fix",
  "однозначно определяет", "однозначно определяют", "определяет", "определяют", "задаёт", "задают",
  "задает", "идентифицирует", "идентифицируют",
  "bestimmt eindeutig", "bestimmen eindeutig", "bestimmt", "bestimmen", "identifiziert", "identifizieren",
  "legt fest", "definiert", "ergibt",
];
/* cue phrases that mean "left is determined by right" (FD is reversed) */
const REV = [
  "is determined by", "are determined by", "is identified by", "are identified by",
  "depends on", "depend on", "depends only on", "is functionally dependent on",
  "зависит от", "зависят от", "определяется", "определяются", "идентифицируется",
  "hängt ab von", "hängt von", "abhängig von", "wird bestimmt durch", "werden bestimmt durch", "bestimmt durch",
];

/* key declaration patterns, capturing group = the key attribute phrase */
const KEY_RE = [
  /\b(?:the\s+)?(?:primary\s+key|candidate\s+key|key)\b\s*(?:is|:|=|—|-)\s*([^.,;]+)/iu,
  /([^.,;]+?)\s+(?:is|are)\s+(?:the\s+)?(?:primary\s+|candidate\s+)?keys?\b/iu,
  /(?:первичный\s+ключ|потенциальный\s+ключ|ключ)\s*(?:—|-|:|=|это|является)\s*([^.,;]+)/iu,
  /([^.,;]+?)\s*(?:—|–|-|:)\s*(?:первичный\s+|потенциальный\s+)?ключ(?![\p{L}])/iu,
  /([^.,;]+?)\s+являе(?:тся|ются)\s+(?:первичным\s+|потенциальным\s+)?ключ(?:ом|ами)(?![\p{L}])/iu,
  /(?:der\s+|das\s+)?(?:Primärschlüssel|Schlüsselkandidat|Schlüssel)\s*(?:ist|:|=|—|-)\s*([^.,;]+)/iu,
  /([^.,;]+?)\s+ist\s+(?:der\s+|das\s+)?(?:Primär|Kandidaten)?[Ss]chlüssel\b/iu,
];

/* "each X has one Y"  →  X → Y */
const EACH_ONE = [
  /(?:each|every|a|an|per)\s+(.+?)\s+(?:has|have|is assigned|is given|gets|receives|belongs to|is in|is part of|reports to)\s+(?:exactly\s+|only\s+|at most\s+)?(?:one|a|an|a single)\s+(.+?)(?:[.,;]|$)/iu,
  /(?:каждый|каждая|каждое|каждому|у каждого|у каждой)\s+(.+?)\s+(?:имеет|есть|соответствует|относится к|принадлежит|закреплён за|закреплен за|входит в|работает в|работает на|числится в|состоит в|обслуживается)\s+(?:ровно\s+|только\s+)?(?:один|одна|одно|одного|одну|одном|одному|одной|одним|одною)\s+(.+?)(?:[.,;]|$)/iu,
  /(?:jeder|jede|jedes|jedem|pro)\s+(.+?)\s+(?:hat|besitzt|gehört zu|ist in)\s+(?:genau\s+|nur\s+)?(?:ein|eine|einen|einem|einer)\s+(.+?)(?:[.,;]|$)/iu,
];
/* "one A has many B"  →  B → A */
const ONE_MANY = [
  /(?:one|a|an|each|every)\s+(.+?)\s+(?:has|have|can have|may have|contains)\s+(?:many|multiple|several|zero or more)\s+(.+?)(?:[.,;]|$)/iu,
  /(?:один|одна|одно|у одного|каждый)\s+(.+?)\s+(?:имеет|может иметь|содержит|включает)\s+(?:много|несколько|многие)\s+(.+?)(?:[.,;]|$)/iu,
  /(?:ein|eine|jeder|jede|jedes)\s+(.+?)\s+(?:hat|enthält|besitzt|umfasst|besteht aus)\s+(?:viele|mehrere|beliebig viele|n)\s+(.+?)(?:[.,;]|$)/iu,
];
/* "each/every X is assigned to one Y" (DE: ...ist einer Y zugeordnet)  →  X → Y */
const ASSIGNED_ONE = [
  /(?:jeder|jede|jedes)\s+(.+?)\s+ist\s+(?:genau\s+)?(?:einem|einer|einen|ein|eine)\s+(.+?)\s+zugeordnet/iu,
  /(?:each|every)\s+(.+?)\s+is\s+assigned\s+to\s+(?:exactly\s+)?(?:one|a|an)\s+(.+?)(?:[.,;]|$)/iu,
  /(?:каждый|каждая|каждое)\s+(.+?)\s+(?:закреплён|закреплен|назначен[аоы]?|привязан[аоы]?)\s+(?:за|к)\s+(?:одному|одной|одним)\s+(.+?)(?:[.,;]|$)/iu,
];
/* explicit cardinality notation:  X 1:n Y   X n:1 Y   X 1:1 Y   X n:m Y */
const CARD_RE = /([\p{L}][\p{L}\p{N} _-]*?)\s*(1\s*:\s*n|1\s*:\s*\*|1\s*:\s*m|n\s*:\s*1|m\s*:\s*1|\*\s*:\s*1|1\s*:\s*1|n\s*:\s*m|m\s*:\s*n)\s*([\p{L}][\p{L}\p{N} _-]*)/iu;

export function extractRelation(text, name = "R") {
  const fds = [];
  const keyGroups = [];
  const entitySet = new Set();
  const seen = new Set();

  for (const statement of splitStatements(text)) {
    const s = statement.trim();
    if (!s) continue;

    // 1) declared key
    let handled = false;
    for (const re of KEY_RE) {
      const m = re.exec(s);
      if (m && m[1]) {
        const attrs = operandToAttributes(m[1]);
        if (attrs.length) { keyGroups.push(attrs); attrs.forEach((a) => entitySet.add(a)); handled = true; break; }
      }
    }
    if (handled) continue;

    // 2) explicit determinative cue (forward / reverse)
    const fwd = earliestCue(s, FWD);
    const rev = earliestCue(s, REV);
    let chosen = null, reversed = false;
    if (fwd && (!rev || fwd.index <= rev.index)) chosen = fwd;
    else if (rev) { chosen = rev; reversed = true; }
    if (chosen) {
      const left = operandToAttributes(s.slice(0, chosen.index));
      const right = operandToAttributes(s.slice(chosen.index + chosen.length));
      const lhs = reversed ? right : left;
      const rhs = reversed ? left : right;
      addFD(lhs, rhs);
      continue;
    }

    // 3) explicit cardinality notation (Abteilung 1:n Mitarbeiter)
    const cm = CARD_RE.exec(s);
    if (cm) {
      const x = operandToAttributes(cm[1]);
      const y = operandToAttributes(cm[3]);
      const card = cm[2].replace(/\s+/g, "").toLowerCase();
      if (x.length && y.length) {
        if (/^1:(n|m|\*)$/.test(card)) { addFD(y, x); continue; }        // one X ↔ many Y → Y→X
        if (/^(n|m|\*):1$/.test(card)) { addFD(x, y); continue; }        // many X ↔ one Y → X→Y
        if (card === "1:1") { addFD(x, y); addFD(y, x); continue; }      // 1:1 → both ways
        if (/^(n:m|m:n)$/.test(card)) continue;                          // associative → no FD
      }
    }

    // 4) cardinality phrasings
    if (matchCard(s, ONE_MANY, true)) continue;     // one A has many B → B→A
    if (matchCard(s, ASSIGNED_ONE, false)) continue; // each X is assigned to one Y → X→Y
    if (matchCard(s, EACH_ONE, false)) continue;     // each X has one Y → X→Y
  }

  // Fold inflected / singular-plural variants (Отдел↔Отделе, Order↔Orders) onto a
  // shortest common-prefix base so case endings don't split one attribute in two.
  const allNames = new Set(entitySet);
  fds.forEach((f) => { f.lhs.forEach((a) => allNames.add(a)); f.rhs.forEach((a) => allNames.add(a)); });
  keyGroups.forEach((g) => g.forEach((a) => allNames.add(a)));
  const canon = buildCanon([...allNames]);
  const map = (a) => canon[a] || a;

  let outFds = [];
  for (const f of fds) {
    const lhs = uniq(f.lhs.map(map));
    const rhs = uniq(f.rhs.map(map)).filter((a) => !lhs.includes(a));
    if (lhs.length && rhs.length) outFds.push({ lhs, rhs });
  }
  const groups = keyGroups.map((g) => uniq(g.map(map)));

  // resolve declared keys: a key determines all other attributes
  const universe = new Set([...allNames].map(map));
  for (const g of groups) {
    const others = [...universe].filter((a) => !g.includes(a));
    if (others.length) outFds.push({ lhs: g, rhs: others });
  }
  outFds = dedupe(outFds);

  const attributes = [...universe].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return {
    name,
    attributes,
    fds: outFds,
    mvds: [],
    entities: attributes,
    relations: outFds.map((f) => `${f.lhs.join(", ")} → ${f.rhs.join(", ")}`),
    keys: groups,
  };

  function addFD(lhs, rhs) {
    const L = uniq(lhs), R = uniq(rhs).filter((a) => !L.includes(a));
    if (!L.length || !R.length) return;
    L.forEach((a) => entitySet.add(a)); R.forEach((a) => entitySet.add(a));
    const k = L.join(",") + "=>" + R.join(",");
    if (seen.has(k)) return;
    seen.add(k);
    fds.push({ lhs: L, rhs: R });
  }
  function matchCard(s, list, reversedPair) {
    for (const re of list) {
      const m = re.exec(s);
      if (m && m[1] && m[2]) {
        const a = operandToAttributes(m[1]);
        const b = operandToAttributes(m[2]);
        if (a.length && b.length) {
          if (reversedPair) addFD(b, a); else addFD(a, b);
          return true;
        }
      }
    }
    return false;
  }
}

/* split text into single-relation statements without breaking operand lists */
function splitStatements(text) {
  return String(text)
    .replace(/\r/g, "\n")
    .split(/[.;\n]+|,\s+(?:and|und|и)\s+/iu)
    .map((s) => s.trim())
    .filter(Boolean);
}

/* find the earliest occurrence of any cue phrase as a whole word; null if none */
function earliestCue(statement, cues) {
  let best = null;
  const lower = statement.toLowerCase();
  for (const cue of cues) {
    let from = 0, idx;
    while ((idx = lower.indexOf(cue, from)) !== -1) {
      const before = idx === 0 ? "" : statement[idx - 1];
      const after = statement[idx + cue.length] || "";
      if (!isLetter(before) && !isLetter(after)) {
        if (!best || idx < best.index) best = { index: idx, length: cue.length, cue };
        break;
      }
      from = idx + cue.length;
    }
  }
  return best;
}
function isLetter(ch) { return ch && /[\p{L}\p{N}]/u.test(ch); }

/* turn a captured phrase into one or more attribute names */
function operandToAttributes(phrase) {
  if (!phrase) return [];
  let s = phrase.replace(/[()"'`«»]/g, " ").replace(/[.,;:]+$/g, "").trim();
  // Split on commas/&// and the words and/und/и. The conjunction words require
  // surrounding whitespace as their boundary (JS \b is ASCII-only and fails on
  // Cyrillic), which also keeps this lookbehind-free for older iOS Safari.
  const parts = s.split(/\s*,\s*|\s*&\s*|\s*\/\s*|\s+(?:and|und|и)\s+/iu);
  const out = [];
  for (const part of parts) {
    const words = part.split(/\s+/).filter(Boolean);
    const kept = [];
    for (const w of words) {
      const bare = w.replace(/[^\p{L}\p{N}]/gu, "");
      if (!bare) continue;
      if (STOP.has(bare.toLowerCase())) continue;
      kept.push(bare);
    }
    if (!kept.length || kept.length > 4) continue;
    const name = kept.map(cap).join("");
    if (name.length >= 2 && name.length <= 40) out.push(name);
  }
  return uniq(out);
}
/**
 * Map each name to a canonical base: when a shorter name (≥4 chars) is a prefix
 * of a longer one and they differ by ≤2 trailing characters, the longer folds
 * onto the shorter. Conservative enough to merge inflections/plurals without
 * merging genuinely different attributes ("Product" vs "Production" differ by 3).
 */
function buildCanon(list) {
  const canon = {};
  list.forEach((a) => (canon[a] = a));
  const byLen = [...list].sort((x, y) => x.length - y.length || x.localeCompare(y));
  for (const shortA of byLen) {
    for (const longB of byLen) {
      if (longB === shortA || canon[longB] !== longB) continue;
      if (longB.length > shortA.length && shortA.length >= 4 &&
          longB.length - shortA.length <= 2 &&
          longB.toLowerCase().startsWith(shortA.toLowerCase())) {
        canon[longB] = canon[shortA];
      }
    }
  }
  return canon;
}
function cap(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
function uniq(a) { return [...new Set(a)]; }
function dedupe(fds) {
  const seen = new Set(); const out = [];
  for (const f of fds) {
    const k = [...f.lhs].sort().join(",") + "=>" + [...f.rhs].sort().join(",");
    if (!seen.has(k)) { seen.add(k); out.push(f); }
  }
  return out;
}
