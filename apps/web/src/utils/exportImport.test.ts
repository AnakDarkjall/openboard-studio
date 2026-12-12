import { describe, expect, it } from 'vitest';
import {
  generateBoardMarkdown,
  generateBoardSvg,
  parseImportedBoardJson,
  resolveExportObjects,
  serializeBoardToJson,
} from './exportImport';
import { createBrowserObject } from './formatFactories';
import {
  buildStarterTemplateObjects,
  createFrameObject,
  createStickyNote,
  createTextObject,
} from './templateObjects';

describe('Lossless Board Export & Import Engine', () => {
  it('round-trips JSON board export and import preserving positions, styles, and connector attachments', () => {
    const objects = buildStarterTemplateObjects('architecture-diagram');
    const serialized = serializeBoardToJson(
      {
        title: 'System Blueprint',
        description: 'Architecture export test',
        templateId: 'architecture-diagram',
      },
      objects
    );

    const parsed = parseImportedBoardJson(serialized);
    expect(parsed.title).toBe('System Blueprint');
    expect(Object.keys(parsed.objects)).toHaveLength(Object.keys(objects).length);

    const conn = parsed.objects['tpl-arch-c1'];
    expect(conn?.type).toBe('connector');
    if (conn?.type === 'connector') {
      expect(conn.start.objectId).toBe('tpl-arch-client');
      expect(conn.end.objectId).toBe('tpl-arch-api');
      expect(conn.label).toBe('HTTPS');
    }
  });

  it('rejects malformed or invalid JSON board files cleanly', () => {
    expect(() => parseImportedBoardJson('{bad json')).toThrow(/not valid JSON/i);
    expect(() => parseImportedBoardJson('{"hello":"world"}')).toThrow(/objects/i);
  });

  it('generates valid standalone SVG containing shapes, text, stickies, and connectors', () => {
    const objects = buildStarterTemplateObjects('architecture-diagram');
    const { svg, width, height } = generateBoardSvg(objects, {
      includeBackground: true,
      backgroundColor: '#f8fafc',
    });

    expect(width).toBeGreaterThan(500);
    expect(height).toBeGreaterThan(300);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('OpenBoard Studio — System Architecture');
    expect(svg).toContain('HTTPS');
    expect(svg).toContain('<polyline');
  });

  it('resolves Selection, Layer Picker, Frame, excludeBrowsers & hidden layer scopes accurately', () => {
    const objects = buildStarterTemplateObjects('architecture-diagram');
    const browserObj = createBrowserObject({
      id: 'browser-1',
      x: -900,
      y: 0,
      chromeVariant: 'native',
    });
    const hiddenNote = createStickyNote({
      id: 'sticky-hidden',
      x: 50,
      y: 50,
      text: 'Rahasia',
      hidden: true,
    });
    const frame = createFrameObject({
      id: 'frame-slide-1',
      title: 'Slide Ide Konten',
      x: 1200,
      y: 0,
      width: 600,
      height: 400,
    });
    const insideText = createTextObject({
      id: 'text-in-frame',
      x: 1240,
      y: 60,
      text: 'Prompt AI Pemandangan 8K',
    });
    const all = {
      ...objects,
      [browserObj.id]: browserObj,
      [hiddenNote.id]: hiddenNote,
      [frame.id]: frame,
      [insideText.id]: insideText,
    };

    // 1. All scope with excludeBrowsers=true & includeHidden=false excludes browser + hidden
    const allClean = resolveExportObjects(all, {
      scope: 'all',
      excludeBrowsers: true,
      includeHidden: false,
    });
    expect(allClean.objects[browserObj.id]).toBeUndefined();
    expect(allClean.objects[hiddenNote.id]).toBeUndefined();
    expect(allClean.objects[frame.id]).toBeDefined();

    // 2. Selection scope pulls in connecting arrow between two selected nodes automatically
    const sel = resolveExportObjects(all, {
      scope: 'selection',
      selectedIds: ['tpl-arch-client', 'tpl-arch-api'],
    });
    expect(sel.objects['tpl-arch-client']).toBeDefined();
    expect(sel.objects['tpl-arch-api']).toBeDefined();
    expect(sel.objects['tpl-arch-c1']).toBeDefined();
    expect(sel.objects[frame.id]).toBeUndefined();

    // 3. Frame scope automatically captures contained objects + exact frameBounds
    const frameRes = resolveExportObjects(all, {
      scope: 'frame',
      frameId: frame.id,
    });
    expect(frameRes.objects[frame.id]).toBeDefined();
    expect(frameRes.objects[insideText.id]).toBeDefined();
    expect(frameRes.frameBounds).toEqual({
      minX: 1200,
      minY: 0,
      maxX: 1800,
      maxY: 400,
    });

    // 4. SVG grid overlay & tight non-frame bounds + Markdown outline
    const { svg: gridSvg, height: tightH } = generateBoardSvg(
      { [insideText.id]: insideText },
      { includeBackground: true, includeGrid: true, gridStyle: 'dots', padding: 0 }
    );
    expect(gridSvg).toContain('obs-export-grid');
    expect(tightH).toBeLessThan(120);

    const md = generateBoardMarkdown(
      { title: 'Ide Konten', description: 'Riset harian' },
      frameRes.objects
    );
    expect(md).toContain('# Ide Konten');
    expect(md).toContain('## Slide Ide Konten');
    expect(md).toContain('Prompt AI Pemandangan 8K');
  });
});
