import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_MAP } from "../constants/categories";
import {
  clamp,
  generateLogId,
  getRoutineLevelStats,
  getRoutineTotalMs,
  normalizeLog,
  toLocalDateStr
} from "../lib/format";
import type { Routine, WorkoutCategoryId, WorkoutLog } from "../types/workout";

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
  const [avgLevel, setAvgLevel] = useState("");
  const [maxLevel, setMaxLevel] = useState("");
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingLog) {
      setCategory(editingLog.category);
      setTitle(editingLog.title);
      setDate(editingLog.date);
      const totalSec = Math.max(1, Math.round(editingLog.durationSec || 0));
      setMinutes(String(Math.floor(totalSec / 60)));
      setSeconds(String(totalSec % 60));
      setAvgLevel(editingLog.avgLevel != null ? String(editingLog.avgLevel) : "");
      setMaxLevel(editingLog.maxLevel != null ? String(editingLog.maxLevel) : "");
      setMemo(editingLog.memo || "");
    } else {
      setCategory(defaultCategory);
      setTitle("");
      setDate(defaultDate);
      setMinutes("30");
      setSeconds("0");
      setAvgLevel("");
      setMaxLevel("");
      setMemo("");
    }
    setSaving(false);
  }, [open, editingLog, defaultDate, defaultCategory]);

  if (!open) return null;

  const isStair = category === "stair";
  const titlePlaceholder = isStair
    ? "예: 심으뜸 20분 빌드업, 천국의계단 자유"
    : category === "running"
      ? "예: 한강 5km 러닝, 러닝머신 인터벌"
      : category === "weight"
        ? "예: 하체 웨이트, 등/이두 루틴"
        : "운동 이름을 입력하세요";

  const applyRoutineQuickPick = (routine: Routine) => {
    const totalSec = Math.round(getRoutineTotalMs(routine.blocks) / 1000);
    const stats = getRoutineLevelStats(routine.blocks);
    setTitle(routine.name);
    setMinutes(String(Math.floor(totalSec / 60)));
    setSeconds(String(totalSec % 60));
    setAvgLevel(stats.avgLevel != null ? String(stats.avgLevel) : "");
    setMaxLevel(stats.maxLevel != null ? String(stats.maxLevel) : "");
  };

  const handleSubmit = async () => {
    const mins = clamp(parseInt(minutes, 10) || 0, 0, 600);
    const secs = clamp(parseInt(seconds, 10) || 0, 0, 59);
    const durationSec = mins * 60 + secs;
    if (durationSec < 1) {
      onNotify("운동 시간을 1초 이상 입력해 주세요");
      return;
    }

    const catMeta = CATEGORY_MAP[category] || CATEGORY_MAP.etc;
    const cleanTitle = title.trim() || catMeta.label;
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? date
      : toLocalDateStr(new Date());

    let parsedAvg: number | null = null;
    let parsedMax: number | null = null;
    if (isStair) {
      const avgNum = parseFloat(avgLevel);
      const maxNum = parseInt(maxLevel, 10);
      if (!Number.isNaN(avgNum) && avgNum >= 1 && avgNum <= 20) {
        parsedAvg = Math.round(avgNum * 10) / 10;
      }
      if (!Number.isNaN(maxNum) && maxNum >= 1 && maxNum <= 20) {
        parsedMax = maxNum;
      }
    }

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
            memo: memo.trim().slice(0, 300),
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
            routineId: null,
            memo: memo.trim().slice(0, 300),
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
        if (e.target === e.currentTarget) onClose();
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
            maxLength={40}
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
                  type="number"
                  min={0}
                  max={600}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
                <em>분</em>
              </div>
              <div className="time-box">
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={seconds}
                  onChange={(e) => setSeconds(e.target.value)}
                />
                <em>초</em>
              </div>
            </div>
          </div>
        </div>

        {isStair && (
          <div className="modal-two-col">
            <div className="modal-field">
              <label htmlFor="logAvgLevelInput">평균 레벨 (선택)</label>
              <input
                id="logAvgLevelInput"
                className="input-text"
                type="number"
                min={1}
                max={20}
                step={0.1}
                placeholder="예: 7.5"
                value={avgLevel}
                onChange={(e) => setAvgLevel(e.target.value)}
              />
            </div>
            <div className="modal-field">
              <label htmlFor="logMaxLevelInput">최고 레벨 (선택)</label>
              <input
                id="logMaxLevelInput"
                className="input-text"
                type="number"
                min={1}
                max={20}
                step={1}
                placeholder="예: 12"
                value={maxLevel}
                onChange={(e) => setMaxLevel(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="modal-field">
          <label htmlFor="logMemoInput">메모 (선택)</label>
          <textarea
            id="logMemoInput"
            className="textarea-input"
            placeholder="운동 강도, 세트 수, 페이스, 컨디션 등을 자유롭게 기록하세요"
            maxLength={300}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />
        </div>

        <div className="modal-actions">
          <button className="modal-btn" type="button" onClick={onClose}>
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
