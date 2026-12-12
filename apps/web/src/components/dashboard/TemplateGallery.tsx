import type { BoardTemplate, TemplateId } from '@openboard/shared';
import { ArrowRight, Plus, Sparkles } from 'lucide-react';
import React from 'react';
import { BOARD_TEMPLATES } from '../../store/dashboardStore';

interface TemplateGalleryProps {
  onSelectTemplate: (templateId: TemplateId) => void;
}

const TemplateArtworkSvg: React.FC<{ template: BoardTemplate }> = ({ template }) => {
  const pid = `tpl-pat-${template.id}`;

  const renderArtwork = () => {
    switch (template.id) {
      case 'blank':
        return (
          <>
            <rect
              x="44"
              y="26"
              width="112"
              height="72"
              rx="12"
              fill="none"
              stroke="#818cf8"
              strokeWidth="1.6"
              strokeDasharray="5 4"
            />
            <circle cx="100" cy="62" r="15" fill="#4f46e5" fillOpacity="0.12" />
            <path
              d="M 100 54 V 70 M 92 62 H 108"
              stroke="#4f46e5"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M 28 32 Q 36 22 44 26 M 160 94 Q 170 98 174 86"
              fill="none"
              stroke="#a5b4fc"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </>
        );

      case 'brainstorming':
        return (
          <>
            {/* Top-left yellow note */}
            <g transform="translate(18 18) rotate(-3)">
              <rect width="46" height="42" rx="6" fill="#fef08a" stroke="#eab308" strokeWidth="1" />
              <line x1="8" y1="14" x2="36" y2="14" stroke="#854d0e" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="8" y1="22" x2="28" y2="22" stroke="#a16207" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
              <line x1="8" y1="29" x2="32" y2="29" stroke="#a16207" strokeWidth="1.8" strokeLinecap="round" opacity="0.5" />
            </g>
            {/* Top-center mint note */}
            <g transform="translate(77 16) rotate(2)">
              <rect width="46" height="42" rx="6" fill="#bbf7d0" stroke="#22c55e" strokeWidth="1" />
              <line x1="8" y1="14" x2="35" y2="14" stroke="#166534" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="8" y1="22" x2="30" y2="22" stroke="#15803d" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
            </g>
            {/* Top-right rose note */}
            <g transform="translate(136 20) rotate(-2)">
              <rect width="46" height="42" rx="6" fill="#fbcfe8" stroke="#ec4899" strokeWidth="1" />
              <line x1="8" y1="15" x2="34" y2="15" stroke="#9d174d" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="8" y1="23" x2="26" y2="23" stroke="#be185d" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
            </g>
            {/* Bottom curved connector + sky & lavender notes */}
            <path d="M 65 44 C 74 62, 62 72, 54 76" fill="none" stroke="#6366f1" strokeWidth="1.6" strokeDasharray="3 2" />
            <g transform="translate(42 68) rotate(2)">
              <rect width="50" height="40" rx="6" fill="#bae6fd" stroke="#0284c7" strokeWidth="1" />
              <line x1="8" y1="14" x2="38" y2="14" stroke="#075985" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="8" y1="22" x2="28" y2="22" stroke="#0369a1" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
            </g>
            <g transform="translate(108 69) rotate(-2)">
              <rect width="50" height="40" rx="6" fill="#ddd6fe" stroke="#7c3aed" strokeWidth="1" />
              <line x1="8" y1="14" x2="36" y2="14" stroke="#4c1d95" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="8" y1="22" x2="30" y2="22" stroke="#6d28d9" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
            </g>
          </>
        );

      case 'kanban-flow':
        return (
          <>
            {[
              { x: 14, tint: '#f1f5f9', dot: '#64748b', cards: ['#ffffff', '#ffffff'] },
              { x: 74, tint: '#ecfdf5', dot: '#10b981', cards: ['#ffffff', '#d1fae5'] },
              { x: 134, tint: '#eff6ff', dot: '#3b82f6', cards: ['#ffffff', '#dbeafe'] },
            ].map((col, idx) => (
              <g key={idx} transform={`translate(${col.x} 16)`}>
                <rect width="52" height="92" rx="8" fill={col.tint} stroke="#cbd5e1" strokeWidth="1" />
                <circle cx="10" cy="11" r="3" fill={col.dot} />
                <rect x="17" y="9" width="24" height="4" rx="2" fill={col.dot} opacity="0.55" />
                {col.cards.map((cFill, ci) => (
                  <g key={ci} transform={`translate(5 ${21 + ci * 32})`}>
                    <rect width="42" height="26" rx="5" fill={cFill} stroke="#cbd5e1" strokeWidth="0.9" />
                    <rect x="5" y="6" width="26" height="3.5" rx="1.75" fill="#475569" opacity="0.65" />
                    <rect x="5" y="13" width="18" height="3" rx="1.5" fill="#94a3b8" opacity="0.55" />
                  </g>
                ))}
              </g>
            ))}
          </>
        );

      case 'architecture-diagram':
        return (
          <>
            {/* Curved routing arrows */}
            <path d="M 56 62 C 66 62, 66 36, 76 36" fill="none" stroke="#4f46e5" strokeWidth="1.8" />
            <path d="M 56 62 C 66 62, 66 88, 76 88" fill="none" stroke="#7c3aed" strokeWidth="1.8" />
            <path d="M 124 36 C 134 36, 134 62, 144 62" fill="none" stroke="#059669" strokeWidth="1.8" />
            <path d="M 124 88 C 134 88, 134 62, 144 62" fill="none" stroke="#059669" strokeWidth="1.8" />
            {/* Client node */}
            <rect x="14" y="44" width="42" height="36" rx="8" fill="#bae6fd" stroke="#0284c7" strokeWidth="1.3" />
            <rect x="22" y="56" width="26" height="4" rx="2" fill="#0369a1" />
            <rect x="26" y="64" width="18" height="3" rx="1.5" fill="#0284c7" opacity="0.65" />
            {/* API & Realtime nodes */}
            <rect x="76" y="20" width="48" height="32" rx="8" fill="#e0e7ff" stroke="#4f46e5" strokeWidth="1.3" />
            <rect x="85" y="32" width="30" height="4" rx="2" fill="#3730a3" />
            <rect x="76" y="72" width="48" height="32" rx="8" fill="#ede9fe" stroke="#7c3aed" strokeWidth="1.3" />
            <rect x="85" y="84" width="30" height="4" rx="2" fill="#5b21b6" />
            {/* DB node */}
            <rect x="144" y="44" width="42" height="36" rx="8" fill="#d1fae5" stroke="#059669" strokeWidth="1.3" />
            <ellipse cx="165" cy="56" rx="10" ry="3.5" fill="#047857" opacity="0.65" />
            <rect x="155" y="64" width="20" height="3.5" rx="1.75" fill="#065f46" opacity="0.6" />
          </>
        );

      case 'user-journey':
        return (
          <>
            <line x1="28" y1="36" x2="172" y2="36" stroke="#cbd5e1" strokeWidth="2" />
            {[
              { x: 16, fill: '#fbcfe8', stroke: '#ec4899' },
              { x: 60, fill: '#ddd6fe', stroke: '#8b5cf6' },
              { x: 104, fill: '#bae6fd', stroke: '#0ea5e9' },
              { x: 148, fill: '#bbf7d0', stroke: '#10b981' },
            ].map((stage, i) => (
              <g key={i}>
                <rect x={stage.x} y="24" width="36" height="24" rx="12" fill={stage.fill} stroke={stage.stroke} strokeWidth="1.2" />
                <rect x={stage.x + 8} y="34" width="20" height="3.5" rx="1.75" fill={stage.stroke} opacity="0.8" />
              </g>
            ))}
            {/* Emotion curve card */}
            <rect x="16" y="58" width="168" height="48" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
            <path
              d="M 28 92 C 56 88, 66 68, 96 76 C 126 84, 144 64, 172 68"
              fill="none"
              stroke="#ec4899"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="34" cy="90" r="3" fill="#ec4899" />
            <circle cx="78" cy="73" r="3" fill="#8b5cf6" />
            <circle cx="122" cy="78" r="3" fill="#0ea5e9" />
            <circle cx="166" cy="68" r="3" fill="#10b981" />
          </>
        );

      case 'retrospective-deck':
      default:
        return (
          <>
            {[
              { x: 14, bg: '#ecfdf5', stroke: '#34d399', header: '#059669', card: '#bbf7d0' },
              { x: 74, bg: '#fffbeb', stroke: '#fbbf24', header: '#d97706', card: '#fef08a' },
              { x: 134, bg: '#eef2ff', stroke: '#818cf8', header: '#4f46e5', card: '#e0e7ff' },
            ].map((slide, idx) => (
              <g key={idx} transform={`translate(${slide.x} 18)`}>
                <rect width="52" height="88" rx="8" fill={slide.bg} stroke={slide.stroke} strokeWidth="1.2" />
                <rect x="6" y="7" width="28" height="5" rx="2.5" fill={slide.header} opacity="0.8" />
                <rect x="6" y="18" width="40" height="22" rx="4" fill={slide.card} />
                <rect x="6" y="45" width="40" height="22" rx="4" fill="#ffffff" stroke={slide.stroke} strokeWidth="0.7" />
                <circle cx="42" cy="78" r="4" fill={slide.header} opacity="0.25" />
              </g>
            ))}
          </>
        );
    }
  };

  return (
    <svg viewBox="0 0 200 124" className="h-full w-full" aria-hidden="true">
      <defs>
        <pattern id={pid} width="14" height="14" patternUnits="userSpaceOnUse">
          <circle
            cx="2"
            cy="2"
            r="0.85"
            className="fill-slate-300/75 dark:fill-slate-700/75"
          />
        </pattern>
      </defs>
      <rect width="200" height="124" fill={`url(#${pid})`} />
      {renderArtwork()}
    </svg>
  );
};

