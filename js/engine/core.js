/*
 * core.js — Foundational relational-algebra engine for functional dependencies.
 *
 * Everything here is pure (no DOM, no globals) so it can be unit-tested under Node
 * and reused by the UI, the parser, and the AI layer. Attributes are plain strings
 * (single letters like "A" or full names like "StudentID"). A functional dependency
 * is { lhs: string[], rhs: string[] }.
 */

/* ----------------------------- set utilities ----------------------------- */

export function uniqueSorted(arr) {
  return [...new Set(arr)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function isSubset(a, b) {
  const sb = b instanceof Set ? b : new Set(b);
  for (const x of a) if (!sb.has(x)) return false;
  return true;
}

export function setEq(a, b) {
  return a.length === b.length && isSubset(a, b);
}

export function union(...sets) {
  const out = [];
  for (const s of sets) out.push(...s);
  return uniqueSorted(out);
}

export function difference(a, b) {
  const sb = new Set(b);
  return a.filter((x) => !sb.has(x));
}

export function intersect(a, b) {
  const sb = new Set(b);
  return uniqueSorted(a.filter((x) => sb.has(x)));
}

/** All k-sized combinations of items (k from 1..items.length unless bounded). */
export function combinations(items, k) {
  const result = [];
  const combo = [];
  (function rec(start) {
    if (combo.length === k) {
      result.push(combo.slice());
      return;
    }
    for (let i = start; i < items.length; i++) {
      combo.push(items[i]);
      rec(i + 1);
      combo.pop();
    }
  })(0);
  return result;
}

/**
 * Display a set of attributes. Compact "AB" for the single-letter convention,
 * comma-separated "Course, StudentID" when any attribute is a multi-char name.
 */
export function fmtSet(set, sep) {
  const arr = uniqueSorted(set);
  if (sep == null) sep = arr.every((a) => a.length === 1) ? "" : ", ";
  return arr.join(sep);
}

export function fmtFD(fd, arrow = "→") {
  return `${fmtSet(fd.lhs)} ${arrow} ${fmtSet(fd.rhs)}`;
}

/* --------------------------- FD normalisation ---------------------------- */

/** Clean an FD set: dedupe attributes, drop empty/trivial parts, merge duplicates. */
export function normalizeFDs(fds) {
  const map = new Map();
  for (const fd of fds) {
    const lhs = uniqueSorted(fd.lhs);
    const rhs = uniqueSorted(fd.rhs);
    if (!lhs.length || !rhs.length) continue;
    const key = lhs.join(",");
    if (!map.has(key)) map.set(key, new Set());
    for (const a of rhs) map.get(key).add(a);
  }
  const out = [];
  for (const [key, rhsSet] of map) {
    out.push({ lhs: key.split(","), rhs: uniqueSorted([...rhsSet]) });
  }
  return out;
}

/** Decompose every FD so each has a single attribute on the RHS. */
export function splitRHS(fds) {
  const out = [];
  for (const fd of fds) for (const a of fd.rhs) out.push({ lhs: fd.lhs.slice(), rhs: [a] });
  return out;
}

/** Collect every attribute mentioned anywhere in an FD set. */
export function attributesOf(fds) {
  const s = [];
  for (const fd of fds) s.push(...fd.lhs, ...fd.rhs);
  return uniqueSorted(s);
}

/* ------------------------------- closure --------------------------------- */

/**
 * Attribute closure X⁺ under a set of FDs.
 * Returns the sorted set of all attributes functionally determined by X.
 */
export function closure(X, fds) {
  const res = new Set(X);
  let changed = true;
  while (changed) {
    changed = false;
    for (const fd of fds) {
      let lhsIn = true;
      for (const a of fd.lhs) if (!res.has(a)) { lhsIn = false; break; }
      if (!lhsIn) continue;
      for (const a of fd.rhs) if (!res.has(a)) { res.add(a); changed = true; }
    }
  }
  return uniqueSorted([...res]);
}

/**
 * Closure with a recorded derivation trail — used to animate "why" each
 * attribute was added. Returns { result, steps: [{used, added, accumulated}] }.
 */
export function closureWithSteps(X, fds) {
  const res = new Set(X);
  const steps = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const fd of fds) {
      let lhsIn = true;
      for (const a of fd.lhs) if (!res.has(a)) { lhsIn = false; break; }
      if (!lhsIn) continue;
      const added = fd.rhs.filter((a) => !res.has(a));
      if (added.length) {
        for (const a of added) res.add(a);
        changed = true;
        steps.push({ used: fd, added: uniqueSorted(added), accumulated: uniqueSorted([...res]) });
      }
    }
  }
  return { result: uniqueSorted([...res]), steps };
}

/** True iff X is a superkey of `attrs` under `fds` (X⁺ ⊇ attrs). */
export function isSuperkey(X, attrs, fds) {
  return isSubset(attrs, new Set(closure(X, fds)));
}

/* ---------------------------- candidate keys ----------------------------- */

