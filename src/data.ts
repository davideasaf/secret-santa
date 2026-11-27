import { encryptRecipient, generateId } from './crypto';
import { runSecretSantaDraw } from './draw';
import { canonicalPair } from './http';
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
  await ensureOnboardingTable(env);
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
         WHEN TRIM(COALESCE(i.wishlist_text, '')) <> '' OR TRIM(COALESCE(i.notes_text, '')) <> ''
         THEN 1 ELSE 0
       END AS has_wishlist,
       i.updated_at AS wishlist_updated_at,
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
