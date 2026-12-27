const SUPABASE_URL = "https://pqcgqcadbgqeccychsao.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__zXTHhXwNWKVN8rGnKVjLw_GyXeOHTN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const loginPage = document.querySelector("#login-page");
const signupPage = document.querySelector("#signup-page");
const homePage = document.querySelector("#home-page");
const examPage = document.querySelector("#exam-page");
const resultPage = document.querySelector("#result-page");
const profilePage = document.querySelector("#profile-page");
const helpPage = document.querySelector("#help-page");
const adminPanel = document.querySelector("#admin-panel");
const adminPage = document.querySelector("#admin-page");
const message = document.querySelector("#message");
const questionsContainer = document.querySelector("#questions-container");
const examForm = document.querySelector("#exam-form");

let activeAttempt = null;
let activeQuestions = [];
let selectedAnswers = new Map();
let currentQuestionIndex = 0;
let timerInterval = null;
let pendingSaves = new Set();
let submittingExam = false;
let completedAttemptId = null;
let examHistory = [];
let adminFeedbackReports = [];

function showPage(page) {
  loginPage.classList.toggle("hidden", page !== "login");
  signupPage.classList.toggle("hidden", page !== "signup");
  homePage.classList.toggle("hidden", page !== "home");
  examPage.classList.toggle("hidden", page !== "exam");
  resultPage.classList.toggle("hidden", page !== "result");
  profilePage.classList.toggle("hidden", page !== "profile");
  helpPage.classList.toggle("hidden", page !== "help");
  adminPage.classList.toggle("hidden", page !== "admin");
  message.textContent = "";

  if (page === "profile") loadProfile();
  if (page === "home") loadHome();
}

document.querySelector("#show-signup").addEventListener("click", () => showPage("signup"));
document.querySelector("#show-login").addEventListener("click", () => showPage("login"));
document.querySelector("#show-help").addEventListener("click", () => showPage("help"));
document.querySelector("#back-from-help").addEventListener("click", () => showPage("home"));
document.querySelector("#show-profile").addEventListener("click", () => showPage("profile"));
document.querySelector("#back-from-profile").addEventListener("click", () => showPage("home"));
document.querySelector("#back-to-home").addEventListener("click", () => showPage("home"));

// Estes eventos ficam no nível principal do arquivo, não dentro do formulário de cadastro.
document.querySelector("#show-admin-page").addEventListener("click", async () => {
  await loadAdminPanel();

  if (!adminPanel.classList.contains("hidden")) {
    showPage("admin");
  }
});

document.querySelector("#back-from-admin").addEventListener("click", () => {
  showPage("home");
});

document.querySelector("#resend-confirmation").addEventListener("click", async () => {
  const email = document.querySelector("#login-email").value.trim();

  if (!email) {
    message.textContent = "Digite seu e-mail no campo de login primeiro.";
    return;
  }

  message.textContent = "Enviando novo e-mail de confirmação...";

  const { error } = await db.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: "https://andrei-silva-ventura.github.io/Extencionista/"
    }
  });

  if (error) {
    message.textContent = "Não foi possível reenviar o e-mail: " + error.message;
    return;
  }

  message.textContent =
    "Solicitação enviada. Confira sua caixa de entrada e use o link mais recente.";
});

document.querySelector("#signup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Criando conta...";

  const fullName = document.querySelector("#signup-name").value.trim();
  const age = Number(document.querySelector("#signup-age").value);
  const username = document.querySelector("#signup-username").value.trim().toLowerCase();
  const email = document.querySelector("#signup-email").value.trim();
  const password = document.querySelector("#signup-password").value;
  const confirmPassword = document.querySelector("#signup-confirm-password").value;

  if (password !== confirmPassword) {
    message.textContent = "As senhas não são iguais.";
    return;
  }

 const { data, error } = await db.auth.signUp({
  email,
  password,
  options: {
    data: {
      username,
      full_name: fullName,
      age
    },
    emailRedirectTo: "https://andrei-silva-ventura.github.io/Extencionista/"
  }
});

if (error) {
  message.textContent = error.message;
  return;
}

if (data.session) {
  await db.auth.signOut();
}

document.querySelector("#signup-form").reset();
showPage("login");
message.textContent =
  "Conta criada. Se o Supabase pedir confirmação por e-mail, confirme antes de entrar.";
  if (data.session && data.user) {
    const { error: profileError } = await db.from("profiles").insert({
      id: data.user.id,
      username,
      full_name: fullName,
      age
    });
    if (profileError) {
      message.textContent = "A conta foi criada, mas houve um problema ao salvar o perfil: " + profileError.message;
      return;
    }
    await db.auth.signOut();
  }

  document.querySelector("#signup-form").reset();
  showPage("login");
  message.textContent = "Conta criada. Se o Supabase pedir confirmação por e-mail, confirme antes de entrar.";
});

