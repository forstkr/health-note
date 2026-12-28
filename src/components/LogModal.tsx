import { useEffect, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_MAP } from "../constants/categories";
import {
  buildExecutedLevelSegments,
  generateLogId,
  getLevelSegmentsStats,
  getRoutineTotalMs,
  normalizeLog,
  parseClampedInt,
  parseLevelSequenceInput,
  resolveLogLevelSegments,
  sanitizeIntegerInput,
  toLocalDateStr
} from "../lib/format";
import type {
  Routine,
  WorkoutCategoryId,
  WorkoutLevelSegment,
  WorkoutLog
} from "../types/workout";

interface LogModalProps {
  open: boolean;
  editingLog: WorkoutLog | null;
  defaultDate: string;
  defaultCategory: WorkoutCategoryId;
  routines: Routine[];
  onClose: () => void;
  onSave: (log: WorkoutLog, isEdit: boolean) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function LogModal({
  open,
  editingLog,
  defaultDate,
  defaultCategory,
  routines,
  onClose,
  onSave,
  onNotify
}: LogModalProps) {
  const [category, setCategory] = useState<WorkoutCategoryId>(defaultCategory);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [minutes, setMinutes] = useState("30");
  const [seconds, setSeconds] = useState("0");
  const [levelSeqText, setLevelSeqText] = useState("");
  const [exactSegments, setExactSegments] = useState<WorkoutLevelSegment[] | null>(null);
  const [pickedRoutineId, setPickedRoutineId] = useState<string | null>(null);
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    if (editingLog) {
      setCategory(editingLog.category);
      setTitle(editingLog.title);
      setDate(editingLog.date);
      const totalSec = Math.max(1, Math.round(editingLog.durationSec || 0));
      setMinutes(String(Math.floor(totalSec / 60)));
      setSeconds(String(totalSec % 60));
      const resolved = resolveLogLevelSegments(editingLog, routines);
      if (resolved.length > 0) {
        setLevelSeqText(resolved.map((s) => s.level).join(", "));
        setExactSegments(resolved);
      } else {
        setLevelSeqText("");
        setExactSegments(null);
      }
      setPickedRoutineId(editingLog.category === "stair" ? editingLog.routineId : null);
      setMemo(editingLog.memo || "");
    } else {
      setCategory(defaultCategory);
      setTitle("");
      setDate(defaultDate);
      setMinutes("30");
      setSeconds("0");
      setLevelSeqText("");
      setExactSegments(null);
      setPickedRoutineId(null);
      setMemo("");
    }
    setSaving(false);
  }, [open, editingLog, defaultDate, defaultCategory, routines]);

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

  const isStair = category === "stair";
  const titlePlaceholder = isStair
    ? "예: 심으뜸 20분 빌드업, 천국의계단 자유"
    : "예: 하체 웨이트, 등/이두 루틴";

  const applyRoutineQuickPick = (routine: Routine) => {
    const totalSec = Math.round(getRoutineTotalMs(routine.blocks) / 1000);
    const segments = buildExecutedLevelSegments(routine.blocks, totalSec);
    setTitle(routine.name);
    setMinutes(String(Math.floor(totalSec / 60)));
    setSeconds(String(totalSec % 60));
    setLevelSeqText(segments.map((s) => s.level).join(", "));
    setExactSegments(segments);
    setPickedRoutineId(routine.id);
  };

  const handleSubmit = async () => {
    const mins = parseClampedInt(minutes, 0, 600, 0);
    const secs = parseClampedInt(seconds, 0, 59, 0);
    const durationSec = mins * 60 + secs;
    if (durationSec < 1) {
      onNotify("운동 시간을 1초 이상 입력해 주세요");
      return;
    }

    const catMeta = CATEGORY_MAP[category] || CATEGORY_MAP.stair;
    const cleanTitle = title.trim() || catMeta.label;
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? date
      : toLocalDateStr(new Date());

    let finalSegments: WorkoutLevelSegment[] = [];
    let parsedAvg: number | null = null;
    let parsedMax: number | null = null;

    if (isStair) {
      const exactText = exactSegments
        ? exactSegments.map((s) => s.level).join(", ")
        : "";
      if (exactSegments && levelSeqText.trim() === exactText) {
        finalSegments = exactSegments;
      } else if (levelSeqText.trim()) {
        finalSegments = parseLevelSequenceInput(levelSeqText, durationSec);
      }

      if (finalSegments.length > 0) {
        const stats = getLevelSegmentsStats(finalSegments);
        parsedAvg = stats.avgLevel;
        parsedMax = stats.maxLevel;
      } else if (editingLog && editingLog.category === "stair") {
        parsedAvg = editingLog.avgLevel;
        parsedMax = editingLog.maxLevel;
      }
    }

    const resolvedRoutineId = isStair
      ? pickedRoutineId
      : editingLog && editingLog.category === category
        ? editingLog.routineId
        : null;

    const nowIso = new Date().toISOString();
    const entry = normalizeLog(
      editingLog
        ? {
            ...editingLog,
            category,
            title: cleanTitle,
            date: cleanDate,
            durationSec,
            avgLevel: parsedAvg,
            maxLevel: parsedMax,
            routineId: resolvedRoutineId,
            levelSegments: isStair ? finalSegments : [],
            memo: memo.trim().slice(0, 400),
            updatedAt: nowIso
          }
        : {
            id: generateLogId(),
            date: cleanDate,
            completedAt: nowIso,
            category,
            title: cleanTitle,
            durationSec,
            plannedSec: null,
            completionRate: null,
            status: "manual",
            avgLevel: parsedAvg,
            maxLevel: parsedMax,
            routineId: resolvedRoutineId,
            levelSegments: isStair ? finalSegments : [],
            memo: memo.trim().slice(0, 400),
            updatedAt: nowIso
          }
    );

    if (!entry) return;
    setSaving(true);
    try {
      await onSave(entry, Boolean(editingLog));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <span id="logModalTitle" className="modal-title">
            {editingLog ? "운동 기록 수정" : "운동 기록 추가"}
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
          <label>운동 종류</label>
          <div className="cat-picker">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                className={`cat-pick-btn ${category === c.id ? "active" : ""}`}
                type="button"
                onClick={() => setCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-field">
          <label htmlFor="logTitleInput">운동 이름 / 루틴명</label>
          <input
            id="logTitleInput"
            className="input-text"
            type="text"
            placeholder={titlePlaceholder}
            maxLength={60}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          {isStair && !editingLog && routines.length > 0 && (
            <div className="routine-quick-picks">
              {routines.map((r) => (
                <button
                  key={r.id}
                  className="quick-pick-chip"
                  type="button"
                  onClick={() => applyRoutineQuickPick(r)}
                >
                  {r.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="modal-two-col">
          <div className="modal-field">
            <label htmlFor="logDateInput">운동 날짜</label>
            <input
              id="logDateInput"
              className="input-text"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="modal-field">
            <label>운동 시간</label>
            <div className="time-inputs">
              <div className="time-box">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={3}
                  placeholder="0"
                  value={minutes}
                  onChange={(e) => setMinutes(sanitizeIntegerInput(e.target.value))}
                  onBlur={() => setMinutes(String(parseClampedInt(minutes, 0, 600, 0)))}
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
                  value={seconds}
                  onChange={(e) => setSeconds(sanitizeIntegerInput(e.target.value))}
                  onBlur={() => setSeconds(String(parseClampedInt(seconds, 0, 59, 0)))}
                />
                <em>초</em>
              </div>
            </div>
          </div>
        </div>

        {isStair && (
          <div className="modal-field">
            <label htmlFor="logLevelSeqInput">운동한 레벨 순서 (선택 · 1~20)</label>
            <input
              id="logLevelSeqInput"
              className="input-text"
              type="text"
              placeholder="예: 6, 8, 10, 12, 8"
              maxLength={120}
              value={levelSeqText}
              onChange={(e) => {
                setLevelSeqText(e.target.value);
                setExactSegments(null);
              }}
            />
          </div>
        )}

        <div className="modal-field">
          <label htmlFor="logMemoInput">메모 (선택)</label>
          <textarea
            id="logMemoInput"
            className="textarea-input"
            placeholder="운동 강도, 세트 수, 페이스, 컨디션 등을 자유롭게 기록하세요"
            maxLength={400}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />
        </div>

        <div className="modal-actions">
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
            onClick={() => void handleSubmit()}
          >
            {saving ? "저장 중..." : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
