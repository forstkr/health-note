import type { RoutineBlock } from "../types/workout";
import { getBlockMs } from "./format";

export const TIMER_PERSIST_KEY = "stairmaster_timer_state_v1";

export interface TimerMetricsState {
  currentBlockIndex: number;
  blockRemainingMs: number;
  sessionElapsedMs: number;
  sessionLevelWeightedSum: number;
  sessionMaxLevel: number;
}

export interface AdvanceTimerResult extends TimerMetricsState {
  didTransition: boolean;
  didComplete: boolean;
  consumedMs: number;
}

export interface PersistedTimerState extends TimerMetricsState {
  uid: string;
  routineId: string;
  routineName: string;
  blocks: RoutineBlock[];
  status: "running" | "paused";
  savedAtMs: number;
}

/**
 * Pure function that advances timer state by `deltaMs`, tracking exact per-block
 * elapsed time, weighted level sum, and peak level across any number of block transitions.
 */
export function advanceTimerState(
  blocks: RoutineBlock[],
  state: TimerMetricsState,
  deltaMs: number
): AdvanceTimerResult {
  let currentBlockIndex = state.currentBlockIndex;
  let blockRemainingMs = state.blockRemainingMs;
  let sessionElapsedMs = state.sessionElapsedMs;
  let sessionLevelWeightedSum = state.sessionLevelWeightedSum;
  let sessionMaxLevel = state.sessionMaxLevel;

  let remainingDt = Math.max(0, deltaMs);
  let consumedMs = 0;
  let didTransition = false;
  let didComplete = false;

  if (!blocks || blocks.length === 0) {
    return {
      currentBlockIndex: 0,
      blockRemainingMs: 0,
      sessionElapsedMs,
      sessionLevelWeightedSum,
      sessionMaxLevel,
      didTransition: false,
      didComplete: true,
      consumedMs: 0
    };
  }

  while (remainingDt > 0) {
    const currentBlock = blocks[currentBlockIndex];
    if (!currentBlock) {
      blockRemainingMs = 0;
      didComplete = true;
      break;
    }

    const currentLevel = Number(currentBlock.level) || 1;
    if (remainingDt < blockRemainingMs) {
      sessionElapsedMs += remainingDt;
      sessionLevelWeightedSum += currentLevel * remainingDt;
      if (currentLevel > sessionMaxLevel) sessionMaxLevel = currentLevel;
      blockRemainingMs -= remainingDt;
      consumedMs += remainingDt;
      remainingDt = 0;
    } else {
      const consumed = Math.max(0, blockRemainingMs);
      sessionElapsedMs += consumed;
      sessionLevelWeightedSum += currentLevel * consumed;
      if (currentLevel > sessionMaxLevel) sessionMaxLevel = currentLevel;
      consumedMs += consumed;
      remainingDt -= consumed;

      if (currentBlockIndex < blocks.length - 1) {
        currentBlockIndex += 1;
        blockRemainingMs = getBlockMs(blocks[currentBlockIndex]);
        didTransition = true;
      } else {
        blockRemainingMs = 0;
        didComplete = true;
        remainingDt = 0;
      }
    }
  }

  return {
    currentBlockIndex,
    blockRemainingMs,
    sessionElapsedMs,
    sessionLevelWeightedSum,
    sessionMaxLevel,
    didTransition,
    didComplete,
    consumedMs
  };
}

export function savePersistedTimerState(state: PersistedTimerState): void {
  try {
    localStorage.setItem(TIMER_PERSIST_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearPersistedTimerState(): void {
  try {
    localStorage.removeItem(TIMER_PERSIST_KEY);
  } catch {
    // Ignore errors
  }
}

export function loadPersistedTimerState(uid: string): PersistedTimerState | null {
  try {
    const raw = localStorage.getItem(TIMER_PERSIST_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;

    if (obj.uid !== uid) return null;
    if (obj.status !== "running" && obj.status !== "paused") return null;
    if (!Array.isArray(obj.blocks) || obj.blocks.length === 0) return null;
    if (typeof obj.routineId !== "string" || !obj.routineId) return null;
    if (typeof obj.savedAtMs !== "number" || !Number.isFinite(obj.savedAtMs)) return null;

    const currentBlockIndex = Math.max(
      0,
      Math.min(obj.blocks.length - 1, Math.floor(Number(obj.currentBlockIndex) || 0))
    );
    const blockRemainingMs = Math.max(0, Number(obj.blockRemainingMs) || 0);
    const sessionElapsedMs = Math.max(0, Number(obj.sessionElapsedMs) || 0);
    const sessionLevelWeightedSum = Math.max(0, Number(obj.sessionLevelWeightedSum) || 0);
    const sessionMaxLevel = Math.max(0, Number(obj.sessionMaxLevel) || 0);

    return {
      uid,
      routineId: obj.routineId,
      routineName:
        typeof obj.routineName === "string" && obj.routineName.trim()
          ? obj.routineName.trim()
          : "천국의계단 인터벌",
      blocks: obj.blocks as RoutineBlock[],
      status: obj.status,
      currentBlockIndex,
      blockRemainingMs,
      savedAtMs: obj.savedAtMs,
      sessionElapsedMs,
      sessionLevelWeightedSum,
      sessionMaxLevel
    };
  } catch {
    return null;
  }
}