document.querySelector("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Entrando...";

  const email = document.querySelector("#login-email").value.trim();
  const password = document.querySelector("#login-password").value;

  const { error } = await db.auth.signInWithPassword({ email, password });

  if (error) {
    const errorCode = String(error.code || "").toLowerCase();
    const errorMessage = String(error.message || "").toLowerCase();

    if (
      errorCode === "email_not_confirmed" ||
      errorMessage.includes("email not confirmed")
    ) {
      message.textContent =
        "Você precisa confirmar seu e-mail antes de entrar. " +
        "Abra a mensagem de confirmação ou clique em “Reenviar e-mail de confirmação”.";
      return;
    }

    message.textContent = "Não foi possível entrar. Confira seu e-mail e senha.";
    return;
  }

  showPage("home");
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  stopTimer();
  const { error } = await db.auth.signOut();
  if (error) {
    message.textContent = "Não foi possível sair: " + error.message;
    return;
  }
  adminPanel.classList.add("hidden");
  document.querySelector("#show-admin-page").classList.add("hidden");
  showPage("login");
});

async function loadHome() {
  await Promise.all([loadAdminPanel(), loadPublishedExams(), loadActiveAttempt(), loadHistory()]);
}

async function loadAdminPanel() {
  const adminButton = document.querySelector("#show-admin-page");
  adminButton.classList.add("hidden");
  adminPanel.classList.add("hidden");

  const { data, error } = await db.rpc("is_current_user_admin");
  if (error) {
    message.textContent = "Não foi possível verificar a permissão de administrador: " + error.message;
    return;
  }
  if (!data) return;

  adminPanel.classList.remove("hidden");
  adminButton.classList.remove("hidden");
  await Promise.all([loadAdminExams(), loadAdminUsers(), loadAdminReports()]);
}

async function loadAdminReports() {
  const list = document.querySelector("#report-list");
  const summary = document.querySelector("#report-summary");

  list.textContent = "Carregando feedbacks...";
  summary.replaceChildren();

  const { data, error } = await db.rpc("admin_get_exam_reports");

  if (error) {
    list.textContent = "Não foi possível carregar os relatórios: " + error.message;
    return;
  }

  const reports = data || [];
  const scoredReports = reports.filter(report => report.score != null);

  adminFeedbackReports = reports.filter(
    report => report.feedback_rating != null
  );

  const averageScore = scoredReports.length
    ? scoredReports.reduce((sum, report) => sum + Number(report.score), 0) /
      scoredReports.length
    : null;

  const averageRating = adminFeedbackReports.length
    ? adminFeedbackReports.reduce(
        (sum, report) => sum + Number(report.feedback_rating), 0
      ) / adminFeedbackReports.length
    : null;

  addStatCard(summary, "Tentativas", String(reports.length));
  addStatCard(
    summary,
    "Média das notas",
    averageScore === null ? "Sem notas" : `${averageScore.toFixed(2)}%`
  );
  addStatCard(
    summary,
    "Feedbacks recebidos",
    String(adminFeedbackReports.length)
  );
  addStatCard(
    summary,
    "Média das avaliações",
    averageRating === null ? "Sem avaliações" : `${averageRating.toFixed(2)} / 5`
  );

  renderAdminFeedbacks();
}

function renderAdminFeedbacks() {
  const list = document.querySelector("#report-list");
  const selectedRating =
    document.querySelector("#feedback-rating-filter").value;

  const feedbacks = selectedRating
    ? adminFeedbackReports.filter(
        report => String(report.feedback_rating) === selectedRating
      )
    : adminFeedbackReports;

  list.replaceChildren();

  if (feedbacks.length === 0) {
    list.textContent = selectedRating
      ? "Não há feedbacks com essa avaliação."
      : "Ainda não há feedbacks enviados.";
    return;
  }

  for (const report of feedbacks) {
    const item = document.createElement("article");
    item.className = "exam-list-item";

    const title = document.createElement("h4");
    title.textContent = report.exam_title || "Prova sem título";

    const student = document.createElement("p");
    student.textContent =
      `Aluno: ${report.full_name || "Nome não informado"} ` +
      `(@${report.username || "sem usuário"})`;

    const rating = document.createElement("p");
    rating.textContent = `Avaliação: ${report.feedback_rating} de 5`;

    const comment = document.createElement("p");
    comment.textContent = report.feedback_comment?.trim()
      ? `Comentário: ${report.feedback_comment}`
      : "Sem comentário.";

    const date = document.createElement("p");
    date.textContent = report.feedback_created_at
      ? `Enviado em: ${new Date(report.feedback_created_at).toLocaleString("pt-BR")}`
      : "";

    item.append(title, student, rating, comment, date);
    list.append(item);
  }
}

document
  .querySelector("#feedback-rating-filter")
  .addEventListener("change", renderAdminFeedbacks);

