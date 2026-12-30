import {
  clamp,
  generateLogId,
  parseClampedInt,
  parseOptionalClampedDecimal,
  toLocalDateStr
} from "../lib/format";
import type {
  ActiveWeightSession,
  ActiveWeightSetState,
  WeightCardioPlan,
  WeightExercise,
  WeightRoutine,
  WeightSetDefaults,
  WeightUnit
} from "../types/weight";
import type { WorkoutLog } from "../types/workout";

export const DEFAULT_MINI_CARDIO_NAME = "인클라인 런닝머신";
export const DEFAULT_MINI_CARDIO_MINUTES = 15;

export type CardioTimerStatus = "idle" | "running" | "paused" | "completed";

export function stepCardioMetricValue(
  raw: string | undefined,
  delta: number,
  min = 0,
  max = 30
): number {
  const current = parseOptionalClampedDecimal(raw ?? "", min, max) ?? 0;
  const next = Math.round((current + delta) * 10) / 10;
  return Math.round(clamp(next, min, max) * 10) / 10;
}

export function deriveCardioTimerStatus(params: {
  running: boolean;
  done: boolean;
  remainingMs: number;
  plannedMs: number;
}): CardioTimerStatus {
  const { running, done, remainingMs, plannedMs } = params;
  if (running) return "running";
  if (done) return "completed";
  if (plannedMs > 0 && remainingMs < plannedMs) return "paused";
  return "idle";
}

export function formatMiniCardioTitle(
  cardioName: string | null | undefined,
  routineName?: string
): string {
  const trimmedCardio = (cardioName ?? "").trim();
  if (trimmedCardio) {
    if (trimmedCardio.includes(DEFAULT_MINI_CARDIO_NAME)) {
      return trimmedCardio;
    }
    return `${DEFAULT_MINI_CARDIO_NAME} · ${trimmedCardio}`;
  }
  const trimmedRoutine = (routineName ?? "").trim();
  return trimmedRoutine
    ? `${DEFAULT_MINI_CARDIO_NAME} · ${trimmedRoutine}`
    : DEFAULT_MINI_CARDIO_NAME;
}

export function generateWeightRoutineId(): string {
  return `wroutine_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateWeightExerciseId(): string {
  return `wex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function parseDefaultRepsFromTarget(targetReps: string, unit: "reps" | "sec"): number {
  const m = targetReps.match(/(\d+)/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n > 0) return clamp(n, 1, 600);
  }
  return unit === "sec" ? 30 : 10;
}

