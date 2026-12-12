import type {
  EngageActivityKind,
  EngageActivityObject,
  ViewportState,
} from '@openboard/shared';
import {
  BarChart3,
  CheckCircle2,
  CircleDot,
  HelpCircle,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
  Trophy,
  Unlock,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { useAuthStore } from '../../../store/authStore';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { createObjectId } from '../../../utils/templateObjects';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface EngageFormatWidgetProps {
  object: EngageActivityObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const WHEEL_COLORS = [
  '#6366f1',
  '#ec4899',
  '#10b981',
  '#f59e0b',
  '#0ea5e9',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6',
];

function describeWedge(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const startRad = ((startDeg - 90) * Math.PI) / 180;
  const endRad = ((endDeg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

export const EngageFormatWidget: React.FC<EngageFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const user = useAuthStore((s) => s.user);
  const participantId = user?.id ?? 'local-participant';
  const editable = canEdit && !object.locked;

  const [newPollOption, setNewPollOption] = useState('');
  const [newSpinnerItem, setNewSpinnerItem] = useState('');
  const [isSpinning, setIsSpinning] = useState(false);

  const switchKind = (kind: EngageActivityKind) => {
    if (!editable) return;
    updateObject(object.id, { activityKind: kind }, { recordHistory: true });
  };

  // --- Poll Handlers ---
  const totalPollVotes = object.poll.options.reduce(
    (sum, opt) => sum + opt.voterIds.length,
    0
  );

  const togglePollVote = (optionId: string) => {
    if (object.poll.isClosed) return;
    const nextOptions = object.poll.options.map((opt) => {
      const hasVoted = opt.voterIds.includes(participantId);
      if (opt.id === optionId) {
        return {
          ...opt,
          voterIds: hasVoted
            ? opt.voterIds.filter((id) => id !== participantId)
            : [...opt.voterIds, participantId],
        };
      }
      if (!object.poll.allowMultiple && hasVoted) {
        return {
          ...opt,
          voterIds: opt.voterIds.filter((id) => id !== participantId),
        };
      }
      return opt;
    });
    updateObject(
      object.id,
      { poll: { ...object.poll, options: nextOptions } },
      { recordHistory: false }
    );
  };

  const addPollOption = () => {
    if (!editable) return;
    const label = newPollOption.trim();
    if (!label) return;
    updateObject(
      object.id,
      {
        poll: {
          ...object.poll,
          options: [
            ...object.poll.options,
            { id: createObjectId('opt'), label, voterIds: [] },
          ],
        },
      },
      { recordHistory: true }
    );
    setNewPollOption('');
  };

  const removePollOption = (optionId: string) => {
    if (!editable || object.poll.options.length <= 2) return;
    updateObject(
      object.id,
      {
        poll: {
          ...object.poll,
          options: object.poll.options.filter((o) => o.id !== optionId),
        },
      },
      { recordHistory: true }
    );
  };

  const resetPollVotes = () => {
    if (!editable) return;
    updateObject(
      object.id,
      {
        poll: {
          ...object.poll,
          isClosed: false,
          options: object.poll.options.map((o) => ({ ...o, voterIds: [] })),
        },
      },
      { recordHistory: true }
    );
  };

  // --- Spinner Wheel Handlers ---
  const spinWheel = () => {
    const items = object.spinner.items;
    if (items.length === 0 || isSpinning) return;
    const segAngle = 360 / items.length;
    const winnerIndex = Math.floor(Math.random() * items.length);
    const winner = items[winnerIndex]!;
    // Pointer is at top (0 deg). To land segment `winnerIndex` under top pointer,
    // rotate wheel clockwise so segment center ends at 0 mod 360.
    const segCenter = winnerIndex * segAngle + segAngle / 2;
    const targetMod = (360 - segCenter) % 360;
    const baseFullSpins =
      Math.ceil(object.spinner.currentAngle / 360) * 360 + 360 * 4;
    const nextAngle = baseFullSpins + targetMod;

    setIsSpinning(true);
    updateObject(
      object.id,
      {
        spinner: {
          ...object.spinner,
          currentAngle: nextAngle,
          lastWinner: winner,
          spinCount: object.spinner.spinCount + 1,
        },
      },
      { recordHistory: false }
    );
    window.setTimeout(() => setIsSpinning(false), 1800);
  };

  const addSpinnerItem = () => {
    if (!editable) return;
    const label = newSpinnerItem.trim();
    if (!label) return;
    updateObject(
      object.id,
      {
        spinner: {
          ...object.spinner,
          items: [...object.spinner.items, label],
        },
      },
      { recordHistory: true }
    );
    setNewSpinnerItem('');
  };

  const removeSpinnerItem = (idx: number) => {
    if (!editable || object.spinner.items.length <= 2) return;
    updateObject(
      object.id,
      {
        spinner: {
          ...object.spinner,
          items: object.spinner.items.filter((_, i) => i !== idx),
        },
      },
      { recordHistory: true }
    );
  };

  // --- Quiz Handlers ---
  const activeQuestion =
    object.quiz.questions[object.quiz.currentQuestionIndex] ??
    object.quiz.questions[0];
  const questionResponses = activeQuestion
    ? object.quiz.responses[activeQuestion.id] ?? {}
    : {};
  const myChoiceIndex = questionResponses[participantId];

  const selectQuizChoice = (choiceIndex: number) => {
    if (!activeQuestion || object.quiz.revealed) return;
    updateObject(
      object.id,
      {
        quiz: {
          ...object.quiz,
          responses: {
            ...object.quiz.responses,
            [activeQuestion.id]: {
              ...questionResponses,
              [participantId]: choiceIndex,
            },
          },
        },
      },
      { recordHistory: false }
    );
  };

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      icon={<Sparkles className="h-4 w-4" />}
      accentColor="#d946ef"
      minWidth={360}
      minHeight={340}
      headerActions={
        <div
          role="tablist"
          aria-label="Engage activity mode"
          className="inline-flex rounded-lg bg-slate-200/80 p-0.5 dark:bg-slate-700/80"
        >
          {(
            [
              { id: 'poll', label: 'Poll', icon: BarChart3 },
              { id: 'spinner', label: 'Spinner', icon: CircleDot },
              { id: 'quiz', label: 'Quiz', icon: HelpCircle },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={object.activityKind === id}
              data-testid={`engage-tab-${id}`}
              disabled={!editable && object.activityKind !== id}
              onClick={() => switchKind(id)}
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                object.activityKind === id
                  ? 'bg-white text-fuchsia-600 shadow-2xs dark:bg-slate-900 dark:text-fuchsia-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Icon className="h-2.5 w-2.5" />
              {label}
            </button>
          ))}
        </div>
      }
    >
      {/* 1. LIVE POLL */}
      {object.activityKind === 'poll' && (
        <div
          data-testid="engage-poll-view"
          className="flex h-full flex-col justify-between gap-3 p-3.5"
        >
          <div className="space-y-2.5">
            <input
              type="text"
              aria-label="Poll question"
              disabled={!editable}
              value={object.poll.question}
              onChange={(e) =>
                updateObject(
                  object.id,
                  { poll: { ...object.poll, question: e.target.value } },
                  { recordHistory: false }
                )
              }
              onKeyDown={(e) => e.stopPropagation()}
              className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none focus:text-fuchsia-600 dark:text-white"
            />

            <div className="space-y-2">
              {object.poll.options.map((opt) => {
                const votes = opt.voterIds.length;
                const pct =
                  totalPollVotes > 0
                    ? Math.round((votes / totalPollVotes) * 100)
                    : 0;
                const votedByMe = opt.voterIds.includes(participantId);

                return (
                  <div key={opt.id} className="group flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={object.poll.isClosed}
                      onClick={() => togglePollVote(opt.id)}
                      className={`relative flex-1 overflow-hidden rounded-xl border px-3 py-2 text-left transition-all ${
                        votedByMe
                          ? 'border-fuchsia-500 bg-fuchsia-50/40 dark:bg-fuchsia-500/10'
                          : 'border-slate-200 bg-white hover:border-fuchsia-300 dark:border-slate-700 dark:bg-slate-800/70'
                      } disabled:cursor-default`}
                    >
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 bg-fuchsia-500/15 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {votedByMe && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-fuchsia-600" />
                          )}
                          {opt.label}
                        </span>
                        <span className="font-mono-num shrink-0 text-[11px] font-bold text-fuchsia-700 dark:text-fuchsia-300">
                          {pct}% ({votes})
                        </span>
                      </div>
                    </button>
                    {editable && object.poll.options.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Remove option ${opt.label}`}
                        onClick={() => removePollOption(opt.id)}
                        className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {editable && !object.poll.isClosed && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addPollOption();
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  aria-label="New poll option"
                  placeholder="Add poll choice..."
                  value={newPollOption}
                  onChange={(e) => setNewPollOption(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs outline-none focus:border-fuchsia-400 dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-fuchsia-700"
                >
                  <Plus className="h-3 w-3" /> Add
                </button>
              </form>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800">
            <span className="font-mono-num font-semibold">
              {totalPollVotes} total vote{totalPollVotes === 1 ? '' : 's'}
            </span>
            {editable && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={resetPollVotes}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateObject(
                      object.id,
                      {
                        poll: {
                          ...object.poll,
                          isClosed: !object.poll.isClosed,
                        },
                      },
                      { recordHistory: true }
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                >
                  {object.poll.isClosed ? (
                    <>
                      <Unlock className="h-3 w-3" /> Reopen
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3" /> Close Poll
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. SPINNER WHEEL */}
      {object.activityKind === 'spinner' && (
        <div
          data-testid="engage-spinner-view"
          className="flex h-full flex-col items-center justify-between gap-2.5 p-3.5"
        >
          <div className="relative flex flex-col items-center">
            {/* Top Pointer */}
            <div className="z-10 -mb-2 h-0 w-0 border-x-[8px] border-t-[14px] border-x-transparent border-t-slate-900 dark:border-t-white" />

            <svg
              width="176"
              height="176"
              viewBox="0 0 200 200"
              style={{
                transform: `rotate(${object.spinner.currentAngle}deg)`,
                transition: 'transform 1.8s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              className="drop-shadow-md"
            >
              {object.spinner.items.map((item, idx) => {
                const seg = 360 / Math.max(1, object.spinner.items.length);
                const start = idx * seg;
                const end = start + seg;
                const midRad = (((start + seg / 2) - 90) * Math.PI) / 180;
                const tx = 100 + 62 * Math.cos(midRad);
                const ty = 100 + 62 * Math.sin(midRad);
                return (
                  <g key={`${item}-${idx}`}>
                    <path
                      d={describeWedge(100, 100, 96, start, end)}
                      fill={WHEEL_COLORS[idx % WHEEL_COLORS.length]}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text
                      x={tx}
                      y={ty}
                      fill="#ffffff"
                      fontSize="9"
                      fontWeight="700"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {item.slice(0, 11)}
                    </text>
                  </g>
                );
              })}
              <circle cx="100" cy="100" r="16" fill="#ffffff" stroke="#0f172a" strokeWidth="3" />
            </svg>

            <button
              type="button"
              data-testid="spinner-spin-btn"
              onClick={spinWheel}
              disabled={isSpinning || object.spinner.items.length === 0}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-fuchsia-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isSpinning ? 'Spinning...' : 'Spin Wheel'}
            </button>

            {object.spinner.lastWinner && (
              <div
                data-testid="spinner-winner-banner"
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-600" />
                Selected: {object.spinner.lastWinner}
              </div>
            )}
          </div>

          {/* Segment Manager */}
          <div className="w-full space-y-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
            <div className="flex flex-wrap gap-1">
              {object.spinner.items.map((item, idx) => (
                <span
                  key={`${item}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {item}
                  {editable && object.spinner.items.length > 2 && (
                    <button
                      type="button"
                      aria-label={`Remove wheel item ${item}`}
                      onClick={() => removeSpinnerItem(idx)}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            {editable && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addSpinnerItem();
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  aria-label="Add spinner segment"
                  placeholder="Add name or topic..."
                  value={newSpinnerItem}
                  onChange={(e) => setNewSpinnerItem(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] outline-none focus:border-fuchsia-400 dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-slate-800 dark:bg-fuchsia-600"
                >
                  + Add
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 3. QUICK QUIZ */}
      {object.activityKind === 'quiz' && activeQuestion && (
        <div
          data-testid="engage-quiz-view"
          className="flex h-full flex-col justify-between gap-3 p-3.5"
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-fuchsia-600 uppercase">
              <span>
                Question {object.quiz.currentQuestionIndex + 1} of{' '}
                {object.quiz.questions.length}
              </span>
              <span className="font-mono-num text-slate-400">
                {Object.keys(questionResponses).length} answer
                {Object.keys(questionResponses).length === 1 ? '' : 's'}
              </span>
            </div>

            <p className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
              {activeQuestion.prompt}
            </p>

            <div className="space-y-1.5">
              {activeQuestion.choices.map((choice, idx) => {
                const isSelectedChoice = myChoiceIndex === idx;
                const isCorrect = idx === activeQuestion.correctIndex;
                const count = Object.values(questionResponses).filter(
                  (v) => v === idx
                ).length;

                let stateClasses =
                  'border-slate-200 bg-white hover:border-fuchsia-300 dark:border-slate-700 dark:bg-slate-800/70';
                if (object.quiz.revealed) {
                  if (isCorrect) {
                    stateClasses =
                      'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200';
                  } else if (isSelectedChoice) {
                    stateClasses =
                      'border-rose-400 bg-rose-50 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200';
                  }
                } else if (isSelectedChoice) {
                  stateClasses =
                    'border-fuchsia-500 bg-fuchsia-50 text-fuchsia-900 dark:bg-fuchsia-500/20 dark:text-fuchsia-200';
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={object.quiz.revealed}
                    onClick={() => selectQuizChoice(idx)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${stateClasses}`}
                  >
                    <span>
                      <strong className="mr-1.5 opacity-60">
                        {String.fromCharCode(65 + idx)}.
                      </strong>
                      {choice}
                    </span>
                    {count > 0 && (
                      <span className="font-mono-num rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={object.quiz.currentQuestionIndex === 0}
                onClick={() =>
                  updateObject(
                    object.id,
                    {
                      quiz: {
                        ...object.quiz,
                        currentQuestionIndex: Math.max(
                          0,
                          object.quiz.currentQuestionIndex - 1
                        ),
                        revealed: false,
                      },
                    },
                    { recordHistory: false }
                  )
                }
                className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={
                  object.quiz.currentQuestionIndex >=
                  object.quiz.questions.length - 1
                }
                onClick={() =>
                  updateObject(
                    object.id,
                    {
                      quiz: {
                        ...object.quiz,
                        currentQuestionIndex: Math.min(
                          object.quiz.questions.length - 1,
                          object.quiz.currentQuestionIndex + 1
                        ),
                        revealed: false,
                      },
                    },
                    { recordHistory: false }
                  )
                }
                className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
              >
                Next
              </button>
            </div>

            {editable && (
              <button
                type="button"
                data-testid="quiz-reveal-btn"
                onClick={() =>
                  updateObject(
                    object.id,
                    {
                      quiz: {
                        ...object.quiz,
                        revealed: !object.quiz.revealed,
                      },
                    },
                    { recordHistory: false }
                  )
                }
                className="rounded-lg bg-fuchsia-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-fuchsia-700"
              >
                {object.quiz.revealed ? 'Hide Answer' : 'Reveal Answer'}
              </button>
            )}
          </div>
        </div>
      )}
    </FormatWidgetFrame>
  );
};
