import {
  escapeHtml,
  firstName,
  formatDevicePhrase,
  formatShortDate,
  formatShortDateTime,
} from '../http';
import type {
  ClaimEventView,
  ExclusionPair,
  MemberSummary,
  MintedLinkResult,
  RelinkRequestView,
  SettingsRow,
} from '../types';
import {
  DECORATIVE_TAG_SVG,
  HOLIDAY_GARLAND_SVG,
  STAR_8_SVG,
  renderAdminHeader,
  renderDocument,
} from './layout';

/** Admin token gate (`/admin` when signed out) */
export function renderAdminGate(error?: string, appTitle = 'Secret Santa'): string {
  const errHtml = error ? `<p class="field-error" role="alert">${escapeHtml(error)}</p>` : '';
  return renderDocument({
    bodyClass: 'admin',
    appTitle,
    content: `<div class="centered">
      <div class="eyebrow"><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span><span>${escapeHtml(appTitle)}</span><span class="eyebrow-star" aria-hidden="true">${STAR_8_SVG}</span></div>
      ${HOLIDAY_GARLAND_SVG}
      ${DECORATIVE_TAG_SVG}
      <h1>Admin</h1>
      <form method="post" action="/admin/login" class="gate-form">
        <div class="field">
          <label for="admin-password">Admin password</label>
          <input id="admin-password" type="password" name="password" autocomplete="current-password" required>
          ${errHtml}
        </div>
        <button type="submit" class="btn btn-primary mt-3">Sign in</button>
      </form>
    </div>`,
  });
}