export function createDefaultWeightRoutines(): WeightRoutine[] {
  const now = new Date().toISOString();
  return [
    {
      id: "weight_day1_push",
      name: "Day 1: 밀기 (가슴·어깨·삼두)",
      order: 0,
      updatedAt: now,
      exercises: [
        {
          id: "d1_chest_press",
          name: "체스트 프레스 머신",
          sets: 4,
          targetReps: "8-10회",
          restSec: 75,
          unit: "reps"
        },
        {
          id: "d1_incline_press",
          name: "인클라인 체스트 프레스 머신",
          sets: 3,
          targetReps: "10-12회",
          restSec: 75,
          unit: "reps"
        },
        {
          id: "d1_shoulder_press",
          name: "숄더 프레스 머신",
          sets: 3,
          targetReps: "10-12회",
          restSec: 75,
          unit: "reps"
        },
        {
          id: "d1_triceps_pushdown",
          name: "케이블 트라이셉스 푸시다운",
          sets: 3,
          targetReps: "12-15회",
          restSec: 60,
          unit: "reps"
        }
      ],
      cardio: {
        name: "평지 빠른 걷기 / 일립티컬",
        minutes: 15
      }
    },
    {
      id: "weight_day2_pull",
      name: "Day 2: 당기기 (등·어깨·이두) + 코어",
      order: 1,
      updatedAt: now,
      exercises: [
        {
          id: "d2_high_row",
          name: "하이로우 머신",
          sets: 4,
          targetReps: "8-12회",
          restSec: 75,
          unit: "reps"
        },
        {
          id: "d2_lat_pulldown",
          name: "랫풀다운 (와이드/맥그립)",
          sets: 3,
          targetReps: "10-12회",
          restSec: 75,
          unit: "reps"
        },
        {
          id: "d2_rear_delt",
          name: "리어 델트 플라이 머신",
          sets: 2,
          targetReps: "12-15회",
          restSec: 60,
          unit: "reps"
        },
        {
          id: "d2_preacher_curl",
          name: "머신 프리처 컬 (케이블 컬)",
          sets: 3,
          targetReps: "10-12회",
          restSec: 60,
          unit: "reps"
        },
        {
          id: "d2_ab_crunch",
          name: "시티드 앱 크런치 머신",
          sets: 3,
          targetReps: "15-20회",
          restSec: 45,
          unit: "reps"
        }
      ],
      cardio: {
        name: "평지 빠른 걷기 / 일립티컬",
        minutes: 13
      }
    },
    {
      id: "weight_day3_balance",
      name: "Day 3: 상체 밸런스",
      order: 2,
      updatedAt: now,
      exercises: [
        {
          id: "d3_pec_deck",
          name: "펙덱 플라이 머신 (디클라인 프레스)",
          sets: 3,
          targetReps: "10-12회",
          restSec: 75,
          unit: "reps"
        },
        {
          id: "d3_chest_row",
          name: "체스트 서포트 로우 (뉴트럴 랫풀다운)",
          sets: 3,
          targetReps: "10-12회",
          restSec: 75,
          unit: "reps"
        },
        {
          id: "d3_side_lateral",
          name: "머신 사이드 레터럴 레이즈",
          sets: 3,
          targetReps: "12-15회",
          restSec: 60,
          unit: "reps"
        },
        {
          id: "d3_hammer_curl",
          name: "케이블 해머 컬",
          sets: 2,
          targetReps: "12-15회",
          restSec: 60,
          unit: "reps"
        },
        {
          id: "d3_overhead_ext",
          name: "오버헤드 케이블 트라이셉스 익스텐션",
          sets: 2,
          targetReps: "12-15회",
          restSec: 60,
          unit: "reps"
        }
      ],
      cardio: {
        name: "실내 사이클 / 일립티컬",
        minutes: 15
      }
    },
    {
      id: "weight_day4_core_cardio",
      name: "Day 4: 코어 + 저충격 유산소",
      order: 3,
      updatedAt: now,
      exercises: [
        {
          id: "d4_knee_raise",
          name: "캡틴스 체어 니레이즈",
          sets: 3,
          targetReps: "12-15회",
          restSec: 45,
          unit: "reps"
        },
        {
          id: "d4_deadbug",
          name: "데드버그",
          sets: 3,
          targetReps: "양쪽 10회",
          restSec: 45,
          unit: "reps"
        },
        {
          id: "d4_side_plank",
          name: "사이드 플랭크",
          sets: 3,
          targetReps: "좌우 각 30초",
          restSec: 30,
          unit: "sec"
        }
      ],
      cardio: {
        name: "빠른 걷기 / 일립티컬 / 사이클",
        minutes: 35
      }
    }
  ];
}

function normalizeSetDefaults(raw: unknown): WeightSetDefaults | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const wNum =
    obj.weightKg === null || obj.weightKg === undefined || obj.weightKg === ""
      ? null
      : Math.round(clamp(Number(obj.weightKg) || 0, 0, 1000) * 10) / 10;
  const reps = clamp(Math.round(Number(obj.reps) || 0), 0, 600);
  return { weightKg: wNum, reps };
}

export function normalizeWeightExercise(raw: unknown, idx: number): WeightExercise | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.name || "").trim().slice(0, 50);
  if (!name) return null;

  const unit = obj.unit === "sec" ? "sec" : "reps";
  const weightUnit: WeightUnit = obj.weightUnit === "lb" ? "lb" : "kg";
  const sets = parseClampedInt(obj.sets, 1, 12, 3);
  const targetReps =
    String(obj.targetReps || (unit === "sec" ? "30초" : "10회"))
      .trim()
      .slice(0, 24) || (unit === "sec" ? "30초" : "10회");
  const restSec = parseClampedInt(obj.restSec, 10, 300, 60);
  const id =
    typeof obj.id === "string" && obj.id.trim()
      ? obj.id.trim().slice(0, 60)
      : `wex_${idx}_${generateWeightExerciseId()}`;

  const lastSets = Array.isArray(obj.lastSets)
    ? obj.lastSets
        .slice(0, 12)
        .map((s) => normalizeSetDefaults(s))
        .filter((s): s is WeightSetDefaults => s !== null)
    : undefined;

  return {
    id,
    name,
    sets,
    targetReps,
    restSec,
    unit,
    ...(weightUnit === "lb" ? { weightUnit } : {}),
    ...(lastSets && lastSets.length > 0 ? { lastSets } : {})
  };
}

