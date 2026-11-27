import {
  claimMagicLinkAtomic,
  createRelinkRequestFromToken,
  getDecryptedMatchForMember,
  getMemberSession,
  lookupMagicLink,
  revokeCurrentMemberSession,
} from '../auth';
import { getAppConfig } from '../config';
import {
  addWishlistItem,
  claimWishlistItem,
  consumeVoiceSessionQuota,
  deleteWishlistItem,
  ensureWishlistTables,
  getMemberInterests,
  getMemberOnboarding,
  getOwnerWishlistScore,
  getSettings,
  getShopperWishlistForMember,
  listOwnerWishlistItems,
  listWishlistDirectory,
  markOnboardingCompleted,
  parseLegacyWishlistLines,
  reconcileWishlistItemsFromList,
  refundVoiceSessionQuota,
  saveMemberInterests,
  saveMemberNotesOnly,
  saveOnboardingAnswer,
  setMemberPreferences,
  unclaimWishlistItem,
  updateWishlistItem,
} from '../data';
import {
  SESSION_MAX_AGE_SECONDS,
  buildClearCookie,
  buildSessionCookie,
  formatDateLong,
  htmlResponse,
  jsonResponse,
  memberCookieName,
  redirectResponse,
  verifySameOrigin,
} from '../http';
import { handleInterviewTurn, initialHelperGreeting } from '../interview';
import {
  createLiveVoiceSession,
  isOpenAiVoiceConfigured,
  isValidOnboardingQid,
  synthesizeWishlistWithTerra,
} from '../onboarding';
import { computeWishlistScoreHash, scoreWishlistWithTerra } from '../scoring';
import type { ChatTurn, Env, OnboardingLang } from '../types';
import {
  renderInterviewPage,
  renderJoinConfirm,
  renderJoinUnavailable,
  renderLoggedOutHome,
  renderMemberWishlistPage,
  renderOnboardingPage,
  renderPersonPage,
  renderRelinkRequested,
  renderSwitchPage,
  renderWishlistsDirectoryPage,
} from '../views/member';

const MEMBER_FLASH_MESSAGES: Record<string, string> = {
  saved: 'Saved.',
  chat_done: 'Added to your wishlist.',
  logged_out: "You're logged out.",
  claimed: 'Crossed off!',
  unclaimed: 'Unmarked.',
};

function sanitizeLocalRedirect(raw: string | null | undefined, fallback: string): string {
  const val = (raw ?? '').trim();
  if (!val.startsWith('/') || val.startsWith('//')) return fallback;
  return val;
}

function parseBoolFlag(v: unknown): boolean {
  return v === true || v === 'true' || v === '1' || v === 'on';
}

/** Longest single interview answer we store or send on. */
const INTERVIEW_MESSAGE_MAX = 1000;

function parseTranscript(raw: string | undefined | null): ChatTurn[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (t): t is ChatTurn =>
          t &&
          (t.role === 'helper' || t.role === 'me') &&
          typeof t.text === 'string' &&
          t.text.trim().length > 0
      )
      .slice(-40);
  } catch {
    return [];
  }
}

