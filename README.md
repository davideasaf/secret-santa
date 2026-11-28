# Secret Santa

![Secret Santa kraft gift tag with crimson wax seal on warm stationery paper](assets/hero.png)

A mobile-first, privacy-first Secret Santa web app designed for **families, friend groups, and teams**. It runs as a single-bundle **Cloudflare Worker** backed by one **Cloudflare D1** SQLite database — no passwords for participants, no accounts to create, and no way for the organizer or database to accidentally spoil anyone's match.

## What It Looks & Feels Like

Designed like **heirloom holiday stationery** — warm paper tones, tactile wax-sealed gift tags, crisp Fraunces serif headings, and mobile-first tap targets built for every generation in the group.

### 1. Join & Build Your Wishlist

<table>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/01-invite.png" alt="Zero-password magic link invite screen" width="260" /><br />
      <strong>Private magic-link invite</strong><br />
      <sub>Tap your personal link — no accounts or passwords, and preview-safe for iMessage &amp; WhatsApp.</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/02-onboarding.png" alt="Bilingual guided 5-question wishlist onboarding" width="260" /><br />
      <strong>Bilingual guided onboarding</strong><br />
      <sub>5 quick questions in English or Spanish (voice or typed) with Back &amp; Skip controls at every step.</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/05-wishlist-checkup.png" alt="Owner-only Wishlist Checkup score and Really want pinned items" width="260" /><br />
      <strong>Private Checkup &amp; ★ Really want</strong><br />
      <sub>Owner-only AI quality score scaled to the budget, plus one-tap starring that floats top picks to the top.</sub>
    </td>
  </tr>
</table>

### 2. Tap-to-Reveal Kraft Gift Tag

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/03-sealed-tag.png" alt="Home page showing the wax-sealed kraft gift tag" width="310" /><br />
      <strong>Sealed by default</strong><br />
      <sub>Initial HTML never contains your recipient's name — safe to open around family or coworkers.</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/04-revealed-tag.png" alt="Flipped-open gift tag revealing recipient and their live wishlist" width="310" /><br />
      <strong>Flip open on tap</strong><br />
      <sub>Decrypts your match on demand, shows <strong>★ Really want</strong> picks first, and hides again with one tap or <code>Esc</code>.</sub>
    </td>
  </tr>
</table>

### 3. Everyone's Wishlists & Spoiler-Free Claiming

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/06b-directory.png" alt="Shared directory of everyone's wishlists" width="310" /><br />
      <strong>Everyone's wishlists</strong><br />
      <sub>Browse the whole group's ideas in one place. Your own row never reveals claimed counts.</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/06-shared-claiming.png" alt="Anonymous spoiler-free gift claiming on a shared wishlist" width="310" /><br />
      <strong>Anonymous cross-off</strong><br />
      <sub>Tap <strong>I got this</strong> to claim a gift (with <strong>Undo</strong>). Other shoppers only see <em>Already claimed</em>; the recipient never sees claims.</sub>
    </td>
  </tr>
</table>

### 4. Blind-Admin Organizer Dashboard

<p align="center">
  <img src="assets/screenshots/07-admin.png" alt="Blind-admin organizer dashboard showing season settings and participant status without pairings" width="820" /><br />
  <sub>Configure the season budget &amp; date, mint magic links, set exclusions, and run the encrypted draw — pairings are never visible, not even to the organizer.</sub>
</p>

## Highlights

