import { useCallback, useEffect, useRef, useState } from "react";
import { audioEngine } from "../lib/audio";
import {
  buildExecutedLevelSegments,
  clamp,
  generateLogId,
  getBlockMs,
  getRoutineTotalMs,
  normalizeLog,
  toLocalDateStr
} from "../lib/format";
import {
  advanceTimerState,
  clearPersistedTimerState,
  loadPersistedTimerState,
  savePersistedTimerState
} from "../lib/timerEngine";
import { wakeLockManager } from "../lib/wakeLock";
import type { Routine, TimerStatus, WorkoutLog } from "../types/workout";

export const PARTIAL_RESET_PROMPT_MS = 10000;

interface UseIntervalTimerOptions {
  uid: string | null;
  routine: Routine;
  soundEnabled: boolean;
  onAutoCompleteLog: (entry: WorkoutLog) => Promise<void> | void;
  onRestoreNotice?: (msg: string) => void;
  onRestoreRoutineId?: (routineId: string) => void;
}

export interface UseIntervalTimerResult {
  effectiveRoutine: Routine;
  timerStatus: TimerStatus;
  currentBlockIndex: number;
  blockRemainingMs: number;
  sessionElapsedMs: number;
  sessionLogged: boolean;
  lastSavedLogId: string | null;
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  buildSessionLogDraft: (status: "completed" | "partial", completedAtDate?: Date) => WorkoutLog | null;
  markSessionLogged: (logId: string) => void;
  clearLastSavedLogIdIfMatch: (logId: string) => void;
}

