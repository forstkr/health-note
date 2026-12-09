import { useEffect, useMemo, useState } from "react";
import {
  ACTIVITY_LABELS,
  calculateDailyNutritionTargets,
  GOAL_LABELS
} from "../lib/nutrition";
import type {
  ActivityLevel,
  DietGoal,
  Gender,
  UserBodyProfile
} from "../types/diet";

interface ProfileModalProps {
  open: boolean;
  profile: UserBodyProfile | null;
  onClose: () => void;
  onSave: (profile: UserBodyProfile) => Promise<void>;
}

export function ProfileModal({ open, profile, onClose, onSave }: ProfileModalProps) {
  const [gender, setGender] = useState<Gender>("female");
  const [age, setAge] = useState("30");
  const [heightCm, setHeightCm] = useState("165");
  const [weightKg, setWeightKg] = useState("58");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("moderate");
  const [goal, setGoal] = useState<DietGoal>("lose");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (profile) {
      setGender(profile.gender);
      setAge(String(profile.age));
      setHeightCm(String(profile.heightCm));
      setWeightKg(String(profile.weightKg));
      setActivityLevel(profile.activityLevel);
      setGoal(profile.goal);
    }
    setSaving(false);
  }, [open, profile]);

  const previewTargets = useMemo(() => {
    return calculateDailyNutritionTargets({
      gender,
      age: parseInt(age, 10) || 30,
      heightCm: parseInt(heightCm, 10) || 165,
      weightKg: parseFloat(weightKg) || 58,
      activityLevel,
      goal
    });
  }, [gender, age, heightCm, weightKg, activityLevel, goal]);

  if (!open) return null;

  const handleSubmit = async () => {
    setSaving(true);
    try {
      await onSave({
        gender,
        age: parseInt(age, 10) || 30,
        heightCm: parseInt(heightCm, 10) || 165,
        weightKg: parseFloat(weightKg) || 58,
        activityLevel,
        goal,
        ...previewTargets,
        updatedAt: new Date().toISOString()
      });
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
      aria-labelledby="profileModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <span id="profileModalTitle" className="modal-title">
            내 신체 프로필 &amp; 목표 설정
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
          <label>성별</label>
          <div className="cat-picker">
            <button
              type="button"
              className={`cat-pick-btn ${gender === "female" ? "active" : ""}`}
              onClick={() => setGender("female")}
            >
              여성
            </button>
            <button
              type="button"
              className={`cat-pick-btn ${gender === "male" ? "active" : ""}`}
              onClick={() => setGender("male")}
            >
              남성
            </button>
          </div>
        </div>

        <div className="modal-three-col">
          <div className="modal-field">
            <label htmlFor="profAge">나이</label>
            <input
              id="profAge"
              className="input-text"
              type="number"
              min={10}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value)}
            />
          </div>
          <div className="modal-field">
            <label htmlFor="profHeight">키 (cm)</label>
            <input
              id="profHeight"
              className="input-text"
              type="number"
              min={100}
              max={250}
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
            />
          </div>
          <div className="modal-field">
            <label htmlFor="profWeight">체중 (kg)</label>
            <input
              id="profWeight"
              className="input-text"
              type="number"
              min={25}
              max={300}
              step={0.1}
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-field">
          <label>평소 활동량</label>
          <div className="cat-picker">
            {(["low", "moderate", "high"] as ActivityLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`cat-pick-btn ${activityLevel === lvl ? "active" : ""}`}
                onClick={() => setActivityLevel(lvl)}
              >
                {ACTIVITY_LABELS[lvl]}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-field">
          <label>목표</label>
          <div className="cat-picker">
            {(["lose", "maintain", "gain"] as DietGoal[]).map((g) => (
              <button
                key={g}
                type="button"
                className={`cat-pick-btn ${goal === g ? "active" : ""}`}
                onClick={() => setGoal(g)}
              >
                {GOAL_LABELS[g]}
              </button>
            ))}
          </div>
        </div>

        <div className="target-preview-box">
          <div className="target-preview-title">권장 일일 목표 (자동 계산)</div>
          <div className="target-preview-kcal">{previewTargets.targetCalories} kcal</div>
          <div className="target-preview-macros">
            <span>탄수화물 {previewTargets.targetCarbsG}g</span>
            <span>·</span>
            <span>단백질 {previewTargets.targetProteinG}g</span>
            <span>·</span>
            <span>지방 {previewTargets.targetFatG}g</span>
          </div>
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
            {saving ? "저장 중..." : "프로필 저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
