import { CATEGORY_MAP, isValidCategory } from "../constants/categories";
import type {
  Routine,
  RoutineBlock,
  StatsPeriod,
  WorkoutLevelSegment,
  WorkoutLog
} from "../types/workout";

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function sanitizeIntegerInput(raw: string): string {
  return raw.replace(/[^\d]/g, "");
}

export function parseClampedInt(
  raw: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw)
      ? clamp(Math.round(raw), min, max)
      : clamp(Math.round(fallback), min, max);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return clamp(Math.round(fallback), min, max);
    const parsed = Number(trimmed);
    return Number.isFinite(parsed)
      ? clamp(Math.round(parsed), min, max)
      : clamp(Math.round(fallback), min, max);
  }
  return clamp(Math.round(fallback), min, max);
}

export function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  return cleaned.slice(0, dotIdx + 1) + cleaned.slice(dotIdx + 1).replace(/\./g, "");
}

export function parseOptionalClampedDecimal(
  raw: unknown,
  min: number,
  max: number
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.round(clamp(raw, min, max) * 10) / 10 : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed)
      ? Math.round(clamp(parsed, min, max) * 10) / 10
      : null;
  }
  return null;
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

export function getLevelSegmentsStats(segments: WorkoutLevelSegment[]): {
  avgLevel: number | null;
  maxLevel: number | null;
} {
  let totalSec = 0;
  let weightedSum = 0;
  let maxLevel = 0;

  segments.forEach((seg) => {
    const sec = Math.max(1, Math.round(Number(seg.durationSec) || 1));
    const lv = clamp(Math.round(Number(seg.level) || 1), 1, 20);
    totalSec += sec;
    weightedSum += lv * sec;
    if (lv > maxLevel) maxLevel = lv;
  });

  return {
    avgLevel: totalSec > 0 ? Math.round((weightedSum / totalSec) * 10) / 10 : null,
    maxLevel: maxLevel > 0 ? maxLevel : null
  };
}

/**
 * Slices a routine's blocks by actual exercised seconds so completed and partial
 * workouts record the exact levels and durations performed.
 */
export function buildExecutedLevelSegments(
  blocks: RoutineBlock[],
  elapsedSec: number
): WorkoutLevelSegment[] {
  let remaining = Math.max(0, Math.round(Number(elapsedSec) || 0));
  if (remaining <= 0 || !Array.isArray(blocks) || blocks.length === 0) {
    return [];
  }

  const out: WorkoutLevelSegment[] = [];
  for (const b of blocks) {
    if (remaining <= 0 || out.length >= 100) break;
    const blockSec = Math.max(1, Math.round(getBlockMs(b) / 1000));
    const usedSec = Math.min(blockSec, remaining);
    out.push({
      level: clamp(Math.round(Number(b.level) || 1), 1, 20),
      durationSec: usedSec
    });
    remaining -= usedSec;
  }
  return out;
}

export function normalizeLevelSegments(raw: unknown): WorkoutLevelSegment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 100)
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const lv = Number(obj.level);
      const sec = Number(obj.durationSec);
      if (Number.isNaN(lv) || Number.isNaN(sec)) return null;
      return {
        level: clamp(Math.round(lv), 1, 20),
        durationSec: clamp(Math.round(sec), 1, 86400)
      };
    })
    .filter((s): s is WorkoutLevelSegment => s !== null);
}

/**
 * Parses manual level sequence input like "6, 8, 10, 12, 8" or "6 8 10"
 * and distributes totalDurationSec evenly across segments.
 */
export function parseLevelSequenceInput(
  raw: string,
  totalDurationSec: number
): WorkoutLevelSegment[] {
  const matches = String(raw || "").match(/\d+/g);
  if (!matches || matches.length === 0) return [];

  const levels = matches
    .map((n) => parseInt(n, 10))
    .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 20)
    .slice(0, 100);

  if (levels.length === 0) return [];
  const totalSec = Math.max(levels.length, Math.round(Number(totalDurationSec) || levels.length * 60));
  const baseSec = Math.max(1, Math.floor(totalSec / levels.length));
  const remainder = Math.max(0, totalSec - baseSec * levels.length);

  return levels.map((level, idx) => ({
    level,
    durationSec: baseSec + (idx < remainder ? 1 : 0)
  }));
}

export function formatLevelSequenceSummary(
  segments: WorkoutLevelSegment[],
  maxVisible = 8
): string {
  if (!segments || segments.length === 0) return "";
  const shown = segments.slice(0, maxVisible).map((s) => s.level);
  const rest = segments.length - shown.length;
  return rest > 0
    ? `LV ${shown.join("·")} 외 ${rest}`
    : `LV ${shown.join("·")}`;
}

export function resolveLogLevelSegments(
  log: WorkoutLog,
  routines: Routine[]
): WorkoutLevelSegment[] {
  if (log.levelSegments && log.levelSegments.length > 0) {
    return log.levelSegments;
  }
  if (log.category === "stair" && log.routineId) {
    const matched = routines.find((r) => r.id === log.routineId);
    if (matched && matched.blocks.length > 0) {
      return buildExecutedLevelSegments(matched.blocks, log.durationSec);
    }
  }
  return [];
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
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} (${weekdays[d.getDay()]})`;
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

  const category = isValidCategory(obj.category) ? obj.category : "stair";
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

  const levelSegments = normalizeLevelSegments(obj.levelSegments);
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
    ...(levelSegments.length > 0 ? { levelSegments } : {}),
    memo: typeof obj.memo === "string" ? obj.memo.trim().slice(0, 400) : "",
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
      const level = parseClampedInt(blk.level, 1, 20, 1);
      const minutes = parseClampedInt(blk.minutes, 0, 99, 0);
      let seconds = parseClampedInt(blk.seconds, 0, 59, 0);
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
