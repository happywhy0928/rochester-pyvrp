import { readLocations } from "./locations.mjs";
import { downloadMap, downloadSolution } from "./exports.mjs";

const COMMON_SETTINGS = { speed: 30, startTime: "09:00", maxRuntime: 60 };
const PRESETS = {
  single: { ...COMMON_SETTINGS, service: 2, windowHours: 7, windowMinutes: 30, maxDays: 1, locationLimit: 50, capacity: 200 },
  routine: { ...COMMON_SETTINGS, service: 2, windowHours: 7, windowMinutes: 30, maxDays: 5, locationLimit: 0, capacity: 200 },
  routineTwo: { ...COMMON_SETTINGS, service: 2, windowHours: 7, windowMinutes: 30, maxDays: 2, locationLimit: 0, capacity: 200 },
  detailed: { ...COMMON_SETTINGS, service: 30, windowHours: 7, windowMinutes: 30, maxDays: 20, locationLimit: 0, capacity: 200 },
};
const COLORS = [
  "#244bd3", "#be4e1a", "#007d70", "#8b42ba", "#bd3151", "#12699c", "#616b19", "#865124",
  "#126672", "#a44782", "#30498b", "#967227", "#9d315e", "#4d6029", "#6e40a8", "#985233",
];
const colorFor = (day) => COLORS[day % COLORS.length];
const el = (id) => document.getElementById(id);
const solveEndpoint = document.querySelector('meta[name="solver-api"]')?.content || "./api/solve";
const form = el("settings");
const solveButton = el("solve");
const solveLabel = solveButton.querySelector("span");
const map = L.map("map", { scrollWheelZoom: false, zoomControl: false, worldCopyJump: true })
  .setView([43.16, -77.61], 10);
map.attributionControl.setPrefix(false);
L.control.zoom({ position: "topright" }).addTo(map);
L.control.scale({ position: "bottomleft", metric: false }).addTo(map);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  maxZoom: 19,
  referrerPolicy: "strict-origin-when-cross-origin",
}).addTo(map);
const overlay = L.featureGroup().addTo(map);
const depotIcon = L.divIcon({ className: "depot-marker", html: "D", iconSize: [24, 24] });

const state = {
  course: null,
  locations: null,
  source: "course",
  solution: null,
  start: 9 * 60,
  mode: "routes",
  shownLocations: [],
  day: null,
  solving: false,
  fileRevision: 0,
  stopMarkers: new Map(),
};

new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(el("map"));
el("fit-map").addEventListener("click", fitMap);

function text(id, content) {
  el(id).textContent = content;
}

function showError(id, message = "") {
  text(id, message);
  el(id).hidden = !message;
}

