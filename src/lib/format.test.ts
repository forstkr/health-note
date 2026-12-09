import { describe, expect, it } from "vitest";
import {
  calculateStreak,
  formatDurationKo,
  getPeriodLogs,
  getRoutineLevelStats,
  normalizeLog,
  normalizeRoutine,
  parseBackupJson,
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
  });

  it("computes time-weighted average and max level accurately", () => {
    const stats = getRoutineLevelStats([
      { level: 6, minutes: 0, seconds: 30 },
      { level: 10, minutes: 1, seconds: 30 }
    ]);
    // (6 * 30 + 10 * 90) / 120 = 1080 / 120 = 9.0
    expect(stats).toEqual({ avgLevel: 9, maxLevel: 10 });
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
    // 2026-12-08 is Tuesday -> week is Mon 2026-12-07 to Sun 2026-12-13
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

  it("normalizes logs and routines to match Firestore security rule bounds", () => {
    const log = normalizeLog({
      id: "log_abc",
      date: "2026-12-08",
      category: "invalid_cat",
      title: "   ",
      durationSec: 0,
      avgLevel: 99,
      maxLevel: -3,
      memo: "  메모  "
    });
    expect(log).not.toBeNull();
    expect(log!.category).toBe("etc");
    expect(log!.title).toBe("기타");
    expect(log!.durationSec).toBe(60);
    expect(log!.avgLevel).toBe(20);
    expect(log!.maxLevel).toBe(1);
    expect(log!.memo).toBe("메모");

    const routine = normalizeRoutine({
      id: "r_1",
      name: "테스트",
      blocks: [{ level: 25, minutes: 0, seconds: 0 }]
    });
    expect(routine).not.toBeNull();
    expect(routine!.blocks[0]).toEqual({ level: 20, minutes: 0, seconds: 10 });
  });

  it("parses backup JSON payload and formats Korean durations", () => {
    const parsed = parseBackupJson(
      JSON.stringify({
        version: 1,
        logs: [{ id: "l1", date: "2026-12-08", category: "running", title: "5K", durationSec: 1710 }],
        routines: [{ id: "r1", name: "스프린트", blocks: [{ level: 12, minutes: 1, seconds: 0 }] }]
      })
    );
    expect(parsed.logs).toHaveLength(1);
    expect(parsed.routines).toHaveLength(1);
    expect(formatDurationKo(1710)).toBe("28분 30초");
    expect(formatDurationKo(3660)).toBe("1시간 1분");
  });
});
