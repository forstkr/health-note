import { describe, expect, it } from "vitest";
import {
  buildInitialSetsForRoutine,
  buildWeightLogFromSession,
  buildWeightUnitsForRoutine,
  buildWeightWorkoutLog,
  computeAdjustedCardioRemainingMs,
  createDefaultWeightRoutines,
  DEFAULT_MINI_CARDIO_MINUTES,
  deriveCardioTimerStatus,
  evaluateWeightAutoComplete,
  formatMiniCardioTitle,
  getNextRotationRoutineId,
  normalizeWeightRoutine,
  reconcileWeightSessionWithRoutine,
  stepCardioMetricValue,
  WEIGHT_AUTO_COMPLETE_IDLE_MS
} from "../constants/weightPresets";
import {
  clearActiveWeightSession,
  hasAnyActiveWeightSession,
  loadActiveTab,
  loadGlobalWeightUnit,
  loadManualMiniMode,
  saveActiveTab,
  saveActiveWeightSession,
  saveGlobalWeightUnit,
  saveManualMiniMode
} from "./weightRepo";

describe("weightPresets", () => {
  it("provides the user's 4-day routine with expected exercises, sets, rest times, and cardio", () => {
    const routines = createDefaultWeightRoutines();
    expect(routines).toHaveLength(4);

    // Day 1: 4 weight exercises (13 sets) + 15m cardio
    expect(routines[0].name).toContain("Day 1");
    expect(routines[0].exercises).toHaveLength(4);
    expect(routines[0].exercises.reduce((sum, ex) => sum + ex.sets, 0)).toBe(13);
    expect(routines[0].cardio?.minutes).toBe(15);

    // Day 2: 5 exercises including core (15 sets) + 13m cardio
    expect(routines[1].name).toContain("Day 2");
    expect(routines[1].exercises).toHaveLength(5);
    expect(routines[1].exercises.reduce((sum, ex) => sum + ex.sets, 0)).toBe(15);
    expect(routines[1].cardio?.minutes).toBe(13);

    // Day 3: 5 exercises (13 sets) + 15m cardio
    expect(routines[2].name).toContain("Day 3");
    expect(routines[2].exercises).toHaveLength(5);
    expect(routines[2].exercises.reduce((sum, ex) => sum + ex.sets, 0)).toBe(13);
    expect(routines[2].cardio?.minutes).toBe(15);

    // Day 4: 3 core exercises (side plank in seconds) + 35m cardio
    expect(routines[3].name).toContain("Day 4");
    expect(routines[3].exercises).toHaveLength(3);
    expect(routines[3].exercises[2].unit).toBe("sec");
    expect(routines[3].exercises[2].restSec).toBe(30);
    expect(routines[3].cardio?.minutes).toBe(35);

    // Ensure no unnecessary knee-tip text leaked into routine definitions
    const serialized = JSON.stringify(routines);
    expect(serialized).not.toContain("왼무릎");
  });

  it("normalizes weight routines and clamps out-of-range values", () => {
    const normalized = normalizeWeightRoutine({
      id: "custom_1",
      name: "  커스텀 루틴  ",
      order: 2,
      exercises: [
        {
          id: "e1",
          name: "체스트 프레스",
          sets: 99,
          targetReps: "8-10회",
          restSec: 5,
          unit: "reps"
        }
      ],
      cardio: { name: "일립티컬", minutes: 500 }
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.name).toBe("커스텀 루틴");
    expect(normalized?.exercises[0].sets).toBe(12);
    expect(normalized?.exercises[0].restSec).toBe(10);
    expect(normalized?.cardio?.minutes).toBe(180);
  });

  it("pre-fills initial sets from previous session lastSets", () => {
    const routine = createDefaultWeightRoutines()[0];
    routine.exercises[0].lastSets = [
      { weightKg: 40, reps: 10 },
      { weightKg: 45, reps: 9 }
    ];

    const setsMap = buildInitialSetsForRoutine(routine);
    const chestRows = setsMap[routine.exercises[0].id];
    expect(chestRows).toHaveLength(4);
    expect(chestRows[0]).toEqual({ weightKg: "40", reps: "10", done: false });
    expect(chestRows[1]).toEqual({ weightKg: "45", reps: "9", done: false });
    // Remaining sets inherit the last saved set weight/reps
    expect(chestRows[2]).toEqual({ weightKg: "45", reps: "9", done: false });
  });

  it("builds a weight WorkoutLog and persists entered weights/reps to updatedRoutine.lastSets", () => {
    const routine = createDefaultWeightRoutines()[0];
    const setsByExerciseId = buildInitialSetsForRoutine(routine);

    // Complete all sets of first exercise at 45kg x 10
    setsByExerciseId[routine.exercises[0].id] = setsByExerciseId[
      routine.exercises[0].id
    ].map(() => ({
      weightKg: "45",
      reps: "10",
      done: true
    }));

    const { log, updatedRoutine } = buildWeightWorkoutLog({
      routine,
      setsByExerciseId,
      cardioDone: true,
      cardioElapsedSec: 900,
      elapsedSec: 2700,
      now: new Date("2026-12-28T01:00:00Z")
    });

    expect(log.category).toBe("weight");
    expect(log.title).toBe(routine.name);
    expect(log.durationSec).toBe(2700);
    expect(log.memo).toContain("체스트 프레스 머신 4세트(45kg×10회)");
    expect(log.memo).toContain("평지 빠른 걷기 / 일립티컬 15분");
    expect(log.memo.length).toBeLessThanOrEqual(400);
    expect(updatedRoutine.exercises[0].lastSets?.[0]).toEqual({
      weightKg: 45,
      reps: 10
    });
  });

  it("supports lb weight unit per exercise in normalization and workout logs", () => {
    const normalized = normalizeWeightRoutine({
      id: "lb_routine",
      name: "케이블 루틴",
      order: 0,
      exercises: [
        {
          id: "ex_lb",
          name: "케이블 트라이셉스 푸시다운",
          sets: 3,
          targetReps: "12-15회",
          restSec: 60,
          unit: "reps",
          weightUnit: "lb"
        }
      ],
      cardio: null
    });

    expect(normalized?.exercises[0].weightUnit).toBe("lb");
    if (!normalized) return;

    const setsByExerciseId = buildInitialSetsForRoutine(normalized);
    setsByExerciseId.ex_lb = setsByExerciseId.ex_lb.map(() => ({
      weightKg: "80",
      reps: "12",
      done: true
    }));

    const { log, updatedRoutine } = buildWeightWorkoutLog({
      routine: normalized,
      setsByExerciseId,
      weightUnitByExerciseId: { ex_lb: "lb" },
      cardioDone: false,
      cardioElapsedSec: 0,
      elapsedSec: 1200,
      now: new Date("2026-12-28T05:00:00Z")
    });

    expect(log.memo).toContain("케이블 트라이셉스 푸시다운 3세트(80lb×12회)");
    expect(updatedRoutine.exercises[0].weightUnit).toBe("lb");
    expect(updatedRoutine.exercises[0].lastSets?.[0]).toEqual({
      weightKg: 80,
      reps: 12
    });
  });

  it("clamps explicit 0 sets/restSec to minimums while keeping fallback for missing values", () => {
    const normalized = normalizeWeightRoutine({
      id: "zero_test",
      name: "제로 테스트",
      order: 0,
      exercises: [
        {
          id: "ex_zero",
          name: "푸시업",
          sets: 0,
          targetReps: "10회",
          restSec: 0,
          unit: "reps"
        },
        {
          id: "ex_missing",
          name: "풀업",
          targetReps: "8회",
          unit: "reps"
        }
      ],
      cardio: null
    });

    expect(normalized?.exercises[0].sets).toBe(1);
    expect(normalized?.exercises[0].restSec).toBe(10);
    expect(normalized?.exercises[1].sets).toBe(3);
    expect(normalized?.exercises[1].restSec).toBe(60);
  });

  it("preserves manually added idle sets on unit toggle and resizes only when planned sets change", () => {
    const routine = createDefaultWeightRoutines()[0];
    const ex0 = routine.exercises[0]; // planned sets = 4
    const initialSets = buildInitialSetsForRoutine(routine);
    const sessionWithExtraRow = {
      routineId: routine.id,
      startedAtMs: null,
      setsByExerciseId: {
        ...initialSets,
        [ex0.id]: [...initialSets[ex0.id], { weightKg: "50", reps: "8", done: false }]
      },
      weightUnitByExerciseId: buildWeightUnitsForRoutine(routine),
      restEndAtMs: null,
      restTotalSec: 0,
      restLabel: "",
      cardioRemainingMs: 15 * 60_000,
      cardioEndAtMs: null,
      cardioDone: false
    };

    const prevPlannedSets = Object.fromEntries(routine.exercises.map((e) => [e.id, e.sets]));

    // Toggling kg -> lb does not change planned ex.sets, so the manually added 5th row stays
    const routineWithLb = {
      ...routine,
      exercises: routine.exercises.map((e) =>
        e.id === ex0.id ? { ...e, weightUnit: "lb" as const } : e
      )
    };
    const afterUnitToggle = reconcileWeightSessionWithRoutine(
      sessionWithExtraRow,
      routineWithLb,
      {
        preserveIdleSetLength: false,
        prevPlannedSetsByExerciseId: prevPlannedSets
      }
    );
    expect(afterUnitToggle.setsByExerciseId[ex0.id]).toHaveLength(5);

    // Editing planned sets in routine modal (4 -> 6) resizes that exercise to 6 rows
    const routineWithMoreSets = {
      ...routine,
      exercises: routine.exercises.map((e) => (e.id === ex0.id ? { ...e, sets: 6 } : e))
    };
    const afterModalEdit = reconcileWeightSessionWithRoutine(
      sessionWithExtraRow,
      routineWithMoreSets,
      {
        preserveIdleSetLength: false,
        prevPlannedSetsByExerciseId: prevPlannedSets
      }
    );
    expect(afterModalEdit.setsByExerciseId[ex0.id]).toHaveLength(6);
  });

  it("supports optional incline (%) and speed (km/h) on finisher cardio and saves them to log and routine", () => {
    const normalized = normalizeWeightRoutine({
      id: "cardio_metrics_routine",
      name: "유산소 설정 테스트",
      order: 0,
      exercises: [
        {
          id: "ex1",
          name: "체스트 프레스 머신",
          sets: 3,
          targetReps: "10회",
          restSec: 60,
          unit: "reps"
        }
      ],
      cardio: {
        name: "평지 빠른 걷기",
        minutes: 15,
        incline: 2,
        speed: 5.8
      }
    });

    expect(normalized?.cardio).toEqual({
      name: "평지 빠른 걷기",
      minutes: 15,
      incline: 2,
      speed: 5.8
    });
    if (!normalized) return;

    const setsByExerciseId = buildInitialSetsForRoutine(normalized);
    const { log, updatedRoutine } = buildWeightWorkoutLog({
      routine: normalized,
      setsByExerciseId,
      cardioDone: true,
      cardioElapsedSec: 900,
      cardioIncline: "3.5",
      cardioSpeed: "6.2",
      elapsedSec: 1500,
      now: new Date("2026-12-28T06:00:00Z")
    });

    expect(log.memo).toContain("평지 빠른 걷기 15분(경사 3.5% · 속도 6.2km/h)");
    expect(updatedRoutine.cardio).toEqual({
      name: "평지 빠른 걷기",
      minutes: 15,
      incline: 3.5,
      speed: 6.2
    });
  });

  it("steps incline/speed cleanly without float drift and clamps to 0-30", () => {
    expect(stepCardioMetricValue("", 0.5)).toBe(0.5);
    expect(stepCardioMetricValue("", -0.5)).toBe(0);
    expect(stepCardioMetricValue("5.8", 0.2)).toBe(6);
    expect(stepCardioMetricValue("12.5", 0.5)).toBe(13);
    expect(stepCardioMetricValue("29.8", 0.5)).toBe(30);
    expect(stepCardioMetricValue("0.2", -0.5)).toBe(0);
    expect(stepCardioMetricValue("invalid", 0.5)).toBe(0.5);
  });

  it("derives cardio timer status and formats mini mode title cleanly", () => {
    const plannedMs = 15 * 60_000;
    expect(
      deriveCardioTimerStatus({ running: false, done: false, remainingMs: plannedMs, plannedMs })
    ).toBe("idle");
    expect(
      deriveCardioTimerStatus({ running: true, done: false, remainingMs: 500_000, plannedMs })
    ).toBe("running");
    expect(
      deriveCardioTimerStatus({ running: false, done: false, remainingMs: 500_000, plannedMs })
    ).toBe("paused");
    expect(
      deriveCardioTimerStatus({ running: false, done: true, remainingMs: 0, plannedMs })
    ).toBe("completed");

    expect(formatMiniCardioTitle("평지 빠른 걷기 / 일립티컬", "Day 1")).toBe(
      "인클라인 런닝머신 · 평지 빠른 걷기 / 일립티컬"
    );
    expect(formatMiniCardioTitle("인클라인 런닝머신", "Day 1")).toBe("인클라인 런닝머신");
    expect(formatMiniCardioTitle(null, "상체 집중")).toBe("인클라인 런닝머신 · 상체 집중");
    expect(formatMiniCardioTitle(null, "")).toBe("인클라인 런닝머신");
  });

  it("supports 15-minute fallback treadmill mini mode when routine.cardio is null", () => {
    const base = createDefaultWeightRoutines()[0];
    const noCardioRoutine = { ...base, cardio: null };
    const initialSets = buildInitialSetsForRoutine(noCardioRoutine);

    // Legacy or idle session with 0ms remaining falls back to 15 minutes
    const idleReconciled = reconcileWeightSessionWithRoutine(
      {
        routineId: noCardioRoutine.id,
        startedAtMs: null,
        setsByExerciseId: initialSets,
        weightUnitByExerciseId: buildWeightUnitsForRoutine(noCardioRoutine),
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 0,
        cardioEndAtMs: null,
        cardioDone: false
      },
      noCardioRoutine
    );
    expect(idleReconciled.cardioRemainingMs).toBe(DEFAULT_MINI_CARDIO_MINUTES * 60_000);

    // Active/paused fallback mini-mode cardio state and metrics are preserved across reloads
    const activeReconciled = reconcileWeightSessionWithRoutine(
      {
        routineId: noCardioRoutine.id,
        startedAtMs: 1_700_000_000_000,
        setsByExerciseId: initialSets,
        weightUnitByExerciseId: buildWeightUnitsForRoutine(noCardioRoutine),
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 600_000,
        cardioEndAtMs: null,
        cardioDone: false,
        cardioIncline: "10",
        cardioSpeed: "5.5"
      },
      noCardioRoutine
    );
    expect(activeReconciled.cardioRemainingMs).toBe(600_000);
    expect(activeReconciled.cardioIncline).toBe("10");
    expect(activeReconciled.cardioSpeed).toBe("5.5");

    // Completing fallback mini-mode cardio logs it cleanly while keeping updatedRoutine.cardio null
    const { log, updatedRoutine } = buildWeightWorkoutLog({
      routine: noCardioRoutine,
      setsByExerciseId: initialSets,
      cardioDone: true,
      cardioElapsedSec: DEFAULT_MINI_CARDIO_MINUTES * 60,
      cardioIncline: "10",
      cardioSpeed: "5.5",
      elapsedSec: 900,
      now: new Date("2026-12-28T06:30:00Z")
    });
    expect(log.memo).toContain("인클라인 런닝머신 15분(경사 10% · 속도 5.5km/h)");
    expect(updatedRoutine.cardio).toBeNull();
  });

  it("adjusts cardio remaining time cleanly when changing target minutes in mini mode", () => {
    // Idle: changing 15m -> 25m sets full 25m countdown
    expect(
      computeAdjustedCardioRemainingMs({
        prevPlannedMinutes: 15,
        nextPlannedMinutes: 25,
        remainingMs: 15 * 60_000,
        running: false,
        done: false
      })
    ).toBe(25 * 60_000);

    // Running/paused mid-session (3m elapsed, 12m left): 15m -> 20m adds +5m (17m left)
    expect(
      computeAdjustedCardioRemainingMs({
        prevPlannedMinutes: 15,
        nextPlannedMinutes: 20,
        remainingMs: 12 * 60_000,
        running: true,
        done: false
      })
    ).toBe(17 * 60_000);

    // Running mid-session shortened below elapsed clamps safely to 1s instead of instant completion
    expect(
      computeAdjustedCardioRemainingMs({
        prevPlannedMinutes: 20,
        nextPlannedMinutes: 5,
        remainingMs: 10 * 60_000,
        running: true,
        done: false
      })
    ).toBe(1000);

    // Completed: setting a new target resets to full new duration
    expect(
      computeAdjustedCardioRemainingMs({
        prevPlannedMinutes: 15,
        nextPlannedMinutes: 10,
        remainingMs: 0,
        running: false,
        done: true
      })
    ).toBe(10 * 60_000);

    // Custom cardioMinutes is reflected in both routine update and workout log summary
    const routine = createDefaultWeightRoutines()[0];
    const initialSets = buildInitialSetsForRoutine(routine);
    const { log, updatedRoutine } = buildWeightWorkoutLog({
      routine,
      setsByExerciseId: initialSets,
      cardioDone: true,
      cardioElapsedSec: 25 * 60,
      cardioMinutes: 25,
      cardioIncline: "6",
      cardioSpeed: "5.5",
      elapsedSec: 1800,
      now: new Date("2026-12-28T07:00:00Z")
    });
    expect(log.memo).toContain("평지 빠른 걷기 / 일립티컬 25분(경사 6% · 속도 5.5km/h)");
    expect(updatedRoutine.cardio?.minutes).toBe(25);
  });

  it("evaluates auto-complete rules accurately for full completion, 30-min idle, active timers, and empty sessions", () => {
    const routine = createDefaultWeightRoutines()[0]; // has 15m cardio
    const baseSets = buildInitialSetsForRoutine(routine);
    const startMs = new Date("2026-12-28T10:00:00Z").getTime();

    // 1. Cardio done alone with 0 weight sets checked does NOT immediately auto-save
    const cardioOnlyDecision = evaluateWeightAutoComplete({
      routine,
      session: {
        routineId: routine.id,
        startedAtMs: startMs,
        lastActivityAtMs: startMs + 15 * 60_000,
        setsByExerciseId: baseSets,
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 0,
        cardioEndAtMs: null,
        cardioDone: true
      },
      nowMs: startMs + 15 * 60_000 + 5_000
    });
    expect(cardioOnlyDecision.action).toBe("none");

    // 2. All sets + cardio done -> immediate auto-save ("all_complete")
    const allDoneSets = Object.fromEntries(
      Object.entries(baseSets).map(([k, rows]) => [
        k,
        rows.map((r) => ({ ...r, weightKg: "40", reps: "10", done: true }))
      ])
    );
    const fullDecision = evaluateWeightAutoComplete({
      routine,
      session: {
        routineId: routine.id,
        startedAtMs: startMs,
        lastActivityAtMs: startMs + 45 * 60_000,
        setsByExerciseId: allDoneSets,
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 0,
        cardioEndAtMs: null,
        cardioDone: true
      },
      nowMs: startMs + 45 * 60_000
    });
    expect(fullDecision.action).toBe("save");
    if (fullDecision.action === "save") {
      expect(fullDecision.reason).toBe("all_complete");
    }

    // 3. Running cardio timer prevents idle timeout even if lastActivityAtMs was 35m ago
    const runningCardioDecision = evaluateWeightAutoComplete({
      routine,
      session: {
        routineId: routine.id,
        startedAtMs: startMs,
        lastActivityAtMs: startMs,
        setsByExerciseId: baseSets,
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 300_000,
        cardioEndAtMs: startMs + 40 * 60_000,
        cardioDone: false
      },
      nowMs: startMs + 35 * 60_000
    });
    expect(runningCardioDecision.action).toBe("none");

    // 4. Partial workout left idle >= 30 min (reopened next morning) -> auto-saves with original date & lastActivity duration
    const partialSets = {
      ...baseSets,
      [routine.exercises[0].id]: baseSets[routine.exercises[0].id].map((r) => ({
        ...r,
        weightKg: "45",
        reps: "10",
        done: true
      }))
    };
    const lastActMs = startMs + 25 * 60_000; // 25m workout
    const nextMorningMs = startMs + 14 * 3600_000; // 14 hours later
    const idleDecision = evaluateWeightAutoComplete({
      routine,
      session: {
        routineId: routine.id,
        startedAtMs: startMs,
        lastActivityAtMs: lastActMs,
        setsByExerciseId: partialSets,
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 15 * 60_000,
        cardioEndAtMs: null,
        cardioDone: false
      },
      nowMs: nextMorningMs
    });
    expect(idleDecision.action).toBe("save");
    if (idleDecision.action === "save") {
      expect(idleDecision.reason).toBe("idle_timeout");
      const { log } = buildWeightLogFromSession({
        routine,
        session: idleDecision.resolvedSession,
        nowMs: nextMorningMs,
        useLastActivityEnd: true
      });
      // Duration is 25 min (1500s), NOT 14 hours!
      expect(log.durationSec).toBe(25 * 60);
      expect(log.completedAt).toBe(new Date(lastActMs).toISOString());
    }

    // 5. Cardio timer finished while app was closed -> resolves cardioDone at cardioEndAtMs and saves on reopen
    const cardioFinishMs = startMs + 45 * 60_000;
    const closedCardioDecision = evaluateWeightAutoComplete({
      routine,
      session: {
        routineId: routine.id,
        startedAtMs: startMs,
        lastActivityAtMs: startMs + 30 * 60_000,
        setsByExerciseId: allDoneSets,
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 15 * 60_000,
        cardioEndAtMs: cardioFinishMs,
        cardioDone: false
      },
      nowMs: cardioFinishMs + 60 * 60_000
    });
    expect(closedCardioDecision.action).toBe("save");
    expect(closedCardioDecision.resolvedSession.cardioDone).toBe(true);
    expect(closedCardioDecision.resolvedSession.lastActivityAtMs).toBe(cardioFinishMs);

    // 6. Mid-workout break (45 min away in another app) does NOT prematurely reset or auto-save
    const midBreakDecision = evaluateWeightAutoComplete({
      routine,
      session: {
        routineId: routine.id,
        startedAtMs: startMs,
        lastActivityAtMs: lastActMs,
        setsByExerciseId: partialSets,
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 15 * 60_000,
        cardioEndAtMs: null,
        cardioDone: false
      },
      nowMs: lastActMs + 45 * 60_000
    });
    expect(midBreakDecision.action).toBe("none");

    // 7. Empty session (0 sets, 0 cardio) left idle >= 90 min -> discard_empty
    const emptyDecision = evaluateWeightAutoComplete({
      routine,
      session: {
        routineId: routine.id,
        startedAtMs: startMs,
        lastActivityAtMs: startMs,
        setsByExerciseId: baseSets,
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 15 * 60_000,
        cardioEndAtMs: null,
        cardioDone: false
      },
      nowMs: startMs + WEIGHT_AUTO_COMPLETE_IDLE_MS
    });
    expect(emptyDecision.action).toBe("discard_empty");
  });

  it("rotates to the next routine circularly (Day 1->2->3->4->1) and returns null for <=1 or unknown routines", () => {
    const routines = createDefaultWeightRoutines();

    // Sequential Day 1 -> 2 -> 3 -> 4
    expect(getNextRotationRoutineId(routines, routines[0].id)).toBe(routines[1].id);
    expect(getNextRotationRoutineId(routines, routines[1].id)).toBe(routines[2].id);
    expect(getNextRotationRoutineId(routines, routines[2].id)).toBe(routines[3].id);

    // Wrap-around Day 4 -> Day 1
    expect(getNextRotationRoutineId(routines, routines[3].id)).toBe(routines[0].id);

    // Single routine or empty list returns null
    expect(getNextRotationRoutineId([routines[0]], routines[0].id)).toBeNull();
    expect(getNextRotationRoutineId([], routines[0].id)).toBeNull();

    // Unknown completedRoutineId returns null
    expect(getNextRotationRoutineId(routines, "nonexistent_routine")).toBeNull();
  });

  it("detects active weight sessions and persists active tab and mini mode across reloads", () => {
    const store = new Map<string, string>();
    const mockStorage = {
      get length() {
        return store.size;
      },
      key(index: number) {
        return Array.from(store.keys())[index] ?? null;
      },
      getItem(key: string) {
        return store.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        store.set(key, String(value));
      },
      removeItem(key: string) {
        store.delete(key);
      },
      clear() {
        store.clear();
      }
    };

    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: mockStorage },
      configurable: true,
      writable: true
    });

    try {
      expect(hasAnyActiveWeightSession()).toBe(false);
      expect(loadActiveTab()).toBe("log");
      expect(loadManualMiniMode()).toBe(false);

      saveActiveTab("timer");
      saveManualMiniMode(true);
      expect(loadActiveTab()).toBe("timer");
      expect(loadManualMiniMode()).toBe(true);

      saveManualMiniMode(false);
      expect(loadManualMiniMode()).toBe(false);

      const routine = createDefaultWeightRoutines()[0];
      saveActiveWeightSession("uid_1", {
        routineId: routine.id,
        startedAtMs: 1_767_000_000_000,
        lastActivityAtMs: 1_767_000_060_000,
        setsByExerciseId: buildInitialSetsForRoutine(routine),
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: "",
        cardioRemainingMs: 15 * 60_000,
        cardioEndAtMs: null,
        cardioDone: false
      });
      expect(hasAnyActiveWeightSession()).toBe(true);

      expect(loadGlobalWeightUnit("uid_1")).toBe("kg");
      saveGlobalWeightUnit("uid_1", "lb");
      expect(loadGlobalWeightUnit("uid_1")).toBe("lb");
      expect(loadGlobalWeightUnit("uid_2")).toBe("kg");
      saveGlobalWeightUnit("uid_1", "kg");
      expect(loadGlobalWeightUnit("uid_1")).toBe("kg");

      clearActiveWeightSession("uid_1");
      expect(hasAnyActiveWeightSession()).toBe(false);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, "window", {
          value: prevWindow,
          configurable: true,
          writable: true
        });
      }
    }
  });
});
