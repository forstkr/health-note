import { useCallback, useEffect, useRef, useState } from "react";
import { EditorView } from "./components/EditorView";
import { Header } from "./components/Header";
import { LogModal } from "./components/LogModal";
import { LogView, type LogSubTab } from "./components/LogView";
import { LoginScreen } from "./components/LoginScreen";
import { MealModal } from "./components/MealModal";
import { PartialSaveModal } from "./components/PartialSaveModal";
import { ProfileModal } from "./components/ProfileModal";
import { TimerView } from "./components/TimerView";
import { Toast } from "./components/Toast";
import { useAuth } from "./hooks/useAuth";
import { useDietData } from "./hooks/useDietData";
import { PARTIAL_RESET_PROMPT_MS, useIntervalTimer } from "./hooks/useIntervalTimer";
import { useWorkoutData } from "./hooks/useWorkoutData";
import { audioEngine } from "./lib/audio";
import { parseLocalDateStr, toLocalDateStr } from "./lib/format";
import type { MealLog, UserBodyProfile } from "./types/diet";
import type {
  ActiveTab,
  Routine,
  StatsPeriod,
  WorkoutCategoryId,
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
    insightsByDate,
    dietSyncError,
    saveProfile,
    upsertMeal,
    removeMeal,
    saveDailyInsight
  } = useDietData(user?.uid ?? null);

  // Navigation & Mini Mode
  const [activeTab, setActiveTab] = useState<ActiveTab>("timer");
  const [logSubTab, setLogSubTab] = useState<LogSubTab>("workout");
  const [manualMini, setManualMini] = useState(false);
  const [autoMiniDismissed, setAutoMiniDismissed] = useState(false);
  const [isShortViewport, setIsShortViewport] = useState(() => window.innerHeight <= 380);

  useEffect(() => {
    const onResize = () => {
      const short = window.innerHeight <= 380;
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

  // Workout Log view state
  const initNow = useRef(new Date()).current;
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>("week");
  const [calYear, setCalYear] = useState(initNow.getFullYear());
  const [calMonth, setCalMonth] = useState(initNow.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<
    "all" | WorkoutCategoryId
  >("all");

  // Modals
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<WorkoutLog | null>(null);
  const [partialDraft, setPartialDraft] = useState<WorkoutLog | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [mealModalOpen, setMealModalOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<MealLog | null>(null);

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
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [logModalOpen, partialDraft, profileModalOpen, mealModalOpen]);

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
      const d = parseLocalDateStr(targetLog.date);
      setCalYear(d.getFullYear());
      setCalMonth(d.getMonth());
      setSelectedDate(targetLog.date);
      setSelectedCategoryFilter("all");
      setLogSubTab("workout");
      switchTab("log");
      setEditingLog(targetLog);
      setLogModalOpen(true);
    } else {
      setLogSubTab("workout");
      switchTab("log");
    }
  };

  const handleSaveRoutine = async (routine: Routine, showMsg = true) => {
    try {
      await upsertRoutine(routine);
      if (timerStatus === "idle" || timerStatus === "completed") {
        resetTimer();
      }
      if (showMsg) {
        showToast("루틴이 저장되었습니다");
      }
    } catch {
      showToast("루틴 저장에 실패했어요");
    }
  };

  const handleCreateRoutine = async (newRoutine: Routine) => {
    try {
      await upsertRoutine(newRoutine);
      await selectRoutine(newRoutine.id);
      resetTimer();
      showToast("새 루틴을 추가했어요");
    } catch {
      showToast("새 루틴 추가에 실패했어요");
    }
  };

  const handleDeleteRoutine = async (routine: Routine) => {
    if (routines.length <= 1) {
      showToast("최소 1개의 루틴은 남아 있어야 해요");
      return;
    }
    if (!window.confirm(`"${routine.name}" 루틴을 삭제할까요?`)) return;
    try {
      await removeRoutine(routine.id);
      resetTimer();
      showToast("루틴을 삭제했어요");
    } catch {
      showToast("루틴 삭제에 실패했어요");
    }
  };

  const handleApplyAndGo = async (routine: Routine) => {
    if (timerStatus !== "running" && timerStatus !== "paused") {
      await handleSaveRoutine(routine, false);
    }
    switchTab("timer");
  };

  const handleSaveLogModal = async (entry: WorkoutLog, isEdit: boolean) => {
    try {
      await upsertLog(entry);
      const savedDateObj = parseLocalDateStr(entry.date);
      setCalYear(savedDateObj.getFullYear());
      setCalMonth(savedDateObj.getMonth());
      if (selectedDate && selectedDate !== entry.date) {
        setSelectedDate(entry.date);
      }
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
      const savedDateObj = parseLocalDateStr(meal.date);
      setCalYear(savedDateObj.getFullYear());
      setCalMonth(savedDateObj.getMonth());
      setSelectedDate(meal.date);
      showToast(isEdit ? "식단 기록을 수정했어요" : "식단 기록을 저장했어요");
    } catch {
      showToast("식단 저장에 실패했어요. Firestore 보안 규칙을 확인해 주세요.");
      throw new Error("meal save failed");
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
            className={`tab-btn ${activeTab === "timer" ? "active" : ""}`}
            type="button"
            onClick={() => switchTab("timer")}
          >
            타이머
          </button>
          <button
            className={`tab-btn ${activeTab === "editor" ? "active" : ""}`}
            type="button"
            onClick={() => switchTab("editor")}
          >
            루틴 설정
          </button>
          <button
            className={`tab-btn ${activeTab === "log" ? "active" : ""}`}
            type="button"
            onClick={() => switchTab("log")}
          >
            운동 일지
          </button>
        </nav>

        {activeTab === "timer" && (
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

        {activeTab === "editor" && (
          <EditorView
            routines={routines}
            activeRoutine={activeRoutine}
            timerStatus={timerStatus}
            onSelectRoutine={handleSelectRoutine}
            onSaveRoutine={handleSaveRoutine}
            onCreateRoutine={handleCreateRoutine}
            onDeleteRoutine={handleDeleteRoutine}
            onApplyAndGo={handleApplyAndGo}
            onNotify={showToast}
          />
        )}

        {activeTab === "log" && (
          <LogView
            logs={logs}
            meals={meals}
            bodyProfile={bodyProfile}
            insightsByDate={insightsByDate}
            subTab={logSubTab}
            statsPeriod={statsPeriod}
            calYear={calYear}
            calMonth={calMonth}
            selectedDate={selectedDate}
            selectedCategoryFilter={selectedCategoryFilter}
            onChangeSubTab={setLogSubTab}
            onChangeStatsPeriod={setStatsPeriod}
            onChangeCalendarMonth={(y, m) => {
              setCalYear(y);
              setCalMonth(m);
            }}
            onSelectDate={setSelectedDate}
            onSelectCategoryFilter={setSelectedCategoryFilter}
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
            onSaveDailyInsight={saveDailyInsight}
            onNotify={showToast}
          />
        )}
      </div>

      <LogModal
        open={logModalOpen}
        editingLog={editingLog}
        defaultDate={selectedDate || toLocalDateStr(new Date())}
        defaultCategory={selectedCategoryFilter !== "all" ? selectedCategoryFilter : "stair"}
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
        defaultDate={selectedDate || toLocalDateStr(new Date())}
        bodyProfile={bodyProfile}
        onClose={() => {
          setMealModalOpen(false);
          setEditingMeal(null);
        }}
        onSave={handleSaveMealModal}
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
