import type {
  BoardObject,
  BrowserObject,
  DesktopAppObject,
  DocObject,
  EngageActivityKind,
  EngageActivityObject,
  FlowNodeObject,
  FlowOutputFormat,
  KanbanObject,
  MatrixObject,
  MatrixPreset,
  PrototypeDevice,
  PrototypeObject,
  RecordPriority,
  RecordStatus,
  StructuredRecord,
  TableObject,
  TalktrackObject,
  TimelineObject,
  VideoObject,
} from '@openboard/shared';
import {
  createConnectorObject,
  createFrameObject,
  createObjectId,
  createShapeObject,
  createStickyNote,
  createTextObject,
} from './templateObjects';

function nowIso(): string {
  return new Date().toISOString();
}

export const RECORD_STATUS_META: Record<
  RecordStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  todo: {
    label: 'To Do',
    bg: '#f1f5f9',
    text: '#334155',
    dot: '#64748b',
  },
  in_progress: {
    label: 'In Progress',
    bg: '#dbeafe',
    text: '#1d4ed8',
    dot: '#2563eb',
  },
  review: {
    label: 'In Review',
    bg: '#fef3c7',
    text: '#b45309',
    dot: '#d97706',
  },
  done: {
    label: 'Done',
    bg: '#dcfce7',
    text: '#15803d',
    dot: '#16a34a',
  },
};

export const RECORD_PRIORITY_META: Record<
  RecordPriority,
  { label: string; bg: string; text: string }
> = {
  low: { label: 'Low', bg: '#f1f5f9', text: '#475569' },
  medium: { label: 'Medium', bg: '#e0f2fe', text: '#0369a1' },
  high: { label: 'High', bg: '#ffedd5', text: '#c2410c' },
  urgent: { label: 'Urgent', bg: '#ffe4e6', text: '#be123c' },
};

export function createStructuredRecord(
  partial: Partial<StructuredRecord> = {}
): StructuredRecord {
  return {
    id: partial.id ?? createObjectId('rec'),
    title: partial.title ?? 'New Task Item',
    status: partial.status ?? 'todo',
    assignee: partial.assignee ?? 'Alex R.',
    priority: partial.priority ?? 'medium',
    startDay: partial.startDay ?? 1,
    durationDays: Math.max(1, partial.durationDays ?? 4),
    dueDate: partial.dueDate ?? '2026-12-12',
    tags: partial.tags ?? ['Sprint'],
    notes: partial.notes ?? '',
  };
}

export function createDefaultStructuredRecords(): StructuredRecord[] {
  return [
    createStructuredRecord({
      title: 'Discovery & User Interviews',
      status: 'done',
      assignee: 'Alex R.',
      priority: 'high',
      startDay: 0,
      durationDays: 5,
      dueDate: '2026-12-04',
      tags: ['UX', 'Research'],
    }),
    createStructuredRecord({
      title: 'Interactive Prototype Flows',
      status: 'in_progress',
      assignee: 'Maya K.',
      priority: 'urgent',
      startDay: 4,
      durationDays: 6,
      dueDate: '2026-12-10',
      tags: ['Design'],
    }),
    createStructuredRecord({
      title: 'Sync Engine & Table API',
      status: 'review',
      assignee: 'Sam T.',
      priority: 'high',
      startDay: 8,
      durationDays: 7,
      dueDate: '2026-12-15',
      tags: ['Backend'],
    }),
    createStructuredRecord({
      title: 'Launch Checklist & QA Sign-off',
      status: 'todo',
      assignee: 'Alex R.',
      priority: 'medium',
      startDay: 14,
      durationDays: 5,
      dueDate: '2026-12-20',
      tags: ['Release'],
    }),
  ];
}

