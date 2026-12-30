# 11 — Brand and asset inventory

Audited commit: `0cd7d51`. Sources: `apps/web/public/`, `apps/web/src/styles/`, `apps/web/src/app/manifest.ts`, the project's shared files, and a **read-only** listing of the founder's Remotion folder on his Mac (`/Users/mac/Claude Code/Remotion setup from scratch`). No asset was modified or copied out of that folder.

## 0. Founder decisions (18 Dec 2026)

- **Primary orange: #FE5A01** (site and logo). #FB4C01 from earlier films does not override it.
- Use the genuine logo; interface shots keep the app's real typography (Arial), colours and layout.
- Film typography is free: chosen set in `17_MOTION_DESIGN_SYSTEM.md` (Instrument Serif, Inter Tight, Caveat — all OFL).
- CapCut narration, AKAI music, pink hamper photo and Naturalglim photos are **review-only** until rights are documented. Full manifest: `19_ASSET_AND_LICENCE_MANIFEST.md`.

## 1. Brand identity in the product

| Element | Value | Evidence |
|---|---|---|
| Name | **Fendora** (domain fendoraworld.com). Some server messages still say "Fendor" (copy bug). | `src/app/layout.tsx`, server error strings |
| Positioning | Diaspora-to-Nigeria gifting marketplace: verified vendors, stock confirmed before payment, Fendora-coordinated delivery. | `CLAUDE.md`, `docs/product-decisions.md` |
| Primary orange | `#FE5A01` (logo SVG) / `#fe5a01` (theme-color in manifest and viewport) | `public/icons/home/logo.svg`, `src/app/manifest.ts` |
| Accent token | `--color-accent: #fd7a49` | `src/styles/*.css` |
| Background (light) | `#fff8f6` | tokens |
| Text | `#19120f`; charcoal `#2f2623`; muted `#807571`; soft surface `#fdeae3` | tokens |
| Dark theme | Full dark palette. All colours are `var(--c-<hex>)` from `src/styles/palette.css` (1,326 generated variables), produced by `apps/web/scripts/theme-palette.py`. Theme follows the device and has a corner switch. | `palette.css` |
| Typeface | **Arial** (system). The founder chose to keep Arial during the premium-polish work. | global CSS, project memory |
| Motion tokens | 160 ms / 260 ms / 420 ms; reduced-motion respected (hero, bottom nav, morphs). | tokens, `fendora-motion-plan` |
| Corner radius tokens | 10 / 14 / 20 / 28 px | tokens |
| Live motion in the app | Card → product morph (View Transition ~520 ms), fly-to-cart + badge bump, scroll reveal of shop cards, heart burst on wishlist, shimmer skeletons. | PR #80 |
| Store colours | Fendora palette is the default; vendors may pick any colour for their storefront. | project memory, store customiser |

## 2. Files in the repository (`apps/web/public/`)

| Asset | Path | Size / format | Use in video |
|---|---|---|---|
| Logo mark (header) | `icons/home/logo.svg` | SVG, `#FE5A01` | Intro/outro bumper, lower thirds. Vector, safe to scale. |
| UI icons | `icons/home/{cart,search,account,help}.svg` | SVG | Callouts in tutorials |
| App icons | `app-icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png` | PNG | "Install the app" lesson (A17) |
| Social share image | `images/social/fendora-share.jpg` | JPG | Thumbnail base |
| Home hero photos | `images/home/hero-curated.webp`, `hero-gifting.webp`, `hero-vendors.webp` | WebP | B-roll stills. **Ownership/licence to confirm** before use outside the site. |
| Onboarding ribbons | `images/onboarding/74583795-…` (1792×2400 PNG), `f1af9ffc-…` (626×626 PNG) | PNG, no extension | Decorative only |
| Offline page | `offline.html` | HTML | PWA lesson |

There is **no** brand guideline document, logo lock-up variants (horizontal/stacked, mono, reversed), or wordmark file in the repository. The only logo source is the header SVG.

## 3. Screenshots produced by this audit

