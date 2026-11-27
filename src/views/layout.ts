import { escapeHtml, firstName } from '../http';
import type { OnboardingLang } from '../types';

export const STAR_8_SVG = `<svg class="star-mark" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <path d="M12 1.5 L13.8 9.2 L20.5 4.5 L15.2 10.8 L22.5 12 L15.2 13.2 L20.5 19.5 L13.8 14.8 L12 22.5 L10.2 14.8 L3.5 19.5 L8.8 13.2 L1.5 12 L8.8 10.8 L3.5 4.5 L10.2 9.2 Z" fill="currentColor"/>
</svg>`;

export const HOLIDAY_GARLAND_SVG = `<svg class="garland" viewBox="0 0 220 38" width="220" height="38" aria-hidden="true" focusable="false">
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M14 21 Q60 12 96 19" stroke="#1F4A3B" stroke-width="1.6"/>
    <path d="M206 21 Q160 12 124 19" stroke="#1F4A3B" stroke-width="1.6"/>
    <path d="M30 18 L22 10 M38 17 L32 8 M48 16 L43 7 M58 15 L55 7 M68 15 L67 7 M78 16 L78 8" stroke="#1F4A3B" stroke-width="1.4"/>
    <path d="M32 20 L25 27 M42 19 L36 27 M52 18 L48 26 M63 17 L61 26 M74 18 L73 26 M84 18 L85 26" stroke="#1F4A3B" stroke-width="1.4"/>
    <path d="M190 18 L198 10 M182 17 L188 8 M172 16 L177 7 M162 15 L165 7 M152 15 L153 7 M142 16 L142 8" stroke="#1F4A3B" stroke-width="1.4"/>
    <path d="M188 20 L195 27 M178 19 L184 27 M168 18 L172 26 M157 17 L159 26 M146 18 L147 26 M136 18 L135 26" stroke="#1F4A3B" stroke-width="1.4"/>
  </g>
  <circle cx="88" cy="14" r="2.6" fill="#8F2230"/>
  <circle cx="94" cy="18" r="2.2" fill="#8F2230"/>
  <circle cx="87" cy="21" r="2.1" fill="#A82D3D"/>
  <circle cx="132" cy="14" r="2.6" fill="#8F2230"/>
  <circle cx="126" cy="18" r="2.2" fill="#8F2230"/>
  <circle cx="133" cy="21" r="2.1" fill="#A82D3D"/>
  <path d="M110 7 L111.7 15.2 L117.6 11.4 L113.8 17.3 L122 19 L113.8 20.7 L117.6 26.6 L111.7 22.8 L110 31 L108.3 22.8 L102.4 26.6 L106.2 20.7 L98 19 L106.2 17.3 L102.4 11.4 L108.3 15.2 Z" fill="#C29132"/>
</svg>`;

export const DECORATIVE_TAG_SVG = `<svg class="tag-mark" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" focusable="false">
  <path d="M17 26 C8 20, 9 9, 19 8 C24 7.5, 27 11, 25 15" fill="none" stroke="#B68325" stroke-width="2" stroke-linecap="round"/>
  <path d="M21 19 H53 V47 H21 L11 33 Z" fill="#E8CFA5" stroke="#A67B43" stroke-width="2" stroke-linejoin="round"/>
  <path d="M23 23 H49 V43 H23 L15.5 33 Z" fill="none" stroke="#B68325" stroke-width="1" stroke-dasharray="2.5 2.5" stroke-linejoin="round"/>
  <circle cx="20.5" cy="33" r="3" fill="#FAF5EB" stroke="#B68325" stroke-width="1.8"/>
  <circle cx="38" cy="33" r="7.2" fill="#8F2230"/>
  <circle cx="38" cy="33" r="5.5" fill="none" stroke="#D9A84E" stroke-width="0.9" stroke-opacity="0.75"/>
  <path d="M38 28.5 L38.8 31.6 L41.5 29.8 L39.7 32.3 L42.5 33 L39.7 33.7 L41.5 36.2 L38.8 34.4 L38 37.5 L37.2 34.4 L34.5 36.2 L36.3 33.7 L33.5 33 L36.3 32.3 L34.5 29.8 L37.2 31.6 Z" fill="#FAF5EB"/>
</svg>`;

