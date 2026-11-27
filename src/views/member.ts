import { type AppConfig, DEFAULT_APP_CONFIG } from '../config';
import { escapeHtml, firstName, formatDateLong, renderTextWithLinksHtml } from '../http';
import { getOnboardingQuestions } from '../onboarding';
import type {
  ChatTurn,
  OnboardingLang,
  SettingsRow,
  WishlistDirectoryEntry,
  WishlistItemOwnerView,
  WishlistItemShopperView,
  WishlistQualityScore,
} from '../types';
import {
  DECORATIVE_TAG_SVG,
  HOLIDAY_GARLAND_SVG,
  STAR_8_SVG,
  renderDocument,
  renderMemberHeader,
} from './layout';

const TAG_TWINE_SVG = `<svg class="twine" viewBox="0 0 72 26" aria-hidden="true" focusable="false">
  <path d="M2 14 C22 25, 48 20, 70 5" stroke="#B68325" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M2 14 C22 25, 48 20, 70 5" stroke="#8F2230" stroke-width="1.6" stroke-dasharray="4 6" stroke-linecap="round"/>
</svg>`;

const GIFT_ICON_SVG = `<svg class="meta-icon" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <rect x="3" y="8" width="18" height="4" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/>
  <path d="M5 12 V20 H19 V12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M12 8 V20 M12 8 C10 4, 6 4.5, 7 7 C7.5 8, 10.5 8, 12 8 Z M12 8 C14 4, 18 4.5, 17 7 C16.5 8, 13.5 8, 12 8 Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const CALENDAR_ICON_SVG = `<svg class="meta-icon" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>
  <path d="M3 10 H21 M8 3 V7 M16 3 V7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
</svg>`;

const LANTERN_ICON_SVG = `<svg class="helper-icon" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <path d="M12 2 L13.5 8.5 L19.5 5 L15 10.5 L21.5 12 L15 13.5 L19.5 19 L13.5 15.5 L12 22 L10.5 15.5 L4.5 19 L9 13.5 L2.5 12 L9 10.5 L4.5 5 L10.5 8.5 Z" fill="#C6963A"/>
</svg>`;

/** Logged-out home (`/`) */
export function renderLoggedOutHome(flash?: string, config: AppConfig = DEFAULT_APP_CONFIG): string {
  const flashHtml = flash ? `<div class="flash" role="status">${escapeHtml(flash)}</div>` : '';
  const org = config.organizerName ? escapeHtml(config.organizerName) : null;
  const sentLine = org
    ? `${org} sent everyone a private link of their own. Tap yours and your page opens right up.`
    : 'Your organizer sent everyone a private link of their own. Tap yours and your page opens right up.';
  const lostLine = org
    ? `Lost your link? Ask ${org} for a fresh one.`
    : 'Lost your link? Ask your organizer for a fresh one.';
  return renderDocument({
    appTitle: config.appTitle,
    toast: flash,
    content: `<div class="centered">
      ${flashHtml}
      <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${escapeHtml(config.appTitle)}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
      ${HOLIDAY_GARLAND_SVG}
      ${DECORATIVE_TAG_SVG}
      <h1>Open your link to get in.</h1>
      <p class="lead-body">${sentLine}</p>
      <p class="small">${lostLine}</p>
    </div>`,
  });
}

/** Valid invite confirmation (`GET /join/:token`) */
export function renderJoinConfirm(opts: {
  rawToken: string;
  memberName: string;
  currentSessionName?: string | null;
  lang?: OnboardingLang;
  config?: AppConfig;
}): string {
  const config = opts.config ?? DEFAULT_APP_CONFIG;
  const org = config.organizerName ? escapeHtml(config.organizerName) : null;
  const short = escapeHtml(firstName(opts.memberName));
  const full = escapeHtml(opts.memberName);
  const currentShort = opts.currentSessionName ? escapeHtml(firstName(opts.currentSessionName)) : null;
  const isEs = opts.lang === 'es';

  const eyebrow = escapeHtml(isEs ? config.appTitleEs : config.appTitle);
  const heading = isEs ? `¡Hola, ${short}!` : `Hi, ${short}.`;
  const bodyLine = isEs
    ? currentShort
      ? `Tienes sesión iniciada como ${currentShort} en este dispositivo. ¿Cambiar a ${short}?`
      : 'Este enlace es solo para ti. Toca abajo para abrir tu página.'
    : currentShort
      ? `You're signed in as ${currentShort} on this device. Switch to ${short}?`
      : `This link is just for you. Tap below to open your page.`;
  const submitLabel = isEs ? `Continuar como ${full}` : `Continue as ${full}`;

  const secondary = isEs
    ? currentShort
      ? `<p class="sub-note"><a href="/me">Seguir como ${currentShort}</a></p>`
      : `<p class="small sub-note">¿No eres ${short}? Cierra esta página y avísale ${org ? `a ${org}` : 'al organizador'}.</p>`
    : currentShort
      ? `<p class="sub-note"><a href="/me">Stay as ${currentShort}</a></p>`
      : `<p class="small sub-note">Not ${short}? Close this page and let ${org ?? 'your organizer'} know.</p>`;

  return renderDocument({
    appTitle: config.appTitle,
    content: `<div class="centered">
      <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${eyebrow}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
      ${HOLIDAY_GARLAND_SVG}
      ${DECORATIVE_TAG_SVG}
      <h1>${heading}</h1>
      <p class="lead-body">${bodyLine}</p>
      <form method="post" action="/auth/claim">
        <input type="hidden" name="token" value="${escapeHtml(opts.rawToken)}">
        <input type="hidden" name="confirm" value="1">
        <button type="submit" class="btn btn-primary">${submitLabel}</button>
      </form>
      ${secondary}
    </div>`,
  });
}

