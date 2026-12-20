const SUPABASE_URL = "https://pqcgqcadbgqeccychsao.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__zXTHhXwNWKVN8rGnKVjLw_GyXeOHTN";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const loginPage = document.querySelector("#login-page");
const signupPage = document.querySelector("#signup-page");
const homePage = document.querySelector("#home-page");
const adminPanel = document.querySelector("#admin-panel");
const message = document.querySelector("#message");

function showPage(page) {
  loginPage.classList.toggle("hidden", page !== "login");
  signupPage.classList.toggle("hidden", page !== "signup");
  homePage.classList.toggle("hidden", page !== "home");
  message.textContent = "";

  if (page === "home") {
    loadAdminPanel();
  }
}

document.querySelector("#show-signup").addEventListener("click", () => {
  showPage("signup");
});

document.querySelector("#show-login").addEventListener("click", () => {
  showPage("login");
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

  const { data, error } = await db.auth.signUp({ email, password });

  if (error) {
    message.textContent = error.message;
    return;
  }

  if (data.session && data.user) {
    const { error: profileError } = await db.from("profiles").insert({
      id: data.user.id,
      username,
      full_name: fullName,
      age
    });

    if (profileError) {
      message.textContent =
        "A conta foi criada, mas houve um problema ao salvar o perfil: " +
        profileError.message;
      return;
    }

    await db.auth.signOut();
  }

  document.querySelector("#signup-form").reset();
  showPage("login");
  message.textContent =
    "Conta criada. Se o Supabase pedir confirmação por e-mail, confirme antes de entrar.";
});

document.querySelector("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Entrando...";

  const email = document.querySelector("#login-email").value.trim();
  const password = document.querySelector("#login-password").value;

  const { error } = await db.auth.signInWithPassword({ email, password });

  if (error) {
    message.textContent = "Não foi possível entrar. Confira seu e-mail e senha.";
    return;
  }

  showPage("home");
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    message.textContent = "Não foi possível sair: " + error.message;
    return;
  }

  adminPanel.classList.add("hidden");
  showPage("login");
});

async function loadAdminPanel() {
  adminPanel.classList.add("hidden");

  const { data, error } = await db.rpc("is_current_user_admin");

  if (error) {
    message.textContent =
      "Não foi possível verificar a permissão de administrador: " + error.message;
    return;
  }

  if (!data) {
    return;
  }

  adminPanel.classList.remove("hidden");
  await loadAdminExams();
}

async function loadAdminExams() {
  const list = document.querySelector("#admin-exam-list");
  list.textContent = "Carregando provas...";

  const { data, error } = await db
    .from("exams")
    .select("id, title, subject, duration_minutes, status, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    list.textContent = "Não foi possível carregar as provas: " + error.message;
    return;
  }

  if (!data.length) {
    list.textContent = "Ainda não há provas cadastradas.";
    return;
  }

  list.replaceChildren();

  for (const exam of data) {
    const item = document.createElement("div");
    item.className = "exam-list-item";

    const title = document.createElement("strong");
    title.textContent = exam.title;

    const details = document.createElement("p");
    const status = exam.status === "published" ? "Publicada" :
      exam.status === "draft" ? "Rascunho" : "Arquivada";
    details.textContent =
      `${exam.subject} · ${exam.duration_minutes} min · ${status}`;

    item.append(title, details);
    list.append(item);
  }
}

const questionsContainer = document.querySelector("#questions-container");
const examForm = document.querySelector("#exam-form");

function addQuestion() {
  const card = document.createElement("fieldset");
  card.className = "question-card";

  card.innerHTML = `
    <legend>Questão</legend>

    <label>Enunciado</label>
    <textarea class="question-text" rows="3" required></textarea>

    <label>Alternativas — escreva uma por linha, sem linhas vazias</label>
    <textarea class="question-options" rows="5" required
      placeholder="Alternativa 1&#10;Alternativa 2&#10;Alternativa 3"></textarea>

    <label>Número da alternativa correta</label>
    <input class="correct-option" type="number" min="1" value="1" required>

    <button class="remove-question secondary-button" type="button">
      Remover questão
    </button>
  `;

  card.querySelector(".remove-question").addEventListener("click", () => {
    card.remove();
  });

  questionsContainer.append(card);
}

document.querySelector("#show-exam-form").addEventListener("click", () => {
  examForm.classList.remove("hidden");
  if (!questionsContainer.children.length) {
    addQuestion();
  }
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
    const options = card.querySelector(".question-options").value
      .split(/\r?\n/)
      .map(option => option.trim())
      .filter(Boolean);
    const correctOption = Number(card.querySelector(".correct-option").value);

    if (!text || options.length < 2) {
      message.textContent =
        "Cada questão precisa de um enunciado e pelo menos duas alternativas.";
      return;
    }

    if (correctOption < 1 || correctOption > options.length) {
      message.textContent =
        "Confira o número da alternativa correta em cada questão.";
      return;
    }

    questions.push({
      text,
      options,
      correct_option: correctOption
    });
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

  const { data, error } = await db.rpc("admin_create_exam", {
    exam_data: examData
  });

  saveButton.disabled = false;

  if (error) {
    message.textContent = "Não foi possível salvar a prova: " + error.message;
    return;
  }

  examForm.reset();
  questionsContainer.replaceChildren();
  examForm.classList.add("hidden");
  message.textContent = `Prova criada com sucesso. Número da prova: ${data}`;
  await loadAdminExams();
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
