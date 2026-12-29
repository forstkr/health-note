import { afterEach, describe, expect, it } from "vitest";
import {
  computeBodyWeightTrend,
  formatBodyWeightPromptSummary,
  formatWeightDelta,
  getRecentBodyWeights,
  normalizeBodyWeightEntry,
  sortBodyWeightsAsc,
  type BodyWeightEntry
} from "./bodyWeight";
import { loadLocalBodyWeights, saveLocalBodyWeights } from "./bodyWeightRepo";

describe("bodyWeight domain helpers", () => {
  it("normalizes valid entries, clamps weightKg to 20-300 rounded to 1 decimal, and bounds updatedAt", () => {
    const valid = normalizeBodyWeightEntry({
      date: "2026-12-29",
      weightKg: 67.46,
      updatedAt: "  2026-12-29T08:00:00.000Z  "
    });
    expect(valid).toEqual({
      date: "2026-12-29",
      weightKg: 67.5,
      updatedAt: "2026-12-29T08:00:00.000Z"
    });

    const fromStr = normalizeBodyWeightEntry({
      date: "2026-12-28",
      weightKg: "68.24"
    });
    expect(fromStr).not.toBeNull();
    expect(fromStr!.weightKg).toBe(68.2);
    expect(fromStr!.updatedAt.length).toBeGreaterThan(0);
    expect(fromStr!.updatedAt.length).toBeLessThanOrEqual(50);

    const tooLow = normalizeBodyWeightEntry({
      date: "2026-12-20",
      weightKg: 12.3
    });
    expect(tooLow?.weightKg).toBe(20);

    const tooHigh = normalizeBodyWeightEntry({
      date: "2026-12-21",
      weightKg: 450.9
    });
    expect(tooHigh?.weightKg).toBe(300);

    const longUpdatedAt = normalizeBodyWeightEntry({
      date: "2026-12-22",
      weightKg: 65,
      updatedAt: "x".repeat(80)
    });
    expect(longUpdatedAt?.updatedAt.length).toBe(50);
  });

  it("rejects invalid dates, missing or non-numeric weights, and malformed objects", () => {
    expect(normalizeBodyWeightEntry(null)).toBeNull();
    expect(normalizeBodyWeightEntry("67.5")).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-13-01", weightKg: 65 })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-02-30", weightKg: 65 })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "26-12-29", weightKg: 65 })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-12-29", weightKg: "" })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-12-29", weightKg: "abc" })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-12-29", weightKg: NaN })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-12-29", weightKg: Infinity })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-12-29", weightKg: true })).toBeNull();
    expect(normalizeBodyWeightEntry({ date: "2026-12-29" })).toBeNull();
  });

  it("sorts entries ascending by date without mutating the source array", () => {
    const input: BodyWeightEntry[] = [
      { date: "2026-12-29", weightKg: 67.4, updatedAt: "2026-12-29T08:00:00Z" },
      { date: "2026-12-20", weightKg: 68.5, updatedAt: "2026-12-20T08:00:00Z" },
      { date: "2026-12-25", weightKg: 67.9, updatedAt: "2026-12-25T08:00:00Z" }
    ];
    const sorted = sortBodyWeightsAsc(input);

    expect(sorted.map((e) => e.date)).toEqual([
      "2026-12-20",
      "2026-12-25",
      "2026-12-29"
    ]);
    expect(input[0].date).toBe("2026-12-29");
  });

  it("slices the most recent N entries in ascending order (default 14)", () => {
    const entries: BodyWeightEntry[] = Array.from({ length: 20 }, (_, i) => {
      const day = String(i + 1).padStart(2, "0");
      return {
        date: `2026-12-${day}`,
        weightKg: Number((70 - i * 0.1).toFixed(1)),
        updatedAt: `2026-12-${day}T08:00:00Z`
      };
    }).reverse();

    const recentDefault = getRecentBodyWeights(entries);
    expect(recentDefault).toHaveLength(14);
    expect(recentDefault[0].date).toBe("2026-12-07");
    expect(recentDefault[13].date).toBe("2026-12-20");

    expect(getRecentBodyWeights(entries, 3).map((e) => e.date)).toEqual([
      "2026-12-18",
      "2026-12-19",
      "2026-12-20"
    ]);
    expect(getRecentBodyWeights(entries, 0)).toEqual([]);
    expect(getRecentBodyWeights([])).toEqual([]);
  });

  it("computes body weight trend for empty, single, multi-entry, and flat lists", () => {
    expect(computeBodyWeightTrend([])).toEqual({
      latest: null,
      previous: null,
      deltaFromPrev: null,
      deltaFromFirst: null,
      minKg: null,
      maxKg: null
    });

    const single: BodyWeightEntry[] = [
      { date: "2026-12-29", weightKg: 67.4, updatedAt: "2026-12-29T08:00:00Z" }
    ];
    expect(computeBodyWeightTrend(single)).toEqual({
      latest: single[0],
      previous: null,
      deltaFromPrev: null,
      deltaFromFirst: null,
      minKg: 67.4,
      maxKg: 67.4
    });

    const multi: BodyWeightEntry[] = [
      { date: "2026-12-29", weightKg: 67.4, updatedAt: "2026-12-29T08:00:00Z" },
      { date: "2026-12-22", weightKg: 68.5, updatedAt: "2026-12-22T08:00:00Z" },
      { date: "2026-12-27", weightKg: 67.8, updatedAt: "2026-12-27T08:00:00Z" },
      { date: "2026-12-25", weightKg: 69.1, updatedAt: "2026-12-25T08:00:00Z" }
    ];
    const trend = computeBodyWeightTrend(multi);
    expect(trend.latest?.date).toBe("2026-12-29");
    expect(trend.previous?.date).toBe("2026-12-27");
    expect(trend.deltaFromPrev).toBe(-0.4);
    expect(trend.deltaFromFirst).toBe(-1.1);
    expect(trend.minKg).toBe(67.4);
    expect(trend.maxKg).toBe(69.1);

    const flat: BodyWeightEntry[] = [
      { date: "2026-12-28", weightKg: 67.4, updatedAt: "2026-12-28T08:00:00Z" },
      { date: "2026-12-29", weightKg: 67.4, updatedAt: "2026-12-29T08:00:00Z" }
    ];
    const flatTrend = computeBodyWeightTrend(flat);
    expect(Object.is(flatTrend.deltaFromPrev, 0)).toBe(true);
    expect(Object.is(flatTrend.deltaFromFirst, 0)).toBe(true);
  });

  it("formats signed weight deltas and AI prompt summary lines accurately", () => {
    expect(formatWeightDelta(-0.4)).toBe("-0.4kg");
    expect(formatWeightDelta(0.35)).toBe("+0.4kg");
    expect(formatWeightDelta(0)).toBe("0.0kg");
    expect(formatWeightDelta(-0.01)).toBe("0.0kg");

    expect(formatBodyWeightPromptSummary([])).toBeNull();

    const entries: BodyWeightEntry[] = [
      { date: "2026-12-20", weightKg: 68.5, updatedAt: "2026-12-20T08:00:00Z" },
      { date: "2026-12-27", weightKg: 67.8, updatedAt: "2026-12-27T08:00:00Z" },
      { date: "2026-12-29", weightKg: 67.4, updatedAt: "2026-12-29T08:00:00Z" }
    ];

    const summary = formatBodyWeightPromptSummary(entries, "2026-12-29");
    expect(summary).toContain("67.4kg");
    expect(summary).toContain("-0.4kg");
    expect(summary).toContain("-1.1kg");

    // Respects referenceDate cutoff for historical dates
    const singleOnPastDate = formatBodyWeightPromptSummary(entries, "2026-12-20");
    expect(singleOnPastDate).toBe("최근 체중 기록: 68.5kg (12/20)");

    expect(formatBodyWeightPromptSummary(entries, "2026-12-10")).toBeNull();
  });
});

describe("bodyWeightRepo localStorage mirror", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it("persists, reloads, deduplicates, and sorts entries in localStorage", () => {
    const store = new Map<string, string>();
    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() {
          return store.size;
        }
      }
    };

    const entries: BodyWeightEntry[] = [
      { date: "2026-12-29", weightKg: 67.4, updatedAt: "2026-12-29T09:00:00Z" },
      { date: "2026-12-27", weightKg: 67.8, updatedAt: "2026-12-27T08:00:00Z" },
      { date: "2026-12-29", weightKg: 67.2, updatedAt: "2026-12-29T08:00:00Z" }
    ];

    saveLocalBodyWeights("uid_test", entries);
    expect(store.has("health_note_body_weights_v1_uid_test")).toBe(true);

    const loaded = loadLocalBodyWeights("uid_test");
    expect(loaded).toEqual([
      { date: "2026-12-27", weightKg: 67.8, updatedAt: "2026-12-27T08:00:00Z" },
      { date: "2026-12-29", weightKg: 67.4, updatedAt: "2026-12-29T09:00:00Z" }
    ]);
  });
});
