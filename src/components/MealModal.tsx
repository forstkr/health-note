import { useEffect, useRef, useState } from "react";
import { toLocalDateStr } from "../lib/format";
import { analyzeMealWithGemini } from "../lib/geminiDiet";
import { prepareMealImage, type PreparedMealImage } from "../lib/imageResize";
import {
  generateMealId,
  getDefaultMealTypeByHour,
  MEAL_TYPE_META,
  MEAL_TYPES,
  normalizeMealLog
} from "../lib/nutrition";
import type {
  MealFoodItem,
  MealLog,
  MealType,
  UserBodyProfile
} from "../types/diet";

interface MealModalProps {
  open: boolean;
  editingMeal: MealLog | null;
  defaultDate: string;
  bodyProfile: UserBodyProfile | null;
  onClose: () => void;
  onSave: (meal: MealLog, isEdit: boolean) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function MealModal({
  open,
  editingMeal,
  defaultDate,
  bodyProfile,
  onClose,
  onSave,
  onNotify
}: MealModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mealType, setMealType] = useState<MealType>("lunch");
  const [date, setDate] = useState(defaultDate);
  const [inputText, setInputText] = useState("");
  const [image, setImage] = useState<PreparedMealImage | null>(null);

  const [title, setTitle] = useState("");
  const [items, setItems] = useState<MealFoodItem[]>([]);
  const [calories, setCalories] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [fatG, setFatG] = useState("");
  const [aiComment, setAiComment] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAnalyzeError(null);
    setAnalyzing(false);
    setSaving(false);
    setImage(null);

