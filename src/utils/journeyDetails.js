function parseTimeMinutes(value) {
  const match = String(value || "").match(/\b(\d{1,2}):(\d{2})\b/);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function parseDurationMinutes(value) {
  const match = String(value || "").match(/^\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*$/i);
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] || 0) * 60 + Number(match[2] || 0);
}

function parseDateParts(value) {
  const date = String(value || "").trim().split(/[T ]/)[0];
  let match = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) return [Number(match[1]), Number(match[2]), Number(match[3])];

  match = date.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (match) return [Number(match[3]), Number(match[2]), Number(match[1])];

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return [parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate()];
}

export function getArrivalDate(departureDate, departureTime, arrivalTime, duration) {
  const parts = parseDateParts(departureDate);
  if (!parts) return null;

  const departureMinutes = parseTimeMinutes(departureTime);
  const arrivalMinutes = parseTimeMinutes(arrivalTime);
  const durationMinutes = parseDurationMinutes(duration);
  let dayOffset = 0;

  if (departureMinutes !== null && arrivalMinutes !== null) {
    dayOffset = Math.floor(arrivalMinutes / 60) < Math.floor(departureMinutes / 60) ? 1 : 0;
  } else if (departureMinutes !== null && durationMinutes !== null) {
    dayOffset = Math.floor((departureMinutes + durationMinutes) / (24 * 60));
  }

  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  date.setDate(date.getDate() + dayOffset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