export function createDocObject(
  partial: Partial<DocObject> & { x: number; y: number }
): DocObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('doc'),
    type: 'doc',
    title: partial.title ?? 'Product Requirements Doc',
    content:
      partial.content ??
      [
        '# Objective',
        'Align product, design, and engineering around our next milestone directly on the infinite canvas.',
        '',
        '# Key Deliverables',
        '- [x] Capture user feedback & key themes',
        '- [ ] Validate interactive wireframes with team',
        '- [ ] Sync sprint tasks across Table, Kanban & Timeline',
        '',
        '# Open Questions',
        '- Which metrics define launch success?',
        '- What edge cases need QA coverage first?',
      ].join('\n'),
    accentColor: partial.accentColor ?? '#4f46e5',
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 460,
    height: partial.height ?? 420,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createTableObject(
  partial: Partial<TableObject> & { x: number; y: number }
): TableObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('tbl'),
    type: 'table',
    title: partial.title ?? 'Project Tracker Table',
    datasetId: partial.datasetId ?? createObjectId('ds'),
    records: partial.records ?? createDefaultStructuredRecords(),
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 700,
    height: partial.height ?? 340,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createKanbanObject(
  partial: Partial<KanbanObject> & { x: number; y: number }
): KanbanObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('knb'),
    type: 'kanban',
    title: partial.title ?? 'Sprint Kanban Board',
    datasetId: partial.datasetId ?? createObjectId('ds'),
    records: partial.records ?? createDefaultStructuredRecords(),
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 760,
    height: partial.height ?? 410,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createTimelineObject(
  partial: Partial<TimelineObject> & { x: number; y: number }
): TimelineObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('tml'),
    type: 'timeline',
    title: partial.title ?? 'Release Roadmap Timeline',
    datasetId: partial.datasetId ?? createObjectId('ds'),
    horizonDays: partial.horizonDays ?? 24,
    records: partial.records ?? createDefaultStructuredRecords(),
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 740,
    height: partial.height ?? 340,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export const MATRIX_PRESET_CONFIGS: Record<
  MatrixPreset,
  {
    label: string;
    title: string;
    rows: string[];
    cols: string[];
    quadrantColors: string[];
    defaultNotes: Record<string, string[]>;
  }
> = {
  'impact-effort': {
    label: 'Impact vs Effort',
    title: 'Impact × Effort Matrix',
    rows: ['High Impact', 'Low Impact'],
    cols: ['Low Effort', 'High Effort'],
    quadrantColors: ['#ecfdf5', '#eff6ff', '#fffbeb', '#fff1f2'],
    defaultNotes: {
      '0-0': ['Quick Wins: Keyboard hints & presets'],
      '0-1': ['Big Bets: Visual AI Flows & Sync'],
      '1-0': ['Fill-ins: Minor visual polish'],
      '1-1': ['Defer: Low-ROI custom plugins'],
    },
  },
  swot: {
    label: 'SWOT Analysis',
    title: 'SWOT Matrix',
    rows: ['Internal', 'External'],
    cols: ['Helpful', 'Harmful'],
    quadrantColors: ['#ecfdf5', '#fff1f2', '#eff6ff', '#fffbeb'],
    defaultNotes: {
      '0-0': ['Strengths: Open-source, fast 60fps canvas'],
      '0-1': ['Weaknesses: Needs more native formats'],
      '1-0': ['Opportunities: Self-hosted enterprise teams'],
      '1-1': ['Threats: Incumbent lock-in suites'],
    },
  },
  eisenhower: {
    label: 'Eisenhower',
    title: 'Eisenhower Priority Matrix',
    rows: ['Important', 'Not Important'],
    cols: ['Urgent', 'Not Urgent'],
    quadrantColors: ['#fff1f2', '#eff6ff', '#fffbeb', '#f8fafc'],
    defaultNotes: {
      '0-0': ['Do First: Fix critical blockers'],
      '0-1': ['Schedule: Architecture roadmap'],
      '1-0': ['Delegate: Routine status updates'],
      '1-1': ['Eliminate: Unaligned scope creep'],
    },
  },
  'grid-3x3': {
    label: '3×3 Grid',
    title: 'Feature × Persona Matrix',
    rows: ['Discover', 'Create', 'Share'],
    cols: ['Designer', 'Engineer', 'PM'],
    quadrantColors: [
      '#eef2ff',
      '#f0f9ff',
      '#ecfdf5',
      '#fffbeb',
      '#fdf2f8',
      '#f5f3ff',
      '#f8fafc',
      '#f0fdf4',
      '#fff7ed',
    ],
    defaultNotes: {
      '0-0': ['Inspiration boards'],
      '1-1': ['System diagrams'],
      '2-2': ['Executive slide decks'],
    },
  },
};

