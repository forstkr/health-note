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
    statusText = "진행 중";
    statusClass = "running";
  } else if (status === "paused") {
    statusText = "일시정지";
    statusClass = "paused";
  } else if (status === "completed") {
    statusText = "유산소 완료";
    statusClass = "completed";
  }

  const progressRatio =
    status === "completed"
      ? 1
      : plannedMs > 0
        ? clamp((plannedMs - remainingMs) / plannedMs, 0, 1)
        : 0;

  const startLabel =
    status === "paused" ? "계속" : status === "completed" ? "다시" : "시작";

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
          style={{ transform: `scaleX(${progressRatio.toFixed(4)})` }}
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
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>리셋</span>
          </button>
          <div className="mini-target-control" role="group" aria-label="목표 시간 설정">
            <button
              type="button"
              className="mini-target-btn"
              aria-label="목표 시간 1분 감소"
              disabled={plannedMinutes <= 1}
              onClick={() => stepTargetMinutes(-TARGET_MIN_STEP)}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M5 12h14" />
              </svg>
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
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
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
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                </svg>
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
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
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
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                </svg>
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
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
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
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M6 4.75a.75.75 0 0 1 1.14-.64l12 7.25a.75.75 0 0 1 0 1.28l-12 7.25A.75.75 0 0 1 6 19.25V4.75Z" />
            </svg>
            <span>{startLabel}</span>
          </button>
          <button
            className="mini-ctrl-btn pause"
            type="button"
            disabled={!running}
            onClick={onPause}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
            <span>정지</span>
          </button>
        </div>
      </div>
    </div>
  );
}
