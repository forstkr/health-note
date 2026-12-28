import { useEffect, useState } from "react";
import {
  deriveCardioTimerStatus,
  formatMiniCardioTitle
} from "../constants/weightPresets";
import {
  clamp,
  formatMs,
  parseClampedInt,
  parseOptionalClampedDecimal,
  sanitizeIntegerInput
} from "../lib/format";

const INCLINE_STEP = 0.5;
const SPEED_STEP = 0.5;
const TARGET_MIN_STEP = 1;

interface CardioMiniDashboardProps {
  routineName: string;
  cardioName: string | null;
  plannedMinutes: number;
  remainingMs: number;
  running: boolean;
  done: boolean;
  incline: string;
  speed: string;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onExitMini: () => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onStepIncline: (delta: number) => void;
  onStepSpeed: (delta: number) => void;
  onChangeTargetMinutes: (nextMinutes: number) => void;
}

export function CardioMiniDashboard({
  routineName,
  cardioName,
  plannedMinutes,
  remainingMs,
  running,
  done,
  incline,
  speed,
  soundEnabled,
  onToggleSound,
  onExitMini,
  onStart,
  onPause,
  onReset,
  onStepIncline,
  onStepSpeed,
  onChangeTargetMinutes
}: CardioMiniDashboardProps) {
  const [targetDraft, setTargetDraft] = useState(() => String(plannedMinutes));
  const [editingTarget, setEditingTarget] = useState(false);

  useEffect(() => {
    if (!editingTarget) {
      setTargetDraft(String(plannedMinutes));
    }
  }, [plannedMinutes, editingTarget]);

  const commitTargetDraft = () => {
    setEditingTarget(false);
    const next = parseClampedInt(targetDraft, 1, 180, plannedMinutes);
    setTargetDraft(String(next));
    if (next !== plannedMinutes) {
      onChangeTargetMinutes(next);
    }
  };

  const stepTargetMinutes = (delta: number) => {
    const next = clamp(plannedMinutes + delta, 1, 180);
    setEditingTarget(false);
    setTargetDraft(String(next));
    if (next !== plannedMinutes) {
      onChangeTargetMinutes(next);
    }
  };

  const plannedMs = Math.max(1, plannedMinutes) * 60_000;
  const status = deriveCardioTimerStatus({
    running,
    done,
    remainingMs,
    plannedMs
  });

  const secLeft = Math.ceil(remainingMs / 1000);
  const isCountdownWarn = running && secLeft >= 1 && secLeft <= 3;

  let statusText = "대기 중";
  let statusClass = "";
  if (status === "running") {
    statusText = "유산소 진행 중";
    statusClass = "running";
  } else if (status === "paused") {
    statusText = "일시정지됨";
    statusClass = "paused";
  } else if (status === "completed") {
    statusText = "유산소 완료!";
    statusClass = "completed";
  }

  const progressPct =
    status === "completed"
      ? 100
      : plannedMs > 0
        ? clamp(((plannedMs - remainingMs) / plannedMs) * 100, 0, 100)
        : 0;

  const startLabel =
    status === "paused" ? "▶ 계속" : status === "completed" ? "▶ 다시" : "▶ 시작";

  const titleText = formatMiniCardioTitle(cardioName, routineName);
  const inclineVal = parseOptionalClampedDecimal(incline, 0, 30);
  const speedVal = parseOptionalClampedDecimal(speed, 0, 30);
  const isHighIncline = inclineVal !== null && inclineVal >= 10;

  return (
    <div
      className={`mini-dashboard mini-cardio-dashboard ${isCountdownWarn ? "countdown-warn" : ""}`}
    >
      <div className="mini-progress-track">
        <div
          className={`mini-progress-fill ${status === "completed" ? "completed" : ""}`}
          style={{ width: `${progressPct.toFixed(1)}%` }}
        />
      </div>

      <div className="mini-routine-strip" title={titleText}>
        <span className="mini-routine-name">{titleText}</span>
      </div>

      <div className="mini-top-bar">
        <div className="mini-top-left">
          <button
            className="mini-reset-chip"
            type="button"
            disabled={status === "idle"}
            onClick={onReset}
            title="유산소 타이머 리셋"
          >
            ↺ 리셋
          </button>
          <div className="mini-target-control" role="group" aria-label="목표 시간 설정">
            <button
              type="button"
              className="mini-target-btn"
              aria-label="목표 시간 1분 감소"
              disabled={plannedMinutes <= 1}
              onClick={() => stepTargetMinutes(-TARGET_MIN_STEP)}
            >
              −
            </button>
            <label className="mini-target-input-wrap">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                className="mini-target-input"
                aria-label="목표 시간 (분)"
                value={targetDraft}
                onFocus={() => setEditingTarget(true)}
                onChange={(e) => setTargetDraft(sanitizeIntegerInput(e.target.value))}
                onBlur={commitTargetDraft}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
              />
              <span className="mini-target-unit">분</span>
            </label>
            <button
              type="button"
              className="mini-target-btn"
              aria-label="목표 시간 1분 증가"
              disabled={plannedMinutes >= 180}
              onClick={() => stepTargetMinutes(TARGET_MIN_STEP)}
            >
              +
            </button>
          </div>
        </div>
        <div className="mini-top-actions">
          <button
            className={`mini-sound-switch ${soundEnabled ? "is-on" : ""}`}
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            onClick={onToggleSound}
          >
            <span>소리</span>
            <span className="switch-track">
              <span className="switch-thumb" />
            </span>
          </button>
          <button className="mini-chip-btn" type="button" onClick={onExitMini}>
            원래대로
          </button>
        </div>
      </div>

      <div className="mini-main mini-cardio-main">
        <div className="mini-cardio-metrics">
          <div className="mini-metric-card">
            <span className="mini-metric-label">경사도 (%)</span>
            <div className="mini-stepper-row">
              <button
                type="button"
                className="mini-step-btn"
                aria-label="경사도 0.5% 감소"
                disabled={inclineVal === null || inclineVal <= 0}
                onClick={() => onStepIncline(-INCLINE_STEP)}
              >
                −
              </button>
              <span
                className={`mini-metric-val ${inclineVal === null ? "empty" : ""} ${
                  isHighIncline ? "high-intensity" : ""
                }`}
              >
                {inclineVal !== null ? inclineVal : "-"}
              </span>
              <button
                type="button"
                className="mini-step-btn"
                aria-label="경사도 0.5% 증가"
                disabled={inclineVal !== null && inclineVal >= 30}
                onClick={() => onStepIncline(INCLINE_STEP)}
              >
                +
              </button>
            </div>
          </div>

          <div className="mini-metric-card">
            <span className="mini-metric-label">속도 (km/h)</span>
            <div className="mini-stepper-row">
              <button
                type="button"
                className="mini-step-btn"
                aria-label="속도 0.5km/h 감소"
                disabled={speedVal === null || speedVal <= 0}
                onClick={() => onStepSpeed(-SPEED_STEP)}
              >
                −
              </button>
              <span className={`mini-metric-val ${speedVal === null ? "empty" : ""}`}>
                {speedVal !== null ? speedVal : "-"}
              </span>
              <button
                type="button"
                className="mini-step-btn"
                aria-label="속도 0.5km/h 증가"
                disabled={speedVal !== null && speedVal >= 30}
                onClick={() => onStepSpeed(SPEED_STEP)}
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="mini-col-center mini-cardio-center">
          <span className="mini-cardio-clock-label">남은 시간</span>
          <div
            className={`mini-time mini-cardio-time ${isCountdownWarn ? "countdown-warn" : ""}`}
          >
            {formatMs(remainingMs)}
          </div>
          <span className={`mini-sub-label mini-status-label ${statusClass}`}>
            {statusText}
          </span>
        </div>

        <div className="mini-col-controls">
          <button
            className="mini-ctrl-btn start"
            type="button"
            disabled={running}
            onClick={onStart}
          >
            {startLabel}
          </button>
          <button
            className="mini-ctrl-btn pause"
            type="button"
            disabled={!running}
            onClick={onPause}
          >
            ⏸ 정지
          </button>
        </div>
      </div>
    </div>
  );
}
