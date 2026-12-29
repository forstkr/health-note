import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
  ThinkingLevel,
  type Part
} from "firebase/ai";
import { CATEGORY_MAP } from "../constants/categories";
import type {
  BatchMealAnalysisResult,
  BatchMealEntry,
  DailyAiInsight,
  GroundingSource,
  MealAnalysisResult,
  MealLog,
  MealType,
  SearchVerificationStatus,
  UserBodyProfile,
  WeeklyAiInsight,
  YouTubePortionMode
} from "../types/diet";
import type { WorkoutLog } from "../types/workout";
import {
  formatBodyWeightPromptSummary,
  type BodyWeightEntry
} from "./bodyWeight";
import { app } from "./firebase";
import { clamp, formatDurationKo } from "./format";
import { extractJsonObject } from "./grounding";
import type { PreparedMealImage } from "./imageResize";
import {
  ACTIVITY_LABELS,
  GOAL_LABELS,
  MEAL_TYPE_META,
  normalizeDailyInsight,
  normalizeMealItem,
  normalizeWeeklyInsight
} from "./nutrition";
import {
  buildDirectProductSearchQuery,
  collectWebSources,
  formatSearchContextForPrompt,
  getSearchWorkerUrl,
  searchProductNutritionViaWorker
} from "./webSearch";
import { extractYouTubeVideo, type ExtractedYouTubeVideo } from "./youtube";

interface ModelAttempt {
  model: string;
  thinkingLevel: ThinkingLevel;
  timeoutMs?: number;
}

export const PRIMARY_GEMINI_MODEL = "gemini-3.5-flash-lite";

// Ultra-fast 1-2s chain for daily meal logging (Flash-Lite runs ~350 tok/s at MINIMAL thinking)
const FAST_MEAL_MODELS: readonly ModelAttempt[] = [
  { model: "gemini-3.5-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 10000 },
  { model: "gemini-3.6-flash", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 12000 },
  { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 16000 }
];

// Fast light-reasoning chain for YouTube recipe videos and daily/weekly coaching
const COACHING_AND_VIDEO_MODELS: readonly ModelAttempt[] = [
  { model: "gemini-3.5-flash-lite", thinkingLevel: ThinkingLevel.LOW },
  { model: "gemini-3.6-flash", thinkingLevel: ThinkingLevel.LOW },
  { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW }
];

const ai = getAI(app, { backend: new GoogleAIBackend() });

const mealFoodItemSchema = Schema.object({
  properties: {
    name: Schema.string({ description: "음식 또는 시중 제품 이름 (한국어)" }),
    amount: Schema.string({ description: "분량 (예: 150g, 1팩, 1스쿱, 반 공기, 2개)" }),
    calories: Schema.number({ description: "열량 (kcal)" }),
    carbsG: Schema.number({ description: "탄수화물 (g)" }),
    proteinG: Schema.number({ description: "단백질 (g)" }),
    fatG: Schema.number({ description: "지방 (g)" })
  }
});

const mealAnalysisSchema = Schema.object({
  properties: {
    title: Schema.string({
      description: "한 끼 식단을 대표하는 짧고 자연스러운 한국어 제목 (예: 닭가슴살 현미밥 정식)"
    }),
    items: Schema.array({
      description: "식단에 포함된 개별 음식 항목과 영양성분 목록",
      items: mealFoodItemSchema
    }),
    calories: Schema.number({ description: "전체 식단 합계 열량 (kcal)" }),
    carbsG: Schema.number({ description: "전체 식단 합계 탄수화물 (g)" }),
    proteinG: Schema.number({ description: "전체 식단 합계 단백질 (g)" }),
    fatG: Schema.number({ description: "전체 식단 합계 지방 (g)" }),
    aiComment: Schema.string({
      description: "사용자 목표를 고려한 친절하고 실용적인 한국어 한두 문장 피드백"
    }),
    usedNutritionLabelPhoto: Schema.boolean({
      description: "첨부된 사진의 영양정보/영양성분표 숫자를 직접 읽어 반영했다면 true, 아니면 false"
    })
  }
});

const batchMealAnalysisSchema = Schema.object({
  properties: {
    meals: Schema.array({
      description: "사용자가 입력한 여러 끼니를 아침/점심/저녁/간식별로 분리한 배열",
      items: Schema.object({
        properties: {
          mealType: Schema.string({
            description: "끼니 구분: 반드시 breakfast, lunch, dinner, snack 중 하나"
          }),
          title: Schema.string({
            description: "해당 끼니의 대표 한국어 제목 (예: 닭가슴살 도시락)"
          }),
          items: Schema.array({
            description: "해당 끼니에 포함된 개별 음식 목록",
            items: mealFoodItemSchema
          }),
          calories: Schema.number({ description: "해당 끼니 합계 열량 (kcal)" }),
          carbsG: Schema.number({ description: "해당 끼니 합계 탄수화물 (g)" }),
          proteinG: Schema.number({ description: "해당 끼니 합계 단백질 (g)" }),
          fatG: Schema.number({ description: "해당 끼니 합계 지방 (g)" }),
          aiComment: Schema.string({
            description: "해당 끼니에 대한 짧은 한국어 한 문장 피드백"
          })
        }
      })
    })
  }
});

const dailyInsightSchema = Schema.object({
  properties: {
    score: Schema.number({ description: "오늘 식단과 운동의 종합 균형 점수 (0~100 정수)" }),
    headline: Schema.string({
      description: "오늘 하루를 한눈에 요약하는 짧은 한국어 헤드라인 (30자 이내)"
    }),
    summary: Schema.string({
      description:
        "섭취 칼로리·탄단지와 오늘 운동량(천국의계단·웨이트) 및 사용자 목표를 종합한 2~3문장 맞춤 분석"
    }),
    goodPoints: Schema.array({
      description: "오늘 잘한 점 1~3가지 (짧은 한국어 문장)",
      items: Schema.string()
    }),
    suggestions: Schema.array({
      description: "보완할 점 또는 다음 식사/간식 구체적 추천 1~3가지 (짧은 한국어 문장)",
      items: Schema.string()
    })
  }
});

function isPermissionOrConfigError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || "");
  return (
    raw.includes("API has not been used") ||
    raw.includes("PERMISSION_DENIED") ||
    raw.includes("403") ||
    raw.includes("401") ||
    raw.includes("app-check") ||
    raw.includes("AppCheck") ||
    raw.includes("App Check")
  );
}

function extractCompactErrorReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || "");
  // Strip verbose Firebase AI URL prefix so the real HTTP status & reason are never truncated
  const stripped = raw
    .replace(/^(?:AI:\s*)?Error fetching from https?:\/\/[^\s]+?:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.slice(0, 260);
}

function formatAiError(err: unknown): Error {
  console.error("[GeminiDiet]", err);
  const raw = err instanceof Error ? err.message : String(err || "");
  if (
    raw.includes("app-check") ||
    raw.includes("AppCheck") ||
    raw.includes("App Check")
  ) {
    return new Error(
      "App Check 인증이 차단하고 있어요. Firebase 콘솔 > App Check > API에서 Firebase AI Logic 적용 해제(Unenforce)를 확인해 주세요."
    );
  }
  if (
    raw.includes("API has not been used") ||
    raw.includes("PERMISSION_DENIED") ||
    raw.includes("403")
  ) {
    return new Error(
      "Firebase AI Logic이 아직 활성화되지 않았거나 권한이 차단되었어요. Firebase 콘솔 > 빌드 > AI Logic 설정을 확인해 주세요."
    );
  }
  if (
    raw.includes("429") ||
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.toLowerCase().includes("quota") ||
    raw.toLowerCase().includes("rate limit")
  ) {
    return new Error("AI 요청 한도를 잠시 초과했어요. 1분 정도 뒤에 다시 시도해 주세요.");
  }
  if (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.toLowerCase().includes("overloaded")
  ) {
    return new Error("Gemini 서버가 일시적으로 혼잡해요. 잠시 후 다시 시도해 주세요.");
  }
  const shortDetail = extractCompactErrorReason(err);
  return new Error(
    shortDetail
      ? `Gemini AI 분석 중 오류가 발생했어요. (${shortDetail})`
      : "Gemini AI 분석 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요."
  );
}

async function generateStructuredJson<T>(
  schema: ReturnType<typeof Schema.object>,
  parts: Array<string | Part>,
  modelsToTry: readonly ModelAttempt[] = FAST_MEAL_MODELS,
  jsonFallbackHint?: string,
  defaultTimeoutMs = 14000,
  maxOutputTokens = 1536
): Promise<T> {
  let lastError: unknown = null;

  for (const attempt of modelsToTry) {
    const { model: modelName, thinkingLevel } = attempt;
    const timeoutMs = attempt.timeoutMs ?? defaultTimeoutMs;
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
          maxOutputTokens,
          thinkingConfig: {
            thinkingLevel
          }
        }
      });
      const result = await model.generateContent(parts, { timeout: timeoutMs });
      const text = result.response.text();
      return extractJsonObject<T>(text);
    } catch (err) {
      lastError = err;
      console.warn(`[GeminiDiet] model ${modelName} failed:`, err);
      if (isPermissionOrConfigError(err)) {
        throw formatAiError(err);
      }

      // If responseSchema or thinkingConfig caused a 400 validation error, retry once on the same model without them
      const msg = err instanceof Error ? err.message : String(err || "");
      if (msg.includes("400") && jsonFallbackHint) {
        try {
          const fallbackModel = getGenerativeModel(ai, {
            model: modelName,
            generationConfig: {
              responseMimeType: "application/json",
              maxOutputTokens
            }
          });
          const result = await fallbackModel.generateContent([...parts, jsonFallbackHint], {
            timeout: timeoutMs
          });
          const text = result.response.text();
          return extractJsonObject<T>(text);
        } catch (fallbackErr) {
          lastError = fallbackErr;
          console.warn(`[GeminiDiet] model ${modelName} no-schema fallback failed:`, fallbackErr);
          if (isPermissionOrConfigError(fallbackErr)) {
            throw formatAiError(fallbackErr);
          }
        }
      }
    }
  }

  throw formatAiError(lastError);
}

