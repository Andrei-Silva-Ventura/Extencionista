const SUPABASE_URL = "https://pqcgqcadbgqeccychsao.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__zXTHhXwNWKVN8rGnKVjLw_GyXeOHTN";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const loginPage = document.querySelector("#login-page");
const signupPage = document.querySelector("#signup-page");
const homePage = document.querySelector("#home-page");
const message = document.querySelector("#message");

function showPage(page) {
  loginPage.classList.toggle("hidden", page !== "login");
  signupPage.classList.toggle("hidden", page !== "signup");
  homePage.classList.toggle("hidden", page !== "home");
  message.textContent = "";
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
  const username = document
    .querySelector("#signup-username")
    .value
    .trim()
    .toLowerCase();
  const email = document.querySelector("#signup-email").value.trim();
  const password = document.querySelector("#signup-password").value;
  const confirmPassword = document.querySelector("#signup-confirm-password").value;

  if (password !== confirmPassword) {
    message.textContent = "As senhas não são iguais.";
    return;
  }

  const { data, error } = await db.auth.signUp({
    email,
    password
  });

  if (error) {
    message.textContent = error.message;
    return;
  }

  if (!data.session) {
    message.textContent =
      "A conta foi criada. Confira seu e-mail para confirmar e depois entre.";
    showPage("login");
    return;
  }

  const { error: profileError } = await db
    .from("profiles")
    .insert({
      id: data.user.id,
      username,
      full_name: fullName,
      age
    });

  if (profileError) {
    message.textContent =
      "A conta foi criada, mas não foi possível salvar o perfil: " +
      profileError.message;
    return;
  }

  showPage("login");
  message.textContent = "Conta criada. Entre com seu e-mail e senha.";
  document.querySelector("#signup-form").reset();
});

document.querySelector("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Entrando...";

  const email = document.querySelector("#login-email").value.trim();
  const password = document.querySelector("#login-password").value;

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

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

  showPage("login");
});

async function checkSession() {
  const { data } = await db.auth.getSession();
  showPage(data.session ? "home" : "login");
}

checkSession();

const { error } = await db.rpc("promote_user_to_admin", {
  target_email: "email@exemplo.com"
});
