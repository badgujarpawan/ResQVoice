import {
  $,
  main,
  state,
  NR,
  lang,
  tr,
  detect,
  esc,
  button,
  field,
  area,
  title,
  pairs,
  go,
  bind,
  notice,
  api,
  speak,
  readDraft,
  saveDraft,
  clearDraft,
  categories,
  offlineBanner,
} from "./ui.js";
import { listen, stopVoice } from "./voice.js";

const b = button;
const txt = () =>
  tr("Tell me what happened.", "क्या हुआ?", "काय झाले?", "Kya hua?");
const next = () => tr("Continue", "आगे बढ़ें", "पुढे जा", "Aage badhein");
const edit = () =>
  tr("Edit information", "जानकारी बदलें", "माहिती बदला", "Details badlein");
const skip = () => tr("Skip", "छोड़ें", "वगळा", "Skip karein");
const missing = () =>
  tr("Not reported", "जानकारी नहीं दी", "माहिती दिलेली नाही", "Nahi bataya");
const categoryLabel = (k) =>
  ({
    Medical: tr("Medical", "चिकित्सा", "वैद्यकीय", "Medical"),
    Accident: tr("Accident", "दुर्घटना", "अपघात", "Accident"),
    Fire: tr("Fire", "आग", "आग", "Aag"),
    "Police/Safety": tr(
      "Police/Safety",
      "पुलिस/सुरक्षा",
      "पोलीस/सुरक्षा",
      "Police/Safety",
    ),
    Other: tr("Other", "अन्य", "इतर", "Other"),
  })[k];
export const emptyPerson = (i) => ({
  label: "Person " + (i + 1),
  injuries: NR,
  symptoms: NR,
  breathing: NR,
  consciousness: NR,
});
const fresh = () => ({
  draft_key: crypto.randomUUID(),
  original: "",
  corrected: "",
  language: lang(),
  category: "",
  count_people: null,
  persons: [],
  place: NR,
  notes: NR,
  question: "",
  answer: "",
  sample: false,
  gps_consent: false,
  latitude: null,
  longitude: null,
  accuracy: null,
  photo: null,
  stage: "home",
});
let d,
  attempt = 0;
