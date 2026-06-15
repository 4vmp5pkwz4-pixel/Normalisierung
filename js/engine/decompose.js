/*
 * decompose.js — Decomposition algorithms that turn a relation into a set of
 * higher-normal-form relations, with the step trail and the lossless /
 * dependency-preservation guarantees the UI displays.
 */

import {
  closure, isSuperkey, candidateKeys, minimalCover, projectFDs,
  splitRHS, normalizeFDs, isSubset, uniqueSorted, difference, union,
  intersect, combinations, isTrivial, fmtSet, cloneFDs,
} from "./core.js";
import { checkBCNF, check3NF } from "./normalforms.js";

/* ----------------------- BCNF decomposition (lossless) ------------------- */
/*
 * Repeatedly split on a BCNF-violating FD X→A: replace R by (X⁺) and
 * (X ∪ (R−X⁺)). Lossless by construction (the common attributes X form a key
 * of the X⁺ fragment). May not preserve all dependencies — we report that.
 */
export function bcnfDecompose(relation) {
  const attributes = uniqueSorted(relation.attributes);
  const fds = normalizeFDs(relation.fds || []);
  const steps = [];
  const finished = [];
  let counter = 0;

  const queue = [{ name: relation.name || "R", attributes, fds: projectFDs(attributes, fds) }];

  let guard = 0;
  while (queue.length && guard++ < 64) {
    const R = queue.shift();
    const violation = findBCNFViolation(R.attributes, R.fds);
    if (!violation) {
      finished.push(R);
      continue;
    }
    const X = violation.lhs;
    const xPlus = intersect(closure(X, R.fds), R.attributes);
    const r1Attrs = uniqueSorted(xPlus);
    const r2Attrs = uniqueSorted(union(X, difference(R.attributes, xPlus)));
    const r1 = { name: `R${++counter}`, attributes: r1Attrs, fds: projectFDs(r1Attrs, R.fds) };
    const r2 = { name: `R${++counter}`, attributes: r2Attrs, fds: projectFDs(r2Attrs, R.fds) };
    steps.push({
      from: R.name, fromAttrs: R.attributes.slice(),
      violation: { lhs: X.slice(), rhs: violation.rhs.slice() },
      into: [{ name: r1.name, attributes: r1Attrs }, { name: r2.name, attributes: r2Attrs }],
      common: intersect(r1Attrs, r2Attrs),
    });
    queue.push(r1, r2);
  }

  const renamed = finished.map((r, i) => ({ ...r, name: `R${i + 1}` }));
  return {
    target: "BCNF",
    relations: renamed,
    steps,
    lossless: true,
    dependencyPreserving: isDependencyPreserving(fds, renamed),
  };
}

function findBCNFViolation(attributes, fds) {
  for (const fd of splitRHS(fds)) {
    if (isTrivial(fd)) continue;
    if (!isSuperkey(fd.lhs, attributes, fds)) return fd;
  }
  return null;
}

/* ----------------------- 3NF synthesis (Bernstein) ----------------------- */
/*
 * Lossless AND dependency-preserving. Group the minimal cover by LHS into a
 * relation per determinant; if no fragment holds a candidate key, add one;
 * drop fragments that are subsets of another.
 */
export function synthesize3NF(relation) {
  const attributes = uniqueSorted(relation.attributes);
  const fds = normalizeFDs(relation.fds || []);
  const { cover, steps: coverSteps } = minimalCover(fds);
  const keys = candidateKeys(attributes, fds);

  // group cover FDs by identical LHS
  const groups = new Map();
  for (const fd of cover) {
    const key = fd.lhs.join(",");
    if (!groups.has(key)) groups.set(key, { lhs: fd.lhs.slice(), rhs: new Set() });
    for (const a of fd.rhs) groups.get(key).rhs.add(a);
  }

  let frags = [];
  for (const g of groups.values()) {
    frags.push(uniqueSorted([...g.lhs, ...g.rhs]));
  }

  // ensure a candidate key is contained in some fragment
  const hasKey = frags.some((f) => keys.some((k) => isSubset(k, new Set(f))));
  let addedKey = null;
  if (!hasKey && keys.length) {
    addedKey = keys[0].slice();
    frags.push(uniqueSorted(addedKey));
  }

  // drop fragments contained in another
  frags = frags.filter((f, i) =>
    !frags.some((other, j) => j !== i && isSubset(f, new Set(other)) &&
      (other.length > f.length || (other.length === f.length && j < i))));

  // dedupe identical fragments
  const seen = new Set();
  const unique = [];
  for (const f of frags) {
    const k = f.join(",");
    if (!seen.has(k)) { seen.add(k); unique.push(f); }
  }

  const relations = unique.map((attrs, i) => ({
    name: `R${i + 1}`,
    attributes: attrs,
    fds: projectFDs(attrs, fds),
  }));

  return {
    target: "3NF",
    relations,
    minimalCover: cover,
    coverSteps,
    addedKey,
    lossless: true,
    dependencyPreserving: true,
  };
}

/* ----------------------- 4NF decomposition (on MVD) ---------------------- */
/*
 * Split on a 4NF-violating MVD X↠Y: R1 = X ∪ Y, R2 = X ∪ (R − Y). Lossless.
 * Falls back to BCNF decomposition first when FDs already break BCNF.
 */
