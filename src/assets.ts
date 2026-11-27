/**
 * Static assets served directly from the Worker so the entire app deploys as one bundle.
 */

export const APP_CSS = `/* Secret Santa — Heirloom Holiday Stationery design system */
:root {
  color-scheme: light;

  /* Color */
  --paper: #FAF5EB;
  --paper-bright: #FFFDF8;
  --linen: #EFE6D6;
  --sage: #E6EEE6;
  --kraft: #D9BA8C;
  --kraft-light: #E8CFA5;
  --kraft-deep: #A67B43;
  --brass: #B68325;
  --gold: #C6963A;
  --brass-soft: rgba(182, 131, 37, 0.28);
  --brass-ink: #724E0E;
  --spruce: #122B22;
  --spruce-mid: #1F4A3B;
  --spruce-night: #0A1A14;
  --crimson: #8F2230;
  --crimson-deep: #6D1621;
  --crimson-soft: #F6E6E8;
  --ink-soft: #485C54;
  --ink-placeholder: #5C6E66;
  --hairline: rgba(18, 43, 34, 0.14);
  --hairline-strong: rgba(18, 43, 34, 0.28);
  --berry: #962635;
  --on-dark: #FAF5EB;

  /* Type */
  --font-display: "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif;
  --font-text: "Atkinson Hyperlegible", "Helvetica Neue", Arial, system-ui, sans-serif;
  --font-mono: ui-monospace, Menlo, Consolas, monospace;

  --text-display: 2.35rem;
  --text-title: 1.85rem;
  --text-heading: 1.25rem;
  --text-body: 1.0625rem;
  --text-button: 1.0625rem;
  --text-small: 0.9375rem;
  --text-admin-small: 0.875rem;

  --leading-display: 1.08;
  --leading-title: 1.14;
  --leading-heading: 1.3;
  --leading-body: 1.52;
  --leading-small: 1.45;

  /* Spacing */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 48px;
  --space-8: 64px;

  --gutter: var(--space-5);
  --measure: 35rem;
  --measure-admin: 58rem;

  /* Radius: tag > button > input */
  --radius-sm: 10px;
  --radius-md: 14px;
  --radius-lg: 18px;
  --radius-card: 24px;

  /* Shadow */
  --shadow-tag: 0 14px 32px -14px rgba(10, 26, 20, 0.45), 0 2px 6px rgba(18, 43, 34, 0.14);
  --shadow-card: 0 28px 70px -24px rgba(5, 14, 10, 0.65), 0 2px 10px rgba(5, 14, 10, 0.2);
  --shadow-seal: 0 6px 14px -4px rgba(70, 14, 22, 0.55), inset 0 1px 2px rgba(255, 232, 232, 0.45), inset 0 -2px 4px rgba(60, 10, 16, 0.45);

  /* Motion */
  --ease-out: cubic-bezier(0.2, 0.7, 0.2, 1);
  --dur-fast: 160ms;
  --dur-base: 280ms;
  --dur-reveal: 600ms;

  /* Controls */
  --tap-min: 44px;
  --control-h: 52px;
  --input-h: 48px;
  --header-h: 58px;
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --dur-fast: 1ms;
    --dur-base: 1ms;
    --dur-reveal: 1ms;
  }
}

/* ---- Base ---- */
*, *::before, *::after { box-sizing: border-box; }
html { font-size: 100%; -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  background: var(--paper);
  color: var(--spruce);
  font-family: var(--font-text);
  font-size: var(--text-body);
  line-height: var(--leading-body);
  letter-spacing: 0;
}

h1, h2, h3 { margin: 0; font-family: var(--font-display); font-weight: 600; letter-spacing: -0.01em; }
h1 { font-size: var(--text-title); line-height: var(--leading-title); font-variation-settings: "opsz" 144; }
h2 { font-size: var(--text-heading); line-height: var(--leading-heading); font-weight: 600; }
p  { margin: 0 0 var(--space-3); }
.small { font-size: var(--text-small); line-height: var(--leading-small); color: var(--ink-soft); }
.error { color: var(--berry); }
.strong { font-weight: 700; }

a { color: var(--spruce); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1.5px; text-decoration-color: var(--brass); }
a:hover { color: var(--spruce-mid); text-decoration-color: var(--spruce-mid); }

:focus-visible {
  outline: 3px solid var(--spruce);
  outline-offset: 3px;
  box-shadow: 0 0 0 2px var(--paper);
}

/* ---- Layout: the page is an heirloom stationery card ---- */
.page {
  position: relative;
  overflow: hidden;
  max-width: var(--measure);
  margin: 0 auto;
  padding: 0 var(--gutter) calc(var(--space-7) + env(safe-area-inset-bottom));
  background: var(--paper);
}
.page::before {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.035;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.85'/%3E%3C/svg%3E");
}
.page > * { position: relative; z-index: 1; }
.stationery-ornament {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 5px;
  background: linear-gradient(90deg, var(--spruce-mid) 0%, var(--gold) 28%, var(--crimson) 50%, var(--gold) 72%, var(--spruce-mid) 100%);
  z-index: 2;
}
body.admin .stationery-ornament {
  height: 4px;
  background: linear-gradient(90deg, var(--spruce) 0%, var(--gold) 50%, var(--spruce) 100%);
}

.header {
  position: relative;
  display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);
  min-height: var(--header-h);
  border-bottom: 1px solid var(--hairline);
  margin-bottom: var(--space-5);
  padding-top: var(--space-2);
}
.wordmark {
  font-weight: 700;
  font-size: var(--text-small);
  text-decoration: none;
  color: var(--spruce);
  padding: 10px 0;
  min-height: var(--tap-min);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.wordmark-star {
  display: inline-flex;
  color: var(--brass);
}
.star-mark { display: block; }

.eyebrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--brass-ink);
  margin-bottom: var(--space-3);
}
.eyebrow-left {
  justify-content: flex-start;
  margin-bottom: var(--space-1);
}
.eyebrow-star {
  display: inline-flex;
  color: var(--gold);
}
.eyebrow-star .star-mark { width: 10px; height: 10px; }

.garland {
  display: block;
  width: min(220px, 72%);
  height: auto;
  margin: 0 auto var(--space-2);
}
.info-holiday .garland {
  width: 170px;
  margin: 0 0 var(--space-2);
}

.section { margin-top: var(--space-6); }
.section > h2 { margin-bottom: var(--space-3); }
.centered { text-align: center; padding-top: var(--space-6); }
.centered .wordmark-center { font-weight: 700; font-size: var(--text-small); color: var(--spruce); margin-bottom: var(--space-4); }
.centered .tag-mark { display: block; width: 64px; height: 64px; margin: 0 auto var(--space-4); }
.centered h1 { margin-bottom: var(--space-3); font-size: 2rem; }
.centered .lead-body { max-width: 24rem; margin: 0 auto var(--space-5); color: var(--spruce); }
.centered .sub-note { margin-top: var(--space-4); }
.gate-form { text-align: left; max-width: 24rem; margin: var(--space-5) auto 0; }

.greeting-block { margin-bottom: var(--space-2); }
.greeting-block h1 { font-size: 2rem; }
.meta-strip {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 12px;
  background: var(--linen);
  border: 1px solid var(--brass-soft);
  border-radius: 999px;
  font-size: var(--text-small);
  color: var(--spruce);
}
.meta-icon { flex: none; color: var(--brass-ink); }

.stationery-card {
  background: var(--paper-bright);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-lg);
  padding: var(--space-5);
  box-shadow: 0 10px 26px -22px rgba(18, 43, 34, 0.45), inset 0 0 0 1px rgba(198, 150, 58, 0.14);
}

.helper-callout {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-4);
  background: linear-gradient(135deg, var(--sage) 0%, #EEF2E9 100%);
  border: 1px solid rgba(31, 74, 59, 0.16);
  border-radius: var(--radius-lg);
}
.helper-callout p { margin: 0; font-size: var(--text-small); color: var(--spruce); }
.helper-callout-primary { padding: var(--space-5); }
.helper-callout-body { flex: 1; min-width: 0; }
.helper-icon { flex: none; margin-top: 1px; }

.onboarding-promo {
  background: linear-gradient(155deg, #FFFDF7 0%, #F4ECE0 100%);
  border-color: rgba(182, 131, 37, 0.34);
}
.onboarding-promo h2 { margin-top: var(--space-2); }

details.manual-wishlist-disclosure { text-align: center; }
details.manual-wishlist-disclosure > summary {
  list-style: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--tap-min);
  padding: 10px 14px;
  font-size: var(--text-small);
  font-weight: 700;
  color: var(--spruce);
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-thickness: 1.5px;
  text-decoration-color: var(--brass);
}
details.manual-wishlist-disclosure > summary::-webkit-details-marker { display: none; }
details.manual-wishlist-disclosure[open] { text-align: left; }
details.manual-wishlist-disclosure[open] > summary { display: flex; margin: 0 auto; }

.footer-line {
  margin-top: var(--space-7);
  padding-top: var(--space-4);
  border-top: 1px solid var(--hairline);
  font-size: var(--text-small);
  color: var(--ink-soft);
}
.inline-form { display: inline; }
.inline-link-btn {
  display: inline;
  padding: 10px 2px;
  min-height: var(--tap-min);
  background: none;
  border: 0;
  color: var(--spruce);
  font: 400 var(--text-small) / var(--leading-small) var(--font-text);
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-thickness: 1.5px;
  text-decoration-color: var(--brass);
  cursor: pointer;
}
.inline-link-btn:hover { color: var(--spruce-mid); }

@media (min-width: 720px) {
  body {
    background-color: var(--spruce);
    background-image:
      radial-gradient(circle at 18% 18%, rgba(232, 207, 165, 0.16) 0 1.5px, transparent 2px),
      radial-gradient(circle at 82% 14%, rgba(232, 207, 165, 0.2) 0 1.5px, transparent 2px),
      radial-gradient(circle at 12% 64%, rgba(232, 207, 165, 0.12) 0 1px, transparent 1.5px),
      radial-gradient(circle at 88% 72%, rgba(232, 207, 165, 0.15) 0 1.5px, transparent 2px),
      radial-gradient(ellipse at 50% 0%, #20493B 0%, #122B22 52%, #0A1913 100%);
    background-attachment: fixed;
  }
  .page {
    --gutter: var(--space-6);
    background: var(--paper);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow-card), 0 0 0 1px rgba(198, 150, 58, 0.25);
    margin: var(--space-7) auto;
    padding-top: var(--space-2);
  }
  body.admin {
    background-color: var(--linen);
    background-image: none;
  }
  body.admin .page {
    max-width: var(--measure-admin);
    box-shadow: 0 18px 44px -26px rgba(18, 43, 34, 0.28);
    border: 1px solid var(--hairline);
  }
}

/* ---- Buttons ---- */
.btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 100%;
  min-height: var(--control-h);
  padding: 12px var(--space-5);
  border-radius: var(--radius-md);
  border: 1.5px solid transparent;
  font: 700 var(--text-button) / 1.2 var(--font-text);
  text-decoration: none;
  cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.btn-primary {
  background: linear-gradient(180deg, #1B4133 0%, #122B22 100%);
  color: var(--on-dark);
  box-shadow: 0 6px 16px -8px rgba(10, 26, 20, 0.6);
}
.btn-primary:hover { background: linear-gradient(180deg, #245342 0%, #18382C 100%); color: var(--on-dark); }
.btn-primary:active { transform: scale(0.985); }
.btn-secondary { background: var(--paper-bright); color: var(--spruce); border-color: var(--hairline-strong); }
.btn-secondary:hover { background: var(--linen); color: var(--spruce); }
.btn-secondary:active { background: var(--linen); }
.btn-danger { background: var(--paper-bright); color: var(--berry); border-color: var(--berry); }
.btn-danger:hover { background: var(--crimson-soft); color: var(--berry); }
.btn-danger-filled { background: var(--crimson); color: var(--on-dark); }
.btn-danger-filled:hover { background: var(--crimson-deep); }
.btn:disabled { background: var(--linen); color: var(--ink-soft); border-color: transparent; box-shadow: none; transform: none; cursor: default; }
.btn-auto { width: auto; }

.btn-text {
  display: inline-flex; align-items: center;
  min-height: var(--tap-min); padding: 10px 6px;
  background: none; border: 0; color: var(--spruce);
  font: 700 var(--text-button) / 1.2 var(--font-text);
  text-decoration: none;
  cursor: pointer;
}
.btn-text:hover { color: var(--spruce-mid); }
.btn-text.danger { color: var(--berry); }
.btn-text.small-action { font-size: var(--text-small); }

/* ---- Inputs ---- */
label { display: block; font-weight: 700; margin-bottom: var(--space-2); }
.help { font-size: var(--text-small); color: var(--ink-soft); margin: calc(-1 * var(--space-1)) 0 var(--space-2); }
input[type="text"], input[type="password"], input[type="tel"], input[type="email"], input[type="date"], textarea, select {
  width: 100%;
  min-height: var(--input-h);
  padding: 12px 14px;
  border: 1.5px solid var(--hairline-strong);
  border-radius: var(--radius-sm);
  background: var(--paper);
  color: var(--spruce);
  font: 400 var(--text-body) / var(--leading-body) var(--font-text);
}
textarea { resize: vertical; min-height: calc(5 * 1.5 * var(--text-body) + 24px); field-sizing: content; }
textarea.short { min-height: calc(3 * 1.5 * var(--text-body) + 24px); }
::placeholder { color: var(--ink-placeholder); opacity: 1; }
input:focus-visible, textarea:focus-visible, select:focus-visible {
  outline: none; border-color: var(--spruce); box-shadow: inset 0 0 0 1px var(--spruce);
  background: var(--paper-bright);
}
.field { margin-bottom: var(--space-4); }
.field-error { color: var(--berry); font-size: var(--text-small); margin-top: var(--space-2); font-weight: 700; }

/* ---- Info block, flash banner, empty state ---- */
.info {
  background: var(--sage);
  border: 1px solid rgba(31, 74, 59, 0.16);
  border-radius: var(--radius-lg);
  padding: var(--space-4) var(--space-5);
  margin: var(--space-4) 0;
}
.info p:last-child { margin-bottom: 0; }
.flash {
  background: var(--sage);
  color: var(--spruce);
  border: 1px solid rgba(31, 74, 59, 0.22);
  border-radius: var(--radius-lg);
  padding: var(--space-3) var(--space-4);
  margin-bottom: var(--space-5);
  font-weight: 700;
  font-size: var(--text-small);
}
.flash.error-flash {
  background: var(--crimson-soft);
  border: 1.5px solid var(--berry);
  color: var(--crimson-deep);
}
.empty { color: var(--ink-soft); }

/* ---- List rows ---- */
.rows { list-style: none; margin: 0; padding: 0; }
.row {
  display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); align-items: center;
  min-height: 56px; padding: 12px 0; border-bottom: 1px solid var(--hairline);
}
.row:last-child { border-bottom: 0; }
.row-main { flex: 1 1 200px; }
.row-sub { display: block; font-size: var(--text-small); color: var(--ink-soft); }
.row-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
.row-panel {
  flex: 1 0 100%;
  margin-top: var(--space-2);
  padding: var(--space-4);
  background: var(--linen);
  border-radius: var(--radius-sm);
}

/* ---- Name chip + sheet ---- */
.chip-wrap { position: relative; }
.chip {
  display: inline-flex; align-items: center; gap: 6px;
  min-height: var(--tap-min); padding: 8px 14px;
  background: var(--linen); color: var(--spruce);
  border: 1px solid var(--brass-soft);
  border-radius: 999px;
  font: 700 var(--text-small) / 1 var(--font-text); cursor: pointer;
}
.chip:hover { background: var(--sage); }
.sheet {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 20;
  background: var(--paper-bright); border: 1px solid var(--hairline-strong); border-radius: var(--radius-sm);
  box-shadow: 0 12px 28px -12px rgba(18, 43, 34, 0.35);
  min-width: 220px; padding: var(--space-2) 0;
}
.sheet[hidden] { display: none; }
.sheet .btn-text { display: flex; width: 100%; text-align: left; padding: 12px var(--space-4); }
.sheet .who { padding: 8px var(--space-4) 12px; border-bottom: 1px solid var(--hairline); font-size: var(--text-small); color: var(--ink-soft); }

/* ---- The heirloom gift tag (reveal control) ----
   Front face is a <form> holding the reveal <button>; back face is a plain panel with its own
   Hide <button>. No button is ever nested in another. Faces share one grid cell. */
.tag-wrap { perspective: 1200px; margin: var(--space-5) 0; }
.tag {
  position: relative; display: grid; width: 100%; min-height: 214px;
  background: linear-gradient(148deg, #E8CFA5 0%, #D9BA8C 54%, #C79F65 100%);
  color: var(--spruce);
  border: 1.5px solid var(--kraft-deep);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-tag);
  transform: rotate(-1.2deg);
  transform-style: preserve-3d;
  transition: transform var(--dur-reveal) var(--ease-out), box-shadow var(--dur-base) var(--ease-out);
}
.tag:hover {
  transform: rotate(-0.4deg) translateY(-2px);
}
.tag:has(.reveal:active) { transform: rotate(0) scale(0.985); transition-duration: var(--dur-fast); }
.tag[data-open="true"] { transform: rotate(0) rotateY(180deg); }
.tag .face {
  position: relative;
  grid-area: 1 / 1; min-height: 214px; padding: var(--space-5);
  display: flex; flex-direction: column; justify-content: center;
  backface-visibility: hidden; -webkit-backface-visibility: hidden;
  border-radius: var(--radius-lg);
}
.tag .face::before {
  content: "";
  position: absolute;
  inset: 10px;
  border-radius: 12px;
  border: 1px dashed rgba(114, 78, 14, 0.35);
  pointer-events: none;
}
.tag .face.back {
  transform: rotateY(180deg);
  justify-content: flex-start;
  align-items: center;
  text-align: center;
  padding: 44px var(--space-5) var(--space-4);
  background: linear-gradient(160deg, #FFFDF7 0%, #F4E9D6 100%);
}
.tag .face.back::before {
  border-style: solid;
  border-color: rgba(182, 131, 37, 0.4);
}
.tag .face.front { margin: 0; padding: 0; }   /* the <form>; the button fills it */
.tag .reveal {
  appearance: none; -webkit-appearance: none;
  display: flex; flex-direction: column; justify-content: center; align-items: center;
  width: 100%; min-height: 214px; margin: 0; padding: var(--space-5);
  background: none; border: 0; border-radius: var(--radius-lg); color: inherit;
  font: 700 var(--text-body) / var(--leading-body) var(--font-text); cursor: pointer;
}
.tag .reveal:focus-visible { outline: 3px solid var(--spruce); outline-offset: 3px; box-shadow: 0 0 0 2px var(--paper); }

.wax-seal {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  margin-bottom: var(--space-3);
  border-radius: 50%;
  color: #FAF5EB;
  background: radial-gradient(circle at 32% 28%, #B83546 0%, #8F2230 58%, #65131D 100%);
  box-shadow: var(--shadow-seal);
  border: 1px solid rgba(255, 224, 210, 0.25);
  transition: transform var(--dur-fast) var(--ease-out);
}
.wax-seal .star-mark { width: 22px; height: 22px; color: #F2D399; }
.tag .reveal:hover .wax-seal { transform: scale(1.05); }

.tag .hole {
  position: absolute; top: 16px; left: 20px; width: 14px; height: 14px;
  border-radius: 50%; background: var(--paper);
  border: 2px solid var(--brass);
  box-shadow: inset 0 1px 2px rgba(18, 43, 34, 0.25);
  pointer-events: none;
  z-index: 2;
}
.tag .twine {
  position: absolute; top: 9px; left: 32px; width: 72px; height: 26px;
  fill: none; pointer-events: none;
  z-index: 2;
}
.tag .prompt {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 1.18rem;
  line-height: 1.25;
  max-width: 19ch;
  text-align: center;
  color: var(--spruce);
}
.tag .note { font-weight: 400; font-size: var(--text-small); text-align: center; margin-top: var(--space-1); color: var(--ink-soft); }

.tag-flourish {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--gold);
  margin-bottom: var(--space-2);
}
.tag-flourish .flourish-line {
  width: 34px;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--gold), transparent);
}
.tag .lead, .tag-static-open .lead {
  font-family: var(--font-display);
  font-style: italic;
  font-weight: 500;
  font-size: 1.05rem;
  color: var(--brass-ink);
}
.tag .name {
  display: block;
  font: 600 var(--text-display) / var(--leading-display) var(--font-display);
  font-optical-sizing: auto;
  color: var(--spruce);
  margin: var(--space-1) 0 var(--space-3);
  overflow-wrap: anywhere;
}
.tag .hide { align-self: flex-end; margin-top: auto; text-decoration: none; color: var(--brass-ink); }
.tag .hide:hover { color: var(--spruce); }
.tag[data-open="false"] .face.back { visibility: hidden; }   /* keeps hidden face out of tab order */
.tag[data-open="true"] .face.front { visibility: hidden; }

/* Static open state for no-JS POST /me/reveal */
.tag-static-open {
  position: relative; display: flex; flex-direction: column; align-items: center; text-align: center;
  width: 100%; min-height: 214px;
  padding: 44px var(--space-5) var(--space-4);
  background: linear-gradient(160deg, #FFFDF7 0%, #F4E9D6 100%);
  color: var(--spruce);
  border: 1.5px solid var(--kraft-deep); border-radius: var(--radius-lg);
  box-shadow: var(--shadow-tag);
}
.tag-static-open::before {
  content: "";
  position: absolute;
  inset: 10px;
  border-radius: 12px;
  border: 1px solid rgba(182, 131, 37, 0.4);
  pointer-events: none;
}
.tag-static-open .hole {
  position: absolute; top: 16px; left: 20px; width: 14px; height: 14px;
  border-radius: 50%; background: var(--paper); border: 2px solid var(--brass);
}
.tag-static-open .twine {
  position: absolute; top: 9px; left: 32px; width: 72px; height: 26px;
  fill: none;
}
.tag-static-open .name {
  font: 600 var(--text-display) / var(--leading-display) var(--font-display);
  font-variation-settings: "opsz" 144;
  margin: var(--space-1) 0 var(--space-3);
}
.tag-static-open .hide-action { align-self: flex-end; margin-top: auto; color: var(--brass-ink); }

.recipient-box {
  margin-top: var(--space-5);
  padding: var(--space-5);
  background: var(--paper-bright);
  border: 1px solid var(--brass-soft);
  border-radius: var(--radius-lg);
  box-shadow: 0 12px 28px -22px rgba(18, 43, 34, 0.4);
  animation: reveal-in var(--dur-base) var(--ease-out);
}
.recipient-box[hidden] { display: none; }
.recipient-text { white-space: pre-wrap; margin-bottom: var(--space-4); }
.recipient-box > :last-child { margin-bottom: 0; }
@keyframes reveal-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }

@media (prefers-reduced-motion: reduce) {
  .tag, .tag:hover, .tag:has(.reveal:active), .tag[data-open="true"] { transform: none; transition: none; }
  .tag .face, .tag .face.back { transform: none; backface-visibility: visible; -webkit-backface-visibility: visible; }
  .recipient-box { animation: none; }
}

/* ---- Chat ---- */
.chat-page { display: flex; flex-direction: column; min-height: 100dvh; }
.chat-intro { margin-bottom: var(--space-1); }
.chat-intro h1 { font-size: 1.75rem; }
.chat-log { flex: 1; display: flex; flex-direction: column; gap: var(--space-2); padding-bottom: var(--space-4); }
.bubble { max-width: 85%; padding: 12px 15px; border-radius: var(--radius-md); white-space: pre-wrap; }
.bubble.helper {
  align-self: flex-start;
  background: var(--sage);
  border: 1px solid rgba(31, 74, 59, 0.14);
  color: var(--spruce);
  margin-left: 20px;
  position: relative;
}
.bubble.helper::before {
  content: "";
  position: absolute;
  left: -20px;
  top: 16px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--gold);
  box-shadow: 0 0 0 2px var(--paper), 0 0 0 3px var(--spruce-mid);
}
.bubble.me {
  align-self: flex-end;
  background: var(--spruce);
  color: var(--on-dark);
}
.bubble.helper + .bubble.me, .bubble.me + .bubble.helper { margin-top: var(--space-2); }
.bubble.helper.arrive { animation: bubble-in var(--dur-base) var(--ease-out); }
@keyframes bubble-in { from { opacity: 0; } to { opacity: 1; } }
.composer-wrap {
  position: sticky; bottom: 0;
  padding: var(--space-3) 0 calc(var(--space-3) + env(safe-area-inset-bottom));
  background: var(--paper); border-top: 1px solid var(--hairline);
}
.composer { display: flex; gap: var(--space-2); }
.composer input { flex: 1; background: var(--paper-bright); }
.composer .btn { width: auto; padding: 0 var(--space-4); min-height: var(--input-h); }
@media (min-width: 720px) {
  .chat-page { min-height: 0; }
  .chat-log { max-height: min(64vh, 580px); overflow-y: auto; padding-right: var(--space-2); }
}

/* ---- Toast ---- */
.toast {
  position: fixed; left: 50%; bottom: calc(var(--space-5) + env(safe-area-inset-bottom));
  transform: translateX(-50%); z-index: 50;
  max-width: 90%; padding: 12px 18px;
  background: var(--spruce); color: var(--on-dark);
  border: 1px solid rgba(198, 150, 58, 0.4);
  border-radius: var(--radius-lg);
  font: 700 var(--text-small) / 1.3 var(--font-text);
  animation: toast-in var(--dur-base) var(--ease-out);
}
@keyframes toast-in { from { opacity: 0; transform: translate(-50%, 8px); } to { opacity: 1; transform: translate(-50%, 0); } }

/* ---- Admin ---- */
body.admin { --gutter: var(--space-4); }
body.admin .section { margin-top: var(--space-5); }
body.admin .row { font-size: var(--text-small); }
body.admin .row-sub { font-size: var(--text-admin-small); }
body.admin h2 { font-family: var(--font-text); font-weight: 700; font-size: var(--text-body); }
.admin-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-3);
  margin: var(--space-4) 0 var(--space-5);
}
.stat-card {
  padding: var(--space-3) var(--space-4);
  background: var(--paper-bright);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-md);
}
.stat-value {
  display: block;
  font-family: var(--font-display);
  font-size: 1.65rem;
  font-weight: 600;
  line-height: 1.15;
  color: var(--spruce);
}
.stat-label {
  display: block;
  font-size: var(--text-admin-small);
  color: var(--ink-soft);
  margin-top: 2px;
}
.admin-card {
  background: var(--paper-bright);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-lg);
  padding: var(--space-5);
}
.status-pill {
  display: inline-block;
  margin-right: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 700;
  vertical-align: middle;
}
.status-pill.ok { background: var(--sage); color: var(--spruce-mid); }
.status-pill.wait { background: var(--linen); color: var(--brass-ink); }
.admin-grid { display: grid; gap: var(--space-3); grid-template-columns: 1fr; }
@media (min-width: 600px) {
  .admin-grid.two { grid-template-columns: 1fr 1fr; }
  .admin-grid.three { grid-template-columns: 1fr 1fr 1fr; }
}
.url-row { display: flex; gap: var(--space-2); align-items: stretch; margin: var(--space-2) 0; }
.urlfield { font-family: var(--font-mono); font-size: var(--text-small); flex: 1; }
.copy-btn { width: auto; min-height: var(--input-h); padding: 0 var(--space-4); }
.confirm-box {
  margin-top: var(--space-3);
  padding: var(--space-4);
  background: var(--linen);
  border-radius: var(--radius-sm);
}
.redraw-warning {
  background: var(--crimson-soft);
  border: 1.5px solid rgba(143, 34, 48, 0.35);
}
.check-field {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-height: var(--tap-min);
  padding: 6px 0;
  font-weight: 400;
  font-size: var(--text-small);
  cursor: pointer;
}
.check-field input[type="checkbox"] {
  flex: none;
  width: 20px;
  height: 20px;
  min-height: 20px;
  margin-top: 2px;
  padding: 0;
  accent-color: var(--berry);
}
.redraw-final-box {
  padding: var(--space-3);
  background: var(--paper-bright);
  border: 1.5px solid var(--berry);
  border-radius: var(--radius-sm);
}
.redraw-final-box[hidden] { display: none; }
.confirm-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; margin-top: var(--space-3); }
.testing { margin-top: var(--space-7); padding-top: var(--space-5); border-top: 3px double var(--hairline); }
details.inline-disclosure > summary {
  list-style: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  min-height: var(--tap-min);
  padding: 10px 6px;
  font-weight: 700;
  color: var(--spruce);
}
details.inline-disclosure > summary::-webkit-details-marker { display: none; }
details.inline-disclosure.danger > summary { color: var(--berry); }

/* ---- Voice Onboarding ---- */
.onboarding-shell { display: flex; flex-direction: column; gap: var(--space-4); }
.lang-row { display: flex; justify-content: flex-end; }
.lang-toggle {
  display: inline-flex;
  padding: 3px;
  background: var(--linen);
  border: 1px solid var(--hairline);
  border-radius: 999px;
  gap: 2px;
}
.lang-btn {
  min-height: 36px;
  padding: 6px 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-soft);
  font: 700 var(--text-admin-small) / 1 var(--font-text);
  cursor: pointer;
}
.lang-btn.active {
  background: var(--spruce);
  color: var(--on-dark);
}
.onboarding-card.centered-card { text-align: center; }
.onboarding-card.centered-card .lead-body { max-width: 26rem; margin-left: auto; margin-right: auto; }
.onboarding-peers { display: flex; flex-direction: column; gap: var(--space-3); max-width: 20rem; margin-left: auto; margin-right: auto; }
.progress-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
.progress-dots { display: inline-flex; gap: 8px; align-items: center; }
.progress-dot {
  width: 10px; height: 10px;
  border-radius: 50%;
  background: var(--linen);
  border: 1px solid var(--brass-soft);
}
.progress-dot.done { background: var(--gold); border-color: var(--gold); }
.progress-dot.active { background: var(--crimson); border-color: var(--crimson); transform: scale(1.18); }
.question-prompt { font-size: 1.55rem; line-height: 1.24; color: var(--spruce); }
.voice-status-row { display: flex; justify-content: center; }
.voice-status-pill {
  display: inline-block;
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--sage);
  color: var(--spruce-mid);
  font-size: var(--text-admin-small);
  font-weight: 700;
}
.wax-mic-wrap { display: flex; justify-content: center; margin: var(--space-4) 0; }
.wax-mic-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 74px; height: 74px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 224, 210, 0.35);
  color: #FAF5EB;
  background: radial-gradient(circle at 32% 28%, #B83546 0%, #8F2230 58%, #65131D 100%);
  box-shadow: var(--shadow-seal);
  cursor: pointer;
}
.wax-mic-btn.listening { animation: seal-pulse 1.8s ease-in-out infinite; }
@keyframes seal-pulse {
  0%, 100% { box-shadow: var(--shadow-seal), 0 0 0 0 rgba(143, 34, 48, 0.35); }
  50% { box-shadow: var(--shadow-seal), 0 0 0 12px rgba(143, 34, 48, 0); }
}
.live-transcript {
  min-height: 2.5rem;
  padding: var(--space-3) var(--space-4);
  background: var(--paper);
  border: 1px dashed var(--brass-soft);
  border-radius: var(--radius-sm);
  font-style: italic;
  color: var(--ink-soft);
  text-align: center;
}
.live-transcript:empty::before { content: "…"; opacity: 0.5; }
.card-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
@media (prefers-reduced-motion: reduce) {
  .wax-mic-btn.listening { animation: none; }
}

/* ---- Utilities ---- */
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.stack > * + * { margin-top: var(--space-4); }
.mt-3 { margin-top: var(--space-3); }
.mt-4 { margin-top: var(--space-4); }
.mt-5 { margin-top: var(--space-5); }
`;

