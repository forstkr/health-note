import { CATEGORY_MAP, isValidCategory } from "../constants/categories";
import type {
  ParsedBackupData,
  Routine,
  RoutineBlock,
  StatsPeriod,
  WorkoutLog
} from "../types/workout";

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function getBlockMs(block: RoutineBlock): number {
  const totalSec = Math.max(
    1,
    (Number(block.minutes) || 0) * 60 + (Number(block.seconds) || 0)
  );
  return totalSec * 1000;
}

export function getRoutineTotalMs(blocks: RoutineBlock[]): number {
  return blocks.reduce((sum, b) => sum + getBlockMs(b), 0);
}

export function getRoutineLevelStats(blocks: RoutineBlock[]): {
  avgLevel: number | null;
  maxLevel: number | null;
} {
  let totalMs = 0;
  let weightedSum = 0;
  let maxLevel = 0;

  blocks.forEach((b) => {
    const ms = getBlockMs(b);
    const lv = Number(b.level) || 1;
    totalMs += ms;
    weightedSum += lv * ms;
    if (lv > maxLevel) maxLevel = lv;
  });

  return {
    avgLevel: totalMs > 0 ? Math.round((weightedSum / totalMs) * 10) / 10 : null,
    maxLevel: maxLevel > 0 ? maxLevel : null
  };
}

export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function toLocalDateStr(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseLocalDateStr(dateStr: string): Date {
  const parts = String(dateStr || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return new Date();
  }
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function formatDurationKo(totalSec: number): string {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  }
  if (m > 0) {
    return s > 0 ? `${m}분 ${s}초` : `${m}분`;
  }
  return `${s}초`;
}

export function formatStatsDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  if (sec === 0) return "0분";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) {
    return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  }
  if (m > 0) {
    return `${m}분`;
  }
  return `${sec}초`;
}

