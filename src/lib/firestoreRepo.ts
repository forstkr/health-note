import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe
} from "firebase/firestore";
import { createDefaultRoutines } from "../constants/presets";
import type { Routine, UserPreferences, WorkoutLog } from "../types/workout";
import { db } from "./firebase";
import { normalizeLog, normalizeRoutine, sortLogsDesc } from "./format";

const LEGACY_ROUTINES_KEY = "stairmaster_routines_v1";
const LEGACY_LOGS_KEY = "stairmaster_logs_v1";
const LEGACY_SOUND_KEY = "stairmaster_sound_v1";

function userDocRef(uid: string) {
  return doc(db, "users", uid);
}

function routinesColRef(uid: string) {
  return collection(db, "users", uid, "routines");
}

function routineDocRef(uid: string, routineId: string) {
  return doc(db, "users", uid, "routines", routineId);
}

function logsColRef(uid: string) {
  return collection(db, "users", uid, "logs");
}

function logDocRef(uid: string, logId: string) {
  return doc(db, "users", uid, "logs", logId);
}

function readLegacyLocalData(): {
  routines: Routine[];
  logs: WorkoutLog[];
  soundEnabled: boolean;
} {
  let legacyRoutines: Routine[] = [];
  let legacyLogs: WorkoutLog[] = [];
  let soundEnabled = true;

  try {
    const rawRoutines = localStorage.getItem(LEGACY_ROUTINES_KEY);
    if (rawRoutines) {
      const parsed: unknown = JSON.parse(rawRoutines);
      if (Array.isArray(parsed)) {
        legacyRoutines = parsed
          .map((item, idx) => normalizeRoutine(item, idx))
          .filter((item): item is Routine => item !== null);
      }
    }
  } catch {
    legacyRoutines = [];
  }

  try {
    const rawLogs = localStorage.getItem(LEGACY_LOGS_KEY);
    if (rawLogs) {
      const parsed: unknown = JSON.parse(rawLogs);
      if (Array.isArray(parsed)) {
        legacyLogs = parsed
          .map((item) => normalizeLog(item))
          .filter((item): item is WorkoutLog => item !== null);
      }
    }
  } catch {
    legacyLogs = [];
  }

  try {
    soundEnabled = localStorage.getItem(LEGACY_SOUND_KEY) !== "false";
  } catch {
    soundEnabled = true;
  }

  return { routines: legacyRoutines, logs: legacyLogs, soundEnabled };
}

/**
 * Ensures first-time users get default routines (and migrates any legacy localStorage data once).
 */
export async function ensureUserInitialized(uid: string): Promise<{ migratedLogsCount: number }> {
  const prefSnap = await getDoc(userDocRef(uid));
  if (prefSnap.exists() && prefSnap.data()?.initialized === true) {
    return { migratedLogsCount: 0 };
  }

  const defaults = createDefaultRoutines();
  const legacy = readLegacyLocalData();

  // Merge defaults + any unique legacy custom routines
  const mergedRoutines: Routine[] = [...defaults];
  const existingIds = new Set(defaults.map((r) => r.id));
  legacy.routines.forEach((r) => {
    if (!existingIds.has(r.id)) {
      mergedRoutines.push({
        ...r,
        order: mergedRoutines.length
      });
      existingIds.add(r.id);
    }
  });

  const nowIso = new Date().toISOString();
  const prefs: UserPreferences = {
    activeRoutineId: mergedRoutines[0].id,
    soundEnabled: legacy.soundEnabled,
    initialized: true,
    updatedAt: nowIso
  };

  // Write prefs, routines, and legacy logs in safe chunks (<= 400 ops/batch)
  type Op = () => void;
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  ops.push((batch) => batch.set(userDocRef(uid), prefs));
  mergedRoutines.forEach((routine, idx) => {
    const payload: Routine = {
      id: routine.id,
      name: routine.name,
      blocks: routine.blocks,
      order: idx,
      updatedAt: nowIso
    };
    ops.push((batch) => batch.set(routineDocRef(uid, payload.id), payload));
  });

  legacy.logs.forEach((log) => {
    const payload: WorkoutLog = {
      ...log,
      updatedAt: nowIso
    };
    ops.push((batch) => batch.set(logDocRef(uid, payload.id), payload));
  });

  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    slice.forEach((applyOp) => applyOp(batch));
    const commit: Op = () => {};
    commit();
    await batch.commit();
  }

  return { migratedLogsCount: legacy.logs.length };
}

export function subscribeUserPrefs(
  uid: string,
  onData: (prefs: UserPreferences | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    userDocRef(uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        activeRoutineId: typeof data.activeRoutineId === "string" ? data.activeRoutineId : "",
        soundEnabled: typeof data.soundEnabled === "boolean" ? data.soundEnabled : true,
        initialized: data.initialized === true,
        updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : new Date().toISOString()
      });
    },
    (err) => onError(err)
  );
}

