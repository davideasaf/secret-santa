import { getAppConfig } from './config';
import { parseLegacyWishlistLines } from './data';
import { firstName } from './http';
import type { Env, OnboardingLang } from './types';

export const ONBOARDING_QIDS = ['q1', 'q2', 'q3', 'q4', 'q5'] as const;
export type OnboardingQid = (typeof ONBOARDING_QIDS)[number];

export interface OnboardingQuestion {
  qid: OnboardingQid;
  prompt: string;
  placeholder: string;
}

const QUESTIONS_EN: OnboardingQuestion[] = [
  {
    qid: 'q1',
    prompt: 'What have you been enjoying lately?',
    placeholder: 'Morning coffee, gardening, cozy winter mysteries…',
  },
  {
    qid: 'q2',
    prompt: "Two or three things you'd love to unwrap?",
    placeholder: 'Merino wool socks, a pour-over kettle, dark chocolate…',
  },
  {
    qid: 'q3',
    prompt: 'Favorite treats, colors, or sizes?',
    placeholder: 'Medium shirts, forest green, dark roast coffee…',
  },
  {
    qid: 'q4',
    prompt: 'Anything to skip, or that you already have plenty of?',
    placeholder: 'No scented candles or mugs please…',
  },
  {
    qid: 'q5',
    prompt: 'Surprise you, or stick to the list?',
    placeholder: 'Feel free to surprise me around those ideas!',
  },
];

const QUESTIONS_ES: OnboardingQuestion[] = [
  {
    qid: 'q1',
    prompt: '¿Qué has disfrutado mucho últimamente?',
    placeholder: 'Café de olla, tejer, libros de misterio, jardinería…',
  },
  {
    qid: 'q2',
    prompt: '¿Dos o tres cosas que te encantaría recibir?',
    placeholder: 'Calcetines calientitos, una pijama cómoda, chocolates…',
  },
  {
    qid: 'q3',
    prompt: '¿Antojos, colores o tallas?',
    placeholder: 'Talla M, colores tierra o verde pino, té o café…',
  },
  {
    qid: 'q4',
    prompt: '¿Algo que mejor no, o que ya tengas de sobra?',
    placeholder: 'Nada de velas aromáticas ni tazas por favor…',
  },
  {
    qid: 'q5',
    prompt: '¿Te sorprendemos o nos apegamos a la lista?',
    placeholder: '¡Sorpresa con base en estas ideas!',
  },
];

const QUESTIONS_KID_EN: OnboardingQuestion[] = [
  {
    qid: 'q1',
    prompt: 'What are you most into right now — games, Lego, sports, or hobbies?',
    placeholder: 'Nintendo Switch games, Lego Technic, soccer…',
  },
  {
    qid: 'q2',
    prompt: 'What would be the coolest thing to unwrap on Christmas?',
    placeholder: 'A new board game, cool headphones, a Lego set…',
  },
  {
    qid: 'q3',
    prompt: 'Favorite snacks, colors, or teams? (Or shirt and shoe size!)',
    placeholder: 'Blue & green, Takis, youth medium shirt…',
  },
  {
    qid: 'q4',
    prompt: "Anything you don't want or already have plenty of?",
    placeholder: 'No baby toys or itchy sweaters…',
  },
  {
    qid: 'q5',
    prompt: 'Should your Santa surprise you or stick right to your list?',
    placeholder: 'Surprise me with something awesome!',
  },
];

const QUESTIONS_KID_ES: OnboardingQuestion[] = [
  {
    qid: 'q1',
    prompt: '¿Qué es lo que más te gusta ahorita — juegos, Lego, deportes o pasatiempos?',
    placeholder: 'Videojuegos, Lego, fútbol, dibujar…',
  },
  {
    qid: 'q2',
    prompt: '¿Qué sería lo más padre abrir en Navidad?',
    placeholder: 'Un set de Lego, unos audífonos, un juego de mesa…',
  },
  {
    qid: 'q3',
    prompt: '¿Botanas, colores o equipos favoritos? (¡O talla de playera/tenis!)',
    placeholder: 'Color azul, papitas, talla mediana juvenil…',
  },
  {
    qid: 'q4',
    prompt: '¿Algo que no quieras o que ya tengas muchísimo?',
    placeholder: 'Nada de suéteres que piquen…',
  },
  {
    qid: 'q5',
    prompt: '¿Quieres sorpresa o que se apeguen a tu lista?',
    placeholder: '¡Sorpresa está súper bien!',
  },
];

