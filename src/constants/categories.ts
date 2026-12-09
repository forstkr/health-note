import type { WorkoutCategoryId, WorkoutCategoryMeta } from "../types/workout";

export const CATEGORIES: WorkoutCategoryMeta[] = [
  { id: "stair", label: "천국의계단", color: "#2563eb", bg: "#eff6ff", dot: "#2563eb" },
  { id: "weight", label: "웨이트", color: "#7c3aed", bg: "#f5f3ff", dot: "#8b5cf6" }
];

export const CATEGORY_MAP: Record<WorkoutCategoryId, WorkoutCategoryMeta> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<WorkoutCategoryId, WorkoutCategoryMeta>
);

export function isValidCategory(value: unknown): value is WorkoutCategoryId {
  return typeof value === "string" && value in CATEGORY_MAP;
}
