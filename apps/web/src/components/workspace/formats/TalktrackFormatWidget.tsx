import type {
  TalktrackChapter,
  TalktrackObject,
  ViewportState,
} from '@openboard/shared';
import {
  BookmarkPlus,
  Compass,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../../api/client';
import { useAuthStore } from '../../../store/authStore';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useCanvasStore } from '../../../store/canvasStore';
import { useCollaborationStore } from '../../../store/collaborationStore';
import { useDashboardStore } from '../../../store/dashboardStore';
import { useToastStore } from '../../../store/toastStore';
import { createObjectId } from '../../../utils/templateObjects';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface TalktrackFormatWidgetProps {
  object: TalktrackObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const TalktrackFormatWidget: React.FC<TalktrackFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const boardId = useBoardDocumentStore((s) => s.boardId);
  const setViewport = useCanvasStore((s) => s.setViewport);
  const user = useAuthStore((s) => s.user);
  const shareToken = useCollaborationStore((s) => s.shareToken);
  const backendStatus = useDashboardStore((s) => s.backendStatus);
  const pushToast = useToastStore((s) => s.pushToast);

  const editable = canEdit && !object.locked;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const lastChapterAppliedRef = useRef<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingMode, setRecordingMode] = useState<'audio' | 'tour'>('audio');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isPlayingTour, setIsPlayingTour] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [chapterLabelDraft, setChapterLabelDraft] = useState('');

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const persistAudioBlob = async (blob: Blob, duration: number) => {
    const ext = blob.type.includes('ogg')
      ? 'ogg'
      : blob.type.includes('mp4')
        ? 'm4a'
        : blob.type.includes('wav')
          ? 'wav'
          : blob.type.includes('mpeg')
            ? 'mp3'
            : 'webm';
    const file = new File([blob], `talktrack-${Date.now()}.${ext}`, {
      type: blob.type || 'audio/webm',
    });

    if (boardId && backendStatus === 'connected') {
      try {
        const res = await apiClient.uploadBoardAsset(boardId, file, shareToken);
        updateObject(
          object.id,
          {
            audioAssetUrl: res.asset.url,
            durationSec: Math.max(1, Math.round(duration)),
            authorName: user?.displayName ?? object.authorName,
          },
          { recordHistory: true }
        );
        pushToast({
          title: 'Talktrack recording saved to board',
          variant: 'success',
        });
        return;
      } catch {
        // Fallback to local Data URL below
      }
    }

    const reader = new FileReader();
    reader.onload = () => {
      updateObject(
        object.id,
        {
          audioAssetUrl: String(reader.result ?? ''),
          durationSec: Math.max(1, Math.round(duration)),
          authorName: user?.displayName ?? object.authorName,
        },
        { recordHistory: true }
      );
      pushToast({
        title: 'Talktrack audio saved locally',
        variant: 'success',
      });
    };
    reader.readAsDataURL(file);
  };

  const startRecording = async (withMic: boolean) => {
    if (!editable || isRecording) return;

    const currentVp = useCanvasStore.getState().viewport;
    // Seed initial chapter if none exist yet
    if (object.chapters.length === 0) {
      const intro: TalktrackChapter = {
        id: createObjectId('chp'),
        label: 'Start Overview',
        timestampSec: 0,
        viewport: { ...currentVp },
      };
      updateObject(
        object.id,
        { chapters: [intro] },
        { recordHistory: false }
      );
    }

    if (withMic) {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        pushToast({
          title: 'Microphone unavailable — starting Guided View Tour instead',
          variant: 'info',
        });
        withMic = false;
      } else {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
          });
          streamRef.current = stream;
          const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : MediaRecorder.isTypeSupported('audio/webm')
              ? 'audio/webm'
              : '';
          const recorder = mimeType
            ? new MediaRecorder(stream, { mimeType })
            : new MediaRecorder(stream);
          chunksRef.current = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) chunksRef.current.push(ev.data);
          };
          recorder.onstop = () => {
            const finalBlob = new Blob(chunksRef.current, {
              type: recorder.mimeType || 'audio/webm',
            });
            stream.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
            void persistAudioBlob(finalBlob, elapsedSec || 1);
          };
          recorderRef.current = recorder;
          recorder.start(250);
        } catch {
          pushToast({
            title: 'Microphone permission declined — switched to Guided View Tour',
            variant: 'info',
          });
          withMic = false;
        }
      }
    }

    setRecordingMode(withMic ? 'audio' : 'tour');
    setElapsedSec(0);
    setIsRecording(true);
    const startMs = Date.now();
    timerRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startMs) / 1000));
    }, 500);
  };

  const stopRecording = () => {
    if (!isRecording) return;
    setIsRecording(false);
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
      recorderRef.current = null;
    } else {
      updateObject(
        object.id,
        {
          durationSec: Math.max(1, elapsedSec),
          authorName: user?.displayName ?? object.authorName,
        },
        { recordHistory: true }
      );
      pushToast({
        title: `Saved Talktrack walkthrough (${object.chapters.length} chapters)`,
        variant: 'success',
      });
    }
  };

  const bookmarkCurrentView = () => {
    if (!editable) return;
    const currentVp = useCanvasStore.getState().viewport;
    const nextNum = object.chapters.length + 1;
    const label = chapterLabelDraft.trim() || `Chapter ${nextNum}`;
    const timestampSec = isRecording
      ? elapsedSec
      : object.chapters.length * 4;
    const nextChapter: TalktrackChapter = {
      id: createObjectId('chp'),
      label,
      timestampSec,
      viewport: { ...currentVp },
    };
    updateObject(
      object.id,
      {
        chapters: [...object.chapters, nextChapter].sort(
          (a, b) => a.timestampSec - b.timestampSec
        ),
        durationSec: Math.max(object.durationSec, timestampSec + 4),
      },
      { recordHistory: true }
    );
    setChapterLabelDraft('');
    pushToast({
      title: `Bookmarked view "${label}" at ${formatSec(timestampSec)}`,
      variant: 'success',
    });
  };

  const jumpToChapter = (chapter: TalktrackChapter) => {
    setActiveChapterId(chapter.id);
    setViewport(chapter.viewport, { recordHistory: false });
    if (audioRef.current && object.audioAssetUrl) {
      audioRef.current.currentTime = chapter.timestampSec;
    }
  };

  const removeChapter = (chapterId: string) => {
    if (!editable) return;
    updateObject(
      object.id,
      { chapters: object.chapters.filter((c) => c.id !== chapterId) },
      { recordHistory: true }
    );
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editable) return;
    await persistAudioBlob(file, object.durationSec || 10);
  };

  // Auto-play chapters smoothly when playing a mic-free Guided Tour
  useEffect(() => {
    if (!isPlayingTour || object.chapters.length === 0) return;
    let idx = 0;
    const applyStep = () => {
      const chapter = object.chapters[idx];
      if (!chapter) {
        setIsPlayingTour(false);
        return;
      }
      setActiveChapterId(chapter.id);
      setViewport(chapter.viewport, { recordHistory: false });
      idx += 1;
    };
    applyStep();
    const interval = window.setInterval(() => {
      if (idx >= object.chapters.length) {
        setIsPlayingTour(false);
        window.clearInterval(interval);
        return;
      }
      applyStep();
    }, 2200);
    return () => window.clearInterval(interval);
  }, [isPlayingTour, object.chapters, setViewport]);

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      icon={<Video className="h-4 w-4" />}
      accentColor="#06b6d4"
      minWidth={360}
      minHeight={300}
      badge={
        isRecording ? (
          <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
            ● REC {formatSec(elapsedSec)}
          </span>
        ) : object.durationSec > 0 ? (
          <span className="font-mono-num rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-semibold text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300">
            {formatSec(object.durationSec)}
          </span>
        ) : null
      }
      headerActions={
        editable ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/webm,audio/ogg,audio/wav,audio/mpeg,audio/mp4"
              onChange={(e) => void handleAudioUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Upload audio track (.mp3, .wav, .webm, .ogg)"
              aria-label="Upload talktrack audio"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-cyan-400 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <Upload className="h-3 w-3" /> Audio
            </button>
          </>
        ) : null
      }
    >
      <div className="flex h-full flex-col justify-between gap-2.5 p-3.5">
        <div className="space-y-2.5">
          {/* Author & Description */}
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Host: {object.authorName}</span>
            <span>
              {object.chapters.length} view bookmark
              {object.chapters.length === 1 ? '' : 's'}
            </span>
          </div>

          <input
            type="text"
            aria-label="Talktrack description"
            disabled={!editable}
            value={object.description}
            onChange={(e) =>
              updateObject(
                object.id,
                { description: e.target.value },
                { recordHistory: false }
              )
            }
            onKeyDown={(e) => e.stopPropagation()}
            className="w-full rounded-lg border border-transparent bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-cyan-400 focus:bg-white dark:bg-slate-800/70 dark:text-slate-200"
          />

          {/* Audio Player / Recording Controls */}
          <div className="rounded-xl border border-cyan-200/80 bg-cyan-50/50 p-2.5 dark:border-cyan-500/20 dark:bg-cyan-950/30">
            {isRecording ? (
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {recordingMode === 'audio'
                    ? 'Recording voice + camera views...'
                    : 'Recording guided camera tour...'}
                </div>
                <button
                  type="button"
                  data-testid="talktrack-stop-btn"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                >
                  <Square className="h-3 w-3 fill-current" /> Stop
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {object.audioAssetUrl && (
                  <audio
                    ref={audioRef}
                    controls
                    src={object.audioAssetUrl}
                    onTimeUpdate={(e) => {
                      const t = e.currentTarget.currentTime;
                      const match = [...object.chapters]
                        .reverse()
                        .find((c) => t >= c.timestampSec);
                      if (match && match.id !== lastChapterAppliedRef.current) {
                        lastChapterAppliedRef.current = match.id;
                        setActiveChapterId(match.id);
                        setViewport(match.viewport, { recordHistory: false });
                      }
                    }}
                    className="h-8 w-full"
                  />
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  {editable && (
                    <>
                      <button
                        type="button"
                        data-testid="talktrack-record-mic-btn"
                        onClick={() => void startRecording(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-cyan-700"
                      >
                        <Mic className="h-3 w-3" /> Record Audio
                      </button>
                      <button
                        type="button"
                        data-testid="talktrack-record-tour-btn"
                        onClick={() => void startRecording(false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-50 dark:border-cyan-700 dark:bg-slate-800 dark:text-cyan-300"
                      >
                        <Compass className="h-3 w-3" /> Record Tour
                      </button>
                    </>
                  )}
                  {object.chapters.length > 0 && (
                    <button
                      type="button"
                      data-testid="talktrack-play-tour-btn"
                      onClick={() => setIsPlayingTour((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950"
                    >
                      {isPlayingTour ? (
                        <>
                          <Pause className="h-3 w-3" /> Stop Tour
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3 fill-current" /> Play Tour
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Chapters List */}
          <div className="space-y-1">
            <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              Camera Walkthrough Chapters
            </div>
            {object.chapters.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[11px] text-slate-400 dark:border-slate-700">
                Pan to any area on the board and click <strong>+ Bookmark View</strong> to add navigable walkthrough stops.
              </p>
            ) : (
              <div className="max-h-28 space-y-1 overflow-y-auto pr-0.5">
                {object.chapters.map((ch) => (
                  <div
                    key={ch.id}
                    className={`group flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors ${
                      activeChapterId === ch.id
                        ? 'border-cyan-500 bg-cyan-50 text-cyan-900 dark:bg-cyan-500/20 dark:text-cyan-200'
                        : 'border-slate-200/80 bg-white hover:border-cyan-300 dark:border-slate-700 dark:bg-slate-800/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => jumpToChapter(ch)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span className="font-mono-num shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                        {formatSec(ch.timestampSec)}
                      </span>
                      <span className="truncate font-semibold">{ch.label}</span>
                    </button>
                    {editable && (
                      <button
                        type="button"
                        aria-label={`Delete chapter ${ch.label}`}
                        onClick={() => removeChapter(ch.id)}
                        className="rounded p-0.5 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Add Chapter Bookmark Footer */}
        {editable && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              bookmarkCurrentView();
            }}
            className="flex shrink-0 items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800"
          >
            <input
              type="text"
              aria-label="Chapter bookmark label"
              placeholder="Bookmark current camera view..."
              value={chapterLabelDraft}
              onChange={(e) => setChapterLabelDraft(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              data-testid="talktrack-bookmark-btn"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-cyan-700"
            >
              <BookmarkPlus className="h-3.5 w-3.5" /> Bookmark View
            </button>
          </form>
        )}
      </div>
    </FormatWidgetFrame>
  );
};
