import { sha256Hex } from './crypto';
import { consumeScoreQuota, getOwnerWishlistScore, saveOwnerWishlistScore } from './data';
import { firstName } from './http';
import type { Env, OnboardingLang, WishlistQualityScore, WishlistQualityTier } from './types';

export interface ScoreInputItem {
  title: string;
  url?: string;
  notes?: string;
  is_top_pick?: boolean;
}

export async function computeWishlistScoreHash(opts: {
  items: ScoreInputItem[];
  notesText: string;
  budgetText: string;
  lang: OnboardingLang;
  isKid: boolean;
}): Promise<string> {
  const canonical = {
    items: opts.items.map((i) => ({
      title: i.title.trim(),
      url: (i.url ?? '').trim(),
      notes: (i.notes ?? '').trim(),
      is_top_pick: Boolean(i.is_top_pick),
    })),
    notesText: opts.notesText.trim(),
    budgetText: opts.budgetText.trim(),
    lang: opts.lang,
    isKid: Boolean(opts.isKid),
  };
  return sha256Hex(JSON.stringify(canonical));
}

export function parseBudgetDollars(budgetText: string): number | null {
  const cleaned = budgetText.replace(/,/g, '');
  const dollarMatches = [...cleaned.matchAll(/\$\s*(\d+(?:\.\d+)?)/g)]
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 100_000);
  if (dollarMatches.length > 0) {
    return Math.max(...dollarMatches);
  }
  const plainMatches = [...cleaned.matchAll(/\b(\d+(?:\.\d+)?)\b/g)]
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 10_000);
  if (plainMatches.length > 0) {
    return Math.max(...plainMatches);
  }
  return null;
}

const GENERIC_PATTERNS = [
  /^(?:tech|technology|electronics|gadgets|clothes|clothing|apparel|books|stuff|things|anything|surprise(?:\s+me)?|gift\s*cards?|money|cash|games|toys|homedecor|home\s*decor|snacks|jewelry|accessories)\.?$/i,
  /^(?:tecnolog[ií]a|electr[oó]nica|ropa|libros|cosas|cualquier\s*cosa|sorpresa|tarjetas?\s*de\s*regalo|dinero|juegos|juguetes)\.?$/i,
];

function isGenericItem(item: ScoreInputItem): boolean {
  const t = item.title.trim();
  const hasExtra = Boolean((item.url ?? '').trim() || (item.notes ?? '').trim().length >= 8);
  if (hasExtra && t.length >= 12) return false;
  if (GENERIC_PATTERNS.some((re) => re.test(t))) return true;
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length <= 2 && t.length < 18 && !hasExtra) {
    return /\b(tech|technology|electronics|clothes|books|games|gifts?|stuff|things|tecnolog[ií]a|ropa|libros|cosas)\b/i.test(
      t
    );
  }
  return false;
}

function extractExplicitPrices(items: ScoreInputItem[], notesText: string): number[] {
  const prices: number[] = [];
  const corpus = [
    ...items.map((i) => `${i.title} ${i.notes ?? ''}`),
    notesText,
  ].join('\n');
  for (const m of corpus.replace(/,/g, '').matchAll(/\$\s*(\d+(?:\.\d+)?)/g)) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 0 && val < 100_000) {
      prices.push(val);
    }
  }
  return prices;
}

export function tierForScore(score: number): WishlistQualityTier {
  if (score >= 80) return 'great';
  if (score >= 60) return 'good';
  if (score >= 40) return 'needs_work';
  return 'poor';
}

