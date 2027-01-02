import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  buildInitialSetsForRoutine,
  buildWeightLogFromSession,
  computeAdjustedCardioRemainingMs,
  DEFAULT_MINI_CARDIO_MINUTES,
  evaluateWeightAutoComplete,
  getNextRotationRoutineId,
  isRoutineFullyCompleted,
  reconcileWeightSessionWithRoutine,
  stepCardioMetricValue
} from "../constants/weightPresets";
import { audioEngine } from "../lib/audio";
import {
  clamp,
  formatMs,
  parseClampedInt,
  parseOptionalClampedDecimal,
  sanitizeDecimalInput
} from "../lib/format";
import { wakeLockManager } from "../lib/wakeLock";
import {
  clearActiveWeightSession,
  loadActiveWeightSession,
  saveActiveWeightSession
} from "../lib/weightRepo";
import type {
  ActiveWeightSession,
  ActiveWeightSetState,
  WeightExercise,
  WeightRoutine,
  WeightUnit
} from "../types/weight";
import type { WorkoutLog } from "../types/workout";
import { CardioMiniDashboard } from "./CardioMiniDashboard";

const ExerciseHistoryModal = lazy(() =>
  import("./ExerciseHistoryModal").then((m) => ({ default: m.ExerciseHistoryModal }))
);

interface WeightWorkoutViewProps {
  uid: string;
  routines: WeightRoutine[];
  activeRoutine: WeightRoutine;
  routinesReady?: boolean;
  routinesCloudSynced?: boolean;
  logs: WorkoutLog[];
  soundEnabled: boolean;
  globalWeightUnit: WeightUnit;
  onChangeGlobalWeightUnit: (unit: WeightUnit) => void;
  onToggleSound: () => void;
  onExitMini: () => void;
  onSelectRoutine: (routineId: string) => void;
  onOpenCreateRoutine: () => void;
  onOpenEditRoutine: () => void;
  onDeleteRoutine: () => void;
  onSaveWorkoutLog: (log: WorkoutLog) => Promise<void>;
  onUpdateRoutineLastSets: (updatedRoutine: WeightRoutine) => Promise<void>;
  onNotify: (msg: string, durationMs?: number) => void;
}

