import { useMemo, useState } from "react";
import { clamp, formatDateKorean } from "../lib/format";
import { analyzeDailyNutritionWithGemini } from "../lib/geminiDiet";
import { GOAL_LABELS, MEAL_TYPE_META } from "../lib/nutrition";
import type { DailyAiInsight, MealLog, UserBodyProfile } from "../types/diet";
import type { WorkoutLog } from "../types/workout";

interface DietSectionProps {
  targetDate: string;
  meals: MealLog[];
  dayWorkouts: WorkoutLog[];
  bodyProfile: UserBodyProfile | null;
  dailyInsight: DailyAiInsight | null;
  onOpenProfileModal: () => void;
  onOpenAddMeal: () => void;
  onEditMeal: (meal: MealLog) => void;
  onDeleteMeal: (meal: MealLog) => void;
  onSaveDailyInsight: (insight: DailyAiInsight) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function DietSection({
  targetDate,
  meals,
  dayWorkouts,
  bodyProfile,
  dailyInsight,
  onOpenProfileModal,
  onOpenAddMeal,
  onEditMeal,
  onDeleteMeal,
  onSaveDailyInsight,
  onNotify
}: DietSectionProps) {
  const [analyzingDay, setAnalyzingDay] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);

  const dayMeals = useMemo(
    () => meals.filter((m) => m.date === targetDate),
    [meals, targetDate]
  );

