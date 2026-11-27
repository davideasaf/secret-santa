import { encryptRecipient, generateId } from './crypto';
import { runSecretSantaDraw } from './draw';
import { canonicalPair, sanitizeHttpUrl } from './http';
import type {
  ClaimEventView,
  Env,
  ExclusionPair,
  InterestsRow,
  MemberOnboardingState,
  MemberRow,
  MemberSummary,
  OnboardingLang,
  RelinkRequestView,
  SettingsRow,
  WishlistClaimState,
  WishlistDirectoryEntry,
  WishlistItemOwnerView,
  WishlistItemShopperView,
  WishlistQualityScore,
  WishlistQualityTier,
} from './types';

/**
 * Shared D1 queries for settings, members, exclusions, relink requests, claim events,
 * and running the encrypted draw.
 *
 * SECURITY INVARIANT: Nothing in this module ever reads, decrypts, or returns
 * recipient assignments (only `countAssignments` counts rows, never reading them). Assignment decryption exists solely in `getDecryptedMatchForMember`
 * in `src/auth.ts`, bound to the authenticated member's own session.
 */

export async function getSettings(env: Env): Promise<SettingsRow> {
  const row = await env.DB.prepare(
    `SELECT id, budget_text, exchange_date, season_label, draw_run_at, draw_size, updated_at
     FROM settings WHERE id = 1`
  ).first<SettingsRow>();

  if (row) return row;

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO settings (id, budget_text, exchange_date, season_label, draw_run_at, updated_at)
     VALUES (1, '', '', 'Secret Santa 2026', NULL, ?)`
  )
    .bind(nowIso)
    .run();

  return {
    id: 1,
    budget_text: '',
    exchange_date: '',
    season_label: 'Secret Santa 2026',
    draw_run_at: null,
    draw_size: null,
    updated_at: nowIso,
  };
}

export async function updateSettings(
  env: Env,
  input: { budget_text?: string; exchange_date?: string; season_label?: string }
): Promise<SettingsRow> {
  const current = await getSettings(env);
  const budget_text =
    input.budget_text !== undefined ? input.budget_text.trim().slice(0, 120) : current.budget_text;
  const exchange_date =
    input.exchange_date !== undefined
      ? input.exchange_date.trim().slice(0, 32)
      : current.exchange_date;
  const season_label =
    input.season_label !== undefined && input.season_label.trim()
      ? input.season_label.trim().slice(0, 80)
      : current.season_label;
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE settings
     SET budget_text = ?, exchange_date = ?, season_label = ?, updated_at = ?
     WHERE id = 1`
  )
    .bind(budget_text, exchange_date, season_label, nowIso)
    .run();

  return {
    ...current,
    budget_text,
    exchange_date,
    season_label,
    updated_at: nowIso,
  };
}

/** List all members with claim timestamp, wishlist presence, preferences, and active session count. Never includes matches. */
export async function listMemberSummaries(env: Env): Promise<MemberSummary[]> {
  await Promise.all([ensureOnboardingTable(env), ensureWishlistTables(env)]);
  const nowIso = new Date().toISOString();
  const { results } = await env.DB.prepare(
    `SELECT
       m.id,
       m.name,
       m.phone,
       m.email,
       m.created_at,
       (SELECT MAX(ce.claimed_at) FROM claim_events ce WHERE ce.member_id = m.id) AS claimed_at,
       CASE
         WHEN TRIM(COALESCE(i.wishlist_text, '')) <> ''
           OR TRIM(COALESCE(i.notes_text, '')) <> ''
           OR EXISTS (SELECT 1 FROM wishlist_items wi WHERE wi.member_id = m.id)
         THEN 1 ELSE 0
       END AS has_wishlist,
       COALESCE(
         (SELECT MAX(wi.updated_at) FROM wishlist_items wi WHERE wi.member_id = m.id),
         i.updated_at
       ) AS wishlist_updated_at,
       (SELECT COUNT(*) FROM sessions s
        WHERE s.member_id = m.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions_count,
       COALESCE(o.preferred_lang, 'en') AS preferred_lang,
       COALESCE(o.is_kid, 0) AS is_kid
     FROM members m
     LEFT JOIN interests i ON i.member_id = m.id
     LEFT JOIN member_onboarding o ON o.member_id = m.id
     ORDER BY LOWER(m.name) ASC, m.created_at ASC`
  )
    .bind(nowIso)
    .all<{
      id: string;
      name: string;
      phone: string;
      email: string;
      created_at: string;
      claimed_at: string | null;
      has_wishlist: number;
      wishlist_updated_at: string | null;
      active_sessions_count: number;
      preferred_lang: string;
      is_kid: number;
    }>();

  return (results ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    created_at: r.created_at,
    claimed_at: r.claimed_at,
    has_wishlist: Boolean(r.has_wishlist),
    wishlist_updated_at: r.wishlist_updated_at,
    active_sessions_count: Number(r.active_sessions_count ?? 0),
    preferred_lang: r.preferred_lang === 'es' ? 'es' : 'en',
    is_kid: Boolean(r.is_kid),
  }));
}

export async function createMember(
  env: Env,
  input: { name: string; phone?: string; email?: string }
): Promise<MemberRow> {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error('Name is required');
  const phone = (input.phone ?? '').trim().slice(0, 40);
  const email = (input.email ?? '').trim().slice(0, 120);
  const id = generateId();
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO members (id, name, phone, email, created_at) VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, name, phone, email, nowIso)
    .run();

  return { id, name, phone, email, created_at: nowIso };
}

export async function updateMember(
  env: Env,
  memberId: string,
  input: { name?: string; phone?: string; email?: string }
): Promise<MemberRow | null> {
  const existing = await env.DB.prepare(
    `SELECT id, name, phone, email, created_at FROM members WHERE id = ?`
  )
    .bind(memberId)
    .first<MemberRow>();
  if (!existing) return null;

  const name =
    input.name !== undefined && input.name.trim()
      ? input.name.trim().slice(0, 80)
      : existing.name;
  const phone = input.phone !== undefined ? input.phone.trim().slice(0, 40) : existing.phone;
  const email = input.email !== undefined ? input.email.trim().slice(0, 120) : existing.email;

  await env.DB.prepare(`UPDATE members SET name = ?, phone = ?, email = ? WHERE id = ?`)
    .bind(name, phone, email, memberId)
    .run();

  return { ...existing, name, phone, email };
}

