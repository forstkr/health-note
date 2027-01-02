import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Header } from "./components/Header";
import { LogView } from "./components/LogView";
import { LoginScreen } from "./components/LoginScreen";
import { Toast } from "./components/Toast";
import { WeightWorkoutView } from "./components/WeightWorkoutView";

const LogModal = lazy(() =>
  import("./components/LogModal").then((m) => ({ default: m.LogModal }))
);
const MealModal = lazy(() =>
  import("./components/MealModal").then((m) => ({ default: m.MealModal }))
);
const ProfileModal = lazy(() =>
  import("./components/ProfileModal").then((m) => ({ default: m.ProfileModal }))
);
const WeightRoutineModal = lazy(() =>
  import("./components/WeightRoutineModal").then((m) => ({ default: m.WeightRoutineModal }))
);
import {
  buildWeightLogFromSession,
  evaluateWeightAutoComplete,
  getNextRotationRoutineId
} from "./constants/weightPresets";
import { useAuth } from "./hooks/useAuth";
import { useBodyWeightData } from "./hooks/useBodyWeightData";
import { useDietData } from "./hooks/useDietData";
import { useWeightData } from "./hooks/useWeightData";
import { useWorkoutData } from "./hooks/useWorkoutData";
import { audioEngine } from "./lib/audio";
import { toLocalDateStr } from "./lib/format";
import { generateFavoriteFoodId, normalizeFavoriteFood } from "./lib/nutrition";
import {
  clearActiveWeightSession,
  loadActiveTab,
  loadActiveWeightSession,
  loadGlobalWeightUnit,
  loadManualMiniMode,
  saveActiveTab,
  saveGlobalWeightUnit,
  saveManualMiniMode
} from "./lib/weightRepo";
import type { MealLog, UserBodyProfile } from "./types/diet";
import type { WeightRoutine, WeightUnit } from "./types/weight";
import type { ActiveTab, StatsPeriod, WorkoutLog } from "./types/workout";

