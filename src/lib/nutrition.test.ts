import { describe, expect, it } from "vitest";
import {
  calculateDailyNutritionTargets,
  hasMultipleMealTypesInText,
  normalizeBodyProfile,
  normalizeDailyInsight,
  normalizeFavoriteFood,
  normalizeMealLog,
  normalizeWeeklyInsight,
  sortFavoriteFoodsDesc
} from "./nutrition";

describe("nutrition calculations and normalizers", () => {
  it("computes realistic daily calories and macros for weight loss and muscle gain", () => {
    const lose = calculateDailyNutritionTargets({
      gender: "male",
      age: 30,
      heightCm: 175,
      weightKg: 75,
      activityLevel: "moderate",
      goal: "lose"
    });
    const gain = calculateDailyNutritionTargets({
      gender: "male",
      age: 30,
      heightCm: 175,
      weightKg: 75,
      activityLevel: "moderate",
      goal: "gain"
    });

    expect(lose.targetCalories).toBeGreaterThan(1500);
    expect(lose.targetCalories).toBeLessThan(gain.targetCalories);
    expect(lose.targetProteinG).toBe(135); // 75 * 1.8
    expect(gain.targetProteinG).toBe(143); // round(75 * 1.9)
  });

  it("normalizes meal logs and food items safely within Firestore rule bounds", () => {
    const meal = normalizeMealLog({
      id: "meal_1",
      date: "2026-12-08",
      mealType: "lunch",
      title: "닭가슴살 도시락",
      calories: 540.4,
      carbsG: 52.34,
      proteinG: 43.12,
      fatG: 12.67,
      items: [
        { name: "닭가슴살", amount: "150g", calories: 165, carbsG: 0, proteinG: 35, fatG: 2 }
      ]
    });

    expect(meal).not.toBeNull();
    expect(meal!.calories).toBe(540);
    expect(meal!.carbsG).toBe(52.3);
    expect(meal!.proteinG).toBe(43.1);
    expect(meal!.items).toHaveLength(1);
  });

  it("normalizes body profile and daily insight safely", () => {
    const profile = normalizeBodyProfile({
      gender: "female",
      age: 28,
      heightCm: 163,
      weightKg: 54,
      activityLevel: "moderate",
      goal: "lose"
    });
    expect(profile).not.toBeNull();
    expect(profile!.targetCalories).toBeGreaterThan(1100);

    const insight = normalizeDailyInsight({
      date: "2026-12-08",
      score: 120,
      headline: "단백질 섭취가 훌륭해요",
      summary: "오늘 계단 30분과 잘 맞는 식단입니다.",
      goodPoints: ["단백질 목표 달성"],
      suggestions: ["수분 보충을 늘려보세요"],
      workoutSummary: "천국의계단 30분",
      mealCalories: 1650
    });
    expect(insight).not.toBeNull();
    expect(insight!.score).toBe(100);
  });

  it("normalizes and sorts favorite foods safely within Firestore rule bounds", () => {
    expect(normalizeFavoriteFood({ name: "   " })).toBeNull();

    const favA = normalizeFavoriteFood({
      id: "fav_1",
      name: "  닭가슴살 100g  ",
      calories: 110.6,
      carbsG: 0.44,
      proteinG: 23.46,
      fatG: 1.24,
      items: [],
      updatedAt: "2026-12-10T01:00:00.000Z"
    });
    const favB = normalizeFavoriteFood({
      id: "fav_2",
      name: "프로틴 쉐이크",
      calories: 120,
      carbsG: 4,
      proteinG: 24,
      fatG: 1,
      items: [],
      updatedAt: "2026-12-11T01:00:00.000Z"
    });

    expect(favA).not.toBeNull();
    expect(favA!.name).toBe("닭가슴살 100g");
    expect(favA!.calories).toBe(111);
    expect(favA!.proteinG).toBe(23.5);

    const sorted = sortFavoriteFoodsDesc([favA!, favB!]);
    expect(sorted.map((f) => f.id)).toEqual(["fav_2", "fav_1"]);
  });

  it("normalizes weekly AI insights safely within Firestore rule bounds", () => {
    expect(normalizeWeeklyInsight({ weekStart: "invalid", weekEnd: "2026-12-12" })).toBeNull();

    const weekly = normalizeWeeklyInsight({
      weekStart: "2026-12-06",
      weekEnd: "2026-12-12",
      score: 105,
      headline: "꾸준한 계단 운동과 안정적인 단백질 섭취",
      summary: "이번 주 4회 운동을 잘 챙겼어요.",
      goodPoints: ["주 4회 유산소 달성"],
      suggestions: ["주말 저녁 탄수화물 양을 조금 줄여보세요"],
      workoutSummary: "운동 4회 · 2시간 10분",
      avgDailyCalories: 1840.7,
      mealDaysCount: 9,
      workoutDaysCount: 4
    });

    expect(weekly).not.toBeNull();
    expect(weekly!.score).toBe(100);
    expect(weekly!.avgDailyCalories).toBe(1841);
    expect(weekly!.mealDaysCount).toBe(7);
    expect(weekly!.workoutDaysCount).toBe(4);
  });

  it("detects when input text contains two or more distinct meal types", () => {
    expect(hasMultipleMealTypesInText("점심 닭가슴살 도시락, 저녁 연어포케, 간식 프로틴")).toBe(
      true
    );
    expect(hasMultipleMealTypesInText("아침 계란 2개\n저녁 삼겹살 200g")).toBe(true);
    expect(hasMultipleMealTypesInText("점심 김치찌개 반공기")).toBe(false);
    expect(hasMultipleMealTypesInText("닭가슴살 100g, 현미밥")).toBe(false);
  });
});
