import { useEffect, useState } from "react";
import { clamp, formatMs, generateRoutineId, getRoutineTotalMs } from "../lib/format";
import type { Routine, RoutineBlock } from "../types/workout";

interface RoutineModalProps {
  open: boolean;
  mode: "create" | "edit";
  routine: Routine;
  routinesCount: number;
  onClose: () => void;
  onSave: (routine: Routine, isNew: boolean) => Promise<void>;
  onDelete: (routine: Routine) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

const DEFAULT_NEW_BLOCKS: RoutineBlock[] = [
  { level: 5, minutes: 2, seconds: 0 },
  { level: 10, minutes: 1, seconds: 0 },
  { level: 6, minutes: 2, seconds: 0 }
];

export function RoutineModal({
  open,
  mode,
  routine,
  routinesCount,
  onClose,
  onSave,
  onDelete,
  onNotify
}: RoutineModalProps) {
  const [name, setName] = useState("");
  const [blocks, setBlocks] = useState<RoutineBlock[]>(DEFAULT_NEW_BLOCKS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSaving(false);
    if (mode === "create") {
      setName(`새 루틴 ${routinesCount + 1}`);
      setBlocks(DEFAULT_NEW_BLOCKS.map((b) => ({ ...b })));
    } else {
      setName(routine.name);
      setBlocks(routine.blocks.map((b) => ({ ...b })));
    }
  }, [open, mode, routine, routinesCount]);

  if (!open) return null;

  const moveBlock = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
      return next;
    });
  };

  const removeBlock = (idx: number) => {
    if (blocks.length <= 1) return;
    setBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  const stepLevel = (idx: number, delta: -1 | 1) => {
    setBlocks((prev) =>
      prev.map((b, i) =>
        i === idx ? { ...b, level: clamp(b.level + delta, 1, 20) } : b
      )
    );
  };

  const updateBlockField = (
    idx: number,
    field: "level" | "minutes" | "seconds",
    rawValue: string
  ) => {
    let val = parseInt(rawValue, 10);
    if (Number.isNaN(val)) val = 0;

    setBlocks((prev) =>
      prev.map((b, i) => {
        if (i !== idx) return b;
        const next = { ...b };
        if (field === "level") next.level = clamp(val, 1, 20);
        if (field === "minutes") next.minutes = clamp(val, 0, 99);
        if (field === "seconds") next.seconds = clamp(val, 0, 59);
        if (next.minutes === 0 && next.seconds === 0) {
          next.seconds = 10;
          onNotify("최소 1초 이상이어야 해서 10초로 설정했어요");
        }
        return next;
      })
    );
  };

  const addBlock = () => {
    const last = blocks[blocks.length - 1] || { level: 5, minutes: 1, seconds: 0 };
    setBlocks((prev) => [...prev, { ...last }]);
  };

  const handleSaveClick = async () => {
    const cleanName = name.trim() || "나만의 루틴";
    const nowIso = new Date().toISOString();
    const target: Routine =
      mode === "create"
        ? {
            id: generateRoutineId(),
            name: cleanName,
            blocks: blocks.map((b) => ({ ...b })),
            order: routinesCount,
            updatedAt: nowIso
          }
        : {
            ...routine,
            name: cleanName,
            blocks: blocks.map((b) => ({ ...b })),
            updatedAt: nowIso
          };

    setSaving(true);
    try {
      await onSave(target, mode === "create");
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    setSaving(true);
    try {
      const deleted = await onDelete(routine);
      if (deleted) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const totalMs = getRoutineTotalMs(blocks);

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="routineModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-panel routine-modal-panel">
        <div className="modal-header">
          <span id="routineModalTitle" className="modal-title">
            {mode === "create" ? "새 루틴 추가" : "루틴 수정"}
          </span>
          <button
            className="modal-close-btn"
            type="button"
            aria-label="닫기"
            disabled={saving}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="modal-field">
          <label htmlFor="routineNameInput">루틴 이름</label>
          <input
            id="routineNameInput"
            className="input-text"
            type="text"
            placeholder="예: 고강도 20분 인터벌"
            maxLength={25}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="routine-modal-summary">
          총 <strong>{blocks.length}</strong>개 구간 · 전체{" "}
          <strong>{formatMs(totalMs)}</strong>
        </div>

        <div className="block-list routine-modal-blocks">
          {blocks.map((block, idx) => (
            <div key={idx} className="block-item">
              <div className="block-top">
                <span className="block-index">구간 {idx + 1}</span>
                <div className="block-tools">
                  <button
                    className="mini-btn"
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveBlock(idx, -1)}
                  >
                    ▲
                  </button>
                  <button
                    className="mini-btn"
                    type="button"
                    disabled={idx === blocks.length - 1}
                    onClick={() => moveBlock(idx, 1)}
                  >
                    ▼
                  </button>
                  <button
                    className="mini-btn del"
                    type="button"
                    disabled={blocks.length <= 1}
                    onClick={() => removeBlock(idx)}
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="block-inputs">
                <div className="field-group">
                  <span>레벨 (1-20)</span>
                  <div className="stepper">
                    <button type="button" onClick={() => stepLevel(idx, -1)}>
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={block.level}
                      onChange={(e) => updateBlockField(idx, "level", e.target.value)}
                    />
                    <button type="button" onClick={() => stepLevel(idx, 1)}>
                      +
                    </button>
                  </div>
                </div>

                <div className="field-group">
                  <span>시간 (분 / 초)</span>
                  <div className="time-inputs">
                    <div className="time-box">
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={block.minutes}
                        onChange={(e) => updateBlockField(idx, "minutes", e.target.value)}
                      />
                      <em>분</em>
                    </div>
                    <div className="time-box">
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={block.seconds}
                        onChange={(e) => updateBlockField(idx, "seconds", e.target.value)}
                      />
                      <em>초</em>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <button className="add-block-btn" type="button" onClick={addBlock}>
          + 구간 추가
        </button>

        <div className="routine-modal-footer">
          {mode === "edit" && routinesCount > 1 ? (
            <button
              className="small-btn danger"
              type="button"
              disabled={saving}
              onClick={() => void handleDeleteClick()}
            >
              삭제
            </button>
          ) : (
            <span />
          )}
          <div className="routine-modal-right-actions">
            <button
              className="modal-btn"
              type="button"
              disabled={saving}
              onClick={onClose}
            >
              취소
            </button>
            <button
              className="modal-btn primary"
              type="button"
              disabled={saving}
              onClick={() => void handleSaveClick()}
            >
              {saving ? "저장 중..." : "저장"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
