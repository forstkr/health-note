import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Unsubscribe
} from "firebase/firestore";
import type { DailyAiInsight, MealLog, UserBodyProfile } from "../types/diet";
import { db } from "./firebase";
import {
  normalizeBodyProfile,
  normalizeDailyInsight,
  normalizeMealLog,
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