/**
 * All candidate (minimal) keys of a relation.
 *
 * Attributes appearing only on RHS of FDs can never belong to a key (they are
 * produced, never producing), and attributes never on any RHS must belong to
 * every key. We seed every key with the latter ("essential") set, then search
 * subsets of the remaining LHS-occurring attributes in ascending size, keeping
 * only minimal supersets whose closure covers the relation.
 */
export function candidateKeys(attrs, fds) {
  const U = new Set(attrs);
  const rhsUnion = new Set();
  const lhsUnion = new Set();
  for (const fd of fds) {
    for (const a of fd.rhs) rhsUnion.add(a);
    for (const a of fd.lhs) lhsUnion.add(a);
  }
  const essential = attrs.filter((a) => !rhsUnion.has(a)); // forced into every key

  if (isSubset(attrs, new Set(closure(essential, fds)))) {
    return [uniqueSorted(essential)];
  }

  // Only attributes that occur on some LHS can usefully extend a key.
  const addable = attrs.filter((a) => !essential.includes(a) && lhsUnion.has(a));
  const keys = [];

  const cap = Math.min(addable.length, 16); // guardrail for pathological inputs
  for (let size = 1; size <= cap; size++) {
    for (const combo of combinations(addable, size)) {
      const cand = uniqueSorted([...essential, ...combo]);
      // skip non-minimal candidates (superset of an already-found key)
      if (keys.some((k) => isSubset(k, new Set(cand)))) continue;
      if (isSubset(attrs, new Set(closure(cand, fds)))) keys.push(cand);
    }
    if (keys.length && size >= 1) {
      // Once minimal keys of size s exist, larger supersets are non-minimal;
      // keep scanning the same size only (already done by the inner loop).
    }
  }
  if (!keys.length) keys.push(uniqueSorted(attrs)); // degenerate fallback
  return keys.sort((a, b) => a.length - b.length || a.join().localeCompare(b.join()));
}

/** Prime attributes = those in at least one candidate key. */
export function primeAttributes(keys) {
  const s = [];
  for (const k of keys) s.push(...k);
  return uniqueSorted(s);
}

/* ----------------------------- minimal cover ----------------------------- */

/**
 * Canonical / minimal cover of an FD set:
 *  1. single attribute on each RHS,
 *  2. remove extraneous LHS attributes,
 *  3. remove redundant FDs.
 * Returns { cover, steps } where steps narrates each removal for teaching.
 */
export function minimalCover(fds) {
  const steps = [];
  let g = splitRHS(normalizeFDs(fds));
  steps.push({ phase: "split", fds: cloneFDs(g) });

  // 2. extraneous LHS attributes
  for (const fd of g) {
    if (fd.lhs.length < 2) continue;
    for (const b of fd.lhs.slice()) {
      const reduced = fd.lhs.filter((x) => x !== b);
      if (!reduced.length) continue;
      if (isSubset(fd.rhs, new Set(closure(reduced, g)))) {
        const removed = { lhs: fd.lhs.slice(), attr: b, rhs: fd.rhs.slice() };
        fd.lhs = reduced;
        steps.push({ phase: "lhs", removed });
      }
    }
  }
  g = normalizeFDs(g);
  g = splitRHS(g);

  // 3. redundant FDs
  const kept = [];
  for (let i = 0; i < g.length; i++) {
    const rest = g.filter((_, j) => j !== i).concat(kept.filter((k) => !g.includes(k)));
    const others = [...kept, ...g.slice(i + 1)];
    if (isSubset(g[i].rhs, new Set(closure(g[i].lhs, others)))) {
      steps.push({ phase: "redundant", removed: cloneFD(g[i]) });
    } else {
      kept.push(g[i]);
    }
  }
  const cover = normalizeFDs(kept);
  steps.push({ phase: "done", fds: cloneFDs(cover) });
  return { cover, steps };
}

/* -------------------------- projection of FDs ---------------------------- */

/**
 * Project an FD set onto an attribute subset Z (the FDs that hold on R[Z]).
 * Closure-based: for each nonempty proper subset X of Z, X → (X⁺ ∩ Z).
 * Exponential in |Z|, fine for teaching-sized relations; capped defensively.
 */
export function projectFDs(Z, fds) {
  const result = [];
  const zCap = Math.min(Z.length, 12);
  const subsetSource = Z.slice(0, zCap);
  for (let size = 1; size < subsetSource.length; size++) {
    for (const X of combinations(subsetSource, size)) {
      const cl = closure(X, fds);
      const rhs = intersect(cl, Z).filter((a) => !X.includes(a));
      if (rhs.length) result.push({ lhs: uniqueSorted(X), rhs });
    }
  }
  return minimalCover(result).cover;
}

/* ------------------------------- helpers --------------------------------- */

export function cloneFD(fd) {
  return { lhs: fd.lhs.slice(), rhs: fd.rhs.slice() };
}
export function cloneFDs(fds) {
  return fds.map(cloneFD);
}

/** Trivial FD: RHS ⊆ LHS. */
export function isTrivial(fd) {
  return isSubset(fd.rhs, new Set(fd.lhs));
}
