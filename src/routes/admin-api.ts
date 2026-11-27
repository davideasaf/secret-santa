import {
  adminTokenProblem,
  fulfillRelinkRequest,
  mintMagicLink,
  revokeAllMemberSessions,
  verifyAdminBearer,
} from '../auth';
import {
  ackClaimEvents,
  addExclusion,
  adminReplaceUnclaimedWishlistItems,
  countAssignments,
  countPinnedAssignments,
  createMember,
  deleteMember,
  executeEncryptedDraw,
  getSettings,
  listAdminWishlists,
  listClaimEvents,
  listExclusions,
  listMemberSummaries,
  listPendingRelinkRequests,
  removeExclusion,
  removePinnedAssignment,
  seedFakeSamplePeople,
  setMemberPreferences,
  setPinnedAssignment,
  updateMember,
  updateSettings,
} from '../data';
import { jsonResponse, linkOrigin } from '../http';
import type { Env } from '../types';

/**
 * Machine Admin API (`/api/admin/*`) — authenticated ONLY via `Authorization: Bearer <ADMIN_TOKEN>`.
 * Never sits under `/admin/*` so Cloudflare Access (if attached later) never blocks automation clients.
 *
 * SECURITY INVARIANT: No route here ever reads, decrypts, or returns recipient IDs,
 * recipient names, or assignment ciphertext.
 */