export async function deleteMember(env: Env, memberId: string): Promise<boolean> {
  const res = await env.DB.prepare(`DELETE FROM members WHERE id = ?`).bind(memberId).run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function listExclusions(env: Env): Promise<ExclusionPair[]> {
  const { results } = await env.DB.prepare(
    `SELECT e.member_a, e.member_b, ma.name AS member_a_name, mb.name AS member_b_name, e.created_at
     FROM exclusions e
     INNER JOIN members ma ON ma.id = e.member_a
     INNER JOIN members mb ON mb.id = e.member_b
     ORDER BY LOWER(ma.name) ASC, LOWER(mb.name) ASC`
  ).all<ExclusionPair>();
  return results ?? [];
}

export async function addExclusion(
  env: Env,
  memberA: string,
  memberB: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!memberA || !memberB || memberA === memberB) {
    return { ok: false, error: 'Pick two different people.' };
  }
  const [a, b] = canonicalPair(memberA, memberB);
  const found = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM members WHERE id IN (?, ?)`
  )
    .bind(a, b)
    .first<{ cnt: number }>();
  if (!found || Number(found.cnt) !== 2) {
    return { ok: false, error: 'Both people must exist first.' };
  }

  await env.DB.prepare(
    `INSERT OR IGNORE INTO exclusions (member_a, member_b, created_at) VALUES (?, ?, ?)`
  )
    .bind(a, b, new Date().toISOString())
    .run();
  return { ok: true };
}

export async function removeExclusion(
  env: Env,
  memberA: string,
  memberB: string
): Promise<boolean> {
  const [a, b] = canonicalPair(memberA, memberB);
  const res = await env.DB.prepare(
    `DELETE FROM exclusions WHERE member_a = ? AND member_b = ?`
  )
    .bind(a, b)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function listPendingRelinkRequests(env: Env): Promise<RelinkRequestView[]> {
  const { results } = await env.DB.prepare(
    `SELECT rr.id, rr.member_id, m.name AS member_name, rr.created_at, rr.status
     FROM relink_requests rr
     INNER JOIN members m ON m.id = rr.member_id
     WHERE rr.status = 'pending'
     ORDER BY rr.created_at DESC`
  ).all<RelinkRequestView>();
  return results ?? [];
}

export async function getRelinkRequestById(
  env: Env,
  requestId: string
): Promise<RelinkRequestView | null> {
  const row = await env.DB.prepare(
    `SELECT rr.id, rr.member_id, m.name AS member_name, rr.created_at, rr.status
     FROM relink_requests rr
     INNER JOIN members m ON m.id = rr.member_id
     WHERE rr.id = ?`
  )
    .bind(requestId)
    .first<RelinkRequestView>();
  return row ?? null;
}

/** Claim events for admin UI and automation polling — names, timestamps, coarse device hint ONLY. */
export async function listClaimEvents(
  env: Env,
  since?: string | null,
  limit = 50
): Promise<ClaimEventView[]> {
  if (since && /^\d+$/.test(since.trim())) {
    const sinceId = Number(since.trim());
    const { results } = await env.DB.prepare(
      `SELECT ce.id, m.name AS member_name, ce.claimed_at, ce.device_hint
       FROM claim_events ce
       INNER JOIN members m ON m.id = ce.member_id
       WHERE ce.id > ?
       ORDER BY ce.id ASC
       LIMIT ?`
    )
      .bind(sinceId, limit)
      .all<ClaimEventView>();
    return results ?? [];
  }

  if (since && since.trim().length > 0) {
    const { results } = await env.DB.prepare(
      `SELECT ce.id, m.name AS member_name, ce.claimed_at, ce.device_hint
       FROM claim_events ce
       INNER JOIN members m ON m.id = ce.member_id
       WHERE ce.claimed_at > ?
       ORDER BY ce.id ASC
       LIMIT ?`
    )
      .bind(since.trim(), limit)
      .all<ClaimEventView>();
    return results ?? [];
  }

  const { results } = await env.DB.prepare(
    `SELECT ce.id, m.name AS member_name, ce.claimed_at, ce.device_hint
     FROM claim_events ce
     INNER JOIN members m ON m.id = ce.member_id
     ORDER BY ce.id DESC
     LIMIT ?`
  )
    .bind(limit)
    .all<ClaimEventView>();
  return results ?? [];
}

export async function ackClaimEvents(
  env: Env,
  opts: { ids?: number[]; up_to_id?: number }
): Promise<number> {
  const nowIso = new Date().toISOString();
  if (typeof opts.up_to_id === 'number' && Number.isFinite(opts.up_to_id)) {
    const res = await env.DB.prepare(
      `UPDATE claim_events SET acked_at = ? WHERE id <= ? AND acked_at IS NULL`
    )
      .bind(nowIso, opts.up_to_id)
      .run();
    return res.meta?.changes ?? 0;
  }
  if (Array.isArray(opts.ids) && opts.ids.length > 0) {
    const cleanIds = opts.ids.filter((n) => Number.isInteger(n) && n > 0).slice(0, 100);
    if (cleanIds.length === 0) return 0;
    const placeholders = cleanIds.map(() => '?').join(', ');
    const res = await env.DB.prepare(
      `UPDATE claim_events SET acked_at = ? WHERE id IN (${placeholders}) AND acked_at IS NULL`
    )
      .bind(nowIso, ...cleanIds)
      .run();
    return res.meta?.changes ?? 0;
  }
  return 0;
}

export async function getMemberInterests(env: Env, memberId: string): Promise<InterestsRow | null> {
  const row = await env.DB.prepare(
    `SELECT member_id, wishlist_text, notes_text, interview_json, updated_at
     FROM interests WHERE member_id = ?`
  )
    .bind(memberId)
    .first<InterestsRow>();
  return row ?? null;
}

export async function saveMemberNotesOnly(
  env: Env,
  memberId: string,
  notesText: string
): Promise<string> {
  const nowIso = new Date().toISOString();
  const notes = notesText.slice(0, 4000);
  await env.DB.prepare(
    `INSERT INTO interests (member_id, wishlist_text, notes_text, interview_json, updated_at)
     VALUES (?, '', ?, '[]', ?)
     ON CONFLICT(member_id) DO UPDATE SET
       notes_text = excluded.notes_text,
       updated_at = excluded.updated_at`
  )
    .bind(memberId, notes, nowIso)
    .run();
  return nowIso;
}

export async function saveMemberInterests(
  env: Env,
  memberId: string,
  input: { wishlist_text: string; notes_text: string; interview_json?: string }
): Promise<string> {
  const nowIso = new Date().toISOString();
  const wishlist = input.wishlist_text.slice(0, 6000);
  const notes = input.notes_text.slice(0, 4000);

  if (input.interview_json !== undefined) {
    await env.DB.prepare(
      `INSERT INTO interests (member_id, wishlist_text, notes_text, interview_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(member_id) DO UPDATE SET
         wishlist_text = excluded.wishlist_text,
         notes_text = excluded.notes_text,
         interview_json = excluded.interview_json,
         updated_at = excluded.updated_at`
    )
      .bind(memberId, wishlist, notes, input.interview_json, nowIso)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO interests (member_id, wishlist_text, notes_text, interview_json, updated_at)
       VALUES (?, ?, ?, '[]', ?)
       ON CONFLICT(member_id) DO UPDATE SET
         wishlist_text = excluded.wishlist_text,
         notes_text = excluded.notes_text,
         updated_at = excluded.updated_at`
    )
      .bind(memberId, wishlist, notes, nowIso)
      .run();
  }

  return nowIso;
}

/**
 * Execute the server-side draw, encrypt every assignment with AES-GCM + HKDF(MATCH_SECRET, giver_id),
 * and store all rows atomically in one D1 batch.
 * Returns ONLY `{ ok: true, count }` or an error — NEVER returns any pairing.
 */
