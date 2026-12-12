import {
  computeConnectorGeometry,
  offsetPolyline,
  resolveConnectorDash,
} from '@openboard/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BUILTIN_CONNECTOR_TEMPLATES,
  parseConnectorTemplateCode,
  serializeConnectorTemplateCode,
  useCustomConnectorStore,
} from '../store/customConnectorStore';
import { generateBoardSvg } from './exportImport';
import { createConnectorObject } from './templateObjects';

describe('Connector Pro Geometry, Code Templates & SVG Export', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCustomConnectorStore.setState({ userTemplates: [] });
  });

  it('computes rounded-elbow corners smoothly and respects custom controlPoint bend', () => {
    const resolved = {
      start: { x: 0, y: 0 },
      end: { x: 240, y: 140 },
      startSide: 'right' as const,
      endSide: 'left' as const,
    };

    const sharp = computeConnectorGeometry(resolved, 'elbow');
    const rounded = computeConnectorGeometry(resolved, 'rounded-elbow');
    expect(rounded.points.length).toBeGreaterThan(sharp.points.length);

    // Quadratic curve passes directly through the user-dragged controlPoint at t = 0.5
    const bend = { x: 120, y: -60 };
    const bentCurved = computeConnectorGeometry(resolved, 'curved', {
      controlPoint: bend,
    });
    expect(Math.round(bentCurved.midpoint.x)).toBe(bend.x);
    expect(Math.round(bentCurved.midpoint.y)).toBe(bend.y);

    // Orthogonal elbow also bends through custom controlPoint
    const bentElbow = computeConnectorGeometry(resolved, 'elbow', {
      controlPoint: { x: 180, y: 70 },
    });
    expect(bentElbow.points).toContain(180);
  });

  it('offsets parallel rails cleanly for double connectors and resolves all 5 dash styles', () => {
    const horizontal = [0, 100, 200, 100];
    const upper = offsetPolyline(horizontal, 4);
    const lower = offsetPolyline(horizontal, -4);
    expect(upper.length).toBe(4);
    expect(lower.length).toBe(4);
    expect(Math.abs((upper[1] ?? 0) - (lower[1] ?? 0))).toBeCloseTo(8, 3);

    expect(resolveConnectorDash('solid', 2.5)).toBeUndefined();
    expect(resolveConnectorDash('dashed', 2.5)?.length).toBe(2);
    expect(resolveConnectorDash('dotted', 2.5)?.length).toBe(2);
    expect(resolveConnectorDash('dash-dot', 2.5)?.length).toBe(4);
    expect(resolveConnectorDash('custom', 2.5, [14, 5, 3, 5])).toEqual([14, 5, 3, 5]);
  });

  it('round-trips JSON connector template code and rejects invalid or unsafe SVG paths', () => {
    const starter = BUILTIN_CONNECTOR_TEMPLATES.find(
      (t) => t.id === 'builtin-custom-svg-star'
    )!;
    const json = serializeConnectorTemplateCode(starter);
    const parsed = parseConnectorTemplateCode(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.template.name).toBe(starter.name);
      expect(parsed.template.connectorKind).toBe('curved');
      expect(parsed.template.lineStyle).toBe('custom');
      expect(parsed.template.customDash).toEqual([14, 5, 3, 5]);
      expect(parsed.template.customEndSvgPath).toBe(starter.customEndSvgPath);
      expect(parsed.template.animatedFlow).toBe(true);
    }

    // Invalid JSON syntax
    const badJson = parseConnectorTemplateCode('{ broken json');
    expect(badJson.ok).toBe(false);

    // Invalid connectorKind
    const badKind = parseConnectorTemplateCode(
      JSON.stringify({ connectorKind: 'zigzag-unknown' })
    );
    expect(badKind.ok).toBe(false);

    // Security: reject script / injection attempts inside custom SVG path
    const xssAttempt = parseConnectorTemplateCode(
      JSON.stringify({
        connectorKind: 'curved',
        customEndSvgPath: 'M 0 0"/><script>alert(1)</script>',
      })
    );
    expect(xssAttempt.ok).toBe(false);
  });

  it('saves and deletes custom connector templates in persistent store', () => {
    const saved = useCustomConnectorStore.getState().saveTemplate({
      name: 'Pipeline Neon',
      connectorKind: 'double',
      lineStyle: 'dashed',
      stroke: '#06b6d4',
      strokeWidth: 3,
      startArrow: 'hollow-dot',
      endArrow: 'stealth',
      animatedFlow: true,
      doubleGap: 7,
      labelStyle: 'solid',
    });

    expect(useCustomConnectorStore.getState().userTemplates).toHaveLength(1);
    expect(
      window.localStorage.getItem('openboard-studio:custom-connectors:v1')
    ).toContain('Pipeline Neon');

    useCustomConnectorStore.getState().deleteTemplate(saved.id);
    expect(useCustomConnectorStore.getState().userTemplates).toHaveLength(0);
  });

  it('exports double rails, custom dash, custom SVG arrowhead, and solid badge to SVG', () => {
    const conn = createConnectorObject({
      id: 'conn-pro-1',
      connectorKind: 'double',
      lineStyle: 'custom',
      customDash: [12, 4, 2, 4],
      stroke: '#db2777',
      strokeWidth: 3,
      startArrow: 'crows-foot',
      endArrow: 'filled-arrow',
      customEndSvgPath: 'M -14 -6 L 0 0 L -14 6 L -9 0 Z',
      label: 'Stream',
      labelStyle: 'solid',
      doubleGap: 6,
      start: { objectId: null, anchor: 'auto', x: 0, y: 0 },
      end: { objectId: null, anchor: 'auto', x: 240, y: 80 },
    });

    const { svg } = generateBoardSvg({ [conn.id]: conn });

    // Double connector emits two parallel polylines with custom dasharray
    const polylines = svg.match(/stroke-dasharray="12 4 2 4"/g) ?? [];
    expect(polylines.length).toBe(2);
    // Custom SVG arrowhead path preserved
    expect(svg).toContain('d="M -14 -6 L 0 0 L -14 6 L -9 0 Z"');
    // Solid label pill rendered with stroke color and white text
    expect(svg).toContain('>Stream</text>');
    expect(svg).toContain('fill="#ffffff"');
  });
});
