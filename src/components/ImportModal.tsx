import type { ParsedBackupData } from "../types/workout";

interface ImportModalProps {
  data: ParsedBackupData | null;
  importing: boolean;
  onMerge: () => void;
  onOverwrite: () => void;
  onCancel: () => void;
}

export function ImportModal({
  data,
  importing,
  onMerge,
  onOverwrite,
  onCancel
}: ImportModalProps) {
  if (!data) return null;

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="importModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !importing) onCancel();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <span id="importModalTitle" className="modal-title">
            백업 파일 복원
          </span>
          <button
            className="modal-close-btn"
            type="button"
            aria-label="닫기"
            disabled={importing}
            onClick={onCancel}
          >
            ✕
          </button>
        </div>

        <div className="modal-summary-box">
          <div>파일에서 아래 데이터를 찾았어요.</div>
          <div>
            • 운동 일지: <strong>{data.logs.length}건</strong>
          </div>
          <div>
            • 루틴 설정: <strong>{data.routines.length}개</strong>
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "4px" }}>
            병합을 선택하면 기존 클라우드 기록을 유지하면서 새로운 항목만 추가합니다.
          </div>
        </div>

        <div className="modal-actions stacked">
          <button
            className="modal-btn primary"
            type="button"
            disabled={importing}
            onClick={onMerge}
          >
            {importing ? "복원 중..." : "기존 데이터에 병합 (추천)"}
          </button>
          <button
            className="modal-btn danger"
            type="button"
            disabled={importing}
            onClick={onOverwrite}
          >
            기존 데이터 덮어쓰기
          </button>
          <button
            className="modal-btn"
            type="button"
            disabled={importing}
            onClick={onCancel}
          >
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
