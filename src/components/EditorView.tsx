import { useEffect, useState } from "react";
import { clamp, formatMs, generateRoutineId, getRoutineTotalMs } from "../lib/format";
import type { Routine, RoutineBlock, TimerStatus } from "../types/workout";

interface EditorViewProps {
  routines: Routine[];
  activeRoutine: Routine;
  timerStatus: TimerStatus;
  onSelectRoutine: (routineId: string) => void;
  onSaveRoutine: (routine: Routine, showMsg?: boolean) => Promise<void>;
  onCreateRoutine: (routine: Routine) => Promise<void>;
  onDeleteRoutine: (routine: Routine) => Promise<void>;
  onApplyAndGo: (routine: Routine) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function EditorView({
  routines,
  activeRoutine,
  timerStatus,
  onSelectRoutine,
  onSaveRoutine,
  onCreateRoutine,
  onDeleteRoutine,
  onApplyAndGo,
  onNotify
}: EditorViewProps) {
  const isLocked = timerStatus === "running" || timerStatus === "paused";
  const [name, setName] = useState(activeRoutine.name);
  const [blocks, setBlocks] = useState<RoutineBlock[]>(() =>
    activeRoutine.blocks.map((b) => ({ ...b }))
  );

  useEffect(() => {
    setName(activeRoutine.name);
    setBlocks(activeRoutine.blocks.map((b) => ({ ...b })));
  }, [activeRoutine]);

  const buildDraftRoutine = (): Routine => ({
    ...activeRoutine,
    name: name.trim() || "나만의 루틴",
    blocks: blocks.map((b) => ({ ...b })),
    updatedAt: new Date().toISOString()
  });

  const moveBlock = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
      return next;
    });
  };

  const removeBlock = (idx: number) => {
    if (blocks.length <= 1) return;
    setBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  const stepLevel = (idx: number, delta: -1 | 1) => {
    setBlocks((prev) =>
      prev.map((b, i) =>
        i === idx ? { ...b, level: clamp(b.level + delta, 1, 20) } : b
      )
    );
  };

  const updateBlockField = (
    idx: number,
    field: "level" | "minutes" | "seconds",
    rawValue: string
  ) => {
    let val = parseInt(rawValue, 10);
    if (Number.isNaN(val)) val = 0;

    setBlocks((prev) =>
      prev.map((b, i) => {
        if (i !== idx) return b;
        const next = { ...b };
        if (field === "level") next.level = clamp(val, 1, 20);
        if (field === "minutes") next.minutes = clamp(val, 0, 99);
        if (field === "seconds") next.seconds = clamp(val, 0, 59);
        if (next.minutes === 0 && next.seconds === 0) {
          next.seconds = 10;
          onNotify("최소 1초 이상이어야 해서 10초로 설정했어요");
        }
        return next;
      })
    );
  };

  const addBlock = () => {
    const last = blocks[blocks.length - 1] || { level: 5, minutes: 1, seconds: 0 };
    setBlocks((prev) => [...prev, { ...last }]);
  };

  const handleNewRoutine = async () => {
    const newRoutine: Routine = {
      id: generateRoutineId(),
      name: `새 루틴 ${routines.length + 1}`,
      order: routines.length,
      updatedAt: new Date().toISOString(),
      blocks: [
        { level: 5, minutes: 2, seconds: 0 },
        { level: 10, minutes: 1, seconds: 0 }
      ]
    };
    await onCreateRoutine(newRoutine);
  };

  const totalMs = getRoutineTotalMs(blocks);

  return (
    <section className="view active">
      {isLocked && (
        <div className="lock-notice show">
          타이머 작동 중에는 루틴을 수정할 수 없어요. 초기화 후 수정해 주세요.
        </div>
      )}

      <div className="card editor-header">
        <div className="editor-top-row">
          <select
            className="select-box"
            value={activeRoutine.id}
            disabled={isLocked}
            onChange={(e) => onSelectRoutine(e.target.value)}
          >
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button
            className="small-btn"
            type="button"
            disabled={isLocked}
            onClick={() => void handleNewRoutine()}
          >
            + 새 루틴
          </button>
        </div>

        <div className="editor-top-row">
          <input
            className="input-text"
            type="text"
            placeholder="루틴 이름 입력"
            maxLength={25}
            value={name}
            disabled={isLocked}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            className="small-btn primary"
            type="button"
            disabled={isLocked}
            onClick={() => void onSaveRoutine(buildDraftRoutine(), true)}
          >
            저장
          </button>
          <button
            className="small-btn danger"
            type="button"
            disabled={isLocked || routines.length <= 1}
            onClick={() => void onDeleteRoutine(activeRoutine)}
          >
            삭제
          </button>
        </div>
      </div>

      <div className="block-list">
        {blocks.map((block, idx) => (
          <div key={idx} className="block-item">
            <div className="block-top">
              <span className="block-index">구간 {idx + 1}</span>
              <div className="block-tools">
                <button
                  className="mini-btn"
                  type="button"
                  disabled={idx === 0 || isLocked}
                  onClick={() => moveBlock(idx, -1)}
                >
                  ▲
                </button>
                <button
                  className="mini-btn"
                  type="button"
                  disabled={idx === blocks.length - 1 || isLocked}
                  onClick={() => moveBlock(idx, 1)}
                >
                  ▼
                </button>
                <button
                  className="mini-btn del"
                  type="button"
                  disabled={blocks.length <= 1 || isLocked}
                  onClick={() => removeBlock(idx)}
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="block-inputs">
              <div className="field-group">
                <span>레벨 (1-20)</span>
                <div className="stepper">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => stepLevel(idx, -1)}
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={block.level}
                    disabled={isLocked}
                    onChange={(e) => updateBlockField(idx, "level", e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => stepLevel(idx, 1)}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="field-group">
                <span>시간 (분 / 초)</span>
                <div className="time-inputs">
                  <div className="time-box">
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={block.minutes}
                      disabled={isLocked}
                      onChange={(e) => updateBlockField(idx, "minutes", e.target.value)}
                    />
                    <em>분</em>
                  </div>
                  <div className="time-box">
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={block.seconds}
                      disabled={isLocked}
                      onChange={(e) => updateBlockField(idx, "seconds", e.target.value)}
                    />
                    <em>초</em>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <button
        className="add-block-btn"
        type="button"
        disabled={isLocked}
        onClick={addBlock}
      >
        + 구간 추가
      </button>

      <div className="card editor-footer">
        <span>
          총 {blocks.length}개 구간 · 전체 {formatMs(totalMs)}
        </span>
        <button
          className="small-btn primary"
          type="button"
          onClick={() => void onApplyAndGo(buildDraftRoutine())}
        >
          타이머로 이동
        </button>
      </div>
    </section>
  );
}