- **Blind-admin encrypted draw** — Every assignment is encrypted server-side with **AES-GCM-256** using a per-giver key derived via `HKDF-SHA256(MATCH_SECRET, "giver:" + giver_id)`, a random 96-bit IV, and `giver_id` as AAD. D1 stores zero plaintext pairings, and no admin UI or API route can read or decrypt who drew whom.
- **Zero-password, preview-safe magic links** — Send each participant a single-use `/join/:token` link. `GET`/`HEAD` requests are strictly read-only with generic `<head>`/Open Graph metadata (so iMessage, WhatsApp, and Slack link previews never consume links or leak names). Claiming is an atomic D1 batch transaction that issues a 90-day `HttpOnly` session cookie.
- **Tap-to-reveal kraft gift tag** — Initial HTML on `/me` never contains the recipient's name. Tapping the wax-sealed tag fetches and decrypts the match on demand (`GET /api/me/match`), flips open to reveal the recipient and their live wishlist items (with instant claim controls), and can be hidden again with one tap or `Esc`. Full no-JS fallback included.
- **Shared wishlists, "★ Really want" top picks & spoiler-free gift claiming** — Every participant can star items they especially want (**★ Really want**), automatically floating top picks to the top of their wishlist for both themselves and shoppers. Anyone can browse everyone else's wishlist under `/wishlists` and anonymously cross off gifts they buy (`I got this` / `Undo`). Other shoppers only see *"Already claimed"* (never who bought it), and the gift recipient never sees any claimed status on `/me` or `/wishlists`.
- **Private owner-only Wishlist Checkup (AI Quality Score)** — Powered by `gpt-6.1-terra` (with a built-in deterministic fallback when `OPENAI_API_KEY` is unset), each participant gets private feedback visible **only to themselves** on `/me` evaluating specificity and budget fit scaled dynamically against the group's configured budget.
- **Guided bilingual & kid-friendly wishlist onboarding** — First-time participants are guided through 5 quick questions in **English or Spanish** with Back navigation at every step, optional **Kid Mode** wording, live WebRTC voice interviews (OpenAI Realtime / `OPENAI_API_KEY`), or zero-key typed/scripted fallback.
- **Exclusions & guarded redraws** — Define symmetric exclusion pairs (couples, households, teammates) and optional server-side pins. Re-running a draw after people have signed in requires explicit multi-step confirmation in `/admin`.
- **Self-contained single Worker** — Serves HTML, CSS, JS, SVG, and touch icon directly from one Cloudflare Worker with strict CSP, `no-store`, `no-referrer`, and `noindex` headers.

## Quick Start (Local Development)

**Prerequisites:** Node.js 20+, npm, and a Cloudflare account (for deploying).

```bash
npm install
```

1. **Create local secrets** (`.dev.vars` is gitignored):
   ```bash
   printf 'ADMIN_TOKEN=%s\nMATCH_SECRET=%s\n' \
     "$(openssl rand -base64 32)" \
     "$(openssl rand -base64 32)" > .dev.vars
   ```
2. **Apply local D1 migrations:**
   ```bash
   npm run db:migrate:local
   ```
3. **Start the local dev server:**
   ```bash
   npm run dev
   ```
   Open `/admin` and sign in with your `ADMIN_TOKEN` to configure the season, add participants, mint invite links, and run the draw.
4. **Run checks:**
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

## Deploy to Cloudflare Workers

1. **Create a D1 database:**
   ```bash
   npx wrangler d1 create secret-santa-db
   ```
   Copy the returned `database_id` into `wrangler.jsonc`.
2. **Apply migrations to the remote D1 database:**
   ```bash
   npx wrangler d1 migrations apply secret-santa-db --remote
   ```
3. **Set required Worker secrets:**
   ```bash
   openssl rand -base64 32 | npx wrangler secret put ADMIN_TOKEN
   openssl rand -base64 32 | npx wrangler secret put MATCH_SECRET
   ```
   Keep `ADMIN_TOKEN` somewhere safe (like a password manager) — it's both the `/admin` sign-in password and the Bearer token for `/api/admin/*`.
4. **Deploy:**
   ```bash
   npm run deploy
   ```
5. *(Optional)* Attach a custom domain in the Cloudflare Dashboard (Workers & Pages → `secret-santa` → Domains & Routes) and set `PUBLIC_ORIGIN` in `wrangler.jsonc` so minted invite links always use your domain.

## Configuration

### Secrets (`wrangler secret put` / `.dev.vars`)

| Secret | Required | Purpose |
|---|---|---|
| `ADMIN_TOKEN` | **Required** | Password for `/admin` and Bearer token for `/api/admin/*` (timing-safe SHA-256 compare). Must be at least 32 characters (`openssl rand -base64 32`); shorter values are rejected with `503`. |
| `MATCH_SECRET` | **Required** | High-entropy secret (32+ bytes) used with HKDF + AES-GCM to encrypt/decrypt assignments. Rotating it requires re-running the draw. |
| `OPENAI_API_KEY` | Optional | Enables live WebRTC voice onboarding and AI wishlist synthesis on `/me/onboarding`. Without it, onboarding falls back cleanly to typed answers with deterministic formatting. |
| `ANTHROPIC_API_KEY` | Optional | Enables Claude Messages API on the `/me/interview` text chat helper. Without it, a built-in scripted helper runs automatically. |