export function useIntervalTimer({
  uid,
  routine,
  soundEnabled,
  onAutoCompleteLog,
  onRestoreNotice,
  onRestoreRoutineId
}: UseIntervalTimerOptions): UseIntervalTimerResult {
  const [restoredRoutine, setRestoredRoutine] = useState<Routine | null>(null);
  const [timerStatus, setTimerStatus] = useState<TimerStatus>("idle");
  const [currentBlockIndex, setCurrentBlockIndex] = useState(0);
  const [blockRemainingMs, setBlockRemainingMs] = useState(() =>
    routine.blocks.length > 0 ? getBlockMs(routine.blocks[0]) : 0
  );
  const [sessionElapsedMs, setSessionElapsedMs] = useState(0);
  const [sessionLogged, setSessionLogged] = useState(false);
  const [lastSavedLogId, setLastSavedLogId] = useState<string | null>(null);

  const effectiveRoutine = restoredRoutine ?? routine;

  // Refs for wall-clock rAF loop and persistence
  const uidRef = useRef(uid);
  const routineRef = useRef(effectiveRoutine);
  const propRoutineRef = useRef(routine);
  const soundEnabledRef = useRef(soundEnabled);
  const onAutoCompleteRef = useRef(onAutoCompleteLog);
  const onRestoreNoticeRef = useRef(onRestoreNotice);
  const onRestoreRoutineIdRef = useRef(onRestoreRoutineId);

  const statusRef = useRef<TimerStatus>("idle");
  const blockIdxRef = useRef(0);
  const remainingMsRef = useRef(blockRemainingMs);
  const lastTickRef = useRef(0); // Date.now() wall-clock ms
  const rafIdRef = useRef<number | null>(null);
  const lastCountdownSecRef = useRef<number | null>(null);

  const elapsedMsRef = useRef(0);
  const weightedLevelSumRef = useRef(0);
  const maxLevelRef = useRef(0);
  const sessionLoggedRef = useRef(false);
  const restoredForUidRef = useRef<string | null>(null);

  uidRef.current = uid;
  propRoutineRef.current = routine;
  routineRef.current = effectiveRoutine;
  soundEnabledRef.current = soundEnabled;
  onAutoCompleteRef.current = onAutoCompleteLog;
  onRestoreNoticeRef.current = onRestoreNotice;
  onRestoreRoutineIdRef.current = onRestoreRoutineId;

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const persistCurrentSnapshot = useCallback((status: "running" | "paused", nowMs: number) => {
    const activeUid = uidRef.current;
    const currentRoutine = routineRef.current;
    if (!activeUid || !currentRoutine || currentRoutine.blocks.length === 0) return;

    savePersistedTimerState({
      uid: activeUid,
      routineId: currentRoutine.id,
      routineName: currentRoutine.name,
      blocks: currentRoutine.blocks.map((b) => ({ ...b })),
      status,
      currentBlockIndex: blockIdxRef.current,
      blockRemainingMs: remainingMsRef.current,
      savedAtMs: nowMs,
      sessionElapsedMs: elapsedMsRef.current,
      sessionLevelWeightedSum: weightedLevelSumRef.current,
      sessionMaxLevel: maxLevelRef.current
    });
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
    (status: "completed" | "partial", completedAtDate: Date = new Date()): WorkoutLog | null => {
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
      const levelSegments = buildExecutedLevelSegments(blocks, durationSec);
      const completedIso = completedAtDate.toISOString();

      return normalizeLog({
        id: generateLogId(),
        date: toLocalDateStr(completedAtDate),
        completedAt: completedIso,
        category: "stair",
        title: currentRoutine ? currentRoutine.name : "천국의계단 인터벌",
        durationSec,
        plannedSec,
        completionRate,
        status,
        avgLevel,
        maxLevel,
        routineId: currentRoutine ? currentRoutine.id : null,
        levelSegments,
        memo: "",
        updatedAt: new Date().toISOString()
      });
    },
    []
  );

  const resetTimer = useCallback(() => {
    stopLoop();
    clearPersistedTimerState();
    setRestoredRoutine(null);
    routineRef.current = propRoutineRef.current;

    statusRef.current = "idle";
    blockIdxRef.current = 0;
    lastCountdownSecRef.current = null;
    const firstMs =
      propRoutineRef.current.blocks.length > 0
        ? getBlockMs(propRoutineRef.current.blocks[0])
        : 0;
    remainingMsRef.current = firstMs;

    setTimerStatus("idle");
    setCurrentBlockIndex(0);
    setBlockRemainingMs(firstMs);
    resetSessionRefs();
    void wakeLockManager.release();
  }, [stopLoop, resetSessionRefs]);

  const loop = useCallback(() => {
    if (statusRef.current !== "running") return;

    const now = Date.now();
    const dt = Math.max(0, now - lastTickRef.current);
    lastTickRef.current = now;

    const blocks = routineRef.current.blocks;
    const res = advanceTimerState(
      blocks,
      {
        currentBlockIndex: blockIdxRef.current,
        blockRemainingMs: remainingMsRef.current,
        sessionElapsedMs: elapsedMsRef.current,
        sessionLevelWeightedSum: weightedLevelSumRef.current,
        sessionMaxLevel: maxLevelRef.current
      },
      dt
    );

    blockIdxRef.current = res.currentBlockIndex;
    remainingMsRef.current = res.blockRemainingMs;
    elapsedMsRef.current = res.sessionElapsedMs;
    weightedLevelSumRef.current = res.sessionLevelWeightedSum;
    maxLevelRef.current = res.sessionMaxLevel;

    if (res.didTransition) {
      lastCountdownSecRef.current = null;
    }

    if (!res.didComplete && statusRef.current === "running") {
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

    if (res.didComplete) {
      stopLoop();
      clearPersistedTimerState();
      statusRef.current = "completed";
      void wakeLockManager.release();
      audioEngine.playBeep("complete", soundEnabledRef.current);
      setTimerStatus("completed");
      setCurrentBlockIndex(blockIdxRef.current);
      setBlockRemainingMs(0);
      setSessionElapsedMs(elapsedMsRef.current);

      if (!sessionLoggedRef.current) {
        const entry = buildSessionLogDraft("completed", new Date(now));
        if (entry) {
          sessionLoggedRef.current = true;
          setSessionLogged(true);
          setLastSavedLogId(entry.id);
          void onAutoCompleteRef.current(entry);
        }
      }
      return;
    }

    if (res.didTransition) {
      audioEngine.playBeep("transition", soundEnabledRef.current);
      persistCurrentSnapshot("running", now);
    }

    setCurrentBlockIndex(blockIdxRef.current);
    setBlockRemainingMs(remainingMsRef.current);
    setSessionElapsedMs(elapsedMsRef.current);

    if (statusRef.current === "running") {
      rafIdRef.current = requestAnimationFrame(loop);
    }
  }, [stopLoop, buildSessionLogDraft, persistCurrentSnapshot]);

  // Restore persisted timer when signed-in user loads the app
  useEffect(() => {
    if (!uid) {
      restoredForUidRef.current = null;
      return;
    }
    if (restoredForUidRef.current === uid) return;
    restoredForUidRef.current = uid;

    const persisted = loadPersistedTimerState(uid);
    if (!persisted) return;

    const snapshotRoutine: Routine = {
      id: persisted.routineId,
      name: persisted.routineName,
      blocks: persisted.blocks,
      order: 0,
      updatedAt: new Date(persisted.savedAtMs).toISOString()
    };

    setRestoredRoutine(snapshotRoutine);
    routineRef.current = snapshotRoutine;
    onRestoreRoutineIdRef.current?.(persisted.routineId);

    if (persisted.status === "paused") {
      statusRef.current = "paused";
      blockIdxRef.current = persisted.currentBlockIndex;
      remainingMsRef.current = persisted.blockRemainingMs;
      elapsedMsRef.current = persisted.sessionElapsedMs;
      weightedLevelSumRef.current = persisted.sessionLevelWeightedSum;
      maxLevelRef.current = persisted.sessionMaxLevel;
      sessionLoggedRef.current = false;

      setTimerStatus("paused");
      setCurrentBlockIndex(persisted.currentBlockIndex);
      setBlockRemainingMs(persisted.blockRemainingMs);
      setSessionElapsedMs(persisted.sessionElapsedMs);
      setSessionLogged(false);
      onRestoreNoticeRef.current?.("일시정지된 타이머를 복원했어요");
      return;
    }

    // Running: fast-forward by real wall-clock elapsed time while app was closed
    const now = Date.now();
    const offlineDeltaMs = Math.max(0, now - persisted.savedAtMs);
    const res = advanceTimerState(
      persisted.blocks,
      {
        currentBlockIndex: persisted.currentBlockIndex,
        blockRemainingMs: persisted.blockRemainingMs,
        sessionElapsedMs: persisted.sessionElapsedMs,
        sessionLevelWeightedSum: persisted.sessionLevelWeightedSum,
        sessionMaxLevel: persisted.sessionMaxLevel
      },
      offlineDeltaMs
    );

    blockIdxRef.current = res.currentBlockIndex;
    remainingMsRef.current = res.blockRemainingMs;
    elapsedMsRef.current = res.sessionElapsedMs;
    weightedLevelSumRef.current = res.sessionLevelWeightedSum;
    maxLevelRef.current = res.sessionMaxLevel;
    lastCountdownSecRef.current = null;

    if (res.didComplete) {
      clearPersistedTimerState();
      statusRef.current = "completed";
      setTimerStatus("completed");
      setCurrentBlockIndex(res.currentBlockIndex);
      setBlockRemainingMs(0);
      setSessionElapsedMs(res.sessionElapsedMs);

      const completedAt = new Date(persisted.savedAtMs + res.consumedMs);
      const entry = buildSessionLogDraft("completed", completedAt);
      if (entry) {
        sessionLoggedRef.current = true;
        setSessionLogged(true);
        setLastSavedLogId(entry.id);
        void onAutoCompleteRef.current(entry);
        onRestoreNoticeRef.current?.("앱이 꺼진 동안 운동이 완료되어 일지에 자동 기록되었어요");
      }
    } else {
      statusRef.current = "running";
      lastTickRef.current = now;
      setTimerStatus("running");
      setCurrentBlockIndex(res.currentBlockIndex);
      setBlockRemainingMs(res.blockRemainingMs);
      setSessionElapsedMs(res.sessionElapsedMs);
      setSessionLogged(false);
      persistCurrentSnapshot("running", now);
      void wakeLockManager.request();
      rafIdRef.current = requestAnimationFrame(loop);
      onRestoreNoticeRef.current?.("이전 타이머를 이어서 복원했어요");
    }
  }, [uid, buildSessionLogDraft, loop, persistCurrentSnapshot]);

  // Sync first block time whenever routine changes while idle
  useEffect(() => {
    if (statusRef.current === "idle") {
      setRestoredRoutine(null);
      routineRef.current = routine;
      const firstMs = routine.blocks.length > 0 ? getBlockMs(routine.blocks[0]) : 0;
      blockIdxRef.current = 0;
      remainingMsRef.current = firstMs;
      setCurrentBlockIndex(0);
      setBlockRemainingMs(firstMs);
    }
  }, [routine]);

  // Persist on background/close & fast-forward immediately on foreground return
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (statusRef.current === "running" || statusRef.current === "paused") {
          persistCurrentSnapshot(statusRef.current, Date.now());
        }
      } else if (document.visibilityState === "visible" && statusRef.current === "running") {
        void wakeLockManager.request();
        stopLoop();
        loop();
      }
    };

    const onPageHide = () => {
      if (statusRef.current === "running" || statusRef.current === "paused") {
        persistCurrentSnapshot(statusRef.current, Date.now());
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      stopLoop();
      void wakeLockManager.release();
    };
  }, [loop, persistCurrentSnapshot, stopLoop]);

  const startTimer = useCallback(() => {
    audioEngine.unlock();
    const active = statusRef.current === "idle" || statusRef.current === "completed"
      ? propRoutineRef.current
      : routineRef.current;

    if (!active || active.blocks.length === 0) return;

    if (statusRef.current === "completed" || statusRef.current === "idle") {
      setRestoredRoutine(null);
      routineRef.current = propRoutineRef.current;
    }

    if (statusRef.current === "completed") {
      blockIdxRef.current = 0;
      const firstMs = getBlockMs(routineRef.current.blocks[0]);
      remainingMsRef.current = firstMs;
      lastCountdownSecRef.current = null;
      setCurrentBlockIndex(0);
      setBlockRemainingMs(firstMs);
      resetSessionRefs();
    }

    if (statusRef.current === "idle") {
      audioEngine.playBeep("transition", soundEnabledRef.current);
    }

    const now = Date.now();
    statusRef.current = "running";
    setTimerStatus("running");
    lastTickRef.current = now;
    persistCurrentSnapshot("running", now);
    void wakeLockManager.request();
    stopLoop();
    rafIdRef.current = requestAnimationFrame(loop);
  }, [loop, persistCurrentSnapshot, resetSessionRefs, stopLoop]);

  const pauseTimer = useCallback(() => {
    if (statusRef.current !== "running") return;
    stopLoop();

    // Flush exact wall-clock delta up to pause moment
    const now = Date.now();
    const dt = Math.max(0, now - lastTickRef.current);
    lastTickRef.current = now;
    const res = advanceTimerState(
      routineRef.current.blocks,
      {
        currentBlockIndex: blockIdxRef.current,
        blockRemainingMs: remainingMsRef.current,
        sessionElapsedMs: elapsedMsRef.current,
        sessionLevelWeightedSum: weightedLevelSumRef.current,
        sessionMaxLevel: maxLevelRef.current
      },
      dt
    );
    blockIdxRef.current = res.currentBlockIndex;
    remainingMsRef.current = res.blockRemainingMs;
    elapsedMsRef.current = res.sessionElapsedMs;
    weightedLevelSumRef.current = res.sessionLevelWeightedSum;
    maxLevelRef.current = res.sessionMaxLevel;

    statusRef.current = "paused";
    setTimerStatus("paused");
    setCurrentBlockIndex(blockIdxRef.current);
    setBlockRemainingMs(remainingMsRef.current);
    setSessionElapsedMs(elapsedMsRef.current);
    persistCurrentSnapshot("paused", now);
    void wakeLockManager.release();
  }, [persistCurrentSnapshot, stopLoop]);

  const markSessionLogged = useCallback((logId: string) => {
    sessionLoggedRef.current = true;
    setSessionLogged(true);
    setLastSavedLogId(logId);
  }, []);

  const clearLastSavedLogIdIfMatch = useCallback((logId: string) => {
    setLastSavedLogId((prev) => (prev === logId ? null : prev));
  }, []);

  return {
    effectiveRoutine,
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
