import { describe, expect, it } from "vitest";
import {
  calculateDailyNutritionTargets,
  normalizeBodyProfile,
  normalizeDailyInsight,
  normalizeMealLog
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
});
