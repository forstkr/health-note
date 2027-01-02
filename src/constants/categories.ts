import type { WorkoutCategoryId, WorkoutCategoryMeta } from "../types/workout";

export const CATEGORIES: WorkoutCategoryMeta[] = [
  { id: "stair", label: "천국의계단", color: "#5c606b", bg: "#f4f5f7", dot: "#5c606b" },
  { id: "weight", label: "웨이트", color: "#0a7b56", bg: "rgba(13, 148, 104, 0.1)", dot: "#0d9468" }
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
