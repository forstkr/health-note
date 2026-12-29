import { describe, expect, it } from "vitest";
import type { FavoriteFood, MealLog } from "../types/diet";
import {
  buildQuickMealLog,
  buildQuickMealPresets,
  getDefaultMealTypeForHour
} from "./quickMeals";

function makeFavorite(overrides: Partial<FavoriteFood> = {}): FavoriteFood {
  return {
    id: overrides.id ?? "fav_1",
    name: overrides.name ?? "닭가슴살 샐러드",
    calories: overrides.calories ?? 340,
    carbsG: overrides.carbsG ?? 18,
    proteinG: overrides.proteinG ?? 38,
    fatG: overrides.fatG ?? 11,
    items: overrides.items ?? [
      {
        name: "닭가슴살 샐러드",
        amount: "1팩",
        calories: 340,
        carbsG: 18,
        proteinG: 38,
        fatG: 11
      }
    ],
    updatedAt: overrides.updatedAt ?? "2026-12-28T08:00:00.000Z"
  };
}

function makeMeal(overrides: Partial<MealLog> = {}): MealLog {
  return {
    id: overrides.id ?? "meal_1",
    date: overrides.date ?? "2026-12-28",
    loggedAt: overrides.loggedAt ?? "2026-12-28T12:00:00.000Z",
    mealType: overrides.mealType ?? "lunch",
    inputText: overrides.inputText ?? "연어 포케",
    hasPhoto: false,
    title: overrides.title ?? "연어 포케",
    items: overrides.items ?? [
      {
        name: "연어 포케",
        amount: "1그릇",
        calories: 520,
        carbsG: 48,
        proteinG: 32,
        fatG: 19
      }
    ],
    calories: overrides.calories ?? 520,
    carbsG: overrides.carbsG ?? 48,
    proteinG: overrides.proteinG ?? 32,
    fatG: overrides.fatG ?? 19,
    aiComment: "",
    updatedAt: overrides.updatedAt ?? "2026-12-28T12:00:00.000Z"
  };
}

describe("quickMeals", () => {
  it("maps local hours to default meal types accurately", () => {
    // 5-10 -> breakfast
    expect(getDefaultMealTypeForHour(5)).toBe("breakfast");
    expect(getDefaultMealTypeForHour(8)).toBe("breakfast");
    expect(getDefaultMealTypeForHour(10)).toBe("breakfast");

    // 11-15 -> lunch
    expect(getDefaultMealTypeForHour(11)).toBe("lunch");
    expect(getDefaultMealTypeForHour(13)).toBe("lunch");
    expect(getDefaultMealTypeForHour(15)).toBe("lunch");

    // 16-21 -> dinner
    expect(getDefaultMealTypeForHour(16)).toBe("dinner");
    expect(getDefaultMealTypeForHour(19)).toBe("dinner");
    expect(getDefaultMealTypeForHour(21)).toBe("dinner");

    // else -> snack
    expect(getDefaultMealTypeForHour(22)).toBe("snack");
    expect(getDefaultMealTypeForHour(23)).toBe("snack");
    expect(getDefaultMealTypeForHour(0)).toBe("snack");
    expect(getDefaultMealTypeForHour(4)).toBe("snack");
  });

  it("places all favorites first, then newest unique recent meals deduplicated case-insensitively", () => {
    const favorites: FavoriteFood[] = [
      makeFavorite({ id: "fav_1", name: "Protein Shake" }),
      makeFavorite({ id: "fav_2", name: "그릭요거트" })
    ];

    const meals: MealLog[] = [
      makeMeal({
        id: "m_old",
        date: "2026-12-25",
        loggedAt: "2026-12-25T12:00:00.000Z",
        title: "김치찌개",
        mealType: "lunch"
      }),
      makeMeal({
        id: "m_dup_fav",
        date: "2026-12-28",
        loggedAt: "2026-12-28T08:00:00.000Z",
        title: "  protein shake  ",
        mealType: "breakfast"
      }),
      makeMeal({
        id: "m_newest",
        date: "2026-12-28",
        loggedAt: "2026-12-28T19:00:00.000Z",
        title: "연어 포케",
        mealType: "dinner"
      }),
      makeMeal({
        id: "m_dup_recent_older",
        date: "2026-12-27",
        loggedAt: "2026-12-27T12:00:00.000Z",
        title: "연어 포케",
        calories: 600,
        mealType: "lunch"
      }),
      makeMeal({
        id: "m_mid",
        date: "2026-12-28",
        loggedAt: "2026-12-28T13:00:00.000Z",
        title: "소고기 덮밥",
        mealType: "lunch"
      })
    ];

    const presets = buildQuickMealPresets(favorites, meals, 2);
    expect(presets).toHaveLength(4);
    expect(presets.map((p) => `${p.source}:${p.label}`)).toEqual([
      "favorite:Protein Shake",
      "favorite:그릭요거트",
      "recent:연어 포케",
      "recent:소고기 덮밥"
    ]);
    // Keeps newest version of duplicated recent meal
    expect(presets[2].calories).toBe(520);
    expect(presets[2].mealTypeHint).toBe("dinner");
  });

  it("builds a valid normalized MealLog for the target date with zero AI call", () => {
    const [favPreset] = buildQuickMealPresets(
      [makeFavorite({ id: "fav_empty", name: "삶은 달걀 2개", calories: 155, carbsG: 1.1, proteinG: 12.6, fatG: 10.6, items: [] })],
      []
    );

    const morning = new Date(2026, 11, 29, 8, 30, 0);
    const mealLog = buildQuickMealLog(favPreset, "2026-12-29", morning);

    expect(mealLog.id).toMatch(/^meal_/);
    expect(mealLog.date).toBe("2026-12-29");
    expect(mealLog.mealType).toBe("breakfast");
    expect(mealLog.title).toBe("삶은 달걀 2개");
    expect(mealLog.inputText).toBe("삶은 달걀 2개");
    expect(mealLog.hasPhoto).toBe(false);
    expect(mealLog.aiComment).toBe("");
    expect(mealLog.calories).toBe(155);
    expect(mealLog.proteinG).toBe(12.6);
    expect(mealLog.loggedAt).toBe(morning.toISOString());
    expect(mealLog.updatedAt).toBe(morning.toISOString());
    // Fallback item generated when preset.items is empty
    expect(mealLog.items).toHaveLength(1);
    expect(mealLog.items[0].name).toBe("삶은 달걀 2개");
    expect(mealLog.items[0].calories).toBe(155);
  });

  it("respects maxRecent=0 and clones items without mutating source data", () => {
    const fav = makeFavorite();
    const presets = buildQuickMealPresets([fav], [makeMeal()], 0);
    expect(presets).toHaveLength(1);

    presets[0].items[0].name = "변경됨";
    expect(fav.items[0].name).toBe("닭가슴살 샐러드");
  });
});