/** Deterministic fallback scorer used when OPENAI_API_KEY is unset or unreachable. */
export function computeFallbackWishlistScore(opts: {
  items: ScoreInputItem[];
  notesText: string;
  budgetText: string;
  lang: OnboardingLang;
  isKid: boolean;
  contentHash: string;
}): WishlistQualityScore {
  const isEs = opts.lang === 'es';
  const count = opts.items.length;
  const hasNotes = opts.notesText.trim().length >= 12;
  const targetBudget = parseBudgetDollars(opts.budgetText);

  let score = count === 0 ? 25 : count === 1 ? 50 : count === 2 ? 66 : 78;

  const genericItems = opts.items.filter(isGenericItem);
  const specificItems = opts.items.filter((i) => {
    if (isGenericItem(i)) return false;
    return i.title.trim().length >= 14 || Boolean((i.url ?? '').trim() || (i.notes ?? '').trim());
  });
  const withLinks = opts.items.filter((i) => Boolean((i.url ?? '').trim())).length;

  score += Math.min(10, specificItems.length * 4);
  score += Math.min(8, withLinks * 4);
  if (hasNotes) score += 8;
  score -= Math.min(28, genericItems.length * 14);

  const prices = extractExplicitPrices(opts.items, opts.notesText);
  const anchorBudget = targetBudget ?? 50;
  let budgetStatus: 'unpriced' | 'great' | 'okay' | 'high' | 'poor' = 'unpriced';

  if (prices.length > 0) {
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    if (minPrice > anchorBudget * 3) {
      score -= 32;
      budgetStatus = 'poor';
    } else if (minPrice > anchorBudget * 1.6) {
      score -= 20;
      budgetStatus = 'high';
    } else if (maxPrice > anchorBudget * 1.6 && minPrice <= anchorBudget) {
      score -= 6;
      budgetStatus = 'okay';
    } else if (maxPrice > anchorBudget * 1.1) {
      score -= 8;
      budgetStatus = 'okay';
    } else {
      score += 6;
      budgetStatus = 'great';
    }
  }

  const finalScore = Math.max(8, Math.min(98, Math.round(score)));
  const tier = tierForScore(finalScore);

  const tips: string[] = [];
  if (count < 3) {
    tips.push(
      isEs
        ? 'Agrega al menos 3 ideas distintas para que tu Santa tenga de dónde elegir.'
        : 'Add at least 3 distinct ideas so your Santa still gets to pick a fun surprise.'
    );
  }
  if (genericItems.length > 0) {
    tips.push(
      isEs
        ? `Haz más específicos los puntos generales (por ejemplo "${genericItems[0].title}") con marca, modelo, estilo o enlace.`
        : `Add specifics to broad wishes like "${genericItems[0].title}" — brands, genres, sizes, or links help a lot.`
    );
  }
  if (!hasNotes) {
    tips.push(
      isEs
        ? 'Completa "Sobre ti" con tallas, colores favoritos o cosas que prefieras evitar.'
        : 'Fill in "About you" with sizes, favorite colors, or things you would rather skip.'
    );
  }
  if (budgetStatus === 'poor' || budgetStatus === 'high') {
    const budgetDesc = opts.budgetText.trim() || `$${anchorBudget}`;
    tips.push(
      isEs
        ? `Incluye opciones dentro del presupuesto (${budgetDesc}) para que sea fácil comprarte algo genial.`
        : `Include a couple of options comfortably within the budget (${budgetDesc}) so shopping is easy.`
    );
  }

  const specificity_note =
    genericItems.length > 0
      ? isEs
        ? 'Algunas ideas son muy generales; agregar marcas, gustos o enlaces ayuda mucho.'
        : 'A few wishes are broad; naming brands, styles, or links makes shopping much easier.'
      : specificItems.length >= 2
        ? isEs
          ? 'Tus ideas tienen buen nivel de detalle para salir a buscarlas.'
          : 'Your items have concrete, shoppable detail.'
        : isEs
          ? 'Un poco más de detalle (tallas, colores o enlaces) hará tu lista más clara.'
          : 'Adding sizes, colors, or a quick link would make your list even clearer.';

  const budgetLabel = opts.budgetText.trim() || `$${anchorBudget}`;
  const budget_note =
    budgetStatus === 'poor'
      ? isEs
        ? `Los precios mencionados superan por mucho el presupuesto (${budgetLabel}).`
        : `Mentioned prices are far above the group budget (${budgetLabel}).`
      : budgetStatus === 'high'
        ? isEs
          ? `Varios artículos parecen por encima del presupuesto (${budgetLabel}).`
          : `Some items look noticeably above the group budget (${budgetLabel}).`
        : budgetStatus === 'okay'
          ? isEs
            ? `Cerca del presupuesto (${budgetLabel}), aunque conviene incluir opciones más accesibles.`
            : `Close to the budget (${budgetLabel}), though adding a lower-cost option would help.`
          : budgetStatus === 'great'
            ? isEs
              ? `Muy bien ajustada al presupuesto (${budgetLabel}).`
              : `Fits nicely within the budget (${budgetLabel}).`
            : targetBudget !== null
              ? isEs
                ? `Recuerda mantener opciones alrededor de ${opts.budgetText.trim()}.`
                : `Keep options comfortably within ${opts.budgetText.trim()} so your Santa has easy picks.`
              : isEs
                ? 'Incluye opciones variadas y fáciles de encontrar.'
                : 'Including a mix of accessible options gives your Santa great flexibility.';

  let summary: string;
  if (tier === 'great') {
    summary = isEs
      ? '¡Excelente lista! Es específica, práctica y muy fácil de regalar.'
      : opts.isKid
        ? 'Awesome wishlist! Super clear and easy for your Santa to shop from.'
        : 'Great wishlist — specific, shoppable, and easy for your Santa to work with.';
  } else if (tier === 'good') {
    summary = isEs
      ? 'Buena lista para empezar; con un par de detalles extra quedará perfecta.'
      : 'Solid start — a couple more specifics or ideas will make it effortless to shop.';
  } else if (tier === 'needs_work') {
    summary = isEs
      ? 'Tu Santa necesitará un poco más de contexto para acertar con el regalo.'
      : 'Your Santa could use a bit more detail and budget-friendly options to nail the gift.';
  } else {
    summary = isEs
      ? 'Aún está muy abierta o fuera de presupuesto; vale la pena afinarla.'
      : 'Right now this is pretty tough to shop from — try adding specific, on-budget ideas.';
  }

  return {
    overall_score: finalScore,
    tier,
    summary,
    specificity_note,
    budget_note,
    tips: tips.slice(0, 3),
    model: 'heuristic',
    scored_at: new Date().toISOString(),
    content_hash: opts.contentHash,
  };
}

