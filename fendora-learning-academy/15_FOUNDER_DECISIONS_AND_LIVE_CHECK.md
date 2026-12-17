# 15 — Founder decisions (18 Dec 2026) and live configuration check

This file records the founder's production decisions and what was checked on the live site. **Where an earlier file disagrees with this one, this one wins.**

## Part 1. Live configuration check (read-only, 18 Dec 2026 ≈ 00:10 Lagos)

Method: the founder's signed-in admin session in Chrome on `fendoraworld.com`, using only read (GET) requests and the admin pricing page. **Nothing was changed.** Money balances and personal data were seen in passing and are deliberately not recorded here.

| Item | Live result | Evidence | What it means for videos |
|---|---|---|---|
| Logistics switch (`LOGISTICS_ENABLED`) | **On** | `GET /api/logistics/status` → `{"enabled":true}` | Vendors see **Parcel checklist** and **Delivery pickup area**; admins see **Logistics control centre** |
| JAM-Forte provider | **Active**, booking mode **manual** | `GET /api/admin/logistics/providers` | Bookings are made by staff (WhatsApp group / JAM-Forte app), not by API |
| JAM-Forte rate card v1 | Zones 1A ₦1,700 · 1B ₦3,000 · 2 ₦4,000 · 3 ₦6,000 · 4 ₦7,000 — match the signed carrier rates. Contract status in the system: **proposed** | same | Mark contract status as agreed in admin (founder/ops step) |
| JAM-Forte terms in the system | 13 terms, all still **proposed** (v1) | same | Several differ from the signed agreement — see Part 3 |
| Zone-area mapping (Fendora delivery areas → JAM-Forte zones) | **0 mapped** | `GET /api/admin/logistics/providers/jam-forte/zone-areas` | Logistics quotes cannot be worked out automatically yet |
| Fendora's own delivery provider | Inactive | same | — |
| Shipments | **0** in every bucket | `GET /api/admin/logistics/shipments` | No live end-to-end shipment yet: logistics lessons stay **awaiting release** |
| Checkout gate (`LOGISTICS_CHECKOUT_GATE`) | **Not visible** from the admin screens | — | Needs a check with the person holding Cloudflare access |
| Earnings ledger (`PAYOUT_LEDGER_ENABLED`) | **On** | `GET /api/admin/payouts/overview` flags | Vendors see the new **Payments & Revenue** page and **Getting paid** setup |
| Paying vendors (`PAYOUTS_ENABLED`) | **Off** | same | Payout lessons stay **awaiting release** |
| Provider delayed-payout arrangement confirmed | **No** | same (`arrangementApproved:false`) | Matches founder note: not independently confirmed |
| Automated transfers | Off; payout method **manual bank transfer** | same | — |
| Four-eyes rule | On | same | — |
| Payout approver configured | Yes | same | — |
| Payout release window (`PAYOUT_RELEASE_HOURS`) | **48 hours** | same | **Conflicts with the approved 24-hour target.** Videos must not show 48 h; the setting needs changing before payout lessons are released |
| Vendor agreement | **Published** | same (`agreementPublished:true`) | Vendors can accept it in Settings → Getting paid |
| Public checkout (`PUBLIC_CHECKOUT_ENABLED`) | **Very likely on, not directly proven** | Release config `wrangler.jsonc` sets `true` for production; the last online payments in the admin activity feed were on 15 Dec (the founder's live ₦5,200 test); no change to the setting since in the code history. The flag itself is not shown on any admin screen. | **Before filming payment lessons, do one live check**: sign in as a non-admin customer, open checkout on a confirmed order and confirm the Paystack button is offered (do not pay) |
| Packaging prices (live) | Gift wrap ₦2,000 · No packaging ₦0 | `/admin/pricing` | Treated as **placeholders** by founder decision |
| Delivery areas (live) | Wuse, Abuja FCT ₦5,000. Three more areas exist (labelled "phase 2/3/4 · kubwa, abuja") with **no price set** | `/admin/pricing` | A customer who picks an unpriced area cannot get a total. Videos use the "Wuse" demo area only |
| Live products | 62 | admin activity summary | — |
| Health / readiness | `running` / `ready` | `/api/health`, `/api/ready` | — |

## Part 2. Founder decisions (verbatim intent, summarised)

1. **Logistics.** Verify the deployed configuration (done above). Teach vendor parcel preparation, pickup coordination and handover. Prepare lessons on unfinished logistics, but publish only when operational and verified.
2. **JAM-Forte.** Contract concluded (countersigned 16 Dec 2026; onboarding from 17 Dec). Carrier rates 1A ₦1,700, 1B ₦3,000, 2 ₦4,000, 3 ₦6,000, 4 ₦7,000 are **carrier rates, not customer prices**. Terms: non-exclusive; direct vendor-to-recipient trips; each booking needs acceptance and rate confirmation; parcels packed and ready before pickup; rider identity and pickup evidence recorded; authorised handover with proof of delivery; max 25 kg; max declared value ₦100,000 (more needs express written acceptance, possibly extra charges/insurance); Monday–Saturday 8 am–6 pm with a 5 pm booking cut-off; 15 minutes' free waiting then ₦500 per extra 10 minutes; 50% of the fee if cancelled after rider dispatch; daily invoices, undisputed ones paid within 3 calendar days; incident claims within 48 hours, incident reports within 7 business days where practicable. Pickup origins, zone boundaries and an API are **unconfirmed**. Booking channels: designated WhatsApp group and JAM-Forte's app. Extra charges are invoiced to Fendora; **no pass-through to customers or vendors may be taught**. No guaranteed delivery times or unlimited compensation. Gocaby and GIG Logistics are in development: **the logistics teaching must be partner-agnostic.**
3. **Payouts.** Approved target: **vendor payout due 24 hours after verified delivery** (never teach 48 h). Workflow: request → vendor confirms → customer pays → vendor prepares → logistics collects → delivery completed → Fendora verifies delivery → payout due 24 h later. Subject to implementation, provider compliance and the agreement. Paystack has approved the business account for receiving payments. **Never call it escrow.** Automated delayed payouts are not confirmed. Prepare payout lessons now; publish only when the full workflow is verified. Teach the difference between customer payment, vendor earnings, platform commission, verified delivery, pending settlement, payout eligibility and completed payout, using only statuses that exist.
4. **Payment methods.** Paystack is the reference provider. Verify checkout is on before calling the payment workflow operational. No Flutterwave, PayPal or separate bank-transfer integration until verified. Distinguish payment options inside Paystack (as Paystack presents them) from other providers.
5. **Prices.** Wuse ₦5,000 / No packaging ₦0 / Gift wrap ₦2,000 are placeholders. Use clearly labelled demo values or verified prices; explain that costs depend on the request and options; build price graphics as editable components.
6. **Listings.** Vendors publish directly. Never use "Verified listing: reviewed before publication". Distinguish an *approved vendor* from a *reviewed listing*. Approved wording: **"Listed by an approved Fendora vendor."** Teach accurate titles, descriptions, prices, photos, availability, categories and personalisation. Product-page wording goes on the improvement list; the app is not changed by this project.
7. **Brand.** Primary orange **#FE5A01**. Real Fendora logo. Real app typography, colours and structure for interface shots. Free choice of premium film typography for motion graphics.
8. **Rights.** CapCut narration, AKAI music, pink hamper photo and Naturalglim photos are **review-only** until rights are documented. Replace where needed; keep a licence manifest.
9. **Admin videos.** Private, staff-only; preferred long-term home is an authenticated internal portal with role-based access. Fictional data only. Explain privileged and irreversible steps. Do not deploy a portal or change infrastructure without separate approval.
10. **Language.** English only first. Each video: clear narration, accurate English subtitles, clean subtitle-free master, separate SRT/VTT. Simple natural language for Nigerian customers and vendors. Structure for later Pidgin, Yoruba, Hausa and Igbo.
11. **Unfinished features.** Prepare now (scripts, storyboards, screens, animation assets, scenarios, requirements), mark **awaiting release**, publish only when operational.
12. **Remotion.** Fendora has **six team members**. Verify licence terms, report requirement and cost, no purchases. See `20_REMOTION_LICENSING_ASSESSMENT.md`.

## Part 3. Gaps between the signed JAM-Forte terms and the live system

These are **product/operations recommendations**; this project changes nothing.

| Signed term | Live system (terms v1, "proposed") | Action needed (by Fendora ops/engineering) |
|---|---|---|
| Undisputed invoices paid within **3 calendar days** | `paymentTermDays` = **7** | Publish terms v2 with 3 days |
| Max weight 25 kg | 25,000 g | Mark agreed |
| Max declared value ₦100,000; more needs written acceptance | ₦100,000 limit; high-value approval exists | Mark agreed |
| Waiting: 15 min free, ₦500 per extra 10 min | 15 / 10 / ₦500; rounding "up" not agreed | Confirm rounding, mark agreed |
| Cancellation after dispatch: 50% | 5,000 bps (50%) | Mark agreed |
| Operating hours Mon–Sat 8–6, booking cut-off 5 pm | **Not modelled** | Add as a term or an ops rule; teach as an operational rule only |
| Incident claims within 48 h; report within 7 business days | **Not modelled** (incidents exist, no deadline) | Add or keep as an ops rule |
| Rider ID + pickup evidence; authorised handover + proof | Modelled (rider name/phone/ID required; evidence uploads; 6-digit code or signature or approved exception) | — |
| Fallback compensation | ₦20,000 (proposed) | Not in the founder's summary: confirm or remove |
| Parcel dimensions | 20 × 18 × 23 in (proposed) | Not in the founder's summary: confirm or remove |
| Evidence retention | 6 months (proposed) | Confirm against the agreement / data policy |
| Zone boundaries & pickup origins | 0 area mappings | Map Fendora delivery areas to zones once boundaries are confirmed |
| Rate card contract status | "proposed" | Mark agreed |
| Payout release window | `PAYOUT_RELEASE_HOURS` = 48 | Set to 24 (needs founder approval for a production setting change) |
