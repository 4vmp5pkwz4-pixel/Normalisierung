/*
 * normalforms.js — Normal-form analysis (1NF–BCNF, 4NF) with violation detection.
 *
 * Each checker returns a structured verdict { holds, violations, ... } so the UI
 * can both render a yes/no badge and animate the precise reason a form fails.
 */

import {
  closure, isSuperkey, candidateKeys, primeAttributes, minimalCover,
  splitRHS, normalizeFDs, isSubset, uniqueSorted, difference, combinations,
  isTrivial, intersect, union,
} from "./core.js";

/**
 * Full relation analysis — the single entry point the app uses.
 * relation = { name, attributes: string[], fds: FD[], mvds?: MVD[] }
 */
export function analyze(relation) {
  const attributes = uniqueSorted(relation.attributes);
  const fds = normalizeFDs(relation.fds || []);
  const mvds = (relation.mvds || []).map((m) => ({ lhs: uniqueSorted(m.lhs), rhs: uniqueSorted(m.rhs) }));

  const keys = candidateKeys(attributes, fds);
  const prime = primeAttributes(keys);
  const nonPrime = difference(attributes, prime);
  const { cover } = minimalCover(fds);

  const nf1 = check1NF(relation);
  const nf2 = check2NF(attributes, fds, keys, prime, nonPrime);
  const nf3 = check3NF(attributes, fds, keys, prime);
  const bcnf = checkBCNF(attributes, fds, keys);
  const nf4 = check4NF(attributes, fds, mvds, keys);

  let highest = "—";
  if (nf1.holds) highest = "1NF";
  if (nf1.holds && nf2.holds) highest = "2NF";
  if (nf1.holds && nf2.holds && nf3.holds) highest = "3NF";
  if (nf1.holds && nf2.holds && nf3.holds && bcnf.holds) highest = "BCNF";
  if (nf1.holds && nf2.holds && nf3.holds && bcnf.holds && nf4.holds) highest = "4NF";

  return {
    name: relation.name || "R",
    attributes, fds, mvds, keys, prime, nonPrime, minimalCover: cover,
    nf: { "1NF": nf1, "2NF": nf2, "3NF": nf3, BCNF: bcnf, "4NF": nf4 },
    highest,
  };
}

/* -------------------------------- 1NF ------------------------------------ */
/*
 * 1NF is a value-level property (atomic, single-valued cells). At the schema
 * level we treat it as satisfied unless the user explicitly flags multivalued
 * / composite attributes via relation.nonAtomic.
 */
export function check1NF(relation) {
  const bad = relation.nonAtomic || [];
  return {
    holds: bad.length === 0,
    violations: bad.map((a) => ({ attribute: a })),
    note: bad.length ? "multivalued-or-composite" : "atomic-assumed",
  };
}

/* -------------------------------- 2NF ------------------------------------ */
/*
 * 2NF: in 1NF and no non-prime attribute is functionally dependent on a proper
 * subset of any candidate key (no partial dependency).
 */
export function check2NF(attributes, fds, keys, prime, nonPrime) {
  const violations = [];
  for (const key of keys) {
    if (key.length < 2) continue; // single-attribute keys cannot have proper subsets
    for (let size = 1; size < key.length; size++) {
      for (const sub of combinations(key, size)) {
        const cl = closure(sub, fds);
        for (const a of cl) {
          if (nonPrime.includes(a) && !sub.includes(a)) {
            violations.push({ determinant: uniqueSorted(sub), attribute: a, key: key.slice() });
          }
        }
      }
    }
  }
  return { holds: violations.length === 0, violations: dedupeViol(violations) };
}

/* -------------------------------- 3NF ------------------------------------ */
/*
 * 3NF: for every nontrivial FD X→A, either X is a superkey or A is prime.
 */
export function check3NF(attributes, fds, keys, prime) {
  const violations = [];
  for (const fd of splitRHS(fds)) {
    if (isTrivial(fd)) continue;
    const a = fd.rhs[0];
    const superkey = isSuperkey(fd.lhs, attributes, fds);
    const aPrime = prime.includes(a);
    if (!superkey && !aPrime) {
      violations.push({ determinant: fd.lhs.slice(), attribute: a, superkey, aPrime });
    }
  }
  return { holds: violations.length === 0, violations: dedupeViol(violations) };
}

/* -------------------------------- BCNF ----------------------------------- */
/*
 * BCNF: for every nontrivial FD X→A, X is a superkey. Stricter than 3NF.
 */
export function checkBCNF(attributes, fds, keys) {
  const violations = [];
  for (const fd of splitRHS(fds)) {
    if (isTrivial(fd)) continue;
    if (!isSuperkey(fd.lhs, attributes, fds)) {
      violations.push({ determinant: fd.lhs.slice(), attribute: fd.rhs[0] });
    }
  }
  return { holds: violations.length === 0, violations: dedupeViol(violations) };
}

/* -------------------------------- 4NF ------------------------------------ */
/*
 * 4NF: in BCNF and for every nontrivial multivalued dependency X↠Y, X is a
 * superkey. Every FD is also an MVD, so BCNF violations surface here too.
 */
export function check4NF(attributes, fds, mvds, keys) {
  const violations = [];
  for (const m of mvds) {
    const trivial = isSubset(m.rhs, new Set(m.lhs)) ||
      isSubset(attributes, new Set([...m.lhs, ...m.rhs]));
    if (trivial) continue;
    if (!isSuperkey(m.lhs, attributes, fds)) {
      violations.push({ determinant: m.lhs.slice(), multi: m.rhs.slice() });
    }
  }
  const bcnf = checkBCNF(attributes, fds, keys);
  return {
    holds: violations.length === 0 && bcnf.holds,
    violations,
    requiresBCNF: !bcnf.holds,
  };
}

/* ------------------------------- helpers --------------------------------- */
function dedupeViol(list) {
  const seen = new Set();
  const out = [];
  for (const v of list) {
    const k = JSON.stringify([v.determinant, v.attribute, v.multi]);
    if (!seen.has(k)) { seen.add(k); out.push(v); }
  }
  return out;
}
