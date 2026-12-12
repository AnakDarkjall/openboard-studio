import { describe, expect, it } from 'vitest';
import { computeTextParagraphLayouts } from './textLayout';
import {
  applyListStyleToSelection,
  applyListStyleToText,
  deriveGradientCompanionColor,
  handleAutoListEnter,
  hexToHsl,
  hslToHex,
} from './textListHelper';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCanvasStore } from '../store/canvasStore';
import { useUserSettingsStore } from '../store/userSettingsStore';
import {
  estimateTextBoxAutoSize,
  getTextBoxPadding,
} from './textLayout';
import { createTextObject } from './templateObjects';

describe('Text Box Auto-List & Custom Highlight Color Helpers', () => {
  it('continues dash (- ), asterisk (* ), bullet (• ), checklist ([ ] ), and auto-increments numbered/alpha lists on Enter', () => {
    const dash = handleAutoListEnter('- Item pertama', 14, 14);
    expect(dash).toEqual({ nextValue: '- Item pertama\n- ', nextCursor: 17 });

    const star = handleAutoListEnter('* Poin A', 8, 8);
    expect(star).toEqual({ nextValue: '* Poin A\n* ', nextCursor: 11 });

    const bullet = handleAutoListEnter('• Ide utama', 11, 11);
    expect(bullet).toEqual({ nextValue: '• Ide utama\n• ', nextCursor: 14 });

    const numbered = handleAutoListEnter('1. Langkah awal', 15, 15);
    expect(numbered).toEqual({ nextValue: '1. Langkah awal\n2. ', nextCursor: 19 });

    const alpha = handleAutoListEnter('a. Bagian satu', 14, 14);
    expect(alpha).toEqual({ nextValue: 'a. Bagian satu\nb. ', nextCursor: 18 });

    const check = handleAutoListEnter('[x] Selesai', 11, 11);
    expect(check).toEqual({ nextValue: '[x] Selesai\n[ ] ', nextCursor: 16 });

    const nested = handleAutoListEnter('  - Sub item', 12, 12);
    expect(nested).toEqual({ nextValue: '  - Sub item\n  - ', nextCursor: 17 });
  });

  it('exits list cleanly when pressing Enter on an empty list marker', () => {
    const exit = handleAutoListEnter('- Item 1\n- ', 11, 11);
    expect(exit).toEqual({ nextValue: '- Item 1\n', nextCursor: 9 });

    // Non-list line returns null so standard Enter works normally
    expect(handleAutoListEnter('Paragraf biasa', 14, 14)).toBeNull();
  });

  it('switches list styles cleanly across multi-line text without doubling prefixes', () => {
    const raw = 'Satu\nDua\nTiga';
    const dashed = applyListStyleToText(raw, 'dash');
    expect(dashed).toBe('- Satu\n- Dua\n- Tiga');

    const numbered = applyListStyleToText(dashed, 'number');
    expect(numbered).toBe('1. Satu\n2. Dua\n3. Tiga');

    const starred = applyListStyleToText(numbered, 'star');
    expect(starred).toBe('* Satu\n* Dua\n* Tiga');

    const cleared = applyListStyleToText(starred, 'none');
    expect(cleared).toBe('Satu\nDua\nTiga');
  });

  it('converts HSL <-> Hex accurately for the Rainbow Hue Slider & gradient companion', () => {
    const hex = hslToHex(210, 80, 60);
    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    const back = hexToHsl(hex);
    expect(Math.abs(back.h - 210)).toBeLessThanOrEqual(2);

    const companion = deriveGradientCompanionColor('#fef08a');
    expect(companion).toMatch(/^#[0-9a-f]{6}$/);
    expect(companion).not.toBe('#fef08a');
  });

  it('applies list formatting ONLY to the selected lines (preserving title/other lines) and smartly skips heading paragraphs', () => {
    const doc = 'Judul Catatan\nPoin pertama\nPoin kedua\nPenutup';
    // Highlight only "Poin pertama\nPoin kedua"
    const start = doc.indexOf('Poin pertama');
    const end = doc.indexOf('\nPenutup');
    const res = applyListStyleToSelection(doc, 'bullet', { start, end });
    expect(res.nextText).toBe('Judul Catatan\n• Poin pertama\n• Poin kedua\nPenutup');

    // Re-applying the same style toggles it cleanly back off
    const toggledOff = applyListStyleToSelection(res.nextText, 'bullet', {
      start: res.nextStart,
      end: res.nextEnd,
    });
    expect(toggledOff.nextText).toBe(doc);

    // Whole-box smart mode: title separated by blank line is preserved untouched
    const withBlank = 'Judul Utama\n\nLangkah A\nLangkah B';
    const smartRes = applyListStyleToSelection(withBlank, 'number', null);
    expect(smartRes.nextText).toBe('Judul Utama\n\n1. Langkah A\n2. Langkah B');
  });

  it('computes hanging-indent layout with clean marker spacing so list text never aligns underneath the marker', () => {
    const layout = computeTextParagraphLayouts({
      text: 'Judul\n- Ini adalah teks list yang cukup panjang agar turun ke baris kedua',
      innerWidth: 200,
      fontSize: 18,
      fontFamily: 'Inter, sans-serif',
      baseX: 8,
      baseY: 8,
    });

    expect(layout.paragraphs).toHaveLength(2);
    const heading = layout.paragraphs[0]!;
    const item = layout.paragraphs[1]!;
    expect(heading.isList).toBe(false);
    expect(item.isList).toBe(true);
    expect(item.marker).toBe('–');
    // List marker is visually inset from heading, and text starts cleanly to the right of marker
    expect(item.markerX).toBeGreaterThan(heading.textX);
    expect(item.textX - item.markerX).toBeGreaterThanOrEqual(18);
    expect(item.lineCount).toBeGreaterThanOrEqual(2);
  });

  it('persists tool defaults to localStorage and supports named Workspace Profiles & Saved Text Styles', () => {
    window.localStorage.clear();
    useBoardDocumentStore.getState().resetToolDefaults();

    useBoardDocumentStore.getState().updateToolDefaults({
      textFontFamily: 'Caveat, cursive',
      textFontSize: 28,
      textLineHeight: 1.8,
      freehandSmoothing: 0.75,
    });

    const rawStored = window.localStorage.getItem('openboard-studio:tool-defaults:v1');
    expect(rawStored).toContain('Caveat, cursive');
    expect(rawStored).toContain('0.75');

    // Save a named workspace profile, mutate settings, then restore the profile in 1 click
    useCanvasStore.getState().updateSettings({ gridStyle: 'cross' });
    const prof = useUserSettingsStore
      .getState()
      .saveWorkspaceProfile('Mode Belajar');
    expect(prof.name).toBe('Mode Belajar');

    useCanvasStore.getState().updateSettings({ gridStyle: 'none' });
    useBoardDocumentStore.getState().updateToolDefaults({ textFontSize: 14 });
    expect(useCanvasStore.getState().settings.gridStyle).toBe('none');

    useUserSettingsStore.getState().applyWorkspaceProfile(prof.id);
    expect(useCanvasStore.getState().settings.gridStyle).toBe('cross');
    expect(useBoardDocumentStore.getState().toolDefaults.textFontSize).toBe(28);

    // Save reusable Text Style Preset
    const sampleText = createTextObject({
      x: 0,
      y: 0,
      fontFamily: 'Poppins, sans-serif',
      fontSize: 24,
      backgroundColor: '#fef08a',
      backgroundStyle: 'accent-bar',
    });
    const preset = useUserSettingsStore
      .getState()
      .saveTextStylePreset('Callout Kuning', sampleText);
    expect(preset.backgroundStyle).toBe('accent-bar');
    expect(useUserSettingsStore.getState().savedTextStyles.some((p) => p.id === preset.id)).toBe(true);

    // Clean up defaults
    useUserSettingsStore.getState().resetAllDefaults();
  });

  it('uses tight balanced Miro/Figma margins and auto-hugs width & height for plain transparent text boxes', () => {
    const plainPad = getTextBoxPadding({ hasVisualBg: false, borderWidth: 0 });
    expect(plainPad).toEqual({ top: 4, right: 6, bottom: 4, left: 6 });

    const pillPad = getTextBoxPadding({
      hasVisualBg: true,
      backgroundStyle: 'pill',
      borderWidth: 0,
    });
    expect(pillPad.left).toBeGreaterThan(plainPad.left);

    const shortSize = estimateTextBoxAutoSize({
      text: 'Halo',
      currentWidth: 260,
      autoWidth: true,
      fontSize: 20,
      fontFamily: 'Inter, sans-serif',
      lineHeight: 1.35,
      padding: plainPad,
    });
    const longerSize = estimateTextBoxAutoSize({
      text: 'kalau ini gimana nih gak kelihatan textnya',
      currentWidth: 260,
      autoWidth: true,
      fontSize: 20,
      fontFamily: 'Inter, sans-serif',
      lineHeight: 1.35,
      padding: plainPad,
    });
    const fixedWrapSize = estimateTextBoxAutoSize({
      text: 'kalau ini gimana nih gak kelihatan textnya',
      currentWidth: 160,
      autoWidth: false,
      fontSize: 20,
      fontFamily: 'Inter, sans-serif',
      lineHeight: 1.35,
      padding: plainPad,
    });

    // Short text shrinks tightly horizontally & vertically instead of keeping a giant 260x88 box
    expect(shortSize.width).toBeLessThan(120);
    expect(shortSize.height).toBeLessThan(44);
    // Longer single-line sentence expands smoothly horizontally up to 560px max auto-width
    expect(longerSize.width).toBeGreaterThan(shortSize.width);
    expect(longerSize.width).toBeLessThanOrEqual(560);
    // Manually constrained fixed-width text preserves width and grows vertically
    expect(fixedWrapSize.width).toBe(160);
    expect(fixedWrapSize.height).toBeGreaterThan(shortSize.height);
  });
});