### Environment Variables (`wrangler.jsonc` `vars`)

All variables are optional and fall back to generic defaults so the app works out of the box for any group:

| Variable | Default | Purpose |
|---|---|---|
| `APP_TITLE` | `Secret Santa` | Display title used in `<title>`, Open Graph tags, headers, and AI helper prompts (e.g., `Office Holiday Exchange`). |
| `APP_TITLE_ES` | `Intercambio Navideño` | Spanish display title for Spanish-language invite and onboarding screens. |
| `ORGANIZER_NAME` | *(unset → "your organizer")* | Optional first name shown in help and re-link prompts (e.g., `"Alex"` → *"Ask Alex for a new link"*). |
| `PUBLIC_ORIGIN` | *(request origin)* | Canonical origin used when minting invite links (e.g., `https://secret-santa.example.com`). |
| `CF_ACCESS_TEAM_DOMAIN` | *(unset)* | Optional Cloudflare Access team domain (`example.cloudflareaccess.com`) to allow JWT auth on `/admin` UI only (never `/api/admin/*`). |
| `CF_ACCESS_AUD` | *(unset)* | Cloudflare Access application AUD tag (required with `CF_ACCESS_TEAM_DOMAIN`). |
| `CF_ACCESS_ALLOWED_EMAIL` | *(unset)* | Comma-separated allowlist of admin emails permitted via Cloudflare Access JWT (required for JWT auth to succeed). |

## How It Works

### Privacy & Security Model

- **Giver-only decryption:** Decryption happens exclusively inside `GET /api/me/match` and no-JS `POST /me/reveal`, cryptographically bound to `session.member_id` via HKDF info and AES-GCM AAD.
- **Hashed tokens only:** Magic links and session cookies store only SHA-256 hashes in D1. Production HTTPS uses `__Host-santa_session` (90 days) and `__Host-santa_admin` (7 days) cookies (`HttpOnly; Secure; SameSite=Lax; Path=/`, no `Domain`); plain HTTP on non-localhost hosts is redirected or refused.
- **Same-origin protection:** State-changing POST requests verify `Origin` and `Sec-Fetch-Site` headers (compatible with `Referrer-Policy: no-referrer`).
- **Rate-limited re-links:** Participants with used or expired links can request a fresh link without exposing a public name picker (enforced to at most 1 pending request and 1 request per 15 minutes per person).
- **Trust boundary:** Magic links are bearer credentials minted by the organizer. Anyone holding an unused link or `ADMIN_TOKEN` could impersonate that participant, so organizers should never open a participant's link and should treat Cloudflare Workers Logs access like admin access. Every claim writes an audit entry (*"Alice got in from an iPhone, Nov 22, 4:10 pm UTC"*) visible in `/admin` and `/api/admin/claim-notices`.

### Routes

#### Public & Member App
- `GET /` — Logged-out landing page (redirects to `/me` if signed in)
- `GET` / `HEAD /join/:token` — Read-only invite confirmation (valid, shared-device switch, used/expired re-link request, or unknown)
- `POST /auth/claim` — Atomic single-use link redemption + session cookie
- `POST /auth/request-relink` — Rate-limited re-link request
- `POST /auth/logout` — Revokes the current browser session
- `GET /switch` — Shared-device switch instructions
- `GET /me` — Participant home (season budget/date, hidden kraft gift tag, private wishlist quality checkup, individual item editor, and "About you" notes)
- `GET /api/me/match` — Fetch-on-tap recipient decryption + live recipient wishlist items (with anonymous claim state)
- `POST /me/reveal` — No-JS fallback for revealing the match
- `POST /me/wishlist` — Save wishlist and notes
- `POST /me/wishlist/items`, `POST /me/wishlist/items/:id/top-pick`, `PATCH / DELETE /me/wishlist/items/:id` — Individual wishlist item management and one-tap **★ Really want** starring (silently preserves hidden claims on edit)
- `POST /api/me/wishlist-score` — Owner-only wishlist quality score (`gpt-6.1-terra` or deterministic fallback, cached by content hash)
- `GET /wishlists`, `GET /wishlists/:memberId` — Shared directory of everyone's wishlists
- `POST /api/wishlists/items/:itemId/claim`, `POST /api/wishlists/items/:itemId/unclaim` — Spoiler-free anonymous item claiming (with no-JS `/wishlists/:memberId/items/:itemId/{claim,unclaim}` fallbacks)
- `GET /me/onboarding` — 5-question bilingual voice-or-type onboarding flow with Back navigation (with `/api/me/voice/session`, `/api/me/onboarding/answer`, `/api/me/onboarding/finalize`, `/api/me/onboarding/save`)
- `GET` / `POST /me/interview` & `POST /api/me/interview` — Text chat gift helper