export function getOnboardingQuestions(lang: OnboardingLang, isKid: boolean): OnboardingQuestion[] {
  if (isKid) {
    return lang === 'es' ? QUESTIONS_KID_ES : QUESTIONS_KID_EN;
  }
  return lang === 'es' ? QUESTIONS_ES : QUESTIONS_EN;
}

export function isValidOnboardingQid(qid: string): qid is OnboardingQid {
  return (ONBOARDING_QIDS as readonly string[]).includes(qid);
}

export function isOpenAiVoiceConfigured(env: Env): boolean {
  return Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.trim().length > 0);
}

export function pickLiveVoice(lang: OnboardingLang): 'luciernaga' | 'marin' {
  return lang === 'es' ? 'luciernaga' : 'marin';
}

function buildVoiceInstructions(opts: {
  memberName: string;
  lang: OnboardingLang;
  isKid: boolean;
  currentQid: OnboardingQid;
  appTitle: string;
  appTitleEs: string;
}): string {
  const short = firstName(opts.memberName);
  const questions = getOnboardingQuestions(opts.lang, opts.isKid);
  const qList = questions.map((q, i) => `${i + 1}. (${q.qid}) ${q.prompt}`).join('\n');

  if (opts.lang === 'es') {
    return [
      `Eres el ayudante cálido y amigable de ${opts.appTitleEs}, hablando con ${short}.`,
      'Usa español natural y cercano (tutea con "tú" por defecto; si la persona te habla de "usted", respóndele igual de "usted" con mucho cariño).',
      'Pregunta UNA sola pregunta a la vez siguiendo exactamente esta lista, empezando en ' + opts.currentQid + ':',
      qList,
      'Reglas importantes:',
      '- Empieza saludando breve y cálido ("¡Qué gusto que estés aquí, ' + short + '!") y haz la pregunta actual en voz alta.',
      '- Escucha con calma. Cuando la persona termine de contestar una pregunta, da un comentario corto y cálido de una sola frase ("¡Qué padre, anotado!") y delega al cliente para guardar su respuesta antes de pasar a la siguiente pregunta.',
      '- Al terminar la pregunta 5 (q5), despídete breve ("¡Listo! Ya armé tus ideas en pantalla para que las revises.").',
      '- Nunca inventes regalos ni menciones emparejamientos ni a quién le toca regalar.',
    ].join('\n');
  }

  return [
    `You are the warm, cheerful holiday gift helper for ${opts.appTitle}, talking with ${short}.`,
    opts.isKid
      ? `Speak in an upbeat, friendly way great for a kid.`
      : 'Speak warmly, clearly, and unhurriedly so every generation feels comfortable.',
    `Ask ONE question at a time in exact order, starting at ${opts.currentQid}:`,
    qList,
    'Important rules:',
    `- Greet ${short} briefly and warmly, then read the starting question aloud.`,
    '- Listen patiently. Once they finish answering a question, give a brief one-beat warm reflection (e.g., "Love that — noted!") and hand off/delegate to the client to save their answer before moving to the next question.',
    '- After q5, wrap up warmly in one sentence ("All set! Check your screen to review your wishlist.").',
    '- Never mention Secret Santa pairings or who anyone is buying for.',
  ].join('\n');
}

export type LiveVoiceSessionResult =
  | { ok: true; sdp: string; voice: string; max_seconds: number }
  | { ok: false; status: number; error: string };

/**
 * Proxy a WebRTC SDP offer to OpenAI's GPT-Live 1.1 (`/v1/live/sessions`).
 * Keeps `OPENAI_API_KEY` strictly on the server and CSP `connect-src 'self'` intact.
 */
