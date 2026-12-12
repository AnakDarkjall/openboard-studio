import {
  worldToScreen,
  type ImageCropShape,
  type ImageObject,
  type ViewportState,
} from '@openboard/shared';
import {
  ArrowLeftRight,
  Check,
  Circle,
  Crop,
  Diamond,
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  Hexagon,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquareRoundCorner,
  X,
  ZoomIn,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyAspectRatioPreset,
  applyCropZoom,
  computeCroppedObjectPatch,
  computeCropZoomLevel,
  computeResetCropPatch,
  CROP_ASPECT_PRESETS,
  CROP_SHAPE_OPTIONS,
  formatAspectRatioBadge,
  getCropShapeCssClipPath,
  resizeCropRectByHandle,
  resolveCropSessionLayout,
  type CropAspectPresetId,
  type CropDragHandle,
  type CropRect,
} from '../../../utils/imageCrop';

interface ImageCropOverlayProps {
  image: ImageObject;
  viewport: ViewportState;
  containerSize?: { width: number; height: number };
  onApply: (patch: Partial<ImageObject>) => void;
  onCancel: () => void;
}

const SHAPE_ICONS: Record<ImageCropShape, React.FC<{ className?: string }>> = {
  rect: Square,
  rounded: SquareRoundCorner,
  circle: Circle,
  diamond: Diamond,
  hexagon: Hexagon,
};