/** Full Admin worksheet (`/admin`). NEVER displays matches, recipient IDs, or gift tags. */
export function renderAdminPage(opts: {
  settings: SettingsRow;
  members: MemberSummary[];
  assignmentCount: number;
  exclusions: ExclusionPair[];
  relinkRequests: RelinkRequestView[];
  claimEvents: ClaimEventView[];
  hasMemberSession: boolean;
  appTitle?: string;
  flash?: string;
  error?: string;
  drawError?: string;
  mintedLink?: MintedLinkResult | null;
}): string {
  const appTitle = opts.appTitle?.trim() || 'Secret Santa';
  const flashHtml = opts.error
    ? `<div class="flash error-flash" role="alert">${escapeHtml(opts.error)}</div>`
    : opts.flash
      ? `<div class="flash" role="status">${escapeHtml(opts.flash)}</div>`
      : '';

  const peopleRows =
    opts.members.length === 0
      ? `<p class="empty">No one added yet. Add participants below to get started.</p>`
      : `<ul class="rows">${opts.members
          .map((m) => {
            const statusPill = m.claimed_at
              ? `<span class="status-pill ok">Got in ${escapeHtml(formatShortDate(m.claimed_at))}</span>`
              : `<span class="status-pill wait">Not in yet</span>`;
            const wishlistPill = m.claimed_at
              ? m.has_wishlist
                ? `<span class="status-pill ok">Wishlist written</span>`
                : `<span class="status-pill wait">No wishlist yet</span>`
              : '';

            const mintedHere =
              opts.mintedLink && opts.mintedLink.member_id === m.id
                ? renderMintedLinkPanel(opts.mintedLink)
                : '';

            const devicesBlock =
              m.active_sessions_count > 0
                ? `<details class="inline-disclosure">
                     <summary>Devices (${m.active_sessions_count})</summary>
                     <div class="row-panel">
                       <p class="small">${escapeHtml(firstName(m.name))} is signed in on ${m.active_sessions_count} ${m.active_sessions_count === 1 ? 'device' : 'devices'}.</p>
                       <form method="post" action="/admin/members/${escapeHtml(m.id)}/revoke-sessions">
                         <button type="submit" class="btn-text danger small-action">Sign ${escapeHtml(firstName(m.name))} out everywhere</button>
                       </form>
                     </div>
                   </details>`
                : '';

            const editBlock = `<details class="inline-disclosure">
                <summary>Edit</summary>
                <div class="row-panel">
                  <form method="post" action="/admin/members/${escapeHtml(m.id)}/edit">
                    <div class="admin-grid three">
                      <div class="field">
                        <label for="edit-name-${escapeHtml(m.id)}">Name</label>
                        <input id="edit-name-${escapeHtml(m.id)}" type="text" name="name" value="${escapeHtml(m.name)}" required>
                      </div>
                      <div class="field">
                        <label for="edit-phone-${escapeHtml(m.id)}">Phone</label>
                        <input id="edit-phone-${escapeHtml(m.id)}" type="tel" name="phone" value="${escapeHtml(m.phone)}">
                      </div>
                      <div class="field">
                        <label for="edit-email-${escapeHtml(m.id)}">Email (optional)</label>
                        <input id="edit-email-${escapeHtml(m.id)}" type="email" name="email" value="${escapeHtml(m.email)}">
                      </div>
                    </div>
                    <div class="confirm-actions">
                      <button type="submit" class="btn btn-secondary btn-auto">Save person</button>
                    </div>
                  </form>
                  <form method="post" action="/admin/members/${escapeHtml(m.id)}/delete" class="mt-3">
                    <button type="submit" class="btn-text danger small-action">Remove ${escapeHtml(firstName(m.name))}</button>
                  </form>
                </div>
              </details>`;

            return `<li class="row">
              <div class="row-main">
                <strong>${escapeHtml(m.name)}</strong>
                <span class="row-sub">${statusPill}${wishlistPill}${m.phone ? ' (' + escapeHtml(m.phone) + ')' : ''}</span>
              </div>
              <div class="row-actions">
                <form method="post" action="/admin/members/${escapeHtml(m.id)}/mint" class="inline-form">
                  <input type="hidden" name="kind" value="${m.claimed_at ? 'relink' : 'invite'}">
                  <button type="submit" class="btn-text small-action">Send link</button>
                </form>
                ${devicesBlock}
                ${editBlock}
              </div>
              ${mintedHere}
            </li>`;
          })
          .join('')}</ul>`;

  const memberOptions = opts.members
    .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`)
    .join('');

  const exclusionsHtml =
    opts.exclusions.length === 0
      ? `<p class="empty">No exclusions set. Anyone can draw anyone else.</p>`
      : `<ul class="rows">${opts.exclusions
          .map(
            (ex) => `<li class="row">
              <div class="row-main">${escapeHtml(ex.member_a_name)} and ${escapeHtml(ex.member_b_name)} cannot draw each other</div>
              <div class="row-actions">
                <form method="post" action="/admin/exclusions/delete" class="inline-form">
                  <input type="hidden" name="member_a" value="${escapeHtml(ex.member_a)}">
                  <input type="hidden" name="member_b" value="${escapeHtml(ex.member_b)}">
                  <button type="submit" class="btn-text danger small-action">Remove</button>
                </form>
              </div>
            </li>`
          )
          .join('')}</ul>`;

  const claimedCount = opts.members.filter((m) => Boolean(m.claimed_at)).length;
  const wishlistCount = opts.members.filter((m) => m.has_wishlist).length;
  const canDraw = opts.members.length >= 3;
  const drawStatus = opts.settings.draw_run_at
    ? `Run on ${formatShortDate(opts.settings.draw_run_at)}. ${opts.assignmentCount} of ${opts.members.length} people have a match.`
    : 'Not run yet.';
  // Counts only, never pairings. draw_size catches a removed recipient (both counts drop together).
  const drawStale =
    Boolean(opts.settings.draw_run_at) &&
    (opts.assignmentCount !== opts.members.length ||
      (opts.settings.draw_size !== null && opts.settings.draw_size !== opts.members.length));
  const drawStaleHtml = drawStale
    ? `<p class="field-error" role="alert">Some people have no match. Run the draw again.</p>`
    : '';

  const drawControls = !opts.settings.draw_run_at
    ? `<div class="mt-3">
        <button type="button" id="draw-start-btn" class="btn btn-primary btn-auto"${canDraw ? '' : ' disabled'}>Run the draw</button>
        ${canDraw ? '' : '<p class="small mt-3">Add at least 3 people before running the draw.</p>'}
        <div id="draw-confirm-box" class="confirm-box" hidden>
          <p>This assigns everyone a person. Nobody, including you, can see the pairs.</p>
          <div class="confirm-actions">
            <form method="post" action="/admin/draw" class="inline-form">
              <button type="submit" class="btn btn-primary btn-auto">Yes, run it</button>
            </form>
            <button type="button" id="draw-cancel-btn" class="btn-text">Not yet</button>
          </div>
        </div>
        <noscript>
          <form method="post" action="/admin/draw" class="mt-3">
            <button type="submit" class="btn btn-primary btn-auto"${canDraw ? '' : ' disabled'}>Yes, run the draw</button>
          </form>
        </noscript>
      </div>`
    : `<details class="inline-disclosure danger mt-3"${opts.drawError ? ' open' : ''}>
        <summary>Danger zone: replace all matches…</summary>
        <div class="confirm-box redraw-warning">
          <p class="error strong">${claimedCount} of ${opts.members.length} people have already signed in. Replacing matches will silently change who they are giving to — anyone who already looked will see a different name!</p>
          <form id="redraw-form" method="post" action="/admin/draw" class="mt-3">
            <input type="hidden" name="rerun" value="1">
            <label class="check-field">
              <input id="redraw-ack-replace" type="checkbox" name="ack_replace" value="1" required>
              <span>I understand this permanently replaces every participant's current match.</span>
            </label>
            <label class="check-field mt-2">
              <input id="redraw-ack-notified" type="checkbox" name="ack_notified" value="1" required>
              <span>I understand anyone who already viewed their match must be told to check again.</span>
            </label>
            <div class="field mt-3">
              <label for="redraw-confirm-input">Type REPLACE ALL MATCHES to confirm</label>
              <input id="redraw-confirm-input" type="text" name="confirm_redraw" placeholder="REPLACE ALL MATCHES" autocomplete="off" required>
            </div>
            <div class="field mt-3">
              <label for="redraw-password-input">Re-enter admin password</label>
              <input id="redraw-password-input" type="password" name="confirm_password" autocomplete="off" required>
            </div>
            <div class="mt-3">
              <button type="button" id="redraw-arm-btn" class="btn btn-danger btn-auto" disabled>Unlock final confirmation…</button>
            </div>
            <div id="redraw-final-box" class="redraw-final-box mt-3" hidden>
              <p class="error strong">Last chance: this cannot be undone.</p>
              <div class="confirm-actions">
                <button type="submit" id="redraw-submit-btn" class="btn btn-danger-filled btn-auto" disabled>Wait 5s…</button>
                <button type="button" id="redraw-cancel-btn" class="btn-text">Cancel</button>
              </div>
            </div>
            <noscript>
              <button type="submit" class="btn btn-danger-filled btn-auto mt-3">Replace all matches</button>
            </noscript>
          </form>
        </div>
      </details>`;

  const relinksHtml =
    opts.relinkRequests.length === 0
      ? `<p class="empty">No one is waiting on a new link.</p>`
      : `<ul class="rows">${opts.relinkRequests
          .map(
            (req) => `<li class="row">
              <div class="row-main">
                <strong>${escapeHtml(req.member_name)}</strong>
                <span class="row-sub">Asked ${escapeHtml(formatShortDateTime(req.created_at))}</span>
              </div>
              <div class="row-actions">
                <form method="post" action="/admin/relinks/${escapeHtml(req.id)}/fulfill" class="inline-form">
                  <button type="submit" class="btn btn-secondary btn-auto">Make a link</button>
                </form>
              </div>
            </li>`
          )
          .join('')}</ul>`;

  const activityHtml =
    opts.claimEvents.length === 0
      ? `<p class="empty">No one has opened their link yet.</p>`
      : `<ul class="rows">${opts.claimEvents
          .map(
            (ev) => `<li class="row">
              <div class="row-main">
                ${escapeHtml(ev.member_name)} got in from ${escapeHtml(formatDevicePhrase(ev.device_hint))}, ${escapeHtml(formatShortDateTime(ev.claimed_at))}
              </div>
            </li>`
          )
          .join('')}</ul>`;

  return renderDocument({
    bodyClass: 'admin',
    appTitle,
    toast: opts.flash,
    content: `${renderAdminHeader(opts.hasMemberSession, appTitle)}
    ${flashHtml}

    <h1>${escapeHtml(opts.settings.season_label || 'Secret Santa 2026')}</h1>
    <div class="info">
      <p>Matches are private. Nobody can see them here, not even you.</p>
    </div>

    <div class="admin-stats" aria-label="Group summary">
      <div class="stat-card">
        <span class="stat-value">${opts.members.length}</span>
        <span class="stat-label">People</span>
      </div>
      <div class="stat-card">
        <span class="stat-value">${claimedCount} / ${opts.members.length}</span>
        <span class="stat-label">Signed in</span>
      </div>
      <div class="stat-card">
        <span class="stat-value">${wishlistCount} / ${opts.members.length}</span>
        <span class="stat-label">Wishlists</span>
      </div>
    </div>

    <section class="section admin-card">
      <h2>This year</h2>
      <form method="post" action="/admin/settings">
        <div class="admin-grid three">
          <div class="field">
            <label for="season-label">Title</label>
            <input id="season-label" type="text" name="season_label" value="${escapeHtml(opts.settings.season_label)}" placeholder="Secret Santa 2026">
          </div>
          <div class="field">
            <label for="budget-text">Budget</label>
            <input id="budget-text" type="text" name="budget_text" value="${escapeHtml(opts.settings.budget_text)}" placeholder="around $50">
          </div>
          <div class="field">
            <label for="exchange-date">Exchange date</label>
            <input id="exchange-date" type="date" name="exchange_date" value="${escapeHtml(opts.settings.exchange_date)}">
          </div>
        </div>
        <button type="submit" class="btn btn-secondary btn-auto">Save</button>
      </form>
    </section>

    <section class="section admin-card">
      <h2>People (${opts.members.length})</h2>
      ${peopleRows}

      <details class="inline-disclosure mt-3"${opts.members.length === 0 ? ' open' : ''}>
        <summary>Add a person</summary>
        <div class="row-panel">
          <form method="post" action="/admin/members">
            <div class="admin-grid three">
              <div class="field">
                <label for="new-name">Name</label>
                <input id="new-name" type="text" name="name" placeholder="First name or full name" required>
              </div>
              <div class="field">
                <label for="new-phone">Phone (optional)</label>
                <input id="new-phone" type="tel" name="phone" placeholder="555-0100">
              </div>
              <div class="field">
                <label for="new-email">Email (optional)</label>
                <input id="new-email" type="email" name="email" placeholder="name@example.com">
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-auto">Add person</button>
          </form>
        </div>
      </details>
    </section>

    <section class="section admin-card">
      <h2>Who can't draw whom</h2>
      ${exclusionsHtml}
      ${
        opts.members.length >= 2
          ? `<form method="post" action="/admin/exclusions" class="mt-4">
              <div class="admin-grid two">
                <div class="field">
                  <label for="ex-a">First person</label>
                  <select id="ex-a" name="member_a" required>${memberOptions}</select>
                </div>
                <div class="field">
                  <label for="ex-b">Second person</label>
                  <select id="ex-b" name="member_b" required>${memberOptions}</select>
                </div>
              </div>
              <button type="submit" class="btn btn-secondary btn-auto">Add pair</button>
            </form>`
          : ''
      }
    </section>

    <section class="section admin-card">
      <h2>Draw</h2>
      <p>${escapeHtml(drawStatus)}</p>
      ${drawStaleHtml}
      ${opts.drawError ? `<p class="field-error" role="alert">${escapeHtml(opts.drawError)}</p>` : ''}
      ${drawControls}
    </section>

    <section class="section admin-card">
      <h2>New-link requests (${opts.relinkRequests.length})</h2>
      ${relinksHtml}
    </section>

    <section class="section admin-card">
      <h2>Recent activity</h2>
      ${activityHtml}
    </section>

    <section class="testing">
      <h2>Testing</h2>
      <p class="small">Adds made-up names for testing only. Never adds real participants.</p>
      <form method="post" action="/admin/seed-fake" class="mt-3">
        <button type="submit" class="btn btn-danger btn-auto">Create sample people (fake)</button>
      </form>
    </section>`,
  });
}

function renderMintedLinkPanel(link: MintedLinkResult): string {
  const short = escapeHtml(firstName(link.member_name));
  const kindLabel =
    link.kind === 'relink'
      ? `new link, works until ${formatShortDateTime(link.expires_at)}`
      : `invite, works until ${formatShortDate(link.expires_at)}`;

  return `<div class="row-panel">
    <p class="small strong">Link for ${short} (${escapeHtml(kindLabel)})</p>
    <div class="url-row">
      <input id="minted-url-field" type="text" class="urlfield" value="${escapeHtml(link.url)}" readonly aria-label="Private link for ${short}">
      <button type="button" class="btn btn-secondary copy-btn" data-copy-target="minted-url-field">Copy</button>
    </div>
    <p class="small">Private. Text it to ${short} only; it works once.</p>
    <p class="small strong">Copy it now. Refreshing this page makes a new link, and this one stops working.</p>
  </div>`;
}
