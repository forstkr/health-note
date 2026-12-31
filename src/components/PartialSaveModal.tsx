import { formatDurationKo } from "../lib/format";
import type { WorkoutLog } from "../types/workout";
import { ModalDialog } from "./ModalDialog";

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
  return (
    <ModalDialog
      open={Boolean(draft)}
      ariaLabelledBy="partialModalTitle"
      panelClassName="modal-panel"
      onClose={onCancel}
    >
      {draft && (
        <>
          <div className="modal-header">
            <h1 id="partialModalTitle" className="modal-title">
              중간 운동 기록을 저장할까요?
            </h1>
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
            <button className="modal-btn" type="button" onClick={onCancel} autoFocus>
              취소
            </button>
          </div>
        </>
      )}
    </ModalDialog>
  );
}
