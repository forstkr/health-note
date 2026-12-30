import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createDefaultWeightRoutines,
  normalizeWeightRoutine
} from "../constants/weightPresets";
import {
  deleteWeightRoutineDoc,
  loadActiveWeightRoutineId,
  loadLocalWeightRoutines,
  saveActiveWeightRoutineId,
  saveLocalWeightRoutines,
  saveWeightRoutineDoc,
  sortWeightRoutines,
  subscribeWeightRoutines
} from "../lib/weightRepo";
import type { WeightRoutine } from "../types/weight";

export interface UseWeightDataResult {
  weightRoutines: WeightRoutine[];
  activeWeightRoutine: WeightRoutine;
  weightRoutinesReady: boolean;
  weightRoutinesCloudSynced: boolean;
  selectWeightRoutine: (routineId: string) => void;
  upsertWeightRoutine: (routine: WeightRoutine) => Promise<void>;
  removeWeightRoutine: (routineId: string) => Promise<void>;
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  const msg = err instanceof Error ? err.message : String(err || "");
  return (
    code.includes("permission-denied") ||
    msg.includes("permission") ||
    msg.includes("PERMISSION_DENIED")
  );
}

function resolveInitialWeightState(
  uid: string | null,
  fallbackDefaults: WeightRoutine[]
): {
  routines: WeightRoutine[];
  activeId: string;
  loadedUid: string | null;
} {
  if (!uid) {
    return {
      routines: fallbackDefaults,
      activeId: fallbackDefaults[0].id,
      loadedUid: null
    };
  }
  const cached = loadLocalWeightRoutines(uid);
  const initialList = cached.length > 0 ? cached : createDefaultWeightRoutines();
  const savedActiveId = loadActiveWeightRoutineId(uid);
  const activeId =
    savedActiveId && initialList.some((r) => r.id === savedActiveId)
      ? savedActiveId
      : initialList[0].id;
  return {
    routines: initialList,
    activeId,
    loadedUid: uid
  };
}

