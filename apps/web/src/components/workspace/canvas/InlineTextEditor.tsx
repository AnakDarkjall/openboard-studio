import {
  computeConnectorGeometry,
  resolveConnectorEndpoints,
  worldToScreen,
  type BoardObject,
  type ViewportState,
} from '@openboard/shared';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import {
  estimateTextBoxAutoSize,
  getTextBoxPadding,
  hasTextBoxVisualBackground,
} from '../../../utils/textLayout';
import { handleAutoListEnter } from '../../../utils/textListHelper';

interface InlineTextEditorProps {
  object: BoardObject;
  allObjects: Record<string, BoardObject>;
  viewport: ViewportState;
  onLiveChange?: (id: string, text: string) => void;
  onLiveSizeChange?: (id: string, width: number, height: number) => void;
  onCommit: (
    id: string,
    text: string,
    fittedHeight?: number,
    fittedWidth?: number
  ) => void;
  onCancel: () => void;
}

export const InlineTextEditor: React.FC<InlineTextEditorProps> = ({
  object,
  allObjects,
  viewport,
  onLiveChange,
  onLiveSizeChange,
  onCommit,
  onCancel,
}) => {
  const initialText =
    object.type === 'sticky' || object.type === 'text'
      ? object.text
      : object.type === 'shape'
        ? object.text ?? ''
        : object.type === 'connector'
          ? object.label ?? ''
          : object.type === 'frame'
            ? object.title
            : '';

  const [value, setValue] = useState(initialText);
  const [autoWidthPx, setAutoWidthPx] = useState(Math.max(44, object.width));
  const [autoHeightPx, setAutoHeightPx] = useState(Math.max(24, object.height));
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const committedRef = useRef(false);
  const liveSizeRef = useRef({ width: object.width, height: object.height });
  const setActiveTextSelection = useBoardDocumentStore(
    (s) => s.setActiveTextSelection
  );
  const activeTextSelection = useBoardDocumentStore(
    (s) => s.activeTextSelection
  );

  // Sync external updates (e.g. clicking an Auto-List button in PropertiesPanel while editing)
  useEffect(() => {
    if (initialText !== value) {
      setValue(initialText);
      const el = textareaRef.current;
      if (
        el &&
        activeTextSelection &&
        activeTextSelection.objectId === object.id
      ) {
        window.requestAnimationFrame(() => {
          el.selectionStart = activeTextSelection.start;
          el.selectionEnd = activeTextSelection.end;
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialText]);

  useEffect(() => {
    committedRef.current = false;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.select();
    setActiveTextSelection({
      objectId: object.id,
      start: 0,
      end: el.value.length,
    });
  }, [object.id, setActiveTextSelection]);

  const syncSelection = (el: HTMLTextAreaElement) => {
    setActiveTextSelection({
      objectId: object.id,
      start: el.selectionStart ?? 0,
      end: el.selectionEnd ?? 0,
    });
  };

  const textHasVisualBg =
    object.type === 'text' ? hasTextBoxVisualBackground(object) : false;
  const textPad =
    object.type === 'text'
      ? getTextBoxPadding({
          hasVisualBg: textHasVisualBg,
          backgroundStyle: object.backgroundStyle,
          borderWidth: object.borderWidth,
        })
      : null;

  // Live Miro/Figma auto-hug width & height measurement for Text Boxes
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el || object.type !== 'text' || !textPad) return;

    const fs = object.fontSize;
    const lh = object.lineHeight ?? 1.35;
    const allowAutoWidth = object.autoWidth !== false;

    const estimated = estimateTextBoxAutoSize({
      text: value,
      currentWidth: object.width,
      autoWidth: allowAutoWidth,
      fontSize: fs,
      fontFamily: object.fontFamily,
      fontWeight: object.fontWeight,
      fontStyle: object.fontStyle,
      lineHeight: lh,
      letterSpacing: object.letterSpacing,
      textTransform: object.textTransform,
      padding: textPad,
    });

    const nextW = allowAutoWidth ? estimated.width : Math.max(44, object.width);
    el.style.width = `${nextW}px`;
    // Collapse height to 0px before reading scrollHeight so single-line boxes shrink cleanly
    // instead of inheriting the browser's default 2-row <textarea> minimum height!
    el.style.height = '0px';
    const domScrollH = el.scrollHeight;
    const singleLineMinH = Math.ceil(fs * lh + textPad.top + textPad.bottom + 2);
    const nextH = Math.max(
      singleLineMinH,
      domScrollH > 0 ? Math.ceil(domScrollH + 1) : estimated.height
    );
    el.style.height = `${nextH}px`;

    setAutoWidthPx(nextW);
    setAutoHeightPx(nextH);

    if (
      liveSizeRef.current.width !== nextW ||
      liveSizeRef.current.height !== nextH
    ) {
      liveSizeRef.current = { width: nextW, height: nextH };
      onLiveSizeChange?.(object.id, nextW, nextH);
    }
  }, [
    value,
    object.id,
    object.type,
    object.width,
    object.type === 'text' ? object.autoWidth : false,
    object.type === 'text' ? object.fontSize : 0,
    object.type === 'text' ? object.fontFamily : '',
    object.type === 'text' ? object.fontWeight : 'normal',
    object.type === 'text' ? object.fontStyle : 'normal',
    object.type === 'text' ? object.lineHeight : 0,
    object.type === 'text' ? object.letterSpacing : 0,
    object.type === 'text' ? object.textTransform : 'none',
    textPad?.top,
    textPad?.right,
    textPad?.bottom,
    textPad?.left,
    onLiveSizeChange,
  ]);

  // Compute screen projection & typography matching Konva rendering
  if (object.type === 'connector') {
    const resolved = resolveConnectorEndpoints(object, allObjects);
    const geom = computeConnectorGeometry(resolved, object.connectorKind, {
      controlPoint: object.controlPoint,
      curveStrength: object.curveStrength,
    });
    const screenMid = worldToScreen(geom.midpoint, viewport);

    return (
      <input
        type="text"
        value={value}
        autoFocus
        placeholder="Connector label..."
        onChange={(e) => {
          setValue(e.target.value);
          onLiveChange?.(object.id, e.target.value);
        }}
        onBlur={() => onCommit(object.id, value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            onCommit(object.id, value);
          } else if (e.key === 'Escape') {
            onCancel();
          }
        }}
        style={{
          left: screenMid.x - 80,
          top: screenMid.y - 16,
          width: 160,
        }}
        className="absolute z-40 rounded-full border-2 border-indigo-500 bg-white px-3 py-1 text-center text-xs font-semibold text-slate-900 shadow-lg outline-none dark:bg-slate-900 dark:text-slate-100"
      />
    );
  }

  if (object.type === 'frame') {
    const screenHeader = worldToScreen(
      { x: object.x, y: object.y - 30 },
      viewport
    );
    return (
      <input
        type="text"
        aria-label="Frame title editor"
        value={value}
        autoFocus
        placeholder="Frame title..."
        onChange={(e) => {
          setValue(e.target.value);
          onLiveChange?.(object.id, e.target.value);
        }}
        onBlur={() => onCommit(object.id, value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            onCommit(object.id, value);
          } else if (e.key === 'Escape') {
            onCancel();
          }
        }}
        style={{
          left: screenHeader.x,
          top: screenHeader.y,
          width: Math.max(160, Math.min(340, object.width * viewport.scale)),
        }}
        className="absolute z-40 rounded-lg border-2 border-indigo-500 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 shadow-lg outline-none dark:bg-slate-900 dark:text-slate-100"
      />
    );
  }

  if (
    object.type !== 'sticky' &&
    object.type !== 'text' &&
    object.type !== 'shape'
  ) {
    return null;
  }

  const screenTopLeft = worldToScreen({ x: object.x, y: object.y }, viewport);
  const padding = object.type === 'sticky' ? 14 : object.type === 'shape' ? 12 : 4;
  const stickyTopExtra =
    object.type === 'sticky' && object.headerBadge?.trim() ? 24 : 0;
  const fontSize =
    object.type === 'sticky' || object.type === 'text'
      ? object.fontSize
      : object.fontSize ?? 14;
  const fontFamily =
    object.type === 'text'
      ? object.fontFamily
      : object.type === 'sticky' && object.fontFamily
        ? object.fontFamily
        : 'Inter, sans-serif';
  const fontWeight =
    object.type === 'text'
      ? object.fontWeight
      : object.type === 'sticky' && object.fontWeight
        ? object.fontWeight
        : object.type === 'shape'
          ? 500
          : 400;
  const fontStyle =
    object.type === 'text'
      ? object.fontStyle
      : object.type === 'sticky' && object.fontStyle
        ? object.fontStyle
        : 'normal';
  const textDecoration =
    object.type === 'text' && object.textDecoration && object.textDecoration !== 'none'
      ? object.textDecoration
      : 'none';
  const lineHeight =
    object.type === 'sticky'
      ? 1.4
      : object.type === 'text'
        ? object.lineHeight ?? 1.35
        : 1.35;
  const textAlign =
    object.type === 'sticky' || object.type === 'text'
      ? object.textAlign
      : object.textAlign ?? 'center';
  const color =
    object.type === 'sticky'
      ? object.stickyStyle === 'neon'
        ? '#f8fafc'
        : object.textColor
      : object.type === 'text'
        ? object.textColor
        : object.textColor ?? '#0f172a';
  const letterSpacing = object.type === 'text' ? object.letterSpacing ?? 0 : 0;
  const textTransform =
    object.type === 'text' ? object.textTransform ?? 'none' : 'none';

  // For Text Boxes, keep editor background 100% transparent so the canvas (or Konva's
  // live Highlight Background/Border drawn underneath) shows through with full readability!
  const backgroundColor =
    object.type === 'text'
      ? 'transparent'
      : object.type === 'sticky'
        ? object.stickyStyle === 'neon'
          ? '#0f172a'
          : object.fill
        : 'transparent';

  const commitCurrent = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    if (object.type === 'text') {
      const el = textareaRef.current;
      const allowAutoWidth = object.autoWidth !== false;
      const pad = textPad ?? { top: 4, right: 6, bottom: 4, left: 6 };
      const estimated = estimateTextBoxAutoSize({
        text: value,
        currentWidth: object.width,
        autoWidth: allowAutoWidth,
        fontSize: object.fontSize,
        fontFamily: object.fontFamily,
        fontWeight: object.fontWeight,
        fontStyle: object.fontStyle,
        lineHeight: object.lineHeight,
        letterSpacing: object.letterSpacing,
        textTransform: object.textTransform,
        padding: pad,
      });
      const finalWidth = allowAutoWidth ? estimated.width : object.width;
      let finalHeight = estimated.height;
      if (el) {
        el.style.width = `${finalWidth}px`;
        el.style.height = '0px';
        const measuredScrollH = el.scrollHeight;
        if (measuredScrollH > 0) {
          const singleLineMinH = Math.ceil(
            object.fontSize * (object.lineHeight ?? 1.35) + pad.top + pad.bottom + 2
          );
          finalHeight = Math.max(singleLineMinH, Math.ceil(measuredScrollH + 1));
        }
      }
      onCommit(object.id, value, finalHeight, finalWidth);
    } else {
      onCommit(object.id, value);
    }
  };

  const resolvedPaddingCss =
    object.type === 'text' && textPad
      ? `${textPad.top}px ${textPad.right}px ${textPad.bottom}px ${textPad.left}px`
      : `${padding + stickyTopExtra}px ${padding}px ${padding}px ${padding}px`;

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      spellCheck={false}
      aria-label="Inline object text editor"
      placeholder={object.type === 'text' ? 'Ketik teks...' : 'Type note...'}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        onLiveChange?.(object.id, e.target.value);
        syncSelection(e.currentTarget);
      }}
      onSelect={(e) => syncSelection(e.currentTarget)}
      onKeyUp={(e) => syncSelection(e.currentTarget)}
      onMouseUp={(e) => syncSelection(e.currentTarget)}
      onBlur={commitCurrent}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          commitCurrent();
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          commitCurrent();
          return;
        }
        // Smart Auto-List continuation on Enter (- , * , • , 1. , a. , [ ] )
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
          const el = e.currentTarget;
          const result = handleAutoListEnter(
            value,
            el.selectionStart ?? value.length,
            el.selectionEnd ?? value.length
          );
          if (result) {
            e.preventDefault();
            setValue(result.nextValue);
            onLiveChange?.(object.id, result.nextValue);
            window.requestAnimationFrame(() => {
              el.selectionStart = result.nextCursor;
              el.selectionEnd = result.nextCursor;
            });
          }
          return;
        }
        // Tab / Shift+Tab indentation inside Text Box & Sticky Note
        if (e.key === 'Tab') {
          e.preventDefault();
          const el = e.currentTarget;
          const start = el.selectionStart ?? 0;
          const end = el.selectionEnd ?? 0;
          const lineStart = value.lastIndexOf('\n', start - 1) + 1;
          if (e.shiftKey) {
            if (value.slice(lineStart, lineStart + 2) === '  ') {
              const nextVal = value.slice(0, lineStart) + value.slice(lineStart + 2);
              setValue(nextVal);
              onLiveChange?.(object.id, nextVal);
              window.requestAnimationFrame(() => {
                el.selectionStart = Math.max(lineStart, start - 2);
                el.selectionEnd = Math.max(lineStart, end - 2);
              });
            }
          } else {
            const nextVal = value.slice(0, lineStart) + '  ' + value.slice(lineStart);
            setValue(nextVal);
            onLiveChange?.(object.id, nextVal);
            window.requestAnimationFrame(() => {
              el.selectionStart = start + 2;
              el.selectionEnd = end + 2;
            });
          }
        }
      }}
      style={{
        position: 'absolute',
        left: screenTopLeft.x,
        top: screenTopLeft.y,
        width:
          object.type === 'text'
            ? Math.max(44, autoWidthPx)
            : Math.max(48, object.width),
        height:
          object.type === 'text'
            ? Math.max(24, autoHeightPx)
            : Math.max(32, object.height),
        padding: resolvedPaddingCss,
        fontSize: `${fontSize}px`,
        fontFamily,
        fontWeight,
        fontStyle,
        textDecoration,
        letterSpacing: `${letterSpacing}px`,
        textTransform,
        textAlign,
        color,
        caretColor: color,
        backgroundColor,
        lineHeight,
        border: 'none',
        outline:
          object.type === 'text'
            ? '1.5px solid rgba(99, 102, 241, 0.85)'
            : '2px solid #6366f1',
        outlineOffset: '0px',
        transformOrigin: 'top left',
        transform: `scale(${viewport.scale}) rotate(${object.rotation}deg)`,
        resize: 'none',
        overflow: 'hidden',
        borderRadius: object.type === 'sticky' ? '8px' : '4px',
      }}
      className="z-40"
    />
  );
};
