import { useCallback, useEffect, useRef, useState } from "react";
import {
  normalizeBodyWeightEntry,
  sortBodyWeightsAsc,
  type BodyWeightEntry
} from "../lib/bodyWeight";
import {
  deleteBodyWeightDoc,
  loadLocalBodyWeights,
  saveBodyWeightDoc,
  saveLocalBodyWeights,
  subscribeBodyWeights
} from "../lib/bodyWeightRepo";

export interface UseBodyWeightDataResult {
  bodyWeights: BodyWeightEntry[];
  upsertBodyWeight: (entry: BodyWeightEntry) => Promise<void>;
  removeBodyWeight: (date: string) => Promise<void>;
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

export function useBodyWeightData(uid: string | null): UseBodyWeightDataResult {
  const [bodyWeights, setBodyWeights] = useState<BodyWeightEntry[]>([]);
  const localOnlyRef = useRef(false);

  useEffect(() => {
    if (!uid) {
      setBodyWeights([]);
      localOnlyRef.current = false;
      return;
    }

    let cancelled = false;
    let syncedLocal = false;
    localOnlyRef.current = false;

    const cached = loadLocalBodyWeights(uid);
    setBodyWeights(cached);

    const unsub = subscribeBodyWeights(
      uid,
      (cloudList) => {
        if (cancelled) return;
        localOnlyRef.current = false;

        if (!syncedLocal && cloudList.length === 0 && cached.length > 0) {
          syncedLocal = true;
          cached.forEach((entry) => {
            void saveBodyWeightDoc(uid, entry).catch(() => {});
          });
          setBodyWeights(cached);
          return;
        }

        syncedLocal = true;
        setBodyWeights(cloudList);
        saveLocalBodyWeights(uid, cloudList);
      },
      (err) => {
        if (cancelled) return;
        if (isPermissionDeniedError(err)) {
          // Graceful fallback until user publishes updated firestore.rules
          localOnlyRef.current = true;
        }
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [uid]);

  const upsertBodyWeight = useCallback(
    async (entry: BodyWeightEntry) => {
      if (!uid) return;
      const normalized = normalizeBodyWeightEntry({
        ...entry,
        updatedAt: new Date().toISOString()
      });
      if (!normalized) return;

      setBodyWeights((prev) => {
        const next = sortBodyWeightsAsc([
          ...prev.filter((item) => item.date !== normalized.date),
          normalized
        ]);
        saveLocalBodyWeights(uid, next);
        return next;
      });

      if (localOnlyRef.current) return;
      try {
        await saveBodyWeightDoc(uid, normalized);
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

  const removeBodyWeight = useCallback(
    async (date: string) => {
      if (!uid) return;
      setBodyWeights((prev) => {
        const next = prev.filter((item) => item.date !== date);
        saveLocalBodyWeights(uid, next);
        return next;
      });

      if (localOnlyRef.current) return;
      try {
        await deleteBodyWeightDoc(uid, date);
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
    bodyWeights,
    upsertBodyWeight,
    removeBodyWeight
  };
}
