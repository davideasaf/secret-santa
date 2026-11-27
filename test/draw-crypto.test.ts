import { describe, expect, it } from 'vitest';
import {
  decryptRecipient,
  encryptRecipient,
  generateToken,
  sha256Hex,
  timingSafeEqual,
} from '../src/crypto';
import { runSecretSantaDraw } from '../src/draw';

describe('crypto helpers', () => {
  it('generates 256-bit random URL-safe tokens and hashes deterministically', async () => {
    const t1 = generateToken();
    const t2 = generateToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(43); // 32 bytes base64url = 43 chars
    const h1 = await sha256Hex(t1);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256Hex(t1)).toBe(h1);
  });

  it('timingSafeEqual compares strings accurately across lengths', async () => {
    expect(await timingSafeEqual('secret-abc', 'secret-abc')).toBe(true);
    expect(await timingSafeEqual('secret-abc', 'secret-abd')).toBe(false);
    expect(await timingSafeEqual('short', 'much-longer-secret')).toBe(false);
  });

  it('encrypts and decrypts recipient bound to giverId via HKDF + AES-GCM', async () => {
    const secret = 'test-match-secret-with-plenty-of-entropy-12345';
    const { ciphertext, iv } = await encryptRecipient(secret, 'giver-1', 'recipient-9');
    expect(ciphertext).not.toContain('recipient-9');

    const decrypted = await decryptRecipient(secret, 'giver-1', ciphertext, iv);
    expect(decrypted).toBe('recipient-9');

    // Different giverId MUST fail decryption
    await expect(
      decryptRecipient(secret, 'giver-2', ciphertext, iv)
    ).rejects.toThrow();

    // Wrong secret MUST fail decryption
    await expect(
      decryptRecipient('different-secret-with-plenty-of-entropy-99999', 'giver-1', ciphertext, iv)
    ).rejects.toThrow();
  });

  it('uses a fresh random IV for every encryption', async () => {
    const secret = 'test-match-secret-with-plenty-of-entropy-12345';
    const a = await encryptRecipient(secret, 'giver-1', 'recipient-9');
    const b = await encryptRecipient(secret, 'giver-1', 'recipient-9');
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });
});

describe('runSecretSantaDraw', () => {
  it('rejects fewer than 3 members', () => {
    expect(runSecretSantaDraw([], [])).toEqual({ ok: false, reason: 'too_few_members' });
    expect(runSecretSantaDraw(['a', 'b'], [])).toEqual({ ok: false, reason: 'too_few_members' });
  });

  it('produces a valid derangement honoring symmetric exclusions across 100 runs', () => {
    const members = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'];
    const exclusions: Array<[string, string]> = [
      ['m1', 'm2'],
      ['m3', 'm4'],
      ['m5', 'm6'],
      ['m7', 'm8'],
    ];

    for (let i = 0; i < 100; i++) {
      const res = runSecretSantaDraw(members, exclusions);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      expect(res.assignments.size).toBe(members.length);
      const recipients = new Set<string>();
      for (const [giver, recipient] of res.assignments.entries()) {
        expect(giver).not.toBe(recipient);
        recipients.add(recipient);
        for (const [a, b] of exclusions) {
          expect(giver === a && recipient === b).toBe(false);
          expect(giver === b && recipient === a).toBe(false);
        }
      }
      // Every member receives exactly once
      expect(recipients.size).toBe(members.length);
    }
  });

  it('solves a tight valid exclusion graph (3-cycle with forced direction)', () => {
    // 4 members where (a,b) and (c,d) are excluded: valid derangement exists (e.g. a->c, c->b, b->d, d->a)
    const res = runSecretSantaDraw(
      ['a', 'b', 'c', 'd'],
      [
        ['a', 'b'],
        ['c', 'd'],
        ['a', 'd'],
      ]
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.assignments.get('a')).toBe('c');
      expect(res.assignments.get('c')).not.toBe('d');
      expect(res.assignments.get('d')).not.toBe('a');
    }
  });

  it('fails cleanly without leaking partial pairings when exclusions make draw impossible', () => {
    // 3 members where a cannot draw b or c
    const res = runSecretSantaDraw(
      ['a', 'b', 'c'],
      [
        ['a', 'b'],
        ['a', 'c'],
      ]
    );
    expect(res).toEqual({ ok: false, reason: 'impossible' });
  });

  it('consistently solves a 10-member 5-couple exclusion graph across 50 runs', () => {
    const members = ['alex', 'blair', 'casey', 'devon', 'emery', 'finley', 'gray', 'harper', 'indie', 'jules'];
    const exclusions: Array<[string, string]> = [
      ['alex', 'blair'],
      ['casey', 'devon'],
      ['emery', 'finley'],
      ['gray', 'harper'],
      ['indie', 'jules'],
    ];

    for (let i = 0; i < 50; i++) {
      const res = runSecretSantaDraw(members, exclusions);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      expect(res.assignments.size).toBe(10);
      const recipients = new Set<string>();
      for (const [giver, recipient] of res.assignments.entries()) {
        expect(giver).not.toBe(recipient);
        recipients.add(recipient);
        for (const [a, b] of exclusions) {
          expect(giver === a && recipient === b).toBe(false);
          expect(giver === b && recipient === a).toBe(false);
        }
      }
      expect(recipients.size).toBe(10);
    }
  });

  it('honors pinned assignments while keeping remaining pairings random and respecting exclusions', () => {
    const members = ['alex', 'blair', 'casey', 'devon', 'emery', 'finley', 'gray', 'harper', 'indie', 'jules'];
    const exclusions: Array<[string, string]> = [
      ['alex', 'blair'],
      ['casey', 'devon'],
      ['emery', 'finley'],
      ['gray', 'harper'],
      ['indie', 'jules'],
    ];
    const pinned: Array<[string, string]> = [['jules', 'alex']];

    const distinctOtherDraws = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const res = runSecretSantaDraw(members, exclusions, pinned);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      expect(res.assignments.size).toBe(10);
      expect(res.assignments.get('jules')).toBe('alex');
      const recipients = new Set<string>();
      for (const [giver, recipient] of res.assignments.entries()) {
        expect(giver).not.toBe(recipient);
        recipients.add(recipient);
        for (const [a, b] of exclusions) {
          expect(giver === a && recipient === b).toBe(false);
          expect(giver === b && recipient === a).toBe(false);
        }
      }
      expect(recipients.size).toBe(10);
      distinctOtherDraws.add(res.assignments.get('alex') ?? '');
    }
    expect(distinctOtherDraws.size).toBeGreaterThan(1);
  });

  it('rejects impossible pins (self, excluded, duplicate recipient)', () => {
    const members = ['a', 'b', 'c', 'd'];
    expect(runSecretSantaDraw(members, [], [['a', 'a']])).toEqual({ ok: false, reason: 'impossible' });
    expect(runSecretSantaDraw(members, [['a', 'b']], [['a', 'b']])).toEqual({
      ok: false,
      reason: 'impossible',
    });
    expect(
      runSecretSantaDraw(members, [], [
        ['a', 'c'],
        ['b', 'c'],
      ])
    ).toEqual({ ok: false, reason: 'impossible' });
  });
});
