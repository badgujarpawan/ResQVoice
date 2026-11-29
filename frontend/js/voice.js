import { state, lang, tr, speak, notice } from "./ui.js";
let stopCurrent = () => {};
export function stopVoice() {
  stopCurrent();
  stopCurrent = () => {};
}
export function listen({ onText, onState, onProblem }) {
  stopVoice();
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  const unclear = tr(
    "I couldn't hear you clearly. Please repeat slowly, or type.",
    "साफ़ सुनाई नहीं दिया। फिर बोलें या लिखें।",
    "स्पष्ट ऐकू आले नाही. पुन्हा बोला किंवा लिहा.",
    "Clear nahi suna. Phir boliye ya type kijiye.",
  );
  if (!Recognition || state.failure === "recognition") {
    if (state.failure === "recognition") state.failure = "";
    onProblem("Speech recognition unavailable. Type your response or retry.");
    return;
  }
  window.speechSynthesis?.cancel();
  const rec = new Recognition();
  rec.lang = { en: "en-IN", hi: "hi-IN", mr: "mr-IN", mix: "hi-IN" }[lang()];
  rec.interimResults = true;
  rec.continuous = true;
  let timer,
    closed = false,
    finals = new Map(),
    unsure = false,
    last = "",
    problem = false;
  const resetTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        problem = true;
        onProblem(unclear);
        rec.stop();
        speak(unclear);
      },
      state.simple ? 15000 : 8000,
    );
  };
  rec.onstart = () => {
    onState(true);
    resetTimer();
  };
  rec.onresult = (e) => {
    if (closed) return;
    resetTimer();
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i],
        phrase = r[0].transcript;
      if (r.isFinal) {
        finals.set(i, phrase);
        if (r[0].confidence < 0.8) unsure = true;
      } else interim += " " + phrase;
    }
    last = ([...finals.values()].join(" ") + interim).trim();
    onText(last, unsure);
  };
  rec.onerror = (e) => {
    if (closed) return;
    problem = true;
    const msg =
      e.error === "not-allowed"
        ? "Microphone permission denied. Allow microphone access in browser site settings, then retry or type."
        : unclear;
    clearTimeout(timer);
    onProblem(msg);
  };
  rec.onend = () => {
    clearTimeout(timer);
    if (!closed) {
      onState(false);
      if (!last && !problem) onProblem(unclear);
    }
  };
  stopCurrent = () => {
    closed = true;
    clearTimeout(timer);
    rec.onresult = null;
    rec.onend = null;
    try {
      rec.abort();
    } catch {}
  };
  try {
    rec.start();
  } catch {
    onProblem(unclear);
  }
}
