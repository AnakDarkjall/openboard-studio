export interface BuiltinStickerItem {
  id: string;
  name: string;
  keywords: string[];
  width: number;
  height: number;
  dataUrl: string;
}

export interface EmojiItem {
  emoji: string;
  name: string;
  category: 'reactions' | 'work' | 'celebration' | 'fun' | 'symbols';
  keywords: string[];
}

export interface BuiltinAnimatedGifItem {
  id: string;
  name: string;
  keywords: string[];
  width: number;
  height: number;
  dataUrl: string;
}

function toSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function makeBadgeStickerSvg(options: {
  text: string;
  subtext?: string;
  bg1: string;
  bg2: string;
  textColor?: string;
  tilt?: number;
  emoji?: string;
}): string {
  const {
    text,
    subtext,
    bg1,
    bg2,
    textColor = '#ffffff',
    tilt = -4,
    emoji = '',
  } = options;
  const label = emoji ? `${emoji} ${text}` : text;
  const safeText = label
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeSub = (subtext ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
      <filter id="sh" x="-15%" y="-15%" width="130%" height="140%">
        <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#0f172a" flood-opacity="0.22"/>
      </filter>
    </defs>
    <g transform="rotate(${tilt} 120 60)" filter="url(#sh)">
      <rect x="16" y="20" width="208" height="80" rx="22" fill="#ffffff"/>
      <rect x="23" y="27" width="194" height="66" rx="16" fill="url(#g)"/>
      <text x="120" y="${subtext ? '57' : '67'}" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="${label.length > 10 ? '20' : '24'}" font-weight="900" letter-spacing="0.8" fill="${textColor}">${safeText}</text>
      ${subtext ? `<text x="120" y="79" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" fill="${textColor}" opacity="0.9">${safeSub}</text>` : ''}
    </g>
  </svg>`;
}

function makeCircleStickerSvg(options: {
  symbol: string;
  caption: string;
  bg1: string;
  bg2: string;
}): string {
  const { symbol, caption, bg1, bg2 } = options;
  const safeCaption = caption
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
    <defs>
      <linearGradient id="cg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
      <filter id="csh" x="-15%" y="-15%" width="130%" height="135%">
        <feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#0f172a" flood-opacity="0.22"/>
      </filter>
    </defs>
    <g filter="url(#csh)">
      <circle cx="90" cy="90" r="78" fill="#ffffff"/>
      <circle cx="90" cy="90" r="70" fill="url(#cg)"/>
      <text x="90" y="92" text-anchor="middle" dominant-baseline="central" font-size="56" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">${symbol}</text>
      <rect x="34" y="128" width="112" height="24" rx="12" fill="#0f172a" fill-opacity="0.72"/>
      <text x="90" y="144" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11" font-weight="800" letter-spacing="0.6" fill="#ffffff">${safeCaption}</text>
    </g>
  </svg>`;
}

export const BUILTIN_STICKERS: readonly BuiltinStickerItem[] = [
  {
    id: 'stk-ship-it',
    name: 'SHIP IT!',
    keywords: ['ship', 'launch', 'deploy', 'release', 'rocket', 'gas'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'SHIP IT!',
        subtext: 'READY TO LAUNCH',
        bg1: '#4f46e5',
        bg2: '#7c3aed',
        tilt: -4,
        emoji: '🚀',
      })
    ),
  },
  {
    id: 'stk-approved',
    name: 'APPROVED',
    keywords: ['approved', 'ok', 'yes', 'setuju', 'done', 'check'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'APPROVED',
        subtext: 'SIGN-OFF COMPLETE',
        bg1: '#10b981',
        bg2: '#059669',
        tilt: 3,
        emoji: '✓',
      })
    ),
  },
  {
    id: 'stk-lgtm',
    name: 'LGTM!',
    keywords: ['lgtm', 'good', 'mantap', 'bagus', 'review'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'LGTM!',
        subtext: 'LOOKS GOOD TO ME',
        bg1: '#0ea5e9',
        bg2: '#2563eb',
        tilt: -3,
        emoji: '👍',
      })
    ),
  },
  {
    id: 'stk-idea',
    name: 'BIG IDEA',
    keywords: ['idea', 'ide', 'brainstorm', 'lightbulb', 'spark'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'BIG IDEA',
        subtext: 'EXPLORE THIS',
        bg1: '#f59e0b',
        bg2: '#ea580c',
        tilt: 4,
        emoji: '💡',
      })
    ),
  },
  {
    id: 'stk-priority',
    name: 'PRIORITY #1',
    keywords: ['priority', 'urgent', 'penting', 'p0', 'top', 'hot'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'PRIORITY #1',
        subtext: 'DO THIS FIRST',
        bg1: '#ef4444',
        bg2: '#e11d48',
        tilt: -3,
        emoji: '🔥',
      })
    ),
  },
  {
    id: 'stk-wip',
    name: 'W.I.P.',
    keywords: ['wip', 'progress', 'kerja', 'draft', 'building'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'W.I.P.',
        subtext: 'WORK IN PROGRESS',
        bg1: '#eab308',
        bg2: '#f97316',
        textColor: '#1e1b4b',
        tilt: 3,
        emoji: '🚧',
      })
    ),
  },
  {
    id: 'stk-love-it',
    name: 'LOVE IT!',
    keywords: ['love', 'suka', 'heart', 'favorite', 'keren'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'LOVE IT!',
        bg1: '#ec4899',
        bg2: '#f43f5e',
        tilt: -5,
        emoji: '❤️',
      })
    ),
  },
  {
    id: 'stk-bug',
    name: 'BUG ALERT',
    keywords: ['bug', 'fix', 'error', 'issue', 'qa'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'FIX BUG',
        subtext: 'NEEDS QA CHECK',
        bg1: '#be123c',
        bg2: '#881337',
        tilt: 2,
        emoji: '🐞',
      })
    ),
  },
  {
    id: 'stk-nice-work',
    name: 'NICE WORK!',
    keywords: ['nice', 'great', 'awesome', 'hebat', 'kudos', 'team'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'NICE WORK!',
        bg1: '#8b5cf6',
        bg2: '#d946ef',
        tilt: -2,
        emoji: '🎉',
      })
    ),
  },
  {
    id: 'stk-new',
    name: 'NEW!',
    keywords: ['new', 'baru', 'fresh', 'feature', 'sparkle'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'BRAND NEW',
        bg1: '#06b6d4',
        bg2: '#0284c7',
        tilt: 4,
        emoji: '✨',
      })
    ),
  },
  {
    id: 'stk-discuss',
    name: 'LET’S TALK',
    keywords: ['discuss', 'talk', 'chat', 'diskusi', 'meeting', 'question'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: 'DISCUSS',
        subtext: 'SYNC WITH TEAM',
        bg1: '#14b8a6',
        bg2: '#0d9488',
        tilt: -3,
        emoji: '💬',
      })
    ),
  },
  {
    id: 'stk-100',
    name: '100% READY',
    keywords: ['100', 'perfect', 'sempurna', 'mantap', 'solid'],
    width: 192,
    height: 96,
    dataUrl: toSvgDataUrl(
      makeBadgeStickerSvg({
        text: '100% YES',
        bg1: '#16a34a',
        bg2: '#15803d',
        tilt: 3,
        emoji: '💯',
      })
    ),
  },
  // Circular Illustrated Die-Cut Stickers
  {
    id: 'stk-c-trophy',
    name: 'MVP Winner',
    keywords: ['trophy', 'winner', 'mvp', 'juara', 'award'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '🏆',
        caption: 'MVP WINNER',
        bg1: '#f59e0b',
        bg2: '#d97706',
      })
    ),
  },
  {
    id: 'stk-c-rocket',
    name: 'To The Moon',
    keywords: ['rocket', 'growth', 'scale', 'launch', 'roket'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '🚀',
        caption: 'FULL SPEED',
        bg1: '#4f46e5',
        bg2: '#0ea5e9',
      })
    ),
  },
  {
    id: 'stk-c-coffee',
    name: 'Coffee Break',
    keywords: ['coffee', 'kopi', 'break', 'istirahat', 'chill'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '☕',
        caption: 'COFFEE TIME',
        bg1: '#92400e',
        bg2: '#d97706',
      })
    ),
  },
  {
    id: 'stk-c-target',
    name: 'On Target',
    keywords: ['target', 'goal', 'okr', 'fokus', 'bullseye'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '🎯',
        caption: 'ON TARGET',
        bg1: '#ef4444',
        bg2: '#f97316',
      })
    ),
  },
  {
    id: 'stk-c-robot',
    name: 'AI Powered',
    keywords: ['ai', 'robot', 'bot', 'smart', 'automation'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '🤖',
        caption: 'AI POWERED',
        bg1: '#6366f1',
        bg2: '#a855f7',
      })
    ),
  },
  {
    id: 'stk-c-cat',
    name: 'Happy Cat',
    keywords: ['cat', 'kucing', 'cute', 'lucu', 'fun'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '😺',
        caption: 'PURR-FECT',
        bg1: '#ec4899',
        bg2: '#f59e0b',
      })
    ),
  },
  {
    id: 'stk-c-crown',
    name: 'Top Pick',
    keywords: ['crown', 'king', 'top', 'best', 'juara'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '👑',
        caption: 'TOP PICK',
        bg1: '#7c3aed',
        bg2: '#ec4899',
      })
    ),
  },
  {
    id: 'stk-c-megaphone',
    name: 'Big News',
    keywords: ['news', 'announce', 'pengumuman', 'megaphone', 'shout'],
    width: 148,
    height: 148,
    dataUrl: toSvgDataUrl(
      makeCircleStickerSvg({
        symbol: '📣',
        caption: 'BIG NEWS!',
        bg1: '#0ea5e9',
        bg2: '#14b8a6',
      })
    ),
  },
];

