// ============ QuizBlast game engine ============
(() => {
  "use strict";

  const STORAGE_CUSTOM = "quizblast.customQuizzes";
  const STORAGE_SCORES = "quizblast.highScores";
  const BASE_POINTS = 1000;
  const STREAK_BONUS = 100;
  const MAX_STREAK_BONUS = 500;
  const TICK_MS = 100;

  const $ = (sel) => document.querySelector(sel);

  // ---------- state ----------
  const state = {
    quiz: null,
    order: [],
    qIndex: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    correctCount: 0,
    nickname: "Player",
    timerId: null,
    timeLeftMs: 0,
    timeTotalMs: 0,
    answered: false,
  };

  // ---------- storage ----------
  const loadJSON = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };
  const saveJSON = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
  };

  const getCustomQuizzes = () => loadJSON(STORAGE_CUSTOM, []);
  const getAllQuizzes = () => [...BUILTIN_QUIZZES, ...getCustomQuizzes()];
  const getScores = () => loadJSON(STORAGE_SCORES, {});

  const recordScore = (quizId, quizTitle, name, score) => {
    const all = getScores();
    const entry = all[quizId] || { title: quizTitle, scores: [] };
    entry.title = quizTitle;
    entry.scores.push({ name, score, date: Date.now() });
    entry.scores.sort((a, b) => b.score - a.score);
    entry.scores = entry.scores.slice(0, 5);
    all[quizId] = entry;
    saveJSON(STORAGE_SCORES, all);
    return entry.scores[0].score === score && entry.scores[0].name === name;
  };

  const bestScoreFor = (quizId) => {
    const entry = getScores()[quizId];
    return entry && entry.scores.length ? entry.scores[0] : null;
  };

  // ---------- sound (Web Audio, no assets) ----------
  let audioCtx = null;
  const beep = (freq, durMs, type = "sine", gainVal = 0.12, when = 0) => {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = audioCtx.currentTime + when;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainVal, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + durMs / 1000);
    } catch { /* audio unavailable */ }
  };
  const sfx = {
    correct: () => { beep(660, 120, "triangle"); beep(880, 160, "triangle", 0.12, 0.1); beep(1320, 220, "triangle", 0.1, 0.2); },
    wrong: () => { beep(220, 240, "sawtooth", 0.08); beep(160, 320, "sawtooth", 0.08, 0.12); },
    tick: () => beep(980, 45, "square", 0.04),
    start: () => { beep(523, 130, "triangle"); beep(659, 130, "triangle", 0.12, 0.13); beep(784, 200, "triangle", 0.12, 0.26); },
    fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => beep(f, 240, "triangle", 0.12, i * 0.14)); },
  };

  // ---------- screens ----------
  const showScreen = (id) => {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    $(id).classList.add("active");
    window.scrollTo(0, 0);
  };

  // ---------- quiz select ----------
  const renderQuizList = () => {
    const list = $("#quiz-list");
    list.innerHTML = "";
    getAllQuizzes().forEach((quiz) => {
      const card = document.createElement("button");
      card.className = "quiz-card";
      const best = bestScoreFor(quiz.id);
      card.innerHTML = `
        <span class="quiz-emoji">${escapeHTML(quiz.emoji || "❓")}</span>
        <h3>${escapeHTML(quiz.title)}</h3>
        <span class="quiz-meta">${quiz.questions.length} questions</span>
        <span class="quiz-best">${best ? `Best: ${best.score.toLocaleString()} (${escapeHTML(best.name)})` : "No plays yet — be first!"}</span>
      `;
      if (quiz.custom) {
        const del = document.createElement("button");
        del.className = "quiz-delete";
        del.textContent = "🗑 delete";
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          if (confirm(`Delete "${quiz.title}"? This cannot be undone.`)) {
            saveJSON(STORAGE_CUSTOM, getCustomQuizzes().filter((q) => q.id !== quiz.id));
            renderQuizList();
          }
        });
        card.appendChild(del);
      }
      card.addEventListener("click", () => openLobby(quiz));
      list.appendChild(card);
    });
  };

  const openLobby = (quiz) => {
    state.quiz = quiz;
    $("#lobby-quiz-title").textContent = `${quiz.emoji || "❓"} ${quiz.title}`;
    $("#lobby-quiz-meta").textContent = `${quiz.questions.length} questions · answer fast for bonus points!`;
    showScreen("#screen-lobby");
    $("#nickname").focus();
  };

  // ---------- game flow ----------
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const startGame = () => {
    if (!state.quiz) return;
    const nick = $("#nickname").value.trim();
    state.nickname = nick || "Player";
    state.order = shuffle(state.quiz.questions.map((_, i) => i));
    state.qIndex = 0;
    state.score = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.correctCount = 0;
    showScreen("#screen-game");
    sfx.start();
    showQuestion();
  };

  const currentQuestion = () => state.quiz.questions[state.order[state.qIndex]];

  const showQuestion = () => {
    const q = currentQuestion();
    state.answered = false;
    $("#game-progress").textContent = `Q ${state.qIndex + 1}/${state.order.length}`;
    $("#game-score").textContent = state.score.toLocaleString();
    $("#game-streak").textContent = state.streak >= 2 ? `🔥 streak ×${state.streak}` : "";
    $("#reveal-overlay").classList.remove("show");

    const grid = $("#answers-grid");
    const buttons = grid.querySelectorAll(".answer");
    q.answers.forEach((text, i) => {
      const btn = buttons[i];
      btn.classList.remove("dimmed", "correct-flash", "hidden-answer");
      btn.classList.toggle("hidden-answer", !text);
      btn.disabled = !text;
      btn.querySelector(".answer-label").textContent = text || "";
    });

    // brief "Get Ready" beat, then reveal the question and start the clock
    $("#question-text").textContent = "";
    $("#timer-big").textContent = "";
    $("#get-ready").classList.add("show");
    grid.style.visibility = "hidden";
    setTimeout(() => {
      $("#get-ready").classList.remove("show");
      $("#question-text").textContent = q.text;
      grid.style.visibility = "visible";
      startTimer((q.time || 20) * 1000);
    }, 900);
  };

  const startTimer = (totalMs) => {
    stopTimer();
    state.timeTotalMs = totalMs;
    state.timeLeftMs = totalMs;
    let lastWholeSecond = Math.ceil(totalMs / 1000);
    updateTimerUI();
    state.timerId = setInterval(() => {
      state.timeLeftMs -= TICK_MS;
      const whole = Math.ceil(state.timeLeftMs / 1000);
      if (whole !== lastWholeSecond) {
        lastWholeSecond = whole;
        if (whole <= 5 && whole > 0) sfx.tick();
      }
      if (state.timeLeftMs <= 0) {
        state.timeLeftMs = 0;
        updateTimerUI();
        onAnswer(-1); // time's up
        return;
      }
      updateTimerUI();
    }, TICK_MS);
  };

  const stopTimer = () => {
    if (state.timerId) clearInterval(state.timerId);
    state.timerId = null;
  };

  const updateTimerUI = () => {
    const frac = state.timeTotalMs ? state.timeLeftMs / state.timeTotalMs : 0;
    const bar = $("#timer-bar");
    bar.style.width = `${frac * 100}%`;
    bar.classList.toggle("danger", frac < 0.25);
    $("#timer-big").textContent = Math.ceil(state.timeLeftMs / 1000);
  };

  const onAnswer = (choice) => {
    if (state.answered) return;
    state.answered = true;
    stopTimer();

    const q = currentQuestion();
    const isCorrect = choice === q.correct;
    const buttons = $("#answers-grid").querySelectorAll(".answer");
    buttons.forEach((btn, i) => {
      btn.disabled = true;
      if (i === q.correct) btn.classList.add("correct-flash");
      else btn.classList.add("dimmed");
    });

    let points = 0;
    if (isCorrect) {
      const speedFrac = state.timeTotalMs ? state.timeLeftMs / state.timeTotalMs : 0;
      points = Math.round(BASE_POINTS * (0.5 + 0.5 * speedFrac));
      state.streak += 1;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      if (state.streak >= 2) points += Math.min((state.streak - 1) * STREAK_BONUS, MAX_STREAK_BONUS);
      state.score += points;
      state.correctCount += 1;
      sfx.correct();
    } else {
      state.streak = 0;
      sfx.wrong();
    }

    setTimeout(() => showReveal(isCorrect, points, choice === -1), 900);
  };

  const showReveal = (isCorrect, points, timedOut) => {
    const q = currentQuestion();
    const verdict = $("#reveal-verdict");
    if (isCorrect) {
      verdict.textContent = pick(["Correct! 🎉", "Nailed it! ⚡", "Brilliant! 🌟", "You got it! ✅"]);
      verdict.className = "reveal-verdict ok";
      $("#reveal-points").textContent = `+${points.toLocaleString()} points` + (state.streak >= 2 ? ` · 🔥 streak ×${state.streak}` : "");
    } else {
      verdict.textContent = timedOut ? "Time's up! ⏰" : pick(["Not quite! 🤔", "Oops! ❌", "So close! 😅"]);
      verdict.className = "reveal-verdict bad";
      $("#reveal-points").textContent = `The answer was: ${q.answers[q.correct]}`;
    }
    $("#reveal-fact").textContent = q.fact || "";
    const nextBtn = $("#reveal-overlay .btn");
    nextBtn.textContent = state.qIndex + 1 >= state.order.length ? "See Results 🏁" : "Next →";
    $("#reveal-overlay").classList.add("show");
    nextBtn.focus();
  };

  const nextQuestion = () => {
    $("#reveal-overlay").classList.remove("show");
    state.qIndex += 1;
    if (state.qIndex >= state.order.length) return finishGame();
    showQuestion();
  };

  const finishGame = () => {
    const total = state.order.length;
    const pct = Math.round((state.correctCount / total) * 100);
    const isTopScore = recordScore(state.quiz.id, state.quiz.title, state.nickname, state.score);

    $("#results-trophy").textContent = pct === 100 ? "👑" : pct >= 70 ? "🏆" : pct >= 40 ? "🎖" : "💪";
    $("#results-headline").textContent =
      pct === 100 ? `Perfect run, ${state.nickname}!` :
      pct >= 70 ? `Great job, ${state.nickname}!` :
      pct >= 40 ? `Nice effort, ${state.nickname}!` :
      `Keep practicing, ${state.nickname}!`;
    $("#results-score").textContent = state.score.toLocaleString();
    $("#results-stats").innerHTML = `
      <span>✅ ${state.correctCount}/${total} correct</span>
      <span>🎯 ${pct}%</span>
      <span>🔥 best streak ×${state.bestStreak}</span>
    `;
    $("#results-medal").textContent = isTopScore && state.score > 0 ? "🥇 New top score for this quiz!" : "";
    showScreen("#screen-results");
    sfx.fanfare();
    if (pct >= 40) launchConfetti();
  };

  // ---------- confetti ----------
  let confettiRAF = null;
  const launchConfetti = () => {
    const canvas = $("#confetti-canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ["#ffd21f", "#e21b3c", "#1368ce", "#26890c", "#ff8a3d", "#ffffff"];
    const pieces = Array.from({ length: 140 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.5,
      w: 6 + Math.random() * 8,
      h: 8 + Math.random() * 10,
      vy: 2 + Math.random() * 3.5,
      vx: -1.5 + Math.random() * 3,
      rot: Math.random() * Math.PI,
      vr: -0.12 + Math.random() * 0.24,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    const started = performance.now();
    cancelAnimationFrame(confettiRAF);
    const frame = (now) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (now - started < 4500) confettiRAF = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    confettiRAF = requestAnimationFrame(frame);
  };

  // ---------- high scores ----------
  const renderScores = () => {
    const wrap = $("#scores-list");
    wrap.innerHTML = "";
    const all = getScores();
    const ids = Object.keys(all).filter((id) => all[id].scores.length);
    if (!ids.length) {
      wrap.innerHTML = `<div class="scores-empty">No scores yet — play a quiz to claim the top spot! 🚀</div>`;
      return;
    }
    ids.forEach((id) => {
      const entry = all[id];
      const box = document.createElement("div");
      box.className = "scores-quiz";
      box.innerHTML = `<h3>${escapeHTML(entry.title)}</h3>` + entry.scores
        .map((s, i) => `<div class="scores-row"><span>${["🥇", "🥈", "🥉", "4.", "5."][i]} ${escapeHTML(s.name)}</span><span>${s.score.toLocaleString()}</span></div>`)
        .join("");
      wrap.appendChild(box);
    });
  };

  // ---------- quiz builder ----------
  const builderAddQuestion = (data) => {
    const container = $("#builder-questions");
    const idx = container.children.length;
    const q = document.createElement("div");
    q.className = "builder-q";
    q.innerHTML = `
      <div class="builder-q-head">
        <span>Question ${idx + 1}</span>
        <button class="builder-remove" type="button">✕ remove</button>
      </div>
      <input type="text" class="bq-text" maxlength="140" placeholder="Type your question…" value="${escapeAttr(data?.text || "")}" />
      ${[0, 1, 2, 3].map((i) => `
        <div class="builder-answer-row">
          <input type="radio" name="bq-correct-${idx}-${Date.now()}" value="${i}" ${((data?.correct ?? 0) === i) ? "checked" : ""} title="Mark as correct answer" />
          <input type="text" class="bq-answer" maxlength="80" placeholder="Answer ${i + 1}${i > 1 ? " (optional)" : ""}" value="${escapeAttr(data?.answers?.[i] || "")}" />
        </div>`).join("")}
    `;
    q.querySelector(".builder-remove").addEventListener("click", () => {
      q.remove();
      [...container.children].forEach((child, i) => {
        child.querySelector(".builder-q-head span").textContent = `Question ${i + 1}`;
      });
    });
    container.appendChild(q);
  };

  const saveCustomQuiz = () => {
    const title = $("#builder-title").value.trim();
    if (!title) return alert("Give your quiz a title first!");
    const emoji = $("#builder-emoji").value.trim() || "📚";
    const questions = [];
    for (const qEl of $("#builder-questions").children) {
      const text = qEl.querySelector(".bq-text").value.trim();
      const answers = [...qEl.querySelectorAll(".bq-answer")].map((a) => a.value.trim());
      const correct = Number(qEl.querySelector("input[type=radio]:checked")?.value ?? 0);
      if (!text) continue;
      if (!answers[0] || !answers[1]) return alert(`"${text}" needs at least 2 answers.`);
      if (!answers[correct]) return alert(`"${text}": the correct answer can't be an empty option.`);
      questions.push({ text, answers, correct, time: 20 });
    }
    if (!questions.length) return alert("Add at least one complete question!");

    const custom = getCustomQuizzes();
    custom.push({ id: `custom-${Date.now()}`, title, emoji, custom: true, questions });
    saveJSON(STORAGE_CUSTOM, custom);
    alert(`Saved "${title}" with ${questions.length} question${questions.length > 1 ? "s" : ""}! 🎉`);
    $("#builder-title").value = "";
    $("#builder-emoji").value = "";
    $("#builder-questions").innerHTML = "";
    builderAddQuestion();
    renderQuizList();
    showScreen("#screen-select");
  };

  // ---------- utils ----------
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const escapeAttr = escapeHTML;

  // ---------- wiring ----------
  document.addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    switch (action) {
      case "go-home": showScreen("#screen-home"); break;
      case "show-quizzes": renderQuizList(); showScreen("#screen-select"); break;
      case "show-scores": renderScores(); showScreen("#screen-scores"); break;
      case "show-builder":
        if (!$("#builder-questions").children.length) builderAddQuestion();
        showScreen("#screen-builder");
        break;
      case "start-game": startGame(); break;
      case "next-question": nextQuestion(); break;
      case "replay": startGame(); break;
      case "add-question": builderAddQuestion(); break;
      case "save-quiz": saveCustomQuiz(); break;
    }
  });

  $("#answers-grid").querySelectorAll(".answer").forEach((btn, i) => {
    btn.addEventListener("click", () => onAnswer(i));
  });

  $("#nickname").addEventListener("keydown", (e) => {
    if (e.key === "Enter") startGame();
  });

  // keyboard shortcuts: 1-4 answer during a question
  document.addEventListener("keydown", (e) => {
    if (!$("#screen-game").classList.contains("active")) return;
    if ($("#reveal-overlay").classList.contains("show")) {
      if (e.key === "Enter") nextQuestion();
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= 4) {
      const btn = $("#answers-grid").querySelectorAll(".answer")[n - 1];
      if (btn && !btn.disabled) onAnswer(n - 1);
    }
  });
})();