export function useWeightData(uid: string | null): UseWeightDataResult {
  const fallbackDefaults = useMemo(() => createDefaultWeightRoutines(), []);
  const initial = useMemo(() => resolveInitialWeightState(uid, fallbackDefaults), []);
  const [weightRoutines, setWeightRoutines] = useState<WeightRoutine[]>(initial.routines);
  const [activeRoutineId, setActiveRoutineId] = useState<string>(initial.activeId);
  const [loadedUid, setLoadedUid] = useState<string | null>(initial.loadedUid);
  const [cloudSyncedUid, setCloudSyncedUid] = useState<string | null>(null);
  const localOnlyRef = useRef(false);
  const weightRoutinesRef = useRef<WeightRoutine[]>(weightRoutines);
  const activeRoutineIdRef = useRef<string>(activeRoutineId);
  weightRoutinesRef.current = weightRoutines;
  activeRoutineIdRef.current = activeRoutineId;

  useEffect(() => {
    if (!uid) {
      const defaults = createDefaultWeightRoutines();
      weightRoutinesRef.current = defaults;
      activeRoutineIdRef.current = defaults[0].id;
      setWeightRoutines(defaults);
      setActiveRoutineId(defaults[0].id);
      setLoadedUid(null);
      setCloudSyncedUid(null);
      localOnlyRef.current = false;
      return;
    }

    let cancelled = false;
    let initialSeeded = false;
    localOnlyRef.current = false;
    setCloudSyncedUid(null);

    const cached = loadLocalWeightRoutines(uid);
    const initialList = cached.length > 0 ? cached : createDefaultWeightRoutines();
    if (cached.length === 0) {
      saveLocalWeightRoutines(uid, initialList);
    }
    const savedActiveId = loadActiveWeightRoutineId(uid);
    const nextActiveId =
      savedActiveId && initialList.some((r) => r.id === savedActiveId)
        ? savedActiveId
        : initialList[0].id;

    weightRoutinesRef.current = initialList;
    activeRoutineIdRef.current = nextActiveId;
    setWeightRoutines(initialList);
    setActiveRoutineId(nextActiveId);
    setLoadedUid(uid);

    const unsub = subscribeWeightRoutines(
      uid,
      (cloudList) => {
        if (cancelled) return;
        localOnlyRef.current = false;

        if (!initialSeeded && cloudList.length === 0) {
          initialSeeded = true;
          initialList.forEach((routine) => {
            void saveWeightRoutineDoc(uid, routine).catch((err) => {
              if (isPermissionDeniedError(err)) {
                localOnlyRef.current = true;
              }
            });
          });
          weightRoutinesRef.current = initialList;
          setWeightRoutines(initialList);
          setCloudSyncedUid(uid);
          return;
        }

        initialSeeded = true;
        if (cloudList.length > 0) {
          weightRoutinesRef.current = cloudList;
          setWeightRoutines(cloudList);
          saveLocalWeightRoutines(uid, cloudList);
          setActiveRoutineId((prev) =>
            cloudList.some((r) => r.id === prev) ? prev : cloudList[0].id
          );
        }
        setCloudSyncedUid(uid);
      },
      (err) => {
        if (cancelled) return;
        if (isPermissionDeniedError(err)) {
          // Graceful local fallback until updated firestore.rules is published
          localOnlyRef.current = true;
          setCloudSyncedUid(uid);
        }
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [uid]);

  const activeWeightRoutine = useMemo(() => {
    return (
      weightRoutines.find((r) => r.id === activeRoutineId) ??
      weightRoutines[0] ??
      fallbackDefaults[0]
    );
  }, [weightRoutines, activeRoutineId, fallbackDefaults]);

  const selectWeightRoutine = useCallback(
    (routineId: string) => {
      activeRoutineIdRef.current = routineId;
      setActiveRoutineId(routineId);
      if (uid) {
        saveActiveWeightRoutineId(uid, routineId);
      }
    },
    [uid]
  );

  const upsertWeightRoutine = useCallback(
    async (routine: WeightRoutine) => {
      if (!uid) return;
      const normalized = normalizeWeightRoutine(
        {
          ...routine,
          updatedAt: new Date().toISOString()
        },
        routine.order
      );
      if (!normalized) return;

      const next = sortWeightRoutines([
        ...weightRoutinesRef.current.filter((r) => r.id !== normalized.id),
        normalized
      ]);
      weightRoutinesRef.current = next;
      setWeightRoutines(next);
      saveLocalWeightRoutines(uid, next);

      if (localOnlyRef.current) return;
      try {
        await saveWeightRoutineDoc(uid, normalized);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          localOnlyRef.current = true;
          return;
        }
        throw err;
      }
    },
    [uid]
  );

  const removeWeightRoutine = useCallback(
    async (routineId: string) => {
      if (!uid) return;
      const current = weightRoutinesRef.current;
      if (current.length <= 1) return;
      if (!current.some((r) => r.id === routineId)) return;

      const next = current.filter((r) => r.id !== routineId);
      weightRoutinesRef.current = next;
      setWeightRoutines(next);
      saveLocalWeightRoutines(uid, next);

      if (activeRoutineIdRef.current === routineId) {
        const fallbackId = next[0].id;
        activeRoutineIdRef.current = fallbackId;
        setActiveRoutineId(fallbackId);
        saveActiveWeightRoutineId(uid, fallbackId);
      }

      if (localOnlyRef.current) return;
      try {
        await deleteWeightRoutineDoc(uid, routineId);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          localOnlyRef.current = true;
          return;
        }
        throw err;
      }
    },
    [uid]
  );

  return {
    weightRoutines,
    activeWeightRoutine,
    weightRoutinesReady: Boolean(uid) && loadedUid === uid,
    weightRoutinesCloudSynced: Boolean(uid) && cloudSyncedUid === uid,
    selectWeightRoutine,
    upsertWeightRoutine,
    removeWeightRoutine
  };
}