export function fourNFDecompose(relation) {
  const attributes = uniqueSorted(relation.attributes);
  const fds = normalizeFDs(relation.fds || []);
  const mvds = (relation.mvds || []).map((m) => ({ lhs: uniqueSorted(m.lhs), rhs: uniqueSorted(m.rhs) }));
  const steps = [];
  const finished = [];
  let counter = 0;
  const queue = [{ name: relation.name || "R", attributes, mvds }];
  let guard = 0;

  while (queue.length && guard++ < 64) {
    const R = queue.shift();
    const v = R.mvds.find((m) => {
      const trivial = isSubset(m.rhs, new Set(m.lhs)) ||
        isSubset(R.attributes, new Set([...m.lhs, ...m.rhs]));
      return !trivial && !isSuperkey(m.lhs, R.attributes, fds);
    });
    if (!v) { finished.push(R); continue; }
    const y = intersect(v.rhs, R.attributes);
    const r1Attrs = uniqueSorted(union(v.lhs, y));
    const r2Attrs = uniqueSorted(union(v.lhs, difference(R.attributes, y)));
    steps.push({
      from: R.name, fromAttrs: R.attributes.slice(),
      violation: { lhs: v.lhs.slice(), rhs: v.rhs.slice() },
      into: [{ name: `R${counter + 1}`, attributes: r1Attrs }, { name: `R${counter + 2}`, attributes: r2Attrs }],
    });
    counter += 2;
    queue.push(
      { name: `t${counter}a`, attributes: r1Attrs, mvds: projectMVDs(r1Attrs, R.mvds) },
      { name: `t${counter}b`, attributes: r2Attrs, mvds: projectMVDs(r2Attrs, R.mvds) },
    );
  }

  const relations = finished.map((r, i) => ({
    name: `R${i + 1}`,
    attributes: r.attributes,
    fds: projectFDs(r.attributes, fds),
  }));
  return { target: "4NF", relations, steps, lossless: true };
}

function projectMVDs(Z, mvds) {
  const out = [];
  for (const m of mvds) {
    const lhs = intersect(m.lhs, Z);
    const rhs = intersect(m.rhs, Z);
    if (lhs.length && rhs.length && isSubset(m.lhs, new Set(Z))) out.push({ lhs, rhs });
  }
  return out;
}

/* --------------------- guarantees: lossless / preserving ----------------- */

/**
 * Dependency preservation: the union of the projected FD sets must imply every
 * original FD. We test each original X→Y by closing X under the union and
 * checking Y is covered.
 */
export function isDependencyPreserving(originalFds, relations) {
  const projected = [];
  for (const r of relations) projected.push(...projectFDs(r.attributes, originalFds));
  for (const fd of splitRHS(originalFds)) {
    if (!isSubset(fd.rhs, new Set(closure(fd.lhs, projected)))) return false;
  }
  return true;
}

/**
 * Lossless-join test for a binary decomposition (R1, R2): the common
 * attributes must form a key of at least one side. For algorithmic
 * decompositions losslessness is guaranteed, but users can verify their own.
 */
export function isLosslessBinary(attributes, fds, r1, r2) {
  const common = intersect(r1, r2);
  if (!common.length) return false;
  const cl = closure(common, fds);
  return isSubset(r1, new Set(cl)) || isSubset(r2, new Set(cl));
}

/**
 * General lossless-join test via the tableau chase. Returns true iff the
 * decomposition reconstructs the original relation without spurious tuples.
 */
export function isLosslessChase(attributes, fds, relations) {
  const attrIdx = new Map(attributes.map((a, i) => [a, i]));
  // rows: one per relation; cell = "a"(distinguished) if attr in relation else symbol bᵢⱼ
  const rows = relations.map((r, i) =>
    attributes.map((a) => (r.attributes.includes(a) ? { d: true } : { d: false, r: i })));

  let changed = true;
  let guard = 0;
  while (changed && guard++ < 1000) {
    changed = false;
    for (const fd of splitRHS(fds)) {
      // group rows that agree on all LHS attributes
      const groups = new Map();
      for (let ri = 0; ri < rows.length; ri++) {
        const sig = fd.lhs.map((a) => cellSig(rows[ri][attrIdx.get(a)])).join("|");
        if (!groups.has(sig)) groups.set(sig, []);
        groups.get(sig).push(ri);
      }
      for (const idxs of groups.values()) {
        if (idxs.length < 2) continue;
        const a = fd.rhs[0];
        const col = attrIdx.get(a);
        // if any row is distinguished on `a`, make all distinguished; else unify symbols
        const anyD = idxs.some((ri) => rows[ri][col].d);
        if (anyD) {
          for (const ri of idxs) if (!rows[ri][col].d) { rows[ri][col] = { d: true }; changed = true; }
        } else {
          const target = rows[idxs[0]][col];
          for (const ri of idxs.slice(1)) {
            if (cellSig(rows[ri][col]) !== cellSig(target)) { rows[ri][col] = target; changed = true; }
          }
        }
      }
    }
    for (const row of rows) if (row.every((c) => c.d)) return true;
  }
  return rows.some((row) => row.every((c) => c.d));
}

function cellSig(c) {
  return c.d ? "a" : `b${c.r}`;
}
