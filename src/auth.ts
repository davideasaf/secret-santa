import { getAppConfig } from './config';
import {
  decryptRecipient,
  generateId,
  generateToken,
  sha256Hex,
  timingSafeEqual,
} from './crypto';
import { getShopperWishlistForMember } from './data';
import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  adminCookieName,
  memberCookieName,
  parseCookies,
  parseDeviceHint,
} from './http';
import type {
  Env,
  MagicLinkRow,
  MintedLinkResult,
  SessionInfo,
  WishlistItemShopperView,
} from './types';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const RELINK_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const RELINK_RATE_LIMIT_MS = 15 * 60 * 1000; // 15 minutes

/** Look up the active member session for this request, if any. Never logs cookies. */
export async function getMemberSession(
  request: Request,
  env: Env
): Promise<SessionInfo | null> {
  const cookies = parseCookies(request);
  const rawToken = cookies[memberCookieName(request)];
  if (!rawToken || rawToken.length < 16) return null;

  const tokenHash = await sha256Hex(rawToken);
  const nowIso = new Date().toISOString();

  const row = await env.DB.prepare(
    `SELECT s.token_hash, s.member_id, s.expires_at, m.name AS member_name
     FROM sessions s
     INNER JOIN members m ON m.id = s.member_id
     WHERE s.token_hash = ?
       AND s.revoked_at IS NULL
       AND s.expires_at > ?`
  )
    .bind(tokenHash, nowIso)
    .first<SessionInfo>();

  return row ?? null;
}

/** Read-only lookup of a magic link by raw token. NEVER mutates D1. */
export async function lookupMagicLink(
  env: Env,
  rawToken: string
): Promise<(MagicLinkRow & { member_name: string }) | null> {
  if (!rawToken || rawToken.length < 16 || rawToken.length > 128) return null;
  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT ml.token_hash, ml.member_id, ml.kind, ml.expires_at, ml.used_at,
            ml.invalidated_at, ml.claim_id, ml.created_at, m.name AS member_name
     FROM magic_links ml
     INNER JOIN members m ON m.id = ml.member_id
     WHERE ml.token_hash = ?`
  )
    .bind(tokenHash)
    .first<MagicLinkRow & { member_name: string }>();

  return row ?? null;
}

export type ClaimResult =
  | { ok: true; memberId: string; sessionToken: string }
  | { ok: false; reason: 'invalid_or_used' };

/**
 * Atomically redeem an unused, unexpired, non-invalidated magic link and create
 * a new independent 256-bit session in one D1 transaction (batch).
 * If session creation fails, D1 rolls back the batch so the invite remains usable.
 */
export async function claimMagicLinkAtomic(
  request: Request,
  env: Env,
  rawToken: string,
  previousSessionHash?: string | null
): Promise<ClaimResult> {
  if (!rawToken || rawToken.length < 16 || rawToken.length > 128) {
    return { ok: false, reason: 'invalid_or_used' };
  }

  const linkHash = await sha256Hex(rawToken);
  const sessionToken = generateToken();
  const sessionHash = await sha256Hex(sessionToken);
  const claimId = generateId();
  const now = new Date();
  const nowIso = now.toISOString();
  const sessionExpiresIso = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString();
  const deviceHint = parseDeviceHint(request.headers.get('User-Agent'));

  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE magic_links
       SET used_at = ?, claim_id = ?
       WHERE token_hash = ?
         AND used_at IS NULL
         AND invalidated_at IS NULL
         AND expires_at > ?
       RETURNING member_id, kind`
    ).bind(nowIso, claimId, linkHash, nowIso),
    env.DB.prepare(
      `INSERT INTO sessions (token_hash, member_id, expires_at, created_at, device_hint)
       SELECT ?, member_id, ?, ?, ?
       FROM magic_links
       WHERE token_hash = ? AND claim_id = ?`
    ).bind(sessionHash, sessionExpiresIso, nowIso, deviceHint, linkHash, claimId),
    env.DB.prepare(
      `INSERT INTO claim_events (member_id, claimed_at, device_hint)
       SELECT member_id, ?, ?
       FROM magic_links
       WHERE token_hash = ? AND claim_id = ?`
    ).bind(nowIso, deviceHint, linkHash, claimId),
  ];

  // If switching people on a shared device, revoke the previous browser session in the same batch
  // only if this claim succeeded (guarded via EXISTS on claim_id).
  if (previousSessionHash) {
    statements.push(
      env.DB.prepare(
        `UPDATE sessions
         SET revoked_at = ?
         WHERE token_hash = ?
           AND revoked_at IS NULL
           AND EXISTS (SELECT 1 FROM magic_links WHERE token_hash = ? AND claim_id = ?)`
      ).bind(nowIso, previousSessionHash, linkHash, claimId)
    );
  }

  const results = await env.DB.batch(statements);
  const updateResult = results[0];
  const rows = (updateResult.results ?? []) as Array<{ member_id: string; kind: string }>;

  if (rows.length !== 1) {
    return { ok: false, reason: 'invalid_or_used' };
  }

  return {
    ok: true,
    memberId: rows[0].member_id,
    sessionToken,
  };
}

