export const $ = (s, root = document) => root.querySelector(s);
export const main = $("#main");
export const state = {
  actor: null,
  demo: false,
  language: localStorage.getItem("rq-language") || "auto",
  detected: "en",
  simple: localStorage.getItem("rq-simple") === "yes",
  failure: "",
  offline: false,
};
export const NR = "Not reported";
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function lang() {
  return state.language === "auto" ? state.detected : state.language;
}
export function tr(en, hi, mr, mix) {
  return { hi, mr, mix }[lang()] || en;
}
export function detect(text) {
  if (state.language !== "auto") return;
  if (/[\u0900-\u097f]/.test(text))
    state.detected = /आहे|आजोबा|नाही|पडले|मला|झाल|माझ/.test(text) ? "mr" : "hi";
  else
    state.detected = /\b(bhai|gaya|hain|chowk pe|zakhmi|behosh|aag)\b/i.test(
      text,
    )
      ? "mix"
      : "en";
}
export function button(id, label, icon = "→", cls = "") {
  return `<button type="button" id="${id}" class="${cls}"><span aria-hidden="true">${icon}</span> ${esc(label)}</button>`;
}
export function field(name, label, value = "", type = "text", extra = "") {
  return `<label class="field"><span>✎ ${esc(label)}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
}
export function area(name, label, value = "") {
  return `<label class="field"><span>✎ ${esc(label)}</span><textarea name="${name}" maxlength="8000">${esc(value)}</textarea></label>`;
}
export function title(eyebrow, heading, description = "") {
  return `<div class="hero"><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(heading)}</h1>${description ? `<p class="lead">${esc(description)}</p>` : ""}</div>`;
}
export function pairs(data) {
  return `<dl class="summary">${Object.entries(data)
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v ?? NR)}</dd>`)
    .join("")}</dl>`;
}
export function go(path) {
  if (location.hash.slice(1) === path)
    window.dispatchEvent(new Event("hashchange"));
  else location.hash = path;
}
export function bind(id, fn) {
  const el = document.getElementById(id);
  if (el)
    el.onclick = async (e) => {
      try {
        await fn(e);
      } catch (err) {
        notice(err.message);
      }
    };
}
let noticeTimer;
export function notice(text) {
  const node = $("#notice");
  node.textContent = text;
  node.hidden = !text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (node.hidden = true), 8500);
}
export function offlineBanner() {
  state.offline = !navigator.onLine || state.failure === "offline";
  $("#offline").hidden = !state.offline;
}
export async function api(path, method = "GET", data = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch("/api" + path, {
      method,
      headers: data ? { "Content-Type": "application/json" } : {},
      credentials: "same-origin",
      cache: "no-store",
      body: data ? JSON.stringify(data) : null,
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) {
      const err = new Error(
        Array.isArray(result.detail)
          ? result.detail
              .map((x) => x.loc.slice(1).join(".") + " " + x.msg)
              .join("; ")
          : result.detail || "Request failed.",
      );
      err.status = response.status;
      throw err;
    }
    return result;
  } catch (e) {
    if (e.name === "AbortError")
      throw Error("Server timed out. Your draft is saved. Retry when ready.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
export function speak(text) {
  if (!window.speechSynthesis)
    return notice("Spoken playback is unavailable on this browser.");
  speechSynthesis.cancel();
  for (const part of String(text)
    .split(/[.!?।\n]+/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    const chunks = part.match(/(?:\S+\s*){1,13}/g) || [];
    for (const chunk of chunks) {
      const u = new SpeechSynthesisUtterance(chunk);
      u.lang = { hi: "hi-IN", mr: "mr-IN", mix: "hi-IN", en: "en-IN" }[lang()];
      u.rate = 0.92;
      speechSynthesis.speak(u);
    }
  }
}
export function draftStore() {
  return (
    "rq-draft-" +
    (state.actor?.id || localStorage.getItem("rq-last-user") || "local")
  );
}
export function readDraft() {
  try {
    return JSON.parse(localStorage.getItem(draftStore()));
  } catch {
    return null;
  }
}
export function saveDraft(d) {
  localStorage.setItem(draftStore(), JSON.stringify(d));
}
export function clearDraft() {
  localStorage.removeItem(draftStore());
}
export function stamp(value) {
  return value ? new Date(value).toLocaleString() : NR;
}
export const categories = [
  "Medical",
  "Accident",
  "Fire",
  "Police/Safety",
  "Other",
];
export const statuses = [
  "New Report",
  "Under Review",
  "Information Requested",
  "Demo Case Closed",
];
let stopUpdates = () => {};
export function endLive() {
  stopUpdates();
  stopUpdates = () => {};
}
export function live(refresh) {
  endLive();
  let stopped = false,
    busy = false,
    again = false,
    source,
    timer;
  const run = async () => {
    if (stopped) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      await refresh(() => !stopped);
    } catch (e) {
      if (!stopped) notice(e.message);
    } finally {
      busy = false;
      if (again) {
        again = false;
        run();
      }
    }
  };
  const poll = () => {
    if (!timer) timer = setInterval(run, 4000);
  };
  if (window.EventSource) {
    source = new EventSource("/api/events");
    source.addEventListener("refresh", run);
    source.onopen = () => {
      clearInterval(timer);
      timer = null;
    };
    source.onerror = poll;
  } else poll();
  stopUpdates = () => {
    stopped = true;
    source?.close();
    clearInterval(timer);
  };
}
