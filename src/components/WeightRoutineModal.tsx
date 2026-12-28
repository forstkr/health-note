import { useEffect, useRef, useState } from "react";
import {
  generateWeightExerciseId,
  generateWeightRoutineId
} from "../constants/weightPresets";
import {
  clamp,
  parseClampedInt,
  parseOptionalClampedDecimal,
  sanitizeDecimalInput,
  sanitizeIntegerInput
} from "../lib/format";
import type {
  WeightExercise,
  WeightExerciseUnit,
  WeightRoutine,
  WeightUnit
} from "../types/weight";

interface WeightRoutineModalProps {
  open: boolean;
  mode: "create" | "edit";
  routine: WeightRoutine;
  routinesCount: number;
  onClose: () => void;
  onSave: (routine: WeightRoutine, isNew: boolean) => Promise<void>;
  onDelete: (routine: WeightRoutine) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

interface DraftExercise {
  id: string;
  name: string;
  sets: string;
  targetReps: string;
  restSec: string;
  unit: WeightExerciseUnit;
  weightUnit: WeightUnit;
  lastSets?: WeightExercise["lastSets"];
}

function createBlankExercise(): DraftExercise {
  return {
    id: generateWeightExerciseId(),
    name: "",
    sets: "3",
    targetReps: "10-12회",
    restSec: "60",
    unit: "reps",
    weightUnit: "kg"
  };
}

export function WeightRoutineModal({
  open,
  mode,
  routine,
  routinesCount,
  onClose,
  onSave,
  onDelete,
  onNotify
}: WeightRoutineModalProps) {
  const [name, setName] = useState("");
  const [exercises, setExercises] = useState<DraftExercise[]>([]);
  const [cardioName, setCardioName] = useState("");
  const [cardioMinutes, setCardioMinutes] = useState("15");
  const [cardioIncline, setCardioIncline] = useState("");
  const [cardioSpeed, setCardioSpeed] = useState("");
  const [saving, setSaving] = useState(false);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    setSaving(false);
    if (mode === "create") {
      setName(`Day ${routinesCount + 1}: 새 웨이트 루틴`);
      setExercises([createBlankExercise()]);
      setCardioName("평지 빠른 걷기 / 일립티컬");
      setCardioMinutes("15");
      setCardioIncline("");
      setCardioSpeed("");
    } else {
      setName(routine.name);
      setExercises(
        routine.exercises.map((ex) => ({
          id: ex.id,
          name: ex.name,
          sets: String(ex.sets),
          targetReps: ex.targetReps,
          restSec: String(ex.restSec),
          unit: ex.unit,
          weightUnit: ex.weightUnit === "lb" ? "lb" : "kg",
          ...(ex.lastSets ? { lastSets: ex.lastSets } : {})
        }))
      );
      setCardioName(routine.cardio?.name ?? "");
      setCardioMinutes(routine.cardio ? String(routine.cardio.minutes) : "0");
      setCardioIncline(
        routine.cardio?.incline !== undefined && routine.cardio?.incline !== null
          ? String(routine.cardio.incline)
          : ""
      );
      setCardioSpeed(
        routine.cardio?.speed !== undefined && routine.cardio?.speed !== null
          ? String(routine.cardio.speed)
          : ""
      );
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

  const moveExercise = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= exercises.length) return;
    setExercises((prev) => {
      const next = [...prev];
      [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
      return next;
    });
  };

  const removeExercise = (idx: number) => {
    if (exercises.length <= 1) return;
    setExercises((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateExercise = <K extends keyof DraftExercise>(
    idx: number,
    key: K,
    value: DraftExercise[K]
  ) => {
    setExercises((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [key]: value } : item))
    );
  };

  const addExercise = () => {
    if (exercises.length >= 30) {
      onNotify("종목은 최대 30개까지 추가할 수 있어요");
      return;
    }
    setExercises((prev) => [...prev, createBlankExercise()]);
  };

  const handleSaveClick = async () => {
    const cleanName = name.trim().slice(0, 60);
    if (!cleanName) {
      onNotify("루틴 이름을 입력해 주세요");
      return;
    }

    const validExercises: WeightExercise[] = exercises
      .map((ex) => ({
        id: ex.id,
        name: ex.name.trim().slice(0, 50),
        sets: parseClampedInt(ex.sets, 1, 12, 3),
        targetReps:
          ex.targetReps.trim().slice(0, 24) || (ex.unit === "sec" ? "30초" : "10회"),
        restSec: parseClampedInt(ex.restSec, 10, 300, 60),
        unit: ex.unit,
        ...(ex.weightUnit === "lb" ? { weightUnit: "lb" as const } : {}),
        ...(ex.lastSets && ex.lastSets.length > 0 ? { lastSets: ex.lastSets } : {})
      }))
      .filter((ex) => ex.name.length > 0);

    if (validExercises.length === 0) {
      onNotify("최소 1개 이상의 운동 종목 이름을 입력해 주세요");
      return;
    }

    const parsedCardioMin = parseClampedInt(cardioMinutes, 0, 180, 0);
    const cleanCardioName = cardioName.trim().slice(0, 60);
    const parsedIncline = parseOptionalClampedDecimal(cardioIncline, 0, 30);
    const parsedSpeed = parseOptionalClampedDecimal(cardioSpeed, 0, 30);
    const cardio =
      cleanCardioName && parsedCardioMin > 0
        ? {
            name: cleanCardioName,
            minutes: parsedCardioMin,
            ...(parsedIncline !== null ? { incline: parsedIncline } : {}),
            ...(parsedSpeed !== null ? { speed: parsedSpeed } : {})
          }
        : null;

    const nowIso = new Date().toISOString();
    const target: WeightRoutine =
      mode === "create"
        ? {
            id: generateWeightRoutineId(),
            name: cleanName,
            exercises: validExercises,
            cardio,
            order: routinesCount,
            updatedAt: nowIso
          }
        : {
            ...routine,
            name: cleanName,
            exercises: validExercises,
            cardio,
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

  const totalSets = exercises.reduce((sum, ex) => {
    if (!ex.sets.trim()) return sum;
    const n = parseInt(ex.sets, 10);
    return sum + (Number.isFinite(n) ? clamp(n, 0, 12) : 0);
  }, 0);

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weightRoutineModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-panel routine-modal-panel wt-modal-panel">
        <div className="modal-header">
          <span id="weightRoutineModalTitle" className="modal-title">
            {mode === "create" ? "새 웨이트 루틴 추가" : "웨이트 루틴 수정"}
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
          <label htmlFor="weightRoutineNameInput">루틴 이름</label>
          <input
            id="weightRoutineNameInput"
            className="input-text"
            type="text"
            placeholder="예: Day 1: 밀기 (가슴·어깨·삼두)"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="routine-modal-summary">
          총 <strong>{exercises.length}</strong>종목 · <strong>{totalSets}</strong>세트
        </div>

        <div className="block-list routine-modal-blocks wt-modal-exercises">
          {exercises.map((ex, idx) => (
            <div key={ex.id} className="block-item wt-modal-ex-item">
              <div className="block-top">
                <span className="block-index">종목 {idx + 1}</span>
                <div className="block-tools">
                  <button
                    className="mini-btn"
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveExercise(idx, -1)}
                  >
                    ▲
                  </button>
                  <button
                    className="mini-btn"
                    type="button"
                    disabled={idx === exercises.length - 1}
                    onClick={() => moveExercise(idx, 1)}
                  >
                    ▼
                  </button>
                  <button
                    className="mini-btn del"
                    type="button"
                    disabled={exercises.length <= 1}
                    onClick={() => removeExercise(idx)}
                  >
                    ✕
                  </button>
                </div>
              </div>

              <input
                type="text"
                className="input-text wt-modal-ex-name"
                placeholder="운동 이름 (예: 체스트 프레스 머신)"
                maxLength={50}
                value={ex.name}
                onChange={(e) => updateExercise(idx, "name", e.target.value)}
              />

              <div className="wt-modal-ex-grid">
                <label className="wt-modal-mini-field">
                  <span>세트</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={3}
                    placeholder="3"
                    value={ex.sets}
                    onChange={(e) =>
                      updateExercise(idx, "sets", sanitizeIntegerInput(e.target.value))
                    }
                    onBlur={() =>
                      updateExercise(
                        idx,
                        "sets",
                        String(parseClampedInt(ex.sets, 1, 12, 3))
                      )
                    }
                  />
                </label>

                <label className="wt-modal-mini-field">
                  <span>목표</span>
                  <input
                    type="text"
                    maxLength={24}
                    placeholder="8-10회"
                    value={ex.targetReps}
                    onChange={(e) => updateExercise(idx, "targetReps", e.target.value)}
                  />
                </label>

                <label className="wt-modal-mini-field">
                  <span>휴식(초)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={3}
                    placeholder="60"
                    value={ex.restSec}
                    onChange={(e) =>
                      updateExercise(idx, "restSec", sanitizeIntegerInput(e.target.value))
                    }
                    onBlur={() =>
                      updateExercise(
                        idx,
                        "restSec",
                        String(parseClampedInt(ex.restSec, 10, 300, 60))
                      )
                    }
                  />
                </label>

                <label className="wt-modal-mini-field">
                  <span>무게 단위</span>
                  <select
                    value={ex.weightUnit}
                    onChange={(e) =>
                      updateExercise(
                        idx,
                        "weightUnit",
                        e.target.value === "lb" ? "lb" : "kg"
                      )
                    }
                  >
                    <option value="kg">kg</option>
                    <option value="lb">lb</option>
                  </select>
                </label>

                <label className="wt-modal-mini-field">
                  <span>횟수 단위</span>
                  <select
                    value={ex.unit}
                    onChange={(e) =>
                      updateExercise(
                        idx,
                        "unit",
                        e.target.value === "sec" ? "sec" : "reps"
                      )
                    }
                  >
                    <option value="reps">회</option>
                    <option value="sec">초</option>
                  </select>
                </label>
              </div>
            </div>
          ))}
        </div>

        <button className="add-block-btn" type="button" onClick={addExercise}>
          + 종목 추가
        </button>

        <div className="wt-modal-cardio-box">
          <div className="wt-modal-cardio-label">마무리 유산소 (선택, 0분이면 제외)</div>
          <div className="wt-modal-cardio-row">
            <input
              type="text"
              className="input-text"
              placeholder="예: 평지 빠른 걷기 / 일립티컬"
              maxLength={60}
              value={cardioName}
              onChange={(e) => setCardioName(e.target.value)}
            />
              <div className="wt-modal-cardio-min">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                placeholder="0"
                value={cardioMinutes}
                onChange={(e) => setCardioMinutes(sanitizeIntegerInput(e.target.value))}
                onBlur={() =>
                  setCardioMinutes(String(parseClampedInt(cardioMinutes, 0, 180, 0)))
                }
              />
              <span>분</span>
            </div>
          </div>

          <div className="wt-modal-cardio-subrow">
            <label className="wt-modal-cardio-metric">
              <span>경사도</span>
              <div className="wt-modal-cardio-metric-box">
                <input
                  type="text"
                  inputMode="decimal"
                  maxLength={5}
                  placeholder="-"
                  value={cardioIncline}
                  onChange={(e) => setCardioIncline(sanitizeDecimalInput(e.target.value))}
                  onBlur={() => {
                    const parsed = parseOptionalClampedDecimal(cardioIncline, 0, 30);
                    setCardioIncline(parsed !== null ? String(parsed) : "");
                  }}
                />
                <em>%</em>
              </div>
            </label>

            <label className="wt-modal-cardio-metric">
              <span>속도</span>
              <div className="wt-modal-cardio-metric-box">
                <input
                  type="text"
                  inputMode="decimal"
                  maxLength={5}
                  placeholder="-"
                  value={cardioSpeed}
                  onChange={(e) => setCardioSpeed(sanitizeDecimalInput(e.target.value))}
                  onBlur={() => {
                    const parsed = parseOptionalClampedDecimal(cardioSpeed, 0, 30);
                    setCardioSpeed(parsed !== null ? String(parsed) : "");
                  }}
                />
                <em>km/h</em>
              </div>
            </label>
          </div>
        </div>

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
