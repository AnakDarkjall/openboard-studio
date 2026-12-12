/**
 * Smart auto-list continuation & list formatting utilities for Text Boxes & Sticky Notes.
 *
 * Supports:
 *   - Bullet dot (`• `)
 *   - Dash (`- `)
 *   - Asterisk (`* `)
 *   - Arrow (`→ ` / `> `)
 *   - Checklist (`[ ] ` / `[x] `)
 *   - Numbered (`1. `, `2. `, ...) and parenthesized (`1) `, `2) `)
 *   - Alphabetic (`a. `, `b. `, ...)
 *
 * Pressing Enter on a non-empty list item automatically inserts the matching
 * next prefix on the new line. Pressing Enter on an empty list item exits the
 * list cleanly by removing the dangling marker (matching Notion / Google Docs).
 */

export type ListFormatKind =
  | 'none'
  | 'bullet'
  | 'dash'
  | 'star'
  | 'number'
  | 'checklist';

export interface ParsedListLine {
  indent: string;
  indentLevel: number;
  kind: Exclude<ListFormatKind, 'none'> | 'alpha' | 'arrow';
  rawMarker: string;
  displayMarker: string;
  fullMatch: string;
  nextPrefix: string;
  body: string;
}

const LIST_PREFIX_RE =
  /^([ \t]*)(?:(\d+)([.)])[ \t]+|([a-zA-Z])([.)])[ \t]+|(\[[ xX]\])[ \t]+|([-*•→>])[ \t]+)(.*)$/;

export function parseListLine(line: string): ParsedListLine | null {
  const m = line.match(LIST_PREFIX_RE);
  if (!m) return null;

  const indent = m[1] ?? '';
  const indentLevel = Math.min(
    4,
    Math.floor(indent.replace(/\t/g, '  ').length / 2)
  );
  const numStr = m[2];
  const numPunct = m[3];
  const alphaStr = m[4];
  const alphaPunct = m[5];
  const checkStr = m[6];
  const bulletChar = m[7];
  const body = m[8] ?? '';

  if (numStr && numPunct) {
    const nextNum = parseInt(numStr, 10) + 1;
    const rawMarker = `${numStr}${numPunct}`;
    return {
      indent,
      indentLevel,
      kind: 'number',
      rawMarker,
      displayMarker: rawMarker,
      fullMatch: `${indent}${rawMarker} `,
      nextPrefix: `${indent}${nextNum}${numPunct} `,
      body,
    };
  }

  if (alphaStr && alphaPunct) {
    const code = alphaStr.charCodeAt(0);
    const isUpper = code >= 65 && code <= 90;
    const isLower = code >= 97 && code <= 122;
    const nextChar =
      (isLower && code < 122) || (isUpper && code < 90)
        ? String.fromCharCode(code + 1)
        : alphaStr;
    const rawMarker = `${alphaStr}${alphaPunct}`;
    return {
      indent,
      indentLevel,
      kind: 'alpha',
      rawMarker,
      displayMarker: rawMarker,
      fullMatch: `${indent}${rawMarker} `,
      nextPrefix: `${indent}${nextChar}${alphaPunct} `,
      body,
    };
  }

  if (checkStr) {
    const isChecked = checkStr.toLowerCase() === '[x]';
    return {
      indent,
      indentLevel,
      kind: 'checklist',
      rawMarker: checkStr,
      displayMarker: isChecked ? '☑' : '☐',
      fullMatch: `${indent}${checkStr} `,
      nextPrefix: `${indent}[ ] `,
      body,
    };
  }

  if (bulletChar) {
    const kind =
      bulletChar === '-'
        ? 'dash'
        : bulletChar === '*'
          ? 'star'
          : bulletChar === '•'
            ? 'bullet'
            : 'arrow';
    const displayMarker =
      bulletChar === '-' ? '–' : bulletChar === '>' ? '→' : bulletChar;
    return {
      indent,
      indentLevel,
      kind,
      rawMarker: bulletChar,
      displayMarker,
      fullMatch: `${indent}${bulletChar} `,
      nextPrefix: `${indent}${bulletChar} `,
      body,
    };
  }

  return null;
}

