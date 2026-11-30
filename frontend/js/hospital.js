import {
  $,
  main,
  state,
  esc,
  button as b,
  field,
  title,
  go,
  bind,
  notice,
  api,
  live,
  categories,
  statuses,
  stamp,
} from "./ui.js";
import { caseCard } from "./reports.js";

export async function hospital() {
  main.innerHTML =
    '<div class="stack">' +
    '<div class="dash-head">' +
    '<div>' +
    title(
      "Hospital portal · SIMULATED",
      "Emergency dashboard",
      state.actor.hospital_name + " · " + state.actor.name,
    ) +
    '</div>' +
    '<div class="actions">' +
    (state.actor.role === "admin"
      ? b("admin", "Hospital and staff", "⚙")
      : "") +
    b("nearby", "Nearby Hospitals", "✚") +
    b("exitDashboard", "Exit Dashboard", "↪", "secondary") +
    '</div>' +
    '</div>' +
    '<section id="metrics" class="metrics"></section>' +
    '<section class="panel filter-bar">' +
    field(
      "query",
      "Search ID, category, location or date",
      "",
      "search",
      'placeholder="e.g. Hinjewadi or YYYY-MM-DD"',
    ) +
    '<label class="field"><span>☷ Filter cases</span><select id="filter"><option>All cases</option>' +
    [...categories, ...statuses]
      .map((x) => "<option>" + esc(x) + "</option>")
      .join("") +
    "</select></label></section>" +
    '<section id="hospitalList" class="cases-grid"></section>' +
    '</div>';
  let rows = [];
  function render() {
    if (!$("#hospitalList")) return;
    const metrics = {
      "Total reports": rows.length,
      "New reports": rows.filter((r) => r.status === "New Report").length,
      "Under review": rows.filter((r) => r.status === "Under Review").length,
      Incomplete: rows.filter((r) => r.missing.length).length,
      "Closed demo cases": rows.filter((r) => r.status === "Demo Case Closed")
        .length,
    };
    $("#metrics").innerHTML = Object.entries(metrics)
      .map(
        ([k, v]) =>
          '<div class="metric"><strong>' + v + "</strong><span>" + esc(k) + "</span></div>",
      )
      .join("");
    const query = $("[name=query]").value.trim().toLowerCase(),
      filter = $("#filter").value;
    const filtered = rows.filter(
      (r) =>
        (filter === "All cases" ||
          r.category === filter ||
          r.status === filter) &&
        [r.id, r.category, r.location.place, r.created, stamp(r.created)]
          .join(" ")
          .toLowerCase()
          .includes(query),
    );
    $("#hospitalList").innerHTML =
      filtered.map((r) => caseCard(r, true)).join("") ||
      '<div class="card"><h2>No matching cases</h2><p>Confirmed reports shared with this demo hospital appear here automatically.</p></div>';
  }
  $("[name=query]").oninput = render;
  $("#filter").onchange = render;
  bind("admin", () => go("hospital-admin"));
  bind("nearby", () => go("nearby-hospitals"));
  bind("exitDashboard", () => go("logout"));
  const update = async (active = () => true) => {
    const result = await api("/hospital/cases");
    if (active()) {
      rows = result;
      render();
    }
  };
  await update();
  if ($("#hospitalList")) live(update);
}
export async function administration() {
  const { hospital: h, staff } = await api("/hospital/profile");
  const labels = {
    name: "Hospital name",
    address: "Address",
    city: "City",
    state: "State",
    phone: "Phone",
  };
  main.innerHTML =
    '<div class="narrow stack">' +
    b("back", "Hospital dashboard", "←") +
    title("Administration · SIMULATED", "Hospital and staff", h.name) +
    '<form id="profile" class="card"><h2>Fictional hospital profile</h2>' +
    Object.keys(labels)
      .map((k) => field(k, labels[k], h[k], "text", "required"))
      .join("") +
    '<button class="secondary">✓ Save profile</button></form>' +
    '<section class="card"><h2>Hospital staff</h2>' +
    staff
      .map(
        (s) =>
          '<div class="panel"><strong>' +
          esc(s.name) +
          "</strong> · " +
          esc(s.role) +
          "<br>" +
          esc(s.email) +
          (s.role === "admin" ? "" : b("rm" + s.id, "Remove access", "×")) +
          "</div>",
      )
      .join("") +
    "</section>" +
    '<form id="addStaff" class="card"><h2>Add staff</h2>' +
    field("name", "Staff name", "", "text", "required") +
    field("email", "Email", "", "email", "required") +
    field("password", "Password", "", "password", 'required minlength="8"') +
    '<label class="field"><span>♙ Staff role</span><select name="role"><option value="desk">Emergency Desk Staff</option><option value="medical">Medical Staff</option></select></label><button class="secondary">＋ Add staff</button></form></div>';
  bind("back", () => go("hospital"));
  for (const [selector, path, method] of [
    ["#profile", "/hospital/profile", "PUT"],
    ["#addStaff", "/hospital/staff", "POST"],
  ]) {
    $(selector).onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api(path, method, Object.fromEntries(new FormData(e.target)));
        notice("Saved.");
        await administration();
      } catch (err) {
        notice(err.message);
      }
    };
  }
  for (const s of staff)
    bind("rm" + s.id, async () => {
      if (!confirm("Remove this staff member’s access?")) return;
      await api("/hospital/staff/" + s.id, "DELETE");
      await administration();
    });
}
