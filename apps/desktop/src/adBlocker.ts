/**
 * Lightweight, safe built-in ad & tracker blocker for Electron's embedded
 * `persist:openboard-browser` session.
 *
 * Strictly skips `mainFrame` navigations and essential auth/CDN/media hosts so
 * logins (Google, Pinterest, etc.), images, and video playback never break.
 */

const ALLOWED_HOST_SUFFIXES = [
  'localhost',
  '127.0.0.1',
  'accounts.google.com',
  'gstatic.com',
  'googleapis.com',
  'googleusercontent.com',
  'pinimg.com',
  'pinterest.com',
  'youtube.com',
  'ytimg.com',
  'googlevideo.com',
  'recaptcha.net',
  'hcaptcha.com',
  'challenges.cloudflare.com',
] as const;

const BLOCKED_AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'google-analytics.com',
  'analytics.google.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'criteo.net',
  'amazon-adsystem.com',
  'adnxs.com',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'casalemedia.com',
  'scorecardresearch.com',
  'quantserve.com',
  'popads.net',
  'popcash.net',
  'propellerads.com',
  'mgid.com',
  'revcontent.com',
  'adroll.com',
  'media.net',
  'adsrvr.org',
  'advertising.com',
  'adform.net',
  'moatads.com',
  'doubleverify.com',
  'hotjar.com',
  'clarity.ms',
  'zedo.com',
  'exoclick.com',
  'trafficjunky.net',
  'adsterra.com',
  'hilltopads.net',
  'bidswitch.net',
  'sharethrough.com',
  '33across.com',
  'smartadserver.com',
  'yieldmo.com',
  'teads.tv',
  'spotxchange.com',
  'lijit.com',
  'indexww.com',
  '2mdn.net',
  'adsafeprotected.com',
  'serving-sys.com',
  'adcolony.com',
  'flurry.com',
  'tapad.com',
  'bluekai.com',
  'demdex.net',
  'krxd.net',
] as const;

const BLOCKED_PATH_PATTERNS = [
  /\/pagead\/(?:js|ads|viewthroughconversion)/i,
  /\/gpt\/pubads_impl/i,
  /\/prebid(?:\.min)?\.js/i,
  /\/popunder(?:\.min)?\.js/i,
];

function hostMatchesSuffix(hostname: string, suffix: string): boolean {
  return hostname === suffix || hostname.endsWith(`.${suffix}`);
}

export function shouldBlockAdRequest(
  rawUrl: string,
  resourceType?: string
): boolean {
  // Never block top-level document navigations that the user explicitly visits
  if (resourceType === 'mainFrame') {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();

  for (const safeSuffix of ALLOWED_HOST_SUFFIXES) {
    if (hostMatchesSuffix(hostname, safeSuffix)) {
      return false;
    }
  }

  for (const adDomain of BLOCKED_AD_DOMAINS) {
    if (hostMatchesSuffix(hostname, adDomain)) {
      return true;
    }
  }

  const pathname = parsed.pathname;
  for (const pattern of BLOCKED_PATH_PATTERNS) {
    if (pattern.test(pathname)) {
      return true;
    }
  }

  return false;
}