/** Used, expired, invalidated, or unknown link (`GET /join/:token`) */
export function renderJoinUnavailable(opts: {
  reason: 'used' | 'expired' | 'unknown';
  rawToken?: string;
  memberName?: string;
  lang?: OnboardingLang;
  config?: AppConfig;
}): string {
  const config = opts.config ?? DEFAULT_APP_CONFIG;
  const org = config.organizerName ? escapeHtml(config.organizerName) : null;

  if (opts.reason === 'unknown' || !opts.memberName || !opts.rawToken) {
    return renderDocument({
      appTitle: config.appTitle,
      content: `<div class="centered">
        <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${escapeHtml(config.appTitle)}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
        ${HOLIDAY_GARLAND_SVG}
        ${DECORATIVE_TAG_SVG}
        <h1>This link doesn't work.</h1>
        <p class="lead-body">Ask ${org ?? 'your organizer'} for a fresh one.</p>
      </div>`,
    });
  }

  const isEs = opts.lang === 'es';
  const short = escapeHtml(firstName(opts.memberName));
  const eyebrow = escapeHtml(isEs ? config.appTitleEs : config.appTitle);
  const title = isEs
    ? opts.reason === 'used'
      ? 'Este enlace ya fue usado.'
      : 'Este enlace venció.'
    : opts.reason === 'used'
      ? 'This link was already used.'
      : 'This link has expired.';
  const body = isEs
    ? opts.reason === 'used'
      ? `Cada enlace se usa una sola vez para mantener tu página privada. Pídele ${org ? `a ${org}` : 'al organizador'} uno nuevo.`
      : `Los enlaces vencen después de un tiempo para mantener todo privado. Pídele ${org ? `a ${org}` : 'al organizador'} uno nuevo.`
    : opts.reason === 'used'
      ? `Each link works once so your page stays private. Ask ${org ?? 'your organizer'} for a new one.`
      : `Links expire after a little while to keep things private. Ask ${org ?? 'your organizer'} for a new one.`;
  const btnLabel = isEs
    ? org
      ? `Pedirle un enlace nuevo a ${org}`
      : 'Pedir un enlace nuevo'
    : org
      ? `Ask ${org} for a new link`
      : 'Request a new link';
  const subNote = isEs ? `Lo estás pidiendo como ${short}.` : `You're asking as ${short}.`;

  return renderDocument({
    appTitle: config.appTitle,
    content: `<div class="centered">
      <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${eyebrow}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
      ${HOLIDAY_GARLAND_SVG}
      ${DECORATIVE_TAG_SVG}
      <h1>${title}</h1>
      <p class="lead-body">${body}</p>
      <form method="post" action="/auth/request-relink">
        <input type="hidden" name="token" value="${escapeHtml(opts.rawToken)}">
        <button type="submit" class="btn btn-primary">${btnLabel}</button>
      </form>
      <p class="small sub-note">${subNote}</p>
    </div>`,
  });
}

/** Re-link confirmation (`POST /auth/request-relink`) */
export function renderRelinkRequested(
  alreadyRequested: boolean,
  config: AppConfig = DEFAULT_APP_CONFIG
): string {
  const org = config.organizerName ? escapeHtml(config.organizerName) : null;
  const title = alreadyRequested
    ? org
      ? `${org} already has your request.`
      : 'Your organizer already has your request.'
    : org
      ? `${org} will send you a new link.`
      : 'Your organizer will send you a new link.';
  const body = alreadyRequested
    ? 'A fresh link will be sent soon. Nothing else to do here.'
    : 'Nothing else to do here. You can close this page.';

  return renderDocument({
    appTitle: config.appTitle,
    content: `<div class="centered">
      <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${escapeHtml(config.appTitle)}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
      ${HOLIDAY_GARLAND_SVG}
      ${DECORATIVE_TAG_SVG}
      <h1>${title}</h1>
      <p class="lead-body">${body}</p>
    </div>`,
  });
}

/** Switch person explainer (`/switch`) */
export function renderSwitchPage(
  memberName: string,
  config: AppConfig = DEFAULT_APP_CONFIG
): string {
  const short = escapeHtml(firstName(memberName));
  const org = config.organizerName ? escapeHtml(config.organizerName) : 'your organizer';
  return renderDocument({
    appTitle: config.appTitle,
    content: `${renderMemberHeader(memberName, { href: '/me', label: 'Back to my page' }, config.appTitle)}
    <h1>Switching to someone else</h1>
    <p class="mt-3">To open another person's page on this device, tap their private link from ${org}.</p>
    <p>If they don't have an unused link handy, ask ${org} for a fresh one.</p>
    <div class="stack mt-5">
      <form method="post" action="/auth/logout">
        <button type="submit" class="btn btn-danger">Log out ${short}</button>
      </form>
      <p class="small"><a href="/me">Stay signed in as ${short}</a></p>
    </div>`,
  });
}

const LOCK_ICON_SVG = `<svg class="meta-icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>
  <path d="M8 11 V7 A4 4 0 0 1 16 7 V11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
</svg>`;

function formatUrlHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Link';
  }
}

function renderTopPickBadge(isEs: boolean): string {
  return `<span class="top-pick-badge">★ ${isEs ? 'Lo quiero mucho' : 'Really want'}</span>`;
}

function renderOwnerItemRow(item: WishlistItemOwnerView, isEs: boolean): string {
  const idEsc = escapeHtml(item.id);
  const titleEsc = escapeHtml(item.title);
  const urlEsc = escapeHtml(item.url);
  const notesEsc = escapeHtml(item.notes);
  const topPick = Boolean(item.is_top_pick);
  const linkBadge = item.url
    ? `<a class="item-link" href="${urlEsc}" target="_blank" rel="noopener noreferrer">${escapeHtml(formatUrlHost(item.url))} ↗</a>`
    : '';
  const notesHtml = item.notes
    ? `<p class="item-notes">${renderTextWithLinksHtml(item.notes)}</p>`
    : '';

  return `<li class="wishlist-item${topPick ? ' is-top-pick' : ''}" data-item-id="${idEsc}" data-top-pick="${topPick ? '1' : '0'}" data-sort-order="${item.sort_order}">
    <div class="wishlist-item-display">
      <div class="wishlist-item-main">
        <div class="wishlist-item-title-row">
          <span class="item-title">${titleEsc}</span>
          ${linkBadge}
        </div>
        ${notesHtml}
      </div>
      <div class="wishlist-item-actions">
        <form method="post" action="/me/wishlist/items/${idEsc}/top-pick" class="inline-form item-star-form">
          <button type="submit" class="star-toggle${topPick ? ' active' : ''}" aria-pressed="${topPick ? 'true' : 'false'}">${topPick ? '★' : '☆'} <span>${isEs ? 'Lo quiero mucho' : 'Really want'}</span></button>
        </form>
        <button type="button" class="btn-text small-action item-edit-toggle">${isEs ? 'Editar' : 'Edit'}</button>
        <form method="post" action="/me/wishlist/items/${idEsc}/delete" class="inline-form item-delete-form">
          <button type="submit" class="btn-text danger small-action">${isEs ? 'Quitar' : 'Remove'}</button>
        </form>
      </div>
    </div>
    <form method="post" action="/me/wishlist/items/${idEsc}/edit" class="item-edit-form mt-3" hidden>
      <div class="field">
        <label for="edit-title-${idEsc}">${isEs ? 'Idea de regalo' : 'Gift idea'}</label>
        <input id="edit-title-${idEsc}" type="text" name="title" value="${titleEsc}" maxlength="240" required>
      </div>
      <div class="field mt-3">
        <label for="edit-url-${idEsc}">${isEs ? 'Enlace (opcional)' : 'Link (optional)'}</label>
        <input id="edit-url-${idEsc}" type="url" name="url" value="${urlEsc}" maxlength="500" placeholder="https://…">
      </div>
      <div class="field mt-3">
        <label for="edit-notes-${idEsc}">${isEs ? 'Detalle o talla (opcional)' : 'Note or size (optional)'}</label>
        <input id="edit-notes-${idEsc}" type="text" name="notes" value="${notesEsc}" maxlength="400" placeholder="${isEs ? 'Color, talla, tienda…' : 'Color, size, store…'}">
      </div>
      <input type="hidden" name="is_top_pick_present" value="1">
      <label class="check-field mt-2">
        <input type="checkbox" name="is_top_pick" value="1"${topPick ? ' checked' : ''}>
        <span>★ ${isEs ? 'Lo quiero mucho (mostrar arriba)' : 'Really want (pin to top)'}</span>
      </label>
      <div class="card-actions mt-3">
        <button type="submit" class="btn btn-secondary btn-compact">${isEs ? 'Guardar' : 'Save'}</button>
        <button type="button" class="btn-text small-action item-edit-cancel">${isEs ? 'Cancelar' : 'Cancel'}</button>
      </div>
    </form>
  </li>`;
}