export async function executeEncryptedDraw(
  env: Env,
  opts: { allowRerun: boolean }
): Promise<{ ok: true; count: number } | { ok: false; error: string; status: number }> {
  if (!env.MATCH_SECRET || env.MATCH_SECRET.length < 16) {
    return { ok: false, error: 'MATCH_SECRET is not configured on this Worker.', status: 503 };
  }

  const settings = await getSettings(env);
  const observedDrawRunAt = settings.draw_run_at;
  if (observedDrawRunAt && !opts.allowRerun) {
    return {
      ok: false,
      error: 'The draw has already been run. Pass rerun confirmation to replace all matches.',
      status: 409,
    };
  }

  await ensurePinnedAssignmentsTable(env);

  const membersRes = await env.DB.prepare(`SELECT id FROM members`).all<{ id: string }>();
  const memberIds = (membersRes.results ?? []).map((m) => m.id);

  const exclRes = await env.DB.prepare(
    `SELECT member_a, member_b FROM exclusions`
  ).all<{ member_a: string; member_b: string }>();
  const exclusions: Array<[string, string]> = (exclRes.results ?? []).map((e) => [
    e.member_a,
    e.member_b,
  ]);

  const pinnedRes = await env.DB.prepare(
    `SELECT giver_id, recipient_id FROM pinned_assignments`
  ).all<{ giver_id: string; recipient_id: string }>();
  const pinned: Array<[string, string]> = (pinnedRes.results ?? []).map((p) => [
    p.giver_id,
    p.recipient_id,
  ]);

  const draw = runSecretSantaDraw(memberIds, exclusions, pinned);
  if (!draw.ok) {
    if (draw.reason === 'too_few_members') {
      return {
        ok: false,
        error: 'Add at least 3 people before running the draw.',
        status: 400,
      };
    }
    return {
      ok: false,
      error: 'No valid draw with these pairs. Remove one and try again.',
      status: 400,
    };
  }

  const nowIso = new Date().toISOString();
  const season = settings.season_label || 'Secret Santa 2026';

  const encryptedRows: Array<{ giverId: string; ciphertext: string; iv: string }> = [];
  for (const [giverId, recipientId] of draw.assignments.entries()) {
    const { ciphertext, iv } = await encryptRecipient(env.MATCH_SECRET, giverId, recipientId);
    encryptedRows.push({ giverId, ciphertext, iv });
  }

  // Guard: the settings row flips only if the draw state is still what we observed, so two
  // concurrent draws cannot both replace assignments. Every write below is gated on this
  // call's random draw_id, so the losing batch is a no-op.
  const drawId = generateId();
  const ownsDraw = `EXISTS (SELECT 1 FROM settings WHERE id = 1 AND draw_id = ?)`;
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE settings
       SET draw_run_at = ?, draw_id = ?, draw_size = ?, updated_at = ?
       WHERE id = 1 AND draw_run_at IS ?`
    ).bind(nowIso, drawId, encryptedRows.length, nowIso, observedDrawRunAt),
    env.DB.prepare(`DELETE FROM assignments WHERE ${ownsDraw}`).bind(drawId),
    ...encryptedRows.map((row) =>
      env.DB.prepare(
        `INSERT INTO assignments (giver_id, recipient_ciphertext, iv, season, created_at)
         SELECT ?, ?, ?, ?, ?
         WHERE ${ownsDraw}`
      ).bind(row.giverId, row.ciphertext, row.iv, season, nowIso, drawId)
    ),
  ];

  const results = await env.DB.batch(statements);
  if ((results[0].meta?.changes ?? 0) !== 1) {
    return {
      ok: false,
      error: 'The draw changed while this was running. Reload the page and check before trying again.',
      status: 409,
    };
  }

  return { ok: true, count: encryptedRows.length };
}

/** Number of stored assignment rows. A count only; never reads ciphertext or pairings. */
export async function countAssignments(env: Env): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM assignments`).first<{
    cnt: number;
  }>();
  return Number(row?.cnt ?? 0);
}

export async function ensurePinnedAssignmentsTable(env: Env): Promise<void> {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS pinned_assignments (
      giver_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      CHECK (giver_id <> recipient_id)
    )`
  ).run();
}

export async function countPinnedAssignments(env: Env): Promise<number> {
  await ensurePinnedAssignmentsTable(env);
  const row = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM pinned_assignments`).first<{
    cnt: number;
  }>();
  return Number(row?.cnt ?? 0);
}

export async function setPinnedAssignment(
  env: Env,
  giverId: string,
  recipientId: string
): Promise<{ ok: true; count: number } | { ok: false; error: string; status: number }> {
  if (!giverId || !recipientId || giverId === recipientId) {
    return { ok: false, error: 'Pick two different people.', status: 400 };
  }

  const found = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM members WHERE id IN (?, ?)`
  )
    .bind(giverId, recipientId)
    .first<{ cnt: number }>();
  if (!found || Number(found.cnt) !== 2) {
    return { ok: false, error: 'Both people must exist first.', status: 400 };
  }

  const [a, b] = canonicalPair(giverId, recipientId);
  const excl = await env.DB.prepare(
    `SELECT 1 AS hit FROM exclusions WHERE member_a = ? AND member_b = ?`
  )
    .bind(a, b)
    .first<{ hit: number }>();
  if (excl) {
    return {
      ok: false,
      error: 'Those two people are excluded from drawing each other.',
      status: 400,
    };
  }

  await ensurePinnedAssignmentsTable(env);
  const existingRecipient = await env.DB.prepare(
    `SELECT giver_id FROM pinned_assignments WHERE recipient_id = ? AND giver_id <> ?`
  )
    .bind(recipientId, giverId)
    .first<{ giver_id: string }>();
  if (existingRecipient) {
    return {
      ok: false,
      error: 'That recipient is already pinned to another giver.',
      status: 409,
    };
  }

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO pinned_assignments (giver_id, recipient_id, created_at)
     VALUES (?, ?, ?)
     ON CONFLICT(giver_id) DO UPDATE SET
       recipient_id = excluded.recipient_id,
       created_at = excluded.created_at`
  )
    .bind(giverId, recipientId, nowIso)
    .run();

  return { ok: true, count: await countPinnedAssignments(env) };
}

export async function removePinnedAssignment(
  env: Env,
  giverId?: string
): Promise<{ removed: number; count: number }> {
  await ensurePinnedAssignmentsTable(env);
  const trimmed = (giverId ?? '').trim();
  const res = trimmed
    ? await env.DB.prepare(`DELETE FROM pinned_assignments WHERE giver_id = ?`)
        .bind(trimmed)
        .run()
    : await env.DB.prepare(`DELETE FROM pinned_assignments`).run();

  return {
    removed: res.meta?.changes ?? 0,
    count: await countPinnedAssignments(env),
  };
}

/** Clearly fake sample people for testing only — never real participants. */
const FAKE_SAMPLE_PEOPLE = [
  { name: 'Sample Sam (Fake)', phone: '555-0101', email: 'sam.fake@example.test' },
  { name: 'Test Tessa (Fake)', phone: '555-0102', email: 'tessa.fake@example.test' },
  { name: 'Demo Dan (Fake)', phone: '555-0103', email: 'dan.fake@example.test' },
  { name: 'Mock Maya (Fake)', phone: '555-0104', email: 'maya.fake@example.test' },
];

export async function seedFakeSamplePeople(env: Env): Promise<MemberRow[]> {
  const existing = await env.DB.prepare(`SELECT name FROM members`).all<{ name: string }>();
  const existingNames = new Set((existing.results ?? []).map((r) => r.name.toLowerCase()));
  const created: MemberRow[] = [];

  for (const sample of FAKE_SAMPLE_PEOPLE) {
    if (existingNames.has(sample.name.toLowerCase())) continue;
    created.push(await createMember(env, sample));
  }
  return created;
}

// ---- Voice Onboarding & Member Preferences ----