export const APP_JS = `(() => {
  'use strict';

  let toastTimer = null;
  function showToast(message, isError) {
    let el = document.getElementById('app-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'app-toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.setAttribute('role', isError ? 'alert' : 'status');
    el.textContent = message;
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, isError ? 5000 : 3000);
  }

  // ---- Header name chip menu ----
  const chipBtn = document.getElementById('name-chip-btn');
  const chipSheet = document.getElementById('name-chip-sheet');
  if (chipBtn && chipSheet) {
    chipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = !chipSheet.hidden;
      chipSheet.hidden = open;
      chipBtn.setAttribute('aria-expanded', String(!open));
    });
    document.addEventListener('click', (e) => {
      if (!chipSheet.hidden && !chipSheet.contains(e.target) && e.target !== chipBtn) {
        chipSheet.hidden = true;
        chipBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !chipSheet.hidden) {
        chipSheet.hidden = true;
        chipBtn.setAttribute('aria-expanded', 'false');
        chipBtn.focus();
      }
    });
  }

  // ---- Gift tag reveal & hide (/me) ----
  const tagEl = document.getElementById('gift-tag');
  const tagForm = document.getElementById('tag-reveal-form');
  const revealBtn = document.getElementById('tag-reveal-btn');
  const recipientBox = document.getElementById('recipient-box');
  const recipientNameEl = document.getElementById('tag-recipient-name');
  const liveRegion = document.getElementById('reveal-live');
  const hideBtn = document.getElementById('tag-hide-btn');

  function isTagOpen() {
    return Boolean(tagEl) && tagEl.getAttribute('data-open') === 'true';
  }

  function setTagOpen(open) {
    tagEl.setAttribute('data-open', open ? 'true' : 'false');
    revealBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function clearAndHideTag() {
    if (!tagEl || !revealBtn) return;
    setTagOpen(false);
    if (recipientNameEl) recipientNameEl.textContent = '';
    if (recipientBox) {
      recipientBox.hidden = true;
      recipientBox.innerHTML = '';
    }
    if (liveRegion) liveRegion.textContent = '';
  }

  if (tagEl && tagForm && revealBtn && hideBtn && recipientBox && recipientNameEl) {
    let loading = false;
    const isEsTag = tagEl.getAttribute('data-lang') === 'es';

    async function revealTag() {
      if (loading || isTagOpen()) return;
      loading = true;
      try {
        const res = await fetch('/api/me/match', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
        });
        if (!res.ok) {
          showToast(
            isEsTag ? 'No pudimos abrir tu etiqueta. Toca otra vez.' : "Couldn't open your tag. Try tapping again.",
            true
          );
          return;
        }
        const data = await res.json();
        if (!data.drawn || !data.recipient) {
          showToast(
            isEsTag ? 'Todavía no se hace el sorteo.' : "Names haven't been drawn yet.",
            false
          );
          return;
        }
        const { name, wishlist_text, notes_text } = data.recipient;
        recipientNameEl.textContent = name;
        setTagOpen(true);
        hideBtn.focus();
        if (liveRegion) {
          liveRegion.textContent = (isEsTag ? 'Te tocó regalar a ' : "You're giving to ") + name + '.';
        }

        recipientBox.innerHTML = '';
        const h2 = document.createElement('h2');
        h2.textContent = isEsTag ? 'Lista de deseos de ' + name : name + "'s wishlist";
        recipientBox.appendChild(h2);

        const hasWishlist = wishlist_text && wishlist_text.trim().length > 0;
        const hasNotes = notes_text && notes_text.trim().length > 0;

        if (!hasWishlist && !hasNotes) {
          const p = document.createElement('p');
          p.className = 'empty mt-3';
          p.textContent = isEsTag
            ? name + ' todavía no ha escrito nada. Vuelve a revisar en unos días.'
            : name + " hasn't written anything yet. Check back in a few days.";
          recipientBox.appendChild(p);
        } else {
          if (hasWishlist) {
            const p = document.createElement('p');
            p.className = 'recipient-text mt-3';
            p.textContent = wishlist_text;
            recipientBox.appendChild(p);
          }
          if (hasNotes) {
            const aboutH = document.createElement('h2');
            aboutH.textContent = (isEsTag ? 'Sobre ' : 'About ') + name;
            recipientBox.appendChild(aboutH);
            const p = document.createElement('p');
            p.className = 'recipient-text mt-3';
            p.textContent = notes_text;
            recipientBox.appendChild(p);
          }
        }
        recipientBox.hidden = false;
      } catch {
        showToast(
          isEsTag
            ? 'No se pudo cargar tu página. Revisa tu conexión e intenta otra vez.'
            : "Couldn't reach your page. Check your connection and try again.",
          true
        );
      } finally {
        loading = false;
      }
    }

    tagForm.addEventListener('submit', (e) => {
      e.preventDefault();
      revealTag();
    });

    hideBtn.addEventListener('click', () => {
      clearAndHideTag();
      revealBtn.focus();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isTagOpen()) {
        clearAndHideTag();
        revealBtn.focus();
      }
    });
  }

  // ---- Wishlist AJAX save (/me) ----
  const wishlistForm = document.getElementById('wishlist-form');
  if (wishlistForm) {
    const isEsWishlist = wishlistForm.getAttribute('data-lang') === 'es';
    wishlistForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('wishlist-save-btn');
      const savedNote = document.getElementById('wishlist-saved-note');
      const errorBox = document.getElementById('wishlist-error');
      const originalLabel = saveBtn ? saveBtn.textContent : (isEsWishlist ? 'Guardar mi lista' : 'Save my wishlist');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = isEsWishlist ? 'Guardando…' : 'Saving…';
      }
      if (errorBox) errorBox.hidden = true;

      try {
        const formData = new FormData(wishlistForm);
        const res = await fetch('/me/wishlist', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: formData,
          credentials: 'same-origin',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          throw new Error('save_failed');
        }
        if (savedNote && data.saved_label) {
          savedNote.textContent = data.saved_label;
          savedNote.hidden = false;
        }
        showToast(isEsWishlist ? 'Guardado.' : 'Saved.', false);
      } catch {
        const errMsg = isEsWishlist
          ? 'No se pudo guardar. Revisa tu conexión e intenta otra vez.'
          : "Couldn't save. Check your connection and tap Save again.";
        if (errorBox) {
          errorBox.textContent = errMsg;
          errorBox.hidden = false;
        } else {
          showToast(errMsg, true);
        }
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = originalLabel;
        }
      }
    });
  }

  // ---- Interview chat (/me/interview) ----
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const chatLog = document.getElementById('chat-log');
  if (chatForm && chatInput && chatLog) {
    chatLog.scrollTop = chatLog.scrollHeight;

    chatForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const message = chatInput.value.trim();
      if (!message) return;

      const sendBtn = document.getElementById('chat-send-btn');
      chatInput.value = '';
      chatInput.disabled = true;
      if (sendBtn) sendBtn.disabled = true;

      const myBubble = document.createElement('div');
      myBubble.className = 'bubble me';
      myBubble.textContent = message;
      chatLog.appendChild(myBubble);

      const waitBubble = document.createElement('div');
      waitBubble.className = 'bubble helper';
      waitBubble.textContent = '…';
      chatLog.appendChild(waitBubble);
      chatLog.scrollTop = chatLog.scrollHeight;

      try {
        const res = await fetch('/api/me/interview', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ message }),
          credentials: 'same-origin',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.reply) {
          throw new Error('chat_failed');
        }
        waitBubble.className = 'bubble helper arrive';
        waitBubble.textContent = data.reply;
        chatLog.scrollTop = chatLog.scrollHeight;
      } catch {
        waitBubble.remove();
        chatInput.value = message;
        showToast("Couldn't send that. Check your connection and try again.", true);
      } finally {
        chatInput.disabled = false;
        if (sendBtn) sendBtn.disabled = false;
        chatInput.focus();
      }
    });
  }

  // ---- Admin: copy minted URL & select-on-focus ----
  document.querySelectorAll('.urlfield').forEach((input) => {
    input.addEventListener('focus', () => input.select());
    input.addEventListener('click', () => input.select());
  });
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target');
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;
      input.select();
      try {
        await navigator.clipboard.writeText(input.value);
      } catch {
        document.execCommand('copy');
      }
      const prev = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => {
        btn.textContent = prev;
      }, 2000);
    });
  });

  // ---- Admin: two-step inline draw confirm ----
  const drawStartBtn = document.getElementById('draw-start-btn');
  const drawConfirmBox = document.getElementById('draw-confirm-box');
  const drawCancelBtn = document.getElementById('draw-cancel-btn');
  if (drawStartBtn && drawConfirmBox) {
    drawStartBtn.addEventListener('click', () => {
      drawStartBtn.hidden = true;
      drawConfirmBox.hidden = false;
    });
    if (drawCancelBtn) {
      drawCancelBtn.addEventListener('click', () => {
        drawConfirmBox.hidden = true;
        drawStartBtn.hidden = false;
      });
    }
  }

  // ---- Admin: multi-step rerun safeguard with 5s cooldown & final confirm ----
  const redrawForm = document.getElementById('redraw-form');
  const ackReplace = document.getElementById('redraw-ack-replace');
  const ackNotified = document.getElementById('redraw-ack-notified');
  const redrawInput = document.getElementById('redraw-confirm-input');
  const redrawPw = document.getElementById('redraw-password-input');
  const redrawArmBtn = document.getElementById('redraw-arm-btn');
  const redrawFinalBox = document.getElementById('redraw-final-box');
  const redrawSubmit = document.getElementById('redraw-submit-btn');
  const redrawCancelBtn = document.getElementById('redraw-cancel-btn');
  if (redrawForm && ackReplace && ackNotified && redrawInput && redrawPw && redrawArmBtn && redrawFinalBox && redrawSubmit) {
    let cooldownTimer = null;

    const allFilled = () =>
      ackReplace.checked &&
      ackNotified.checked &&
      redrawInput.value.trim().toUpperCase() === 'REPLACE ALL MATCHES' &&
      redrawPw.value.length > 0;

    const disarm = () => {
      if (cooldownTimer) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
      redrawFinalBox.hidden = true;
      redrawSubmit.disabled = true;
      redrawSubmit.textContent = 'Wait 5s…';
      redrawArmBtn.hidden = false;
      redrawArmBtn.disabled = !allFilled();
    };

    [ackReplace, ackNotified, redrawInput, redrawPw].forEach((field) => {
      field.addEventListener('input', disarm);
      field.addEventListener('change', disarm);
    });

    redrawArmBtn.addEventListener('click', () => {
      if (!allFilled()) return;
      disarm();
      redrawArmBtn.hidden = true;
      redrawFinalBox.hidden = false;
      let remaining = 5;
      redrawSubmit.disabled = true;
      redrawSubmit.textContent = 'Wait ' + remaining + 's…';
      cooldownTimer = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(cooldownTimer);
          cooldownTimer = null;
          if (allFilled()) {
            redrawSubmit.disabled = false;
            redrawSubmit.textContent = 'Yes, permanently replace all matches';
          } else {
            disarm();
          }
        } else {
          redrawSubmit.textContent = 'Wait ' + remaining + 's…';
        }
      }, 1000);
    });

    if (redrawCancelBtn) {
      redrawCancelBtn.addEventListener('click', disarm);
    }

    redrawForm.addEventListener('submit', (e) => {
      if (!allFilled() || redrawSubmit.disabled) {
        e.preventDefault();
        return;
      }
      if (
        typeof window.confirm === 'function' &&
        !window.confirm(
          'FINAL WARNING: Permanently replace all Secret Santa matches? Anyone who already looked will see a different person.'
        )
      ) {
        e.preventDefault();
      }
    });

    disarm();
  }

  // ---- Voice-first bilingual onboarding (/me/onboarding) ----
  const obApp = document.getElementById('onboarding-app');
  if (obApp) {
    const QIDS = ['q1', 'q2', 'q3', 'q4', 'q5'];
    const CATALOG = {
      en: [
        { qid: 'q1', prompt: 'What have you been enjoying lately?', placeholder: 'Morning coffee, gardening, cozy winter mysteries…' },
        { qid: 'q2', prompt: "Two or three things you'd love to unwrap?", placeholder: 'Merino wool socks, a pour-over kettle, dark chocolate…' },
        { qid: 'q3', prompt: 'Favorite treats, colors, or sizes?', placeholder: 'Medium shirts, forest green, dark roast coffee…' },
        { qid: 'q4', prompt: 'Anything to skip, or that you already have plenty of?', placeholder: 'No scented candles or mugs please…' },
        { qid: 'q5', prompt: 'Surprise you, or stick to the list?', placeholder: 'Feel free to surprise me around those ideas!' },
      ],
      es: [
        { qid: 'q1', prompt: '¿Qué has disfrutado mucho últimamente?', placeholder: 'Café de olla, tejer, libros de misterio, jardinería…' },
        { qid: 'q2', prompt: '¿Dos o tres cosas que te encantaría recibir?', placeholder: 'Calcetines calientitos, una pijama cómoda, chocolates…' },
        { qid: 'q3', prompt: '¿Antojos, colores o tallas?', placeholder: 'Talla M, colores tierra o verde pino, té o café…' },
        { qid: 'q4', prompt: '¿Algo que mejor no, o que ya tengas de sobra?', placeholder: 'Nada de velas aromáticas ni tazas por favor…' },
        { qid: 'q5', prompt: '¿Te sorprendemos o nos apegamos a la lista?', placeholder: '¡Sorpresa con base en estas ideas!' },
      ],
      en_kid: [
        { qid: 'q1', prompt: 'What are you most into right now — games, Lego, sports, or hobbies?', placeholder: 'Nintendo Switch games, Lego Technic, soccer…' },
        { qid: 'q2', prompt: 'What would be the coolest thing to unwrap on Christmas?', placeholder: 'A new board game, cool headphones, a Lego set…' },
        { qid: 'q3', prompt: 'Favorite snacks, colors, or teams? (Or shirt and shoe size!)', placeholder: 'Blue & green, Takis, youth medium shirt…' },
        { qid: 'q4', prompt: "Anything you don't want or already have plenty of?", placeholder: 'No baby toys or itchy sweaters…' },
        { qid: 'q5', prompt: 'Should your Santa surprise you or stick right to your list?', placeholder: 'Surprise me with something awesome!' },
      ],
      es_kid: [
        { qid: 'q1', prompt: '¿Qué es lo que más te gusta ahorita — juegos, Lego, deportes o pasatiempos?', placeholder: 'Videojuegos, Lego, fútbol, dibujar…' },
        { qid: 'q2', prompt: '¿Qué sería lo más padre abrir en Navidad?', placeholder: 'Un set de Lego, unos audífonos, un juego de mesa…' },
        { qid: 'q3', prompt: '¿Botanas, colores o equipos favoritos? (¡O talla de playera/tenis!)', placeholder: 'Color azul, papitas, talla mediana juvenil…' },
        { qid: 'q4', prompt: '¿Algo que no quieras o que ya tengas muchísimo?', placeholder: 'Nada de suéteres que piquen…' },
        { qid: 'q5', prompt: '¿Quieres sorpresa o que se apeguen a tu lista?', placeholder: '¡Sorpresa está súper bien!' },
      ],
    };

    const COPY = {
      en: {
        eyebrow: 'Holiday Gift Helper',
        welcome: (n) => 'Hi, ' + n + '!',
        lead: "Let's build your wishlist with 5 quick questions, one at a time. Talk or type on any question — no rush.",
        startVoice: 'Start talking',
        startType: 'Type instead',
        skipLink: 'Go straight to my page',
        step: (i) => 'Question ' + (i + 1) + ' of 5',
        connecting: 'Connecting…',
        listening: 'Listening…',
        speaking: 'Speaking…',
        done: 'Done',
        bail: 'Type this one',
        skip: 'Skip',
        next: 'Next',
        finish: 'Review my list',
        backVoice: 'Switch back to voice',
        typingWorks: 'Typing works too — type your answer below.',
        resumeOrType: 'Voice paused while away. Tap "Switch back to voice" or type below.',
        reviewEyebrow: 'Almost done',
        reviewTitle: 'Your wishlist',
        reviewLead: 'Take a quick look and tweak anything before saving it for your Santa.',
        wishLabel: 'Wishlist ideas',
        notesLabel: 'About you (sizes, favorites, skip)',
        saveFinal: 'Looks right — save my wishlist',
        organizing: 'Organizing your ideas…',
        saving: 'Saving…',
        restart: 'Start over',
      },
      es: {
        eyebrow: 'Intercambio Navideño',
        welcome: (n) => '¡Hola, ' + n + '!',
        lead: 'Vamos a armar tu lista de deseos con 5 preguntas rápidas, una a la vez. Puedes hablar o escribir en cualquier momento.',
        startVoice: 'Empezar hablando',
        startType: 'Prefiero escribir',
        skipLink: 'Ir directo a mi página',
        step: (i) => 'Pregunta ' + (i + 1) + ' de 5',
        connecting: 'Conectando…',
        listening: 'Escuchando…',
        speaking: 'Hablando…',
        done: 'Listo',
        bail: 'Escribir esta',
        skip: 'Saltar',
        next: 'Siguiente',
        finish: 'Ver mi lista',
        backVoice: 'Volver a voz',
        typingWorks: 'También puedes escribir tu respuesta aquí abajo.',
        resumeOrType: 'La voz se pausó al cambiar de pantalla. Toca "Volver a voz" o escribe abajo.',
        reviewEyebrow: 'Casi listo',
        reviewTitle: 'Tu lista de deseos',
        reviewLead: 'Revísala y cámbiale lo que quieras antes de guardarla para tu Santa.',
        wishLabel: 'Ideas de regalo',
        notesLabel: 'Sobre ti (tallas, colores, evitar)',
        saveFinal: 'Se ve bien — guardar mi lista',
        organizing: 'Organizando tus ideas…',
        saving: 'Guardando…',
        restart: 'Empezar de nuevo',
      },
    };

    const memberFirst = obApp.getAttribute('data-member-first') || '';
    let lang = obApp.getAttribute('data-lang') === 'es' ? 'es' : 'en';
    const isKid = obApp.getAttribute('data-kid') === '1';
    const voiceEnabled = obApp.getAttribute('data-voice-enabled') === '1';
    let answers = {};
    try {
      answers = JSON.parse(obApp.getAttribute('data-answers') || '{}') || {};
    } catch {
      answers = {};
    }

    let qIdx = 0;
    try {
      const savedQid = sessionStorage.getItem('santa_ob_qid');
      const found = QIDS.indexOf(savedQid);
      if (found >= 0) qIdx = found;
    } catch { /* ignore */ }

    let mode = 'start'; // 'start' | 'voice' | 'type' | 'review'
    let pc = null;
    let dc = null;
    let micStream = null;
    let maxCapTimer = null;
    let currentTranscript = '';
    let emptyTurns = 0;

    const el = (id) => document.getElementById(id);
    const startCard = el('ob-start-card');
    const qCard = el('ob-question-card');
    const reviewCard = el('ob-review-card');
    const voicePanel = el('ob-voice-panel');
    const typePanel = el('ob-type-panel');
    const transcriptEl = el('ob-transcript');
    const voiceStatusEl = el('ob-voice-status');
    const micBtn = el('ob-mic-btn');
    const textInput = el('ob-text-input');
    const typeNoteEl = el('ob-type-note');
    const remoteAudio = el('ob-remote-audio');

    function getQuestions() {
      if (isKid) return lang === 'es' ? CATALOG.es_kid : CATALOG.en_kid;
      return lang === 'es' ? CATALOG.es : CATALOG.en;
    }

    function applyCopy() {
      const c = COPY[lang];
      const qs = getQuestions();
      const q = qs[qIdx] || qs[0];
      if (el('ob-lang-en')) el('ob-lang-en').classList.toggle('active', lang === 'en');
      if (el('ob-lang-es')) el('ob-lang-es').classList.toggle('active', lang === 'es');
      if (el('ob-eyebrow')) el('ob-eyebrow').textContent = c.eyebrow;
      if (el('ob-welcome-title')) el('ob-welcome-title').textContent = c.welcome(memberFirst);
      if (el('ob-welcome-lead')) el('ob-welcome-lead').textContent = c.lead;
      if (el('ob-start-voice')) el('ob-start-voice').textContent = c.startVoice;
      if (el('ob-start-type')) el('ob-start-type').textContent = c.startType;
      if (el('ob-skip-link')) el('ob-skip-link').textContent = c.skipLink;
      if (el('ob-step-label')) el('ob-step-label').textContent = c.step(qIdx);
      if (el('ob-prompt')) el('ob-prompt').textContent = q.prompt;
      if (textInput) textInput.placeholder = q.placeholder;
      if (el('ob-done-btn')) el('ob-done-btn').textContent = c.done;
      if (el('ob-bail-btn')) el('ob-bail-btn').textContent = c.bail;
      if (el('ob-skip-btn')) el('ob-skip-btn').textContent = c.skip;
      if (el('ob-type-next-btn')) el('ob-type-next-btn').textContent = qIdx === 4 ? c.finish : c.next;
      if (el('ob-type-skip-btn')) el('ob-type-skip-btn').textContent = c.skip;
      if (el('ob-back-voice-btn')) el('ob-back-voice-btn').textContent = c.backVoice;
      if (el('ob-review-eyebrow')) el('ob-review-eyebrow').textContent = c.reviewEyebrow;
      if (el('ob-review-title')) el('ob-review-title').textContent = c.reviewTitle;
      if (el('ob-review-lead')) el('ob-review-lead').textContent = c.reviewLead;
      if (el('ob-review-wish-label')) el('ob-review-wish-label').textContent = c.wishLabel;
      if (el('ob-review-notes-label')) el('ob-review-notes-label').textContent = c.notesLabel;
      if (el('ob-save-final-btn')) el('ob-save-final-btn').textContent = c.saveFinal;
      if (el('ob-restart-btn')) el('ob-restart-btn').textContent = c.restart;

      const dots = document.querySelectorAll('#ob-dots .progress-dot');
      dots.forEach((dot, idx) => {
        dot.classList.toggle('done', idx < qIdx);
        dot.classList.toggle('active', idx === qIdx);
      });
    }

    function stopVoice() {
      if (maxCapTimer) { clearTimeout(maxCapTimer); maxCapTimer = null; }
      if (dc) { try { dc.close(); } catch { /* ignore */ } dc = null; }
      if (pc) { try { pc.close(); } catch { /* ignore */ } pc = null; }
      if (micStream) {
        micStream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
        micStream = null;
      }
      if (micBtn) micBtn.classList.remove('listening');
    }

    function showCard(nextMode, noteText) {
      mode = nextMode;
      startCard.hidden = mode !== 'start';
      qCard.hidden = mode !== 'voice' && mode !== 'type';
      reviewCard.hidden = mode !== 'review';
      if (voicePanel) voicePanel.hidden = mode !== 'voice';
      if (typePanel) typePanel.hidden = mode !== 'type';
      if (typeNoteEl) {
        if (noteText) {
          typeNoteEl.textContent = noteText;
          typeNoteEl.hidden = false;
        } else {
          typeNoteEl.hidden = true;
          typeNoteEl.textContent = '';
        }
      }
      if (mode === 'type' && textInput) {
        const qid = QIDS[qIdx];
        textInput.value = currentTranscript || answers[qid] || '';
        textInput.focus();
      }
      try { sessionStorage.setItem('santa_ob_qid', QIDS[qIdx]); } catch { /* ignore */ }
      applyCopy();
    }

    async function persistAnswer(qid, text) {
      answers[qid] = text;
      try {
        await fetch('/api/me/onboarding/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ qid, text, lang }),
        });
      } catch { /* non-fatal; keep in memory */ }
    }

    async function goReview() {
      stopVoice();
      showCard('review');
      const wishBox = el('ob-review-wishlist');
      const notesBox = el('ob-review-notes');
      const saveBtn = el('ob-save-final-btn');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = COPY[lang].organizing;
      }
      try {
        const res = await fetch('/api/me/onboarding/finalize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ lang }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          if (wishBox) wishBox.value = data.wishlist_text || '';
          if (notesBox) notesBox.value = data.notes_text || '';
        }
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = COPY[lang].saveFinal;
        }
      }
    }

    async function advanceQuestion(textToSave) {
      const qid = QIDS[qIdx];
      await persistAnswer(qid, textToSave);
      currentTranscript = '';
      if (transcriptEl) transcriptEl.textContent = '';
      if (qIdx >= QIDS.length - 1) {
        await goReview();
        return;
      }
      qIdx += 1;
      applyCopy();
      if (mode === 'type' && textInput) {
        textInput.value = answers[QIDS[qIdx]] || '';
        textInput.focus();
      }
      if (mode === 'voice' && dc && dc.readyState === 'open') {
        const nextQ = getQuestions()[qIdx];
        dc.send(JSON.stringify({
          type: 'session.commentary.append',
          delegation_id: null,
          content: (lang === 'es'
            ? 'Ahora haz la pregunta ' + nextQ.qid + ' exactamente en voz alta: '
            : 'Now ask question ' + nextQ.qid + ' aloud: ') + nextQ.prompt,
        }));
      }
    }

    async function startVoiceSession() {
      if (!voiceEnabled || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof RTCPeerConnection === 'undefined') {
        showCard('type', COPY[lang].typingWorks);
        return;
      }

      // Synchronous gesture setup for iOS Safari
      let streamPromise;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        }
        if (remoteAudio && remoteAudio.play) {
          remoteAudio.play().catch(() => {});
        }
        streamPromise = navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch {
        showCard('type', COPY[lang].typingWorks);
        return;
      }

      showCard('voice');
      if (voiceStatusEl) voiceStatusEl.textContent = COPY[lang].connecting;

      try {
        micStream = await streamPromise;
        pc = new RTCPeerConnection();
        micStream.getAudioTracks().forEach((track) => pc.addTrack(track, micStream));
        pc.ontrack = (ev) => {
          if (remoteAudio && ev.streams && ev.streams[0]) {
            remoteAudio.srcObject = ev.streams[0];
            remoteAudio.play().catch(() => {});
          }
        };

        dc = pc.createDataChannel('oai-events');
        let speakResetTimer = null;
        dc.onopen = () => {
          if (voiceStatusEl) voiceStatusEl.textContent = COPY[lang].listening;
          if (micBtn) micBtn.classList.add('listening');
        };
        dc.onmessage = async (ev) => {
          let msg;
          try { msg = JSON.parse(ev.data); } catch { return; }

          if (msg.type === 'session.started') {
            if (voiceStatusEl) voiceStatusEl.textContent = COPY[lang].listening;
            const startQ = getQuestions()[qIdx];
            if (dc && dc.readyState === 'open' && startQ) {
              dc.send(JSON.stringify({
                type: 'session.commentary.append',
                delegation_id: null,
                content: (lang === 'es'
                  ? 'El usuario acaba de abrir el ayudante. Salúdalo con cariño y haz la pregunta ' + startQ.qid + ': '
                  : 'The user just tapped Start. Greet them warmly by name and ask question ' + startQ.qid + ': ') + startQ.prompt,
              }));
            }
          } else if (
            (msg.type === 'session.input_transcript.delta' || msg.type === 'conversation.item.input_audio_transcription.delta') &&
            typeof msg.delta === 'string'
          ) {
            currentTranscript += msg.delta;
            emptyTurns = 0;
            if (transcriptEl) transcriptEl.textContent = currentTranscript;
          } else if (
            (msg.type === 'session.input_transcript.completed' || msg.type === 'conversation.item.input_audio_transcription.completed') &&
            typeof msg.transcript === 'string'
          ) {
            const clean = msg.transcript.trim();
            if (clean) {
              currentTranscript = clean;
              emptyTurns = 0;
              if (transcriptEl) transcriptEl.textContent = currentTranscript;
            } else {
              emptyTurns += 1;
              if (emptyTurns >= 2) {
                stopVoice();
                showCard('type', COPY[lang].typingWorks);
              }
            }
          } else if (msg.type === 'session.output_transcript.delta' || msg.type === 'response.audio.delta') {
            if (voiceStatusEl) voiceStatusEl.textContent = COPY[lang].speaking;
            if (speakResetTimer) clearTimeout(speakResetTimer);
            speakResetTimer = setTimeout(() => {
              if (mode === 'voice' && voiceStatusEl) voiceStatusEl.textContent = COPY[lang].listening;
            }, 900);
          } else if (msg.type === 'response.audio.done') {
            if (voiceStatusEl) voiceStatusEl.textContent = COPY[lang].listening;
          } else if (msg.type === 'session.delegation.created' && msg.delegation && msg.delegation.id) {
            const delegationId = msg.delegation.id;
            const ansText = currentTranscript.trim();
            const isLast = qIdx >= QIDS.length - 1;
            const nextQ = !isLast ? getQuestions()[qIdx + 1] : null;
            if (dc && dc.readyState === 'open') {
              dc.send(JSON.stringify({
                type: 'session.commentary.append',
                delegation_id: delegationId,
                content: isLast
                  ? (lang === 'es'
                      ? 'Guardado. Despídete breve y dile que revise su lista en pantalla.'
                      : 'Saved! Wrap up briefly and let them know their wishlist is ready on screen.')
                  : (lang === 'es'
                      ? 'Guardado. Ahora haz la pregunta ' + nextQ.qid + ': ' + nextQ.prompt
                      : 'Saved! Now warmly ask question ' + nextQ.qid + ': ' + nextQ.prompt),
              }));
            }
            await advanceQuestion(ansText);
          } else if (msg.type === 'response.function_call_arguments.done' && msg.name === 'record_answer') {
            let args = {};
            try { args = JSON.parse(msg.arguments || '{}'); } catch { args = {}; }
            const ansText = typeof args.answer === 'string' ? args.answer : currentTranscript;
            await advanceQuestion(ansText);
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc.iceGatheringState !== 'complete') {
          await new Promise((resolve) => {
            const t = setTimeout(resolve, 650);
            const onChange = () => {
              if (!pc || pc.iceGatheringState === 'complete') {
                clearTimeout(t);
                if (pc) pc.removeEventListener('icegatheringstatechange', onChange);
                resolve();
              }
            };
            pc.addEventListener('icegatheringstatechange', onChange);
          });
        }
        const localSdp = (pc.localDescription && pc.localDescription.sdp) || offer.sdp;

        const res = await fetch('/api/me/voice/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ sdp: localSdp, lang, current_qid: QIDS[qIdx] }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sdp) {
          stopVoice();
          showCard('type', data.error || COPY[lang].typingWorks);
          return;
        }
        await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        maxCapTimer = setTimeout(() => {
          stopVoice();
          showCard('type', COPY[lang].typingWorks);
        }, (data.max_seconds || 300) * 1000);
      } catch {
        stopVoice();
        showCard('type', COPY[lang].typingWorks);
      }
    }

    document.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.getAttribute('data-set-lang') === 'es' ? 'es' : 'en';
        if (nextLang === lang) return;
        lang = nextLang;
        applyCopy();
        if (mode === 'voice') {
          stopVoice();
          startVoiceSession();
        }
      });
    });

    const startVoiceBtn = el('ob-start-voice');
    if (startVoiceBtn) startVoiceBtn.addEventListener('click', () => startVoiceSession());

    const startTypeBtn = el('ob-start-type');
    if (startTypeBtn) startTypeBtn.addEventListener('click', () => showCard('type'));

    const doneBtn = el('ob-done-btn');
    if (doneBtn) doneBtn.addEventListener('click', () => advanceQuestion(currentTranscript.trim()));

    const bailBtn = el('ob-bail-btn');
    if (bailBtn) {
      bailBtn.addEventListener('click', () => {
        stopVoice();
        showCard('type');
      });
    }

    const skipBtn = el('ob-skip-btn');
    if (skipBtn) skipBtn.addEventListener('click', () => advanceQuestion(''));

    const typeNextBtn = el('ob-type-next-btn');
    if (typeNextBtn) {
      typeNextBtn.addEventListener('click', () => {
        advanceQuestion(textInput ? textInput.value.trim() : '');
      });
    }

    const typeSkipBtn = el('ob-type-skip-btn');
    if (typeSkipBtn) typeSkipBtn.addEventListener('click', () => advanceQuestion(''));

    const backVoiceBtn = el('ob-back-voice-btn');
    if (backVoiceBtn) backVoiceBtn.addEventListener('click', () => startVoiceSession());

    const saveFinalBtn = el('ob-save-final-btn');
    if (saveFinalBtn) {
      saveFinalBtn.addEventListener('click', async () => {
        const errEl = el('ob-review-error');
        if (errEl) errEl.hidden = true;
        saveFinalBtn.disabled = true;
        saveFinalBtn.textContent = COPY[lang].saving;
        try {
          const res = await fetch('/api/me/onboarding/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              wishlist_text: el('ob-review-wishlist') ? el('ob-review-wishlist').value : '',
              notes_text: el('ob-review-notes') ? el('ob-review-notes').value : '',
            }),
          });
          if (!res.ok) throw new Error('save_failed');
          try { sessionStorage.removeItem('santa_ob_qid'); } catch { /* ignore */ }
          window.location.assign('/me?msg=saved');
        } catch {
          if (errEl) {
            errEl.textContent = lang === 'es' ? 'No se pudo guardar. Intenta otra vez.' : "Couldn't save. Please try again.";
            errEl.hidden = false;
          }
          saveFinalBtn.disabled = false;
          saveFinalBtn.textContent = COPY[lang].saveFinal;
        }
      });
    }

    const restartBtn = el('ob-restart-btn');
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        qIdx = 0;
        currentTranscript = '';
        showCard('start');
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && mode === 'voice') {
        stopVoice();
        showCard('type', COPY[lang].resumeOrType);
      }
    });

    applyCopy();
  }

  // ---- Show flash toast on redirect if present ----
  const pageToast = document.body.getAttribute('data-toast');
  if (pageToast) {
    showToast(pageToast, false);
  }
})();
`;

