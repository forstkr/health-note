export type Gender = "male" | "female";
export type ActivityLevel = "low" | "moderate" | "high";
export type DietGoal = "lose" | "maintain" | "gain";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export interface UserBodyProfile {
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: DietGoal;
  targetCalories: number;
  targetCarbsG: number;
  targetProteinG: number;
  targetFatG: number;
  updatedAt: string;
}

export interface MealFoodItem {
  name: string;
  amount: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
}

export interface MealLog {
  id: string;
  date: string; // YYYY-MM-DD (local)
  loggedAt: string; // ISO timestamp
  mealType: MealType;
  inputText: string;
  hasPhoto: boolean;
  title: string;
  items: MealFoodItem[];
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  aiComment: string;
  updatedAt: string;
}

export interface FavoriteFood {
  id: string;
  name: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  items: MealFoodItem[];
  updatedAt: string;
}

export interface DailyAiInsight {
  date: string; // YYYY-MM-DD
  score: number; // 0-100
  headline: string;
  summary: string;
  goodPoints: string[];
  suggestions: string[];
  workoutSummary: string;
  mealCalories: number;
  updatedAt: string;
}

export interface WeeklyAiInsight {
  weekStart: string; // YYYY-MM-DD (Sunday of the week)
  weekEnd: string; // YYYY-MM-DD (Saturday of the week)
  score: number; // 0-100
  headline: string;
  summary: string;
  goodPoints: string[];
  suggestions: string[];
  workoutSummary: string;
  avgDailyCalories: number;
  mealDaysCount: number;
  workoutDaysCount: number;
  updatedAt: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export type SearchVerificationStatus =
  | "web_searched"
  | "label_photo"
  | "youtube_video"
  | "estimated"
  | "unconfigured"
  | "search_failed";

export type YouTubePortionMode = "serving" | "whole" | "half";

export interface MealAnalysisResult {
  title: string;
  items: MealFoodItem[];
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  aiComment: string;
  searchStatus?: SearchVerificationStatus;
  searchNote?: string;
  groundingSources?: GroundingSource[];
  webSearchQueries?: string[];
}

export interface BatchMealEntry {
  mealType: MealType;
  title: string;
  items: MealFoodItem[];
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  aiComment: string;
}

export interface BatchMealAnalysisResult {
  meals: BatchMealEntry[];
  searchStatus?: SearchVerificationStatus;
  searchNote?: string;
  groundingSources?: GroundingSource[];
  webSearchQueries?: string[];
}
