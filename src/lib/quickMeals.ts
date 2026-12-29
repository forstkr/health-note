import type {
  FavoriteFood,
  MealFoodItem,
  MealLog,
  MealType
} from "../types/diet";
import { generateMealId, normalizeMealLog } from "./nutrition";

export interface QuickMealPreset {
  key: string;
  source: "favorite" | "recent";
  label: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  items: MealFoodItem[];
  mealTypeHint?: MealType;
}

function cloneItems(items: MealFoodItem[]): MealFoodItem[] {
  return Array.isArray(items) ? items.map((it) => ({ ...it })) : [];
}

/**
 * Returns default MealType for a given local hour (0-23):
 * 5-10 -> breakfast, 11-15 -> lunch, 16-21 -> dinner, else snack.
 */
export function getDefaultMealTypeForHour(hour: number): MealType {
  if (!Number.isFinite(hour)) return "snack";
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h <= 10) return "breakfast";
  if (h >= 11 && h <= 15) return "lunch";
  if (h >= 16 && h <= 21) return "dinner";
  return "snack";
}

/**
 * Builds one-tap quick meal presets: all favorites first, followed by up to `maxRecent`
 * unique recent meals (sorted newest first, deduplicated case-insensitively by trimmed title).
 */
export function buildQuickMealPresets(
  favoriteFoods: FavoriteFood[],
  meals: MealLog[],
  maxRecent = 5
): QuickMealPreset[] {
  const presets: QuickMealPreset[] = [];
  const seenLabels = new Set<string>();

  if (Array.isArray(favoriteFoods)) {
    for (const fav of favoriteFoods) {
      const label = (fav.name ?? "").trim();
      if (!label) continue;
      const dedupeKey = label.toLowerCase();
      if (seenLabels.has(dedupeKey)) continue;
      seenLabels.add(dedupeKey);

      presets.push({
        key: `fav:${fav.id}`,
        source: "favorite",
        label,
        calories: fav.calories,
        carbsG: fav.carbsG,
        proteinG: fav.proteinG,
        fatG: fav.fatG,
        items: cloneItems(fav.items)
      });
    }
  }

  const safeMaxRecent = Math.max(0, Math.floor(maxRecent));
  if (safeMaxRecent > 0 && Array.isArray(meals) && meals.length > 0) {
    const sortedMeals = [...meals].sort((a, b) => {
      const byDate = String(b.date || "").localeCompare(String(a.date || ""));
      if (byDate !== 0) return byDate;
      const byLogged = String(b.loggedAt || "").localeCompare(String(a.loggedAt || ""));
      if (byLogged !== 0) return byLogged;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });

    let addedRecent = 0;
    for (const meal of sortedMeals) {
      if (addedRecent >= safeMaxRecent) break;
      const label = (meal.title ?? "").trim();
      if (!label) continue;
      const dedupeKey = label.toLowerCase();
      if (seenLabels.has(dedupeKey)) continue;
      seenLabels.add(dedupeKey);

      presets.push({
        key: `recent:${meal.id}`,
        source: "recent",
        label,
        calories: meal.calories,
        carbsG: meal.carbsG,
        proteinG: meal.proteinG,
        fatG: meal.fatG,
        items: cloneItems(meal.items),
        mealTypeHint: meal.mealType
      });
      addedRecent += 1;
    }
  }

  return presets;
}

/**
 * Builds a valid normalized MealLog from a QuickMealPreset ready for immediate upsertMeal
 * without invoking any AI call.
 */
export function buildQuickMealLog(
  preset: QuickMealPreset,
  date: string,
  now: Date = new Date()
): MealLog {
  const iso = now.toISOString();
  const mealType = getDefaultMealTypeForHour(now.getHours());
  const label = preset.label.trim() || "간편 식단";

  const items: MealFoodItem[] =
    Array.isArray(preset.items) && preset.items.length > 0
      ? cloneItems(preset.items)
      : [
          {
            name: label,
            amount: "1회",
            calories: preset.calories,
            carbsG: preset.carbsG,
            proteinG: preset.proteinG,
            fatG: preset.fatG
          }
        ];

  const draft = {
    id: generateMealId(),
    date,
    loggedAt: iso,
    mealType,
    inputText: label,
    hasPhoto: false,
    title: label,
    items,
    calories: preset.calories,
    carbsG: preset.carbsG,
    proteinG: preset.proteinG,
    fatG: preset.fatG,
    aiComment: "",
    updatedAt: iso
  };

  return normalizeMealLog(draft) ?? draft;
}
