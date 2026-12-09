import { describe, expect, it } from "vitest";
import { advanceTimerState } from "./timerEngine";
import type { RoutineBlock } from "../types/workout";

describe("advanceTimerState wall-clock fast-forward", () => {
  const blocks: RoutineBlock[] = [
    { level: 4, minutes: 0, seconds: 10 }, // 10_000ms
    { level: 8, minutes: 0, seconds: 20 }, // 20_000ms
    { level: 12, minutes: 0, seconds: 10 } // 10_000ms
  ];

  it("advances within the same block accurately", () => {
    const res = advanceTimerState(
      blocks,
      {
        currentBlockIndex: 0,
        blockRemainingMs: 10000,
        sessionElapsedMs: 0,
        sessionLevelWeightedSum: 0,
        sessionMaxLevel: 0
      },
      4000
    );

    expect(res.currentBlockIndex).toBe(0);
    expect(res.blockRemainingMs).toBe(6000);
    expect(res.sessionElapsedMs).toBe(4000);
    expect(res.sessionLevelWeightedSum).toBe(16000);
    expect(res.sessionMaxLevel).toBe(4);
    expect(res.didTransition).toBe(false);
    expect(res.didComplete).toBe(false);
  });

  it("fast-forwards across multiple blocks when app was closed", () => {
    // Starting with 6s left in block 0, app was closed for 28s:
    // 6s finishes block 0 (lv 4) -> 20s finishes block 1 (lv 8) -> 2s into block 2 (lv 12, 8s left)
    const res = advanceTimerState(
      blocks,
      {
        currentBlockIndex: 0,
        blockRemainingMs: 6000,
        sessionElapsedMs: 4000,
        sessionLevelWeightedSum: 16000,
        sessionMaxLevel: 4
      },
      28000
    );

    expect(res.currentBlockIndex).toBe(2);
    expect(res.blockRemainingMs).toBe(8000);
    expect(res.sessionElapsedMs).toBe(32000);
    // 10s*4 + 20s*8 + 2s*12 = 40 + 160 + 24 = 224 (*1000)
    expect(res.sessionLevelWeightedSum).toBe(224000);
    expect(res.sessionMaxLevel).toBe(12);
    expect(res.didTransition).toBe(true);
    expect(res.didComplete).toBe(false);
  });

  it("completes accurately when app was closed past total remaining duration", () => {
    // 8s left in final block 2, app closed for 60s
    const res = advanceTimerState(
      blocks,
      {
        currentBlockIndex: 2,
        blockRemainingMs: 8000,
        sessionElapsedMs: 32000,
        sessionLevelWeightedSum: 224000,
        sessionMaxLevel: 12
      },
      60000
    );

    expect(res.didComplete).toBe(true);
    expect(res.blockRemainingMs).toBe(0);
    expect(res.consumedMs).toBe(8000);
    expect(res.sessionElapsedMs).toBe(40000);
    // 224_000 + 8_000 * 12 = 320_000 -> avg = 320_000 / 40_000 = 8.0
    expect(res.sessionLevelWeightedSum / res.sessionElapsedMs).toBe(8);
  });
});
