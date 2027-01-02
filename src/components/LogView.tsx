import { useMemo, useRef, useState } from "react";
import { CATEGORY_MAP } from "../constants/categories";
import type { BodyWeightEntry } from "../lib/bodyWeight";
import {
  calculateStreak,
  clamp,
  formatDateKorean,
  formatDurationKo,
  formatLevelSequenceSummary,
  formatStatsDuration,
  getPeriodLogs,
  parseLocalDateStr,
  resolveLogLevelSegments,
  toLocalDateStr
} from "../lib/format";
import {
  analyzeDailyNutritionWithGemini,
  analyzeWeeklyNutritionWithGemini
} from "../lib/geminiDiet";
import { GOAL_LABELS, MEAL_TYPE_META } from "../lib/nutrition";
import {
  buildQuickMealLog,
  buildQuickMealPresets,
  type QuickMealPreset
} from "../lib/quickMeals";
import type {
  DailyAiInsight,
  FavoriteFood,
  MealLog,
  UserBodyProfile,
  WeeklyAiInsight
} from "../types/diet";
import type { Routine, StatsPeriod, WorkoutLog } from "../types/workout";
import { BodyWeightCard } from "./BodyWeightCard";

interface LogViewProps {
  logs: WorkoutLog[];
  routines: Routine[];
  meals: MealLog[];
  favoriteFoods: FavoriteFood[];
  bodyProfile: UserBodyProfile | null;
  bodyWeights: BodyWeightEntry[];
  insightsByDate: Record<string, DailyAiInsight>;
  weeklyInsightsByWeekStart: Record<string, WeeklyAiInsight>;
  statsPeriod: StatsPeriod;
  selectedDate: string;
  onChangeStatsPeriod: (period: StatsPeriod) => void;
  onSelectDate: (date: string) => void;
  onOpenAddLog: () => void;
  onEditLog: (log: WorkoutLog) => void;
  onDeleteLog: (log: WorkoutLog) => void;
  onOpenProfileModal: () => void;
  onOpenAddMeal: () => void;
  onEditMeal: (meal: MealLog) => void;
  onDeleteMeal: (meal: MealLog) => void;
  onQuickAddMeal: (meal: MealLog) => Promise<void>;
  onToggleFavoriteMeal: (meal: MealLog) => void;
  onSaveBodyWeight: (entry: BodyWeightEntry) => Promise<void>;
  onDeleteBodyWeight: (date: string) => Promise<void>;
  onSaveDailyInsight: (insight: DailyAiInsight) => Promise<void>;
  onSaveWeeklyInsight: (insight: WeeklyAiInsight) => Promise<void>;
  onNotify: (msg: string) => void;
}

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

function addDays(dateStr: string, deltaDays: number): string {
  const d = parseLocalDateStr(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateStr(d);
}

function getWeekStartDate(dateStr: string): Date {
  const d = parseLocalDateStr(dateStr);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function formatCompactSegTime(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m > 0 && r === 0) return `${m}분`;
  if (m > 0) return `${m}:${String(r).padStart(2, "0")}`;
  return `${r}초`;
}

function ChevronLeftIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function ChevronDownIcon({ rotated }: { rotated?: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`j-chevron ${rotated ? "is-rotated" : ""}`}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  );
}