function buildProfilePromptBlock(profile: UserBodyProfile | null): string {
  if (!profile) {
    return "사용자 프로필: 미설정 (일반 성인 균형 식단 기준으로 분석해 주세요.)";
  }
  const genderKo = profile.gender === "male" ? "남성" : "여성";
  return [
    `사용자 프로필: ${genderKo}, 만 ${profile.age}세, ${profile.heightCm}cm, ${profile.weightKg}kg`,
    `활동량: ${ACTIVITY_LABELS[profile.activityLevel]}`,
    `목표: ${GOAL_LABELS[profile.goal]}`,
    `하루 목표 섭취량: ${profile.targetCalories}kcal (탄수화물 ${profile.targetCarbsG}g / 단백질 ${profile.targetProteinG}g / 지방 ${profile.targetFatG}g)`
  ].join("\n");
}

function buildImagePart(image: PreparedMealImage): Part {
  return {
    type: "inlineData",
    inlineData: {
      data: image.base64Data,
      mimeType: image.mimeType
    }
  };
}

function buildYouTubeVideoPart(video: ExtractedYouTubeVideo): Part {
  return {
    type: "fileData",
    fileData: {
      mimeType: "video/mp4",
      fileUri: video.canonicalUrl
    }
  };
}

const YOUTUBE_PORTION_GUIDE: Record<YouTubePortionMode, string> = {
  serving:
    "레시피가 1인분이면 전체 재료 기준, 2인분 이상 대량 레시피라면 완성된 요리의 '1인분' 기준으로 칼로리와 탄단지를 계산하세요.",
  whole:
    "영상에 나오는 레시피 전체 분량(완성된 요리 100%)을 모두 먹은 것으로 칼로리와 탄단지를 계산하세요.",
  half:
    "영상에 나오는 레시피 완성 분량의 정확히 절반(1/2)을 먹은 것으로 칼로리와 탄단지를 계산하세요."
};

async function analyzeYouTubeRecipeMeal(params: {
  youtube: ExtractedYouTubeVideo;
  portionMode: YouTubePortionMode;
  mealLabel: string;
  image: PreparedMealImage | null;
  profile: UserBodyProfile | null;
  onStatusChange?: (statusText: string) => void;
}): Promise<MealAnalysisResult> {
  const { youtube, portionMode, mealLabel, image, profile, onStatusChange } = params;
  onStatusChange?.("유튜브 레시피 영상 분석 중");

  const promptLines = [
    "당신은 한국 요리 레시피와 운동 영양학에 정통한 전문 영양사 AI입니다.",
    "첨부된 유튜브 레시피 영상의 화면(자막, 계량, 재료 표기, 조리 과정)과 음성을 꼼꼼히 확인해 요리에 들어간 모든 식재료와 양념(식용유·소스·설탕 등 포함)을 파악하고 칼로리와 탄수화물·단백질·지방을 정확하게 계산해 주세요.",
    "중요 규칙:",
    `1. 섭취 분량 기준: ${YOUTUBE_PORTION_GUIDE[portionMode]}`,
    "2. 사용자가 아래 메모에 먹은 양이나 변경 사항(예: '소스 반만 넣음', '밥 추가', '닭가슴살 100g 추가', '2/3만 먹음')을 적었다면 그 내용을 최우선으로 반영하세요.",
    "3. items 배열에는 레시피에 사용된 핵심 재료(및 주요 칼로리 소스/기름)를 재료별로 분량과 함께 정리해 주세요. (예: 닭가슴살 150g, 올리브유 1큰술)",
    "4. 영상 속에서 크리에이터가 총 칼로리나 탄단지를 직접 언급했다면 참고하되, 실제 재료량과 큰 차이가 없는지 검증해 현실적으로 계산하세요.",
    "5. 합계 calories, carbsG, proteinG, fatG 값은 items 합계와 정확히 일치하게 맞춰 주세요.",
    "6. title에는 영상의 요리 이름을 짧고 자연스러운 한국어로 적고(예: 양배추 닭가슴살 볶음), aiComment에는 이 레시피의 영양 장점과 다이어트/운동 관점 팁(예: 나트륨·기름 조절 팁 등)을 한두 문장으로 적어 주세요.",
    "7. 모든 텍스트는 자연스러운 한국어로 작성하세요.",
    "",
    `끼니: ${mealLabel}`,
    youtube.remainingText
      ? `사용자 추가 메모: ${youtube.remainingText}`
      : "사용자 추가 메모: 없음",
    buildProfilePromptBlock(profile)
  ];

  const parts: Array<string | Part> = [
    buildYouTubeVideoPart(youtube),
    promptLines.join("\n")
  ];
  if (image) {
    parts.push(buildImagePart(image));
  }

  let raw: Partial<MealAnalysisResult>;
  try {
    raw = await generateStructuredJson<Partial<MealAnalysisResult>>(
      mealAnalysisSchema,
      parts,
      COACHING_AND_VIDEO_MODELS,
      '반드시 다음 JSON 형식만 출력하세요: {"title":"요리명","items":[{"name":"재료","amount":"100g","calories":0,"carbsG":0,"proteinG":0,"fatG":0}],"calories":0,"carbsG":0,"proteinG":0,"fatG":0,"aiComment":"피드백","usedNutritionLabelPhoto":false}',
      45000,
      2048
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || "");
    if (
      msg.includes("400") ||
      msg.includes("404") ||
      msg.includes("INVALID_ARGUMENT") ||
      msg.toLowerCase().includes("unable to process") ||
      msg.toLowerCase().includes("video")
    ) {
      throw new Error(
        "유튜브 영상을 읽지 못했어요. 공개 영상인지 확인하거나, 영상이 너무 길다면 레시피 재료를 복사해서 붙여넣어 주세요."
      );
    }
    throw err;
  }

  const items = Array.isArray(raw.items)
    ? raw.items
        .slice(0, 30)
        .map((it) => normalizeMealItem(it))
        .filter((it): it is NonNullable<typeof it> => it !== null)
    : [];

  const sumCal = items.reduce((s, it) => s + it.calories, 0);
  const sumCarbs = items.reduce((s, it) => s + it.carbsG, 0);
  const sumProtein = items.reduce((s, it) => s + it.proteinG, 0);
  const sumFat = items.reduce((s, it) => s + it.fatG, 0);

  const calories = clamp(Math.round(Number(raw.calories) || sumCal), 0, 10000);
  const carbsG = Math.round(clamp(Number(raw.carbsG) || sumCarbs, 0, 1000) * 10) / 10;
  const proteinG = Math.round(clamp(Number(raw.proteinG) || sumProtein, 0, 500) * 10) / 10;
  const fatG = Math.round(clamp(Number(raw.fatG) || sumFat, 0, 500) * 10) / 10;

  return {
    title:
      String(raw.title || "유튜브 레시피 식단").trim().slice(0, 80) ||
      "유튜브 레시피 식단",
    items,
    calories,
    carbsG,
    proteinG,
    fatG,
    aiComment: String(raw.aiComment || "").trim().slice(0, 600),
    searchStatus: "youtube_video",
    groundingSources: [
      {
        title: youtube.isShorts ? "유튜브 쇼츠 레시피 보기" : "유튜브 레시피 영상 보기",
        uri: youtube.canonicalUrl
      }
    ],
    webSearchQueries: []
  };
}

