/*
 * i18n.js — Russian / English / German dictionary and translation helper.
 * Keys are flat strings; HTML uses data-i18n / data-i18n-ph, JS uses t(key).
 */

export const LANGS = ["ru", "en", "de"];

const DICT = {
  /* ------------------------------- brand / shell ------------------------------- */
  "app.title": { ru: "NORMA", en: "NORMA", de: "NORMA" },
  "app.tagline": {
    ru: "Студия нормализации баз данных",
    en: "Database Normalization Studio",
    de: "Datenbank-Normalisierungsstudio",
  },
  "app.subtitle": {
    ru: "Анализ, решение и визуализация всех нормальных форм — 1НФ, 2НФ, 3НФ, НФБК, 4НФ, 5НФ",
    en: "Analyze, solve and visualize every normal form — 1NF, 2NF, 3NF, BCNF, 4NF, 5NF",
    de: "Analysieren, lösen und visualisieren Sie jede Normalform — 1NF, 2NF, 3NF, BCNF, 4NF, 5NF",
  },

  /* ------------------------------- modules / nav ------------------------------- */
  "nav.workspace": { ru: "Анализ", en: "Analyze", de: "Analyse" },
  "nav.relational": { ru: "Реляционная модель", en: "Relational model", de: "Relationenmodell" },
  "nav.er": { ru: "ER-диаграмма", en: "ER diagram", de: "ER-Diagramm" },
  "nav.space": { ru: "3D-структура", en: "3D structure", de: "3D-Struktur" },
  "nav.steps": { ru: "Шаги решения", en: "Solution steps", de: "Lösungsschritte" },
  "nav.learn": { ru: "Теория", en: "Theory", de: "Theorie" },
  "nav.settings": { ru: "Настройки", en: "Settings", de: "Einstellungen" },

  /* --------------------------------- input ------------------------------------ */
  "input.title": { ru: "Постановка задачи", en: "Problem input", de: "Aufgabenstellung" },
  "input.tab.text": { ru: "Текст", en: "Text", de: "Text" },
  "input.tab.image": { ru: "Изображение", en: "Image", de: "Bild" },
  "input.tab.ai": { ru: "GPT", en: "GPT", de: "GPT" },
  "input.relname": { ru: "Имя отношения", en: "Relation name", de: "Relationsname" },
  "input.fds": { ru: "Зависимости и атрибуты", en: "Dependencies & attributes", de: "Abhängigkeiten & Attribute" },
  "input.placeholder": {
    ru: "R(A, B, C, D)\nA, B → C\nC → D\n\nПоддерживаются →  ->  =>  и ↠ (МЗ).\nМожно вводить на любом языке.",
    en: "R(A, B, C, D)\nA, B → C\nC → D\n\nArrows →  ->  =>  and ↠ (MVD) are supported.\nType in any language.",
    de: "R(A, B, C, D)\nA, B → C\nC → D\n\nPfeile →  ->  =>  und ↠ (MWA) werden unterstützt.\nEingabe in jeder Sprache möglich.",
  },
  "input.analyze": { ru: "Анализировать", en: "Analyze", de: "Analysieren" },
  "input.clear": { ru: "Очистить", en: "Clear", de: "Löschen" },
  "input.examples": { ru: "Примеры", en: "Examples", de: "Beispiele" },
  "input.parsed": { ru: "Распознано", en: "Parsed", de: "Erkannt" },

  /* --------------------------------- image ------------------------------------ */
  "image.drop": {
    ru: "Перетащите изображение задания сюда или нажмите для выбора",
    en: "Drop a photo of the task here, or click to choose",
    de: "Aufgabenbild hierher ziehen oder zum Auswählen klicken",
  },
  "image.ocr": { ru: "Распознать текст (OCR)", en: "Recognize text (OCR)", de: "Text erkennen (OCR)" },
  "image.ocrRunning": { ru: "Распознавание…", en: "Recognizing…", de: "Erkennung läuft…" },
  "image.ocrHint": {
    ru: "OCR работает офлайн (рус/англ/нем). Для рукописного и сложного текста используйте ИИ-понимание.",
    en: "OCR runs offline (rus/eng/deu). For handwriting or complex layouts use AI understanding.",
    de: "OCR läuft offline (rus/eng/deu). Für Handschrift oder komplexe Layouts KI-Verständnis nutzen.",
  },

  /* ------------------------- built-in free GPT (offline) ---------------------- */
  "gpt.title": { ru: "Бесплатный встроенный анализатор", en: "Free built-in analyzer", de: "Kostenlose integrierte Analyse" },
  "gpt.desc": {
    ru: "Работает офлайн, без ключа и регистрации. Распознаёт сущности и связи из обычного текста (рус/англ/нем) и сразу строит диаграммы и нормализации.",
    en: "Runs offline, no key, no sign-up. Detects entities and relationships from plain text (rus/eng/deu) and builds the diagrams and normalizations instantly.",
    de: "Läuft offline, ohne Schlüssel, ohne Anmeldung. Erkennt Entitäten und Beziehungen aus normalem Text (rus/eng/deu) und erstellt sofort Diagramme und Normalisierungen.",
  },
  "gpt.placeholder": {
    ru: "Например: Каждый студент учится в одной группе. Группа определяет куратора. Номер студента и название курса определяют оценку. Номер студента — первичный ключ.",
    en: "e.g.: Each student belongs to one group. The group determines the tutor. The student id and the course title determine the grade. The student id is the primary key.",
    de: "z. B.: Jeder Student gehört zu einer Gruppe. Die Gruppe bestimmt den Tutor. Die Matrikelnummer und der Kurstitel bestimmen die Note. Die Matrikelnummer ist der Primärschlüssel.",
  },
  "gpt.run": { ru: "Распознать связи и решить", en: "Detect relationships & solve", de: "Beziehungen erkennen & lösen" },
  "gpt.detected": { ru: "Распознанные элементы", en: "Detected elements", de: "Erkannte Elemente" },
  "gpt.entities": { ru: "Сущности и атрибуты", en: "Entities & attributes", de: "Entitäten & Attribute" },
  "gpt.relations": { ru: "Связи (функциональные зависимости)", en: "Relationships (functional dependencies)", de: "Beziehungen (funktionale Abhängigkeiten)" },
  "gpt.none": {
    ru: "Связи не распознаны. Переформулируйте (например «X определяет Y», «у каждого X один Y») или используйте стрелки A → B.",
    en: "No relationships detected. Rephrase (e.g. “X determines Y”, “each X has one Y”) or use arrows A → B.",
    de: "Keine Beziehungen erkannt. Umformulieren (z. B. „X bestimmt Y“, „jeder X hat ein Y“) oder Pfeile A → B verwenden.",
  },
  "gpt.deep": { ru: "Глубокий разбор через Claude", en: "Deep parse via Claude", de: "Tiefe Analyse via Claude" },
  "gpt.deepHint": {
    ru: "Бесплатно и без ключа. Если текст сложный, включите «Бесплатный ИИ (онлайн)» в настройках — он разберёт любой текст без ключа и регистрации.",
    en: "Free and keyless. For tricky text, enable “Free AI (online)” in Settings — it parses any text with no key or sign-up.",
    de: "Kostenlos und ohne Schlüssel. Bei schwierigem Text „Kostenlose KI (online)“ in den Einstellungen aktivieren — sie analysiert jeden Text ohne Schlüssel.",
  },
  "gpt.local": { ru: "Распознано офлайн-анализатором", en: "Recognized by the offline analyzer", de: "Vom Offline-Analyzer erkannt" },
  "gpt.online": { ru: "Бесплатный онлайн-ИИ анализирует…", en: "Free online AI is analyzing…", de: "Kostenlose Online-KI analysiert…" },
  "gpt.onlineOk": { ru: "Распознано бесплатным онлайн-ИИ", en: "Recognized by the free online AI", de: "Von der kostenlosen Online-KI erkannt" },
  "gpt.onlineUsedOffline": {
    ru: "Онлайн-ИИ недоступен — показан результат офлайн-анализатора.",
    en: "Online AI unavailable — showing the offline analyzer's result.",
    de: "Online-KI nicht verfügbar — Ergebnis des Offline-Analyzers wird angezeigt.",
  },
  "gpt.onlineFail": {
    ru: "Бесплатный онлайн-ИИ сейчас недоступен. Попробуйте ещё раз или переформулируйте текст.",
    en: "The free online AI is unavailable right now. Try again or rephrase the text.",
    de: "Die kostenlose Online-KI ist gerade nicht verfügbar. Erneut versuchen oder Text umformulieren.",
  },

  /* ---------------------------------- AI -------------------------------------- */
  "ai.title": { ru: "Встроенный ИИ-ассистент", en: "Built-in AI assistant", de: "Integrierter KI-Assistent" },
  "ai.desc": {
    ru: "ИИ читает условие на любом языке — текстом или с изображения — и извлекает отношение и зависимости.",
    en: "The AI reads a task in any language — text or image — and extracts the relation and dependencies.",
    de: "Die KI liest eine Aufgabe in jeder Sprache — Text oder Bild — und extrahiert Relation und Abhängigkeiten.",
  },
  "ai.run": { ru: "Понять задание с помощью ИИ", en: "Understand task with AI", de: "Aufgabe mit KI verstehen" },
  "ai.running": { ru: "ИИ анализирует…", en: "AI is analyzing…", de: "KI analysiert…" },
  "ai.needKey": {
    ru: "Добавьте ключ Anthropic API в настройках, чтобы включить ИИ.",
    en: "Add an Anthropic API key in Settings to enable the AI.",
    de: "Anthropic-API-Schlüssel in den Einstellungen hinterlegen, um die KI zu aktivieren.",
  },
  "ai.explain": { ru: "Объяснить решение (ИИ)", en: "Explain the solution (AI)", de: "Lösung erklären (KI)" },
  "ai.explaining": { ru: "ИИ готовит объяснение…", en: "AI is preparing an explanation…", de: "KI bereitet Erklärung vor…" },

  /* -------------------------------- results ----------------------------------- */
  "res.title": { ru: "Результаты анализа", en: "Analysis results", de: "Analyseergebnisse" },
  "res.relation": { ru: "Отношение", en: "Relation", de: "Relation" },
  "res.attributes": { ru: "Атрибуты", en: "Attributes", de: "Attribute" },
  "res.candidateKeys": { ru: "Потенциальные ключи", en: "Candidate keys", de: "Schlüsselkandidaten" },
  "res.prime": { ru: "Простые атрибуты", en: "Prime attributes", de: "Primattribute" },
  "res.nonprime": { ru: "Непростые атрибуты", en: "Non-prime attributes", de: "Nichtprimattribute" },
  "res.minimalCover": { ru: "Минимальное покрытие", en: "Minimal cover", de: "Kanonische Überdeckung" },
  "res.highest": { ru: "Высшая нормальная форма", en: "Highest normal form", de: "Höchste Normalform" },
  "res.holds": { ru: "выполняется", en: "holds", de: "erfüllt" },
  "res.fails": { ru: "нарушается", en: "fails", de: "verletzt" },
  "res.violations": { ru: "Нарушения", en: "Violations", de: "Verletzungen" },
  "res.noViolations": { ru: "Нарушений нет", en: "No violations", de: "Keine Verletzungen" },
  "res.empty": {
    ru: "Введите задание и нажмите «Анализировать».",
    en: "Enter a problem and press “Analyze”.",
    de: "Aufgabe eingeben und „Analysieren“ drücken.",
  },
  "res.closureTitle": { ru: "Замыкания атрибутов", en: "Attribute closures", de: "Attributhüllen" },
  "res.closureHint": {
    ru: "Нажмите на множество атрибутов, чтобы вычислить его замыкание.",
    en: "Click an attribute set to compute its closure.",
    de: "Auf eine Attributmenge klicken, um deren Hülle zu berechnen.",
  },

  /* ------------------------------ decomposition ------------------------------- */
  "dec.title": { ru: "Декомпозиция", en: "Decomposition", de: "Zerlegung" },
  "dec.to3nf": { ru: "Разложить до 3НФ", en: "Decompose to 3NF", de: "In 3NF zerlegen" },
  "dec.tobcnf": { ru: "Разложить до НФБК", en: "Decompose to BCNF", de: "In BCNF zerlegen" },
  "dec.to4nf": { ru: "Разложить до 4НФ", en: "Decompose to 4NF", de: "In 4NF zerlegen" },
  "dec.result": { ru: "Результат декомпозиции", en: "Decomposition result", de: "Zerlegungsergebnis" },
  "dec.lossless": { ru: "Без потерь", en: "Lossless", de: "Verlustfrei" },
  "dec.lossy": { ru: "С потерями", en: "Lossy", de: "Verlustbehaftet" },
  "dec.preserving": { ru: "Сохраняет зависимости", en: "Dependency-preserving", de: "Abhängigkeitserhaltend" },
  "dec.notPreserving": { ru: "Зависимости не сохранены", en: "Not dependency-preserving", de: "Nicht abhängigkeitserhaltend" },
  "dec.synthMethod": { ru: "Метод синтеза (Бернштейн)", en: "Synthesis method (Bernstein)", de: "Syntheseverfahren (Bernstein)" },
  "dec.analysisMethod": { ru: "Метод декомпозиции", en: "Decomposition method", de: "Zerlegungsverfahren" },
  "dec.addedKey": { ru: "Добавлено отношение с ключом", en: "Added a relation holding a key", de: "Relation mit Schlüssel hinzugefügt" },
  "dec.splitOn": { ru: "Разбиение по", en: "Split on", de: "Aufgeteilt nach" },
  "dec.common": { ru: "Общие атрибуты", en: "Common attributes", de: "Gemeinsame Attribute" },

  /* --------------------------------- steps ------------------------------------ */
  "steps.title": { ru: "Пошаговое решение", en: "Step-by-step solution", de: "Schrittweise Lösung" },
  "steps.play": { ru: "Авто", en: "Auto", de: "Auto" },
  "steps.pause": { ru: "Пауза", en: "Pause", de: "Pause" },
  "steps.prev": { ru: "Назад", en: "Back", de: "Zurück" },
  "steps.next": { ru: "Далее", en: "Next", de: "Weiter" },
  "steps.of": { ru: "из", en: "of", de: "von" },
  "steps.empty": { ru: "Выполните анализ, чтобы увидеть шаги.", en: "Run an analysis to see the steps.", de: "Analyse ausführen, um die Schritte zu sehen." },
  "steps.s.universe": { ru: "Множество атрибутов", en: "Attribute universe", de: "Attributmenge" },
  "steps.s.universeText": {
    ru: "Собираем все атрибуты отношения из объявления и зависимостей.",
    en: "Collect every attribute of the relation from the declaration and the dependencies.",
    de: "Alle Attribute der Relation aus Deklaration und Abhängigkeiten sammeln.",
  },
  "steps.s.fds": { ru: "Функциональные зависимости", en: "Functional dependencies", de: "Funktionale Abhängigkeiten" },
  "steps.s.fdsText": {
    ru: "Это исходный набор зависимостей, заданных в условии.",
    en: "This is the given set of functional dependencies.",
    de: "Dies ist die gegebene Menge funktionaler Abhängigkeiten.",
  },
  "steps.s.cover": { ru: "Минимальное покрытие", en: "Minimal cover", de: "Kanonische Überdeckung" },
  "steps.s.coverText": {
    ru: "Разбиваем правые части, убираем лишние атрибуты слева и избыточные зависимости.",
    en: "Split right-hand sides, drop extraneous left attributes, remove redundant FDs.",
    de: "Rechte Seiten aufspalten, überflüssige linke Attribute und redundante FDs entfernen.",
  },
  "steps.s.keys": { ru: "Поиск ключей", en: "Finding keys", de: "Schlüsselsuche" },
  "steps.s.keysText": {
    ru: "Атрибуты, не встречающиеся справа, обязаны входить в каждый ключ; добавляем минимальные расширения, чьё замыкание даёт всё отношение.",
    en: "Attributes never on a right-hand side must be in every key; add minimal extensions whose closure covers the relation.",
    de: "Attribute, die nie rechts stehen, müssen in jedem Schlüssel sein; minimale Erweiterungen ergänzen, deren Hülle die Relation abdeckt.",
  },
  "steps.s.prime": { ru: "Простые атрибуты", en: "Prime attributes", de: "Primattribute" },
  "steps.s.primeText": {
    ru: "Простые атрибуты входят хотя бы в один потенциальный ключ; остальные — непростые.",
    en: "Prime attributes belong to at least one candidate key; the rest are non-prime.",
    de: "Primattribute gehören zu mindestens einem Schlüsselkandidaten; der Rest ist nichtprim.",
  },
  "steps.s.nf": { ru: "Проверка нормальных форм", en: "Normal-form checks", de: "Normalform-Prüfung" },

  /* -------------------------------- learn ------------------------------------- */
  "learn.title": { ru: "Теория нормализации", en: "Normalization theory", de: "Normalisierungstheorie" },
  "learn.intro": {
    ru: "Нормализация устраняет избыточность и аномалии обновления, разбивая отношения по функциональным зависимостям. Каждая следующая форма строже предыдущей.",
    en: "Normalization removes redundancy and update anomalies by splitting relations along functional dependencies. Each form is stricter than the last.",
    de: "Die Normalisierung beseitigt Redundanz und Änderungsanomalien, indem Relationen entlang funktionaler Abhängigkeiten zerlegt werden. Jede Form ist strenger als die vorige.",
  },
  "learn.def": { ru: "Определение", en: "Definition", de: "Definition" },
  "learn.example": { ru: "Пример", en: "Example", de: "Beispiel" },

  /* ------------------------------- settings ----------------------------------- */
  "set.title": { ru: "Настройки", en: "Settings", de: "Einstellungen" },
  "set.language": { ru: "Язык", en: "Language", de: "Sprache" },
  "set.theme": { ru: "Оформление", en: "Theme", de: "Erscheinungsbild" },
  "set.day": { ru: "Дневной", en: "Day", de: "Tag" },
  "set.night": { ru: "Ночной", en: "Night", de: "Nacht" },
  "set.freeai": { ru: "Бесплатный ИИ (онлайн, без ключа)", en: "Free AI (online, no key)", de: "Kostenlose KI (online, ohne Schlüssel)" },
  "set.freeaiHint": {
    ru: "Бесплатный онлайн-ИИ для разбора любого текста — без ключа и регистрации (сервис pollinations.ai). Если выключить, работает только встроенный офлайн-анализатор. Встроенный офлайн-анализатор бесплатен всегда.",
    en: "Free online AI that parses any text — no key, no sign-up (pollinations.ai). If off, only the built-in offline analyzer is used. The offline analyzer is always free.",
    de: "Kostenlose Online-KI für jeden Text — ohne Schlüssel, ohne Anmeldung (pollinations.ai). Wenn aus, wird nur der integrierte Offline-Analyzer genutzt. Der Offline-Analyzer ist immer kostenlos.",
  },
  "set.aiSection": { ru: "Искусственный интеллект", en: "Artificial intelligence", de: "Künstliche Intelligenz" },
  "set.ai": { ru: "Премиум-ИИ (ваш ключ Anthropic) — необязательно", en: "Premium AI (your Anthropic key) — optional", de: "Premium-KI (Ihr Anthropic-Schlüssel) — optional" },
  "set.apiKey": { ru: "Ключ API", en: "API key", de: "API-Schlüssel" },
  "set.apiKeyPh": { ru: "sk-ant-…", en: "sk-ant-…", de: "sk-ant-…" },
  "set.model": { ru: "Модель", en: "Model", de: "Modell" },
  "set.save": { ru: "Сохранить", en: "Save", de: "Speichern" },
  "set.saved": { ru: "Сохранено", en: "Saved", de: "Gespeichert" },
  "set.clearKey": { ru: "Удалить ключ", en: "Remove key", de: "Schlüssel entfernen" },
  "set.privacy": {
    ru: "Ключ хранится только в этом браузере (localStorage) и отправляется напрямую в Anthropic. Он никуда больше не передаётся.",
    en: "The key is stored only in this browser (localStorage) and sent directly to Anthropic. It is shared with no one else.",
    de: "Der Schlüssel wird nur in diesem Browser (localStorage) gespeichert und direkt an Anthropic gesendet. Er wird an niemanden sonst weitergegeben.",
  },
  "set.reduce": { ru: "Меньше анимаций", en: "Reduce motion", de: "Weniger Animationen" },

  /* -------------------------------- misc -------------------------------------- */
  "misc.copy": { ru: "Копировать", en: "Copy", de: "Kopieren" },
  "misc.copied": { ru: "Скопировано", en: "Copied", de: "Kopiert" },
  "misc.download": { ru: "Скачать SVG", en: "Download SVG", de: "SVG herunterladen" },
  "misc.rotate": { ru: "Авто-вращение", en: "Auto-rotate", de: "Auto-Rotation" },
  "misc.reset": { ru: "Сброс вида", en: "Reset view", de: "Ansicht zurücksetzen" },
  "misc.legend": { ru: "Легенда", en: "Legend", de: "Legende" },
  "misc.key": { ru: "ключ", en: "key", de: "Schlüssel" },
  "misc.original": { ru: "Исходное отношение", en: "Original relation", de: "Ursprüngliche Relation" },
  "warn.no-attributes": {
    ru: "Не найдены атрибуты. Укажите R(A, B, …) или перечислите атрибуты.",
    en: "No attributes found. Provide R(A, B, …) or list the attributes.",
    de: "Keine Attribute gefunden. Geben Sie R(A, B, …) an oder listen Sie die Attribute.",
  },
  "warn.no-dependencies": {
    ru: "Не найдены зависимости. Добавьте строки вида A → B.",
    en: "No dependencies found. Add lines like A → B.",
    de: "Keine Abhängigkeiten gefunden. Zeilen wie A → B hinzufügen.",
  },
  "err.ai": { ru: "Ошибка ИИ", en: "AI error", de: "KI-Fehler" },
  "err.ocr": { ru: "Не удалось распознать текст", en: "Text recognition failed", de: "Texterkennung fehlgeschlagen" },
};