/**
 * Score a participant's own wishlist using `gpt-6.1-terra`, cached in D1 by `content_hash`.
 * Never exposes or stores scores for anyone else.
 */
export async function scoreWishlistWithTerra(
  env: Env,
  opts: {
    memberId: string;
    memberName: string;
    items: ScoreInputItem[];
    notesText: string;
    budgetText: string;
    lang: OnboardingLang;
    isKid: boolean;
    force?: boolean;
  }
): Promise<{ score: WishlistQualityScore; cached: boolean } | null> {
  if (opts.items.length === 0 && !opts.notesText.trim()) {
    return null;
  }

  const contentHash = await computeWishlistScoreHash({
    items: opts.items,
    notesText: opts.notesText,
    budgetText: opts.budgetText,
    lang: opts.lang,
    isKid: opts.isKid,
  });

  const existing = await getOwnerWishlistScore(env, opts.memberId);
  if (existing && existing.content_hash === contentHash && !opts.force) {
    return { score: existing, cached: true };
  }

  const fallback = computeFallbackWishlistScore({
    items: opts.items,
    notesText: opts.notesText,
    budgetText: opts.budgetText,
    lang: opts.lang,
    isKid: opts.isKid,
    contentHash,
  });

  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    await saveOwnerWishlistScore(env, opts.memberId, fallback);
    return { score: fallback, cached: false };
  }

  const hasQuota = await consumeScoreQuota(env, opts.memberId);
  if (!hasQuota) {
    await saveOwnerWishlistScore(env, opts.memberId, fallback);
    return { score: fallback, cached: false };
  }

  const short = firstName(opts.memberName);
  const budgetContext = opts.budgetText.trim() || 'not explicitly set (assume a typical ~$50 gift exchange)';
  const parsedBudget = parseBudgetDollars(opts.budgetText);
  const budgetGuidance = parsedBudget
    ? `Group budget is ${opts.budgetText.trim()} (~$${parsedBudget}). Scale budget scoring relative to ~$${parsedBudget}: comfortably at or under ~$${parsedBudget} (especially multiple picks under/at budget) = great; slightly above (~1.1x–1.5x, e.g. up to ~$${Math.round(parsedBudget * 1.5)}) without cheaper picks = okay; around ~2x (~$${Math.round(parsedBudget * 2)}) = medium-bad ('needs_work'); 3x+ (~$${Math.round(parsedBudget * 3)}+) with no on-budget picks = bad ('poor').`
    : 'No fixed group budget is set (treat ~$50 or under as great, ~$100 as okay, ~$200 as medium-bad, $350+ as poor unless cheaper options are included).';

  const targetLang = opts.lang === 'es' ? 'warm natural Spanish' : 'warm, plain English';
  const instructions = [
    `Imagine you are the Secret Santa actually receiving and shopping from ${short}'s wishlist.`,
    `Write every text field in ${targetLang}.${opts.isKid ? ' Keep the tone extra encouraging and kid-friendly.' : ''}`,
    'Judge how helpful and shoppable this wishlist really is:',
    '1. Specificity: Penalize generic phrases (like "I like technology", "clothes", "books", "surprise me") that lack product names, brands, genres, sizes, or links. Reward clear, actionable items and helpful "About you" sizes/avoids.',
    `2. Budget fit: ${budgetGuidance}`,
    '3. Variety: 3 to 5 clear options gives the Santa a real choice while keeping it a surprise; only 1 narrow or vague item is harder to shop.',
    'Keep summary, specificity_note, and budget_note concise (1 short sentence each) and tips to 0-3 concrete, friendly suggestions.',
    'Score rubric: 80-100 = "great", 60-79 = "good", 40-59 = "needs_work", 0-39 = "poor".',
  ].join('\n');

  const itemsBlock =
    opts.items.length > 0
      ? opts.items
          .map((item, idx) => {
            let line = `${idx + 1}. ${item.is_top_pick ? '[REALLY WANTS] ' : ''}${item.title}`;
            if (item.url) line += ` [link: ${item.url}]`;
            if (item.notes) line += ` (note: ${item.notes})`;
            return line;
          })
          .join('\n')
      : '(no wishlist items listed yet)';

  const input = [
    `Exchange budget: ${budgetContext}`,
    `Wishlist items:\n${itemsBlock}`,
    `About me / notes:\n${opts.notesText.trim() || '(none)'}`,
  ].join('\n\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-6.1-terra',
        instructions,
        input,
        text: {
          format: {
            type: 'json_schema',
            name: 'secret_santa_wishlist_score',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                overall_score: { type: 'integer' },
                tier: {
                  type: 'string',
                  enum: ['great', 'good', 'needs_work', 'poor'],
                },
                summary: { type: 'string' },
                specificity_note: { type: 'string' },
                budget_note: { type: 'string' },
                tips: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['overall_score', 'tier', 'summary', 'specificity_note', 'budget_note', 'tips'],
              additionalProperties: false,
            },
          },
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      await saveOwnerWishlistScore(env, opts.memberId, fallback);
      return { score: fallback, cached: false };
    }

    const data = (await res.json()) as {
      output_text?: string;
      output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
    };

    const rawOutput =
      typeof data.output_text === 'string' && data.output_text.trim()
        ? data.output_text.trim()
        : data.output
            ?.flatMap((o) => o.content ?? [])
            .find((c) => typeof c.text === 'string' && c.text.trim().length > 0)
            ?.text?.trim();

    if (!rawOutput) {
      await saveOwnerWishlistScore(env, opts.memberId, fallback);
      return { score: fallback, cached: false };
    }

    const parsed = JSON.parse(rawOutput) as {
      overall_score?: unknown;
      tier?: unknown;
      summary?: unknown;
      specificity_note?: unknown;
      budget_note?: unknown;
      tips?: unknown;
    };

    if (
      typeof parsed.overall_score !== 'number' ||
      !Number.isFinite(parsed.overall_score) ||
      typeof parsed.summary !== 'string' ||
      !parsed.summary.trim()
    ) {
      await saveOwnerWishlistScore(env, opts.memberId, fallback);
      return { score: fallback, cached: false };
    }

    const overall_score = Math.max(0, Math.min(100, Math.round(parsed.overall_score)));
    const validTiers = new Set<WishlistQualityTier>(['great', 'good', 'needs_work', 'poor']);
    const tier =
      typeof parsed.tier === 'string' && validTiers.has(parsed.tier as WishlistQualityTier)
        ? (parsed.tier as WishlistQualityTier)
        : tierForScore(overall_score);

    const tips = Array.isArray(parsed.tips)
      ? parsed.tips
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 220))
          .slice(0, 3)
      : [];

    const scoreResult: WishlistQualityScore = {
      overall_score,
      tier,
      summary: parsed.summary.trim().slice(0, 400),
      specificity_note:
        typeof parsed.specificity_note === 'string' ? parsed.specificity_note.trim().slice(0, 300) : '',
      budget_note:
        typeof parsed.budget_note === 'string' ? parsed.budget_note.trim().slice(0, 300) : '',
      tips,
      model: 'gpt-6.1-terra',
      scored_at: new Date().toISOString(),
      content_hash: contentHash,
    };

    await saveOwnerWishlistScore(env, opts.memberId, scoreResult);
    return { score: scoreResult, cached: false };
  } catch {
    await saveOwnerWishlistScore(env, opts.memberId, fallback);
    return { score: fallback, cached: false };
  } finally {
    clearTimeout(timeout);
  }
}
