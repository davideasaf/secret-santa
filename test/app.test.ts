import { afterEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/crypto';
import {
  TEST_ADMIN_TOKEN,
  type TestApp,
  createTestApp,
  extractCookiePair,
  extractHiddenInput,
} from './helpers';

let activeApp: TestApp | null = null;

afterEach(async () => {
  if (activeApp) {
    await activeApp.dispose();
    activeApp = null;
  }
});

async function setupWithFakeMembers(
  names: string[] = ['Fake Alice', 'Fake Bob', 'Fake Carol', 'Fake Dave'],
  origin = 'https://secret-santa.example.com'
) {
  const app = await createTestApp(origin);
  activeApp = app;

  const members: Array<{ id: string; name: string }> = [];
  for (const name of names) {
    const res = await app.adminApi('/api/admin/members', {
      method: 'POST',
      body: JSON.stringify({ name, phone: '555-0199' }),
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { member: { id: string; name: string } };
    members.push(data.member);
  }
  return { app, members };
}

async function mintFor(app: TestApp, memberId: string, kind: 'invite' | 'relink' = 'invite') {
  const res = await app.adminApi(`/api/admin/members/${memberId}/mint`, {
    method: 'POST',
    body: JSON.stringify({ kind }),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as {
    url: string;
    member_id: string;
    member_name: string;
    expires_at: string;
    kind: string;
  };
  const token = new URL(data.url).pathname.replace('/join/', '');
  return { ...data, token };
}

async function claimToken(
  app: TestApp,
  token: string,
  opts?: { cookie?: string; userAgent?: string }
) {
  const form = new URLSearchParams({ token, confirm: '1' });
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  if (opts?.cookie) headers.Cookie = opts.cookie;
  if (opts?.userAgent) headers['User-Agent'] = opts.userAgent;

  return app.fetch('/auth/claim', {
    method: 'POST',
    headers,
    body: form.toString(),
  });
}

describe('1. GET /join/:token is strictly read-only and preview-safe', () => {
  it('does not set used_at on GET or HEAD and keeps preview metadata generic', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Linda', 'Fake Mark', 'Fake Ruth']);
    const minted = await mintFor(app, members[0].id);

    // HEAD prefetch (e.g. iMessage / Android Messages preview crawler)
    const headRes = await app.fetch(`/join/${minted.token}`, { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('Cache-Control')).toBe('no-store');
    expect(headRes.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(headRes.headers.get('X-Robots-Tag')).toContain('noindex');

    // GET confirmation page
    const getRes = await app.fetch(`/join/${minted.token}`, { method: 'GET' });
    expect(getRes.status).toBe(200);
    const html = await getRes.text();

    // Generic head metadata — never contains member's name
    const headSection = html.slice(0, html.indexOf('</head>'));
    expect(headSection).toContain('<title>Secret Santa</title>');
    expect(headSection).toContain('property="og:title" content="Secret Santa"');
    expect(headSection).not.toContain('Linda');

    // Body shows confirmation with form POST to /auth/claim
    expect(html).toContain('Hi, Fake.');
    expect(html).toContain('Continue as Fake Linda');
    expect(html).toContain('action="/auth/claim"');
    expect(extractHiddenInput(html, 'token')).toBe(minted.token);

    // Verify D1 row still has used_at = NULL and raw token is not stored
    const tokenHash = await sha256Hex(minted.token);
    const row = await app.env.DB.prepare(
      `SELECT token_hash, used_at FROM magic_links WHERE token_hash = ?`
    )
      .bind(tokenHash)
      .first<{ token_hash: string; used_at: string | null }>();
    expect(row).not.toBeNull();
    expect(row?.used_at).toBeNull();
    expect(row?.token_hash).not.toBe(minted.token);

    // Second GET also still works and leaves used_at NULL
    const getRes2 = await app.fetch(`/join/${minted.token}`);
    expect(getRes2.status).toBe(200);
    const rowAfter = await app.env.DB.prepare(
      `SELECT used_at FROM magic_links WHERE token_hash = ?`
    )
      .bind(tokenHash)
      .first<{ used_at: string | null }>();
    expect(rowAfter?.used_at).toBeNull();
  });
});

describe('2. POST /auth/claim consumes atomically, sets cookie, blocks replay', () => {
  it('redeems once, sets __Host-santa_session on HTTPS, rejects second claim, and redirects signed-in user on old link', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);
    const minted = await mintFor(app, members[0].id);

    // First claim succeeds and sends new member straight to /me/onboarding
    const claimRes = await claimToken(app, minted.token, {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    });
    expect(claimRes.status).toBe(303);
    expect(claimRes.headers.get('Location')).toBe('/me/onboarding');

    const setCookie = claimRes.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toContain('__Host-santa_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('Max-Age=7776000');
    expect(setCookie).not.toContain('Domain=');

    const sessionCookie = extractCookiePair(claimRes, '__Host-santa_session')!;
    expect(sessionCookie).toBeTruthy();

    // Second claim from another device MUST fail
    const secondClaim = await claimToken(app, minted.token);
    expect(secondClaim.status).toBe(410);
    expect(secondClaim.headers.get('Set-Cookie')).toBeNull();
    const secondHtml = await secondClaim.text();
    expect(secondHtml).toContain('This link was already used.');
    expect(secondHtml).toContain('Request a new link');

    // Only 1 session exists in D1
    const sessCount = await app.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM sessions`).first<{
      cnt: number;
    }>();
    expect(Number(sessCount?.cnt)).toBe(1);

    // Same browser (already signed in) tapping their old link goes straight to /me — even after link expired
    await app.env.DB.prepare(`UPDATE magic_links SET expires_at = ? WHERE member_id = ?`)
      .bind('2000-01-01T00:00:00.000Z', members[0].id)
      .run();
    const oldLinkSignedIn = await app.fetch(`/join/${minted.token}`, {
      headers: { Cookie: sessionCookie },
    });
    expect(oldLinkSignedIn.status).toBe(302);
    expect(oldLinkSignedIn.headers.get('Location')).toBe('/me');

    // Returning member with an existing wishlist goes straight to /me (not /me/onboarding) on relink claim
    await app.fetch('/me/wishlist', {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ wishlist_text: 'Coffee beans', notes_text: 'Medium' }),
    });
    const relinkMinted = await mintFor(app, members[0].id, 'relink');
    const relinkClaim = await claimToken(app, relinkMinted.token);
    expect(relinkClaim.status).toBe(303);
    expect(relinkClaim.headers.get('Location')).toBe('/me');

    // New device (no cookie) tapping the used link gets prefilled relink offer (no name picker)
    const oldLinkNewDevice = await app.fetch(`/join/${minted.token}`);
    expect(oldLinkNewDevice.status).toBe(200);
    const usedHtml = await oldLinkNewDevice.text();
    expect(usedHtml).toContain('This link was already used.');
    expect(usedHtml).not.toContain('<select');
    expect(extractHiddenInput(usedHtml, 'token')).toBe(minted.token);
  });

  it('uses santa_session without __Host- prefix on local HTTP', async () => {
    const { app, members } = await setupWithFakeMembers(
      ['Fake Alice', 'Fake Bob', 'Fake Carol'],
      'http://localhost:8787'
    );
    const minted = await mintFor(app, members[0].id);
    const claimRes = await claimToken(app, minted.token);
    expect(claimRes.status).toBe(303);
    const setCookie = claimRes.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toContain('santa_session=');
    expect(setCookie).not.toContain('__Host-');
    expect(setCookie).not.toContain('Secure');
  });

  it('supports shared-device switching when signed in as another person', async () => {
    const { app, members } = await setupWithFakeMembers(['Alice One', 'Bob Two', 'Carol Three']);
    const linkA = await mintFor(app, members[0].id);
    const linkB = await mintFor(app, members[1].id);

    const claimA = await claimToken(app, linkA.token);
    const cookieA = extractCookiePair(claimA, '__Host-santa_session')!;

    // Signed in as Alice, opens Bob's unused link
    const joinB = await app.fetch(`/join/${linkB.token}`, {
      headers: { Cookie: cookieA },
    });
    expect(joinB.status).toBe(200);
    const html = await joinB.text();
    expect(html).toContain("You're signed in as Alice on this device. Switch to Bob?");
    expect(html).toContain('Stay as Alice');

    // Claiming Bob's link switches session and revokes Alice's browser session
    const claimB = await claimToken(app, linkB.token, { cookie: cookieA });
    expect(claimB.status).toBe(303);
    const cookieB = extractCookiePair(claimB, '__Host-santa_session')!;
    expect(cookieB).not.toBe(cookieA);

    // Old Alice cookie is now revoked
    const meWithOldCookie = await app.fetch('/me', { headers: { Cookie: cookieA } });
    expect(meWithOldCookie.status).toBe(302);
    expect(meWithOldCookie.headers.get('Location')).toBe('/');

    // New Bob cookie opens Bob's page
    const meWithNewCookie = await app.fetch('/me', { headers: { Cookie: cookieB } });
    expect(meWithNewCookie.status).toBe(200);
    expect(await meWithNewCookie.text()).toContain('Hi, Bob.');
  });
});

describe('3, 4, 5. Encrypted draw, exclusions, privacy invariant, and giver-only match decrypt', () => {
  it('honors exclusions, never exposes matches to admin API/UI, and decrypts only for the authenticated giver', async () => {
    const { app, members } = await setupWithFakeMembers([
      'Alice Alpha',
      'Bob Beta',
      'Carol Gamma',
      'Dave Delta',
    ]);

    // Add exclusion pairs: Alice <-> Bob, Carol <-> Dave
    const ex1 = await app.adminApi('/api/admin/exclusions', {
      method: 'POST',
      body: JSON.stringify({ member_a: members[0].id, member_b: members[1].id }),
    });
    expect(ex1.status).toBe(201);
    const ex2 = await app.adminApi('/api/admin/exclusions', {
      method: 'POST',
      body: JSON.stringify({ member_a: members[2].id, member_b: members[3].id }),
    });
    expect(ex2.status).toBe(201);

    // Claim sessions for all 4 members and write wishlists
    const cookies = new Map<string, string>();
    for (const m of members) {
      const link = await mintFor(app, m.id);
      const claim = await claimToken(app, link.token, {
        userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Mobile)',
      });
      const cookie = extractCookiePair(claim, '__Host-santa_session')!;
      cookies.set(m.id, cookie);

      // Before draw: /me says names haven't been drawn yet & /api/me/match returns drawn: false
      const preMatch = await app.fetch('/api/me/match', { headers: { Cookie: cookie } });
      expect(await preMatch.json()).toEqual({ drawn: false });

      // Save wishlist
      const wishRes = await app.fetch('/me/wishlist', {
        method: 'POST',
        headers: {
          Cookie: cookie,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          wishlist_text: `Wishlist items for ${m.name}`,
          notes_text: `Notes for ${m.name}`,
        }),
      });
      expect(wishRes.status).toBe(200);
    }

    // Run draw via admin API
    const drawRes = await app.adminApi('/api/admin/draw', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    expect(drawRes.status).toBe(200);
    const drawJson = (await drawRes.json()) as Record<string, unknown>;
    expect(drawJson).toEqual({ ok: true, count: 4 });
    // Draw response NEVER contains pairings or recipient IDs
    expect(JSON.stringify(drawJson)).not.toContain(members[0].id);

    // Verify assignments in D1 are encrypted (no plaintext recipient IDs)
    const rawAssignments = await app.env.DB.prepare(
      `SELECT giver_id, recipient_ciphertext, iv FROM assignments`
    ).all<{ giver_id: string; recipient_ciphertext: string; iv: string }>();
    expect(rawAssignments.results.length).toBe(4);
    for (const row of rawAssignments.results) {
      for (const m of members) {
        expect(row.recipient_ciphertext).not.toContain(m.id);
        expect(row.recipient_ciphertext).not.toContain(m.name);
      }
    }

    // Verify Admin APIs NEVER return matches, ciphertext, or recipient IDs
    const membersApiRes = await app.adminApi('/api/admin/members');
    const membersApiText = await membersApiRes.text();
    expect(membersApiRes.status).toBe(200);
    expect(membersApiText).not.toContain('recipient');
    expect(membersApiText).not.toContain('ciphertext');
    expect(membersApiText).not.toContain(rawAssignments.results[0].recipient_ciphertext);

    const noticesRes = await app.adminApi('/api/admin/claim-notices');
    const noticesJson = (await noticesRes.json()) as {
      events: Array<Record<string, unknown>>;
    };
    expect(noticesJson.events.length).toBe(4);
    for (const ev of noticesJson.events) {
      expect(Object.keys(ev).sort()).toEqual(['claimed_at', 'device_hint', 'id', 'member_name']);
      expect(ev.device_hint).toBe('Android phone'); // coarse UA only, no raw UA dump
    }

    // Verify Human Admin UI NEVER includes matches, ciphertext, or kraft gift tag
    const loginRes = await app.fetch('/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: TEST_ADMIN_TOKEN }).toString(),
    });
    expect(loginRes.status).toBe(303);
    const adminCookie = extractCookiePair(loginRes, '__Host-santa_admin')!;
    expect(adminCookie).toBeTruthy();

    const adminPageRes = await app.fetch('/admin', { headers: { Cookie: adminCookie } });
    const adminHtml = await adminPageRes.text();
    expect(adminPageRes.status).toBe(200);
    expect(adminHtml).toContain('Matches are private. Nobody can see them here, not even you.');
    expect(adminHtml).not.toContain("You're giving to");
    expect(adminHtml).not.toContain('recipient_ciphertext');
    expect(adminHtml).not.toContain(rawAssignments.results[0].recipient_ciphertext);

    // Unauthenticated /api/me/match MUST be rejected
    const unauthMatch = await app.fetch('/api/me/match');
    expect(unauthMatch.status).toBe(401);

    // Each authenticated member decrypts ONLY their own valid, exclusion-honoring recipient
    const seenRecipients = new Set<string>();
    const byName = new Map(members.map((m) => [m.name, m.id]));

    for (const m of members) {
      const cookie = cookies.get(m.id)!;

      // Initial GET /me MUST NOT contain recipient name in HTML
      const meRes = await app.fetch('/me', { headers: { Cookie: cookie } });
      const meHtml = await meRes.text();
      expect(meRes.status).toBe(200);
      expect(meHtml).toContain("Tap to see who you're giving to");

      // Fetch on tap reveals recipient + their wishlist
      const matchRes = await app.fetch('/api/me/match', { headers: { Cookie: cookie } });
      expect(matchRes.status).toBe(200);
      const matchJson = (await matchRes.json()) as {
        drawn: boolean;
        recipient: { name: string; wishlist_text: string; notes_text: string };
      };
      expect(matchJson.drawn).toBe(true);
      expect(matchJson.recipient.name).not.toBe(m.name);
      expect(matchJson.recipient.wishlist_text).toBe(`Wishlist items for ${matchJson.recipient.name}`);

      // Verify initial GET /me did not leak recipient's name
      expect(meHtml).not.toContain(matchJson.recipient.name);

      // Verify no-JS POST /me/reveal works for this giver
      const revealRes = await app.fetch('/me/reveal', {
        method: 'POST',
        headers: { Cookie: cookie },
      });
      expect(revealRes.status).toBe(200);
      expect(await revealRes.text()).toContain(matchJson.recipient.name);

      // Verify exclusions honored
      const recId = byName.get(matchJson.recipient.name)!;
      if (m.id === members[0].id) expect(recId).not.toBe(members[1].id);
      if (m.id === members[1].id) expect(recId).not.toBe(members[0].id);
      if (m.id === members[2].id) expect(recId).not.toBe(members[3].id);
      if (m.id === members[3].id) expect(recId).not.toBe(members[2].id);

      seenRecipients.add(recId);
    }

    // Derangement: all 4 members appear as recipients exactly once
    expect(seenRecipients.size).toBe(4);
  });
});

describe('6. Re-link request rate limiting and link invalidation', () => {
  it('allows one pending request per member and enforces 15-minute cooldown after fulfillment', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Linda', 'Fake Mark', 'Fake Ruth']);
    const firstLink = await mintFor(app, members[0].id);

    // Consume the first link
    const claimRes = await claimToken(app, firstLink.token);
    expect(claimRes.status).toBe(303);

    // First re-link request from used token creates 1 pending request
    const relink1 = await app.fetch('/auth/request-relink', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: firstLink.token }).toString(),
    });
    expect(relink1.status).toBe(200);
    const html1 = await relink1.text();
    expect(html1).toContain('Your organizer will send you a new link.');
    expect(html1.toLowerCase()).not.toContain('rate limit');

    // Immediate second request does NOT create a duplicate pending request
    const relink2 = await app.fetch('/auth/request-relink', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: firstLink.token }).toString(),
    });
    expect(relink2.status).toBe(200);
    const html2 = await relink2.text();
    expect(html2).toContain('Your organizer already has your request.');
    expect(html2.toLowerCase()).not.toContain('rate limit');

    // Admin sees exactly 1 pending relink request
    const pendingRes = await app.adminApi('/api/admin/relink-requests');
    const pendingData = (await pendingRes.json()) as {
      requests: Array<{ id: string; member_id: string; status: string }>;
    };
    expect(pendingData.requests.length).toBe(1);
    const reqId = pendingData.requests[0].id;

    // Mint an unused invite, then fulfill the relink request -> older pending invite must be invalidated
    const extraUnused = await mintFor(app, members[0].id, 'invite');
    // Note: minting automatically fulfills pending relinks, so let's verify extraUnused gets invalidated when another link is minted
    const relinkMint = await mintFor(app, members[0].id, 'relink');
    expect(relinkMint.kind).toBe('relink');

    // Old unused link must now fail to claim (invalidated)
    const oldUnusedClaim = await claimToken(app, extraUnused.token);
    expect(oldUnusedClaim.status).toBe(410);

    // Even after the pending request is fulfilled, another relink request within 15 minutes is rate-limited
    const relink3 = await app.fetch('/auth/request-relink', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ token: firstLink.token }),
    });
    expect(relink3.status).toBe(200);
    expect(await relink3.json()).toEqual({ ok: true, already_requested: true });

    // Confirm no new pending request was inserted
    const pendingAfter = await app.adminApi('/api/admin/relink-requests');
    const pendingAfterData = (await pendingAfter.json()) as { requests: unknown[] };
    expect(pendingAfterData.requests.length).toBe(0);
    expect(reqId).toBeTruthy();
  });
});

describe('7. Interview stub, multi-device logout, claim-notices pagination, and admin auth', () => {
  it('runs scripted gift helper interview without API keys and saves answers to wishlist and notes', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Sam', 'Fake Tessa', 'Fake Dan']);
    const link = await mintFor(app, members[0].id);
    const claim = await claimToken(app, link.token);
    const cookie = extractCookiePair(claim, '__Host-santa_session')!;

    // Turn 1
    const r1 = await app.fetch('/api/me/interview', {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ message: 'Loose-leaf Earl Grey tea and wool socks' }),
    });
    expect(r1.status).toBe(200);
    const d1 = (await r1.json()) as {
      reply: string;
      wishlist_text: string;
      notes_text: string;
      transcript: Array<{ role: string; text: string }>;
    };
    expect(d1.reply).toContain('sizes');
    expect(d1.wishlist_text).toContain('Loose-leaf Earl Grey tea and wool socks');

    // Turn 2
    const r2 = await app.fetch('/api/me/interview', {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ message: 'Men medium shirts, shoe size 10' }),
    });
    expect(r2.status).toBe(200);
    const d2 = (await r2.json()) as { notes_text: string };
    expect(d2.notes_text).toContain('Men medium shirts, shoe size 10');

    // Persisted on /me
    const meHtml = await (await app.fetch('/me', { headers: { Cookie: cookie } })).text();
    expect(meHtml).toContain('Loose-leaf Earl Grey tea and wool socks');
    expect(meHtml).toContain('Men medium shirts, shoe size 10');
  });

  it('supports multiple sessions per member, single-session logout, admin revoke-all, and claim-notices since/ack', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Sam', 'Fake Tessa', 'Fake Dan']);

    // Two devices for Sam
    const link1 = await mintFor(app, members[0].id);
    const claimPhone = await claimToken(app, link1.token, {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)',
    });
    const phoneCookie = extractCookiePair(claimPhone, '__Host-santa_session')!;

    const link2 = await mintFor(app, members[0].id, 'relink');
    const claimIpad = await claimToken(app, link2.token, {
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0)',
    });
    const ipadCookie = extractCookiePair(claimIpad, '__Host-santa_session')!;

    // Both devices work
    expect((await app.fetch('/me', { headers: { Cookie: phoneCookie } })).status).toBe(200);
    expect((await app.fetch('/me', { headers: { Cookie: ipadCookie } })).status).toBe(200);

    // Logout on Phone revokes ONLY Phone; iPad stays signed in
    const logoutRes = await app.fetch('/auth/logout', {
      method: 'POST',
      headers: { Cookie: phoneCookie },
    });
    expect(logoutRes.status).toBe(303);
    expect((await app.fetch('/me', { headers: { Cookie: phoneCookie } })).status).toBe(302);
    expect((await app.fetch('/me', { headers: { Cookie: ipadCookie } })).status).toBe(200);

    // Admin revokes all sessions for Sam -> iPad is now signed out
    const revokeRes = await app.adminApi(`/api/admin/members/${members[0].id}/revoke-sessions`, {
      method: 'POST',
    });
    expect(await revokeRes.json()).toEqual({ ok: true, revoked_count: 1 });
    expect((await app.fetch('/me', { headers: { Cookie: ipadCookie } })).status).toBe(302);

    // Claim notices polling with ?since=<id> and ack
    const allNotices = (await (await app.adminApi('/api/admin/claim-notices')).json()) as {
      events: Array<{ id: number; device_hint: string }>;
    };
    expect(allNotices.events.length).toBe(2);
    const minId = Math.min(...allNotices.events.map((e) => e.id));

    const sinceNotices = (await (
      await app.adminApi(`/api/admin/claim-notices?since=${minId}`)
    ).json()) as { events: Array<{ id: number; device_hint: string }> };
    expect(sinceNotices.events.length).toBe(1);
    expect(sinceNotices.events[0].device_hint).toBe('iPad');

    const ackRes = await app.adminApi('/api/admin/claim-notices/ack', {
      method: 'POST',
      body: JSON.stringify({ up_to_id: sinceNotices.events[0].id }),
    });
    expect(await ackRes.json()).toEqual({ ok: true, acknowledged: 2 });
  });

  it('protects /api/admin/* with Bearer token and serves static assets cleanly', async () => {
    const app = await createTestApp();
    activeApp = app;

    expect((await app.fetch('/api/admin/members')).status).toBe(401);
    expect(
      (
        await app.fetch('/api/admin/members', {
          headers: { Authorization: 'Bearer wrong-token' },
        })
      ).status
    ).toBe(401);

    // Static assets
    const css = await app.fetch('/app.css');
    expect(css.status).toBe(200);
    expect(css.headers.get('Content-Type')).toContain('text/css');

    const js = await app.fetch('/app.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('Content-Type')).toContain('javascript');

    const svg = await app.fetch('/icon.svg');
    expect(svg.status).toBe(200);
    expect(svg.headers.get('Content-Type')).toContain('image/svg+xml');

    const png = await app.fetch('/apple-touch-icon.png');
    expect(png.status).toBe(200);
    expect(png.headers.get('Content-Type')).toBe('image/png');
    const pngBytes = new Uint8Array(await png.arrayBuffer());
    // Valid PNG magic header
    expect(Array.from(pngBytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it('exercises human Admin UI gate, fake seeding, redraw confirmation, and avoids banned jargon on member screens', async () => {
    const app = await createTestApp();
    activeApp = app;

    // Gate rejects wrong password with warm plain copy
    const badLogin = await app.fetch('/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'wrong-password' }).toString(),
    });
    expect(badLogin.status).toBe(401);
    expect(await badLogin.text()).toContain('That password didn&#39;t work.');

    // Gate accepts valid ADMIN_TOKEN
    const goodLogin = await app.fetch('/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: TEST_ADMIN_TOKEN }).toString(),
    });
    expect(goodLogin.status).toBe(303);
    const adminCookie = extractCookiePair(goodLogin, '__Host-santa_admin')!;

    // Seed clearly fake sample people via admin UI
    const seedRes = await app.fetch('/admin/seed-fake', {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    expect(seedRes.status).toBe(303);

    // Run draw via admin UI
    const draw1 = await app.fetch('/admin/draw', {
      method: 'POST',
      headers: {
        Cookie: adminCookie,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({}).toString(),
    });
    expect(draw1.status).toBe(303);
    expect(draw1.headers.get('Location')).toContain('draw_count=4');

    const postDraw1 = await app.env.DB.prepare(`SELECT draw_run_at FROM settings WHERE id = 1`).first<{
      draw_run_at: string;
    }>();

    // Re-run missing checkboxes is blocked and preserves draw_run_at
    const missingChecks = await app.fetch('/admin/draw', {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        rerun: '1',
        confirm_redraw: 'REPLACE ALL MATCHES',
        confirm_password: TEST_ADMIN_TOKEN,
      }).toString(),
    });
    expect(missingChecks.status).toBe(200);
    expect(await missingChecks.text()).toContain(
      'Check both confirmation boxes before replacing all matches.'
    );

    // Re-run with wrong phrase is blocked (including old 'redraw' word)
    const badPhrase = await app.fetch('/admin/draw', {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        rerun: '1',
        ack_replace: '1',
        ack_notified: '1',
        confirm_redraw: 'redraw',
        confirm_password: TEST_ADMIN_TOKEN,
      }).toString(),
    });
    expect(badPhrase.status).toBe(200);
    expect(await badPhrase.text()).toContain('Type REPLACE ALL MATCHES to replace all matches.');

    // Re-run with missing or wrong admin password is blocked
    const badPassword = await app.fetch('/admin/draw', {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        rerun: '1',
        ack_replace: '1',
        ack_notified: '1',
        confirm_redraw: 'REPLACE ALL MATCHES',
        confirm_password: 'wrong-password',
      }).toString(),
    });
    expect(badPassword.status).toBe(200);
    expect(await badPassword.text()).toContain(
      'Re-enter your admin password correctly to replace all matches.'
    );

    const stillSame = await app.env.DB.prepare(`SELECT draw_run_at FROM settings WHERE id = 1`).first<{
      draw_run_at: string;
    }>();
    expect(stillSame?.draw_run_at).toBe(postDraw1?.draw_run_at);

    // Re-run succeeds ONLY when both checkboxes, exact phrase, and admin password match
    const goodRedraw = await app.fetch('/admin/draw', {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        rerun: '1',
        ack_replace: '1',
        ack_notified: '1',
        confirm_redraw: 'REPLACE ALL MATCHES',
        confirm_password: TEST_ADMIN_TOKEN,
      }).toString(),
    });
    expect(goodRedraw.status).toBe(303);
    expect(goodRedraw.headers.get('Location')).toContain('draw_count=4');

    // Member logged-out home avoids banned jargon
    const homeHtml = (await (await app.fetch('/')).text()).toLowerCase();
    for (const banned of ['otp', 'dashboard', 'authenticate', 'something went wrong', 'token']) {
      expect(homeHtml).not.toContain(banned);
    }
  });

  it('leaves magic link usable if session insert fails inside atomic claim batch', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake One', 'Fake Two', 'Fake Three']);
    const minted = await mintFor(app, members[0].id);

    // Force a failure on sessions insert using a temporary SQLite trigger
    await app.env.DB.prepare(
      `CREATE TRIGGER fail_session_insert BEFORE INSERT ON sessions
       BEGIN SELECT RAISE(ABORT, 'simulated session insert failure'); END`
    ).run();

    const failedClaim = await claimToken(app, minted.token);
    expect(failedClaim.status).toBe(500);

    // Drop the trigger and confirm magic_links.used_at is still NULL (rolled back)
    await app.env.DB.prepare(`DROP TRIGGER fail_session_insert`).run();

    const tokenHash = await sha256Hex(minted.token);
    const row = await app.env.DB.prepare(
      `SELECT used_at FROM magic_links WHERE token_hash = ?`
    )
      .bind(tokenHash)
      .first<{ used_at: string | null }>();
    expect(row?.used_at).toBeNull();

    // And the invite is still redeemable!
    const retryClaim = await claimToken(app, minted.token);
    expect(retryClaim.status).toBe(303);
    expect(retryClaim.headers.get('Location')).toBe('/me/onboarding');
  });
});

describe('8. Review fixes', () => {
  const formHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };

  async function linkRow(app: TestApp, token: string) {
    return app.env.DB.prepare(`SELECT used_at, invalidated_at FROM magic_links WHERE token_hash = ?`)
      .bind(await sha256Hex(token))
      .first<{ used_at: string | null; invalidated_at: string | null }>();
  }

  it('accepts native-form Origin: null with same-origin fetch metadata and rejects foreign origins', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);

    // Foreign Origin: rejected, link untouched, no session
    const evilLink = await mintFor(app, members[1].id);
    const evil = await app.fetch('/auth/claim', {
      method: 'POST',
      headers: { ...formHeaders, Origin: 'https://evil.example' },
      body: new URLSearchParams({ token: evilLink.token, confirm: '1' }).toString(),
    });
    expect(evil.status).toBe(403);
    expect(evil.headers.get('Set-Cookie')).toBeNull();
    expect((await linkRow(app, evilLink.token))?.used_at).toBeNull();

    // Cross-site fetch metadata: rejected even with Origin: null
    const crossSite = await app.fetch('/auth/claim', {
      method: 'POST',
      headers: { ...formHeaders, Origin: 'null', 'Sec-Fetch-Site': 'cross-site' },
      body: new URLSearchParams({ token: evilLink.token, confirm: '1' }).toString(),
    });
    expect(crossSite.status).toBe(403);
    expect((await linkRow(app, evilLink.token))?.used_at).toBeNull();
    const sessCount = await app.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM sessions`).first<{
      cnt: number;
    }>();
    expect(Number(sessCount?.cnt)).toBe(0);

    // Origin: null + Sec-Fetch-Site: same-origin (what browsers send under no-referrer): succeeds
    const link = await mintFor(app, members[0].id);
    const ok = await app.fetch('/auth/claim', {
      method: 'POST',
      headers: { ...formHeaders, Origin: 'null', 'Sec-Fetch-Site': 'same-origin' },
      body: new URLSearchParams({ token: link.token, confirm: '1' }).toString(),
    });
    expect(ok.status).toBe(303);
    const cookie = extractCookiePair(ok, '__Host-santa_session')!;
    expect(cookie).toBeTruthy();

    // Old client with no fetch metadata may still claim (token-bearing, unauthenticated)
    const legacyLink = await mintFor(app, members[2].id);
    const legacy = await app.fetch('/auth/claim', {
      method: 'POST',
      headers: { ...formHeaders, Origin: 'null' },
      body: new URLSearchParams({ token: legacyLink.token, confirm: '1' }).toString(),
    });
    expect(legacy.status).toBe(303);

    // Authenticated POSTs need positive evidence: null Origin without metadata is rejected
    const save = (headers: Record<string, string>) =>
      app.fetch('/me/wishlist', {
        method: 'POST',
        headers: { Cookie: cookie, Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ wishlist_text: 'should not save', notes_text: '' }),
      });
    expect((await save({ Origin: 'null' })).status).toBe(403);
    expect((await save({ Origin: 'https://secret-santa.example.com', 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await save({ Origin: 'https://evil.example' })).status).toBe(403);
    const interests = await app.env.DB.prepare(`SELECT wishlist_text FROM interests WHERE member_id = ?`)
      .bind(members[0].id)
      .first<{ wishlist_text: string }>();
    expect(interests?.wishlist_text ?? '').not.toContain('should not save');
    expect((await save({ Origin: 'null', 'Sec-Fetch-Site': 'same-origin' })).status).toBe(200);

    // Admin login: cross-site rejected, Origin: null + same-origin accepted
    const loginBody = new URLSearchParams({ password: TEST_ADMIN_TOKEN }).toString();
    const badLogin = await app.fetch('/admin/login', {
      method: 'POST',
      headers: { ...formHeaders, Origin: 'https://evil.example' },
      body: loginBody,
    });
    expect(badLogin.status).toBe(403);
    expect(badLogin.headers.get('Set-Cookie')).toBeNull();
    const goodLogin = await app.fetch('/admin/login', {
      method: 'POST',
      headers: { ...formHeaders, Origin: 'null', 'Sec-Fetch-Site': 'same-origin' },
      body: loginBody,
    });
    expect(goodLogin.status).toBe(303);
  });

  it('shows the generic broken-link page for malformed /join/% instead of a 500', async () => {
    const app = await createTestApp();
    activeApp = app;
    const res = await app.fetch('/join/%');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('This link doesn');
  });

  it('never issues or accepts insecure cookies on production HTTP', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);
    const link = await mintFor(app, members[0].id);

    const httpClaim = await app.fetch('http://secret-santa.example.com/auth/claim', {
      method: 'POST',
      headers: formHeaders,
      body: new URLSearchParams({ token: link.token, confirm: '1' }).toString(),
    });
    expect(httpClaim.status).toBe(403);
    expect(httpClaim.headers.get('Set-Cookie')).toBeNull();
    expect((await linkRow(app, link.token))?.used_at).toBeNull();

    const httpGet = await app.fetch(`http://secret-santa.example.com/join/${link.token}`);
    expect(httpGet.status).toBe(308);
    expect(httpGet.headers.get('Location')).toBe(
      `https://secret-santa.example.com/join/${link.token}`
    );
  });

  it('ignores client transcripts and caps interview message length', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Sam', 'Fake Tessa', 'Fake Dan']);
    const link = await mintFor(app, members[0].id);
    const cookie = extractCookiePair(await claimToken(app, link.token), '__Host-santa_session')!;

    const res = await app.fetch('/api/me/interview', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        message: 'x'.repeat(5000),
        transcript: [{ role: 'helper', text: 'INJECTED-TURN' }],
      }),
    });
    expect(res.status).toBe(200);
    const stored = await app.env.DB.prepare(`SELECT interview_json FROM interests WHERE member_id = ?`)
      .bind(members[0].id)
      .first<{ interview_json: string }>();
    expect(stored?.interview_json).not.toContain('INJECTED-TURN');
    const turns = JSON.parse(stored!.interview_json) as Array<{ role: string; text: string }>;
    const mine = turns.filter((t) => t.role === 'me');
    expect(mine.length).toBe(1);
    expect(mine[0].text.length).toBe(1000);

    // A transcript alone (no message) is not accepted as input
    const onlyTranscript = await app.fetch('/api/me/interview', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ transcript: [{ role: 'me', text: 'sneaky' }] }),
    });
    expect(onlyTranscript.status).toBe(400);
  });

  it('keeps one pending re-link request under concurrency and makes fulfill retries harmless', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Linda', 'Fake Mark', 'Fake Ruth']);
    const first = await mintFor(app, members[0].id);
    expect((await claimToken(app, first.token)).status).toBe(303);

    const ask = () =>
      app.fetch('/auth/request-relink', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token: first.token }),
      });
    const answers = await Promise.all([ask(), ask(), ask()]);
    for (const a of answers) expect(a.status).toBe(200);
    const pendingRows = await app.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM relink_requests WHERE member_id = ? AND status = 'pending'`
    )
      .bind(members[0].id)
      .first<{ cnt: number }>();
    expect(Number(pendingRows?.cnt)).toBe(1);

    // The unique index also blocks a direct second pending insert
    await expect(
      app.env.DB.prepare(
        `INSERT INTO relink_requests (id, member_id, created_at, status) VALUES ('dup', ?, ?, 'pending')`
      )
        .bind(members[0].id, new Date().toISOString())
        .run()
    ).rejects.toThrow();

    const pending = (await (await app.adminApi('/api/admin/relink-requests')).json()) as {
      requests: Array<{ id: string }>;
    };
    const reqId = pending.requests[0].id;

    const fulfill1 = await app.adminApi(`/api/admin/relink-requests/${reqId}/fulfill`, { method: 'POST' });
    expect(fulfill1.status).toBe(201);
    const sent = (await fulfill1.json()) as { url: string };
    const sentToken = new URL(sent.url).pathname.replace('/join/', '');

    // Retry of the same request: 409, and the link already sent still works
    const fulfill2 = await app.adminApi(`/api/admin/relink-requests/${reqId}/fulfill`, { method: 'POST' });
    expect(fulfill2.status).toBe(409);
    expect((await linkRow(app, sentToken))?.invalidated_at).toBeNull();
    expect((await claimToken(app, sentToken)).status).toBe(303);

    // 15-minute cooldown still applies after fulfillment
    const again = await ask();
    expect(await again.json()).toEqual({ ok: true, already_requested: true });
  });

  it('requires literal rerun confirmation, serializes concurrent draws, and reports counts only', async () => {
    const { app } = await setupWithFakeMembers(['Fake A', 'Fake B', 'Fake C', 'Fake D']);

    const draw = (body: unknown) =>
      app.adminApi('/api/admin/draw', { method: 'POST', body: JSON.stringify(body) });

    // Two concurrent first draws: exactly one commits
    const [d1, d2] = await Promise.all([draw({}), draw({})]);
    expect([d1.status, d2.status].sort()).toEqual([200, 409]);
    const committed = (await (d1.status === 200 ? d1 : d2).json()) as Record<string, unknown>;
    expect(committed).toEqual({ ok: true, count: 4 });
    const settingsAfterFirst = await app.env.DB.prepare(
      `SELECT draw_run_at, draw_size FROM settings WHERE id = 1`
    ).first<{ draw_run_at: string; draw_size: number }>();
    expect(settingsAfterFirst?.draw_size).toBe(4);

    // String "false" (or other truthy junk) never confirms a redraw
    expect((await draw({ rerun: 'false' })).status).toBe(409);
    expect((await draw({ rerun: 1 })).status).toBe(409);
    const unchanged = await app.env.DB.prepare(`SELECT draw_run_at FROM settings WHERE id = 1`).first<{
      draw_run_at: string;
    }>();
    expect(unchanged?.draw_run_at).toBe(settingsAfterFirst?.draw_run_at);
    expect((await draw({ rerun: 'true' })).status).toBe(200);

    // Adding someone after the draw is flagged by counts (never pairings)
    await app.adminApi('/api/admin/members', {
      method: 'POST',
      body: JSON.stringify({ name: 'Fake Late' }),
    });
    const status = (await (await app.adminApi('/api/admin/draw')).json()) as Record<string, unknown>;
    expect(status).toMatchObject({ member_count: 5, assignment_count: 4, draw_size: 4, needs_redraw: true });

    const login = await app.fetch('/admin/login', {
      method: 'POST',
      headers: formHeaders,
      body: new URLSearchParams({ password: TEST_ADMIN_TOKEN }).toString(),
    });
    const adminCookie = extractCookiePair(login, '__Host-santa_admin')!;
    const adminHtml = await (await app.fetch('/admin', { headers: { Cookie: adminCookie } })).text();
    expect(adminHtml).toContain('4 of 5 people have a match.');
    expect(adminHtml).toContain('Some people have no match. Run the draw again.');
  });

  it('uses PUBLIC_ORIGIN for minted links and refuses a short ADMIN_TOKEN', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake A', 'Fake B', 'Fake C']);
    app.env.PUBLIC_ORIGIN = 'https://family.example.test/';
    const minted = await mintFor(app, members[0].id);
    expect(minted.url.startsWith('https://family.example.test/join/')).toBe(true);

    app.env.ADMIN_TOKEN = 'too-short';
    const api = await app.fetch('/api/admin/members', {
      headers: { Authorization: 'Bearer too-short' },
    });
    expect(api.status).toBe(503);
    const login = await app.fetch('/admin/login', {
      method: 'POST',
      headers: formHeaders,
      body: new URLSearchParams({ password: 'too-short' }).toString(),
    });
    expect(login.status).toBe(503);
    expect(login.headers.get('Set-Cookie')).toBeNull();
  });

  it('renders the gift tag as separate reveal and hide buttons, never nested', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake A', 'Fake B', 'Fake C']);
    await app.adminApi('/api/admin/draw', { method: 'POST', body: '{}' });
    const link = await mintFor(app, members[0].id);
    const cookie = extractCookiePair(await claimToken(app, link.token), '__Host-santa_session')!;
    const html = await (await app.fetch('/me', { headers: { Cookie: cookie } })).text();

    expect(html).toContain('id="gift-tag" class="tag" data-open="false"');
    expect(html).toMatch(/<button type="submit" id="tag-reveal-btn" class="reveal" aria-expanded="false" aria-controls="match">/);
    expect(html).toContain('<div class="face back" id="match">');
    expect(html).toContain('<button type="button" id="tag-hide-btn"');
    expect(html).not.toContain('role="button"');
    // No <button> opens before the reveal button closes
    const revealStart = html.indexOf('id="tag-reveal-btn"');
    const revealEnd = html.indexOf('</button>', revealStart);
    expect(html.slice(revealStart, revealEnd)).not.toContain('<button');
  });
});

describe('9. Voice & bilingual onboarding', () => {
  const formHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };

  it('renders bilingual + kid-mode onboarding, enforces voice rate limits, and synthesizes fallback wishlist', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Elena', 'Fake Leo', 'Fake Maya']);

    // Admin sets Spanish for Elena and Kid Mode for Leo
    const prefElena = await app.adminApi(`/api/admin/members/${members[0].id}/preferences`, {
      method: 'PATCH',
      body: JSON.stringify({ preferred_lang: 'es' }),
    });
    expect(prefElena.status).toBe(200);
    expect(await prefElena.json()).toEqual({ ok: true, preferred_lang: 'es', is_kid: false });

    const prefLeo = await app.adminApi(`/api/admin/members/${members[1].id}/preferences`, {
      method: 'PATCH',
      body: JSON.stringify({ is_kid: true }),
    });
    expect(prefLeo.status).toBe(200);
    expect(await prefLeo.json()).toEqual({ ok: true, preferred_lang: 'en', is_kid: true });

    // Elena's invite landing page renders in Spanish before claiming (without leaking name into <head>)
    const elenaLink = await mintFor(app, members[0].id);
    const elenaJoinRes = await app.fetch(`/join/${elenaLink.token}`);
    expect(elenaJoinRes.status).toBe(200);
    const elenaJoinHtml = await elenaJoinRes.text();
    expect(elenaJoinHtml).toContain('¡Hola, Fake!');
    expect(elenaJoinHtml).toContain('Continuar como Fake Elena');
    expect(elenaJoinHtml.slice(0, elenaJoinHtml.indexOf('</head>'))).not.toContain('Elena');

    // First-time claims redirect straight to /me/onboarding
    const elenaClaimRes = await claimToken(app, elenaLink.token);
    expect(elenaClaimRes.status).toBe(303);
    expect(elenaClaimRes.headers.get('Location')).toBe('/me/onboarding');
    const elenaCookie = extractCookiePair(elenaClaimRes, '__Host-santa_session')!;

    const leoLink = await mintFor(app, members[1].id);
    const leoCookie = extractCookiePair(await claimToken(app, leoLink.token), '__Host-santa_session')!;

    // Admin member summary exposes preferred_lang & is_kid cleanly without pairings
    const adminMembersRes = await app.adminApi('/api/admin/members');
    expect(adminMembersRes.status).toBe(200);
    const adminMembersJson = (await adminMembersRes.json()) as {
      members: Array<{ id: string; preferred_lang: string; is_kid: boolean }>;
    };
    const elenaSummary = adminMembersJson.members.find((m) => m.id === members[0].id);
    const leoSummary = adminMembersJson.members.find((m) => m.id === members[1].id);
    expect(elenaSummary).toMatchObject({ preferred_lang: 'es', is_kid: false });
    expect(leoSummary).toMatchObject({ preferred_lang: 'en', is_kid: true });

    // Elena gets Spanish onboarding + Permissions-Policy + strict CSP
    const elenaOb = await app.fetch('/me/onboarding', { headers: { Cookie: elenaCookie } });
    expect(elenaOb.status).toBe(200);
    expect(elenaOb.headers.get('Permissions-Policy')).toBe('microphone=(self)');
    expect(elenaOb.headers.get('Content-Security-Policy')).toContain("connect-src 'self'");
    const elenaHtml = await elenaOb.text();
    expect(elenaHtml).toContain('Intercambio Navideño');
    expect(elenaHtml).toContain('¿Qué has disfrutado mucho últimamente?');

    // Leo gets Kid Mode wording and pre-wishlist /me prioritizes /me/onboarding over manual entry
    const leoOb = await app.fetch('/me/onboarding', { headers: { Cookie: leoCookie } });
    expect(leoOb.status).toBe(200);
    const leoHtml = await leoOb.text();
    expect(leoHtml).toContain('games, Lego, sports');

    const leoMeHtml = await (await app.fetch('/me', { headers: { Cookie: leoCookie } })).text();
    expect(leoMeHtml).toContain('id="primary-onboarding-cta"');
    expect(leoMeHtml).toContain('href="/me/onboarding"');
    expect(leoMeHtml).toContain('<details class="manual-wishlist-disclosure');
    expect(leoMeHtml.indexOf('id="primary-onboarding-cta"')).toBeLessThan(
      leoMeHtml.indexOf('id="wishlist-form"')
    );
    expect(leoMeHtml).not.toContain('href="/me/interview"');

    // Save answers + finalize (deterministic fallback without OPENAI_API_KEY) + confirm save
    const ans1 = await app.fetch('/api/me/onboarding/answer', {
      method: 'POST',
      headers: { Cookie: elenaCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ qid: 'q1', text: 'Café de olla y tejer bufandas', lang: 'es' }),
    });
    expect(ans1.status).toBe(200);

    const ans2 = await app.fetch('/api/me/onboarding/answer', {
      method: 'POST',
      headers: { Cookie: elenaCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ qid: 'q3', text: 'Talla M, color verde pino', lang: 'es' }),
    });
    expect(ans2.status).toBe(200);

    const fin = await app.fetch('/api/me/onboarding/finalize', {
      method: 'POST',
      headers: { Cookie: elenaCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ lang: 'es' }),
    });
    expect(fin.status).toBe(200);
    const finJson = (await fin.json()) as { ok: boolean; wishlist_text: string; notes_text: string; used_terra: boolean };
    expect(finJson.ok).toBe(true);
    expect(finJson.used_terra).toBe(false);
    expect(finJson.wishlist_text).toContain('Café de olla y tejer bufandas');
    expect(finJson.notes_text).toContain('Talla M, color verde pino');

    const saveRes = await app.fetch('/api/me/onboarding/save', {
      method: 'POST',
      headers: { Cookie: elenaCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ wishlist_text: finJson.wishlist_text, notes_text: finJson.notes_text }),
    });
    expect(saveRes.status).toBe(200);

    // Saved items appear on /me in Spanish, with .flash banner, no duplicate data-toast, and prominent helper CTA above open form
    const meHtml = await (await app.fetch('/me?msg=saved', { headers: { Cookie: elenaCookie } })).text();
    expect(meHtml).toContain('Café de olla y tejer bufandas');
    expect(meHtml).toContain('Tu lista de deseos');
    expect(meHtml).toContain('Guardar mi lista');
    expect(meHtml).toContain('Platicar o escribir con el ayudante');
    expect(meHtml).toContain('id="primary-onboarding-cta"');
    expect(meHtml.indexOf('id="primary-onboarding-cta"')).toBeLessThan(meHtml.indexOf('id="wishlist-form"'));
    expect(meHtml).not.toContain('<details class="manual-wishlist-disclosure');
    expect(meHtml).toContain('<div class="flash" role="status">Guardado.</div>');
    expect(meHtml).not.toContain('data-toast=');

    // Voice SDP endpoint enforces auth, origin, does not burn quota on failure, and enforces 12/day on success
    expect((await app.fetch('/api/me/voice/session', { method: 'POST', body: '{}' })).status).toBe(401);
    const foreign = await app.fetch('/api/me/voice/session', {
      method: 'POST',
      headers: { Cookie: elenaCookie, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ sdp: 'v=0\r\n' }),
    });
    expect(foreign.status).toBe(403);

    // Failed attempts (503 when OPENAI_API_KEY is unset) must not burn daily quota
    for (let i = 0; i < 4; i++) {
      const attempt = await app.fetch('/api/me/voice/session', {
        method: 'POST',
        headers: { Cookie: elenaCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n', lang: 'es', current_qid: 'q1' }),
      });
      expect(attempt.status).toBe(503);
    }

    // With OPENAI_API_KEY + upstream WebRTC answer, up to 12/day succeed and #13 returns 429
    app.env.OPENAI_API_KEY = 'sk-test-voice-mock';
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ session: { id: 'sess_test' }, transport: { type: 'webrtc', sdp: 'v=0\r\na=sendrecv\r\n' } }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;
    try {
      for (let i = 0; i < 12; i++) {
        const attempt = await app.fetch('/api/me/voice/session', {
          method: 'POST',
          headers: { Cookie: elenaCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n', lang: 'es', current_qid: 'q1' }),
        });
        expect(attempt.status).toBe(200);
      }
      const thirteenth = await app.fetch('/api/me/voice/session', {
        method: 'POST',
        headers: { Cookie: elenaCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n', lang: 'es', current_qid: 'q1' }),
      });
      expect(thirteenth.status).toBe(429);
    } finally {
      globalThis.fetch = origFetch;
      delete app.env.OPENAI_API_KEY;
    }
    expect(formHeaders['Content-Type']).toBeTruthy();
  });
});

describe('10. Pinned assignments API & privacy invariant', () => {
  it('enforces auth, validates exclusions/duplicates, hides pins from UI, and honors pins on draw', async () => {
    const { app, members } = await setupWithFakeMembers([
      'Fake Alex',
      'Fake Blair',
      'Fake Casey',
      'Fake Devon',
    ]);

    // Unauthenticated rejected
    expect((await app.fetch('/api/admin/pins')).status).toBe(401);

    // Self-pin rejected
    const selfPin = await app.adminApi('/api/admin/pins', {
      method: 'POST',
      body: JSON.stringify({ giver_id: members[2].id, recipient_id: members[2].id }),
    });
    expect(selfPin.status).toBe(400);

    // Excluded-pair pin rejected
    await app.adminApi('/api/admin/exclusions', {
      method: 'POST',
      body: JSON.stringify({ member_a: members[2].id, member_b: members[3].id }),
    });
    const exclPin = await app.adminApi('/api/admin/pins', {
      method: 'POST',
      body: JSON.stringify({ giver_id: members[2].id, recipient_id: members[3].id }),
    });
    expect(exclPin.status).toBe(400);

    // Valid pin Casey -> Alex returns counts only (never member IDs or names)
    const pinRes = await app.adminApi('/api/admin/pins', {
      method: 'POST',
      body: JSON.stringify({ giver_id: members[2].id, recipient_id: members[0].id }),
    });
    expect(pinRes.status).toBe(201);
    const pinText = await pinRes.text();
    expect(JSON.parse(pinText)).toEqual({ ok: true, count: 1 });
    for (const m of members) {
      expect(pinText).not.toContain(m.id);
      expect(pinText).not.toContain(m.name);
    }

    const listPins = await app.adminApi('/api/admin/pins');
    expect(listPins.status).toBe(200);
    expect(await listPins.json()).toEqual({ count: 1 });

    // Claim sessions for Casey and others, then run draw
    const cookies = new Map<string, string>();
    for (const m of members) {
      const link = await mintFor(app, m.id);
      const claim = await claimToken(app, link.token);
      cookies.set(m.id, extractCookiePair(claim, '__Host-santa_session')!);
    }

    const drawRes = await app.adminApi('/api/admin/draw', { method: 'POST', body: '{}' });
    expect(drawRes.status).toBe(200);

    // Casey MUST decrypt Fake Alex
    const caseyMatch = (await (
      await app.fetch('/api/me/match', { headers: { Cookie: cookies.get(members[2].id)! } })
    ).json()) as { drawn: boolean; recipient?: { name: string } };
    expect(caseyMatch.drawn).toBe(true);
    expect(caseyMatch.recipient?.name).toBe('Fake Alex');

    // Every member gets a unique valid non-self match, respecting exclusion Casey <-> Devon
    const drawnNames = new Set<string>();
    for (const m of members) {
      const res = (await (
        await app.fetch('/api/me/match', { headers: { Cookie: cookies.get(m.id)! } })
      ).json()) as { drawn: boolean; recipient?: { name: string } };
      expect(res.drawn).toBe(true);
      expect(res.recipient?.name).not.toBe(m.name);
      drawnNames.add(res.recipient!.name);
    }
    expect(drawnNames.size).toBe(4);

    // Human /admin UI never exposes pins or matches
    const login = await app.fetch('/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: TEST_ADMIN_TOKEN }).toString(),
    });
    const adminCookie = extractCookiePair(login, '__Host-santa_admin')!;
    const adminHtml = await (await app.fetch('/admin', { headers: { Cookie: adminCookie } })).text();
    expect(adminHtml.toLowerCase()).not.toContain('pinned');

    // DELETE clears pin cleanly
    const delRes = await app.adminApi('/api/admin/pins', {
      method: 'DELETE',
      body: JSON.stringify({ giver_id: members[2].id }),
    });
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ ok: true, removed: 1, count: 0 });
  });
});

describe('11. Reusable branding & organizer customization via env vars', () => {
  it('supports custom APP_TITLE and ORGANIZER_NAME without hardcoding personal details', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);
    app.env.APP_TITLE = 'Studio Holiday Exchange';
    app.env.ORGANIZER_NAME = 'Jordan';

    const homeHtml = await (await app.fetch('/')).text();
    expect(homeHtml).toContain('<title>Studio Holiday Exchange</title>');
    expect(homeHtml).toContain('Jordan sent everyone a private link');
    expect(homeHtml).toContain('Ask Jordan for a fresh one.');

    const link = await mintFor(app, members[0].id);
    await claimToken(app, link.token);

    const usedHtml = await (await app.fetch(`/join/${link.token}`)).text();
    expect(usedHtml).toContain('Ask Jordan for a new link');
  });
});

describe('12. Shared wishlists, anonymous spoiler-free claiming, private quality score, and onboarding back nav', () => {
  it('auto-migrates legacy wishlists once, preserves claims on edit, and supports item CRUD', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);

    const aliceCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[0].id)).token),
      '__Host-santa_session'
    )!;
    const bobCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[1].id)).token),
      '__Host-santa_session'
    )!;

    // Seed legacy multiline wishlist directly in D1 before migration
    await app.env.DB.prepare(
      `INSERT INTO interests (member_id, wishlist_text, notes_text, interview_json, updated_at)
       VALUES (?, ?, ?, '[]', ?)`
    )
      .bind(
        members[0].id,
        '• Pour-over kettle https://example.com/kettle\n• Merino wool socks — size M',
        'No scented candles please',
        new Date().toISOString()
      )
      .run();

    // GET /me triggers one-time migration and renders discrete items without exposing any claim state
    const aliceMe = await (await app.fetch('/me', { headers: { Cookie: aliceCookie } })).text();
    expect(aliceMe).toContain('Pour-over kettle');
    expect(aliceMe).toContain('https://example.com/kettle');
    expect(aliceMe).toContain('Merino wool socks');
    expect(aliceMe).toContain('size M');
    expect(aliceMe).not.toContain('Already claimed');
    expect(aliceMe).not.toContain('I got this');

    // Add a new item (rejects unsafe javascript: URL while keeping valid title)
    const addRes = await app.fetch('/me/wishlist/items', {
      method: 'POST',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        title: 'Coffee grinder',
        url: 'javascript:alert(1)',
        notes: 'Manual burr',
      }),
    });
    expect(addRes.status).toBe(201);
    const added = (await addRes.json()) as { ok: boolean; item: { id: string; url: string } };
    expect(added.ok).toBe(true);
    expect(added.item.url).toBe('');

    // Bob claims the Coffee grinder on Alice's shared list
    const claimRes = await app.fetch(`/api/wishlists/items/${added.item.id}/claim`, {
      method: 'POST',
      headers: { Cookie: bobCookie, Accept: 'application/json' },
    });
    expect(claimRes.status).toBe(200);
    expect(await claimRes.json()).toEqual({ ok: true, claim_state: 'claimed_by_me' });

    // Alice edits the Coffee grinder -> Bob's hidden claim MUST be preserved
    const editRes = await app.fetch(`/me/wishlist/items/${added.item.id}`, {
      method: 'PATCH',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        title: 'Hand coffee grinder',
        url: 'https://example.com/grinder',
        notes: 'Stainless steel burr',
      }),
    });
    expect(editRes.status).toBe(200);
    const edited = (await editRes.json()) as { item: { title: string; url: string } };
    expect(edited.item.title).toBe('Hand coffee grinder');
    expect(edited.item.url).toBe('https://example.com/grinder');

    const bobView = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: bobCookie } })
    ).text();
    expect(bobView).toContain('Hand coffee grinder');
    expect(bobView).toContain('You got this');

    // Deleting all items must NOT re-import legacy interests.wishlist_text
    const rows = await app.env.DB.prepare(`SELECT id FROM wishlist_items WHERE member_id = ?`)
      .bind(members[0].id)
      .all<{ id: string }>();
    for (const r of rows.results) {
      const del = await app.fetch(`/me/wishlist/items/${r.id}`, {
        method: 'DELETE',
        headers: { Cookie: aliceCookie, Accept: 'application/json' },
      });
      expect(del.status).toBe(200);
    }
    const aliceAfterDelete = await (await app.fetch('/me', { headers: { Cookie: aliceCookie } })).text();
    expect(aliceAfterDelete).toContain('No wishlist items added yet.');
    const listStart = aliceAfterDelete.indexOf('id="my-wishlist-items"');
    const listEnd = aliceAfterDelete.indexOf('</ul>', listStart);
    const itemsListHtml = aliceAfterDelete.slice(listStart, listEnd);
    expect(itemsListHtml).not.toContain('Pour-over kettle');
    expect(itemsListHtml).not.toContain('Merino wool socks');
  });

  it('enforces anonymous spoiler-free claiming across /wishlists, /me, and /api/me/match', async () => {
    const { app, members } = await setupWithFakeMembers([
      'Fake Alice',
      'Fake Bob',
      'Fake Carol',
      'Fake Dave',
    ]);

    const cookies = new Map<string, string>();
    for (const m of members) {
      const claim = await claimToken(app, (await mintFor(app, m.id)).token);
      cookies.set(m.id, extractCookiePair(claim, '__Host-santa_session')!);
    }

    const aliceCookie = cookies.get(members[0].id)!;
    const bobCookie = cookies.get(members[1].id)!;
    const carolCookie = cookies.get(members[2].id)!;

    // Alice adds 2 items
    const item1 = (
      (await (
        await app.fetch('/me/wishlist/items', {
          method: 'POST',
          headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ title: 'Ceramic pour-over dripper', url: 'https://example.com/v60', notes: 'White' }),
        })
      ).json()) as { item: { id: string } }
    ).item;

    const item2 = (
      (await (
        await app.fetch('/me/wishlist/items', {
          method: 'POST',
          headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ title: 'Dark roast coffee beans', url: '', notes: 'Whole bean' }),
        })
      ).json()) as { item: { id: string } }
    ).item;

    // Everyone (even before draw / not Alice's Santa) can see everyone's list on /wishlists
    const carolDirHtml = await (await app.fetch('/wishlists', { headers: { Cookie: carolCookie } })).text();
    expect(carolDirHtml).toContain('Fake Alice');
    expect(carolDirHtml).toContain('2 items');
    expect(carolDirHtml).toContain('2 open');

    // Alice NEVER sees open/claimed counts for her own list on /wishlists or /wishlists/:aliceId
    const aliceDirHtml = await (await app.fetch('/wishlists', { headers: { Cookie: aliceCookie } })).text();
    expect(aliceDirHtml).not.toContain('2 open');
    expect(aliceDirHtml).toContain('Edit on My page');

    // Alice CANNOT claim her own item
    const selfClaim = await app.fetch(`/api/wishlists/items/${item1.id}/claim`, {
      method: 'POST',
      headers: { Cookie: aliceCookie, Accept: 'application/json' },
    });
    expect(selfClaim.status).toBe(403);

    // Concurrent claims by Bob and Carol -> exactly one wins (200) and one gets 409
    const [bobClaim, carolClaim] = await Promise.all([
      app.fetch(`/api/wishlists/items/${item1.id}/claim`, {
        method: 'POST',
        headers: { Cookie: bobCookie, Accept: 'application/json' },
      }),
      app.fetch(`/api/wishlists/items/${item1.id}/claim`, {
        method: 'POST',
        headers: { Cookie: carolCookie, Accept: 'application/json' },
      }),
    ]);
    expect([bobClaim.status, carolClaim.status].sort()).toEqual([200, 409]);

    const winnerCookie = bobClaim.status === 200 ? bobCookie : carolCookie;
    const loserCookie = bobClaim.status === 200 ? carolCookie : bobCookie;
    const winnerName = bobClaim.status === 200 ? 'Fake Bob' : 'Fake Carol';

    // Winner sees "You got this" + Undo
    const winnerHtml = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: winnerCookie } })
    ).text();
    expect(winnerHtml).toContain('You got this');
    expect(winnerHtml).toContain('Undo');

    // Other shopper sees "Already claimed", NO Undo, and NEVER sees winner's name/ID
    const loserHtml = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: loserCookie } })
    ).text();
    expect(loserHtml).toContain('Already claimed');
    expect(loserHtml).not.toContain('You got this');
    expect(loserHtml).not.toContain(winnerName);
    expect(loserHtml).not.toContain(members[bobClaim.status === 200 ? 1 : 2].id);

    // Loser CANNOT undo winner's claim
    const stolenUndo = await app.fetch(`/api/wishlists/items/${item1.id}/unclaim`, {
      method: 'POST',
      headers: { Cookie: loserCookie, Accept: 'application/json' },
    });
    expect(stolenUndo.status).toBe(403);

    // Alice NEVER sees any claimed state on /me or /wishlists/:aliceId
    const aliceOwnList = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: aliceCookie } })
    ).text();
    expect(aliceOwnList).toContain('Ceramic pour-over dripper');
    expect(aliceOwnList).not.toContain('Already claimed');
    expect(aliceOwnList).not.toContain('You got this');
    expect(aliceOwnList).not.toContain('is-claimed');

    // Pin Bob -> Alice and draw; Bob's /api/me/match returns items with claim_state (never claimed_by_member_id)
    await app.adminApi('/api/admin/pins', {
      method: 'POST',
      body: JSON.stringify({ giver_id: members[1].id, recipient_id: members[0].id }),
    });
    await app.adminApi('/api/admin/draw', { method: 'POST', body: '{}' });

    const matchRes = await app.fetch('/api/me/match', { headers: { Cookie: bobCookie } });
    expect(matchRes.status).toBe(200);
    const matchText = await matchRes.text();
    expect(matchText).not.toContain('claimed_by_member_id');
    const matchJson = JSON.parse(matchText) as {
      drawn: boolean;
      recipient?: {
        id: string;
        items: Array<{ id: string; claim_state: string }>;
      };
    };
    expect(matchJson.drawn).toBe(true);
    expect(matchJson.recipient?.id).toBe(members[0].id);
    const i1 = matchJson.recipient?.items.find((x) => x.id === item1.id);
    const i2 = matchJson.recipient?.items.find((x) => x.id === item2.id);
    expect(i1?.claim_state).toBe(bobClaim.status === 200 ? 'claimed_by_me' : 'claimed_by_other');
    expect(i2?.claim_state).toBe('available');

    // Winner can unclaim cleanly, making item1 available again
    const undoRes = await app.fetch(`/api/wishlists/items/${item1.id}/unclaim`, {
      method: 'POST',
      headers: { Cookie: winnerCookie, Accept: 'application/json' },
    });
    expect(undoRes.status).toBe(200);
    expect(await undoRes.json()).toEqual({ ok: true, claim_state: 'available' });

    const afterUndoHtml = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: loserCookie } })
    ).text();
    expect(afterUndoHtml).not.toContain('Already claimed');
  });

  it('scores wishlists privately for the owner only (scaling to budget + using gpt-6.1-terra when configured)', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);

    await app.adminApi('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ budget_text: '$50' }),
    });

    const aliceCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[0].id)).token),
      '__Host-santa_session'
    )!;
    const bobCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[1].id)).token),
      '__Host-santa_session'
    )!;

    // Vague + far-over-budget wishlist should score poorly on heuristic fallback
    await app.fetch('/me/wishlist/items', {
      method: 'POST',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ title: 'Technology', notes: '' }),
    });
    await app.fetch('/me/wishlist/items', {
      method: 'POST',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ title: 'iPad Pro $999', notes: '' }),
    });

    const poorRes = await app.fetch('/api/me/wishlist-score', {
      method: 'POST',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({}),
    });
    expect(poorRes.status).toBe(200);
    const poorData = (await poorRes.json()) as {
      ok: boolean;
      cached: boolean;
      score: { overall_score: number; tier: string; summary: string; budget_note: string };
    };
    expect(poorData.ok).toBe(true);
    expect(poorData.cached).toBe(false);
    expect(poorData.score.overall_score).toBeLessThan(60);

    // Repeating without edits returns cached score
    const cachedRes = await app.fetch('/api/me/wishlist-score', {
      method: 'POST',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({}),
    });
    const cachedData = (await cachedRes.json()) as { cached: boolean };
    expect(cachedData.cached).toBe(true);

    // When OPENAI_API_KEY is present, calls gpt-6.1-terra via /v1/responses and persists score
    app.env.OPENAI_API_KEY = 'sk-test-terra-score';
    let capturedModel = '';
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
      capturedModel = parsedBody.model ?? '';
      return new Response(
        JSON.stringify({
          output_text: JSON.stringify({
            overall_score: 88,
            tier: 'great',
            summary: 'TERRA_PRIVATE_SCORE_SUMMARY',
            specificity_note: 'Concrete gift ideas with sizes included.',
            budget_note: 'All picks fit comfortably under $50.',
            tips: ['Add one more snack idea if you want a stocking stuffer.'],
          }),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const terraRes = await app.fetch('/api/me/wishlist-score', {
        method: 'POST',
        headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      expect(terraRes.status).toBe(200);
      const terraJson = (await terraRes.json()) as {
        score: { overall_score: number; tier: string; summary: string; model: string };
      };
      expect(capturedModel).toBe('gpt-6.1-terra');
      expect(terraJson.score.overall_score).toBe(88);
      expect(terraJson.score.model).toBe('gpt-6.1-terra');
      expect(terraJson.score.summary).toBe('TERRA_PRIVATE_SCORE_SUMMARY');
    } finally {
      globalThis.fetch = origFetch;
      delete app.env.OPENAI_API_KEY;
    }

    // Score MUST appear on Alice's own /me, and NEVER anywhere Bob or Admin can see!
    const aliceMe = await (await app.fetch('/me', { headers: { Cookie: aliceCookie } })).text();
    expect(aliceMe).toContain('TERRA_PRIVATE_SCORE_SUMMARY');
    expect(aliceMe).toContain('Only visible to you');

    const bobViewingAlice = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: bobCookie } })
    ).text();
    expect(bobViewingAlice).not.toContain('TERRA_PRIVATE_SCORE_SUMMARY');
    expect(bobViewingAlice).not.toContain('88/100');

    const adminWishlists = await (await app.adminApi('/api/admin/wishlists')).text();
    expect(adminWishlists).not.toContain('TERRA_PRIVATE_SCORE_SUMMARY');
  });

  it('includes Back navigation on onboarding and lets admin inspect/replace unclaimed wishlists safely', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);

    await app.adminApi(`/api/admin/members/${members[0].id}/preferences`, {
      method: 'PATCH',
      body: JSON.stringify({ preferred_lang: 'es' }),
    });

    const aliceCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[0].id)).token),
      '__Host-santa_session'
    )!;
    const bobCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[1].id)).token),
      '__Host-santa_session'
    )!;

    // English and Spanish onboarding pages both render Back controls on voice, type, and review cards
    const aliceObHtml = await (await app.fetch('/me/onboarding', { headers: { Cookie: aliceCookie } })).text();
    expect(aliceObHtml).toContain('id="ob-back-btn"');
    expect(aliceObHtml).toContain('id="ob-type-back-btn"');
    expect(aliceObHtml).toContain('id="ob-review-back-btn"');
    expect(aliceObHtml).toContain('Atrás');
    expect(aliceObHtml).toContain('Volver a las preguntas');

    // Admin replaces Alice's items cleanly
    const replaceOk = await app.adminApi(`/api/admin/members/${members[0].id}/wishlist-items`, {
      method: 'PUT',
      body: JSON.stringify({
        items: [
          { title: 'Chemex filters', url: 'https://example.com/filters', notes: 'Square unbleached' },
          { title: 'Wool beanie', url: '', notes: 'Forest green' },
        ],
      }),
    });
    expect(replaceOk.status).toBe(200);
    const replaceData = (await replaceOk.json()) as { items: Array<{ id: string; title: string }> };
    expect(replaceData.items.map((i) => i.title)).toEqual(['Chemex filters', 'Wool beanie']);

    // Admin /api/admin/wishlists never leaks claims
    const adminListRes = await app.adminApi('/api/admin/wishlists');
    expect(adminListRes.status).toBe(200);
    const adminListText = await adminListRes.text();
    expect(adminListText).toContain('Chemex filters');
    expect(adminListText).not.toContain('claimed_by');

    // Once Bob claims one of Alice's items, admin PUT replace refuses with 409 so Bob's claim isn't wiped
    await app.fetch(`/api/wishlists/items/${replaceData.items[0].id}/claim`, {
      method: 'POST',
      headers: { Cookie: bobCookie, Accept: 'application/json' },
    });
    const blockedReplace = await app.adminApi(`/api/admin/members/${members[0].id}/wishlist-items`, {
      method: 'PUT',
      body: JSON.stringify({ items: [{ title: 'Something else' }] }),
    });
    expect(blockedReplace.status).toBe(409);
  });

  it('stars Really want items, floats them to the top for owner and shoppers, and preserves hidden claims', async () => {
    const { app, members } = await setupWithFakeMembers(['Fake Alice', 'Fake Bob', 'Fake Carol']);

    await app.adminApi(`/api/admin/members/${members[2].id}/preferences`, {
      method: 'PATCH',
      body: JSON.stringify({ preferred_lang: 'es' }),
    });

    const aliceCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[0].id)).token),
      '__Host-santa_session'
    )!;
    const bobCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[1].id)).token),
      '__Host-santa_session'
    )!;
    const carolCookie = extractCookiePair(
      await claimToken(app, (await mintFor(app, members[2].id)).token),
      '__Host-santa_session'
    )!;

    // Alice adds three items: first two regular, third created already starred
    const add = async (payload: { title: string; notes?: string; is_top_pick?: boolean }) => {
      const res = await app.fetch('/me/wishlist/items', {
        method: 'POST',
        headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(201);
      return ((await res.json()) as { item: { id: string; title: string; is_top_pick: boolean } }).item;
    };

    const itemRegularA = await add({ title: 'Regular Socks', notes: 'Size M' });
    const itemRegularB = await add({ title: 'Board Game Ticket to Ride' });
    const itemStarredC = await add({ title: 'Espresso Tamper', is_top_pick: true });

    expect(itemRegularA.is_top_pick).toBe(false);
    expect(itemStarredC.is_top_pick).toBe(true);

    // Bob claims itemRegularB BEFORE Alice stars it
    const claimRes = await app.fetch(`/api/wishlists/items/${itemRegularB.id}/claim`, {
      method: 'POST',
      headers: { Cookie: bobCookie, Accept: 'application/json' },
    });
    expect(claimRes.status).toBe(200);

    // Alice taps the one-tap star toggle on itemRegularB -> becomes top pick AND preserves Bob's hidden claim
    const toggleRes = await app.fetch(`/me/wishlist/items/${itemRegularB.id}/top-pick`, {
      method: 'POST',
      headers: { Cookie: aliceCookie, Accept: 'application/json' },
    });
    expect(toggleRes.status).toBe(200);
    const toggleText = await toggleRes.text();
    expect(toggleText).not.toContain('claimed');
    const toggled = JSON.parse(toggleText) as { ok: boolean; item: { id: string; is_top_pick: boolean } };
    expect(toggled.ok).toBe(true);
    expect(toggled.item.is_top_pick).toBe(true);

    // Owner /me floats starred items (itemRegularB, itemStarredC) above unstarred (itemRegularA)
    const aliceMe = await (await app.fetch('/me', { headers: { Cookie: aliceCookie } })).text();
    expect(aliceMe).toContain('aria-pressed="true"');
    expect(aliceMe).not.toContain('Already claimed');
    expect(aliceMe).not.toContain('You got this');
    expect(aliceMe.indexOf('Board Game Ticket to Ride')).toBeLessThan(aliceMe.indexOf('Regular Socks'));
    expect(aliceMe.indexOf('Espresso Tamper')).toBeLessThan(aliceMe.indexOf('Regular Socks'));

    // Shopper (Bob, EN) sees starred items first with "★ Really want" badge AND his claim still intact
    const bobView = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: bobCookie } })
    ).text();
    expect(bobView).toContain('★ Really want');
    expect(bobView).toContain('You got this');
    expect(bobView.indexOf('Board Game Ticket to Ride')).toBeLessThan(bobView.indexOf('Regular Socks'));
    expect(bobView.indexOf('Espresso Tamper')).toBeLessThan(bobView.indexOf('Regular Socks'));

    // Spanish shopper (Carol, ES) sees "★ Lo quiero mucho" badge and "Ya apartado" (never Bob's name)
    const carolView = await (
      await app.fetch(`/wishlists/${members[0].id}`, { headers: { Cookie: carolCookie } })
    ).text();
    expect(carolView).toContain('★ Lo quiero mucho');
    expect(carolView).toContain('Ya apartado');
    expect(carolView.indexOf('Board Game Ticket to Ride')).toBeLessThan(carolView.indexOf('Regular Socks'));

    // Pin Bob -> Alice and draw; /api/me/match returns starred items first with is_top_pick=true
    await app.adminApi('/api/admin/pins', {
      method: 'POST',
      body: JSON.stringify({ giver_id: members[1].id, recipient_id: members[0].id }),
    });
    await app.adminApi('/api/admin/draw', { method: 'POST', body: '{}' });

    const matchJson = (await (
      await app.fetch('/api/me/match', { headers: { Cookie: bobCookie } })
    ).json()) as {
      recipient?: { items: Array<{ id: string; title: string; is_top_pick: boolean; claim_state: string }> };
    };
    const matchItems = matchJson.recipient?.items ?? [];
    expect(matchItems.map((i) => i.title)).toEqual([
      'Board Game Ticket to Ride',
      'Espresso Tamper',
      'Regular Socks',
    ]);
    expect(matchItems[0].is_top_pick).toBe(true);
    expect(matchItems[0].claim_state).toBe('claimed_by_me');
    expect(matchItems[2].is_top_pick).toBe(false);

    // Unstarring via PATCH returns itemRegularB below starred items while still preserving claim
    const unstarRes = await app.fetch(`/me/wishlist/items/${itemRegularB.id}`, {
      method: 'PATCH',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ is_top_pick: false }),
    });
    expect(unstarRes.status).toBe(200);
    const matchAfterUnstar = (await (
      await app.fetch('/api/me/match', { headers: { Cookie: bobCookie } })
    ).json()) as {
      recipient?: { items: Array<{ id: string; title: string; is_top_pick: boolean; claim_state: string }> };
    };
    expect(matchAfterUnstar.recipient?.items.map((i) => i.title)).toEqual([
      'Espresso Tamper',
      'Regular Socks',
      'Board Game Ticket to Ride',
    ]);
    expect(matchAfterUnstar.recipient?.items[2].claim_state).toBe('claimed_by_me');
  });
});
