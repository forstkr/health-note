import { useEffect, useRef, useState, type FocusEvent } from "react";
import {
  clamp,
  formatMs,
  generateRoutineId,
  parseClampedInt,
  sanitizeIntegerInput
} from "../lib/format";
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

interface DraftRoutineBlock {
  id: string;
  level: string;
  minutes: string;
  seconds: string;
}

const DEFAULT_NEW_BLOCKS: RoutineBlock[] = [
  { level: 5, minutes: 2, seconds: 0 },
  { level: 10, minutes: 1, seconds: 0 },
  { level: 6, minutes: 2, seconds: 0 }
];

let draftBlockSeq = 0;
function nextDraftBlockId(): string {
  draftBlockSeq += 1;
  return `rblk_${Date.now()}_${draftBlockSeq}`;
}

function toDraftBlock(b: RoutineBlock): DraftRoutineBlock {
  return {
    id: nextDraftBlockId(),
    level: String(b.level),
    minutes: String(b.minutes),
    seconds: String(b.seconds)
  };
}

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
  const [blocks, setBlocks] = useState<DraftRoutineBlock[]>(() =>
    DEFAULT_NEW_BLOCKS.map(toDraftBlock)
  );
  const [saving, setSaving] = useState(false);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    setSaving(false);
    if (mode === "create") {
      setName(`새 루틴 ${routinesCount + 1}`);
      setBlocks(DEFAULT_NEW_BLOCKS.map(toDraftBlock));
    } else {
      setName(routine.name);
      setBlocks(routine.blocks.map(toDraftBlock));
    }
  }, [open, mode, routine, routinesCount]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, saving, onClose]);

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
      prev.map((b, i) => {
        if (i !== idx) return b;
        const curr = parseClampedInt(b.level, 1, 20, 1);
        return { ...b, level: String(clamp(curr + delta, 1, 20)) };
      })
    );
  };

  const updateBlockField = (
    idx: number,
    field: "level" | "minutes" | "seconds",
    rawValue: string
  ) => {
    const sanitized = sanitizeIntegerInput(rawValue);
    setBlocks((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, [field]: sanitized } : b))
    );
  };

  const commitBlockField = (idx: number, field: "level" | "minutes" | "seconds") => {
    setBlocks((prev) =>
      prev.map((b, i) => {
        if (i !== idx) return b;
        if (field === "level") {
          return { ...b, level: String(parseClampedInt(b.level, 1, 20, 1)) };
        }
        if (field === "minutes") {
          return { ...b, minutes: String(parseClampedInt(b.minutes, 0, 99, 0)) };
        }
        return { ...b, seconds: String(parseClampedInt(b.seconds, 0, 59, 0)) };
      })
    );
  };

  const handleTimePairBlur = (idx: number, e: FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    const block = blocks[idx];
    if (!block) return;
    const mins = parseClampedInt(block.minutes, 0, 99, 0);
    const secs = parseClampedInt(block.seconds, 0, 59, 0);
    if (mins === 0 && secs === 0) {
      setBlocks((prev) =>
        prev.map((b, i) => (i === idx ? { ...b, minutes: "0", seconds: "10" } : b))
      );
      onNotify("최소 1초 이상이어야 해서 10초로 설정했어요");
    }
  };

  const addBlock = () => {
    const last = blocks[blocks.length - 1];
    const nextBlock: RoutineBlock = last
      ? (() => {
          const level = parseClampedInt(last.level, 1, 20, 5);
          const minutes = parseClampedInt(last.minutes, 0, 99, 1);
          let seconds = parseClampedInt(last.seconds, 0, 59, 0);
          if (minutes === 0 && seconds === 0) seconds = 10;
          return { level, minutes, seconds };
        })()
      : { level: 5, minutes: 1, seconds: 0 };
    setBlocks((prev) => [...prev, toDraftBlock(nextBlock)]);
  };

  const handleSaveClick = async () => {
    const cleanName = name.trim() || "나만의 루틴";
    const normalizedBlocks: RoutineBlock[] = blocks.map((b) => {
      const level = parseClampedInt(b.level, 1, 20, 1);
      const minutes = parseClampedInt(b.minutes, 0, 99, 0);
      let seconds = parseClampedInt(b.seconds, 0, 59, 0);
      if (minutes === 0 && seconds === 0) {
        seconds = 10;
      }
      return { level, minutes, seconds };
    });

    const nowIso = new Date().toISOString();
    const target: Routine =
      mode === "create"
        ? {
            id: generateRoutineId(),
            name: cleanName,
            blocks: normalizedBlocks,
            order: routinesCount,
            updatedAt: nowIso
          }
        : {
            ...routine,
            name: cleanName,
            blocks: normalizedBlocks,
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

  const totalMs = blocks.reduce((sum, b) => {
    const mins = parseClampedInt(b.minutes, 0, 99, 0);
    const secs = parseClampedInt(b.seconds, 0, 59, 0);
    return sum + (mins * 60 + secs) * 1000;
  }, 0);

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
            <div key={block.id} className="block-item">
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
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={2}
                      placeholder="1"
                      value={block.level}
                      onChange={(e) => updateBlockField(idx, "level", e.target.value)}
                      onBlur={() => commitBlockField(idx, "level")}
                    />
                    <button type="button" onClick={() => stepLevel(idx, 1)}>
                      +
                    </button>
                  </div>
                </div>

                <div className="field-group">
                  <span>시간 (분 / 초)</span>
                  <div
                    className="time-inputs"
                    onBlur={(e) => handleTimePairBlur(idx, e)}
                  >
                    <div className="time-box">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={2}
                        placeholder="0"
                        value={block.minutes}
                        onChange={(e) => updateBlockField(idx, "minutes", e.target.value)}
                        onBlur={() => commitBlockField(idx, "minutes")}
                      />
                      <em>분</em>
                    </div>
                    <div className="time-box">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={2}
                        placeholder="0"
                        value={block.seconds}
                        onChange={(e) => updateBlockField(idx, "seconds", e.target.value)}
                        onBlur={() => commitBlockField(idx, "seconds")}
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
