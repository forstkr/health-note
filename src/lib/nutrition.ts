import type {
  ActivityLevel,
  DailyAiInsight,
  DietGoal,
  FavoriteFood,
  Gender,
  MealFoodItem,
  MealLog,
  MealType,
  UserBodyProfile,
  WeeklyAiInsight
} from "../types/diet";
import { clamp, toLocalDateStr } from "./format";

export const MEAL_TYPE_META: Record<
  MealType,
  { label: string; color: string; bg: string }
> = {
  breakfast: { label: "아침", color: "#b45309", bg: "#fef3c7" },
  lunch: { label: "점심", color: "#0a7b56", bg: "rgba(13, 148, 104, 0.1)" },
  dinner: { label: "저녁", color: "#141518", bg: "#f4f5f7" },
  snack: { label: "간식", color: "#5c606b", bg: "#f4f5f7" }
};

export const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

export const GOAL_LABELS: Record<DietGoal, string> = {
  lose: "체지방 감량",
  maintain: "체중 유지",
  gain: "근성장 · 증량"
};

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  low: "적음 (주로 앉아서 생활)",
  moderate: "보통 (주 3~4회 운동)",
  high: "많음 (주 5회 이상 고강도)"
};

/**
 * Calculates daily calorie & macro targets using Mifflin-St Jeor BMR + TDEE + goal adjustment.
 */
export function calculateDailyNutritionTargets(params: {
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: DietGoal;
}): {
  targetCalories: number;
  targetCarbsG: number;
  targetProteinG: number;
  targetFatG: number;
} {
  const age = clamp(Math.round(params.age), 10, 120);
  const heightCm = clamp(params.heightCm, 100, 250);
  const weightKg = clamp(params.weightKg, 25, 300);

  // Mifflin-St Jeor BMR
  const bmr =
    params.gender === "male"
      ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
      : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;

  const activityMultiplier =
    params.activityLevel === "low"
      ? 1.3
      : params.activityLevel === "high"
        ? 1.65
        : 1.48;

  const tdee = bmr * activityMultiplier;

  const goalAdjustment =
    params.goal === "lose" ? -350 : params.goal === "gain" ? 250 : 0;

  const targetCalories = clamp(
    Math.round((tdee + goalAdjustment) / 10) * 10,
    1100,
    5000
  );

  // Protein: 1.6~2.0 g/kg for active fitness goals
  const proteinFactor =
    params.goal === "lose" ? 1.8 : params.goal === "gain" ? 1.9 : 1.6;
  const targetProteinG = clamp(Math.round(weightKg * proteinFactor), 45, 300);

  // Fat: ~25% of calories
  const targetFatG = clamp(Math.round((targetCalories * 0.25) / 9), 25, 200);

  // Remaining calories -> Carbs
  const remainingKcal = Math.max(
    160,
    targetCalories - targetProteinG * 4 - targetFatG * 9
  );
  const targetCarbsG = clamp(Math.round(remainingKcal / 4), 40, 800);

  return {
    targetCalories,
    targetCarbsG,
    targetProteinG,
    targetFatG
  };
}