export function formatDateKorean(dateStr: string): string {
  const d = parseLocalDateStr(dateStr);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${weekdays[d.getDay()]})`;
}

export function formatShortDateTime(log: WorkoutLog): string {
  const d = parseLocalDateStr(log.date);
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const base = `${mm}.${dd} (${weekdays[d.getDay()]})`;

  if (log.status !== "manual" && log.completedAt) {
    const dt = new Date(log.completedAt);
    if (!Number.isNaN(dt.getTime())) {
      const hrs = dt.getHours();
      const mins = String(dt.getMinutes()).padStart(2, "0");
      const ampm = hrs < 12 ? "오전" : "오후";
      const h12 = hrs % 12 || 12;
      return `${base} ${ampm} ${h12}:${mins}`;
    }
  }
  return base;
}

export function generateLogId(): string {
  return `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateRoutineId(): string {
  return `routine_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
}

export function calculateStreak(allLogs: WorkoutLog[], referenceDate: Date = new Date()): number {
  if (!allLogs || allLogs.length === 0) return 0;
  const dateSet = new Set(allLogs.map((l) => l.date).filter(Boolean));
  const cursor = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const todayStr = toLocalDateStr(cursor);

  if (!dateSet.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1);
    if (!dateSet.has(toLocalDateStr(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (dateSet.has(toLocalDateStr(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getPeriodLogs(
  allLogs: WorkoutLog[],
  period: StatsPeriod,
  referenceDate: Date = new Date()
): WorkoutLog[] {
  if (period === "week") {
    const dayOfWeek = (referenceDate.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const start = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - dayOfWeek
    );
    const end = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - dayOfWeek + 6
    );
    const startStr = toLocalDateStr(start);
    const endStr = toLocalDateStr(end);
    return allLogs.filter((l) => l.date >= startStr && l.date <= endStr);
  }

  const monthPrefix = `${referenceDate.getFullYear()}-${String(
    referenceDate.getMonth() + 1
  ).padStart(2, "0")}-`;
  return allLogs.filter((l) => l.date.startsWith(monthPrefix));
}

export function sortLogsDesc(list: WorkoutLog[]): WorkoutLog[] {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return String(b.completedAt || "").localeCompare(String(a.completedAt || ""));
  });
}

export function normalizeLog(raw: unknown): WorkoutLog | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const dateStr =
    typeof obj.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)
      ? obj.date
      : toLocalDateStr(
          typeof obj.completedAt === "string" ? new Date(obj.completedAt) : new Date()
        );

  const category = isValidCategory(obj.category) ? obj.category : "etc";
  const defaultTitle = CATEGORY_MAP[category].label;
  const title =
    String(obj.title || defaultTitle)
      .trim()
      .slice(0, 60) || defaultTitle;

  const durationSec = clamp(Math.round(Number(obj.durationSec) || 60), 1, 86400);
  const plannedSec =
    obj.plannedSec != null && !Number.isNaN(Number(obj.plannedSec))
      ? clamp(Math.round(Number(obj.plannedSec)), 1, 86400)
      : null;
  const completionRate =
    obj.completionRate != null && !Number.isNaN(Number(obj.completionRate))
      ? clamp(Math.round(Number(obj.completionRate)), 0, 100)
      : null;
  const status =
    obj.status === "completed" || obj.status === "partial" || obj.status === "manual"
      ? obj.status
      : "manual";
  const avgLevel =
    obj.avgLevel != null && obj.avgLevel !== "" && !Number.isNaN(Number(obj.avgLevel))
      ? Math.round(clamp(Number(obj.avgLevel), 1, 20) * 10) / 10
      : null;
  const maxLevel =
    obj.maxLevel != null && obj.maxLevel !== "" && !Number.isNaN(Number(obj.maxLevel))
      ? Math.round(clamp(Number(obj.maxLevel), 1, 20))
      : null;

  const nowIso = new Date().toISOString();
  return {
    id:
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 100)
        : generateLogId(),
    date: dateStr,
    completedAt:
      typeof obj.completedAt === "string" && obj.completedAt.trim()
        ? obj.completedAt.trim().slice(0, 50)
        : nowIso,
    category,
    title,
    durationSec,
    plannedSec,
    completionRate,
    status,
    avgLevel,
    maxLevel,
    routineId:
      typeof obj.routineId === "string" && obj.routineId.trim()
        ? obj.routineId.trim().slice(0, 100)
        : null,
    memo: typeof obj.memo === "string" ? obj.memo.trim().slice(0, 300) : "",
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 50)
        : nowIso
  };
}

export function normalizeRoutine(raw: unknown, fallbackOrder = 0): Routine | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.blocks) || obj.blocks.length === 0) return null;

  const blocks: RoutineBlock[] = obj.blocks
    .slice(0, 100)
    .map((b) => {
      if (!b || typeof b !== "object") return null;
      const blk = b as Record<string, unknown>;
      const level = clamp(parseInt(String(blk.level ?? 1), 10) || 1, 1, 20);
      const minutes = clamp(parseInt(String(blk.minutes ?? 0), 10) || 0, 0, 99);
      let seconds = clamp(parseInt(String(blk.seconds ?? 0), 10) || 0, 0, 59);
      if (minutes === 0 && seconds === 0) seconds = 10;
      return { level, minutes, seconds };
    })
    .filter((b): b is RoutineBlock => b !== null);

  if (blocks.length === 0) return null;

  const order =
    typeof obj.order === "number" && Number.isFinite(obj.order)
      ? clamp(Math.round(obj.order), 0, 10000)
      : clamp(fallbackOrder, 0, 10000);

  return {
    id:
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 100)
        : generateRoutineId(),
    name:
      String(obj.name || "가져온 루틴")
        .trim()
        .slice(0, 40) || "가져온 루틴",
    blocks,
    order,
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 50)
        : new Date().toISOString()
  };
}

export function parseBackupJson(jsonText: string): ParsedBackupData {
  const parsed: unknown = JSON.parse(jsonText);
  let rawLogs: unknown[] = [];
  let rawRoutines: unknown[] = [];

  if (Array.isArray(parsed)) {
    rawLogs = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.logs)) rawLogs = obj.logs;
    if (Array.isArray(obj.routines)) rawRoutines = obj.routines;
  } else {
    throw new Error("Invalid backup JSON format");
  }

  const logs = rawLogs
    .map((item) => normalizeLog(item))
    .filter((item): item is WorkoutLog => item !== null);
  const routines = rawRoutines
    .map((item, idx) => normalizeRoutine(item, idx))
    .filter((item): item is Routine => item !== null);

  return { logs, routines };
}
