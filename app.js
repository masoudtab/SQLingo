(() => {
  "use strict";

  const app = document.getElementById("app");
  const manifest = window.SQLINGO_MANIFEST || null;
  const QUIZ_SIZE = 20;
  const BEST_KEY = "sqlingo.bestScores.v1";
  const levelCache = new Map();
  const loadingLevels = new Map();

  const state = {
    view: "home",
    levelId: null,
    level: null,
    pages: [],
    pageIndex: 0,
    quiz: [],
    quizIndex: 0,
    answers: [],
    result: null,
    bestScores: loadBestScores(),
  };

  let startingLevel = null;
  let viewSeq = 0;

  /* ------------------------------------------------------------------ */
  /* Utilities                                                          */
  /* ------------------------------------------------------------------ */

  const ESCAPES = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ESCAPES[char]);
  }

  function inline(value) {
    return esc(value).replace(/`([^`]+)`/g, "<code>$1</code>");
  }

  function prose(value) {
    return inline(value).replace(/\n/g, "<br>");
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function shuffle(items) {
    const result = items.slice();
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }
    return result;
  }

  function isNumericType(type) {
    return /(INT|DEC|NUM|REAL|FLOAT|DOUBLE|MONEY)/i.test(type || "");
  }

  function isCodeish(text) {
    if (!text) return false;
    if (text.includes("\n")) return true;
    const trimmed = text.trim();
    return (
      /^\s*(SELECT|WITH|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|MERGE|CALL|BEGIN|DECLARE|EXPLAIN)\b/i.test(
        trimmed
      ) || trimmed.startsWith("`")
    );
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function readyLevels() {
    if (!manifest || !Array.isArray(manifest.levels)) return [];
    return manifest.levels.slice().sort((a, b) => a.level - b.level);
  }

  function levelEntry(id) {
    return readyLevels().find((entry) => entry.id === id) || null;
  }

  function nextLevelEntry(id) {
    const levels = readyLevels();
    const index = levels.findIndex((entry) => entry.id === id);
    return index >= 0 ? levels[index + 1] || null : null;
  }

  function difficultyClass(value) {
    return String(value || "").toLowerCase().replace(/[^a-z-]/g, "");
  }

  function loadBestScores() {
    try {
      const raw = window.localStorage.getItem(BEST_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveBestScores() {
    try {
      window.localStorage.setItem(BEST_KEY, JSON.stringify(state.bestScores));
    } catch (_) {
      /* file:// contexts may block storage; the session still works. */
    }
  }

  function bestFor(id) {
    const best = state.bestScores[id];
    return best && Number.isFinite(best.correct) && Number.isFinite(best.total)
      ? best
      : null;
  }

  /* ------------------------------------------------------------------ */
  /* Data loading                                                       */
  /* ------------------------------------------------------------------ */

  function loadLevel(id) {
    if (levelCache.has(id)) return Promise.resolve(levelCache.get(id));
    if (loadingLevels.has(id)) return loadingLevels.get(id);

    const promise = new Promise((resolve, reject) => {
      const existing = window.SQLINGO_LEVELS && window.SQLINGO_LEVELS[id];
      if (existing) {
        levelCache.set(id, existing);
        resolve(existing);
        return;
      }
      const script = document.createElement("script");
      script.src = `data/${id}.js`;
      script.async = true;
      script.onload = () => {
        const level = window.SQLINGO_LEVELS && window.SQLINGO_LEVELS[id];
        if (level) {
          levelCache.set(id, level);
          resolve(level);
        } else {
          reject(new Error(`The file data/${id}.js loaded but did not contain a level.`));
        }
      };
      script.onerror = () => reject(new Error(`Could not load data/${id}.js.`));
      document.head.appendChild(script);
    });

    const tracked = promise.finally(() => loadingLevels.delete(id));
    loadingLevels.set(id, tracked);
    return tracked;
  }

  /* ------------------------------------------------------------------ */
  /* Shell                                                              */
  /* ------------------------------------------------------------------ */

  function renderShellMeta() {
    const meta = document.getElementById("header-meta");
    const footer = document.getElementById("footer-stats");
    if (!manifest) {
      if (meta) meta.textContent = "Offline SQL trainer";
      return;
    }
    const levelCount = manifest.levelCount || readyLevels().length;
    const questionCount = manifest.totalQuestions || 0;
    if (meta) {
      meta.innerHTML = `
        <span><strong>${levelCount}</strong> levels</span>
        <span class="header-dot" aria-hidden="true"></span>
        <span><strong>${questionCount.toLocaleString()}</strong> questions</span>`;
    }
    if (footer) {
      footer.textContent = `${levelCount} levels · ${questionCount.toLocaleString()} questions`;
    }
  }

  function renderMissingData() {
    app.innerHTML = `
      <section class="empty-view">
        <div class="empty-card">
          <span class="eyebrow">Course data missing</span>
          <h1>The course data could not load</h1>
          <p>
            Keep the entire site folder together: <code>index.html</code>,
            <code>styles.css</code>, <code>app.js</code>, and the
            <code>data</code> folder. If you received a zip, extract it before
            opening the page.
          </p>
          <p>
            Safari can block local script files. Use the single-file version
            instead; it contains the whole course in one HTML file.
          </p>
          <div class="empty-actions">
            <a class="btn btn-primary" href="SQLingo-offline.html">Open the single-file version</a>
          </div>
        </div>
      </section>`;
  }

  function renderLoadError(entry, error) {
    app.innerHTML = `
      <section class="empty-view">
        <div class="empty-card">
          <span class="eyebrow">Level could not load</span>
          <h1>${esc(entry ? entry.title : "Level")}</h1>
          <p>
            This level's data did not load. The <code>data</code> folder may be
            missing, or your browser may block local script files.
          </p>
          <p>
            Open <code>SQLingo-offline.html</code> instead. It is a single file
            with all level data embedded and needs no other files.
          </p>
          <div class="empty-actions">
            <a class="btn btn-primary" href="SQLingo-offline.html">Open the single-file version</a>
            <button type="button" class="btn btn-ghost" data-action="home">All levels</button>
          </div>
        </div>
      </section>`;
  }

  function renderLoading(entry) {
    app.innerHTML = `
      <section class="loading-view" aria-live="polite">
        <div class="spinner" aria-hidden="true"></div>
        <p>Loading <strong>${esc(entry ? entry.title : "level")}</strong>…</p>
      </section>`;
  }

  /* ------------------------------------------------------------------ */
  /* Home                                                               */
  /* ------------------------------------------------------------------ */

  const GROUPS = [
    { key: "beginner", title: "Beginner", blurb: "Build the foundation, from SELECT to filtering." },
    { key: "intermediate", title: "Intermediate", blurb: "Joins, subqueries, DDL, and window functions." },
    { key: "advanced", title: "Advanced", blurb: "Plans, triggers, routines, and modern SQL features." },
  ];

  function renderHome() {
    viewSeq += 1;
    state.view = "home";
    state.levelId = null;
    state.level = null;
    state.result = null;
    document.title = "SQLingo — Learn SQL one level at a time";

    const levels = readyLevels();
    if (!levels.length) {
      renderMissingData();
      return;
    }
    const first = levels[0];

    const groups = GROUPS.map((group) => {
      const items = levels.filter((entry) => entry.difficulty === group.key);
      if (!items.length) return "";
      return `
        <div class="level-group">
          <div class="group-head">
            <h3>${esc(group.title)}</h3>
            <span>${items.length} levels · ${esc(group.blurb)}</span>
          </div>
          <div class="level-grid">
            ${items.map(renderLevelCard).join("")}
          </div>
        </div>`;
    }).join("");

    app.innerHTML = `
      <section class="home-hero">
        <div class="hero-copy">
          <span class="eyebrow">A complete, offline SQL course</span>
          <h1>Learn SQL one level at a time.</h1>
          <p class="hero-lead">
            Read a short, example-driven tutorial. Then lock it in with 20 random
            questions. Every level stays on one topic, so practice never wanders.
          </p>
          <div class="hero-actions">
            <button type="button" class="btn btn-primary" data-action="start-level" data-level-id="${esc(
              first.id
            )}">
              Start Level ${pad2(first.level)} <span aria-hidden="true">→</span>
            </button>
            <button type="button" class="btn btn-ghost" data-action="scroll-levels">
              Browse all ${levels.length} levels
            </button>
          </div>
          <div class="hero-stats">
            <span><strong>${levels.length}</strong> levels</span>
            <span><strong>${(manifest.totalQuestions || 0).toLocaleString()}</strong> questions</span>
            <span><strong>${QUIZ_SIZE}</strong> per session</span>
          </div>
        </div>
        <aside class="hero-card" aria-label="How a level works">
          <div class="hero-card-head">
            <span>Your session</span>
            <span class="live-dot" aria-hidden="true"></span>
          </div>
          <ol class="session-steps">
            <li>
              <span class="step-num">1</span>
              <span class="step-copy"><strong>Learn the idea</strong><span>Short tutorial pages with worked examples.</span></span>
            </li>
            <li>
              <span class="step-num">2</span>
              <span class="step-copy"><strong>Answer 20 questions</strong><span>Random draws from this level's 100.</span></span>
            </li>
            <li>
              <span class="step-num">3</span>
              <span class="step-copy"><strong>See your score</strong><span>Instant feedback and a clear next step.</span></span>
            </li>
          </ol>
          <div class="hero-card-foot">
            <span class="mini-track" aria-hidden="true"><span style="width: 42%"></span></span>
            <span>Tutorial → Quiz → Result</span>
          </div>
        </aside>
      </section>

      <section class="levels-section" id="levels">
        <div class="section-head">
          <div>
            <span class="eyebrow">Curriculum</span>
            <h2>Choose a level</h2>
          </div>
          <p>Levels build on each other, but each one is self-contained enough to practice on its own.</p>
        </div>
        ${groups}
      </section>`;
    scrollTop();
  }

  function renderLevelCard(entry) {
    const best = bestFor(entry.id);
    return `
      <button type="button" class="level-card diff-${difficultyClass(entry.difficulty)}"
        data-action="start-level" data-level-id="${esc(entry.id)}">
        <span class="level-card-top">
          <span class="level-number">${pad2(entry.level)}</span>
          <span class="difficulty-pill">${esc(entry.difficulty)}</span>
        </span>
        <span class="level-card-title">${esc(entry.title)}</span>
        <span class="level-card-summary">${esc(entry.summary || "")}</span>
        <span class="level-card-foot">
          <span>${entry.questionCount} questions</span>
          ${
            best
              ? `<span class="best-badge">Best ${best.correct}/${best.total}</span>`
              : `<span class="start-hint">Start <span aria-hidden="true">→</span></span>`
          }
        </span>
      </button>`;
  }

  /* ------------------------------------------------------------------ */
  /* Tutorial                                                           */
  /* ------------------------------------------------------------------ */

  function buildTutorialPages(level) {
    const intro = level.introduction || {};
    const pages = [{ kind: "overview" }];
    (intro.concepts || []).forEach((concept, index) => {
      pages.push({ kind: "concept", concept, index });
    });
    if (Array.isArray(intro.pitfalls) && intro.pitfalls.length) {
      pages.push({ kind: "pitfalls" });
    }
    return pages;
  }

  async function startLevel(id) {
    const entry = levelEntry(id);
    if (!entry || startingLevel) return;
    startingLevel = id;
    const seq = ++viewSeq;
    renderLoading(entry);
    try {
      const level = await loadLevel(id);
      if (seq !== viewSeq) return;
      state.levelId = id;
      state.level = level;
      state.pages = buildTutorialPages(level);
      state.pageIndex = 0;
      state.view = "tutorial";
      state.result = null;
      document.title = `${level.title} · SQLingo`;
      render();
    } catch (error) {
      if (seq === viewSeq) renderLoadError(entry, error);
    } finally {
      startingLevel = null;
    }
  }

  function advanceTutorial(delta) {
    const nextIndex = state.pageIndex + delta;
    if (nextIndex < 0) return;
    if (nextIndex >= state.pages.length) {
      startQuiz();
      return;
    }
    state.pageIndex = nextIndex;
    render();
    scrollTop();
  }

  function renderTutorial() {
    const level = state.level;
    const pages = state.pages;
    if (!level || !pages.length) {
      renderHome();
      return;
    }
    const page = pages[state.pageIndex];
    const isLast = state.pageIndex === pages.length - 1;
    const progress = ((state.pageIndex + 1) / pages.length) * 100;
    const intro = level.introduction || {};

    let body = "";
    if (page.kind === "overview") {
      body = `
        <header class="tutorial-page-head">
          <span class="eyebrow">Level ${pad2(level.level)} · ${esc(level.difficulty)}</span>
          <h1>${esc(level.title)}</h1>
          <p class="tutorial-lead">${prose(intro.overview)}</p>
          <div class="fact-row">
            <span class="fact"><strong>${(intro.concepts || []).length}</strong> tutorial steps</span>
            <span class="fact"><strong>${(intro.pitfalls || []).length}</strong> pitfalls</span>
            <span class="fact"><strong>${QUIZ_SIZE}</strong> quiz questions</span>
          </div>
        </header>`;
    } else if (page.kind === "concept") {
      const concept = page.concept;
      const examples = (concept.examples || []).map((example, index) => {
        const resultBlock = example.result
          ? `<div class="result-block">
               <span class="block-label">Result</span>
               <pre>${esc(example.result)}</pre>
             </div>`
          : "";
        return `
          <article class="example">
            <div class="example-head">
              <span class="example-label">Example ${index + 1}</span>
            </div>
            <pre class="code-block"><code>${esc(example.sql)}</code></pre>
            ${example.note ? `<p class="example-note">${prose(example.note)}</p>` : ""}
            ${resultBlock}
          </article>`;
      }).join("");

      body = `
        <header class="tutorial-page-head">
          <span class="eyebrow">Tutorial step ${page.index + 1} of ${(intro.concepts || []).length}</span>
          <h2>${esc(concept.name)}</h2>
          <p class="tutorial-lead">${prose(concept.explanation)}</p>
        </header>
        <div class="example-list">${examples}</div>`;
    } else {
      body = `
        <header class="tutorial-page-head">
          <span class="eyebrow">Before you practice</span>
          <h2>Common pitfalls</h2>
        </header>
        <ul class="pitfall-list">
          ${(intro.pitfalls || []).map((pitfall) => `<li>${prose(pitfall)}</li>`).join("")}
        </ul>
        <div class="quiz-callout">
          <strong>Ready for the quiz?</strong>
          <span>The next ${QUIZ_SIZE} questions are drawn at random from this level's ${level.questions.length} questions.</span>
        </div>`;
    }

    app.innerHTML = `
      <section class="tutorial-view">
        <div class="tutorial-topbar">
          <button type="button" class="btn btn-ghost btn-small" data-action="home">← All levels</button>
          <div class="tutorial-topbar-actions">
            <div class="tutorial-status">
              <span>Level ${pad2(level.level)}</span>
              <span class="header-dot" aria-hidden="true"></span>
              <strong>${state.pageIndex + 1} / ${pages.length}</strong>
            </div>
            <button type="button" class="btn btn-ghost btn-small" data-action="skip-quiz">
              Skip to questions <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
        <div class="progress-track" aria-hidden="true"><span style="width: ${progress}%"></span></div>
        <article class="tutorial-card">
          ${body}
        </article>
        <nav class="tutorial-nav" aria-label="Tutorial pages">
          <button type="button" class="btn btn-ghost" data-action="tutorial-back" ${
            state.pageIndex === 0 ? "disabled" : ""
          }>← Back</button>
          <span class="nav-step">Step ${state.pageIndex + 1} of ${pages.length}</span>
          <button type="button" class="btn btn-primary" data-action="tutorial-next">
            ${isLast ? `Start ${QUIZ_SIZE}-question quiz` : "Next"}
            <span aria-hidden="true">→</span>
          </button>
        </nav>
      </section>`;
    document.title = `${level.title} · Tutorial · SQLingo`;
  }

  /* ------------------------------------------------------------------ */
  /* Quiz                                                               */
  /* ------------------------------------------------------------------ */

  function startQuiz() {
    const level = state.level;
    if (!level || !Array.isArray(level.questions) || !level.questions.length) return;
    const chosen = shuffle(level.questions).slice(
      0,
      Math.min(QUIZ_SIZE, level.questions.length)
    );
    state.quiz = chosen.map((question) => ({
      question,
      options: shuffle(question.options || []),
    }));
    state.quizIndex = 0;
    state.answers = [];
    state.result = null;
    state.view = "quiz";
    document.title = `Quiz · ${level.title} · SQLingo`;
    render();
    scrollTop();
  }

  function currentQuizEntry() {
    return state.quiz[state.quizIndex] || null;
  }

  function currentAnswer() {
    return state.answers[state.quizIndex] || null;
  }

  function quizScore() {
    return state.answers.reduce(
      (total, answer) => total + (answer && answer.correct ? 1 : 0),
      0
    );
  }

  function answerQuestion(optionId) {
    const entry = currentQuizEntry();
    if (!entry || currentAnswer()) return;
    const question = entry.question;
    const correct = optionId === question.correctOptionId;
    state.answers[state.quizIndex] = {
      questionId: question.id,
      selectedId: optionId,
      correct,
    };
    render();
    requestAnimationFrame(() => {
      const feedback = app.querySelector(".feedback");
      if (feedback) {
        feedback.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "nearest",
        });
      }
      const next = app.querySelector('[data-action="next-question"]');
      if (next) next.focus({ preventScroll: true });
    });
  }

  function nextQuestion() {
    if (!currentAnswer()) return;
    if (state.quizIndex + 1 < state.quiz.length) {
      state.quizIndex += 1;
      render();
      scrollTop();
    } else {
      finishQuiz();
    }
  }

  function renderDatasets(dataset) {
    if (!Array.isArray(dataset) || !dataset.length) return "";
    return `<div class="datasets">${dataset
      .map((table) => {
        const columns = table.columns || [];
        const rows = table.rows || [];
        const headers = columns
          .map(
            (column) =>
              `<th class="${isNumericType(column.type) ? "is-numeric" : ""}">${esc(
                column.name
              )}<span class="column-type">${esc(column.type)}</span></th>`
          )
          .join("");
        const body = rows
          .map(
            (row) =>
              `<tr>${row
                .map((cell, cellIndex) => {
                  const column = columns[cellIndex] || {};
                  const value =
                    cell === null ? '<span class="null">NULL</span>' : esc(cell);
                  return `<td class="${
                    isNumericType(column.type) ? "is-numeric" : ""
                  }">${value}</td>`;
                })
                .join("")}</tr>`
          )
          .join("");
        return `<div class="dataset">
          <div class="dataset-head">
            <span class="table-name">${esc(table.name)}</span>
            <span class="table-meta">${columns.length} columns · ${rows.length} rows</span>
          </div>
          <div class="table-scroll">
            <table>
              <thead><tr>${headers}</tr></thead>
              <tbody>${body}</tbody>
            </table>
          </div>
        </div>`;
      })
      .join("")}</div>`;
  }

  function renderQuiz() {
    const entry = currentQuizEntry();
    if (!entry) {
      finishQuiz();
      return;
    }
    const level = state.level;
    const question = entry.question;
    const answer = currentAnswer();
    const answered = Boolean(answer);
    const score = quizScore();
    const total = state.quiz.length;
    const isLast = state.quizIndex === total - 1;
    const progress = ((state.quizIndex + (answered ? 1 : 0)) / total) * 100;
    const letters = ["A", "B", "C", "D", "E", "F"];

    const options = entry.options
      .map((option, index) => {
        const isCorrect = answered && option.id === question.correctOptionId;
        const isSelectedWrong =
          answered &&
          option.id === answer.selectedId &&
          option.id !== question.correctOptionId;
        const classes = ["answer-option"];
        if (isCorrect) classes.push("is-correct");
        if (isSelectedWrong) classes.push("is-incorrect");
        if (answered && !isCorrect && !isSelectedWrong) classes.push("is-dimmed");
        const badge = isCorrect
          ? '<span class="option-badge is-correct">Correct answer</span>'
          : isSelectedWrong
            ? '<span class="option-badge is-wrong">Your answer</span>'
            : "";
        return `<button type="button" class="${classes.join(" ")}"
            data-action="answer" data-option-id="${esc(option.id)}"
            ${answered ? "disabled" : ""}>
            <span class="answer-letter">${letters[index] || index + 1}</span>
            <span class="answer-text ${isCodeish(option.text) ? "is-code" : ""}">${inline(
              option.text
            )}</span>
            ${badge}
          </button>`;
      })
      .join("");

    const correctOption =
      question.options.find((option) => option.id === question.correctOptionId) || null;

    const feedback = answered
      ? `<section class="feedback ${answer.correct ? "is-correct" : "is-wrong"}"
            role="status" aria-live="polite" tabindex="-1">
          <div class="feedback-head">
            <span class="feedback-icon" aria-hidden="true">${
              answer.correct ? "✓" : "×"
            }</span>
            <div>
              <strong>${answer.correct ? "Correct!" : "Not quite"}</strong>
            </div>
          </div>
          <div class="feedback-answer">
            <span class="block-label">Correct answer</span>
            <div class="answer-preview ${isCodeish(correctOption?.text) ? "is-code" : ""}">${inline(
              correctOption ? correctOption.text : ""
            )}</div>
          </div>
          <div class="feedback-why">
            <span class="block-label">Why</span>
            <p>${prose(question.explanation)}</p>
          </div>
          <button type="button" class="btn btn-primary feedback-next" data-action="next-question">
            ${isLast ? "See results" : "Next question"} <span aria-hidden="true">→</span>
          </button>
        </section>`
      : `<p class="answer-hint">Choose one answer — or press A–D on your keyboard.</p>`;

    app.innerHTML = `
      <section class="quiz-view">
        <div class="quiz-topbar">
          <button type="button" class="btn btn-ghost btn-small" data-action="home">← All levels</button>
          <div class="quiz-level-label">
            <span>Level ${pad2(level.level)}</span>
            <strong>${esc(level.title)}</strong>
          </div>
          <div class="quiz-counters">
            <span class="counter-pill">Question <strong>${state.quizIndex + 1}</strong> / ${total}</span>
            <span class="counter-pill is-score">✓ <strong>${score}</strong> correct</span>
          </div>
        </div>
        <div class="progress-track" aria-hidden="true"><span style="width: ${progress}%"></span></div>
        <article class="quiz-card ${answered ? "" : "is-entering"}">
          <div class="quiz-card-head">
            <span class="type-pill type-${esc(question.type)}">${esc(question.type)}</span>
            <span class="quiz-position">${state.quizIndex + 1} of ${total}</span>
          </div>
          <h1 class="quiz-prompt">${prose(question.prompt)}</h1>
          ${renderDatasets(question.dataset)}
          ${
            question.query
              ? `<div class="query-block">
                   <span class="block-label">Query</span>
                   <pre class="code-block"><code>${esc(question.query)}</code></pre>
                 </div>`
              : ""
          }
          <div class="answer-list" role="group" aria-label="Answer choices">
            ${options}
          </div>
          ${feedback}
        </article>
      </section>`;
    document.title = `Question ${state.quizIndex + 1} · ${level.title} · SQLingo`;
  }

  /* ------------------------------------------------------------------ */
  /* Results                                                            */
  /* ------------------------------------------------------------------ */

  function finishQuiz() {
    const level = state.level;
    const total = state.quiz.length;
    const score = quizScore();
    const previous = bestFor(level.id);
    const isNewBest = !previous || score > previous.correct;
    if (isNewBest) {
      state.bestScores[level.id] = { correct: score, total };
      saveBestScores();
    }
    state.result = {
      score,
      total,
      percent: total ? Math.round((score / total) * 100) : 0,
      isNewBest,
      previous,
      next: nextLevelEntry(level.id),
    };
    state.view = "result";
    document.title = `Result · ${level.title} · SQLingo`;
    render();
    scrollTop();
  }

  function resultMessage(percent, score, total) {
    if (score === total && total > 0) {
      return "Perfect score. You have mastered this level.";
    }
    if (percent >= 90) return "Outstanding. You are ready for the next level.";
    if (percent >= 70) return "Nice work. A quick review of the missed ideas will lock it in.";
    if (percent >= 50) return "Good start. Revisit the tutorial and try another run.";
    return "Keep going. The tutorial is short, and another run will feel easier.";
  }

  function renderResult() {
    const level = state.level;
    const result = state.result;
    if (!level || !result) {
      renderHome();
      return;
    }
    const best = bestFor(level.id);
    const next = result.next;
    const isFinalLevel = !next;

    app.innerHTML = `
      <section class="result-view">
        <div class="result-card">
          <span class="eyebrow">Level ${pad2(level.level)} complete</span>
          <h1>${esc(level.title)}</h1>

          <div class="score-ring" style="--score: ${result.percent}" role="img"
            aria-label="${result.score} of ${result.total} correct, ${result.percent} percent">
            <div class="score-ring-inner">
              <strong>${result.score}</strong>
              <span>/ ${result.total}</span>
            </div>
          </div>

          <p class="result-message">${resultMessage(result.percent, result.score, result.total)}</p>

          <div class="result-stats">
            <span><strong>${result.score}</strong> correct</span>
            <span><strong>${result.total - result.score}</strong> missed</span>
            <span><strong>${result.percent}%</strong> score</span>
          </div>

          ${
            result.isNewBest
              ? '<span class="new-best">★ New personal best</span>'
              : best
                ? `<span class="best-note">Personal best: ${best.correct}/${best.total}</span>`
                : ""
          }

          <div class="result-divider" aria-hidden="true"></div>

          ${
            isFinalLevel
              ? `<div class="next-level-block">
                   <span class="block-label">Course complete</span>
                   <h2>You finished the final level.</h2>
                   <p>That is all ${readyLevels().length} levels. Revisit any level whenever you like.</p>
                   <div class="result-actions">
                     <button type="button" class="btn btn-primary" data-action="home">Back to all levels</button>
                     <button type="button" class="btn btn-ghost" data-action="retry-quiz">Retake this quiz</button>
                     <button type="button" class="btn btn-ghost" data-action="restart-tutorial">Review tutorial</button>
                   </div>
                 </div>`
              : `<div class="next-level-block">
                   <span class="block-label">What next?</span>
                   <h2>Ready to start Level ${pad2(next.level)}?</h2>
                   <p><strong>${esc(next.title)}</strong> builds on what you just practiced.</p>
                   <div class="result-actions">
                     <button type="button" class="btn btn-primary" data-action="start-level"
                       data-level-id="${esc(next.id)}">
                       Start Level ${pad2(next.level)} <span aria-hidden="true">→</span>
                     </button>
                     <button type="button" class="btn btn-ghost" data-action="retry-quiz">Retake this quiz</button>
                     <button type="button" class="btn btn-ghost" data-action="restart-tutorial">Review tutorial</button>
                     <button type="button" class="btn btn-ghost" data-action="home">All levels</button>
                   </div>
                 </div>`
          }
        </div>
      </section>`;
  }

  /* ------------------------------------------------------------------ */
  /* Routing and events                                                 */
  /* ------------------------------------------------------------------ */

  function render() {
    if (state.view === "home") renderHome();
    else if (state.view === "tutorial") renderTutorial();
    else if (state.view === "quiz") renderQuiz();
    else if (state.view === "result") renderResult();
    else renderHome();
  }

  function restartTutorial() {
    if (!state.level) return;
    state.view = "tutorial";
    state.pageIndex = 0;
    state.pages = buildTutorialPages(state.level);
    render();
    scrollTop();
  }

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-action]");
    if (!trigger) return;
    const action = trigger.dataset.action;

    if (action === "home") {
      renderHome();
      return;
    }
    if (action === "scroll-levels") {
      const levels = document.getElementById("levels");
      if (levels) levels.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
      return;
    }
    if (action === "start-level") {
      startLevel(trigger.dataset.levelId);
      return;
    }
    if (action === "tutorial-next") {
      advanceTutorial(1);
      return;
    }
    if (action === "tutorial-back") {
      advanceTutorial(-1);
      return;
    }
    if (action === "skip-quiz") {
      startQuiz();
      return;
    }
    if (action === "answer") {
      answerQuestion(trigger.dataset.optionId);
      return;
    }
    if (action === "next-question") {
      nextQuestion();
      return;
    }
    if (action === "retry-quiz") {
      startQuiz();
      return;
    }
    if (action === "restart-tutorial") {
      restartTutorial();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (state.view !== "quiz") return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const entry = currentQuizEntry();
    if (!entry) return;

    if (!currentAnswer()) {
      const key = event.key.toLowerCase();
      let index = -1;
      if (key >= "1" && key <= "4") index = Number(key) - 1;
      else if (key >= "a" && key <= "d") index = key.charCodeAt(0) - 97;
      if (index >= 0 && index < entry.options.length) {
        event.preventDefault();
        answerQuestion(entry.options[index].id);
      }
      return;
    }

    if (event.key === "Enter" && !event.target.closest("button")) {
      event.preventDefault();
      nextQuestion();
    }
  });

  /* ------------------------------------------------------------------ */

  renderShellMeta();
  if (!manifest || !Array.isArray(manifest.levels) || !manifest.levels.length) {
    renderMissingData();
  } else {
    renderHome();
  }
})();
