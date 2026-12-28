import { useCallback, useEffect, useRef, useState } from "react";
import { Header } from "./components/Header";
import { LogModal } from "./components/LogModal";
import { LogView } from "./components/LogView";
import { LoginScreen } from "./components/LoginScreen";
import { MealModal } from "./components/MealModal";
import { PartialSaveModal } from "./components/PartialSaveModal";
import { ProfileModal } from "./components/ProfileModal";
import { RoutineModal } from "./components/RoutineModal";
import { TimerView } from "./components/TimerView";
import { Toast } from "./components/Toast";
import { WeightRoutineModal } from "./components/WeightRoutineModal";
import { WeightWorkoutView } from "./components/WeightWorkoutView";
import { useAuth } from "./hooks/useAuth";
import { useDietData } from "./hooks/useDietData";
import { PARTIAL_RESET_PROMPT_MS, useIntervalTimer } from "./hooks/useIntervalTimer";
import { useWeightData } from "./hooks/useWeightData";
import { useWorkoutData } from "./hooks/useWorkoutData";
import { audioEngine } from "./lib/audio";
import { toLocalDateStr } from "./lib/format";
import { generateFavoriteFoodId, normalizeFavoriteFood } from "./lib/nutrition";
import {
  loadTimerSubMode,
  saveTimerSubMode,
  type TimerSubMode
} from "./lib/weightRepo";
import type { MealLog, UserBodyProfile } from "./types/diet";
import type { WeightRoutine } from "./types/weight";
import type {
  ActiveTab,
  Routine,
  StatsPeriod,
  WorkoutLog
} from "./types/workout";