`screenshots/customer|vendor|admin/` — 182 JPEGs (≈25 MB), desktop 1440 px and phone 390 px (shown at 780 px), light theme, **fictional demo data only** (`@demo.fendora.test` accounts, generated product images, "Bloom & Petal Abuja", "Oven Fresh Bakes"). Uncompressed originals (≈57 MB) are copied to the project files folder (`/mnt/project-files/fendora-learning-academy/screenshots-full/`). They are reference frames for storyboarding, not final video captures (see `13_PRODUCTION_RECOMMENDATIONS.md` §4 for capture settings).

## 4. Earlier screenshots in project files (`/mnt/project-files/`)

Folders from previous work threads, e.g. `screenshots/` (hero slides), `premium/` (before/after shots), `storefronts/`, `logistics/pr3`, `logistics/pr4`, `payouts/`, `promotions/`, `reviews/`, `verified-tick/`, `vendor-plans/`, `themes/`, `mobile-app/`. Some of these were taken against the **live** site and may contain real vendor names/products: check each image before using it in a public video.

## 5. Existing motion projects (founder's Mac, read-only)

| Project | What it contains | Licence / rights status |
|---|---|---|
| `fendora-beyond-borders` | Masters 1920×1080 and 1080×1920 at 60 fps; keyframes and contact sheets; three.js `GiftBox`, `LineArt`, Natural Earth world map; synthesised SFX. Fonts Inter Tight, Instrument Serif, Caveat. | SFX synthesised (clean). Fonts OFL (clean). Natural Earth is public domain. ⚠️ **Client voice-over made in CapCut** — confirm CapCut voice licence for commercial use. ⛔ **AKAI music** files are marked REVIEW-ONLY: unlicensed, must not ship. |
| `fendora-birthday-sorted` | Birthday gifting story; brand orange sampled as `#FB4C01`; chat UI recreation. | ⚠️ Pink hamper photo ownership unconfirmed. ⚠️ Naturalglim vendor photos need the vendor's written permission. |
| `fendora-commercial` | "Gift home, thoughtfully." 40 s spot. | ⚠️ Map arcs land on **Lagos**; launch delivery area is **Abuja only**. Fix before reuse. |
| `my-motion-graphics` | Starter template. | — |
| `APP_COMMERCIAL_PROMPT.md` | Brief for the app commercial. | — |

Tooling: Remotion 4.0.548. Remotion's licence requires a paid **company licence** for companies with more than 3 employees — confirm Fendora's headcount before commercial production. The folder listing was truncated at 2,000 entries, so this table may miss smaller files.

## 6. Inconsistencies to resolve before production

1. **Three oranges:** `#FE5A01` (logo/site), `#FB4C01` (sampled in `fendora-birthday-sorted`), `#fd7a49` (UI accent). Recommend: `#FE5A01` as the master brand orange, `#fd7a49` only as a UI tint.
2. **Typeface:** product uses Arial; films use Inter Tight / Instrument Serif / Caveat. Decide whether training videos follow the product (Arial, for screen-matching captions) or the films.
3. **City:** commercial shows Lagos; service is Abuja-only at launch.
4. **Spelling:** "Fendor" appears in some server messages that may show up on screen while filming.
5. **"Verified listing: reviewed before publication"** on product pages contradicts vendor self-publishing; avoid filming it until the copy is fixed.

## 7. Missing assets (to create)

| Missing | How to create | Owner |
|---|---|---|
| Logo pack (horizontal, stacked, mono white/black, favicon, 4K PNG) | Export from `logo.svg`; add wordmark | Design |
| Brand sheet (colours, type, spacing, do/don't) | Build from tokens in §1 | Design + founder sign-off |
| Video intro/outro bumpers (5 s, 3 s) for A/B/C programmes, colour-coded | Remotion, reuse `GiftBox`/`LineArt` | Motion |
| Lower-third, callout, cursor-highlight and step-number templates | Remotion components | Motion |
| Licensed music bed (2–3 tracks) | Licensed library or commissioned; replace AKAI | Founder (licence) |
| Narrator voice (human or licensed TTS) with written commercial rights | Contract | Founder |
| Demo product photography (owned) | Shoot or commission; current demo images are generated placeholders | Content |
| Abuja map asset | Natural Earth / OpenStreetMap (ODbL attribution) | Motion |
| Captions/subtitles style (English; Pidgin/Yoruba/Hausa/Igbo later?) | Needs decision | Founder |
| Admin-video watermark ("Internal — staff only") | Template | Motion |