const CHEVRON_SVG = `<svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true" focusable="false">
  <path d="M1 1 L5 5 L9 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export interface LayoutOptions {
  bodyClass?: string;
  pageClass?: string;
  toast?: string;
  appTitle?: string;
  content: string;
}

/**
 * Shared HTML shell with preview-safe <head> metadata.
 * Never puts a name, recipient, or match in <title>, meta tags, or URLs.
 */
export function renderDocument(opts: LayoutOptions): string {
  const bodyAttrs: string[] = [];
  if (opts.bodyClass) bodyAttrs.push(`class="${escapeHtml(opts.bodyClass)}"`);
  if (opts.toast) bodyAttrs.push(`data-toast="${escapeHtml(opts.toast)}"`);
  const pageClass = opts.pageClass ? `page ${opts.pageClass}` : 'page';
  const title = escapeHtml(opts.appTitle?.trim() || 'Secret Santa');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#FAF5EB">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<meta property="og:title" content="${title}">
<meta property="og:description" content="A private holiday gift exchange.">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary">
<meta name="apple-mobile-web-app-title" content="${title}">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..600&family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&display=swap">
<link rel="stylesheet" href="/app.css?v=20261127k">
</head>
<body${bodyAttrs.length ? ' ' + bodyAttrs.join(' ') : ''}>
  <main class="${escapeHtml(pageClass)}">
    <div class="stationery-ornament" aria-hidden="true"></div>
    ${opts.content}
  </main>
  <script src="/app.js?v=20261127k" defer></script>
</body>
</html>`;
}

export function renderMemberHeader(
  memberName: string,
  leftLink?: { href: string; label: string },
  appTitle?: string,
  opts?: { lang?: OnboardingLang; activeNav?: 'me' | 'wishlists' }
): string {
  const short = escapeHtml(firstName(memberName));
  const title = escapeHtml(appTitle?.trim() || 'Secret Santa');
  const isEs = opts?.lang === 'es';
  const left = leftLink
    ? `<a class="wordmark" href="${escapeHtml(leftLink.href)}">${escapeHtml(leftLink.label)}</a>`
    : `<a class="wordmark" href="/me"><span class="wordmark-star" aria-hidden="true">${STAR_8_SVG}</span><span>${title}</span></a>`;

  const listsLabel = isEs ? 'Listas' : "Everyone's lists";
  const myPageLabel = isEs ? 'Mi página' : 'My page';
  const allListsLabel = isEs ? 'Listas de todos' : "Everyone's wishlists";
  const signedInLabel = isEs ? `Sesión iniciada como ${short}` : `Signed in as ${short}`;
  const switchLabel = isEs ? 'Cambiar persona' : 'Switch person';
  const logoutLabel = isEs ? 'Cerrar sesión' : 'Log out';

  return `<header class="header">
    ${left}
    <div class="header-right">
      <a class="nav-pill${opts?.activeNav === 'wishlists' ? ' active' : ''}" href="/wishlists">${listsLabel}</a>
      <div class="chip-wrap">
        <button type="button" id="name-chip-btn" class="chip" aria-expanded="false" aria-controls="name-chip-sheet">
          <span>${short}</span>${CHEVRON_SVG}
        </button>
        <div id="name-chip-sheet" class="sheet" hidden>
          <div class="who">${signedInLabel}</div>
          <a class="btn-text small-action" href="/me">${myPageLabel}</a>
          <a class="btn-text small-action" href="/wishlists">${allListsLabel}</a>
          <a class="btn-text small-action" href="/switch">${switchLabel}</a>
          <form method="post" action="/auth/logout">
            <button type="submit" class="btn-text danger small-action">${logoutLabel}</button>
          </form>
        </div>
      </div>
    </div>
  </header>`;
}

export function renderAdminHeader(hasMemberSession: boolean, appTitle?: string): string {
  const title = escapeHtml(appTitle?.trim() || 'Secret Santa');
  const rightLinks = hasMemberSession
    ? `<a class="btn-text small-action" href="/me">My page</a>`
    : `<a class="btn-text small-action" href="/">Home</a>`;

  return `<header class="header">
    <a class="wordmark" href="/admin">${title} (Admin)</a>
    <div class="row-actions">
      ${rightLinks}
      <form method="post" action="/admin/logout" class="inline-form">
        <button type="submit" class="btn-text danger small-action">Log out</button>
      </form>
    </div>
  </header>`;
}
