import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://ufkorlixhkjtuuddccyq.supabase.co";
const SUPABASE_KEY = "sb_publishable_VPEJbiC3EarrAu6GjisYeA_vPmHvSkq";
const CHAT_URL = `${SUPABASE_URL}/functions/v1/chat`;

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (id) => document.getElementById(id);
let mode = "login"; // "login" oder "signup"

// ---------- Anmeldung ----------

function showAuthMessage(type, text) {
  const el = $(type === "error" ? "auth-error" : "auth-info");
  const other = $(type === "error" ? "auth-info" : "auth-error");
  other.classList.add("hidden");
  el.textContent = text;
  el.classList.remove("hidden");
}

function resetCaptcha() {
  if (window.turnstile) window.turnstile.reset();
}

$("toggle-auth").addEventListener("click", () => {
  mode = mode === "login" ? "signup" : "login";
  $("auth-title").textContent = mode === "login" ? "Anmelden" : "Registrieren";
  $("auth-submit").textContent = mode === "login" ? "Anmelden" : "Konto erstellen";
  $("toggle-auth").textContent = mode === "login"
    ? "Noch kein Konto? Registrieren"
    : "Schon ein Konto? Anmelden";
});

$("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const email = form.email.value.trim();
  const password = form.password.value;
  const captchaToken = window.turnstile ? window.turnstile.getResponse() : "";

  if (!captchaToken) {
    showAuthMessage("error", "Bitte zuerst das Captcha lösen.");
    return;
  }

  $("auth-submit").disabled = true;
  const options = { captchaToken };

  const { error } = mode === "signup"
    ? await supabase.auth.signUp({ email, password, options })
    : await supabase.auth.signInWithPassword({ email, password, options });

  $("auth-submit").disabled = false;
  resetCaptcha();

  if (error) {
    showAuthMessage("error", error.message);
    return;
  }
  if (mode === "signup") {
    showAuthMessage("info", "Bitte bestätige deine E-Mail-Adresse, dann kannst du dich anmelden.");
  }
});

$("logout").addEventListener("click", () => supabase.auth.signOut());

// ---------- App ----------

function setLog(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  $("log").appendChild(div);
  $("log").scrollTop = $("log").scrollHeight;
}

function showPreview(html) {
  $("preview").srcdoc = html || "<p style='font-family:sans-serif;padding:24px;color:#777'>Noch keine Seite. Beschreibe links, was du möchtest.</p>";
}

async function loadSite(userId) {
  const { data, error } = await supabase
    .from("sites")
    .select("html")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    setLog("bot", "Seite konnte nicht geladen werden.");
    return;
  }
  showPreview(data?.html ?? "");
}

async function showApp(session) {
  $("auth").classList.add("hidden");
  $("app").classList.remove("hidden");
  await loadSite(session.user.id);
}

function showLogin() {
  $("app").classList.add("hidden");
  $("auth").classList.remove("hidden");
}

supabase.auth.onAuthStateChange((_event, session) => {
  if (session) showApp(session);
  else showLogin();
});

$("chat-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const message = $("prompt").value.trim();
  if (!message) return;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return showLogin();

  setLog("user", message);
  $("prompt").value = "";
  $("send").disabled = true;
  setLog("bot", "Die Seite wird erstellt …");

  try {
    const res = await fetch(CHAT_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${session.access_token}`,
        "apikey": SUPABASE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message }),
    });
    const data = await res.json();

    // Platzhalter-Nachricht entfernen
    $("log").lastElementChild?.remove();

    if (res.status === 429) {
      setLog("bot", "Dein Tageslimit ist erreicht. Morgen geht es weiter.");
    } else if (!res.ok) {
      const extra = data.detail
        ? `\n\nDetail: ${typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail)}`
        : "";
      setLog("bot", `Fehler: ${data.error ?? res.status} (Status ${res.status}).${extra}`);
    } else {
      showPreview(data.html);
      setLog("bot", "Seite aktualisiert.");
      $("usage").textContent = `Heute verbraucht: ${data.used} von ${data.limit} Tokens`;
    }
  } catch {
    $("log").lastElementChild?.remove();
    setLog("bot", "Verbindung fehlgeschlagen. Bitte später nochmal versuchen.");
  } finally {
    $("send").disabled = false;
  }
});
