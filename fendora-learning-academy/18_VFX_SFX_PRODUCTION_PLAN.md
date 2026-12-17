# 18 — Motion graphics, VFX and sound production plan

Companion to `17_MOTION_DESIGN_SYSTEM.md`. **No rendering starts until the Remotion licence question is settled** (`20_REMOTION_LICENSING_ASSESSMENT.md`).

## 1. Pipeline

| Step | Tool | Output | Notes |
|---|---|---|---|
| 1. Script lock | `scripts/<id>.md` | approved VO + on-screen strings | Founder/ops sign-off for accuracy |
| 2. Demo environment | local or preview build, fictional data (`21_…` §1) | clean app state per scene | Never production; Paystack **test mode** only |
| 3. Interface capture | Playwright scripted runs (`tools/demo-data/`) at 1440×900 @2× and 390×844 @3×, 30 fps video + PNG stills | `captures/<id>/<scene>.mp4/png` | Scripted so re-capture after a UI change is one command |
| 4. Scratch VO | approved TTS or a temp read | timing | Only to lock timing |
| 5. Animatic | Remotion with grey boxes + scratch VO | `animatic.mp4` | Review gate 1 |
| 6. Final VO | professional voice (see §4) | 48 kHz/24-bit WAV per scene | Review gate 2 |
| 7. Motion build | Remotion components (`17_…` §6), `@remotion/three` for 3D | compositions per lesson | Data-driven strings/prices |
| 8. Sound design + mix | DAW (Reaper/Audacity/Logic) | stems: VO, music, SFX | Loudness §5 |
| 9. Render | Remotion locally on the founder's Mac | masters §6 | Licence required first |
| 10. QA | checklist §7 | sign-off | Accuracy, privacy, accessibility |

## 2. Signature VFX (per programme)

| Effect | How | Lessons |
|---|---|---|
| **Thread travel**: the order flies as an orange ribbon between devices across a stylised globe (London → Abuja) | three.js line with tapered tube geometry + bloom (`@react-three/postprocessing`, MIT) | A01, A05, B01 |
| **Exploded screen**: real capture separates into 3–5 depth layers, focus layer glows | layered `<Img>` planes in 3D, depth-of-field blur on others | A04, A07, B05, C04 |
| **Confirmation pulse**: vendor taps *Confirm availability*; a pulse runs back along the thread to the customer's phone, which updates live | JourneyMap + recorded app update | A05, B07 |
| **Lock-on**: on payment verification a small padlock snaps onto the thread; "Fendora checks with Paystack" | 2D icon + short particle burst | A08, C05 |
| **Gift build**: bouquet/cake assembles, wraps, message card writes itself (Caveat), box ties | 3D GiftBox + 2D paper textures (ambientCG CC0) | A05, B09 |
| **Clock rings**: 60-minute ring drains around the request card | SVG arc | A05, A07, B07 |
| **Hand-over**: rider ID card flips, camera shutter flash, code digits drop into place | 2D + light 3D | A16, B10, C14 |
| **Two keys**: two key icons must turn together before an action unlocks | 2D | C01, C05, C07, C13 |
| **Shield**: a typed phone number shatters into dots on a glass shield | 2D particles | A13, B11 |
| **Money path**: coins never shown (avoids "cash" or "escrow" ideas). Use a ledger line that fills step by step: payment received → earning recorded → delivery verified → 24 h → payout | 2D | B14, C13 |
| **Abuja map**: delivery areas light up; demo price chips pop in | SVG from OpenStreetMap data (ODbL attribution) | A06, C11 |

Keep VFX in service of understanding: every effect must answer "what just happened and what happens next". Cap any single effect at ~2.5 s.

## 3. 3D assets

| Asset | Source | Licence |
|---|---|---|
| Gift box | existing `GiftBox` component in the founder's Remotion project (code written for Fendora) | Fendora-owned code; three.js MIT |
| Generic phone / laptop | built in code (rounded boxes + screen plane) | Fendora-owned |
| Delivery bike, parcel, ribbon, roses | model ourselves, or Poly Haven / Sketchfab **CC0 or CC-BY** only (record author for CC-BY) | Check each model page |
| HDRI lighting | Poly Haven | CC0 |
| Textures (paper, kraft, fabric, wood) | ambientCG / Poly Haven | CC0 |