async function loadAdminUsers() {
  const list = document.querySelector("#admin-list");
  list.textContent = "Carregando administradores...";

  const { data, error } = await db.rpc("admin_list_admins");
  if (error) {
    list.textContent = "Não foi possível carregar os administradores: " + error.message;
    return;
  }

  list.replaceChildren();
  if (!data || data.length === 0) {
    list.textContent = "Nenhum administrador encontrado.";
    return;
  }

  const { data: userData } = await db.auth.getUser();
  const currentUserId = userData.user?.id;

  for (const admin of data) {
    const item = document.createElement("article");
    item.className = "exam-list-item";

    const name = document.createElement("strong");
    name.textContent = admin.username || "Usuário sem nome";
    const details = document.createElement("p");
    details.textContent = admin.full_name || "Nome não informado";
    item.append(name, details);

    if (admin.user_id !== currentUserId) {
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "secondary-button";
      removeButton.textContent = "Remover administrador";
      removeButton.addEventListener("click", async () => {
        if (!window.confirm(`Remover ${admin.username || "este usuário"} da administração?`)) return;
        removeButton.disabled = true;
        const { error: removeError } = await db.rpc("admin_remove_by_username", {
          target_username: admin.username
        });
        if (removeError) {
          message.textContent = "Não foi possível remover o administrador: " + removeError.message;
          removeButton.disabled = false;
          return;
        }
        message.textContent = "Administrador removido.";
        await loadAdminUsers();
      });
      item.append(removeButton);
    }
    list.append(item);
  }
}

document.querySelector("#admin-add-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = document.querySelector("#admin-username");
  const button = document.querySelector("#admin-add-button");
  const username = input.value.trim();

  if (!username) {
    message.textContent = "Informe o nome de usuário.";
    return;
  }

  button.disabled = true;
  message.textContent = "Promovendo usuário...";
  const { error } = await db.rpc("admin_add_by_username", { target_username: username });
  button.disabled = false;

  if (error) {
    message.textContent = "Não foi possível promover o usuário: " + error.message;
    return;
  }
  input.value = "";
  message.textContent = "Usuário promovido a administrador.";
  await loadAdminUsers();
});

async function loadPublishedExams() {
  const list = document.querySelector("#published-exam-list");
  list.textContent = "Carregando provas...";
  const { data, error } = await db.from("exams")
    .select("id, title, subject, description, duration_minutes")
    .eq("status", "published")
    .order("created_at", { ascending: false });
  if (error) {
    list.textContent = "Não foi possível carregar as provas: " + error.message;
    return;
  }
  if (!data.length) {
    list.textContent = "Ainda não há provas publicadas.";
    return;
  }
  list.replaceChildren();
  for (const exam of data) {
    const card = document.createElement("article");
    card.className = "exam-list-item";
    const title = document.createElement("h3");
    title.textContent = exam.title;
    const details = document.createElement("p");
    details.textContent = `${exam.subject} · ${exam.duration_minutes} min`;
    card.append(title, details);
    if (exam.description) {
      const description = document.createElement("p");
      description.textContent = exam.description;
      card.append(description);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Começar prova";
    button.addEventListener("click", () => startExam(exam.id));
    card.append(button);
    list.append(card);
  }
}

async function loadActiveAttempt() {
  const area = document.querySelector("#resume-area");
  area.replaceChildren();
  const { data, error } = await db.from("exam_attempts")
    .select("id, exam_id, started_at")
    .eq("status", "in_progress")
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) {
    message.textContent = "Não foi possível verificar provas em andamento: " + error.message;
    return;
  }
  if (!data.length) return;
  const attempt = data[0];
  const notice = document.createElement("div");
  notice.className = "resume-notice";
  const text = document.createElement("p");
  text.textContent = "Você tem uma prova em andamento.";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Continuar prova";
  button.addEventListener("click", () => openAttempt(attempt.id));
  notice.append(text, button);
  area.append(notice);
}

async function loadHistory() {
  const historyList = document.querySelector("#history-list");
  historyList.textContent = "Carregando histórico...";
  const { data, error } = await db.rpc("get_my_exam_history");
  if (error) {
    historyList.textContent = "Não foi possível carregar o histórico: " + error.message;
    return;
  }
  examHistory = data || [];
  populateHistoryFilter();
  renderHistory();
}