export function hasAnyListLine(text: string): boolean {
  if (!text) return false;
  return text.split('\n').some((line) => parseListLine(line) !== null);
}

/**
 * Computes the next text value & caret position when pressing Enter inside a
 * textarea. Returns `null` if the current line is NOT a list item so the
 * browser can perform standard newline behavior.
 */
export function handleAutoListEnter(
  value: string,
  selectionStart: number,
  selectionEnd: number
): { nextValue: string; nextCursor: number } | null {
  const before = value.slice(0, selectionStart);
  const after = value.slice(selectionEnd);
  const lineStartIdx = before.lastIndexOf('\n') + 1;
  const currentLineToCaret = before.slice(lineStartIdx);

  const parsed = parseListLine(currentLineToCaret);
  if (!parsed) {
    return null;
  }

  // If the user pressed Enter on an empty list item (only the prefix + optional whitespace),
  // exit the list cleanly by stripping the dangling marker on this line.
  const restOfLineEndIdx = after.indexOf('\n');
  const restOfLine =
    restOfLineEndIdx === -1 ? after : after.slice(0, restOfLineEndIdx);
  if (parsed.body.trim() === '' && restOfLine.trim() === '') {
    const nextValue = value.slice(0, lineStartIdx) + after;
    return { nextValue, nextCursor: lineStartIdx };
  }

  const insertion = `\n${parsed.nextPrefix}`;
  const nextValue = before + insertion + after;
  const nextCursor = before.length + insertion.length;
  return { nextValue, nextCursor };
}

function formatSingleLinePrefix(
  line: string,
  style: ListFormatKind,
  numCounter: number
): string {
  const parsed = parseListLine(line);
  const indent = parsed ? parsed.indent : (line.match(/^([ \t]*)/)?.[1] ?? '');
  const cleanBody = parsed ? parsed.body : line.slice(indent.length);

  if (style === 'none') {
    return indent + cleanBody;
  }

  switch (style) {
    case 'bullet':
      return `${indent}• ${cleanBody}`;
    case 'dash':
      return `${indent}- ${cleanBody}`;
    case 'star':
      return `${indent}* ${cleanBody}`;
    case 'checklist':
      return `${indent}[ ] ${cleanBody}`;
    case 'number':
      return `${indent}${numCounter}. ${cleanBody}`;
  }
}

/**
 * Smart selection-aware list formatting:
 * - When `selection` (active caret or highlighted range in the inline editor) is given,
 *   ONLY formats the lines covered by `[selection.start, selection.end]` and preserves
 *   every line above/below untouched (and returns updated selection offsets!).
 * - When toggling a style that is ALREADY applied to all targeted lines, toggles it OFF cleanly.
 * - When no selection is active (whole Text Box selected): if there is a heading/title
 *   separated by a blank line (`Judul\n\nItem 1\nItem 2`), smartly skips the title and
 *   starts the list from the body section below the blank line!
 */
