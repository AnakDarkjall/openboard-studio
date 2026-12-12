import { fitBoundsToViewport, type FrameObject } from '@openboard/shared';
import { ChevronLeft, ChevronRight, Presentation, X } from 'lucide-react';
import React, { useEffect, useMemo } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useWorkshopStore } from '../../store/workshopStore';

export function getOrderedFrames(
  objects: Record<string, { type: string; x: number; y: number }>
): FrameObject[] {
  return (Object.values(objects) as FrameObject[])
    .filter((obj): obj is FrameObject => obj.type === 'frame')
    .sort((a, b) => {
      if (Math.abs(a.y - b.y) > 160) return a.y - b.y;
      return a.x - b.x;
    });
}

export const PresentationOverlay: React.FC = () => {
  const isPresenting = useWorkshopStore((s) => s.isPresenting);
  const currentSlideIndex = useWorkshopStore((s) => s.currentSlideIndex);
  const exitPresentation = useWorkshopStore((s) => s.exitPresentation);
  const setSlideIndex = useWorkshopStore((s) => s.setSlideIndex);

  const objects = useBoardDocumentStore((s) => s.objects);
  const clearSelection = useBoardDocumentStore((s) => s.clearSelection);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const setViewport = useCanvasStore((s) => s.setViewport);

  const frames = useMemo(() => getOrderedFrames(objects), [objects]);
  const safeIndex =
    frames.length > 0 ? Math.min(currentSlideIndex, frames.length - 1) : 0;
  const currentFrame = frames[safeIndex] ?? null;

  // Automatically frame the active slide across the full canvas viewport
  useEffect(() => {
    if (!isPresenting || !currentFrame) return;
    clearSelection();
    const fitted = fitBoundsToViewport(
      {
        minX: currentFrame.x,
        minY: currentFrame.y - 34,
        maxX: currentFrame.x + currentFrame.width,
        maxY: currentFrame.y + currentFrame.height,
      },
      {
        width: Math.max(320, stageSize.width),
        height: Math.max(240, stageSize.height - 84),
      },
      48
    );
    setViewport(fitted);
  }, [
    isPresenting,
    currentFrame?.id,
    currentFrame?.x,
    currentFrame?.y,
    currentFrame?.width,
    currentFrame?.height,
    stageSize.width,
    stageSize.height,
    setViewport,
    clearSelection,
  ]);

  // Keyboard slide navigation
  useEffect(() => {
    if (!isPresenting) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        exitPresentation();
      } else if (
        e.key === 'ArrowRight' ||
        e.key === 'PageDown' ||
        e.key === ' '
      ) {
        e.preventDefault();
        if (frames.length > 0) {
          setSlideIndex(Math.min(frames.length - 1, safeIndex + 1));
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (frames.length > 0) {
          setSlideIndex(Math.max(0, safeIndex - 1));
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPresenting, frames.length, safeIndex, exitPresentation, setSlideIndex]);

  if (!isPresenting) return null;

  return (
    <div
      role="region"
      aria-label="Presentation mode controls"
      className="pointer-events-none absolute inset-0 z-40 flex flex-col justify-between p-4"
    >
      {/* Top minimal pill */}
      <div className="flex items-center justify-between">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/90 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md">
          <Presentation className="h-3.5 w-3.5 text-indigo-400" />
          <span>{currentFrame ? currentFrame.title : 'No Frames on Board'}</span>
        </div>

        <button
          type="button"
          onClick={exitPresentation}
          aria-label="Exit presentation mode"
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-slate-700/60 bg-slate-900/90 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md hover:bg-slate-800"
        >
          <X className="h-3.5 w-3.5" />
          <span>Exit</span>
          <kbd className="font-mono-num rounded bg-white/15 px-1.5 py-0.5 text-[10px]">
            Esc
          </kbd>
        </button>
      </div>

      {/* Bottom Floating Navigation Dock */}
      <div className="flex justify-center">
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-700/60 bg-slate-900/92 px-3 py-2 text-white shadow-2xl backdrop-blur-md">
          <button
            type="button"
            disabled={safeIndex <= 0}
            onClick={() => setSlideIndex(Math.max(0, safeIndex - 1))}
            aria-label="Previous slide"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5 px-2">
            {frames.length > 0 ? (
              <>
                <span
                  data-testid="presentation-slide-counter"
                  className="font-mono-num text-xs font-semibold text-slate-200"
                >
                  {safeIndex + 1} / {frames.length}
                </span>
                <div className="ml-2 flex items-center gap-1">
                  {frames.map((frame, idx) => (
                    <button
                      key={frame.id}
                      type="button"
                      title={frame.title}
                      aria-label={`Jump to slide ${idx + 1}: ${frame.title}`}
                      onClick={() => setSlideIndex(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === safeIndex
                          ? 'w-5 bg-indigo-400'
                          : 'w-2 bg-slate-600 hover:bg-slate-400'
                      }`}
                    />
                  ))}
                </div>
              </>
            ) : (
              <span className="text-xs text-slate-300">
                Add Frames (F) to create presentation slides
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={frames.length === 0 || safeIndex >= frames.length - 1}
            onClick={() =>
              setSlideIndex(Math.min(frames.length - 1, safeIndex + 1))
            }
            aria-label="Next slide"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
