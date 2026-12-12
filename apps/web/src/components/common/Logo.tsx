import React from 'react';

interface LogoProps {
  compact?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ compact = false }) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="3"
            y="3"
            width="8"
            height="8"
            rx="2.2"
            fill="currentColor"
            fillOpacity="0.95"
          />
          <rect
            x="13"
            y="3"
            width="8"
            height="8"
            rx="2.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeOpacity="0.85"
          />
          <rect
            x="3"
            y="13"
            width="8"
            height="8"
            rx="2.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeOpacity="0.85"
          />
          <circle cx="17" cy="17" r="3.2" fill="#38bdf8" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            OpenBoard
          </span>
          <span className="text-[10px] font-medium tracking-wider text-indigo-600 uppercase dark:text-indigo-400">
            Studio
          </span>
        </div>
      )}
    </div>
  );
};
