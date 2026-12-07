function saveFile(name, value, type) {
  const objectUrl = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function downloadSolution(result, locations) {
  const solution = {
    feasible: true,
    cost: result.cost,
    routes: result.routes.map((route) => ({
      visits: route.stops,
      locations: [0, ...route.stops, 0].map((index) => locations[index].name),
      distance: route.miles,
      duration: route.duration,
    })),
    num_routes: result.routes.length,
    total_distance: result.miles,
    total_duration: result.minutes,
    locations,
  };
  saveFile("vrptw_solution.json", JSON.stringify(solution, null, 2), "application/json");
}

function drawExport({ result, locations, colors }) {
  const coordinates = locations.map(({ latitude, longitude }) => [latitude, longitude]);
  const map = L.map("map").fitBounds(L.latLngBounds(coordinates), { padding: [25, 25], maxZoom: 15 });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
  const routeLayers = {};
  const popup = (title, details) => {
    const box = document.createElement("div");
    const label = document.createElement("strong");
    label.textContent = title;
    box.append(label, document.createElement("br"), details);
    return box;
  };
  L.marker(coordinates[0]).bindPopup(popup(locations[0].name, "Start and end depot")).addTo(map);
  result.routes.forEach((route, number) => {
    const color = colors[number % colors.length];
    const name = `Day ${number + 1}`;
    const layer = L.layerGroup().addTo(map);
    routeLayers[name] = layer;
    L.polyline([0, ...route.stops, 0].map((index) => coordinates[index]), { color, weight: 4 })
      .bindPopup(popup(name, `${route.stops.length} stops · ${route.miles.toFixed(1)} mi · ${route.duration} min`))
      .addTo(layer);
    route.stops.forEach((stop, order) => {
      L.circleMarker(coordinates[stop], { radius: 5, color, fillOpacity: .8 })
        .bindPopup(popup(`${name}, stop ${order + 1} · ${locations[stop].name}`, locations[stop].address))
        .addTo(layer);
    });
  });
  L.control.layers({}, routeLayers).addTo(map);
}

export function downloadMap(result, locations, colors) {
  const data = JSON.stringify({ result, locations, colors }).replaceAll("<", "\\u003c");
  const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Rochester Route Lab — PyVRP Map</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>body{margin:0;font:16px system-ui;display:grid;grid-template-rows:auto 1fr;height:100dvh}h1{font-size:1.2rem;margin:.75em 1em}#map{background:#e8eef5}</style>
<h1>Rochester Route Lab · PyVRP routes</h1><div id="map" aria-label="Route map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>(${drawExport.toString()})(${data});</script></html>`;
  saveFile("vrptw_map.html", html, "text/html");
}
