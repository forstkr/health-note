import { clamp, formatMs, getBlockMs, getRoutineTotalMs } from "../lib/format";
import type { Routine, TimerStatus } from "../types/workout";

interface MiniDashboardProps {
  routine: Routine;
  timerStatus: TimerStatus;
  currentBlockIndex: number;
  blockRemainingMs: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onExitMini: () => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
}

export function MiniDashboard({
  routine,
  timerStatus,
  currentBlockIndex,
  blockRemainingMs,
  soundEnabled,
  onToggleSound,
  onExitMini,
  onStart,
  onPause,
  onReset
}: MiniDashboardProps) {
  const blocks = routine.blocks;
  const currentBlock = blocks[currentBlockIndex] || { level: 1, minutes: 1, seconds: 0 };

  const secLeft = Math.ceil(blockRemainingMs / 1000);
  const isCountdownWarn = timerStatus === "running" && secLeft >= 1 && secLeft <= 3;
  const isHighIntensity = currentBlock.level >= 12;

  let statusText = "대기 중";
  let statusClass = "";
  if (timerStatus === "running") {
    statusText = "운동 진행 중";
    statusClass = "running";
  } else if (timerStatus === "paused") {
    statusText = "일시정지됨";
    statusClass = "paused";
  } else if (timerStatus === "completed") {
    statusText = "운동 완료!";
    statusClass = "completed";
  }

  let nextBadgeText = "마지막 구간";
  let nextBadgeClass = "mini-next-badge done";
  if (timerStatus === "completed") {
    nextBadgeText = "운동 완료!";
    nextBadgeClass = "mini-next-badge done";
  } else if (currentBlockIndex < blocks.length - 1) {
    const nextBlock = blocks[currentBlockIndex + 1];
    nextBadgeText = `다음 ▶ LV ${nextBlock.level} (${formatMs(getBlockMs(nextBlock))})`;
    nextBadgeClass =
      nextBlock.level >= 12 ? "mini-next-badge high-intensity" : "mini-next-badge";
  }

  const totalMs = getRoutineTotalMs(blocks);
  let remainingTotalMs = blockRemainingMs;
  for (let i = currentBlockIndex + 1; i < blocks.length; i++) {
    remainingTotalMs += getBlockMs(blocks[i]);
  }
  const progressPct =
    totalMs > 0 ? clamp(((totalMs - remainingTotalMs) / totalMs) * 100, 0, 100) : 0;

  const startLabel =
    timerStatus === "paused" ? "▶ 계속" : timerStatus === "completed" ? "▶ 다시" : "▶ 시작";

  return (
    <div className={`mini-dashboard ${isCountdownWarn ? "countdown-warn" : ""}`}>
      <div className="mini-progress-track">
        <div className="mini-progress-fill" style={{ width: `${progressPct.toFixed(1)}%` }} />
      </div>

      <div className="mini-routine-strip" title={routine.name}>
        <span className="mini-routine-name">{routine.name}</span>
      </div>

      <div className="mini-top-bar">
        <div className="mini-top-left">
          <button
            className="mini-reset-chip"
            type="button"
            disabled={timerStatus === "idle"}
            onClick={onReset}
            title="타이머 리셋"
          >
            ↺ 리셋
          </button>
          <div className="mini-info-line">
            <span>
              구간 {currentBlockIndex + 1}/{blocks.length}
            </span>
            <span className="sep">·</span>
            <span className="mini-total">총 {formatMs(remainingTotalMs)}</span>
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

      <div className="mini-main">
        <div className="mini-col-center">
          <span className="mini-level-label">현재 레벨</span>
          <div className={`mini-level ${isHighIntensity ? "high-intensity" : ""}`}>
            LV {currentBlock.level}
          </div>
        </div>

        <div className="mini-col-center">
          <div className={nextBadgeClass}>{nextBadgeText}</div>
          <div className={`mini-time ${isCountdownWarn ? "countdown-warn" : ""}`}>
            {formatMs(blockRemainingMs)}
          </div>
          <span className={`mini-sub-label mini-status-label ${statusClass}`}>
            {statusText}
          </span>
        </div>

        <div className="mini-col-controls">
          <button
            className="mini-ctrl-btn start"
            type="button"
            disabled={timerStatus === "running"}
            onClick={onStart}
          >
            {startLabel}
          </button>
          <button
            className="mini-ctrl-btn pause"
            type="button"
            disabled={timerStatus !== "running"}
            onClick={onPause}
          >
            ⏸ 정지
          </button>
        </div>
      </div>
    </div>
  );
}
