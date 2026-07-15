(function () {
  "use strict";

  const QUESTIONS_PER_SESSION = 15;
  const LETTERS = ["A", "B", "C", "D"];
  const USER_KEY = "tubulopatias_user_name";
  const SCORES_PREFIX = "tubulopatias_best_scores::";

  // Cole aqui a URL do seu Google Apps Script (Web App) para acompanhar quem usa o
  // app e as respostas da pesquisa numa Planilha Google. Enquanto estiver vazia,
  // nada é enviado e o app funciona normalmente (só local, como antes).
  const SHEET_WEBHOOK_URL = "";

  function sendToSheet(payload) {
    if (!SHEET_WEBHOOK_URL) return;
    try {
      fetch(SHEET_WEBHOOK_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch (e) {
      // falha silenciosa - não deve travar a experiência do usuário
    }
  }

  const screens = {
    login: document.getElementById("screen-login"),
    home: document.getElementById("screen-home"),
    quiz: document.getElementById("screen-quiz"),
    summary: document.getElementById("screen-summary"),
  };

  let state = null; // sessão atual
  let currentUser = null;

  function showScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove("active"));
    screens[name].classList.add("active");
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------------- Usuário / login ----------------

  function getSavedUser() {
    return localStorage.getItem(USER_KEY) || "";
  }

  function setSavedUser(name) {
    localStorage.setItem(USER_KEY, name);
  }

  function scoresKey(name) {
    return SCORES_PREFIX + name;
  }

  function loadBestScores() {
    try {
      return JSON.parse(localStorage.getItem(scoresKey(currentUser))) || {};
    } catch (e) {
      return {};
    }
  }

  function saveBestScore(moduleNum, score) {
    const best = loadBestScores();
    if (!best[moduleNum] || score > best[moduleNum]) {
      best[moduleNum] = score;
      localStorage.setItem(scoresKey(currentUser), JSON.stringify(best));
    }
  }

  function renderBestScores() {
    const best = loadBestScores();
    document.querySelectorAll("[data-best-for]").forEach((el) => {
      const m = el.getAttribute("data-best-for");
      el.textContent = best[m] != null ? `Melhor resultado: ${best[m]}/${QUESTIONS_PER_SESSION}` : "";
    });
  }

  function enterAsUser(name) {
    currentUser = name.trim();
    if (!currentUser) return;
    setSavedUser(currentUser);
    document.getElementById("home-greeting").textContent = `Olá, ${currentUser}! Escolha um módulo para começar.`;
    renderBestScores();
    showScreen("home");
  }

  document.getElementById("login-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const nameInput = document.getElementById("login-name");
    const name = nameInput.value.trim();
    enterAsUser(name);
    if (name) sendToSheet({ type: "login", name });
  });

  document.getElementById("btn-switch-user").addEventListener("click", () => {
    document.getElementById("login-name").value = currentUser || "";
    showScreen("login");
  });

  // ---------------- Início de sessão ----------------

  function startSession(moduleNum) {
    const pool = QUESTIONS.filter((q) => q.module === moduleNum);
    const picked = shuffle(pool).slice(0, QUESTIONS_PER_SESSION);

    state = {
      moduleNum,
      questions: picked,
      index: 0,
      score: 0,
      answered: false,
      topicStats: {}, // topic -> {correct, total}
      review: [], // { q, options, correct, chosen, isCorrect, why, topic }
    };

    showScreen("quiz");
    renderQuestion();
  }

  function currentQuestion() {
    return state.questions[state.index];
  }

  function renderQuestion() {
    const q = currentQuestion();
    state.answered = false;

    document.getElementById("progress-fill").style.width =
      ((state.index) / state.questions.length) * 100 + "%";
    document.getElementById("progress-label").textContent =
      `Questão ${state.index + 1} de ${state.questions.length}`;
    document.getElementById("quiz-score-live").textContent = `${state.score} acertos`;

    document.getElementById("card-topic").textContent = TOPICS[q.topic] || q.topic;
    document.getElementById("card-question").textContent = q.q;

    const optionsWrap = document.getElementById("card-options");
    optionsWrap.innerHTML = "";
    q.options.forEach((optText, i) => {
      const btn = document.createElement("button");
      btn.className = "option-btn";
      btn.innerHTML = `<span class="opt-letter">${LETTERS[i]}</span><span>${optText}</span>`;
      btn.addEventListener("click", () => selectAnswer(i));
      optionsWrap.appendChild(btn);
    });

    document.getElementById("card-feedback").innerHTML = "";
    document.getElementById("card-feedback").className = "card-feedback";
    document.getElementById("btn-next").disabled = true;

    // re-trigger card animation
    const card = document.getElementById("question-card");
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "";
  }

  function selectAnswer(choiceIndex) {
    if (state.answered) return;
    state.answered = true;

    const q = currentQuestion();
    const isCorrect = choiceIndex === q.correct;

    if (!state.topicStats[q.topic]) state.topicStats[q.topic] = { correct: 0, total: 0 };
    state.topicStats[q.topic].total += 1;
    if (isCorrect) {
      state.topicStats[q.topic].correct += 1;
      state.score += 1;
    }

    state.review.push({
      q: q.q,
      options: q.options,
      correct: q.correct,
      chosen: choiceIndex,
      isCorrect,
      why: q.why,
      topic: q.topic,
    });

    const buttons = document.querySelectorAll(".option-btn");
    buttons.forEach((btn, i) => {
      btn.disabled = true;
      if (i === q.correct) btn.classList.add("correct");
      else if (i === choiceIndex) btn.classList.add("wrong");
      else btn.classList.add("dim");
    });

    const feedback = document.getElementById("card-feedback");
    const headline = isCorrect
      ? "Correto! Muito bem."
      : `Incorreto. A resposta certa é ${LETTERS[q.correct]}) ${q.options[q.correct]}`;
    const whyHtml = q.why ? `<div class="feedback-why">${q.why}</div>` : "";
    feedback.innerHTML = `<div class="feedback-headline">${headline}</div>${whyHtml}`;
    feedback.className = "card-feedback " + (isCorrect ? "ok" : "bad");

    document.getElementById("quiz-score-live").textContent = `${state.score} acertos`;
    document.getElementById("btn-next").disabled = false;
  }

  function goNext() {
    if (!state.answered) return;
    state.index += 1;
    if (state.index >= state.questions.length) {
      finishSession();
    } else {
      renderQuestion();
    }
  }

  function finishSession() {
    document.getElementById("progress-fill").style.width = "100%";
    saveBestScore(state.moduleNum, state.score);
    sendToSheet({
      type: "session_complete",
      name: currentUser,
      module: state.moduleNum,
      score: state.score,
      total: state.questions.length,
    });
    renderSummary();
    resetSurvey();
    showScreen("summary");
  }

  // ---------------- Resumo ----------------

  function renderSummary() {
    const total = state.questions.length;
    const score = state.score;
    const pct = Math.round((score / total) * 100);

    document.getElementById("summary-ring").style.setProperty("--pct", pct);
    document.getElementById("summary-score-text").textContent = `${score}/${total}`;

    let title, subtitle;
    if (pct >= 85) { title = "Excelente domínio!"; subtitle = "Você mostrou ótimo conhecimento do conteúdo deste módulo."; }
    else if (pct >= 70) { title = "Bom desempenho!"; subtitle = "Você está indo bem — vale revisar alguns pontos específicos."; }
    else if (pct >= 50) { title = "Desempenho razoável"; subtitle = "Há espaço para reforçar alguns tópicos importantes."; }
    else { title = "Sessão concluída"; subtitle = "Vale revisar os slides e refazer o módulo para consolidar o conteúdo."; }
    document.getElementById("summary-title").textContent = `${title}`;
    document.getElementById("summary-subtitle").textContent = currentUser ? `${currentUser}, ${subtitle.charAt(0).toLowerCase()}${subtitle.slice(1)}` : subtitle;

    const topicRows = Object.entries(state.topicStats).map(([code, stat]) => ({
      code,
      label: TOPICS[code] || code,
      correct: stat.correct,
      total: stat.total,
      pct: stat.total ? Math.round((stat.correct / stat.total) * 100) : 0,
    }));
    topicRows.sort((a, b) => b.pct - a.pct);

    const listEl = document.getElementById("topics-list");
    listEl.innerHTML = "";
    topicRows.forEach((t) => {
      const row = document.createElement("div");
      row.className = "topic-row";
      const barClass = t.pct >= 70 ? "" : t.pct >= 40 ? "low" : "veryLow";
      row.innerHTML = `
        <div class="topic-row-head"><span>${t.label}</span><strong>${t.correct}/${t.total}</strong></div>
        <div class="topic-bar-track"><div class="topic-bar-fill ${barClass}" style="width:${t.pct}%"></div></div>
      `;
      listEl.appendChild(row);
    });

    const strongEl = document.getElementById("topics-strong");
    const weakEl = document.getElementById("topics-weak");
    strongEl.innerHTML = "";
    weakEl.innerHTML = "";

    const strong = topicRows.filter((t) => t.pct >= 70);
    const weak = topicRows.filter((t) => t.pct < 70);

    strong.slice(0, 5).forEach((t) => {
      const li = document.createElement("li");
      li.textContent = `${t.label} (${t.correct}/${t.total})`;
      strongEl.appendChild(li);
    });
    weak.slice(0, 5).forEach((t) => {
      const li = document.createElement("li");
      li.textContent = `${t.label} (${t.correct}/${t.total})`;
      weakEl.appendChild(li);
    });

    renderReview();
  }

  function renderReview() {
    const reviewEl = document.getElementById("review-list");
    reviewEl.innerHTML = "";
    state.review.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "review-item " + (item.isCorrect ? "review-ok" : "review-bad");
      const optionsHtml = item.options.map((opt, i) => {
        let cls = "review-opt";
        if (i === item.correct) cls += " review-opt-correct";
        else if (i === item.chosen) cls += " review-opt-chosen-wrong";
        return `<div class="${cls}">${LETTERS[i]}) ${opt}</div>`;
      }).join("");
      row.innerHTML = `
        <div class="review-head">
          <span class="review-num">${idx + 1}</span>
          <span class="review-status">${item.isCorrect ? "✓ Acertou" : "✗ Errou"}</span>
          <span class="review-topic-tag">${TOPICS[item.topic] || item.topic}</span>
        </div>
        <div class="review-q">${item.q}</div>
        <div class="review-options">${optionsHtml}</div>
        ${item.why ? `<div class="review-why">${item.why}</div>` : ""}
      `;
      reviewEl.appendChild(row);
    });
  }

  // ---------------- Pesquisa de satisfação ----------------

  let surveyChoice = null;

  document.querySelectorAll("[data-survey-choice]").forEach((btn) => {
    btn.addEventListener("click", () => {
      surveyChoice = btn.getAttribute("data-survey-choice");
      document.querySelectorAll(".survey-choice").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
    });
  });

  document.getElementById("btn-survey-submit").addEventListener("click", () => {
    const submitBtn = document.getElementById("btn-survey-submit");
    if (!surveyChoice) {
      submitBtn.textContent = "Escolha Sim ou Não antes de enviar";
      return;
    }
    submitBtn.textContent = "Resposta enviada ✓";
    submitBtn.disabled = true;
    document.querySelectorAll(".survey-choice").forEach((b) => (b.disabled = true));
    const commentEl = document.getElementById("survey-comment");
    sendToSheet({
      type: "survey",
      name: currentUser,
      surveyChoice,
      surveyComment: commentEl.value.trim(),
    });
    commentEl.disabled = true;
  });

  function resetSurvey() {
    surveyChoice = null;
    document.querySelectorAll(".survey-choice").forEach((b) => {
      b.classList.remove("selected");
      b.disabled = false;
    });
    document.getElementById("survey-comment").value = "";
    document.getElementById("survey-comment").disabled = false;
    const submitBtn = document.getElementById("btn-survey-submit");
    submitBtn.disabled = false;
    submitBtn.textContent = "Enviar resposta";
  }

  // ---------------- Eventos ----------------

  document.querySelectorAll("[data-start-module]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const moduleNum = parseInt(btn.getAttribute("data-start-module"), 10);
      startSession(moduleNum);
    });
  });

  document.getElementById("btn-next").addEventListener("click", goNext);

  document.getElementById("btn-quit").addEventListener("click", () => {
    if (confirm("Sair da sessão atual? Seu progresso nesta tentativa será perdido.")) {
      renderBestScores();
      showScreen("home");
    }
  });

  document.getElementById("btn-back-home").addEventListener("click", () => {
    renderBestScores();
    showScreen("home");
  });

  document.getElementById("btn-retry").addEventListener("click", () => {
    startSession(state.moduleNum);
  });

  // ---------------- Início ----------------
  const savedUser = getSavedUser();
  if (savedUser) {
    enterAsUser(savedUser);
  } else {
    showScreen("login");
  }
})();