export function emojiToSvgDataUrl(emoji: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
    <text x="80" y="86" text-anchor="middle" dominant-baseline="central" font-size="112" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">${emoji}</text>
  </svg>`;
  return toSvgDataUrl(svg);
}

export const EMOJI_CATALOG: readonly EmojiItem[] = [
  // Reactions
  { emoji: '😀', name: 'Grinning', category: 'reactions', keywords: ['smile', 'happy', 'senyum'] },
  { emoji: '😂', name: 'Laughing', category: 'reactions', keywords: ['lol', 'funny', 'ketawa'] },
  { emoji: '🥹', name: 'Touched', category: 'reactions', keywords: ['cute', 'terharu'] },
  { emoji: '😍', name: 'Heart Eyes', category: 'reactions', keywords: ['love', 'suka'] },
  { emoji: '🤩', name: 'Star Struck', category: 'reactions', keywords: ['wow', 'keren', 'amazing'] },
  { emoji: '😎', name: 'Cool', category: 'reactions', keywords: ['sunglasses', 'mantap'] },
  { emoji: '🤔', name: 'Thinking', category: 'reactions', keywords: ['hmm', 'pikir', 'question'] },
  { emoji: '🤯', name: 'Mind Blown', category: 'reactions', keywords: ['wow', 'kaget', 'genius'] },
  { emoji: '🥳', name: 'Party Face', category: 'reactions', keywords: ['party', 'celebrate'] },
  { emoji: '😴', name: 'Sleepy', category: 'reactions', keywords: ['tired', 'ngantuk'] },
  { emoji: '😅', name: 'Sweat Smile', category: 'reactions', keywords: ['phew', 'waduh'] },
  { emoji: '🙌', name: 'Raising Hands', category: 'reactions', keywords: ['yay', 'hore', 'praise'] },
  { emoji: '👏', name: 'Clap', category: 'reactions', keywords: ['bravo', 'tepuk tangan'] },
  { emoji: '👍', name: 'Thumbs Up', category: 'reactions', keywords: ['ok', 'yes', 'setuju', 'like'] },
  { emoji: '👎', name: 'Thumbs Down', category: 'reactions', keywords: ['no', 'dislike'] },
  { emoji: '👌', name: 'OK Hand', category: 'reactions', keywords: ['oke', 'sip', 'perfect'] },
  { emoji: '✌️', name: 'Peace', category: 'reactions', keywords: ['victory', 'damai'] },
  { emoji: '🤝', name: 'Handshake', category: 'reactions', keywords: ['deal', 'sepakat', 'collab'] },
  { emoji: '🙏', name: 'Thanks', category: 'reactions', keywords: ['please', 'terima kasih'] },
  { emoji: '💪', name: 'Strong', category: 'reactions', keywords: ['power', 'semangat', 'gas'] },
  { emoji: '👀', name: 'Eyes', category: 'reactions', keywords: ['look', 'lihat', 'review'] },
  { emoji: '🫡', name: 'Salute', category: 'reactions', keywords: ['siap', 'roger', 'respect'] },
  { emoji: '🫶', name: 'Heart Hands', category: 'reactions', keywords: ['love', 'care', 'team'] },
  { emoji: '👋', name: 'Wave', category: 'reactions', keywords: ['hi', 'hello', 'halo', 'bye'] },

  // Work & Ideas
  { emoji: '💡', name: 'Lightbulb', category: 'work', keywords: ['idea', 'ide', 'insight'] },
  { emoji: '🚀', name: 'Rocket', category: 'work', keywords: ['launch', 'ship', 'fast', 'roket'] },
  { emoji: '🎯', name: 'Bullseye', category: 'work', keywords: ['target', 'goal', 'fokus'] },
  { emoji: '📌', name: 'Pushpin', category: 'work', keywords: ['pin', 'important', 'penting'] },
  { emoji: '📝', name: 'Memo', category: 'work', keywords: ['note', 'doc', 'catatan'] },
  { emoji: '📊', name: 'Bar Chart', category: 'work', keywords: ['data', 'metrics', 'grafik'] },
  { emoji: '📈', name: 'Trending Up', category: 'work', keywords: ['growth', 'naik', 'profit'] },
  { emoji: '🧠', name: 'Brain', category: 'work', keywords: ['think', 'ai', 'smart', 'otak'] },
  { emoji: '⚙️', name: 'Gear', category: 'work', keywords: ['settings', 'system', 'engineering'] },
  { emoji: '🔧', name: 'Wrench', category: 'work', keywords: ['fix', 'tool', 'perbaiki'] },
  { emoji: '💻', name: 'Laptop', category: 'work', keywords: ['code', 'dev', 'work'] },
  { emoji: '📱', name: 'Mobile', category: 'work', keywords: ['app', 'phone', 'prototype'] },
  { emoji: '🎨', name: 'Palette', category: 'work', keywords: ['design', 'art', 'ui', 'warna'] },
  { emoji: '🔍', name: 'Search', category: 'work', keywords: ['research', 'cari', 'find'] },
  { emoji: '⏱️', name: 'Stopwatch', category: 'work', keywords: ['timer', 'time', 'waktu'] },
  { emoji: '📅', name: 'Calendar', category: 'work', keywords: ['schedule', 'timeline', 'jadwal'] },
  { emoji: '🔒', name: 'Locked', category: 'work', keywords: ['security', 'private', 'aman'] },
  { emoji: '🔑', name: 'Key', category: 'work', keywords: ['solution', 'kunci', 'access'] },
  { emoji: '🐞', name: 'Bug', category: 'work', keywords: ['bug', 'error', 'qa'] },
  { emoji: '🚧', name: 'Construction', category: 'work', keywords: ['wip', 'progress'] },

  // Celebration
  { emoji: '🎉', name: 'Party Popper', category: 'celebration', keywords: ['party', 'congrats', 'selamat'] },
  { emoji: '🎊', name: 'Confetti', category: 'celebration', keywords: ['celebrate', 'win'] },
  { emoji: '🏆', name: 'Trophy', category: 'celebration', keywords: ['win', 'juara', 'award'] },
  { emoji: '🥇', name: 'Gold Medal', category: 'celebration', keywords: ['first', 'best', 'juara 1'] },
  { emoji: '👑', name: 'Crown', category: 'celebration', keywords: ['king', 'queen', 'top'] },
  { emoji: '🌟', name: 'Glowing Star', category: 'celebration', keywords: ['star', 'bintang', 'shine'] },
  { emoji: '✨', name: 'Sparkles', category: 'celebration', keywords: ['magic', 'ai', 'new'] },
  { emoji: '🔥', name: 'Fire', category: 'celebration', keywords: ['hot', 'lit', 'keren', 'trending'] },
  { emoji: '💥', name: 'Boom', category: 'celebration', keywords: ['impact', 'bang', 'wow'] },
  { emoji: '💯', name: '100', category: 'celebration', keywords: ['perfect', 'full', 'mantap'] },
  { emoji: '🎁', name: 'Gift', category: 'celebration', keywords: ['present', 'hadiah', 'bonus'] },
  { emoji: '🎈', name: 'Balloon', category: 'celebration', keywords: ['party', 'fun'] },

  // Cute & Fun
  { emoji: '🐱', name: 'Cat', category: 'fun', keywords: ['kucing', 'meow', 'cute'] },
  { emoji: '🐶', name: 'Dog', category: 'fun', keywords: ['anjing', 'puppy', 'cute'] },
  { emoji: '🦊', name: 'Fox', category: 'fun', keywords: ['rubah', 'clever'] },
  { emoji: '🐼', name: 'Panda', category: 'fun', keywords: ['bear', 'cute'] },
  { emoji: '🦄', name: 'Unicorn', category: 'fun', keywords: ['magic', 'startup', 'rare'] },
  { emoji: '🐙', name: 'Octopus', category: 'fun', keywords: ['multitask', 'gurita'] },
  { emoji: '🤖', name: 'Robot', category: 'fun', keywords: ['ai', 'bot', 'tech'] },
  { emoji: '👽', name: 'Alien', category: 'fun', keywords: ['space', 'fun'] },
  { emoji: '☕', name: 'Coffee', category: 'fun', keywords: ['kopi', 'morning', 'break'] },
  { emoji: '🍕', name: 'Pizza', category: 'fun', keywords: ['food', 'party', 'makan'] },
  { emoji: '🍩', name: 'Donut', category: 'fun', keywords: ['sweet', 'snack'] },
  { emoji: '🌈', name: 'Rainbow', category: 'fun', keywords: ['color', 'pelangi', 'happy'] },

  // Symbols
  { emoji: '✅', name: 'Check Mark', category: 'symbols', keywords: ['done', 'selesai', 'ok', 'yes'] },
  { emoji: '❌', name: 'Cross Mark', category: 'symbols', keywords: ['no', 'cancel', 'salah'] },
  { emoji: '⚠️', name: 'Warning', category: 'symbols', keywords: ['alert', 'risk', 'hati-hati'] },
  { emoji: '❓', name: 'Question', category: 'symbols', keywords: ['tanya', 'help', 'why'] },
  { emoji: '❗', name: 'Exclamation', category: 'symbols', keywords: ['important', 'penting'] },
  { emoji: '❤️', name: 'Red Heart', category: 'symbols', keywords: ['love', 'hati', 'cinta'] },
  { emoji: '💜', name: 'Purple Heart', category: 'symbols', keywords: ['love', 'ungu'] },
  { emoji: '💙', name: 'Blue Heart', category: 'symbols', keywords: ['love', 'biru'] },
  { emoji: '💚', name: 'Green Heart', category: 'symbols', keywords: ['love', 'hijau'] },
  { emoji: '⚡', name: 'Lightning', category: 'symbols', keywords: ['fast', 'cepat', 'energy'] },
  { emoji: '➡️', name: 'Right Arrow', category: 'symbols', keywords: ['next', 'kanan'] },
  { emoji: '🔄', name: 'Sync', category: 'symbols', keywords: ['refresh', 'loop', 'ulang'] },
];

/**
 * Built-in 100% offline animated reaction graphics (SMIL animated SVGs that play
 * smoothly at 60fps inside <img> overlays without external CDN flakiness).
 */
export const BUILTIN_ANIMATED_GIFS: readonly BuiltinAnimatedGifItem[] = [
  {
    id: 'gif-rocket-launch',
    name: 'Rocket Launch',
    keywords: ['rocket', 'launch', 'ship', 'roket', 'gas', 'trending'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#4f46e5"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#sky)"/>
      <circle cx="32" cy="40" r="2.5" fill="#fff"><animate attributeName="opacity" values="0.2;1;0.2" dur="1.2s" repeatCount="indefinite"/></circle>
      <circle cx="145" cy="52" r="2" fill="#38bdf8"><animate attributeName="opacity" values="1;0.2;1" dur="1.5s" repeatCount="indefinite"/></circle>
      <circle cx="52" cy="142" r="2" fill="#facc15"><animate attributeName="opacity" values="0.3;1;0.3" dur="0.9s" repeatCount="indefinite"/></circle>
      <g>
        <animateTransform attributeName="transform" type="translate" values="0 10; 0 -14; 0 10" dur="1.4s" repeatCount="indefinite"/>
        <text x="90" y="96" text-anchor="middle" dominant-baseline="central" font-size="68" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">🚀</text>
      </g>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">LET'S SHIP IT!</text>
    </svg>`),
  },
  {
    id: 'gif-party-pop',
    name: 'Party Celebration',
    keywords: ['party', 'celebrate', 'hore', 'congrats', 'win', 'trending'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ec4899"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#pg)"/>
      <circle cx="40" cy="36" r="6" fill="#fef08a"><animate attributeName="cy" values="24;156;24" dur="1.8s" repeatCount="indefinite"/></circle>
      <circle cx="142" cy="54" r="5" fill="#bae6fd"><animate attributeName="cy" values="140;28;140" dur="1.6s" repeatCount="indefinite"/></circle>
      <g transform="translate(90,88)">
        <g>
          <animateTransform attributeName="transform" type="scale" values="1;1.22;1" dur="0.9s" repeatCount="indefinite"/>
          <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="68" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">🎉</text>
        </g>
      </g>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">AWESOME!</text>
    </svg>`),
  },
  {
    id: 'gif-fire-hype',
    name: 'On Fire Hype',
    keywords: ['fire', 'hot', 'lit', 'keren', 'trending', 'api'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="fg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#dc2626"/><stop offset="100%" stop-color="#f97316"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#fg)"/>
      <g transform="translate(90,86)">
        <g>
          <animateTransform attributeName="transform" type="rotate" values="-8;8;-8" dur="0.7s" repeatCount="indefinite"/>
          <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="72" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">🔥</text>
        </g>
      </g>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#fef08a">SO GOOD!</text>
    </svg>`),
  },
  {
    id: 'gif-mind-blown',
    name: 'Mind Blown',
    keywords: ['mind', 'blown', 'wow', 'kaget', 'genius', 'idea'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="mg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7c3aed"/><stop offset="100%" stop-color="#2563eb"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#mg)"/>
      <circle cx="90" cy="86" r="52" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.5">
        <animate attributeName="r" values="36;68;36" dur="1.4s" repeatCount="indefinite"/>
        <animate attributeName="opacity" values="0.8;0.1;0.8" dur="1.4s" repeatCount="indefinite"/>
      </circle>
      <text x="90" y="88" text-anchor="middle" dominant-baseline="central" font-size="68" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">🤯</text>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">MIND BLOWN</text>
    </svg>`),
  },
  {
    id: 'gif-thumbs-up',
    name: 'Big Thumbs Up',
    keywords: ['thumbs', 'ok', 'yes', 'lgtm', 'setuju', 'mantap'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#10b981"/><stop offset="100%" stop-color="#0ea5e9"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#tg)"/>
      <g transform="translate(90,86)">
        <g>
          <animateTransform attributeName="transform" type="rotate" values="-12;10;-12" dur="0.9s" repeatCount="indefinite"/>
          <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="68" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">👍</text>
        </g>
      </g>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">APPROVED!</text>
    </svg>`),
  },
  {
    id: 'gif-heart-pulse',
    name: 'Love Heart Pulse',
    keywords: ['heart', 'love', 'suka', 'cute', 'kudos'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="hg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f43f5e"/><stop offset="100%" stop-color="#db2777"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#hg)"/>
      <g transform="translate(90,86)">
        <g>
          <animateTransform attributeName="transform" type="scale" values="0.92;1.24;0.92" dur="0.85s" repeatCount="indefinite"/>
          <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="68" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">💖</text>
        </g>
      </g>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">LOVE THIS!</text>
    </svg>`),
  },
  {
    id: 'gif-clap-bravo',
    name: 'Clapping Bravo',
    keywords: ['clap', 'bravo', 'gg', 'nice', 'hebat', 'tepuk'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="clg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0284c7"/><stop offset="100%" stop-color="#6366f1"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#clg)"/>
      <g transform="translate(90,86)">
        <g>
          <animateTransform attributeName="transform" type="scale" values="1;1.18;1;1.18;1" dur="1.1s" repeatCount="indefinite"/>
          <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="68" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">👏</text>
        </g>
      </g>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">BRAVO!</text>
    </svg>`),
  },
  {
    id: 'gif-thinking-ai',
    name: 'Brainstorming Spin',
    keywords: ['think', 'brain', 'loading', 'pikir', 'idea', 'ai'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <rect width="180" height="180" rx="24" fill="#0f172a"/>
      <circle cx="90" cy="84" r="54" fill="none" stroke="#818cf8" stroke-width="5" stroke-dasharray="28 18">
        <animateTransform attributeName="transform" type="rotate" from="0 90 84" to="360 90 84" dur="3.5s" repeatCount="indefinite"/>
      </circle>
      <text x="90" y="88" text-anchor="middle" dominant-baseline="central" font-size="58" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">🧠</text>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#38bdf8">THINKING...</text>
    </svg>`),
  },
  {
    id: 'gif-cat-dance',
    name: 'Happy Cat Dance',
    keywords: ['cat', 'kucing', 'dance', 'lucu', 'cute', 'funny', 'trending'],
    width: 180,
    height: 180,
    dataUrl: toSvgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="catg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#ec4899"/></linearGradient>
      </defs>
      <rect width="180" height="180" rx="24" fill="url(#catg)"/>
      <g>
        <animateTransform attributeName="transform" type="translate" values="-8 0; 8 -10; -8 0" dur="0.9s" repeatCount="indefinite"/>
        <text x="90" y="90" text-anchor="middle" dominant-baseline="central" font-size="70" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">😺</text>
      </g>
      <text x="90" y="156" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="900" fill="#ffffff">VIBING!</text>
    </svg>`),
  },
];

export function isAnimatedImageUrl(src: string): boolean {
  const lower = src.toLowerCase();
  return (
    lower.startsWith('data:image/gif') ||
    lower.includes('.gif') ||
    lower.includes('giphy.com') ||
    lower.includes('tenor.com') ||
    (lower.startsWith('data:image/svg+xml') && lower.includes('animate'))
  );
}
