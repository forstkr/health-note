import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteFavoriteFoodDoc,
  deleteMealDoc,
  loadLocalFavoriteFoods,
  saveBodyProfileDoc,
  saveDailyInsightDoc,
  saveFavoriteFoodDoc,
  saveLocalFavoriteFoods,
  saveMealDoc,
  subscribeBodyProfile,
  subscribeDailyInsights,
  subscribeFavoriteFoods,
  subscribeMeals
} from "../lib/dietRepo";
import { normalizeFavoriteFood, sortFavoriteFoodsDesc } from "../lib/nutrition";
import type {
  DailyAiInsight,
  FavoriteFood,
  MealLog,
  UserBodyProfile
} from "../types/diet";

export interface UseDietDataResult {
  bodyProfile: UserBodyProfile | null;
  meals: MealLog[];
  favoriteFoods: FavoriteFood[];
  insightsByDate: Record<string, DailyAiInsight>;
  dietSyncError: string | null;
  saveProfile: (profile: UserBodyProfile) => Promise<void>;
  upsertMeal: (meal: MealLog) => Promise<void>;
  removeMeal: (mealId: string) => Promise<void>;
  upsertFavoriteFood: (food: FavoriteFood) => Promise<void>;
  removeFavoriteFood: (favId: string) => Promise<void>;
  saveDailyInsight: (insight: DailyAiInsight) => Promise<void>;
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  const msg =
    err instanceof Error ? err.message : String(err || "");
  return (
    code.includes("permission-denied") ||
    msg.includes("permission") ||
    msg.includes("PERMISSION_DENIED")
  );
}

export function useDietData(uid: string | null): UseDietDataResult {
  const [bodyProfile, setBodyProfile] = useState<UserBodyProfile | null>(null);
  const [meals, setMeals] = useState<MealLog[]>([]);
  const [favoriteFoods, setFavoriteFoods] = useState<FavoriteFood[]>([]);
  const [insightsByDate, setInsightsByDate] = useState<Record<string, DailyAiInsight>>({});
  const [dietSyncError, setDietSyncError] = useState<string | null>(null);
  const favLocalOnlyRef = useRef(false);

  useEffect(() => {
    if (!uid) {
      setBodyProfile(null);
      setMeals([]);
      setFavoriteFoods([]);
      setInsightsByDate({});
      setDietSyncError(null);
      favLocalOnlyRef.current = false;
      return;
    }

    let cancelled = false;
    let syncedLocalFavs = false;
    favLocalOnlyRef.current = false;
    setDietSyncError(null);

    const cachedFavs = loadLocalFavoriteFoods(uid);
    setFavoriteFoods(cachedFavs);

    const handleErr = (err: Error) => {
      if (cancelled) return;
      if (isPermissionDeniedError(err)) {
        setDietSyncError(
          "식단·프로필 저장을 위해 Firebase 콘솔의 Firestore 규칙(Rules)을 최신 firestore.rules로 업데이트해 주세요."
        );
      }
    };

    const unsubProfile = subscribeBodyProfile(
      uid,
      (p) => {
        if (!cancelled) setBodyProfile(p);
      },
      handleErr
    );
    const unsubMeals = subscribeMeals(
      uid,
      (list) => {
        if (!cancelled) setMeals(list);
      },
      handleErr
    );
    const unsubInsights = subscribeDailyInsights(
      uid,
      (map) => {
        if (!cancelled) setInsightsByDate(map);
      },
      handleErr
    );
    const unsubFavs = subscribeFavoriteFoods(
      uid,
      (cloudList) => {
        if (cancelled) return;
        favLocalOnlyRef.current = false;
        if (!syncedLocalFavs && cloudList.length === 0 && cachedFavs.length > 0) {
          syncedLocalFavs = true;
          cachedFavs.forEach((fav) => {
            void saveFavoriteFoodDoc(uid, fav).catch(() => {});
          });
          setFavoriteFoods(cachedFavs);
          return;
        }
        syncedLocalFavs = true;
        setFavoriteFoods(cloudList);
        saveLocalFavoriteFoods(uid, cloudList);
      },
      (err) => {
        if (cancelled) return;
        if (isPermissionDeniedError(err)) {
          // Graceful fallback until user publishes updated firestore.rules
          favLocalOnlyRef.current = true;
        }
      }
    );

    return () => {
      cancelled = true;
      unsubProfile();
      unsubMeals();
      unsubInsights();
      unsubFavs();
    };
  }, [uid]);

  const saveProfile = useCallback(
    async (profile: UserBodyProfile) => {
      if (!uid) return;
      await saveBodyProfileDoc(uid, profile);
    },
    [uid]
  );

  const upsertMeal = useCallback(
    async (meal: MealLog) => {
      if (!uid) return;
      await saveMealDoc(uid, meal);
    },
    [uid]
  );

  const removeMeal = useCallback(
    async (mealId: string) => {
      if (!uid) return;
      await deleteMealDoc(uid, mealId);
    },
    [uid]
  );

  const upsertFavoriteFood = useCallback(
    async (food: FavoriteFood) => {
      if (!uid) return;
      const normalized = normalizeFavoriteFood({
        ...food,
        updatedAt: new Date().toISOString()
      });
      if (!normalized) return;

      setFavoriteFoods((prev) => {
        const next = sortFavoriteFoodsDesc([
          normalized,
          ...prev.filter((item) => item.id !== normalized.id)
        ]);
        saveLocalFavoriteFoods(uid, next);
        return next;
      });

      if (favLocalOnlyRef.current) return;
      try {
        await saveFavoriteFoodDoc(uid, normalized);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          favLocalOnlyRef.current = true;
          return;
        }
        throw err;
      }
    },
    [uid]
  );

  const removeFavoriteFood = useCallback(
    async (favId: string) => {
      if (!uid) return;
      setFavoriteFoods((prev) => {
        const next = prev.filter((item) => item.id !== favId);
        saveLocalFavoriteFoods(uid, next);
        return next;
      });

      if (favLocalOnlyRef.current) return;
      try {
        await deleteFavoriteFoodDoc(uid, favId);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          favLocalOnlyRef.current = true;
          return;
        }
        throw err;
      }
    },
    [uid]
  );

  const saveDailyInsight = useCallback(
    async (insight: DailyAiInsight) => {
      if (!uid) return;
      await saveDailyInsightDoc(uid, insight);
    },
    [uid]
  );

  return {
    bodyProfile,
    meals,
    favoriteFoods,
    insightsByDate,
    dietSyncError,
    saveProfile,
    upsertMeal,
    removeMeal,
    upsertFavoriteFood,
    removeFavoriteFood,
    saveDailyInsight
  };
}