function save() {
  saveDraft(d);
}
function stage(key) {
  d.stage = key;
  save();
  go("report/" + key);
}
function progress(heading, number) {
  return title(
    tr(
      "Emergency report",
      "आपातकालीन रिपोर्ट",
      "आपत्कालीन अहवाल",
      "Emergency report",
    ) +
      " · " +
      number +
      "/4",
    heading,
  );
}
function frame(html) {
  main.innerHTML = '<div class="narrow stack">' + html + "</div>";
}
function urgent() {
  return d.urgent
    ? '<div class="urgent" role="alert"><strong>' +
        esc(
          tr(
            "Call 112 now for real emergency help.",
            "वास्तविक मदद के लिए अभी 112 पर कॉल करें।",
            "प्रत्यक्ष मदतीसाठी आत्ता 112 वर कॉल करा.",
            "Real help ke liye abhi 112 call karein.",
          ),
        ) +
        '</strong> <a href="tel:112">☎ 112</a></div>'
    : "";
}
function detectUrgency(text) {
  return /\bfire\b|\bunconscious\b|unresponsive|not responding|not breathing|can.t breathe|difficulty breathing|आग|बेहोश|बोलत नाही|श्वास घेत नाही|saans nahi|behosh|\baag\b/i.test(
    text,
  );
}
function retryMessage(msg) {
  notice(msg);
  const n = $("#feedback");
  if (n) {
    n.hidden = false;
    n.textContent = msg;
  }
}
export async function reporting(key = "home") {
  d = readDraft() || fresh();
  attempt++;
  if (
    (key === "home" || !key) &&
    d.stage !== "home" &&
    d.corrected &&
    location.hash === "#report"
  ) {
    go("report/" + d.stage);
    return;
  }
  if (
    ![
      "home",
      "listen",
      "demo",
      "test",
      "edit",
      "fields",
      "follow",
      "confirm",
    ].includes(key)
  )
    key = "home";
  if (["fields", "follow", "confirm"].includes(key) && !d.extracted)
    key = "edit";
  if (key === "home") home();
  if (key === "listen") listening();
  if (key === "edit") transcript();
  if (key === "fields") fields();
  if (key === "follow") follow();
  if (key === "confirm") await confirmation();
  if (key === "demo") await scenarios();
  if (key === "test") failurePanel();
}
function home() {
  frame(
    title(
      tr("User portal", "यूज़र पोर्टल", "वापरकर्ता पोर्टल", "User portal"),
      tr(
        "Report an emergency",
        "आपातकाल की रिपोर्ट करें",
        "आपत्कालीन घटना नोंदवा",
        "Emergency report karein",
      ),
      tr(
        "Speak or type in your own words.",
        "अपने शब्दों में बोलें या लिखें।",
        "तुमच्या शब्दांत बोला किंवा लिहा.",
        "Apne shabdon mein boliye ya type kijiye.",
      ),
    ) +
      '<section class="card">' +
      area("statement", txt(), d.corrected) +
      '<div class="actions">' +
      b(
        "record",
        tr("Use microphone", "माइक्रोफोन", "मायक्रोफोन", "Mic use karein"),
        "◉",
        "primary",
      ) +
      b(
        "begin",
        tr(
          "Report emergency",
          "रिपोर्ट बनाएँ",
          "अहवाल तयार करा",
          "Report banayein",
        ),
        "→",
        "secondary",
      ) +
      "</div></section>" +
      '<section class="panel optional"><h2>' +
      esc(
        tr(
          "Incident category",
          "घटना का प्रकार",
          "घटनेचा प्रकार",
          "Incident type",
        ),
      ) +
      '</h2><div class="chips">' +
      categories
        .map((c, i) =>
          b("cat" + i, categoryLabel(c), ["✚", "◇", "♨", "◎", "…"][i]),
        )
        .join("") +
      "</div></section>" +
      '<section class="panel optional"><h2>' +
      esc(tr("WhisperFlow voice samples", "व्हिस्परफ्लो आवाजाचे नमुने", "व्हिस्परफ्लो आवाजाचे नमुने", "WhisperFlow samples")) +
      '</h2><div class="chips">' +
      b("sampleAccident", "Accident (Hinglish)", "◇") +
      b("sampleElderly", "Elderly Fall (Marathi)", "◇") +
      b("sampleFire", "Kitchen Fire (English)", "◇") +
      "</div></section>" +
      '<details class="card"><summary>＋ ' +
      esc(
        tr(
          "Location and photo (optional)",
          "स्थान और फोटो (वैकल्पिक)",
          "ठिकाण आणि फोटो (ऐच्छिक)",
          "Location aur photo (optional)",
        ),
      ) +
      ' <span id="gpsSummaryBadge"></span></summary><div id="extras"></div></details>' +
      '<div class="actions">' +
      b(
        "history",
        tr(
          "My reports and profile",
          "मेरी रिपोर्ट और प्रोफ़ाइल",
          "माझे अहवाल आणि प्रोफाइल",
          "Mere reports",
        ),
        "▤",
      ) +
      (state.demo
        ? b("demo", "Demo scenarios", "▷") +
          b("test", "Test controls", "⚙", "optional")
        : "") +
      b("logout", "Sign out", "↪") +
      "</div>" +
      urgent(),
  );
  const input = $("[name=statement]");
  input.oninput = () => {
    d.corrected = input.value;
    d.original = input.value;
    d.sample = false;
    d.extracted = null;
    d.urgent = detectUrgency(input.value);
    save();
    const rec = $("#quick112");
    if (rec) rec.hidden = !d.urgent;
  };
  input.insertAdjacentHTML(
    "afterend",
    '<p id="quick112" class="urgent" ' +
      (d.urgent ? "" : "hidden") +
      ">☎ Call 112 now for real emergency help.</p>",
  );
  bind("record", () => stage("listen"));
  bind("begin", () => {
    if (!input.value.trim()) return stage("listen");
    stage("edit");
  });
  categories.forEach((c, i) => {
    const el = $("#cat" + i);
    el.setAttribute("aria-pressed", d.category === c);
    bind("cat" + i, () => {
      d.category = d.category === c ? "" : c;
      save();
      home();
    });
  });

  const loadVoiceSample = async (text, language, category) => {
    d.original = text;
    d.corrected = text;
    d.language = language;
    d.category = category;
    d.sample = true;
    try {
      notice("Transcribing via WhisperFlow v2...");
      const res = await api("/whisper/transcribe", "POST", { text, language });
      if (res && res.entities) {
        if (res.entities.count_people) d.count_people = res.entities.count_people;
        if (res.entities.place) d.place = res.entities.place;
        if (res.entities.category) d.category = res.entities.category;
      }
    } catch (_) {}
    save();
    stage("edit");
  };

  bind("sampleAccident", () =>
    loadVoiceSample(
      "Bhai accident ho gaya, Hinjewadi chowk pe, do log zakhmi hain.",
      "mix",
      "Accident",
    ),
  );
  bind("sampleElderly", () =>
    loadVoiceSample(
      "आजोबा खाली पडले आहेत, ते बोलत नाहीयेत.",
      "mr",
      "Medical",
    ),
  );
  bind("sampleFire", () =>
    loadVoiceSample(
      "There is a fire in my kitchen. My family is inside.",
      "en",
      "Fire",
    ),
  );

  bind("history", () => go("mine"));
  bind("demo", () => stage("demo"));
  bind("test", () => stage("test"));
  bind("logout", () => go("logout"));

  const extras = $("#extras");
  extras.innerHTML =
    '<div class="stack">' +
    '<label class="check"><input type="checkbox" id="gps" ' +
    (d.gps_consent ? "checked" : "") +
    ">⌖ " +
    esc(
      tr(
        "Use my GPS location (live tracking)",
        "मेरा GPS स्थान जोड़ें (लाइव ट्रैकिंग)",
        "माझे GPS स्थान जोडा (थेट ट्रॅकिंग)",
        "Mera GPS use karein (live tracking)",
      ),
    ) +
    "</label>" +
    '<div class="actions" style="margin-top:0.25rem;">' +
    b("simulateGps", "📍 Simulate GPS (Pune Hinjewadi)", "⌖", "optional") +
    "</div>" +
    '<div id="gpsStatusBox"></div>' +
    '<div id="gpsMapContainer"></div>' +
    field("manual", "Manual location / Landmark", d.place === NR ? "" : d.place) +
    '<p id="accuracy" class="muted"></p>' +
    '<label class="field"><span>▧ Optional photograph · JPEG or PNG, up to 2 MiB</span><input type="file" id="photo" accept="image/jpeg,image/png"></label><p id="photoState"></p>' +
    b("retryPhoto", "Retry photo", "↻") +
    b("removePhoto", "Remove photo", "×") +
    "</div>";

  const renderGpsUi = () => {
    const box = $("#gpsStatusBox");
    const mapBox = $("#gpsMapContainer");
    const badge = $("#gpsSummaryBadge");
    if (badge) {
      if (d.latitude != null && d.longitude != null) {
        badge.className = "gps-status-pill active";
        badge.textContent = `⌖ GPS: ${d.latitude.toFixed(4)}°, ${d.longitude.toFixed(4)}° (±${Math.round(d.accuracy || 15)}m)`;
      } else if (d.gps_consent) {
        badge.className = "gps-status-pill";
        badge.textContent = "⌖ Acquiring device GPS...";
      } else {
        badge.className = "";
        badge.textContent = "";
      }
    }
    if (!box || !mapBox) return;
    if (d.latitude != null && d.longitude != null) {
      box.innerHTML = `<span class="gps-status-pill active">⌖ Live Device GPS: ${d.latitude.toFixed(5)}° N, ${d.longitude.toFixed(5)}° E (Accuracy: ±${Math.round(d.accuracy || 15)}m)</span>`;
      const lat = Number(d.latitude);
      const lon = Number(d.longitude);
      const delta = 0.005;
      const bbox = `${lon - delta},${lat - delta},${lon + delta},${lat + delta}`;
      mapBox.innerHTML = `
        <div class="gps-map-box">
          <iframe class="gps-map-iframe" src="https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}" loading="lazy"></iframe>
        </div>
      `;
    } else if (d.gps_consent) {
      box.innerHTML = `<span class="gps-status-pill">⌖ Requesting device GPS coordinates...</span>`;
      mapBox.innerHTML = "";
    } else {
      box.innerHTML = "";
      mapBox.innerHTML = "";
    }
  };

  const reverseGeocode = async (lat, lon) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=16`,
        { signal: controller.signal },
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data && data.display_name) {
          return data.display_name.split(",").slice(0, 3).join(",").trim();
        }
      }
    } catch (_) {}
    return `GPS: ${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  };

  let gpsWatchId = null;
  const startDeviceGpsFetch = (manualTrigger = false) => {
    const key = d.draft_key;
    d.gps_consent = true;
    if ($("#gps")) $("#gps").checked = true;
    renderGpsUi();
    const denied = () => {
      if (d.draft_key !== key) return;
      d.gps_consent = false;
      save();
      if ($("#gps")) $("#gps").checked = false;
      renderGpsUi();
      if (manualTrigger) notice("Device GPS unavailable or permission denied. Enter location manually.");
    };
    if (!navigator.geolocation || state.failure === "gps") {
      state.failure = "";
      return denied();
    }
    const updatePos = async (p) => {
      if (d.draft_key !== key || !d.gps_consent) return;
      const isFirstFix = d.latitude == null;
      Object.assign(d, {
        latitude: p.coords.latitude,
        longitude: p.coords.longitude,
        accuracy: p.coords.accuracy,
      });
      if (d.place === NR || !d.place || d.place.startsWith("GPS:")) {
        if (isFirstFix) {
          d.place = `GPS: ${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`;
          if ($("[name=manual]")) $("[name=manual]").value = d.place;
          const resolved = await reverseGeocode(p.coords.latitude, p.coords.longitude);
          if (d.draft_key === key && resolved && (d.place.startsWith("GPS:") || d.place === NR)) {
            d.place = resolved;
            if ($("[name=manual]")) $("[name=manual]").value = d.place;
          }
        }
      }
      save();
      acc();
      renderGpsUi();
    };
    navigator.geolocation.getCurrentPosition(
      updatePos,
      denied,
      { timeout: 10000, enableHighAccuracy: true },
    );
    try {
      if (gpsWatchId != null) navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = navigator.geolocation.watchPosition(updatePos, () => {}, { enableHighAccuracy: true });
    } catch (_) {}
  };

  bind("simulateGps", () => {
    d.gps_consent = true;
    if ($("#gps")) $("#gps").checked = true;
    Object.assign(d, {
      latitude: 18.5913,
      longitude: 73.7389,
      accuracy: 12.0,
      place: d.place === NR || !d.place ? "Hinjewadi Chowk, Pune" : d.place,
    });
    if ($("[name=manual]")) $("[name=manual]").value = d.place;
    save();
    renderGpsUi();
    notice("Simulated live GPS set to Hinjewadi Chowk, Pune (±12m).");
  });

  const showPhoto = (msg) => {
    $("#photoState").textContent =
      msg || (d.photo ? "Photo attached." : "No photo attached.");
  };
  showPhoto();
  $("#retryPhoto").hidden = true;
  const acc = () => {
    $("#accuracy").textContent =
      d.accuracy != null ? "GPS radius ±" + Math.round(d.accuracy) + " m" : "";
  };
  acc();
  renderGpsUi();

  // Automatically fetch the reporting user's device GPS coordinates when taking input
  if (d.latitude == null && state.failure !== "gps" && navigator.geolocation) {
    startDeviceGpsFetch(false);
  }

  $("[name=manual]").oninput = (e) => {
    d.place = e.target.value || NR;
    save();
  };

  $("#gps").onchange = (e) => {
    const enabled = e.target.checked;
    if (!enabled) {
      if (gpsWatchId != null) {
        try { navigator.geolocation.clearWatch(gpsWatchId); } catch (_) {}
        gpsWatchId = null;
      }
      d.gps_consent = false;
      d.latitude = d.longitude = d.accuracy = null;
      save();
      acc();
      renderGpsUi();
      return;
    }
    startDeviceGpsFetch(true);
  };
  async function upload() {
    const file = $("#photo").files[0];
    if (!file) {
      notice("Choose a photograph first.");
      return;
    }
    try {
      if (state.failure === "upload") {
        state.failure = "";
        throw Error(
          "Simulated upload failure. Retry or continue without a photo.",
        );
      }
      if (file.size > 2097152)
        throw Error("Choose an image smaller than 2 MiB.");
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await api("/uploads", "POST", { image: encoded });
      d.photo = result.id;
      save();
      $("#retryPhoto").hidden = true;
      showPhoto();
    } catch (e) {
      $("#retryPhoto").hidden = false;
      showPhoto(e.message);
    }
  }
  $("#photo").onchange = upload;
  bind("retryPhoto", upload);
  bind("removePhoto", () => {
    d.photo = null;
    save();
    $("#photo").value = "";
    showPhoto();
  });
}
function listening() {
  frame(
    progress(txt(), 1) +
      '<section class="card"><div class="mic" aria-hidden="true">◉</div><p>' +
      esc(
        tr(
          "Speak in Hindi, Marathi, English or Hinglish.",
          "हिन्दी, मराठी, अंग्रेज़ी या हिंग्लिश में बोलें।",
          "हिंदी, मराठी, इंग्रजी किंवा हिंग्लिशमध्ये बोला.",
          "Hindi, Marathi, English ya Hinglish mein boliye.",
        ),
      ) +
      "</p>" +
      area(
        "live",
        tr(
          "Live transcript or typed response",
          "बोलें या लिखें",
          "बोला किंवा लिहा",
          "Boliye ya type karein",
        ),
        d.corrected,
      ) +
      '<p id="feedback" class="warn" hidden></p><div class="actions">' +
      b("start", "Start / Retry microphone", "◉", "primary") +
      b("stop", "Stop", "■") +
      b("type", "Type response", "✎") +
      b("review", next(), "→") +
      b("cancel", "Cancel", "×") +
      "</div></section>",
  );
  let before = d.corrected;
  const node = $("[name=live]");
  const update = (v, low) => {
    node.value = v;
    d.original = v;
    d.corrected = v;
    d.uncertain = low;
    d.urgent = detectUrgency(v);
    save();
    if (d.urgent) retryMessage("Call 112 now for real emergency help.");
  };
  node.oninput = () => update(node.value, false);
  const start = () => {
    before = node.value;
    listen({
      onText: (v, low) => update((before + " " + v).trim(), low),
      onState: (active) => {
        $("#stop").disabled = !active;
      },
      onProblem: retryMessage,
    });
  };
  bind("start", start);
  bind("stop", () => {
    stopVoice();
    $("#stop").disabled = true;
  });
  bind("type", () => {
    stopVoice();
    node.focus();
  });
  bind("review", () => {
    if (!node.value.trim())
      return retryMessage("Speak or type a statement first.");
    stage("edit");
  });
  bind("cancel", () => stage("home"));
  if (state.failure === "noise" || state.failure === "unclear") {
    d.uncertain = true;
    save();
    retryMessage(
      "Sample low-confidence recognition. Did you mean the highlighted transcript? Retry or type.",
    );
    state.failure = "";
  } else start();
}
function transcript() {
  detect(d.corrected);
  d.language = lang();
  save();
  frame(
    progress(
      tr(
        "Review your words",
        "अपने शब्द जाँचें",
        "तुमचे शब्द तपासा",
        "Apne words check karein",
      ),
      1,
    ) +
      urgent() +
      '<section class="card">' +
      (d.sample ? '<p class="badge">Sample data</p>' : "") +
      (d.uncertain
        ? '<p class="warn">Did you mean…? <mark>' +
          esc(d.corrected) +
          "</mark><br>The browser marked this phrase uncertain. Check it before continuing.</p>"
        : "") +
      area(
        "corrected",
        tr(
          "Editable transcript",
          "रिपोर्ट का पाठ",
          "संपादन करता येणारा मजकूर",
          "Transcript edit karein",
        ),
        d.corrected,
      ) +
      '<p id="feedback" class="warn" hidden></p><div class="actions">' +
      b(
        "extract",
        tr(
          "Confirm transcript",
          "पाठ की पुष्टि करें",
          "मजकूर निश्चित करा",
          "Transcript confirm karein",
        ),
        "✓",
        "primary",
      ) +
      b("back", "Back", "←") +
      "</div></section>",
  );
  $("[name=corrected]").oninput = (e) => {
    d.corrected = e.target.value;
    d.extracted = null;
    save();
  };
  bind("back", () => stage("home"));
  bind("extract", async () => {
    if (!d.corrected.trim()) return retryMessage("Enter a statement first.");
    if (state.offline)
      return retryMessage("Your local draft is saved. Retry when connected.");
    const el = $("#extract");
    el.disabled = true;
    try {
      detect(d.corrected);
      d.language = lang();
      const ext = await api("/extract", "POST", { text: d.corrected });
      if (!d.extracted) {
        d.category = d.category || ext.category;
        d.count_people = ext.count_people;
        d.persons = ext.persons;
        d.place = d.place !== NR ? d.place : ext.place;
        d.notes = ext.notes;
      }
      d.extracted = ext;
      d.urgent = ext.urgent;
      d.uncertain = false;
      stage("fields");
    } catch (e) {
      retryMessage(e.message);
    } finally {
      el.disabled = false;
    }
  });
}
const personNames = {
  injuries: "Reported injuries",
  symptoms: "Reported symptoms",
  consciousness: "Consciousness",
  breathing: "Breathing",
};
function guidedFields() {
  const questions = [
    {
      key: "category",
      label: tr(
        "Which category fits?",
        "घटना किस प्रकार की है?",
        "घटनेचा प्रकार कोणता?",
        "Kaunsi category hai?",
      ),
    },
    {
      key: "count_people",
      label: tr(
        "How many people were affected?",
        "कितने लोग प्रभावित हुए?",
        "किती लोक बाधित झाले?",
        "Kitne log affected hain?",
      ),
    },
    {
      key: "place",
      label: tr(
        "Where did it happen?",
        "यह कहाँ हुआ?",
        "हे कुठे घडले?",
        "Ye kahan hua?",
      ),
    },
    {
      key: "notes",
      label: tr(
        "Anything else to include?",
        "कुछ और जोड़ना है?",
        "आणखी काही सांगायचे?",
        "Aur kuch batana hai?",
      ),
    },
  ];
  const index = Math.max(0, Math.min(d.guidedIndex || 0, questions.length - 1)),
    q = questions[index];
  const cat = q.key === "category",
    count = q.key === "count_people";
  const input = cat
    ? '<label class="field"><span>◇ ' +
      esc(q.label) +
      '</span><select name="guided">' +
      categories
        .map(
          (c) =>
            '<option value="' +
            c +
            '" ' +
            (d.category === c ? "selected" : "") +
            ">" +
            esc(categoryLabel(c)) +
            "</option>",
        )
        .join("") +
      "</select></label>"
    : field(
        "guided",
        q.label,
        d[q.key] === NR ? "" : (d[q.key] ?? ""),
        count ? "number" : "text",
        count ? 'min="1" max="1000000"' : 'maxlength="500"',
      );
  frame(
    progress(q.label, 2) +
      '<section class="card">' +
      input +
      '<div class="actions">' +
      b("guidedNext", next(), "→", "primary") +
      b(
        "guidedRead",
        tr("Read question", "सवाल सुनें", "प्रश्न ऐका", "Sawal sunein"),
        "◖",
      ) +
      b("guidedBack", tr("Back", "पीछे", "मागे", "Back"), "←") +
      "</div></section>",
  );
  speak(q.label);
  const el = $("[name=guided]");
  const storeValue = () => {
    d[q.key] = count
      ? el.value
        ? Number(el.value)
        : null
      : el.value.trim() || NR;
    save();
  };
  el.oninput = storeValue;
  bind("guidedRead", () => speak(q.label));
  bind("guidedBack", () => {
    if (!index) return stage("edit");
    d.guidedIndex = index - 1;
    save();
    guidedFields();
  });
  bind("guidedNext", () => {
    if (!el.reportValidity()) return;
    storeValue();
    if (index < questions.length - 1) {
      d.guidedIndex = index + 1;
      save();
      return guidedFields();
    }
    if (d.count_people && d.persons.length > d.count_people) {
      d.guidedIndex = 1;
      save();
      guidedFields();
      return notice(
        "Check the total or turn off Simple Mode to edit individual records.",
      );
    }
    while (d.persons.length < Math.min(d.count_people || 0, 50))
      d.persons.push(emptyPerson(d.persons.length));
    d.guidedIndex = 0;
    stage("confirm");
  });
}
function fields() {
  if (state.simple) return guidedFields();
  frame(
    progress(edit(), 2) +
      urgent() +
      '<section class="card"><p class="muted">' +
      esc(
        tr(
          "Check the suggested fields. Leave unknown details blank.",
          "सुझाव जाँचें। अज्ञात जानकारी खाली रखें।",
          "सुचवलेली माहिती तपासा. अज्ञात तपशील रिकामे ठेवा.",
          "Suggested fields check karein. Unknown details blank rakhein.",
        ),
      ) +
      '</p><label class="field"><span>◇ ' +
      esc(tr("Category", "श्रेणी", "प्रकार", "Category")) +
      '</span><select name="category">' +
      categories
        .map(
          (c) =>
            '<option value="' +
            c +
            '" ' +
            (d.category === c ? "selected" : "") +
            ">" +
            esc(categoryLabel(c)) +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      field(
        "count",
        tr("People affected", "प्रभावित लोग", "बाधित लोक", "Kitne log"),
        d.count_people ?? "",
        "number",
        'min="1" max="1000000"',
      ) +
      field(
        "place",
        tr("Incident location", "घटना का स्थान", "घटनेचे ठिकाण", "Location"),
        d.place === NR ? "" : d.place,
        "text",
        'placeholder="' + esc(missing()) + '" maxlength="500"',
      ) +
      area(
        "notes",
        tr(
          "Additional notes",
          "अतिरिक्त जानकारी",
          "अतिरिक्त माहिती",
          "Extra details",
        ),
        d.notes === NR ? "" : d.notes,
      ) +
      '<div id="persons"></div>' +
      b("add", "Add person", "＋") +
      '<div class="actions">' +
      b("continue", next(), "→", "primary") +
      b(
        "back",
        tr("Edit transcript", "पाठ बदलें", "मजकूर बदला", "Transcript badlein"),
        "←",
      ) +
      "</div></section>",
  );
  function showPeople() {
    const group = $("#persons");
    group.innerHTML = d.persons
      .map(
        (p, i) =>
          '<details class="panel" ' +
          (i === 0 ? "open" : "") +
          "><summary>♙ " +
          esc(p.label) +
          "</summary>" +
          field("p" + i + "label", "Person label", p.label) +
          Object.entries(personNames)
            .map(([k, n]) =>
              field(
                "p" + i + k,
                n,
                p[k] === NR ? "" : p[k],
                "text",
                'placeholder="' + esc(missing()) + '"',
              ),
            )
            .join("") +
          b("drop" + i, "Remove person", "×") +
          "</details>",
      )
      .join("");
    d.persons.forEach((p, i) => {
      for (const k of ["label", ...Object.keys(personNames)])
        $("[name=p" + i + k + "]").oninput = (e) => {
          p[k] = e.target.value || NR;
          save();
        };
      bind("drop" + i, () => {
        d.persons.splice(i, 1);
        save();
        showPeople();
      });
    });
  }
  showPeople();
  bind("add", () => {
    if (d.persons.length >= 50)
      return notice("Up to 50 individual records per report.");
    d.persons.push(emptyPerson(d.persons.length));
    save();
    showPeople();
  });
  $("[name=category]").onchange = (e) => {
    d.category = e.target.value;
    save();
  };
  for (const [name, k] of [
    ["count", "count_people"],
    ["place", "place"],
    ["notes", "notes"],
  ])
    $("[name=" + name + "]").oninput = (e) => {
      d[k] =
        name === "count"
          ? e.target.value
            ? Number(e.target.value)
            : null
          : e.target.value || NR;
      save();
    };
  bind("back", () => stage("edit"));
  bind("continue", () => {
    if (!$("[name=count]").reportValidity()) return;
    if (d.count_people != null && d.persons.length > d.count_people)
      return notice("Remove extra person records or correct the total.");
    if (d.count_people)
      while (d.persons.length < Math.min(d.count_people, 50))
        d.persons.push(emptyPerson(d.persons.length));
    stage("follow");
  });
}
function follow() {
  let k, q;
  if (d.place === NR && !d.gps_consent) {
    k = "place";
    q = tr(
      "Where did this happen?",
      "यह कहाँ हुआ?",
      "हे कुठे घडले?",
      "Ye kahan hua?",
    );
  } else if (!d.count_people) {
    k = "count_people";
    q = tr(
      "How many people need help?",
      "कितने लोगों को मदद चाहिए?",
      "किती लोकांना मदत हवी आहे?",
      "Kitne logon ko madad chahiye?",
    );
  } else if (d.persons.length === 1 && d.persons[0].breathing === NR) {
    k = "breathing";
    q = tr(
      "What did you observe about their breathing?",
      "आपने उनकी साँस के बारे में क्या देखा?",
      "त्यांच्या श्वासाबद्दल तुम्ही काय पाहिले?",
      "Saans ke baare mein aapne kya dekha?",
    );
  } else return stage("confirm");
  frame(
    progress(q, 3) +
      urgent() +
      '<section class="card">' +
      field(
        "answer",
        tr("Your response", "आपका जवाब", "तुमचे उत्तर", "Aapka jawab"),
        "",
        k === "count_people" ? "number" : "text",
        k === "count_people" ? 'min="1" max="1000000"' : 'maxlength="500"',
      ) +
      '<div class="actions">' +
      b("answer", next(), "→", "primary") +
      b("skip", skip(), "↷") +
      b("speak", "Read question", "◖") +
      "</div></section>",
  );
  if (state.simple) speak(q);
  bind("speak", () => speak(q));
  bind("skip", () => {
    d.question = q;
    d.answer = "Skipped";
    stage("confirm");
  });
  bind("answer", () => {
    const el = $("[name=answer]");
    if (!el.reportValidity() || !el.value.trim())
      return notice("Enter an answer, or choose Skip.");
    d.question = q;
    d.answer = el.value.trim();
    if (k === "breathing") d.persons[0].breathing = d.answer;
    else if (k === "count_people") {
      const n = Number(d.answer);
      if (n < d.persons.length)
        return notice("Count is below the number of person records.");
      d.count_people = n;
      while (d.persons.length < Math.min(50, n))
        d.persons.push(emptyPerson(d.persons.length));
    } else d.place = d.answer;
    stage("confirm");
  });
}
async function confirmation() {
  const route = attempt;
  let hospitals = [];
  try {
    hospitals = await api("/hospitals");
  } catch {}
  if (route !== attempt || !location.hash.startsWith("#report")) return;
  const summary = tr(
    `Category: ${d.category}. Location: ${d.place}. People: ${d.count_people ?? NR}.`,
    `श्रेणी ${categoryLabel(d.category)}। स्थान ${d.place === NR ? missing() : d.place}। प्रभावित लोग ${d.count_people ?? missing()}।`,
    `प्रकार ${categoryLabel(d.category)}। ठिकाण ${d.place === NR ? missing() : d.place}। बाधित लोक ${d.count_people ?? missing()}।`,
    `Category ${d.category}. Jagah ${d.place === NR ? missing() : d.place}. Log ${d.count_people ?? missing()}.`,
  );
  frame(
    progress(
      tr(
        "Confirm your report",
        "अपनी रिपोर्ट की पुष्टि करें",
        "तुमचा अहवाल निश्चित करा",
        "Report confirm karein",
      ),
      4,
    ) +
      urgent() +
      '<section class="card"><p>' +
      esc(summary) +
      "</p>" +
      pairs({
        "Your statement": d.corrected,
        "Additional notes": d.notes,
        "GPS radius":
          d.accuracy == null ? NR : "±" + Math.round(d.accuracy) + " m",
        Photo: d.photo ? "Included" : "None",
      }) +
      d.persons
        .map(
          (p) =>
            "<details><summary>♙ " +
            esc(p.label) +
            "</summary>" +
            pairs(
              Object.fromEntries(
                Object.entries(personNames).map(([k, n]) => [n, p[k]]),
              ),
            ) +
            "</details>",
        )
        .join("") +
      b("speak", "Read summary", "◖") +
      '</section><section class="panel"><h2>Hospital sharing · SIMULATED</h2>' +
      '<label class="check"><input type="checkbox" id="share" ' +
      (d.share_consent ? "checked" : "") +
      ">⇄ Share with one fictional demo hospital</label>" +
      '<label class="field" id="hospitalField"><span>✚ Demo hospital</span><select id="destination"><option value="">Choose hospital</option>' +
      hospitals
        .map(
          (h) =>
            '<option value="' +
            esc(h.id) +
            '" ' +
            (h.id === d.hospital_id ? "selected" : "") +
            ">" +
            esc(h.name + " · " + h.city) +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      (hospitals.length
        ? ""
        : "<p>Hospital information unavailable / unverified.</p>") +
      '</section><p id="feedback" class="warn" hidden></p><div id="duplicate"></div>' +
      '<div class="actions">' +
      b(
        "confirm",
        tr(
          "Confirm report",
          "रिपोर्ट की पुष्टि करें",
          "अहवाल निश्चित करा",
          "Report confirm karein",
        ),
        "✓",
        "primary",
      ) +
      b("edit", edit(), "✎") +
      b("cancel", tr("Cancel", "रद्द करें", "रद्द करा", "Cancel"), "×") +
      "</div>",
  );
  if (!d.summaryRead) {
    speak(summary);
    d.summaryRead = true;
    save();
  }
  bind("speak", () => speak(summary));
  bind("edit", () => {
    d.summaryRead = false;
    stage("fields");
  });
  bind("cancel", async () => {
    if (!window.confirm("Discard this draft?")) return;
    if (d.serverId) await api("/reports/" + d.serverId + "/cancel", "POST");
    clearDraft();
    go("report/home");
  });
  $("#hospitalField").hidden = !d.share_consent;
  $("#share").onchange = (e) => {
    d.share_consent = e.target.checked;
    $("#hospitalField").hidden = !e.target.checked;
    if (!e.target.checked) d.hospital_id = null;
    save();
  };
  $("#destination").onchange = (e) => {
    d.hospital_id = e.target.value || null;
    save();
  };
  const send = async (ignore = false) => {
    if (state.offline)
      return retryMessage(
        "Internet unavailable. Your report has not been shared. Please call 112 directly.",
      );
    if (d.share_consent && !d.hospital_id)
      return retryMessage("Choose a demo hospital or clear sharing consent.");
    const el = $("#confirm");
    if (el.disabled) return;
    el.disabled = true;
    try {
      if (state.failure === "timeout") {
        state.failure = "";
        throw Error(
          "Simulated server timeout. Draft saved. Press Confirm report to retry.",
        );
      }
      if (!ignore) {
        const similar = (await api("/reports/duplicates", "POST", d)).filter(
          (r) => r.id !== d.serverId,
        );
        if (similar.length || state.failure === "duplicate") {
          state.failure = "";
          $("#duplicate").innerHTML =
            '<div class="warn"><strong>Is this the same emergency?</strong><div class="actions">' +
            b("anyway", "Continue as a new report", "＋") +
            (similar[0] ? b("existing", "Open existing report", "▤") : "") +
            "</div></div>";
          bind("anyway", () => send(true));
          if (similar[0]) bind("existing", () => go("case/" + similar[0].id));
          return;
        }
      }
      const r = d.serverId
        ? await api("/reports/" + d.serverId)
        : await api("/reports", "POST", d);
      d.serverId = r.id;
      save();
      if (r.status === "Draft") await api("/reports/" + r.id, "PUT", d);
      await api("/reports/" + r.id + "/confirm", "POST", {
        confirmed: true,
        hospital_id: d.share_consent ? d.hospital_id : null,
        share_consent: !!d.share_consent,
      });
      clearDraft();
      go("case/" + r.id);
    } catch (e) {
      retryMessage(e.message);
    } finally {
      el.disabled = false;
    }
  };
  bind("confirm", () => send());
}
async function scenarios() {
  const rows = await api("/demo/scenarios");
  frame(
    title(
      "Demo scenarios",
      "Try a sample report",
      "Choose a fictional statement to review through the normal reporting workflow.",
    ) +
      rows
        .map(
          (s, i) =>
            '<article class="card"><span class="badge">Sample data</span><h2>' +
            esc(s.title) +
            "</h2><p>" +
            esc(s.text) +
            "</p>" +
            b("sample" + i, "Use this scenario", "▷") +
            "</article>",
        )
        .join("") +
      b("back", "Back", "←"),
  );
  rows.forEach((s, i) =>
    bind("sample" + i, () => {
      if (
        d.corrected &&
        !window.confirm("Replace your current local draft with this sample?")
      )
        return;
      d = {
        ...fresh(),
        sample: true,
        original: s.text,
        corrected: s.text,
        urgent: detectUrgency(s.text),
      };
      detect(s.text);
      stage("edit");
    }),
  );
  bind("back", () => stage("home"));
}
function failurePanel() {
  const options = {
    noise: "Background noise",
    unclear: "Unclear speech",
    offline: "Offline mode",
    gps: "GPS denied",
    timeout: "Server timeout",
    upload: "Upload failure",
    recognition: "Recognition failure",
    duplicate: "Duplicate report",
  };
  frame(
    title(
      "Demo testing",
      "Failure simulations",
      "Choose a condition to test the recovery controls.",
    ) +
      '<section class="card"><div class="chips">' +
      Object.entries(options)
        .map(([k, v]) => b("sim-" + k, v, "⚙"))
        .join("") +
      '</div><div class="actions">' +
      b("reset", "Reset simulation", "↻") +
      b("back", "Return to report", "←") +
      '</div><p id="feedback" aria-live="polite"></p></section>',
  );
  for (const k of [...Object.keys(options), "reset"])
    bind(k === "reset" ? k : "sim-" + k, async () => {
      await api("/demo/failures", "POST", { kind: k });
      state.failure = k === "reset" ? "" : k;
      offlineBanner();
      if (["noise", "unclear", "recognition"].includes(k)) {
        d.uncertain = k !== "recognition";
        if (d.uncertain && !d.corrected) {
          d.sample = true;
          d.original = "Accident near the crossing";
          d.corrected = d.original;
        }
        stage("listen");
        return;
      }
      if (k === "gps" || k === "upload") {
        stage("home");
        setTimeout(() => {
          const details = $("details");
          if (details) details.open = true;
          if (k === "gps") $("#gps")?.click();
          else notice("Upload failure armed. Choose a photo to test Retry.");
        }, 70);
        return;
      }
      $("#feedback").textContent =
        k === "reset"
          ? "All simulations cleared."
          : k === "duplicate"
            ? "Duplicate prompt armed for your next confirmation."
            : k === "timeout"
              ? "Timeout armed for your next confirmation."
              : "Offline mode active. Reset simulation to reconnect.";
    });
  bind("back", () => stage("home"));
}
export function reopen(r) {
  d = {
    ...fresh(),
    draft_key: r.draft_key || r.id,
    serverId: r.id,
    original: r.transcript.original,
    corrected: r.transcript.corrected,
    language: r.transcript.language,
    category: r.category,
    count_people: r.count_people,
    notes: r.notes,
    persons: r.persons,
    extracted: r.extracted,
    ...r.location,
    gps_consent: r.location.latitude != null,
    sample: !!r.sample,
    photo: r.photos[0]?.id || null,
    urgent: r.extracted.urgent,
    stage: "fields",
  };
  save();
  go("report/fields");
}
