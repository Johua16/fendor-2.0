# 17 — Fendora motion graphics design system

One visual language for all three programmes, built as reusable, data-driven components so prices, partners, wording and languages can change without re-animating. **The real app is the source of truth for every interface shot**; motion graphics frame and explain it, they never redraw it differently.

## 1. Creative idea: "The Fendora Thread"

Every lesson is told along one **orange thread** (#FE5A01) that carries a gift request through Fendora: from the customer's phone in London, across to the vendor's dashboard in Abuja, through Fendora's console, to the courier's bike and the recipient's door. The thread is the order itself. When the vendor confirms, the thread tightens and glows; when money is verified, a small lock clicks onto it; when delivery is verified, it ties into a bow on the gift box. Viewers always see **where the order is, who holds it and what happens next**.

Three recurring set-pieces:
- **The Journey Map** — four horizontal lanes (Customer · Vendor · Fendora · Delivery partner) with the thread moving between them. Used in every cross-role lesson to show *why* an action matters.
- **The Exploded Screen** — a real screenshot/recording lifts into 3D layers (header, card, button, toast) so the important element can be isolated and labelled, then snaps back into the real UI.
- **The Gift Box** — a 3D box (existing `GiftBox` component, re-textured in brand colours) that opens at the start of each programme and ties itself at the end of every lesson.

## 2. Brand tokens (film)

| Token | Value | Source / rule |
|---|---|---|
| `brand.orange` | **#FE5A01** | Founder decision: primary brand orange (logo/site) |
| `brand.orange.ui` | #fd7a49 | App accent; use only when matching UI tint |
| `bg.cream` | #fff8f6 | App background (light) |
| `ink` | #19120f | App text |
| `charcoal` | #2f2623 | App dark surfaces; admin programme base |
| `muted` | #807571 | Secondary text |
| `soft` | #fdeae3 | Soft panels |
| `programme.A` | #FE5A01 orange | Customers |
| `programme.B` | #FE5A01 on charcoal #2f2623 | Vendors |
| `programme.C` | charcoal #2f2623 with a 2 px orange rule + "STAFF ONLY" tag | Administrators |
| `state.waiting` | muted #807571 | Checking availability, awaiting payment |
| `state.go` | brand orange | Reserved, confirmed, preparing, out for delivery |
| `state.done` | ink on cream with a check | Delivered, verified |
| `state.stop` | **outline only** in ink + icon | Unavailable, cancelled, failed, held |

Rules: never use **#FB4C01** (older film sample). Never recolour the logo. Status meaning is never shown by colour alone (always icon + word) for accessibility. Dark-theme UI shots are allowed in a "night" variant of a lesson, but the film grade stays light/cream.

## 3. Typography

| Use | Typeface | Licence |
|---|---|---|
| Interface (inside screens, UI callouts that quote buttons) | **Arial** (as the app) | System font; the app's own choice |
| Chapter titles, big statements | **Instrument Serif** | SIL OFL (Google Fonts) |
| Kinetic text, labels, numbers, lower thirds | **Inter Tight** (500/600/700) | SIL OFL (Google Fonts) |
| Hand-written gift message only | **Caveat** | SIL OFL (Google Fonts) |

Load fonts through `@remotion/google-fonts` (do not commit font files). Type scale at 1920×1080: title 112/120, heading 64/72, label 36/44, caption/subtitle 44/56 (bottom-safe), UI callout 32/40. At 1080×1920 multiply by 1.15. Leave **≥ 30% spare width** in every text box for future Pidgin/Yoruba/Hausa/Igbo.

## 4. Layout

- Masters: **1920×1080** (desktop lessons) and **1080×1920** (phone-first cuts of customer and vendor lessons), 30 fps for UI recordings, 60 fps for pure motion scenes; deliver at 30 fps unless a scene needs 60.
- Title-safe 90%, action-safe 95%. **Subtitles live in the bottom 16%**; nothing important goes there.
- 12-column grid, 80 px gutters (desktop); 6-column, 48 px (vertical).
- Device frames are **generic** (rounded-rectangle phone and laptop drawn in code), never a branded device model.

## 5. Motion language

| Token | App value | Film value (30 fps / 60 fps) | Use |
|---|---|---|---|
| `fast` | 160 ms | 5 / 10 frames | taps, ticks, badge bumps |
| `base` | 260 ms | 8 / 16 frames | cards, callouts in/out |
| `slow` | 420 ms | 13 / 25 frames | screen transitions, thread moves |
| `story` | — | 0.8–1.4 s | Journey Map travel, gift box |

Easing: `cubic-bezier(0.2, 0.8, 0.2, 1)` for entries, `cubic-bezier(0.4, 0, 1, 1)` for exits, springs (damping 18, mass 0.8) only on 3D objects. The thread always moves left→right in time. Respect the app's own motions (card→product morph, fly-to-cart, heart burst) by **recording them**, not re-creating them.

## 6. Component library (Remotion, all props-driven)

| Component | Props (data, not baked in) | Used in |
|---|---|---|
| `ProgrammeBumper` | programme A/B/C, lesson id, title key | every lesson |
| `ChapterTitle` | text key, number | every lesson |
| `LowerThird` | role, name (fictional), place | intros |
| `DeviceFrame` | phone/laptop, video src, theme | all UI scenes |
| `ExplodedScreen` | screenshot, layer rects, focus layer | product page, checkout, dashboards |
| `Spotlight` + `Callout` | target rect, label key, arrow side | all UI scenes |
| `CursorPath` / `TapRipple` | keyframed points, tap times | all UI scenes |
| `JourneyMap` | lanes[], events[] (from/to lane, label, time) | cross-role lessons |
| `OrderThread` | state (one of the 13 order states the app uses), label keys | A01, A09, B08, C04 |
| `StatusRibbon` | current state; renders only real app labels | A09, C04 |
| `Clock60` | minutes (default 60, from config), label key | A05, A07, B07 |
| **`PriceCard`** | items[{labelKey, amountKobo}], promo, `demo: true` badge | A07, B12, C11 |
| `CommissionBar` | bands from config (10% ≤ ₦100,000, 3% above) | B01, B14 |
| `MoneyPath` | steps: customer payment → Fendora account → earnings → verified delivery → +24 h → payout | A08, B14, C13 |
| **`PartnerCard`** | partner name, logo (if licensed), terms JSON | B10, C14, C15 |
| `ParcelChecklist` | the 8 real task codes and labels | B10 |
| `HandoverSequence` | rider ID check, pickup photo, code/signature | A16, B10, C14 |
| `TwoKeys` | action label key | C01, C05, C07, C13 |
| `ShieldBlock` | blocked text type (phone number) | A13, B11 |
| `AbujaMap` | areas[] with demo prices | A06, C11 |
| `GiftBox3D` | colour, ribbon, open/close | bumpers, A01, B09 |
| `Watermark` | `AWAITING RELEASE` (internal review cuts) or `STAFF ONLY` | B10, B14, A16, C13–C15; all C |
| `SubtitleTrack` | SRT/VTT file | every master with subs |

**Data files** (one per lesson): `lessons/<id>/strings.en.json` (every on-screen word), `lessons/<id>/timing.json` (scene cues), `config/prices.demo.json`, `config/policy.json` (60-minute windows, commission bands, **payout 24 h**), `config/partners/<partner>.json`. Changing a price, a partner or a language means editing JSON and re-rendering, not re-animating.

## 7. Partner-agnostic logistics

All logistics lessons speak of **"Fendora's delivery partner"**. Partner specifics appear only in a 10–20 s `PartnerCard` insert generated from `config/partners/jam-forte.json` (rates are carrier rates for staff only, operating hours, booking cut-off, waiting and cancellation rules, evidence rules). Adding Gocaby or GIG Logistics = new JSON + re-render of the insert. **Customer and vendor cuts never show carrier rates** (they are not customer prices) and never imply that extra charges are passed on.

## 8. Accessibility and safety

- Captions on every master; burned-in subtitles in a separate deliverable; clean master without subtitles.
- Minimum contrast 4.5:1 for text; no flashing faster than 3 Hz; reduced-motion edit for C-programme screen-only versions is optional.
- Every price shown carries a visible **"Demo price"** tag unless it is a verified live price on the filming date.
- No real names, phone numbers, addresses, emails, payment references, bank details or dashboards from Paystack.
