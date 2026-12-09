import { clamp, formatMs, getBlockMs, getRoutineTotalMs } from "../lib/format";
import type { Routine, TimerStatus } from "../types/workout";
import { MiniDashboard } from "./MiniDashboard";

interface TimerViewProps {
  routines: Routine[];
  activeRoutine: Routine;
  timerStatus: TimerStatus;
  currentBlockIndex: number;
  blockRemainingMs: number;
  sessionElapsedMs: number;
  sessionLogged: boolean;
  lastSavedLogId: string | null;
  soundEnabled: boolean;
  onSelectRoutine: (routineId: string) => void;
  onOpenCreateRoutine: () => void;
  onOpenEditRoutine: () => void;
  onDeleteRoutine: () => void;
  onToggleSound: () => void;
  onExitMini: () => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onSavePartialNow: () => void;
  onViewSavedLog: () => void;
}

export function TimerView({
  routines,
  activeRoutine,
  timerStatus,
  currentBlockIndex,
  blockRemainingMs,
  sessionElapsedMs,
  sessionLogged,
  lastSavedLogId,
  soundEnabled,
  onSelectRoutine,
  onOpenCreateRoutine,
  onOpenEditRoutine,
  onDeleteRoutine,
  onToggleSound,
  onExitMini,
  onStart,
  onPause,
  onReset,
  onSavePartialNow,
  onViewSavedLog
}: TimerViewProps) {
  const blocks = activeRoutine.blocks;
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

  let nextStr = "마지막 구간입니다";
  if (timerStatus === "completed") {
    nextStr = "모든 구간을 마쳤어요";
  } else if (currentBlockIndex < blocks.length - 1) {
    const nextBlock = blocks[currentBlockIndex + 1];
    nextStr = `LV ${nextBlock.level} (${formatMs(getBlockMs(nextBlock))})`;
  }

  const totalMs = getRoutineTotalMs(blocks);
  let remainingTotalMs = blockRemainingMs;
  for (let i = currentBlockIndex + 1; i < blocks.length; i++) {
    remainingTotalMs += getBlockMs(blocks[i]);
  }
  const progressPct =
    totalMs > 0 ? clamp(((totalMs - remainingTotalMs) / totalMs) * 100, 0, 100) : 0;

  const partialPct =
    totalMs > 0 ? clamp(Math.round((sessionElapsedMs / totalMs) * 100), 1, 99) : 0;
  const showPartialBtn =
    timerStatus === "paused" && !sessionLogged && sessionElapsedMs >= 1000;
  const showAutoSavedBanner = timerStatus === "completed" && Boolean(lastSavedLogId);

  const startBtnText =
    timerStatus === "paused" ? "계속" : timerStatus === "completed" ? "다시 시작" : "시작";

  const hasRoutineOption = routines.some((r) => r.id === activeRoutine.id);
  const isRoutineLocked = timerStatus === "running" || timerStatus === "paused";
  const canDeleteRoutine = !isRoutineLocked && routines.length > 1;

  return (
    <section className="view active">
      <div className="normal-dashboard">
        <div className="card routine-select-card">
          <div className="routine-select-top">
            <label htmlFor="routineSelect">선택 루틴</label>
            <div className="routine-row-btns">
              <button
                type="button"
                className="routine-icon-btn"
                disabled={isRoutineLocked}
                onClick={onOpenEditRoutine}
                title="현재 루틴 수정"
              >
                편집
              </button>
              <button
                type="button"
                className="routine-icon-btn danger"
                disabled={!canDeleteRoutine}
                onClick={onDeleteRoutine}
                title={
                  routines.length <= 1
                    ? "최소 1개의 루틴은 남아 있어야 해요"
                    : "현재 루틴 삭제"
                }
              >
                삭제
              </button>
              <button
                type="button"
                className="routine-icon-btn primary"
                disabled={isRoutineLocked}
                onClick={onOpenCreateRoutine}
                title="새 루틴 추가"
              >
                + 추가
              </button>
            </div>
          </div>
          <select
            id="routineSelect"
            className="select-box"
            value={activeRoutine.id}
            disabled={isRoutineLocked}
            onChange={(e) => onSelectRoutine(e.target.value)}
          >
            {!hasRoutineOption && (
              <option value={activeRoutine.id}>{activeRoutine.name}</option>
            )}
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="card progress-card">
          <div className="progress-meta">
            <span>
              구간 {currentBlockIndex + 1} / {blocks.length}
            </span>
            <span className="total-remaining">전체 남은 시간 {formatMs(remainingTotalMs)}</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPct.toFixed(1)}%` }} />
          </div>
        </div>

        <div className={`card hero-card ${isCountdownWarn ? "countdown-warn" : ""}`}>
          <button
            className="hero-reset-btn"
            type="button"
            disabled={timerStatus === "idle"}
            onClick={onReset}
            title="타이머 초기화"
          >
            ↺ 리셋
          </button>

          <div className={`status-badge ${statusClass}`}>{statusText}</div>

          <div className="level-box">
            <span className="level-label">현재 레벨</span>
            <div className={`current-level ${isHighIntensity ? "high-intensity" : ""}`}>
              LV {currentBlock.level}
            </div>
          </div>

          <div className={`segment-time ${isCountdownWarn ? "countdown-warn" : ""}`}>
            {formatMs(blockRemainingMs)}
          </div>

          <div className="next-preview">
            <span className="next-preview-label">다음 구간</span>
            <span className="next-preview-value">{nextStr}</span>
          </div>
        </div>

        {(showPartialBtn || showAutoSavedBanner) && (
          <div className="session-action-bar show">
            {showPartialBtn ? (
              <button
                type="button"
                className="partial-save-btn"
                onClick={onSavePartialNow}
              >
                지금까지 기록 저장 ({formatMs(sessionElapsedMs)} · {partialPct}%)
              </button>
            ) : (
              <div className="auto-saved-banner">
                <span>운동 일지에 자동 기록되었어요</span>
                <button type="button" onClick={onViewSavedLog}>
                  메모 추가 / 보기
                </button>
              </div>
            )}
          </div>
        )}

        <div className="controls">
          <button
            className="ctrl-btn btn-start"
            type="button"
            disabled={timerStatus === "running"}
            onClick={onStart}
          >
            {startBtnText}
          </button>
          <button
            className="ctrl-btn btn-pause"
            type="button"
            disabled={timerStatus !== "running"}
            onClick={onPause}
          >
            일시정지
          </button>
        </div>
      </div>

      <MiniDashboard
        routine={activeRoutine}
        timerStatus={timerStatus}
        currentBlockIndex={currentBlockIndex}
        blockRemainingMs={blockRemainingMs}
        soundEnabled={soundEnabled}
        onToggleSound={onToggleSound}
        onExitMini={onExitMini}
        onStart={onStart}
        onPause={onPause}
        onReset={onReset}
      />
    </section>
  );
}
