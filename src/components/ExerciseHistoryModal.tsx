import { useEffect, useMemo } from "react";
import {
  extractExerciseHistory,
  summarizeExerciseHistory
} from "../lib/exerciseHistory";
import type { WorkoutLog } from "../types/workout";

export interface ExerciseHistoryModalProps {
  open: boolean;
  exerciseName: string | null;
  logs: WorkoutLog[];
  onClose: () => void;
}

const LB_PER_KG = 2.20462262;

function formatNum(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[1]}.${parts[2]}`;
}

export function ExerciseHistoryModal({
  open,
  exerciseName,
  logs,
  onClose
}: ExerciseHistoryModalProps) {
  const trimmedName = (exerciseName ?? "").trim();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const points = useMemo(
    () => (trimmedName ? extractExerciseHistory(logs, trimmedName, 8) : []),
    [logs, trimmedName]
  );

  const summary = useMemo(() => summarizeExerciseHistory(points), [points]);

  const chartData = useMemo(() => {
    const weightedPoints = points.filter(
      (p): p is typeof p & { weight: number } => p.weight !== null && p.weight > 0
    );

    if (weightedPoints.length > 0) {
      const displayUnit = summary.latest?.weightUnit ?? weightedPoints[weightedPoints.length - 1].weightUnit ?? "kg";
      const series = weightedPoints.map((p) => {
        const unit = p.weightUnit ?? "kg";
        let value = p.weight;
        if (unit !== displayUnit) {
          value =
            displayUnit === "lb"
              ? Math.round(p.weight * LB_PER_KG * 10) / 10
              : Math.round((p.weight / LB_PER_KG) * 10) / 10;
        }
        return {
          key: p.logId,
          date: p.date,
          value
        };
      });
      return {
        mode: "weight" as const,
        unitLabel: displayUnit,
        series
      };
    }

    const repPoints = points.filter(
      (p): p is typeof p & { reps: number } => p.reps !== null && p.reps > 0
    );
    const repUnitLabel =
      summary.latest?.repUnit === "sec" || repPoints.some((p) => p.repUnit === "sec")
        ? "초"
        : "회";
    return {
      mode: "reps" as const,
      unitLabel: repUnitLabel,
      series: repPoints.map((p) => ({
        key: p.logId,
        date: p.date,
        value: p.reps
      }))
    };
  }, [points, summary.latest]);

  const bodyweightStats = useMemo(() => {
    if (summary.bestWeight !== null) {
      return { bestReps: null as number | null, repDelta: null as number | null, repUnitLabel: "회" };
    }
    const repUnitLabel =
      summary.latest?.repUnit === "sec" || points.some((p) => p.repUnit === "sec")
        ? "초"
        : "회";
    let bestReps: number | null = null;
    for (const pt of points) {
      if (pt.reps !== null && pt.reps > 0) {
        if (bestReps === null || pt.reps > bestReps) {
          bestReps = pt.reps;
        }
      }
    }
    let repDelta: number | null = null;
    if (points.length >= 2) {
      const latest = points[points.length - 1];
      const prev = points[points.length - 2];
      if (
        latest.reps !== null &&
        prev.reps !== null &&
        latest.repUnit === prev.repUnit
      ) {
        repDelta = latest.reps - prev.reps;
      }
    }
    return { bestReps, repDelta, repUnitLabel };
  }, [points, summary.bestWeight, summary.latest]);

  if (!open || !trimmedName) return null;

  const isWeighted = summary.bestWeight !== null;
  const bestLabel = isWeighted
    ? `${formatNum(summary.bestWeight!)}${summary.bestWeightUnit ?? "kg"}`
    : bodyweightStats.bestReps !== null
      ? `${bodyweightStats.bestReps}${bodyweightStats.repUnitLabel}`
      : points.length > 0
        ? `${Math.max(...points.map((p) => p.sets))}세트`
        : "-";

  let deltaText = "-";
  let deltaClass = "is-flat";
  if (isWeighted) {
    if (summary.weightDelta !== null) {
      const unit = summary.latest?.weightUnit ?? "kg";
      if (summary.weightDelta > 0) {
        deltaText = `+${formatNum(summary.weightDelta)}${unit}`;
        deltaClass = "is-up";
      } else if (summary.weightDelta < 0) {
        deltaText = `${formatNum(summary.weightDelta)}${unit}`;
        deltaClass = "is-down";
      } else {
        deltaText = "변동 없음";
        deltaClass = "is-flat";
      }
    }
  } else if (bodyweightStats.repDelta !== null) {
    if (bodyweightStats.repDelta > 0) {
      deltaText = `+${bodyweightStats.repDelta}${bodyweightStats.repUnitLabel}`;
      deltaClass = "is-up";
    } else if (bodyweightStats.repDelta < 0) {
      deltaText = `${bodyweightStats.repDelta}${bodyweightStats.repUnitLabel}`;
      deltaClass = "is-down";
    } else {
      deltaText = "변동 없음";
      deltaClass = "is-flat";
    }
  }

  // Build SVG geometry when >= 2 plottable data points exist
  const svgW = 320;
  const svgH = 124;
  const padL = 38;
  const padR = 18;
  const padT = 18;
  const padB = 24;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const series = chartData.series;
  const hasChart = series.length >= 2;

  let minVal = 0;
  let maxVal = 0;
  let coords: Array<{ x: number; y: number; value: number; date: string; key: string }> = [];
  let linePath = "";
  let areaPath = "";

  if (hasChart) {
    const values = series.map((s) => s.value);
    minVal = Math.min(...values);
    maxVal = Math.max(...values);
    const span = maxVal - minVal;

    coords = series.map((s, idx) => {
      const x =
        series.length === 1
          ? padL + plotW / 2
          : padL + (idx / (series.length - 1)) * plotW;
      const y =
        span === 0
          ? padT + plotH / 2
          : padT + plotH - ((s.value - minVal) / span) * plotH;
      return {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        value: s.value,
        date: s.date,
        key: s.key
      };
    });

    linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x},${c.y}`)
      .join(" ");

    const baselineY = padT + plotH;
    areaPath = `${linePath} L${coords[coords.length - 1].x},${baselineY} L${coords[0].x},${baselineY} Z`;
  }

  const recentDesc = [...points].reverse();

  return (
    <div
      className="modal-backdrop open eh-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exerciseHistoryModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel eh-panel">
        <div className="modal-header eh-header">
          <div className="eh-title-wrap">
            <span id="exerciseHistoryModalTitle" className="modal-title eh-title">
              {trimmedName}
            </span>
            <span className="eh-subtitle">
              {points.length > 0 ? `최근 ${points.length}회 기록` : "종목 성장 추이"}
            </span>
          </div>
          <button
            className="modal-close-btn"
            type="button"
            aria-label="닫기"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {points.length === 0 ? (
          <div className="eh-empty">
            <div className="eh-empty-title">아직 저장된 기록이 없어요</div>
            <p className="eh-empty-desc">
              세트를 완료하고 운동을 저장하면 이 종목의 중량·횟수 변화가 자동으로 기록돼요.
            </p>
          </div>
        ) : (
          <>
            <div className="eh-summary">
              <div className="eh-stat">
                <span className="eh-stat-label">최고 기록</span>
                <strong className="eh-stat-value">{bestLabel}</strong>
              </div>
              <div className="eh-stat">
                <span className="eh-stat-label">직전 대비</span>
                <strong className={`eh-stat-value ${deltaClass}`}>{deltaText}</strong>
              </div>
            </div>

            {hasChart && (
              <div className="eh-chart-wrap">
                <svg
                  className="eh-chart-svg"
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  role="img"
                  aria-label={`${trimmedName} 성장 추이 그래프`}
                >
                  <line
                    className="eh-chart-grid"
                    x1={padL}
                    y1={padT}
                    x2={svgW - padR}
                    y2={padT}
                  />
                  <line
                    className="eh-chart-grid"
                    x1={padL}
                    y1={padT + plotH}
                    x2={svgW - padR}
                    y2={padT + plotH}
                  />
                  <text className="eh-chart-axis" x={padL - 6} y={padT + 4} textAnchor="end">
                    {formatNum(maxVal)}
                  </text>
                  {maxVal !== minVal && (
                    <text
                      className="eh-chart-axis"
                      x={padL - 6}
                      y={padT + plotH + 4}
                      textAnchor="end"
                    >
                      {formatNum(minVal)}
                    </text>
                  )}
                  <path className="eh-chart-area" d={areaPath} />
                  <path className="eh-chart-line" d={linePath} fill="none" />
                  {coords.map((c, idx) => {
                    const isLatest = idx === coords.length - 1;
                    const showDateLabel =
                      coords.length <= 5 || idx === 0 || isLatest;
                    return (
                      <g key={c.key}>
                        <circle
                          className={`eh-chart-dot${isLatest ? " is-latest" : ""}`}
                          cx={c.x}
                          cy={c.y}
                          r={isLatest ? 4.2 : 3}
                        />
                        {isLatest && (
                          <text
                            className="eh-chart-val"
                            x={c.x}
                            y={Math.max(11, c.y - 8)}
                            textAnchor="end"
                          >
                            {formatNum(c.value)}
                            {chartData.unitLabel}
                          </text>
                        )}
                        {showDateLabel && (
                          <text
                            className="eh-chart-date"
                            x={c.x}
                            y={svgH - 6}
                            textAnchor={
                              idx === 0
                                ? "start"
                                : isLatest
                                  ? "end"
                                  : "middle"
                            }
                          >
                            {formatShortDate(c.date)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            <div className="eh-list-section">
              <div className="eh-list-label">최근 기록</div>
              <ul className="eh-list">
                {recentDesc.map((pt, idx) => {
                  const repUnitLabel = pt.repUnit === "sec" ? "초" : "회";
                  const metricText =
                    pt.weight !== null && pt.weight > 0
                      ? pt.reps !== null
                        ? `${formatNum(pt.weight)}${pt.weightUnit ?? "kg"} × ${pt.reps}${repUnitLabel}`
                        : `${formatNum(pt.weight)}${pt.weightUnit ?? "kg"}`
                      : pt.reps !== null && pt.reps > 0
                        ? `${pt.reps}${repUnitLabel}`
                        : "세트 완료";

                  return (
                    <li
                      key={pt.logId}
                      className={`eh-row${idx === 0 ? " is-latest" : ""}`}
                    >
                      <span className="eh-row-date" title={pt.date}>
                        {formatShortDate(pt.date)}
                      </span>
                      <span className="eh-row-metric">{metricText}</span>
                      <span className="eh-row-sets">{pt.sets}세트</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
