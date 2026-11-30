import {
  $,
  main,
  state,
  NR,
  esc,
  button as b,
  field,
  area,
  title,
  pairs,
  go,
  bind,
  notice,
  api,
  live,
  stamp,
  statuses,
  tr,
} from "./ui.js";
import { listen, stopVoice } from "./voice.js";
import { reopen } from "./reporting.js";

export function caseCard(r, hospital) {
  const injuries = r.persons.map((p) => p.injuries).filter((v) => v !== NR);
  const observed = (k) =>
    r.persons
      .map((p) => p[k])
      .filter((v) => v !== NR)
      .join(" · ") || NR;
  return (
    '<article class="card case"><span class="eyebrow">' +
    (r.sample ? "Sample data · " : "") +
    (hospital ? "Simulated emergency case" : "Emergency report") +
    "</span><h2>" +
    esc(r.category) +
    "</h2><span>" +
    esc(r.id) +
    "</span>" +
    pairs({
      Location: r.location.place,
      "People affected": r.count_people,
      Injuries: injuries.join(" · ") || NR,
      ...(hospital
        ? {
            Consciousness: observed("consciousness"),
            Breathing: observed("breathing"),
            "GPS accuracy":
              r.location.accuracy != null
                ? "±" + Math.round(r.location.accuracy) + " m"
                : NR,
          }
        : {}),
      Created: stamp(r.created),
      "Demo status": r.status,
    }) +
    '<a class="btn" href="#' +
    (hospital ? "hospital-case/" : "case/") +
    encodeURIComponent(r.id) +
    '">↗ Open report</a></article>'
  );
}
export async function mine() {
  main.innerHTML =
    title(
      "User portal",
      tr("My reports", "मेरी रिपोर्ट", "माझे अहवाल", "Mere reports"),
      "Signed in as " + state.actor.name,
    ) +
    '<div class="actions">' +
    b("new", "Report an emergency", "＋", "primary") +
    b("logout", "Sign out", "↪") +
    '</div><details class="card"><summary>♙ User profile</summary>' +
    pairs({
      Name: state.actor.name,
      Email: state.actor.email,
      Mobile: state.actor.phone,
      "Account type": state.actor.guest ? "Guest" : "Registered user",
    }) +
    '</details><section id="list" class="grid"></section>';
  bind("new", () => go("report"));
  bind("logout", () => go("logout"));
  const refresh = async (active = () => true) => {
    const rows = await api("/reports");
    if (active() && $("#list"))
      $("#list").innerHTML =
        rows.map((r) => caseCard(r, false)).join("") ||
        '<p class="panel">Your reports will appear here after creation.</p>';
  };
  await refresh();
  if ($("#list")) live(refresh);
}
function section(label, body) {
  return (
    '<section class="card"><h2>' + esc(label) + "</h2>" + body + "</section>"
  );
}
function describe(r, hospital) {
  const loc = r.location,
    person = r.persons;
  const people =
    person
      .map(
        (p) =>
          '<div class="panel"><h3>' +
          esc(p.label) +
          "</h3>" +
          pairs({
            "Reported injuries": p.injuries,
            "Reported symptoms": p.symptoms,
            Consciousness: p.consciousness,
            Breathing: p.breathing,
          }) +
          "</div>",
      )
      .join("") || "<p>" + NR + "</p>";
  const coords = loc.latitude != null && loc.longitude != null;
  const where =
    pairs({
      "User-reported place": loc.place,
      Coordinates: coords
        ? loc.latitude.toFixed(5) + ", " + loc.longitude.toFixed(5)
        : NR,
      Accuracy:
        loc.accuracy == null ? NR : "±" + Math.round(loc.accuracy) + " m",
    }) +
    (coords
      ? `<div class="gps-map-box" style="margin-top:0.75rem; margin-bottom:0.75rem;">
          <iframe class="gps-map-iframe" src="https://www.openstreetmap.org/export/embed.html?bbox=${Number(loc.longitude) - 0.005},${Number(loc.latitude) - 0.005},${Number(loc.longitude) + 0.005},${Number(loc.latitude) + 0.005}&layer=mapnik&marker=${Number(loc.latitude)},${Number(loc.longitude)}" loading="lazy"></iframe>
        </div>` +
        '<a class="btn" target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/?mlat=' +
        Number(loc.latitude) +
        "&amp;mlon=" +
        Number(loc.longitude) +
        "#map=17/" +
        Number(loc.latitude) +
        "/" +
        Number(loc.longitude) +
        '">⌖ View coordinates on OpenStreetMap</a>'
      : "");
  const ext = r.extracted;
  return (
    '<div class="stack">' +
    section(
      "Incident overview",
      pairs({
        "Report ID": r.id,
        "Incident category": r.category,
        "People affected": r.count_people,
        "Demo status": r.status,
        "Report status": r.confirmed
          ? "Report Created – Not Yet Dispatched"
          : "Draft",
        Created: stamp(r.created),
        Confirmed: stamp(r.confirmed),
        "Shared with": r.hospital
          ? "SIMULATED · " + r.hospital.name
          : "Private report",
        "Additional notes": r.notes,
      }),
    ) +
    section(
      "User’s original statement",
      "<p>" +
        esc(r.transcript.original) +
        "</p><h3>User-reviewed transcript</h3><p>" +
        esc(r.transcript.corrected) +
        "</p>",
    ) +
    section(
      "Machine-extracted suggestions",
      '<p class="muted">Local language-model suggestions from the reviewed transcript. Clinical verification unavailable.</p>' +
        pairs({
          Category: ext.category,
          Incident: ext.incident,
          Location: ext.place,
          "People affected": ext.count_people,
        }) +
        ext.persons
          .map(
            (p) =>
              "<details><summary>♙ " +
              esc(p.label) +
              "</summary>" +
              pairs({
                Injuries: p.injuries,
                Symptoms: p.symptoms,
                Consciousness: p.consciousness,
                Breathing: p.breathing,
              }) +
              "</details>",
          )
          .join(""),
    ) +
    section("User-reviewed person records", people) +
    section("Location and accuracy", where) +
    section(
      "Missing information",
      r.missing.length
        ? "<ul>" +
            r.missing.map((x) => "<li>" + esc(x) + "</li>").join("") +
            "</ul>"
        : "<p>No missing fields flagged.</p>",
    ) +
    section(
      "Photographs",
      r.photos
        .map(
          (p) =>
            '<img class="photo" alt="Photograph included by the reporter" src="/api/uploads/' +
            encodeURIComponent(p.id) +
            '">',
        )
        .join("") || "<p>No photographs included.</p>",
    ) +
    section(
      "Follow-up response",
      pairs({
        Question: r.followup.question || NR,
        Answer: r.followup.answer || NR,
      }),
    ) +
    section(
      "Prototype paramedic observations",
      r.paramedic
        .map(
          (p) =>
            "<h3>" +
            esc(stamp(p.confirmed)) +
            "</h3>" +
            pairs({ "Reported statement": p.statement, ...p.fields }),
        )
        .join("") || "<p>No confirmed observations.</p>",
    ) +
    section(
      "Hospital case updates · SIMULATED",
      r.updates
        .map(
          (x) =>
            "<p><strong>" +
            esc(x.kind) +
            "</strong> · " +
            esc(stamp(x.created)) +
            "<br>" +
            esc(x.content) +
            "</p>",
        )
        .join("") || "<p>No case updates.</p>",
    ) +
    section(
      "Responder information",
      '<div class="grid"><div class="panel"><h3>SIMULATED AMBULANCE ALERT</h3><p>Report preview for the ambulance workflow.</p></div><div class="panel"><h3>SIMULATED HOSPITAL PRE-ARRIVAL NOTICE</h3><p>Report preview for the hospital workflow.</p></div></div><p>SIMULATED police, fire and PM-RAHAT services. Nearby services and hospital availability: Unavailable / Unverified.</p>',
    ) +
    "</div>"
  );
}
export async function detail(id, hospital) {
  const path =
    (hospital ? "/hospital/cases/" : "/reports/") + encodeURIComponent(id);
  const r = await api(path);
  main.innerHTML =
    '<div class="stack">' +
    '<div>' +
    b("back", hospital ? "Hospital dashboard" : "My reports", "←", "back") +
    title(
      (r.sample ? "Sample data · " : "") +
        (hospital ? "Hospital portal · SIMULATED" : "User portal"),
      r.category + " report",
      r.id,
    ) +
    '</div>' +
    '<div id="commands" class="card stack"></div><div id="detail"></div><details class="card"><summary>◷ Audit log</summary><div id="audit"></div></details>' +
    '</div>';
  bind("back", () => go(hospital ? "hospital" : "mine"));
  $("#commands").innerHTML = hospital
    ? '<h2 style="margin:0;">Case actions · SIMULATED</h2>' +
      '<div>' +
      area("caseNote", "Case note or pre-arrival information") +
      '<div class="actions">' +
      b("note", "Save note", "✎", "secondary") +
      "</div></div>" +
      (state.actor.role === "medical"
        ? ""
        : '<div class="actions" style="margin-top:0;">' +
          b("review", "Mark as reviewed", "✓", "primary") +
          b("request", "Request more information", "?") +
          b("close", "Close demo case", "×") +
          "</div>" +
          '<div class="status-row">' +
          '<label class="field"><span>▤ Demo status</span><select id="caseStatus">' +
          statuses
            .map(
              (s) =>
                "<option " +
                (r.status === s ? "selected" : "") +
                ">" +
                s +
                "</option>",
            )
            .join("") +
          "</select></label>" +
          b("status", "Save status", "✓", "secondary") +
          "</div>")
    : '<div class="actions">' +
      (r.confirmed
        ? b("paramedic", "Paramedic mode", "✚", "secondary")
        : b("resume", "Edit draft", "✎")) +
      b("delete", "Delete report", "×") +
      "</div>";
  const refresh = async (active = () => true) => {
    const [current, log] = await Promise.all([
      api(path),
      api("/reports/" + id + "/audit-log"),
    ]);
    if (!active() || !$("#detail")) return;
    $("#detail").innerHTML = describe(current, hospital);
    $("#audit").innerHTML = log
      .map(
        (e) => "<p>" + esc(stamp(e.created)) + " · " + esc(e.action) + "</p>",
      )
      .join("");
  };
  async function action(suffix, method, data) {
    await api(path + suffix, method, data);
    await refresh();
    notice("Demo case updated.");
  }
  bind("paramedic", () => go("paramedic/" + id));
  bind("resume", () => reopen(r));
  bind("delete", async () => {
    if (
      !confirm(
        "Permanently delete this report, including its photos and history?",
      )
    )
      return;
    await api(path, "DELETE");
    go("mine");
  });
  bind("note", async () => {
    const n = $("[name=caseNote]");
    if (!n.value.trim()) return notice("Enter a note first.");
    await action("/notes", "POST", { text: n.value });
    n.value = "";
  });
  bind("review", () => action("/review", "POST"));
  bind("request", () =>
    action("/status", "PUT", { status: "Information Requested" }),
  );
  bind("status", () =>
    action("/status", "PUT", { status: $("#caseStatus").value }),
  );
  bind("close", () => action("/status", "PUT", { status: "Demo Case Closed" }));
  await refresh();
  if ($("#detail")) live(refresh);
}
export function paramedic(id) {
  main.innerHTML =
    '<div class="narrow">' +
    b("back", "Back to report", "←") +
    title(
      "Paramedic mode · Prototype data",
      "Add an observation",
      "Enter only what you observed or measured. Review every field before confirming.",
    ) +
    '<div class="card">' +
    area("obs", "Spoken or typed observation") +
    '<div class="actions">' +
    b("mic", "Use microphone", "◉") +
    b("stop", "Stop microphone", "■") +
    b("parse", "Review observation", "→", "primary") +
    '</div></div><div id="reviewFields"></div></div>';
  bind("back", () => go("case/" + id));
  bind("stop", stopVoice);
  bind("mic", () =>
    listen({
      onText: (t) => {
        $("[name=obs]").value = t;
      },
      onState: () => {},
      onProblem: notice,
    }),
  );
  bind("parse", async () => {
    stopVoice();
    const text = $("[name=obs]").value.trim();
    if (!text) return notice("Enter an observation first.");
    const v = await api("/reports/" + id + "/paramedic-updates", "POST", {
      text,
    });
    $("#reviewFields").innerHTML =
      '<section class="card"><h2>Review prototype observations</h2>' +
      Object.entries(v.fields)
        .map(([k, val]) => field(k, k.replaceAll("_", " "), val))
        .join("") +
      b("save", "Confirm observation", "✓", "primary") +
      "</section>";
    bind("save", async () => {
      const fields = Object.fromEntries(
        Object.keys(v.fields).map((k) => [
          k,
          $("[name=" + k + "]").value || NR,
        ]),
      );
      await api("/paramedic-updates/" + v.id + "/confirm", "POST", {
        confirmed: true,
        fields,
      });
      go("case/" + id);
    });
  });
}