export function normalizeWeightCardio(raw: unknown): WeightCardioPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.name || "").trim().slice(0, 60);
  const minutes = parseClampedInt(obj.minutes, 0, 180, 0);
  if (!name || minutes <= 0) return null;
  const incline = parseOptionalClampedDecimal(obj.incline, 0, 30);
  const speed = parseOptionalClampedDecimal(obj.speed, 0, 30);
  return {
    name,
    minutes,
    ...(incline !== null ? { incline } : {}),
    ...(speed !== null ? { speed } : {})
  };
}

export function normalizeWeightRoutine(raw: unknown, fallbackOrder = 0): WeightRoutine | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.name || "").trim().slice(0, 60);
  if (!name) return null;

  const exercises = Array.isArray(obj.exercises)
    ? obj.exercises
        .slice(0, 30)
        .map((ex, i) => normalizeWeightExercise(ex, i))
        .filter((ex): ex is WeightExercise => ex !== null)
    : [];
  if (exercises.length === 0) return null;

  const id =
    typeof obj.id === "string" && obj.id.trim()
      ? obj.id.trim().slice(0, 100)
      : generateWeightRoutineId();

  const cardio = normalizeWeightCardio(obj.cardio);
  const order = clamp(Math.round(Number(obj.order ?? fallbackOrder) || 0), 0, 10000);
  const updatedAt =
    typeof obj.updatedAt === "string" && obj.updatedAt.trim()
      ? obj.updatedAt.trim().slice(0, 50)
      : new Date().toISOString();

  return {
    id,
    name,
    exercises,
    cardio,
    order,
    updatedAt
  };
}

export function buildInitialSetsForRoutine(
  routine: WeightRoutine
): Record<string, ActiveWeightSetState[]> {
  const map: Record<string, ActiveWeightSetState[]> = {};
  routine.exercises.forEach((ex) => {
    const defaultReps = parseDefaultRepsFromTarget(ex.targetReps, ex.unit);
    map[ex.id] = Array.from({ length: ex.sets }, (_, i) => {
      const prev = ex.lastSets?.[i] ?? ex.lastSets?.[ex.lastSets.length - 1];
      return {
        weightKg:
          prev && prev.weightKg !== null && prev.weightKg > 0
            ? String(prev.weightKg)
            : "",
        reps: prev && prev.reps > 0 ? String(prev.reps) : String(defaultReps),
        done: false
      };
    });
  });
  return map;
}

export function buildWeightUnitsForRoutine(routine: WeightRoutine): Record<string, WeightUnit> {
  const map: Record<string, WeightUnit> = {};
  routine.exercises.forEach((ex) => {
    map[ex.id] = ex.weightUnit === "lb" ? "lb" : "kg";
  });
  return map;
}