Paid marketplaces (CGTrader, paid Sketchfab models, BOOM Library, Soundly) are **not purchased** without founder approval.

## 4. Voice-over

- **Approved direction:** natural, warm, unhurried English with a Nigerian voice, ~145 words per minute, smiling but not salesy. Customer and vendor programmes: one voice (female or male); admin programme: a second, calmer voice.
- **Options**, in order of recommendation:
  1. **Contracted human voice talent** (Nigerian, commercial buy-out in writing, including future re-records and translations of pick-ups). Best quality; needs a written release.
  2. **CapCut text-to-speech** only after confirming CapCut's current commercial-use terms for the account type in writing; the *existing* CapCut narration stays review-only.
  3. Another TTS with an explicit commercial licence (keep the licence PDF in the manifest).
- Record per scene (file per `scene id`) so a UI change only needs one line re-recorded.
- Pronunciation sheet: Fendora (fen-DOR-ah), Abuja (ah-BOO-jah), Wuse (WOO-seh), Maitama (my-TAH-mah), Paystack (PAY-stack), naira.

## 5. Music and sound

**Music**
- Preferred: commission a short **Fendora theme** (one 60–90 s piece + 3 stems: warm, focused, celebratory) with full buy-out. Every lesson uses the same family.
- Interim/free: Pixabay Music (commercial use in larger works, no attribution required; avoid tracks marked with the Content ID shield for YouTube) or Mixkit **Free License** tracks (not "Restricted"). Log every track in the manifest with its download URL and date.
- ⛔ AKAI tracks: review-only, never in a deliverable.

**SFX palette** (small, consistent, mostly made in-house)
| Sound | Source |
|---|---|
| UI tap / toggle / toast | synthesised in-house (as in `fendora-beyond-borders`) |
| Thread whoosh (short, airy) | synthesised |
| Confirmation chime (2 notes, rising) | synthesised; same pitch set across all lessons |
| Lock click (payment verified) | Foley recorded in-house |
| Paper/ribbon/box | Foley recorded in-house (gift wrap, tissue) |
| Bike pass-by / door knock / Abuja ambience | Freesound **CC0 only** (or record) |
| Error / blocked (soft, never alarming) | synthesised |

**Mix and loudness**
- Dialogue is king: VO −16 to −14 LUFS short-term, music ducked 10–14 dB under VO, SFX never over VO.
- Delivery: **−14 LUFS integrated, −1 dBTP** (web/YouTube/portal), stereo 48 kHz. Keep stems.

## 6. Deliverables per lesson

| File | Spec |
|---|---|
| Clean master (no subtitles) | 1920×1080 (and 1080×1920 where listed), H.264 high profile 16–20 Mb/s + ProRes 422 HQ archive |
| Subtitled master | same, English subtitles burned in (Inter Tight 44 px, cream on 70% ink box) |
| Subtitles | `<id>.en.srt` and `<id>.en.vtt`, ≤ 42 characters per line, ≤ 2 lines, ≥ 1.2 s per cue |
| Thumbnails | 1280×720 + 1080×1350 |
| Strings | `strings.en.json` (source for translations) |
| Audio stems | VO, music, SFX (WAV) |

## 7. QA checklist (every lesson)

1. Every step matches the current app at the filming commit (labels, order, availability).
2. Feature status is "Ready" in `release-readiness-matrix.csv`; awaiting-release lessons carry the **AWAITING RELEASE** watermark on review cuts and are not published.
3. No real person, address, phone, email, order/payment reference, bank detail or Paystack dashboard.
4. Every price labelled demo or verified on the filming date.
5. No "reviewed before publication", "escrow", "guaranteed delivery time", "48 hours" (payouts), Flutterwave/PayPal/bank-transfer checkout.
6. Logistics: partner-neutral wording; no carrier rates in customer/vendor cuts; no pass-through of extra charges.
7. Admin lessons: STAFF ONLY tag; irreversible actions flagged on screen.
8. Captions accurate; loudness within target; contrast ≥ 4.5:1.
9. Every asset in the lesson is in `asset-licence-manifest.csv` with status **approved**.


## Production pack

Recording sheets, draft subtitles and editable config live in `production/` (see its folders' READMEs). Draft subtitle timings come from script timecodes and must be re-timed to the recorded narration.