export async function ensureOnboardingTable(env: Env): Promise<void> {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS member_onboarding (
      member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
      preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'es')),
      is_kid INTEGER NOT NULL DEFAULT 0,
      answers_json TEXT NOT NULL DEFAULT '{}',
      completed_at TEXT,
      updated_at TEXT NOT NULL
    )`
  ).run();
}

export async function getMemberOnboarding(
  env: Env,
  memberId: string
): Promise<MemberOnboardingState> {
  await ensureOnboardingTable(env);
  const row = await env.DB.prepare(
    `SELECT member_id, preferred_lang, is_kid, answers_json, completed_at, updated_at
     FROM member_onboarding WHERE member_id = ?`
  )
    .bind(memberId)
    .first<{
      member_id: string;
      preferred_lang: string;
      is_kid: number;
      answers_json: string;
      completed_at: string | null;
      updated_at: string;
    }>();

  if (!row) {
    return {
      member_id: memberId,
      preferred_lang: 'en',
      is_kid: false,
      answers: {},
      completed_at: null,
      updated_at: null,
    };
  }

  let answers: Record<string, string> = {};
  try {
    const parsed = JSON.parse(row.answers_json);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') answers[k] = v;
      }
    }
  } catch {
    answers = {};
  }

  return {
    member_id: row.member_id,
    preferred_lang: row.preferred_lang === 'es' ? 'es' : 'en',
    is_kid: Boolean(row.is_kid),
    answers,
    completed_at: row.completed_at,
    updated_at: row.updated_at,
  };
}

export async function setMemberPreferences(
  env: Env,
  memberId: string,
  prefs: { preferred_lang?: OnboardingLang; is_kid?: boolean }
): Promise<{ preferred_lang: OnboardingLang; is_kid: boolean } | null> {
  const member = await env.DB.prepare(`SELECT id FROM members WHERE id = ?`)
    .bind(memberId)
    .first<{ id: string }>();
  if (!member) return null;

  const current = await getMemberOnboarding(env, memberId);
  const preferred_lang: OnboardingLang =
    prefs.preferred_lang === 'es' || prefs.preferred_lang === 'en'
      ? prefs.preferred_lang
      : current.preferred_lang;
  const is_kid = prefs.is_kid !== undefined ? Boolean(prefs.is_kid) : current.is_kid;
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO member_onboarding (member_id, preferred_lang, is_kid, answers_json, completed_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(member_id) DO UPDATE SET
       preferred_lang = excluded.preferred_lang,
       is_kid = excluded.is_kid,
       updated_at = excluded.updated_at`
  )
    .bind(
      memberId,
      preferred_lang,
      is_kid ? 1 : 0,
      JSON.stringify(current.answers),
      current.completed_at,
      nowIso
    )
    .run();

  return { preferred_lang, is_kid };
}

export async function saveOnboardingAnswer(
  env: Env,
  memberId: string,
  input: { qid: string; text: string; lang?: OnboardingLang }
): Promise<MemberOnboardingState> {
  const current = await getMemberOnboarding(env, memberId);
  const nextAnswers = { ...current.answers, [input.qid]: input.text.trim().slice(0, 1000) };
  const preferred_lang: OnboardingLang =
    input.lang === 'es' || input.lang === 'en' ? input.lang : current.preferred_lang;
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO member_onboarding (member_id, preferred_lang, is_kid, answers_json, completed_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(member_id) DO UPDATE SET
       preferred_lang = excluded.preferred_lang,
       answers_json = excluded.answers_json,
       updated_at = excluded.updated_at`
  )
    .bind(
      memberId,
      preferred_lang,
      current.is_kid ? 1 : 0,
      JSON.stringify(nextAnswers),
      current.completed_at,
      nowIso
    )
    .run();

  return {
    ...current,
    preferred_lang,
    answers: nextAnswers,
    updated_at: nowIso,
  };
}

export async function markOnboardingCompleted(env: Env, memberId: string): Promise<void> {
  await ensureOnboardingTable(env);
  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO member_onboarding (member_id, preferred_lang, is_kid, answers_json, completed_at, updated_at)
     VALUES (?, 'en', 0, '{}', ?, ?)
     ON CONFLICT(member_id) DO UPDATE SET
       completed_at = COALESCE(member_onboarding.completed_at, excluded.completed_at),
       updated_at = excluded.updated_at`
  )
    .bind(memberId, nowIso, nowIso)
    .run();
}

const VOICE_DAILY_MEMBER_LIMIT = 12;
const VOICE_MONTHLY_GROUP_LIMIT = 200;

/** Enforce max 12 voice sessions/member/UTC day and max 200 group-wide voice sessions/month. */
export async function consumeVoiceSessionQuota(
  env: Env,
  memberId: string,
  now = new Date()
): Promise<{ ok: true } | { ok: false; reason: 'daily_limit' | 'monthly_limit' }> {
  const iso = now.toISOString();
  const day = iso.slice(0, 10);
  const month = iso.slice(0, 7);
  const dailyKey = `voice:${memberId}:${day}`;
  const monthlyKey = `voice-month:${month}`;

  const [dailyRow, monthlyRow] = await Promise.all([
    env.DB.prepare(`SELECT count FROM rate_limits WHERE key = ?`).bind(dailyKey).first<{ count: number }>(),
    env.DB.prepare(`SELECT count FROM rate_limits WHERE key = ?`).bind(monthlyKey).first<{ count: number }>(),
  ]);

  if (Number(dailyRow?.count ?? 0) >= VOICE_DAILY_MEMBER_LIMIT) {
    return { ok: false, reason: 'daily_limit' };
  }
  if (Number(monthlyRow?.count ?? 0) >= VOICE_MONTHLY_GROUP_LIMIT) {
    return { ok: false, reason: 'monthly_limit' };
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET count = rate_limits.count + 1`
    ).bind(dailyKey, iso),
    env.DB.prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET count = rate_limits.count + 1`
    ).bind(monthlyKey, iso),
  ]);

  return { ok: true };
}

/** Refund a reserved voice quota slot when upstream session creation fails so errors never burn user quota. */
export async function refundVoiceSessionQuota(
  env: Env,
  memberId: string,
  now = new Date()
): Promise<void> {
  const iso = now.toISOString();
  const dailyKey = `voice:${memberId}:${iso.slice(0, 10)}`;
  const monthlyKey = `voice-month:${iso.slice(0, 7)}`;
  await env.DB.batch([
    env.DB.prepare(`UPDATE rate_limits SET count = MAX(0, count - 1) WHERE key = ?`).bind(dailyKey),
    env.DB.prepare(`UPDATE rate_limits SET count = MAX(0, count - 1) WHERE key = ?`).bind(monthlyKey),
  ]);
}

// ---- Structured Wishlist Items, Spoiler-Free Claiming, and Private Quality Scores ----

export const MAX_WISHLIST_ITEMS = 50;
const READY_WISHLIST_DBS = new WeakSet<D1Database>();

