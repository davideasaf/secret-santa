export const SESSION_MAX_AGE_SECONDS = 90 * 24 * 60 * 60; // ~90 days
export const ADMIN_SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export function isHttpsRequest(request: Request): boolean {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

const LOCAL_DEV_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True only for `wrangler dev` style hosts (localhost / 127.0.0.1 / [::1]). */
export function isLocalDevHost(request: Request): boolean {
  try {
    return LOCAL_DEV_HOSTNAMES.has(new URL(request.url).hostname);
  } catch {
    return false;
  }
}

/**
 * Plain-HTTP cookies (no `__Host-` prefix, no `Secure`) are allowed ONLY for local dev.
 * Production HTTP never gets or accepts an insecure session cookie.
 */
export function usesLocalHttpCookies(request: Request): boolean {
  return !isHttpsRequest(request) && isLocalDevHost(request);
}

export function memberCookieName(request: Request): string {
  return usesLocalHttpCookies(request) ? 'santa_session' : '__Host-santa_session';
}

export function adminCookieName(request: Request): string {
  return usesLocalHttpCookies(request) ? 'santa_admin' : '__Host-santa_admin';
}

/** Origin used in minted links: `PUBLIC_ORIGIN` when set and valid, else the request origin. */
export function linkOrigin(env: { PUBLIC_ORIGIN?: string }, url: URL): string {
  if (env.PUBLIC_ORIGIN) {
    try {
      return new URL(env.PUBLIC_ORIGIN).origin;
    } catch {
      // Fall through to the request origin if the var is malformed.
    }
  }
  return url.origin;
}

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get('Cookie');
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function buildSessionCookie(
  request: Request,
  name: string,
  value: string,
  maxAgeSeconds: number
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (!usesLocalHttpCookies(request)) {
    parts.splice(2, 0, 'Secure');
  }
  return parts.join('; ');
}

export function buildClearCookie(request: Request, name: string): string {
  const parts = [
    `${name}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
  ];
  if (!usesLocalHttpCookies(request)) {
    parts.splice(2, 0, 'Secure');
  }
  return parts.join('; ');
}

export function privateHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set('Cache-Control', 'no-store');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', 'microphone=(self)');
  headers.set('Content-Security-Policy', CSP_HEADER);
  return headers;
}

export function htmlResponse(html: string, status = 200, extra?: HeadersInit): Response {
  const headers = privateHeaders(extra);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(html, { status, headers });
}

export function jsonResponse(data: unknown, status = 200, extra?: HeadersInit): Response {
  const headers = privateHeaders(extra);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers });
}

export function redirectResponse(location: string, status = 303, extra?: HeadersInit): Response {
  const headers = privateHeaders(extra);
  headers.set('Location', location);
  return new Response(null, { status, headers });
}

/**
 * Verify same-origin for cookie-authenticated or form POST requests.
 *
 * `Referrer-Policy: no-referrer` makes browsers send `Origin: null` on native form POSTs,
 * so a null/missing Origin is accepted only with positive fetch metadata
 * (`Sec-Fetch-Site: same-origin` or `none`). A real Origin must match exactly.
 * `allowMissingMetadata` lets very old clients with no `Sec-Fetch-Site` (and a null/missing
 * Origin) through; use it only for the unauthenticated, token-bearing claim POST.
 */
export function verifySameOrigin(
  request: Request,
  opts?: { allowMissingMetadata?: boolean }
): boolean {
  const expectedOrigin = new URL(request.url).origin;
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const origin = request.headers.get('Origin');
  if (origin && origin !== 'null') {
    return origin === expectedOrigin;
  }

  // Origin is missing or "null" from here on.
  if (secFetchSite) return true; // same-origin or none (checked above)
  return Boolean(opts?.allowMissingMetadata);
}

/** Coarse device hint for claim events (never store raw UA strings). */
export function parseDeviceHint(userAgent: string | null): string {
  if (!userAgent) return 'Browser';
  const ua = userAgent.toLowerCase();
  if (ua.includes('iphone')) return 'iPhone';
  if (ua.includes('ipad')) return 'iPad';
  if (ua.includes('android')) {
    return ua.includes('mobile') ? 'Android phone' : 'Android tablet';
  }
  if (ua.includes('macintosh') || ua.includes('mac os')) return 'Mac';
  if (ua.includes('windows')) return 'Windows computer';
  if (ua.includes('cros')) return 'Chromebook';
  if (ua.includes('linux')) return 'Computer';
  return 'Browser';
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function firstName(fullName: string): string {
  const trimmed = fullName.trim();
  const space = trimmed.indexOf(' ');
  return space === -1 ? trimmed : trimmed.slice(0, space);
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Format an ISO date (YYYY-MM-DD or full ISO) as e.g. "December 24" or "Nov 22". */
export function formatDateLong(isoOrYmd: string): string {
  if (!isoOrYmd) return '';
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoOrYmd.trim());
  if (ymdMatch) {
    const monthIdx = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${FULL_MONTHS[monthIdx]} ${day}`;
    }
  }
  const d = new Date(isoOrYmd);
  if (Number.isNaN(d.getTime())) return isoOrYmd;
  return `${FULL_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const mon = SHORT_MONTHS[d.getUTCMonth()];
  const day = d.getUTCDate();
  let hours = d.getUTCHours();
  const mins = String(d.getUTCMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  return `${mon} ${day}, ${hours}:${mins} ${ampm} UTC`;
}

export function formatDevicePhrase(hint: string): string {
  if (/^[aeiou]/i.test(hint)) return `an ${hint}`;
  return `a ${hint}`;
}

export function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/** Validate and normalize an optional external HTTP(S) URL. Returns '' if empty or unsafe. */
export function sanitizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString().slice(0, 500);
  } catch {
    return '';
  }
}

/** Render plain text with safe clickable HTTP(S) links. */
export function renderTextWithLinksHtml(text: string): string {
  if (!text) return '';
  const urlRegex = /https?:\/\/[^\s<>()]+/gi;
  let out = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = urlRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtml(text.slice(lastIndex, match.index));
    }
    let rawUrl = match[0];
    let trailing = '';
    while (rawUrl.length > 0 && /[.,;!?)}\]]$/.test(rawUrl)) {
      trailing = rawUrl.slice(-1) + trailing;
      rawUrl = rawUrl.slice(0, -1);
    }
    const cleanUrl = sanitizeHttpUrl(rawUrl);
    if (cleanUrl) {
      out += `<a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer" class="inline-link">${escapeHtml(rawUrl)}</a>${escapeHtml(trailing)}`;
    } else {
      out += escapeHtml(match[0]);
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    out += escapeHtml(text.slice(lastIndex));
  }
  return out;
}
