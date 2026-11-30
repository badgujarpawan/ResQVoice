import {
  main,
  esc,
  tr,
  button as b,
  title,
  pairs,
  go,
  bind,
  notice,
  api,
  readDraft,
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
let userCoords = null;
let autoGpsAttempted = false;

export async function nearbyHospitalsView() {
  if (!userCoords) {
    const draft = readDraft();
    if (draft && draft.latitude != null && draft.longitude != null) {
      userCoords = { lat: draft.latitude, lng: draft.longitude };
    }
  }

  let list = DEFAULT_HOSPITALS;
  try {
    const query = userCoords
      ? `?lat=${userCoords.lat}&lng=${userCoords.lng}`
      : "";
    const res = await api("/hospitals/nearby" + query);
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
    <article class="card stack">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem; flex-wrap:wrap;">
        <div>
          <h2 style="margin:0 0 0.25rem 0; font-size:1.25rem;">${esc(h.name)}</h2>
          <p class="muted" style="margin:0; font-size:0.92rem;">⌖ ${esc(h.address)}</p>
        </div>
        <span class="badge">SIMULATED AVAILABILITY</span>
      </div>
      ${pairs({
        Distance: h.distance,
        "Facility Type": h.type,
        "Trauma Level": h.trauma_level,
        "ICU Capacity": `${h.icu_beds} Beds (Simulated)`,
      })}
      <div class="actions">
        <a class="btn primary" href="tel:${esc(h.phone)}">☎ Simulate Direct Call (${esc(h.phone)})</a>
        <a class="btn" target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/?mlat=${h.latitude}&mlon=${h.longitude}#map=16/${h.latitude}/${h.longitude}">⌖ View Map</a>
      </div>
    </article>
  `,
    )
    .join("");

  const gpsPill = userCoords
    ? `<div style="margin-bottom:1rem;"><span class="gps-status-pill active">⌖ Live System GPS: ${userCoords.lat.toFixed(4)}° N, ${userCoords.lng.toFixed(4)}° E (Showing nearest facilities)</span></div>`
    : `<div style="margin-bottom:1rem;"><span class="gps-status-pill">⌖ Detecting system GPS to locate nearest hospitals...</span></div>`;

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
        "Emergency facilities automatically sorted by your device GPS coordinates with simulated readiness telemetry.",
        "आपके GPS स्थान के अनुसार निकटतम आपातकालीन केंद्र।",
        "तुमच्या GPS स्थानानुसार जवळची आपत्कालीन केंद्रे.",
        "Emergency facilities sorted by your live GPS coordinates.",
      ),
    ) +
    '<div class="warn" style="margin-bottom:1rem; font-size:0.9rem;">' +
    "<strong>SAFETY COMPLIANCE:</strong> Real-time hospital bed availability and trauma readiness are labeled SIMULATED. " +
    "Never claim hospital bed availability or readiness without clinician verification. " +
    'In urgent life-threatening situations, dial <strong>112</strong> directly.' +
    "</div>" +
    gpsPill +
    '<div class="chips" style="margin:1rem 0;">' +
    b("filter-all", "All Facilities", activeFilter === "ALL" ? "✓" : "") +
    b("filter-l1", "Level 1 Trauma", activeFilter === "L1" ? "✓" : "") +
    b("filter-l2", "Level 2 Trauma", activeFilter === "L2" ? "✓" : "") +
    b("sort-gps", userCoords ? "Refresh Live GPS" : "Sort by My GPS", "⌖", "optional") +
    "</div>" +
    '<div class="stack">' +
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
  const fetchGps = (manual = false) => {
    if (!navigator.geolocation) {
      if (manual) notice("Device GPS unavailable.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const changed =
          !userCoords ||
          Math.abs(userCoords.lat - p.coords.latitude) > 0.001 ||
          Math.abs(userCoords.lng - p.coords.longitude) > 0.001;
        userCoords = { lat: p.coords.latitude, lng: p.coords.longitude };
        if (manual) notice("Updated nearby hospitals using your system GPS.");
        if ((changed || manual) && location.hash.includes("nearby-hospitals")) {
          nearbyHospitalsView();
        }
      },
      () => {
        if (manual) notice("GPS permission denied or unavailable.");
      },
      { timeout: 6000, enableHighAccuracy: true },
    );
  };
  bind("sort-gps", () => fetchGps(true));

  if (!autoGpsAttempted) {
    autoGpsAttempted = true;
    fetchGps(false);
  }
}