export async function analyzeMealWithGemini(params: {
  mealType: MealType;
  inputText: string;
  image: PreparedMealImage | null;
  profile: UserBodyProfile | null;
  youtubePortion?: YouTubePortionMode;
  useWebSearch?: boolean;
  onStatusChange?: (statusText: string) => void;
}): Promise<MealAnalysisResult> {
  const {
    mealType,
    inputText,
    image,
    profile,
    youtubePortion = "serving",
    useWebSearch = false,
    onStatusChange
  } = params;
  const mealLabel = MEAL_TYPE_META[mealType].label;

  // If the user pasted a YouTube recipe URL, analyze the video directly with Gemini multimodal video understanding
  const youtubeVideo = extractYouTubeVideo(inputText);
  if (youtubeVideo) {
    return analyzeYouTubeRecipeMeal({
      youtube: youtubeVideo,
      portionMode: youtubePortion,
      mealLabel,
      image,
      profile,
      onStatusChange
    });
  }

  const workerUrl = getSearchWorkerUrl();

  let searchStatus: SearchVerificationStatus = "estimated";
  let searchNote: string | undefined;
  let webSearchContext = "";
  let groundingSources: GroundingSource[] = [];
  let webSearchQueries: string[] = [];

  // Optional direct Tavily product search (skips slow AI planner call -> runs only when user enables web search)
  if (useWebSearch && inputText.trim()) {
    if (!workerUrl) {
      searchStatus = "unconfigured";
    } else {
      const directQuery = buildDirectProductSearchQuery(inputText);
      if (directQuery) {
        try {
          onStatusChange?.("제품 영양성분 검색 중");
          const searchRes = await searchProductNutritionViaWorker(workerUrl, directQuery);
          const formatted = formatSearchContextForPrompt([searchRes]);
          if (formatted) {
            webSearchContext = formatted;
            groundingSources = collectWebSources([searchRes]);
            webSearchQueries = [searchRes.query];
            searchStatus = "web_searched";
          } else {
            searchStatus = "estimated";
            searchNote = "웹 검색에서 일치하는 영양성분 문서를 찾지 못해 추정치로 계산했어요.";
          }
        } catch (err) {
          searchStatus = "search_failed";
          searchNote =
            err instanceof Error ? err.message : "웹 검색 단계에서 오류가 발생했어요.";
        }
      }
    }
  }

  // Fast single-call structured nutrition calculation (Gemini 3.5 Flash-Lite at MINIMAL thinking: ~1-2s)
  onStatusChange?.("영양성분 계산 중");

  const promptLines = [
    "한국 음식·운동 영양사 AI로서 식단(텍스트/사진)의 칼로리와 탄·단·지를 정확히 계산하세요.",
    "규칙:",
    "1. 영양정보/영양성분표 사진이면 표 숫자를 그대로 읽고 먹은 분량에 맞춰 계산하며 usedNutritionLabelPhoto=true로 설정.",
    "2. 아래 [웹 검색 결과]가 있으면 시중 제품 공식 수치를 우선 반영.",
    "3. 일반 음식·집밥은 한국 식약처 영양성분 DB 기준으로 현실적 추정.",
    "4. 합계(calories/carbsG/proteinG/fatG)는 items 합계와 일치시키고 모든 텍스트는 자연스러운 한국어로 간결하게 작성.",
    "",
    `끼니: ${mealLabel}`,
    inputText.trim()
      ? `식단 입력: ${inputText.trim()}`
      : "식단 입력: 없음 (첨부된 사진 기준 분석)",
    buildProfilePromptBlock(profile)
  ];

  if (webSearchContext) {
    promptLines.push(
      "",
      "[웹 검색 결과]",
      webSearchContext,
      "[/웹 검색 결과]"
    );
  }

  const parts: Array<string | Part> = [promptLines.join("\n")];
  if (image) {
    parts.push(buildImagePart(image));
  }

  const raw = await generateStructuredJson<
    Partial<MealAnalysisResult> & { usedNutritionLabelPhoto?: boolean }
  >(
    mealAnalysisSchema,
    parts,
    FAST_MEAL_MODELS,
    '반드시 다음 JSON 형식만 출력하세요: {"title":"식단명","items":[{"name":"음식","amount":"1개","calories":0,"carbsG":0,"proteinG":0,"fatG":0}],"calories":0,"carbsG":0,"proteinG":0,"fatG":0,"aiComment":"피드백","usedNutritionLabelPhoto":false}',
    12000,
    1280
  );

  if (raw.usedNutritionLabelPhoto) {
    searchStatus = "label_photo";
  }

  const items = Array.isArray(raw.items)
    ? raw.items
        .slice(0, 30)
        .map((it) => normalizeMealItem(it))
        .filter((it): it is NonNullable<typeof it> => it !== null)
    : [];

  const sumCal = items.reduce((s, it) => s + it.calories, 0);
  const sumCarbs = items.reduce((s, it) => s + it.carbsG, 0);
  const sumProtein = items.reduce((s, it) => s + it.proteinG, 0);
  const sumFat = items.reduce((s, it) => s + it.fatG, 0);

  const calories = clamp(Math.round(Number(raw.calories) || sumCal), 0, 10000);
  const carbsG = Math.round(clamp(Number(raw.carbsG) || sumCarbs, 0, 1000) * 10) / 10;
  const proteinG = Math.round(clamp(Number(raw.proteinG) || sumProtein, 0, 500) * 10) / 10;
  const fatG = Math.round(clamp(Number(raw.fatG) || sumFat, 0, 500) * 10) / 10;

  return {
    title:
      String(raw.title || `${mealLabel} 식단`).trim().slice(0, 80) || `${mealLabel} 식단`,
    items,
    calories,
    carbsG,
    proteinG,
    fatG,
    aiComment: String(raw.aiComment || "").trim().slice(0, 600),
    searchStatus,
    ...(searchNote ? { searchNote } : {}),
    groundingSources,
    webSearchQueries
  };
}