function formatShortRoutineLabel(name: string): string {
  const trimmed = name.trim();
  const dayMatch = trimmed.match(/^(Day\s*\d+)/i);
  if (dayMatch) return dayMatch[1];
  const primary = trimmed.split(/[:(]/)[0]?.trim() || trimmed;
  return primary.length > 16 ? `${primary.slice(0, 15)}…` : primary;
}

function extractRoutineFocusTag(name: string): string {
  const trimmed = name.trim();
  const afterColon = trimmed.includes(":") ? trimmed.split(":").slice(1).join(":").trim() : trimmed;
  const focus = afterColon.split(/[+(]/)[0]?.trim() || "";
  return focus.length > 10 ? `${focus.slice(0, 9)}…` : focus;
}

export default function App() {
  const { user, loading: authLoading, signingIn, error: authError, signInWithGoogle, logout } =
    useAuth();

  const [globalWeightUnit, setGlobalWeightUnit] = useState<WeightUnit>(() =>
    user?.uid ? loadGlobalWeightUnit(user.uid) : "kg"
  );

  useEffect(() => {
    if (user?.uid) {
      setGlobalWeightUnit(loadGlobalWeightUnit(user.uid));
    } else {
      setGlobalWeightUnit("kg");
    }
  }, [user?.uid]);

  const handleChangeGlobalWeightUnit = useCallback(
    (unit: WeightUnit) => {
      setGlobalWeightUnit(unit);
      if (user?.uid) {
        saveGlobalWeightUnit(user.uid, unit);
      }
    },
    [user?.uid]
  );

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string, durationMs = 2400) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, durationMs);
  }, []);

  // Firestore real-time workout state
  const {
    routines,
    logs,
    soundEnabled,
    syncing,
    syncError,
    toggleSoundPreference,
    upsertLog,
    removeLog
  } = useWorkoutData(user?.uid ?? null, showToast);

  // Firestore real-time diet & AI insights state
  const {
    bodyProfile,
    meals,
    favoriteFoods,
    insightsByDate,
    weeklyInsightsByWeekStart,
    dietSyncError,
    saveProfile,
    upsertMeal,
    removeMeal,
    upsertFavoriteFood,
    removeFavoriteFood,
    saveDailyInsight,
    saveWeeklyInsight
  } = useDietData(user?.uid ?? null);

  // Firestore real-time body weight tracking (with local fallback)
  const {
    bodyWeights,
    upsertBodyWeight,
    removeBodyWeight
  } = useBodyWeightData(user?.uid ?? null);

  // Firestore real-time weight routines (with local fallback)
  const {
    weightRoutines,
    activeWeightRoutine,
    weightRoutinesReady,
    weightRoutinesCloudSynced,
    selectWeightRoutine,
    upsertWeightRoutine,
    removeWeightRoutine
  } = useWeightData(user?.uid ?? null);

  // Navigation & Mini Mode (persisted so OS/SW reload returns to active timer or mini mode)
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => loadActiveTab());
  const [manualMini, setManualMini] = useState<boolean>(
    () => loadActiveTab() === "timer" && loadManualMiniMode()
  );
  const [autoMiniDismissed, setAutoMiniDismissed] = useState(false);
  const [isShortViewport, setIsShortViewport] = useState(
    () => window.innerHeight <= 380 && window.innerWidth <= 520
  );

  // Lock screen orientation to portrait where supported (e.g. Android installed PWA)
  useEffect(() => {
    const lockPortrait = () => {
      try {
        const orient = window.screen?.orientation as
          | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
          | undefined;
        orient?.lock?.("portrait")?.catch(() => {});
      } catch {
        // Ignore on browsers/OS that disallow programmatic orientation lock
      }
    };

    lockPortrait();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        lockPortrait();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const onResize = () => {
      const short = window.innerHeight <= 380 && window.innerWidth <= 520;
      setIsShortViewport(short);
      if (!short) {
        setAutoMiniDismissed(false);
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isMiniActive =
    Boolean(user) &&
    activeTab === "timer" &&
    (manualMini || (isShortViewport && !autoMiniDismissed));

  useEffect(() => {
    document.body.classList.toggle("mini-active", isMiniActive);
    return () => {
      document.body.classList.remove("mini-active");
    };
  }, [isMiniActive]);

  useEffect(() => {
    if (!user) {
      document.title = "꼬박꼬박";
      return;
    }
    if (isMiniActive) {
      document.title = "미니 타이머 | 꼬박꼬박";
    } else if (activeTab === "timer") {
      document.title = "타이머 | 꼬박꼬박";
    } else {
      document.title = "운동 일지 | 꼬박꼬박";
    }
  }, [user, activeTab, isMiniActive]);

  // Unified Daily Log view state
  const initTodayStr = useRef(toLocalDateStr(new Date())).current;
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>("week");
  const [selectedDate, setSelectedDate] = useState<string>(initTodayStr);

  // Modals
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<WorkoutLog | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [mealModalOpen, setMealModalOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<MealLog | null>(null);
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const [weightModalMode, setWeightModalMode] = useState<"create" | "edit">("create");

  // Auto-save forgotten/completed weight sessions even when user is on the Log tab
  const bgAutoSavingRef = useRef(false);
  const bgAutoSaveFailedKeyRef = useRef<string | null>(null);
  const currentUidRef = useRef<string | null>(user?.uid ?? null);
  currentUidRef.current = user?.uid ?? null;

  useEffect(() => {
    const uid = user?.uid ?? null;
    if (!uid || !weightRoutinesReady || activeTab === "timer") return;

    let cancelled = false;

    const checkPendingWeightSession = async () => {
      if (cancelled || bgAutoSavingRef.current) return;
      const saved = loadActiveWeightSession(uid);
      if (!saved) {
        bgAutoSaveFailedKeyRef.current = null;
        return;
      }

      const matched = weightRoutines.find((r) => r.id === saved.routineId);
      if (!matched) {
        if (weightRoutinesCloudSynced) {
          clearActiveWeightSession(uid);
        }
        return;
      }

      const nowMs = Date.now();
      const decision = evaluateWeightAutoComplete({
        routine: matched,
        session: saved,
        nowMs
      });

      if (decision.action === "discard_empty") {
        clearActiveWeightSession(uid);
        bgAutoSaveFailedKeyRef.current = null;
        return;
      }

      if (decision.action !== "save") return;

      const attemptKey = `${saved.routineId}_${saved.startedAtMs ?? 0}_${
        decision.resolvedSession.lastActivityAtMs ?? 0
      }_${decision.reason}`;
      if (bgAutoSaveFailedKeyRef.current === attemptKey) return;

      bgAutoSavingRef.current = true;
      try {
        const { log, updatedRoutine } = buildWeightLogFromSession({
          routine: matched,
          session: decision.resolvedSession,
          nowMs,
          useLastActivityEnd: true
        });
        await upsertLog(log);
        await upsertWeightRoutine(updatedRoutine).catch(() => {});
        clearActiveWeightSession(uid);
        bgAutoSaveFailedKeyRef.current = null;
        if (currentUidRef.current === uid) {
          const nextRoutineId = getNextRotationRoutineId(weightRoutines, matched.id);
          const nextRoutine = nextRoutineId
            ? weightRoutines.find((r) => r.id === nextRoutineId) ?? null
            : null;
          if (nextRoutineId) {
            selectWeightRoutine(nextRoutineId);
          }
          setSelectedDate(log.date);
          const nextSuffix = nextRoutine
            ? ` · 다음은 ${formatShortRoutineLabel(nextRoutine.name)}`
            : "";
          showToast(
            decision.reason === "all_complete"
              ? `모든 운동을 마쳐 자동 저장했어요${nextSuffix}`
              : `미저장 웨이트 운동을 자동 저장했어요${nextSuffix}`,
            5000
          );
        }
      } catch {
        bgAutoSaveFailedKeyRef.current = attemptKey;
      } finally {
        bgAutoSavingRef.current = false;
      }
    };

    void checkPendingWeightSession();
    const intervalId = window.setInterval(() => {
      void checkPendingWeightSession();
    }, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        bgAutoSaveFailedKeyRef.current = null;
        void checkPendingWeightSession();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    user?.uid,
    weightRoutinesReady,
    weightRoutinesCloudSynced,
    weightRoutines,
    activeTab,
    upsertLog,
    upsertWeightRoutine,
    selectWeightRoutine,
    showToast
  ]);

  const switchTab = (next: ActiveTab) => {
    if (next !== "timer") {
      setManualMini(false);
      saveManualMiniMode(false);
    }
    setActiveTab(next);
    saveActiveTab(next);
  };

  const handleToggleSound = () => {
    audioEngine.unlock();
    const next = !soundEnabled;
    if (next) {
      audioEngine.playBeep("countdown", true);
    }
    void toggleSoundPreference(next).catch(() => {
      showToast("소리 설정 저장에 실패했어요");
    });
  };

  const handleSaveWeightRoutineModal = async (routine: WeightRoutine, isNew: boolean) => {
    try {
      await upsertWeightRoutine(routine);
      if (isNew) {
        selectWeightRoutine(routine.id);
      }
      showToast(isNew ? "새 웨이트 루틴을 추가했어요" : "웨이트 루틴을 수정했어요");
    } catch {
      showToast(isNew ? "새 루틴 추가에 실패했어요" : "루틴 저장에 실패했어요");
      throw new Error("weight routine save failed");
    }
  };

  const handleDeleteWeightRoutine = async (routine: WeightRoutine): Promise<boolean> => {
    if (weightRoutines.length <= 1) {
      showToast("최소 1개의 웨이트 루틴은 남아 있어야 해요");
      return false;
    }
    if (!window.confirm(`"${routine.name}" 루틴을 삭제할까요?`)) return false;
    try {
      await removeWeightRoutine(routine.id);
      showToast("웨이트 루틴을 삭제했어요");
      return true;
    } catch {
      showToast("웨이트 루틴 삭제에 실패했어요");
      throw new Error("weight routine delete failed");
    }
  };

  const handleSaveWeightWorkoutLog = async (entry: WorkoutLog) => {
    await upsertLog(entry);
    setSelectedDate(entry.date);
  };

  const handleSaveLogModal = async (entry: WorkoutLog, isEdit: boolean) => {
    try {
      await upsertLog(entry);
      setSelectedDate(entry.date);
      showToast(isEdit ? "운동 기록을 수정했어요" : "운동 기록을 추가했어요");
    } catch {
      showToast("운동 기록 저장에 실패했어요");
      throw new Error("save failed");
    }
  };

  const handleDeleteLog = async (target: WorkoutLog) => {
    if (!window.confirm(`"${target.title}" 기록을 삭제할까요?`)) return;
    try {
      await removeLog(target.id);
      showToast("운동 기록을 삭제했어요");
    } catch {
      showToast("운동 기록 삭제에 실패했어요");
    }
  };

  const handleSaveProfile = async (profile: UserBodyProfile) => {
    try {
      await saveProfile(profile);
      showToast("신체 프로필과 권장 목표를 저장했어요");
    } catch {
      showToast("프로필 저장에 실패했어요. Firestore 보안 규칙을 확인해 주세요.");
      throw new Error("profile save failed");
    }
  };

  const handleSaveMealModal = async (meal: MealLog, isEdit: boolean) => {
    try {
      await upsertMeal(meal);
      setSelectedDate(meal.date);
      showToast(isEdit ? "식단 기록을 수정했어요" : "식단 기록을 저장했어요");
    } catch {
      showToast("식단 저장에 실패했어요. Firestore 보안 규칙을 확인해 주세요.");
      throw new Error("meal save failed");
    }
  };

  const handleSaveMealsBatch = async (mealsToSave: MealLog[]) => {
    try {
      await Promise.all(mealsToSave.map((meal) => upsertMeal(meal)));
      if (mealsToSave[0]?.date) {
        setSelectedDate(mealsToSave[0].date);
      }
      showToast(`${mealsToSave.length}끼 식단을 한 번에 저장했어요`);
    } catch {
      showToast("식단 저장에 실패했어요. Firestore 보안 규칙을 확인해 주세요.");
      throw new Error("batch meal save failed");
    }
  };

  const handleQuickAddMeal = useCallback(
    async (meal: MealLog) => {
      try {
        await upsertMeal(meal);
        setSelectedDate(meal.date);
        showToast(`"${meal.title}" (${meal.calories.toLocaleString()}kcal) 저장했어요`);
      } catch {
        showToast("식단 저장에 실패했어요. Firestore 보안 규칙을 확인해 주세요.");
        throw new Error("quick meal save failed");
      }
    },
    [upsertMeal, showToast]
  );

  const handleDeleteMeal = async (meal: MealLog) => {
    if (!window.confirm(`"${meal.title}" 식단을 삭제할까요?`)) return;
    try {
      await removeMeal(meal.id);
      showToast("식단 기록을 삭제했어요");
    } catch {
      showToast("식단 삭제에 실패했어요");
    }
  };

  const handleToggleFavoriteMeal = async (meal: MealLog) => {
    const cleanName = meal.title.trim().slice(0, 60);
    if (!cleanName) return;

    const existing = favoriteFoods.find(
      (f) => f.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    try {
      if (existing) {
        await removeFavoriteFood(existing.id);
        showToast(`"${cleanName}" 즐겨찾기를 해제했어요`);
      } else {
        const fav = normalizeFavoriteFood({
          id: generateFavoriteFoodId(),
          name: cleanName,
          calories: meal.calories,
          carbsG: meal.carbsG,
          proteinG: meal.proteinG,
          fatG: meal.fatG,
          items: meal.items,
          updatedAt: new Date().toISOString()
        });
        if (!fav) return;
        await upsertFavoriteFood(fav);
        showToast(`"${cleanName}" 자주 먹는 음식에 저장했어요`);
      }
    } catch {
      showToast("즐겨찾기 처리에 실패했어요");
    }
  };

  const handleLogout = async () => {
    await logout();
    showToast("로그아웃되었어요");
  };

  if (authLoading) {
    return (
      <div className="loading-shell">
        <div className="loading-spinner" />
        <div className="loading-text">계정 정보를 확인하는 중...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginScreen
          signingIn={signingIn}
          error={authError}
          onSignIn={() => void signInWithGoogle()}
        />
        <Toast message={toastMsg} />
      </>
    );
  }

  const combinedSyncError = syncError || dietSyncError;

  return (
    <>
      <div className="app">
        <Header
          user={user}
          soundEnabled={soundEnabled}
          weightUnit={globalWeightUnit}
          routineTag={extractRoutineFocusTag(activeWeightRoutine.name)}
          onChangeWeightUnit={handleChangeGlobalWeightUnit}
          onEnterMini={() => {
            setActiveTab("timer");
            saveActiveTab("timer");
            setManualMini(true);
            saveManualMiniMode(true);
            setAutoMiniDismissed(false);
          }}
          onToggleSound={handleToggleSound}
          onLogout={() => void handleLogout()}
        />

        {combinedSyncError && <div className="sync-error-banner">{combinedSyncError}</div>}
        {syncing && !combinedSyncError && (
          <div className="sync-info-banner">클라우드 데이터 동기화 중...</div>
        )}

        <nav className="tabs" aria-label="주요 메뉴">
          <button
            className={`tab-btn ${activeTab === "timer" ? "active" : ""}`}
            type="button"
            onClick={() => switchTab("timer")}
          >
            타이머
          </button>
          <button
            className={`tab-btn ${activeTab === "log" ? "active" : ""}`}
            type="button"
            onClick={() => switchTab("log")}
          >
            운동 일지
          </button>
        </nav>

        <main className="app-main">
          {activeTab === "timer" && (
            <WeightWorkoutView
              uid={user.uid}
              routines={weightRoutines}
              activeRoutine={activeWeightRoutine}
              routinesReady={weightRoutinesReady}
              routinesCloudSynced={weightRoutinesCloudSynced}
              logs={logs}
              soundEnabled={soundEnabled}
              globalWeightUnit={globalWeightUnit}
              onChangeGlobalWeightUnit={handleChangeGlobalWeightUnit}
              onToggleSound={handleToggleSound}
              onExitMini={() => {
                setManualMini(false);
                saveManualMiniMode(false);
                setAutoMiniDismissed(true);
              }}
              onSelectRoutine={selectWeightRoutine}
              onOpenCreateRoutine={() => {
                setWeightModalMode("create");
                setWeightModalOpen(true);
              }}
              onOpenEditRoutine={() => {
                setWeightModalMode("edit");
                setWeightModalOpen(true);
              }}
              onDeleteRoutine={() => {
                void handleDeleteWeightRoutine(activeWeightRoutine).catch(() => {});
              }}
              onSaveWorkoutLog={handleSaveWeightWorkoutLog}
              onUpdateRoutineLastSets={upsertWeightRoutine}
              onNotify={showToast}
            />
          )}

          {activeTab === "log" && (
            <LogView
              logs={logs}
              routines={routines}
              meals={meals}
              favoriteFoods={favoriteFoods}
              bodyProfile={bodyProfile}
              bodyWeights={bodyWeights}
              insightsByDate={insightsByDate}
              weeklyInsightsByWeekStart={weeklyInsightsByWeekStart}
              statsPeriod={statsPeriod}
              selectedDate={selectedDate}
              onChangeStatsPeriod={setStatsPeriod}
              onSelectDate={setSelectedDate}
              onOpenAddLog={() => {
                setEditingLog(null);
                setLogModalOpen(true);
              }}
              onEditLog={(log) => {
                setEditingLog(log);
                setLogModalOpen(true);
              }}
              onDeleteLog={(log) => void handleDeleteLog(log)}
              onOpenProfileModal={() => setProfileModalOpen(true)}
              onOpenAddMeal={() => {
                setEditingMeal(null);
                setMealModalOpen(true);
              }}
              onEditMeal={(meal) => {
                setEditingMeal(meal);
                setMealModalOpen(true);
              }}
              onDeleteMeal={(meal) => void handleDeleteMeal(meal)}
              onQuickAddMeal={handleQuickAddMeal}
              onToggleFavoriteMeal={(meal) => void handleToggleFavoriteMeal(meal)}
              onSaveBodyWeight={upsertBodyWeight}
              onDeleteBodyWeight={removeBodyWeight}
              onSaveDailyInsight={saveDailyInsight}
              onSaveWeeklyInsight={saveWeeklyInsight}
              onNotify={showToast}
            />
          )}
        </main>
      </div>

      <Suspense fallback={null}>
        {weightModalOpen && (
          <WeightRoutineModal
            open={weightModalOpen}
            mode={weightModalMode}
            routine={activeWeightRoutine}
            routinesCount={weightRoutines.length}
            onClose={() => setWeightModalOpen(false)}
            onSave={handleSaveWeightRoutineModal}
            onDelete={handleDeleteWeightRoutine}
            onNotify={showToast}
          />
        )}

        {logModalOpen && (
          <LogModal
            open={logModalOpen}
            editingLog={editingLog}
            defaultDate={selectedDate}
            defaultCategory="stair"
            routines={routines}
            onClose={() => {
              setLogModalOpen(false);
              setEditingLog(null);
            }}
            onSave={handleSaveLogModal}
            onNotify={showToast}
          />
        )}

        {mealModalOpen && (
          <MealModal
            open={mealModalOpen}
            editingMeal={editingMeal}
            defaultDate={selectedDate}
            bodyProfile={bodyProfile}
            favoriteFoods={favoriteFoods}
            onClose={() => {
              setMealModalOpen(false);
              setEditingMeal(null);
            }}
            onSave={handleSaveMealModal}
            onSaveBatch={handleSaveMealsBatch}
            onSaveFavoriteFood={upsertFavoriteFood}
            onDeleteFavoriteFood={removeFavoriteFood}
            onNotify={showToast}
          />
        )}

        {profileModalOpen && (
          <ProfileModal
            open={profileModalOpen}
            profile={bodyProfile}
            onClose={() => setProfileModalOpen(false)}
            onSave={handleSaveProfile}
          />
        )}
      </Suspense>

      <Toast message={toastMsg} />
    </>
  );
}