  const totals = useMemo(() => {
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

  const calPct = clamp(Math.round((totals.calories / Math.max(1, targetKcal)) * 100), 0, 100);
  const carbPct = clamp(Math.round((totals.carbsG / Math.max(1, targetCarbs)) * 100), 0, 100);
  const protPct = clamp(Math.round((totals.proteinG / Math.max(1, targetProtein)) * 100), 0, 100);
  const fatPct = clamp(Math.round((totals.fatG / Math.max(1, targetFat)) * 100), 0, 100);

  const handleAnalyzeDay = async () => {
    if (dayMeals.length === 0 && dayWorkouts.length === 0) {
      onNotify("분석할 식단이나 운동 기록을 먼저 1건 이상 남겨 주세요");
      return;
    }

    setDayError(null);
    setAnalyzingDay(true);
    try {
      const insight = await analyzeDailyNutritionWithGemini({
        date: targetDate,
        meals: dayMeals,
        workouts: dayWorkouts,
        profile: bodyProfile
      });
      await onSaveDailyInsight(insight);
      onNotify("Gemini 하루 맞춤 분석이 완료되었어요!");
    } catch (err) {
      setDayError(
        err instanceof Error ? err.message : "AI 맞춤 분석 중 오류가 발생했어요."
      );
    } finally {
      setAnalyzingDay(false);
    }
  };

  return (
    <div className="diet-section">
      {/* 내 프로필 요약 바 */}
      <div className="card profile-banner">
        {bodyProfile ? (
          <>
            <div className="profile-banner-info">
              <div className="profile-banner-title">
                목표: <strong>{GOAL_LABELS[bodyProfile.goal]}</strong> · 권장{" "}
                <strong>{bodyProfile.targetCalories} kcal</strong>
              </div>
              <div className="profile-banner-sub">
                {bodyProfile.heightCm}cm · {bodyProfile.weightKg}kg · 목표 탄{" "}
                {bodyProfile.targetCarbsG}g / 단 {bodyProfile.targetProteinG}g / 지{" "}
                {bodyProfile.targetFatG}g
              </div>
            </div>
            <button className="small-btn" type="button" onClick={onOpenProfileModal}>
              프로필 수정
            </button>
          </>
        ) : (
          <>
            <div className="profile-banner-info">
              <div className="profile-banner-title">맞춤 칼로리 목표를 설정해 보세요</div>
              <div className="profile-banner-sub">
                키·체중·목표를 입력하면 내 몸에 딱 맞는 Gemini 분석을 받을 수 있어요.
              </div>
            </div>
            <button
              className="small-btn primary"
              type="button"
              onClick={onOpenProfileModal}
            >
              프로필 설정
            </button>
          </>
        )}
      </div>

      {/* 일일 섭취 요약 & 탄단지 바 */}
      <div className="card nutrition-summary-card">
        <div className="nutrition-header">
          <div>
            <div className="nutrition-date-label">{formatDateKorean(targetDate)} 섭취량</div>
            <div className="nutrition-kcal-row">
              <strong className="nutrition-kcal-now">
                {totals.calories.toLocaleString()}
              </strong>
              <span className="nutrition-kcal-target">
                / {targetKcal.toLocaleString()} kcal
              </span>
            </div>
          </div>
          <button className="small-btn primary" type="button" onClick={onOpenAddMeal}>
            + 식단 기록
          </button>
        </div>

        <div className="progress-track">
          <div
            className={`progress-fill ${totals.calories > targetKcal ? "over-target" : ""}`}
            style={{ width: `${calPct}%` }}
          />
        </div>

        <div className="macro-bars-grid">
          <div className="macro-bar-item">
            <div className="macro-bar-top">
              <span>탄수화물</span>
              <strong>
                {totals.carbsG}g / {targetCarbs}g
              </strong>
            </div>
            <div className="macro-track">
              <div className="macro-fill carb" style={{ width: `${carbPct}%` }} />
            </div>
          </div>

          <div className="macro-bar-item">
            <div className="macro-bar-top">
              <span>단백질</span>
              <strong>
                {totals.proteinG}g / {targetProtein}g
              </strong>
            </div>
            <div className="macro-track">
              <div className="macro-fill protein" style={{ width: `${protPct}%` }} />
            </div>
          </div>

          <div className="macro-bar-item">
            <div className="macro-bar-top">
              <span>지방</span>
              <strong>
                {totals.fatG}g / {targetFat}g
              </strong>
            </div>
            <div className="macro-track">
              <div className="macro-fill fat" style={{ width: `${fatPct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Gemini 하루 종합 맞춤 코칭 카드 */}
      <div className="card ai-insight-card">
        <div className="ai-insight-header">
          <div className="ai-insight-title-row">
            <span className="ai-spark-badge">✨ Gemini 4 Hydrogen</span>
            <span className="ai-insight-title">하루 맞춤 분석</span>
          </div>
          <button
            type="button"
            className="small-btn primary"
            disabled={analyzingDay}
            onClick={() => void handleAnalyzeDay()}
          >
            {analyzingDay
              ? "분석 중..."
              : dailyInsight
                ? "다시 분석"
                : "맞춤 분석 받기"}
          </button>
        </div>

        {dayError && <div className="login-error">{dayError}</div>}

        {dailyInsight ? (
          <div className="ai-insight-body">
            <div className="ai-score-row">
              <span className="ai-score-badge">{dailyInsight.score}점</span>
              <strong className="ai-headline">{dailyInsight.headline}</strong>
            </div>
            <p className="ai-summary-text">{dailyInsight.summary}</p>

            {dailyInsight.goodPoints.length > 0 && (
              <div className="ai-list-block good">
                <div className="ai-list-label">잘한 점</div>
                <ul>
                  {dailyInsight.goodPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}

            {dailyInsight.suggestions.length > 0 && (
              <div className="ai-list-block tip">
                <div className="ai-list-label">보완 · 추천</div>
                <ul>
                  {dailyInsight.suggestions.map((sg, i) => (
                    <li key={i}>{sg}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="ai-insight-empty">
            오늘 먹은 식단과 운동 기록({dayWorkouts.length}건)을 바탕으로 나에게 딱 맞는 영양·운동 피드백을 받아보세요.
          </div>
        )}
      </div>

      {/* 끼니별 식단 목록 */}
      <div className="log-list">
        {dayMeals.length === 0 ? (
          <div className="empty-state">
            <div>{formatDateKorean(targetDate)}에 기록된 식단이 아직 없어요.</div>
            <button className="small-btn primary" type="button" onClick={onOpenAddMeal}>
              + 첫 식단 기록 &amp; AI 분석
            </button>
          </div>
        ) : (
          dayMeals.map((meal) => {
            const mt = MEAL_TYPE_META[meal.mealType];
            return (
              <article key={meal.id} className="log-card">
                <div className="log-card-top">
                  <div className="log-badges">
                    <span
                      className="cat-badge"
                      style={{ color: mt.color, background: mt.bg }}
                    >
                      {mt.label}
                    </span>
                    {meal.hasPhoto && (
                      <span className="log-status-pill manual">📷 사진 분석</span>
                    )}
                  </div>
                  <div className="log-card-actions">
                    <button
                      className="log-action-btn"
                      type="button"
                      onClick={() => onEditMeal(meal)}
                    >
                      수정
                    </button>
                    <button
                      className="log-action-btn del"
                      type="button"
                      onClick={() => onDeleteMeal(meal)}
                    >
                      삭제
                    </button>
                  </div>
                </div>

                <div className="log-title-row">
                  <div className="log-title">{meal.title}</div>
                  <div className="meal-kcal-badge">{meal.calories} kcal</div>
                </div>

                <div className="log-metrics">
                  <span className="log-metric-chip">
                    탄 <strong>{meal.carbsG}g</strong>
                  </span>
                  <span className="log-metric-chip">
                    단 <strong>{meal.proteinG}g</strong>
                  </span>
                  <span className="log-metric-chip">
                    지 <strong>{meal.fatG}g</strong>
                  </span>
                </div>

                {meal.items.length > 0 && (
                  <div className="meal-items-preview">
                    {meal.items.map((it, i) => (
                      <span key={i} className="meal-item-chip">
                        {it.name} ({it.amount}) · {it.calories}kcal
                      </span>
                    ))}
                  </div>
                )}

                {meal.aiComment && (
                  <div className="ai-comment-box">✨ {meal.aiComment}</div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