/** Revoke only the current browser's member session. */
export async function revokeCurrentMemberSession(
  request: Request,
  env: Env
): Promise<void> {
  const cookies = parseCookies(request);
  const rawToken = cookies[memberCookieName(request)];
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken);
  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`
  )
    .bind(nowIso, tokenHash)
    .run();
}

/** Revoke all sessions for a specific member (e.g., lost device). */
export async function revokeAllMemberSessions(
  env: Env,
  memberId: string
): Promise<number> {
  const nowIso = new Date().toISOString();
  const res = await env.DB.prepare(
    `UPDATE sessions SET revoked_at = ? WHERE member_id = ? AND revoked_at IS NULL`
  )
    .bind(nowIso, memberId)
    .run();
  return res.meta?.changes ?? 0;
}

export type RelinkRequestOutcome =
  | { status: 'created'; memberName: string }
  | { status: 'already_requested'; memberName: string }
  | { status: 'unknown' };

/**
 * Request a re-link using a previously issued (used/expired/invalidated) token.
 * Enforces: at most 1 pending request per member AND at most 1 request per member per 15 minutes.
 */
export async function createRelinkRequestFromToken(
  env: Env,
  rawToken: string,
  nowMs = Date.now()
): Promise<RelinkRequestOutcome> {
  const link = await lookupMagicLink(env, rawToken);
  if (!link) return { status: 'unknown' };

  const memberId = link.member_id;
  const memberName = link.member_name;
  const nowIso = new Date(nowMs).toISOString();
  const windowCutoffIso = new Date(nowMs - RELINK_RATE_LIMIT_MS).toISOString();

  const rateKey = `relink:${memberId}`;
  const reqId = generateId();

  // One guarded insert: no pending request, no request in the last 15 minutes, and no recent
  // rate-limit window. The partial unique index (one pending row per member) backs this up
  // under concurrency; OR IGNORE turns a lost race into "already requested".
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO relink_requests (id, member_id, created_at, status)
       SELECT ?, ?, ?, 'pending'
       WHERE NOT EXISTS (
           SELECT 1 FROM relink_requests
           WHERE member_id = ? AND (status = 'pending' OR created_at > ?)
         )
         AND NOT EXISTS (
           SELECT 1 FROM rate_limits WHERE key = ? AND window_start > ?
         )
       RETURNING id`
    ).bind(reqId, memberId, nowIso, memberId, windowCutoffIso, rateKey, windowCutoffIso),
    env.DB.prepare(
      `INSERT INTO rate_limits (key, window_start, count)
       SELECT ?, ?, 1
       WHERE EXISTS (SELECT 1 FROM relink_requests WHERE id = ?)
       ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1`
    ).bind(rateKey, nowIso, reqId),
  ]);

  if ((results[0].results ?? []).length !== 1) {
    return { status: 'already_requested', memberName };
  }

  return { status: 'created', memberName };
}

/**
 * Mint a new magic link for a member (7d invite or 24h relink).
 * Invalidates any older pending links for that member and marks pending relink requests fulfilled.
 * Stores ONLY the SHA-256 hash; returns the raw URL once to the caller.
 */
