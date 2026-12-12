import type {
  PrototypeDevice,
  PrototypeElement,
  PrototypeElementKind,
  PrototypeObject,
  PrototypeScreen,
  ViewportState,
} from '@openboard/shared';
import {
  ArrowLeft,
  ArrowRight,
  ImageIcon,
  Link2,
  Monitor,
  Pencil,
  Play,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { createObjectId } from '../../../utils/templateObjects';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface PrototypeFormatWidgetProps {
  object: PrototypeObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const ADDABLE_ELEMENTS: { kind: PrototypeElementKind; label: string }[] = [
  { kind: 'button', label: 'Button' },
  { kind: 'card', label: 'Card' },
  { kind: 'input', label: 'Input' },
  { kind: 'hero', label: 'Hero' },
  { kind: 'text', label: 'Text' },
  { kind: 'image-placeholder', label: 'Media' },
];

export const PrototypeFormatWidget: React.FC<PrototypeFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const editable = canEdit && !object.locked;

  const [mode, setMode] = useState<'edit' | 'preview'>(
    editable ? 'edit' : 'preview'
  );
  const [previewScreenId, setPreviewScreenId] = useState<string>(
    object.activeScreenId
  );
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    null
  );

  // Keep previewScreenId valid if screens change
  useEffect(() => {
    const exists = object.screens.some((s) => s.id === previewScreenId);
    if (!exists && object.screens[0]) {
      setPreviewScreenId(object.screens[0].id);
    }
  }, [object.screens, previewScreenId]);

  const currentScreenId =
    mode === 'preview' ? previewScreenId : object.activeScreenId;
  const activeScreen: PrototypeScreen | undefined =
    object.screens.find((s) => s.id === currentScreenId) ?? object.screens[0];

  const handleSwitchMode = (nextMode: 'edit' | 'preview') => {
    setMode(nextMode);
    if (nextMode === 'preview') {
      setPreviewScreenId(object.activeScreenId);
      setNavHistory([]);
      setSelectedElementId(null);
    }
  };

  const handleToggleDevice = () => {
    if (!editable) return;
    const nextDevice: PrototypeDevice =
      object.device === 'mobile' ? 'desktop' : 'mobile';
    updateObject(
      object.id,
      {
        device: nextDevice,
        width: nextDevice === 'mobile' ? 360 : 620,
        height: nextDevice === 'mobile' ? 560 : 460,
      },
      { recordHistory: true }
    );
  };

  const selectScreen = (screenId: string) => {
    if (mode === 'preview') {
      setPreviewScreenId(screenId);
      setNavHistory([]);
    } else {
      updateObject(
        object.id,
        { activeScreenId: screenId },
        { recordHistory: false }
      );
      setSelectedElementId(null);
    }
  };

  const navigateHotspot = (targetScreenId: string | null | undefined) => {
    if (!targetScreenId || !activeScreen) return;
    if (!object.screens.some((s) => s.id === targetScreenId)) return;
    setNavHistory((prev) => [...prev, activeScreen.id]);
    setPreviewScreenId(targetScreenId);
  };

  const navigateBack = () => {
    setNavHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      setPreviewScreenId(last);
      return prev.slice(0, -1);
    });
  };

  const updateScreenElements = (
    screenId: string,
    updater: (elements: PrototypeElement[]) => PrototypeElement[],
    recordHistory = true
  ) => {
    const nextScreens = object.screens.map((scr) =>
      scr.id === screenId ? { ...scr, elements: updater(scr.elements) } : scr
    );
    updateObject(object.id, { screens: nextScreens }, { recordHistory });
  };

  const addScreen = () => {
    if (!editable) return;
    const nextNum = object.screens.length + 1;
    const firstId = object.screens[0]?.id ?? null;
    const newScreen: PrototypeScreen = {
      id: createObjectId('scr'),
      name: `${nextNum}. Screen ${nextNum}`,
      background: '#ffffff',
      elements: [
        {
          id: createObjectId('el'),
          kind: 'navbar',
          label: `Screen ${nextNum}`,
          sublabel: 'Draft',
        },
        {
          id: createObjectId('el'),
          kind: 'card',
          label: 'Interactive Card',
          sublabel: 'Click in Edit mode to link to another screen',
        },
        {
          id: createObjectId('el'),
          kind: 'button',
          label: '← Back to Start',
          variant: 'outline',
          targetScreenId: firstId,
        },
      ],
    };
    updateObject(
      object.id,
      {
        screens: [...object.screens, newScreen],
        activeScreenId: newScreen.id,
      },
      { recordHistory: true }
    );
  };

  const addElement = (kind: PrototypeElementKind) => {
    if (!editable || !activeScreen) return;
    const defaults: Record<
      PrototypeElementKind,
      Omit<PrototypeElement, 'id'>
    > = {
      navbar: { kind: 'navbar', label: 'App Header', sublabel: 'v1' },
      hero: {
        kind: 'hero',
        label: 'Feature Headline',
        sublabel: 'Explain the key user benefit in one crisp sentence.',
      },
      card: {
        kind: 'card',
        label: 'Card Title',
        sublabel: 'Supporting metadata or description',
      },
      input: { kind: 'input', label: 'Field label', sublabel: 'Enter value...' },
      button: {
        kind: 'button',
        label: 'Continue →',
        variant: 'primary',
        targetScreenId:
          object.screens.find((s) => s.id !== activeScreen.id)?.id ?? null,
      },
      text: { kind: 'text', label: 'Add concise UI helper copy here.' },
      'image-placeholder': {
        kind: 'image-placeholder',
        label: 'Visual Asset',
        sublabel: '16:9 Media Frame',
      },
    };
    const nextEl: PrototypeElement = {
      id: createObjectId('el'),
      ...defaults[kind],
    };
    updateScreenElements(activeScreen.id, (els) => [...els, nextEl], true);
    setSelectedElementId(nextEl.id);
  };

  const updateElement = (
    elementId: string,
    patch: Partial<PrototypeElement>,
    recordHistory = true
  ) => {
    if (!activeScreen) return;
    updateScreenElements(
      activeScreen.id,
      (els) => els.map((el) => (el.id === elementId ? { ...el, ...patch } : el)),
      recordHistory
    );
  };

  const removeElement = (elementId: string) => {
    if (!editable || !activeScreen) return;
    updateScreenElements(
      activeScreen.id,
      (els) => els.filter((el) => el.id !== elementId),
      true
    );
    if (selectedElementId === elementId) setSelectedElementId(null);
  };

  const getTargetScreenName = (targetId: string | null | undefined) => {
    if (!targetId) return null;
    return object.screens.find((s) => s.id === targetId)?.name ?? null;
  };

  const selectedElement =
    mode === 'edit' && activeScreen
      ? activeScreen.elements.find((e) => e.id === selectedElementId) ?? null
      : null;

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      icon={
        object.device === 'mobile' ? (
          <Smartphone className="h-4 w-4" />
        ) : (
          <Monitor className="h-4 w-4" />
        )
      }
      accentColor="#ec4899"
      minWidth={320}
      minHeight={420}
      headerActions={
        <div className="flex items-center gap-1">
          {editable && (
            <button
              type="button"
              onClick={handleToggleDevice}
              title={`Switch to ${object.device === 'mobile' ? 'Desktop' : 'Mobile'} frame`}
              aria-label="Toggle prototype device frame"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-pink-300 hover:text-pink-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {object.device === 'mobile' ? (
                <Monitor className="h-3 w-3" />
              ) : (
                <Smartphone className="h-3 w-3" />
              )}
              {object.device === 'mobile' ? 'Mobile' : 'Desktop'}
            </button>
          )}
          <button
            type="button"
            data-testid="prototype-mode-toggle"
            onClick={() =>
              handleSwitchMode(mode === 'preview' ? 'edit' : 'preview')
            }
            disabled={!editable && mode === 'preview'}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors ${
              mode === 'preview'
                ? 'bg-pink-600 text-white hover:bg-pink-700'
                : 'border border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100 dark:border-pink-500/30 dark:bg-pink-500/20 dark:text-pink-300'
            }`}
          >
            {mode === 'preview' ? (
              <>
                <Pencil className="h-2.5 w-2.5" /> Edit
              </>
            ) : (
              <>
                <Play className="h-2.5 w-2.5 fill-current" /> Preview
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="flex h-full flex-col bg-slate-100/80 dark:bg-slate-950/80">
        {/* Screen Switcher Tabs */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900">
          {mode === 'preview' && navHistory.length > 0 && (
            <button
              type="button"
              onClick={navigateBack}
              aria-label="Go to previous prototype screen"
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3 w-3" /> Back
            </button>
          )}
          {object.screens.map((scr) => {
            const active = scr.id === activeScreen?.id;
            return (
              <button
                key={scr.id}
                type="button"
                data-testid={`prototype-screen-tab-${scr.id}`}
                onClick={() => selectScreen(scr.id)}
                className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  active
                    ? 'bg-pink-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {scr.name}
              </button>
            );
          })}
          {mode === 'edit' && editable && (
            <button
              type="button"
              onClick={addScreen}
              aria-label="Add prototype screen"
              className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-dashed border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:border-pink-400 hover:text-pink-600 dark:border-slate-700"
            >
              <Plus className="h-3 w-3" /> Screen
            </button>
          )}
        </div>

        {/* Simulated Device Bezel */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {activeScreen && (
            <div
              data-testid="prototype-active-screen"
              data-screen-name={activeScreen.name}
              style={{ backgroundColor: activeScreen.background }}
              className={`mx-auto flex min-h-full flex-col gap-2.5 border border-slate-200/90 p-3 shadow-md ${
                object.device === 'mobile'
                  ? 'max-w-[310px] rounded-[24px]'
                  : 'w-full rounded-xl'
              }`}
            >
              {/* Device Top Chrome */}
              {object.device === 'mobile' ? (
                <div className="mx-auto mb-0.5 h-1.5 w-14 rounded-full bg-slate-200" />
              ) : (
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[9px] font-medium text-slate-400">
                    prototype://openboard/{activeScreen.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}
                  </span>
                </div>
              )}

              {/* Screen UI Elements */}
              {activeScreen.elements.map((el) => {
                const targetName = getTargetScreenName(el.targetScreenId);
                const isClickableHotspot =
                  mode === 'preview' && Boolean(targetName);
                const isSelectedEl =
                  mode === 'edit' && selectedElementId === el.id;

                const wrapperClass = `relative transition-all ${
                  isSelectedEl
                    ? 'ring-2 ring-pink-500 ring-offset-2 rounded-xl'
                    : mode === 'edit'
                      ? 'hover:ring-1 hover:ring-pink-300 rounded-xl cursor-pointer'
                      : ''
                }`;

                const handleElementClick = () => {
                  if (mode === 'preview') {
                    if (el.targetScreenId) {
                      navigateHotspot(el.targetScreenId);
                    }
                  } else if (editable) {
                    setSelectedElementId(el.id);
                  }
                };

                return (
                  <div
                    key={el.id}
                    onClick={handleElementClick}
                    className={wrapperClass}
                  >
                    {el.kind === 'navbar' && (
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <span className="text-xs font-extrabold tracking-tight text-slate-900">
                          {el.label}
                        </span>
                        {el.sublabel && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-600">
                            {el.sublabel}
                          </span>
                        )}
                      </div>
                    )}

                    {el.kind === 'hero' && (
                      <div className="rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 p-3.5 text-white shadow-sm">
                        <div className="text-sm font-extrabold">{el.label}</div>
                        {el.sublabel && (
                          <p className="mt-1 text-[11px] leading-snug text-indigo-100">
                            {el.sublabel}
                          </p>
                        )}
                      </div>
                    )}

                    {el.kind === 'card' && (
                      <button
                        type="button"
                        data-hotspot={isClickableHotspot ? 'true' : undefined}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-2xs transition-colors ${
                          isClickableHotspot
                            ? 'cursor-pointer hover:border-pink-400 hover:bg-pink-50/40'
                            : 'cursor-default'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">
                            {el.label}
                          </div>
                          {el.sublabel && (
                            <div className="mt-0.5 truncate text-[10px] text-slate-500">
                              {el.sublabel}
                            </div>
                          )}
                        </div>
                        {targetName && (
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-pink-500" />
                        )}
                      </button>
                    )}

                    {el.kind === 'input' && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold text-slate-600">
                          {el.label}
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-400">
                          {el.sublabel ?? 'Type here...'}
                        </div>
                      </div>
                    )}

                    {el.kind === 'button' && (
                      <button
                        type="button"
                        data-hotspot={isClickableHotspot ? 'true' : undefined}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all ${
                          el.variant === 'outline'
                            ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            : el.variant === 'secondary'
                              ? 'bg-slate-900 text-white hover:bg-slate-800'
                              : 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700'
                        } ${isClickableHotspot ? 'cursor-pointer' : ''}`}
                      >
                        {el.label}
                      </button>
                    )}

                    {el.kind === 'text' && (
                      <p className="text-[11px] leading-relaxed text-slate-600">
                        {el.label}
                      </p>
                    )}

                    {el.kind === 'image-placeholder' && (
                      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-gradient-to-br from-slate-50 to-indigo-50/60 px-3 py-5 text-center">
                        <ImageIcon className="h-5 w-5 text-indigo-400" />
                        <div className="mt-1 text-[11px] font-bold text-slate-700">
                          {el.label}
                        </div>
                        {el.sublabel && (
                          <div className="text-[10px] text-slate-400">
                            {el.sublabel}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Hotspot badge in Edit mode */}
                    {mode === 'edit' && targetName && (
                      <span className="pointer-events-none absolute -top-2 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-pink-600 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm">
                        <Link2 className="h-2.5 w-2.5" /> {targetName}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Element Inspector (Edit mode) */}
        {mode === 'edit' && editable && selectedElement && (
          <div className="shrink-0 space-y-1.5 border-t border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold tracking-wider text-pink-600 uppercase">
                Edit {selectedElement.kind}
              </span>
              <button
                type="button"
                aria-label="Delete prototype element"
                onClick={() => removeElement(selectedElement.id)}
                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3 w-3" /> Delete
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                aria-label="Prototype element label"
                value={selectedElement.label}
                onChange={(e) =>
                  updateElement(
                    selectedElement.id,
                    { label: e.target.value },
                    false
                  )
                }
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Label"
                className="rounded-md border border-slate-200 px-2 py-1 text-[11px] outline-none focus:border-pink-400 dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                aria-label="Hotspot target screen"
                value={selectedElement.targetScreenId ?? ''}
                onChange={(e) =>
                  updateElement(selectedElement.id, {
                    targetScreenId: e.target.value || null,
                  })
                }
                className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11px] outline-none focus:border-pink-400 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">No hotspot link</option>
                {object.screens.map((scr) => (
                  <option key={scr.id} value={scr.id}>
                    → {scr.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Footer: Quick Add Elements (Edit) or Live Flow Hint (Preview) */}
        <div className="flex shrink-0 items-center justify-between gap-1 border-t border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900">
          {mode === 'edit' && editable ? (
            <div className="flex flex-wrap items-center gap-1">
              {ADDABLE_ELEMENTS.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => addElement(item.kind)}
                  className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-pink-300 hover:bg-pink-50 hover:text-pink-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Plus className="h-2.5 w-2.5" />
                  {item.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex w-full items-center justify-between text-[10px] text-slate-500">
              <span>Interactive Preview — click buttons or cards to navigate</span>
              <span className="font-mono-num font-semibold text-pink-600">
                {object.screens.findIndex((s) => s.id === activeScreen?.id) + 1} /{' '}
                {object.screens.length}
              </span>
            </div>
          )}
        </div>
      </div>
    </FormatWidgetFrame>
  );
};
