import type { WorkoutLog } from "../types/workout";

export interface ExerciseHistoryPoint {
  logId: string;
  date: string;
  completedAt: string;
  sets: number;
  weight: number | null;
  weightUnit: "kg" | "lb" | null;
  reps: number | null;
  repUnit: "reps" | "sec";
}

export interface ExerciseHistorySummary {
  latest: ExerciseHistoryPoint | null;
  bestWeight: number | null;
  bestWeightUnit: "kg" | "lb" | null;
  weightDelta: number | null;
}

const SEGMENT_RE = /^(.+?)\s+(\d+)세트(?:\(([^()]+)\))?$/;
const WEIGHTED_DETAIL_RE =
  /^\s*(\d+(?:\.\d+)?)\s*(kg|lb)\s*[×xX*]\s*(\d+)\s*(회|초)\s*$/i;
const BODYWEIGHT_DETAIL_RE = /^\s*(\d+)\s*(회|초)\s*$/;
const WEIGHT_ONLY_DETAIL_RE = /^\s*(\d+(?:\.\d+)?)\s*(kg|lb)\s*$/i;
const LB_TO_KG = 0.45359237;

interface ParsedExerciseSegment {
  name: string;
  sets: number;
  weight: number | null;
  weightUnit: "kg" | "lb" | null;
  reps: number | null;
  repUnit: "reps" | "sec";
}

function parseExerciseSegment(segment: string): ParsedExerciseSegment | null {
  const trimmed = segment.trim();
  if (!trimmed) return null;

  const match = trimmed.match(SEGMENT_RE);
  if (!match) return null;

  const name = match[1].trim();
  const sets = parseInt(match[2], 10);
  if (!name || !Number.isFinite(sets) || sets <= 0) return null;

  const detail = match[3]?.trim();
  if (!detail) {
    return {
      name,
      sets,
      weight: null,
      weightUnit: null,
      reps: null,
      repUnit: "reps"
    };
  }

  const weightedMatch = detail.match(WEIGHTED_DETAIL_RE);
  if (weightedMatch) {
    const rawWeight = Number(weightedMatch[1]);
    const weight =
      Number.isFinite(rawWeight) && rawWeight > 0
        ? Math.round(rawWeight * 10) / 10
        : null;
    const weightUnit =
      weight !== null ? (weightedMatch[2].toLowerCase() as "kg" | "lb") : null;
    const rawReps = parseInt(weightedMatch[3], 10);
    const reps = Number.isFinite(rawReps) && rawReps >= 0 ? rawReps : null;
    const repUnit: "reps" | "sec" = weightedMatch[4] === "초" ? "sec" : "reps";
    return { name, sets, weight, weightUnit, reps, repUnit };
  }

  const bodyweightMatch = detail.match(BODYWEIGHT_DETAIL_RE);
  if (bodyweightMatch) {
    const rawReps = parseInt(bodyweightMatch[1], 10);
    const reps = Number.isFinite(rawReps) && rawReps >= 0 ? rawReps : null;
    const repUnit: "reps" | "sec" = bodyweightMatch[2] === "초" ? "sec" : "reps";
    return {
      name,
      sets,
      weight: null,
      weightUnit: null,
      reps,
      repUnit
    };
  }

  const weightOnlyMatch = detail.match(WEIGHT_ONLY_DETAIL_RE);
  if (weightOnlyMatch) {
    const rawWeight = Number(weightOnlyMatch[1]);
    const weight =
      Number.isFinite(rawWeight) && rawWeight > 0
        ? Math.round(rawWeight * 10) / 10
        : null;
    const weightUnit =
      weight !== null ? (weightOnlyMatch[2].toLowerCase() as "kg" | "lb") : null;
    return {
      name,
      sets,
      weight,
      weightUnit,
      reps: null,
      repUnit: "reps"
    };
  }

  return {
    name,
    sets,
    weight: null,
    weightUnit: null,
    reps: null,
    repUnit: "reps"
  };
}

/**
 * Extracts chronological (oldest -> newest) session points for a specific weight exercise
 * from saved WorkoutLog memos, returning up to the most recent `limit` points.
 */
export function extractExerciseHistory(
  logs: WorkoutLog[],
  exerciseName: string,
  limit = 8
): ExerciseHistoryPoint[] {
  const targetName = exerciseName.trim();
  if (!targetName || !Array.isArray(logs) || limit <= 0) return [];

  const seenLogIds = new Set<string>();
  const points: ExerciseHistoryPoint[] = [];

  for (const log of logs) {
    if (!log || log.category !== "weight" || !log.memo) continue;
    if (seenLogIds.has(log.id)) continue;

    const segments = log.memo.split(" · ");
    let matched: ParsedExerciseSegment | null = null;
    for (const seg of segments) {
      const parsed = parseExerciseSegment(seg);
      if (parsed && parsed.name === targetName) {
        matched = parsed;
        break;
      }
    }

    if (!matched) continue;

    seenLogIds.add(log.id);
    points.push({
      logId: log.id,
      date: log.date,
      completedAt: log.completedAt,
      sets: matched.sets,
      weight: matched.weight,
      weightUnit: matched.weightUnit,
      reps: matched.reps,
      repUnit: matched.repUnit
    });
  }

  points.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    const byCompleted = String(a.completedAt || "").localeCompare(
      String(b.completedAt || "")
    );
    if (byCompleted !== 0) return byCompleted;
    return a.logId.localeCompare(b.logId);
  });

  if (points.length > limit) {
    return points.slice(-limit);
  }
  return points;
}

function toNormalizedKg(weight: number, unit: "kg" | "lb" | null): number {
  return unit === "lb" ? weight * LB_TO_KG : weight;
}

/**
 * Summarizes an ascending list of exercise history points:
 * latest session, best recorded weight (with unit), and weight change vs previous session.
 */
export function summarizeExerciseHistory(
  points: ExerciseHistoryPoint[]
): ExerciseHistorySummary {
  if (!Array.isArray(points) || points.length === 0) {
    return {
      latest: null,
      bestWeight: null,
      bestWeightUnit: null,
      weightDelta: null
    };
  }

  const latest = points[points.length - 1];

  let bestWeight: number | null = null;
  let bestWeightUnit: "kg" | "lb" | null = null;
  let bestKg = -1;

  for (const pt of points) {
    if (pt.weight !== null && pt.weight > 0) {
      const normalizedKg = toNormalizedKg(pt.weight, pt.weightUnit);
      if (normalizedKg > bestKg) {
        bestKg = normalizedKg;
        bestWeight = pt.weight;
        bestWeightUnit = pt.weightUnit ?? "kg";
      }
    }
  }

  let weightDelta: number | null = null;
  if (points.length >= 2) {
    const prev = points[points.length - 2];
    if (
      latest.weight !== null &&
      prev.weight !== null &&
      latest.weightUnit === prev.weightUnit
    ) {
      weightDelta = Math.round((latest.weight - prev.weight) * 10) / 10;
    }
  }

  return {
    latest,
    bestWeight,
    bestWeightUnit,
    weightDelta
  };
}
