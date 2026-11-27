export interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
  MATCH_SECRET?: string;
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  /** Optional public origin for minted links, e.g. https://secret-santa.example.com */
  PUBLIC_ORIGIN?: string;
  /** Optional display title for the exchange (defaults to "Secret Santa") */
  APP_TITLE?: string;
  /** Optional Spanish display title for the exchange (defaults to "Intercambio Navideño") */
  APP_TITLE_ES?: string;
  /** Optional organizer first name shown in help/re-link prompts (defaults to "your organizer") */
  ORGANIZER_NAME?: string;
  /** Optional Cloudflare Access settings if you enable Access on /admin */
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  /** Comma-separated allowlist of admin emails when Cloudflare Access JWT auth is enabled */
  CF_ACCESS_ALLOWED_EMAIL?: string;
}

export interface SettingsRow {
  id: number;
  budget_text: string;
  exchange_date: string;
  season_label: string;
  draw_run_at: string | null;
  /** Number of people in the committed draw. Counts only, never pairings. */
  draw_size: number | null;
  updated_at: string;
}

export interface MemberRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  created_at: string;
}

export interface MemberSummary {
  id: string;
  name: string;
  phone: string;
  email: string;
  created_at: string;
  claimed_at: string | null;
  has_wishlist: boolean;
  wishlist_updated_at: string | null;
  active_sessions_count: number;
  preferred_lang: OnboardingLang;
  is_kid: boolean;
}

export interface ExclusionPair {
  member_a: string;
  member_b: string;
  member_a_name: string;
  member_b_name: string;
  created_at: string;
}

export interface MagicLinkRow {
  token_hash: string;
  member_id: string;
  kind: 'invite' | 'relink';
  expires_at: string;
  used_at: string | null;
  invalidated_at: string | null;
  claim_id: string | null;
  created_at: string;
}

export interface SessionInfo {
  token_hash: string;
  member_id: string;
  member_name: string;
  expires_at: string;
}

export interface RelinkRequestView {
  id: string;
  member_id: string;
  member_name: string;
  created_at: string;
  status: 'pending' | 'fulfilled' | 'dismissed';
}

export interface ClaimEventView {
  id: number;
  member_name: string;
  claimed_at: string;
  device_hint: string;
}

export interface ChatTurn {
  role: 'helper' | 'me';
  text: string;
}

export interface InterestsRow {
  member_id: string;
  wishlist_text: string;
  notes_text: string;
  interview_json: string;
  updated_at: string;
}

export type OnboardingLang = 'en' | 'es';

export interface MemberOnboardingState {
  member_id: string;
  preferred_lang: OnboardingLang;
  is_kid: boolean;
  answers: Record<string, string>;
  completed_at: string | null;
  updated_at: string | null;
}

export interface MintedLinkResult {
  url: string;
  member_id: string;
  member_name: string;
  expires_at: string;
  kind: 'invite' | 'relink';
}

export interface WishlistItemOwnerView {
  id: string;
  title: string;
  url: string;
  notes: string;
  is_top_pick: boolean;
  sort_order: number;
  updated_at: string;
}

export type WishlistClaimState = 'available' | 'claimed_by_me' | 'claimed_by_other';

export interface WishlistItemShopperView {
  id: string;
  title: string;
  url: string;
  notes: string;
  is_top_pick: boolean;
  sort_order: number;
  claim_state: WishlistClaimState;
}

export interface WishlistDirectoryEntry {
  id: string;
  name: string;
  is_me: boolean;
  item_count: number;
  available_count: number | null;
  has_notes: boolean;
  updated_at: string | null;
}

export type WishlistQualityTier = 'great' | 'good' | 'needs_work' | 'poor';

export interface WishlistQualityScore {
  overall_score: number;
  tier: WishlistQualityTier;
  summary: string;
  specificity_note: string;
  budget_note: string;
  tips: string[];
  model: string;
  scored_at: string;
  content_hash: string;
}