export async function handleAdminApiRoutes(
  request: Request,
  env: Env,
  url: URL
): Promise<Response | null> {
  const { pathname } = url;
  if (!pathname.startsWith('/api/admin/')) return null;

  const tokenProblem = adminTokenProblem(env);
  if (tokenProblem) {
    return jsonResponse({ error: tokenProblem }, 503);
  }

  const authorized = await verifyAdminBearer(request, env);
  if (!authorized) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const method = request.method.toUpperCase();
  const origin = linkOrigin(env, url);

  // ---- Settings ----
  if (pathname === '/api/admin/settings') {
    if (method === 'GET') {
      const settings = await getSettings(env);
      return jsonResponse({ settings });
    }
    if (method === 'PUT' || method === 'PATCH' || method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        budget_text?: string;
        exchange_date?: string;
        season_label?: string;
      };
      const settings = await updateSettings(env, body);
      return jsonResponse({ settings });
    }
  }

  // ---- Members collection ----
  if (pathname === '/api/admin/members') {
    if (method === 'GET') {
      const members = await listMemberSummaries(env);
      return jsonResponse({ members });
    }
    if (method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        name?: string;
        phone?: string;
        email?: string;
      };
      if (!body.name || !body.name.trim()) {
        return jsonResponse({ error: 'Name is required.' }, 400);
      }
      const member = await createMember(env, {
        name: body.name,
        phone: body.phone,
        email: body.email,
      });
      return jsonResponse({ member }, 201);
    }
  }

  // ---- Member item routes `/api/admin/members/:id...` ----
  const memberMintMatch = /^\/api\/admin\/members\/([^/]+)\/mint$/.exec(pathname);
  if (memberMintMatch && method === 'POST') {
    const memberId = decodeURIComponent(memberMintMatch[1]);
    const body = (await request.json().catch(() => ({}))) as { kind?: string };
    const kind = body.kind === 'relink' ? 'relink' : 'invite';
    const minted = await mintMagicLink(env, origin, memberId, kind);
    if (!minted) {
      return jsonResponse({ error: 'Member not found.' }, 404);
    }
    return jsonResponse(minted, 201);
  }

  const memberRevokeMatch = /^\/api\/admin\/members\/([^/]+)\/revoke-sessions$/.exec(pathname);
  if (memberRevokeMatch && method === 'POST') {
    const memberId = decodeURIComponent(memberRevokeMatch[1]);
    const revokedCount = await revokeAllMemberSessions(env, memberId);
    return jsonResponse({ ok: true, revoked_count: revokedCount });
  }

  const memberPrefsMatch = /^\/api\/admin\/members\/([^/]+)\/preferences$/.exec(pathname);
  if (memberPrefsMatch && (method === 'PATCH' || method === 'PUT')) {
    const memberId = decodeURIComponent(memberPrefsMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      preferred_lang?: unknown;
      is_kid?: unknown;
    };
    const prefs: { preferred_lang?: 'en' | 'es'; is_kid?: boolean } = {};
    if (body.preferred_lang === 'en' || body.preferred_lang === 'es') {
      prefs.preferred_lang = body.preferred_lang;
    }
    if (typeof body.is_kid === 'boolean') {
      prefs.is_kid = body.is_kid;
    }
    const updated = await setMemberPreferences(env, memberId, prefs);
    if (!updated) return jsonResponse({ error: 'Member not found.' }, 404);
    return jsonResponse({ ok: true, ...updated });
  }

  const memberItemMatch = /^\/api\/admin\/members\/([^/]+)$/.exec(pathname);
  if (memberItemMatch) {
    const memberId = decodeURIComponent(memberItemMatch[1]);
    if (method === 'PATCH' || method === 'PUT') {
      const body = (await request.json().catch(() => ({}))) as {
        name?: string;
        phone?: string;
        email?: string;
      };
      const updated = await updateMember(env, memberId, body);
      if (!updated) return jsonResponse({ error: 'Member not found.' }, 404);
      return jsonResponse({ member: updated });
    }
    if (method === 'DELETE') {
      const deleted = await deleteMember(env, memberId);
      if (!deleted) return jsonResponse({ error: 'Member not found.' }, 404);
      return jsonResponse({ ok: true });
    }
  }

  // ---- Pinned assignments (machine API counts/status only, never exposes pairings) ----
  if (pathname === '/api/admin/pins') {
    if (method === 'GET') {
      const count = await countPinnedAssignments(env);
      return jsonResponse({ count });
    }
    if (method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        giver_id?: unknown;
        recipient_id?: unknown;
      };
      const giverId = typeof body.giver_id === 'string' ? body.giver_id.trim() : '';
      const recipientId = typeof body.recipient_id === 'string' ? body.recipient_id.trim() : '';
      const res = await setPinnedAssignment(env, giverId, recipientId);
      if (!res.ok) return jsonResponse({ error: res.error }, res.status);
      return jsonResponse({ ok: true, count: res.count }, 201);
    }
    if (method === 'DELETE') {
      const body = (await request.json().catch(() => ({}))) as { giver_id?: unknown };
      const giverId = typeof body.giver_id === 'string' ? body.giver_id.trim() : undefined;
      const res = await removePinnedAssignment(env, giverId);
      return jsonResponse({ ok: true, ...res });
    }
  }

  // ---- Exclusions ----
  if (pathname === '/api/admin/exclusions') {
    if (method === 'GET') {
      const exclusions = await listExclusions(env);
      return jsonResponse({ exclusions });
    }
    if (method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        member_a?: string;
        member_b?: string;
      };
      const res = await addExclusion(env, String(body.member_a ?? ''), String(body.member_b ?? ''));
      if (!res.ok) return jsonResponse({ error: res.error }, 400);
      return jsonResponse({ ok: true }, 201);
    }
    if (method === 'DELETE') {
      const body = (await request.json().catch(() => ({}))) as {
        member_a?: string;
        member_b?: string;
      };
      const removed = await removeExclusion(
        env,
        String(body.member_a ?? ''),
        String(body.member_b ?? '')
      );
      return jsonResponse({ ok: true, removed });
    }
  }

  // ---- Draw (never returns pairings) ----
  if (pathname === '/api/admin/draw') {
    if (method === 'GET') {
      const [settings, members, assignmentCount] = await Promise.all([
        getSettings(env),
        listMemberSummaries(env),
        countAssignments(env),
      ]);
      const drawn = Boolean(settings.draw_run_at);
      return jsonResponse({
        drawn,
        draw_run_at: settings.draw_run_at,
        count: members.length,
        member_count: members.length,
        assignment_count: assignmentCount,
        draw_size: settings.draw_size,
        needs_redraw:
          drawn &&
          (assignmentCount !== members.length ||
            (settings.draw_size !== null && settings.draw_size !== members.length)),
      });
    }
    if (method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { rerun?: unknown };
      // Only literal true or "true" confirms a redraw (never the string "false").
      const allowRerun = body.rerun === true || body.rerun === 'true';
      const res = await executeEncryptedDraw(env, { allowRerun });
      if (!res.ok) {
        return jsonResponse({ error: res.error }, res.status);
      }
      return jsonResponse({ ok: true, count: res.count });
    }
  }

  // ---- Re-link requests ----
  if (pathname === '/api/admin/relink-requests' && method === 'GET') {
    const requests = await listPendingRelinkRequests(env);
    return jsonResponse({ requests });
  }

  const fulfillMatch = /^\/api\/admin\/relink-requests\/([^/]+)\/fulfill$/.exec(pathname);
  if (fulfillMatch && method === 'POST') {
    const reqId = decodeURIComponent(fulfillMatch[1]);
    const res = await fulfillRelinkRequest(env, origin, reqId);
    if (!res.ok) {
      return res.reason === 'not_found'
        ? jsonResponse({ error: 'Re-link request not found.' }, 404)
        : jsonResponse({ error: 'That request was already handled.' }, 409);
    }
    return jsonResponse(res.link, 201);
  }

  // ---- Claim notices (automation/bot polling — names, timestamps, coarse device hint ONLY) ----
  if (pathname === '/api/admin/claim-notices' && method === 'GET') {
    const since = url.searchParams.get('since');
    const events = await listClaimEvents(env, since);
    return jsonResponse({ events });
  }

  if (pathname === '/api/admin/claim-notices/ack' && method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      ids?: number[];
      up_to_id?: number;
    };
    const acknowledged = await ackClaimEvents(env, body);
    return jsonResponse({ ok: true, acknowledged });
  }

  // ---- Fake sample seeding for testing only ----
  if (pathname === '/api/admin/seed-fake' && method === 'POST') {
    const created = await seedFakeSamplePeople(env);
    return jsonResponse({ ok: true, created_count: created.length, members: created }, 201);
  }

  // ---- Admin wishlist inspection & safe unclaimed migration (NO claims, NO matches, NO scores) ----
  if (pathname === '/api/admin/wishlists' && method === 'GET') {
    const members = await listAdminWishlists(env);
    return jsonResponse({ members });
  }

  const adminWishlistItemsMatch = /^\/api\/admin\/members\/([^/]+)\/wishlist-items$/.exec(pathname);
  if (adminWishlistItemsMatch && method === 'PUT') {
    const memberId = decodeURIComponent(adminWishlistItemsMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      items?: unknown;
      notes_text?: unknown;
    };
    if (!Array.isArray(body.items)) {
      return jsonResponse({ error: 'items array is required.' }, 400);
    }
    const items = body.items
      .filter((entry): entry is { title: string; url?: string; notes?: string } =>
        Boolean(entry) && typeof (entry as { title?: unknown }).title === 'string'
      )
      .map((entry) => ({
        title: entry.title,
        url: typeof entry.url === 'string' ? entry.url : '',
        notes: typeof entry.notes === 'string' ? entry.notes : '',
      }));
    const notes_text = typeof body.notes_text === 'string' ? body.notes_text : undefined;

    const res = await adminReplaceUnclaimedWishlistItems(env, memberId, { items, notes_text });
    if (!res.ok) {
      return jsonResponse({ error: res.error }, res.status);
    }
    return jsonResponse({ ok: true, items: res.items });
  }

  return jsonResponse({ error: 'Not found' }, 404);
}
