import { useEffect, useMemo, useState } from "react";
import { toLocalDateStr } from "../lib/format";
import {
  analyzeBatchMealsWithGemini,
  analyzeMealWithGemini
} from "../lib/geminiDiet";
import {
  generateFavoriteFoodId,
  generateMealId,
  getDefaultMealTypeByHour,
  hasMultipleMealTypesInText,
  MEAL_TYPE_META,
  MEAL_TYPES,
  normalizeFavoriteFood,
  normalizeMealLog
} from "../lib/nutrition";
import {
  getSearchWorkerUrl,
  saveSearchWorkerUrl,
  testSearchWorker
} from "../lib/webSearch";
import { extractYouTubeVideo, removeYouTubeUrlFromText } from "../lib/youtube";
import type {
  FavoriteFood,
  GroundingSource,
  MealFoodItem,
  MealLog,
  MealType,
  SearchVerificationStatus,
  UserBodyProfile,
  YouTubePortionMode
} from "../types/diet";

interface MealModalProps {
  open: boolean;
  editingMeal: MealLog | null;
  defaultDate: string;
  bodyProfile: UserBodyProfile | null;
  favoriteFoods: FavoriteFood[];
  onClose: () => void;
  onSave: (meal: MealLog, isEdit: boolean) => Promise<void>;
  onSaveBatch: (meals: MealLog[]) => Promise<void>;
  onSaveFavoriteFood: (food: FavoriteFood) => Promise<void>;
  onDeleteFavoriteFood: (favId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

type MealSlotSelection = MealType | "batch";

interface BatchMealDraft {
  key: string;
  mealType: MealType;
  title: string;
  items: MealFoodItem[];
  calories: string;
  carbsG: string;
  proteinG: string;
  fatG: string;
  aiComment: string;
}

function CloseIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function ChevronIcon({ rotated }: { rotated: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`meal-chevron-icon ${rotated ? "is-rotated" : ""}`}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      className="meal-spinner-icon"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M16 2v4" />
      <path d="M8 2v4" />
      <path d="M3 10h18" />
    </svg>
  );
}

function StarIcon({ filled }: { filled?: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function MiniXIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function roundMacro(val: number): number {
  return Math.round(Math.max(0, val) * 10) / 10;
}

function formatDateSlash(dateStr: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr.replace(/-/g, "/") : dateStr;
}

function createDraftKey(): string {
  return `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function pickNextUnusedMealType(existing: BatchMealDraft[]): MealType {
  const used = new Set(existing.map((m) => m.mealType));
  const preferredOrder: MealType[] = ["lunch", "dinner", "snack", "breakfast"];
  for (const mt of preferredOrder) {
    if (!used.has(mt)) return mt;
  }
  return "snack";
}

function createEmptyBatchDraft(mealType: MealType): BatchMealDraft {
  return {
    key: createDraftKey(),
    mealType,
    title: "",
    items: [],
    calories: "",
    carbsG: "",
    proteinG: "",
    fatG: "",
    aiComment: ""
  };
}

export function MealModal({
  open,
  editingMeal,
  defaultDate,
  bodyProfile,
  favoriteFoods,
  onClose,
  onSave,
  onSaveBatch,
  onSaveFavoriteFood,
  onDeleteFavoriteFood,
  onNotify
}: MealModalProps) {
  const [slotMode, setSlotMode] = useState<MealSlotSelection>("lunch");
  const [date, setDate] = useState(defaultDate);
  const [inputText, setInputText] = useState("");

  // Single-meal fields
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<MealFoodItem[]>([]);
  const [calories, setCalories] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [fatG, setFatG] = useState("");
  const [aiComment, setAiComment] = useState("");

  // Batch multi-meal fields ("한번에")
  const [batchMeals, setBatchMeals] = useState<BatchMealDraft[]>([]);

  const [showNutritionFields, setShowNutritionFields] = useState(false);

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
  const [analyzingText, setAnalyzingText] = useState("영양성분 계산 중");
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [youtubePortion, setYoutubePortion] = useState<YouTubePortionMode>("serving");
  const [useWebSearch, setUseWebSearch] = useState(false);

  const [favEditMode, setFavEditMode] = useState(false);
  const [showQuickAddFav, setShowQuickAddFav] = useState(false);
  const [favNameDraft, setFavNameDraft] = useState("");
  const [favCalDraft, setFavCalDraft] = useState("");
  const [favCarbDraft, setFavCarbDraft] = useState("");
  const [favProtDraft, setFavProtDraft] = useState("");
  const [favFatDraft, setFavFatDraft] = useState("");
  const [savingFav, setSavingFav] = useState(false);

  const detectedYouTube = useMemo(
    () => extractYouTubeVideo(inputText),
    [inputText]
  );

  const isBatchMode = !editingMeal && slotMode === "batch";
  const singleMealType: MealType = slotMode === "batch" ? "lunch" : slotMode;

  useEffect(() => {
    if (!open) return;
    setAnalyzeError(null);
    setAnalyzing(false);
    setAnalyzingText("영양성분 계산 중");
    setSaving(false);
    setYoutubePortion("serving");
    setUseWebSearch(false);
    setSearchStatus(null);
    setSearchNote("");
    setGroundingSources([]);
    setWebSearchQueries([]);
    setFavEditMode(false);
    setShowQuickAddFav(false);
    setFavNameDraft("");
    setFavCalDraft("");
    setFavCarbDraft("");
    setFavProtDraft("");
    setFavFatDraft("");
    setSavingFav(false);

    const savedUrl = getSearchWorkerUrl();
    setWorkerUrl(savedUrl);
    setWorkerUrlDraft(savedUrl);
    setShowWorkerConfig(false);
    setWorkerFeedback(null);

    if (editingMeal) {
      setSlotMode(editingMeal.mealType);
      setDate(editingMeal.date);
      setInputText(editingMeal.inputText);
      setTitle(editingMeal.title);
      setItems(editingMeal.items.map((it) => ({ ...it })));
      setCalories(String(editingMeal.calories));
      setCarbsG(String(editingMeal.carbsG));
      setProteinG(String(editingMeal.proteinG));
      setFatG(String(editingMeal.fatG));
      setAiComment(editingMeal.aiComment);
      setBatchMeals([]);
      setShowNutritionFields(true);
    } else {
      setSlotMode(getDefaultMealTypeByHour());
      setDate(defaultDate);
      setInputText("");
      setTitle("");
      setItems([]);
      setCalories("");
      setCarbsG("");
      setProteinG("");
      setFatG("");
      setAiComment("");
      setBatchMeals([]);
      setShowNutritionFields(false);
    }
  }, [open, editingMeal, defaultDate]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !analyzing && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, analyzing, saving, onClose]);

  if (!open) return null;

  const parsedCal = Math.max(0, Math.round(Number(calories) || 0));
  const parsedCarbs = Math.max(0, parseFloat(carbsG) || 0);
  const parsedProtein = Math.max(0, parseFloat(proteinG) || 0);
  const parsedFat = Math.max(0, parseFloat(fatG) || 0);
  const macroKcalSum = parsedCarbs * 4 + parsedProtein * 4 + parsedFat * 9;
  const carbShare = macroKcalSum > 0 ? Math.round(((parsedCarbs * 4) / macroKcalSum) * 100) : 0;
  const proteinShare = macroKcalSum > 0 ? Math.round(((parsedProtein * 4) / macroKcalSum) * 100) : 0;
  const fatShare = macroKcalSum > 0 ? Math.max(0, 100 - carbShare - proteinShare) : 0;

  const batchSummary = batchMeals.reduce(
    (acc, m) => ({
      calories: acc.calories + Math.max(0, Math.round(Number(m.calories) || 0)),
      carbsG: roundMacro(acc.carbsG + Math.max(0, parseFloat(m.carbsG) || 0)),
      proteinG: roundMacro(acc.proteinG + Math.max(0, parseFloat(m.proteinG) || 0)),
      fatG: roundMacro(acc.fatG + Math.max(0, parseFloat(m.fatG) || 0))
    }),
    { calories: 0, carbsG: 0, proteinG: 0, fatG: 0 }
  );

  const currentFavCandidateName = (title.trim() || inputText.trim()).slice(0, 60);
  const matchedFavorite = currentFavCandidateName
    ? favoriteFoods.find(
        (f) => f.name.trim().toLowerCase() === currentFavCandidateName.toLowerCase()
      ) ?? null
    : null;

  const hasPopulatedResult = isBatchMode
    ? batchMeals.length > 0
    : Boolean(editingMeal) ||
      parsedCal > 0 ||
      items.length > 0 ||
      Boolean(title.trim());

  const showWorkerTrigger =
    !workerUrl || searchStatus === "search_failed" || showWorkerConfig;

  const handleSelectSlotMode = (next: MealSlotSelection) => {
    setSlotMode(next);
    setAnalyzeError(null);
    if (next === "batch" && batchMeals.length === 0 && showNutritionFields) {
      setBatchMeals([
        createEmptyBatchDraft("lunch"),
        createEmptyBatchDraft("dinner"),
        createEmptyBatchDraft("snack")
      ]);
    }
  };

  const handleApplyFavorite = (fav: FavoriteFood) => {
    const favItems: MealFoodItem[] =
      fav.items.length > 0
        ? fav.items.map((it) => ({ ...it }))
        : [
            {
              name: fav.name,
              amount: "1회",
              calories: fav.calories,
              carbsG: fav.carbsG,
              proteinG: fav.proteinG,
              fatG: fav.fatG
            }
          ];

    if (isBatchMode) {
      const nextMealType = pickNextUnusedMealType(batchMeals);
      const draft: BatchMealDraft = {
        key: createDraftKey(),
        mealType: nextMealType,
        title: fav.name,
        items: favItems,
        calories: String(fav.calories),
        carbsG: String(fav.carbsG),
        proteinG: String(fav.proteinG),
        fatG: String(fav.fatG),
        aiComment: ""
      };
      setBatchMeals((prev) => [...prev, draft]);
      setShowNutritionFields(true);
      onNotify(`"${fav.name}" (${MEAL_TYPE_META[nextMealType].label}) 추가했어요`);
      return;
    }

    const isEmptyMeal =
      !title.trim() && parsedCal === 0 && items.length === 0 && !inputText.trim();

    if (isEmptyMeal) {
      setTitle(fav.name);
      setInputText(fav.name);
      setItems(favItems);
      setCalories(String(fav.calories));
      setCarbsG(String(fav.carbsG));
      setProteinG(String(fav.proteinG));
      setFatG(String(fav.fatG));
      setShowNutritionFields(true);
      onNotify(`"${fav.name}" 담았어요`);
      return;
    }

    const baseItems: MealFoodItem[] =
      items.length > 0
        ? items.map((it) => ({ ...it }))
        : title.trim() || parsedCal > 0
          ? [
              {
                name: title.trim() || inputText.trim().slice(0, 40) || "식단",
                amount: "1회",
                calories: parsedCal,
                carbsG: roundMacro(parsedCarbs),
                proteinG: roundMacro(parsedProtein),
                fatG: roundMacro(parsedFat)
              }
            ]
          : [];

    const nextItems = [...baseItems, ...favItems].slice(0, 30);
    const nextCal = parsedCal + fav.calories;
    const nextCarbs = roundMacro(parsedCarbs + fav.carbsG);
    const nextProtein = roundMacro(parsedProtein + fav.proteinG);
    const nextFat = roundMacro(parsedFat + fav.fatG);

    const existingTitle = title.trim();
    let nextTitle = fav.name;
    if (existingTitle) {
      const joined = `${existingTitle} · ${fav.name}`;
      if (nextItems.length <= 2 && joined.length <= 42) {
        nextTitle = joined;
      } else {
        const firstName = nextItems[0]?.name || existingTitle;
        nextTitle = `${firstName} 외 ${Math.max(1, nextItems.length - 1)}건`;
      }
    }

    setTitle(nextTitle);
    setInputText((prev) => (prev.trim() ? `${prev.trim()}, ${fav.name}` : fav.name));
    setItems(nextItems);
    setCalories(String(nextCal));
    setCarbsG(String(nextCarbs));
    setProteinG(String(nextProtein));
    setFatG(String(nextFat));
    setShowNutritionFields(true);
    onNotify(`"${fav.name}" 추가했어요`);
  };

  const handleRemoveReceiptItem = (index: number) => {
    const target = items[index];
    if (!target) return;
    const nextItems = items.filter((_, idx) => idx !== index);
    setItems(nextItems);

    const nextCal = Math.max(0, parsedCal - target.calories);
    const nextCarbs = roundMacro(parsedCarbs - target.carbsG);
    const nextProtein = roundMacro(parsedProtein - target.proteinG);
    const nextFat = roundMacro(parsedFat - target.fatG);
    setCalories(String(nextCal));
    setCarbsG(String(nextCarbs));
    setProteinG(String(nextProtein));
    setFatG(String(nextFat));

    if (nextItems.length === 1) {
      setTitle(nextItems[0].name);
    } else if (nextItems.length > 1) {
      setTitle(`${nextItems[0].name} 외 ${nextItems.length - 1}건`);
    }
  };

  const handleSaveCurrentAsFavorite = async () => {
    const cleanName = currentFavCandidateName;
    if (!cleanName) {
      onNotify("음식 이름을 먼저 입력해 주세요.");
      return;
    }
    const normalized = normalizeFavoriteFood({
      id: matchedFavorite ? matchedFavorite.id : generateFavoriteFoodId(),
      name: cleanName,
      calories: parsedCal,
      carbsG: parsedCarbs,
      proteinG: parsedProtein,
      fatG: parsedFat,
      items,
      updatedAt: new Date().toISOString()
    });
    if (!normalized) return;

    setSavingFav(true);
    try {
      await onSaveFavoriteFood(normalized);
      onNotify(
        matchedFavorite
          ? `"${cleanName}" 즐겨찾기를 업데이트했어요`
          : `"${cleanName}" 자주 먹는 음식에 저장했어요`
      );
    } catch {
      onNotify("즐겨찾기 저장에 실패했어요.");
    } finally {
      setSavingFav(false);
    }
  };

  const handleQuickAddFavorite = async () => {
    const cleanName = favNameDraft.trim().slice(0, 60);
    if (!cleanName) {
      onNotify("음식 이름을 입력해 주세요.");
      return;
    }
    const existing = favoriteFoods.find(
      (f) => f.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const normalized = normalizeFavoriteFood({
      id: existing ? existing.id : generateFavoriteFoodId(),
      name: cleanName,
      calories: Math.max(0, Math.round(Number(favCalDraft) || 0)),
      carbsG: Math.max(0, parseFloat(favCarbDraft) || 0),
      proteinG: Math.max(0, parseFloat(favProtDraft) || 0),
      fatG: Math.max(0, parseFloat(favFatDraft) || 0),
      items: [],
      updatedAt: new Date().toISOString()
    });
    if (!normalized) return;

    setSavingFav(true);
    try {
      await onSaveFavoriteFood(normalized);
      setFavNameDraft("");
      setFavCalDraft("");
      setFavCarbDraft("");
      setFavProtDraft("");
      setFavFatDraft("");
      setShowQuickAddFav(false);
      onNotify(`"${cleanName}" 등록했어요`);
    } catch {
      onNotify("즐겨찾기 등록에 실패했어요.");
    } finally {
      setSavingFav(false);
    }
  };

  const handleDeleteFavorite = async (fav: FavoriteFood) => {
    try {
      await onDeleteFavoriteFood(fav.id);
      onNotify(`"${fav.name}" 삭제했어요`);
      if (favoriteFoods.length <= 1) {
        setFavEditMode(false);
      }
    } catch {
      onNotify("즐겨찾기 삭제에 실패했어요.");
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
        setWorkerFeedback({ ok: true, text: res.message });
        onNotify("웹 검색 서버를 연결했어요.");
      } else {
        setWorkerFeedback({ ok: false, text: res.message });
      }
    } catch (err) {
      setWorkerFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "주소를 확인해 주세요."
      });
    } finally {
      setTestingWorker(false);
    }
  };

  const handleAnalyze = async (overrideUseWebSearch?: boolean) => {
    if (!inputText.trim()) {
      onNotify("먹은 음식을 입력해 주세요.");
      return;
    }

    const shouldSearch = overrideUseWebSearch ?? useWebSearch;
    const shouldRunBatch =
      !editingMeal &&
      !detectedYouTube &&
      (isBatchMode || hasMultipleMealTypesInText(inputText));

    setAnalyzeError(null);
    setSearchStatus(null);
    setSearchNote("");
    setGroundingSources([]);
    setWebSearchQueries([]);
    setAnalyzing(true);
    setAnalyzingText(
      detectedYouTube
        ? "유튜브 레시피 영상 분석 중"
        : shouldSearch && workerUrl
          ? "제품 영양성분 검색 중"
          : shouldRunBatch
            ? "여러 끼니 한 번에 계산 중"
            : "영양성분 계산 중"
    );

    try {
      if (shouldRunBatch) {
        const batchResult = await analyzeBatchMealsWithGemini({
          inputText,
          profile: bodyProfile,
          useWebSearch: shouldSearch,
          onStatusChange: (stageText) => setAnalyzingText(stageText)
        });
        setSlotMode("batch");
        setBatchMeals(
          batchResult.meals.map((m) => ({
            key: createDraftKey(),
            mealType: m.mealType,
            title: m.title,
            items: m.items,
            calories: String(m.calories),
            carbsG: String(m.carbsG),
            proteinG: String(m.proteinG),
            fatG: String(m.fatG),
            aiComment: m.aiComment
          }))
        );
        setSearchStatus(batchResult.searchStatus ?? "estimated");
        setSearchNote(batchResult.searchNote ?? "");
        setGroundingSources(batchResult.groundingSources ?? []);
        setWebSearchQueries(batchResult.webSearchQueries ?? []);
        setShowNutritionFields(true);
        onNotify(`${batchResult.meals.length}끼 식단을 한 번에 분석했어요.`);
        return;
      }

      const result = await analyzeMealWithGemini({
        mealType: singleMealType,
        inputText,
        image: null,
        profile: bodyProfile,
        youtubePortion,
        useWebSearch: shouldSearch,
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
      setShowNutritionFields(true);

      if (result.searchStatus === "youtube_video") {
        onNotify("유튜브 레시피 영상의 재료와 영양성분을 분석했어요.");
      } else if (result.searchStatus === "web_searched") {
        onNotify("웹 검색으로 영양성분을 반영했어요.");
      } else {
        onNotify("칼로리와 영양성분을 분석했어요.");
      }
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : "분석 중 오류가 발생했어요."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const updateBatchMeal = (
    key: string,
    patch: Partial<Omit<BatchMealDraft, "key">>
  ) => {
    setBatchMeals((prev) =>
      prev.map((m) => (m.key === key ? { ...m, ...patch } : m))
    );
  };

  const removeBatchMeal = (key: string) => {
    setBatchMeals((prev) => prev.filter((m) => m.key !== key));
  };

  const handleToggleDirectInput = () => {
    setShowNutritionFields((prev) => {
      const next = !prev;
      if (next && isBatchMode && batchMeals.length === 0) {
        setBatchMeals([
          createEmptyBatchDraft("lunch"),
          createEmptyBatchDraft("dinner"),
          createEmptyBatchDraft("snack")
        ]);
      }
      return next;
    });
  };

  const handleSave = async () => {
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? date
      : toLocalDateStr(new Date());
    const nowMs = Date.now();

    if (isBatchMode) {
      const validDrafts = batchMeals.filter(
        (m) =>
          m.title.trim() ||
          Math.round(Number(m.calories) || 0) > 0 ||
          m.items.length > 0
      );
      if (validDrafts.length === 0) {
        onNotify("분석을 실행하거나 저장할 끼니를 1개 이상 입력해 주세요.");
        return;
      }

      const normalizedList = validDrafts
        .map((m, idx) => {
          const ts = new Date(nowMs + idx * 1000).toISOString();
          const cleanTitle =
            m.title.trim() || `${MEAL_TYPE_META[m.mealType].label} 식단`;
          return normalizeMealLog({
            id: `${generateMealId()}_${idx}`,
            date: cleanDate,
            loggedAt: ts,
            mealType: m.mealType,
            inputText: inputText.trim().slice(0, 500),
            hasPhoto: false,
            title: cleanTitle,
            items: m.items,
            calories: Math.round(Number(m.calories) || 0),
            carbsG: parseFloat(m.carbsG) || 0,
            proteinG: parseFloat(m.proteinG) || 0,
            fatG: parseFloat(m.fatG) || 0,
            aiComment: m.aiComment,
            updatedAt: ts
          });
        })
        .filter((m): m is MealLog => m !== null);

      if (normalizedList.length === 0) return;
      setSaving(true);
      try {
        await onSaveBatch(normalizedList);
        onClose();
      } finally {
        setSaving(false);
      }
      return;
    }

    const calNum = Math.round(Number(calories) || 0);
    const cleanTitle =
      title.trim() ||
      inputText.trim().slice(0, 30) ||
      `${MEAL_TYPE_META[singleMealType].label} 식단`;

    if (calNum <= 0 && !inputText.trim() && !title.trim()) {
      onNotify("분석을 실행하거나 음식명과 칼로리를 입력해 주세요.");
      return;
    }

    const nowIso = new Date(nowMs).toISOString();
    const meal = normalizeMealLog(
      editingMeal
        ? {
            ...editingMeal,
            date: cleanDate,
            mealType: singleMealType,
            inputText,
            hasPhoto: editingMeal.hasPhoto,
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
            mealType: singleMealType,
            inputText,
            hasPhoto: false,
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

  const renderSourceMeta = () => {
    if (!searchStatus) return null;

    if (searchStatus === "web_searched") {
      return (
        <div className="meal-source-block">
          <div className="meal-source-row">
            <span className="meal-status-dot is-verified" aria-hidden="true" />
            <span className="meal-source-text">웹 검색으로 확인한 영양성분</span>
          </div>
          {webSearchQueries.length > 0 && (
            <div className="meal-source-sub">
              검색어: {webSearchQueries.join(" · ")}
            </div>
          )}
          {groundingSources.length > 0 && (
            <div className="meal-source-links">
              {groundingSources.map((src) => (
                <a
                  key={src.uri}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="meal-source-link"
                >
                  {src.title}
                </a>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (searchStatus === "youtube_video") {
      return (
        <div className="meal-source-block">
          <div className="meal-source-row">
            <span className="meal-status-dot is-verified" aria-hidden="true" />
            <span className="meal-source-text">
              유튜브 레시피 영상을 분석해 재료별 영양성분을 계산했어요.
            </span>
          </div>
          {groundingSources.length > 0 && (
            <div className="meal-source-links">
              {groundingSources.map((src) => (
                <a
                  key={src.uri}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="meal-source-link"
                >
                  {src.title}
                </a>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (searchStatus === "estimated") {
      return (
        <div className="meal-source-block">
          <div className="meal-source-row">
            <span className="meal-status-dot is-neutral" aria-hidden="true" />
            <span className="meal-source-text">
              {searchNote ||
                "빠른 분석 기준 추정치예요. 위 숫자를 직접 수정할 수 있어요."}
            </span>
          </div>
          {workerUrl && inputText.trim() && !detectedYouTube && (
            <div className="meal-source-links">
              <button
                type="button"
                className="meal-source-action"
                disabled={analyzing || saving}
                onClick={() => {
                  setUseWebSearch(true);
                  void handleAnalyze(true);
                }}
              >
                시중 제품이라면 웹 검색으로 다시 확인
              </button>
            </div>
          )}
        </div>
      );
    }

    if (searchStatus === "unconfigured") {
      return (
        <div className="meal-source-block">
          <div className="meal-source-row">
            <span className="meal-status-dot is-warn" aria-hidden="true" />
            <span className="meal-source-text">
              웹 검색 서버가 연결되지 않아 추정치로 계산했어요. 웹 검색 설정에
              서버 주소를 등록하면 시중 제품 수치도 찾아 반영해요.
            </span>
          </div>
        </div>
      );
    }

    return (
      <div className="meal-source-block">
        <div className="meal-source-row">
          <span className="meal-status-dot is-warn" aria-hidden="true" />
          <span className="meal-source-text">
            웹 검색에 실패해 추정치로 계산했어요.
            {searchNote ? ` (${searchNote})` : ""}
          </span>
        </div>
      </div>
    );
  };

  const validBatchCount = batchMeals.filter(
    (m) =>
      m.title.trim() ||
      Math.round(Number(m.calories) || 0) > 0 ||
      m.items.length > 0
  ).length;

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
      <div className="modal-panel meal-modal-panel">
        <div className="meal-modal-header">
          <h2 id="mealModalTitle" className="meal-modal-title">
            {editingMeal ? "식단 수정" : "식단 기록"}
          </h2>
          <button
            className="meal-close-btn"
            type="button"
            aria-label="닫기"
            disabled={analyzing || saving}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="meal-modal-body">
          {/* 1. 끼니 세그먼트 (아침/점심/저녁/간식/한번에) + 날짜 */}
          <div className="meal-section">
            <div className="meal-meta-header">
              <span className="meal-label">끼니</span>
              <div className="meal-date-control">
                <span className="meal-date-display">{formatDateSlash(date)}</span>
                <span className="meal-date-icon">
                  <CalendarIcon />
                </span>
                <input
                  id="mealDateInput"
                  className="meal-date-native"
                  type="date"
                  aria-label="날짜"
                  value={date}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.();
                    } catch {
                      // Browser handles native picker or does not support showPicker
                    }
                  }}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            </div>
            <div
              className={`meal-segment-group ${!editingMeal ? "has-batch" : ""}`}
              role="radiogroup"
              aria-label="끼니 선택"
            >
              {MEAL_TYPES.map((mt) => {
                const isActive = slotMode === mt;
                return (
                  <button
                    key={mt}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    className={`meal-segment-btn ${isActive ? "is-active" : ""}`}
                    onClick={() => handleSelectSlotMode(mt)}
                  >
                    {MEAL_TYPE_META[mt].label}
                  </button>
                );
              })}
              {!editingMeal && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={slotMode === "batch"}
                  className={`meal-segment-btn ${slotMode === "batch" ? "is-active" : ""}`}
                  onClick={() => handleSelectSlotMode("batch")}
                >
                  한번에
                </button>
              )}
            </div>
          </div>

          {/* 1.5 자주 먹는 음식 원터치 버튼 */}
          <div className="meal-section meal-fav-section">
            <div className="meal-meta-header">
              <span className="meal-label">자주 먹는 음식</span>
              <div className="meal-fav-header-actions">
                {favoriteFoods.length > 0 && (
                  <button
                    type="button"
                    className={`meal-inline-link ${favEditMode ? "is-active" : ""}`}
                    disabled={analyzing || saving}
                    onClick={() => {
                      setFavEditMode((v) => !v);
                      setShowQuickAddFav(false);
                    }}
                  >
                    {favEditMode ? "완료" : "편집"}
                  </button>
                )}
                <button
                  type="button"
                  className="meal-inline-link"
                  disabled={analyzing || saving}
                  onClick={() => {
                    setShowQuickAddFav((v) => !v);
                    setFavEditMode(false);
                  }}
                >
                  {showQuickAddFav ? "닫기" : "+ 등록"}
                </button>
              </div>
            </div>

            {showQuickAddFav && (
              <div className="meal-fav-form">
                <input
                  type="text"
                  className="meal-field-input"
                  placeholder="음식 이름 (예: 닭가슴살 100g, 프로틴 1스쿱)"
                  maxLength={60}
                  value={favNameDraft}
                  onChange={(e) => setFavNameDraft(e.target.value)}
                />
                <div className="meal-fav-macro-grid">
                  <div className="meal-fav-mini-field">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={10000}
                      placeholder="0"
                      aria-label="칼로리"
                      value={favCalDraft}
                      onChange={(e) => setFavCalDraft(e.target.value)}
                    />
                    <span>kcal</span>
                  </div>
                  <div className="meal-fav-mini-field">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={1000}
                      step={0.1}
                      placeholder="탄"
                      aria-label="탄수화물"
                      value={favCarbDraft}
                      onChange={(e) => setFavCarbDraft(e.target.value)}
                    />
                    <span>g</span>
                  </div>
                  <div className="meal-fav-mini-field">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={500}
                      step={0.1}
                      placeholder="단"
                      aria-label="단백질"
                      value={favProtDraft}
                      onChange={(e) => setFavProtDraft(e.target.value)}
                    />
                    <span>g</span>
                  </div>
                  <div className="meal-fav-mini-field">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={500}
                      step={0.1}
                      placeholder="지"
                      aria-label="지방"
                      value={favFatDraft}
                      onChange={(e) => setFavFatDraft(e.target.value)}
                    />
                    <span>g</span>
                  </div>
                </div>
                <div className="meal-fav-form-actions">
                  <button
                    type="button"
                    className="meal-inline-link"
                    disabled={savingFav}
                    onClick={() => setShowQuickAddFav(false)}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className="meal-fav-save-btn"
                    disabled={savingFav}
                    onClick={() => void handleQuickAddFavorite()}
                  >
                    {savingFav ? "저장 중" : "등록"}
                  </button>
                </div>
              </div>
            )}

            {favoriteFoods.length > 0 ? (
              <div className="meal-fav-list" role="list" aria-label="자주 먹는 음식 목록">
                {favoriteFoods.map((fav) => (
                  <button
                    key={fav.id}
                    type="button"
                    className={`meal-fav-chip ${favEditMode ? "is-editing" : ""}`}
                    disabled={analyzing || saving}
                    onClick={() => {
                      if (favEditMode) {
                        void handleDeleteFavorite(fav);
                      } else {
                        handleApplyFavorite(fav);
                      }
                    }}
                    title={
                      favEditMode
                        ? `"${fav.name}" 삭제`
                        : `${fav.name} · ${fav.calories}kcal (탄${fav.carbsG} 단${fav.proteinG} 지${fav.fatG})`
                    }
                  >
                    <span className="meal-fav-chip-name">{fav.name}</span>
                    {favEditMode ? (
                      <span className="meal-fav-chip-del" aria-label="삭제">
                        <MiniXIcon />
                      </span>
                    ) : (
                      <span className="meal-fav-chip-kcal">
                        {fav.calories.toLocaleString()}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              !showQuickAddFav && (
                <p className="meal-fav-empty">
                  자주 먹는 음식을 등록하거나 분석 결과에서 저장하면 한 번 눌러 바로 담을 수 있어요.
                </p>
              )
            )}
          </div>

          {/* 2. 먹은 음식 입력 (단일 / 여러 끼니 / 유튜브 링크) */}
          <div className="meal-section">
            <label htmlFor="mealInputText" className="meal-label">
              먹은 음식
            </label>
            <div className="meal-composer">
              <textarea
                id="mealInputText"
                className="meal-textarea"
                placeholder={
                  isBatchMode
                    ? "예: 점심 닭가슴살 도시락 1개, 저녁 연어포케, 간식 프로틴 쉐이크"
                    : "예: 닭가슴살 도시락 1개, 또는 유튜브 레시피 링크 붙여넣기"
                }
                maxLength={500}
                rows={3}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
              />

              {detectedYouTube && (
                <div className="meal-yt-bar">
                  <img
                    src={detectedYouTube.thumbnailUrl}
                    alt="유튜브 레시피 썸네일"
                    className="meal-yt-thumb"
                    referrerPolicy="no-referrer"
                  />
                  <div className="meal-yt-meta">
                    <span className="meal-thumb-title">
                      {detectedYouTube.isShorts
                        ? "유튜브 쇼츠 레시피"
                        : "유튜브 레시피 영상"}
                    </span>
                    <div
                      className="meal-yt-portions"
                      role="radiogroup"
                      aria-label="레시피 섭취 분량"
                    >
                      {(
                        [
                          ["serving", "1인분"],
                          ["whole", "전체"],
                          ["half", "절반"]
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          role="radio"
                          aria-checked={youtubePortion === mode}
                          disabled={analyzing}
                          className={`meal-yt-portion-btn ${youtubePortion === mode ? "is-active" : ""}`}
                          onClick={() => setYoutubePortion(mode)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="meal-inline-link danger"
                    disabled={analyzing}
                    onClick={() =>
                      setInputText((prev) => removeYouTubeUrlFromText(prev))
                    }
                  >
                    제거
                  </button>
                </div>
              )}

              {workerUrl && !detectedYouTube && (
                <div className="meal-composer-bar">
                  <button
                    type="button"
                    className={`meal-search-toggle ${useWebSearch ? "is-on" : ""}`}
                    aria-pressed={useWebSearch}
                    disabled={analyzing}
                    onClick={() => setUseWebSearch((v) => !v)}
                    title="시중 가공식품·편의점 제품일 때 켜면 공식 영양성분을 검색해요"
                  >
                    <span>제품 웹검색</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 3. 분석 실행 + 보조 토글(직접 입력 / 웹 검색 설정) */}
          <div className="meal-action-block">
            <button
              type="button"
              className={`meal-analyze-btn ${showNutritionFields ? "is-secondary" : "is-primary"}`}
              disabled={analyzing || saving}
              onClick={() => void handleAnalyze()}
            >
              {analyzing && <SpinnerIcon />}
              <span>
                {analyzing
                  ? analyzingText
                  : hasPopulatedResult
                    ? "다시 분석"
                    : detectedYouTube
                      ? "레시피 영상 분석"
                      : isBatchMode
                        ? "여러 끼니 분석"
                        : "영양성분 분석"}
              </span>
            </button>

            <div className="meal-utility-row">
              <button
                type="button"
                className="meal-utility-btn"
                onClick={handleToggleDirectInput}
              >
                <span>{showNutritionFields ? "영양 입력 접기" : "직접 입력"}</span>
                <ChevronIcon rotated={showNutritionFields} />
              </button>

              {showWorkerTrigger && (
                <button
                  type="button"
                  className="meal-utility-btn"
                  onClick={() => setShowWorkerConfig((v) => !v)}
                >
                  {showWorkerConfig ? "웹 검색 설정 닫기" : "웹 검색 설정"}
                </button>
              )}
            </div>

            {showWorkerConfig && (
              <div className="meal-worker-panel">
                <div className="meal-worker-desc">
                  Cloudflare Workers 주소(<code>https://...workers.dev</code>)를
                  입력해 시중 제품 검색을 연결할 수 있어요.
                </div>
                <div className="meal-worker-row">
                  <input
                    type="url"
                    className="meal-field-input"
                    placeholder="https://stair-search.계정.workers.dev"
                    value={workerUrlDraft}
                    onChange={(e) => setWorkerUrlDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className="meal-worker-save-btn"
                    disabled={testingWorker}
                    onClick={() => void handleTestAndSaveWorker()}
                  >
                    {testingWorker ? "확인 중" : "테스트 · 저장"}
                  </button>
                </div>
                {workerFeedback && (
                  <div className="meal-worker-feedback">
                    <span
                      className={`meal-status-dot ${workerFeedback.ok ? "is-verified" : "is-warn"}`}
                      aria-hidden="true"
                    />
                    <span>{workerFeedback.text}</span>
                  </div>
                )}
              </div>
            )}

            {analyzeError && (
              <div className="meal-error-box" role="alert">
                {analyzeError}
              </div>
            )}
          </div>

          {/* 4. 영양 명세표 (단일 식단 vs 여러 끼니 한 번에) */}
          {showNutritionFields && !isBatchMode && (
            <div className="meal-receipt">
              <div className="meal-receipt-head">
                <div className="meal-receipt-title-col">
                  <label htmlFor="mealTitleInput" className="meal-label">
                    식단 이름
                  </label>
                  <input
                    id="mealTitleInput"
                    className="meal-field-input"
                    type="text"
                    placeholder="분석 후 자동 입력"
                    maxLength={80}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                {parsedCal > 0 && (
                  <div className="meal-receipt-total" aria-label="합계 열량">
                    <span className="meal-receipt-total-num">
                      {parsedCal.toLocaleString()}
                    </span>
                    <span className="meal-receipt-total-unit">kcal</span>
                  </div>
                )}
              </div>

              {macroKcalSum > 0 && (
                <div className="meal-macro-ratio">
                  <div className="meal-macro-bar" aria-hidden="true">
                    {carbShare > 0 && (
                      <span
                        className="meal-macro-seg is-carb"
                        style={{ width: `${carbShare}%` }}
                      />
                    )}
                    {proteinShare > 0 && (
                      <span
                        className="meal-macro-seg is-protein"
                        style={{ width: `${proteinShare}%` }}
                      />
                    )}
                    {fatShare > 0 && (
                      <span
                        className="meal-macro-seg is-fat"
                        style={{ width: `${fatShare}%` }}
                      />
                    )}
                  </div>
                  <div className="meal-macro-legend">
                    <span>
                      <i className="meal-legend-dot is-carb" />
                      탄수 {carbShare}%
                    </span>
                    <span>
                      <i className="meal-legend-dot is-protein" />
                      단백 {proteinShare}%
                    </span>
                    <span>
                      <i className="meal-legend-dot is-fat" />
                      지방 {fatShare}%
                    </span>
                  </div>
                </div>
              )}

              <div className="meal-nutrition-grid">
                <div className="meal-num-cell">
                  <label htmlFor="mealCalInput" className="meal-num-label">
                    칼로리
                  </label>
                  <div className="meal-num-input-wrap">
                    <input
                      id="mealCalInput"
                      className="meal-num-input"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={10000}
                      placeholder="0"
                      value={calories}
                      onChange={(e) => setCalories(e.target.value)}
                    />
                    <span className="meal-num-unit">kcal</span>
                  </div>
                </div>

                <div className="meal-num-cell">
                  <label htmlFor="mealCarbInput" className="meal-num-label">
                    탄수화물
                  </label>
                  <div className="meal-num-input-wrap">
                    <input
                      id="mealCarbInput"
                      className="meal-num-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={1000}
                      step={0.1}
                      placeholder="0"
                      value={carbsG}
                      onChange={(e) => setCarbsG(e.target.value)}
                    />
                    <span className="meal-num-unit">g</span>
                  </div>
                </div>

                <div className="meal-num-cell">
                  <label htmlFor="mealProtInput" className="meal-num-label">
                    단백질
                  </label>
                  <div className="meal-num-input-wrap">
                    <input
                      id="mealProtInput"
                      className="meal-num-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={500}
                      step={0.1}
                      placeholder="0"
                      value={proteinG}
                      onChange={(e) => setProteinG(e.target.value)}
                    />
                    <span className="meal-num-unit">g</span>
                  </div>
                </div>

                <div className="meal-num-cell">
                  <label htmlFor="mealFatInput" className="meal-num-label">
                    지방
                  </label>
                  <div className="meal-num-input-wrap">
                    <input
                      id="mealFatInput"
                      className="meal-num-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={500}
                      step={0.1}
                      placeholder="0"
                      value={fatG}
                      onChange={(e) => setFatG(e.target.value)}
                    />
                    <span className="meal-num-unit">g</span>
                  </div>
                </div>
              </div>

              {items.length > 0 && (
                <ul className="meal-item-list" aria-label="분석된 음식 목록">
                  {items.map((it, i) => (
                    <li key={`${it.name}-${i}`} className="meal-item-row">
                      <span className="meal-item-name">
                        {it.name}
                        <span className="meal-item-amount">{it.amount}</span>
                      </span>
                      <span className="meal-item-right">
                        <span className="meal-item-kcal">{it.calories} kcal</span>
                        <button
                          type="button"
                          className="meal-item-remove"
                          aria-label={`${it.name} 빼기`}
                          onClick={() => handleRemoveReceiptItem(i)}
                        >
                          <MiniXIcon />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {aiComment && <p className="meal-coach-note">{aiComment}</p>}

              {renderSourceMeta()}

              <div className="meal-receipt-foot">
                <button
                  type="button"
                  className={`meal-fav-pin-btn ${matchedFavorite ? "is-saved" : ""}`}
                  disabled={savingFav || analyzing || !currentFavCandidateName}
                  onClick={() => void handleSaveCurrentAsFavorite()}
                >
                  <StarIcon filled={Boolean(matchedFavorite)} />
                  <span>
                    {matchedFavorite
                      ? "자주 먹는 음식 저장됨"
                      : "자주 먹는 음식으로 저장"}
                  </span>
                </button>
              </div>
            </div>
          )}

          {showNutritionFields && isBatchMode && (
            <div className="meal-receipt meal-batch-receipt">
              <div className="meal-batch-summary">
                <span className="meal-batch-count">총 {batchMeals.length}끼</span>
                <span className="meal-batch-total">
                  <strong>{batchSummary.calories.toLocaleString()} kcal</strong>
                  <span className="meal-batch-macros">
                    탄 {batchSummary.carbsG} · 단 {batchSummary.proteinG} · 지{" "}
                    {batchSummary.fatG}g
                  </span>
                </span>
              </div>

              <div className="meal-batch-list">
                {batchMeals.map((entry) => (
                  <div key={entry.key} className="meal-batch-card">
                    <div className="meal-batch-card-top">
                      <div className="meal-batch-type-pills" role="radiogroup" aria-label="끼니 구분">
                        {MEAL_TYPES.map((mt) => (
                          <button
                            key={mt}
                            type="button"
                            role="radio"
                            aria-checked={entry.mealType === mt}
                            className={`meal-batch-type-btn ${entry.mealType === mt ? "is-active" : ""}`}
                            onClick={() => updateBatchMeal(entry.key, { mealType: mt })}
                          >
                            {MEAL_TYPE_META[mt].label}
                          </button>
                        ))}
                      </div>
                      {batchMeals.length > 1 && (
                        <button
                          type="button"
                          className="meal-item-remove"
                          aria-label="끼니 제거"
                          onClick={() => removeBatchMeal(entry.key)}
                        >
                          <MiniXIcon />
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      className="meal-field-input"
                      placeholder={`${MEAL_TYPE_META[entry.mealType].label} 식단 이름`}
                      maxLength={80}
                      value={entry.title}
                      onChange={(e) =>
                        updateBatchMeal(entry.key, { title: e.target.value })
                      }
                    />

                    <div className="meal-fav-macro-grid">
                      <div className="meal-fav-mini-field">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={10000}
                          placeholder="0"
                          aria-label="칼로리"
                          value={entry.calories}
                          onChange={(e) =>
                            updateBatchMeal(entry.key, { calories: e.target.value })
                          }
                        />
                        <span>kcal</span>
                      </div>
                      <div className="meal-fav-mini-field">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={1000}
                          step={0.1}
                          placeholder="탄"
                          aria-label="탄수화물"
                          value={entry.carbsG}
                          onChange={(e) =>
                            updateBatchMeal(entry.key, { carbsG: e.target.value })
                          }
                        />
                        <span>g</span>
                      </div>
                      <div className="meal-fav-mini-field">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={500}
                          step={0.1}
                          placeholder="단"
                          aria-label="단백질"
                          value={entry.proteinG}
                          onChange={(e) =>
                            updateBatchMeal(entry.key, { proteinG: e.target.value })
                          }
                        />
                        <span>g</span>
                      </div>
                      <div className="meal-fav-mini-field">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={500}
                          step={0.1}
                          placeholder="지"
                          aria-label="지방"
                          value={entry.fatG}
                          onChange={(e) =>
                            updateBatchMeal(entry.key, { fatG: e.target.value })
                          }
                        />
                        <span>g</span>
                      </div>
                    </div>

                    {entry.items.length > 0 && (
                      <div className="meal-batch-items-line">
                        {entry.items
                          .map((it) => `${it.name} ${it.amount}`)
                          .join(" · ")}
                      </div>
                    )}
                    {entry.aiComment && (
                      <p className="meal-batch-note">{entry.aiComment}</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="meal-batch-foot">
                <button
                  type="button"
                  className="meal-inline-link"
                  onClick={() =>
                    setBatchMeals((prev) => [
                      ...prev,
                      createEmptyBatchDraft(pickNextUnusedMealType(prev))
                    ])
                  }
                >
                  + 끼니 추가
                </button>
              </div>

              {renderSourceMeta()}
            </div>
          )}
        </div>

        <div className="meal-modal-footer">
          <button
            className="meal-footer-btn"
            type="button"
            disabled={analyzing || saving}
            onClick={onClose}
          >
            취소
          </button>
          <button
            className={`meal-footer-btn ${showNutritionFields ? "is-primary" : ""}`}
            type="button"
            disabled={analyzing || saving}
            onClick={() => void handleSave()}
          >
            {saving
              ? "저장 중"
              : isBatchMode && validBatchCount > 0
                ? `${validBatchCount}끼 저장`
                : "식단 저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
