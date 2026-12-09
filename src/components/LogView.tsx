import { useMemo } from "react";
import { CATEGORIES, CATEGORY_MAP } from "../constants/categories";
import {
  calculateStreak,
  formatDateKorean,
  formatDurationKo,
  formatShortDateTime,
  formatStatsDuration,
  getPeriodLogs,
  toLocalDateStr
} from "../lib/format";
import type { DailyAiInsight, MealLog, UserBodyProfile } from "../types/diet";
import type { StatsPeriod, WorkoutCategoryId, WorkoutLog } from "../types/workout";
import { DietSection } from "./DietSection";

export type LogSubTab = "workout" | "diet";

interface LogViewProps {
  logs: WorkoutLog[];
  meals: MealLog[];
  bodyProfile: UserBodyProfile | null;
  insightsByDate: Record<string, DailyAiInsight>;
  subTab: LogSubTab;
  statsPeriod: StatsPeriod;
  calYear: number;
  calMonth: number;
  selectedDate: string | null;
  selectedCategoryFilter: "all" | WorkoutCategoryId;
  onChangeSubTab: (next: LogSubTab) => void;
  onChangeStatsPeriod: (period: StatsPeriod) => void;
  onChangeCalendarMonth: (year: number, month: number) => void;
  onSelectDate: (date: string | null) => void;
  onSelectCategoryFilter: (cat: "all" | WorkoutCategoryId) => void;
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

export function LogView({
  logs,
  meals,
  bodyProfile,
  insightsByDate,
  subTab,
  statsPeriod,
  calYear,
  calMonth,
  selectedDate,
  selectedCategoryFilter,
  onChangeSubTab,
  onChangeStatsPeriod,
  onChangeCalendarMonth,
  onSelectDate,
  onSelectCategoryFilter,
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
  const periodLogs = useMemo(
    () => getPeriodLogs(logs, statsPeriod),
    [logs, statsPeriod]
  );
  const totalPeriodSec = useMemo(
    () => periodLogs.reduce((sum, l) => sum + (Number(l.durationSec) || 0), 0),
    [periodLogs]
  );
  const streak = useMemo(() => calculateStreak(logs), [logs]);

  const breakdownEntries = useMemo(() => {
    const counts: Record<string, number> = {};
    periodLogs.forEach((l) => {
      counts[l.category] = (counts[l.category] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [periodLogs]);

  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-`;
  const todayStr = toLocalDateStr(new Date());
  const activeDietDate = selectedDate || todayStr;

  const calendarCells = useMemo(() => {
    const logsByDate: Record<string, WorkoutLog[]> = {};
    logs.forEach((l) => {
      if (l.date.startsWith(monthPrefix)) {
        if (!logsByDate[l.date]) logsByDate[l.date] = [];
        logsByDate[l.date].push(l);
      }
    });

    const mealDates = new Set<string>();
    meals.forEach((m) => {
      if (m.date.startsWith(monthPrefix)) {
        mealDates.add(m.date);
      }
    });

    const firstDay = new Date(calYear, calMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

    const cells: Array<
      | { empty: true; key: string }
      | {
          empty: false;
          key: string;
          day: number;
          dateStr: string;
          weekday: number;
          hasLog: boolean;
          dots: string[];
        }
    > = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ empty: true, key: `empty-${i}` });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const dayLogs = logsByDate[dateStr] || [];
      const hasMeal = mealDates.has(dateStr);

      const uniqueDots: string[] = [];
      const seenCats = new Set<string>();
      dayLogs.forEach((l) => {
        if (!seenCats.has(l.category) && uniqueDots.length < 2) {
          seenCats.add(l.category);
          uniqueDots.push((CATEGORY_MAP[l.category] || CATEGORY_MAP.stair).dot);
        }
      });
      if (hasMeal && uniqueDots.length < 3) {
        uniqueDots.push(MEAL_DOT_COLOR);
      }

      cells.push({
        empty: false,
        key: dateStr,
        day,
        dateStr,
        weekday: (startWeekday + day - 1) % 7,
        hasLog: dayLogs.length > 0 || hasMeal,
        dots: uniqueDots
      });
    }

    return cells;
  }, [logs, meals, calYear, calMonth, monthPrefix]);

  const filteredLogs = useMemo(() => {
    let list = logs.filter((l) =>
      selectedDate ? l.date === selectedDate : l.date.startsWith(monthPrefix)
    );
    if (selectedCategoryFilter !== "all") {
      list = list.filter((l) => l.category === selectedCategoryFilter);
    }
    return list;
  }, [logs, selectedDate, monthPrefix, selectedCategoryFilter]);

  const dayWorkoutsForDiet = useMemo(
    () => logs.filter((l) => l.date === activeDietDate),
    [logs, activeDietDate]
  );

  const dayMealsCount = useMemo(
    () => meals.filter((m) => m.date === activeDietDate).length,
    [meals, activeDietDate]
  );

  const handlePrevMonth = () => {
    const nextMonth = calMonth - 1;
    if (nextMonth < 0) {
      onChangeCalendarMonth(calYear - 1, 11);
    } else {
      onChangeCalendarMonth(calYear, nextMonth);
    }
    onSelectDate(null);
  };

  const handleNextMonth = () => {
    const nextMonth = calMonth + 1;
    if (nextMonth > 11) {
      onChangeCalendarMonth(calYear + 1, 0);
    } else {
      onChangeCalendarMonth(calYear, nextMonth);
    }
    onSelectDate(null);
  };

  const handleToday = () => {
    const now = new Date();
    onChangeCalendarMonth(now.getFullYear(), now.getMonth());
    onSelectDate(toLocalDateStr(now));
  };

  return (
    <section className="view active">
      {/* 요약 통계 카드 */}
      <div className="card stats-card">
        <div className="stats-header">
          <div className="period-toggle" role="tablist">
            <button
              className={`period-btn ${statsPeriod === "week" ? "active" : ""}`}
              type="button"
              onClick={() => onChangeStatsPeriod("week")}
            >
              이번 주
            </button>
            <button
              className={`period-btn ${statsPeriod === "month" ? "active" : ""}`}
              type="button"
              onClick={() => onChangeStatsPeriod("month")}
            >
              이번 달
            </button>
          </div>
          <div className={`streak-pill ${streak === 0 ? "zero" : ""}`}>
            {streak > 0 ? `🔥 ${streak}일 연속` : "0일 연속"}
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi-box">
            <span className="kpi-label">운동 횟수</span>
            <span className="kpi-value">{periodLogs.length}회</span>
          </div>
          <div className="kpi-box">
            <span className="kpi-label">총 운동 시간</span>
            <span className="kpi-value accent">{formatStatsDuration(totalPeriodSec)}</span>
          </div>
          <div className="kpi-box">
            <span className="kpi-label">연속 운동일</span>
            <span className="kpi-value">{streak}일</span>
          </div>
        </div>

        <div className="stats-breakdown">
          {breakdownEntries.length === 0 ? (
            <span className="breakdown-chip">
              {statsPeriod === "week" ? "이번 주" : "이번 달"} 운동 기록이 아직 없어요
            </span>
          ) : (
            breakdownEntries.map(([catId, count]) => {
              const cat =
                CATEGORY_MAP[catId as WorkoutCategoryId] || CATEGORY_MAP.stair;
              return (
                <span
                  key={catId}
                  className="breakdown-chip"
                  style={{
                    color: cat.color,
                    background: cat.bg,
                    borderColor: "transparent"
                  }}
                >
                  {cat.label} {count}회
                </span>
              );
            })
          )}
        </div>
      </div>

      {/* 월간 캘린더 카드 */}
      <div className="card calendar-card">
        <div className="cal-header">
          <div className="cal-nav">
            <button
              className="cal-nav-btn"
              type="button"
              aria-label="이전 달"
              onClick={handlePrevMonth}
            >
              ◀
            </button>
            <div className="cal-title">
              {calYear}년 {calMonth + 1}월
            </div>
            <button
              className="cal-nav-btn"
              type="button"
              aria-label="다음 달"
              onClick={handleNextMonth}
            >
              ▶
            </button>
          </div>
          <button className="small-btn" type="button" onClick={handleToday}>
            오늘
          </button>
        </div>

        <div className="cal-weekdays">
          <span>일</span>
          <span>월</span>
          <span>화</span>
          <span>수</span>
          <span>목</span>
          <span>금</span>
          <span>토</span>
        </div>

        <div className="cal-grid">
          {calendarCells.map((cell) => {
            if (cell.empty) {
              return <div key={cell.key} className="cal-cell empty" />;
            }
            const classes = ["cal-cell"];
            if (cell.hasLog) classes.push("has-log");
            if (cell.dateStr === todayStr) classes.push("is-today");
            if (cell.dateStr === selectedDate) classes.push("is-selected");
            if (cell.weekday === 0) classes.push("is-sun");
            if (cell.weekday === 6) classes.push("is-sat");

            return (
              <button
                key={cell.key}
                className={classes.join(" ")}
                type="button"
                onClick={() =>
                  onSelectDate(selectedDate === cell.dateStr ? null : cell.dateStr)
                }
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
      </div>

      {/* 운동 기록 / 식단·AI 분석 서브 탭 */}
      <div className="log-subtabs" role="tablist">
        <button
          type="button"
          className={`log-subtab-btn ${subTab === "workout" ? "active" : ""}`}
          onClick={() => onChangeSubTab("workout")}
        >
          운동 기록 ({filteredLogs.length})
        </button>
        <button
          type="button"
          className={`log-subtab-btn ${subTab === "diet" ? "active" : ""}`}
          onClick={() => onChangeSubTab("diet")}
        >
          ✨ 식단 · AI 분석 ({dayMealsCount})
        </button>
      </div>

      {subTab === "workout" ? (
        <>
          <div className="log-list-header">
            <div className="log-list-title-wrap">
              <span className="log-list-title">
                {selectedDate
                  ? `${formatDateKorean(selectedDate)} · ${filteredLogs.length}건`
                  : `${calMonth + 1}월 전체 기록 · ${filteredLogs.length}건`}
              </span>
              {selectedDate && (
                <button
                  className="filter-reset-chip"
                  type="button"
                  onClick={() => onSelectDate(null)}
                >
                  월 전체 보기
                </button>
              )}
            </div>
            <button className="small-btn primary" type="button" onClick={onOpenAddLog}>
              + 운동 기록 추가
            </button>
          </div>

          <div className="category-filter-row">
            <button
              className={`cat-filter-btn ${selectedCategoryFilter === "all" ? "active" : ""}`}
              type="button"
              onClick={() => onSelectCategoryFilter("all")}
            >
              전체
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                className={`cat-filter-btn ${selectedCategoryFilter === c.id ? "active" : ""}`}
                type="button"
                onClick={() => onSelectCategoryFilter(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="log-list">
            {filteredLogs.length === 0 ? (
              <div className="empty-state">
                <div>
                  {selectedDate
                    ? "선택한 날짜에 운동 기록이 없어요."
                    : "이 달에 기록된 운동이 아직 없어요."}
                </div>
                <button className="small-btn primary" type="button" onClick={onOpenAddLog}>
                  + 첫 운동 기록 남기기
                </button>
              </div>
            ) : (
              filteredLogs.map((log) => {
                const cat = CATEGORY_MAP[log.category] || CATEGORY_MAP.stair;
                let statusLabel = "수동 기록";
                if (log.status === "completed") {
                  statusLabel = `완료 ${log.completionRate ?? 100}%`;
                } else if (log.status === "partial") {
                  statusLabel = `중단 ${log.completionRate ?? 0}%`;
                }

                return (
                  <article key={log.id} className="log-card">
                    <div className="log-card-top">
                      <div className="log-badges">
                        <span
                          className="cat-badge"
                          style={{ color: cat.color, background: cat.bg }}
                        >
                          {cat.label}
                        </span>
                        <span className={`log-status-pill ${log.status}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <div className="log-card-actions">
                        <button
                          className="log-action-btn"
                          type="button"
                          onClick={() => onEditLog(log)}
                        >
                          수정
                        </button>
                        <button
                          className="log-action-btn del"
                          type="button"
                          onClick={() => onDeleteLog(log)}
                        >
                          삭제
                        </button>
                      </div>
                    </div>

                    <div className="log-title-row">
                      <div className="log-title">{log.title}</div>
                      <div className="log-datetime">{formatShortDateTime(log)}</div>
                    </div>

                    <div className="log-metrics">
                      <span className="log-metric-chip">
                        시간 <strong>{formatDurationKo(log.durationSec)}</strong>
                      </span>
                      {log.avgLevel != null && (
                        <span className="log-metric-chip">
                          평균 <strong>LV {log.avgLevel}</strong>
                        </span>
                      )}
                      {log.maxLevel != null && (
                        <span className="log-metric-chip">
                          최고 <strong>LV {log.maxLevel}</strong>
                        </span>
                      )}
                      {log.status === "partial" && log.plannedSec != null && (
                        <span className="log-metric-chip">
                          목표 {formatDurationKo(log.plannedSec)}
                        </span>
                      )}
                    </div>

                    {log.memo && <div className="log-memo">{log.memo}</div>}
                  </article>
                );
              })
            )}
          </div>
        </>
      ) : (
        <DietSection
          targetDate={activeDietDate}
          meals={meals}
          dayWorkouts={dayWorkoutsForDiet}
          bodyProfile={bodyProfile}
          dailyInsight={insightsByDate[activeDietDate] ?? null}
          onOpenProfileModal={onOpenProfileModal}
          onOpenAddMeal={onOpenAddMeal}
          onEditMeal={onEditMeal}
          onDeleteMeal={onDeleteMeal}
          onSaveDailyInsight={onSaveDailyInsight}
          onNotify={onNotify}
        />
      )}
    </section>
  );
}
