import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
  computeBodyWeightTrend,
  formatWeightDelta,
  getRecentBodyWeights,
  type BodyWeightEntry
} from "../lib/bodyWeight";
import { sanitizeDecimalInput } from "../lib/format";

export interface BodyWeightCardProps {
  selectedDate: string;
  bodyWeights: BodyWeightEntry[];
  onSave: (entry: BodyWeightEntry) => Promise<void>;
  onDelete: (date: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const CHART_WIDTH = 280;
const CHART_HEIGHT = 64;
const PAD_X = 10;
const PAD_TOP = 10;
const PAD_BOTTOM = 10;

function formatShortDate(dateStr: string): string {
  return dateStr.slice(5).replace("-", "/");
}

export function BodyWeightCard({
  selectedDate,
  bodyWeights,
  onSave,
  onDelete,
  onNotify
}: BodyWeightCardProps) {
  const selectedEntry = useMemo(
    () => bodyWeights.find((item) => item.date === selectedDate) ?? null,
    [bodyWeights, selectedDate]
  );

  const [inputVal, setInputVal] = useState<string>(
    selectedEntry ? String(selectedEntry.weightKg) : ""
  );
  const [saving, setSaving] = useState(false);

  const rawId = useId();
  const gradId = `bw-grad-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  useEffect(() => {
    setInputVal(selectedEntry ? String(selectedEntry.weightKg) : "");
  }, [selectedDate, selectedEntry?.weightKg]);

  const trend = useMemo(
    () => computeBodyWeightTrend(bodyWeights),
    [bodyWeights]
  );
  const recentWeights = useMemo(
    () => getRecentBodyWeights(bodyWeights, 14),
    [bodyWeights]
  );
  const recentTrend = useMemo(
    () => computeBodyWeightTrend(recentWeights),
    [recentWeights]
  );

  const chartData = useMemo(() => {
    if (recentWeights.length < 2) return null;
    const minKg = recentTrend.minKg ?? recentWeights[0].weightKg;
    const maxKg = recentTrend.maxKg ?? recentWeights[0].weightKg;
    const range = maxKg - minKg;
    const plotW = CHART_WIDTH - PAD_X * 2;
    const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

    const points = recentWeights.map((entry, idx) => {
      const x =
        PAD_X + (idx / (recentWeights.length - 1)) * plotW;
      const y =
        range === 0
          ? PAD_TOP + plotH / 2
          : PAD_TOP + plotH - ((entry.weightKg - minKg) / range) * plotH;
      return {
        date: entry.date,
        weightKg: entry.weightKg,
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        isSelected: entry.date === selectedDate
      };
    });

    const linePath = points
      .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
      .join(" ");
    const firstPt = points[0];
    const lastPt = points[points.length - 1];
    const baselineY = CHART_HEIGHT - PAD_BOTTOM;
    const areaPath = `${linePath} L ${lastPt.x} ${baselineY} L ${firstPt.x} ${baselineY} Z`;

    return {
      points,
      linePath,
      areaPath,
      minKg,
      maxKg,
      startLabel: formatShortDate(recentWeights[0].date),
      endLabel: formatShortDate(recentWeights[recentWeights.length - 1].date)
    };
  }, [recentWeights, recentTrend.minKg, recentTrend.maxKg, selectedDate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const trimmed = inputVal.trim();
    if (!trimmed) {
      onNotify("체중을 입력해 주세요.");
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 20 || parsed > 300) {
      onNotify("체중은 20kg에서 300kg 사이로 입력해 주세요.");
      return;
    }

    const weightKg = Math.round(parsed * 10) / 10;
    setSaving(true);
    try {
      await onSave({
        date: selectedDate,
        weightKg,
        updatedAt: new Date().toISOString()
      });
      onNotify(
        `${formatShortDate(selectedDate)} 체중 ${weightKg.toFixed(1)}kg 저장했어요.`
      );
    } catch {
      onNotify("체중 저장 중 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (saving || !selectedEntry) return;
    setSaving(true);
    try {
      await onDelete(selectedDate);
      onNotify("체중 기록을 삭제했어요.");
    } catch {
      onNotify("체중 삭제 중 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  };

  const deltaClass =
    trend.deltaFromPrev === null
      ? ""
      : trend.deltaFromPrev < 0
        ? "is-down"
        : trend.deltaFromPrev > 0
          ? "is-up"
          : "is-flat";

  const placeholderText = trend.latest
    ? trend.latest.weightKg.toFixed(1)
    : "65.0";

  return (
    <div className="j-block bw-card">
      <div className="bw-head">
        <div className="bw-title-group">
          <span className="bw-title">체중</span>
          {trend.latest ? (
            <>
              <strong className="bw-latest">
                {trend.latest.weightKg.toFixed(1)}
                <span className="bw-unit">kg</span>
              </strong>
              {trend.deltaFromPrev !== null && (
                <span className={`bw-delta ${deltaClass}`}>
                  {formatWeightDelta(trend.deltaFromPrev)}
                </span>
              )}
            </>
          ) : (
            <span className="bw-empty">기록 없음</span>
          )}
        </div>

        <form className="bw-form" onSubmit={handleSubmit}>
          <div className="bw-input-wrap">
            <input
              type="text"
              inputMode="decimal"
              className="bw-input"
              value={inputVal}
              onChange={(e) => setInputVal(sanitizeDecimalInput(e.target.value))}
              placeholder={placeholderText}
              aria-label={`${selectedDate} 체중 (kg)`}
              disabled={saving}
              maxLength={6}
            />
            <span className="bw-input-unit" aria-hidden="true">
              kg
            </span>
          </div>
          <button
            type="submit"
            className="bw-save-btn"
            disabled={saving || !inputVal.trim()}
          >
            {saving ? "저장 중" : "저장"}
          </button>
          {selectedEntry && (
            <button
              type="button"
              className="bw-del-btn"
              disabled={saving}
              onClick={handleDelete}
              aria-label="선택 날짜 체중 삭제"
            >
              삭제
            </button>
          )}
        </form>
      </div>

      {chartData ? (
        <div className="bw-chart">
          <svg
            className="bw-svg"
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            role="img"
            aria-label={`최근 체중 변화 그래프 (최저 ${chartData.minKg.toFixed(1)}kg, 최고 ${chartData.maxKg.toFixed(1)}kg)`}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path className="bw-area" d={chartData.areaPath} fill={`url(#${gradId})`} />
            <path
              className="bw-line"
              d={chartData.linePath}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {chartData.points.map((pt) => (
              <g key={pt.date}>
                <title>{`${formatShortDate(pt.date)} · ${pt.weightKg.toFixed(1)}kg`}</title>
                {pt.isSelected && (
                  <circle className="bw-dot-ring" cx={pt.x} cy={pt.y} r={6} />
                )}
                <circle
                  className={`bw-dot ${pt.isSelected ? "is-selected" : ""}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={pt.isSelected ? 3.8 : 2.6}
                />
              </g>
            ))}
          </svg>
          <div className="bw-chart-meta">
            <span className="bw-range">
              {chartData.startLabel} – {chartData.endLabel}
            </span>
            <span className="bw-minmax">
              최저 {chartData.minKg.toFixed(1)} · 최고 {chartData.maxKg.toFixed(1)}kg
            </span>
          </div>
        </div>
      ) : (
        bodyWeights.length === 1 && (
          <p className="bw-hint">기록이 2건 이상 쌓이면 변화 그래프가 표시돼요.</p>
        )
      )}
    </div>
  );
}
