import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Unsubscribe
} from "firebase/firestore";
import { normalizeWeightRoutine } from "../constants/weightPresets";
import type { ActiveWeightSession, WeightRoutine, WeightUnit } from "../types/weight";
import type { ActiveTab } from "../types/workout";
import { db } from "./firebase";

export type TimerSubMode = "weight" | "stair";

function weightRoutinesColRef(uid: string) {
  return collection(db, "users", uid, "weightRoutines");
}

function weightRoutineDocRef(uid: string, routineId: string) {
  return doc(db, "users", uid, "weightRoutines", routineId);
}

function weightRoutinesStorageKey(uid: string): string {
  return `health_note_weight_routines_v1_${uid}`;
}

function activeWeightRoutineKey(uid: string): string {
  return `health_note_weight_active_id_v1_${uid}`;
}

const ACTIVE_WEIGHT_SESSION_PREFIX = "health_note_weight_session_v1_";

function activeWeightSessionKey(uid: string): string {
  return `${ACTIVE_WEIGHT_SESSION_PREFIX}${uid}`;
}

function globalWeightUnitKey(uid: string): string {
  return `health_note_global_weight_unit_v1_${uid}`;
}

const TIMER_SUBMODE_KEY = "health_note_timer_submode_v1";
const ACTIVE_TAB_KEY = "health_note_active_tab_v1";
const MANUAL_MINI_KEY = "health_note_manual_mini_v1";

export function sortWeightRoutines(list: WeightRoutine[]): WeightRoutine[] {
  return list.toSorted((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.name.localeCompare(b.name, "ko");
  });
}

