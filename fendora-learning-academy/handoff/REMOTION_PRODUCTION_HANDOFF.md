# Fendora Learning Academy: Remotion production handoff

Written 18 Dec 2026, 00:40 Lagos, by the Claude thread that built the knowledge base, curriculum and scripts. Give this whole file to the new production chat. That chat will build and render the videos. The website chat will no longer do motion-graphics work.

---

## 0. Paste this into the new chat first

> You are the video production lead for the **Fendora Learning Academy**. Fendora is a diaspora-to-Nigeria gifting marketplace (fendoraworld.com). I'm Joshua Dele-Matthews, the founder and the only person who uses Remotion. Your job is to build the Remotion project and produce 48 training videos, starting with Wave 1 (15 lessons), from the finished scripts, storyboards, configuration and screenshots in the `fendora-learning-academy/` folder of the GitHub repo `Johua16/fendor-2.0`, branch `claude/project-thread-sctdx9` (PR #110). Read `fendora-learning-academy/README.md`, then docs 15–21, then `scripts/README.md`, before you write any code. Follow the rules in section 3 of the handoff file exactly. **Do not render anything until I confirm the Remotion licence position**, and do not buy anything. Previews in Remotion Studio are fine. Ask me before using any asset whose licence isn't confirmed in `asset-licence-manifest.csv`.

---

## 1. Where everything is