export function reconcileWeightSessionWithRoutine(
  session: ActiveWeightSession,
  routine: WeightRoutine,
  options?: {
    preserveIdleSetLength?: boolean;
    prevPlannedSetsByExerciseId?: Record<string, number>;
  }
): ActiveWeightSession {
  const preserveIdleSetLength = options?.preserveIdleSetLength ?? true;
  const prevPlannedSets = options?.prevPlannedSetsByExerciseId;

  const freshSets = buildInitialSetsForRoutine(routine);
  const mergedSets: Record<string, ActiveWeightSetState[]> = {};
  const mergedUnits: Record<string, WeightUnit> = {};

  routine.exercises.forEach((ex) => {
    const existing = session.setsByExerciseId[ex.id];
    if (Array.isArray(existing) && existing.length > 0) {
      const plannedChanged =
        prevPlannedSets !== undefined
          ? prevPlannedSets[ex.id] !== undefined && prevPlannedSets[ex.id] !== ex.sets
          : existing.length !== ex.sets;

      if (preserveIdleSetLength || !plannedChanged || existing.length === ex.sets) {
        mergedSets[ex.id] = existing;
      } else {
        mergedSets[ex.id] = Array.from({ length: ex.sets }, (_, i) => {
          return existing[i] ?? freshSets[ex.id][i] ?? freshSets[ex.id][0];
        });
      }
    } else {
      mergedSets[ex.id] = freshSets[ex.id];
    }

    const existingUnit = session.weightUnitByExerciseId?.[ex.id];
    mergedUnits[ex.id] =
      existingUnit === "lb" || existingUnit === "kg"
        ? existingUnit
        : ex.weightUnit === "lb"
          ? "lb"
          : "kg";
  });

  const targetMinutes =
    typeof session.cardioTargetMinutes === "number" &&
    Number.isFinite(session.cardioTargetMinutes) &&
    session.cardioTargetMinutes >= 1
      ? parseClampedInt(
          session.cardioTargetMinutes,
          1,
          180,
          routine.cardio?.minutes ?? DEFAULT_MINI_CARDIO_MINUTES
        )
      : (routine.cardio?.minutes ?? DEFAULT_MINI_CARDIO_MINUTES);
  const plannedCardioMs = targetMinutes * 60_000;
  const hasActiveCardioState =
    session.cardioEndAtMs !== null ||
    session.cardioDone ||
    (session.startedAtMs !== null && session.cardioRemainingMs > 0);
  const cardioRemainingMs = hasActiveCardioState
    ? clamp(session.cardioRemainingMs, 0, Math.max(plannedCardioMs, 180 * 60_000))
    : plannedCardioMs;

  const fallbackIncline =
    routine.cardio?.incline !== undefined && routine.cardio?.incline !== null
      ? String(routine.cardio.incline)
      : "";
  const fallbackSpeed =
    routine.cardio?.speed !== undefined && routine.cardio?.speed !== null
      ? String(routine.cardio.speed)
      : "";

  return {
    ...session,
    routineId: routine.id,
    setsByExerciseId: mergedSets,
    weightUnitByExerciseId: mergedUnits,
    cardioTargetMinutes: targetMinutes,
    cardioRemainingMs,
    cardioEndAtMs: session.cardioEndAtMs,
    cardioDone: session.cardioDone,
    cardioIncline:
      typeof session.cardioIncline === "string"
        ? session.cardioIncline
        : fallbackIncline,
    cardioSpeed:
      typeof session.cardioSpeed === "string"
        ? session.cardioSpeed
        : fallbackSpeed
  };
}

export function computeAdjustedCardioRemainingMs(params: {
  prevPlannedMinutes: number;
  nextPlannedMinutes: number;
  remainingMs: number;
  running: boolean;
  done: boolean;
}): number {
  const prevMs = Math.max(1, params.prevPlannedMinutes) * 60_000;
  const nextMs = Math.max(1, params.nextPlannedMinutes) * 60_000;
  if (params.done || (!params.running && params.remainingMs === prevMs)) {
    return nextMs;
  }
  const deltaMs = nextMs - prevMs;
  return clamp(params.remainingMs + deltaMs, 1000, nextMs);
}