export function generateMealId(): string {
  return `meal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeMealItem(raw: unknown): MealFoodItem | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.name || "").trim().slice(0, 50);
  if (!name) return null;
  return {
    name,
    amount: String(obj.amount || "1인분").trim().slice(0, 30) || "1인분",
    calories: clamp(Math.round(Number(obj.calories) || 0), 0, 5000),
    carbsG: Math.round(clamp(Number(obj.carbsG) || 0, 0, 500) * 10) / 10,
    proteinG: Math.round(clamp(Number(obj.proteinG) || 0, 0, 300) * 10) / 10,
    fatG: Math.round(clamp(Number(obj.fatG) || 0, 0, 300) * 10) / 10
  };
}

export function normalizeMealLog(raw: unknown): MealLog | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  const dateStr =
    typeof obj.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)
      ? obj.date
      : toLocalDateStr(new Date());

  const mealType: MealType =
    obj.mealType === "breakfast" ||
    obj.mealType === "lunch" ||
    obj.mealType === "dinner" ||
    obj.mealType === "snack"
      ? obj.mealType
      : "lunch";

  const items = Array.isArray(obj.items)
    ? obj.items
        .slice(0, 30)
        .map((it) => normalizeMealItem(it))
        .filter((it): it is MealFoodItem => it !== null)
    : [];

  const title =
    String(obj.title || MEAL_TYPE_META[mealType].label)
      .trim()
      .slice(0, 80) || MEAL_TYPE_META[mealType].label;

  return {
    id:
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 100)
        : generateMealId(),
    date: dateStr,
    loggedAt:
      typeof obj.loggedAt === "string" && obj.loggedAt.trim()
        ? obj.loggedAt.trim().slice(0, 50)
        : nowIso,
    mealType,
    inputText: typeof obj.inputText === "string" ? obj.inputText.trim().slice(0, 500) : "",
    hasPhoto: Boolean(obj.hasPhoto),
    title,
    items,
    calories: clamp(Math.round(Number(obj.calories) || 0), 0, 10000),
    carbsG: Math.round(clamp(Number(obj.carbsG) || 0, 0, 1000) * 10) / 10,
    proteinG: Math.round(clamp(Number(obj.proteinG) || 0, 0, 500) * 10) / 10,
    fatG: Math.round(clamp(Number(obj.fatG) || 0, 0, 500) * 10) / 10,
    aiComment: typeof obj.aiComment === "string" ? obj.aiComment.trim().slice(0, 600) : "",
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 50)
        : nowIso
  };
}

export function normalizeBodyProfile(raw: unknown): UserBodyProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const gender: Gender = obj.gender === "female" ? "female" : "male";
  const age = clamp(Math.round(Number(obj.age) || 30), 10, 120);
  const heightCm = clamp(Math.round(Number(obj.heightCm) || 170), 100, 250);
  const weightKg = Math.round(clamp(Number(obj.weightKg) || 68, 25, 300) * 10) / 10;
  const activityLevel: ActivityLevel =
    obj.activityLevel === "low" || obj.activityLevel === "high"
      ? obj.activityLevel
      : "moderate";
  const goal: DietGoal =
    obj.goal === "lose" || obj.goal === "gain" ? obj.goal : "maintain";

  const computed = calculateDailyNutritionTargets({
    gender,
    age,
    heightCm,
    weightKg,
    activityLevel,
    goal
  });

  return {
    gender,
    age,
    heightCm,
    weightKg,
    activityLevel,
    goal,
    targetCalories: clamp(
      Math.round(Number(obj.targetCalories) || computed.targetCalories),
      800,
      6000
    ),
    targetCarbsG: clamp(
      Math.round(Number(obj.targetCarbsG) || computed.targetCarbsG),
      0,
      1000
    ),
    targetProteinG: clamp(
      Math.round(Number(obj.targetProteinG) || computed.targetProteinG),
      0,
      500
    ),
    targetFatG: clamp(
      Math.round(Number(obj.targetFatG) || computed.targetFatG),
      0,
      300
    ),
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 50)
        : new Date().toISOString()
  };
}

export function normalizeDailyInsight(raw: unknown): DailyAiInsight | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(obj.date)) {
    return null;
  }

  const goodPoints = Array.isArray(obj.goodPoints)
    ? obj.goodPoints
        .slice(0, 10)
        .map((s) => String(s || "").trim().slice(0, 300))
        .filter(Boolean)
    : [];
  const suggestions = Array.isArray(obj.suggestions)
    ? obj.suggestions
        .slice(0, 10)
        .map((s) => String(s || "").trim().slice(0, 300))
        .filter(Boolean)
    : [];

  return {
    date: obj.date,
    score: clamp(Math.round(Number(obj.score) || 75), 0, 100),
    headline:
      String(obj.headline || "오늘의 식단·운동 분석").trim().slice(0, 120) ||
      "오늘의 식단·운동 분석",
    summary:
      String(obj.summary || "분석 결과를 확인해 보세요.").trim().slice(0, 1000) ||
      "분석 결과를 확인해 보세요.",
    goodPoints,
    suggestions,
    workoutSummary:
      typeof obj.workoutSummary === "string" ? obj.workoutSummary.trim().slice(0, 300) : "",
    mealCalories: clamp(Math.round(Number(obj.mealCalories) || 0), 0, 20000),
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 50)
        : new Date().toISOString()
  };
}

export function normalizeWeeklyInsight(raw: unknown): WeeklyAiInsight | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.weekStart !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(obj.weekStart) ||
    typeof obj.weekEnd !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(obj.weekEnd)
  ) {
    return null;
  }

  const goodPoints = Array.isArray(obj.goodPoints)
    ? obj.goodPoints
        .slice(0, 10)
        .map((s) => String(s || "").trim().slice(0, 300))
        .filter(Boolean)
    : [];
  const suggestions = Array.isArray(obj.suggestions)
    ? obj.suggestions
        .slice(0, 10)
        .map((s) => String(s || "").trim().slice(0, 300))
        .filter(Boolean)
    : [];

  return {
    weekStart: obj.weekStart,
    weekEnd: obj.weekEnd,
    score: clamp(Math.round(Number(obj.score) || 75), 0, 100),
    headline:
      String(obj.headline || "주간 식단·운동 분석").trim().slice(0, 120) ||
      "주간 식단·운동 분석",
    summary:
      String(obj.summary || "이번 주 기록된 식단과 운동을 분석했어요.")
        .trim()
        .slice(0, 1000) || "이번 주 기록된 식단과 운동을 분석했어요.",
    goodPoints,
    suggestions,
    workoutSummary:
      typeof obj.workoutSummary === "string" ? obj.workoutSummary.trim().slice(0, 300) : "",
    avgDailyCalories: clamp(Math.round(Number(obj.avgDailyCalories) || 0), 0, 20000),
    mealDaysCount: clamp(Math.round(Number(obj.mealDaysCount) || 0), 0, 7),
    workoutDaysCount: clamp(Math.round(Number(obj.workoutDaysCount) || 0), 0, 7),
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 50)
        : new Date().toISOString()
  };
}

export function sortMealsDesc(list: MealLog[]): MealLog[] {
  const order: Record<MealType, number> = {
    snack: 4,
    dinner: 3,
    lunch: 2,
    breakfast: 1
  };
  return list.toSorted((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (order[a.mealType] !== order[b.mealType]) {
      return order[b.mealType] - order[a.mealType];
    }
    return String(b.loggedAt || "").localeCompare(String(a.loggedAt || ""));
  });
}

export function getDefaultMealTypeByHour(date: Date = new Date()): MealType {
  const h = date.getHours();
  if (h >= 5 && h < 11) return "breakfast";
  if (h >= 11 && h < 16) return "lunch";
  if (h >= 16 && h < 22) return "dinner";
  return "snack";
}

export function generateFavoriteFoodId(): string {
  return `fav_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeFavoriteFood(raw: unknown): FavoriteFood | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.name || "").trim().slice(0, 60);
  if (!name) return null;

  const items = Array.isArray(obj.items)
    ? obj.items
        .slice(0, 30)
        .map((it) => normalizeMealItem(it))
        .filter((it): it is MealFoodItem => it !== null)
    : [];

  return {
    id:
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 100)
        : generateFavoriteFoodId(),
    name,
    calories: clamp(Math.round(Number(obj.calories) || 0), 0, 10000),
    carbsG: Math.round(clamp(Number(obj.carbsG) || 0, 0, 1000) * 10) / 10,
    proteinG: Math.round(clamp(Number(obj.proteinG) || 0, 0, 500) * 10) / 10,
    fatG: Math.round(clamp(Number(obj.fatG) || 0, 0, 500) * 10) / 10,
    items,
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 50)
        : new Date().toISOString()
  };
}

export function sortFavoriteFoodsDesc(list: FavoriteFood[]): FavoriteFood[] {
  return list.toSorted((a, b) =>
    String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
  );
}

/**
 * Returns true when user text mentions 2 or more distinct meal slots
 * (아침/점심/저녁/간식/야식/아점), enabling automatic batch meal splitting.
 */
export function hasMultipleMealTypesInText(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;

  const detected = new Set<string>();
  if (/(?:^|[\s,./\-\n])(아침|조식|아점)/.test(cleaned)) detected.add("breakfast");
  if (/(?:^|[\s,./\-\n])(점심|중식)/.test(cleaned)) detected.add("lunch");
  if (/(?:^|[\s,./\-\n])(저녁|석식)/.test(cleaned)) detected.add("dinner");
  if (/(?:^|[\s,./\-\n])(간식|야식|디저트)/.test(cleaned)) detected.add("snack");

  return detected.size >= 2;
}
