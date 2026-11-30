import {
  main,
  esc,
  tr,
  button as b,
  title,
  go,
  bind,
  api,
} from "./ui.js";

const DEFAULT_HOSPITALS = [
  {
    id: "hosp-pune-01",
    name: "City General Hospital, Pune",
    distance: "1.2 km away",
    distance_km: 1.2,
    type: "Tertiary Trauma Center",
    trauma_level: "Level 1 Trauma",
    icu_beds: 8,
    phone: "+91 20 2612 0000",
    address: "Station Road, Pune, Maharashtra 411001",
    latitude: 18.5204,
    longitude: 73.8567,
  },
  {
    id: "hosp-pune-02",
    name: "Ruby Hall Clinic Hinjewadi",
    distance: "2.5 km away",
    distance_km: 2.5,
    type: "Multispecialty & Trauma Care",
    trauma_level: "Level 2 Trauma",
    icu_beds: 5,
    phone: "+91 20 6645 5100",
    address: "Rajiv Gandhi Infotech Park, Hinjewadi, Pune 411057",
    latitude: 18.5913,
    longitude: 73.7389,
  },
  {
    id: "hosp-pune-03",
    name: "Sahyadri Super Speciality Hospital",
    distance: "4.8 km away",
    distance_km: 4.8,
    type: "Critical & Neuro Care",
    trauma_level: "Level 1 Trauma",
    icu_beds: 12,
    phone: "+91 20 6721 3000",
    address: "Plot No. 30-C, Erandwane, Deccan Gymkhana, Pune 411004",
    latitude: 18.5118,
    longitude: 73.8344,
  },
  {
    id: "hosp-pune-04",
    name: "Sancheti Orthopedic & Trauma Hospital",
    distance: "6.1 km away",
    distance_km: 6.1,
    type: "Emergency & Orthopedic Care",
    trauma_level: "Level 2 Trauma",
    icu_beds: 4,
    phone: "+91 20 2899 9999",
    address: "16, Shivajinagar, Pune 411005",
    latitude: 18.5314,
    longitude: 73.8502,
  },
];

let activeFilter = "ALL";

export async function nearbyHospitalsView() {
  let list = DEFAULT_HOSPITALS;
  try {
    const res = await api("/hospitals/nearby");
    if (res && res.hospitals) list = res.hospitals;
  } catch (e) {
    // Fall back to pre-seeded regional data
  }

  const filtered = list.filter((h) => {
    if (activeFilter === "L1") return h.trauma_level.includes("Level 1");
    if (activeFilter === "L2") return h.trauma_level.includes("Level 2");
    return true;
  });

  const cardsHtml = filtered
    .map(
      (h) => `
    <article class="card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; flex-wrap:wrap;">
        <div>
          <h2 style="margin:0 0 0.25rem 0; font-size:1.25rem;">${esc(h.name)}</h2>
          <p class="muted" style="margin:0; font-size:0.92rem;">📍 ${esc(h.address)}</p>
        </div>
        <span class="badge">SIMULATED AVAILABILITY</span>
      </div>
      <div class="pairs" style="margin-top:0.75rem;">
        <div><dt>Distance</dt><dd><strong>${esc(h.distance)}</strong></dd></div>
        <div><dt>Facility Type</dt><dd>${esc(h.type)}</dd></div>
        <div><dt>Trauma Level</dt><dd><span class="badge" style="background:#eef6f7; color:var(--deep); border-color:#cce1e4;">${esc(h.trauma_level)}</span></dd></div>
        <div><dt>ICU Capacity</dt><dd style="color:#1e7e48; font-weight:700;">${esc(String(h.icu_beds))} Beds (Simulated)</dd></div>
      </div>
      <div class="actions" style="margin-top:1rem;">
        <a class="btn primary" href="tel:${esc(h.phone)}" style="text-decoration:none;">☎ Simulate Direct Call (${esc(h.phone)})</a>
        <a class="btn" target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/?mlat=${h.latitude}&mlon=${h.longitude}#map=16/${h.latitude}/${h.longitude}">⌖ View Map</a>
      </div>
    </article>
  `,
    )
    .join("");

  main.innerHTML =
    '<div class="narrow">' +
    b("back", tr("Back to portal", "वापस जाएँ", "मागे जा", "Back"), "←") +
    title(
      tr(
        "Nearby Hospitals Directory",
        "निकटतम अस्पताल निर्देशिका",
        "जवळची रुग्णालये निर्देशिका",
        "Nearby Hospitals Directory",
      ),
      tr(
        "Verified emergency & trauma facilities",
        "सत्यापित आपातकालीन और ट्रॉमा केंद्र",
        "सत्यापित आपत्कालीन व ट्रॉमा केंद्रे",
        "Verified emergency & trauma facilities",
      ),
      tr(
        "Pune region emergency facilities with live trauma capabilities and simulated readiness telemetry.",
        "पुणे क्षेत्र के आपातकालीन केंद्र और ट्रॉमा तत्परता की जानकारी।",
        "पुणे परिसरातील आपत्कालीन केंद्रे आणि ट्रॉमा सज्जता.",
        "Pune region emergency facilities and trauma readiness.",
      ),
    ) +
    '<div class="card" style="background:#fff9e6; border:1px solid #ffd57a; color:#805a00; font-size:0.88rem; line-height:1.5;">' +
    "<strong>SAFETY COMPLIANCE:</strong> Real-time hospital bed availability and trauma readiness are labeled SIMULATED. " +
    "Never claim hospital bed availability or readiness without clinician verification. " +
    'In urgent life-threatening situations, dial <strong style="color:var(--red);">112</strong> directly.' +
    "</div>" +
    '<div class="chips" style="margin:1rem 0;">' +
    b("filter-all", "All Facilities", activeFilter === "ALL" ? "✓" : "") +
    b("filter-l1", "Level 1 Trauma Centers", activeFilter === "L1" ? "✓" : "") +
    b("filter-l2", "Level 2 Trauma Centers", activeFilter === "L2" ? "✓" : "") +
    "</div>" +
    '<div class="grid" style="grid-template-columns:1fr; gap:1rem;">' +
    cardsHtml +
    "</div>" +
    "</div>";

  bind("back", () => history.back());
  bind("filter-all", () => {
    activeFilter = "ALL";
    nearbyHospitalsView();
  });
  bind("filter-l1", () => {
    activeFilter = "L1";
    nearbyHospitalsView();
  });
  bind("filter-l2", () => {
    activeFilter = "L2";
    nearbyHospitalsView();
  });
}
