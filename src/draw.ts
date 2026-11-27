/**
 * Secret Santa derangement generator honoring symmetric exclusion pairs.
 * Runs server-side only. Never leaks partial pairings on error.
 */

export interface DrawResult {
  ok: true;
  assignments: Map<string, string>;
}

export interface DrawError {
  ok: false;
  reason: 'too_few_members' | 'impossible';
}

/** Unbiased random integer in [0, maxExclusive) using crypto.getRandomValues. */
function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - ((maxUint32 + 1) % maxExclusive);
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] <= limit) {
      return buf[0] % maxExclusive;
    }
  }
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildBlockedMap(
  memberIds: string[],
  exclusions: ReadonlyArray<readonly [string, string]>
): Map<string, Set<string>> {
  const blocked = new Map<string, Set<string>>();
  for (const id of memberIds) {
    blocked.set(id, new Set([id])); // no self-draw (derangement)
  }
  for (const [a, b] of exclusions) {
    // Symmetric exclusion: neither A->B nor B->A is permitted.
    blocked.get(a)?.add(b);
    blocked.get(b)?.add(a);
  }
  return blocked;
}

function isValidAssignment(
  givers: string[],
  recipients: string[],
  blocked: Map<string, Set<string>>
): boolean {
  for (let i = 0; i < givers.length; i++) {
    const giver = givers[i];
    const recipient = recipients[i];
    if (blocked.get(giver)?.has(recipient)) {
      return false;
    }
  }
  return true;
}

/**
 * Randomized backtracking solver (MRV heuristic + crypto-shuffled candidate order)
 * used as fallback if pure fair shuffle retries miss a tight valid solution.
 */
function solveByBacktracking(
  givers: string[],
  recipients: string[],
  blocked: Map<string, Set<string>>
): Map<string, string> | null {
  const allowed = new Map<string, string[]>();
  for (const giver of givers) {
    const forbidden = blocked.get(giver)!;
    const candidates = recipients.filter((r) => !forbidden.has(r));
    if (candidates.length === 0) return null;
    allowed.set(giver, shuffle(candidates));
  }

  // Order givers most-constrained first, tie-breaking randomly.
  const orderedGivers = shuffle(givers).sort(
    (a, b) => allowed.get(a)!.length - allowed.get(b)!.length
  );

  const usedRecipients = new Set<string>();
  const result = new Map<string, string>();
  let steps = 0;
  const maxSteps = 50_000;

  function backtrack(index: number): boolean {
    if (index === orderedGivers.length) return true;
    if (++steps > maxSteps) return false;

    const giver = orderedGivers[index];
    const candidates = allowed.get(giver)!;
    for (const candidate of candidates) {
      if (usedRecipients.has(candidate)) continue;
      usedRecipients.add(candidate);
      result.set(giver, candidate);
      if (backtrack(index + 1)) return true;
      result.delete(giver);
      usedRecipients.delete(candidate);
    }
    return false;
  }

  return backtrack(0) ? result : null;
}

/**
 * Generate a fair Secret Santa derangement.
 * Requires at least 3 members so nobody automatically knows who drew them.
 */
export function runSecretSantaDraw(
  memberIds: string[],
  exclusions: ReadonlyArray<readonly [string, string]>,
  pinned: ReadonlyArray<readonly [string, string]> = []
): DrawResult | DrawError {
  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length < 3) {
    return { ok: false, reason: 'too_few_members' };
  }

  const idSet = new Set(uniqueIds);
  const blocked = buildBlockedMap(uniqueIds, exclusions);

  const pinnedGivers = new Set<string>();
  const pinnedRecipients = new Set<string>();
  const pinnedMap = new Map<string, string>();

  for (const [giverId, recipientId] of pinned) {
    if (
      !idSet.has(giverId) ||
      !idSet.has(recipientId) ||
      pinnedGivers.has(giverId) ||
      pinnedRecipients.has(recipientId) ||
      blocked.get(giverId)?.has(recipientId)
    ) {
      return { ok: false, reason: 'impossible' };
    }
    pinnedGivers.add(giverId);
    pinnedRecipients.add(recipientId);
    pinnedMap.set(giverId, recipientId);
  }

  const freeGivers = uniqueIds.filter((id) => !pinnedGivers.has(id));
  const freeRecipients = uniqueIds.filter((id) => !pinnedRecipients.has(id));

  // Quick impossibility check: every free giver must have at least one allowed free recipient,
  // and every free recipient must have at least one allowed free giver.
  for (const g of freeGivers) {
    const forbidden = blocked.get(g)!;
    if (!freeRecipients.some((r) => !forbidden.has(r))) {
      return { ok: false, reason: 'impossible' };
    }
  }
  for (const r of freeRecipients) {
    if (!freeGivers.some((g) => !blocked.get(g)?.has(r))) {
      return { ok: false, reason: 'impossible' };
    }
  }

  if (freeGivers.length === 0) {
    return { ok: true, assignments: pinnedMap };
  }

  // First try fair random shuffles (uniform over all valid derangements).
  const maxShuffleAttempts = 500;
  for (let attempt = 0; attempt < maxShuffleAttempts; attempt++) {
    const shuffled = shuffle(freeRecipients);
    if (isValidAssignment(freeGivers, shuffled, blocked)) {
      const assignments = new Map(pinnedMap);
      for (let i = 0; i < freeGivers.length; i++) {
        assignments.set(freeGivers[i], shuffled[i]);
      }
      return { ok: true, assignments };
    }
  }

  // Fallback for tight but valid exclusion graphs.
  const solved = solveByBacktracking(freeGivers, freeRecipients, blocked);
  if (solved) {
    const assignments = new Map(pinnedMap);
    for (const [g, r] of solved.entries()) {
      assignments.set(g, r);
    }
    return { ok: true, assignments };
  }

  return { ok: false, reason: 'impossible' };
}
