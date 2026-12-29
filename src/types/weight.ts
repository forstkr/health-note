export type WeightExerciseUnit = "reps" | "sec";
export type WeightUnit = "kg" | "lb";

export interface WeightSetDefaults {
  weightKg: number | null;
  reps: number;
}

export interface WeightExercise {
  id: string;
  name: string;
  sets: number;
  targetReps: string;
  restSec: number;
  unit: WeightExerciseUnit;
  weightUnit?: WeightUnit;
  lastSets?: WeightSetDefaults[];
}

export interface WeightCardioPlan {
  name: string;
  minutes: number;
  incline?: number | null;
  speed?: number | null;
}

export interface WeightRoutine {
  id: string;
  name: string;
  exercises: WeightExercise[];
  cardio: WeightCardioPlan | null;
  order: number;
  updatedAt: string;
}

export interface ActiveWeightSetState {
  weightKg: string;
  reps: string;
  done: boolean;
}

export interface ActiveWeightSession {
  routineId: string;
  startedAtMs: number | null;
  lastActivityAtMs?: number | null;
  setsByExerciseId: Record<string, ActiveWeightSetState[]>;
  weightUnitByExerciseId?: Record<string, WeightUnit>;
  restEndAtMs: number | null;
  restTotalSec: number;
  restLabel: string;
  cardioRemainingMs: number;
  cardioEndAtMs: number | null;
  cardioDone: boolean;
  cardioTargetMinutes?: number;
  cardioIncline?: string;
  cardioSpeed?: string;
}