export function buildWeightWorkoutLog(params: {
  routine: WeightRoutine;
  setsByExerciseId: Record<string, ActiveWeightSetState[]>;
  weightUnitByExerciseId?: Record<string, WeightUnit>;
  cardioDone: boolean;
  cardioElapsedSec: number;
  cardioMinutes?: number;
  cardioIncline?: string;
  cardioSpeed?: string;
  elapsedSec: number;
  startedAt?: Date;
  now?: Date;
}): { log: WorkoutLog; updatedRoutine: WeightRoutine } {
  const {
    routine,
    setsByExerciseId,
    weightUnitByExerciseId,
    cardioDone,
    cardioElapsedSec,
    cardioMinutes,
    cardioIncline,
    cardioSpeed,
    elapsedSec,
    startedAt,
    now = new Date()
  } = params;

  let totalSetsCount = 0;
  let completedSetsCount = 0;
  const summaryParts: string[] = [];

  const updatedExercises: WeightExercise[] = routine.exercises.map((ex) => {
    const rows = setsByExerciseId[ex.id] ?? [];
    const exWeightUnit: WeightUnit =
      weightUnitByExerciseId?.[ex.id] ?? ex.weightUnit ?? "kg";
    totalSetsCount += rows.length;
    const doneRows = rows.filter((r) => r.done);
    completedSetsCount += doneRows.length;

    if (doneRows.length > 0) {
      let maxWeight = 0;
      let maxRepsAtTop = 0;
      doneRows.forEach((r) => {
        const w = parseFloat(r.weightKg) || 0;
        const rep = Math.round(Number(r.reps) || 0);
        if (w > maxWeight || (w === maxWeight && rep > maxRepsAtTop)) {
          maxWeight = w;
          maxRepsAtTop = rep;
        }
      });
      const unitLabel = ex.unit === "sec" ? "초" : "회";
      if (maxWeight > 0) {
        summaryParts.push(
          `${ex.name} ${doneRows.length}세트(${maxWeight}${exWeightUnit}×${maxRepsAtTop}${unitLabel})`
        );
      } else if (maxRepsAtTop > 0) {
        summaryParts.push(`${ex.name} ${doneRows.length}세트(${maxRepsAtTop}${unitLabel})`);
      } else {
        summaryParts.push(`${ex.name} ${doneRows.length}세트`);
      }
    }

    // Remember weights/reps entered during this session for next workout
    const nextLastSets: WeightSetDefaults[] = rows.map((r) => {
      const parsedW = parseFloat(r.weightKg);
      const parsedR = Math.round(Number(r.reps) || 0);
      return {
        weightKg:
          r.weightKg.trim() !== "" && Number.isFinite(parsedW) && parsedW >= 0
            ? Math.round(clamp(parsedW, 0, 1000) * 10) / 10
            : null,
        reps: clamp(parsedR, 0, 600)
      };
    });

    const hasAnyEntered = nextLastSets.some((s) => s.weightKg !== null || s.reps > 0);
    const { weightUnit: _prevUnit, ...restEx } = ex;
    return {
      ...restEx,
      ...(exWeightUnit === "lb" ? { weightUnit: "lb" as const } : {}),
      ...(hasAnyEntered ? { lastSets: nextLastSets } : {})
    };
  });

  let updatedCardio: WeightCardioPlan | null = routine.cardio;
  if (routine.cardio) {
    const resolvedMinutes = parseClampedInt(
      cardioMinutes ?? routine.cardio.minutes,
      1,
      180,
      routine.cardio.minutes
    );
    const resolvedIncline =
      cardioIncline !== undefined
        ? parseOptionalClampedDecimal(cardioIncline, 0, 30)
        : parseOptionalClampedDecimal(routine.cardio.incline, 0, 30);
    const resolvedSpeed =
      cardioSpeed !== undefined
        ? parseOptionalClampedDecimal(cardioSpeed, 0, 30)
        : parseOptionalClampedDecimal(routine.cardio.speed, 0, 30);

    updatedCardio = {
      name: routine.cardio.name,
      minutes: resolvedMinutes,
      ...(resolvedIncline !== null ? { incline: resolvedIncline } : {}),
      ...(resolvedSpeed !== null ? { speed: resolvedSpeed } : {})
    };

    const cardioMeta: string[] = [];
    if (resolvedIncline !== null) cardioMeta.push(`경사 ${resolvedIncline}%`);
    if (resolvedSpeed !== null) cardioMeta.push(`속도 ${resolvedSpeed}km/h`);
    const metaSuffix = cardioMeta.length > 0 ? `(${cardioMeta.join(" · ")})` : "";

    if (cardioDone) {
      summaryParts.push(`${routine.cardio.name} ${resolvedMinutes}분${metaSuffix}`);
    } else if (cardioElapsedSec >= 60) {
      summaryParts.push(
        `${routine.cardio.name} ${Math.round(cardioElapsedSec / 60)}분${metaSuffix}`
      );
    }
  } else if (cardioDone || cardioElapsedSec >= 60) {
    const resolvedMinutes = parseClampedInt(
      cardioMinutes ?? DEFAULT_MINI_CARDIO_MINUTES,
      1,
      180,
      DEFAULT_MINI_CARDIO_MINUTES
    );
    const resolvedIncline = parseOptionalClampedDecimal(cardioIncline ?? "", 0, 30);
    const resolvedSpeed = parseOptionalClampedDecimal(cardioSpeed ?? "", 0, 30);
    const cardioMeta: string[] = [];
    if (resolvedIncline !== null) cardioMeta.push(`경사 ${resolvedIncline}%`);
    if (resolvedSpeed !== null) cardioMeta.push(`속도 ${resolvedSpeed}km/h`);
    const metaSuffix = cardioMeta.length > 0 ? `(${cardioMeta.join(" · ")})` : "";
    const mins = cardioDone
      ? resolvedMinutes
      : Math.round(cardioElapsedSec / 60);
    summaryParts.push(`${DEFAULT_MINI_CARDIO_NAME} ${mins}분${metaSuffix}`);
  }

  const cardioWeight = routine.cardio ? 1 : 0;
  const totalSteps = totalSetsCount + cardioWeight;
  const completedSteps = completedSetsCount + (cardioDone && routine.cardio ? 1 : 0);
  const completionRate =
    totalSteps > 0 ? clamp(Math.round((completedSteps / totalSteps) * 100), 1, 100) : 100;
  const status = completionRate >= 90 ? "completed" : "partial";

  const iso = now.toISOString();
  const safeDurationSec = clamp(Math.round(Math.max(60, elapsedSec)), 1, 86400);
  const memo = summaryParts.join(" · ").slice(0, 400);

  const log: WorkoutLog = {
    id: generateLogId(),
    date: toLocalDateStr(startedAt ?? now),
    completedAt: iso,
    category: "weight",
    title: routine.name.slice(0, 60),
    durationSec: safeDurationSec,
    plannedSec: null,
    completionRate,
    status,
    avgLevel: null,
    maxLevel: null,
    routineId: routine.id,
    memo,
    updatedAt: iso
  };

  const updatedRoutine: WeightRoutine = {
    ...routine,
    exercises: updatedExercises,
    cardio: updatedCardio,
    updatedAt: iso
  };

  return { log, updatedRoutine };
}