function populateHistoryFilter() {
  const filter = document.querySelector("#history-filter");
  const selectedSubject = filter.value;
  const subjects = [...new Set(examHistory.map(a => a.subject).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  filter.replaceChildren();
  const allOption = document.createElement("option");
  allOption.value = "";
  allOption.textContent = "Todas as matérias";
  filter.append(allOption);
  for (const subject of subjects) {
    const option = document.createElement("option");
    option.value = subject;
    option.textContent = subject;
    filter.append(option);
  }
  if (subjects.includes(selectedSubject)) filter.value = selectedSubject;
}

document.querySelector("#history-filter").addEventListener("change", renderHistory);

function renderHistory() {
  const overview = document.querySelector("#history-overview");
  const subjectPerformance = document.querySelector("#subject-performance");
  const evolution = document.querySelector("#score-evolution");
  const historyList = document.querySelector("#history-list");
  const selectedSubject = document.querySelector("#history-filter").value;
  overview.replaceChildren();
  subjectPerformance.replaceChildren();
  evolution.replaceChildren();
  historyList.replaceChildren();

  if (!examHistory.length) {
    historyList.textContent = "Você ainda não concluiu nenhuma prova.";
    subjectPerformance.textContent = "Ainda não há dados por matéria.";
    evolution.textContent = "Suas notas aparecerão aqui depois das provas.";
    return;
  }

  const scored = examHistory.filter(a => a.score !== null && a.score !== undefined);
  const average = scored.length
    ? scored.reduce((sum, a) => sum + Number(a.score), 0) / scored.length
    : 0;
  addStatCard(overview, "Provas concluídas", String(examHistory.length));
  addStatCard(overview, "Média geral", `${average.toFixed(2)}%`);

  const grouped = new Map();
  for (const attempt of scored) {
    const subject = attempt.subject || "Sem matéria";
    if (!grouped.has(subject)) grouped.set(subject, []);
    grouped.get(subject).push(attempt);
  }
  if (!grouped.size) {
    subjectPerformance.textContent = "Ainda não há notas calculadas.";
  } else {
    for (const [subject, attempts] of grouped) {
      const scores = attempts.map(a => Number(a.score));
      const subjectAverage = scores.reduce((sum, score) => sum + score, 0) / scores.length;
      const best = Math.max(...scores);
      const sorted = [...attempts].sort((a, b) => new Date(b.submitted_at || b.started_at) - new Date(a.submitted_at || a.started_at));
      const card = document.createElement("article");
      card.className = "subject-stat-card";
      const title = document.createElement("h4");
      title.textContent = subject;
      const details = document.createElement("p");
      details.textContent = `${attempts.length} prova(s) · média ${subjectAverage.toFixed(2)}% · melhor ${best.toFixed(2)}% · mais recente ${Number(sorted[0].score).toFixed(2)}%`;
      card.append(title, details);
      subjectPerformance.append(card);
    }
  }

  const chronological = [...scored].sort((a, b) => new Date(a.submitted_at || a.started_at) - new Date(b.submitted_at || b.started_at));
  const visibleEvolution = selectedSubject ? chronological.filter(a => a.subject === selectedSubject) : chronological;
  if (!visibleEvolution.length) {
    evolution.textContent = "Não há notas para exibir neste filtro.";
  } else {
    for (const attempt of visibleEvolution) {
      const score = Number(attempt.score);
      const row = document.createElement("div");
      row.className = "evolution-row";
      const label = document.createElement("div");
      label.className = "evolution-label";
      label.textContent = `${attempt.exam_title} · ${formatAttemptDate(attempt)} · ${score.toFixed(2)}%`;
      const track = document.createElement("div");
      track.className = "score-track";
      const bar = document.createElement("div");
      bar.className = "score-bar";
      bar.style.width = `${Math.max(0, Math.min(score, 100))}%`;
      track.append(bar);
      row.append(label, track);
      evolution.append(row);
    }
  }

  const filtered = selectedSubject ? examHistory.filter(a => a.subject === selectedSubject) : examHistory;
  if (!filtered.length) {
    historyList.textContent = "Não há tentativas para esta matéria.";
    return;
  }
  for (const attempt of filtered) {
    const item = document.createElement("article");
    item.className = "history-item";
    const title = document.createElement("strong");
    title.textContent = attempt.exam_title;
    const details = document.createElement("p");
    const status = attempt.status === "expired" ? "Tempo encerrado" : "Concluída";
    const scoreText = attempt.score == null ? "Nota indisponível" : `Nota: ${Number(attempt.score).toFixed(2)}%`;
    details.textContent = `${attempt.subject || "Sem matéria"} · ${formatAttemptDate(attempt)} · ${status} · ${scoreText}`;
    item.append(title, details);
    historyList.append(item);
  }
}

function addStatCard(container, label, value) {
  const card = document.createElement("article");
  card.className = "history-stat-card";
  const title = document.createElement("span");
  title.textContent = label;
  const number = document.createElement("strong");
  number.textContent = value;
  card.append(title, number);
  container.append(card);
}

function formatAttemptDate(attempt) {
  return new Date(attempt.submitted_at || attempt.started_at).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

async function loadAdminExams() {
  const list = document.querySelector("#admin-exam-list");
  list.textContent = "Carregando provas...";

  const { data, error } = await db.from("exams")
    .select("id, title, subject, duration_minutes, status, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    list.textContent = "Não foi possível carregar as provas: " + error.message;
    return;
  }

  if (!data || data.length === 0) {
    list.textContent = "Ainda não há provas cadastradas.";
    return;
  }

  list.replaceChildren();

  for (const exam of data) {
    const item = document.createElement("article");
    item.className = "exam-list-item";

    const title = document.createElement("strong");
    title.textContent = exam.title;

    const details = document.createElement("p");
    const status = exam.status === "published"
      ? "Publicada"
      : exam.status === "draft"
        ? "Rascunho"
        : "Arquivada";

    details.textContent =
      `${exam.subject} · ${exam.duration_minutes} min · ${status}`;

    item.append(title, details);

    if (exam.status === "draft") {
      const publishButton = document.createElement("button");
      publishButton.type = "button";
      publishButton.textContent = "Publicar prova";

      publishButton.addEventListener("click", async () => {
        const confirmed = window.confirm(
          `Publicar "${exam.title}" para que os alunos possam realizá-la?`
        );

        if (!confirmed) return;

        publishButton.disabled = true;
        message.textContent = "Publicando prova...";

        const { error: publishError } = await db.rpc("admin_publish_exam", {
          target_exam_id: exam.id
        });

        if (publishError) {
          message.textContent =
            "Não foi possível publicar a prova: " + publishError.message;
          publishButton.disabled = false;
          return;
        }

        message.textContent = "Prova publicada.";
        await Promise.all([
          loadAdminExams(),
          loadPublishedExams()
        ]);
      });

      item.append(publishButton);
    }

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "secondary-button";
    deleteButton.textContent = "Excluir prova e dados";

    deleteButton.addEventListener("click", async () => {
      const confirmed = window.confirm(
        `Excluir "${exam.title}" permanentemente? ` +
        "Também serão apagadas todas as tentativas, respostas e feedbacks dessa prova."
      );

      if (!confirmed) return;

      deleteButton.disabled = true;
      message.textContent = "Excluindo prova e dados relacionados...";

      const { error: deleteError } = await db.rpc("admin_delete_exam", {
        target_exam_id: exam.id
      });

      if (deleteError) {
        message.textContent =
          "Não foi possível excluir a prova: " + deleteError.message;
        deleteButton.disabled = false;
        return;
      }

      message.textContent = "Prova e dados relacionados excluídos.";

      await Promise.all([
        loadAdminExams(),
        loadAdminReports(),
        loadPublishedExams(),
        loadHistory(),
        loadActiveAttempt()
      ]);
    });

    item.append(deleteButton);
    list.append(item);
  }
}
async function startExam(examId) {
  message.textContent = "Iniciando prova...";
  const { data, error } = await db.from("exam_attempts").insert({ exam_id: examId }).select("id").single();
  if (error) {
    message.textContent = "Não foi possível iniciar a prova: " + error.message;
    return;
  }
  await openAttempt(data.id);
}

async function openAttempt(attemptId) {
  message.textContent = "Carregando prova...";
  const { data: attempt, error: attemptError } = await db.from("exam_attempts")
    .select("id, exam_id, started_at, status").eq("id", attemptId).single();
  if (attemptError) {
    message.textContent = "Não foi possível abrir a tentativa: " + attemptError.message;
    return;
  }
  if (attempt.status !== "in_progress") {
    message.textContent = "Esta tentativa já foi finalizada.";
    return;
  }
  const { data: exam, error: examError } = await db.from("exams")
    .select("id, title, subject, duration_minutes").eq("id", attempt.exam_id).single();
  if (examError) {
    message.textContent = "Não foi possível carregar os dados da prova: " + examError.message;
    return;
  }
  const { data: questions, error: questionsError } = await db.from("questions")
    .select("id, question_text, position").eq("exam_id", exam.id).order("position");
  if (questionsError) {
    message.textContent = "Não foi possível carregar as questões: " + questionsError.message;
    return;
  }
  if (!questions.length) {
    message.textContent = "Esta prova ainda não tem questões.";
    return;
  }
  const questionIds = questions.map(q => q.id);
  const { data: options, error: optionsError } = await db.from("question_options")
    .select("id, question_id, option_text, position").in("question_id", questionIds).order("position");
  if (optionsError) {
    message.textContent = "Não foi possível carregar as alternativas: " + optionsError.message;
    return;
  }
  const { data: savedAnswers, error: answersError } = await db.from("attempt_answers")
    .select("question_id, selected_option_id").eq("attempt_id", attempt.id);
  if (answersError) {
    message.textContent = "Não foi possível carregar suas respostas: " + answersError.message;
    return;
  }
  activeAttempt = { ...attempt, exam };
  activeQuestions = questions.map(question => ({
    ...question,
    options: options.filter(option => option.question_id === question.id).sort((a, b) => a.position - b.position)
  }));
  selectedAnswers = new Map(savedAnswers.map(answer => [answer.question_id, answer.selected_option_id]));
  currentQuestionIndex = 0;
  document.querySelector("#active-exam-title").textContent = exam.title;
  document.querySelector("#active-exam-subject").textContent = exam.subject;
  showPage("exam");
  renderQuestion();
  startTimer();
}

function renderQuestion() {
  const question = activeQuestions[currentQuestionIndex];
  const container = document.querySelector("#current-question");
  const navigation = document.querySelector("#question-navigation");
  container.replaceChildren();
  navigation.replaceChildren();
  document.querySelector("#question-progress").textContent = `Questão ${currentQuestionIndex + 1} de ${activeQuestions.length}`;
  const heading = document.createElement("h2");
  heading.textContent = question.question_text;
  container.append(heading);
  for (const option of question.options) {
    const label = document.createElement("label");
    label.className = "answer-option";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "question-answer";
    radio.value = option.id;
    radio.checked = selectedAnswers.get(question.id) === option.id;
    radio.addEventListener("change", () => {
      selectedAnswers.set(question.id, option.id);
      saveAnswer(question.id, option.id);
    });
    const text = document.createElement("span");
    text.textContent = option.option_text;
    label.append(radio, text);
    container.append(label);
  }
  activeQuestions.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "question-number";
    button.textContent = String(index + 1);
    if (selectedAnswers.has(item.id)) button.classList.add("answered");
    if (index === currentQuestionIndex) button.classList.add("current");
    button.addEventListener("click", () => { currentQuestionIndex = index; renderQuestion(); });
    navigation.append(button);
  });
  document.querySelector("#previous-question").disabled = currentQuestionIndex === 0;
  document.querySelector("#next-question").textContent = currentQuestionIndex === activeQuestions.length - 1 ? "Última questão" : "Próxima";
}

function saveAnswer(questionId, optionId) {
  const savePromise = (async () => {
    const { error } = await db.from("attempt_answers").upsert({
      attempt_id: activeAttempt.id,
      question_id: questionId,
      selected_option_id: optionId
    }, { onConflict: "attempt_id,question_id" });
    if (error) {
      message.textContent = "Não foi possível salvar a resposta: " + error.message;
      return;
    }
    renderQuestion();
    message.textContent = "Resposta salva.";
  })();
  pendingSaves.add(savePromise);
  savePromise.finally(() => pendingSaves.delete(savePromise));
}

document.querySelector("#previous-question").addEventListener("click", () => {
  if (currentQuestionIndex > 0) { currentQuestionIndex--; renderQuestion(); }
});
document.querySelector("#next-question").addEventListener("click", () => {
  if (currentQuestionIndex < activeQuestions.length - 1) { currentQuestionIndex++; renderQuestion(); }
});

function startTimer() {
  stopTimer();
  const timer = document.querySelector("#exam-timer");
  const endTime = new Date(activeAttempt.started_at).getTime() + activeAttempt.exam.duration_minutes * 60 * 1000;
  const update = async () => {
    const remaining = Math.max(0, Math.floor((endTime - Date.now()) / 1000));
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    timer.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    if (remaining <= 0) { stopTimer(); await submitExam(true); }
  };
  update();
  timerInterval = setInterval(update, 1000);
}

function stopTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

document.querySelector("#submit-exam").addEventListener("click", () => submitExam(false));

async function submitExam(timeExpired) {
  if (!activeAttempt || submittingExam) return;
  if (!timeExpired) {
    const unanswered = activeQuestions.filter(q => !selectedAnswers.has(q.id)).length;
    const confirmation = unanswered
      ? `Você ainda não respondeu ${unanswered} questão(ões). Entregar mesmo assim?`
      : "Deseja entregar a prova agora?";
    if (!window.confirm(confirmation)) return;
  }
  submittingExam = true;
  document.querySelector("#submit-exam").disabled = true;
  message.textContent = "Salvando respostas e calculando o resultado...";
  await Promise.all([...pendingSaves]);
  const attemptId = activeAttempt.id;
  const { error: submitError } = await db.rpc("submit_exam_attempt", { target_attempt_id: attemptId });
  submittingExam = false;
  document.querySelector("#submit-exam").disabled = false;
  if (submitError) {
    message.textContent = "Não foi possível entregar a prova: " + submitError.message;
    return;
  }
  const { data, error: resultError } = await db.rpc("get_exam_attempt_result", { target_attempt_id: attemptId });
  if (resultError) {
    message.textContent = "A prova foi entregue, mas não foi possível carregar o resultado: " + resultError.message;
    return;
  }
  const stats = Array.isArray(data) ? data[0] : data;
  if (!stats) {
    message.textContent = "A prova foi entregue, mas o resultado veio vazio.";
    return;
  }
  stopTimer();
  const total = Number(stats.total_questions);
  const correct = Number(stats.correct_answers);
  const unansweredCount = Number(stats.unanswered_questions);
  const wrong = total - correct - unansweredCount;
  const resultContent = document.querySelector("#result-content");
  resultContent.replaceChildren();
  const examTitle = document.createElement("h2");
  examTitle.textContent = activeAttempt.exam.title;
  const scoreText = document.createElement("p");
  scoreText.className = "result-score";
  scoreText.textContent = `Nota: ${Number(stats.score ?? 0).toFixed(2)}%`;
  const summary = document.createElement("ul");
  for (const text of [`Questões: ${total}`, `Acertos: ${correct}`, `Erros: ${wrong}`, `Sem resposta: ${unansweredCount}`]) {
    const li = document.createElement("li");
    li.textContent = text;
    summary.append(li);
  }
  const statusText = document.createElement("p");
  statusText.textContent = stats.attempt_status === "expired" ? "O tempo terminou e a tentativa foi finalizada." : "Prova entregue com sucesso.";
  resultContent.append(examTitle, scoreText, summary, statusText);
  completedAttemptId = attemptId;
  const feedbackForm = document.querySelector("#feedback-form");
  feedbackForm.reset();
  feedbackForm.classList.remove("hidden");
  document.querySelector("#send-feedback").disabled = false;
  activeAttempt = null;
  activeQuestions = [];
  selectedAnswers.clear();
  showPage("result");
}

document.querySelector("#feedback-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!completedAttemptId) {
    message.textContent = "Não foi possível identificar a tentativa da prova.";
    return;
  }
  const button = document.querySelector("#send-feedback");
  button.disabled = true;
  message.textContent = "Enviando feedback...";
  const rating = Number(document.querySelector("#feedback-rating").value);
  const comment = document.querySelector("#feedback-comment").value.trim();
  const { error } = await db.from("exam_feedback").insert({ attempt_id: completedAttemptId, rating, comment: comment || null });
  button.disabled = false;
  if (error) {
    message.textContent = "Não foi possível enviar o feedback: " + error.message;
    return;
  }
  document.querySelector("#feedback-form").classList.add("hidden");
  message.textContent = "Feedback enviado. Obrigado!";
});

