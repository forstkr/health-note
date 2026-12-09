import type { WorkoutCategoryId, WorkoutCategoryMeta } from "../types/workout";

export const CATEGORIES: WorkoutCategoryMeta[] = [
  { id: "stair", label: "천국의계단", color: "#2563eb", bg: "#eff6ff", dot: "#2563eb" },
  { id: "running", label: "러닝", color: "#ea580c", bg: "#fff7ed", dot: "#f97316" },
  { id: "weight", label: "웨이트", color: "#7c3aed", bg: "#f5f3ff", dot: "#8b5cf6" },
  { id: "cycling", label: "사이클", color: "#0d9488", bg: "#f0fdfa", dot: "#14b8a6" },
  { id: "swimming", label: "수영", color: "#0284c7", bg: "#f0f9ff", dot: "#0ea5e9" },
  { id: "yoga", label: "요가/스트레칭", color: "#059669", bg: "#ecfdf5", dot: "#10b981" },
  { id: "etc", label: "기타", color: "#475569", bg: "#f1f5f9", dot: "#64748b" }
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
