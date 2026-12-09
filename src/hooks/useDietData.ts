import { useCallback, useEffect, useState } from "react";
import {
  deleteMealDoc,
  saveBodyProfileDoc,
  saveDailyInsightDoc,
  saveMealDoc,
  subscribeBodyProfile,
  subscribeDailyInsights,
  subscribeMeals
} from "../lib/dietRepo";
import type { DailyAiInsight, MealLog, UserBodyProfile } from "../types/diet";

export interface UseDietDataResult {
  bodyProfile: UserBodyProfile | null;
  meals: MealLog[];
  insightsByDate: Record<string, DailyAiInsight>;
  dietSyncError: string | null;
  saveProfile: (profile: UserBodyProfile) => Promise<void>;
  upsertMeal: (meal: MealLog) => Promise<void>;
  removeMeal: (mealId: string) => Promise<void>;
  saveDailyInsight: (insight: DailyAiInsight) => Promise<void>;
}

export function useDietData(uid: string | null): UseDietDataResult {
  const [bodyProfile, setBodyProfile] = useState<UserBodyProfile | null>(null);
  const [meals, setMeals] = useState<MealLog[]>([]);
  const [insightsByDate, setInsightsByDate] = useState<Record<string, DailyAiInsight>>({});
  const [dietSyncError, setDietSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setBodyProfile(null);
      setMeals([]);
      setInsightsByDate({});
      setDietSyncError(null);
      return;
    }

    let cancelled = false;
    setDietSyncError(null);

    const handleErr = (err: Error) => {
      if (cancelled) return;
      const msg = String(err.message || "");
      if (msg.includes("permission") || msg.includes("PERMISSION_DENIED")) {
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

    return () => {
      cancelled = true;
      unsubProfile();
      unsubMeals();
      unsubInsights();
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
    insightsByDate,
    dietSyncError,
    saveProfile,
    upsertMeal,
    removeMeal,
    saveDailyInsight
  };
}
