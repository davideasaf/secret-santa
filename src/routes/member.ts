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
  consumeVoiceSessionQuota,
  getMemberInterests,
  getMemberOnboarding,
  getSettings,
  markOnboardingCompleted,
  refundVoiceSessionQuota,
  saveMemberInterests,
  saveOnboardingAnswer,
  setMemberPreferences,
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
import type { ChatTurn, Env, OnboardingLang } from '../types';
import {
  renderInterviewPage,
  renderJoinConfirm,
  renderJoinUnavailable,
  renderLoggedOutHome,
  renderOnboardingPage,
  renderPersonPage,
  renderRelinkRequested,
  renderSwitchPage,
} from '../views/member';

const MEMBER_FLASH_MESSAGES: Record<string, string> = {
  saved: 'Saved.',
  chat_done: 'Added to your wishlist.',
  logged_out: "You're logged out.",
};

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

    const [onboarding, interests] = await Promise.all([
      getMemberOnboarding(env, result.memberId),
      getMemberInterests(env, result.memberId),
    ]);
    const hasWishlist = Boolean(
      interests && (interests.wishlist_text.trim() || interests.notes_text.trim())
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

    const [settings, interests, onboarding] = await Promise.all([
      getSettings(env),
      getMemberInterests(env, session.member_id),
      getMemberOnboarding(env, session.member_id),
    ]);

    const msgKey = url.searchParams.get('msg') ?? '';
    const spanishFlash: Record<string, string> = {
      saved: 'Guardado.',
      chat_done: 'Agregado a tu lista.',
    };
    const flash =
      onboarding.preferred_lang === 'es'
        ? spanishFlash[msgKey] ?? MEMBER_FLASH_MESSAGES[msgKey]
        : MEMBER_FLASH_MESSAGES[msgKey];

    // NEVER decrypt or include recipient data on GET /me
    const html = renderPersonPage({
      memberName: session.member_name,
      settings,
      drawn: Boolean(settings.draw_run_at),
      wishlistText: interests?.wishlist_text ?? '',
      notesText: interests?.notes_text ?? '',
      wishlistUpdatedAt: interests?.updated_at ?? null,
      flash,
      onboardingCompleted: Boolean(onboarding.completed_at),
      lang: onboarding.preferred_lang,
      config,
    });
    return htmlResponse(method === 'HEAD' ? '' : html, 200);
  }

  // ---- Save wishlist `POST /me/wishlist` ----
  if (pathname === '/me/wishlist' && method === 'POST') {
    const session = await getMemberSession(request, env);
    const wantsJson = (request.headers.get('Accept') ?? '').includes('application/json');
    if (!session) {
      return wantsJson ? jsonResponse({ error: 'Not signed in' }, 401) : redirectResponse('/', 303);
    }
    if (!verifySameOrigin(request)) {
      return wantsJson ? jsonResponse({ error: 'Forbidden' }, 403) : redirectResponse('/me', 303);
    }

    let wishlistText = '';
    let notesText = '';
    const contentType = request.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as {
        wishlist_text?: string;
        notes_text?: string;
      };
      wishlistText = String(body.wishlist_text ?? '');
      notesText = String(body.notes_text ?? '');
    } else {
      const form = await request.formData();
      wishlistText = String(form.get('wishlist_text') ?? '');
      notesText = String(form.get('notes_text') ?? '');
    }

    const updatedAt = await saveMemberInterests(env, session.member_id, {
      wishlist_text: wishlistText,
      notes_text: notesText,
    });

    if (wantsJson) {
      return jsonResponse({
        ok: true,
        updated_at: updatedAt,
        saved_label: `Saved ${formatDateLong(updatedAt)}.`,
      });
    }
    return redirectResponse('/me?msg=saved', 303);
  }

  // ---- No-JS reveal fallback `POST /me/reveal` ----
  if (pathname === '/me/reveal' && method === 'POST') {
    const session = await getMemberSession(request, env);
    if (!session) return redirectResponse('/', 303);
    if (!verifySameOrigin(request)) return redirectResponse('/me', 303);

    const [settings, interests, match, onboarding] = await Promise.all([
      getSettings(env),
      getMemberInterests(env, session.member_id),
      getDecryptedMatchForMember(env, session),
      getMemberOnboarding(env, session.member_id),
    ]);

    const html = renderPersonPage({
      memberName: session.member_name,
      settings,
      drawn: match.drawn,
      wishlistText: interests?.wishlist_text ?? '',
      notesText: interests?.notes_text ?? '',
      wishlistUpdatedAt: interests?.updated_at ?? null,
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
      wishlist_text?: unknown;
      notes_text?: unknown;
    };
    const wishlist_text = typeof body.wishlist_text === 'string' ? body.wishlist_text : '';
    const notes_text = typeof body.notes_text === 'string' ? body.notes_text : '';

    const updatedAt = await saveMemberInterests(env, session.member_id, {
      wishlist_text,
      notes_text,
    });
    await markOnboardingCompleted(env, session.member_id);

    return jsonResponse({ ok: true, updated_at: updatedAt });
  }

  return null;
}