export function loadLocalWeightRoutines(uid: string): WeightRoutine[] {
  try {
    const raw = window.localStorage.getItem(weightRoutinesStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortWeightRoutines(
      parsed
        .map((item, idx) => normalizeWeightRoutine(item, idx))
        .filter((r): r is WeightRoutine => r !== null)
    );
  } catch {
    return [];
  }
}

export function saveLocalWeightRoutines(uid: string, list: WeightRoutine[]): void {
  try {
    window.localStorage.setItem(
      weightRoutinesStorageKey(uid),
      JSON.stringify(sortWeightRoutines(list))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadActiveWeightRoutineId(uid: string): string | null {
  try {
    const val = window.localStorage.getItem(activeWeightRoutineKey(uid));
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveActiveWeightRoutineId(uid: string, routineId: string): void {
  try {
    window.localStorage.setItem(activeWeightRoutineKey(uid), routineId);
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveWeightSession(uid: string): ActiveWeightSession | null {
  try {
    const raw = window.localStorage.getItem(activeWeightSessionKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveWeightSession>;
    if (!parsed || typeof parsed !== "object" || typeof parsed.routineId !== "string") {
      return null;
    }
    return {
      routineId: parsed.routineId,
      startedAtMs: typeof parsed.startedAtMs === "number" ? parsed.startedAtMs : null,
      lastActivityAtMs:
        typeof parsed.lastActivityAtMs === "number"
          ? parsed.lastActivityAtMs
          : typeof parsed.startedAtMs === "number"
            ? parsed.startedAtMs
            : null,
      setsByExerciseId:
        parsed.setsByExerciseId && typeof parsed.setsByExerciseId === "object"
          ? parsed.setsByExerciseId
          : {},
      weightUnitByExerciseId:
        parsed.weightUnitByExerciseId && typeof parsed.weightUnitByExerciseId === "object"
          ? parsed.weightUnitByExerciseId
          : undefined,
      restEndAtMs: typeof parsed.restEndAtMs === "number" ? parsed.restEndAtMs : null,
      restTotalSec: typeof parsed.restTotalSec === "number" ? parsed.restTotalSec : 0,
      restLabel: typeof parsed.restLabel === "string" ? parsed.restLabel : "",
      cardioRemainingMs:
        typeof parsed.cardioRemainingMs === "number" ? Math.max(0, parsed.cardioRemainingMs) : 0,
      cardioEndAtMs: typeof parsed.cardioEndAtMs === "number" ? parsed.cardioEndAtMs : null,
      cardioDone: Boolean(parsed.cardioDone),
      ...(typeof parsed.cardioTargetMinutes === "number" &&
      Number.isFinite(parsed.cardioTargetMinutes) &&
      parsed.cardioTargetMinutes >= 1
        ? { cardioTargetMinutes: Math.min(180, Math.round(parsed.cardioTargetMinutes)) }
        : {}),
      ...(typeof parsed.cardioIncline === "string"
        ? { cardioIncline: parsed.cardioIncline }
        : {}),
      ...(typeof parsed.cardioSpeed === "string"
        ? { cardioSpeed: parsed.cardioSpeed }
        : {})
    };
  } catch {
    return null;
  }
}

export function saveActiveWeightSession(uid: string, session: ActiveWeightSession): void {
  try {
    window.localStorage.setItem(activeWeightSessionKey(uid), JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function clearActiveWeightSession(uid: string): void {
  try {
    window.localStorage.removeItem(activeWeightSessionKey(uid));
  } catch {
    // Ignore storage errors
  }
}

export function hasAnyActiveWeightSession(): boolean {
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key || !key.startsWith(ACTIVE_WEIGHT_SESSION_PREFIX)) continue;
      const raw = storage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<ActiveWeightSession>;
      if (!parsed || typeof parsed !== "object") continue;
      if (typeof parsed.startedAtMs === "number") return true;
      if (typeof parsed.restEndAtMs === "number") return true;
      if (typeof parsed.cardioEndAtMs === "number" || Boolean(parsed.cardioDone)) return true;
      if (
        parsed.setsByExerciseId &&
        typeof parsed.setsByExerciseId === "object" &&
        Object.values(parsed.setsByExerciseId).some(
          (rows) => Array.isArray(rows) && rows.some((r) => Boolean(r && r.done))
        )
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function loadActiveTab(): ActiveTab {
  try {
    const raw = window.localStorage.getItem(ACTIVE_TAB_KEY);
    return raw === "timer" ? "timer" : "log";
  } catch {
    return "log";
  }
}

export function saveActiveTab(tab: ActiveTab): void {
  try {
    window.localStorage.setItem(ACTIVE_TAB_KEY, tab);
  } catch {
    // Ignore storage errors
  }
}

export function loadManualMiniMode(): boolean {
  try {
    return window.localStorage.getItem(MANUAL_MINI_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveManualMiniMode(active: boolean): void {
  try {
    if (active) {
      window.localStorage.setItem(MANUAL_MINI_KEY, "1");
    } else {
      window.localStorage.removeItem(MANUAL_MINI_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadGlobalWeightUnit(uid: string): WeightUnit {
  try {
    const raw = window.localStorage.getItem(globalWeightUnitKey(uid));
    return raw === "lb" ? "lb" : "kg";
  } catch {
    return "kg";
  }
}

export function saveGlobalWeightUnit(uid: string, unit: WeightUnit): void {
  try {
    window.localStorage.setItem(globalWeightUnitKey(uid), unit);
  } catch {
    // Ignore storage errors
  }
}

export function loadTimerSubMode(): TimerSubMode {
  try {
    const raw = window.localStorage.getItem(TIMER_SUBMODE_KEY);
    return raw === "stair" ? "stair" : "weight";
  } catch {
    return "weight";
  }
}

export function saveTimerSubMode(mode: TimerSubMode): void {
  try {
    window.localStorage.setItem(TIMER_SUBMODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function subscribeWeightRoutines(
  uid: string,
  onData: (routines: WeightRoutine[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    weightRoutinesColRef(uid),
    (snap) => {
      const items = snap.docs
        .map((d, idx) => normalizeWeightRoutine({ ...d.data(), id: d.id }, idx))
        .filter((r): r is WeightRoutine => r !== null);
      onData(sortWeightRoutines(items));
    },
    (err) => onError(err)
  );
}

export async function saveWeightRoutineDoc(
  uid: string,
  routine: WeightRoutine
): Promise<void> {
  const normalized = normalizeWeightRoutine(
    {
      ...routine,
      updatedAt: new Date().toISOString()
    },
    routine.order
  );
  if (!normalized) throw new Error("유효하지 않은 웨이트 루틴 데이터입니다.");
  await setDoc(weightRoutineDocRef(uid, normalized.id), normalized);
}

export async function deleteWeightRoutineDoc(
  uid: string,
  routineId: string
): Promise<void> {
  await deleteDoc(weightRoutineDocRef(uid, routineId));
}