export const TemplateGallery: React.FC<TemplateGalleryProps> = ({
  onSelectTemplate,
}) => {
  return (
    <section aria-labelledby="templates-heading" className="mb-8">
      <div className="mb-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <h2
            id="templates-heading"
            className="text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-300"
          >
            Start from a template
          </h2>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {BOARD_TEMPLATES.length} starter blueprints
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {BOARD_TEMPLATES.map((template) => (
          <button
            key={template.id}
            type="button"
            onClick={() => onSelectTemplate(template.id)}
            className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-left shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-500/10 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50 dark:hover:shadow-black/40"
          >
            <div className="relative h-28 w-full overflow-hidden border-b border-slate-100 bg-gradient-to-br from-slate-50 to-slate-100/70 dark:border-slate-800 dark:from-slate-950 dark:to-slate-900">
              <div className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04]">
                <TemplateArtworkSvg template={template} />
              </div>
              <span
                className="pointer-events-none absolute top-2 left-2 rounded-full px-2 py-0.5 text-[9px] font-bold tracking-wide text-white shadow-xs"
                style={{ backgroundColor: template.accentColor }}
              >
                {template.category}
              </span>
              <div className="absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-white opacity-0 shadow-md transition-all duration-200 group-hover:scale-100 group-hover:opacity-100">
                <Plus className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="flex flex-1 flex-col justify-between p-3">
              <div>
                <span className="line-clamp-1 text-xs font-bold text-slate-800 transition-colors group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400">
                  {template.name}
                </span>
                <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {template.description}
                </p>
              </div>
              <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 opacity-0 transition-opacity group-hover:opacity-100 dark:text-indigo-400">
                Use blueprint
                <ArrowRight className="h-2.5 w-2.5" />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};