/** Handle all public, auth, and member routes. Returns null if path does not match. */
export async function handleMemberRoutes(
  request: Request,
  env: Env,
  url: URL
): Promise<Response | null> {
  const { pathname } = url;
  const method = request.method.toUpperCase();
  const config = getAppConfig(env);

  // ---- Home `/` ----
  if (pathname === '/' && (method === 'GET' || method === 'HEAD')) {
    const session = await getMemberSession(request, env);
    if (session) {
      return redirectResponse('/me', 302);
    }
    const msgKey = url.searchParams.get('msg') ?? '';
    const flash = MEMBER_FLASH_MESSAGES[msgKey];
    const html = renderLoggedOutHome(flash, config);
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- Read-only magic link landing `GET/HEAD /join/:token` ----
  if (pathname.startsWith('/join/') && (method === 'GET' || method === 'HEAD')) {
    let rawToken = '';
    try {
      rawToken = decodeURIComponent(pathname.slice('/join/'.length)).trim();
    } catch {
      // Malformed escapes (e.g. `/join/%`) fall through to the generic broken-link page.
    }
    const [session, link] = await Promise.all([
      getMemberSession(request, env),
      lookupMagicLink(env, rawToken),
    ]);

    // Already signed in as this same person -> go straight into the app (never say expired!)
    if (session && link && session.member_id === link.member_id) {
      return redirectResponse('/me', 302);
    }

    if (!link) {
      const html = renderJoinUnavailable({ reason: 'unknown', config });
      return htmlResponse(method === 'HEAD' ? '' : html, 200);
    }

    const onboarding = await getMemberOnboarding(env, link.member_id);
    const nowIso = new Date().toISOString();
    const isUsed = Boolean(link.used_at);
    const isExpiredOrInvalidated = Boolean(link.invalidated_at) || link.expires_at <= nowIso;

    if (isUsed) {
      const html = renderJoinUnavailable({
        reason: 'used',
        rawToken,
        memberName: link.member_name,
        lang: onboarding.preferred_lang,
        config,
      });
      return htmlResponse(method === 'HEAD' ? '' : html, 200);
    }

    if (isExpiredOrInvalidated) {
      const html = renderJoinUnavailable({
        reason: 'expired',
        rawToken,
        memberName: link.member_name,
        lang: onboarding.preferred_lang,
        config,
      });
      return htmlResponse(method === 'HEAD' ? '' : html, 200);
    }

    // Valid, unused, unexpired link — read-only confirmation page
    const html = renderJoinConfirm({
      rawToken,
      memberName: link.member_name,
      currentSessionName: session ? session.member_name : null,
      lang: onboarding.preferred_lang,
      config,
    });
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- Atomic claim `POST /auth/claim` ----
  if (pathname === '/auth/claim' && method === 'POST') {
    // The claim needs the secret token anyway, so very old clients without fetch metadata pass.
    if (!verifySameOrigin(request, { allowMissingMetadata: true })) {
      return htmlResponse(
        renderJoinUnavailable({ reason: 'unknown', config }),
        403
      );
    }

    const form = await request.formData();
    const rawToken = String(form.get('token') ?? '').trim();
    const confirm = String(form.get('confirm') ?? '');

    if (!rawToken || confirm !== '1') {
      return htmlResponse(renderJoinUnavailable({ reason: 'unknown', config }), 400);
    }

    const existingSession = await getMemberSession(request, env);
    const link = await lookupMagicLink(env, rawToken);

    // If already signed in as the same person, go straight to /me without consuming
    if (existingSession && link && existingSession.member_id === link.member_id) {
      return redirectResponse('/me', 303);
    }

    const result = await claimMagicLinkAtomic(
      request,
      env,
      rawToken,
      existingSession ? existingSession.token_hash : null
    );

    if (!result.ok) {
      if (!link) {
        return htmlResponse(renderJoinUnavailable({ reason: 'unknown', config }), 410);
      }
      const onboarding = await getMemberOnboarding(env, link.member_id);
      const reason = link.used_at ? 'used' : 'expired';
      return htmlResponse(
        renderJoinUnavailable({
          reason,
          rawToken,
          memberName: link.member_name,
          lang: onboarding.preferred_lang,
          config,
        }),
        410
      );
    }

    const [onboarding, interests, ownerItems] = await Promise.all([
      getMemberOnboarding(env, result.memberId),
      getMemberInterests(env, result.memberId),
      listOwnerWishlistItems(env, result.memberId),
    ]);
    const hasWishlist = Boolean(
      ownerItems.length > 0 ||
        (interests && (interests.wishlist_text.trim() || interests.notes_text.trim()))
    );
    const destination = !onboarding.completed_at && !hasWishlist ? '/me/onboarding' : '/me';

    const cookie = buildSessionCookie(
      request,
      memberCookieName(request),
      result.sessionToken,
      SESSION_MAX_AGE_SECONDS
    );
    return redirectResponse(destination, 303, { 'Set-Cookie': cookie });
  }

  // ---- Re-link request `POST /auth/request-relink` ----
  if (pathname === '/auth/request-relink' && method === 'POST') {
    if (!verifySameOrigin(request)) {
      return htmlResponse(renderJoinUnavailable({ reason: 'unknown', config }), 403);
    }

    let rawToken = '';
    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as { token?: string };
      rawToken = String(body.token ?? '').trim();
    } else {
      const form = await request.formData();
      rawToken = String(form.get('token') ?? '').trim();
    }

    const outcome = await createRelinkRequestFromToken(env, rawToken);
    const wantsJson = (request.headers.get('Accept') ?? '').includes('application/json');

    if (outcome.status === 'unknown') {
      if (wantsJson) return jsonResponse({ ok: false }, 404);
      return htmlResponse(renderJoinUnavailable({ reason: 'unknown', config }), 200);
    }

    if (wantsJson) {
      return jsonResponse({
        ok: true,
        already_requested: outcome.status === 'already_requested',
      });
    }

    return htmlResponse(
      renderRelinkRequested(outcome.status === 'already_requested', config),
      200
    );
  }

  // ---- Logout `POST /auth/logout` ----
  if (pathname === '/auth/logout' && method === 'POST') {
    if (!verifySameOrigin(request)) {
      return redirectResponse('/', 303);
    }
    await revokeCurrentMemberSession(request, env);
    const clearCookie = buildClearCookie(request, memberCookieName(request));
    return redirectResponse('/?msg=logged_out', 303, { 'Set-Cookie': clearCookie });
  }

  // ---- Switch explainer `GET /switch` ----
  if (pathname === '/switch' && (method === 'GET' || method === 'HEAD')) {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 302);
    const html = renderSwitchPage(session.member_name, config);
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- Person home `GET /me` ----
  if (pathname === '/me' && (method === 'GET' || method === 'HEAD')) {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 302);

    await ensureWishlistTables(env);
    const [settings, interests, onboarding, wishlistItems, qualityScore] = await Promise.all([
      getSettings(env),
      getMemberInterests(env, session.member_id),
      getMemberOnboarding(env, session.member_id),
      listOwnerWishlistItems(env, session.member_id),
      getOwnerWishlistScore(env, session.member_id),
    ]);

    const notesText = interests?.notes_text ?? '';
    const wishlistText = interests?.wishlist_text ?? '';
    const hasContent = Boolean(wishlistItems.length > 0 || wishlistText.trim() || notesText.trim());
    const contentHash = hasContent
      ? await computeWishlistScoreHash({
          items: wishlistItems,
          notesText,
          budgetText: settings.budget_text,
          lang: onboarding.preferred_lang,
          isKid: onboarding.is_kid,
        })
      : '';
    const scoreStale = hasContent && qualityScore?.content_hash !== contentHash;

    const msgKey = url.searchParams.get('msg') ?? '';
    const spanishFlash: Record<string, string> = {
      saved: 'Guardado.',
      chat_done: 'Agregado a tu lista.',
      claimed: '¡Apartado!',
      unclaimed: 'Desmarcado.',
    };
    const flash =
      onboarding.preferred_lang === 'es'
        ? spanishFlash[msgKey] ?? MEMBER_FLASH_MESSAGES[msgKey]
        : MEMBER_FLASH_MESSAGES[msgKey];

    // NEVER decrypt or include recipient data on GET /me, and NEVER expose claim data on owner items
    const html = renderPersonPage({
      memberName: session.member_name,
      settings,
      drawn: Boolean(settings.draw_run_at),
      wishlistText,
      notesText,
      wishlistUpdatedAt: interests?.updated_at ?? null,
      wishlistItems,
      qualityScore,
      scoreStale,
      flash,
      onboardingCompleted: Boolean(onboarding.completed_at),
      lang: onboarding.preferred_lang,
      config,
    });
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- Save wishlist or notes `POST /me/wishlist` ----
  if (pathname === '/me/wishlist' && method === 'POST') {
    const session = await getMemberSession(request, env);
    const wantsJson = (request.headers.get('Accept') ?? '').includes('application/json');
    if (!session) {
      return wantsJson ? jsonResponse({ error: 'Not signed in' }, 401) : redirectResponse('/', 303);
    }
    if (!verifySameOrigin(request)) {
      return wantsJson ? jsonResponse({ error: 'Forbidden' }, 403) : redirectResponse('/me', 303);
    }

    let hasWishlistText = false;
    let wishlistText = '';
    let notesText = '';
    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as {
        wishlist_text?: unknown;
        notes_text?: unknown;
      };
      if (typeof body.wishlist_text === 'string') {
        hasWishlistText = true;
        wishlistText = body.wishlist_text;
      }
      notesText = String(body.notes_text ?? '');
    } else {
      const form = await request.formData();
      if (form.has('wishlist_text')) {
        hasWishlistText = true;
        wishlistText = String(form.get('wishlist_text') ?? '');
      }
      notesText = String(form.get('notes_text') ?? '');
    }

    let updatedAt: string;
    if (hasWishlistText) {
      updatedAt = await saveMemberInterests(env, session.member_id, {
        wishlist_text: wishlistText,
        notes_text: notesText,
      });
      await reconcileWishlistItemsFromList(
        env,
        session.member_id,
        parseLegacyWishlistLines(wishlistText),
        { replaceAll: true, skipSyncText: true }
      );
    } else {
      updatedAt = await saveMemberNotesOnly(env, session.member_id, notesText);
    }

    if (wantsJson) {
      return jsonResponse({
        ok: true,
        updated_at: updatedAt,
        saved_label: `Saved ${formatDateLong(updatedAt)}.`,
        score_stale: true,
      });
    }
    return redirectResponse('/me?msg=saved', 303);
  }

  // ---- Owner individual wishlist items CRUD ----
  if (pathname === '/me/wishlist/items' && method === 'POST') {
    const session = await getMemberSession(request, env);
    const wantsJson = (request.headers.get('Accept') ?? '').includes('application/json');
    if (!session) {
      return wantsJson ? jsonResponse({ error: 'Not signed in' }, 401) : redirectResponse('/', 303);
    }
    if (!verifySameOrigin(request)) {
      return wantsJson ? jsonResponse({ error: 'Forbidden' }, 403) : redirectResponse('/me', 303);
    }

    let title = '';
    let itemUrl = '';
    let notes = '';
    let isTopPick = false;
    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as {
        title?: unknown;
        url?: unknown;
        notes?: unknown;
        is_top_pick?: unknown;
      };
      title = typeof body.title === 'string' ? body.title : '';
      itemUrl = typeof body.url === 'string' ? body.url : '';
      notes = typeof body.notes === 'string' ? body.notes : '';
      isTopPick = parseBoolFlag(body.is_top_pick);
    } else {
      const form = await request.formData();
      title = String(form.get('title') ?? '');
      itemUrl = String(form.get('url') ?? '');
      notes = String(form.get('notes') ?? '');
      isTopPick = parseBoolFlag(form.get('is_top_pick'));
    }

    if (!title.trim()) {
      return wantsJson
        ? jsonResponse({ error: 'Enter a gift idea first.' }, 400)
        : redirectResponse('/me', 303);
    }

    try {
      const item = await addWishlistItem(env, session.member_id, {
        title,
        url: itemUrl,
        notes,
        is_top_pick: isTopPick,
      });
      if (wantsJson) {
        return jsonResponse({ ok: true, item, score_stale: true }, 201);
      }
      return redirectResponse('/me?msg=saved', 303);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add item.';
      return wantsJson ? jsonResponse({ error: msg }, 400) : redirectResponse('/me', 303);
    }
  }

  const topPickPostMatch = /^\/me\/wishlist\/items\/([^/]+)\/top-pick$/.exec(pathname);
  if (topPickPostMatch && method === 'POST') {
    const itemId = decodeURIComponent(topPickPostMatch[1]);
    const session = await getMemberSession(request, env);
    const wantsJson = (request.headers.get('Accept') ?? '').includes('application/json');
    if (!session) {
      return wantsJson ? jsonResponse({ error: 'Not signed in' }, 401) : redirectResponse('/', 303);
    }
    if (!verifySameOrigin(request)) {
      return wantsJson ? jsonResponse({ error: 'Forbidden' }, 403) : redirectResponse('/me', 303);
    }

    let explicitValue: boolean | undefined;
    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as { is_top_pick?: unknown };
      if (typeof body.is_top_pick === 'boolean') {
        explicitValue = body.is_top_pick;
      }
    }

    const currentItems = await listOwnerWishlistItems(env, session.member_id);
    const existing = currentItems.find((it) => it.id === itemId);
    if (!existing) {
      return wantsJson ? jsonResponse({ error: 'Item not found.' }, 404) : redirectResponse('/me', 303);
    }

    const nextTopPick = explicitValue !== undefined ? explicitValue : !existing.is_top_pick;
    const updated = await updateWishlistItem(env, session.member_id, itemId, {
      is_top_pick: nextTopPick,
    });
    if (!updated) {
      return wantsJson ? jsonResponse({ error: 'Item not found.' }, 404) : redirectResponse('/me', 303);
    }
    if (wantsJson) {
      return jsonResponse({ ok: true, item: updated, score_stale: true });
    }
    return redirectResponse('/me?msg=saved', 303);
  }

  const editItemApiMatch = /^\/me\/wishlist\/items\/([^/]+)$/.exec(pathname);
  const editItemPostMatch = /^\/me\/wishlist\/items\/([^/]+)\/edit$/.exec(pathname);
  if (
    (editItemApiMatch && method === 'PATCH') ||
    (editItemPostMatch && method === 'POST')
  ) {
    const itemId = decodeURIComponent((editItemApiMatch ?? editItemPostMatch)![1]);
    const session = await getMemberSession(request, env);
    const wantsJson =
      method === 'PATCH' || (request.headers.get('Accept') ?? '').includes('application/json');
    if (!session) {
      return wantsJson ? jsonResponse({ error: 'Not signed in' }, 401) : redirectResponse('/', 303);
    }
    if (!verifySameOrigin(request)) {
      return wantsJson ? jsonResponse({ error: 'Forbidden' }, 403) : redirectResponse('/me', 303);
    }

    let title: string | undefined;
    let itemUrl: string | undefined;
    let notes: string | undefined;
    let isTopPick: boolean | undefined;
    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as {
        title?: unknown;
        url?: unknown;
        notes?: unknown;
        is_top_pick?: unknown;
      };
      if (typeof body.title === 'string') title = body.title;
      if (typeof body.url === 'string') itemUrl = body.url;
      if (typeof body.notes === 'string') notes = body.notes;
      if (typeof body.is_top_pick === 'boolean') isTopPick = body.is_top_pick;
    } else {
      const form = await request.formData();
      if (form.has('title')) title = String(form.get('title') ?? '');
      if (form.has('url')) itemUrl = String(form.get('url') ?? '');
      if (form.has('notes')) notes = String(form.get('notes') ?? '');
      if (form.has('is_top_pick_present') || form.has('is_top_pick')) {
        isTopPick = parseBoolFlag(form.get('is_top_pick'));
      }
    }

    const updated = await updateWishlistItem(env, session.member_id, itemId, {
      title,
      url: itemUrl,
      notes,
      is_top_pick: isTopPick,
    });
    if (!updated) {
      return wantsJson ? jsonResponse({ error: 'Item not found.' }, 404) : redirectResponse('/me', 303);
    }
    if (wantsJson) {
      return jsonResponse({ ok: true, item: updated, score_stale: true });
    }
    return redirectResponse('/me?msg=saved', 303);
  }

  const delItemApiMatch = /^\/me\/wishlist\/items\/([^/]+)$/.exec(pathname);
  const delItemPostMatch = /^\/me\/wishlist\/items\/([^/]+)\/delete$/.exec(pathname);
  if (
    (delItemApiMatch && method === 'DELETE') ||
    (delItemPostMatch && method === 'POST')
  ) {
    const itemId = decodeURIComponent((delItemApiMatch ?? delItemPostMatch)![1]);
    const session = await getMemberSession(request, env);
    const wantsJson =
      method === 'DELETE' || (request.headers.get('Accept') ?? '').includes('application/json');
    if (!session) {
      return wantsJson ? jsonResponse({ error: 'Not signed in' }, 401) : redirectResponse('/', 303);
    }
    if (!verifySameOrigin(request)) {
      return wantsJson ? jsonResponse({ error: 'Forbidden' }, 403) : redirectResponse('/me', 303);
    }

    const deleted = await deleteWishlistItem(env, session.member_id, itemId);
    if (!deleted) {
      return wantsJson ? jsonResponse({ error: 'Item not found.' }, 404) : redirectResponse('/me', 303);
    }
    if (wantsJson) {
      return jsonResponse({ ok: true, score_stale: true });
    }
    return redirectResponse('/me?msg=saved', 303);
  }

  // ---- Owner-only private wishlist quality score ----
  if ((pathname === '/api/me/wishlist-score' || pathname === '/me/wishlist-score') && method === 'POST') {
    const session = await getMemberSession(request, env);
    const wantsJson =
      pathname === '/api/me/wishlist-score' ||
      (request.headers.get('Accept') ?? '').includes('application/json');
    if (!session) {
      return wantsJson ? jsonResponse({ error: 'Not signed in' }, 401) : redirectResponse('/', 303);
    }
    if (!verifySameOrigin(request)) {
      return wantsJson ? jsonResponse({ error: 'Forbidden' }, 403) : redirectResponse('/me', 303);
    }

    let force = false;
    if ((request.headers.get('Content-Type') ?? '').includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as { force?: unknown };
      force = body.force === true;
    } else if (pathname === '/me/wishlist-score') {
      force = true;
    }

    await ensureWishlistTables(env);
    const [settings, interests, onboarding, items] = await Promise.all([
      getSettings(env),
      getMemberInterests(env, session.member_id),
      getMemberOnboarding(env, session.member_id),
      listOwnerWishlistItems(env, session.member_id),
    ]);

    const res = await scoreWishlistWithTerra(env, {
      memberId: session.member_id,
      memberName: session.member_name,
      items,
      notesText: interests?.notes_text ?? '',
      budgetText: settings.budget_text,
      lang: onboarding.preferred_lang,
      isKid: onboarding.is_kid,
      force,
    });

    if (!wantsJson) {
      return redirectResponse('/me', 303);
    }
    return jsonResponse({
      ok: true,
      score: res?.score ?? null,
      cached: res?.cached ?? false,
    });
  }

  // ---- Shared family/group wishlists directory & spoiler-free claiming ----
  if (pathname === '/wishlists' && (method === 'GET' || method === 'HEAD')) {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 302);

    const [entries, onboarding] = await Promise.all([
      listWishlistDirectory(env, session.member_id),
      getMemberOnboarding(env, session.member_id),
    ]);

    const html = renderWishlistsDirectoryPage({
      memberName: session.member_name,
      entries,
      lang: onboarding.preferred_lang,
      config,
    });
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  const claimApiMatch = /^\/api\/wishlists\/items\/([^/]+)\/(claim|unclaim)$/.exec(pathname);
  if (claimApiMatch && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return jsonResponse({ error: 'Not signed in' }, 401);
    if (!verifySameOrigin(request)) return jsonResponse({ error: 'Forbidden' }, 403);

    const itemId = decodeURIComponent(claimApiMatch[1]);
    const action = claimApiMatch[2];
    const res =
      action === 'claim'
        ? await claimWishlistItem(env, session.member_id, itemId)
        : await unclaimWishlistItem(env, session.member_id, itemId);

    if (!res.ok) {
      return jsonResponse({ error: res.error }, res.status);
    }
    return jsonResponse({ ok: true, claim_state: res.claim_state });
  }

  const claimNoJsMatch = /^\/wishlists\/([^/]+)\/items\/([^/]+)\/(claim|unclaim)$/.exec(pathname);
  if (claimNoJsMatch && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 303);
    const targetId = decodeURIComponent(claimNoJsMatch[1]);
    const fallbackUrl = `/wishlists/${encodeURIComponent(targetId)}`;
    if (!verifySameOrigin(request)) return redirectResponse(fallbackUrl, 303);

    const itemId = decodeURIComponent(claimNoJsMatch[2]);
    const action = claimNoJsMatch[3];
    const form = await request.formData();
    const returnTo = sanitizeLocalRedirect(String(form.get('return_to') ?? ''), fallbackUrl);

    const res =
      action === 'claim'
        ? await claimWishlistItem(env, session.member_id, itemId)
        : await unclaimWishlistItem(env, session.member_id, itemId);

    if (!res.ok) {
      return redirectResponse(returnTo, 303);
    }
    const sep = returnTo.includes('?') ? '&' : '?';
    return redirectResponse(`${returnTo}${sep}msg=${action === 'claim' ? 'claimed' : 'unclaimed'}`, 303);
  }

  const wishlistDetailMatch = /^\/wishlists\/([^/]+)$/.exec(pathname);
  if (wishlistDetailMatch && (method === 'GET' || method === 'HEAD')) {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 302);

    const targetMemberId = decodeURIComponent(wishlistDetailMatch[1]);
    const [detail, onboarding] = await Promise.all([
      getShopperWishlistForMember(env, session.member_id, targetMemberId),
      getMemberOnboarding(env, session.member_id),
    ]);
    if (!detail) {
      return null;
    }

    const msgKey = url.searchParams.get('msg') ?? '';
    const spanishFlash: Record<string, string> = {
      claimed: '¡Apartado!',
      unclaimed: 'Desmarcado.',
    };
    const flash =
      onboarding.preferred_lang === 'es'
        ? spanishFlash[msgKey] ?? MEMBER_FLASH_MESSAGES[msgKey]
        : MEMBER_FLASH_MESSAGES[msgKey];

    const html = renderMemberWishlistPage({
      viewerName: session.member_name,
      targetName: detail.member.name,
      targetMemberId: detail.member.id,
      isMe: detail.is_me,
      notesText: detail.notes_text,
      updatedAt: detail.updated_at,
      ownerItems: detail.owner_items,
      shopperItems: detail.shopper_items,
      lang: onboarding.preferred_lang,
      flash,
      config,
    });
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- No-JS reveal fallback `POST /me/reveal` ----
  if (pathname === '/me/reveal' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 303);
    if (!verifySameOrigin(request)) return redirectResponse('/me', 303);

    await ensureWishlistTables(env);
    const [settings, interests, match, onboarding, wishlistItems, qualityScore] = await Promise.all([
      getSettings(env),
      getMemberInterests(env, session.member_id),
      getDecryptedMatchForMember(env, session),
      getMemberOnboarding(env, session.member_id),
      listOwnerWishlistItems(env, session.member_id),
      getOwnerWishlistScore(env, session.member_id),
    ]);

    const html = renderPersonPage({
      memberName: session.member_name,
      settings,
      drawn: match.drawn,
      wishlistText: interests?.wishlist_text ?? '',
      notesText: interests?.notes_text ?? '',
      wishlistUpdatedAt: interests?.updated_at ?? null,
      wishlistItems,
      qualityScore,
      scoreStale: false,
      onboardingCompleted: Boolean(onboarding.completed_at),
      lang: onboarding.preferred_lang,
      config,
      revealedRecipient: match.drawn ? match.recipient ?? null : null,
    });
    return htmlResponse(html, 200);
  }

  // ---- Fetch-on-tap match reveal API `GET /api/me/match` ----
  if (pathname === '/api/me/match' && method === 'GET') {
    const session = await getMemberSession(request, env);
    if (!session) {
      return jsonResponse({ error: 'Not signed in' }, 401);
    }

    const match = await getDecryptedMatchForMember(env, session);
    return jsonResponse(match, 200);
  }

  // ---- Interview chat page `GET /me/interview` ----
  if (pathname === '/me/interview' && (method === 'GET' || method === 'HEAD')) {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 302);

    const interests = await getMemberInterests(env, session.member_id);
    let transcript = parseTranscript(interests?.interview_json);
    if (transcript.length === 0) {
      transcript = [initialHelperGreeting(session.member_name)];
    }

    const html = renderInterviewPage({
      memberName: session.member_name,
      transcript,
      config,
    });
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- No-JS interview send `POST /me/interview` ----
  if (pathname === '/me/interview' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 303);
    if (!verifySameOrigin(request)) return redirectResponse('/me/interview', 303);

    const form = await request.formData();
    const message = String(form.get('message') ?? '').trim().slice(0, INTERVIEW_MESSAGE_MAX);
    if (!message) {
      return redirectResponse('/me/interview', 303);
    }

    const interests = await getMemberInterests(env, session.member_id);
    const existingTranscript = parseTranscript(interests?.interview_json);
    const turn = await handleInterviewTurn(
      env,
      session.member_name,
      existingTranscript,
      message,
      interests?.wishlist_text ?? '',
      interests?.notes_text ?? ''
    );

    await saveMemberInterests(env, session.member_id, {
      wishlist_text: turn.wishlist_text,
      notes_text: turn.notes_text,
      interview_json: JSON.stringify(turn.transcript),
    });
    await reconcileWishlistItemsFromList(
      env,
      session.member_id,
      parseLegacyWishlistLines(turn.wishlist_text),
      { replaceAll: false, skipSyncText: true }
    );

    return redirectResponse('/me/interview', 303);
  }

  // ---- JSON interview API `POST /api/me/interview` ----
  if (pathname === '/api/me/interview' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return jsonResponse({ error: 'Not signed in' }, 401);
    if (!verifySameOrigin(request)) return jsonResponse({ error: 'Forbidden' }, 403);

    // Only `message` is read. Any client-supplied transcript is ignored; the stored one is used.
    const body = (await request.json().catch(() => ({}))) as { message?: unknown };

    const interests = await getMemberInterests(env, session.member_id);
    const baseTranscript = parseTranscript(interests?.interview_json);
    const latestMessage =
      typeof body.message === 'string' ? body.message.trim().slice(0, INTERVIEW_MESSAGE_MAX) : '';

    if (!latestMessage) {
      return jsonResponse({ error: 'Please write an answer first.' }, 400);
    }

    const turn = await handleInterviewTurn(
      env,
      session.member_name,
      baseTranscript,
      latestMessage,
      interests?.wishlist_text ?? '',
      interests?.notes_text ?? ''
    );

    const updatedAt = await saveMemberInterests(env, session.member_id, {
      wishlist_text: turn.wishlist_text,
      notes_text: turn.notes_text,
      interview_json: JSON.stringify(turn.transcript),
    });
    await reconcileWishlistItemsFromList(
      env,
      session.member_id,
      parseLegacyWishlistLines(turn.wishlist_text),
      { replaceAll: false, skipSyncText: true }
    );

    return jsonResponse({
      reply: turn.reply,
      transcript: turn.transcript,
      wishlist_text: turn.wishlist_text,
      notes_text: turn.notes_text,
      updated_at: updatedAt,
    });
  }

  // ---- Voice-first bilingual onboarding page `GET /me/onboarding` ----
  if (pathname === '/me/onboarding' && (method === 'GET' || method === 'HEAD')) {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 302);

    const [settings, interests, onboarding] = await Promise.all([
      getSettings(env),
      getMemberInterests(env, session.member_id),
      getMemberOnboarding(env, session.member_id),
    ]);

    const html = renderOnboardingPage({
      memberName: session.member_name,
      lang: onboarding.preferred_lang,
      isKid: onboarding.is_kid,
      answers: onboarding.answers,
      existingWishlist: interests?.wishlist_text ?? '',
      existingNotes: interests?.notes_text ?? '',
      voiceEnabled: isOpenAiVoiceConfigured(env),
      budgetText: settings.budget_text,
      exchangeDate: settings.exchange_date,
      config,
    });
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- Proxy WebRTC SDP to GPT-Live 1.1 `POST /api/me/voice/session` ----
  if (pathname === '/api/me/voice/session' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return jsonResponse({ error: 'Not signed in' }, 401);
    if (!verifySameOrigin(request)) return jsonResponse({ error: 'Forbidden' }, 403);

    const body = (await request.json().catch(() => ({}))) as {
      sdp?: unknown;
      lang?: unknown;
      current_qid?: unknown;
    };
    const sdpOffer = typeof body.sdp === 'string' ? body.sdp : '';
    if (!sdpOffer || !sdpOffer.includes('v=0') || sdpOffer.length > 32_000) {
      return jsonResponse({ error: 'Invalid voice connection offer.' }, 400);
    }

    const quota = await consumeVoiceSessionQuota(env, session.member_id);
    if (!quota.ok) {
      return jsonResponse(
        {
          error:
            quota.reason === 'daily_limit'
              ? 'Voice limit reached for today — typing works too!'
              : 'Monthly voice limit reached — typing works too!',
        },
        429
      );
    }

    const onboarding = await getMemberOnboarding(env, session.member_id);
    const lang: OnboardingLang =
      body.lang === 'es' || body.lang === 'en' ? body.lang : onboarding.preferred_lang;
    const currentQid =
      typeof body.current_qid === 'string' && isValidOnboardingQid(body.current_qid)
        ? body.current_qid
        : 'q1';

    if (lang !== onboarding.preferred_lang) {
      await setMemberPreferences(env, session.member_id, { preferred_lang: lang });
    }

    const res = await createLiveVoiceSession(env, {
      memberName: session.member_name,
      lang,
      isKid: onboarding.is_kid,
      sdpOffer,
      currentQid,
    });

    if (!res.ok) {
      await refundVoiceSessionQuota(env, session.member_id);
      return jsonResponse({ error: res.error }, res.status);
    }
    return jsonResponse({
      ok: true,
      sdp: res.sdp,
      voice: res.voice,
      max_seconds: res.max_seconds,
    });
  }

  // ---- Save one onboarding answer `POST /api/me/onboarding/answer` ----
  if (pathname === '/api/me/onboarding/answer' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return jsonResponse({ error: 'Not signed in' }, 401);
    if (!verifySameOrigin(request)) return jsonResponse({ error: 'Forbidden' }, 403);

    const body = (await request.json().catch(() => ({}))) as {
      qid?: unknown;
      text?: unknown;
      lang?: unknown;
    };
    const qid = typeof body.qid === 'string' ? body.qid : '';
    if (!isValidOnboardingQid(qid)) {
      return jsonResponse({ error: 'Invalid question.' }, 400);
    }
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, INTERVIEW_MESSAGE_MAX) : '';
    const lang: OnboardingLang | undefined =
      body.lang === 'es' || body.lang === 'en' ? body.lang : undefined;

    const updated = await saveOnboardingAnswer(env, session.member_id, { qid, text, lang });
    return jsonResponse({ ok: true, answers: updated.answers });
  }

  // ---- Synthesize wishlist via GPT-6.1 Terra `POST /api/me/onboarding/finalize` ----
  if (pathname === '/api/me/onboarding/finalize' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return jsonResponse({ error: 'Not signed in' }, 401);
    if (!verifySameOrigin(request)) return jsonResponse({ error: 'Forbidden' }, 403);

    const body = (await request.json().catch(() => ({}))) as { lang?: unknown };
    const [onboarding, interests] = await Promise.all([
      getMemberOnboarding(env, session.member_id),
      getMemberInterests(env, session.member_id),
    ]);
    const lang: OnboardingLang =
      body.lang === 'es' || body.lang === 'en' ? body.lang : onboarding.preferred_lang;

    const result = await synthesizeWishlistWithTerra(env, {
      memberName: session.member_name,
      lang,
      isKid: onboarding.is_kid,
      answers: onboarding.answers,
      existingWishlist: interests?.wishlist_text ?? '',
      existingNotes: interests?.notes_text ?? '',
    });

    return jsonResponse({ ok: true, ...result });
  }

  // ---- Confirm & save finalized wishlist `POST /api/me/onboarding/save` ----
  if (pathname === '/api/me/onboarding/save' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return jsonResponse({ error: 'Not signed in' }, 401);
    if (!verifySameOrigin(request)) return jsonResponse({ error: 'Forbidden' }, 403);

    const body = (await request.json().catch(() => ({}))) as {
      items?: unknown;
      wishlist_text?: unknown;
      notes_text?: unknown;
    };
    const wishlist_text = typeof body.wishlist_text === 'string' ? body.wishlist_text : '';
    const notes_text = typeof body.notes_text === 'string' ? body.notes_text : '';

    const structuredItems = Array.isArray(body.items)
      ? body.items
          .filter(
            (
              entry
            ): entry is {
              id?: string;
              title: string;
              url?: string;
              notes?: string;
              is_top_pick?: unknown;
            } =>
              Boolean(entry) &&
              typeof (entry as { title?: unknown }).title === 'string' &&
              (entry as { title: string }).title.trim().length > 0
          )
          .map((entry) => ({
            id: typeof entry.id === 'string' ? entry.id : undefined,
            title: entry.title,
            url: typeof entry.url === 'string' ? entry.url : '',
            notes: typeof entry.notes === 'string' ? entry.notes : '',
            is_top_pick: parseBoolFlag(entry.is_top_pick),
          }))
      : parseLegacyWishlistLines(wishlist_text);

    await saveMemberNotesOnly(env, session.member_id, notes_text);
    await reconcileWishlistItemsFromList(env, session.member_id, structuredItems, {
      replaceAll: true,
    });
    await markOnboardingCompleted(env, session.member_id);

    return jsonResponse({ ok: true, updated_at: new Date().toISOString() });
  }

  return null;
}