function normalizeBatchMealType(raw: unknown): MealType {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "breakfast" || s === "아침" || s === "조식" || s === "아점") return "breakfast";
  if (s === "lunch" || s === "점심" || s === "중식") return "lunch";
  if (s === "dinner" || s === "저녁" || s === "석식") return "dinner";
  if (s === "snack" || s === "간식" || s === "야식" || s === "디저트") return "snack";
  return "lunch";
}

export async function analyzeBatchMealsWithGemini(params: {
  inputText: string;
  profile: UserBodyProfile | null;
  useWebSearch?: boolean;
  onStatusChange?: (statusText: string) => void;
}): Promise<BatchMealAnalysisResult> {
  const { inputText, profile, useWebSearch = false, onStatusChange } = params;
  const workerUrl = getSearchWorkerUrl();

  let searchStatus: SearchVerificationStatus = "estimated";
  let searchNote: string | undefined;
  let webSearchContext = "";
  let groundingSources: GroundingSource[] = [];
  let webSearchQueries: string[] = [];

  if (useWebSearch && inputText.trim()) {
    if (!workerUrl) {
      searchStatus = "unconfigured";
    } else {
      const directQuery = buildDirectProductSearchQuery(inputText);
      if (directQuery) {
        try {
          onStatusChange?.("제품 영양성분 검색 중");
          const searchRes = await searchProductNutritionViaWorker(workerUrl, directQuery);
          const formatted = formatSearchContextForPrompt([searchRes]);
          if (formatted) {
            webSearchContext = formatted;
            groundingSources = collectWebSources([searchRes]);
            webSearchQueries = [searchRes.query];
            searchStatus = "web_searched";
          } else {
            searchNote = "웹 검색에서 일치하는 영양성분 문서를 찾지 못해 추정치로 계산했어요.";
          }
        } catch (err) {
          searchStatus = "search_failed";
          searchNote =
            err instanceof Error ? err.message : "웹 검색 단계에서 오류가 발생했어요.";
        }
      }
    }
  }

  onStatusChange?.("여러 끼니 한 번에 계산 중");

  const promptLines = [
    "한국 음식·운동 영양사 AI로서 사용자가 한 번에 입력한 여러 끼니(아침/점심/저녁/간식)를 끼니별로 분리하고 각각의 칼로리·탄·단·지를 정확히 계산하세요.",
    "규칙:",
    "1. meals 배열에 입력된 끼니만 빠짐없이 분리해 담으세요. (예: 점심+저녁+간식을 썼으면 3개 요소, 아침+점심만 썼으면 2개 요소)",
    "2. mealType은 반드시 breakfast(아침), lunch(점심), dinner(저녁), snack(간식/야식) 중 하나를 사용하세요.",
    "3. 아래 [웹 검색 결과]가 있으면 시중 제품 공식 수치를 우선 반영하고, 일반 음식은 한국 식약처 영양성분 DB 기준으로 현실적 추정하세요.",
    "4. 각 끼니의 calories/carbsG/proteinG/fatG는 해당 끼니의 items 합계와 정확히 일치시키세요.",
    "5. 모든 텍스트는 자연스러운 한국어로 간결하게 작성하세요.",
    "",
    `사용자 입력:\n${inputText.trim()}`,
    buildProfilePromptBlock(profile)
  ];

  if (webSearchContext) {
    promptLines.push("", "[웹 검색 결과]", webSearchContext, "[/웹 검색 결과]");
  }

  const raw = await generateStructuredJson<{
    meals?: Array<Partial<BatchMealEntry> & { mealType?: unknown }>;
  }>(
    batchMealAnalysisSchema,
    [promptLines.join("\n")],
    FAST_MEAL_MODELS,
    '반드시 다음 JSON 형식만 출력하세요: {"meals":[{"mealType":"lunch","title":"식단명","items":[{"name":"음식","amount":"1인분","calories":0,"carbsG":0,"proteinG":0,"fatG":0}],"calories":0,"carbsG":0,"proteinG":0,"fatG":0,"aiComment":"피드백"}]}',
    14000,
    2048
  );

  const rawMeals = Array.isArray(raw.meals) ? raw.meals : [];
  const meals: BatchMealEntry[] = rawMeals
    .slice(0, 8)
    .map((m) => {
      const mealType = normalizeBatchMealType(m.mealType);
      const items = Array.isArray(m.items)
        ? m.items
            .slice(0, 20)
            .map((it) => normalizeMealItem(it))
            .filter((it): it is NonNullable<typeof it> => it !== null)
        : [];
      const sumCal = items.reduce((s, it) => s + it.calories, 0);
      const sumCarbs = items.reduce((s, it) => s + it.carbsG, 0);
      const sumProtein = items.reduce((s, it) => s + it.proteinG, 0);
      const sumFat = items.reduce((s, it) => s + it.fatG, 0);

      const calories = clamp(Math.round(Number(m.calories) || sumCal), 0, 10000);
      const carbsG = Math.round(clamp(Number(m.carbsG) || sumCarbs, 0, 1000) * 10) / 10;
      const proteinG =
        Math.round(clamp(Number(m.proteinG) || sumProtein, 0, 500) * 10) / 10;
      const fatG = Math.round(clamp(Number(m.fatG) || sumFat, 0, 500) * 10) / 10;

      return {
        mealType,
        title:
          String(m.title || `${MEAL_TYPE_META[mealType].label} 식단`)
            .trim()
            .slice(0, 80) || `${MEAL_TYPE_META[mealType].label} 식단`,
        items,
        calories,
        carbsG,
        proteinG,
        fatG,
        aiComment: String(m.aiComment || "").trim().slice(0, 600)
      };
    })
    .filter((m) => m.calories > 0 || m.items.length > 0 || Boolean(m.title));

  if (meals.length === 0) {
    throw new Error("끼니별 식단을 파악하지 못했어요. 예: 점심 김치찌개, 저녁 닭가슴살");
  }

  return {
    meals,
    searchStatus,
    ...(searchNote ? { searchNote } : {}),
    groundingSources,
    webSearchQueries
  };
}