function StarIcon({ filled }: { filled?: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

export function LogView({
  logs,
  routines,
  meals,
  favoriteFoods,
  bodyProfile,
  bodyWeights,
  insightsByDate,
  weeklyInsightsByWeekStart,
  statsPeriod,
  selectedDate,
  onChangeStatsPeriod,
  onSelectDate,
  onOpenAddLog,
  onEditLog,
  onDeleteLog,
  onOpenProfileModal,
  onOpenAddMeal,
  onEditMeal,
  onDeleteMeal,
  onQuickAddMeal,
  onToggleFavoriteMeal,
  onSaveBodyWeight,
  onDeleteBodyWeight,
  onSaveDailyInsight,
  onSaveWeeklyInsight,
  onNotify
}: LogViewProps) {
  const todayStr = toLocalDateStr(new Date());
  const selectedObj = useMemo(() => parseLocalDateStr(selectedDate), [selectedDate]);

  const [monthExpanded, setMonthExpanded] = useState(false);
  const [viewYear, setViewYear] = useState(selectedObj.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedObj.getMonth());

  const [coachMode, setCoachMode] = useState<"day" | "week">("day");
  const [coachExpanded, setCoachExpanded] = useState(false);
  const [analyzingDay, setAnalyzingDay] = useState(false);
  const [analyzingWeek, setAnalyzingWeek] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);
  const [weekError, setWeekError] = useState<string | null>(null);
  const [expandedWorkoutIds, setExpandedWorkoutIds] = useState<Record<string, boolean>>({});
  const [expandedMealIds, setExpandedMealIds] = useState<Record<string, boolean>>({});
  const [quickAddingKey, setQuickAddingKey] = useState<string | null>(null);
  const quickAddingRef = useRef(false);

  const quickMealPresets = useMemo(
    () => buildQuickMealPresets(favoriteFoods, meals),
    [favoriteFoods, meals]
  );

  const periodLogs = useMemo(
    () => getPeriodLogs(logs, statsPeriod),
    [logs, statsPeriod]
  );
  const totalPeriodSec = useMemo(
    () => periodLogs.reduce((sum, l) => sum + (Number(l.durationSec) || 0), 0),
    [periodLogs]
  );
  const streak = useMemo(() => calculateStreak(logs), [logs]);

  // Activity presence by date (single quiet dot indicator)
  const activeDates = useMemo(() => {
    const map: Record<string, { workout: boolean; meal: boolean }> = {};
    logs.forEach((l) => {
      if (!map[l.date]) map[l.date] = { workout: false, meal: false };
      map[l.date].workout = true;
    });
    meals.forEach((m) => {
      if (!map[m.date]) map[m.date] = { workout: false, meal: false };
      map[m.date].meal = true;
    });
    return map;
  }, [logs, meals]);

  const weekDays = useMemo(() => {
    const start = getWeekStartDate(selectedDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const dateStr = toLocalDateStr(d);
      const act = activeDates[dateStr];
      return {
        dateStr,
        day: d.getDate(),
        weekday: i,
        hasActivity: Boolean(act && (act.workout || act.meal))
      };
    });
  }, [selectedDate, activeDates]);

  const weekDates = useMemo(() => weekDays.map((d) => d.dateStr), [weekDays]);
  const weekDateSet = useMemo(() => new Set(weekDates), [weekDates]);
  const weekStartStr = weekDates[0] ?? selectedDate;
  const weekEndStr = weekDates[weekDates.length - 1] ?? selectedDate;
  const weekRangeShort = `${weekStartStr.slice(5).replace("-", "/")}–${weekEndStr.slice(5).replace("-", "/")}`;

  const weekWorkouts = useMemo(
    () => logs.filter((l) => weekDateSet.has(l.date)),
    [logs, weekDateSet]
  );
  const weekMeals = useMemo(
    () => meals.filter((m) => weekDateSet.has(m.date)),
    [meals, weekDateSet]
  );

  const monthCells = useMemo(() => {
    if (!monthExpanded) return [];
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<
      | { empty: true; key: string }
      | {
          empty: false;
          key: string;
          day: number;
          dateStr: string;
          weekday: number;
          hasActivity: boolean;
        }
    > = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ empty: true, key: `e-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const act = activeDates[dateStr];
      cells.push({
        empty: false,
        key: dateStr,
        day,
        dateStr,
        weekday: (startWeekday + day - 1) % 7,
        hasActivity: Boolean(act && (act.workout || act.meal))
      });
    }
    return cells;
  }, [monthExpanded, viewYear, viewMonth, activeDates]);

  const dayWorkouts = useMemo(
    () => logs.filter((l) => l.date === selectedDate),
    [logs, selectedDate]
  );
  const dayMeals = useMemo(
    () => meals.filter((m) => m.date === selectedDate),
    [meals, selectedDate]
  );
  const dayWorkoutSec = useMemo(
    () => dayWorkouts.reduce((s, l) => s + (Number(l.durationSec) || 0), 0),
    [dayWorkouts]
  );

  const dayNutrition = useMemo(() => {
    const calories = dayMeals.reduce((s, m) => s + m.calories, 0);
    const carbsG = Math.round(dayMeals.reduce((s, m) => s + m.carbsG, 0) * 10) / 10;
    const proteinG = Math.round(dayMeals.reduce((s, m) => s + m.proteinG, 0) * 10) / 10;
    const fatG = Math.round(dayMeals.reduce((s, m) => s + m.fatG, 0) * 10) / 10;
    return { calories, carbsG, proteinG, fatG };
  }, [dayMeals]);

  const targetKcal = bodyProfile?.targetCalories ?? 2000;
  const calPct = clamp(Math.round((dayNutrition.calories / Math.max(1, targetKcal)) * 100), 0, 100);
  const kcalDiff = targetKcal - dayNutrition.calories;
  const dailyInsight = insightsByDate[selectedDate] ?? null;
  const weeklyInsight = weeklyInsightsByWeekStart[weekStartStr] ?? null;
  const activeInsight = coachMode === "day" ? dailyInsight : weeklyInsight;
  const activeAnalyzing = coachMode === "day" ? analyzingDay : analyzingWeek;
  const activeCoachError = coachMode === "day" ? dayError : weekError;

  const selectDateAndSyncMonth = (nextDate: string) => {
    const d = parseLocalDateStr(nextDate);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    onSelectDate(nextDate);
    setDayError(null);
    setWeekError(null);
  };

  const handleNavPrev = () => {
    if (monthExpanded) {
      if (viewMonth === 0) {
        setViewYear(viewYear - 1);
        setViewMonth(11);
      } else {
        setViewMonth(viewMonth - 1);
      }
    } else {
      selectDateAndSyncMonth(addDays(selectedDate, -7));
    }
  };

  const handleNavNext = () => {
    if (monthExpanded) {
      if (viewMonth === 11) {
        setViewYear(viewYear + 1);
        setViewMonth(0);
      } else {
        setViewMonth(viewMonth + 1);
      }
    } else {
      selectDateAndSyncMonth(addDays(selectedDate, 7));
    }
  };

  const handleToggleMonth = () => {
    if (!monthExpanded) {
      setViewYear(selectedObj.getFullYear());
      setViewMonth(selectedObj.getMonth());
    }
    setMonthExpanded((v) => !v);
  };

  const handleAnalyzeDay = async () => {
    if (dayMeals.length === 0 && dayWorkouts.length === 0) {
      onNotify("분석할 운동이나 식단 기록을 먼저 1건 이상 남겨 주세요.");
      return;
    }

    setDayError(null);
    setAnalyzingDay(true);
    try {
      const insight = await analyzeDailyNutritionWithGemini({
        date: selectedDate,
        meals: dayMeals,
        workouts: dayWorkouts,
        profile: bodyProfile,
        bodyWeights
      });
      await onSaveDailyInsight(insight);
      setCoachExpanded(true);
      onNotify("하루 맞춤 분석이 완료되었어요.");
    } catch (err) {
      setDayError(
        err instanceof Error ? err.message : "AI 맞춤 분석 중 오류가 발생했어요."
      );
    } finally {
      setAnalyzingDay(false);
    }
  };

  const handleAnalyzeWeek = async () => {
    if (weekMeals.length === 0 && weekWorkouts.length === 0) {
      onNotify("이번 주에 분석할 운동이나 식단 기록이 아직 없어요.");
      return;
    }

    setWeekError(null);
    setAnalyzingWeek(true);
    try {
      const insight = await analyzeWeeklyNutritionWithGemini({
        weekStart: weekStartStr,
        weekEnd: weekEndStr,
        weekDates,
        meals: weekMeals,
        workouts: weekWorkouts,
        profile: bodyProfile,
        bodyWeights
      });
      await onSaveWeeklyInsight(insight);
      setCoachExpanded(true);
      onNotify("주간 맞춤 분석이 완료되었어요.");
    } catch (err) {
      setWeekError(
        err instanceof Error ? err.message : "AI 주간 분석 중 오류가 발생했어요."
      );
    } finally {
      setAnalyzingWeek(false);
    }
  };

  const handleQuickAddPreset = async (preset: QuickMealPreset) => {
    if (quickAddingRef.current) return;
    quickAddingRef.current = true;
    setQuickAddingKey(preset.key);
    try {
      const mealLog = buildQuickMealLog(preset, selectedDate);
      await onQuickAddMeal(mealLog);
    } catch {
      // Toast already shown by onQuickAddMeal
    } finally {
      quickAddingRef.current = false;
      setQuickAddingKey(null);
    }
  };

  const handleAnalyzeActiveCoach = () => {
    if (coachMode === "day") {
      void handleAnalyzeDay();
    } else {
      void handleAnalyzeWeek();
    }
  };

  const calYear = monthExpanded ? viewYear : selectedObj.getFullYear();
  const calMonth = monthExpanded ? viewMonth + 1 : selectedObj.getMonth() + 1;
  const calendarTitle = `${calYear}/${String(calMonth).padStart(2, "0")}`;

  const hasRecords = dayWorkouts.length > 0 || dayMeals.length > 0;

  return (
    <section className="view active j-sheet">
      {/* 1. 달력 & 주간/월간 리듬 카드 */}
      <div className="j-card j-cal-block">
        <div className="j-cal-header">
          <div className="j-cal-nav">
            <button
              className="j-icon-btn"
              type="button"
              aria-label={monthExpanded ? "이전 달" : "이전 주"}
              onClick={handleNavPrev}
            >
              <ChevronLeftIcon />
            </button>
            <button
              type="button"
              className="j-cal-title-btn"
              onClick={handleToggleMonth}
              aria-expanded={monthExpanded}
            >
              <span>{calendarTitle}</span>
              <ChevronDownIcon rotated={monthExpanded} />
            </button>
            <button
              className="j-icon-btn"
              type="button"
              aria-label={monthExpanded ? "다음 달" : "다음 주"}
              onClick={handleNavNext}
            >
              <ChevronRightIcon />
            </button>
          </div>

          <div className="j-cal-right">
            {selectedDate !== todayStr && (
              <button
                type="button"
                className="j-text-btn"
                onClick={() => selectDateAndSyncMonth(todayStr)}
              >
                오늘
              </button>
            )}
            <button
              type="button"
              className="j-period-pill"
              onClick={() =>
                onChangeStatsPeriod(statsPeriod === "week" ? "month" : "week")
              }
              title="주간/월간 요약 전환"
            >
              {statsPeriod === "week" ? "주간" : "월간"} {periodLogs.length}회 ·{" "}
              {formatStatsDuration(totalPeriodSec)}
              {streak > 0 ? ` · ${streak}일` : ""}
            </button>
          </div>
        </div>

        {!monthExpanded ? (
          <div className="j-week-grid">
            {weekDays.map((cell) => {
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;
              const cls = ["j-day-btn"];
              if (isSelected) cls.push("is-selected");
              if (isToday) cls.push("is-today");
              if (cell.weekday === 0) cls.push("is-sun");
              if (cell.weekday === 6) cls.push("is-sat");

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  className={cls.join(" ")}
                  onClick={() => selectDateAndSyncMonth(cell.dateStr)}
                >
                  <span className="j-day-wd">{WEEKDAY_LABELS[cell.weekday]}</span>
                  <span className="j-day-num">{cell.day}</span>
                  <span
                    className={`j-day-dot ${cell.hasActivity ? "is-on" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="j-month-wrap">
            <div className="j-month-wd">
              {WEEKDAY_LABELS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="j-month-grid">
              {monthCells.map((cell) => {
                if (cell.empty) {
                  return <div key={cell.key} className="j-month-cell empty" />;
                }
                const cls = ["j-month-cell"];
                if (cell.dateStr === todayStr) cls.push("is-today");
                if (cell.dateStr === selectedDate) cls.push("is-selected");
                if (cell.weekday === 0) cls.push("is-sun");
                if (cell.weekday === 6) cls.push("is-sat");

                return (
                  <button
                    key={cell.key}
                    type="button"
                    className={cls.join(" ")}
                    onClick={() => {
                      selectDateAndSyncMonth(cell.dateStr);
                      setMonthExpanded(false);
                    }}
                  >
                    <span className="j-day-num">{cell.day}</span>
                    <span
                      className={`j-day-dot ${cell.hasActivity ? "is-on" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. 선택한 날짜 핵심 요약 카드 */}
      <div className="j-card j-summary-block">
        <div className="j-summary-top">
          <div className="j-date-heading">
            <span>{formatDateKorean(selectedDate)}</span>
            {selectedDate === todayStr && <span className="j-today-badge">오늘</span>}
          </div>
          <button
            type="button"
            className={`j-text-btn ${!bodyProfile ? "is-accent" : ""}`}
            onClick={onOpenProfileModal}
          >
            {bodyProfile ? GOAL_LABELS[bodyProfile.goal] : "목표 설정"}
          </button>
        </div>

        <div className="j-kcal-row">
          <div className="j-kcal-main">
            <strong>{dayNutrition.calories.toLocaleString()}</strong>
            <span>/ {targetKcal.toLocaleString()} kcal</span>
          </div>
          <span className={`j-kcal-remain ${kcalDiff < 0 ? "is-over" : ""}`}>
            {kcalDiff >= 0
              ? `${kcalDiff.toLocaleString()} 남음`
              : `${Math.abs(kcalDiff).toLocaleString()} 초과`}
          </span>
        </div>

        <div className="j-bar-track" aria-hidden="true">
          <div
            className={`j-bar-fill ${kcalDiff < 0 ? "is-over" : ""}`}
            style={{ width: `${calPct}%` }}
          />
        </div>

        <div className="j-meta-line">
          <span>
            탄 {dayNutrition.carbsG}g · 단 {dayNutrition.proteinG}g · 지{" "}
            {dayNutrition.fatG}g
          </span>
          <span>
            운동{" "}
            <strong>
              {dayWorkouts.length > 0 ? formatDurationKo(dayWorkoutSec) : "없음"}
            </strong>
          </span>
        </div>

        <div className="j-actions-row">
          <button type="button" className="j-btn" onClick={onOpenAddLog}>
            <PlusIcon />
            <span>운동 추가</span>
          </button>
          <button type="button" className="j-btn is-primary" onClick={onOpenAddMeal}>
            <PlusIcon />
            <span>식단 추가</span>
          </button>
        </div>

        {quickMealPresets.length > 0 && (
          <div className="quick-meal-strip" aria-label="원터치 식단 추가">
            <span className="quick-meal-label">원터치 추가</span>
            <div className="quick-meal-scroll">
              {quickMealPresets.map((preset) => {
                const isSavingThis = quickAddingKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    className={`quick-meal-chip ${
                      preset.source === "favorite" ? "is-fav" : ""
                    } ${isSavingThis ? "is-saving" : ""}`}
                    disabled={quickAddingKey !== null}
                    onClick={() => void handleQuickAddPreset(preset)}
                    title={`${preset.label} (${preset.calories.toLocaleString()} kcal) 바로 추가`}
                  >
                    {preset.source === "favorite" && (
                      <span className="quick-meal-star" aria-hidden="true">
                        <StarIcon filled />
                      </span>
                    )}
                    <span className="quick-meal-name">{preset.label}</span>
                    <span className="quick-meal-kcal">
                      {preset.calories.toLocaleString()}kcal
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. AI 코칭 카드 */}
      <div className="j-card j-coach-block">
        <div className="j-coach-idle">
          <div className="j-coach-head-left">
            <span className="j-coach-idle-label">AI 코칭</span>
            <div className="j-coach-seg" role="tablist" aria-label="AI 코칭 기간">
              <button
                type="button"
                role="tab"
                aria-selected={coachMode === "day"}
                className={`j-coach-seg-btn ${coachMode === "day" ? "is-active" : ""}`}
                onClick={() => setCoachMode("day")}
              >
                하루
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={coachMode === "week"}
                className={`j-coach-seg-btn ${coachMode === "week" ? "is-active" : ""}`}
                onClick={() => setCoachMode("week")}
              >
                주간
              </button>
            </div>
            {coachMode === "week" && (
              <span className="j-coach-range">{weekRangeShort}</span>
            )}
          </div>

          {!activeInsight && (
            <button
              type="button"
              className="j-text-btn is-accent"
              disabled={activeAnalyzing}
              onClick={handleAnalyzeActiveCoach}
            >
              {activeAnalyzing ? "분석 중" : "분석 받기"}
            </button>
          )}
        </div>

        {activeInsight && (
          <>
            <button
              type="button"
              className="j-coach-trigger"
              aria-expanded={coachExpanded}
              onClick={() => setCoachExpanded((v) => !v)}
            >
              <span className="j-coach-score">{activeInsight.score}점</span>
              <span className="j-coach-headline">{activeInsight.headline}</span>
              <ChevronDownIcon rotated={coachExpanded} />
            </button>

            {coachExpanded && (
              <div className="j-coach-body">
                {coachMode === "week" && weeklyInsight && (
                  <div className="j-coach-week-meta">
                    {weeklyInsight.workoutSummary}
                    {weeklyInsight.mealDaysCount > 0
                      ? ` · 식단 ${weeklyInsight.mealDaysCount}일 (일평균 ${weeklyInsight.avgDailyCalories.toLocaleString()} kcal)`
                      : " · 식단 미기록"}
                  </div>
                )}
                <p className="j-coach-summary">{activeInsight.summary}</p>
                {activeInsight.goodPoints.length > 0 && (
                  <div className="j-coach-group">
                    <div className="j-coach-sublabel">잘한 점</div>
                    <ul>
                      {activeInsight.goodPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeInsight.suggestions.length > 0 && (
                  <div className="j-coach-group">
                    <div className="j-coach-sublabel">보완 · 추천</div>
                    <ul>
                      {activeInsight.suggestions.map((sg, i) => (
                        <li key={i}>{sg}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="j-coach-footer">
                  <button
                    type="button"
                    className="j-text-btn"
                    disabled={activeAnalyzing}
                    onClick={handleAnalyzeActiveCoach}
                  >
                    {activeAnalyzing ? "다시 분석 중" : "다시 분석"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        {activeCoachError && <div className="j-error-line">{activeCoachError}</div>}
      </div>

      {/* 4. 체중 기록 · 최근 변화 그래프 카드 */}
      <BodyWeightCard
        selectedDate={selectedDate}
        bodyWeights={bodyWeights}
        onSave={onSaveBodyWeight}
        onDelete={onDeleteBodyWeight}
        onNotify={onNotify}
      />

      {/* 5. 기록 목록 카드 */}
      <div className="j-card j-list-block">
        {!hasRecords ? (
          <div className="j-empty">
            <p className="j-empty-title">기록이 아직 없어요</p>
            <p className="j-empty-sub">
              위 버튼으로 운동이나 식단을 추가하거나 타이머를 완료해 보세요.
            </p>
          </div>
        ) : (
          <div className="j-list-groups">
            {dayWorkouts.length > 0 && (
              <div className="j-group">
                <div className="j-group-title">운동</div>
                {dayWorkouts.map((log) => {
                  const cat = CATEGORY_MAP[log.category] || CATEGORY_MAP.stair;
                  const segments = resolveLogLevelSegments(log, routines);
                  const isExpanded = Boolean(expandedWorkoutIds[log.id]);
                  const metaParts: string[] = [cat.label];

                  if (log.status === "completed") {
                    metaParts.push(`완료 ${log.completionRate ?? 100}%`);
                  } else if (log.status === "partial") {
                    metaParts.push(`중단 ${log.completionRate ?? 0}%`);
                  }

                  if (segments.length > 0) {
                    metaParts.push(formatLevelSequenceSummary(segments));
                  } else if (log.maxLevel != null) {
                    metaParts.push(`최고 LV ${log.maxLevel}`);
                  }

                  const peakLv =
                    segments.length > 0
                      ? Math.max(...segments.map((s) => s.level))
                      : log.maxLevel;
                  const chartMax = Math.max(12, peakLv ?? 12);

                  return (
                    <article key={log.id} className="j-row">
                      <button
                        type="button"
                        className="j-row-trigger"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedWorkoutIds((prev) => ({
                            ...prev,
                            [log.id]: !prev[log.id]
                          }))
                        }
                      >
                        <div className="j-row-top">
                          <span className="j-row-title">{log.title}</span>
                          <span className="j-row-val">
                            {formatDurationKo(log.durationSec)}
                          </span>
                        </div>
                        <div className="j-row-meta">{metaParts.join(" · ")}</div>
                      </button>

                      {isExpanded && (
                        <div className="j-row-detail">
                          {segments.length > 0 && (
                            <div className="j-chart">
                              <div
                                className="j-chart-bars"
                                role="img"
                                aria-label="구간별 레벨 막대그래프"
                              >
                                {segments.map((seg, idx) => {
                                  const heightPct = clamp(
                                    Math.round((seg.level / chartMax) * 100),
                                    16,
                                    100
                                  );
                                  const isHigh = seg.level >= 12;
                                  return (
                                    <div key={idx} className="j-chart-col">
                                      <span
                                        className={`j-chart-lv ${isHigh ? "is-high" : ""}`}
                                      >
                                        {seg.level}
                                      </span>
                                      <div className="j-chart-track">
                                        <div
                                          className={`j-chart-fill ${isHigh ? "is-high" : ""}`}
                                          style={{ height: `${heightPct}%` }}
                                        />
                                      </div>
                                      <span className="j-chart-time">
                                        {formatCompactSegTime(seg.durationSec)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                              <div className="j-chart-foot">
                                <span>
                                  {segments.length}구간 · 최고 LV {peakLv}
                                </span>
                                <span>LV / 시간</span>
                              </div>
                            </div>
                          )}

                          {log.memo && <p className="j-row-note">{log.memo}</p>}

                          <div className="j-row-actions">
                            <button
                              type="button"
                              className="j-text-btn"
                              onClick={() => onEditLog(log)}
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              className="j-text-btn is-danger"
                              onClick={() => onDeleteLog(log)}
                            >
                              삭제
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {dayMeals.length > 0 && (
              <div className="j-group">
                <div className="j-group-title">식단</div>
                {dayMeals.map((meal) => {
                  const mt = MEAL_TYPE_META[meal.mealType];
                  const isExpanded = Boolean(expandedMealIds[meal.id]);
                  const isFav = favoriteFoods.some(
                    (f) =>
                      f.name.trim().toLowerCase() ===
                      meal.title.trim().slice(0, 60).toLowerCase()
                  );

                  return (
                    <article key={meal.id} className="j-row">
                      <button
                        type="button"
                        className="j-row-trigger"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedMealIds((prev) => ({
                            ...prev,
                            [meal.id]: !prev[meal.id]
                          }))
                        }
                      >
                        <div className="j-row-top">
                          <span className="j-row-title-group">
                            <span className="j-meal-prefix">{mt.label}</span>
                            <span className="j-row-title">{meal.title}</span>
                          </span>
                          <span className="j-row-val">
                            {meal.calories.toLocaleString()} kcal
                          </span>
                        </div>
                        <div className="j-row-meta">
                          탄 {meal.carbsG}g · 단 {meal.proteinG}g · 지 {meal.fatG}g
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="j-row-detail">
                          {meal.items.length > 0 && (
                            <ul className="j-food-list">
                              {meal.items.map((it, i) => (
                                <li key={i}>
                                  <span>
                                    {it.name}
                                    <span className="j-food-amt">{it.amount}</span>
                                  </span>
                                  <span>{it.calories.toLocaleString()} kcal</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {meal.aiComment && (
                            <p className="j-row-note">{meal.aiComment}</p>
                          )}
                          <div className="j-row-actions">
                            <button
                              type="button"
                              className={`j-text-btn j-fav-btn ${isFav ? "is-accent" : ""}`}
                              onClick={() => onToggleFavoriteMeal(meal)}
                            >
                              <StarIcon filled={isFav} />
                              <span>{isFav ? "즐겨찾기됨" : "즐겨찾기"}</span>
                            </button>
                            <button
                              type="button"
                              className="j-text-btn"
                              onClick={() => onEditMeal(meal)}
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              className="j-text-btn is-danger"
                              onClick={() => onDeleteMeal(meal)}
                            >
                              삭제
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