export const WEIGHT_AUTO_COMPLETE_IDLE_MS = 90 * 60_000;

export type WeightAutoCompleteDecision =
  | {
      action: "none";
      resolvedSession: ActiveWeightSession;
    }
  | {
      action: "save";
      reason: "all_complete" | "idle_timeout";
      resolvedSession: ActiveWeightSession;
    }
  | {
      action: "discard_empty";
      reason: "idle_timeout";
      resolvedSession: ActiveWeightSession;
    };

export function resolveElapsedCardioInSession(
  session: ActiveWeightSession,
  nowMs: number
): ActiveWeightSession {
  if (session.cardioEndAtMs !== null && session.cardioEndAtMs <= nowMs) {
    const finishMs = session.cardioEndAtMs;
    const nextLastActivity = Math.max(
      session.lastActivityAtMs ?? 0,
      session.startedAtMs ?? 0,
      finishMs
    );
    return {
      ...session,
      cardioEndAtMs: null,
      cardioRemainingMs: 0,
      cardioDone: true,
      lastActivityAtMs: nextLastActivity
    };
  }
  return session;
}

export function isRoutineFullyCompleted(
  routine: WeightRoutine,
  session: ActiveWeightSession
): boolean {
  if (routine.exercises.length === 0) return false;
  const allSetsDone = routine.exercises.every((ex) => {
    const rows = session.setsByExerciseId[ex.id] ?? [];
    return rows.length > 0 && rows.every((r) => r.done);
  });
  if (!allSetsDone) return false;
  if (routine.cardio !== null && !session.cardioDone) return false;
  return true;
}

export function hasMeaningfulWeightProgress(
  routine: WeightRoutine,
  session: ActiveWeightSession,
  nowMs: number
): boolean {
  const hasDoneSet = routine.exercises.some((ex) =>
    (session.setsByExerciseId[ex.id] ?? []).some((r) => r.done)
  );
  if (hasDoneSet || session.cardioDone) return true;

  const plannedMinutes =
    session.cardioTargetMinutes ?? routine.cardio?.minutes ?? DEFAULT_MINI_CARDIO_MINUTES;
  const plannedMs = plannedMinutes * 60_000;
  const liveMs =
    session.cardioEndAtMs !== null
      ? Math.max(0, session.cardioEndAtMs - nowMs)
      : session.cardioRemainingMs;
  const elapsedSec = Math.max(0, Math.round((plannedMs - liveMs) / 1000));
  return elapsedSec >= 60;
}