export async function mintMagicLink(
  env: Env,
  origin: string,
  memberId: string,
  kind: 'invite' | 'relink'
): Promise<MintedLinkResult | null> {
  const member = await env.DB.prepare(`SELECT id, name FROM members WHERE id = ?`)
    .bind(memberId)
    .first<{ id: string; name: string }>();
  if (!member) return null;

  const link = await newLinkParts(kind);

  await env.DB.batch([
    // Invalidate older unused pending links for this member
    env.DB.prepare(
      `UPDATE magic_links
       SET invalidated_at = ?
       WHERE member_id = ?
         AND used_at IS NULL
         AND invalidated_at IS NULL`
    ).bind(link.nowIso, memberId),
    // Insert the new hashed link
    env.DB.prepare(
      `INSERT INTO magic_links (token_hash, member_id, kind, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(link.tokenHash, memberId, kind, link.expiresAt, link.nowIso),
    // Also fulfill any pending relink requests for this member when a fresh link is minted
    env.DB.prepare(
      `UPDATE relink_requests
       SET status = 'fulfilled', fulfilled_link_hash = ?
       WHERE member_id = ? AND status = 'pending'`
    ).bind(link.tokenHash, memberId),
  ]);

  return {
    url: `${origin}/join/${link.rawToken}`,
    member_id: member.id,
    member_name: member.name,
    expires_at: link.expiresAt,
    kind,
  };
}

export type FulfillRelinkResult =
  | { ok: true; link: MintedLinkResult }
  | { ok: false; reason: 'not_found' | 'already_handled' };

/**
 * Fulfill one pending re-link request with a fresh 24h link.
 * The pending -> fulfilled transition comes first in one D1 batch; invalidating older links
 * and inserting the new one only happen if that transition succeeded. A retry of an
 * already-fulfilled request changes nothing, so the link already sent keeps working.
 */
export async function fulfillRelinkRequest(
  env: Env,
  origin: string,
  requestId: string
): Promise<FulfillRelinkResult> {
  const req = await env.DB.prepare(
    `SELECT rr.id, rr.member_id, rr.status, m.name AS member_name
     FROM relink_requests rr
     INNER JOIN members m ON m.id = rr.member_id
     WHERE rr.id = ?`
  )
    .bind(requestId)
    .first<{ id: string; member_id: string; status: string; member_name: string }>();
  if (!req) return { ok: false, reason: 'not_found' };
  if (req.status !== 'pending') return { ok: false, reason: 'already_handled' };

  const link = await newLinkParts('relink');
  const fulfilledByThisCall = `EXISTS (
    SELECT 1 FROM relink_requests WHERE id = ? AND fulfilled_link_hash = ?
  )`;

  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE relink_requests
       SET status = 'fulfilled', fulfilled_link_hash = ?
       WHERE id = ? AND member_id = ? AND status = 'pending'
       RETURNING id`
    ).bind(link.tokenHash, req.id, req.member_id),
    env.DB.prepare(
      `UPDATE magic_links
       SET invalidated_at = ?
       WHERE member_id = ?
         AND used_at IS NULL
         AND invalidated_at IS NULL
         AND ${fulfilledByThisCall}`
    ).bind(link.nowIso, req.member_id, req.id, link.tokenHash),
    env.DB.prepare(
      `INSERT INTO magic_links (token_hash, member_id, kind, expires_at, created_at)
       SELECT ?, ?, 'relink', ?, ?
       WHERE ${fulfilledByThisCall}`
    ).bind(link.tokenHash, req.member_id, link.expiresAt, link.nowIso, req.id, link.tokenHash),
  ]);

  if ((results[0].results ?? []).length !== 1) {
    return { ok: false, reason: 'already_handled' };
  }

  return {
    ok: true,
    link: {
      url: `${origin}/join/${link.rawToken}`,
      member_id: req.member_id,
      member_name: req.member_name,
      expires_at: link.expiresAt,
      kind: 'relink',
    },
  };
}

async function newLinkParts(kind: 'invite' | 'relink') {
  const rawToken = generateToken();
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const ttl = kind === 'relink' ? RELINK_TTL_MS : INVITE_TTL_MS;
  return {
    rawToken,
    tokenHash,
    nowIso: new Date(now).toISOString(),
    expiresAt: new Date(now + ttl).toISOString(),
  };
}

/**
 * Decrypt the recipient ONLY for the authenticated giver (session.member_id).
 * Never called by any admin route, admin UI, or claim-notices handler.
 */
export async function getDecryptedMatchForMember(
  env: Env,
  session: SessionInfo
): Promise<{
  drawn: boolean;
  recipient?: {
    id: string;
    name: string;
    wishlist_text: string;
    notes_text: string;
    items: WishlistItemShopperView[];
  };
}> {
  const settings = await env.DB.prepare(`SELECT draw_run_at FROM settings WHERE id = 1`)
    .first<{ draw_run_at: string | null }>();
  if (!settings?.draw_run_at) {
    return { drawn: false };
  }

  const row = await env.DB.prepare(
    `SELECT giver_id, recipient_ciphertext, iv FROM assignments WHERE giver_id = ?`
  )
    .bind(session.member_id)
    .first<{ giver_id: string; recipient_ciphertext: string; iv: string }>();

  if (!row) {
    return { drawn: false };
  }

  if (!env.MATCH_SECRET) {
    throw new Error('MATCH_SECRET is not configured');
  }

  // Strictly bind decryption to session.member_id
  const recipientId = await decryptRecipient(
    env.MATCH_SECRET,
    session.member_id,
    row.recipient_ciphertext,
    row.iv
  );

  const shopperView = await getShopperWishlistForMember(env, session.member_id, recipientId);
  const recipient = await env.DB.prepare(
    `SELECT m.name, COALESCE(i.wishlist_text, '') AS wishlist_text, COALESCE(i.notes_text, '') AS notes_text
     FROM members m
     LEFT JOIN interests i ON i.member_id = m.id
     WHERE m.id = ?`
  )
    .bind(recipientId)
    .first<{ name: string; wishlist_text: string; notes_text: string }>();

  if (!recipient) {
    return { drawn: false };
  }

  return {
    drawn: true,
    recipient: {
      id: recipientId,
      name: recipient.name,
      wishlist_text: recipient.wishlist_text,
      notes_text: recipient.notes_text,
      items: shopperView?.shopper_items ?? [],
    },
  };
}