export async function ensureWishlistTables(env: Env): Promise<void> {
  if (READY_WISHLIST_DBS.has(env.DB)) return;

  await env.DB.batch([
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS wishlist_items (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        url TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        is_top_pick INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        claimed_by_member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
        claimed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (claimed_by_member_id IS NULL OR claimed_by_member_id <> member_id)
      )`
    ),
    env.DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_wishlist_items_member_sort
        ON wishlist_items(member_id, sort_order, created_at)`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS wishlist_item_migrations (
        member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
        migrated_at TEXT NOT NULL
      )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS wishlist_scores (
        member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
        content_hash TEXT NOT NULL,
        overall_score INTEGER NOT NULL,
        tier TEXT NOT NULL CHECK (tier IN ('great', 'good', 'needs_work', 'poor')),
        summary TEXT NOT NULL,
        specificity_note TEXT NOT NULL DEFAULT '',
        budget_note TEXT NOT NULL DEFAULT '',
        tips_json TEXT NOT NULL DEFAULT '[]',
        model TEXT NOT NULL DEFAULT '',
        scored_at TEXT NOT NULL
      )`
    ),
  ]);

  // Upgrade existing live D1 databases that created wishlist_items before 0006
  const colsRes = await env.DB.prepare(`PRAGMA table_info(wishlist_items)`).all<{ name: string }>();
  const hasTopPick = (colsRes.results ?? []).some((c) => c.name === 'is_top_pick');
  if (!hasTopPick) {
    try {
      await env.DB.prepare(
        `ALTER TABLE wishlist_items ADD COLUMN is_top_pick INTEGER NOT NULL DEFAULT 0`
      ).run();
    } catch {
      // Ignore if a concurrent isolate added the column first
    }
  }

  READY_WISHLIST_DBS.add(env.DB);
}

const LEGACY_PREFIXES = [
  /^enjoys lately:\s*/i,
  /^would love to unwrap:\s*/i,
  /^disfruta últimamente:\s*/i,
  /^le encantaría recibir:\s*/i,
  /^enjoys:\s*/i,
  /^ideas and favorites:\s*/i,
  /^specific ideas:\s*/i,
  /^more ideas:\s*/i,
];

/** Parse legacy multiline `interests.wishlist_text` into individual structured wishlist items. */
export function parseLegacyWishlistLines(
  wishlistText: string
): Array<{ title: string; url: string; notes: string }> {
  const seen = new Set<string>();
  const items: Array<{ title: string; url: string; notes: string }> = [];

  for (const rawLine of wishlistText.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;

    // Strip leading bullets or list numbering
    line = line.replace(/^(?:[•\-*]|\d+[.)])\s+/, '').trim();
    for (const prefixRe of LEGACY_PREFIXES) {
      line = line.replace(prefixRe, '').trim();
    }
    if (!line) continue;

    let url = '';
    const urlMatch = /https?:\/\/[^\s<>()]+/i.exec(line);
    if (urlMatch) {
      let rawUrl = urlMatch[0];
      while (rawUrl.length > 0 && /[.,;!?)}\]]$/.test(rawUrl)) {
        rawUrl = rawUrl.slice(0, -1);
      }
      url = sanitizeHttpUrl(rawUrl);
      if (url) {
        line = (line.slice(0, urlMatch.index) + line.slice(urlMatch.index + urlMatch[0].length))
          .replace(/\(\s*\)/g, '')
          .replace(/^[\s—\-:]+|[\s—\-:]+$/g, '')
          .trim();
      }
    }

    let title = line;
    let notes = '';
    const dashParts = line.split(/\s+—\s+/);
    if (dashParts.length > 1 && dashParts[0].trim()) {
      title = dashParts[0].trim();
      notes = dashParts.slice(1).join(' — ').trim();
    }

    if (!title && url) {
      try {
        title = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        title = url;
      }
    }

    title = title.slice(0, 240);
    notes = notes.slice(0, 400);
    if (!title) continue;

    const dedupeKey = `${title.toLowerCase()}|${url.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    items.push({ title, url, notes });
    if (items.length >= MAX_WISHLIST_ITEMS) break;
  }

  return items;
}

/** One-time automatic migration from legacy `interests.wishlist_text` into `wishlist_items`. */
export async function ensureMemberWishlistMigrated(env: Env, memberId: string): Promise<void> {
  await ensureWishlistTables(env);

  const marker = await env.DB.prepare(
    `SELECT 1 AS ok FROM wishlist_item_migrations WHERE member_id = ?`
  )
    .bind(memberId)
    .first<{ ok: number }>();
  if (marker) return;

  const memberRow = await env.DB.prepare(`SELECT id FROM members WHERE id = ?`)
    .bind(memberId)
    .first<{ id: string }>();
  if (!memberRow) return;

  const [countRow, interestsRow] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS cnt FROM wishlist_items WHERE member_id = ?`)
      .bind(memberId)
      .first<{ cnt: number }>(),
    env.DB.prepare(`SELECT wishlist_text FROM interests WHERE member_id = ?`)
      .bind(memberId)
      .first<{ wishlist_text: string }>(),
  ]);

  const nowIso = new Date().toISOString();
  if (Number(countRow?.cnt ?? 0) === 0 && !interestsRow?.wishlist_text?.trim()) {
    return;
  }

  const statements: D1PreparedStatement[] = [];

  if (Number(countRow?.cnt ?? 0) === 0 && interestsRow?.wishlist_text?.trim()) {
    const parsed = parseLegacyWishlistLines(interestsRow.wishlist_text);
    parsed.forEach((item, idx) => {
      statements.push(
        env.DB.prepare(
          `INSERT INTO wishlist_items
             (id, member_id, title, url, notes, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(generateId(), memberId, item.title, item.url, item.notes, idx, nowIso, nowIso)
      );
    });
  }

  statements.push(
    env.DB.prepare(
      `INSERT OR IGNORE INTO wishlist_item_migrations (member_id, migrated_at) VALUES (?, ?)`
    ).bind(memberId, nowIso)
  );

  await env.DB.batch(statements);
}

/** Keep `interests.wishlist_text` synchronized with `wishlist_items` while preserving notes and chat history. */
export async function syncInterestsWishlistTextFromItems(env: Env, memberId: string): Promise<string> {
  const { results } = await env.DB.prepare(
    `SELECT title, url, notes, is_top_pick
     FROM wishlist_items
     WHERE member_id = ?
     ORDER BY is_top_pick DESC, sort_order ASC, created_at ASC`
  )
    .bind(memberId)
    .all<{ title: string; url: string; notes: string; is_top_pick: number }>();

  const formatted = (results ?? [])
    .map((item) => {
      let line = `• ${item.is_top_pick ? '★ ' : ''}${item.title}`;
      if (item.url) line += ` ${item.url}`;
      if (item.notes) line += ` — ${item.notes}`;
      return line;
    })
    .join('\n')
    .slice(0, 6000);

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO interests (member_id, wishlist_text, notes_text, interview_json, updated_at)
     VALUES (?, ?, '', '[]', ?)
     ON CONFLICT(member_id) DO UPDATE SET
       wishlist_text = excluded.wishlist_text,
       updated_at = excluded.updated_at`
  )
    .bind(memberId, formatted, nowIso)
    .run();

  return nowIso;
}

/** Owner view of their wishlist items — NEVER selects or exposes claim fields. */
export async function listOwnerWishlistItems(
  env: Env,
  memberId: string
): Promise<WishlistItemOwnerView[]> {
  await ensureMemberWishlistMigrated(env, memberId);
  const { results } = await env.DB.prepare(
    `SELECT id, title, url, notes, is_top_pick, sort_order, updated_at
     FROM wishlist_items
     WHERE member_id = ?
     ORDER BY is_top_pick DESC, sort_order ASC, created_at ASC`
  )
    .bind(memberId)
    .all<{
      id: string;
      title: string;
      url: string;
      notes: string;
      is_top_pick: number;
      sort_order: number;
      updated_at: string;
    }>();
  return (results ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    url: r.url,
    notes: r.notes,
    is_top_pick: Boolean(r.is_top_pick),
    sort_order: r.sort_order,
    updated_at: r.updated_at,
  }));
}

export async function addWishlistItem(
  env: Env,
  memberId: string,
  input: { title: string; url?: string; notes?: string; is_top_pick?: boolean }
): Promise<WishlistItemOwnerView> {
  await ensureMemberWishlistMigrated(env, memberId);

  const title = input.title.trim().slice(0, 240);
  if (!title) {
    throw new Error('Item title is required.');
  }
  const url = sanitizeHttpUrl(input.url ?? '');
  const notes = (input.notes ?? '').trim().slice(0, 400);
  const isTopPick = Boolean(input.is_top_pick);

  const stats = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt, COALESCE(MAX(sort_order), -1) AS max_sort
     FROM wishlist_items
     WHERE member_id = ?`
  )
    .bind(memberId)
    .first<{ cnt: number; max_sort: number }>();

  if (Number(stats?.cnt ?? 0) >= MAX_WISHLIST_ITEMS) {
    throw new Error(`You can save up to ${MAX_WISHLIST_ITEMS} items on your wishlist.`);
  }

  const id = generateId();
  const sortOrder = Number(stats?.max_sort ?? -1) + 1;
  const nowIso = new Date().toISOString();

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO wishlist_items
         (id, member_id, title, url, notes, is_top_pick, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, memberId, title, url, notes, isTopPick ? 1 : 0, sortOrder, nowIso, nowIso),
    env.DB.prepare(
      `INSERT OR IGNORE INTO wishlist_item_migrations (member_id, migrated_at) VALUES (?, ?)`
    ).bind(memberId, nowIso),
  ]);

  await syncInterestsWishlistTextFromItems(env, memberId);
  return { id, title, url, notes, is_top_pick: isTopPick, sort_order: sortOrder, updated_at: nowIso };
}