    if (editingMeal) {
      setMealType(editingMeal.mealType);
      setDate(editingMeal.date);
      setInputText(editingMeal.inputText);
      setTitle(editingMeal.title);
      setItems(editingMeal.items.map((it) => ({ ...it })));
      setCalories(String(editingMeal.calories));
      setCarbsG(String(editingMeal.carbsG));
      setProteinG(String(editingMeal.proteinG));
      setFatG(String(editingMeal.fatG));
      setAiComment(editingMeal.aiComment);
    } else {
      setMealType(getDefaultMealTypeByHour());
      setDate(defaultDate);
      setInputText("");
      setTitle("");
      setItems([]);
      setCalories("");
      setCarbsG("");
      setProteinG("");
      setFatG("");
      setAiComment("");
    }
  }, [open, editingMeal, defaultDate]);

  if (!open) return null;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzeError(null);
    try {
      const prepared = await prepareMealImage(file);
      setImage(prepared);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "사진을 불러오지 못했어요.");
    }
  };

  const handleAnalyze = async () => {
    if (!inputText.trim() && !image) {
      onNotify("먹은 음식 내용을 입력하거나 사진을 첨부해 주세요");
      return;
    }

    setAnalyzeError(null);
    setAnalyzing(true);
    try {
      const result = await analyzeMealWithGemini({
        mealType,
        inputText,
        image,
        profile: bodyProfile
      });
      setTitle(result.title);
      setItems(result.items);
      setCalories(String(result.calories));
      setCarbsG(String(result.carbsG));
      setProteinG(String(result.proteinG));
      setFatG(String(result.fatG));
      setAiComment(result.aiComment);
      onNotify("Gemini가 칼로리와 영양성분을 분석했어요!");
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : "AI 분석 중 오류가 발생했어요."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = async () => {
    const calNum = Math.round(Number(calories) || 0);
    const cleanTitle =
      title.trim() ||
      inputText.trim().slice(0, 30) ||
      `${MEAL_TYPE_META[mealType].label} 식단`;

    if (calNum <= 0 && !inputText.trim() && !title.trim()) {
      onNotify("먼저 AI 분석을 실행하거나 음식명·칼로리를 입력해 주세요");
      return;
    }

    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? date
      : toLocalDateStr(new Date());
    const nowIso = new Date().toISOString();

    const meal = normalizeMealLog(
      editingMeal
        ? {
            ...editingMeal,
            date: cleanDate,
            mealType,
            inputText,
            hasPhoto: editingMeal.hasPhoto || Boolean(image),
            title: cleanTitle,
            items,
            calories: calNum,
            carbsG: parseFloat(carbsG) || 0,
            proteinG: parseFloat(proteinG) || 0,
            fatG: parseFloat(fatG) || 0,
            aiComment,
            updatedAt: nowIso
          }
        : {
            id: generateMealId(),
            date: cleanDate,
            loggedAt: nowIso,
            mealType,
            inputText,
            hasPhoto: Boolean(image),
            title: cleanTitle,
            items,
            calories: calNum,
            carbsG: parseFloat(carbsG) || 0,
            proteinG: parseFloat(proteinG) || 0,
            fatG: parseFloat(fatG) || 0,
            aiComment,
            updatedAt: nowIso
          }
    );

    if (!meal) return;
    setSaving(true);
    try {
      await onSave(meal, Boolean(editingMeal));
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
      aria-labelledby="mealModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !analyzing && !saving) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <span id="mealModalTitle" className="modal-title">
            {editingMeal ? "식단 기록 수정" : "식단 기록 · Gemini AI 분석"}
          </span>
          <button
            className="modal-close-btn"
            type="button"
            aria-label="닫기"
            disabled={analyzing || saving}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="modal-two-col">
          <div className="modal-field">
            <label>끼니</label>
            <div className="cat-picker">
              {MEAL_TYPES.map((mt) => (
                <button
                  key={mt}
                  type="button"
                  className={`cat-pick-btn ${mealType === mt ? "active" : ""}`}
                  onClick={() => setMealType(mt)}
                >
                  {MEAL_TYPE_META[mt].label}
                </button>
              ))}
            </div>
          </div>

          <div className="modal-field">
            <label htmlFor="mealDateInput">날짜</label>
            <input
              id="mealDateInput"
              className="input-text"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-field">
          <label htmlFor="mealInputText">무엇을 드셨나요? (텍스트 입력)</label>
          <textarea
            id="mealInputText"
            className="textarea-input"
            placeholder="예: 닭가슴살 150g, 현미밥 반공기, 계란후라이 2개, 아이스 아메리카노"
            maxLength={500}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
        </div>

        <div className="modal-field">
          <label>음식 사진 첨부 (선택 · 사진만 올려도 분석 가능)</label>
          <div className="photo-upload-row">
            <button
              type="button"
              className="small-btn"
              disabled={analyzing}
              onClick={() => {
                if (fileInputRef.current) {
                  fileInputRef.current.value = "";
                  fileInputRef.current.click();
                }
              }}
            >
              📷 {image ? "사진 변경" : "사진 촬영 / 앨범 선택"}
            </button>
            {image && (
              <button
                type="button"
                className="small-btn danger"
                disabled={analyzing}
                onClick={() => setImage(null)}
              >
                사진 제거
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={(e) => void handlePhotoSelect(e)}
          />
          {image && (
            <div className="meal-photo-preview">
              <img src={image.previewUrl} alt="첨부된 음식 사진" />
            </div>
          )}
        </div>

        <button
          type="button"
          className="ai-analyze-btn"
          disabled={analyzing || saving}
          onClick={() => void handleAnalyze()}
        >
          {analyzing
            ? "✨ Gemini 4 Hydrogen 분석 중..."
            : "✨ Gemini로 칼로리 · 영양성분 분석하기"}
        </button>

        {analyzeError && <div className="login-error">{analyzeError}</div>}

        {/* 분석 결과 / 수동 수정 영역 */}
        <div className="meal-result-box">
          <div className="modal-field">
            <label htmlFor="mealTitleInput">식단 이름</label>
            <input
              id="mealTitleInput"
              className="input-text"
              type="text"
              placeholder="AI 분석 시 자동 입력됩니다"
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="macro-input-grid">
            <div className="modal-field">
              <label htmlFor="mealCalInput">칼로리 (kcal)</label>
              <input
                id="mealCalInput"
                className="input-text"
                type="number"
                min={0}
                max={10000}
                placeholder="0"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
              />
            </div>
            <div className="modal-field">
              <label htmlFor="mealCarbInput">탄수화물 (g)</label>
              <input
                id="mealCarbInput"
                className="input-text"
                type="number"
                min={0}
                max={1000}
                step={0.1}
                placeholder="0"
                value={carbsG}
                onChange={(e) => setCarbsG(e.target.value)}
              />
            </div>
            <div className="modal-field">
              <label htmlFor="mealProtInput">단백질 (g)</label>
              <input
                id="mealProtInput"
                className="input-text"
                type="number"
                min={0}
                max={500}
                step={0.1}
                placeholder="0"
                value={proteinG}
                onChange={(e) => setProteinG(e.target.value)}
              />
            </div>
            <div className="modal-field">
              <label htmlFor="mealFatInput">지방 (g)</label>
              <input
                id="mealFatInput"
                className="input-text"
                type="number"
                min={0}
                max={500}
                step={0.1}
                placeholder="0"
                value={fatG}
                onChange={(e) => setFatG(e.target.value)}
              />
            </div>
          </div>

          {items.length > 0 && (
            <div className="meal-items-preview">
              {items.map((it, i) => (
                <span key={i} className="meal-item-chip">
                  {it.name} ({it.amount}) · {it.calories}kcal
                </span>
              ))}
            </div>
          )}

          {aiComment && <div className="ai-comment-box">✨ {aiComment}</div>}
        </div>

        <div className="modal-actions">
          <button
            className="modal-btn"
            type="button"
            disabled={analyzing || saving}
            onClick={onClose}
          >
            취소
          </button>
          <button
            className="modal-btn primary"
            type="button"
            disabled={analyzing || saving}
            onClick={() => void handleSave()}
          >
            {saving ? "저장 중..." : "식단 저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