export async function createLiveVoiceSession(
  env: Env,
  opts: {
    memberName: string;
    lang: OnboardingLang;
    isKid: boolean;
    sdpOffer: string;
    currentQid: OnboardingQid;
  }
): Promise<LiveVoiceSessionResult> {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Voice helper is not configured on this server yet.',
    };
  }

  const cfg = getAppConfig(env);
  const voice = pickLiveVoice(opts.lang);
  const instructions = buildVoiceInstructions({
    ...opts,
    appTitle: cfg.appTitle,
    appTitleEs: cfg.appTitleEs,
  });

  const payload = {
    session: {
      model: 'gpt-live-1.1',
      instructions,
      audio: {
        output: {
          voice,
        },
      },
      idle_timeout_s: 30,
      wake_policy: {
        type: 'speech',
      },
    },
    transport: {
      type: 'webrtc',
      sdp: opts.sdpOffer,
    },
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch('https://api.openai.com/v1/live/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: 'Could not start the voice helper right now. Typing works too!',
      };
    }

    let answerSdp = '';
    const ct = res.headers.get('Content-Type') ?? '';
    if (ct.includes('application/json') || rawText.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(rawText) as {
          sdp?: unknown;
          transport?: { sdp?: unknown };
          answer?: { sdp?: unknown };
        };
        if (parsed.transport && typeof parsed.transport.sdp === 'string') {
          answerSdp = parsed.transport.sdp;
        } else if (typeof parsed.sdp === 'string') {
          answerSdp = parsed.sdp;
        } else if (parsed.answer && typeof parsed.answer.sdp === 'string') {
          answerSdp = parsed.answer.sdp;
        }
      } catch {
        // Fall through
      }
    } else if (rawText.includes('v=0')) {
      answerSdp = rawText;
    }

    if (!answerSdp || !answerSdp.includes('v=0')) {
      return {
        ok: false,
        status: 502,
        error: 'Voice connection returned an unexpected answer. Typing works too!',
      };
    }

    return { ok: true, sdp: answerSdp, voice, max_seconds: 300 };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Could not reach the voice helper. Typing works too!',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface OnboardingSynthItem {
  title: string;
  notes: string;
}

function formatSynthWishlistText(items: OnboardingSynthItem[]): string {
  return items
    .map((item) => `• ${item.title}${item.notes ? ` — ${item.notes}` : ''}`)
    .join('\n')
    .slice(0, 6000);
}

export function buildFallbackProfile(
  answers: Record<string, string>,
  lang: OnboardingLang,
  existingWishlist: string,
  existingNotes: string
): { items: OnboardingSynthItem[]; wishlist_text: string; notes_text: string } {
  const existingItems = parseLegacyWishlistLines(existingWishlist).map((i) => ({
    title: i.title,
    notes: i.notes,
  }));
  const seen = new Set(existingItems.map((i) => i.title.toLowerCase()));
  const items: OnboardingSynthItem[] = [...existingItems];

  const clean = (qid: OnboardingQid) => (answers[qid] ?? '').trim();
  const q1 = clean('q1');
  const q2 = clean('q2');
  const q3 = clean('q3');
  const q4 = clean('q4');
  const q5 = clean('q5');

  const pushWishAnswer = (raw: string) => {
    if (!raw) return;
    for (const part of raw.split(/\r?\n|;/)) {
      const title = part.replace(/^[•\-*]\s+/, '').trim().slice(0, 240);
      if (!title) continue;
      const key = title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ title, notes: '' });
    }
  };

  pushWishAnswer(q1);
  pushWishAnswer(q2);

  const noteLines: string[] = [];
  if (lang === 'es') {
    if (q3) noteLines.push(`• Antojos, colores o tallas: ${q3}`);
    if (q4) noteLines.push(`• Mejor evitar: ${q4}`);
    if (q5) noteLines.push(`• Estilo de regalo: ${q5}`);
  } else {
    if (q3) noteLines.push(`• Treats, colors & sizes: ${q3}`);
    if (q4) noteLines.push(`• Please skip: ${q4}`);
    if (q5) noteLines.push(`• Surprise vs. list: ${q5}`);
  }

  const mergeNotes = (existing: string, added: string[]): string => {
    const base = existing.trim();
    const fresh = added.filter((line) => !base.includes(line)).join('\n');
    if (!fresh) return base;
    return base ? `${base}\n${fresh}` : fresh;
  };

  return {
    items,
    wishlist_text: formatSynthWishlistText(items),
    notes_text: mergeNotes(existingNotes, noteLines),
  };
}

