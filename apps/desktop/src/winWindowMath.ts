export interface WinRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes the SetWindowPos rectangle compensated for Windows 10/11 DWM
 * invisible drop-shadow resize borders (typically ~7px left/right/bottom)
 * so the visible app frame aligns pixel-perfectly inside a canvas card slot.
 */
export function computeDwmCompensatedRect(
  target: WinRect,
  outerRect: WinRect,
  visibleRect: WinRect
): WinRect {
  const clampPad = (v: number) =>
    Number.isFinite(v) ? Math.max(0, Math.min(24, Math.round(v))) : 0;

  const padLeft = clampPad(visibleRect.x - outerRect.x);
  const padTop = clampPad(visibleRect.y - outerRect.y);
  const padRight = clampPad(
    outerRect.x + outerRect.width - (visibleRect.x + visibleRect.width)
  );
  const padBottom = clampPad(
    outerRect.y + outerRect.height - (visibleRect.y + visibleRect.height)
  );

  return {
    x: Math.round(target.x - padLeft),
    y: Math.round(target.y - padTop),
    width: Math.max(120, Math.round(target.width + padLeft + padRight)),
    height: Math.max(80, Math.round(target.height + padTop + padBottom)),
  };
}

/**
 * Extracts a decimal Windows HWND from an Electron desktopCapturer window source ID
 * (format: `window:<decimal_hwnd>:0`).
 */
export function parseHwndFromCaptureSourceId(sourceId: string): number | null {
  const match = sourceId.match(/^window:(\d+):/i);
  if (!match?.[1]) return null;
  const parsed = Number(match[1]);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