| What | Where |
|---|---|
| Source of truth | GitHub `Johua16/fendor-2.0`, branch **`claude/project-thread-sctdx9`**, folder **`fendora-learning-academy/`** (PR #110 into `codex/cloudflare-aws-pilot`; latest commit `3530dc8`; CI green) |
| Copy | Claude project files: `/mnt/project-files/fendora-learning-academy/`, which includes `screenshots-full/` (not in git) |
| Remotion on Joshua's Mac | Remotion **4.0.548** (existing `fendora-*` projects). Pin exactly `4.0.548` for every `remotion` / `@remotion/*` package |
| App code (source of truth for UI) | `apps/web` in the same repo (Next.js 16). Colours are in `apps/web/src/styles/palette.css` |

### Folder map (`fendora-learning-academy/`)

| Path | Use in production |
|---|---|
| `00`–`14_*.md` | Platform knowledge base: features, user guides, screens, workflows, order statuses, business rules, FAQ. Use it to check facts |
| `15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md` | **Binding decisions** and the live production state (18 Dec) |
| `16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md` | **Final curriculum**: 48 lessons, objectives, release status, wave and filming order |
| `17_MOTION_DESIGN_SYSTEM.md` | **Visual language**: "Fendora Thread" concept, tokens, type, layout, motion, **component library** spec |
| `18_VFX_SFX_PRODUCTION_PLAN.md` | Pipeline, VFX/3D, VO, music, SFX, loudness, deliverables, **QA checklist** |
| `19_ASSET_AND_LICENCE_MANIFEST.md` + `asset-licence-manifest.csv` | Every asset and its licence status (31 rows). Add a row for each new asset |
| `20_REMOTION_LICENSING_ASSESSMENT.md` | Licence position (section 0 is the open question) |
| `21_SCREENS_AND_DEMO_DATA.md` | **Demo cast and data**, screens per lesson, captures still missing |
| `scripts/A01.md … C16.md` | **Scene-by-scene storyboard + VO + on-screen text keys + SFX + production notes** for each lesson |
| `scripts/strings/<id>.en.json` | Every on-screen word per lesson (translation-ready) |
| `production/config/brand.json` | Colours, programmes, fonts, motion timings, formats, subtitle rules |
| `production/config/prices.demo.json` | Demo prices in kobo, `demo: true` (shown with a "Demo price" tag) |
| `production/config/policy.json` | 60-minute windows, commission bands, payout policy, forbidden words, listing wording |
| `production/config/partners/jam-forte.json` + `_template.json` | Delivery-partner terms for the **staff-only** PartnerCard insert |
| `production/vo/<id>-vo.md` | Narrator recording sheets (scene, target seconds, pronunciation, flags) |
| `production/subtitles/<id>.en.draft.srt / .vtt` | Draft English subtitles (≤2 lines × 42 chars). **Re-time to the recorded VO** |
| `screenshots/{customer,vendor,admin}/` | 182 audit screenshots from a local build with fictional data (1440 wide, light theme) |
| `diagrams/*.mmd` | Mermaid workflows W01–W20, order state machine, payment states, roles |
| `video-curriculum-v2.json`, `release-readiness-matrix.csv` | Machine-readable curriculum and status |
| `tools/generator/` | Python that regenerates docs, scripts, VO sheets and subtitles (`build.py` → `build_v2.py` → `split_scripts.py` → `production_assets.py`) |
| `tools/demo-data/` | Fictional demo seed for a local Fendora build used for screen recording |

---

## 2. Where the work stopped

**Done:**
- Read-only audit of the platform, plus a live read-only check on 18 Dec. Nothing in production was changed.
- 48-lesson curriculum, about 96 minutes in total, in three programmes:
  - **A** Customers (16 lessons, ~33 min)
  - **B** Vendors (16 lessons, ~31.5 min)
  - **C** Administrators (16 lessons, ~31.5 min, **staff only**)
- Full scripts and storyboards for all 48 lessons, with 6,118 narration words in total.
- Motion design system, VFX/SFX plan, asset and licence manifest, demo-data bible.
- Production pack (commit 3530dc8):
  - editable config JSON
  - 48 VO recording sheets
  - 96 draft subtitle files, validated with 0 bad cues

**Not started (this is the new chat's job):**
1. The Remotion project itself: components, compositions, data loading.
2. Screen recordings of the demo build.
3. Narration recording.
4. Music and SFX selection with confirmed licences.
5. Animatics, then final renders. **Renders wait for the licence.**
6. QA, then delivery: a clean master, a burned-subtitle master, and SRT/VTT files.

**Release status of the 48 lessons:**
- **Ready to produce:** 40.
- **Ready after live check:** A02 (verification email) and A08 (Paystack checkout). Confirm with Joshua that these work live before final release.
- **Awaiting release:** A16, B10, B14, C13, C14, C15. These are logistics and payouts lessons. Produce them with an `AWAITING RELEASE` watermark for internal review only. **Do not publish** until Joshua says the feature is operational.

**Wave 1 (produce first), 15 lessons:** A01 A02 A05 A06 A07 A08 A09 B01 B02 B05 B07 B08 C01 C04 C05.
**Filming order:** A01 → B01 → C01 → A05 → B07 → A06 → A07 → A08 → C05 → B08 → A09 → C04 → B02 → B05 → A02.
Start with **A01** as the pilot lesson. It sets the look for everything after it.

---

## 3. Non-negotiable rules

**Licence and money**
- Remotion licence is **unresolved** (doc 20 §0). Joshua is asking Remotion whether his individual use qualifies for the free licence; the fallback is one Creators seat at $25/month for Joshua only.
  - **Do not render final videos until Joshua confirms.**
  - Studio previews are fine.
  - Make no purchases of any kind: seats, Automators, stock assets, music or fonts.
- Use only assets with confirmed commercial rights. Record each one in `asset-licence-manifest.csv`. The following are **review-only, not for release** until their rights are verified:
  - CapCut narration
  - AKAI music
  - the pink hamper photo
  - the Naturalglim photos

**Truthfulness (the app is the source of truth)**
- Show only features, statuses, labels and buttons that exist in the app. Never invent options or resolutions.
- Payments: **Paystack only**. Never show or mention Flutterwave, PayPal or bank-transfer checkout.
- Never say **"escrow"**. Never say **"48 hours"** for payouts.
  - The approved policy is that the vendor payout is due **24 hours after verified delivery**.
  - That policy isn't live yet: the live setting is 48h and payouts are off. So payout lessons stay "awaiting release".
- Never say "reviewed before publication". Vendors self-publish. The approved wording is **"Listed by an approved Fendora vendor."**
- Delivery is "coordinated by Fendora", **never guaranteed**. No delivery-time promises.
- Prices:
  - Wuse ₦5,000, No packaging ₦0 and Gift wrap ₦2,000 are **placeholders**.
  - Every price on screen carries a **"Demo price"** tag, unless it is a verified live price on the filming date.
  - Prices come from `prices.demo.json`; never hard-code them.
- Logistics:
  - Customer and vendor lessons say **"Fendora's delivery partner"** and stay partner-neutral.
  - The JAM-Forte specifics (carrier rates, hours, cutoff, waiting and cancellation rules) appear **only** in staff-only C lessons, via the `PartnerCard` built from JSON.
  - Carrier rates are **not customer prices**. Never imply that extra charges are passed on to customers.
  - Gocaby and GIG Logistics are coming. Adding a partner should only mean adding a JSON file.
- Commission is 10% of the product price up to ₦100,000 and 3% above. It excludes delivery and packaging (`policy.json`).
- Vendors have 60 minutes to respond to an availability request, and a reservation lasts 60 minutes.

**Privacy and security**
- Fictional demo data only (doc 21 cast): Ngozi Diaspora, Mama Ifeoma, Bloom & Bow Abuja, Golden Oven Cakes, Efe, Ada Okafor, Bayo Adeyemi, Musa (rider).
- Do not show:
  - real customers, vendors, phone numbers, addresses or emails
  - Paystack dashboards
  - bank details
  - order UUIDs (blur them)
  - secrets
- Record screens from a **local or preview build with demo data**, never from the live admin. Paystack **test mode** only, never live.
- **Programme C (admin) videos are STAFF ONLY.**
  - Use a `STAFF ONLY` watermark and keep the files private.
  - Hosting: recommend a staff-only area; **don't deploy any portal or hosting without Joshua's approval**.
  - Interim option: a restricted Google Drive folder, not unlisted YouTube.

**Brand**
- Primary orange **#FE5A01**. Never use #FB4C01. Use the genuine Fendora logo and never recolour it.
- Fonts:
  - Instrument Serif for titles
  - Inter Tight for labels and numbers
  - Caveat for the gift message only
  - Arial inside the UI
  - Load all of them via `@remotion/google-fonts`.
- Status is never shown by colour alone; always use an icon plus a word.

**Language and delivery**
- English only for the first release.
- Every video ships as:
  - a clean master
  - a master with burned-in subtitles
  - `.srt` and `.vtt` files
- Keep all on-screen text in `strings/<id>.en.json` so translations (Pidgin, Yoruba, Hausa, Igbo) are just new JSON files. Leave at least 30% spare width in text boxes.
- Narration must sound human. **No robotic TTS.** A human voice is preferred. CapCut voices can be used only if their commercial terms are confirmed.

---

## 4. Recommended build plan for the production chat

1. **Scaffold** `fendora-academy-remotion/`. Keep it outside the web app, or in `fendora-learning-academy/production/remotion/`.
   - Remotion 4.0.548, TypeScript, `@remotion/google-fonts`; optionally `@remotion/three` for the gift box.
   - Import `production/config/*.json` and `scripts/strings/*.json` directly.
2. **Build the component library** from doc 17 §6. All components are props-driven:
   - ProgrammeBumper, ChapterTitle, LowerThird, DeviceFrame (generic phone/laptop), ExplodedScreen, Spotlight + Callout, CursorPath/TapRipple
   - JourneyMap (four lanes: Customer, Vendor, Fendora, Delivery partner), OrderThread, StatusRibbon (real app states only), Clock60
   - PriceCard (with "Demo price" badge), CommissionBar, MoneyPath (24h step), PartnerCard, ParcelChecklist (the 8 real task codes), HandoverSequence, TwoKeys, ShieldBlock, AbujaMap
   - GiftBox3D, Watermark (`AWAITING RELEASE` / `STAFF ONLY`), SubtitleTrack
3. **One composition per lesson**, `<Lesson id="A01">`. It reads scenes from the lesson's script and timing from `lessons/<id>/timing.json`, which you create from the recorded VO.
   - Formats: 1920×1080 for every lesson, plus 1080×1920 phone cuts for the A and B programmes. 30 fps.
4. **Screen recordings.** Run a local Fendora build with the demo seed (recipe below) and record each route listed in doc 21 §3. Capture the app's own animations rather than re-creating them.
5. **Pilot A01.**
   - Build a scratch animatic using the draft VO timing.
   - Joshua reviews it in Remotion Studio.
   - Then lock the style.
6. **Narration.** Record from `production/vo/<id>-vo.md`.
   - Re-time the subtitles to the real audio.
   - Mix to −14 LUFS integrated, −1 dBTP true peak.
7. **Music and SFX** from licence-confirmed sources (doc 18/19): Pixabay, Mixkit (Free licence items only), Freesound (CC0/CC-BY with credit). Log every item.
8. **QA** with the doc 18 checklist: facts against the app, forbidden words, demo tags, privacy blur, contrast, subtitle limits, loudness, watermarks.
9. **Render**, only after Joshua confirms the licence. Produce the clean master, the burned-subtitle master, SRT/VTT, and a thumbnail. Hand them to Joshua for review.
10. Continue through Wave 1 in the filming order, then the rest. Leave the "awaiting release" lessons watermarked and unpublished.

### Local demo build recipe (for screen recording)
- Postgres 16, then the app's migrations, then the fictional seed from `tools/demo-data/`. The accounts use `@demo.fendora.test` emails, with passwords set via the `DEMO_PASSWORD` env var. Never commit them.
- `next dev` in `apps/web` with `.env.local` that points at the local DB (`DEMO_DATABASE_URL`).
- In dev mode the pool cache in `src/lib/server/database.ts` must be disabled **locally only**. Never commit that change.
- Use the Paystack **test** keys from your own test-mode account, on a local or preview build only.
- Logistics screens need `LOGISTICS_ENABLED=true` locally, an active demo provider and a mapped zone.

---

## 5. Open items owned by Joshua (don't block on them, but track them)

1. Remotion licence reply (doc 20 §0). Renders wait for it.
2. Live checks for A02 (verification email arrives) and A08 (a non-admin customer sees the Paystack checkout).
3. Rights confirmation for CapCut narration, AKAI music, the pink hamper photo and the Naturalglim photos.
4. The genuine logo files, in vector form if possible, for the project.
5. Which narrator to use: a human voice actor or a licence-confirmed voice.
6. Staff-only hosting decision for the admin videos.
7. Product fixes recommended in the knowledge base, which belong to the website chat:
   - product page wording → "Listed by an approved Fendora vendor"
   - "Fendor" spelling
   - `PAYOUT_RELEASE_HOURS` 48 → 24
   - JAM-Forte terms v2 (3-day invoice payment instead of 7)
   - prices for the three Kubwa areas
   - Videos must match whatever the app shows on the filming date.

---

## 6. Live production state seen 18 Dec 2026 (read-only check; may change)

- Logistics is on. JAM-Forte is active with manual booking. The rate card matches the signed rates but its status is "proposed". There are 0 zone mappings and 0 shipments.
- Payouts: the ledger is on and payouts are off. The release delay is 48h (the approved target is 24h). The vendor agreement is published.
- Checkout is enabled per the config. The last online payments were on 15 Dec.
- Live prices are Gift wrap ₦2,000, No packaging ₦0 and Wuse ₦5,000 (all placeholders). Three Kubwa areas have no price.