function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder}m`;
  return remainder ? `${hours}h ${String(remainder).padStart(2, "0")}m` : `${hours}h`;
}

const miles = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const formatMiles = (distance) => `${miles.format(distance)} mi`;
const coordinate = ({ latitude, longitude }) => [latitude, longitude];

function timeInMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function clock(total) {
  const days = Math.floor(total / 1440);
  const hours = String(Math.floor(total / 60) % 24).padStart(2, "0");
  const minutes = String(total % 60).padStart(2, "0");
  const time = `${hours}:${minutes}`;
  return days ? `${time} (+${days}d)` : time;
}

function windowLength() {
  return form.elements.windowHours.valueAsNumber * 60 + form.elements.windowMinutes.valueAsNumber;
}

function updateWindowSummary() {
  const limit = windowLength();
  const start = timeInMinutes(form.elements.startTime.value);
  form.elements.windowMinutes.setCustomValidity(limit === 0 ? "Enter a duration greater than zero." : "");
  text("window-summary", Number.isFinite(limit) && limit > 0 && Number.isFinite(start)
    ? `${duration(limit)} · ${clock(start)}–${clock(start + limit)}`
    : "Enter a start time and a duration.");
}

function popup(location, subtitle) {
  const content = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = location.name;
  content.append(title);
  for (const detail of [subtitle, location.address].filter(Boolean)) {
    const line = document.createElement("p");
    line.textContent = detail;
    content.append(line);
  }
  return content;
}

function fitMap() {
  const bounds = overlay.getBounds();
  if (bounds.isValid()) map.fitBounds(bounds, { padding: [34, 30], maxZoom: 14, animate: false });
}

function drawMap() {
  const locations = state.shownLocations;
  overlay.clearLayers();
  state.stopMarkers.clear();
  if (!locations.length) return;
  const result = state.mode === "routes" ? state.solution : null;
  const selected = state.day;

  if (result) {
    const visible = selected === null ? result.routes.map((_, day) => day) : [selected];
    for (const day of visible) {
      const { stops, schedule } = result.routes[day];
      const color = colorFor(day);
      const path = [0, ...stops, 0].map((index) => coordinate(locations[index]));
      L.polyline(path, {
        color, weight: selected === null ? 3.2 : 4.4, opacity: .88, lineJoin: "round", interactive: false,
      }).addTo(overlay);
      stops.forEach((stop, order) => {
        const location = locations[stop];
        const dot = L.circleMarker(coordinate(location), {
          radius: selected === null ? 3.5 : 5.3, color: "#ffffff", weight: 1, fillColor: color, fillOpacity: 1,
        }).bindPopup(popup(location, `Day ${day + 1} · Stop ${order + 1} · ${clock(state.start + schedule[order].arrival)}`)).addTo(overlay);
        state.stopMarkers.set(stop, dot);
      });
    }
  } else {
    locations.slice(1).forEach((location, index) => {
      const marker = L.circleMarker(coordinate(location), {
        radius: 4, color: "#ffffff", weight: 1, fillColor: "#416482", fillOpacity: .9,
      }).bindPopup(popup(location, "Inspection stop")).addTo(overlay);
      state.stopMarkers.set(index + 1, marker);
    });
  }
  const depot = L.marker(coordinate(locations[0]), {
    icon: depotIcon, title: locations[0].name, alt: "Depot", zIndexOffset: 600,
  }).bindPopup(popup(locations[0], "Start and end depot")).addTo(overlay);
  state.stopMarkers.set(0, depot);
}

function focusStop(index) {
  const marker = state.stopMarkers.get(index);
  if (!marker) return;
  map.panTo(marker.getLatLng());
  marker.openPopup();
}

function locationScope() {
  const limit = Number(form.elements.locationLimit.value);
  return limit ? state.locations.slice(0, limit) : state.locations;
}

function previewLocations() {
  if (!state.locations || !form.elements.locationLimit.reportValidity()) return;
  state.mode = "locations";
  el("view-locations").setAttribute("aria-pressed", "true");
  state.shownLocations = locationScope();
  el("day-filters").hidden = true;
  el("daily-routes").hidden = true;
  el("show-routes").hidden = !state.solution;
  el("location-table").hidden = false;
  text("map-heading", "Location map");
  text("map-caption", `${state.shownLocations.length - 1} inspection stops · 1 depot`);
  const rows = document.createDocumentFragment();
  state.shownLocations.forEach((location, index) => {
    const row = document.createElement("tr");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-button stop-link";
    button.textContent = index === 0 ? `${location.name} (depot)` : location.name;
    button.addEventListener("click", () => focusStop(index));
    row.insertCell().append(button);
    for (const value of [location.address || "–", location.latitude, location.longitude]) {
      row.insertCell().textContent = value;
    }
    rows.append(row);
  });
  el("location-rows").replaceChildren(rows);
  drawMap();
  fitMap();
}

function showRouteView() {
  state.mode = "routes";
  el("view-locations").setAttribute("aria-pressed", "false");
  el("day-filters").hidden = false;
  el("show-routes").hidden = true;
  el("location-table").hidden = true;
  text("map-heading", "Inspection map");
  renderRoutes();
  if (state.solution) showDay(state.day);
}

function swatch(day) {
  const dot = document.createElement("span");
  dot.className = "swatch";
  dot.style.setProperty("--route-color", colorFor(day));
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

function dayButton(day, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.day = day ?? "all";
  if (day !== null) button.append(swatch(day));
  button.append(day === null ? "All days" : `Day ${day + 1}`);
  const select = () => showDay(day);
  button.addEventListener("click", select);
  return button;
}

function renderRoutes() {
  const { solution } = state;
  el("daily-routes").hidden = !solution;
  el("stop-panel").hidden = true;
  el("day-filters").replaceChildren();
  el("route-rows").replaceChildren();
  if (!solution) return;

  el("day-filters").append(dayButton(null, "day-filter"));
  solution.routes.forEach((route, day) => {
    el("day-filters").append(dayButton(day, "day-filter"));
    const row = document.createElement("tr");
    const label = row.insertCell();
    label.append(dayButton(day, "route-select day-label"));
    for (const value of [route.stops.length, formatMiles(route.miles), duration(route.driving),
      duration(route.service), duration(route.duration), clock(state.start + route.duration)]) {
      row.insertCell().textContent = value;
    }
    el("route-rows").append(row);
  });
}

function showDay(day) {
  if (!state.solution) return;
  state.day = day;
  for (const button of document.querySelectorAll("[data-day]")) {
    const active = button.dataset.day === String(day ?? "all");
    button.setAttribute("aria-pressed", String(active));
    button.closest("tr")?.classList.toggle("active", active);
  }

  const route = state.solution.routes[day];
  el("stop-panel").hidden = !route;
  const stopList = el("stop-list");
  stopList.replaceChildren();
  if (route) {
    text("stop-heading", `Day ${day + 1} stop order`);
    route.stops.forEach((index, order) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-button stop-link";
      button.textContent = state.shownLocations[index].name;
      button.addEventListener("click", () => focusStop(index));
      item.append(button);
      const { arrival, departure } = route.schedule[order];
      const timing = document.createElement("small");
      timing.className = "stop-time";
      timing.textContent = `${clock(state.start + arrival)}–${clock(state.start + departure)}`;
      item.append(timing);
      stopList.append(item);
    });
  }
  text("map-caption", route
    ? `Day ${day + 1} · ${route.stops.length} stops · ${formatMiles(route.miles)} · ${duration(route.duration)}`
    : "Each route starts and ends at the depot.");
  drawMap();
  fitMap();
}

function renderSummary(settings) {
  const { solution } = state;
  text("stat-days", solution ? String(solution.routes.length) : "–");
  text("stat-distance", solution ? formatMiles(solution.miles) : "–");
  text("stat-time", solution ? duration(solution.minutes) : "–");
  text("stat-stops", solution ? `${solution.stops} stops scheduled` : "Daily depot round trips");
  el("unrounded-time").hidden = !solution;
  if (solution) {
    const unrounded = Math.round(solution.miles * 60 / settings.speed + solution.stops * settings.service);
    text("unrounded-time", `Without leg rounding: ${duration(unrounded)}`);
  }
}

function setBusy(busy) {
  state.solving = busy;
  solveButton.disabled = busy || !state.locations;
  solveLabel.textContent = busy ? "Solving routes…" : "Solve routes";
  el("results").setAttribute("aria-busy", String(busy));
  for (const control of form.querySelectorAll("input, button")) control.disabled = busy;
  el("view-locations").disabled = busy || !state.locations;
}

function invalidateResult(message, locations = state.locations ?? []) {
  state.solution = null;
  state.day = null;
  state.shownLocations = locations;
  setBusy(false);
  text("solve-message", message);
  showError("solve-error");
  text("map-caption", "Each route starts and ends at the depot.");
  renderSummary();
  showRouteView();
  drawMap();
  fitMap();
}

function updateDataset(name) {
  text("dataset-name", name);
  el("dataset-name").title = name;
  text("dataset-count", `${state.locations.length - 1} stops · 1 depot`);
  el("restore-data").hidden = state.source === "course" || !state.course;
  el("view-locations").disabled = false;
}

function setPresetState(preset) {
  for (const button of document.querySelectorAll("[data-preset]")) {
    button.setAttribute("aria-pressed", String(button.dataset.preset === preset));
  }
}

async function runPlan() {
  updateWindowSummary();
  if (state.solving || !state.locations || !form.reportValidity()) return;
  const options = Object.fromEntries(new FormData(form));
  const locations = locationScope();
  const settings = {
    speed: Number(options.speed), service: Number(options.service), limit: windowLength(),
    vehicles: Number(options.maxDays), capacity: Number(options.capacity), runtime: Number(options.maxRuntime),
    start: timeInMinutes(options.startTime),
  };
  invalidateResult("PyVRP is searching for routes on the server…", locations);
  setBusy(true);
  const progress = el("solve-progress");
  progress.max = settings.runtime;
  progress.value = 0;
  progress.hidden = false;
  const openedAt = performance.now();
  const timer = setInterval(() => {
    progress.value = Math.min(settings.runtime, (performance.now() - openedAt) / 1000);
  }, 250);
  try {
    const response = await fetch(solveEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locations, settings }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Check the location data and route settings.");
    state.solution = data.result;
    state.start = settings.start;
    renderSummary(settings);
    showRouteView();
    text("route-table-caption", `Depart ${clock(settings.start)} · Return by ${clock(settings.start + settings.limit)}. Select a day to see its stops in order.`);
    text("solve-message", `PyVRP ${data.engine.version} · ${data.result.stops} stops across ${data.result.routes.length} workday${data.result.routes.length === 1 ? "" : "s"}`);
  } catch (error) {
    text("solve-message", "");
    showError("solve-error", error instanceof SyntaxError || error instanceof TypeError
      ? "Could not reach the PyVRP service. Please try again."
      : error.message);
  } finally {
    clearInterval(timer);
    progress.hidden = true;
    setBusy(false);
  }
}

function pickPreset(name) {
  state.fileRevision += 1;
  if (!state.course) {
    showError("import-error", "The Rochester dataset is unavailable. You can still import your own file.");
    return;
  }
  state.source = "course";
  state.locations = state.course;
  setPresetState(name);
  for (const [key, value] of Object.entries(PRESETS[name])) form.elements.namedItem(key).value = value;
  updateDataset("Rochester hotels");
  showError("import-error");
  updateWindowSummary();
  invalidateResult("Preset loaded. Select Solve routes to run PyVRP.", locationScope());
}

for (const button of document.querySelectorAll("[data-preset]")) {
  button.addEventListener("click", () => pickPreset(button.dataset.preset));
}
el("restore-data").addEventListener("click", () => pickPreset("routine"));
el("view-locations").addEventListener("click", previewLocations);
el("show-routes").addEventListener("click", showRouteView);
el("download-json").addEventListener("click", () => downloadSolution(state.solution, state.shownLocations));
el("download-map").addEventListener("click", () => downloadMap(state.solution, state.shownLocations, COLORS));
form.addEventListener("submit", (event) => {
  event.preventDefault();
  runPlan();
});
form.addEventListener("input", (event) => {
  if (event.target === el("location-file")) return;
  setPresetState(null);
  updateWindowSummary();
  if (state.solution) invalidateResult("Settings changed. Solve again to update the map.");
  else if (state.mode === "locations" && event.target === el("location-limit") && event.target.validity.valid) previewLocations();
});

el("file-open").addEventListener("click", () => el("location-file").click());
el("location-file").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  const revision = ++state.fileRevision;
  showError("import-error");
  try {
    if (!/\.(xlsx|csv)$/i.test(file.name)) throw new Error("Choose an .xlsx or .csv file.");
    if (file.size > 8 * 1024 * 1024) throw new Error("Choose a file smaller than 8 MB.");
    const locations = readLocations(await file.arrayBuffer(), XLSX);
    if (revision !== state.fileRevision) return;
    state.source = "file";
    state.locations = locations;
    setPresetState(null);
    form.elements.namedItem("locationLimit").value = 0;
    updateDataset(file.name);
    invalidateResult("Locations loaded. Review the route settings, then solve.");
  } catch (error) {
    if (revision === state.fileRevision) showError("import-error", error.message || "The file could not be read.");
  }
});

el("guide-open").addEventListener("click", () => el("guide").showModal());

try {
  const response = await fetch("./locations.csv");
  if (!response.ok) throw new Error("Dataset unavailable");
  state.course = readLocations(await response.arrayBuffer(), XLSX);
  if (!state.locations) pickPreset("routine");
  else el("restore-data").hidden = state.source === "course";
} catch {
  if (!state.locations) {
    setBusy(false);
    text("dataset-name", "Import location data");
    text("dataset-count", "No locations loaded");
    text("solve-message", "");
    showError("import-error", "The Rochester dataset did not load. Upload an Excel or CSV file to continue.");
  }
}
