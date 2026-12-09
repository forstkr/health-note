import { useMemo, useState } from "react";
import { CATEGORY_MAP } from "../constants/categories";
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
import { analyzeDailyNutritionWithGemini } from "../lib/geminiDiet";
import { GOAL_LABELS, MEAL_TYPE_META } from "../lib/nutrition";
import type { DailyAiInsight, MealLog, UserBodyProfile } from "../types/diet";
import type { Routine, StatsPeriod, WorkoutLog } from "../types/workout";

interface LogViewProps {
  logs: WorkoutLog[];
  routines: Routine[];
  meals: MealLog[];
  bodyProfile: UserBodyProfile | null;
  insightsByDate: Record<string, DailyAiInsight>;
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
  onSaveDailyInsight: (insight: DailyAiInsight) => Promise<void>;
  onNotify: (msg: string) => void;
}

const MEAL_DOT_COLOR = "#10b981";
const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

function addDays(dateStr: string, deltaDays: number): string {
  const d = parseLocalDateStr(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateStr(d);
}

function getWeekStartDate(dateStr: string): Date {
  const d = parseLocalDateStr(dateStr);
  d.setDate(d.getDate() - d.getDay()); // Sunday start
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

export function LogView({
  logs,
  routines,
  meals,
  bodyProfile,
  insightsByDate,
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
  onSaveDailyInsight,
  onNotify
}: LogViewProps) {
  const todayStr = toLocalDateStr(new Date());
  const selectedObj = useMemo(() => parseLocalDateStr(selectedDate), [selectedDate]);

  const [monthExpanded, setMonthExpanded] = useState(false);
  const [viewYear, setViewYear] = useState(selectedObj.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedObj.getMonth());

  const [coachExpanded, setCoachExpanded] = useState(false);
  const [analyzingDay, setAnalyzingDay] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);
  const [expandedWorkoutIds, setExpandedWorkoutIds] = useState<Record<string, boolean>>({});
  const [expandedMealIds, setExpandedMealIds] = useState<Record<string, boolean>>({});

  // Period summary (1-line strip)
  const periodLogs = useMemo(
    () => getPeriodLogs(logs, statsPeriod),
    [logs, statsPeriod]
  );
  const totalPeriodSec = useMemo(
    () => periodLogs.reduce((sum, l) => sum + (Number(l.durationSec) || 0), 0),
    [periodLogs]
  );
  const streak = useMemo(() => calculateStreak(logs), [logs]);

  // Dots lookup by date across all logs & meals
  const dotsByDate = useMemo(() => {
    const map: Record<string, string[]> = {};
    const addDot = (date: string, color: string) => {
      if (!map[date]) map[date] = [];
      if (!map[date].includes(color) && map[date].length < 3) {
        map[date].push(color);
      }
    };
    logs.forEach((l) => {
      const dot = (CATEGORY_MAP[l.category] || CATEGORY_MAP.stair).dot;
      addDot(l.date, dot);
    });
    meals.forEach((m) => {
      addDot(m.date, MEAL_DOT_COLOR);
    });
    return map;
  }, [logs, meals]);

  // Weekly strip cells (Sun..Sat containing selectedDate)
  const weekDays = useMemo(() => {
    const start = getWeekStartDate(selectedDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const dateStr = toLocalDateStr(d);
      return {
        dateStr,
        day: d.getDate(),
        weekday: i,
        dots: dotsByDate[dateStr] || []
      };
    });
  }, [selectedDate, dotsByDate]);

  // Monthly grid cells (only rendered when expanded)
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
          dots: string[];
        }
    > = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ empty: true, key: `e-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({
        empty: false,
        key: dateStr,
        day,
        dateStr,
        weekday: (startWeekday + day - 1) % 7,
        dots: dotsByDate[dateStr] || []
      });
    }
    return cells;
  }, [monthExpanded, viewYear, viewMonth, dotsByDate]);

  // Selected day data (unified!)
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
  const targetCarbs = bodyProfile?.targetCarbsG ?? 250;
  const targetProtein = bodyProfile?.targetProteinG ?? 100;
  const targetFat = bodyProfile?.targetFatG ?? 55;

  const calPct = clamp(Math.round((dayNutrition.calories / Math.max(1, targetKcal)) * 100), 0, 100);
  const carbPct = clamp(Math.round((dayNutrition.carbsG / Math.max(1, targetCarbs)) * 100), 0, 100);
  const protPct = clamp(Math.round((dayNutrition.proteinG / Math.max(1, targetProtein)) * 100), 0, 100);
  const fatPct = clamp(Math.round((dayNutrition.fatG / Math.max(1, targetFat)) * 100), 0, 100);
  const kcalDiff = targetKcal - dayNutrition.calories;

  const dailyInsight = insightsByDate[selectedDate] ?? null;

  const selectDateAndSyncMonth = (nextDate: string) => {
    const d = parseLocalDateStr(nextDate);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    onSelectDate(nextDate);
    setDayError(null);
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
      onNotify("분석할 운동이나 식단 기록을 먼저 1건 이상 남겨 주세요");
      return;
    }

    setDayError(null);
    setAnalyzingDay(true);
    try {
      const insight = await analyzeDailyNutritionWithGemini({
        date: selectedDate,
        meals: dayMeals,
        workouts: dayWorkouts,
        profile: bodyProfile
      });
      await onSaveDailyInsight(insight);
      setCoachExpanded(true);
      onNotify("하루 맞춤 분석이 완료되었어요");
    } catch (err) {
      setDayError(
        err instanceof Error ? err.message : "AI 맞춤 분석 중 오류가 발생했어요."
      );
    } finally {
      setAnalyzingDay(false);
    }
  };

  const toggleMealDetails = (id: string) => {
    setExpandedMealIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const calendarTitle = monthExpanded
    ? `${viewYear}년 ${viewMonth + 1}월`
    : `${selectedObj.getFullYear()}년 ${selectedObj.getMonth() + 1}월`;

  return (
    <section className="view active journal-view">
      {/* 1. 1줄 운동 요약 스트립 (중복·KPI 박스 제거) */}
      <div className="journal-summary-strip">
        <button
          type="button"
          className="strip-period-btn"
          onClick={() =>
            onChangeStatsPeriod(statsPeriod === "week" ? "month" : "week")
          }
          title="주간/월간 전환"
        >
          {statsPeriod === "week" ? "이번 주" : "이번 달"} ⇄
        </button>
        <div className="strip-stats-text">
          <span>
            <strong>{periodLogs.length}</strong>회
          </span>
          <span className="strip-sep">·</span>
          <span>
            <strong>{formatStatsDuration(totalPeriodSec)}</strong>
          </span>
          {streak > 0 && (
            <>
              <span className="strip-sep">·</span>
              <span className="strip-streak">{streak}일 연속</span>
            </>
          )}
        </div>
      </div>

      {/* 2. 주간 7일 바 (기본) + 월간 달력 펼치기 */}
      <div className="card journal-cal-card">
        <div className="journal-cal-top">
          <div className="cal-nav">
            <button
              className="cal-nav-btn"
              type="button"
              aria-label={monthExpanded ? "이전 달" : "이전 주"}
              onClick={handleNavPrev}
            >
              ◀
            </button>
            <span className="cal-title">{calendarTitle}</span>
            <button
              className="cal-nav-btn"
              type="button"
              aria-label={monthExpanded ? "다음 달" : "다음 주"}
              onClick={handleNavNext}
            >
              ▶
            </button>
          </div>
          <div className="journal-cal-actions">
            {selectedDate !== todayStr && (
              <button
                type="button"
                className="ghost-chip-btn"
                onClick={() => selectDateAndSyncMonth(todayStr)}
              >
                오늘
              </button>
            )}
            <button
              type="button"
              className="ghost-chip-btn"
              onClick={handleToggleMonth}
            >
              {monthExpanded ? "주간 ▴" : "월간 ▾"}
            </button>
          </div>
        </div>

        {!monthExpanded ? (
          <div className="week-strip-grid">
            {weekDays.map((cell) => {
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;
              const classes = ["week-day-btn"];
              if (isSelected) classes.push("is-selected");
              if (isToday) classes.push("is-today");
              if (cell.weekday === 0) classes.push("is-sun");
              if (cell.weekday === 6) classes.push("is-sat");

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  className={classes.join(" ")}
                  onClick={() => selectDateAndSyncMonth(cell.dateStr)}
                >
                  <span className="week-day-label">
                    {WEEKDAY_LABELS[cell.weekday]}
                  </span>
                  <span className="week-day-num">{cell.day}</span>
                  <span className="cal-dots">
                    {cell.dots.map((dotColor, i) => (
                      <span
                        key={i}
                        className="cal-dot"
                        style={{ background: dotColor }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <div className="cal-weekdays">
              {WEEKDAY_LABELS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="cal-grid">
              {monthCells.map((cell) => {
                if (cell.empty) {
                  return <div key={cell.key} className="cal-cell empty" />;
                }
                const classes = ["cal-cell"];
                if (cell.dots.length > 0) classes.push("has-log");
                if (cell.dateStr === todayStr) classes.push("is-today");
                if (cell.dateStr === selectedDate) classes.push("is-selected");
                if (cell.weekday === 0) classes.push("is-sun");
                if (cell.weekday === 6) classes.push("is-sat");

                return (
                  <button
                    key={cell.key}
                    type="button"
                    className={classes.join(" ")}
                    onClick={() => {
                      selectDateAndSyncMonth(cell.dateStr);
                      setMonthExpanded(false);
                    }}
                  >
                    <span className="cal-day-num">{cell.day}</span>
                    <span className="cal-dots">
                      {cell.dots.map((dotColor, i) => (
                        <span
                          key={i}
                          className="cal-dot"
                          style={{ background: dotColor }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="cal-legend">
              <span>
                <i style={{ background: CATEGORY_MAP.stair.dot }} /> 천국의계단
              </span>
              <span>
                <i style={{ background: CATEGORY_MAP.weight.dot }} /> 웨이트
              </span>
              <span>
                <i style={{ background: MEAL_DOT_COLOR }} /> 식단
              </span>
            </div>
          </>
        )}
      </div>

      {/* 3. 선택한 날짜 하루 통합 요약 카드 (중첩 박스 없이 플랫하게) */}
      <div className="card day-overview-card">
        <div className="day-overview-header">
          <div className="day-overview-date">
            {selectedDate === todayStr
              ? `오늘 · ${formatDateKorean(selectedDate)}`
              : formatDateKorean(selectedDate)}
          </div>
          <button
            type="button"
            className={`profile-link-btn ${!bodyProfile ? "needs-setup" : ""}`}
            onClick={onOpenProfileModal}
          >
            {bodyProfile ? `${GOAL_LABELS[bodyProfile.goal]} · 목표 수정` : "목표 설정"}
          </button>
        </div>

        {/* 칼로리 + 탄단지 인라인 바 */}
        <div className="day-nutrition-block">
          <div className="day-kcal-top">
            <div className="day-kcal-numbers">
              <strong>{dayNutrition.calories.toLocaleString()}</strong>
              <span>/ {targetKcal.toLocaleString()} kcal</span>
            </div>
            <span
              className={`day-kcal-diff ${kcalDiff < 0 ? "over" : ""}`}
            >
              {kcalDiff >= 0
                ? `${kcalDiff.toLocaleString()} kcal 남음`
                : `${Math.abs(kcalDiff).toLocaleString()} kcal 초과`}
            </span>
          </div>

          <div className="progress-track thin">
            <div
              className={`progress-fill ${kcalDiff < 0 ? "over-target" : ""}`}
              style={{ width: `${calPct}%` }}
            />
          </div>

          <div className="macro-inline-row">
            <div className="macro-inline-col">
              <div className="macro-inline-meta">
                <span>탄수</span>
                <strong>
                  {dayNutrition.carbsG}/{targetCarbs}g
                </strong>
              </div>
              <div className="macro-track thin">
                <div className="macro-fill carb" style={{ width: `${carbPct}%` }} />
              </div>
            </div>
            <div className="macro-inline-col">
              <div className="macro-inline-meta">
                <span>단백</span>
                <strong>
                  {dayNutrition.proteinG}/{targetProtein}g
                </strong>
              </div>
              <div className="macro-track thin">
                <div className="macro-fill protein" style={{ width: `${protPct}%` }} />
              </div>
            </div>
            <div className="macro-inline-col">
              <div className="macro-inline-meta">
                <span>지방</span>
                <strong>
                  {dayNutrition.fatG}/{targetFat}g
                </strong>
              </div>
              <div className="macro-track thin">
                <div className="macro-fill fat" style={{ width: `${fatPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* 운동 합계 + 빠른 추가 액션 2개 */}
        <div className="day-overview-footer">
          <div className="day-workout-summary">
            <span className="day-workout-label">운동</span>
            <strong>
              {dayWorkouts.length > 0
                ? `${formatDurationKo(dayWorkoutSec)} (${dayWorkouts.length}건)`
                : "기록 없음"}
            </strong>
          </div>
          <div className="day-quick-actions">
            <button
              type="button"
              className="quick-add-btn"
              onClick={onOpenAddLog}
            >
              + 운동
            </button>
            <button
              type="button"
              className="quick-add-btn primary"
              onClick={onOpenAddMeal}
            >
              + 식단
            </button>
          </div>
        </div>
      </div>

      {/* 4. 접이식 AI 하루 코칭 바 (장식 배지·보라 그라데이션 제거) */}
      <div className="card coach-strip-card">
        <div className="coach-strip-top">
          {dailyInsight ? (
            <button
              type="button"
              className="coach-summary-trigger"
              onClick={() => setCoachExpanded((v) => !v)}
            >
              <span className="coach-score-tag">{dailyInsight.score}점</span>
              <span className="coach-headline-text">{dailyInsight.headline}</span>
              <span className="coach-chevron">{coachExpanded ? "▴" : "▾"}</span>
            </button>
          ) : (
            <div className="coach-idle-row">
              <div className="coach-idle-text">
                <strong>AI 하루 코칭</strong>
                <span>운동과 식단을 함께 분석해요</span>
              </div>
              <button
                type="button"
                className="small-btn"
                disabled={analyzingDay}
                onClick={() => void handleAnalyzeDay()}
              >
                {analyzingDay ? "분석 중..." : "분석 받기"}
              </button>
            </div>
          )}
        </div>

        {dayError && <div className="login-error">{dayError}</div>}

        {dailyInsight && coachExpanded && (
          <div className="coach-expanded-body">
            <p className="coach-summary-p">{dailyInsight.summary}</p>
            {dailyInsight.goodPoints.length > 0 && (
              <div className="coach-points">
                <div className="coach-points-label good">잘한 점</div>
                <ul>
                  {dailyInsight.goodPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}
            {dailyInsight.suggestions.length > 0 && (
              <div className="coach-points">
                <div className="coach-points-label tip">보완 · 추천</div>
                <ul>
                  {dailyInsight.suggestions.map((sg, i) => (
                    <li key={i}>{sg}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="coach-footer-row">
              <button
                type="button"
                className="text-action-btn"
                disabled={analyzingDay}
                onClick={() => void handleAnalyzeDay()}
              >
                {analyzingDay ? "다시 분석 중..." : "최신 기록으로 다시 분석"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. 선택한 날짜의 통합 기록 리스트 (플랫 행 구조) */}
      {dayWorkouts.length === 0 && dayMeals.length === 0 ? (
        <div className="card journal-empty-card">
          <div className="journal-empty-title">
            {formatDateKorean(selectedDate)} 기록이 아직 없어요
          </div>
          <div className="journal-empty-sub">
            타이머로 운동을 마치면 자동 기록되고, 위 버튼으로 식단이나 운동을 바로 추가할 수 있어요.
          </div>
        </div>
      ) : (
        <div className="card journal-records-card">
          {dayWorkouts.length > 0 && (
            <div className="records-group">
              <div className="records-group-label">운동 ({dayWorkouts.length})</div>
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
                  <article key={log.id} className="record-row">
                    <div className="record-row-main">
                      <div className="record-title-wrap">
                        <span
                          className="record-dot"
                          style={{ background: cat.dot }}
                        />
                        <span className="record-title">{log.title}</span>
                      </div>
                      <strong className="record-primary-val">
                        {formatDurationKo(log.durationSec)}
                      </strong>
                    </div>

                    <div className="record-row-sub">
                      <span className="record-meta">{metaParts.join(" · ")}</span>
                      <div className="record-actions">
                        {segments.length > 0 && (
                          <button
                            type="button"
                            className="text-action-btn"
                            onClick={() =>
                              setExpandedWorkoutIds((prev) => ({
                                ...prev,
                                [log.id]: !prev[log.id]
                              }))
                            }
                          >
                            {isExpanded ? "접기" : "상세"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-action-btn"
                          onClick={() => onEditLog(log)}
                        >
                          수정
                        </button>
                        <button
                          type="button"
                          className="text-action-btn danger"
                          onClick={() => onDeleteLog(log)}
                        >
                          삭제
                        </button>
                      </div>
                    </div>

                    {isExpanded && segments.length > 0 && (
                      <div className="stair-chart-box">
                        <div className="stair-bar-chart" role="img" aria-label="구간별 레벨 막대그래프">
                          {segments.map((seg, idx) => {
                            const heightPct = clamp(
                              Math.round((seg.level / chartMax) * 100),
                              16,
                              100
                            );
                            const isHigh = seg.level >= 12;
                            return (
                              <div key={idx} className="stair-bar-col">
                                <span
                                  className={`stair-bar-val ${isHigh ? "high" : ""}`}
                                >
                                  {seg.level}
                                </span>
                                <div className="stair-bar-track">
                                  <div
                                    className={`stair-bar-fill ${isHigh ? "high" : ""}`}
                                    style={{ height: `${heightPct}%` }}
                                  />
                                </div>
                                <span className="stair-bar-time">
                                  {formatCompactSegTime(seg.durationSec)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        <div className="stair-chart-caption">
                          <span>
                            구간 {segments.length}개 · 최고 LV {peakLv}
                          </span>
                          <span>단위: LV / 시간</span>
                        </div>
                      </div>
                    )}

                    {log.memo && <div className="record-memo">{log.memo}</div>}
                  </article>
                );
              })}
            </div>
          )}

          {dayMeals.length > 0 && (
            <div className="records-group">
              <div className="records-group-label">식단 ({dayMeals.length})</div>
              {dayMeals.map((meal) => {
                const mt = MEAL_TYPE_META[meal.mealType];
                const isExpanded = Boolean(expandedMealIds[meal.id]);
                const hasExtra = meal.items.length > 0 || Boolean(meal.aiComment);

                return (
                  <article key={meal.id} className="record-row">
                    <div className="record-row-main">
                      <div className="record-title-wrap">
                        <span
                          className="record-meal-tag"
                          style={{ color: mt.color, background: mt.bg }}
                        >
                          {mt.label}
                        </span>
                        <span className="record-title">{meal.title}</span>
                      </div>
                      <strong className="record-primary-val">
                        {meal.calories} kcal
                      </strong>
                    </div>

                    <div className="record-row-sub">
                      <span className="record-meta">
                        탄 {meal.carbsG}g · 단 {meal.proteinG}g · 지 {meal.fatG}g
                      </span>
                      <div className="record-actions">
                        {hasExtra && (
                          <button
                            type="button"
                            className="text-action-btn"
                            onClick={() => toggleMealDetails(meal.id)}
                          >
                            {isExpanded ? "접기" : "상세"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-action-btn"
                          onClick={() => onEditMeal(meal)}
                        >
                          수정
                        </button>
                        <button
                          type="button"
                          className="text-action-btn danger"
                          onClick={() => onDeleteMeal(meal)}
                        >
                          삭제
                        </button>
                      </div>
                    </div>

                    {isExpanded && hasExtra && (
                      <div className="record-meal-details">
                        {meal.items.length > 0 && (
                          <ul className="record-food-list">
                            {meal.items.map((it, i) => (
                              <li key={i}>
                                <span>
                                  {it.name} ({it.amount})
                                </span>
                                <span>{it.calories} kcal</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {meal.aiComment && (
                          <div className="record-ai-note">{meal.aiComment}</div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