export async function analyzeDailyNutritionWithGemini(params: {
  date: string;
  meals: MealLog[];
  workouts: WorkoutLog[];
  profile: UserBodyProfile | null;
  bodyWeights?: BodyWeightEntry[];
}): Promise<DailyAiInsight> {
  const { date, meals, workouts, profile, bodyWeights } = params;

  const totalCalories = meals.reduce((s, m) => s + m.calories, 0);
  const totalCarbs = Math.round(meals.reduce((s, m) => s + m.carbsG, 0) * 10) / 10;
  const totalProtein = Math.round(meals.reduce((s, m) => s + m.proteinG, 0) * 10) / 10;
  const totalFat = Math.round(meals.reduce((s, m) => s + m.fatG, 0) * 10) / 10;

  const mealLines = meals.map(
    (m) =>
      `- [${MEAL_TYPE_META[m.mealType].label}] ${m.title}: ${m.calories}kcal (탄 ${m.carbsG}g / 단 ${m.proteinG}g / 지 ${m.fatG}g)`
  );

  const workoutLines = workouts.map((w) => {
    const catLabel = (CATEGORY_MAP[w.category] || CATEGORY_MAP.stair).label;
    const lvInfo =
      w.avgLevel != null ? `, 평균 LV ${w.avgLevel} / 최고 LV ${w.maxLevel ?? "-"}` : "";
    return `- [${catLabel}] ${w.title} (${formatDurationKo(w.durationSec)}${lvInfo})`;
  });

  const workoutSummary =
    workouts.length > 0
      ? workouts
          .map((w) => {
            const catLabel = (CATEGORY_MAP[w.category] || CATEGORY_MAP.stair).label;
            return `${catLabel} ${formatDurationKo(w.durationSec)}`;
          })
          .join(" · ")
          .slice(0, 300)
      : "운동 기록 없음";

  const weightTrendLine = formatBodyWeightPromptSummary(bodyWeights ?? [], date);

  const prompt = [
    "당신은 사용자의 운동 기록(천국의계단·웨이트)과 식단을 함께 분석해 주는 퍼스널 트레이너 겸 영양 코치 AI입니다.",
    "아래 데이터를 바탕으로 오늘 하루 영양 균형과 운동량 대비 섭취 상태를 평가하고, 실천하기 쉬운 맞춤 조언을 한국어로 제공해 주세요.",
    "과장하거나 의학적 진단을 내리지 말고, 현실적이고 따뜻한 톤으로 구체적인 음식·단백질·탄수화물 가이드를 제시하세요.",
    "",
    `분석 날짜: ${date}`,
    buildProfilePromptBlock(profile),
    ...(weightTrendLine ? [weightTrendLine] : []),
    "",
    `[오늘 식단 합계] ${totalCalories}kcal (탄수화물 ${totalCarbs}g / 단백질 ${totalProtein}g / 지방 ${totalFat}g)`,
    mealLines.length > 0 ? mealLines.join("\n") : "- 기록된 식단 없음",
    "",
    "[오늘 운동 기록]",
    workoutLines.length > 0 ? workoutLines.join("\n") : "- 오늘 기록된 운동 없음"
  ].join("\n");

  const raw = await generateStructuredJson<{
    score?: number;
    headline?: string;
    summary?: string;
    goodPoints?: string[];
    suggestions?: string[];
  }>(dailyInsightSchema, [prompt], COACHING_AND_VIDEO_MODELS, undefined, 16000, 1536);

  const normalized = normalizeDailyInsight({
    date,
    score: raw.score ?? 78,
    headline: raw.headline || "오늘의 식단·운동 맞춤 분석",
    summary: raw.summary || "오늘 기록된 식단과 운동을 분석했어요.",
    goodPoints: raw.goodPoints ?? [],
    suggestions: raw.suggestions ?? [],
    workoutSummary,
    mealCalories: totalCalories,
    updatedAt: new Date().toISOString()
  });

  if (!normalized) {
    throw new Error("분석 결과를 정리하는 중 오류가 발생했어요.");
  }
  return normalized;
}

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

