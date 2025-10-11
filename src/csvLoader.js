import Papa from "papaparse";

function sanitizeHeader(header) {
  if (typeof header !== "string") return "";
  return header.trim();
}

export function coerceNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function analyzeColumns(rows, headers) {
  const stats = headers.map((header) => ({
    name: header,
    numericCount: 0,
    totalCount: 0,
    uniques: new Set()
  }));

  for (const row of rows) {
    stats.forEach((stat) => {
      const rawValue = row[stat.name];
      if (rawValue === undefined) return;
      const value = rawValue === null ? "" : String(rawValue).trim();
      if (!value) return;
      stat.totalCount += 1;
      stat.uniques.add(value);
      const num = coerceNumber(value);
      if (num !== null) {
        stat.numericCount += 1;
      }
    });
  }

  return stats.map((stat) => ({
    name: stat.name,
    uniqueValues: Array.from(stat.uniques),
    isNumeric: stat.totalCount > 0 && stat.numericCount >= stat.totalCount * 0.7
  }));
}

export async function parseCSV(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: false,
      complete(results) {
        const headers = (results.meta.fields || []).map(sanitizeHeader).filter(Boolean);
        const rows = results.data
          .map((entry) => {
            const row = {};
            headers.forEach((header) => {
              row[header] = entry[header];
            });
            return row;
          })
          .filter((row) => Object.values(row).some((value) => value !== null && value !== ""));

        resolve({
          headers,
          rows,
          columnStats: analyzeColumns(rows, headers)
        });
      },
      error(error) {
        reject(error);
      }
    });
  });
}

export function buildNumericColumnList(columnStats) {
  return columnStats.filter((column) => column.isNumeric).map((column) => column.name);
}

export function inferBestNumericColumns(columnStats) {
  const numericColumns = buildNumericColumnList(columnStats);
  if (numericColumns.length >= 3) {
    return numericColumns.slice(0, 3);
  }
  const fallback = columnStats.map((column) => column.name);
  return [...numericColumns, ...fallback.filter((name) => !numericColumns.includes(name))].slice(0, 3);
}