export default function App() {
  const { user, loading: authLoading, signingIn, error: authError, signInWithGoogle, logout } =
    useAuth();

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2400);
  }, []);

  // Firestore real-time workout state
  const {
    routines,
    logs,
    activeRoutine,
    soundEnabled,
    syncing,
    syncError,
    selectRoutine,
    toggleSoundPreference,
    upsertRoutine,
    removeRoutine,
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

  // Firestore real-time weight routines (with local fallback)
  const {
    weightRoutines,
    activeWeightRoutine,
    selectWeightRoutine,
    upsertWeightRoutine,
    removeWeightRoutine
  } = useWeightData(user?.uid ?? null);

  // Navigation & Mini Mode
  const [activeTab, setActiveTab] = useState<ActiveTab>("log");
  const [timerMode, setTimerMode] = useState<TimerSubMode>(() => loadTimerSubMode());
  const [manualMini, setManualMini] = useState(false);
  const [autoMiniDismissed, setAutoMiniDismissed] = useState(false);
  const [isShortViewport, setIsShortViewport] = useState(
    () => window.innerHeight <= 380 && window.innerWidth <= 520
  );

  const handleChangeTimerMode = useCallback((next: TimerSubMode) => {
    setTimerMode(next);
    saveTimerSubMode(next);
    if (next !== "stair") {
      setManualMini(false);
    }
  }, []);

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
    timerMode === "stair" &&
    (manualMini || (isShortViewport && !autoMiniDismissed));

  useEffect(() => {
    document.body.classList.toggle("mini-active", isMiniActive);
    return () => {
      document.body.classList.remove("mini-active");
    };
  }, [isMiniActive]);

  // Unified Daily Log view state
  const initTodayStr = useRef(toLocalDateStr(new Date())).current;
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>("week");
  const [selectedDate, setSelectedDate] = useState<string>(initTodayStr);

  // Modals
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<WorkoutLog | null>(null);
  const [partialDraft, setPartialDraft] = useState<WorkoutLog | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [mealModalOpen, setMealModalOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<MealLog | null>(null);
  const [routineModalOpen, setRoutineModalOpen] = useState(false);
  const [routineModalMode, setRoutineModalMode] = useState<"create" | "edit">("create");
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const [weightModalMode, setWeightModalMode] = useState<"create" | "edit">("create");

  // Timer hook
  const handleAutoCompleteLog = useCallback(
    async (entry: WorkoutLog) => {
      try {
        await upsertLog(entry);
        showToast("운동 완료! 일지에 자동 기록되었어요");
      } catch {
        showToast("운동 기록 클라우드 저장에 실패했어요");
      }
    },
    [upsertLog, showToast]
  );

  const handleRestoreRoutineId = useCallback(
    (routineId: string) => {
      setActiveTab("timer");
      setTimerMode("stair");
      saveTimerSubMode("stair");
      if (routines.some((r) => r.id === routineId)) {
        void selectRoutine(routineId).catch(() => {});
      }
    },
    [routines, selectRoutine]
  );

  const {
    effectiveRoutine,
    timerStatus,
    currentBlockIndex,
    blockRemainingMs,
    sessionElapsedMs,
    sessionLogged,
    lastSavedLogId,
    startTimer,
    pauseTimer,
    resetTimer,
    buildSessionLogDraft,
    markSessionLogged,
    clearLastSavedLogIdIfMatch
  } = useIntervalTimer({
    uid: user?.uid ?? null,
    routine: activeRoutine,
    soundEnabled,
    onAutoCompleteLog: handleAutoCompleteLog,
    onRestoreNotice: showToast,
    onRestoreRoutineId: handleRestoreRoutineId
  });

  // Escape key closes open modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (logModalOpen) {
        setLogModalOpen(false);
        setEditingLog(null);
      }
      if (partialDraft) setPartialDraft(null);
      if (profileModalOpen) setProfileModalOpen(false);
      if (mealModalOpen) {
        setMealModalOpen(false);
        setEditingMeal(null);
      }
      if (routineModalOpen) {
        setRoutineModalOpen(false);
      }
      if (weightModalOpen) {
        setWeightModalOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    logModalOpen,
    partialDraft,
    profileModalOpen,
    mealModalOpen,
    routineModalOpen,
    weightModalOpen
  ]);

  const switchTab = (next: ActiveTab) => {
    if (next !== "timer") {
      setManualMini(false);
    }
    setActiveTab(next);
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

  const handleSelectRoutine = (routineId: string) => {
    void selectRoutine(routineId)
      .then(() => {
        resetTimer();
      })
      .catch(() => {
        showToast("루틴 선택 저장에 실패했어요");
      });
  };

  const handleResetClick = () => {
    if (
      (timerStatus === "running" || timerStatus === "paused") &&
      !sessionLogged &&
      sessionElapsedMs >= PARTIAL_RESET_PROMPT_MS
    ) {
      if (timerStatus === "running") {
        pauseTimer();
      }
      const draft = buildSessionLogDraft("partial");
      if (draft) {
        setPartialDraft(draft);
        return;
      }
    }
    resetTimer();
    showToast("타이머를 초기화했어요");
  };

  const handleSavePartialNow = async () => {
    if (sessionLogged || sessionElapsedMs < 1000) return;
    const draft = buildSessionLogDraft("partial");
    if (!draft) return;
    try {
      await upsertLog(draft);
      markSessionLogged(draft.id);
      resetTimer();
      showToast("중간 운동 기록을 일지에 저장했어요");
    } catch {
      showToast("중간 기록 저장에 실패했어요");
    }
  };

  const handleViewSavedLog = () => {
    const targetLog = logs.find((l) => l.id === lastSavedLogId);
    if (targetLog) {
      setSelectedDate(targetLog.date);
      switchTab("log");
      setEditingLog(targetLog);
      setLogModalOpen(true);
    } else {
      switchTab("log");
    }
  };

  const handleSaveRoutineModal = async (routine: Routine, isNew: boolean) => {
    try {
      await upsertRoutine(routine);
      if (isNew) {
        await selectRoutine(routine.id);
      }
      if (timerStatus === "idle" || timerStatus === "completed") {
        resetTimer();
      }
      showToast(isNew ? "새 루틴을 추가했어요" : "루틴을 수정했어요");
    } catch {
      showToast(isNew ? "새 루틴 추가에 실패했어요" : "루틴 저장에 실패했어요");
      throw new Error("routine save failed");
    }
  };

  const handleDeleteRoutine = async (routine: Routine): Promise<boolean> => {
    if (routines.length <= 1) {
      showToast("최소 1개의 루틴은 남아 있어야 해요");
      return false;
    }
    if (!window.confirm(`"${routine.name}" 루틴을 삭제할까요?`)) return false;
    try {
      await removeRoutine(routine.id);
      resetTimer();
      showToast("루틴을 삭제했어요");
      return true;
    } catch {
      showToast("루틴 삭제에 실패했어요");
      throw new Error("routine delete failed");
    }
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
      clearLastSavedLogIdIfMatch(target.id);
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
    if (timerStatus === "running" || timerStatus === "paused") {
      if (!window.confirm("타이머가 작동 중입니다. 초기화하고 로그아웃할까요?")) return;
      resetTimer();
    }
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
          onEnterMini={() => {
            setActiveTab("timer");
            handleChangeTimerMode("stair");
            setManualMini(true);
            setAutoMiniDismissed(false);
          }}
          onToggleSound={handleToggleSound}
          onLogout={() => void handleLogout()}
        />

        {combinedSyncError && <div className="sync-error-banner">{combinedSyncError}</div>}
        {syncing && !combinedSyncError && (
          <div className="sync-info-banner">클라우드 데이터 동기화 중...</div>
        )}

        <nav className="tabs">
          <button
            className={`tab-btn ${activeTab === "log" ? "active" : ""}`}
            type="button"
            onClick={() => switchTab("log")}
          >
            운동 일지
          </button>
          <button
            className={`tab-btn ${activeTab === "timer" ? "active" : ""}`}
            type="button"
            onClick={() => switchTab("timer")}
          >
            타이머
          </button>
        </nav>

        {activeTab === "timer" && !isMiniActive && (
          <div className="timer-mode-switch" role="tablist" aria-label="타이머 모드">
            <button
              type="button"
              role="tab"
              aria-selected={timerMode === "weight"}
              className={`timer-mode-btn ${timerMode === "weight" ? "active" : ""}`}
              onClick={() => handleChangeTimerMode("weight")}
            >
              웨이트
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={timerMode === "stair"}
              className={`timer-mode-btn ${timerMode === "stair" ? "active" : ""}`}
              onClick={() => handleChangeTimerMode("stair")}
            >
              천국의계단
            </button>
          </div>
        )}

        {activeTab === "timer" && timerMode === "weight" && (
          <WeightWorkoutView
            uid={user.uid}
            routines={weightRoutines}
            activeRoutine={activeWeightRoutine}
            soundEnabled={soundEnabled}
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

        {activeTab === "timer" && timerMode === "stair" && (
          <TimerView
            routines={routines}
            activeRoutine={effectiveRoutine}
            timerStatus={timerStatus}
            currentBlockIndex={currentBlockIndex}
            blockRemainingMs={blockRemainingMs}
            sessionElapsedMs={sessionElapsedMs}
            sessionLogged={sessionLogged}
            lastSavedLogId={lastSavedLogId}
            soundEnabled={soundEnabled}
            onSelectRoutine={handleSelectRoutine}
            onOpenCreateRoutine={() => {
              setRoutineModalMode("create");
              setRoutineModalOpen(true);
            }}
            onOpenEditRoutine={() => {
              setRoutineModalMode("edit");
              setRoutineModalOpen(true);
            }}
            onDeleteRoutine={() => {
              void handleDeleteRoutine(activeRoutine).catch(() => {});
            }}
            onToggleSound={handleToggleSound}
            onExitMini={() => {
              setManualMini(false);
              setAutoMiniDismissed(true);
            }}
            onStart={startTimer}
            onPause={pauseTimer}
            onReset={handleResetClick}
            onSavePartialNow={() => void handleSavePartialNow()}
            onViewSavedLog={handleViewSavedLog}
          />
        )}

        {activeTab === "log" && (
          <LogView
            logs={logs}
            routines={routines}
            meals={meals}
            favoriteFoods={favoriteFoods}
            bodyProfile={bodyProfile}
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
            onToggleFavoriteMeal={(meal) => void handleToggleFavoriteMeal(meal)}
            onSaveDailyInsight={saveDailyInsight}
            onSaveWeeklyInsight={saveWeeklyInsight}
            onNotify={showToast}
          />
        )}
      </div>

      <RoutineModal
        open={routineModalOpen}
        mode={routineModalMode}
        routine={activeRoutine}
        routinesCount={routines.length}
        onClose={() => setRoutineModalOpen(false)}
        onSave={handleSaveRoutineModal}
        onDelete={handleDeleteRoutine}
        onNotify={showToast}
      />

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

      <ProfileModal
        open={profileModalOpen}
        profile={bodyProfile}
        onClose={() => setProfileModalOpen(false)}
        onSave={handleSaveProfile}
      />

      <PartialSaveModal
        draft={partialDraft}
        onSaveAndReset={() => {
          if (!partialDraft) return;
          void upsertLog(partialDraft)
            .then(() => {
              markSessionLogged(partialDraft.id);
              setPartialDraft(null);
              resetTimer();
              showToast("중간 운동 기록을 일지에 저장했어요");
            })
            .catch(() => {
              showToast("중간 기록 저장에 실패했어요");
            });
        }}
        onDiscardAndReset={() => {
          setPartialDraft(null);
          resetTimer();
          showToast("타이머를 초기화했어요");
        }}
        onCancel={() => setPartialDraft(null)}
      />

      <Toast message={toastMsg} />
    </>
  );
}
