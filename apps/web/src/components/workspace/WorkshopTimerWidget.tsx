import { hasMinBoardRole } from '@openboard/shared';
import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useCollaborationStore } from '../../store/collaborationStore';
import { useToastStore } from '../../store/toastStore';
import { useWorkshopStore } from '../../store/workshopStore';

const PRESET_MINUTES = [1, 3, 5, 10, 15] as const;

function formatTimerClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function playFinishChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.52);
  } catch {
    // Ignore audio autoplay blocks
  }
}

export const WorkshopTimerWidget: React.FC = () => {
  const timer = useWorkshopStore((s) => s.timer);
  const isTimerOpen = useWorkshopStore((s) => s.isTimerOpen);
  const toggleTimerPopover = useWorkshopStore((s) => s.toggleTimerPopover);
  const closeTimerPopover = useWorkshopStore((s) => s.closeTimerPopover);
  const setTimerDuration = useWorkshopStore((s) => s.setTimerDuration);
  const startTimer = useWorkshopStore((s) => s.startTimer);
  const pauseTimer = useWorkshopStore((s) => s.pauseTimer);
  const resetTimer = useWorkshopStore((s) => s.resetTimer);
  const markTimerFinished = useWorkshopStore((s) => s.markTimerFinished);

  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const pushToast = useToastStore((s) => s.pushToast);
  const canControl = hasMinBoardRole(effectiveRole, 'EDITOR');

  const [displayMs, setDisplayMs] = useState(timer.remainingMs);

  useEffect(() => {
    if (timer.status !== 'running' || !timer.endsAt) {
      setDisplayMs(timer.remainingMs);
      return;
    }

    const tick = () => {
      const left = Math.max(0, (timer.endsAt ?? 0) - Date.now());
      setDisplayMs(left);
      if (left <= 0) {
        markTimerFinished();
        playFinishChime();
        pushToast({
          title: 'Workshop timer finished!',
          variant: 'info',
        });
      }
    };

    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [timer.status, timer.endsAt, timer.remainingMs, markTimerFinished, pushToast]);

  const isRunning = timer.status === 'running';
  const isFinished = timer.status === 'finished';
  const isUrgent = isRunning && displayMs <= 30_000;
  const progressPct =
    timer.durationMs > 0
      ? Math.max(0, Math.min(100, (displayMs / timer.durationMs) * 100))
      : 0;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggleTimerPopover}
        aria-label="Workshop timer"
        title="Workshop timer (synced with collaborators)"
        className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors ${
          isFinished
            ? 'animate-pulse border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
            : isUrgent
              ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
              : isRunning || isTimerOpen
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
        }`}
      >
        <Timer className="h-3.5 w-3.5" />
        {(isRunning || timer.status === 'paused' || isFinished) && (
          <span className="font-mono-num">{formatTimerClock(displayMs)}</span>
        )}
      </button>

      {isTimerOpen && (
        <div
          aria-label="Workshop timer controls"
          className="absolute top-10 right-0 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Timer className="h-4 w-4 text-indigo-500" />
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Workshop Timer
              </span>
            </div>
            <button
              type="button"
              onClick={closeTimerPopover}
              aria-label="Close timer panel"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Clock Display */}
          <div className="mb-3 rounded-xl bg-slate-50 px-3 py-3 text-center dark:bg-slate-800/80">
            <div
              data-testid="workshop-timer-clock"
              className={`font-mono-num text-3xl font-bold tracking-tight ${
                isFinished
                  ? 'text-rose-600 dark:text-rose-400'
                  : isUrgent
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatTimerClock(displayMs)}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isFinished
                    ? 'bg-rose-500'
                    : isUrgent
                      ? 'bg-amber-500'
                      : 'bg-indigo-600'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[10px] text-slate-400">
              {isRunning
                ? 'Synced live with all board participants'
                : isFinished
                  ? 'Time is up!'
                  : timer.status === 'paused'
                    ? 'Paused'
                    : 'Ready to start'}
            </p>
          </div>

          {/* Preset Durations */}
          {canControl && (
            <>
              <div className="mb-3 flex items-center justify-between gap-1">
                {PRESET_MINUTES.map((mins) => {
                  const active = timer.durationMs === mins * 60_000;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setTimerDuration(mins)}
                      className={`font-mono-num flex-1 rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {mins}m
                    </button>
                  );
                })}
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-2">
                {isRunning ? (
                  <button
                    type="button"
                    onClick={pauseTimer}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-600"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startTimer}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {timer.status === 'paused' ? 'Resume' : 'Start'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetTimer}
                  aria-label="Reset timer"
                  title="Reset timer"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
