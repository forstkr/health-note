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
import {
  getSearchWorkerUrl,
  saveSearchWorkerUrl,
  testSearchWorker
} from "../lib/webSearch";
import type {
  GroundingSource,
  MealFoodItem,
  MealLog,
  MealType,
  SearchVerificationStatus,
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

  const [searchStatus, setSearchStatus] = useState<SearchVerificationStatus | null>(null);
  const [searchNote, setSearchNote] = useState("");
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);
  const [webSearchQueries, setWebSearchQueries] = useState<string[]>([]);

  const [workerUrl, setWorkerUrl] = useState("");
  const [workerUrlDraft, setWorkerUrlDraft] = useState("");
  const [showWorkerConfig, setShowWorkerConfig] = useState(false);
  const [testingWorker, setTestingWorker] = useState(false);
  const [workerFeedback, setWorkerFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [analyzingText, setAnalyzingText] = useState("✨ Gemini 4 Hydrogen 분석 중...");
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAnalyzeError(null);
    setAnalyzing(false);
    setAnalyzingText("✨ Gemini 4 Hydrogen 분석 중...");
    setSaving(false);
    setImage(null);
    setSearchStatus(null);
    setSearchNote("");
    setGroundingSources([]);
    setWebSearchQueries([]);

    const savedUrl = getSearchWorkerUrl();
    setWorkerUrl(savedUrl);
    setWorkerUrlDraft(savedUrl);
    setShowWorkerConfig(false);
    setWorkerFeedback(null);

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

  const handleTestAndSaveWorker = async () => {
    const trimmed = workerUrlDraft.trim();
    if (!trimmed) {
      saveSearchWorkerUrl("");
      setWorkerUrl("");
      setWorkerFeedback({ ok: true, text: "웹 검색 서버 연결을 해제했어요." });
      return;
    }

    setTestingWorker(true);
    setWorkerFeedback(null);
    try {
      const res = await testSearchWorker(trimmed);
      if (res.ok && res.configured) {
        const saved = saveSearchWorkerUrl(res.normalizedUrl);
        setWorkerUrl(saved);
        setWorkerUrlDraft(saved);
        setWorkerFeedback({ ok: true, text: `✅ ${res.message}` });
        onNotify("Tavily 웹 검색 서버가 연결되었어요!");
      } else {
        setWorkerFeedback({ ok: false, text: `⚠️ ${res.message}` });
      }
    } catch (err) {
      setWorkerFeedback({
        ok: false,
        text: `⚠️ ${err instanceof Error ? err.message : "주소를 확인해 주세요."}`
      });
    } finally {
      setTestingWorker(false);
    }
  };

  const handleAnalyze = async () => {
    if (!inputText.trim() && !image) {
      onNotify("먹은 음식 내용을 입력하거나 사진을 첨부해 주세요");
      return;
    }

    setAnalyzeError(null);
    setSearchStatus(null);
    setSearchNote("");
    setGroundingSources([]);
    setWebSearchQueries([]);
    setAnalyzing(true);
    setAnalyzingText(
      workerUrl ? "✨ 1/3 시중 제품 여부 확인 중..." : "✨ Gemini 4 Hydrogen 분석 중..."
    );

    try {
      const result = await analyzeMealWithGemini({
        mealType,
        inputText,
        image,
        profile: bodyProfile,
        onStatusChange: (stageText) => setAnalyzingText(stageText)
      });
      setTitle(result.title);
      setItems(result.items);
      setCalories(String(result.calories));
      setCarbsG(String(result.carbsG));
      setProteinG(String(result.proteinG));
      setFatG(String(result.fatG));
      setAiComment(result.aiComment);
      setSearchStatus(result.searchStatus ?? "estimated");
      setSearchNote(result.searchNote ?? "");
      setGroundingSources(result.groundingSources ?? []);
      setWebSearchQueries(result.webSearchQueries ?? []);

      if (result.searchStatus === "web_searched") {
        onNotify("Tavily 웹 검색으로 실제 영양성분을 찾아 분석했어요!");
      } else if (result.searchStatus === "label_photo") {
        onNotify("영양정보표 사진에서 정확한 수치를 읽었어요!");
      } else {
        onNotify("Gemini가 칼로리와 영양성분을 분석했어요!");
      }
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
            placeholder="예: 마이프로틴 임팩트 웨이 1스쿱, GS25 닭가슴살 도시락, 스타벅스 아메리카노, 현미밥 반공기"
            maxLength={500}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
        </div>

        <div className="modal-field">
          <label>음식 · 영양정보표 사진 첨부 (선택 · 사진만 올려도 분석 가능)</label>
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

        <div className="ai-analyze-group">
          <button
            type="button"
            className="ai-analyze-btn"
            disabled={analyzing || saving}
            onClick={() => void handleAnalyze()}
          >
            {analyzing ? analyzingText : "✨ Gemini로 칼로리 · 영양성분 분석하기"}
          </button>

          {/* Tavily 웹 검색 서버 연결 상태 & 설정 바 */}
          <div className={`worker-status-bar ${workerUrl ? "connected" : "unconfigured"}`}>
            <span className="worker-status-text">
              {workerUrl
                ? "🌐 Tavily 실시간 웹 검색 연결됨"
                : "🌐 시중 제품 웹 검색 (Tavily) 미연결"}
            </span>
            <button
              type="button"
              className="worker-config-toggle"
              onClick={() => setShowWorkerConfig((v) => !v)}
            >
              {showWorkerConfig ? "접기" : workerUrl ? "주소 변경" : "연결 설정"}
            </button>
          </div>

          {showWorkerConfig && (
            <div className="worker-config-panel">
              <div className="worker-config-desc">
                Cloudflare Workers 주소(<code>https://...workers.dev</code>)를 붙여넣고
                테스트하면 시중 제품의 실제 영양성분을 Tavily로 검색해 반영해요.
              </div>
              <div className="worker-config-row">
                <input
                  type="url"
                  className="input-text"
                  placeholder="https://stair-search.계정.workers.dev"
                  value={workerUrlDraft}
                  onChange={(e) => setWorkerUrlDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="small-btn primary"
                  disabled={testingWorker}
                  onClick={() => void handleTestAndSaveWorker()}
                >
                  {testingWorker ? "확인 중..." : "테스트 · 저장"}
                </button>
              </div>
              {workerFeedback && (
                <div
                  className={`worker-feedback ${workerFeedback.ok ? "ok" : "err"}`}
                >
                  {workerFeedback.text}
                </div>
              )}
            </div>
          )}
        </div>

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

          {/* 투명한 검색/추정 상태 배지 & 출처 */}
          {searchStatus === "web_searched" && (
            <div className="grounding-box verified">
              <div className="grounding-header">
                🌐 Tavily 실시간 웹 검색으로 확인한 영양성분
              </div>
              {webSearchQueries.length > 0 && (
                <div className="grounding-queries">
                  검색어: {webSearchQueries.join(" · ")}
                </div>
              )}
              {groundingSources.length > 0 && (
                <div className="grounding-links">
                  {groundingSources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="grounding-link"
                    >
                      🔗 {src.title}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {searchStatus === "label_photo" && (
            <div className="search-status-note verified">
              🏷️ 제품 뒷면 영양정보표 사진의 숫자를 직접 읽어 반영했어요.
            </div>
          )}

          {searchStatus === "estimated" && (
            <div className="search-status-note neutral">
              ℹ️ {searchNote || "일반 음식 기준 AI 추정치예요. 필요하면 위 숫자를 직접 수정해 저장할 수 있어요."}
            </div>
          )}

          {searchStatus === "unconfigured" && (
            <div className="search-status-note warn">
              ⚠️ 웹 검색 서버가 아직 연결되지 않아 AI 추정치로 계산했어요. 위{" "}
              <strong>연결 설정</strong>에 Cloudflare Worker 주소를 등록하면 시중 제품도
              실제 웹 검색으로 정확히 찾아요!
            </div>
          )}

          {searchStatus === "search_failed" && (
            <div className="search-status-note warn">
              ⚠️ 웹 검색 서버 호출에 실패해 AI 추정치로 계산했어요.
              {searchNote ? ` (${searchNote})` : ""}
            </div>
          )}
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
