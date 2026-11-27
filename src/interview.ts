import { getAppConfig } from './config';
import { firstName } from './http';
import type { ChatTurn, Env } from './types';

/**
 * Gift helper interviewer.
 *
 * Works out of the box with zero API keys using a warm scripted conversation that
 * saves each answer into the person's wishlist and notes. When `ANTHROPIC_API_KEY`
 * is provided as a Worker secret, uses Anthropic's Messages API and falls back to
 * the scripted helper if the call fails.
 *
 * Voice (GPT-Live 1.1 via `OPENAI_API_KEY`) is intentionally left for post-v1;
 * see `src/voice-hook.ts`. No interest scoring is performed in v1.
 */

interface ScriptStep {
  target: 'wishlist' | 'notes';
  label: string;
  followUp: string;
}

const SCRIPT_STEPS: ScriptStep[] = [
  {
    target: 'wishlist',
    label: 'Enjoys',
    followUp: 'Nice. Are there any sizes, colors, or fits that would help your Santa?',
  },
  {
    target: 'notes',
    label: 'Sizes and fit',
    followUp: 'Good to know. Any favorite stores, hobbies, or things you have been meaning to pick up?',
  },
  {
    target: 'wishlist',
    label: 'Ideas and favorites',
    followUp: 'Got it. Anything your Santa should skip, like certain scents, foods, or things you already have plenty of?',
  },
  {
    target: 'notes',
    label: 'Please skip',
    followUp: 'Helpful. Any specific items or links you want to pass along? If not, just say so.',
  },
  {
    target: 'wishlist',
    label: 'Specific ideas',
    followUp: 'That gives your Santa plenty to work with. Tap "I\'m done" whenever you\'re ready, or tell me anything else.',
  },
];

export function initialHelperGreeting(memberName: string): ChatTurn {
  const short = firstName(memberName);
  return {
    role: 'helper',
    text: `Hi ${short}! A few easy questions so your Santa has good ideas. First: what is something small you always enjoy?`,
  };
}

function appendLine(existing: string, prefix: string, answer: string): string {
  const cleanAnswer = answer.trim();
  if (!cleanAnswer) return existing;
  // Skip trivial "nothing / nope / none" answers so we don't clutter their wishlist
  if (/^(no|nope|nah|none|nothing|n\/a|skip|not really|all good)\.?$/i.test(cleanAnswer)) {
    return existing;
  }
  const line = `${prefix}: ${cleanAnswer}`;
  const trimmedExisting = existing.trim();
  if (!trimmedExisting) return line;
  if (trimmedExisting.includes(cleanAnswer)) return trimmedExisting;
  return `${trimmedExisting}\n${line}`;
}

function runScriptedTurn(
  transcript: ChatTurn[],
  latestUserMessage: string,
  currentWishlist: string,
  currentNotes: string
): { reply: string; wishlist_text: string; notes_text: string } {
  const userTurnCount = transcript.filter((t) => t.role === 'me').length;
  const stepIndex = Math.max(0, userTurnCount - 1);

  let wishlist_text = currentWishlist;
  let notes_text = currentNotes;
  let reply: string;

  if (stepIndex < SCRIPT_STEPS.length) {
    const step = SCRIPT_STEPS[stepIndex];
    if (step.target === 'wishlist') {
      wishlist_text = appendLine(wishlist_text, step.label, latestUserMessage);
    } else {
      notes_text = appendLine(notes_text, step.label, latestUserMessage);
    }
    reply = step.followUp;
  } else {
    wishlist_text = appendLine(wishlist_text, 'More ideas', latestUserMessage);
    reply = 'Added that to your wishlist. Tap "I\'m done" when you want to head back to your page.';
  }

  return { reply, wishlist_text, notes_text };
}

async function runAnthropicTurn(
  apiKey: string,
  appTitle: string,
  memberName: string,
  transcript: ChatTurn[],
  currentWishlist: string,
  currentNotes: string
): Promise<{ reply: string; wishlist_text: string; notes_text: string } | null> {
  const short = firstName(memberName);
  const systemPrompt = [
    `You are a warm, plain-spoken gift helper chatting with ${short} for ${appTitle}.`,
    'Keep every reply to 1 or 2 short sentences, no emoji, no jargon, no scoring.',
    'Ask one easy question at a time about small favorites, sizes, favorite stores, things to skip, or specific links.',
    'Return ONLY valid JSON with keys: "reply" (string), "wishlist_text" (full updated wishlist text preserving prior items), and "notes_text" (full updated About You notes preserving prior notes).',
    `Current wishlist:\n${currentWishlist || '(empty)'}`,
    `Current notes:\n${currentNotes || '(empty)'}`,
  ].join('\n');

  const messages = transcript.map((t) => ({
    role: t.role === 'me' ? 'user' : 'assistant',
    content: t.text,
  }));

  // Anthropic Messages API requires the first message to have role 'user'
  while (messages.length > 0 && messages[0].role !== 'user') {
    messages.shift();
  }
  if (messages.length === 0) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 400,
        system: systemPrompt,
        messages,
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const text = data.content?.find((c) => c.type === 'text')?.text?.trim();
    if (!text) return null;

    const jsonStart = text.indexOf('{');
    const jsonEnd = text.lastIndexOf('}');
    if (jsonStart === -1 || jsonEnd <= jsonStart) return null;

    const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1)) as {
      reply?: unknown;
      wishlist_text?: unknown;
      notes_text?: unknown;
    };

    if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) return null;

    return {
      reply: parsed.reply.trim(),
      wishlist_text:
        typeof parsed.wishlist_text === 'string' ? parsed.wishlist_text.trim() : currentWishlist,
      notes_text:
        typeof parsed.notes_text === 'string' ? parsed.notes_text.trim() : currentNotes,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function handleInterviewTurn(
  env: Env,
  memberName: string,
  transcript: ChatTurn[],
  latestUserMessage: string,
  currentWishlist: string,
  currentNotes: string
): Promise<{
  reply: string;
  transcript: ChatTurn[];
  wishlist_text: string;
  notes_text: string;
}> {
  const cleanMessage = latestUserMessage.trim().slice(0, 1000);
  const nextTranscript: ChatTurn[] = [
    ...(transcript.length > 0 ? transcript : [initialHelperGreeting(memberName)]),
    { role: 'me', text: cleanMessage },
  ];

  let result: { reply: string; wishlist_text: string; notes_text: string } | null = null;

  if (env.ANTHROPIC_API_KEY && env.ANTHROPIC_API_KEY.trim().length > 0) {
    result = await runAnthropicTurn(
      env.ANTHROPIC_API_KEY.trim(),
      getAppConfig(env).appTitle,
      memberName,
      nextTranscript,
      currentWishlist,
      currentNotes
    );
  }

  if (!result) {
    result = runScriptedTurn(nextTranscript, cleanMessage, currentWishlist, currentNotes);
  }

  const finalTranscript: ChatTurn[] = [
    ...nextTranscript,
    { role: 'helper', text: result.reply },
  ];

  return {
    reply: result.reply,
    transcript: finalTranscript,
    wishlist_text: result.wishlist_text,
    notes_text: result.notes_text,
  };
}
