import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Unsubscribe
} from "firebase/firestore";
import type {
  DailyAiInsight,
  FavoriteFood,
  MealLog,
  UserBodyProfile,
  WeeklyAiInsight
} from "../types/diet";
import { db } from "./firebase";
import {
  normalizeBodyProfile,
  normalizeDailyInsight,
  normalizeFavoriteFood,
  normalizeMealLog,
  normalizeWeeklyInsight,
  sortFavoriteFoodsDesc,
  sortMealsDesc
} from "./nutrition";

function bodyProfileDocRef(uid: string) {
  return doc(db, "users", uid, "profile", "body");
}

function mealsColRef(uid: string) {
  return collection(db, "users", uid, "meals");
}

function mealDocRef(uid: string, mealId: string) {
  return doc(db, "users", uid, "meals", mealId);
}

function insightsColRef(uid: string) {
  return collection(db, "users", uid, "dailyInsights");
}

function insightDocRef(uid: string, date: string) {
  return doc(db, "users", uid, "dailyInsights", date);
}

function weeklyInsightsColRef(uid: string) {
  return collection(db, "users", uid, "weeklyInsights");
}

function weeklyInsightDocRef(uid: string, weekStart: string) {
  return doc(db, "users", uid, "weeklyInsights", weekStart);
}

function weeklyInsightsStorageKey(uid: string): string {
  return `health_note_weekly_insights_v1_${uid}`;
}

function favoriteFoodsColRef(uid: string) {
  return collection(db, "users", uid, "favoriteFoods");
}

function favoriteFoodDocRef(uid: string, favId: string) {
  return doc(db, "users", uid, "favoriteFoods", favId);
}

function favoriteFoodsStorageKey(uid: string): string {
  return `health_note_favorite_foods_v1_${uid}`;
}

export function subscribeBodyProfile(
  uid: string,
  onData: (profile: UserBodyProfile | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    bodyProfileDocRef(uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(normalizeBodyProfile(snap.data()));
    },
    (err) => onError(err)
  );
}

export function subscribeMeals(
  uid: string,
  onData: (meals: MealLog[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    mealsColRef(uid),
    (snap) => {
      const items = snap.docs
        .map((d) => normalizeMealLog({ ...d.data(), id: d.id }))
        .filter((m): m is MealLog => m !== null);
      onData(sortMealsDesc(items));
    },
    (err) => onError(err)
  );
}

export function subscribeDailyInsights(
  uid: string,
  onData: (insights: Record<string, DailyAiInsight>) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    insightsColRef(uid),
    (snap) => {
      const map: Record<string, DailyAiInsight> = {};
      snap.docs.forEach((d) => {
        const normalized = normalizeDailyInsight({ ...d.data(), date: d.id });
        if (normalized) {
          map[normalized.date] = normalized;
        }
      });
      onData(map);
    },
    (err) => onError(err)
  );
}

export async function saveBodyProfileDoc(
  uid: string,
  profile: UserBodyProfile
): Promise<void> {
  const normalized = normalizeBodyProfile({
    ...profile,
    updatedAt: new Date().toISOString()
  });
  if (!normalized) throw new Error("유효하지 않은 프로필 정보입니다.");
  await setDoc(bodyProfileDocRef(uid), normalized);
}

export async function saveMealDoc(uid: string, meal: MealLog): Promise<void> {
  const normalized = normalizeMealLog({
    ...meal,
    updatedAt: new Date().toISOString()
  });
  if (!normalized) throw new Error("유효하지 않은 식단 데이터입니다.");
  await setDoc(mealDocRef(uid, normalized.id), normalized);
}

export async function deleteMealDoc(uid: string, mealId: string): Promise<void> {
  await deleteDoc(mealDocRef(uid, mealId));
}

export async function saveDailyInsightDoc(
  uid: string,
  insight: DailyAiInsight
): Promise<void> {
  const normalized = normalizeDailyInsight({
    ...insight,
    updatedAt: new Date().toISOString()
  });
  if (!normalized) throw new Error("유효하지 않은 분석 결과입니다.");
  await setDoc(insightDocRef(uid, normalized.date), normalized);
}

export function loadLocalFavoriteFoods(uid: string): FavoriteFood[] {
  try {
    const raw = window.localStorage.getItem(favoriteFoodsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortFavoriteFoodsDesc(
      parsed
        .map((item) => normalizeFavoriteFood(item))
        .filter((f): f is FavoriteFood => f !== null)
    );
  } catch {
    return [];
  }
}

export function saveLocalFavoriteFoods(uid: string, list: FavoriteFood[]): void {
  try {
    window.localStorage.setItem(
      favoriteFoodsStorageKey(uid),
      JSON.stringify(sortFavoriteFoodsDesc(list))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function subscribeFavoriteFoods(
  uid: string,
  onData: (foods: FavoriteFood[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    favoriteFoodsColRef(uid),
    (snap) => {
      const items = snap.docs
        .map((d) => normalizeFavoriteFood({ ...d.data(), id: d.id }))
        .filter((f): f is FavoriteFood => f !== null);
      onData(sortFavoriteFoodsDesc(items));
    },
    (err) => onError(err)
  );
}

export async function saveFavoriteFoodDoc(
  uid: string,
  food: FavoriteFood
): Promise<void> {
  const normalized = normalizeFavoriteFood({
    ...food,
    updatedAt: new Date().toISOString()
  });
  if (!normalized) throw new Error("유효하지 않은 즐겨찾기 음식 데이터입니다.");
  await setDoc(favoriteFoodDocRef(uid, normalized.id), normalized);
}

export async function deleteFavoriteFoodDoc(
  uid: string,
  favId: string
): Promise<void> {
  await deleteDoc(favoriteFoodDocRef(uid, favId));
}

export function loadLocalWeeklyInsights(
  uid: string
): Record<string, WeeklyAiInsight> {
  try {
    const raw = window.localStorage.getItem(weeklyInsightsStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const map: Record<string, WeeklyAiInsight> = {};
    Object.entries(parsed as Record<string, unknown>).forEach(([key, val]) => {
      const normalized = normalizeWeeklyInsight({
        ...(val && typeof val === "object" ? val : {}),
        weekStart: key
      });
      if (normalized) {
        map[normalized.weekStart] = normalized;
      }
    });
    return map;
  } catch {
    return {};
  }
}

export function saveLocalWeeklyInsights(
  uid: string,
  map: Record<string, WeeklyAiInsight>
): void {
  try {
    window.localStorage.setItem(
      weeklyInsightsStorageKey(uid),
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function subscribeWeeklyInsights(
  uid: string,
  onData: (insights: Record<string, WeeklyAiInsight>) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    weeklyInsightsColRef(uid),
    (snap) => {
      const map: Record<string, WeeklyAiInsight> = {};
      snap.docs.forEach((d) => {
        const normalized = normalizeWeeklyInsight({
          ...d.data(),
          weekStart: d.id
        });
        if (normalized) {
          map[normalized.weekStart] = normalized;
        }
      });
      onData(map);
    },
    (err) => onError(err)
  );
}

export async function saveWeeklyInsightDoc(
  uid: string,
  insight: WeeklyAiInsight
): Promise<void> {
  const normalized = normalizeWeeklyInsight({
    ...insight,
    updatedAt: new Date().toISOString()
  });
  if (!normalized) throw new Error("유효하지 않은 주간 분석 결과입니다.");
  await setDoc(weeklyInsightDocRef(uid, normalized.weekStart), normalized);
}