#### Admin UI (`/admin`) & Automation API (`/api/admin/*`)
- `/admin` — Password-gated human admin dashboard (settings, participants, invite/re-link minting, exclusions, guarded draw/redraw, re-link queue, recent claim activity, fake sample seeder)
- `/api/admin/settings` (`GET`, `PUT`) — Season label, budget, exchange date
- `/api/admin/members` (`GET`, `POST`), `/api/admin/members/:id` (`PATCH`, `DELETE`), `/api/admin/members/:id/mint` (`POST`), `/api/admin/members/:id/preferences` (`PATCH`), `/api/admin/members/:id/revoke-sessions` (`POST`)
- `/api/admin/wishlists` (`GET`), `/api/admin/members/:id/wishlist-items` (`PUT`) — Inspect wishlists and safely migrate unclaimed items (no claims, matches, or scores exposed)
- `/api/admin/exclusions` (`GET`, `POST`, `DELETE`) — Symmetric exclusion pairs
- `/api/admin/pins` (`GET`, `POST`, `DELETE`) — Optional server-side pinned pairings (returns counts only, never exposes pairings)
- `/api/admin/draw` (`GET`, `POST`) — Run or rerun the encrypted draw (returns `{ ok, count }` only)
- `/api/admin/relink-requests` (`GET`), `/api/admin/relink-requests/:id/fulfill` (`POST`)
- `/api/admin/claim-notices` (`GET`), `/api/admin/claim-notices/ack` (`POST`) — Polling feed for organizer notifications (names, timestamps, coarse device hint only)

### Example Admin API Usage

```bash
export BASE="https://secret-santa.example.com"
export ADMIN_TOKEN="..."

# Add a participant
curl -s -X POST "$BASE/api/admin/members" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Alex"}'

# Mint a 7-day invite link (invalidates any earlier unused link for this person)
curl -s -X POST "$BASE/api/admin/members/<MEMBER_ID>/mint" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"kind":"invite"}'

# Run the encrypted draw (returns only { ok, count })
curl -s -X POST "$BASE/api/admin/draw" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'
```

## Project Structure

```text
├── assets/
│   ├── hero.png               # README banner artwork
│   └── screenshots/           # Core-journey screenshots shown in README
├── migrations/
│   ├── 0001_init.sql          # Core schema (members, links, sessions, encrypted assignments)
│   ├── 0002_review_fixes.sql  # Concurrency & pending-relink guards
│   ├── 0003_voice_onboarding.sql
│   ├── 0004_pinned_assignments.sql
│   ├── 0005_wishlists_and_scores.sql
│   └── 0006_wishlist_top_pick.sql
├── src/
│   ├── index.ts               # Worker entrypoint & routing
│   ├── config.ts              # Env-driven app title, organizer name, Access allowlist
│   ├── auth.ts                # Magic links, sessions, giver-only match decryption, admin auth
│   ├── crypto.ts              # HKDF-SHA256 + AES-GCM-256 & timing-safe helpers
│   ├── draw.ts                # Constraint-aware Secret Santa derangement solver
│   ├── data.ts                # D1 queries, wishlist items/claims, & atomic draw commit
│   ├── onboarding.ts          # Bilingual voice (WebRTC) + text onboarding & synthesis
│   ├── scoring.ts             # Private owner-only wishlist quality scorer (gpt-6.1-terra)
│   ├── interview.ts           # Scripted / Claude text gift helper
│   ├── assets.ts              # Bundled CSS, client JS, SVG & PNG icons
│   ├── routes/                # Member, Admin UI, and Admin API handlers
│   └── views/                 # Server-rendered HTML views
├── test/                      # Vitest + Wrangler D1 integration & crypto tests
└── wrangler.jsonc             # Cloudflare Worker + D1 config template
```

## License

[MIT](LICENSE)
