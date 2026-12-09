import { formatDurationKo } from "../lib/format";
import type { WorkoutLog } from "../types/workout";

interface PartialSaveModalProps {
  draft: WorkoutLog | null;
  onSaveAndReset: () => void;
  onDiscardAndReset: () => void;
  onCancel: () => void;
}

export function PartialSaveModal({
  draft,
  onSaveAndReset,
  onDiscardAndReset,
  onCancel
}: PartialSaveModalProps) {
  if (!draft) return null;

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="partialModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <span id="partialModalTitle" className="modal-title">
            중간 운동 기록을 저장할까요?
          </span>
          <button
            className="modal-close-btn"
            type="button"
            aria-label="닫기"
            onClick={onCancel}
          >
            ✕
          </button>
        </div>

        <div className="modal-summary-box">
          <div>
            <strong>{draft.title}</strong>
          </div>
          <div>
            진행 시간: <strong>{formatDurationKo(draft.durationSec)}</strong> (완료율{" "}
            {draft.completionRate ?? 0}%)
          </div>
          <div>
            평균 LV {draft.avgLevel ?? "-"} · 최고 LV {draft.maxLevel ?? "-"}
          </div>
        </div>

        <div className="modal-actions stacked">
          <button className="modal-btn primary" type="button" onClick={onSaveAndReset}>
            기록 저장 후 초기화
          </button>
          <button className="modal-btn danger" type="button" onClick={onDiscardAndReset}>
            저장 안 하고 초기화
          </button>
          <button className="modal-btn" type="button" onClick={onCancel}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