// ---- Admin Authentication ----

/** ADMIN_TOKEN must be long enough to resist guessing (generate 32 random bytes). */
export const ADMIN_TOKEN_MIN_LENGTH = 32;

export function adminTokenProblem(env: Env): string | null {
  if (!env.ADMIN_TOKEN) return 'ADMIN_TOKEN is not configured.';
  if (env.ADMIN_TOKEN.length < ADMIN_TOKEN_MIN_LENGTH) {
    return `ADMIN_TOKEN is too short. Use at least ${ADMIN_TOKEN_MIN_LENGTH} characters (openssl rand -base64 32).`;
  }
  return null;
}

/** Verify Bearer ADMIN_TOKEN for `/api/admin/*`. Never requires Cloudflare Access. */
export async function verifyAdminBearer(request: Request, env: Env): Promise<boolean> {
  if (!env.ADMIN_TOKEN || adminTokenProblem(env)) return false;
  const authHeader = request.headers.get('Authorization');
  if (!authHeader) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  return timingSafeEqual(match[1], env.ADMIN_TOKEN);
}

/** Create a hashed 7-day admin session in D1. */
export async function createAdminSession(env: Env): Promise<string> {
  const rawToken = generateToken();
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const expiresIso = new Date(now + ADMIN_SESSION_MAX_AGE_SECONDS * 1000).toISOString();
  await env.DB.prepare(
    `INSERT INTO admin_sessions (token_hash, expires_at, created_at) VALUES (?, ?, ?)`
  )
    .bind(tokenHash, expiresIso, nowIso)
    .run();
  return rawToken;
}

export async function revokeAdminSession(request: Request, env: Env): Promise<void> {
  const cookies = parseCookies(request);
  const rawToken = cookies[adminCookieName(request)];
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken);
  await env.DB.prepare(
    `UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`
  )
    .bind(new Date().toISOString(), tokenHash)
    .run();
}

function base64UrlToUint8Array(b64u: string): Uint8Array {
  const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

/**
 * Optional Cloudflare Access JWT verification for `/admin` UI only.
 * Only activates when CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD, and CF_ACCESS_ALLOWED_EMAIL
 * are configured AND the `CF-Access-Jwt-Assertion` header is present.
 */
async function verifyCloudflareAccessJwt(request: Request, env: Env): Promise<boolean> {
  const jwt = request.headers.get('CF-Access-Jwt-Assertion');
  const { allowedAccessEmails } = getAppConfig(env);
  if (
    !jwt ||
    !env.CF_ACCESS_TEAM_DOMAIN ||
    !env.CF_ACCESS_AUD ||
    allowedAccessEmails.length === 0
  ) {
    return false;
  }

  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return false;
    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0]))) as {
      kid?: string;
      alg?: string;
    };
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1]))) as {
      email?: string;
      aud?: string | string[];
      exp?: number;
      iss?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return false;
    if (!payload.email || !allowedAccessEmails.includes(payload.email.toLowerCase())) return false;
    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(env.CF_ACCESS_AUD)) return false;
    if (!payload.exp || payload.exp * 1000 <= Date.now()) return false;

    const certsUrl = `https://${env.CF_ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, '')}/cdn-cgi/access/certs`;
    const certsRes = await fetch(certsUrl);
    if (!certsRes.ok) return false;
    const certsData = (await certsRes.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
    const jwk = certsData.keys?.find((k) => k.kid === header.kid);
    if (!jwk) return false;

    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sig = base64UrlToUint8Array(parts[2]);
    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signedData);
  } catch {
    return false;
  }
}

/** Verify human admin UI auth via admin cookie (primary) or optional verified Cloudflare Access JWT. */
export async function isAdminUiAuthenticated(request: Request, env: Env): Promise<boolean> {
  const cookies = parseCookies(request);
  const rawToken = cookies[adminCookieName(request)];
  if (rawToken && rawToken.length >= 16) {
    const tokenHash = await sha256Hex(rawToken);
    const nowIso = new Date().toISOString();
    const row = await env.DB.prepare(
      `SELECT token_hash FROM admin_sessions
       WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?`
    )
      .bind(tokenHash, nowIso)
      .first<{ token_hash: string }>();
    if (row) return true;
  }

  return verifyCloudflareAccessJwt(request, env);
}
