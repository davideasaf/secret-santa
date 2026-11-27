/**
 * Voice interviewer availability helper (`GPT-Live 1.1` via `OPENAI_API_KEY`).
 * Live WebRTC SDP session minting and GPT-6.1 Terra synthesis live in `src/onboarding.ts`.
 */

import { isOpenAiVoiceConfigured } from './onboarding';
import type { Env } from './types';

export function isVoiceInterviewerConfigured(env: Env): boolean {
  return isOpenAiVoiceConfigured(env);
}