/* normal-form theory cards (used by the Learn module) */
export const NF_THEORY = {
  "1NF": {
    ru: { name: "Первая нормальная форма (1НФ)", def: "Все значения атрибутов атомарны (неделимы); нет повторяющихся групп и многозначных ячеек.", ex: "Атрибут «Телефоны = {111, 222}» нарушает 1НФ — разнесите по строкам." },
    en: { name: "First Normal Form (1NF)", def: "Every attribute value is atomic (indivisible); no repeating groups or multivalued cells.", ex: "An attribute “Phones = {111, 222}” violates 1NF — spread it across rows." },
    de: { name: "Erste Normalform (1NF)", def: "Jeder Attributwert ist atomar (unteilbar); keine Wiederholungsgruppen oder mehrwertigen Zellen.", ex: "Ein Attribut „Telefone = {111, 222}“ verletzt 1NF — auf Zeilen verteilen." },
  },
  "2NF": {
    ru: { name: "Вторая нормальная форма (2НФ)", def: "Отношение в 1НФ и каждый непростой атрибут полностью зависит от каждого потенциального ключа (нет частичных зависимостей).", ex: "Ключ (Студент, Курс), но Имя зависит только от Студента — частичная зависимость, нарушение 2НФ." },
    en: { name: "Second Normal Form (2NF)", def: "In 1NF and every non-prime attribute fully depends on every candidate key (no partial dependency).", ex: "Key (Student, Course) but Name depends on Student alone — a partial dependency, 2NF violation." },
    de: { name: "Zweite Normalform (2NF)", def: "In 1NF und jedes Nichtprimattribut hängt voll von jedem Schlüsselkandidaten ab (keine partielle Abhängigkeit).", ex: "Schlüssel (Student, Kurs), aber Name hängt nur vom Student ab — partielle Abhängigkeit, 2NF-Verletzung." },
  },
  "3NF": {
    ru: { name: "Третья нормальная форма (3НФ)", def: "Для каждой нетривиальной зависимости X→A: X — суперключ, либо A — простой атрибут (нет транзитивных зависимостей).", ex: "Студент→Группа, Группа→Куратор: Куратор транзитивно зависит от ключа — нарушение 3НФ." },
    en: { name: "Third Normal Form (3NF)", def: "For every nontrivial X→A, X is a superkey or A is prime (no transitive dependency).", ex: "Student→Group, Group→Tutor: Tutor depends transitively on the key — a 3NF violation." },
    de: { name: "Dritte Normalform (3NF)", def: "Für jede nichttriviale X→A ist X Superschlüssel oder A primattributiv (keine transitive Abhängigkeit).", ex: "Student→Gruppe, Gruppe→Tutor: Tutor hängt transitiv vom Schlüssel ab — 3NF-Verletzung." },
  },
  "BCNF": {
    ru: { name: "Нормальная форма Бойса–Кодда (НФБК)", def: "Для каждой нетривиальной зависимости X→A левая часть X является суперключом. Строже 3НФ.", ex: "C→B при ключах AB, AC: C не суперключ — нарушение НФБК, хотя 3НФ выполняется." },
    en: { name: "Boyce–Codd Normal Form (BCNF)", def: "For every nontrivial X→A the left side X is a superkey. Stricter than 3NF.", ex: "C→B with keys AB, AC: C is not a superkey — a BCNF violation even though 3NF holds." },
    de: { name: "Boyce-Codd-Normalform (BCNF)", def: "Für jede nichttriviale X→A ist die linke Seite X ein Superschlüssel. Strenger als 3NF.", ex: "C→B bei Schlüsseln AB, AC: C ist kein Superschlüssel — BCNF-Verletzung, obwohl 3NF gilt." },
  },
  "4NF": {
    ru: { name: "Четвёртая нормальная форма (4НФ)", def: "Отношение в НФБК и для каждой нетривиальной многозначной зависимости X↠Y левая часть X — суперключ.", ex: "Сотрудник↠Навык и Сотрудник↠Проект независимы — храните в разных отношениях." },
    en: { name: "Fourth Normal Form (4NF)", def: "In BCNF and for every nontrivial multivalued dependency X↠Y the left side X is a superkey.", ex: "Employee↠Skill and Employee↠Project are independent — store them in separate relations." },
    de: { name: "Vierte Normalform (4NF)", def: "In BCNF und für jede nichttriviale mehrwertige Abhängigkeit X↠Y ist die linke Seite X ein Superschlüssel.", ex: "Mitarbeiter↠Fähigkeit und Mitarbeiter↠Projekt sind unabhängig — getrennt speichern." },
  },
  "5NF": {
    ru: { name: "Пятая нормальная форма (5НФ / ПНФ)", def: "Отношение в 4НФ и каждая зависимость соединения следует из потенциальных ключей — нет потерь при любом соединении без потерь на проекции.", ex: "Тройная связь Поставщик–Деталь–Проект, разложимая на три бинарных без потерь, требует 5НФ." },
    en: { name: "Fifth Normal Form (5NF / PJNF)", def: "In 4NF and every join dependency is implied by the candidate keys — no lossless decomposition into more projections is missed.", ex: "A Supplier–Part–Project ternary that splits losslessly into three binaries calls for 5NF." },
    de: { name: "Fünfte Normalform (5NF / PJNF)", def: "In 4NF und jede Verbundabhängigkeit folgt aus den Schlüsselkandidaten — keine verlustfreie Zerlegung in mehr Projektionen wird übersehen.", ex: "Eine ternäre Lieferant–Teil–Projekt-Beziehung, die sich verlustfrei in drei binäre zerlegt, verlangt 5NF." },
  },
};

let current = "ru";

export function setLang(l) {
  if (LANGS.includes(l)) current = l;
}
export function getLang() { return current; }

export function t(key, fallback) {
  const e = DICT[key];
  if (!e) return fallback != null ? fallback : key;
  return e[current] || e.en || key;
}

/** Apply translations to every [data-i18n] / [data-i18n-ph] node in `root`. */
export function applyI18n(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.getAttribute("data-i18n"));
  });
  root.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    el.setAttribute("placeholder", t(el.getAttribute("data-i18n-ph")));
  });
  root.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.setAttribute("title", t(el.getAttribute("data-i18n-title")));
  });
}