export function evaluateWeightAutoComplete(params: {
  routine: WeightRoutine;
  session: ActiveWeightSession;
  nowMs: number;
  idleTimeoutMs?: number;
}): WeightAutoCompleteDecision {
  const {
    routine,
    session,
    nowMs,
    idleTimeoutMs = WEIGHT_AUTO_COMPLETE_IDLE_MS
  } = params;

  const resolved = resolveElapsedCardioInSession(session, nowMs);

  // Trigger 1: Routine 100% complete (all sets + finisher cardio if present)
  if (isRoutineFullyCompleted(routine, resolved)) {
    return {
      action: "save",
      reason: "all_complete",
      resolvedSession: resolved
    };
  }

  // Trigger 2: 30-min idle timeout when no timer is actively ticking
  const restRunning = resolved.restEndAtMs !== null && resolved.restEndAtMs > nowMs;
  const cardioRunning = resolved.cardioEndAtMs !== null && resolved.cardioEndAtMs > nowMs;
  if (restRunning || cardioRunning) {
    return { action: "none", resolvedSession: resolved };
  }

  const hasAnySession =
    resolved.startedAtMs !== null ||
    resolved.cardioDone ||
    Object.values(resolved.setsByExerciseId).some((rows) => rows.some((r) => r.done));
  if (!hasAnySession) {
    return { action: "none", resolvedSession: resolved };
  }

  const lastActivity = Math.max(
    resolved.lastActivityAtMs ?? 0,
    resolved.startedAtMs ?? 0,
    resolved.restEndAtMs !== null && resolved.restEndAtMs <= nowMs ? resolved.restEndAtMs : 0
  );

  if (lastActivity > 0 && nowMs - lastActivity >= idleTimeoutMs) {
    if (hasMeaningfulWeightProgress(routine, resolved, nowMs)) {
      return {
        action: "save",
        reason: "idle_timeout",
        resolvedSession: resolved
      };
    }
    return {
      action: "discard_empty",
      reason: "idle_timeout",
      resolvedSession: resolved
    };
  }

  return { action: "none", resolvedSession: resolved };
}

export function buildWeightLogFromSession(params: {
  routine: WeightRoutine;
  session: ActiveWeightSession;
  nowMs: number;
  useLastActivityEnd?: boolean;
}): { log: WorkoutLog; updatedRoutine: WeightRoutine } {
  const { routine, session, nowMs, useLastActivityEnd = false } = params;
  const resolved = resolveElapsedCardioInSession(session, nowMs);

  const plannedMinutes =
    resolved.cardioTargetMinutes ?? routine.cardio?.minutes ?? DEFAULT_MINI_CARDIO_MINUTES;
  const plannedCardioMs = plannedMinutes * 60_000;
  const cardioLiveMs =
    resolved.cardioEndAtMs !== null
      ? Math.max(0, resolved.cardioEndAtMs - nowMs)
      : resolved.cardioRemainingMs;
  const cardioElapsedSec = Math.max(0, Math.round((plannedCardioMs - cardioLiveMs) / 1000));

  const doneSets = routine.exercises.reduce(
    (sum, ex) => sum + (resolved.setsByExerciseId[ex.id] ?? []).filter((r) => r.done).length,
    0
  );

  const lastActivityMs = Math.max(
    resolved.lastActivityAtMs ?? 0,
    resolved.startedAtMs ?? 0
  );
  const endMs =
    useLastActivityEnd && lastActivityMs > 0 ? Math.min(nowMs, lastActivityMs) : nowMs;
  const startMs = resolved.startedAtMs;

  const actualElapsedSec =
    startMs !== null
      ? Math.max(60, Math.round(Math.max(0, endMs - startMs) / 1000))
      : Math.max(
          60,
          doneSets * 120 + (resolved.cardioDone ? plannedMinutes * 60 : cardioElapsedSec)
        );

  return buildWeightWorkoutLog({
    routine,
    setsByExerciseId: resolved.setsByExerciseId,
    weightUnitByExerciseId: resolved.weightUnitByExerciseId,
    cardioDone: resolved.cardioDone,
    cardioElapsedSec,
    cardioMinutes: plannedMinutes,
    cardioIncline: resolved.cardioIncline,
    cardioSpeed: resolved.cardioSpeed,
    elapsedSec: actualElapsedSec,
    startedAt: startMs !== null ? new Date(startMs) : new Date(endMs),
    now: new Date(endMs)
  });
}

/**
 * Returns the next routine ID in circular rotation order after completing a routine.
 * Returns null if there are <= 1 routines or the completed routine is not found.
 */
export function getNextRotationRoutineId(
  routines: WeightRoutine[],
  completedRoutineId: string
): string | null {
  if (!Array.isArray(routines) || routines.length <= 1) return null;
  const idx = routines.findIndex((r) => r.id === completedRoutineId);
  if (idx === -1) return null;
  return routines[(idx + 1) % routines.length]?.id ?? null;
}
