import { describe, expect, it } from "vitest";
import {
  buildExecutedLevelSegments,
  calculateStreak,
  formatDateKorean,
  formatDurationKo,
  formatLevelSequenceSummary,
  getPeriodLogs,
  getRoutineLevelStats,
  normalizeLog,
  normalizeRoutine,
  parseClampedInt,
  parseLevelSequenceInput,
  resolveLogLevelSegments,
  sanitizeIntegerInput,
  toLocalDateStr
} from "./format";
import type { WorkoutLog } from "../types/workout";

function makeLog(overrides: Partial<WorkoutLog>): WorkoutLog {
  return {
    id: "log_1",
    date: "2026-12-08",
    completedAt: "2026-12-08T10:00:00.000Z",
    category: "stair",
    title: "테스트 루틴",
    durationSec: 1200,
    plannedSec: 1200,
    completionRate: 100,
    status: "completed",
    avgLevel: 7.5,
    maxLevel: 12,
    routineId: "preset_euddeum_20",
    memo: "",
    updatedAt: "2026-12-08T10:00:00.000Z",
    ...overrides
  };
}

describe("format & workout analytics utilities", () => {
  it("formats local dates without UTC drift", () => {
    const d = new Date(2026, 11, 8, 0, 15, 0);
    expect(toLocalDateStr(d)).toBe("2026-12-08");
    expect(formatDateKorean("2026-12-09")).toBe("2026/12/09 (수)");
  });

  it("computes time-weighted average and max level accurately", () => {
    const stats = getRoutineLevelStats([
      { level: 6, minutes: 0, seconds: 30 },
      { level: 10, minutes: 1, seconds: 30 }
    ]);
    expect(stats).toEqual({ avgLevel: 9, maxLevel: 10 });
  });

  it("slices executed level segments for completed and partial stair sessions", () => {
    const blocks = [
      { level: 6, minutes: 2, seconds: 0 },
      { level: 10, minutes: 1, seconds: 0 },
      { level: 14, minutes: 2, seconds: 0 }
    ];
    expect(buildExecutedLevelSegments(blocks, 300)).toEqual([
      { level: 6, durationSec: 120 },
      { level: 10, durationSec: 60 },
      { level: 14, durationSec: 120 }
    ]);
    expect(buildExecutedLevelSegments(blocks, 150)).toEqual([
      { level: 6, durationSec: 120 },
      { level: 10, durationSec: 30 }
    ]);
  });

  it("parses manual level sequences, formats summaries, and reconstructs legacy logs via routineId", () => {
    const parsed = parseLevelSequenceInput("6, 8, 10, 12, 8", 600);
    expect(parsed.map((s) => s.level)).toEqual([6, 8, 10, 12, 8]);
    expect(parsed.reduce((sum, s) => sum + s.durationSec, 0)).toBe(600);
    expect(formatLevelSequenceSummary(parsed)).toBe("LV 6·8·10·12·8");

    const legacyLog = makeLog({ durationSec: 180, routineId: "r_1" });
    const resolved = resolveLogLevelSegments(legacyLog, [
      {
        id: "r_1",
        name: "테스트",
        order: 0,
        updatedAt: "2026-12-08T00:00:00.000Z",
        blocks: [
          { level: 5, minutes: 2, seconds: 0 },
          { level: 9, minutes: 2, seconds: 0 }
        ]
      }
    ]);
    expect(resolved).toEqual([
      { level: 5, durationSec: 120 },
      { level: 9, durationSec: 60 }
    ]);
  });

  it("calculates streak from today or keeps active streak from yesterday", () => {
    const dec8 = new Date(2026, 11, 8, 9, 0, 0);
    const logsToday = [
      makeLog({ id: "a", date: "2026-12-08" }),
      makeLog({ id: "b", date: "2026-12-07" }),
      makeLog({ id: "c", date: "2026-12-06" }),
      makeLog({ id: "d", date: "2026-12-04" })
    ];
    expect(calculateStreak(logsToday, dec8)).toBe(3);

    const logsUpToYesterday = [
      makeLog({ id: "b", date: "2026-12-07" }),
      makeLog({ id: "c", date: "2026-12-06" })
    ];
    expect(calculateStreak(logsUpToYesterday, dec8)).toBe(2);

    const brokenLogs = [makeLog({ id: "old", date: "2026-12-05" })];
    expect(calculateStreak(brokenLogs, dec8)).toBe(0);
  });

  it("filters weekly (Monday-Sunday) and monthly logs accurately", () => {
    const ref = new Date(2026, 11, 8, 12, 0, 0);
    const logs = [
      makeLog({ id: "sun_prev", date: "2026-12-06" }),
      makeLog({ id: "mon", date: "2026-12-07" }),
      makeLog({ id: "tue", date: "2026-12-08" }),
      makeLog({ id: "nov", date: "2026-11-30" })
    ];
    expect(getPeriodLogs(logs, "week", ref).map((l) => l.id)).toEqual(["mon", "tue"]);
    expect(getPeriodLogs(logs, "month", ref).map((l) => l.id)).toEqual([
      "sun_prev",
      "mon",
      "tue"
    ]);
  });

  it("normalizes logs and routines to match stair/weight categories and Firestore bounds", () => {
    const log = normalizeLog({
      id: "log_abc",
      date: "2026-12-08",
      category: "invalid_cat",
      title: "   ",
      durationSec: 0,
      avgLevel: 99,
      maxLevel: -3,
      levelSegments: [{ level: 25, durationSec: 90 }],
      memo: "  메모  "
    });
    expect(log).not.toBeNull();
    expect(log!.category).toBe("stair");
    expect(log!.title).toBe("천국의계단");
    expect(log!.durationSec).toBe(60);
    expect(log!.avgLevel).toBe(20);
    expect(log!.maxLevel).toBe(1);
    expect(log!.levelSegments).toEqual([{ level: 20, durationSec: 90 }]);
    expect(log!.memo).toBe("메모");

    const weightLog = normalizeLog({
      id: "log_w",
      date: "2026-12-08",
      category: "weight",
      title: "하체",
      durationSec: 2400
    });
    expect(weightLog!.category).toBe("weight");
    expect(weightLog!.levelSegments).toBeUndefined();

    const routine = normalizeRoutine({
      id: "r_1",
      name: "테스트",
      blocks: [{ level: 25, minutes: 0, seconds: 0 }]
    });
    expect(routine).not.toBeNull();
    expect(routine!.blocks[0]).toEqual({ level: 20, minutes: 0, seconds: 10 });
    expect(formatDurationKo(1710)).toBe("28분 30초");
    expect(formatDurationKo(3660)).toBe("1시간 1분");
  });

  it("sanitizes and clamps editable integer inputs cleanly across empty, zero, negative, and out-of-range values", () => {
    expect(sanitizeIntegerInput("")).toBe("");
    expect(sanitizeIntegerInput("90")).toBe("90");
    expect(sanitizeIntegerInput("-12abc.5")).toBe("125");

    // Empty / blank / non-numeric -> fallback
    expect(parseClampedInt("", 1, 12, 3)).toBe(3);
    expect(parseClampedInt("   ", 10, 300, 60)).toBe(60);
    expect(parseClampedInt("abc", 10, 300, 60)).toBe(60);
    expect(parseClampedInt(undefined, 1, 12, 3)).toBe(3);
    expect(parseClampedInt(NaN, 10, 300, 60)).toBe(60);

    // Explicit 0 clamps to min rather than jumping to fallback
    expect(parseClampedInt("0", 1, 12, 3)).toBe(1);
    expect(parseClampedInt(0, 10, 300, 60)).toBe(10);
    expect(parseClampedInt("0", 0, 180, 15)).toBe(0);

    // Multi-digit, decimal, negative, and over-max clamping
    expect(parseClampedInt("90", 10, 300, 60)).toBe(90);
    expect(parseClampedInt("5", 1, 12, 3)).toBe(5);
    expect(parseClampedInt("5", 10, 300, 60)).toBe(10);
    expect(parseClampedInt("500", 10, 300, 60)).toBe(300);
    expect(parseClampedInt("-5", 1, 12, 3)).toBe(1);
    expect(parseClampedInt("3.6", 1, 12, 3)).toBe(4);
  });

  it("preserves workout log memos up to 400 characters", () => {
    const longMemo = "가".repeat(380);
    const log = normalizeLog({
      id: "log_long_memo",
      date: "2026-12-08",
      category: "weight",
      title: "Day 1: 밀기",
      durationSec: 2400,
      memo: longMemo
    });
    expect(log?.memo).toHaveLength(380);

    const overMemo = "나".repeat(450);
    const capped = normalizeLog({
      id: "log_over_memo",
      date: "2026-12-08",
      category: "weight",
      title: "Day 1: 밀기",
      durationSec: 2400,
      memo: overMemo
    });
    expect(capped?.memo).toHaveLength(400);
  });
});
