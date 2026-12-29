import { describe, expect, it } from "vitest";
import {
  buildInitialSetsForRoutine,
  buildWeightWorkoutLog,
  createDefaultWeightRoutines
} from "../constants/weightPresets";
import type { WorkoutLog } from "../types/workout";
import {
  extractExerciseHistory,
  summarizeExerciseHistory
} from "./exerciseHistory";

function makeWeightLog(overrides: Partial<WorkoutLog>): WorkoutLog {
  return {
    id: overrides.id ?? "log_1",
    date: overrides.date ?? "2026-12-20",
    completedAt: overrides.completedAt ?? "2026-12-20T09:00:00.000Z",
    category: overrides.category ?? "weight",
    title: overrides.title ?? "Day 1: 밀기",
    durationSec: overrides.durationSec ?? 2400,
    plannedSec: null,
    completionRate: 100,
    status: "completed",
    avgLevel: null,
    maxLevel: null,
    routineId: "weight_day1_push",
    memo: overrides.memo ?? "",
    updatedAt: overrides.updatedAt ?? "2026-12-20T09:00:00.000Z"
  };
}

describe("exerciseHistory", () => {
  it("parses kg, lb, decimal weights, bodyweight reps/sec, and parenthesized exercise names accurately", () => {
    const logs: WorkoutLog[] = [
      makeWeightLog({
        id: "l1",
        date: "2026-12-10",
        completedAt: "2026-12-10T08:00:00.000Z",
        memo: "체스트 프레스 머신 4세트(42.5kg×10회) · 케이블 트라이셉스 푸시다운 3세트(50lb×12회) · 평지 빠른 걷기 15분(경사 3.5% · 속도 5.8km/h)"
      }),
      makeWeightLog({
        id: "l2",
        date: "2026-12-12",
        completedAt: "2026-12-12T08:00:00.000Z",
        memo: "랫풀다운 (와이드/맥그립) 3세트(40kg×11회) · 사이드 플랭크 3세트(30초) · 데드버그 3세트(10회) · 푸시업 3세트"
      }),
      makeWeightLog({
        id: "l_stair",
        date: "2026-12-13",
        completedAt: "2026-12-13T08:00:00.000Z",
        category: "stair",
        memo: "체스트 프레스 머신 4세트(99kg×10회)"
      })
    ];

    expect(extractExerciseHistory(logs, "체스트 프레스 머신")).toEqual([
      {
        logId: "l1",
        date: "2026-12-10",
        completedAt: "2026-12-10T08:00:00.000Z",
        sets: 4,
        weight: 42.5,
        weightUnit: "kg",
        reps: 10,
        repUnit: "reps"
      }
    ]);

    expect(extractExerciseHistory(logs, "케이블 트라이셉스 푸시다운")).toEqual([
      {
        logId: "l1",
        date: "2026-12-10",
        completedAt: "2026-12-10T08:00:00.000Z",
        sets: 3,
        weight: 50,
        weightUnit: "lb",
        reps: 12,
        repUnit: "reps"
      }
    ]);

    expect(extractExerciseHistory(logs, "랫풀다운 (와이드/맥그립)")).toEqual([
      {
        logId: "l2",
        date: "2026-12-12",
        completedAt: "2026-12-12T08:00:00.000Z",
        sets: 3,
        weight: 40,
        weightUnit: "kg",
        reps: 11,
        repUnit: "reps"
      }
    ]);

    expect(extractExerciseHistory(logs, "사이드 플랭크")).toEqual([
      {
        logId: "l2",
        date: "2026-12-12",
        completedAt: "2026-12-12T08:00:00.000Z",
        sets: 3,
        weight: null,
        weightUnit: null,
        reps: 30,
        repUnit: "sec"
      }
    ]);

    expect(extractExerciseHistory(logs, "데드버그")).toEqual([
      {
        logId: "l2",
        date: "2026-12-12",
        completedAt: "2026-12-12T08:00:00.000Z",
        sets: 3,
        weight: null,
        weightUnit: null,
        reps: 10,
        repUnit: "reps"
      }
    ]);

    expect(extractExerciseHistory(logs, "푸시업")).toEqual([
      {
        logId: "l2",
        date: "2026-12-12",
        completedAt: "2026-12-12T08:00:00.000Z",
        sets: 3,
        weight: null,
        weightUnit: null,
        reps: null,
        repUnit: "reps"
      }
    ]);
  });

  it("enforces exact trimmed exercise name match and does not partially match similar names", () => {
    const logs: WorkoutLog[] = [
      makeWeightLog({
        id: "l1",
        date: "2026-12-10",
        memo: "체스트 프레스 머신 4세트(45kg×10회) · 인클라인 체스트 프레스 머신 3세트(35kg×12회)"
      })
    ];

    expect(extractExerciseHistory(logs, "체스트 프레스")).toEqual([]);
    expect(extractExerciseHistory(logs, "  체스트 프레스 머신  ")).toHaveLength(1);
    expect(extractExerciseHistory(logs, "인클라인 체스트 프레스 머신")[0].weight).toBe(35);
  });

  it("deduplicates by logId, sorts chronologically ascending, and slices to most recent limit", () => {
    const logs: WorkoutLog[] = [
      makeWeightLog({
        id: "l3",
        date: "2026-12-20",
        completedAt: "2026-12-20T10:00:00.000Z",
        memo: "하이로우 머신 4세트(50kg×10회)"
      }),
      makeWeightLog({
        id: "l1",
        date: "2026-12-10",
        completedAt: "2026-12-10T10:00:00.000Z",
        memo: "하이로우 머신 4세트(40kg×10회)"
      }),
      makeWeightLog({
        id: "l2",
        date: "2026-12-15",
        completedAt: "2026-12-15T10:00:00.000Z",
        memo: "하이로우 머신 4세트(45kg×10회)"
      }),
      // Duplicate log id
      makeWeightLog({
        id: "l2",
        date: "2026-12-15",
        completedAt: "2026-12-15T10:00:00.000Z",
        memo: "하이로우 머신 4세트(45kg×10회)"
      }),
      makeWeightLog({
        id: "l4",
        date: "2026-12-25",
        completedAt: "2026-12-25T10:00:00.000Z",
        memo: "하이로우 머신 4세트(52.5kg×9회)"
      })
    ];

    const all = extractExerciseHistory(logs, "하이로우 머신", 8);
    expect(all.map((p) => p.logId)).toEqual(["l1", "l2", "l3", "l4"]);

    const limited = extractExerciseHistory(logs, "하이로우 머신", 2);
    expect(limited.map((p) => p.logId)).toEqual(["l3", "l4"]);
    expect(limited.map((p) => p.weight)).toEqual([50, 52.5]);
  });

  it("summarizes latest, bestWeight, bestWeightUnit, and weightDelta including edge cases", () => {
    expect(summarizeExerciseHistory([])).toEqual({
      latest: null,
      bestWeight: null,
      bestWeightUnit: null,
      weightDelta: null
    });

    const weightedLogs: WorkoutLog[] = [
      makeWeightLog({
        id: "w1",
        date: "2026-12-10",
        memo: "체스트 프레스 머신 4세트(40kg×10회)"
      }),
      makeWeightLog({
        id: "w2",
        date: "2026-12-15",
        memo: "체스트 프레스 머신 4세트(50kg×8회)"
      }),
      makeWeightLog({
        id: "w3",
        date: "2026-12-20",
        memo: "체스트 프레스 머신 4세트(47.5kg×10회)"
      })
    ];
    const points = extractExerciseHistory(weightedLogs, "체스트 프레스 머신");
    const summary = summarizeExerciseHistory(points);
    expect(summary.latest?.logId).toBe("w3");
    expect(summary.bestWeight).toBe(50);
    expect(summary.bestWeightUnit).toBe("kg");
    expect(summary.weightDelta).toBe(-2.5);

    // Mixed units: 80lb (~36.3kg) vs 40kg -> bestWeight is 40kg, weightDelta is null due to unit switch
    const mixedLogs: WorkoutLog[] = [
      makeWeightLog({
        id: "m1",
        date: "2026-12-10",
        memo: "케이블 트라이셉스 푸시다운 3세트(80lb×12회)"
      }),
      makeWeightLog({
        id: "m2",
        date: "2026-12-15",
        memo: "케이블 트라이셉스 푸시다운 3세트(40kg×10회)"
      })
    ];
    const mixedSummary = summarizeExerciseHistory(
      extractExerciseHistory(mixedLogs, "케이블 트라이셉스 푸시다운")
    );
    expect(mixedSummary.bestWeight).toBe(40);
    expect(mixedSummary.bestWeightUnit).toBe("kg");
    expect(mixedSummary.weightDelta).toBeNull();

    // Bodyweight only
    const bwLogs: WorkoutLog[] = [
      makeWeightLog({
        id: "b1",
        date: "2026-12-10",
        memo: "사이드 플랭크 3세트(30초)"
      }),
      makeWeightLog({
        id: "b2",
        date: "2026-12-14",
        memo: "사이드 플랭크 3세트(40초)"
      })
    ];
    const bwSummary = summarizeExerciseHistory(
      extractExerciseHistory(bwLogs, "사이드 플랭크")
    );
    expect(bwSummary.latest?.reps).toBe(40);
    expect(bwSummary.bestWeight).toBeNull();
    expect(bwSummary.bestWeightUnit).toBeNull();
    expect(bwSummary.weightDelta).toBeNull();
  });

  it("extracts history cleanly from real buildWeightWorkoutLog output", () => {
    const routine = createDefaultWeightRoutines()[0];
    const setsByExerciseId = buildInitialSetsForRoutine(routine);
    setsByExerciseId[routine.exercises[0].id] = setsByExerciseId[
      routine.exercises[0].id
    ].map(() => ({ weightKg: "55", reps: "9", done: true }));

    const { log } = buildWeightWorkoutLog({
      routine,
      setsByExerciseId,
      cardioDone: true,
      cardioElapsedSec: 900,
      elapsedSec: 2100,
      now: new Date("2026-12-28T09:00:00Z")
    });

    const history = extractExerciseHistory([log], routine.exercises[0].name);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      sets: 4,
      weight: 55,
      weightUnit: "kg",
      reps: 9,
      repUnit: "reps"
    });
  });
});
