/*
 * steps.js — Build the ordered, animatable "show your work" trail from an
 * analysis: universe → FDs → minimal cover → closures → keys → prime → NF
 * checks → recommendation. Each step returns a DOM fragment the player reveals.
 */

import { closureWithSteps, fmtSet, fmtFD, uniqueSorted } from "./engine/core.js";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function chips(items, cls) {
  const w = el("div", "chips");
  if (!items.length) w.append(el("span", "muted", "∅"));
  items.forEach((a) => w.append(el("span", "chip " + (cls || ""), Array.isArray(a) ? fmtSet(a) : a)));
  return w;
}

export function buildSteps(analysis, t) {
  const steps = [];
  const A = analysis;

  // 1. universe
  steps.push({
    title: t("steps.s.universe"),
    build: () => {
      const f = document.createDocumentFragment();
      f.append(el("p", "step-text", t("steps.s.universeText")));
      const line = el("div", "step-relation");
      line.append(el("span", "rm-relname", A.name));
      line.append(document.createTextNode("(" + A.attributes.join(", ") + ")"));
      f.append(line);
      f.append(chips(A.attributes, "chip-attr"));
      return f;
    },
  });

  // 2. given FDs
  steps.push({
    title: t("steps.s.fds"),
    build: () => {
      const f = document.createDocumentFragment();
      f.append(el("p", "step-text", t("steps.s.fdsText")));
      const list = el("div", "fd-list");
      if (!A.fds.length) list.append(el("span", "muted", "—"));
      A.fds.forEach((fd) => list.append(el("span", "fd-pill", fmtFD(fd))));
      f.append(list);
      if (A.mvds.length) {
        const ml = el("div", "fd-list");
        A.mvds.forEach((m) => ml.append(el("span", "fd-pill fd-mvd", `${fmtSet(m.lhs)} ↠ ${fmtSet(m.rhs)}`)));
        f.append(ml);
      }
      return f;
    },
  });

  // 3. minimal cover
  steps.push({
    title: t("steps.s.cover"),
    build: () => {
      const f = document.createDocumentFragment();
      f.append(el("p", "step-text", t("steps.s.coverText")));
      const list = el("div", "fd-list");
      A.minimalCover.forEach((fd) => list.append(el("span", "fd-pill fd-cover", fmtFD(fd))));
      f.append(list);
      return f;
    },
  });

  // 4. key search via closures
  steps.push({
    title: t("steps.s.keys"),
    build: () => {
      const f = document.createDocumentFragment();
      f.append(el("p", "step-text", t("steps.s.keysText")));
      A.keys.forEach((k) => {
        const proof = el("div", "closure-proof");
        const head = el("div", "closure-head");
        head.append(el("span", "chip chip-key", fmtSet(k)));
        head.append(el("span", "closure-eq", "⁺ ="));
        const { result, steps: trail } = closureWithSteps(k, A.fds);
        head.append(el("span", "closure-result", fmtSet(result)));
        head.append(el("span", "badge badge-ok", "= " + t("res.relation")));
        proof.append(head);
        if (trail.length) {
          const tl = el("div", "closure-trail");
          trail.forEach((s) => {
            const row = el("div", "closure-step");
            row.append(el("span", "fd-pill mini", fmtFD(s.used)));
            row.append(el("span", "arrow", "⇒ +"));
            row.append(el("span", "added", fmtSet(s.added)));
            tl.append(row);
          });
          proof.append(tl);
        }
        f.append(proof);
      });
      return f;
    },
  });

  // 5. prime / non-prime
  steps.push({
    title: t("steps.s.prime"),
    build: () => {
      const f = document.createDocumentFragment();
      f.append(el("p", "step-text", t("steps.s.primeText")));
      const r1 = el("div", "kv");
      r1.append(el("span", "kv-k", t("res.prime")));
      r1.append(chips(A.prime, "chip-prime"));
      const r2 = el("div", "kv");
      r2.append(el("span", "kv-k", t("res.nonprime")));
      r2.append(chips(A.nonPrime, "chip-nonprime"));
      f.append(r1); f.append(r2);
      return f;
    },
  });

  // 6. NF checks (one block, each form animated as a row)
  steps.push({
    title: t("steps.s.nf"),
    build: () => {
      const f = document.createDocumentFragment();
      const order = ["1NF", "2NF", "3NF", "BCNF", "4NF"];
      order.forEach((nf) => {
        const v = A.nf[nf];
        const row = el("div", "nf-step reveal " + (v.holds ? "ok" : "bad"));
        const head = el("div", "nf-step-head");
        head.append(el("span", "nf-name", nf));
        head.append(el("span", "nf-verdict", v.holds ? "✓ " + t("res.holds") : "✕ " + t("res.fails")));
        row.append(head);
        if (!v.holds && v.violations && v.violations.length) {
          const ul = el("ul", "nf-violations");
          v.violations.slice(0, 6).forEach((viol) => {
            let txt;
            if (nf === "2NF") txt = `${fmtSet(viol.determinant)} → ${viol.attribute} (⊂ ${fmtSet(viol.key)})`;
            else if (nf === "4NF" && viol.multi) txt = `${fmtSet(viol.determinant)} ↠ ${fmtSet(viol.multi)}`;
            else txt = `${fmtSet(viol.determinant)} → ${viol.attribute}`;
            ul.append(el("li", null, txt));
          });
          row.append(ul);
        }
        f.append(row);
      });
      const verdict = el("div", "step-verdict");
      verdict.append(el("span", null, t("res.highest") + ": "));
      verdict.append(el("span", "badge badge-hi", A.highest));
      f.append(verdict);
      return f;
    },
  });

  return steps;
}