export const ImageCropOverlay: React.FC<ImageCropOverlayProps> = ({
  image,
  viewport,
  containerSize,
  onApply,
  onCancel,
}) => {
  // Capture stable layout snapshot at the start of the crop session
  const layout = useMemo(() => resolveCropSessionLayout(image), [image]);
  const { naturalWidth: natW, naturalHeight: natH, scale: baseScale, fullLocalRect, minCropSideNat } =
    layout;

  const [visualCrop, setVisualCrop] = useState<CropRect>(layout.initialVisualCrop);
  const [aspectPreset, setAspectPreset] = useState<CropAspectPresetId>('free');
  const [customLockedRatio, setCustomLockedRatio] = useState<number | null>(null);
  const [cropShape, setCropShape] = useState<ImageCropShape>(image.cropShape ?? 'rect');
  const [flipX, setFlipX] = useState<boolean>(Boolean(image.flipX));
  const [flipY, setFlipY] = useState<boolean>(Boolean(image.flipY));
  const [extraRotation, setExtraRotation] = useState<number>(0);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showSliders, setShowSliders] = useState<boolean>(false);
  const [activeHandle, setActiveHandle] = useState<CropDragHandle | null>(null);

  const dragRef = useRef<{
    handle: CropDragHandle;
    startClientX: number;
    startClientY: number;
    startCrop: CropRect;
    lockedRatio: number | null;
  } | null>(null);

  // Resolve currently locked aspect ratio (null = free)
  const effectiveLockedRatio = useMemo(() => {
    if (customLockedRatio !== null) return customLockedRatio;
    if (aspectPreset === 'free') return null;
    if (aspectPreset === 'original') return natW / natH;
    const found = CROP_ASPECT_PRESETS.find((p) => p.id === aspectPreset);
    return found?.ratio ?? null;
  }, [aspectPreset, customLockedRatio, natW, natH]);

  const totalRotation = image.rotation + extraRotation;

  // Derived percentage coordinates for the collapsible fine-tune sliders
  const leftPct = Math.round((visualCrop.x / natW) * 100);
  const topPct = Math.round((visualCrop.y / natH) * 100);
  const rightPct = Math.round(((visualCrop.x + visualCrop.width) / natW) * 100);
  const bottomPct = Math.round(((visualCrop.y + visualCrop.height) / natH) * 100);
  const zoomLevel = computeCropZoomLevel(visualCrop, natW, natH);

  const handleApply = useCallback(() => {
    const patch = computeCroppedObjectPatch(image, visualCrop, {
      cropShape,
      flipX,
      flipY,
      extraRotation,
    });
    onApply(patch);
  }, [image, visualCrop, cropShape, flipX, flipY, extraRotation, onApply]);

  const handleReset = useCallback(() => {
    setVisualCrop({ x: 0, y: 0, width: natW, height: natH });
    setAspectPreset('free');
    setCustomLockedRatio(null);
    setCropShape('rect');
    setFlipX(false);
    setFlipY(false);
    setExtraRotation(0);
  }, [natW, natH]);

  const handleApplyResetDirect = useCallback(() => {
    onApply(computeResetCropPatch(image));
  }, [image, onApply]);

  const selectAspectPreset = (presetId: CropAspectPresetId) => {
    setAspectPreset(presetId);
    setCustomLockedRatio(null);
    if (presetId === 'free') return;
    const ratio =
      presetId === 'original'
        ? natW / natH
        : (CROP_ASPECT_PRESETS.find((p) => p.id === presetId)?.ratio ?? 1);
    setVisualCrop((prev) => applyAspectRatioPreset(prev, natW, natH, ratio));
  };

  const handleSwapOrientation = () => {
    const currentRatio =
      effectiveLockedRatio ?? visualCrop.width / Math.max(1, visualCrop.height);
    const inverted = 1 / Math.max(0.1, currentRatio);
    setCustomLockedRatio(inverted);
    setAspectPreset('free');
    setVisualCrop((prev) => applyAspectRatioPreset(prev, natW, natH, inverted));
  };

  const handleSelectShape = (shape: ImageCropShape) => {
    setCropShape(shape);
    // When choosing Circle, Diamond, or Hexagon on a very non-square box, gently offer 1:1 if currently free & un-cropped
    if (
      (shape === 'circle' || shape === 'diamond' || shape === 'hexagon') &&
      aspectPreset === 'free' &&
      customLockedRatio === null
    ) {
      const r = visualCrop.width / Math.max(1, visualCrop.height);
      if (Math.abs(r - 1) > 0.35) {
        setAspectPreset('1:1');
        setVisualCrop((prev) => applyAspectRatioPreset(prev, natW, natH, 1));
      }
    }
  };

  const handleToggleFlipX = () => {
    setFlipX((prev) => !prev);
    setVisualCrop((prev) => ({
      ...prev,
      x: Math.max(0, natW - (prev.x + prev.width)),
    }));
  };

  const handleToggleFlipY = () => {
    setFlipY((prev) => !prev);
    setVisualCrop((prev) => ({
      ...prev,
      y: Math.max(0, natH - (prev.y + prev.height)),
    }));
  };

  // Keyboard shortcuts while cropping (Enter = Apply, Escape = Cancel, Arrows = Nudge)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') &&
        e.key !== 'Enter' &&
        e.key !== 'Escape'
      ) {
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleApply();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
        return;
      }
      if (
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown'
      ) {
        e.preventDefault();
        const stepFactor = e.shiftKey ? 0.05 : 0.01;
        const dx =
          e.key === 'ArrowLeft'
            ? -natW * stepFactor
            : e.key === 'ArrowRight'
              ? natW * stepFactor
              : 0;
        const dy =
          e.key === 'ArrowUp'
            ? -natH * stepFactor
            : e.key === 'ArrowDown'
              ? natH * stepFactor
              : 0;
        setVisualCrop((prev) =>
          resizeCropRectByHandle(prev, 'move', dx, dy, natW, natH, null, minCropSideNat)
        );
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleApply, onCancel, natW, natH, minCropSideNat]);

  // Direct pointer drag handlers for all 8 border handles + interior move
  const startHandleDrag = (
    handle: CropDragHandle,
    e: React.PointerEvent<HTMLElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const shiftLockRatio =
      e.shiftKey && handle !== 'move'
        ? (effectiveLockedRatio ?? visualCrop.width / Math.max(1, visualCrop.height))
        : effectiveLockedRatio;
    dragRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCrop: { ...visualCrop },
      lockedRatio: shiftLockRatio,
    };
    setActiveHandle(handle);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.preventDefault();
    e.stopPropagation();

    const dsx = e.clientX - drag.startClientX;
    const dsy = e.clientY - drag.startClientY;

    // Un-rotate screen delta into the image's local coordinate frame
    const rad = (-totalRotation * Math.PI) / 180;
    const localDx = (dsx * Math.cos(rad) - dsy * Math.sin(rad)) / viewport.scale;
    const localDy = (dsx * Math.sin(rad) + dsy * Math.cos(rad)) / viewport.scale;
    const dxNat = localDx / baseScale;
    const dyNat = localDy / baseScale;

    const activeRatio =
      drag.lockedRatio ??
      (e.shiftKey && drag.handle !== 'move'
        ? drag.startCrop.width / Math.max(1, drag.startCrop.height)
        : null);

    const next = resizeCropRectByHandle(
      drag.startCrop,
      drag.handle,
      dxNat,
      dyNat,
      natW,
      natH,
      activeRatio,
      minCropSideNat
    );
    setVisualCrop(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setActiveHandle(null);
  };

  // Screen coordinates of the object origin and full original image footprint
  const screenOrigin = worldToScreen({ x: image.x, y: image.y }, viewport);
  const fullLeftPx = fullLocalRect.x * viewport.scale;
  const fullTopPx = fullLocalRect.y * viewport.scale;
  const fullWidthPx = Math.max(16, fullLocalRect.width * viewport.scale);
  const fullHeightPx = Math.max(16, fullLocalRect.height * viewport.scale);

  // Crop box in pixels relative to the full original image box
  const cropLeftPx = (visualCrop.x / natW) * fullWidthPx;
  const cropTopPx = (visualCrop.y / natH) * fullHeightPx;
  const cropWidthPx = Math.max(12, (visualCrop.width / natW) * fullWidthPx);
  const cropHeightPx = Math.max(12, (visualCrop.height / natH) * fullHeightPx);

  // Rotation center for live 90° preview (centered around current crop box in local screen px)
  const cropCenterLocalX = fullLeftPx + cropLeftPx + cropWidthPx / 2;
  const cropCenterLocalY = fullTopPx + cropTopPx + cropHeightPx / 2;

  // Smart 4-side collision-free toolbar placement (Below -> Above -> Right -> Left -> Pinned)
  // so tall portrait screenshots NEVER have their bottom/top crop handles covered!
  const viewW = containerSize?.width || (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const viewH = containerSize?.height || (typeof window !== 'undefined' ? window.innerHeight : 800);
  const toolbarW = Math.min(392, Math.max(300, viewW - 96));
  const estToolbarH = showSliders ? 330 : 225;

  const cropScreenLeft = screenOrigin.x + fullLeftPx + cropLeftPx;
  const cropScreenRight = cropScreenLeft + cropWidthPx;
  const cropScreenCenterX = cropScreenLeft + cropWidthPx / 2;
  const cropScreenTop = screenOrigin.y + fullTopPx + cropTopPx;
  const cropScreenBottom = cropScreenTop + cropHeightPx;
  const cropScreenCenterY = cropScreenTop + cropHeightPx / 2;

  const minLeftEdge = 76; // clear LeftToolbar
  const maxRightEdge = viewW - 16;

  const computedToolbarPos = (() => {
    const centeredX = Math.max(
      minLeftEdge,
      Math.min(maxRightEdge - toolbarW, Math.round(cropScreenCenterX - toolbarW / 2))
    );
    const centeredY = Math.max(
      16,
      Math.min(viewH - estToolbarH - 16, Math.round(cropScreenCenterY - estToolbarH / 2))
    );

    // 1. Prefer below crop frame when unobstructed
    if (cropScreenBottom + 20 + estToolbarH <= viewH - 16) {
      return { left: centeredX, top: Math.round(cropScreenBottom + 20) };
    }
    // 2. Try above crop frame (leaving room for the floating dimension HUD pill)
    if (cropScreenTop - 40 - estToolbarH >= 16) {
      return { left: centeredX, top: Math.round(cropScreenTop - 40 - estToolbarH) };
    }
    // 3. Ideal for tall portrait images: dock cleanly to the right of the crop frame
    if (cropScreenRight + 24 + toolbarW <= maxRightEdge) {
      return { left: Math.round(cropScreenRight + 24), top: centeredY };
    }
    // 4. Or dock cleanly to the left of the crop frame
    if (cropScreenLeft - 24 - toolbarW >= minLeftEdge) {
      return { left: Math.round(cropScreenLeft - 24 - toolbarW), top: centeredY };
    }
    // 5. Fallback when zoomed way in: pin near bottom-right corner
    return {
      left: Math.max(minLeftEdge, maxRightEdge - toolbarW),
      top: Math.max(16, viewH - estToolbarH - 16),
    };
  })();

  // Freeze toolbar position while actively dragging a handle so it never jitters under cursor
  const stableToolbarPosRef = useRef(computedToolbarPos);
  if (!activeHandle) {
    stableToolbarPosRef.current = computedToolbarPos;
  }
  const clampedToolbarLeft = stableToolbarPosRef.current.left;
  const clampedToolbarTop = stableToolbarPosRef.current.top;

  const shapeCssClipPath = getCropShapeCssClipPath(cropShape);
  const roundedPx =
    cropShape === 'rounded'
      ? Math.max(12, Math.round(Math.min(cropWidthPx, cropHeightPx) * 0.14))
      : 0;
  const flipTransform = `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`;

  const outW = Math.max(1, Math.round(visualCrop.width));
  const outH = Math.max(1, Math.round(visualCrop.height));
  const ratioBadge = formatAspectRatioBadge(outW, outH);

  // Slider helpers for collapsible precision panel
  const updateLeftPct = (pct: number) => {
    const nextLeft = Math.max(0, Math.min(pct, rightPct - 5));
    const x = (nextLeft / 100) * natW;
    const right = visualCrop.x + visualCrop.width;
    setAspectPreset('free');
    setCustomLockedRatio(null);
    setVisualCrop({
      ...visualCrop,
      x,
      width: Math.max(minCropSideNat, right - x),
    });
  };
  const updateRightPct = (pct: number) => {
    const nextRight = Math.min(100, Math.max(pct, leftPct + 5));
    const right = (nextRight / 100) * natW;
    setAspectPreset('free');
    setCustomLockedRatio(null);
    setVisualCrop({
      ...visualCrop,
      width: Math.max(minCropSideNat, right - visualCrop.x),
    });
  };
  const updateTopPct = (pct: number) => {
    const nextTop = Math.max(0, Math.min(pct, bottomPct - 5));
    const y = (nextTop / 100) * natH;
    const bottom = visualCrop.y + visualCrop.height;
    setAspectPreset('free');
    setCustomLockedRatio(null);
    setVisualCrop({
      ...visualCrop,
      y,
      height: Math.max(minCropSideNat, bottom - y),
    });
  };
  const updateBottomPct = (pct: number) => {
    const nextBottom = Math.min(100, Math.max(pct, topPct + 5));
    const bottom = (nextBottom / 100) * natH;
    setAspectPreset('free');
    setCustomLockedRatio(null);
    setVisualCrop({
      ...visualCrop,
      height: Math.max(minCropSideNat, bottom - visualCrop.y),
    });
  };

  return (
    <div
      data-testid="image-crop-overlay"
      className="pointer-events-none absolute inset-0 z-40 select-none"
    >
      {/* Rotated object coordinate anchor */}
      <div
        style={{
          left: screenOrigin.x,
          top: screenOrigin.y,
          transformOrigin: '0 0',
          transform: `rotate(${image.rotation}deg)`,
        }}
        className="pointer-events-none absolute"
      >
        {/* Optional extra 90° preview rotation centered cleanly on the crop frame */}
        <div
          style={{
            transformOrigin: `${cropCenterLocalX}px ${cropCenterLocalY}px`,
            transform: extraRotation !== 0 ? `rotate(${extraRotation}deg)` : undefined,
            transition: activeHandle ? 'none' : 'transform 160ms ease-out',
          }}
          className="pointer-events-none relative"
        >
          {/* Full original uncropped image footprint (dimmed ghost backdrop) */}
          <div
            data-testid="crop-full-image-stage"
            style={{
              left: fullLeftPx,
              top: fullTopPx,
              width: fullWidthPx,
              height: fullHeightPx,
            }}
            className="pointer-events-none absolute"
          >
            {/* Dimmed full original image so users can see & recover cropped-out areas */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2px] ring-1 ring-indigo-400/70">
              <img
                src={image.src}
                alt={image.alt}
                draggable={false}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'fill',
                  transform: flipTransform,
                }}
                className="block select-none opacity-40 brightness-75"
              />
              <div className="absolute inset-0 bg-slate-950/45" />
            </div>

            {/* Bright cropped live preview (exact pixel alignment + live shape mask + live flip) */}
            <div
              style={{
                left: cropLeftPx,
                top: cropTopPx,
                width: cropWidthPx,
                height: cropHeightPx,
                clipPath: shapeCssClipPath,
                borderRadius: roundedPx > 0 ? `${roundedPx}px` : undefined,
              }}
              className="pointer-events-none absolute overflow-hidden"
            >
              <div
                style={{
                  position: 'absolute',
                  left: -cropLeftPx,
                  top: -cropTopPx,
                  width: fullWidthPx,
                  height: fullHeightPx,
                }}
              >
                <img
                  src={image.src}
                  alt={image.alt}
                  draggable={false}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'fill',
                    transform: flipTransform,
                  }}
                  className="block select-none"
                />
              </div>
            </div>

            {/* Interactive dashed crop box (draggable interior + 8 direct handles) */}
            <div
              data-testid="crop-box-frame"
              style={{
                left: cropLeftPx,
                top: cropTopPx,
                width: cropWidthPx,
                height: cropHeightPx,
              }}
              className="pointer-events-auto absolute"
            >
              {/* Draggable move interior */}
              <div
                data-testid="crop-box-move"
                onPointerDown={(e) => startHandleDrag('move', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  handleApply();
                }}
                style={{
                  borderRadius: roundedPx > 0 ? `${roundedPx}px` : undefined,
                }}
                className={`absolute inset-0 border-2 border-dashed border-white shadow-[0_0_0_1px_rgba(79,70,229,0.85),0_8px_28px_rgba(15,23,42,0.28)] ${
                  activeHandle === 'move' ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              >
                {/* Rule of Thirds 3x3 Composition Grid */}
                {showGrid && (
                  <div
                    className={`pointer-events-none absolute inset-0 transition-opacity ${
                      activeHandle ? 'opacity-90' : 'opacity-55'
                    }`}
                  >
                    <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/80 shadow-[0_0_2px_rgba(0,0,0,0.65)]" />
                    <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/80 shadow-[0_0_2px_rgba(0,0,0,0.65)]" />
                    <div className="absolute right-0 left-0 top-1/3 h-px bg-white/80 shadow-[0_0_2px_rgba(0,0,0,0.65)]" />
                    <div className="absolute right-0 left-0 top-2/3 h-px bg-white/80 shadow-[0_0_2px_rgba(0,0,0,0.65)]" />
                  </div>
                )}

                {/* Non-rectangular shape guide overlay */}
                {cropShape !== 'rect' && cropShape !== 'rounded' && (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    {cropShape === 'circle' && (
                      <ellipse
                        cx="50"
                        cy="50"
                        rx="49"
                        ry="49"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="1.4"
                        strokeDasharray="4 3"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {cropShape === 'diamond' && (
                      <polygon
                        points="50,1 99,50 50,99 1,50"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="1.4"
                        strokeDasharray="4 3"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {cropShape === 'hexagon' && (
                      <polygon
                        points="25,1 75,1 99,50 75,99 25,99 1,50"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="1.4"
                        strokeDasharray="4 3"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>
                )}
              </div>

              {/* Live Dimension & Ratio HUD Badge floating above crop frame */}
              <div
                data-testid="crop-dimension-badge"
                className="pointer-events-none absolute -top-8 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900/90 px-2.5 py-1 font-mono text-[10px] font-semibold text-white shadow-lg ring-1 ring-white/20 backdrop-blur-sm"
              >
                <span>
                  {outW} × {outH} px
                </span>
                <span className="text-indigo-300">•</span>
                <span className="text-indigo-200">{ratioBadge}</span>
              </div>

              {/* 4 Edge Drag Strips + Visual Pill Grips (drag anywhere along dashed border!) */}
              {/* Top Edge (N) */}
              <div
                data-testid="crop-handle-n"
                title="Geser batas atas"
                onPointerDown={(e) => startHandleDrag('n', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute -top-2.5 right-3 left-3 flex h-5 cursor-ns-resize items-center justify-center"
              >
                <span className="h-1.5 w-9 rounded-full border border-indigo-600 bg-white shadow-md transition-transform group-hover:scale-110 group-hover:bg-indigo-50" />
              </div>

              {/* Bottom Edge (S) */}
              <div
                data-testid="crop-handle-s"
                title="Geser batas bawah"
                onPointerDown={(e) => startHandleDrag('s', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute right-3 -bottom-2.5 left-3 flex h-5 cursor-ns-resize items-center justify-center"
              >
                <span className="h-1.5 w-9 rounded-full border border-indigo-600 bg-white shadow-md transition-transform group-hover:scale-110 group-hover:bg-indigo-50" />
              </div>

              {/* Left Edge (W) */}
              <div
                data-testid="crop-handle-w"
                title="Geser batas kiri"
                onPointerDown={(e) => startHandleDrag('w', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute top-3 bottom-3 -left-2.5 flex w-5 cursor-ew-resize items-center justify-center"
              >
                <span className="h-9 w-1.5 rounded-full border border-indigo-600 bg-white shadow-md transition-transform group-hover:scale-110 group-hover:bg-indigo-50" />
              </div>

              {/* Right Edge (E) */}
              <div
                data-testid="crop-handle-e"
                title="Geser batas kanan"
                onPointerDown={(e) => startHandleDrag('e', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute top-3 -right-2.5 bottom-3 flex w-5 cursor-ew-resize items-center justify-center"
              >
                <span className="h-9 w-1.5 rounded-full border border-indigo-600 bg-white shadow-md transition-transform group-hover:scale-110 group-hover:bg-indigo-50" />
              </div>

              {/* 4 Corner L-Bracket Handles */}
              {/* Top-Left (NW) */}
              <div
                data-testid="crop-handle-nw"
                title="Tarik sudut kiri-atas (Shift = kunci rasio)"
                onPointerDown={(e) => startHandleDrag('nw', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute -top-3 -left-3 flex h-6 w-6 cursor-nwse-resize items-start justify-start p-1"
              >
                <span className="h-4 w-4 rounded-tl-[3px] border-t-[3.5px] border-l-[3.5px] border-white drop-shadow-[0_0_2px_rgba(79,70,229,0.95)] transition-transform group-hover:scale-115" />
              </div>

              {/* Top-Right (NE) */}
              <div
                data-testid="crop-handle-ne"
                title="Tarik sudut kanan-atas (Shift = kunci rasio)"
                onPointerDown={(e) => startHandleDrag('ne', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute -top-3 -right-3 flex h-6 w-6 cursor-nesw-resize items-start justify-end p-1"
              >
                <span className="h-4 w-4 rounded-tr-[3px] border-t-[3.5px] border-r-[3.5px] border-white drop-shadow-[0_0_2px_rgba(79,70,229,0.95)] transition-transform group-hover:scale-115" />
              </div>

              {/* Bottom-Left (SW) */}
              <div
                data-testid="crop-handle-sw"
                title="Tarik sudut kiri-bawah (Shift = kunci rasio)"
                onPointerDown={(e) => startHandleDrag('sw', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute -bottom-3 -left-3 flex h-6 w-6 cursor-nesw-resize items-end justify-start p-1"
              >
                <span className="h-4 w-4 rounded-bl-[3px] border-b-[3.5px] border-l-[3.5px] border-white drop-shadow-[0_0_2px_rgba(79,70,229,0.95)] transition-transform group-hover:scale-115" />
              </div>

              {/* Bottom-Right (SE) */}
              <div
                data-testid="crop-handle-se"
                title="Tarik sudut kanan-bawah (Shift = kunci rasio)"
                onPointerDown={(e) => startHandleDrag('se', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="group absolute -right-3 -bottom-3 flex h-6 w-6 cursor-nwse-resize items-end justify-end p-1"
              >
                <span className="h-4 w-4 rounded-br-[3px] border-r-[3.5px] border-b-[3.5px] border-white drop-shadow-[0_0_2px_rgba(79,70,229,0.95)] transition-transform group-hover:scale-115" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Viewport-Clamped Pro Floating Crop Studio Toolbar */}
      <div
        data-testid="crop-toolbar"
        style={{
          left: clampedToolbarLeft,
          top: clampedToolbarTop,
          width: toolbarW,
        }}
        className={`absolute rounded-2xl border border-slate-200/90 bg-white/96 p-3.5 shadow-2xl backdrop-blur-xl transition-opacity dark:border-slate-700/90 dark:bg-slate-900/96 ${
          activeHandle ? 'pointer-events-none opacity-45' : 'pointer-events-auto opacity-100'
        }`}
      >
        {/* Header */}
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              <Crop className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Crop Studio
                </span>
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {outW} × {outH}
                </span>
              </div>
              {layout.wasDistorted && (
                <p className="flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                  <Sparkles className="h-2.5 w-2.5" />
                  Rasio asli otomatis dirapikan agar tidak lonjong
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel crop"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Row 1: Aspect Ratio Presets + Orientation Swap */}
        <div className="mb-2">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
              Rasio Aspek
            </span>
            <span className="text-[10px] text-slate-400">
              Seret garis putus-putus langsung di gambar
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {CROP_ASPECT_PRESETS.map((preset) => {
              const active =
                customLockedRatio === null && aspectPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`crop-ratio-${preset.id}`}
                  onClick={() => selectAspectPreset(preset.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              data-testid="crop-swap-orientation"
              onClick={handleSwapOrientation}
              title="Tukar Portrait / Landscape"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ArrowLeftRight className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Row 2: Crop Shape Masks */}
        <div className="mb-2.5">
          <span className="mb-1 block text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
            Bentuk Potongan
          </span>
          <div className="grid grid-cols-5 gap-1">
            {CROP_SHAPE_OPTIONS.map((opt) => {
              const Icon = SHAPE_ICONS[opt.id];
              const active = cropShape === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`crop-shape-${opt.id}`}
                  onClick={() => handleSelectShape(opt.id)}
                  className={`inline-flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-[10px] font-semibold transition-colors ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Quick Transform Buttons + Zoom Slider */}
        <div className="mb-2.5 flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-2 dark:bg-slate-800/70">
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="crop-flip-x"
              onClick={handleToggleFlipX}
              title="Balik Horizontal (Flip H)"
              className={`rounded-lg p-1.5 transition-colors ${
                flipX
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="crop-flip-y"
              onClick={handleToggleFlipY}
              title="Balik Vertikal (Flip V)"
              className={`rounded-lg p-1.5 transition-colors ${
                flipY
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="crop-rotate-90"
              onClick={() => setExtraRotation((r) => (r + 90) % 360)}
              title="Putar 90° Searah Jarum Jam"
              className={`rounded-lg p-1.5 transition-colors ${
                extraRotation !== 0
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="crop-toggle-grid"
              onClick={() => setShowGrid((g) => !g)}
              title="Toggle Grid 3×3 (Rule of Thirds)"
              className={`rounded-lg p-1.5 transition-colors ${
                showGrid
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200'
                  : 'text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="crop-toggle-sliders"
              onClick={() => setShowSliders((s) => !s)}
              title="Tampilkan Slider Presisi (%)"
              className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-[10px] font-semibold transition-colors ${
                showSliders
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>%</span>
            </button>
          </div>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

          {/* Smooth Crop Zoom Slider */}
          <label className="flex flex-1 items-center gap-1.5 text-[10px] text-slate-500">
            <ZoomIn className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              type="range"
              aria-label="Crop zoom"
              min={1}
              max={3.5}
              step={0.05}
              value={Number(zoomLevel.toFixed(2))}
              onChange={(e) => {
                const z = Number(e.target.value);
                setVisualCrop((prev) =>
                  applyCropZoom(prev, natW, natH, z, effectiveLockedRatio, minCropSideNat)
                );
              }}
              className="h-1.5 w-full accent-indigo-600"
            />
            <span className="w-8 text-right font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              {zoomLevel.toFixed(1)}×
            </span>
          </label>
        </div>

        {/* Collapsible Precision % Sliders */}
        {showSliders && (
          <div
            data-testid="crop-precision-sliders"
            className="mb-2.5 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-800/40"
          >
            <label className="space-y-1">
              <span className="flex justify-between text-slate-500">
                <span>Left</span>
                <span className="font-mono-num">{leftPct}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={95}
                value={leftPct}
                onChange={(e) => updateLeftPct(Number(e.target.value))}
                className="h-1.5 w-full accent-indigo-600"
              />
            </label>
            <label className="space-y-1">
              <span className="flex justify-between text-slate-500">
                <span>Right</span>
                <span className="font-mono-num">{rightPct}%</span>
              </span>
              <input
                type="range"
                min={5}
                max={100}
                value={rightPct}
                onChange={(e) => updateRightPct(Number(e.target.value))}
                className="h-1.5 w-full accent-indigo-600"
              />
            </label>
            <label className="space-y-1">
              <span className="flex justify-between text-slate-500">
                <span>Top</span>
                <span className="font-mono-num">{topPct}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={95}
                value={topPct}
                onChange={(e) => updateTopPct(Number(e.target.value))}
                className="h-1.5 w-full accent-indigo-600"
              />
            </label>
            <label className="space-y-1">
              <span className="flex justify-between text-slate-500">
                <span>Bottom</span>
                <span className="font-mono-num">{bottomPct}%</span>
              </span>
              <input
                type="range"
                min={5}
                max={100}
                value={bottomPct}
                onChange={(e) => updateBottomPct(Number(e.target.value))}
                className="h-1.5 w-full accent-indigo-600"
              />
            </label>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="crop-reset-btn"
              onClick={handleReset}
              title="Kembalikan area crop ke penuh"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
            {image.crop && (
              <button
                type="button"
                onClick={handleApplyResetDirect}
                title="Hapus crop & kembalikan gambar asli"
                className="rounded-lg px-2 py-1.5 text-[10px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
              >
                Un-crop
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="crop-cancel-btn"
              onClick={onCancel}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="button"
              data-testid="crop-apply-btn"
              onClick={handleApply}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Check className="h-3.5 w-3.5" />
              Terapkan Crop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