function addQuestion() {
  const card = document.createElement("fieldset");
  card.className = "question-card";
  card.innerHTML = `
    <legend>Questão</legend>
    <label>Enunciado</label>
    <textarea class="question-text" rows="3" required></textarea>
    <label>Alternativas — escreva uma por linha, sem linhas vazias</label>
    <textarea class="question-options" rows="5" required placeholder="Alternativa 1&#10;Alternativa 2&#10;Alternativa 3"></textarea>
    <label>Número da alternativa correta</label>
    <input class="correct-option" type="number" min="1" value="1" required>
    <button class="remove-question secondary-button" type="button">Remover questão</button>`;
  card.querySelector(".remove-question").addEventListener("click", () => card.remove());
  questionsContainer.append(card);
}

document.querySelector("#show-exam-form").addEventListener("click", () => {
  examForm.classList.remove("hidden");
  if (!questionsContainer.children.length) addQuestion();
});
document.querySelector("#add-question").addEventListener("click", addQuestion);
document.querySelector("#cancel-exam").addEventListener("click", () => {
  examForm.reset();
  questionsContainer.replaceChildren();
  examForm.classList.add("hidden");
  message.textContent = "";
});

examForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const questions = [];
  for (const card of questionsContainer.querySelectorAll(".question-card")) {
    const text = card.querySelector(".question-text").value.trim();
    const options = card.querySelector(".question-options").value.split(/\r?\n/).map(option => option.trim()).filter(Boolean);
    const correctOption = Number(card.querySelector(".correct-option").value);
    if (!text || options.length < 2) {
      message.textContent = "Cada questão precisa de um enunciado e pelo menos duas alternativas.";
      return;
    }
    if (correctOption < 1 || correctOption > options.length) {
      message.textContent = "Confira o número da alternativa correta em cada questão.";
      return;
    }
    questions.push({ text, options, correct_option: correctOption });
  }
  if (!questions.length) {
    message.textContent = "Adicione pelo menos uma questão.";
    return;
  }
  const saveButton = document.querySelector("#save-exam");
  saveButton.disabled = true;
  message.textContent = "Salvando prova...";
  const examData = {
    title: document.querySelector("#exam-title").value.trim(),
    subject: document.querySelector("#exam-subject").value.trim(),
    description: document.querySelector("#exam-description").value.trim(),
    duration_minutes: Number(document.querySelector("#exam-duration").value),
    status: document.querySelector("#exam-status").value,
    questions
  };
  const { data, error } = await db.rpc("admin_create_exam", { exam_data: examData });
  saveButton.disabled = false;
  if (error) {
    message.textContent = "Não foi possível salvar a prova: " + error.message;
    return;
  }
  examForm.reset();
  questionsContainer.replaceChildren();
  examForm.classList.add("hidden");
  message.textContent = `Prova criada com sucesso. Número da prova: ${data}`;
  await Promise.all([loadAdminExams(), loadPublishedExams()]);
});