export function applyListStyleToSelection(
  text: string,
  style: ListFormatKind,
  selection?: { start: number; end: number } | null
): { nextText: string; nextStart: number; nextEnd: number } {
  const safeText = text || '';
  const lines = safeText.split('\n');

  // Empty box -> seed starter prefix
  if (lines.length === 1 && lines[0]!.trim() === '') {
    const seeded =
      style === 'none'
        ? ''
        : style === 'bullet'
          ? '• '
          : style === 'dash'
            ? '- '
            : style === 'star'
              ? '* '
              : style === 'number'
                ? '1. '
                : '[ ] ';
    return { nextText: seeded, nextStart: seeded.length, nextEnd: seeded.length };
  }

  // Compute start/end character offsets for each line
  const lineOffsets: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const len = lines[i]!.length;
    lineOffsets.push({ start: cursor, end: cursor + len });
    cursor += len + 1; // +1 for '\n'
  }

  let targetStartLine = 0;
  let targetEndLine = lines.length - 1;

  if (selection) {
    const selStart = Math.max(0, Math.min(safeText.length, selection.start));
    const selEnd = Math.max(selStart, Math.min(safeText.length, selection.end));
    // Find first line containing selStart
    targetStartLine = lineOffsets.findIndex(
      (o) => selStart >= o.start && selStart <= o.end
    );
    if (targetStartLine === -1) targetStartLine = 0;

    // If selection ends exactly at start of next line (trailing newline highlighted), don't include that extra empty line
    const effectiveEnd =
      selEnd > selStart && safeText[selEnd - 1] === '\n' ? selEnd - 1 : selEnd;
    targetEndLine = lineOffsets.findIndex(
      (o) => effectiveEnd >= o.start && effectiveEnd <= o.end
    );
    if (targetEndLine === -1) targetEndLine = lines.length - 1;
  } else {
    // Smart whole-box mode: if there's a title/header above a blank line and body below, start after the blank line
    const firstBlankIdx = lines.findIndex((l, idx) => idx > 0 && l.trim() === '');
    const hasContentAfterBlank =
      firstBlankIdx !== -1 &&
      lines.slice(firstBlankIdx + 1).some((l) => l.trim().length > 0);
    if (firstBlankIdx !== -1 && firstBlankIdx <= 2 && hasContentAfterBlank) {
      targetStartLine = firstBlankIdx + 1;
    }
  }

  // Smart toggle: if every non-empty targeted line already has `style`, toggle back to 'none'
  const targetedNonEmpty = lines
    .slice(targetStartLine, targetEndLine + 1)
    .filter((l) => l.trim().length > 0);
  const allAlreadySameStyle =
    style !== 'none' &&
    targetedNonEmpty.length > 0 &&
    targetedNonEmpty.every((l) => parseListLine(l)?.kind === style);
  const effectiveStyle: ListFormatKind = allAlreadySameStyle ? 'none' : style;

  let numCounter = 1;
  const nextLines = lines.map((line, idx) => {
    if (idx < targetStartLine || idx > targetEndLine) {
      return line;
    }
    if (
      line.trim() === '' &&
      targetEndLine > targetStartLine &&
      effectiveStyle !== 'none'
    ) {
      return line;
    }
    const formatted = formatSingleLinePrefix(line, effectiveStyle, numCounter);
    if (effectiveStyle === 'number') {
      numCounter += 1;
    }
    return formatted;
  });

  const nextText = nextLines.join('\n');

  // Recompute updated selection range covering the newly formatted target lines
  let nextStart = 0;
  let nextEnd = nextText.length;
  let off = 0;
  for (let i = 0; i < nextLines.length; i += 1) {
    const len = nextLines[i]!.length;
    if (i === targetStartLine) {
      nextStart = selection && selection.start === selection.end ? off + len : off;
    }
    if (i === targetEndLine) {
      nextEnd = off + len;
    }
    off += len + 1;
  }

  return { nextText, nextStart, nextEnd };
}

/** Convenience wrapper used when formatting an entire text string cleanly */
export function applyListStyleToText(
  text: string,
  style: ListFormatKind,
  selection?: { start: number; end: number } | null
): string {
  return applyListStyleToSelection(text, style, selection).nextText;
}

/** HSL (h: 0-360, s: 0-100, l: 0-100) to #RRGGBB hex converter for smooth rainbow hue slider */
export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** #RRGGBB hex to HSL (h: 0-360, s: 0-100, l: 0-100) */
export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { h: 48, s: 96, l: 77 };
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = 0;

  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r:
        h = ((g - b) / d) % 6;
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  return {
    h,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/** Shift hex hue by degrees to auto-generate a harmonious secondary gradient stop */
export function deriveGradientCompanionColor(hex: string): string {
  const { h, s, l } = hexToHsl(hex);
  return hslToHex((h + 42) % 360, Math.min(95, Math.max(40, s)), Math.min(92, Math.max(20, l)));
}
