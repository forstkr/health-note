import { clamp } from "./format";

export interface BodyWeightEntry {
  date: string;
  weightKg: number;
  updatedAt: string;
}

export interface BodyWeightTrend {
  latest: BodyWeightEntry | null;
  previous: BodyWeightEntry | null;
  deltaFromPrev: number | null;
  deltaFromFirst: number | null;
  minKg: number | null;
  maxKg: number | null;
}

const DATE_ONLY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function isValidCalendarDate(val: unknown): val is string {
  if (typeof val !== "string" || !DATE_ONLY_RE.test(val)) return false;
  const [y, m, d] = val.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function round1(val: number): number {
  const rounded = Math.round(val * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

export function normalizeBodyWeightEntry(raw: unknown): BodyWeightEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  if (!isValidCalendarDate(obj.date)) return null;

  let parsedWeight: number;
  if (typeof obj.weightKg === "number") {
    parsedWeight = obj.weightKg;
  } else if (typeof obj.weightKg === "string") {
    const trimmed = obj.weightKg.trim();
    if (!trimmed) return null;
    parsedWeight = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(parsedWeight)) return null;

  const weightKg = round1(clamp(parsedWeight, 20, 300));
  const updatedAt =
    typeof obj.updatedAt === "string" && obj.updatedAt.trim()
      ? obj.updatedAt.trim().slice(0, 50)
      : new Date().toISOString().slice(0, 50);

  return {
    date: obj.date,
    weightKg,
    updatedAt
  };
}

export function sortBodyWeightsAsc(list: BodyWeightEntry[]): BodyWeightEntry[] {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return String(a.updatedAt || "").localeCompare(String(b.updatedAt || ""));
  });
}

export function getRecentBodyWeights(
  list: BodyWeightEntry[],
  limit = 14
): BodyWeightEntry[] {
  if (!Array.isArray(list) || list.length === 0) return [];
  const safeLimit = Math.floor(Number(limit));
  if (!Number.isFinite(safeLimit) || safeLimit <= 0) return [];
  const sorted = sortBodyWeightsAsc(list);
  return sorted.slice(-safeLimit);
}

export function computeBodyWeightTrend(list: BodyWeightEntry[]): BodyWeightTrend {
  if (!Array.isArray(list) || list.length === 0) {
    return {
      latest: null,
      previous: null,
      deltaFromPrev: null,
      deltaFromFirst: null,
      minKg: null,
      maxKg: null
    };
  }

  const sorted = sortBodyWeightsAsc(list);
  const first = sorted[0];
  const latest = sorted[sorted.length - 1];
  const previous = sorted.length >= 2 ? sorted[sorted.length - 2] : null;

  let minKg = sorted[0].weightKg;
  let maxKg = sorted[0].weightKg;
  for (let i = 1; i < sorted.length; i++) {
    const w = sorted[i].weightKg;
    if (w < minKg) minKg = w;
    if (w > maxKg) maxKg = w;
  }

  return {
    latest,
    previous,
    deltaFromPrev: previous ? round1(latest.weightKg - previous.weightKg) : null,
    deltaFromFirst:
      sorted.length >= 2 ? round1(latest.weightKg - first.weightKg) : null,
    minKg,
    maxKg
  };
}

export function formatWeightDelta(delta: number): string {
  const r = round1(delta);
  if (r > 0) return `+${r.toFixed(1)}kg`;
  if (r < 0) return `${r.toFixed(1)}kg`;
  return "0.0kg";
}

function formatShortDate(dateStr: string): string {
  return dateStr.slice(5).replace("-", "/");
}

/**
 * Builds a concise Korean body-weight trend line for Gemini daily/weekly coaching prompts.
 * Filters entries up to referenceDate when provided so historical analysis stays accurate.
 */
export function formatBodyWeightPromptSummary(
  list: BodyWeightEntry[],
  referenceDate?: string,
  limit = 14
): string | null {
  if (!Array.isArray(list) || list.length === 0) return null;
  const scoped = referenceDate
    ? list.filter((e) => e.date <= referenceDate)
    : list;
  const recent = getRecentBodyWeights(scoped, limit);
  if (recent.length === 0) return null;

  const trend = computeBodyWeightTrend(recent);
  if (!trend.latest) return null;

  const latestLabel = `${trend.latest.weightKg.toFixed(1)}kg (${formatShortDate(trend.latest.date)})`;
  if (recent.length === 1 || trend.deltaFromPrev === null || trend.deltaFromFirst === null) {
    return `최근 체중 기록: ${latestLabel}`;
  }

  const first = recent[0];
  return `최근 체중 추이: 현재 ${latestLabel}, 직전 대비 ${formatWeightDelta(trend.deltaFromPrev)}, 최근 ${recent.length}회(${formatShortDate(first.date)} ${first.weightKg.toFixed(1)}kg -> ${formatShortDate(trend.latest.date)} ${trend.latest.weightKg.toFixed(1)}kg) 누적 ${formatWeightDelta(trend.deltaFromFirst)}`;
}