async function loadProfile() {
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) {
    message.textContent = "Não foi possível identificar sua conta. Entre novamente.";
    showPage("login");
    return;
  }
  const { data: profile, error } = await db.from("profiles")
    .select("username, full_name, age, avatar_path")
    .eq("id", userData.user.id).maybeSingle();
  if (error) {
    message.textContent = "Não foi possível carregar seu perfil: " + error.message;
    return;
  }
  const ageGroup = document.querySelector("#profile-age-group");
  const ageInput = document.querySelector("#profile-age");
  const avatar = document.querySelector("#profile-avatar");
  if (!profile) {
    document.querySelector("#profile-form").reset();
    ageGroup.classList.remove("hidden");
    ageInput.required = true;
    avatar.classList.add("hidden");
    avatar.removeAttribute("src");
    message.textContent = "Complete seu perfil. Escolha um nome, usuário e informe sua idade.";
    return;
  }
  document.querySelector("#profile-full-name").value = profile.full_name || "";
  document.querySelector("#profile-username").value = profile.username || "";
  ageGroup.classList.add("hidden");
  ageInput.required = false;
  if (profile.avatar_path) {
    const { data: imageData, error: imageError } = await db.storage.from("avatars").createSignedUrl(profile.avatar_path, 3600);
    if (!imageError && imageData?.signedUrl) {
      avatar.src = imageData.signedUrl;
      avatar.classList.remove("hidden");
    } else {
      avatar.classList.add("hidden");
      avatar.removeAttribute("src");
    }
  } else {
    avatar.classList.add("hidden");
    avatar.removeAttribute("src");
  }
}