/**
 * Use GPT-6.1 Terra (`/v1/responses` with strict JSON schema) ONCE at the end of onboarding
 * to organize spoken/typed answers into discrete wishlist `items` and `notes_text`.
 * Falls back cleanly to deterministic formatting if unconfigured or unreachable.
 */
export async function synthesizeWishlistWithTerra(
  env: Env,
  opts: {
    memberName: string;
    lang: OnboardingLang;
    isKid: boolean;
    answers: Record<string, string>;
    existingWishlist: string;
    existingNotes: string;
  }
): Promise<{
  items: OnboardingSynthItem[];
  wishlist_text: string;
  notes_text: string;
  used_terra: boolean;
}> {
  const fallback = buildFallbackProfile(
    opts.answers,
    opts.lang,
    opts.existingWishlist,
    opts.existingNotes
  );

  const apiKey = env.OPENAI_API_KEY?.trim();
  const hasAnyAnswer = ONBOARDING_QIDS.some((q) => (opts.answers[q] ?? '').trim().length > 0);
  if (!apiKey || !hasAnyAnswer) {
    return { ...fallback, used_terra: false };
  }

  const questions = getOnboardingQuestions(opts.lang, opts.isKid);
  const qaBlock = questions
    .map((q) => {
      const a = (opts.answers[q.qid] ?? '').trim();
      return `${q.qid.toUpperCase()} (${q.prompt}): ${a || '(skipped)'}`;
    })
    .join('\n');

  const short = firstName(opts.memberName);
  const targetLangDesc = opts.lang === 'es' ? 'natural Mexican Spanish' : 'warm, plain English';
  const instructions = [
    `You organize Secret Santa gift preferences for ${short}.`,
    `Write in ${targetLangDesc}. Never invent gift ideas the person did not mention.`,
    'Preserve any existing wishlist or notes items unless clearly duplicated.',
    'Put each distinct gift idea, concrete wish, or favorite treat as its own separate entry in `items` with a crisp shoppable `title` and optional `notes` (brand, size, flavor, or context).',
    'Put general sizes, favorite colors, items to avoid, and surprise preference into `notes_text`.',
  ].join('\n');

  const input = [
    `Existing wishlist:\n${opts.existingWishlist.trim() || '(empty)'}`,
    `Existing notes:\n${opts.existingNotes.trim() || '(empty)'}`,
    `New answers:\n${qaBlock}`,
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
            name: 'secret_santa_profile',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      notes: { type: 'string' },
                    },
                    required: ['title', 'notes'],
                    additionalProperties: false,
                  },
                },
                notes_text: { type: 'string' },
              },
              required: ['items', 'notes_text'],
              additionalProperties: false,
            },
          },
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ...fallback, used_terra: false };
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
      return { ...fallback, used_terra: false };
    }

    const parsed = JSON.parse(rawOutput) as { items?: unknown; notes_text?: unknown };
    if (!Array.isArray(parsed.items) || typeof parsed.notes_text !== 'string') {
      return { ...fallback, used_terra: false };
    }

    const cleanItems: OnboardingSynthItem[] = parsed.items
      .filter(
        (entry): entry is { title: string; notes?: string } =>
          Boolean(entry) &&
          typeof (entry as { title?: unknown }).title === 'string' &&
          (entry as { title: string }).title.trim().length > 0
      )
      .map((entry) => ({
        title: entry.title.trim().slice(0, 240),
        notes: typeof entry.notes === 'string' ? entry.notes.trim().slice(0, 400) : '',
      }))
      .slice(0, 50);

    return {
      items: cleanItems,
      wishlist_text: formatSynthWishlistText(cleanItems),
      notes_text: parsed.notes_text.trim().slice(0, 4000),
      used_terra: true,
    };
  } catch {
    return { ...fallback, used_terra: false };
  } finally {
    clearTimeout(timeout);
  }
}
