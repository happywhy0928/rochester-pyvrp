const COLUMNS = ["name", "address", "latitude", "longitude"];
const MAX_LOCATIONS = 501;

const normalized = (value) => String(value ?? "").trim();
const hasValue = (row) => row.some((value) => normalized(value) !== "");

export function readLocations(bytes, spreadsheet) {
  const workbook = spreadsheet.read(bytes, { type: "array", raw: true });
  const headerError = "Use a sheet with name, address, latitude, and longitude headers.";
  for (const sheetName of workbook.SheetNames) {
    const rows = spreadsheet.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1, raw: true, blankrows: true, defval: "",
    });
    const headerIndex = rows.findIndex(hasValue);
    if (headerIndex < 0) continue;
    const header = rows[headerIndex].map((value) => normalized(value).replace(/^\uFEFF/, "").toLowerCase());
    const columns = COLUMNS.map((key) => header.indexOf(key));
    if (columns.includes(-1)) continue;

    const locations = [];
    rows.slice(headerIndex + 1).forEach((row, index) => {
      if (!hasValue(row)) return;
      const line = headerIndex + index + 2;
      const [name, address, lat, lon] = columns.map((column) => normalized(row[column]));
      const latitude = Number(lat);
      const longitude = Number(lon);
      if (!name) throw new Error(`Row ${line} needs a location name.`);
      if (!lat || !lon || !Number.isFinite(latitude) || !Number.isFinite(longitude)
        || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        throw new Error(`Row ${line} needs valid latitude and longitude in decimal degrees.`);
      }
      locations.push({ name, address, latitude, longitude });
    });

    if (locations.length < 2) throw new Error("Add a depot and at least one inspection stop.");
    if (locations.length > MAX_LOCATIONS) throw new Error("Use up to 500 stops plus the depot.");
    return locations;
  }
  throw new Error(headerError);
}