function renderShopperItemRow(
  item: WishlistItemShopperView,
  targetMemberId: string,
  isEs: boolean,
  returnTo: string
): string {
  const idEsc = escapeHtml(item.id);
  const memberEsc = escapeHtml(targetMemberId);
  const returnEsc = escapeHtml(returnTo);
  const isClaimed = item.claim_state !== 'available';
  const topPick = Boolean(item.is_top_pick);

  const topPickBadge = topPick ? renderTopPickBadge(isEs) : '';
  const linkBadge = item.url
    ? `<a class="item-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(formatUrlHost(item.url))} ↗</a>`
    : '';
  const notesHtml = item.notes
    ? `<p class="item-notes">${renderTextWithLinksHtml(item.notes)}</p>`
    : '';

  let claimControls: string;
  if (item.claim_state === 'available') {
    claimControls = `<form method="post" action="/wishlists/${memberEsc}/items/${idEsc}/claim" class="inline-form item-claim-form" data-action="claim" data-item-id="${idEsc}">
      <input type="hidden" name="return_to" value="${returnEsc}">
      <button type="submit" class="btn btn-secondary btn-compact">${isEs ? 'Lo tengo' : 'I got this'}</button>
    </form>`;
  } else if (item.claim_state === 'claimed_by_me') {
    claimControls = `<span class="claim-badge mine">${isEs ? 'Ya lo apartaste' : 'You got this'}</span>
    <form method="post" action="/wishlists/${memberEsc}/items/${idEsc}/unclaim" class="inline-form item-claim-form" data-action="unclaim" data-item-id="${idEsc}">
      <input type="hidden" name="return_to" value="${returnEsc}">
      <button type="submit" class="btn-text small-action">${isEs ? 'Deshacer' : 'Undo'}</button>
    </form>`;
  } else {
    claimControls = `<span class="claim-badge taken">${isEs ? 'Ya apartado' : 'Already claimed'}</span>`;
  }

  return `<li class="wishlist-item${topPick ? ' is-top-pick' : ''}${isClaimed ? ' is-claimed' : ''}" data-item-id="${idEsc}" data-claim-state="${item.claim_state}">
    <div class="wishlist-item-display">
      <div class="wishlist-item-main">
        <div class="wishlist-item-title-row">
          <span class="item-title">${escapeHtml(item.title)}</span>
          ${topPickBadge}
          ${linkBadge}
        </div>
        ${notesHtml}
      </div>
      <div class="item-claim-wrap">
        ${claimControls}
      </div>
    </div>
  </li>`;
}

function scoreTierLabel(tier: WishlistQualityScore['tier'], isEs: boolean): string {
  if (isEs) {
    if (tier === 'great') return 'Excelente';
    if (tier === 'good') return 'Bien';
    if (tier === 'needs_work') return 'Puede mejorar';
    return 'Necesita detalle';
  }
  if (tier === 'great') return 'Great';
  if (tier === 'good') return 'Good';
  if (tier === 'needs_work') return 'Needs detail';
  return 'Tough to shop';
}

function renderQualityScoreCard(
  score: WishlistQualityScore | null | undefined,
  isStale: boolean,
  isEs: boolean,
  hasContent: boolean
): string {
  const privacyPill = `<span class="score-privacy">${LOCK_ICON_SVG}<span>${isEs ? 'Solo tú puedes ver esto' : 'Only visible to you'}</span></span>`;

  let bodyHtml: string;
  if (score) {
    const tipsHtml =
      score.tips.length > 0
        ? `<ul class="score-tips">${score.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`
        : '';
    bodyHtml = `<div class="score-head">
      <span class="score-badge tier-${score.tier}">${score.overall_score}/100 · ${escapeHtml(scoreTierLabel(score.tier, isEs))}</span>
      ${isStale ? `<span class="small">${isEs ? 'Actualizando…' : 'Updating…'}</span>` : ''}
    </div>
    <p class="score-summary mt-3">${escapeHtml(score.summary)}</p>
    ${score.specificity_note ? `<p class="small"><strong>${isEs ? 'Detalle:' : 'Clarity:'}</strong> ${escapeHtml(score.specificity_note)}</p>` : ''}
    ${score.budget_note ? `<p class="small"><strong>${isEs ? 'Presupuesto:' : 'Budget fit:'}</strong> ${escapeHtml(score.budget_note)}</p>` : ''}
    ${tipsHtml}`;
  } else {
    bodyHtml = `<p class="small mt-3">${isEs ? 'Calculando qué tan fácil es comprar con tu lista…' : 'Checking how easy it is for your Santa to shop from your list…'}</p>`;
  }

  return `<section id="wishlist-score-card" class="stationery-card score-card mt-4" data-lang="${isEs ? 'es' : 'en'}" data-score-stale="${isStale ? '1' : '0'}" data-has-content="${hasContent ? '1' : '0'}"${hasContent ? '' : ' hidden'}>
    <div class="score-top-row">
      <div>
        ${privacyPill}
        <h2 class="mt-2">${isEs ? 'Calidad de tu lista' : 'Wishlist checkup'}</h2>
      </div>
      <div class="score-actions">
        <button type="button" id="refresh-score-btn" class="btn-text small-action">${isEs ? 'Actualizar' : 'Refresh'}</button>
        <noscript>
          <form method="post" action="/me/wishlist-score" class="inline-form">
            <button type="submit" class="btn-text small-action">${isEs ? 'Revisar' : 'Check'}</button>
          </form>
        </noscript>
      </div>
    </div>
    <div id="score-card-body">${bodyHtml}</div>
  </section>`;
}

