import { useCallback, useEffect, useMemo, useState } from "react";
import { createDefaultRoutines } from "../constants/presets";
import {
  batchImportData,
  deleteRoutineDoc,
  deleteWorkoutLogDoc,
  ensureUserInitialized,
  saveRoutine,
  saveUserPrefs,
  saveWorkoutLog,
  subscribeLogs,
  subscribeRoutines,
  subscribeUserPrefs
} from "../lib/firestoreRepo";
import type { Routine, UserPreferences, WorkoutLog } from "../types/workout";

export interface UseWorkoutDataResult {
  routines: Routine[];
  logs: WorkoutLog[];
  activeRoutineId: string;
  activeRoutine: Routine;
  soundEnabled: boolean;
  syncing: boolean;
  syncError: string | null;
  selectRoutine: (routineId: string) => Promise<void>;
  toggleSoundPreference: (nextSound: boolean) => Promise<void>;
  upsertRoutine: (routine: Routine) => Promise<void>;
  removeRoutine: (routineId: string) => Promise<void>;
  upsertLog: (log: WorkoutLog) => Promise<void>;
  removeLog: (logId: string) => Promise<void>;
  importBackup: (
    mode: "merge" | "overwrite",
    importedLogs: WorkoutLog[],
    importedRoutines: Routine[]
  ) => Promise<{ addedLogs: number; addedRoutines: number }>;
}

const FALLBACK_ROUTINES = createDefaultRoutines();

export function useWorkoutData(
  uid: string | null,
  onNotify: (msg: string) => void
): UseWorkoutDataResult {
  const [routines, setRoutines] = useState<Routine[]>(FALLBACK_ROUTINES);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setRoutines(FALLBACK_ROUTINES);
      setLogs([]);
      setPrefs(null);
      setSyncing(false);
      setSyncError(null);
      return;
    }

    let cancelled = false;
    setSyncing(true);
    setSyncError(null);

    const handleErr = (err: Error) => {
      if (cancelled) return;
      const msg = String(err.message || "");
      if (msg.includes("permission") || msg.includes("PERMISSION_DENIED")) {
        setSyncError(
          "Firestore 접근 권한이 거부되었어요. Firebase 콘솔의 Firestore 규칙(Rules)에 firestore.rules 내용을 게시해 주세요."
        );
      } else {
        setSyncError("Firestore 동기화 중 오류가 발생했어요. 네트워크 상태를 확인해 주세요.");
      }
      setSyncing(false);
    };

    const unsubPrefs = subscribeUserPrefs(
      uid,
      (nextPrefs) => {
        if (!cancelled) setPrefs(nextPrefs);
      },
      handleErr
    );

    const unsubRoutines = subscribeRoutines(
      uid,
      (nextRoutines) => {
        if (!cancelled && nextRoutines.length > 0) {
          setRoutines(nextRoutines);
        }
      },
      handleErr
    );

    const unsubLogs = subscribeLogs(
      uid,
      (nextLogs) => {
        if (!cancelled) setLogs(nextLogs);
      },
      handleErr
    );

    ensureUserInitialized(uid)
      .then(({ migratedLogsCount }) => {
        if (cancelled) return;
        setSyncing(false);
        if (migratedLogsCount > 0) {
          onNotify(`기존 브라우저 운동 기록 ${migratedLogsCount}건을 클라우드로 옮겼어요`);
        }
      })
      .catch((err) => {
        handleErr(err instanceof Error ? err : new Error(String(err)));
      });

    return () => {
      cancelled = true;
      unsubPrefs();
      unsubRoutines();
      unsubLogs();
    };
  }, [uid, onNotify]);

  const activeRoutineId = useMemo(() => {
    if (prefs?.activeRoutineId && routines.some((r) => r.id === prefs.activeRoutineId)) {
      return prefs.activeRoutineId;
    }
    return routines[0]?.id ?? FALLBACK_ROUTINES[0].id;
  }, [prefs, routines]);

  const activeRoutine = useMemo(() => {
    return routines.find((r) => r.id === activeRoutineId) || routines[0] || FALLBACK_ROUTINES[0];
  }, [routines, activeRoutineId]);

  const soundEnabled = prefs ? prefs.soundEnabled : true;

  const selectRoutine = useCallback(
    async (routineId: string) => {
      if (!uid) return;
      await saveUserPrefs(uid, { activeRoutineId: routineId, soundEnabled });
    },
    [uid, soundEnabled]
  );

  const toggleSoundPreference = useCallback(
    async (nextSound: boolean) => {
      if (!uid) return;
      await saveUserPrefs(uid, { activeRoutineId, soundEnabled: nextSound });
    },
    [uid, activeRoutineId]
  );

  const upsertRoutine = useCallback(
    async (routine: Routine) => {
      if (!uid) return;
      await saveRoutine(uid, routine);
    },
    [uid]
  );

  const removeRoutine = useCallback(
    async (routineId: string) => {
      if (!uid) return;
      const remaining = routines.filter((r) => r.id !== routineId);
      const nextActiveId = remaining[0]?.id ?? activeRoutineId;
      await deleteRoutineDoc(uid, routineId);
      if (routineId === activeRoutineId && nextActiveId !== routineId) {
        await saveUserPrefs(uid, { activeRoutineId: nextActiveId, soundEnabled });
      }
    },
    [uid, routines, activeRoutineId, soundEnabled]
  );

  const upsertLog = useCallback(
    async (log: WorkoutLog) => {
      if (!uid) return;
      await saveWorkoutLog(uid, log);
    },
    [uid]
  );

  const removeLog = useCallback(
    async (logId: string) => {
      if (!uid) return;
      await deleteWorkoutLogDoc(uid, logId);
    },
    [uid]
  );

  const importBackup = useCallback(
    async (
      mode: "merge" | "overwrite",
      importedLogs: WorkoutLog[],
      importedRoutines: Routine[]
    ) => {
      if (!uid) return { addedLogs: 0, addedRoutines: 0 };
      return batchImportData({
        uid,
        mode,
        importedLogs,
        importedRoutines,
        existingLogs: logs,
        existingRoutines: routines,
        soundEnabled,
        activeRoutineId
      });
    },
    [uid, logs, routines, soundEnabled, activeRoutineId]
  );

  return {
    routines,
    logs,
    activeRoutineId,
    activeRoutine,
    soundEnabled,
    syncing,
    syncError,
    selectRoutine,
    toggleSoundPreference,
    upsertRoutine,
    removeRoutine,
    upsertLog,
    removeLog,
    importBackup
  };
}
