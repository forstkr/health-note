import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
  type Part
} from "firebase/ai";
import { CATEGORY_MAP } from "../constants/categories";
import type {
  DailyAiInsight,
  MealAnalysisResult,
  MealLog,
  MealType,
  UserBodyProfile
} from "../types/diet";
import type { WorkoutLog } from "../types/workout";
import { app } from "./firebase";
import { clamp, formatDurationKo } from "./format";
import {
  extractGroundingInfo,
  extractJsonObject,
  type ExtractedGroundingInfo
} from "./grounding";
import type { PreparedMealImage } from "./imageResize";
import {
  ACTIVITY_LABELS,
  GOAL_LABELS,
  MEAL_TYPE_META,
  normalizeDailyInsight,
  normalizeMealItem
} from "./nutrition";

export const PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";
const FALLBACK_GEMINI_MODEL = "gemini-3.8-flash";

const ai = getAI(app, { backend: new GoogleAIBackend() });

const mealAnalysisSchema = Schema.object({
  properties: {
    title: Schema.string({
      description: "한 끼 식단을 대표하는 짧고 자연스러운 한국어 제목 (예: 닭가슴살 현미밥 정식)"
    }),
    items: Schema.array({
      description: "식단에 포함된 개별 음식 항목과 추정/검색된 영양성분 목록",
      items: Schema.object({
        properties: {
          name: Schema.string({ description: "음식 또는 시중 제품 이름 (한국어)" }),
          amount: Schema.string({ description: "분량 (예: 150g, 1팩, 반 공기, 2개)" }),
          calories: Schema.number({ description: "열량 (kcal)" }),
          carbsG: Schema.number({ description: "탄수화물 (g)" }),
          proteinG: Schema.number({ description: "단백질 (g)" }),
          fatG: Schema.number({ description: "지방 (g)" })
        }
      })
    }),
    calories: Schema.number({ description: "전체 식단 합계 열량 (kcal)" }),
    carbsG: Schema.number({ description: "전체 식단 합계 탄수화물 (g)" }),
    proteinG: Schema.number({ description: "전체 식단 합계 단백질 (g)" }),
    fatG: Schema.number({ description: "전체 식단 합계 지방 (g)" }),
    aiComment: Schema.string({
      description: "사용자 목표를 고려한 친절하고 실용적인 한국어 한두 문장 피드백"
    })
  }
});

const MEAL_JSON_FALLBACK_INSTRUCTION = [
  "",
  "반드시 아래 JSON 형식만 출력하세요. 다른 설명 문장이나 마크다운은 넣지 마세요:",
  '{',
  '  "title": "짧은 한국어 식단 제목",',
  '  "items": [{"name": "음식/제품명", "amount": "분량", "calories": 0, "carbsG": 0, "proteinG": 0, "fatG": 0}],',
  '  "calories": 0,',
  '  "carbsG": 0,',
  '  "proteinG": 0,',
  '  "fatG": 0,',
  '  "aiComment": "친절한 한국어 한두 문장 피드백"',
  "}"
].join("\n");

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
    raw.includes("app-check") ||
    raw.includes("AppCheck")
  );
}

function formatAiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err || "");
  if (raw.includes("API has not been used") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return new Error(
      "Firebase AI Logic이 아직 활성화되지 않았거나 App Check가 차단하고 있어요. Firebase 콘솔 > 빌드 > AI Logic에서 Gemini Developer API를 활성화해 주세요."
    );
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED") || raw.includes("quota")) {
    return new Error("AI 요청 한도를 잠시 초과했어요. 1분 정도 뒤에 다시 시도해 주세요.");
  }
  if (raw.includes("app-check") || raw.includes("AppCheck")) {
    return new Error(
      "App Check 인증이 필요해요. Firebase 콘솔 > App Check에서 설정을 확인해 주세요."
    );
  }
  return new Error("Gemini AI 분석 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.");
}

interface StructuredJsonResult<T> {
  data: T;
  grounding: ExtractedGroundingInfo;
}

