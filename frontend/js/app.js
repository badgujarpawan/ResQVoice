import {
  $,
  main,
  state,
  tr,
  esc,
  button as b,
  field,
  title,
  go,
  bind,
  notice,
  api,
  endLive,
  offlineBanner,
  readDraft,
  saveDraft,
  lang,
} from "./ui.js";
import { reporting } from "./reporting.js";
import { mine, detail, paramedic } from "./reports.js";
import { hospital, administration } from "./hospital.js";
import { stopVoice } from "./voice.js";
import { nearbyHospitalsView } from "./hospitals_tab.js";

function controls() {
  $("#language").value = state.language;
  document.body.classList.toggle("simple", state.simple);
  document.documentElement.lang = lang() === "mix" ? "hi" : lang();
  $("#simple").setAttribute("aria-pressed", state.simple);
  $("#simple").textContent =
    "◐ " +
    tr("Simple Mode", "सरल मोड", "सोपा मोड", "Simple Mode") +
    (state.simple ? " ✓" : "");
}
function remember(a) {
  state.actor = a;
  sessionStorage.setItem("rq-actor", JSON.stringify(a));
  if (a.role === "user") localStorage.setItem("rq-last-user", a.id);
}
async function afterLogin(path) {
  remember(await api("/auth/me"));
  go(path || (state.actor.role === "user" ? "report" : "hospital"));
}
function landing() {
  main.innerHTML =
    title(
      tr(
        "Emergency reporting prototype",
        "आपातकालीन रिपोर्टिंग प्रोटोटाइप",
        "आपत्कालीन अहवाल प्रोटोटाइप",
        "Emergency reporting prototype",
      ),
      tr(
        "How can we help?",
        "हम आपकी कैसे मदद करें?",
        "आम्ही कशी मदत करू शकतो?",
        "Hum kaise madad karein?",
      ),
      tr(
        "Create an emergency report or review a case through a simulated hospital portal.",
        "आपातकाल की रिपोर्ट बनाएँ या डेमो अस्पताल में रिपोर्ट देखें।",
        "आपत्कालीन अहवाल तयार करा किंवा डेमो रुग्णालयात अहवाल पाहा.",
        "Report banayein ya demo hospital mein case dekhein.",
      ),
    ) +
    '<section class="grid"><article class="card portal"><div class="symbol" aria-hidden="true">∿</div><h2>' +
    esc(
      tr(
        "Report an emergency",
        "आपातकाल की रिपोर्ट करें",
        "आपत्कालीन घटना नोंदवा",
        "Emergency report karein",
      ),
    ) +
    "</h2><p>" +
    esc(
      tr(
        "Speak or type for yourself or someone nearby.",
        "अपने या किसी और के लिए बोलें या लिखें।",
        "स्वतःसाठी किंवा इतरांसाठी बोला किंवा लिहा.",
        "Apne ya kisi aur ke liye boliye ya type karein.",
      ),
    ) +
    '</p><div class="actions">' +
    b(
      "user",
      tr("User login", "यूज़र लॉगिन", "वापरकर्ता लॉगिन", "User login"),
      "→",
      "primary",
    ) +
    b(
      "guest",
      tr(
        "Continue as guest",
        "अतिथि के रूप में जारी रखें",
        "पाहुणे म्हणून पुढे जा",
        "Guest ke roop mein",
      ),
      "♙",
    ) +
    "</div></article>" +
    '<article class="card portal hospital"><div class="symbol" aria-hidden="true">✚</div><h2>' +
    esc(
      tr("Hospital portal", "अस्पताल पोर्टल", "रुग्णालय पोर्टल", "Hospital portal"),
    ) +
    '</h2><p>Review reports explicitly shared with your fictional hospital.</p><span class="badge">SIMULATED</span><div class="actions">' +
    b("staff", "Hospital login · Emergency dashboard", "→", "secondary") +
    "</div></article>" +
    '<article class="card portal hospital"><div class="symbol" aria-hidden="true">⌖</div><h2>' +
    esc(
      tr("Nearby hospitals", "निकटतम अस्पताल", "जवळची रुग्णालये", "Nearby hospitals"),
    ) +
    '</h2><p>Browse regional trauma centers, distances, and simulated bed availability.</p><span class="badge">SIMULATED</span><div class="actions">' +
    b("hospitals", "Nearby hospitals directory", "→", "secondary") +
    "</div></article></section>" +
    (state.actor
      ? '<div class="actions">' +
        b("resume", "Continue as " + state.actor.name, "→") +
        b("logout", "Sign out", "↪") +
        "</div>"
      : "");
  bind("user", () => go("user-login"));
  bind("staff", () => go("hospital-login"));
  bind("hospitals", () => go("nearby-hospitals"));
  bind("resume", () => go(state.actor.role === "user" ? "report" : "hospital"));
  bind("guest", async () => {
    if (state.actor?.guest) return go("report");
    await api("/auth/guest", "POST");
    await afterLogin("report");
  });
  bind("logout", () => go("logout"));
}
function authForm(isHospital, register) {
  const which = isHospital ? "hospital" : "user";
  const prefix = isHospital
    ? "Hospital portal · SIMULATED"
    : "Emergency user portal";
  const basic = register
    ? field(
        "name",
        isHospital ? "Administrator name" : "Your name",
        "",
        "text",
        'required maxlength="100"',
      ) +
      field(
        "email",
        isHospital ? "Hospital email" : "Email (or enter mobile)",
        "",
        "email",
        isHospital ? "required" : "",
      ) +
      field(
        "phone",
        isHospital ? "Hospital phone" : "Mobile (or enter email)",
        "",
        "tel",
        isHospital ? "required" : "",
      )
    : field(
        "login",
        isHospital ? "Hospital staff email" : "Email or mobile number",
        "",
        isHospital ? "email" : "text",
        'required autocomplete="username"',
      );
  const extra =
    register && isHospital
      ? Object.entries({
          hospital_name: "Hospital name",
          registration: "Registration identifier · demo verification only",
          address: "Address",
          city: "City",
          state: "State",
        })
          .map(([k, n]) => field(k, n, "", "text", "required"))
          .join("")
      : "";
  main.innerHTML =
    '<div class="narrow">' +
    b("back", "Choose portal", "←") +
    title(
      prefix,
      register
        ? isHospital
          ? "Register a demo hospital"
          : "Create your account"
        : isHospital
          ? "Hospital login"
          : "User login",
    ) +
    '<form class="card" id="auth">' +
    basic +
    extra +
    field(
      "password",
      "Password",
      "",
      "password",
      register
        ? 'required minlength="8" maxlength="128" autocomplete="new-password"'
        : 'required autocomplete="current-password"',
    ) +
    '<p id="authError" class="warn" hidden></p><div class="actions"><button class="primary">→ ' +
    (register ? "Create account" : "Sign in") +
    "</button>" +
    b("switch", register ? "Back to login" : "Register", "♙") +
    (!isHospital && !register ? b("guest", "Continue as guest", "♙") : "") +
    "</div></form>" +
    (state.demo && !register
      ? '<details class="panel optional"><summary>▷ Demo credentials</summary><p>' +
        esc(
          isHospital
            ? "hospital@resqvoice.demo / DemoHospital123!"
            : "user@resqvoice.demo / DemoUser123!",
        ) +
        "</p>" +
        b("fill", "Fill demo credentials", "✎") +
        "</details>"
      : "") +
    "</div>";
  bind("back", () => go("home"));
  bind("switch", () => go(which + (register ? "-login" : "-register")));
  bind("guest", async () => {
    await api("/auth/guest", "POST");
    await afterLogin("report");
  });
  bind("fill", () => {
    $("[name=login]").value = isHospital
      ? "hospital@resqvoice.demo"
      : "user@resqvoice.demo";
    $("[name=password]").value = isHospital
      ? "DemoHospital123!"
      : "DemoUser123!";
  });
  $("#auth").onsubmit = async (e) => {
    e.preventDefault();
    const el = $("button.primary", e.target);
    el.disabled = true;
    try {
      await api(
        "/auth/" + which + "/" + (register ? "register" : "login"),
        "POST",
        Object.fromEntries(new FormData(e.target)),
      );
      await afterLogin();
    } catch (err) {
      $("#authError").hidden = false;
      $("#authError").textContent = err.message;
    } finally {
      el.disabled = false;
    }
  };
}
async function render() {
  endLive();
  stopVoice();
  window.speechSynthesis?.cancel();
  notice("");
  controls();
  offlineBanner();
  const [page = "home", id] = location.hash.slice(1).split("/");
  window.scrollTo(0, 0);
  try {
    if (!page || page === "home") return landing();
    if (page === "nearby-hospitals" || page === "hospitals")
      return await nearbyHospitalsView();
    if (
      [
        "hospital-login",
        "hospital-register",
        "user-login",
        "user-register",
      ].includes(page)
    )
      return authForm(page.startsWith("hospital"), page.endsWith("register"));
    if (page === "logout") {
      await api("/auth/logout", "POST");
      state.actor = null;
      state.failure = "";
      sessionStorage.removeItem("rq-actor");
      localStorage.removeItem("rq-last-user");
      return go("home");
    }
    if (!state.actor)
      return go(page.startsWith("hospital") ? "hospital-login" : "user-login");
    if (page.startsWith("hospital") && state.actor.role === "user")
      return go("user-login");
    if (
      ["report", "mine", "case", "paramedic"].includes(page) &&
      state.actor.role !== "user"
    )
      return go("hospital");
    if (page === "report") return await reporting(id || "home");
    if (page === "mine") return await mine();
    if (page === "case" || page === "hospital-case")
      return await detail(id, page === "hospital-case");
    if (page === "hospital") return await hospital();
    if (page === "hospital-admin") return await administration();
    if (page === "paramedic") return paramedic(id);
    go("home");
  } catch (e) {
    main.innerHTML =
      '<div class="card"><h1>Unable to open this screen</h1><p>' +
      esc(e.message) +
      "</p>" +
      b("retry", "Retry", "↻") +
      b("home", "Choose portal", "←") +
      "</div>";
    bind("retry", render);
    bind("home", () => go("home"));
  }
}
$("#language").onchange = (e) => {
  state.language = e.target.value;
  localStorage.setItem("rq-language", state.language);
  render();
};
$("#simple").onclick = () => {
  state.simple = !state.simple;
  localStorage.setItem("rq-simple", state.simple ? "yes" : "no");
  render();
};
window.addEventListener("hashchange", render);
window.addEventListener("online", offlineBanner);
window.addEventListener("offline", offlineBanner);
try {
  state.demo = (await api("/config")).demo;
  remember(await api("/auth/me"));
} catch (e) {
  if (!navigator.onLine) {
    const previous = sessionStorage.getItem("rq-actor");
    if (previous) state.actor = JSON.parse(previous);
    else if (localStorage.getItem("rq-last-user"))
      state.actor = {
        id: localStorage.getItem("rq-last-user"),
        name: "Offline reporter",
        role: "user",
      };
    if (state.actor?.role === "user" && !location.hash && readDraft())
      location.hash = "report";
  }
}
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
await render();