/** 64x64 spruce rounded square favicon with centered antique-gold gift tag & crimson wax seal. */
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <rect width="64" height="64" rx="14" fill="#122B22"/>
  <path d="M20 27 C12 22, 13 13, 21 12" fill="none" stroke="#C6963A" stroke-width="2" stroke-linecap="round"/>
  <path d="M22 22 H49 V44 H22 L14 33 Z" fill="#E8CFA5" stroke="#C6963A" stroke-width="2" stroke-linejoin="round"/>
  <circle cx="22.5" cy="33" r="2.6" fill="#122B22" stroke="#C6963A" stroke-width="1.8"/>
  <circle cx="37" cy="33" r="6" fill="#8F2230"/>
  <path d="M37 29.5 L37.7 32 L40 30.6 L38.5 32.5 L40.5 33 L38.5 33.5 L40 35.4 L37.7 34 L37 36.5 L36.3 34 L34 35.4 L35.5 33.5 L33.5 33 L35.5 32.5 L34 30.6 L36.3 32 Z" fill="#FAF5EB"/>
</svg>`;

/** 180x180 opaque PNG apple-touch-icon (spruce background, brass gift tag mark). */
const APPLE_TOUCH_ICON_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAIAAACyr5FlAAACdklEQVR42u3dyW0CQRRFUaIgCdg6EIdhiUQIydl5wbKHGnADVe9Id+WFpW6Ofg9ViNP56yKtdnIKBIfgEByCQ3AIDsEhOASH4JDgEByCQ3AIDsEhOASH4BAcEhyCQ3AIDsEhOASH4BAcgkOCQ3AIDsEhOASH4BAcgkNwvK7f+/WRTwWOdRl8wLEnAw44yICDDDjIgIMMOMjQW3CQAYdXGnCQAQcccJAhOPTJOJx6OOCAwzUFDmMDDjg0Ao7lu/aQ4CDjo33AAceAOMJlwAEHHO04lmfq9vM9fXCUDztTBhxVRw4HHGTA0XhliZUBR+HIk8cGHIWDT5YBx97Bh4+NdBw7VxYy4NgcHnDAsY6DDDg2ryxkwFG7ogZHLo59H7Ey4IADjl4cyTLgKPiAAw6Pr3DAAcdrrikJkuBoviHNebSB41L/BqxylzYccTiadvHDMeHC2+NzLf4lxIfNPp1zIuFhB45mHPX/EI5Jvpqw/CzhgGPzg+z7vuhMPkJxdL/SgCMOxz+eIDhSJgcc7jnggOP44eFpJeI9BxxwdA4Pb0hz11aalumtrQStytYPD6uyiUv2T/qwn2PmnWBNp8xOsLhtgq0nzh5Su8/tPocDDjj4gOOoO1M4onH4lj0chgcchgcchgcchgccfMABBxzD4OADDnemcBgecBgecBgecPABBxxwDIzDL1LD8ewvb/gtezjggIMPOOCAg4/hZQyAQ3AIDsEhOASH4JDgEByCQ3AIDsEhOASH4BAcEhyCQ3AIDsEhOASH4BAcgkNwOAWCQ3AIDsEhOASH4BAcgkNwSHAIDsEhOASH4BAcgkNwCA4JDsEhOHRAf2hrDZsztpkcAAAAAElFTkSuQmCC';

export function appleTouchIconBytes(): Uint8Array {
  const bin = atob(APPLE_TOUCH_ICON_BASE64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}