export async function analyzeWeeklyNutritionWithGemini(params: {
  weekStart: string;
  weekEnd: string;
  weekDates: string[];
  meals: MealLog[];
  workouts: WorkoutLog[];
  profile: UserBodyProfile | null;
  bodyWeights?: BodyWeightEntry[];
}): Promise<WeeklyAiInsight> {
  const { weekStart, weekEnd, weekDates, meals, workouts, profile, bodyWeights } = params;

  const mealsByDate: Record<string, MealLog[]> = {};
  meals.forEach((m) => {
    if (!mealsByDate[m.date]) mealsByDate[m.date] = [];
    mealsByDate[m.date].push(m);
  });

  const workoutsByDate: Record<string, WorkoutLog[]> = {};
  workouts.forEach((w) => {
    if (!workoutsByDate[w.date]) workoutsByDate[w.date] = [];
    workoutsByDate[w.date].push(w);
  });

  const weightByDate: Record<string, number> = {};
  (bodyWeights ?? []).forEach((bw) => {
    weightByDate[bw.date] = bw.weightKg;
  });

  const mealDates = weekDates.filter((d) => (mealsByDate[d]?.length ?? 0) > 0);
  const workoutDates = weekDates.filter((d) => (workoutsByDate[d]?.length ?? 0) > 0);

  const totalWeekCal = meals.reduce((s, m) => s + m.calories, 0);
  const totalWeekCarbs = meals.reduce((s, m) => s + m.carbsG, 0);
  const totalWeekProtein = meals.reduce((s, m) => s + m.proteinG, 0);
  const totalWeekFat = meals.reduce((s, m) => s + m.fatG, 0);

  const mealDaysCount = mealDates.length;
  const workoutDaysCount = workoutDates.length;

  const avgDailyCalories =
    mealDaysCount > 0 ? Math.round(totalWeekCal / mealDaysCount) : 0;
  const avgDailyCarbs =
    mealDaysCount > 0 ? Math.round((totalWeekCarbs / mealDaysCount) * 10) / 10 : 0;
  const avgDailyProtein =
    mealDaysCount > 0 ? Math.round((totalWeekProtein / mealDaysCount) * 10) / 10 : 0;
  const avgDailyFat =
    mealDaysCount > 0 ? Math.round((totalWeekFat / mealDaysCount) * 10) / 10 : 0;

  const totalWorkoutSec = workouts.reduce(
    (s, w) => s + (Number(w.durationSec) || 0),
    0
  );
  const workoutSummary =
    workouts.length > 0
      ? `운동 ${workouts.length}회 · ${formatDurationKo(totalWorkoutSec)}`
      : "운동 기록 없음";

  const dayLedger = weekDates.map((d, idx) => {
    const wd = WEEKDAY_KO[idx] ?? "";
    const dm = mealsByDate[d] ?? [];
    const dw = workoutsByDate[d] ?? [];
    const shortD = d.slice(5).replace("-", "/");

    const mealPart =
      dm.length > 0
        ? `식단 ${dm.reduce((s, m) => s + m.calories, 0)}kcal (탄${Math.round(
            dm.reduce((s, m) => s + m.carbsG, 0)
          )}/단${Math.round(dm.reduce((s, m) => s + m.proteinG, 0))}/지${Math.round(
            dm.reduce((s, m) => s + m.fatG, 0)
          )}g, ${dm.length}끼)`
        : "식단 미기록";

    const workoutPart =
      dw.length > 0
        ? dw
            .map((w) => {
              const catLabel = (CATEGORY_MAP[w.category] || CATEGORY_MAP.stair).label;
              const lv = w.maxLevel != null ? ` 최고LV${w.maxLevel}` : "";
              return `${catLabel} ${formatDurationKo(w.durationSec)}${lv}`;
            })
            .join(", ")
        : "휴식";

    const weightPart =
      weightByDate[d] !== undefined ? ` | 체중: ${weightByDate[d].toFixed(1)}kg` : "";

    return `- ${shortD}(${wd}): ${mealPart} | 운동: ${workoutPart}${weightPart}`;
  });

  const weightTrendLine = formatBodyWeightPromptSummary(bodyWeights ?? [], weekEnd);

  const prompt = [
    "당신은 사용자의 일주일 운동 기록(천국의계단·웨이트)과 식단 흐름을 종합 분석해 주는 퍼스널 트레이너 겸 영양 코치 AI입니다.",
    "아래 일주일 데이터를 바탕으로 주간 꾸준함, 요일별 패턴, 목표 대비 칼로리·단백질 추세, 운동과 회복 균형을 평가하고 다음 주에 실천할 구체적인 조언을 한국어로 작성해 주세요.",
    "식단이 미기록된 날은 안 먹은 게 아니라 기록하지 않은 날일 수 있으므로, 식단 기록일 기준 일평균을 중심으로 현실적이고 따뜻하게 피드백해 주세요.",
    "",
    `분석 주간: ${weekStart} - ${weekEnd} (7일)`,
    buildProfilePromptBlock(profile),
    ...(weightTrendLine ? [weightTrendLine] : []),
    "",
    `[주간 요약] 운동 ${workouts.length}회 (${workoutDaysCount}일, 총 ${formatDurationKo(totalWorkoutSec)}) · 식단 기록 ${mealDaysCount}일 (기록일 기준 일평균 ${avgDailyCalories}kcal / 탄 ${avgDailyCarbs}g / 단 ${avgDailyProtein}g / 지 ${avgDailyFat}g)`,
    "",
    "[요일별 상세 기록]",
    ...dayLedger
  ].join("\n");

  const raw = await generateStructuredJson<{
    score?: number;
    headline?: string;
    summary?: string;
    goodPoints?: string[];
    suggestions?: string[];
  }>(dailyInsightSchema, [prompt], COACHING_AND_VIDEO_MODELS, undefined, 18000, 1536);

  const normalized = normalizeWeeklyInsight({
    weekStart,
    weekEnd,
    score: raw.score ?? 78,
    headline: raw.headline || "이번 주 식단·운동 종합 분석",
    summary: raw.summary || "이번 주 기록된 식단과 운동 흐름을 분석했어요.",
    goodPoints: raw.goodPoints ?? [],
    suggestions: raw.suggestions ?? [],
    workoutSummary,
    avgDailyCalories,
    mealDaysCount,
    workoutDaysCount,
    updatedAt: new Date().toISOString()
  });

  if (!normalized) {
    throw new Error("주간 분석 결과를 정리하는 중 오류가 발생했어요.");
  }
  return normalized;
}