/** Update an owner's item fields while silently preserving any hidden claim status. */
export async function updateWishlistItem(
  env: Env,
  memberId: string,
  itemId: string,
  input: { title?: string; url?: string; notes?: string; is_top_pick?: boolean }
): Promise<WishlistItemOwnerView | null> {
  await ensureMemberWishlistMigrated(env, memberId);

  const existing = await env.DB.prepare(
    `SELECT id, title, url, notes, is_top_pick, sort_order, updated_at
     FROM wishlist_items
     WHERE id = ? AND member_id = ?`
  )
    .bind(itemId, memberId)
    .first<{
      id: string;
      title: string;
      url: string;
      notes: string;
      is_top_pick: number;
      sort_order: number;
      updated_at: string;
    }>();
  if (!existing) return null;

  const title =
    input.title !== undefined && input.title.trim()
      ? input.title.trim().slice(0, 240)
      : existing.title;
  const url = input.url !== undefined ? sanitizeHttpUrl(input.url) : existing.url;
  const notes = input.notes !== undefined ? input.notes.trim().slice(0, 400) : existing.notes;
  const isTopPick =
    input.is_top_pick !== undefined ? Boolean(input.is_top_pick) : Boolean(existing.is_top_pick);
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE wishlist_items
     SET title = ?, url = ?, notes = ?, is_top_pick = ?, updated_at = ?
     WHERE id = ? AND member_id = ?`
  )
    .bind(title, url, notes, isTopPick ? 1 : 0, nowIso, itemId, memberId)
    .run();

  await syncInterestsWishlistTextFromItems(env, memberId);
  return {
    id: existing.id,
    title,
    url,
    notes,
    is_top_pick: isTopPick,
    sort_order: existing.sort_order,
    updated_at: nowIso,
  };
}

export async function deleteWishlistItem(
  env: Env,
  memberId: string,
  itemId: string
): Promise<boolean> {
  await ensureMemberWishlistMigrated(env, memberId);

  const res = await env.DB.prepare(
    `DELETE FROM wishlist_items WHERE id = ? AND member_id = ?`
  )
    .bind(itemId, memberId)
    .run();

  const deleted = (res.meta?.changes ?? 0) > 0;
  if (deleted) {
    await syncInterestsWishlistTextFromItems(env, memberId);
  }
  return deleted;
}

/**
 * Reconcile a list of items into `wishlist_items`, preserving any existing claim state on
 * matched items (by ID or normalized title).
 */
export async function reconcileWishlistItemsFromList(
  env: Env,
  memberId: string,
  nextItems: Array<{ id?: string; title: string; url?: string; notes?: string; is_top_pick?: boolean }>,
  opts?: { replaceAll?: boolean; skipSyncText?: boolean }
): Promise<WishlistItemOwnerView[]> {
  await ensureMemberWishlistMigrated(env, memberId);

  const { results: existingRows } = await env.DB.prepare(
    `SELECT id, title, url, notes, is_top_pick, sort_order, updated_at
     FROM wishlist_items
     WHERE member_id = ?
     ORDER BY is_top_pick DESC, sort_order ASC, created_at ASC`
  )
    .bind(memberId)
    .all<{
      id: string;
      title: string;
      url: string;
      notes: string;
      is_top_pick: number;
      sort_order: number;
      updated_at: string;
    }>();
  const existing = existingRows ?? [];

  const normalized = nextItems
    .map((item) => {
      const title = item.title.trim().slice(0, 240);
      const url = sanitizeHttpUrl(item.url ?? '');
      const notes = (item.notes ?? '').trim().slice(0, 400);
      return {
        id: item.id?.trim() || undefined,
        title,
        url,
        notes,
        is_top_pick: item.is_top_pick,
      };
    })
    .filter((item) => item.title.length > 0)
    .slice(0, MAX_WISHLIST_ITEMS);

  const nowIso = new Date().toISOString();
  const matchedExistingIds = new Set<string>();
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT OR IGNORE INTO wishlist_item_migrations (member_id, migrated_at) VALUES (?, ?)`
    ).bind(memberId, nowIso),
  ];

  // If appending without replaceAll, place new items after existing sort_orders
  let appendOrder = existing.reduce((max, row) => Math.max(max, row.sort_order), -1) + 1;

  normalized.forEach((item, idx) => {
    let match = item.id
      ? existing.find((e) => e.id === item.id && !matchedExistingIds.has(e.id))
      : undefined;
    if (!match) {
      const lowerTitle = item.title.toLowerCase();
      match = existing.find(
        (e) => e.title.toLowerCase() === lowerTitle && !matchedExistingIds.has(e.id)
      );
    }

    if (match) {
      matchedExistingIds.add(match.id);
      const nextOrder = opts?.replaceAll ? idx : match.sort_order;
      const nextTopPick =
        item.is_top_pick !== undefined ? (item.is_top_pick ? 1 : 0) : match.is_top_pick;
      statements.push(
        env.DB.prepare(
          `UPDATE wishlist_items
           SET title = ?, url = ?, notes = ?, is_top_pick = ?, sort_order = ?, updated_at = ?
           WHERE id = ? AND member_id = ?`
        ).bind(item.title, item.url, item.notes, nextTopPick, nextOrder, nowIso, match.id, memberId)
      );
    } else {
      const nextOrder = opts?.replaceAll ? idx : appendOrder++;
      statements.push(
        env.DB.prepare(
          `INSERT INTO wishlist_items
             (id, member_id, title, url, notes, is_top_pick, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          generateId(),
          memberId,
          item.title,
          item.url,
          item.notes,
          item.is_top_pick ? 1 : 0,
          nextOrder,
          nowIso,
          nowIso
        )
      );
    }
  });

  if (opts?.replaceAll) {
    for (const oldRow of existing) {
      if (!matchedExistingIds.has(oldRow.id)) {
        statements.push(
          env.DB.prepare(`DELETE FROM wishlist_items WHERE id = ? AND member_id = ?`).bind(
            oldRow.id,
            memberId
          )
        );
      }
    }
  }

  await env.DB.batch(statements);
  if (!opts?.skipSyncText) {
    await syncInterestsWishlistTextFromItems(env, memberId);
  }
  return listOwnerWishlistItems(env, memberId);
}

/** Shared directory of all participants' wishlists. Never reveals claimed counts for `viewerMemberId`. */
export async function listWishlistDirectory(
  env: Env,
  viewerMemberId: string
): Promise<WishlistDirectoryEntry[]> {
  await ensureWishlistTables(env);

  const { results: unmigrated } = await env.DB.prepare(
    `SELECT m.id
     FROM members m
     LEFT JOIN wishlist_item_migrations wim ON wim.member_id = m.id
     INNER JOIN interests i ON i.member_id = m.id
     WHERE wim.member_id IS NULL AND TRIM(COALESCE(i.wishlist_text, '')) <> ''`
  ).all<{ id: string }>();

  for (const row of unmigrated ?? []) {
    await ensureMemberWishlistMigrated(env, row.id);
  }

  const { results } = await env.DB.prepare(
    `SELECT
       m.id,
       m.name,
       (SELECT COUNT(*) FROM wishlist_items wi WHERE wi.member_id = m.id) AS item_count,
       (SELECT COUNT(*) FROM wishlist_items wi WHERE wi.member_id = m.id AND wi.claimed_by_member_id IS NOT NULL) AS claimed_count,
       CASE WHEN TRIM(COALESCE(i.notes_text, '')) <> '' THEN 1 ELSE 0 END AS has_notes,
       COALESCE(
         (SELECT MAX(wi.updated_at) FROM wishlist_items wi WHERE wi.member_id = m.id),
         i.updated_at
       ) AS updated_at
     FROM members m
     LEFT JOIN interests i ON i.member_id = m.id
     ORDER BY LOWER(m.name) ASC, m.created_at ASC`
  ).all<{
    id: string;
    name: string;
    item_count: number;
    claimed_count: number;
    has_notes: number;
    updated_at: string | null;
  }>();

  return (results ?? []).map((r) => {
    const isMe = r.id === viewerMemberId;
    const itemCount = Number(r.item_count ?? 0);
    const claimedCount = Number(r.claimed_count ?? 0);
    return {
      id: r.id,
      name: r.name,
      is_me: isMe,
      item_count: itemCount,
      available_count: isMe ? null : Math.max(0, itemCount - claimedCount),
      has_notes: Boolean(r.has_notes),
      updated_at: r.updated_at,
    };
  });
}

/**
 * Load a target member's wishlist for `viewerMemberId`.
 * SECURITY INVARIANT: When viewing your own wishlist, NO claim status is queried or returned.
 * When viewing someone else's wishlist, `claimed_by_member_id` is mapped to an anonymous
 * `'available' | 'claimed_by_me' | 'claimed_by_other'` enum and immediately discarded.
 */
export async function getShopperWishlistForMember(
  env: Env,
  viewerMemberId: string,
  targetMemberId: string
): Promise<{
  member: { id: string; name: string };
  is_me: boolean;
  notes_text: string;
  updated_at: string | null;
  owner_items?: WishlistItemOwnerView[];
  shopper_items?: WishlistItemShopperView[];
} | null> {
  const member = await env.DB.prepare(`SELECT id, name FROM members WHERE id = ?`)
    .bind(targetMemberId)
    .first<{ id: string; name: string }>();
  if (!member) return null;

  await ensureMemberWishlistMigrated(env, targetMemberId);

  const interests = await env.DB.prepare(
    `SELECT notes_text, updated_at FROM interests WHERE member_id = ?`
  )
    .bind(targetMemberId)
    .first<{ notes_text: string; updated_at: string }>();

  const notes_text = interests?.notes_text ?? '';
  const isMe = viewerMemberId === targetMemberId;

  if (isMe) {
    const owner_items = await listOwnerWishlistItems(env, targetMemberId);
    const latestItemUpdate = owner_items.reduce<string | null>(
      (max, item) => (!max || item.updated_at > max ? item.updated_at : max),
      null
    );
    const updated_at =
      latestItemUpdate && (!interests?.updated_at || latestItemUpdate > interests.updated_at)
        ? latestItemUpdate
        : interests?.updated_at ?? latestItemUpdate;
    return { member, is_me: true, notes_text, updated_at, owner_items };
  }

  const { results } = await env.DB.prepare(
    `SELECT id, title, url, notes, is_top_pick, sort_order, claimed_by_member_id, updated_at
     FROM wishlist_items
     WHERE member_id = ?
     ORDER BY is_top_pick DESC, sort_order ASC, created_at ASC`
  )
    .bind(targetMemberId)
    .all<{
      id: string;
      title: string;
      url: string;
      notes: string;
      is_top_pick: number;
      sort_order: number;
      claimed_by_member_id: string | null;
      updated_at: string;
    }>();

  const rows = results ?? [];
  const shopper_items: WishlistItemShopperView[] = rows.map((r) => {
    let claim_state: WishlistClaimState;
    if (r.claimed_by_member_id === null) {
      claim_state = 'available';
    } else if (r.claimed_by_member_id === viewerMemberId) {
      claim_state = 'claimed_by_me';
    } else {
      claim_state = 'claimed_by_other';
    }
    return {
      id: r.id,
      title: r.title,
      url: r.url,
      notes: r.notes,
      is_top_pick: Boolean(r.is_top_pick),
      sort_order: r.sort_order,
      claim_state,
    };
  });

  const latestItemUpdate = rows.reduce<string | null>(
    (max, item) => (!max || item.updated_at > max ? item.updated_at : max),
    null
  );
  const updated_at =
    latestItemUpdate && (!interests?.updated_at || latestItemUpdate > interests.updated_at)
      ? latestItemUpdate
      : interests?.updated_at ?? latestItemUpdate;

  return { member, is_me: false, notes_text, updated_at, shopper_items };
}

/** Atomically claim an item on someone else's wishlist. Prevents self-claims and race double-claims. */
export async function claimWishlistItem(
  env: Env,
  viewerMemberId: string,
  itemId: string
): Promise<
  | { ok: true; claim_state: 'claimed_by_me'; member_id: string }
  | { ok: false; status: number; error: string }
> {
  await ensureWishlistTables(env);

  const item = await env.DB.prepare(
    `SELECT id, member_id, claimed_by_member_id FROM wishlist_items WHERE id = ?`
  )
    .bind(itemId)
    .first<{ id: string; member_id: string; claimed_by_member_id: string | null }>();

  if (!item) {
    return { ok: false, status: 404, error: 'Wishlist item not found.' };
  }
  if (item.member_id === viewerMemberId) {
    return { ok: false, status: 403, error: "You can't cross off items on your own wishlist." };
  }
  if (item.claimed_by_member_id === viewerMemberId) {
    return { ok: true, claim_state: 'claimed_by_me', member_id: item.member_id };
  }
  if (item.claimed_by_member_id !== null) {
    return { ok: false, status: 409, error: 'Someone already claimed this item.' };
  }

  const nowIso = new Date().toISOString();
  const res = await env.DB.prepare(
    `UPDATE wishlist_items
     SET claimed_by_member_id = ?, claimed_at = ?
     WHERE id = ? AND member_id <> ? AND claimed_by_member_id IS NULL
     RETURNING id`
  )
    .bind(viewerMemberId, nowIso, itemId, viewerMemberId)
    .all<{ id: string }>();

  if ((res.results ?? []).length !== 1) {
    return { ok: false, status: 409, error: 'Someone already claimed this item.' };
  }

  return { ok: true, claim_state: 'claimed_by_me', member_id: item.member_id };
}

/** Allow ONLY the original claimer to undo their claim. */
export async function unclaimWishlistItem(
  env: Env,
  viewerMemberId: string,
  itemId: string
): Promise<
  | { ok: true; claim_state: 'available'; member_id: string }
  | { ok: false; status: number; error: string }
> {
  await ensureWishlistTables(env);

  const item = await env.DB.prepare(
    `SELECT id, member_id, claimed_by_member_id FROM wishlist_items WHERE id = ?`
  )
    .bind(itemId)
    .first<{ id: string; member_id: string; claimed_by_member_id: string | null }>();

  if (!item) {
    return { ok: false, status: 404, error: 'Wishlist item not found.' };
  }
  if (item.member_id === viewerMemberId) {
    return { ok: false, status: 403, error: "You can't modify claims on your own wishlist." };
  }
  if (item.claimed_by_member_id === null) {
    return { ok: true, claim_state: 'available', member_id: item.member_id };
  }
  if (item.claimed_by_member_id !== viewerMemberId) {
    return { ok: false, status: 403, error: 'Only the person who claimed this item can undo it.' };
  }

  await env.DB.prepare(
    `UPDATE wishlist_items
     SET claimed_by_member_id = NULL, claimed_at = NULL
     WHERE id = ? AND claimed_by_member_id = ?`
  )
    .bind(itemId, viewerMemberId)
    .run();

  return { ok: true, claim_state: 'available', member_id: item.member_id };
}

export async function getOwnerWishlistScore(
  env: Env,
  memberId: string
): Promise<WishlistQualityScore | null> {
  await ensureWishlistTables(env);
  const row = await env.DB.prepare(
    `SELECT content_hash, overall_score, tier, summary, specificity_note, budget_note, tips_json, model, scored_at
     FROM wishlist_scores
     WHERE member_id = ?`
  )
    .bind(memberId)
    .first<{
      content_hash: string;
      overall_score: number;
      tier: WishlistQualityTier;
      summary: string;
      specificity_note: string;
      budget_note: string;
      tips_json: string;
      model: string;
      scored_at: string;
    }>();

  if (!row) return null;

  let tips: string[] = [];
  try {
    const parsed = JSON.parse(row.tips_json);
    if (Array.isArray(parsed)) {
      tips = parsed.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 3);
    }
  } catch {
    tips = [];
  }

  return {
    overall_score: Number(row.overall_score),
    tier: row.tier,
    summary: row.summary,
    specificity_note: row.specificity_note,
    budget_note: row.budget_note,
    tips,
    model: row.model,
    scored_at: row.scored_at,
    content_hash: row.content_hash,
  };
}

export async function saveOwnerWishlistScore(
  env: Env,
  memberId: string,
  score: WishlistQualityScore
): Promise<void> {
  await ensureWishlistTables(env);
  await env.DB.prepare(
    `INSERT INTO wishlist_scores
       (member_id, content_hash, overall_score, tier, summary, specificity_note, budget_note, tips_json, model, scored_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(member_id) DO UPDATE SET
       content_hash = excluded.content_hash,
       overall_score = excluded.overall_score,
       tier = excluded.tier,
       summary = excluded.summary,
       specificity_note = excluded.specificity_note,
       budget_note = excluded.budget_note,
       tips_json = excluded.tips_json,
       model = excluded.model,
       scored_at = excluded.scored_at`
  )
    .bind(
      memberId,
      score.content_hash,
      Math.max(0, Math.min(100, Math.round(score.overall_score))),
      score.tier,
      score.summary.slice(0, 400),
      score.specificity_note.slice(0, 300),
      score.budget_note.slice(0, 300),
      JSON.stringify(score.tips.slice(0, 3)),
      score.model.slice(0, 64),
      score.scored_at
    )
    .run();
}

const SCORE_DAILY_MEMBER_LIMIT = 20;

export async function consumeScoreQuota(
  env: Env,
  memberId: string,
  now = new Date()
): Promise<boolean> {
  const iso = now.toISOString();
  const dailyKey = `score:${memberId}:${iso.slice(0, 10)}`;
  const row = await env.DB.prepare(`SELECT count FROM rate_limits WHERE key = ?`)
    .bind(dailyKey)
    .first<{ count: number }>();
  if (Number(row?.count ?? 0) >= SCORE_DAILY_MEMBER_LIMIT) {
    return false;
  }
  await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET count = rate_limits.count + 1`
  )
    .bind(dailyKey, iso)
    .run();
  return true;
}

/**
 * Admin wishlist inspection view (NO claims, NO matches, NO quality scores).
 * Used to inspect and migrate legacy wishlists without exposing spoiler or personal feedback data.
 */
export async function listAdminWishlists(env: Env): Promise<
  Array<{
    id: string;
    name: string;
    wishlist_text: string;
    notes_text: string;
    migrated: boolean;
    items: WishlistItemOwnerView[];
  }>
> {
  await ensureWishlistTables(env);

  const [membersRes, itemsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
         m.id,
         m.name,
         COALESCE(i.wishlist_text, '') AS wishlist_text,
         COALESCE(i.notes_text, '') AS notes_text,
         CASE WHEN wim.member_id IS NOT NULL THEN 1 ELSE 0 END AS migrated
       FROM members m
       LEFT JOIN interests i ON i.member_id = m.id
       LEFT JOIN wishlist_item_migrations wim ON wim.member_id = m.id
       ORDER BY LOWER(m.name) ASC, m.created_at ASC`
    ).all<{
      id: string;
      name: string;
      wishlist_text: string;
      notes_text: string;
      migrated: number;
    }>(),
    env.DB.prepare(
      `SELECT id, member_id, title, url, notes, is_top_pick, sort_order, updated_at
       FROM wishlist_items
       ORDER BY is_top_pick DESC, sort_order ASC, created_at ASC`
    ).all<{
      id: string;
      member_id: string;
      title: string;
      url: string;
      notes: string;
      is_top_pick: number;
      sort_order: number;
      updated_at: string;
    }>(),
  ]);

  const itemsByMember = new Map<string, WishlistItemOwnerView[]>();
  for (const row of itemsRes.results ?? []) {
    const arr = itemsByMember.get(row.member_id) ?? [];
    arr.push({
      id: row.id,
      title: row.title,
      url: row.url,
      notes: row.notes,
      is_top_pick: Boolean(row.is_top_pick),
      sort_order: row.sort_order,
      updated_at: row.updated_at,
    });
    itemsByMember.set(row.member_id, arr);
  }

  return (membersRes.results ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    wishlist_text: m.wishlist_text,
    notes_text: m.notes_text,
    migrated: Boolean(m.migrated),
    items: itemsByMember.get(m.id) ?? [],
  }));
}

/**
 * Admin migration helper to replace a member's structured items ONLY if none are claimed yet.
 * Protects against accidentally wiping a shopper's claimed state.
 */
export async function adminReplaceUnclaimedWishlistItems(
  env: Env,
  memberId: string,
  input: {
    items: Array<{ title: string; url?: string; notes?: string }>;
    notes_text?: string;
  }
): Promise<
  | { ok: true; items: WishlistItemOwnerView[] }
  | { ok: false; status: number; error: string }
> {
  await ensureWishlistTables(env);

  const member = await env.DB.prepare(`SELECT id FROM members WHERE id = ?`)
    .bind(memberId)
    .first<{ id: string }>();
  if (!member) {
    return { ok: false, status: 404, error: 'Member not found.' };
  }

  const claimedRow = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM wishlist_items WHERE member_id = ? AND claimed_by_member_id IS NOT NULL`
  )
    .bind(memberId)
    .first<{ cnt: number }>();
  if (Number(claimedRow?.cnt ?? 0) > 0) {
    return {
      ok: false,
      status: 409,
      error: 'Cannot replace wishlist items because at least one item is already claimed.',
    };
  }

  const cleanItems = input.items
    .map((item) => ({
      title: item.title.trim().slice(0, 240),
      url: sanitizeHttpUrl(item.url ?? ''),
      notes: (item.notes ?? '').trim().slice(0, 400),
    }))
    .filter((item) => item.title.length > 0)
    .slice(0, MAX_WISHLIST_ITEMS);

  const nowIso = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(`DELETE FROM wishlist_items WHERE member_id = ?`).bind(memberId),
    env.DB.prepare(
      `INSERT INTO wishlist_item_migrations (member_id, migrated_at) VALUES (?, ?)
       ON CONFLICT(member_id) DO UPDATE SET migrated_at = excluded.migrated_at`
    ).bind(memberId, nowIso),
  ];

  if (input.notes_text !== undefined) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO interests (member_id, wishlist_text, notes_text, interview_json, updated_at)
         VALUES (?, '', ?, '[]', ?)
         ON CONFLICT(member_id) DO UPDATE SET
           notes_text = excluded.notes_text,
           updated_at = excluded.updated_at`
      ).bind(memberId, input.notes_text.slice(0, 4000), nowIso)
    );
  }

  cleanItems.forEach((item, idx) => {
    statements.push(
      env.DB.prepare(
        `INSERT INTO wishlist_items
           (id, member_id, title, url, notes, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(generateId(), memberId, item.title, item.url, item.notes, idx, nowIso, nowIso)
    );
  });

  await env.DB.batch(statements);
  await syncInterestsWishlistTextFromItems(env, memberId);
  return { ok: true, items: await listOwnerWishlistItems(env, memberId) };
}
