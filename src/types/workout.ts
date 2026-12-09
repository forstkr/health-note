export type WorkoutCategoryId =
  | "stair"
  | "running"
  | "weight"
  | "cycling"
  | "swimming"
  | "yoga"
  | "etc";

export interface WorkoutCategoryMeta {
  id: WorkoutCategoryId;
  label: string;
  color: string;
  bg: string;
  dot: string;
}

export interface RoutineBlock {
  level: number;
  minutes: number;
  seconds: number;
}

export interface Routine {
  id: string;
  name: string;
  blocks: RoutineBlock[];
  order: number;
  updatedAt: string;
}

export type WorkoutLogStatus = "completed" | "partial" | "manual";

export interface WorkoutLog {
  id: string;
  date: string; // YYYY-MM-DD (local timezone)
  completedAt: string; // ISO timestamp
  category: WorkoutCategoryId;
  title: string;
  durationSec: number;
  plannedSec: number | null;
  completionRate: number | null;
  status: WorkoutLogStatus;
  avgLevel: number | null;
  maxLevel: number | null;
  routineId: string | null;
  memo: string;
  updatedAt: string;
}

export interface UserPreferences {
  activeRoutineId: string;
  soundEnabled: boolean;
  initialized: boolean;
  updatedAt: string;
}

export type TimerStatus = "idle" | "running" | "paused" | "completed";
export type ActiveTab = "timer" | "editor" | "log";
export type StatsPeriod = "week" | "month";

export interface ParsedBackupData {
  logs: WorkoutLog[];
  routines: Routine[];
}
