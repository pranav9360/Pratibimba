const MONTHS = [
  ["Apr", "Jun"],
  ["Jul", "Sep"],
  ["Oct", "Dec"],
  ["Jan", "Mar"],
];

export function auditQuarterRange(year, quarter) {
  if (!Number.isInteger(year) || year < 2023 || year > 2040 ||
      !Number.isInteger(quarter) || quarter < 1 || quarter > 4) return null;

  const startMonth = 3 + (quarter - 1) * 3;
  return {
    start: new Date(Date.UTC(year, startMonth, 1)).toISOString().slice(0, 10),
    end: new Date(Date.UTC(year, startMonth + 3, 0)).toISOString().slice(0, 10),
  };
}

export function auditQuarterForDay(value) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const month = date.getUTCMonth();
  return {
    year: date.getUTCFullYear() - Number(month < 3),
    quarter: Math.floor(((month + 9) % 12) / 3) + 1,
  };
}

export function auditQuarterLabel(year, quarter) {
  if (!auditQuarterRange(year, quarter)) return "";
  const [from, to] = MONTHS[quarter - 1];
  const calendarYear = year + Number(quarter === 4);
  return `Q${quarter} (${from} ${calendarYear} to ${to} ${calendarYear})`;
}