export function createMatrixObject(
  partial: Partial<MatrixObject> & { x: number; y: number }
): MatrixObject {
  const ts = nowIso();
  const preset: MatrixPreset = partial.preset ?? 'impact-effort';
  const cfg = MATRIX_PRESET_CONFIGS[preset];
  return {
    id: partial.id ?? createObjectId('mtx'),
    type: 'matrix',
    title: partial.title ?? cfg.title,
    preset,
    rows: partial.rows ?? [...cfg.rows],
    cols: partial.cols ?? [...cfg.cols],
    quadrantColors: partial.quadrantColors ?? [...cfg.quadrantColors],
    cellNotes: partial.cellNotes ?? structuredClone(cfg.defaultNotes),
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 680,
    height: partial.height ?? 440,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createPrototypeObject(
  partial: Partial<PrototypeObject> & { x: number; y: number }
): PrototypeObject {
  const ts = nowIso();
  const device: PrototypeDevice = partial.device ?? 'mobile';
  const s1Id = createObjectId('scr');
  const s2Id = createObjectId('scr');
  const s3Id = createObjectId('scr');

  const defaultScreens = [
    {
      id: s1Id,
      name: '1. Welcome',
      background: '#ffffff',
      elements: [
        {
          id: createObjectId('el'),
          kind: 'navbar' as const,
          label: 'OpenBoard App',
          sublabel: 'Beta',
        },
        {
          id: createObjectId('el'),
          kind: 'hero' as const,
          label: 'Collaborate Visually',
          sublabel: 'Plan sprints, wireframes & workflows in one space.',
        },
        {
          id: createObjectId('el'),
          kind: 'input' as const,
          label: 'Work email',
          sublabel: 'alex@studio.dev',
        },
        {
          id: createObjectId('el'),
          kind: 'button' as const,
          label: 'Continue to Dashboard →',
          variant: 'primary' as const,
          targetScreenId: s2Id,
        },
      ],
    },
    {
      id: s2Id,
      name: '2. Dashboard',
      background: '#f8fafc',
      elements: [
        {
          id: createObjectId('el'),
          kind: 'navbar' as const,
          label: 'My Boards',
          sublabel: '3 Active',
        },
        {
          id: createObjectId('el'),
          kind: 'card' as const,
          label: 'Q4 Product Launch',
          sublabel: 'Updated 2m ago · 4 collaborators',
          targetScreenId: s3Id,
        },
        {
          id: createObjectId('el'),
          kind: 'card' as const,
          label: 'Mobile Onboarding Flow',
          sublabel: 'Prototype · 3 linked screens',
          targetScreenId: s3Id,
        },
        {
          id: createObjectId('el'),
          kind: 'button' as const,
          label: '← Back to Welcome',
          variant: 'outline' as const,
          targetScreenId: s1Id,
        },
      ],
    },
    {
      id: s3Id,
      name: '3. Board Detail',
      background: '#ffffff',
      elements: [
        {
          id: createObjectId('el'),
          kind: 'navbar' as const,
          label: 'Q4 Product Launch',
          sublabel: 'Live',
        },
        {
          id: createObjectId('el'),
          kind: 'image-placeholder' as const,
          label: 'Interactive Canvas Preview',
          sublabel: '16:9 Whiteboard Workspace',
        },
        {
          id: createObjectId('el'),
          kind: 'text' as const,
          label: 'All tasks synced with Table, Kanban & Timeline.',
        },
        {
          id: createObjectId('el'),
          kind: 'button' as const,
          label: '← Back to Dashboard',
          variant: 'secondary' as const,
          targetScreenId: s2Id,
        },
      ],
    },
  ];

  const screens = partial.screens ?? defaultScreens;
  return {
    id: partial.id ?? createObjectId('proto'),
    type: 'prototype',
    title: partial.title ?? 'Interactive App Prototype',
    device,
    screens,
    activeScreenId: partial.activeScreenId ?? screens[0]!.id,
    x: partial.x,
    y: partial.y,
    width: partial.width ?? (device === 'mobile' ? 360 : 620),
    height: partial.height ?? (device === 'mobile' ? 560 : 460),
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

/**
 * Generates a 3-slide 16:9 presentation deck ready for Presentation Mode.
 */
export function createSlideDeckObjects(
  centerX: number,
  centerY: number,
  startingSlideNum = 1
): BoardObject[] {
  const slideW = 640;
  const slideH = 360;
  const gap = 56;
  const startX = Math.round(centerX - (slideW * 3 + gap * 2) / 2);
  const startY = Math.round(centerY - slideH / 2);

  const f1 = createFrameObject({
    title: `Slide ${startingSlideNum}: Overview`,
    x: startX,
    y: startY,
    width: slideW,
    height: slideH,
    fill: '#eef2ff',
    stroke: '#818cf8',
  });
  const t1 = createTextObject({
    x: f1.x + 48,
    y: f1.y + 84,
    width: 540,
    height: 60,
    text: 'Quarterly Strategy Deck',
    fontSize: 34,
    fontWeight: 'bold',
    textColor: '#1e1b4b',
  });
  const sub1 = createTextObject({
    x: f1.x + 48,
    y: f1.y + 164,
    width: 520,
    height: 70,
    text: 'Live interactive slides — click Present in the top bar to walk through each frame.',
    fontSize: 18,
    textColor: '#4338ca',
  });

  const f2 = createFrameObject({
    title: `Slide ${startingSlideNum + 1}: Key Insights`,
    x: startX + slideW + gap,
    y: startY,
    width: slideW,
    height: slideH,
    fill: '#ffffff',
    stroke: '#cbd5e1',
  });
  const t2 = createTextObject({
    x: f2.x + 36,
    y: f2.y + 28,
    width: 440,
    height: 44,
    text: 'Key Highlights & Metrics',
    fontSize: 24,
    fontWeight: 'bold',
    textColor: '#0f172a',
  });
  const s2a = createStickyNote({
    x: f2.x + 36,
    y: f2.y + 100,
    width: 268,
    height: 200,
    fill: '#fef08a',
    text: '1. Real-time collaboration across teams with zero lag.',
  });
  const s2b = createStickyNote({
    x: f2.x + 332,
    y: f2.y + 100,
    width: 268,
    height: 200,
    fill: '#bbf7d0',
    text: '2. Unified Docs, Tables, Kanban & Timelines in one canvas.',
  });

  const f3 = createFrameObject({
    title: `Slide ${startingSlideNum + 2}: Next Steps`,
    x: startX + (slideW + gap) * 2,
    y: startY,
    width: slideW,
    height: slideH,
    fill: '#f0fdf4',
    stroke: '#86efac',
  });
  const t3 = createTextObject({
    x: f3.x + 36,
    y: f3.y + 28,
    width: 460,
    height: 44,
    text: 'Action Plan & Ownership',
    fontSize: 24,
    fontWeight: 'bold',
    textColor: '#052e16',
  });
  const b3 = createShapeObject({
    shapeKind: 'rounded-rectangle',
    x: f3.x + 36,
    y: f3.y + 106,
    width: 568,
    height: 184,
    fill: '#ffffff',
    stroke: '#16a34a',
    text: '• Finalize prototype hotspots\n• Review sprint timeline\n• Ship v1.1 release to beta teams',
    textAlign: 'left',
    fontSize: 16,
  });

  return [f1, t1, sub1, f2, t2, s2a, s2b, f3, t3, b3];
}

/**
 * Generates a starter editable flowchart diagram at viewport center.
 */
export function createQuickDiagramObjects(
  centerX: number,
  centerY: number
): BoardObject[] {
  const n1 = createShapeObject({
    shapeKind: 'rounded-rectangle',
    x: Math.round(centerX - 360),
    y: Math.round(centerY - 40),
    width: 160,
    height: 76,
    cornerRadius: 36,
    fill: '#dcfce7',
    stroke: '#16a34a',
    text: 'Trigger / Input',
  });
  const n2 = createShapeObject({
    shapeKind: 'diamond',
    x: Math.round(centerX - 100),
    y: Math.round(centerY - 56),
    width: 180,
    height: 108,
    fill: '#fef3c7',
    stroke: '#d97706',
    text: 'Approved?',
  });
  const n3 = createShapeObject({
    shapeKind: 'rounded-rectangle',
    x: Math.round(centerX + 190),
    y: Math.round(centerY - 110),
    width: 180,
    height: 76,
    fill: '#dbeafe',
    stroke: '#2563eb',
    text: 'Execute & Ship',
  });
  const n4 = createShapeObject({
    shapeKind: 'rounded-rectangle',
    x: Math.round(centerX + 190),
    y: Math.round(centerY + 34),
    width: 180,
    height: 76,
    fill: '#ffe4e6',
    stroke: '#e11d48',
    text: 'Revise Proposal',
  });

  const c1 = createConnectorObject({
    connectorKind: 'straight',
    start: { objectId: n1.id, anchor: 'right', x: 0, y: 0 },
    end: { objectId: n2.id, anchor: 'left', x: 0, y: 0 },
    stroke: '#475569',
  });
  const c2 = createConnectorObject({
    connectorKind: 'elbow',
    start: { objectId: n2.id, anchor: 'right', x: 0, y: 0 },
    end: { objectId: n3.id, anchor: 'left', x: 0, y: 0 },
    stroke: '#16a34a',
    label: 'Yes',
  });
  const c3 = createConnectorObject({
    connectorKind: 'elbow',
    start: { objectId: n2.id, anchor: 'bottom', x: 0, y: 0 },
    end: { objectId: n4.id, anchor: 'left', x: 0, y: 0 },
    stroke: '#e11d48',
    label: 'No',
  });

  return [n1, n2, n3, n4, c1, c2, c3];
}

export function recordsToCsv(records: StructuredRecord[]): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const header = 'Title,Status,Priority,Assignee,Due Date,Start Day,Duration Days,Tags';
  const rows = records.map((r) =>
    [
      esc(r.title),
      esc(r.status),
      esc(r.priority),
      esc(r.assignee),
      esc(r.dueDate),
      r.startDay,
      r.durationDays,
      esc(r.tags.join('; ')),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function createEngageActivityObject(
  partial: Partial<EngageActivityObject> & { x: number; y: number }
): EngageActivityObject {
  const ts = nowIso();
  const activityKind: EngageActivityKind = partial.activityKind ?? 'poll';
  const defaultTitle =
    activityKind === 'spinner'
      ? 'Team Decision Spinner'
      : activityKind === 'quiz'
        ? 'Workshop Quick Quiz'
        : 'Live Team Poll';

  return {
    id: partial.id ?? createObjectId('eng'),
    type: 'engage',
    title: partial.title ?? defaultTitle,
    activityKind,
    poll: partial.poll ?? {
      question: 'Which feature should we ship first in Q4?',
      options: [
        { id: createObjectId('opt'), label: 'Visual AI Flows on Canvas', voterIds: [] },
        { id: createObjectId('opt'), label: 'Real-Time Synced Table & Kanban', voterIds: [] },
        { id: createObjectId('opt'), label: 'Async Talktrack Walkthroughs', voterIds: [] },
      ],
      isClosed: false,
      allowMultiple: false,
    },
    spinner: partial.spinner ?? {
      items: [
        'Alex R.',
        'Maya K.',
        'Sam T.',
        'Jordan L.',
        'Lightning Demo',
        'Coffee Break',
      ],
      lastWinner: null,
      spinCount: 0,
      currentAngle: 0,
    },
    quiz: partial.quiz ?? {
      questions: [
        {
          id: createObjectId('qz'),
          prompt: 'Which OpenBoard formats stay automatically synced via a shared datasetId?',
          choices: [
            'Table, Kanban & Timeline',
            'Sticky Note & Freehand',
            'Image & Frame only',
            'Comments & Timer',
          ],
          correctIndex: 0,
        },
        {
          id: createObjectId('qz'),
          prompt: 'Which protocol powers real-time conflict-free multi-user editing in OpenBoard Studio?',
          choices: [
            'HTTP Polling',
            'Yjs CRDT over WebSockets',
            'FTP Sync',
            'Email Hooks',
          ],
          correctIndex: 1,
        },
      ],
      currentQuestionIndex: 0,
      revealed: false,
      responses: {},
    },
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 440,
    height: partial.height ?? 430,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createTalktrackObject(
  partial: Partial<TalktrackObject> & { x: number; y: number }
): TalktrackObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('tlk'),
    type: 'talktrack',
    title: partial.title ?? 'Board Walkthrough Talktrack',
    description:
      partial.description ??
      'Record an async voice & camera walkthrough so teammates can tour this board anytime.',
    authorName: partial.authorName ?? 'Alex Rivera',
    audioAssetUrl: partial.audioAssetUrl ?? null,
    durationSec: partial.durationSec ?? 0,
    chapters: partial.chapters ?? [],
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 420,
    height: partial.height ?? 380,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createBrowserObject(
  partial: Partial<BrowserObject> & { x: number; y: number }
): BrowserObject {
  const ts = nowIso();
  const initialUrl = partial.url ?? 'https://www.google.com';
  const chromeVariant = partial.chromeVariant ?? 'smart';
  const defaultTitle =
    chromeVariant === 'native' ? 'Native Browser 60fps' : 'Smart Web Browser';
  const initialTabId = partial.activeTabId ?? createObjectId('tab');
  const initialTabs =
    partial.tabs && partial.tabs.length > 0
      ? partial.tabs.map((t) => ({ ...t }))
      : [
          {
            id: initialTabId,
            title:
              initialUrl === 'openboard://newtab'
                ? 'Tab Baru'
                : initialUrl === 'https://www.google.com'
                  ? 'Google'
                  : (() => {
                      try {
                        return new URL(initialUrl).hostname.replace(/^www\./, '');
                      } catch {
                        return 'Tab Baru';
                      }
                    })(),
            url: initialUrl,
          },
        ];
  return {
    id: partial.id ?? createObjectId('web'),
    type: 'browser',
    title: partial.title ?? defaultTitle,
    url: initialUrl,
    viewMode: partial.viewMode ?? (chromeVariant === 'native' ? 'live' : 'media'),
    chromeVariant,
    tabs: initialTabs,
    activeTabId: partial.activeTabId ?? initialTabs[0]!.id,
    dockSide: partial.dockSide ?? null,
    dockWidth: partial.dockWidth ?? 480,
    deviceMode: partial.deviceMode ?? 'desktop',
    pageZoom: partial.pageZoom ?? 1,
    adBlockEnabled: partial.adBlockEnabled ?? true,
    searchQuery: partial.searchQuery ?? 'aesthetic landscape',
    history: partial.history ? [...partial.history] : [initialUrl],
    historyIndex: partial.historyIndex ?? 0,
    bookmarks: partial.bookmarks
      ? partial.bookmarks.map((b) => ({ ...b }))
      : [
          { label: 'Google', url: 'https://www.google.com' },
          { label: 'Pinterest', url: 'https://www.pinterest.com' },
          { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Design' },
          { label: 'YouTube', url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' },
          { label: 'CodePen', url: 'https://codepen.io' },
        ],
    x: partial.x,
    y: partial.y,
    width: partial.width ?? (chromeVariant === 'native' ? 860 : 760),
    height: partial.height ?? (chromeVariant === 'native' ? 600 : 560),
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createVideoObject(
  partial: Partial<VideoObject> & { x: number; y: number }
): VideoObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('vid'),
    type: 'video',
    title: partial.title ?? 'Video Reference',
    src: partial.src ?? '',
    sourceKind: partial.sourceKind ?? 'file',
    posterUrl: partial.posterUrl,
    loop: partial.loop ?? true,
    muted: partial.muted ?? false,
    playbackRate: partial.playbackRate ?? 1,
    bookmarks: partial.bookmarks ? partial.bookmarks.map((b) => ({ ...b })) : [],
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 520,
    height: partial.height ?? 380,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createDesktopAppObject(
  partial: Partial<DesktopAppObject> & { x: number; y: number }
): DesktopAppObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('app'),
    type: 'desktop_app',
    title: partial.title ?? 'Windows Desktop App',
    processName: partial.processName,
    windowTitle: partial.windowTitle,
    executablePath: partial.executablePath,
    displayMode: partial.displayMode ?? 'live',
    dockSide: partial.dockSide ?? null,
    dockWidth: partial.dockWidth ?? 520,
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 760,
    height: partial.height ?? 540,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createFlowNodeObject(
  partial: Partial<FlowNodeObject> & { x: number; y: number }
): FlowNodeObject {
  const ts = nowIso();
  const outputFormat: FlowOutputFormat = partial.outputFormat ?? 'doc';
  return {
    id: partial.id ?? createObjectId('flw'),
    type: 'flow_node',
    title: partial.title ?? 'AI Flow Step',
    prompt:
      partial.prompt ??
      'Synthesize ideas and upstream context into a clear, actionable deliverable.',
    outputFormat,
    providerMode: partial.providerMode ?? 'local',
    status: partial.status ?? 'idle',
    lastRunAt: partial.lastRunAt ?? null,
    lastSummary: partial.lastSummary ?? null,
    lastOutputIds: partial.lastOutputIds ?? [],
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 360,
    height: partial.height ?? 278,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

/**
 * Creates a ready-to-run 3-Step Visual AI Flow chain (Doc -> Matrix -> Table)
 * connected with curved connectors on the infinite canvas.
 */
export function createStarterAiFlowObjects(
  centerX: number,
  centerY: number
): BoardObject[] {
  const stepW = 350;
  const gap = 80;
  const startX = Math.round(centerX - (stepW * 3 + gap * 2) / 2);
  const startY = Math.round(centerY - 150);

  const step1 = createFlowNodeObject({
    title: 'Step 1 · Product Brief Doc',
    prompt:
      'Launch self-hosted collaborative workspace: real-time sync, interactive formats, async talktracks, visual AI workflows',
    outputFormat: 'doc',
    x: startX,
    y: startY,
    width: stepW,
  });

  const step2 = createFlowNodeObject({
    title: 'Step 2 · Impact × Effort Matrix',
    prompt:
      'Prioritize deliverables from the Product Brief into High/Low Impact vs Effort quadrants',
    outputFormat: 'matrix',
    x: startX + stepW + gap,
    y: startY,
    width: stepW,
  });

  const step3 = createFlowNodeObject({
    title: 'Step 3 · Sprint Delivery Table',
    prompt:
      'Convert top priorities into an actionable sprint tracker table with owners and due dates',
    outputFormat: 'table',
    x: startX + (stepW + gap) * 2,
    y: startY,
    width: stepW,
  });

  const conn12 = createConnectorObject({
    connectorKind: 'curved',
    start: { objectId: step1.id, anchor: 'right', x: 0, y: 0 },
    end: { objectId: step2.id, anchor: 'left', x: 0, y: 0 },
    stroke: '#6366f1',
    strokeWidth: 2.5,
    endArrow: 'filled-arrow',
    label: 'context →',
  });

  const conn23 = createConnectorObject({
    connectorKind: 'curved',
    start: { objectId: step2.id, anchor: 'right', x: 0, y: 0 },
    end: { objectId: step3.id, anchor: 'left', x: 0, y: 0 },
    stroke: '#6366f1',
    strokeWidth: 2.5,
    endArrow: 'filled-arrow',
    label: 'context →',
  });

  return [step1, step2, step3, conn12, conn23];
}