function formatShortRoutineLabel(name: string): string {
  const trimmed = name.trim();
  const dayMatch = trimmed.match(/^(Day\s*\d+)/i);
  if (dayMatch) return dayMatch[1];
  const primary = trimmed.split(/[:(]/)[0]?.trim() || trimmed;
  return primary.length > 16 ? `${primary.slice(0, 15)}…` : primary;
}

function formatElapsedHms(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function extractPlannedSetsMap(routine: WeightRoutine): Record<string, number> {
  const map: Record<string, number> = {};
  routine.exercises.forEach((ex) => {
    map[ex.id] = ex.sets;
  });
  return map;
}

function buildGlobalWeightUnitsMap(
  routine: WeightRoutine,
  unit: WeightUnit
): Record<string, WeightUnit> {
  const map: Record<string, WeightUnit> = {};
  routine.exercises.forEach((ex) => {
    map[ex.id] = unit;
  });
  return map;
}

function createFreshSession(
  routine: WeightRoutine,
  unit: WeightUnit
): ActiveWeightSession {
  const targetMinutes = routine.cardio?.minutes ?? DEFAULT_MINI_CARDIO_MINUTES;
  return {
    routineId: routine.id,
    startedAtMs: null,
    lastActivityAtMs: null,
    setsByExerciseId: buildInitialSetsForRoutine(routine),
    weightUnitByExerciseId: buildGlobalWeightUnitsMap(routine, unit),
    restEndAtMs: null,
    restTotalSec: 0,
    restLabel: "",
    cardioTargetMinutes: targetMinutes,
    cardioRemainingMs: targetMinutes * 60_000,
    cardioEndAtMs: null,
    cardioDone: false,
    cardioIncline:
      routine.cardio?.incline !== undefined && routine.cardio?.incline !== null
        ? String(routine.cardio.incline)
        : "",
    cardioSpeed:
      routine.cardio?.speed !== undefined && routine.cardio?.speed !== null
        ? String(routine.cardio.speed)
        : ""
  };
}

function isSessionInProgress(session: ActiveWeightSession): boolean {
  if (session.startedAtMs !== null) return true;
  if (session.restEndAtMs !== null) return true;
  if (session.cardioEndAtMs !== null || session.cardioDone) return true;
  return Object.values(session.setsByExerciseId).some((rows) =>
    rows.some((r) => r.done)
  );
}

export function WeightWorkoutView({
  uid,
  routines,
  activeRoutine,
  routinesReady = true,
  routinesCloudSynced = true,
  logs,
  soundEnabled,
  globalWeightUnit,
  onChangeGlobalWeightUnit,
  onToggleSound,
  onExitMini,
  onSelectRoutine,
  onOpenCreateRoutine,
  onOpenEditRoutine,
  onDeleteRoutine,
  onSaveWorkoutLog,
  onUpdateRoutineLastSets,
  onNotify
}: WeightWorkoutViewProps) {
  const [session, setSession] = useState<ActiveWeightSession>(() => {
    if (routinesReady) {
      const saved = loadActiveWeightSession(uid);
      if (saved && saved.routineId === activeRoutine.id) {
        return reconcileWeightSessionWithRoutine(saved, activeRoutine);
      }
    }
    return createFreshSession(activeRoutine, globalWeightUnit);
  });
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [savingLog, setSavingLog] = useState(false);
  const [historyExerciseName, setHistoryExerciseName] = useState<string | null>(null);
  const [routineMenuOpen, setRoutineMenuOpen] = useState(false);
  const routineMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!routineMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (routineMenuRef.current && !routineMenuRef.current.contains(e.target as Node)) {
        setRoutineMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setRoutineMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [routineMenuOpen]);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const sessionRef = useRef<ActiveWeightSession>(session);
  sessionRef.current = session;
  const hydratedSavedUidRef = useRef<string | null>(null);
  const pendingRestoreRoutineIdRef = useRef<string | null>(null);
  const userSwitchedRoutineRef = useRef(false);
  const prevRoutineIdRef = useRef<string>(activeRoutine.id);
  const prevPlannedSetsRef = useRef<Record<string, number>>(
    extractPlannedSetsMap(activeRoutine)
  );
  const lastRestCueSecRef = useRef<number | null>(null);
  const lastCardioCueSecRef = useRef<number | null>(null);

  const commitSession = (
    updater:
      | ActiveWeightSession
      | ((prev: ActiveWeightSession) => ActiveWeightSession)
  ) => {
    const prev = sessionRef.current;
    const next = typeof updater === "function" ? updater(prev) : updater;
    if (next === prev) return;
    sessionRef.current = next;
    if (routinesReady && hydratedSavedUidRef.current === uid && isSessionInProgress(next)) {
      saveActiveWeightSession(uid, next);
    }
    setSession(next);
  };

  // Restore saved active session across reloads once routines for this uid are loaded
  useEffect(() => {
    if (!routinesReady) return;
    if (hydratedSavedUidRef.current === uid) return;

    const saved = loadActiveWeightSession(uid);
    if (saved) {
      const matched = routines.find((r) => r.id === saved.routineId);
      if (matched) {
        hydratedSavedUidRef.current = uid;
        if (matched.id !== activeRoutine.id && isSessionInProgress(saved)) {
          pendingRestoreRoutineIdRef.current = matched.id;
          onSelectRoutine(matched.id);
          const restored = reconcileWeightSessionWithRoutine(saved, matched);
          sessionRef.current = restored;
          setSession(restored);
          prevRoutineIdRef.current = matched.id;
          prevPlannedSetsRef.current = extractPlannedSetsMap(matched);
          setHydratedUid(uid);
          return;
        }
        if (matched.id === activeRoutine.id) {
          const restored = reconcileWeightSessionWithRoutine(saved, matched);
          sessionRef.current = restored;
          setSession(restored);
          prevRoutineIdRef.current = matched.id;
          prevPlannedSetsRef.current = extractPlannedSetsMap(matched);
          setHydratedUid(uid);
          return;
        }
      } else {
        // Wait for Firestore routines before discarding an unmatched custom routine session
        if (!routinesCloudSynced) return;
        hydratedSavedUidRef.current = uid;
        clearActiveWeightSession(uid);
      }
    } else {
      hydratedSavedUidRef.current = uid;
    }

    const fresh = createFreshSession(activeRoutine, globalWeightUnit);
    sessionRef.current = fresh;
    setSession(fresh);
    prevRoutineIdRef.current = activeRoutine.id;
    prevPlannedSetsRef.current = extractPlannedSetsMap(activeRoutine);
    setHydratedUid(uid);
  }, [uid, routinesReady, routinesCloudSynced, routines, activeRoutine, globalWeightUnit, onSelectRoutine]);

  // Keep session weight units aligned with global weight unit preference
  useEffect(() => {
    setSession((prev) => {
      const nextUnits = buildGlobalWeightUnitsMap(activeRoutine, globalWeightUnit);
      const alreadyAligned = activeRoutine.exercises.every(
        (ex) => prev.weightUnitByExerciseId?.[ex.id] === globalWeightUnit
      );
      if (alreadyAligned) return prev;
      const updated: ActiveWeightSession = {
        ...prev,
        weightUnitByExerciseId: nextUnits
      };
      sessionRef.current = updated;
      return updated;
    });
  }, [activeRoutine, globalWeightUnit]);

  // Sync session when user switches routine or edits current routine while idle
  useEffect(() => {
    if (!routinesReady) return;
    if (hydratedSavedUidRef.current !== uid) return;

    if (pendingRestoreRoutineIdRef.current !== null) {
      if (activeRoutine.id !== pendingRestoreRoutineIdRef.current) {
        return;
      }
      pendingRestoreRoutineIdRef.current = null;
      prevRoutineIdRef.current = activeRoutine.id;
      prevPlannedSetsRef.current = extractPlannedSetsMap(activeRoutine);
      return;
    }

    if (prevRoutineIdRef.current !== activeRoutine.id) {
      const explicitSwitch = userSwitchedRoutineRef.current;
      userSwitchedRoutineRef.current = false;

      // Guard against unexpected external routine switches (e.g. cloud snapshot) wiping an active session
      if (!explicitSwitch && isSessionInProgress(sessionRef.current)) {
        const activeSessionRoutineId = sessionRef.current.routineId;
        if (routines.some((r) => r.id === activeSessionRoutineId)) {
          pendingRestoreRoutineIdRef.current = activeSessionRoutineId;
          onSelectRoutine(activeSessionRoutineId);
          return;
        }
      }

      prevRoutineIdRef.current = activeRoutine.id;
      prevPlannedSetsRef.current = extractPlannedSetsMap(activeRoutine);
      const saved = loadActiveWeightSession(uid);
      if (saved && saved.routineId === activeRoutine.id) {
        const restored = {
          ...reconcileWeightSessionWithRoutine(saved, activeRoutine),
          weightUnitByExerciseId: buildGlobalWeightUnitsMap(activeRoutine, globalWeightUnit)
        };
        sessionRef.current = restored;
        setSession(restored);
      } else {
        const fresh = createFreshSession(activeRoutine, globalWeightUnit);
        sessionRef.current = fresh;
        setSession(fresh);
      }
      return;
    }

    const prevPlannedSets = prevPlannedSetsRef.current;
    prevPlannedSetsRef.current = extractPlannedSetsMap(activeRoutine);

    setSession((prev) => {
      const inProg = isSessionInProgress(prev);
      const reconciled = reconcileWeightSessionWithRoutine(prev, activeRoutine, {
        preserveIdleSetLength: inProg,
        prevPlannedSetsByExerciseId: prevPlannedSets
      });
      if (!inProg) {
        // Reflect routine-modal edits to cardio settings while preserving typed sets
        const nextCardioMins =
          activeRoutine.cardio !== null
            ? activeRoutine.cardio.minutes
            : (reconciled.cardioTargetMinutes ?? DEFAULT_MINI_CARDIO_MINUTES);
        const updated: ActiveWeightSession = {
          ...reconciled,
          weightUnitByExerciseId: buildGlobalWeightUnitsMap(activeRoutine, globalWeightUnit),
          cardioTargetMinutes: nextCardioMins,
          cardioRemainingMs: nextCardioMins * 60_000,
          cardioIncline:
            activeRoutine.cardio?.incline !== undefined && activeRoutine.cardio?.incline !== null
              ? String(activeRoutine.cardio.incline)
              : "",
          cardioSpeed:
            activeRoutine.cardio?.speed !== undefined && activeRoutine.cardio?.speed !== null
              ? String(activeRoutine.cardio.speed)
              : ""
        };
        sessionRef.current = updated;
        return updated;
      }
      sessionRef.current = reconciled;
      return reconciled;
    });
  }, [uid, routinesReady, routines, activeRoutine, globalWeightUnit, onSelectRoutine]);

  // Persist active session to localStorage once hydration has committed for this uid
  useEffect(() => {
    if (!routinesReady || hydratedUid !== uid) return;
    if (isSessionInProgress(session)) {
      saveActiveWeightSession(uid, session);
    } else {
      const stored = loadActiveWeightSession(uid);
      if (stored && !isSessionInProgress(stored)) {
        clearActiveWeightSession(uid);
      }
    }
  }, [uid, routinesReady, hydratedUid, session]);

  // Synchronously flush active session when switching away to another app or closing tab,
  // and immediately refresh the displayed clock when returning
  useEffect(() => {
    const flushActive = () => {
      if (!routinesReady || hydratedSavedUidRef.current !== uid) return;
      if (isSessionInProgress(sessionRef.current)) {
        saveActiveWeightSession(uid, sessionRef.current);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        flushActive();
      } else if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flushActive);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flushActive);
    };
  }, [uid, routinesReady]);

  const hasTickingClock =
    session.startedAtMs !== null ||
    session.restEndAtMs !== null ||
    session.cardioEndAtMs !== null;

  useEffect(() => {
    if (!hasTickingClock) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [hasTickingClock]);

  // Rest timer countdown & completion audio cues
  useEffect(() => {
    if (session.restEndAtMs === null) {
      lastRestCueSecRef.current = null;
      return;
    }
    const remMs = session.restEndAtMs - nowMs;
    if (remMs <= 0) {
      const finishMs = session.restEndAtMs;
      lastRestCueSecRef.current = null;
      audioEngine.playBeep("transition", soundEnabled);
      setSession((prev) => ({
        ...prev,
        lastActivityAtMs: Math.max(prev.lastActivityAtMs ?? 0, finishMs),
        restEndAtMs: null,
        restTotalSec: 0,
        restLabel: ""
      }));
      onNotify("휴식이 끝났어요. 다음 세트를 시작하세요.");
      return;
    }
    const secLeft = Math.ceil(remMs / 1000);
    if (secLeft <= 3 && secLeft >= 1 && lastRestCueSecRef.current !== secLeft) {
      lastRestCueSecRef.current = secLeft;
      audioEngine.playBeep("countdown", soundEnabled);
    }
  }, [session.restEndAtMs, nowMs, soundEnabled, onNotify]);

  // Cardio timer countdown & completion audio cues
  useEffect(() => {
    if (session.cardioEndAtMs === null) {
      lastCardioCueSecRef.current = null;
      return;
    }
    const remMs = session.cardioEndAtMs - nowMs;
    if (remMs <= 0) {
      const finishMs = session.cardioEndAtMs;
      lastCardioCueSecRef.current = null;
      audioEngine.playBeep("complete", soundEnabled);
      const nextSession: ActiveWeightSession = {
        ...sessionRef.current,
        lastActivityAtMs: Math.max(sessionRef.current.lastActivityAtMs ?? 0, finishMs),
        cardioEndAtMs: null,
        cardioRemainingMs: 0,
        cardioDone: true
      };
      sessionRef.current = nextSession;
      setSession(nextSession);
      if (!isRoutineFullyCompleted(activeRoutine, nextSession)) {
        onNotify("마무리 유산소를 완료했어요.");
      }
      return;
    }
    const secLeft = Math.ceil(remMs / 1000);
    if (secLeft <= 3 && secLeft >= 1 && lastCardioCueSecRef.current !== secLeft) {
      lastCardioCueSecRef.current = secLeft;
      audioEngine.playBeep("countdown", soundEnabled);
    }
  }, [session.cardioEndAtMs, nowMs, soundEnabled, activeRoutine, onNotify]);

  // Auto-complete & save when routine is 100% done OR idle >= 30 minutes
  const autoSavingRef = useRef(false);
  const lastFailedAutoSaveKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!routinesReady || hydratedUid !== uid) return;
    if (pendingRestoreRoutineIdRef.current !== null) return;
    if (session.routineId !== activeRoutine.id) return;

    let cancelled = false;

    const runAutoCompleteCheck = async () => {
      if (cancelled || autoSavingRef.current || savingLog) return;
      const latest = sessionRef.current;
      if (latest.routineId !== activeRoutine.id) return;

      const checkNowMs = Date.now();
      const decision = evaluateWeightAutoComplete({
        routine: activeRoutine,
        session: latest,
        nowMs: checkNowMs
      });

      if (decision.action === "discard_empty") {
        clearActiveWeightSession(uid);
        lastFailedAutoSaveKeyRef.current = null;
        const fresh = createFreshSession(activeRoutine, globalWeightUnit);
        sessionRef.current = fresh;
        setSession(fresh);
        return;
      }

      if (decision.action !== "save") return;

      const doneCount = activeRoutine.exercises.reduce(
        (sum, ex) =>
          sum +
          (decision.resolvedSession.setsByExerciseId[ex.id] ?? []).filter((r) => r.done).length,
        0
      );
      const attemptKey = `${activeRoutine.id}_${latest.startedAtMs ?? 0}_${
        decision.resolvedSession.lastActivityAtMs ?? 0
      }_${doneCount}_${decision.resolvedSession.cardioDone ? 1 : 0}_${decision.reason}`;
      if (lastFailedAutoSaveKeyRef.current === attemptKey) return;

      autoSavingRef.current = true;
      setSavingLog(true);
      try {
        const { log, updatedRoutine } = buildWeightLogFromSession({
          routine: activeRoutine,
          session: {
            ...decision.resolvedSession,
            weightUnitByExerciseId: buildGlobalWeightUnitsMap(activeRoutine, globalWeightUnit)
          },
          nowMs: checkNowMs,
          useLastActivityEnd: decision.reason === "idle_timeout"
        });
        await onSaveWorkoutLog(log);
        await onUpdateRoutineLastSets(updatedRoutine).catch(() => {});
        clearActiveWeightSession(uid);
        lastFailedAutoSaveKeyRef.current = null;

        const nextRoutineId = getNextRotationRoutineId(routines, activeRoutine.id);
        const nextRoutine = nextRoutineId
          ? routines.find((r) => r.id === nextRoutineId) ?? null
          : null;

        if (isMountedRef.current) {
          const fresh = createFreshSession(updatedRoutine, globalWeightUnit);
          sessionRef.current = fresh;
          setSession(fresh);
          if (nextRoutineId) {
            userSwitchedRoutineRef.current = true;
            onSelectRoutine(nextRoutineId);
          }
          const nextSuffix = nextRoutine
            ? ` · 다음은 ${formatShortRoutineLabel(nextRoutine.name)}`
            : "";
          onNotify(
            decision.reason === "all_complete"
              ? `모든 운동을 마쳐 자동 저장했어요${nextSuffix}`
              : `미저장 웨이트 운동을 자동 저장했어요${nextSuffix}`,
            5000
          );
        } else if (nextRoutineId) {
          onSelectRoutine(nextRoutineId);
        }
      } catch {
        lastFailedAutoSaveKeyRef.current = attemptKey;
      } finally {
        autoSavingRef.current = false;
        if (isMountedRef.current) {
          setSavingLog(false);
        }
      }
    };

    void runAutoCompleteCheck();

    const intervalId = window.setInterval(() => {
      void runAutoCompleteCheck();
    }, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        lastFailedAutoSaveKeyRef.current = null;
        void runAutoCompleteCheck();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    uid,
    routinesReady,
    hydratedUid,
    routines,
    activeRoutine,
    globalWeightUnit,
    session,
    savingLog,
    onSelectRoutine,
    onSaveWorkoutLog,
    onUpdateRoutineLastSets,
    onNotify
  ]);

  const progress = useMemo(() => {
    let totalSets = 0;
    let doneSets = 0;
    activeRoutine.exercises.forEach((ex) => {
      const rows = session.setsByExerciseId[ex.id] ?? [];
      totalSets += rows.length;
      doneSets += rows.filter((r) => r.done).length;
    });
    const cardioSteps = activeRoutine.cardio ? 1 : 0;
    const totalSteps = totalSets + cardioSteps;
    const doneSteps = doneSets + (activeRoutine.cardio && session.cardioDone ? 1 : 0);
    const pct = totalSteps > 0 ? clamp(Math.round((doneSteps / totalSteps) * 100), 0, 100) : 0;
    return { totalSets, doneSets, totalSteps, doneSteps, pct };
  }, [activeRoutine, session.setsByExerciseId, session.cardioDone]);

  const inProgress = isSessionInProgress(session);
  const elapsedMs = session.startedAtMs !== null ? Math.max(0, nowMs - session.startedAtMs) : 0;
  const restRemainingMs =
    session.restEndAtMs !== null ? Math.max(0, session.restEndAtMs - nowMs) : 0;
  const restSecLeft = Math.ceil(restRemainingMs / 1000);
  const isRestWarn = session.restEndAtMs !== null && restSecLeft >= 1 && restSecLeft <= 3;

  const plannedCardioMinutes =
    session.cardioTargetMinutes ?? activeRoutine.cardio?.minutes ?? DEFAULT_MINI_CARDIO_MINUTES;
  const plannedCardioMs = plannedCardioMinutes * 60_000;
  const cardioLiveMs =
    session.cardioEndAtMs !== null
      ? Math.max(0, session.cardioEndAtMs - nowMs)
      : session.cardioRemainingMs;
  const cardioRunning = session.cardioEndAtMs !== null;

  useEffect(() => {
    if (!cardioRunning) {
      void wakeLockManager.release();
      return;
    }
    void wakeLockManager.request();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void wakeLockManager.request();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void wakeLockManager.release();
    };
  }, [cardioRunning]);

  const handleRoutineSelectChange = (nextId: string) => {
    if (nextId === activeRoutine.id) return;
    if (inProgress) {
      if (!window.confirm("진행 중인 웨이트 세션을 초기화하고 다른 루틴으로 전환할까요?")) {
        return;
      }
      clearActiveWeightSession(uid);
    }
    userSwitchedRoutineRef.current = true;
    onSelectRoutine(nextId);
  };

  const handleStartSession = () => {
    audioEngine.unlock();
    const now = Date.now();
    setNowMs(now);
    commitSession((prev) => ({
      ...prev,
      startedAtMs: prev.startedAtMs ?? now,
      lastActivityAtMs: now
    }));
  };

  const handleResetSession = () => {
    if (inProgress && !window.confirm("진행 중인 웨이트 기록을 초기화할까요?")) {
      return;
    }
    clearActiveWeightSession(uid);
    lastFailedAutoSaveKeyRef.current = null;
    const fresh = createFreshSession(activeRoutine, globalWeightUnit);
    sessionRef.current = fresh;
    setSession(fresh);
    onNotify("웨이트 세션을 초기화했어요");
  };

  const handleUpdateSetField = (
    exId: string,
    setIdx: number,
    field: "weightKg" | "reps",
    value: string
  ) => {
    const now = Date.now();
    commitSession((prev) => {
      const rows = prev.setsByExerciseId[exId] ?? [];
      const nextRows = rows.map((row, idx) =>
        idx === setIdx ? { ...row, [field]: value } : row
      );
      return {
        ...prev,
        lastActivityAtMs: prev.startedAtMs !== null ? now : prev.lastActivityAtMs,
        setsByExerciseId: {
          ...prev.setsByExerciseId,
          [exId]: nextRows
        }
      };
    });
  };

  const handleToggleSetDone = (ex: WeightExercise, setIdx: number) => {
    audioEngine.unlock();
    const now = Date.now();
    setNowMs(now);

    commitSession((prev) => {
      const rows = prev.setsByExerciseId[ex.id] ?? [];
      const target = rows[setIdx];
      if (!target) return prev;
      const nextDone = !target.done;

      const nextRows = rows.map((row, idx) =>
        idx === setIdx ? { ...row, done: nextDone } : row
      );
      const nextMap = {
        ...prev.setsByExerciseId,
        [ex.id]: nextRows
      };

      const allWeightSetsDone = activeRoutine.exercises.every((item) => {
        const list = nextMap[item.id] ?? [];
        return list.length > 0 && list.every((r) => r.done);
      });

      let restEndAtMs = prev.restEndAtMs;
      let restTotalSec = prev.restTotalSec;
      let restLabel = prev.restLabel;

      if (nextDone && !allWeightSetsDone) {
        lastRestCueSecRef.current = null;
        restEndAtMs = now + ex.restSec * 1000;
        restTotalSec = ex.restSec;
        restLabel = ex.name;
      } else if (nextDone && allWeightSetsDone) {
        restEndAtMs = null;
        restTotalSec = 0;
        restLabel = "";
      }

      return {
        ...prev,
        startedAtMs: prev.startedAtMs ?? now,
        lastActivityAtMs: now,
        setsByExerciseId: nextMap,
        restEndAtMs,
        restTotalSec,
        restLabel
      };
    });
  };

  const handleAddSetRow = (ex: WeightExercise) => {
    const now = Date.now();
    commitSession((prev) => {
      const rows = prev.setsByExerciseId[ex.id] ?? [];
      if (rows.length >= 12) return prev;
      const last = rows[rows.length - 1];
      const nextRow: ActiveWeightSetState = {
        weightKg: last?.weightKg ?? "",
        reps: last?.reps ?? "10",
        done: false
      };
      return {
        ...prev,
        lastActivityAtMs: prev.startedAtMs !== null ? now : prev.lastActivityAtMs,
        setsByExerciseId: {
          ...prev.setsByExerciseId,
          [ex.id]: [...rows, nextRow]
        }
      };
    });
  };

  const handleRemoveLastSetRow = (ex: WeightExercise) => {
    const now = Date.now();
    commitSession((prev) => {
      const rows = prev.setsByExerciseId[ex.id] ?? [];
      if (rows.length <= 1) return prev;
      return {
        ...prev,
        lastActivityAtMs: prev.startedAtMs !== null ? now : prev.lastActivityAtMs,
        setsByExerciseId: {
          ...prev.setsByExerciseId,
          [ex.id]: rows.slice(0, -1)
        }
      };
    });
  };

  const handleAdjustRest = (deltaSec: number) => {
    const now = Date.now();
    setNowMs(now);
    commitSession((prev) => {
      if (prev.restEndAtMs === null) return prev;
      const nextEnd = prev.restEndAtMs + deltaSec * 1000;
      if (nextEnd <= now) {
        return {
          ...prev,
          lastActivityAtMs: now,
          restEndAtMs: null,
          restTotalSec: 0,
          restLabel: ""
        };
      }
      return {
        ...prev,
        lastActivityAtMs: now,
        restEndAtMs: nextEnd,
        restTotalSec: Math.max(prev.restTotalSec, Math.ceil((nextEnd - now) / 1000))
      };
    });
  };

  const handleSkipRest = () => {
    const now = Date.now();
    lastRestCueSecRef.current = null;
    commitSession((prev) => ({
      ...prev,
      lastActivityAtMs: now,
      restEndAtMs: null,
      restTotalSec: 0,
      restLabel: ""
    }));
  };

  const handleStartCardioTimer = () => {
    audioEngine.unlock();
    const now = Date.now();
    setNowMs(now);
    lastCardioCueSecRef.current = null;

    commitSession((prev) => {
      if (prev.cardioEndAtMs !== null) return prev;
      const startRem =
        prev.cardioRemainingMs > 0 && !prev.cardioDone
          ? prev.cardioRemainingMs
          : plannedCardioMs;
      return {
        ...prev,
        startedAtMs: prev.startedAtMs ?? now,
        lastActivityAtMs: now,
        cardioDone: false,
        cardioRemainingMs: startRem,
        cardioEndAtMs: now + startRem
      };
    });
  };

  const handlePauseCardioTimer = () => {
    const now = Date.now();
    setNowMs(now);
    commitSession((prev) => {
      if (prev.cardioEndAtMs === null) return prev;
      const rem = Math.max(0, prev.cardioEndAtMs - now);
      return {
        ...prev,
        lastActivityAtMs: now,
        cardioEndAtMs: null,
        cardioRemainingMs: rem
      };
    });
  };

  const handleToggleCardioTimer = () => {
    if (sessionRef.current.cardioEndAtMs !== null) {
      handlePauseCardioTimer();
    } else {
      handleStartCardioTimer();
    }
  };

  const handleResetCardioTimer = () => {
    const now = Date.now();
    lastCardioCueSecRef.current = null;
    commitSession((prev) => ({
      ...prev,
      lastActivityAtMs: prev.startedAtMs !== null ? now : prev.lastActivityAtMs,
      cardioEndAtMs: null,
      cardioRemainingMs: plannedCardioMs,
      cardioDone: false
    }));
  };

  const handleToggleCardioDone = () => {
    if (!activeRoutine.cardio) return;
    audioEngine.unlock();
    const now = Date.now();
    setNowMs(now);
    commitSession((prev) => {
      const nextRemainingMs =
        prev.cardioEndAtMs !== null
          ? Math.max(0, prev.cardioEndAtMs - now)
          : prev.cardioRemainingMs;
      return {
        ...prev,
        startedAtMs: prev.startedAtMs ?? now,
        lastActivityAtMs: now,
        cardioEndAtMs: null,
        cardioRemainingMs: nextRemainingMs,
        cardioDone: !prev.cardioDone
      };
    });
  };

  const handleUpdateCardioMetric = (field: "cardioIncline" | "cardioSpeed", raw: string) => {
    const cleaned = sanitizeDecimalInput(raw);
    const now = Date.now();
    commitSession((prev) => ({
      ...prev,
      lastActivityAtMs: prev.startedAtMs !== null ? now : prev.lastActivityAtMs,
      [field]: cleaned
    }));
  };

  const persistCardioMetricsToRoutine = (inclineRaw: string, speedRaw: string) => {
    if (!activeRoutine.cardio) return;
    const nextIncline = parseOptionalClampedDecimal(inclineRaw, 0, 30);
    const nextSpeed = parseOptionalClampedDecimal(speedRaw, 0, 30);
    const prevIncline = activeRoutine.cardio.incline ?? null;
    const prevSpeed = activeRoutine.cardio.speed ?? null;
    if (nextIncline === prevIncline && nextSpeed === prevSpeed) return;

    const updatedRoutine: WeightRoutine = {
      ...activeRoutine,
      cardio: {
        name: activeRoutine.cardio.name,
        minutes: activeRoutine.cardio.minutes,
        ...(nextIncline !== null ? { incline: nextIncline } : {}),
        ...(nextSpeed !== null ? { speed: nextSpeed } : {})
      },
      updatedAt: new Date().toISOString()
    };
    void onUpdateRoutineLastSets(updatedRoutine).catch(() => {});
  };

  const handleBlurCardioMetric = (field: "cardioIncline" | "cardioSpeed") => {
    if (!activeRoutine.cardio) return;
    const nextIncline = parseOptionalClampedDecimal(session.cardioIncline ?? "", 0, 30);
    const nextSpeed = parseOptionalClampedDecimal(session.cardioSpeed ?? "", 0, 30);

    commitSession((prev) => ({
      ...prev,
      [field]:
        field === "cardioIncline"
          ? nextIncline !== null
            ? String(nextIncline)
            : ""
          : nextSpeed !== null
            ? String(nextSpeed)
            : ""
    }));

    persistCardioMetricsToRoutine(session.cardioIncline ?? "", session.cardioSpeed ?? "");
  };

  const handleStepCardioMetric = (field: "cardioIncline" | "cardioSpeed", delta: number) => {
    const now = Date.now();
    const latest = sessionRef.current;
    const currentRaw = field === "cardioIncline" ? latest.cardioIncline : latest.cardioSpeed;
    const nextVal = stepCardioMetricValue(currentRaw, delta, 0, 30);
    const nextSession: ActiveWeightSession = {
      ...latest,
      lastActivityAtMs: latest.startedAtMs !== null ? now : latest.lastActivityAtMs,
      [field]: String(nextVal)
    };
    commitSession(nextSession);

    persistCardioMetricsToRoutine(
      nextSession.cardioIncline ?? "",
      nextSession.cardioSpeed ?? ""
    );
  };

  const handleChangeCardioTargetMinutes = (nextRawMinutes: number) => {
    const latest = sessionRef.current;
    const prevPlannedMinutes =
      latest.cardioTargetMinutes ?? activeRoutine.cardio?.minutes ?? DEFAULT_MINI_CARDIO_MINUTES;
    const nextMinutes = parseClampedInt(nextRawMinutes, 1, 180, prevPlannedMinutes);
    if (nextMinutes === prevPlannedMinutes) return;

    const now = Date.now();
    setNowMs(now);
    const isRunning = latest.cardioEndAtMs !== null;
    const liveRemMs = isRunning
      ? Math.max(0, (latest.cardioEndAtMs as number) - now)
      : latest.cardioRemainingMs;
    const nextRemMs = computeAdjustedCardioRemainingMs({
      prevPlannedMinutes,
      nextPlannedMinutes: nextMinutes,
      remainingMs: liveRemMs,
      running: isRunning,
      done: latest.cardioDone
    });

    lastCardioCueSecRef.current = null;
    const nextSession: ActiveWeightSession = {
      ...latest,
      lastActivityAtMs: latest.startedAtMs !== null ? now : latest.lastActivityAtMs,
      cardioTargetMinutes: nextMinutes,
      cardioRemainingMs: nextRemMs,
      cardioEndAtMs: isRunning ? now + nextRemMs : null,
      cardioDone: false
    };
    commitSession(nextSession);

    if (activeRoutine.cardio && activeRoutine.cardio.minutes !== nextMinutes) {
      const nextIncline = parseOptionalClampedDecimal(nextSession.cardioIncline ?? "", 0, 30);
      const nextSpeed = parseOptionalClampedDecimal(nextSession.cardioSpeed ?? "", 0, 30);
      const updatedRoutine: WeightRoutine = {
        ...activeRoutine,
        cardio: {
          name: activeRoutine.cardio.name,
          minutes: nextMinutes,
          ...(nextIncline !== null ? { incline: nextIncline } : {}),
          ...(nextSpeed !== null ? { speed: nextSpeed } : {})
        },
        updatedAt: new Date().toISOString()
      };
      void onUpdateRoutineLastSets(updatedRoutine).catch(() => {});
    }
  };

  const handleFinishAndSave = async () => {
    if (progress.doneSets === 0 && !session.cardioDone) {
      onNotify("완료한 세트나 유산소를 1개 이상 체크해 주세요");
      return;
    }

    const { log, updatedRoutine } = buildWeightLogFromSession({
      routine: activeRoutine,
      session: {
        ...sessionRef.current,
        weightUnitByExerciseId: buildGlobalWeightUnitsMap(activeRoutine, globalWeightUnit)
      },
      nowMs: Date.now(),
      useLastActivityEnd: false
    });

    setSavingLog(true);
    try {
      await onSaveWorkoutLog(log);
      await onUpdateRoutineLastSets(updatedRoutine).catch(() => {});
      clearActiveWeightSession(uid);
      lastFailedAutoSaveKeyRef.current = null;
      const fresh = createFreshSession(updatedRoutine, globalWeightUnit);
      sessionRef.current = fresh;
      setSession(fresh);
      const nextRoutineId = getNextRotationRoutineId(routines, activeRoutine.id);
      const nextRoutine = nextRoutineId
        ? routines.find((r) => r.id === nextRoutineId) ?? null
        : null;
      if (nextRoutineId) {
        userSwitchedRoutineRef.current = true;
        onSelectRoutine(nextRoutineId);
      }
      onNotify(
        nextRoutine
          ? `웨이트 기록을 저장했어요 · 다음은 ${formatShortRoutineLabel(nextRoutine.name)}`
          : "웨이트 운동 기록을 일지에 저장했어요"
      );
    } catch {
      onNotify("운동 기록 저장에 실패했어요");
    } finally {
      setSavingLog(false);
    }
  };

  const canDeleteRoutine = !inProgress && routines.length > 1;
  const hasRoutineOption = routines.some((r) => r.id === activeRoutine.id);
  const toggleGlobalWeightUnit = () => {
    onChangeGlobalWeightUnit(globalWeightUnit === "kg" ? "lb" : "kg");
  };

  return (
    <section className="view active wt-view">
      <div className="normal-dashboard">
        {session.restEndAtMs !== null && (
          <div className={`wt-rest-bar ${isRestWarn ? "warn" : ""}`} role="status">
            <div className="wt-rest-left">
              <span className="wt-rest-label">휴식 · {session.restLabel}</span>
              <strong className="wt-rest-time">{formatMs(restRemainingMs)}</strong>
            </div>
            <div className="wt-rest-actions">
              <button type="button" onClick={() => handleAdjustRest(-15)}>
                -15초
              </button>
              <button type="button" onClick={() => handleAdjustRest(15)}>
                +15초
              </button>
              <button type="button" className="skip" onClick={handleSkipRest}>
                건너뛰기
              </button>
            </div>
          </div>
        )}

        <div className="wt-cards-stack">
          {/* 1. 타이머 히어로 카드 */}
          <div className="wt-card wt-hero-card">
            <div className="wt-hero-top">
              <div className="wt-routine-select-wrap">
                <select
                  id="weightRoutineSelect"
                  className="wt-routine-select"
                  aria-label="선택 루틴"
                  value={activeRoutine.id}
                  onChange={(e) => handleRoutineSelectChange(e.target.value)}
                >
                  {!hasRoutineOption && (
                    <option value={activeRoutine.id}>{activeRoutine.name}</option>
                  )}
                  {routines.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <svg
                  className="wt-routine-chevron"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </div>

              <div className="wt-overflow-wrap" ref={routineMenuRef}>
                <button
                  type="button"
                  className="wt-overflow-btn"
                  aria-label="루틴 관리 메뉴"
                  aria-haspopup="menu"
                  aria-expanded={routineMenuOpen}
                  onClick={() => setRoutineMenuOpen((prev) => !prev)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <circle cx="6" cy="12" r="1.6" />
                    <circle cx="12" cy="12" r="1.6" />
                    <circle cx="18" cy="12" r="1.6" />
                  </svg>
                </button>

                {routineMenuOpen && (
                  <div className="wt-overflow-menu" role="menu" aria-label="루틴 관리">
                    <button
                      type="button"
                      role="menuitem"
                      className="wt-overflow-item"
                      disabled={inProgress}
                      onClick={() => {
                        setRoutineMenuOpen(false);
                        onOpenEditRoutine();
                      }}
                    >
                      루틴 편집
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="wt-overflow-item accent"
                      disabled={inProgress}
                      onClick={() => {
                        setRoutineMenuOpen(false);
                        onOpenCreateRoutine();
                      }}
                    >
                      + 새 루틴 추가
                    </button>
                    <div className="wt-overflow-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="wt-overflow-item danger"
                      disabled={!canDeleteRoutine}
                      onClick={() => {
                        setRoutineMenuOpen(false);
                        onDeleteRoutine();
                      }}
                      title={
                        routines.length <= 1
                          ? "최소 1개의 루틴은 남아 있어야 해요"
                          : "현재 루틴 삭제"
                      }
                    >
                      루틴 삭제
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="wt-status-row">
              <span className={`wt-status-dot ${inProgress ? "active" : ""}`} />
              <span className={`wt-status-text ${inProgress ? "active" : ""}`}>
                {inProgress ? "운동 중" : "준비 완료"}
              </span>
            </div>

            <div className="wt-hero-metrics">
              <span className="wt-elapsed-time">{formatElapsedHms(elapsedMs)}</span>
              <div className="wt-hero-summary">
                <span className="wt-hero-sets">
                  세트 {progress.doneSets} / {progress.totalSets}
                </span>
                {activeRoutine.cardio && (
                  <span className={`wt-hero-cardio ${session.cardioDone ? "done" : ""}`}>
                    유산소 {session.cardioDone ? "완료" : `${plannedCardioMinutes}분`}
                  </span>
                )}
              </div>
            </div>

            <div className="wt-progress-track" aria-hidden="true">
              <div
                className={`wt-progress-fill ${progress.pct >= 100 ? "done" : ""}`}
                style={{ transform: `scaleX(${(progress.pct / 100).toFixed(4)})` }}
              />
            </div>

            <div className="wt-session-actions">
              {!inProgress ? (
                <button
                  type="button"
                  className="wt-primary-btn"
                  onClick={handleStartSession}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <polygon points="6 4 20 12 6 20 6 4" />
                  </svg>
                  <span>운동 시작</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="wt-ghost-btn"
                    disabled={savingLog}
                    onClick={handleResetSession}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                      <path d="M3 3v5h5" />
                    </svg>
                    <span>초기화</span>
                  </button>
                  <button
                    type="button"
                    className="wt-primary-btn complete"
                    disabled={savingLog}
                    onClick={() => void handleFinishAndSave()}
                  >
                    {savingLog ? "저장 중..." : "운동 완료 · 저장"}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 2. 독립된 종목별 운동 카드 */}
          {activeRoutine.exercises.map((ex, exIdx) => {
            const rows = session.setsByExerciseId[ex.id] ?? [];
            const doneCount = rows.filter((r) => r.done).length;
            const allDone = rows.length > 0 && doneCount === rows.length;
            const unitLabel = ex.unit === "sec" ? "초" : "회";

            return (
              <div key={ex.id} className={`wt-card wt-ex-card ${allDone ? "done" : ""}`}>
                <div className="wt-ex-head">
                  <div className="wt-ex-head-top">
                    <div className="wt-ex-title-wrap">
                      <span className={`wt-ex-num ${allDone ? "done" : ""}`}>
                        {String(exIdx + 1).padStart(2, "0")}
                      </span>
                      <button
                        type="button"
                        className="wt-ex-title-btn"
                        onClick={() => setHistoryExerciseName(ex.name)}
                        title={`${ex.name} 성장 추이 보기`}
                        aria-label={`${ex.name} 성장 추이 보기`}
                      >
                        <span className="wt-ex-title">{ex.name}</span>
                      </button>
                    </div>
                    <span className={`wt-ex-count ${allDone ? "done" : ""}`}>
                      {doneCount}/{rows.length}
                    </span>
                  </div>
                  <span className="wt-ex-meta">
                    {rows.length}세트 · {ex.targetReps} · 휴식 {ex.restSec}초
                  </span>
                </div>

                <div className="wt-set-head-row">
                  <span>세트</span>
                  <button
                    type="button"
                    className="wt-unit-head-btn"
                    onClick={toggleGlobalWeightUnit}
                    title="클릭하여 kg / lb 전환"
                  >
                    무게 ({globalWeightUnit})
                  </button>
                  <span>{ex.unit === "sec" ? "시간 (초)" : "횟수"}</span>
                  <span>완료</span>
                </div>

                <div className="wt-set-rows">
                  {rows.map((row, setIdx) => (
                    <div
                      key={setIdx}
                      className={`wt-set-row ${row.done ? "done" : ""}`}
                    >
                      <span className="wt-set-idx">{setIdx + 1}</span>
                      <div className="wt-input-box">
                        <input
                          type="text"
                          inputMode="decimal"
                          className="wt-set-input"
                          placeholder="—"
                          aria-label={`${ex.name} ${setIdx + 1}세트 무게 (${globalWeightUnit})`}
                          value={row.weightKg}
                          onChange={(e) =>
                            handleUpdateSetField(ex.id, setIdx, "weightKg", e.target.value)
                          }
                        />
                        <span className="wt-input-unit">{globalWeightUnit}</span>
                      </div>
                      <div className="wt-input-box">
                        <input
                          type="text"
                          inputMode="numeric"
                          className="wt-set-input"
                          placeholder="0"
                          aria-label={`${ex.name} ${setIdx + 1}세트 ${unitLabel}`}
                          value={row.reps}
                          onChange={(e) =>
                            handleUpdateSetField(ex.id, setIdx, "reps", e.target.value)
                          }
                        />
                        <span className="wt-input-unit">{unitLabel}</span>
                      </div>
                      <button
                        type="button"
                        className={`wt-set-check ${row.done ? "checked" : ""}`}
                        aria-label={`${ex.name} ${setIdx + 1}세트 완료`}
                        aria-pressed={row.done}
                        onClick={() => handleToggleSetDone(ex, setIdx)}
                      >
                        <svg
                          width="17"
                          height="17"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>

                <div className="wt-ex-foot">
                  <button
                    type="button"
                    className="wt-text-btn add"
                    disabled={rows.length >= 12}
                    onClick={() => handleAddSetRow(ex)}
                  >
                    + 세트 추가
                  </button>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      className="wt-text-btn remove"
                      onClick={() => handleRemoveLastSetRow(ex)}
                    >
                      세트 삭제
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* 3. 독립된 마무리 유산소 카드 */}
          {activeRoutine.cardio && (
            <div className={`wt-card wt-cardio-card ${session.cardioDone ? "done" : ""}`}>
              <div className="wt-cardio-head">
                <div className="wt-cardio-title-group">
                  <span className="wt-cardio-tag">마무리 유산소</span>
                  <h3 className="wt-cardio-title">{activeRoutine.cardio.name}</h3>
                </div>
                <span className={`wt-cardio-plan ${session.cardioDone ? "done" : ""}`}>
                  {session.cardioDone ? "완료" : `${plannedCardioMinutes}분`}
                </span>
              </div>

              <div className="wt-cardio-metrics">
                <label className="wt-cardio-metric">
                  <span className="wt-cardio-metric-label">경사도</span>
                  <div className="wt-input-box wt-cardio-input-box">
                    <input
                      type="text"
                      inputMode="decimal"
                      maxLength={5}
                      className="wt-set-input"
                      placeholder="—"
                      aria-label="마무리 유산소 경사도 (%)"
                      value={session.cardioIncline ?? ""}
                      onChange={(e) => handleUpdateCardioMetric("cardioIncline", e.target.value)}
                      onBlur={() => handleBlurCardioMetric("cardioIncline")}
                    />
                    <span className="wt-input-unit">%</span>
                  </div>
                </label>

                <label className="wt-cardio-metric">
                  <span className="wt-cardio-metric-label">속도</span>
                  <div className="wt-input-box wt-cardio-input-box">
                    <input
                      type="text"
                      inputMode="decimal"
                      maxLength={5}
                      className="wt-set-input"
                      placeholder="—"
                      aria-label="마무리 유산소 속도 (km/h)"
                      value={session.cardioSpeed ?? ""}
                      onChange={(e) => handleUpdateCardioMetric("cardioSpeed", e.target.value)}
                      onBlur={() => handleBlurCardioMetric("cardioSpeed")}
                    />
                    <span className="wt-input-unit">km/h</span>
                  </div>
                </label>
              </div>

              <div className="wt-cardio-body">
                <div className="wt-cardio-clock">{formatMs(cardioLiveMs)}</div>
                <div className="wt-cardio-btns">
                  <button
                    type="button"
                    className={`wt-cardio-btn ${cardioRunning ? "pause" : "start"}`}
                    onClick={handleToggleCardioTimer}
                  >
                    {cardioRunning ? "일시정지" : "시작"}
                  </button>
                  <button
                    type="button"
                    className="wt-cardio-btn ghost"
                    onClick={handleResetCardioTimer}
                  >
                    리셋
                  </button>
                  <button
                    type="button"
                    className={`wt-cardio-btn check ${session.cardioDone ? "done" : ""}`}
                    onClick={handleToggleCardioDone}
                  >
                    {session.cardioDone ? "완료됨" : "완료"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <CardioMiniDashboard
        routineName={activeRoutine.name}
        cardioName={activeRoutine.cardio?.name ?? null}
        plannedMinutes={plannedCardioMinutes}
        remainingMs={cardioLiveMs}
        running={cardioRunning}
        done={session.cardioDone}
        incline={session.cardioIncline ?? ""}
        speed={session.cardioSpeed ?? ""}
        soundEnabled={soundEnabled}
        onToggleSound={onToggleSound}
        onExitMini={onExitMini}
        onStart={handleStartCardioTimer}
        onPause={handlePauseCardioTimer}
        onReset={handleResetCardioTimer}
        onStepIncline={(delta) => handleStepCardioMetric("cardioIncline", delta)}
        onStepSpeed={(delta) => handleStepCardioMetric("cardioSpeed", delta)}
        onChangeTargetMinutes={handleChangeCardioTargetMinutes}
      />

      {historyExerciseName !== null && (
        <Suspense fallback={null}>
          <ExerciseHistoryModal
            open={true}
            exerciseName={historyExerciseName}
            logs={logs}
            onClose={() => setHistoryExerciseName(null)}
          />
        </Suspense>
      )}
    </section>
  );
}
