export type DoodleCategory = 'accents' | 'arrows' | 'callouts' | 'icons';

export interface DoodleItem {
  id: string;
  name: string;
  category: DoodleCategory;
  keywords: string[];
  viewBox: string;
  width: number;
  height: number;
  /** SVG inner markup using `currentColor` so users can stamp in ANY ink color */
  paths: string;
}

export interface SketchStroke {
  points: { x: number; y: number }[];
  color: string;
  width: number;
}

export const DOODLE_INK_PALETTE = [
  { label: 'Ink Black', value: '#0f172a' },
  { label: 'Indigo', value: '#4f46e5' },
  { label: 'Rose', value: '#e11d48' },
  { label: 'Amber', value: '#d97706' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Sky', value: '#0284c7' },
  { label: 'Chalk White', value: '#ffffff' },
] as const;

const SAFE_SVG_PATH_RE = /^[0-9MmLlHhVvCcSsQqTtAaZz\s.,+-]+$/;

export function isValidSvgPathData(d: string): boolean {
  const trimmed = d.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 2000 &&
    SAFE_SVG_PATH_RE.test(trimmed)
  );
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function doodleToSvgDataUrl(
  doodle: DoodleItem,
  inkColor = '#0f172a'
): string {
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(inkColor.trim())
    ? inkColor.trim()
    : '#0f172a';
  const coloredPaths = doodle.paths.replaceAll('currentColor', safeColor);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${doodle.viewBox}" width="${doodle.width}" height="${doodle.height}" fill="none">${coloredPaths}</svg>`;
  return encodeSvgDataUrl(svg);
}

export function customPathToSvgDataUrl(options: {
  pathData: string;
  color: string;
  strokeWidth: number;
  filled: boolean;
  viewBox?: string;
}): string {
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(options.color.trim())
    ? options.color.trim()
    : '#0f172a';
  const vb = options.viewBox ?? '0 0 120 120';
  const fill = options.filled ? safeColor : 'none';
  const sw = Math.max(1, Math.min(14, options.strokeWidth));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="140" height="140" fill="none"><path d="${options.pathData.trim()}" fill="${fill}" stroke="${safeColor}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return encodeSvgDataUrl(svg);
}

/**
 * Compiles hand-drawn sketch strokes into a tightly cropped, scalable transparent SVG vector.
 */
export function strokesToVectorSvg(strokes: SketchStroke[]): {
  svgDataUrl: string;
  width: number;
  height: number;
} | null {
  const valid = strokes.filter((s) => s.points.length > 0);
  if (valid.length === 0) return null;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxStroke = 4;

  for (const stroke of valid) {
    maxStroke = Math.max(maxStroke, stroke.width);
    for (const pt of stroke.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  const pad = Math.max(10, Math.ceil(maxStroke * 1.4));
  const vbX = Math.floor(minX - pad);
  const vbY = Math.floor(minY - pad);
  const vbW = Math.max(36, Math.ceil(maxX - minX + pad * 2));
  const vbH = Math.max(36, Math.ceil(maxY - minY + pad * 2));

  const pathElements = valid.map((stroke) => {
    const pts = stroke.points;
    const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(stroke.color)
      ? stroke.color
      : '#0f172a';

    if (pts.length === 1) {
      const p = pts[0]!;
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(stroke.width / 2).toFixed(1)}" fill="${safeColor}"/>`;
    }

    // Smooth quadratic midpoint path for organic hand-drawn feel
    let d = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
    if (pts.length === 2) {
      d += ` L ${pts[1]!.x.toFixed(1)} ${pts[1]!.y.toFixed(1)}`;
    } else {
      for (let i = 1; i < pts.length - 1; i += 1) {
        const curr = pts[i]!;
        const next = pts[i + 1]!;
        const midX = (curr.x + next.x) / 2;
        const midY = (curr.y + next.y) / 2;
        d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
      }
      const last = pts[pts.length - 1]!;
      d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    }

    return `<path d="${d}" fill="none" stroke="${safeColor}" stroke-width="${stroke.width.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });

  // Fit nice default stamp dimensions while preserving exact natural aspect ratio
  const maxDim = 200;
  const scale = Math.min(1, maxDim / Math.max(vbW, vbH));
  const outW = Math.max(64, Math.round(vbW * scale));
  const outH = Math.max(64, Math.round(vbH * scale));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${outW}" height="${outH}" fill="none">${pathElements.join('')}</svg>`;
  return {
    svgDataUrl: encodeSvgDataUrl(svg),
    width: outW,
    height: outH,
  };
}

/**
 * Strips scripts, foreignObject, and inline event handlers from an uploaded SVG string.
 */
export function sanitizeUploadedSvg(rawSvg: string): string | null {
  if (!rawSvg.includes('<svg')) return null;
  const cleaned = rawSvg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
  if (!cleaned.includes('<svg')) return null;
  return encodeSvgDataUrl(cleaned.trim());
}

/**
 * 32 original hand-drawn sketchy SVG vector doodles (inspired by editorial/whiteboard ink doodles).
 */
export const BUILTIN_DOODLES: readonly DoodleItem[] = [
  // --- ACCENTS & HIGHLIGHTS (10) ---
  {
    id: 'ddl-crown',
    name: 'Sketch Crown',
    category: 'accents',
    keywords: ['crown', 'king', 'queen', 'mahkota', 'vip', 'winner'],
    viewBox: '0 0 120 96',
    width: 140,
    height: 112,
    paths:
      '<path d="M 18 72 L 12 30 L 38 48 L 60 16 L 82 48 L 108 30 L 102 72 Z" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M 22 82 Q 60 76 98 82" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><circle cx="12" cy="24" r="3.5" fill="currentColor"/><circle cx="60" cy="11" r="4" fill="currentColor"/><circle cx="108" cy="24" r="3.5" fill="currentColor"/>',
  },
  {
    id: 'ddl-sparkles',
    name: 'Magic Sparkles',
    category: 'accents',
    keywords: ['sparkle', 'star', 'magic', 'kilau', 'shine', 'bintang'],
    viewBox: '0 0 120 120',
    width: 132,
    height: 132,
    paths:
      '<path d="M 52 14 Q 54 48 86 52 Q 54 56 52 92 Q 50 56 18 52 Q 50 48 52 14 Z" stroke="currentColor" stroke-width="4.5" stroke-linejoin="round"/><path d="M 92 70 Q 93 84 106 86 Q 93 88 92 102 Q 91 88 78 86 Q 91 84 92 70 Z" stroke="currentColor" stroke-width="3.8" stroke-linejoin="round"/><path d="M 28 84 Q 29 92 37 93 Q 29 94 28 102 Q 27 94 19 93 Q 27 92 28 84 Z" fill="currentColor"/>',
  },
  {
    id: 'ddl-burst',
    name: 'Emphasis Burst',
    category: 'accents',
    keywords: ['burst', 'rays', 'pop', 'accent', 'ledakan', 'sinar'],
    viewBox: '0 0 120 120',
    width: 132,
    height: 132,
    paths:
      '<path d="M 60 12 L 60 34 M 60 86 L 60 108 M 12 60 L 34 60 M 86 60 L 108 60 M 25 25 L 41 41 M 79 79 L 95 95 M 95 25 L 79 41 M 41 79 L 25 95" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-sun-rays',
    name: 'Top Fan Rays',
    category: 'accents',
    keywords: ['rays', 'accent', 'wow', 'highlight', 'atas', 'sorot'],
    viewBox: '0 0 140 80',
    width: 156,
    height: 90,
    paths:
      '<path d="M 22 64 L 12 42 M 46 54 L 38 22 M 70 48 L 70 12 M 94 54 L 102 22 M 118 64 L 128 42" stroke="currentColor" stroke-width="5.2" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-lightning',
    name: 'Lightning Bolt',
    category: 'accents',
    keywords: ['lightning', 'bolt', 'flash', 'petir', 'fast', 'energi'],
    viewBox: '0 0 100 120',
    width: 112,
    height: 134,
    paths:
      '<path d="M 62 10 L 22 62 L 50 62 L 38 110 L 78 52 L 50 52 Z" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-squiggle',
    name: 'Squiggle Underline',
    category: 'accents',
    keywords: ['underline', 'wave', 'squiggle', 'garis', 'bawah'],
    viewBox: '0 0 200 44',
    width: 210,
    height: 46,
    paths:
      '<path d="M 10 24 Q 24 8 38 24 T 66 24 T 94 24 T 122 24 T 150 24 T 178 24 Q 186 30 192 20" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-double-underline',
    name: 'Brush Underline',
    category: 'accents',
    keywords: ['underline', 'brush', 'garis', 'tegas', 'highlight'],
    viewBox: '0 0 210 44',
    width: 220,
    height: 46,
    paths:
      '<path d="M 10 18 Q 104 8 198 16" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/><path d="M 28 32 Q 112 24 182 30" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-circle-ring',
    name: 'Hand Circle Loop',
    category: 'accents',
    keywords: ['circle', 'ring', 'lingkaran', 'highlight', 'fokus'],
    viewBox: '0 0 180 110',
    width: 196,
    height: 120,
    paths:
      '<path d="M 142 22 C 92 4, 16 20, 14 58 C 12 96, 88 104, 146 86 C 176 76, 174 34, 128 18 C 86 6, 36 16, 24 38" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-exclamation',
    name: 'Double Exclamation',
    category: 'accents',
    keywords: ['exclamation', 'important', 'seru', 'penting', 'alert'],
    viewBox: '0 0 100 120',
    width: 108,
    height: 130,
    paths:
      '<path d="M 36 14 L 30 78 M 68 18 L 58 80" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><circle cx="29" cy="98" r="5.5" fill="currentColor"/><circle cx="56" cy="100" r="5.5" fill="currentColor"/>',
  },
  {
    id: 'ddl-question',
    name: 'Sketch Question ?!',
    category: 'accents',
    keywords: ['question', 'tanya', 'confused', 'hmm', 'why'],
    viewBox: '0 0 120 120',
    width: 124,
    height: 124,
    paths:
      '<path d="M 24 34 C 24 14, 58 14, 58 34 C 58 48, 42 52, 42 68" stroke="currentColor" stroke-width="6.5" stroke-linecap="round"/><circle cx="42" cy="88" r="5" fill="currentColor"/><path d="M 86 18 L 80 72" stroke="currentColor" stroke-width="6.5" stroke-linecap="round"/><circle cx="79" cy="90" r="5" fill="currentColor"/>',
  },

  // --- HAND-DRAWN ARROWS (8) ---
  {
    id: 'ddl-arrow-swoop',
    name: 'Curved Swoop Arrow',
    category: 'arrows',
    keywords: ['arrow', 'curve', 'panah', 'lengkung', 'point'],
    viewBox: '0 0 160 110',
    width: 170,
    height: 118,
    paths:
      '<path d="M 18 86 C 34 26, 94 22, 140 50" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M 118 28 L 144 52 L 112 62" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-arrow-loop',
    name: 'Loop-de-Loop Arrow',
    category: 'arrows',
    keywords: ['arrow', 'loop', 'spiral', 'panah', 'putar'],
    viewBox: '0 0 180 110',
    width: 186,
    height: 114,
    paths:
      '<path d="M 16 78 C 52 78, 86 52, 76 32 C 66 14, 42 36, 62 60 C 84 86, 128 74, 158 44" stroke="currentColor" stroke-width="4.8" stroke-linecap="round"/><path d="M 136 38 L 161 42 L 154 66" stroke="currentColor" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-arrow-dotted',
    name: 'Dashed Sketch Arrow',
    category: 'arrows',
    keywords: ['arrow', 'dashed', 'dotted', 'panah', 'putus'],
    viewBox: '0 0 170 90',
    width: 176,
    height: 94,
    paths:
      '<path d="M 16 64 Q 84 14 148 48" stroke="currentColor" stroke-width="4.8" stroke-dasharray="10 9" stroke-linecap="round"/><path d="M 128 28 L 152 50 L 122 58" stroke="currentColor" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-arrow-double',
    name: 'Double Sketch Arrow',
    category: 'arrows',
    keywords: ['arrow', 'both', 'swap', 'bolak', 'balik', 'panah'],
    viewBox: '0 0 180 70',
    width: 186,
    height: 74,
    paths:
      '<path d="M 24 38 Q 90 24 156 38" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M 42 22 L 18 38 L 42 52 M 138 22 L 162 38 L 138 52" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-arrow-down',
    name: 'Drop Down Arrow',
    category: 'arrows',
    keywords: ['arrow', 'down', 'bawah', 'turun', 'panah'],
    viewBox: '0 0 96 140',
    width: 102,
    height: 148,
    paths:
      '<path d="M 32 14 C 66 36, 62 84, 46 122" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M 28 100 L 45 126 L 68 106" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-arrow-uturn',
    name: 'U-Turn Return Arrow',
    category: 'arrows',
    keywords: ['arrow', 'return', 'uturn', 'ulang', 'loop', 'panah'],
    viewBox: '0 0 130 120',
    width: 136,
    height: 126,
    paths:
      '<path d="M 26 30 H 84 C 110 30, 110 88, 80 88 H 28" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M 48 70 L 24 88 L 48 106" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-arrow-zigzag',
    name: 'Zigzag Pointer',
    category: 'arrows',
    keywords: ['arrow', 'zigzag', 'bolt', 'panah', 'kilat'],
    viewBox: '0 0 160 90',
    width: 168,
    height: 94,
    paths:
      '<path d="M 14 58 L 54 28 L 76 58 L 116 26 L 144 46" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M 122 24 L 148 48 L 118 58" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-motion-lines',
    name: 'Speed Accent Lines',
    category: 'arrows',
    keywords: ['speed', 'motion', 'fast', 'gerak', 'accent'],
    viewBox: '0 0 120 90',
    width: 128,
    height: 96,
    paths:
      '<path d="M 16 24 Q 54 18 96 24 M 28 46 Q 68 42 108 46 M 14 68 Q 52 64 88 68" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  },

  // --- CALLOUTS & SPEECH BUBBLES (6) ---
  {
    id: 'ddl-speech',
    name: 'Sketch Speech Bubble',
    category: 'callouts',
    keywords: ['speech', 'chat', 'talk', 'bubble', 'bicara', 'dialog'],
    viewBox: '0 0 160 124',
    width: 170,
    height: 132,
    paths:
      '<path d="M 28 20 C 66 12, 128 14, 142 32 C 154 50, 148 86, 124 94 C 98 100, 68 98, 52 96 L 26 112 L 34 90 C 16 82, 10 40, 28 20 Z" stroke="currentColor" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M 48 48 H 112 M 48 68 H 92" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-thought',
    name: 'Cloud Thought Bubble',
    category: 'callouts',
    keywords: ['thought', 'cloud', 'think', 'awan', 'ide', 'pikir'],
    viewBox: '0 0 160 130',
    width: 170,
    height: 138,
    paths:
      '<path d="M 46 84 C 24 84, 16 64, 28 50 C 24 30, 48 16, 68 26 C 82 12, 114 16, 120 36 C 142 38, 148 64, 132 78 C 122 88, 92 90, 46 84 Z" stroke="currentColor" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="44" cy="102" r="6" stroke="currentColor" stroke-width="4"/><circle cx="30" cy="116" r="3.5" fill="currentColor"/>',
  },
  {
    id: 'ddl-shout',
    name: 'Comic Shout Burst',
    category: 'callouts',
    keywords: ['shout', 'comic', 'boom', 'wow', 'callout', 'teriak'],
    viewBox: '0 0 160 128',
    width: 172,
    height: 138,
    paths:
      '<path d="M 80 10 L 94 34 L 126 18 L 118 48 L 150 54 L 124 74 L 142 104 L 106 94 L 94 120 L 76 96 L 44 114 L 50 84 L 14 78 L 40 58 L 22 28 L 58 38 Z" stroke="currentColor" stroke-width="4.6" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-ribbon',
    name: 'Sketch Ribbon Banner',
    category: 'callouts',
    keywords: ['ribbon', 'banner', 'pita', 'judul', 'title', 'label'],
    viewBox: '0 0 210 76',
    width: 220,
    height: 80,
    paths:
      '<path d="M 38 18 H 172 V 52 H 38 Z" stroke="currentColor" stroke-width="4.6" stroke-linejoin="round"/><path d="M 38 28 L 12 28 L 24 44 L 12 60 L 44 60 L 44 52 M 172 28 L 198 28 L 186 44 L 198 60 L 166 60 L 166 52" stroke="currentColor" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-bracket',
    name: 'Curly Bracket { }',
    category: 'callouts',
    keywords: ['bracket', 'brace', 'kurung', 'group', 'catatan'],
    viewBox: '0 0 70 150',
    width: 76,
    height: 160,
    paths:
      '<path d="M 52 14 C 30 14, 34 42, 32 58 C 30 70, 22 74, 14 75 C 22 76, 30 80, 32 92 C 34 108, 30 136, 52 136" stroke="currentColor" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-flag',
    name: 'Milestone Flag',
    category: 'callouts',
    keywords: ['flag', 'bendera', 'goal', 'milestone', 'target'],
    viewBox: '0 0 110 130',
    width: 118,
    height: 140,
    paths:
      '<path d="M 28 16 V 116" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/><path d="M 28 20 C 52 12, 74 30, 96 22 L 84 44 L 96 64 C 74 72, 52 54, 28 62" stroke="currentColor" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M 16 116 H 44" stroke="currentColor" stroke-width="4.8" stroke-linecap="round"/>',
  },

  // --- SKETCH ICONS & SYMBOLS (8) ---
  {
    id: 'ddl-lightbulb',
    name: 'Idea Lightbulb',
    category: 'icons',
    keywords: ['idea', 'lightbulb', 'lampu', 'ide', 'smart', 'tip'],
    viewBox: '0 0 120 136',
    width: 126,
    height: 142,
    paths:
      '<path d="M 42 84 C 24 72, 24 38, 46 28 C 68 18, 94 34, 92 58 C 90 72, 80 78, 76 88 H 44 Z" stroke="currentColor" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M 46 98 H 74 M 50 110 H 70 M 60 8 V 18 M 18 28 L 26 34 M 102 28 L 94 34 M 12 58 H 22 M 98 58 H 108" stroke="currentColor" stroke-width="4.6" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-heart',
    name: 'Hand-Drawn Heart',
    category: 'icons',
    keywords: ['heart', 'love', 'hati', 'suka', 'favorite'],
    viewBox: '0 0 120 114',
    width: 128,
    height: 122,
    paths:
      '<path d="M 60 98 C 24 74, 12 46, 26 26 C 38 12, 56 20, 60 34 C 66 18, 86 12, 96 28 C 108 48, 92 76, 60 98 Z" stroke="currentColor" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-star',
    name: 'Sketch Star',
    category: 'icons',
    keywords: ['star', 'bintang', 'top', 'best', 'rating'],
    viewBox: '0 0 120 120',
    width: 128,
    height: 128,
    paths:
      '<path d="M 60 12 L 73 44 L 108 46 L 80 68 L 90 104 L 60 84 L 30 104 L 40 68 L 12 46 L 47 44 Z" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-check',
    name: 'Sketch Checkmark',
    category: 'icons',
    keywords: ['check', 'done', 'yes', 'centang', 'ok', 'selesai'],
    viewBox: '0 0 120 100',
    width: 128,
    height: 108,
    paths:
      '<path d="M 16 54 L 46 82 L 104 18" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-cross',
    name: 'Sketch Cross X',
    category: 'icons',
    keywords: ['cross', 'no', 'wrong', 'silang', 'salah', 'cancel'],
    viewBox: '0 0 110 110',
    width: 116,
    height: 116,
    paths:
      '<path d="M 20 20 Q 56 54 90 90 M 90 20 Q 54 56 20 90" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>',
  },
  {
    id: 'ddl-fire',
    name: 'Sketch Flame',
    category: 'icons',
    keywords: ['fire', 'flame', 'hot', 'api', 'viral', 'trending'],
    viewBox: '0 0 110 130',
    width: 118,
    height: 140,
    paths:
      '<path d="M 56 14 C 76 38, 92 56, 90 82 C 88 104, 72 118, 54 118 C 32 118, 20 100, 22 78 C 24 62, 34 52, 36 42 C 42 52, 46 54, 48 48 C 48 34, 52 24, 56 14 Z" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M 54 114 C 42 108, 42 90, 56 76 C 68 88, 68 106, 54 114 Z" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-plane',
    name: 'Paper Plane',
    category: 'icons',
    keywords: ['plane', 'send', 'launch', 'pesawat', 'kertas', 'share'],
    viewBox: '0 0 150 110',
    width: 162,
    height: 118,
    paths:
      '<path d="M 14 54 L 136 16 L 98 96 L 66 68 L 136 16 M 66 68 L 58 94 L 46 66 Z" stroke="currentColor" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'ddl-mountains',
    name: 'Sketch Mountains',
    category: 'icons',
    keywords: ['mountain', 'gunung', 'nature', 'peak', 'goal', 'pemandangan'],
    viewBox: '0 0 170 100',
    width: 184,
    height: 108,
    paths:
      '<path d="M 12 86 L 64 20 L 106 86 M 86 60 L 118 28 L 158 86 M 10 86 H 160 M 48 42 L 60 50 L 70 40 L 78 46" stroke="currentColor" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>',
  },
];
