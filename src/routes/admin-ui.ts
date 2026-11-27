import {
  adminTokenProblem,
  createAdminSession,
  fulfillRelinkRequest,
  getMemberSession,
  isAdminUiAuthenticated,
  mintMagicLink,
  revokeAdminSession,
  revokeAllMemberSessions,
} from '../auth';
import { getAppConfig } from '../config';
import { timingSafeEqual } from '../crypto';
import {
  addExclusion,
  countAssignments,
  createMember,
  deleteMember,
  executeEncryptedDraw,
  getSettings,
  listClaimEvents,
  listExclusions,
  listMemberSummaries,
  listPendingRelinkRequests,
  removeExclusion,
  seedFakeSamplePeople,
  updateMember,
  updateSettings,
} from '../data';
import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  adminCookieName,
  buildClearCookie,
  buildSessionCookie,
  htmlResponse,
  linkOrigin,
  redirectResponse,
  verifySameOrigin,
} from '../http';
import type { Env, MintedLinkResult } from '../types';
import { renderAdminGate, renderAdminPage } from '../views/admin';

async function renderAdminDashboard(
  request: Request,
  env: Env,
  extras?: {
    flash?: string;
    error?: string;
    drawError?: string;
    mintedLink?: MintedLinkResult | null;
  }
): Promise<Response> {
  const [settings, members, exclusions, relinkRequests, claimEvents, memberSession, assignmentCount] =
    await Promise.all([
      getSettings(env),
      listMemberSummaries(env),
      listExclusions(env),
      listPendingRelinkRequests(env),
      listClaimEvents(env, null, 30),
      getMemberSession(request, env),
      countAssignments(env),
    ]);

  const { appTitle } = getAppConfig(env);
  const html = renderAdminPage({
    settings,
    members,
    assignmentCount,
    exclusions,
    relinkRequests,
    claimEvents,
    hasMemberSession: Boolean(memberSession),
    appTitle,
    flash: extras?.flash,
    error: extras?.error,
    drawError: extras?.drawError,
    mintedLink: extras?.mintedLink,
  });
  return htmlResponse(html, 200);
}

const ADMIN_FLASH: Record<string, string> = {
  settings_saved: 'Saved.',
  person_added: 'Person added.',
  person_saved: 'Person updated.',
  person_removed: 'Person removed.',
  exclusion_added: 'Pair added.',
  exclusion_removed: 'Pair removed.',
  sessions_revoked: 'Signed out on all devices.',
  fake_seeded: 'Added fake sample people for testing.',
};

