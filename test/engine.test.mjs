/* Node test harness for the normalization engine. Run: node test/engine.test.mjs */
import { closure, candidateKeys, minimalCover, fmtSet } from "../js/engine/core.js";
import { analyze } from "../js/engine/normalforms.js";
import { bcnfDecompose, synthesize3NF, isLosslessChase, isLosslessBinary, isDependencyPreserving } from "../js/engine/decompose.js";

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log("  ✓", msg); }
  else { fail++; console.log("  ✗ FAIL:", msg); }
}
function eqSet(a, b) { return a.length === b.length && a.every((x) => b.includes(x)); }
function keysToStr(keys) { return keys.map((k) => fmtSet(k)).sort().join(" | "); }

/* ---- Example 1: transitive chain A→B→C→D ---- */
console.log("\nExample 1: R(A,B,C,D), {A→B, B→C, C→D}");
{
  const fds = [
    { lhs: ["A"], rhs: ["B"] },
    { lhs: ["B"], rhs: ["C"] },
    { lhs: ["C"], rhs: ["D"] },
  ];
  ok(eqSet(closure(["A"], fds), ["A", "B", "C", "D"]), "closure(A) = ABCD");
  ok(eqSet(closure(["B"], fds), ["B", "C", "D"]), "closure(B) = BCD");
  const keys = candidateKeys(["A", "B", "C", "D"], fds);
  ok(keys.length === 1 && eqSet(keys[0], ["A"]), "single candidate key {A}");

  const a = analyze({ name: "R", attributes: ["A", "B", "C", "D"], fds });
  ok(a.nf["2NF"].holds === true, "2NF holds (single-attribute key)");
  ok(a.nf["3NF"].holds === false, "3NF fails (B→C, C→D transitive)");
  ok(a.nf.BCNF.holds === false, "BCNF fails");
  ok(a.highest === "2NF", "highest normal form = 2NF");

  const synth = synthesize3NF({ name: "R", attributes: ["A", "B", "C", "D"], fds });
  ok(synth.relations.length === 3, "3NF synthesis → 3 relations");
  ok(synth.dependencyPreserving === true, "3NF synthesis is dependency preserving");
  ok(isLosslessChase(["A", "B", "C", "D"], fds, synth.relations), "3NF synthesis is lossless (chase)");

  const bd = bcnfDecompose({ name: "R", attributes: ["A", "B", "C", "D"], fds });
  ok(bd.relations.length >= 3, "BCNF decomposition produces ≥3 relations");
  ok(isLosslessChase(["A", "B", "C", "D"], fds, bd.relations), "BCNF decomposition is lossless (chase)");
}

/* ---- Example 2: partial dependency (2NF violation) ---- */
console.log("\nExample 2: R(A,B,C,D), key AB, {AB→C, A→D}");
{
  const fds = [
    { lhs: ["A", "B"], rhs: ["C"] },
    { lhs: ["A"], rhs: ["D"] },
  ];
  const keys = candidateKeys(["A", "B", "C", "D"], fds);
  ok(keys.length === 1 && eqSet(keys[0], ["A", "B"]), "candidate key {A,B}");
  const a = analyze({ name: "R", attributes: ["A", "B", "C", "D"], fds });
  ok(a.nf["2NF"].holds === false, "2NF fails (A→D partial)");
  ok(a.nf["2NF"].violations.some((v) => v.attribute === "D"), "violation cites D");
}

/* ---- Example 3: multiple candidate keys, all-prime → 3NF ---- */
console.log("\nExample 3: R(A,B,C,D,E), {A→BC, CD→E, B→D, E→A}");
{
  const fds = [
    { lhs: ["A"], rhs: ["B", "C"] },
    { lhs: ["C", "D"], rhs: ["E"] },
    { lhs: ["B"], rhs: ["D"] },
    { lhs: ["E"], rhs: ["A"] },
  ];
  const keys = candidateKeys(["A", "B", "C", "D", "E"], fds);
  ok(keysToStr(keys) === "A | BC | CD | E", `candidate keys = {A,BC,CD,E} (got ${keysToStr(keys)})`);
  const a = analyze({ name: "R", attributes: ["A", "B", "C", "D", "E"], fds });
  ok(a.nf["3NF"].holds === true, "3NF holds (every attribute is prime)");
  ok(a.nonPrime.length === 0, "no non-prime attributes");
}

/* ---- Example 4: classic BCNF-but-not-3NF-preserving (ABCD) ---- */
console.log("\nExample 4: R(A,B,C), {AB→C, C→B}");
{
  const attrs = ["A", "B", "C"];
  const fds = [
    { lhs: ["A", "B"], rhs: ["C"] },
    { lhs: ["C"], rhs: ["B"] },
  ];
  const keys = candidateKeys(attrs, fds);
  ok(keysToStr(keys) === "AB | AC", `candidate keys {AB, AC} (got ${keysToStr(keys)})`);
  const a = analyze({ name: "R", attributes: attrs, fds });
  ok(a.nf["3NF"].holds === true, "3NF holds (B is prime)");
  ok(a.nf.BCNF.holds === false, "BCNF fails (C→B, C not superkey)");
}

/* ---- Example 5: minimal cover reduction ---- */
console.log("\nExample 5: minimal cover of {A→B, B→C, A→C, AB→C}");
{
  const fds = [
    { lhs: ["A"], rhs: ["B"] },
    { lhs: ["B"], rhs: ["C"] },
    { lhs: ["A"], rhs: ["C"] },
    { lhs: ["A", "B"], rhs: ["C"] },
  ];
  const { cover } = minimalCover(fds);
  // A→C and AB→C are redundant; canonical cover = {A→B, B→C}
  ok(cover.length === 2, `cover has 2 FDs (got ${cover.length})`);
  const has = (l, r) => cover.some((f) => eqSet(f.lhs, l) && f.rhs.includes(r));
  ok(has(["A"], "B") && has(["B"], "C"), "cover = {A→B, B→C}");
}

/* ---- Example 6: lossless binary test ---- */
console.log("\nExample 6: lossless-join binary test");
{
  const attrs = ["A", "B", "C"];
  const fds = [{ lhs: ["A"], rhs: ["B"] }];
  ok(isLosslessBinary(attrs, fds, ["A", "B"], ["A", "C"]), "(AB,AC) lossless: A→B, common A");
  ok(!isLosslessBinary(attrs, fds, ["A", "B"], ["B", "C"]), "(AB,BC) lossy: common B determines neither side fully");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