export function subscribeRoutines(
  uid: string,
  onData: (routines: Routine[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    routinesColRef(uid),
    (snap) => {
      const items = snap.docs
        .map((d, idx) => normalizeRoutine({ ...d.data(), id: d.id }, idx))
        .filter((r): r is Routine => r !== null)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
      onData(items);
    },
    (err) => onError(err)
  );
}

export function subscribeLogs(
  uid: string,
  onData: (logs: WorkoutLog[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    logsColRef(uid),
    (snap) => {
      const items = snap.docs
        .map((d) => normalizeLog({ ...d.data(), id: d.id }))
        .filter((l): l is WorkoutLog => l !== null);
      onData(sortLogsDesc(items));
    },
    (err) => onError(err)
  );
}

export async function saveUserPrefs(
  uid: string,
  prefs: Pick<UserPreferences, "activeRoutineId" | "soundEnabled">
): Promise<void> {
  const payload: UserPreferences = {
    activeRoutineId: prefs.activeRoutineId.slice(0, 100),
    soundEnabled: prefs.soundEnabled,
    initialized: true,
    updatedAt: new Date().toISOString()
  };
  await setDoc(userDocRef(uid), payload);
}

export async function saveRoutine(uid: string, routine: Routine): Promise<void> {
  const normalized = normalizeRoutine(routine, routine.order);
  if (!normalized) throw new Error("유효하지 않은 루틴 데이터입니다.");
  const payload: Routine = {
    ...normalized,
    updatedAt: new Date().toISOString()
  };
  await setDoc(routineDocRef(uid, payload.id), payload);
}

export async function deleteRoutineDoc(uid: string, routineId: string): Promise<void> {
  await deleteDoc(routineDocRef(uid, routineId));
}

export async function saveWorkoutLog(uid: string, log: WorkoutLog): Promise<void> {
  const normalized = normalizeLog(log);
  if (!normalized) throw new Error("유효하지 않은 운동 기록 데이터입니다.");
  const payload: WorkoutLog = {
    ...normalized,
    updatedAt: new Date().toISOString()
  };
  await setDoc(logDocRef(uid, payload.id), payload);
}

export async function deleteWorkoutLogDoc(uid: string, logId: string): Promise<void> {
  await deleteDoc(logDocRef(uid, logId));
}

export async function batchImportData(params: {
  uid: string;
  mode: "merge" | "overwrite";
  importedLogs: WorkoutLog[];
  importedRoutines: Routine[];
  existingLogs: WorkoutLog[];
  existingRoutines: Routine[];
  soundEnabled: boolean;
  activeRoutineId: string;
}): Promise<{ addedLogs: number; addedRoutines: number }> {
  const {
    uid,
    mode,
    importedLogs,
    importedRoutines,
    existingLogs,
    existingRoutines,
    soundEnabled,
    activeRoutineId
  } = params;

  const nowIso = new Date().toISOString();
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  let addedLogs = 0;
  let addedRoutines = 0;

  if (mode === "overwrite") {
    const importedLogIds = new Set(importedLogs.map((l) => l.id));
    existingLogs.forEach((existing) => {
      if (!importedLogIds.has(existing.id)) {
        ops.push((batch) => batch.delete(logDocRef(uid, existing.id)));
      }
    });
    importedLogs.forEach((l) => {
      ops.push((batch) => batch.set(logDocRef(uid, l.id), { ...l, updatedAt: nowIso }));
      addedLogs++;
    });

    if (importedRoutines.length > 0) {
      const importedRoutineIds = new Set(importedRoutines.map((r) => r.id));
      existingRoutines.forEach((existing) => {
        if (!importedRoutineIds.has(existing.id)) {
          ops.push((batch) => batch.delete(routineDocRef(uid, existing.id)));
        }
      });
      importedRoutines.forEach((r, idx) => {
        ops.push((batch) =>
          batch.set(routineDocRef(uid, r.id), { ...r, order: idx, updatedAt: nowIso })
        );
        addedRoutines++;
      });

      const nextActiveId = importedRoutines.some((r) => r.id === activeRoutineId)
        ? activeRoutineId
        : importedRoutines[0].id;
      ops.push((batch) =>
        batch.set(userDocRef(uid), {
          activeRoutineId: nextActiveId,
          soundEnabled,
          initialized: true,
          updatedAt: nowIso
        })
      );
    }
  } else {
    const existingLogIds = new Set(existingLogs.map((l) => l.id));
    importedLogs.forEach((l) => {
      if (!existingLogIds.has(l.id)) {
        ops.push((batch) => batch.set(logDocRef(uid, l.id), { ...l, updatedAt: nowIso }));
        existingLogIds.add(l.id);
        addedLogs++;
      }
    });

    const existingRoutineIds = new Set(existingRoutines.map((r) => r.id));
    let nextOrder = existingRoutines.length;
    importedRoutines.forEach((r) => {
      if (!existingRoutineIds.has(r.id)) {
        ops.push((batch) =>
          batch.set(routineDocRef(uid, r.id), { ...r, order: nextOrder++, updatedAt: nowIso })
        );
        existingRoutineIds.add(r.id);
        addedRoutines++;
      }
    });
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK_SIZE).forEach((applyOp) => applyOp(batch));
    await batch.commit();
  }

  return { addedLogs, addedRoutines };
}