/** Handle `/admin` and `/admin/*` human UI routes. Never displays or reads match pairings. */
export async function handleAdminUiRoutes(
  request: Request,
  env: Env,
  url: URL
): Promise<Response | null> {
  const { pathname } = url;
  if (pathname !== '/admin' && !pathname.startsWith('/admin/')) return null;

  const method = request.method.toUpperCase();
  const { appTitle } = getAppConfig(env);

  // ---- Admin login `POST /admin/login` ----
  if (pathname === '/admin/login' && method === 'POST') {
    if (!verifySameOrigin(request)) {
      return htmlResponse(renderAdminGate("That request couldn't be verified. Try again.", appTitle), 403);
    }
    if (!env.ADMIN_TOKEN || adminTokenProblem(env)) {
      return htmlResponse(
        renderAdminGate(
          'Admin password is not set up correctly on this server. It must be at least 32 characters.',
          appTitle
        ),
        503
      );
    }
    const form = await request.formData();
    const password = String(form.get('password') ?? '');
    const ok = password.length > 0 && (await timingSafeEqual(password, env.ADMIN_TOKEN));
    if (!ok) {
      return htmlResponse(renderAdminGate("That password didn't work.", appTitle), 401);
    }

    const rawSession = await createAdminSession(env);
    const cookie = buildSessionCookie(
      request,
      adminCookieName(request),
      rawSession,
      ADMIN_SESSION_MAX_AGE_SECONDS
    );
    return redirectResponse('/admin', 303, { 'Set-Cookie': cookie });
  }

  // ---- Admin logout `POST /admin/logout` ----
  if (pathname === '/admin/logout' && method === 'POST') {
    if (!verifySameOrigin(request)) return redirectResponse('/admin', 303);
    await revokeAdminSession(request, env);
    const clearCookie = buildClearCookie(request, adminCookieName(request));
    return redirectResponse('/admin', 303, { 'Set-Cookie': clearCookie });
  }

  // ---- Require admin authentication for everything below ----
  const authed = await isAdminUiAuthenticated(request, env);
  if (!authed) {
    if (pathname === '/admin' && (method === 'GET' || method === 'HEAD')) {
      const html = renderAdminGate(undefined, appTitle);
      return htmlResponse(method === 'HEAD' ? '' : html, 200);
    }
    return redirectResponse('/admin', 303);
  }

  // ---- Admin home `GET /admin` ----
  if (pathname === '/admin' && (method === 'GET' || method === 'HEAD')) {
    const msgKey = url.searchParams.get('msg') ?? '';
    let flash = ADMIN_FLASH[msgKey];
    const drawCount = url.searchParams.get('draw_count');
    if (msgKey === 'draw_done' && drawCount) {
      flash = `Draw done for ${drawCount} people.`;
    }
    const res = await renderAdminDashboard(request, env, { flash });
    if (method === 'HEAD') {
      return new Response(null, { status: res.status, headers: res.headers });
    }
    return res;
  }

  // All remaining admin UI routes are state-changing POSTs
  if (method !== 'POST') {
    return redirectResponse('/admin', 303);
  }
  if (!verifySameOrigin(request)) {
    return renderAdminDashboard(request, env, {
      error: "That request couldn't be verified. Try again.",
    });
  }

  // ---- Settings ----
  if (pathname === '/admin/settings') {
    const form = await request.formData();
    await updateSettings(env, {
      season_label: String(form.get('season_label') ?? ''),
      budget_text: String(form.get('budget_text') ?? ''),
      exchange_date: String(form.get('exchange_date') ?? ''),
    });
    return redirectResponse('/admin?msg=settings_saved', 303);
  }

  // ---- Add member ----
  if (pathname === '/admin/members') {
    const form = await request.formData();
    const name = String(form.get('name') ?? '').trim();
    if (!name) {
      return renderAdminDashboard(request, env, { error: 'Enter a name first.' });
    }
    await createMember(env, {
      name,
      phone: String(form.get('phone') ?? ''),
      email: String(form.get('email') ?? ''),
    });
    return redirectResponse('/admin?msg=person_added', 303);
  }

  // ---- Edit member ----
  const editMatch = /^\/admin\/members\/([^/]+)\/edit$/.exec(pathname);
  if (editMatch) {
    const memberId = decodeURIComponent(editMatch[1]);
    const form = await request.formData();
    await updateMember(env, memberId, {
      name: String(form.get('name') ?? ''),
      phone: String(form.get('phone') ?? ''),
      email: String(form.get('email') ?? ''),
    });
    return redirectResponse('/admin?msg=person_saved', 303);
  }

  // ---- Delete member ----
  const deleteMatch = /^\/admin\/members\/([^/]+)\/delete$/.exec(pathname);
  if (deleteMatch) {
    const memberId = decodeURIComponent(deleteMatch[1]);
    await deleteMember(env, memberId);
    return redirectResponse('/admin?msg=person_removed', 303);
  }

  // ---- Mint link (rendered inline once, never stored plaintext) ----
  const mintMatch = /^\/admin\/members\/([^/]+)\/mint$/.exec(pathname);
  if (mintMatch) {
    const memberId = decodeURIComponent(mintMatch[1]);
    const form = await request.formData();
    const kind = String(form.get('kind') ?? '') === 'relink' ? 'relink' : 'invite';
    const minted = await mintMagicLink(env, linkOrigin(env, url), memberId, kind);
    if (!minted) {
      return renderAdminDashboard(request, env, { error: 'That person was not found.' });
    }
    return renderAdminDashboard(request, env, {
      mintedLink: minted,
      flash: `Link ready for ${minted.member_name}.`,
    });
  }

  // ---- Revoke all sessions for a member ----
  const revokeMatch = /^\/admin\/members\/([^/]+)\/revoke-sessions$/.exec(pathname);
  if (revokeMatch) {
    const memberId = decodeURIComponent(revokeMatch[1]);
    await revokeAllMemberSessions(env, memberId);
    return redirectResponse('/admin?msg=sessions_revoked', 303);
  }

  // ---- Exclusions ----
  if (pathname === '/admin/exclusions') {
    const form = await request.formData();
    const res = await addExclusion(
      env,
      String(form.get('member_a') ?? ''),
      String(form.get('member_b') ?? '')
    );
    if (!res.ok) {
      return renderAdminDashboard(request, env, { error: res.error });
    }
    return redirectResponse('/admin?msg=exclusion_added', 303);
  }

  if (pathname === '/admin/exclusions/delete') {
    const form = await request.formData();
    await removeExclusion(
      env,
      String(form.get('member_a') ?? ''),
      String(form.get('member_b') ?? '')
    );
    return redirectResponse('/admin?msg=exclusion_removed', 303);
  }

  // ---- Run draw / Re-run draw ----
  if (pathname === '/admin/draw') {
    const form = await request.formData();
    const isRerun = String(form.get('rerun') ?? '') === '1';

    if (isRerun) {
      const ackReplace = String(form.get('ack_replace') ?? '') === '1';
      const ackNotified = String(form.get('ack_notified') ?? '') === '1';
      if (!ackReplace || !ackNotified) {
        return renderAdminDashboard(request, env, {
          drawError: 'Check both confirmation boxes before replacing all matches.',
        });
      }

      const confirmPhrase = String(form.get('confirm_redraw') ?? '').trim().toUpperCase();
      if (confirmPhrase !== 'REPLACE ALL MATCHES') {
        return renderAdminDashboard(request, env, {
          drawError: 'Type REPLACE ALL MATCHES to replace all matches.',
        });
      }

      const confirmPassword = String(form.get('confirm_password') ?? '');
      const pwOk =
        confirmPassword.length > 0 &&
        typeof env.ADMIN_TOKEN === 'string' &&
        (await timingSafeEqual(confirmPassword, env.ADMIN_TOKEN));
      if (!pwOk) {
        return renderAdminDashboard(request, env, {
          drawError: 'Re-enter your admin password correctly to replace all matches.',
        });
      }
    }

    const res = await executeEncryptedDraw(env, { allowRerun: isRerun });
    if (!res.ok) {
      return renderAdminDashboard(request, env, { drawError: res.error });
    }
    return redirectResponse(`/admin?msg=draw_done&draw_count=${res.count}`, 303);
  }

  // ---- Fulfill re-link request ----
  const fulfillMatch = /^\/admin\/relinks\/([^/]+)\/fulfill$/.exec(pathname);
  if (fulfillMatch) {
    const reqId = decodeURIComponent(fulfillMatch[1]);
    const res = await fulfillRelinkRequest(env, linkOrigin(env, url), reqId);
    if (!res.ok) {
      return renderAdminDashboard(request, env, { error: 'That request was already handled.' });
    }
    return renderAdminDashboard(request, env, {
      mintedLink: res.link,
      flash: `New link ready for ${res.link.member_name}.`,
    });
  }

  // ---- Seed fake sample people (testing only) ----
  if (pathname === '/admin/seed-fake') {
    await seedFakeSamplePeople(env);
    return redirectResponse('/admin?msg=fake_seeded', 303);
  }

  return redirectResponse('/admin', 303);
}