/** Person home page (`/me`) */
export function renderPersonPage(opts: {
  memberName: string;
  settings: SettingsRow;
  drawn: boolean;
  wishlistText: string;
  notesText: string;
  wishlistUpdatedAt: string | null;
  wishlistItems?: WishlistItemOwnerView[];
  qualityScore?: WishlistQualityScore | null;
  scoreStale?: boolean;
  flash?: string;
  error?: string;
  onboardingCompleted?: boolean;
  lang?: OnboardingLang;
  config?: AppConfig;
  /** Only populated on explicit no-JS POST /me/reveal — NEVER on initial GET /me */
  revealedRecipient?: {
    id?: string;
    name: string;
    wishlist_text: string;
    notes_text: string;
    items?: WishlistItemShopperView[];
  } | null;
}): string {
  const config = opts.config ?? DEFAULT_APP_CONFIG;
  const org = config.organizerName ? escapeHtml(config.organizerName) : null;
  const short = escapeHtml(firstName(opts.memberName));
  const lang: OnboardingLang = opts.lang === 'es' ? 'es' : 'en';
  const isEs = lang === 'es';
  const seasonLabel = escapeHtml(opts.settings.season_label || 'Secret Santa 2026');
  const wishlistItems = opts.wishlistItems ?? [];

  const metaPills: string[] = [];
  if (opts.settings.budget_text.trim()) {
    const budgetText = escapeHtml(opts.settings.budget_text.trim());
    metaPills.push(
      `<span class="meta-pill">${GIFT_ICON_SVG}<span>${isEs ? `Presupuesto: ${budgetText}.` : `Gifts are ${budgetText}.`}</span></span>`
    );
  }
  if (opts.settings.exchange_date.trim()) {
    const dateText = escapeHtml(formatDateLong(opts.settings.exchange_date));
    metaPills.push(
      `<span class="meta-pill">${CALENDAR_ICON_SVG}<span>${isEs ? `Abrimos los regalos el ${dateText}.` : `We open them on ${dateText}.`}</span></span>`
    );
  }
  const contextHtml = metaPills.length
    ? `<div class="meta-strip">${metaPills.join('')}</div>`
    : '';

  const flashHtml = opts.error
    ? `<div class="flash error-flash" role="alert">${escapeHtml(opts.error)}</div>`
    : opts.flash
      ? `<div class="flash" role="status">${escapeHtml(opts.flash)}</div>`
      : '';

  let matchAreaHtml: string;
  if (!opts.drawn) {
    matchAreaHtml = `<section class="info info-holiday mt-4" aria-label="${isEs ? 'Estado del sorteo' : 'Gift draw status'}">
      ${HOLIDAY_GARLAND_SVG}
      <p class="strong">${isEs ? 'Todavía no se hace el sorteo.' : "Names haven't been drawn yet."}</p>
      <p>${isEs ? `${org ?? 'El organizador'} hará el sorteo pronto. Tu lista de deseos ayuda a tu Santa.` : `${org ?? 'Your organizer'} will run the draw soon. Your wishlist still helps your Santa.`}</p>
    </section>`;
  } else if (opts.revealedRecipient) {
    // No-JS explicit POST /me/reveal view
    const recName = escapeHtml(opts.revealedRecipient.name);
    const recId = opts.revealedRecipient.id ? escapeHtml(opts.revealedRecipient.id) : '';
    const recItems = opts.revealedRecipient.items ?? [];
    const hasWish = recItems.length > 0 || opts.revealedRecipient.wishlist_text.trim().length > 0;
    const hasNotes = opts.revealedRecipient.notes_text.trim().length > 0;

    let wishBodyHtml = '';
    if (recItems.length > 0 && recId) {
      wishBodyHtml = `<ul class="wishlist-list mt-3">${recItems
        .map((item) => renderShopperItemRow(item, opts.revealedRecipient!.id!, isEs, '/me'))
        .join('')}</ul>`;
    } else if (opts.revealedRecipient.wishlist_text.trim()) {
      wishBodyHtml = `<p class="recipient-text mt-3">${renderTextWithLinksHtml(opts.revealedRecipient.wishlist_text)}</p>`;
    }

    const fullListLink = recId
      ? `<p class="mt-4"><a href="/wishlists/${recId}" class="btn btn-secondary btn-auto">${isEs ? `Ver lista completa de ${escapeHtml(firstName(opts.revealedRecipient.name))}` : `Open ${escapeHtml(firstName(opts.revealedRecipient.name))}'s full list`}</a></p>`
      : '';

    const recBody =
      !hasWish && !hasNotes
        ? `<p class="empty mt-3">${isEs ? `${recName} todavía no ha escrito nada. Vuelve a revisar en unos días.` : `${recName} hasn't written anything yet. Check back in a few days.`}</p>${fullListLink}`
        : `${wishBodyHtml}
           ${hasNotes ? `<h2 class="mt-4">${isEs ? `Sobre ${recName}` : `About ${recName}`}</h2><p class="recipient-text mt-3">${renderTextWithLinksHtml(opts.revealedRecipient.notes_text)}</p>` : ''}
           ${fullListLink}`;

    matchAreaHtml = `<section class="tag-wrap" aria-label="${isEs ? 'A quién te tocó regalar' : "Who you're giving to"}">
      <div class="tag-static-open">
        <span class="hole" aria-hidden="true"></span>
        ${TAG_TWINE_SVG}
        <span class="tag-flourish" aria-hidden="true"><span class="flourish-line"></span>${STAR_8_SVG}<span class="flourish-line"></span></span>
        <span class="lead">${isEs ? 'Te tocó regalar a' : "You're giving to"}</span>
        <span class="name">${recName}</span>
        <a href="/me" class="btn-text hide-action">${isEs ? 'Esconder' : 'Hide'}</a>
      </div>
      <div class="recipient-box">
        <h2>${isEs ? `Lista de deseos de ${recName}` : `${recName}'s wishlist`}</h2>
        ${recBody}
      </div>
    </section>`;
  } else {
    // Default post-draw hidden gift tag — recipient name is NOT in HTML
    matchAreaHtml = `<section class="tag-wrap" aria-label="${isEs ? 'A quién te tocó regalar' : "Who you're giving to"}">
      <div id="gift-tag" class="tag" data-open="false" data-lang="${lang}">
        <form id="tag-reveal-form" method="post" action="/me/reveal" class="face front">
          <button type="submit" id="tag-reveal-btn" class="reveal" aria-expanded="false" aria-controls="match">
            <span class="wax-seal" aria-hidden="true">${STAR_8_SVG}</span>
            <span class="prompt">${isEs ? 'Toca para ver a quién te tocó regalar' : "Tap to see who you're giving to"}</span>
            <span class="note">${isEs ? 'Solo tú puedes verlo. Después puedes volver a esconderlo.' : 'Only you can see it. You can hide it again after.'}</span>
          </button>
        </form>
        <div class="face back" id="match">
          <span class="tag-flourish" aria-hidden="true"><span class="flourish-line"></span>${STAR_8_SVG}<span class="flourish-line"></span></span>
          <span class="lead">${isEs ? 'Te tocó regalar a' : "You're giving to"}</span>
          <span class="name" id="tag-recipient-name"></span>
          <button type="button" id="tag-hide-btn" class="btn-text hide">${isEs ? 'Esconder' : 'Hide'}</button>
        </div>
        <span class="hole" aria-hidden="true"></span>
        ${TAG_TWINE_SVG}
      </div>
      <div id="reveal-live" class="visually-hidden" aria-live="polite"></div>
      <div id="recipient-box" class="recipient-box" hidden></div>
    </section>`;
  }

  const savedLabel = opts.wishlistUpdatedAt
    ? isEs
      ? `Guardado ${escapeHtml(formatDateLong(opts.wishlistUpdatedAt))}.`
      : `Saved ${escapeHtml(formatDateLong(opts.wishlistUpdatedAt))}.`
    : '';

  const hasWishlist = Boolean(wishlistItems.length > 0 || opts.wishlistText.trim() || opts.notesText.trim());

  const itemsListHtml =
    wishlistItems.length > 0
      ? wishlistItems.map((item) => renderOwnerItemRow(item, isEs)).join('')
      : `<li class="wishlist-empty-item empty">${isEs ? 'Todavía no agregas ideas individuales.' : 'No wishlist items added yet.'}</li>`;

  const wishlistEditorCard = `<div class="stationery-card${hasWishlist ? ' mt-4' : ''}">
        <h2>${isEs ? 'Tu lista de deseos' : 'Your wishlist'}</h2>
        <p class="help mt-2">${isEs ? 'Cada idea aparece como un artículo separado para que cualquiera pueda apartarlo en secreto sin que tú lo veas.' : 'Each wish is its own item so shoppers can secretly cross off what they buy without spoiling you.'}</p>

        <ul id="my-wishlist-items" class="wishlist-list mt-3" data-lang="${lang}">
          ${itemsListHtml}
        </ul>

        <form id="add-item-form" method="post" action="/me/wishlist/items" class="add-item-box mt-4" data-lang="${lang}">
          <div class="field">
            <label for="new-item-title">${isEs ? 'Agregar una idea' : 'Add a gift idea'}</label>
            <input id="new-item-title" type="text" name="title" maxlength="240" placeholder="${isEs ? 'Ej. Calcetines de lana merino, libro de cocina…' : 'e.g. Merino wool socks, pour-over coffee kettle…'}" required>
          </div>
          <div class="admin-grid two mt-3">
            <div class="field">
              <label for="new-item-url">${isEs ? 'Enlace (opcional)' : 'Link (optional)'}</label>
              <input id="new-item-url" type="url" name="url" maxlength="500" placeholder="https://…">
            </div>
            <div class="field">
              <label for="new-item-notes">${isEs ? 'Detalle o talla (opcional)' : 'Note or size (optional)'}</label>
              <input id="new-item-notes" type="text" name="notes" maxlength="400" placeholder="${isEs ? 'Color, talla, tienda…' : 'Color, size, store…'}">
            </div>
          </div>
          <label class="check-field mt-2">
            <input id="new-item-top-pick" type="checkbox" name="is_top_pick" value="1">
            <span>★ ${isEs ? 'Lo quiero mucho (mostrar arriba)' : 'Really want (pin to top)'}</span>
          </label>
          <p id="add-item-error" class="field-error" role="alert" hidden></p>
          <div class="mt-3">
            <button type="submit" id="add-item-btn" class="btn btn-secondary btn-auto">${isEs ? 'Agregar a mi lista' : 'Add to my wishlist'}</button>
          </div>
        </form>

        <form id="wishlist-form" method="post" action="/me/wishlist" data-lang="${lang}" class="mt-5">
          <div class="field">
            <label for="notes-text">${isEs ? 'Sobre ti' : 'About you'}</label>
            <p class="help">${isEs ? 'Tallas, colores favoritos, pasatiempos o cosas que prefieras evitar.' : 'Sizes, favorite colors, hobbies, or things you would rather skip.'}</p>
            <textarea id="notes-text" name="notes_text" class="short" placeholder="${isEs ? 'Talla M, le encanta cocinar, nada de velas aromáticas…' : 'Medium shirts, loves cooking, no scented candles…'}">${escapeHtml(opts.notesText)}</textarea>
          </div>

          <p id="wishlist-error" class="field-error" role="alert" hidden></p>

          <div class="mt-4">
            <button type="submit" id="wishlist-save-btn" class="btn btn-secondary">${isEs ? 'Guardar mi lista' : 'Save my wishlist'}</button>
          </div>

          <p id="wishlist-saved-note" class="small mt-3"${savedLabel ? '' : ' hidden'}>${savedLabel}</p>
        </form>
      </div>`;

  const scoreCardHtml = renderQualityScoreCard(
    opts.qualityScore,
    Boolean(opts.scoreStale),
    isEs,
    hasWishlist
  );

  const browseCalloutHtml = `<div class="stationery-card browse-callout mt-4">
      <div class="browse-callout-row">
        <div>
          <h2>${isEs ? 'Listas de deseos de todos' : "Everyone's wishlists"}</h2>
          <p class="small">${isEs ? 'Ve lo que todos pidieron y marca lo que ya compraste para no repetir regalos.' : "See everyone's wishes and cross off what you buy so nobody gets duplicates."}</p>
        </div>
        <a href="/wishlists" class="btn btn-secondary btn-auto">${isEs ? 'Ver listas' : 'Browse lists'}</a>
      </div>
    </div>`;

  const wishlistSectionHtml = hasWishlist
    ? `<div class="helper-callout helper-callout-primary">
        ${LANTERN_ICON_SVG}
        <div class="helper-callout-body">
          <p><strong>${isEs ? '¿Quieres agregar o actualizar ideas?' : 'Want to add or update ideas?'}</strong> ${isEs ? 'Platica o escribe 5 preguntas rápidas cuando quieras.' : 'Talk or type through 5 quick questions anytime.'}</p>
          <a href="/me/onboarding" id="primary-onboarding-cta" class="btn btn-primary mt-3">${isEs ? 'Platicar o escribir con el ayudante' : 'Talk or type with Holiday Helper'}</a>
        </div>
      </div>
      ${scoreCardHtml}
      ${wishlistEditorCard}`
    : `<div class="stationery-card onboarding-promo">
        <div class="eyebrow eyebrow-left"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${isEs ? 'Ayudante Navideño' : 'Holiday Gift Helper'}</span></div>
        <h2>${isEs ? 'Arma tu lista en 2 minutos' : 'Build your wishlist in 2 minutes'}</h2>
        <p class="lead-body mt-2">${isEs ? 'Platica o escribe 5 preguntas rápidas y organizamos tus ideas para tu Santa.' : "Talk or type through 5 quick questions — we'll organize your ideas neatly for your Santa."}</p>
        <a href="/me/onboarding" id="primary-onboarding-cta" class="btn btn-primary mt-4">${isEs ? 'Hablar o escribir mi lista' : 'Talk or type my wishlist'}</a>
      </div>
      ${scoreCardHtml}
      <details class="manual-wishlist-disclosure mt-4">
        <summary>${isEs ? 'O escribir mi lista manualmente' : 'Or type my wishlist manually'}</summary>
        <div class="mt-3">${wishlistEditorCard}</div>
      </details>`;

  return renderDocument({
    appTitle: config.appTitle,
    content: `${renderMemberHeader(opts.memberName, undefined, config.appTitle, { lang, activeNav: 'me' })}
    ${flashHtml}
    <div class="greeting-block">
      <div class="eyebrow eyebrow-left"><span>${seasonLabel}</span></div>
      <h1>${isEs ? `¡Hola, ${short}!` : `Hi, ${short}.`}</h1>
      ${contextHtml}
    </div>

    ${matchAreaHtml}
    ${browseCalloutHtml}

    <section class="section">
      ${wishlistSectionHtml}
    </section>

    <footer class="footer-line">
      ${isEs ? `Sesión iniciada como ${short}` : `Signed in as ${short}`} · <a href="/switch">${isEs ? 'Cambiar' : 'Switch'}</a> /
      <form method="post" action="/auth/logout" class="inline-form">
        <button type="submit" class="inline-link-btn">${isEs ? 'Cerrar sesión' : 'Log out'}</button>
      </form>
    </footer>`,
  });
}

/** Shared directory of everyone's wishlists (`/wishlists`) */
export function renderWishlistsDirectoryPage(opts: {
  memberName: string;
  entries: WishlistDirectoryEntry[];
  lang: OnboardingLang;
  config?: AppConfig;
}): string {
  const config = opts.config ?? DEFAULT_APP_CONFIG;
  const isEs = opts.lang === 'es';

  const cardsHtml =
    opts.entries.length === 0
      ? `<p class="empty">${isEs ? 'Todavía no hay participantes.' : 'No participants yet.'}</p>`
      : `<div class="wishlist-dir-grid mt-4">${opts.entries
          .map((entry) => {
            const nameEsc = escapeHtml(entry.name);
            const youBadge = entry.is_me
              ? `<span class="dir-you-pill">${isEs ? 'Tú' : 'You'}</span>`
              : '';
            const countText =
              entry.item_count === 0
                ? isEs
                  ? 'Sin artículos aún'
                  : 'No items yet'
                : isEs
                  ? `${entry.item_count} ${entry.item_count === 1 ? 'idea' : 'ideas'}`
                  : `${entry.item_count} ${entry.item_count === 1 ? 'item' : 'items'}`;

            // Never expose available_count for the viewer's own list
            let openPill = '';
            if (!entry.is_me && entry.item_count > 0 && entry.available_count !== null) {
              openPill =
                entry.available_count === 0
                  ? `<span class="status-pill wait">${isEs ? 'Todo apartado' : 'All claimed'}</span>`
                  : `<span class="status-pill ok">${isEs ? `${entry.available_count} disponibles` : `${entry.available_count} open`}</span>`;
            } else if (entry.is_me) {
              openPill = `<span class="status-pill wait">${isEs ? 'Tu lista' : 'Edit on My page'}</span>`;
            }

            return `<a class="dir-card" href="/wishlists/${escapeHtml(entry.id)}">
              <div class="dir-card-top">
                <strong>${nameEsc}</strong>
                ${youBadge}
              </div>
              <div class="dir-card-meta">
                <span class="small">${escapeHtml(countText)}</span>
                ${openPill}
              </div>
            </a>`;
          })
          .join('')}</div>`;

  return renderDocument({
    appTitle: config.appTitle,
    content: `${renderMemberHeader(opts.memberName, undefined, config.appTitle, { lang: opts.lang, activeNav: 'wishlists' })}
    <div class="greeting-block">
      <div class="eyebrow eyebrow-left"><span>${escapeHtml(isEs ? config.appTitleEs : config.appTitle)}</span></div>
      <h1>${isEs ? 'Listas de deseos de todos' : "Everyone's wishlists"}</h1>
      <p class="lead-body mt-2">${isEs ? 'Toca un nombre para ver sus ideas y apartar lo que ya compraste. El dueño de la lista nunca ve qué está apartado.' : "Tap anyone's name to see what they're wishing for and cross off gifts you buy so nobody gets duplicates."}</p>
    </div>
    ${cardsHtml}`,
  });
}

/** Single member's wishlist view (`/wishlists/:memberId`) */
export function renderMemberWishlistPage(opts: {
  viewerName: string;
  targetName: string;
  targetMemberId: string;
  isMe: boolean;
  notesText: string;
  updatedAt: string | null;
  ownerItems?: WishlistItemOwnerView[];
  shopperItems?: WishlistItemShopperView[];
  lang: OnboardingLang;
  flash?: string;
  config?: AppConfig;
}): string {
  const config = opts.config ?? DEFAULT_APP_CONFIG;
  const isEs = opts.lang === 'es';
  const targetShort = escapeHtml(firstName(opts.targetName));
  const targetFull = escapeHtml(opts.targetName);
  const flashHtml = opts.flash ? `<div class="flash" role="status">${escapeHtml(opts.flash)}</div>` : '';

  let itemsHtml: string;
  let infoBanner: string;

  if (opts.isMe) {
    const items = opts.ownerItems ?? [];
    infoBanner = `<div class="info mt-3">
      <p>${isEs ? 'Así ven tu lista los demás. Lo que otros aparten siempre permanece oculto para ti.' : 'This is how others see your list. Anything people cross off stays completely hidden from you.'}</p>
      <p class="mt-3"><a href="/me" class="btn btn-primary btn-auto">${isEs ? 'Editar mi lista' : 'Edit my wishlist'}</a></p>
    </div>`;
    itemsHtml =
      items.length === 0
        ? `<p class="empty mt-4">${isEs ? 'Todavía no has agregado artículos a tu lista.' : "You haven't added any wishlist items yet."}</p>`
        : `<ul class="wishlist-list mt-4">${items
            .map((item) => {
              const topPick = Boolean(item.is_top_pick);
              const topPickBadge = topPick ? renderTopPickBadge(isEs) : '';
              const linkBadge = item.url
                ? `<a class="item-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(formatUrlHost(item.url))} ↗</a>`
                : '';
              const notesHtml = item.notes
                ? `<p class="item-notes">${renderTextWithLinksHtml(item.notes)}</p>`
                : '';
              return `<li class="wishlist-item${topPick ? ' is-top-pick' : ''}">
                <div class="wishlist-item-display">
                  <div class="wishlist-item-main">
                    <div class="wishlist-item-title-row">
                      <span class="item-title">${escapeHtml(item.title)}</span>
                      ${topPickBadge}
                      ${linkBadge}
                    </div>
                    ${notesHtml}
                  </div>
                </div>
              </li>`;
            })
            .join('')}</ul>`;
  } else {
    const items = opts.shopperItems ?? [];
    infoBanner = `<div class="info mt-3">
      <p>${isEs ? `Marca lo que ya compraste para que no se repitan regalos. ${targetShort} nunca verá lo que está apartado, y los demás solo ven que ya está tomado.` : `Cross off gifts you've bought so nobody buys duplicates. ${targetShort} can't see what's crossed off — and other shoppers only see that an item is taken, not who bought it.`}</p>
    </div>`;
    itemsHtml =
      items.length === 0
        ? `<p class="empty mt-4">${isEs ? `${targetFull} todavía no ha agregado ideas.` : `${targetFull} hasn't added any items yet.`}</p>`
        : `<ul class="wishlist-list mt-4" data-shopper-list="1" data-lang="${opts.lang}">${items
            .map((item) =>
              renderShopperItemRow(
                item,
                opts.targetMemberId,
                isEs,
                `/wishlists/${opts.targetMemberId}`
              )
            )
            .join('')}</ul>`;
  }

  const notesCard = opts.notesText.trim()
    ? `<section class="stationery-card mt-4">
        <h2>${isEs ? `Sobre ${targetShort}` : `About ${targetShort}`}</h2>
        <p class="recipient-text mt-3">${renderTextWithLinksHtml(opts.notesText)}</p>
      </section>`
    : '';

  return renderDocument({
    appTitle: config.appTitle,
    toast: opts.flash,
    content: `${renderMemberHeader(opts.viewerName, undefined, config.appTitle, { lang: opts.lang, activeNav: 'wishlists' })}
    ${flashHtml}
    <p class="mt-2"><a href="/wishlists" class="btn-text small-action">${isEs ? '← Todas las listas' : "← Everyone's wishlists"}</a></p>
    <div class="greeting-block mt-2">
      <h1>${isEs ? `Lista de deseos de ${targetFull}` : `${targetFull}'s wishlist`}</h1>
      ${opts.updatedAt ? `<p class="small">${isEs ? 'Actualizada ' : 'Updated '}${escapeHtml(formatDateLong(opts.updatedAt))}</p>` : ''}
    </div>
    ${infoBanner}
    <section class="stationery-card mt-4">
      <h2>${isEs ? 'Ideas de regalo' : 'Wishlist items'}</h2>
      ${itemsHtml}
    </section>
    ${notesCard}`,
  });
}

/** Interview chat page (`/me/interview`) */
export function renderInterviewPage(opts: {
  memberName: string;
  transcript: ChatTurn[];
  config?: AppConfig;
}): string {
  const config = opts.config ?? DEFAULT_APP_CONFIG;
  const bubblesHtml = opts.transcript
    .map((turn) => {
      const cls = turn.role === 'me' ? 'bubble me' : 'bubble helper';
      return `<div class="${cls}">${escapeHtml(turn.text)}</div>`;
    })
    .join('\n');

  return renderDocument({
    appTitle: config.appTitle,
    pageClass: 'chat-page',
    content: `${renderMemberHeader(opts.memberName, { href: '/me', label: 'Back to my page' }, config.appTitle)}
    <div class="chat-intro">
      <div class="eyebrow eyebrow-left"><span>Holiday Wishlist</span></div>
      <h1>Gift helper</h1>
    </div>
    <div class="info">
      <p class="small">Answers go straight into your wishlist. You can edit anything later.</p>
    </div>

    <div id="chat-log" class="chat-log mt-3" aria-live="polite">
      ${bubblesHtml}
    </div>

    <div class="composer-wrap">
      <form id="chat-form" class="composer" method="post" action="/me/interview">
        <label for="chat-input" class="visually-hidden">Your answer</label>
        <input id="chat-input" type="text" name="message" placeholder="Type your answer…" autocomplete="off" maxlength="1000" required>
        <button type="submit" id="chat-send-btn" class="btn btn-primary">Send</button>
      </form>
      <div class="mt-3">
        <a href="/me?msg=chat_done" class="btn-text small-action">I'm done</a>
      </div>
    </div>`,
  });
}

const MIC_ICON_SVG = `<svg class="mic-icon" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/>
  <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
</svg>`;

/** Voice-first bilingual onboarding page (`/me/onboarding`) */
export function renderOnboardingPage(opts: {
  memberName: string;
  lang: OnboardingLang;
  isKid: boolean;
  answers: Record<string, string>;
  existingWishlist: string;
  existingNotes: string;
  voiceEnabled: boolean;
  budgetText: string;
  exchangeDate: string;
  config?: AppConfig;
}): string {
  const config = opts.config ?? DEFAULT_APP_CONFIG;
  const short = escapeHtml(firstName(opts.memberName));
  const isEs = opts.lang === 'es';
  const questions = getOnboardingQuestions(opts.lang, opts.isKid);
  const firstQuestion = questions[0];

  const metaParts: string[] = [];
  if (opts.budgetText.trim()) metaParts.push(escapeHtml(opts.budgetText.trim()));
  if (opts.exchangeDate.trim()) metaParts.push(escapeHtml(formatDateLong(opts.exchangeDate)));
  const metaLine = metaParts.length ? metaParts.join(' · ') : '';

  return renderDocument({
    appTitle: config.appTitle,
    content: `${renderMemberHeader(opts.memberName, { href: '/me', label: isEs ? 'Volver a mi página' : 'Back to my page' }, config.appTitle)}
    <div id="onboarding-app" class="onboarding-shell"
      data-member-first="${short}"
      data-lang="${opts.lang}"
      data-kid="${opts.isKid ? '1' : '0'}"
      data-voice-enabled="${opts.voiceEnabled ? '1' : '0'}"
      data-answers="${escapeHtml(JSON.stringify(opts.answers))}"
      data-existing-wishlist="${escapeHtml(opts.existingWishlist)}"
      data-existing-notes="${escapeHtml(opts.existingNotes)}">

      <div class="lang-row">
        <div class="lang-toggle" role="group" aria-label="Language">
          <button type="button" id="ob-lang-en" class="lang-btn${!isEs ? ' active' : ''}" data-set-lang="en">English</button>
          <button type="button" id="ob-lang-es" class="lang-btn${isEs ? ' active' : ''}" data-set-lang="es">Español (México)</button>
        </div>
      </div>

      <section id="ob-start-card" class="stationery-card onboarding-card centered-card">
        ${HOLIDAY_GARLAND_SVG}
        <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span id="ob-eyebrow">${isEs ? 'Intercambio Navideño' : 'Holiday Gift Helper'}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
        <h1 id="ob-welcome-title">${isEs ? `¡Hola, ${short}!` : `Hi, ${short}!`}</h1>
        <p id="ob-welcome-lead" class="lead-body mt-3">${
          isEs
            ? 'Vamos a armar tu lista de deseos con 5 preguntas rápidas, una a la vez. Puedes hablar o escribir en cualquier momento.'
            : "Let's build your wishlist with 5 quick questions, one at a time. Talk or type on any question — no rush."
        }</p>
        ${metaLine ? `<p class="small">${metaLine}</p>` : ''}
        <div class="onboarding-peers mt-5">
          ${
            opts.voiceEnabled
              ? `<button type="button" id="ob-start-voice" class="btn btn-primary">${isEs ? 'Empezar hablando' : 'Start talking'}</button>`
              : ''
          }
          <button type="button" id="ob-start-type" class="btn ${opts.voiceEnabled ? 'btn-secondary' : 'btn-primary'}">${
            isEs ? 'Prefiero escribir' : 'Type instead'
          }</button>
        </div>
        <p class="small mt-4"><a id="ob-skip-link" href="/me">${isEs ? 'Ir directo a mi página' : 'Go straight to my page'}</a></p>
      </section>

      <section id="ob-question-card" class="stationery-card onboarding-card" hidden>
        <div class="progress-row">
          <div id="ob-dots" class="progress-dots" aria-hidden="true">
            <span class="progress-dot active"></span>
            <span class="progress-dot"></span>
            <span class="progress-dot"></span>
            <span class="progress-dot"></span>
            <span class="progress-dot"></span>
          </div>
          <span id="ob-step-label" class="small">${isEs ? 'Pregunta 1 de 5' : 'Question 1 of 5'}</span>
        </div>

        <h1 id="ob-prompt" class="question-prompt mt-4">${escapeHtml(firstQuestion.prompt)}</h1>

        <div id="ob-voice-panel" class="voice-panel mt-5">
          <div class="voice-status-row">
            <span id="ob-voice-status" class="voice-status-pill" aria-live="polite">${isEs ? 'Conectando…' : 'Connecting…'}</span>
          </div>
          <div class="wax-mic-wrap">
            <button type="button" id="ob-mic-btn" class="wax-mic-btn" aria-label="${isEs ? 'Micrófono activo' : 'Voice active'}">
              ${MIC_ICON_SVG}
            </button>
          </div>
          <p id="ob-transcript" class="live-transcript" aria-live="polite"></p>
          <audio id="ob-remote-audio" playsinline autoplay></audio>
          <div class="card-actions mt-4">
            <button type="button" id="ob-back-btn" class="btn-text small-action" hidden>${isEs ? 'Atrás' : 'Back'}</button>
            <button type="button" id="ob-done-btn" class="btn btn-primary btn-auto">${isEs ? 'Listo' : 'Done'}</button>
            <button type="button" id="ob-bail-btn" class="btn btn-secondary btn-auto">${isEs ? 'Escribir esta' : 'Type this one'}</button>
            <button type="button" id="ob-skip-btn" class="btn-text small-action">${isEs ? 'Saltar' : 'Skip'}</button>
          </div>
        </div>

        <div id="ob-type-panel" class="type-panel mt-4" hidden>
          <p id="ob-type-note" class="small" hidden></p>
          <label for="ob-text-input" class="visually-hidden">${isEs ? 'Tu respuesta' : 'Your answer'}</label>
          <textarea id="ob-text-input" class="short" maxlength="1000" placeholder="${escapeHtml(firstQuestion.placeholder)}"></textarea>
          <div class="card-actions mt-4">
            <button type="button" id="ob-type-back-btn" class="btn-text small-action" hidden>${isEs ? 'Atrás' : 'Back'}</button>
            <button type="button" id="ob-type-next-btn" class="btn btn-primary btn-auto">${isEs ? 'Siguiente' : 'Next'}</button>
            <button type="button" id="ob-type-skip-btn" class="btn-text small-action">${isEs ? 'Saltar' : 'Skip'}</button>
            ${
              opts.voiceEnabled
                ? `<button type="button" id="ob-back-voice-btn" class="btn-text small-action">${isEs ? 'Volver a voz' : 'Switch back to voice'}</button>`
                : ''
            }
          </div>
        </div>
      </section>

      <section id="ob-review-card" class="stationery-card onboarding-card" hidden>
        <div class="eyebrow eyebrow-left"><span id="ob-review-eyebrow">${isEs ? 'Casi listo' : 'Almost done'}</span></div>
        <h1 id="ob-review-title">${isEs ? 'Tu lista de deseos' : 'Your wishlist'}</h1>
        <p id="ob-review-lead" class="small mt-3">${
          isEs
            ? 'Revísala y cámbiale lo que quieras antes de guardarla para tu Santa.'
            : 'Take a quick look and tweak anything before saving it for your Santa.'
        }</p>

        <div class="field mt-4">
          <label id="ob-review-wish-label">${isEs ? 'Ideas de regalo' : 'Wishlist ideas'}</label>
          <div id="ob-review-items-list" class="review-items-list"></div>
          <button type="button" id="ob-add-review-item-btn" class="btn btn-secondary btn-auto mt-3">${isEs ? '+ Agregar otra idea' : '+ Add another item'}</button>
          <textarea id="ob-review-wishlist" hidden></textarea>
        </div>

        <div class="field mt-4">
          <label id="ob-review-notes-label" for="ob-review-notes">${isEs ? 'Sobre ti (tallas, colores, evitar)' : 'About you (sizes, favorites, skip)'}</label>
          <textarea id="ob-review-notes" class="short"></textarea>
        </div>

        <p id="ob-review-error" class="field-error" role="alert" hidden></p>

        <div class="card-actions mt-5">
          <button type="button" id="ob-save-final-btn" class="btn btn-primary">${
            isEs ? 'Se ve bien — guardar mi lista' : 'Looks right — save my wishlist'
          }</button>
          <button type="button" id="ob-review-back-btn" class="btn-text small-action">${
            isEs ? 'Volver a las preguntas' : 'Back to questions'
          }</button>
          <button type="button" id="ob-restart-btn" class="btn-text small-action">${
            isEs ? 'Empezar de nuevo' : 'Start over'
          }</button>
        </div>
      </section>

      <noscript>
        <div class="info mt-4">
          <p><a href="/me/interview">Open the text gift helper</a> to answer questions without JavaScript.</p>
        </div>
      </noscript>
    </div>`,
  });
}