document.querySelector("#profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Salvando perfil...";
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) {
    message.textContent = "Sua sessão expirou. Entre novamente.";
    return;
  }
  const user = userData.user;
  const fullName = document.querySelector("#profile-full-name").value.trim();
  const username = document.querySelector("#profile-username").value.trim().toLowerCase();
  const ageInput = document.querySelector("#profile-age");
  const photoInput = document.querySelector("#profile-photo");
  const selectedFile = photoInput.files[0];
  if (!fullName || username.length < 3) {
    message.textContent = "Preencha o nome e um usuário com pelo menos 3 caracteres.";
    return;
  }
  if (selectedFile && !selectedFile.type.startsWith("image/")) {
    message.textContent = "Selecione um arquivo de imagem.";
    return;
  }
  if (selectedFile && selectedFile.size > 5 * 1024 * 1024) {
    message.textContent = "A imagem deve ter no máximo 5 MB.";
    return;
  }
  const { data: existingProfile, error: lookupError } = await db.from("profiles")
    .select("avatar_path").eq("id", user.id).maybeSingle();
  if (lookupError) {
    message.textContent = "Não foi possível consultar o perfil: " + lookupError.message;
    return;
  }
  let avatarPath = existingProfile?.avatar_path || null;
  if (selectedFile) {
    const safeName = selectedFile.name.toLowerCase().replace(/[^a-z0-9.-]/g, "-");
    const newPath = `${user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await db.storage.from("avatars").upload(newPath, selectedFile, { contentType: selectedFile.type, upsert: false });
    if (uploadError) {
      message.textContent = "Não foi possível enviar a foto: " + uploadError.message;
      return;
    }
    avatarPath = newPath;
  }
  const profileData = { id: user.id, username, full_name: fullName, avatar_path: avatarPath };
  let saveError;
  if (existingProfile) {
    const { error } = await db.from("profiles").update({ username, full_name: fullName, avatar_path: avatarPath }).eq("id", user.id);
    saveError = error;
  } else {
    const age = Number(ageInput.value);
    if (!age || age < 5 || age > 120) {
      message.textContent = "Informe uma idade entre 5 e 120 anos.";
      return;
    }
    profileData.age = age;
    const { error } = await db.from("profiles").insert(profileData);
    saveError = error;
  }
  if (saveError) {
    message.textContent = "Não foi possível salvar o perfil: " + saveError.message;
    return;
  }
  photoInput.value = "";
  await loadProfile();
  message.textContent = "Perfil salvo com sucesso.";
});

document.querySelector("#password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = document.querySelector("#new-password").value;
  const confirmPassword = document.querySelector("#confirm-new-password").value;
  if (password.length < 6) {
    message.textContent = "A senha precisa ter pelo menos 6 caracteres.";
    return;
  }
  if (password !== confirmPassword) {
    message.textContent = "As senhas não são iguais.";
    return;
  }
  const button = document.querySelector("#change-password");
  button.disabled = true;
  message.textContent = "Atualizando senha...";
  const { error } = await db.auth.updateUser({ password });
  button.disabled = false;
  if (error) {
    message.textContent = "Não foi possível alterar a senha: " + error.message;
    return;
  }
  document.querySelector("#password-form").reset();
  message.textContent = "Senha alterada com sucesso.";
});

async function checkSession() {
  const { data, error } = await db.auth.getSession();
  if (error) {
    message.textContent = "Não foi possível verificar a sessão: " + error.message;
    return;
  }
  showPage(data.session ? "home" : "login");
}

checkSession();
