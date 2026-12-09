import { useCallback, useEffect, useRef, useState } from "react";
import { audioEngine } from "../lib/audio";
import {
  clamp,
  generateLogId,
  getBlockMs,
  getRoutineTotalMs,
  normalizeLog,
  toLocalDateStr
} from "../lib/format";
import { wakeLockManager } from "../lib/wakeLock";
import type { Routine, TimerStatus, WorkoutLog } from "../types/workout";

export const PARTIAL_RESET_PROMPT_MS = 10000;

interface UseIntervalTimerOptions {
  routine: Routine;
  soundEnabled: boolean;
  onAutoCompleteLog: (entry: WorkoutLog) => Promise<void> | void;
}

export interface UseIntervalTimerResult {
  timerStatus: TimerStatus;
  currentBlockIndex: number;
  blockRemainingMs: number;
  sessionElapsedMs: number;
  sessionLogged: boolean;
  lastSavedLogId: string | null;
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  buildSessionLogDraft: (status: "completed" | "partial") => WorkoutLog | null;
  markSessionLogged: (logId: string) => void;
  clearLastSavedLogIdIfMatch: (logId: string) => void;
}

export function useIntervalTimer({
  routine,
  soundEnabled,
  onAutoCompleteLog
}: UseIntervalTimerOptions): UseIntervalTimerResult {
  const [timerStatus, setTimerStatus] = useState<TimerStatus>("idle");
  const [currentBlockIndex, setCurrentBlockIndex] = useState(0);
  const [blockRemainingMs, setBlockRemainingMs] = useState(() =>
    routine.blocks.length > 0 ? getBlockMs(routine.blocks[0]) : 0
  );
  const [sessionElapsedMs, setSessionElapsedMs] = useState(0);
  const [sessionLogged, setSessionLogged] = useState(false);
  const [lastSavedLogId, setLastSavedLogId] = useState<string | null>(null);

  // Refs for rAF precision loop
  const routineRef = useRef(routine);
  const soundEnabledRef = useRef(soundEnabled);
  const onAutoCompleteRef = useRef(onAutoCompleteLog);

  const statusRef = useRef<TimerStatus>("idle");
  const blockIdxRef = useRef(0);
  const remainingMsRef = useRef(blockRemainingMs);
  const lastTickRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const lastCountdownSecRef = useRef<number | null>(null);

  const elapsedMsRef = useRef(0);
  const weightedLevelSumRef = useRef(0);
  const maxLevelRef = useRef(0);
  const sessionLoggedRef = useRef(false);

  routineRef.current = routine;
  soundEnabledRef.current = soundEnabled;
  onAutoCompleteRef.current = onAutoCompleteLog;

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const resetSessionRefs = useCallback(() => {
    elapsedMsRef.current = 0;
    weightedLevelSumRef.current = 0;
    maxLevelRef.current = 0;
    sessionLoggedRef.current = false;
    setSessionElapsedMs(0);
    setSessionLogged(false);
    setLastSavedLogId(null);
  }, []);

  const buildSessionLogDraft = useCallback(
    (status: "completed" | "partial"): WorkoutLog | null => {
      const currentRoutine = routineRef.current;
      const blocks = currentRoutine?.blocks ?? [];
      const totalMs = getRoutineTotalMs(blocks);
      const plannedSec = Math.max(1, Math.round(totalMs / 1000));
      const elapsed = elapsedMsRef.current;
      const durationSec =
        status === "completed" ? plannedSec : Math.max(1, Math.round(elapsed / 1000));
      const completionRate =
        status === "completed"
          ? 100
          : clamp(Math.round((elapsed / Math.max(1, totalMs)) * 100), 1, 99);
      const fallbackLv = blocks[0] ? Number(blocks[0].level) || 1 : null;
      const avgLevel =
        elapsed > 0
          ? Math.round((weightedLevelSumRef.current / elapsed) * 10) / 10
          : fallbackLv;
      const maxLevel = maxLevelRef.current > 0 ? maxLevelRef.current : fallbackLv;
      const now = new Date();
      const nowIso = now.toISOString();

      return normalizeLog({
        id: generateLogId(),
        date: toLocalDateStr(now),
        completedAt: nowIso,
        category: "stair",
        title: currentRoutine ? currentRoutine.name : "천국의계단 인터벌",
        durationSec,
        plannedSec,
        completionRate,
        status,
        avgLevel,
        maxLevel,
        routineId: currentRoutine ? currentRoutine.id : null,
        memo: "",
        updatedAt: nowIso
      });
    },
    []
  );

  const resetTimer = useCallback(() => {
    stopLoop();
    statusRef.current = "idle";
    blockIdxRef.current = 0;
    lastCountdownSecRef.current = null;
    const firstMs =
      routineRef.current.blocks.length > 0 ? getBlockMs(routineRef.current.blocks[0]) : 0;
    remainingMsRef.current = firstMs;

    setTimerStatus("idle");
    setCurrentBlockIndex(0);
    setBlockRemainingMs(firstMs);
    resetSessionRefs();
    void wakeLockManager.release();
  }, [stopLoop, resetSessionRefs]);

  // Sync first block time whenever routine changes while idle
  useEffect(() => {
    if (statusRef.current === "idle") {
      const firstMs = routine.blocks.length > 0 ? getBlockMs(routine.blocks[0]) : 0;
      blockIdxRef.current = 0;
      remainingMsRef.current = firstMs;
      setCurrentBlockIndex(0);
      setBlockRemainingMs(firstMs);
    }
  }, [routine]);

  // Re-acquire wake lock when returning to foreground while running
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible" && statusRef.current === "running") {
        void wakeLockManager.request();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopLoop();
      void wakeLockManager.release();
    };
  }, [stopLoop]);

  const loop = useCallback(() => {
    if (statusRef.current !== "running") return;

    const now = performance.now();
    const dt = Math.max(0, now - lastTickRef.current);
    lastTickRef.current = now;

    const blocks = routineRef.current.blocks;
    let remainingDt = dt;
    let didTransition = false;
    let didComplete = false;

    while (remainingDt > 0) {
      const currentBlock = blocks[blockIdxRef.current];
      if (!currentBlock) {
        remainingMsRef.current = 0;
        statusRef.current = "completed";
        didComplete = true;
        break;
      }

      const currentLevel = Number(currentBlock.level) || 1;
      if (remainingDt < remainingMsRef.current) {
        elapsedMsRef.current += remainingDt;
        weightedLevelSumRef.current += currentLevel * remainingDt;
        if (currentLevel > maxLevelRef.current) maxLevelRef.current = currentLevel;
        remainingMsRef.current -= remainingDt;
        remainingDt = 0;
      } else {
        const consumed = Math.max(0, remainingMsRef.current);
        elapsedMsRef.current += consumed;
        weightedLevelSumRef.current += currentLevel * consumed;
        if (currentLevel > maxLevelRef.current) maxLevelRef.current = currentLevel;
        remainingDt -= consumed;

        if (blockIdxRef.current < blocks.length - 1) {
          blockIdxRef.current += 1;
          remainingMsRef.current = getBlockMs(blocks[blockIdxRef.current]);
          lastCountdownSecRef.current = null;
          didTransition = true;
        } else {
          remainingMsRef.current = 0;
          statusRef.current = "completed";
          didComplete = true;
          remainingDt = 0;
        }
      }
    }

    if (!didComplete && statusRef.current === "running") {
      const secLeft = Math.ceil(remainingMsRef.current / 1000);
      if (
        remainingMsRef.current > 0 &&
        secLeft >= 1 &&
        secLeft <= 3 &&
        secLeft !== lastCountdownSecRef.current
      ) {
        lastCountdownSecRef.current = secLeft;
        audioEngine.playBeep("countdown", soundEnabledRef.current);
      }
    }

    if (didComplete) {
      stopLoop();
      void wakeLockManager.release();
      audioEngine.playBeep("complete", soundEnabledRef.current);
      setTimerStatus("completed");
      setCurrentBlockIndex(blockIdxRef.current);
      setBlockRemainingMs(0);
      setSessionElapsedMs(elapsedMsRef.current);

      if (!sessionLoggedRef.current) {
        const entry = buildSessionLogDraft("completed");
        if (entry) {
          sessionLoggedRef.current = true;
          setSessionLogged(true);
          setLastSavedLogId(entry.id);
          void onAutoCompleteRef.current(entry);
        }
      }
      return;
    }

    if (didTransition) {
      audioEngine.playBeep("transition", soundEnabledRef.current);
    }

    setCurrentBlockIndex(blockIdxRef.current);
    setBlockRemainingMs(remainingMsRef.current);
    setSessionElapsedMs(elapsedMsRef.current);

    if (statusRef.current === "running") {
      rafIdRef.current = requestAnimationFrame(loop);
    }
  }, [stopLoop, buildSessionLogDraft]);

  const startTimer = useCallback(() => {
    audioEngine.unlock();
    const blocks = routineRef.current.blocks;
    if (!blocks || blocks.length === 0) return;

    if (statusRef.current === "completed") {
      blockIdxRef.current = 0;
      const firstMs = getBlockMs(blocks[0]);
      remainingMsRef.current = firstMs;
      lastCountdownSecRef.current = null;
      setCurrentBlockIndex(0);
      setBlockRemainingMs(firstMs);
      resetSessionRefs();
    }

    if (statusRef.current === "idle") {
      audioEngine.playBeep("transition", soundEnabledRef.current);
    }

    statusRef.current = "running";
    setTimerStatus("running");
    lastTickRef.current = performance.now();
    void wakeLockManager.request();
    rafIdRef.current = requestAnimationFrame(loop);
  }, [loop, resetSessionRefs]);

  const pauseTimer = useCallback(() => {
    if (statusRef.current !== "running") return;
    stopLoop();
    statusRef.current = "paused";
    setTimerStatus("paused");
    setSessionElapsedMs(elapsedMsRef.current);
    void wakeLockManager.release();
  }, [stopLoop]);

  const markSessionLogged = useCallback((logId: string) => {
    sessionLoggedRef.current = true;
    setSessionLogged(true);
    setLastSavedLogId(logId);
  }, []);

  const clearLastSavedLogIdIfMatch = useCallback((logId: string) => {
    setLastSavedLogId((prev) => (prev === logId ? null : prev));
  }, []);

  return {
    timerStatus,
    currentBlockIndex,
    blockRemainingMs,
    sessionElapsedMs,
    sessionLogged,
    lastSavedLogId,
    startTimer,
    pauseTimer,
    resetTimer,
    buildSessionLogDraft,
    markSessionLogged,
    clearLastSavedLogIdIfMatch
  };
}
