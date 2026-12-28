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

export function useWeightData(uid: string | null): UseWeightDataResult {
  const fallbackDefaults = useMemo(() => createDefaultWeightRoutines(), []);
  const [weightRoutines, setWeightRoutines] = useState<WeightRoutine[]>(fallbackDefaults);
  const [activeRoutineId, setActiveRoutineId] = useState<string>(fallbackDefaults[0].id);
  const localOnlyRef = useRef(false);

  useEffect(() => {
    if (!uid) {
      const defaults = createDefaultWeightRoutines();
      setWeightRoutines(defaults);
      setActiveRoutineId(defaults[0].id);
      localOnlyRef.current = false;
      return;
    }

    let cancelled = false;
    let initialSeeded = false;
    localOnlyRef.current = false;

    const cached = loadLocalWeightRoutines(uid);
    const initialList = cached.length > 0 ? cached : createDefaultWeightRoutines();
    if (cached.length === 0) {
      saveLocalWeightRoutines(uid, initialList);
    }
    setWeightRoutines(initialList);

    const savedActiveId = loadActiveWeightRoutineId(uid);
    if (savedActiveId && initialList.some((r) => r.id === savedActiveId)) {
      setActiveRoutineId(savedActiveId);
    } else {
      setActiveRoutineId(initialList[0].id);
    }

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
          setWeightRoutines(initialList);
          return;
        }

        initialSeeded = true;
        if (cloudList.length > 0) {
          setWeightRoutines(cloudList);
          saveLocalWeightRoutines(uid, cloudList);
          setActiveRoutineId((prev) =>
            cloudList.some((r) => r.id === prev) ? prev : cloudList[0].id
          );
        }
      },
      (err) => {
        if (cancelled) return;
        if (isPermissionDeniedError(err)) {
          // Graceful local fallback until updated firestore.rules is published
          localOnlyRef.current = true;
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

      setWeightRoutines((prev) => {
        const next = sortWeightRoutines([
          ...prev.filter((r) => r.id !== normalized.id),
          normalized
        ]);
        saveLocalWeightRoutines(uid, next);
        return next;
      });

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
      setWeightRoutines((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((r) => r.id !== routineId);
        saveLocalWeightRoutines(uid, next);
        setActiveRoutineId((curr) => {
          if (curr !== routineId) return curr;
          const fallbackId = next[0].id;
          saveActiveWeightRoutineId(uid, fallbackId);
          return fallbackId;
        });
        return next;
      });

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
    selectWeightRoutine,
    upsertWeightRoutine,
    removeWeightRoutine
  };
}