async function generateStructuredJson<T>(
  schema: ReturnType<typeof Schema.object>,
  parts: Array<string | Part>,
  options?: {
    enableGoogleSearch?: boolean;
    jsonFallbackInstruction?: string;
  }
): Promise<StructuredJsonResult<T>> {
  const modelsToTry = [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL];
  const enableGoogleSearch = Boolean(options?.enableGoogleSearch);
  let lastError: unknown = null;

  for (const modelName of modelsToTry) {
    if (enableGoogleSearch) {
      // 1) Try Google Search Grounding + Structured JSON Schema together
      try {
        const model = getGenerativeModel(ai, {
          model: modelName,
          tools: [{ googleSearch: {} }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
            responseSchema: schema
          }
        });
        const result = await model.generateContent(parts);
        const text = result.response.text();
        const grounding = extractGroundingInfo(
          result.response.candidates?.[0]?.groundingMetadata
        );
        return { data: extractJsonObject<T>(text), grounding };
      } catch (err) {
        lastError = err;
        if (isPermissionOrConfigError(err)) {
          throw formatAiError(err);
        }

        // 2) If tools + responseSchema is unsupported (400 / invalid argument / parse error),
        // retry on the same model with Google Search Grounding + explicit JSON prompt
        const msg = err instanceof Error ? err.message : String(err || "");
        const isModelUnavailable =
          msg.includes("404") || msg.includes("not found") || msg.includes("429");

        if (!isModelUnavailable && options?.jsonFallbackInstruction) {
          try {
            const modelNoSchema = getGenerativeModel(ai, {
              model: modelName,
              tools: [{ googleSearch: {} }],
              generationConfig: {
                temperature: 0.2
              }
            });
            const fallbackParts: Array<string | Part> = [
              ...parts,
              options.jsonFallbackInstruction
            ];
            const result = await modelNoSchema.generateContent(fallbackParts);
            const text = result.response.text();
            const grounding = extractGroundingInfo(
              result.response.candidates?.[0]?.groundingMetadata
            );
            return { data: extractJsonObject<T>(text), grounding };
          } catch (fallbackErr) {
            lastError = fallbackErr;
            if (isPermissionOrConfigError(fallbackErr)) {
              throw formatAiError(fallbackErr);
            }
          }
        }
        // Try next fallback model
        continue;
      }
    }

    // Standard structured JSON call without Google Search tool
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
          responseSchema: schema
        }
      });
      const result = await model.generateContent(parts);
      const text = result.response.text();
      return {
        data: extractJsonObject<T>(text),
        grounding: { groundingSources: [], webSearchQueries: [] }
      };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err || "");
      const shouldFallback =
        msg.includes("404") ||
        msg.includes("not found") ||
        msg.includes("not supported") ||
        msg.includes("429");
      if (!shouldFallback) {
        throw formatAiError(err);
      }
    }
  }

  // Graceful final fallback: if Google Search grounding failed across models (e.g. search quota/tool restriction),
  // retry once with standard structured JSON so the user can still log their meal.
  if (enableGoogleSearch && !isPermissionOrConfigError(lastError)) {
    try {
      return await generateStructuredJson<T>(schema, parts, {
        enableGoogleSearch: false
      });
    } catch (finalErr) {
      throw formatAiError(finalErr);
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

export async function analyzeMealWithGemini(params: {
  mealType: MealType;
  inputText: string;
  image: PreparedMealImage | null;
  profile: UserBodyProfile | null;
}): Promise<MealAnalysisResult> {
  const { mealType, inputText, image, profile } = params;
  const mealLabel = MEAL_TYPE_META[mealType].label;

  const prompt = [
    "당신은 한국 음식과 운동 영양학에 정통한 전문 영양사 AI입니다.",
    "사용자가 기록한 식단(텍스트 및/또는 음식 사진)을 분석해 칼로리와 탄수화물·단백질·지방을 정확하게 계산해 주세요.",
    "중요 - 시중 제품 웹 검색 규칙: 편의점·마트 가공식품, 프로틴 쉐이크·단백질바, 과자·음료·밀키트, 특정 브랜드 제품(예: 마이프로틴, 하림, 햇반, CJ, 오뚜기, GS25/CU 등)이나 프랜차이즈/카페 메뉴(예: 스타벅스, 서브웨이, 맥도날드, 맘스터치 등)가 텍스트나 사진(포장지·로고·제품명)에 포함되어 있으면 반드시 Google 웹 검색을 사용해 실제 공식 영양성분표(1회 제공량/1팩/1개 기준)를 찾아 수치를 반영하세요.",
    "시중 제품의 공식 영양성분을 웹 검색으로 확인해 반영했다면 aiComment에 해당 제품이 공식 영양성분 기준으로 반영되었음을 자연스럽게 한 줄 언급해 주세요.",
    "일반 집밥이나 기본 식재료는 한국 식약처 영양성분 DB 수준으로 현실적으로 추정해 주세요.",
    "사진이 함께 제공되면 사진 속 제품명·포장지·음식 종류와 양을 꼼꼼히 판별하고, 텍스트 메모가 있으면 텍스트의 양(g, 1팩, 반공기 등)을 우선 반영하세요.",
    "합계 칼로리와 탄단지 값은 items 합계와 일관되게 맞춰 주세요.",
    "모든 텍스트는 자연스럽고 친근한 한국어로 작성하세요.",
    "",
    `끼니: ${mealLabel}`,
    inputText.trim()
      ? `사용자 식단 메모: ${inputText.trim()}`
      : "사용자 식단 메모: 없음 (첨부된 음식 사진을 보고 분석해 주세요.)",
    buildProfilePromptBlock(profile)
  ].join("\n");

  const parts: Array<string | Part> = [prompt];
  if (image) {
    parts.push({
      type: "inlineData",
      inlineData: {
        data: image.base64Data,
        mimeType: image.mimeType
      }
    });
  }

  const { data: raw, grounding } = await generateStructuredJson<Partial<MealAnalysisResult>>(
    mealAnalysisSchema,
    parts,
    {
      enableGoogleSearch: true,
      jsonFallbackInstruction: MEAL_JSON_FALLBACK_INSTRUCTION
    }
  );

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
    groundingSources: grounding.groundingSources,
    webSearchQueries: grounding.webSearchQueries,
    ...(grounding.searchEntryPointHtml
      ? { searchEntryPointHtml: grounding.searchEntryPointHtml }
      : {})
  };
}

export async function analyzeDailyNutritionWithGemini(params: {
  date: string;
  meals: MealLog[];
  workouts: WorkoutLog[];
  profile: UserBodyProfile | null;
}): Promise<DailyAiInsight> {
  const { date, meals, workouts, profile } = params;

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

  const prompt = [
    "당신은 사용자의 운동 기록(천국의계단·웨이트)과 식단을 함께 분석해 주는 퍼스널 트레이너 겸 영양 코치 AI입니다.",
    "아래 데이터를 바탕으로 오늘 하루 영양 균형과 운동량 대비 섭취 상태를 평가하고, 실천하기 쉬운 맞춤 조언을 한국어로 제공해 주세요.",
    "과장하거나 의학적 진단을 내리지 말고, 현실적이고 따뜻한 톤으로 구체적인 음식·단백질·탄수화물 가이드를 제시하세요.",
    "",
    `분석 날짜: ${date}`,
    buildProfilePromptBlock(profile),
    "",
    `[오늘 식단 합계] ${totalCalories}kcal (탄수화물 ${totalCarbs}g / 단백질 ${totalProtein}g / 지방 ${totalFat}g)`,
    mealLines.length > 0 ? mealLines.join("\n") : "- 기록된 식단 없음",
    "",
    "[오늘 운동 기록]",
    workoutLines.length > 0 ? workoutLines.join("\n") : "- 오늘 기록된 운동 없음"
  ].join("\n");

  const { data: raw } = await generateStructuredJson<{
    score?: number;
    headline?: string;
    summary?: string;
    goodPoints?: string[];
    suggestions?: string[];
  }>(dailyInsightSchema, [prompt]);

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
