# NORMA — Normalization Studio

**A premium, 3D, interactive studio to analyze, solve, demonstrate and learn every form of
database normalization** — 1NF, 2NF, 3NF, BCNF, 4NF and 5NF — in **Russian, English and German**,
with **day and night** themes. Runs on any device, in any browser, with no install and no backend.

> **RU:** Премиальная трёхмерная интерактивная студия для анализа, решения, демонстрации и изучения
> всех форм нормализации баз данных (1НФ, 2НФ, 3НФ, НФБК, 4НФ, 5НФ) на русском, английском и
> немецком языках, с дневным и ночным режимами. Работает на любом устройстве, без установки.

---

## What it does

- **High-precision engine.** A real relational-algebra core computes attribute closures, all
  candidate keys, prime / non-prime attributes, the minimal (canonical) cover, and checks every
  normal form with the exact violating dependency. It performs **BCNF decomposition**,
  **3NF synthesis (Bernstein)** and **4NF decomposition**, and verifies the **lossless-join**
  (tableau chase) and **dependency-preservation** guarantees. The engine is unit-tested against
  classic textbook cases (`node test/engine.test.mjs` → 25/25).
- **Real modules, nothing empty:**
  - **Analyze** — type a problem (or load an example) and get keys, NF verdicts, violations, an
    interactive **closure calculator**, and one-click decomposition.
  - **Relational model** — schema notation `R(A̲, B̲, C, D)` with keys underlined, prime/non-prime
    colour-coding, FDs, minimal cover and the NF ladder.
  - **ER diagram** — an SVG entity-relationship diagram of the original relation or any
    decomposition, with key attributes marked and foreign-key links drawn. Downloadable as SVG.
  - **3D structure** — an interactive WebGL (Three.js) view of the dependency graph: attributes as
    glowing nodes, composite-determinant hubs, directed FD edges, dashed MVD edges. Drag to orbit,
    scroll to zoom. Falls back to a 2D canvas if WebGL/CDN is unavailable.
  - **Solution steps** — an animated, narrated walk-through: universe → FDs → minimal cover →
    closures (with derivation trail) → keys → prime attributes → NF checks.
  - **Theory** — concise, correct definitions and examples of 1NF–5NF and BCNF in all three languages.
- **Input from anywhere:**
  - **Text** — a liberal multilingual parser understands `R(A,B,C)`, `A,B → C`, `AB->C`,
    `C ↠ A` (MVD), brace grouping, and strips RU/EN/DE keywords. It auto-detects the single-letter
    convention (`AB` = {A,B}) while keeping named attributes (`StudentID`) intact.
  - **Image** — offline OCR (Tesseract.js, rus+eng+deu) reads a photo of the task.
  - **Built-in free GPT — offline, no key, no sign-up.** A local multilingual engine reads a task
    written in plain prose (RU/EN/DE), detects the entities and relationships ("each student has one
    advisor", "X determines Y", "one customer has many orders", "the order number is the primary
    key"), folds inflected/plural variants onto one attribute, and feeds the result straight into the
    analyzer and every diagram. Runs entirely in the browser. The Text tab also falls back to it
    automatically when you paste prose instead of arrows.
  - **Optional Claude** — for very messy or handwritten text, an Anthropic key (yours, stored
    locally) enables a deeper parse and written explanations.

---

## Use it

It is a static site — just open `index.html`, or serve the folder:

```bash
python3 -m http.server 8000      # then open http://localhost:8000
```

**GitHub Pages:** enable Pages for this repository (branch → `/` root) and the app is live.

Type a relation and its dependencies, e.g.:

```
R(A, B, C, D)
A, B → C
C → D
```

Press **Analyze**. Then explore the Relational model, ER diagram, 3D structure and Steps modules,
or decompose to 3NF / BCNF / 4NF.

### The free built-in GPT (no key, no sign-up)

Open the **GPT** tab, type the problem in ordinary sentences (any of the three languages), and press
**Detect relationships & solve**. Two free layers run automatically:

1. an **instant offline analyzer** (rule-based, private, works with no network); and
2. if that finds nothing, a **free online AI** with no key and no registration (via the keyless
   pollinations.ai service) that parses arbitrary prose.

The online layer is a switch in **Settings → Free AI (online, no key)**, on by default; turn it off
to stay fully offline. Either way it immediately builds the relational model, ER diagram, 3D
structure and normalizations.

### Optional Claude (only for hard cases)

Open **Settings**, paste an Anthropic API key and pick a model (default `claude-opus-4-8`).
A "Deep parse via Claude" button then appears for messy prose or photos, and "Explain the solution"
produces a written walk-through in the chosen language.

**Privacy:** the key is stored **only in your browser** (`localStorage`) and sent **directly** to
Anthropic from your browser (using the official direct-browser-access header). It is shared with no
one else and never leaves your device except to Anthropic.

---

## Architecture

```
index.html            app shell (DOM contract, PWA manifest, service worker)
css/styles.css        design system — day/night themes, responsive, animations
js/
  app.js              orchestration: wires DOM ↔ modules, state, panels, players
  i18n.js             RU / EN / DE dictionary + theory cards
  parser.js           multilingual text → relation (alphabet-aware tokenizer)
  steps.js            builds the animated step-by-step trail
  ai.js               Claude (browser-direct, vision) + Tesseract OCR (lazy-loaded)
  engine/
    core.js           closures, candidate keys, minimal cover, FD projection
    normalforms.js    1NF–BCNF + 4NF analysis with violation detection
    decompose.js      BCNF decomposition, 3NF synthesis, 4NF; lossless + chase + preservation
  viz/
    diagrams.js       SVG ER diagram, relational model, decomposition view
    graph3d.js        Three.js 3D graph with a 2D-canvas fallback
test/engine.test.mjs  engine unit tests (Node)
```

The engine modules are pure (no DOM) and reusable; the renderers are pure presentation. The only
external dependencies are **Three.js** and **Tesseract.js**, both lazy-loaded from a CDN at the
moment they are first needed — so the analytical core works fully offline.

---

## Tech & quality

- Vanilla ES modules, no build step, no framework — robust and fast on any device.
- Verified end-to-end in headless Chromium (analysis, decomposition, all panels, i18n) with zero
  runtime errors; engine verified by unit tests.
- Accessible: keyboard focus styles, reduced-motion support, responsive down to small phones.
- Installable PWA with offline app-shell caching.

## Run the tests

```bash
node test/engine.test.mjs
```
