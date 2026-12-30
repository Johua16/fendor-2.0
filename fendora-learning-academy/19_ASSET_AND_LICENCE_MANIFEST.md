# 19 — Asset and licence manifest

The full manifest is `asset-licence-manifest.csv` (one row per asset family; add a row per downloaded file when production starts). **Rule: nothing goes into a published video unless its row says `approved`.**

Status meanings: **approved** (rights documented) · **review-only** (may be viewed internally, never published) · **blocked** (must not be used) · **to create / to source** (planned) · **review** (needs a check before use).

| Asset | Licence | Status | Action |
|---|---|---|---|
| Fendora logo (logo.svg, #FE5A01) | Fendora-owned | **approved** | — |
| App icons (192/512/maskable/apple) | Fendora-owned | **approved** | — |
| App UI icons (Lucide-style inline SVG) | ISC (Lucide) | **approved** | — |
| Home hero photos (3 WebP) | Unknown (described as free-to-use when added 30 Nov) | **review-only** | Founder: record source URL + licence for each |
| Social share image | Unknown | **review-only** | Founder: confirm origin |
| Onboarding ribbon images (2 PNG) | Unknown | **review-only** | Founder: confirm origin |
| App interface captures (demo data) | Fendora-owned | **approved** | — |
| Vendor product photos on the live site | Vendor-owned | **blocked** | Written vendor permission per photo |
| Demo product images (audit placeholders) | Fendora-owned | **approved (placeholder)** | Replace with owned photography for hero shots |
| Owned demo product photography | Fendora-owned (work-for-hire) | **to create** | Founder approval of budget |
| Existing CapCut narration | CapCut terms unverified | **review-only** | Founder decision 18 Dec |
| AKAI music | Unlicensed | **blocked** | Founder decision 18 Dec |
| Pink hamper photo | Ownership unconfirmed | **review-only** | Founder decision 18 Dec |
| Naturalglim vendor photos | Vendor-owned; permission unconfirmed | **review-only** | Founder decision 18 Dec |
| Synthesised SFX (existing) | Fendora-made | **approved** | — |
| GiftBox / LineArt components | Fendora-owned code; three.js MIT | **approved (code)** | — |
| Natural Earth world map | Public domain | **approved** | — |
| Abuja area map | ODbL | **to create** | — |
| Instrument Serif, Inter Tight, Caveat | SIL OFL 1.1 | **approved** | — |
| Arial | System font licence | **approved** | — |
| Fontshare fonts (optional) | ITF Free Font License | **optional** | Check video use on fontshare.com before use |
| HDRIs and textures | CC0 | **approved (per file, log URL)** | — |
| 3D models (bike, parcel, roses) | CC0 or CC-BY only; check each | **to source** | Log each URL + licence |
| Stock photo/video b-roll | Unsplash/Pexels/Pixabay licences | **to source** | Avoid identifiable people without releases, logos, brands |
| Music bed (interim) | Pixabay Content License / Mixkit Free License | **to source** | Avoid Content ID shield tracks; not Mixkit Restricted |
| Fendora theme (commissioned) | Buy-out contract | **to create** | Founder approval of budget |
| SFX (bike, door, ambience) | CC0 | **to source** | Avoid CC-BY-NC entirely |
| Narration (final) | Written commercial release | **to create** | Founder approval of budget/choice |
| Paystack name and checkout screen | Paystack trademark/brand terms | **review** | Check Paystack brand guidelines; show test mode only |
| JAM-Forte name/logo | Partner trademark | **review** | Ask JAM-Forte for logo permission |
| Remotion | Remotion License (company licence needed for 6 people) | **blocked until licensed** | Founder decision on licence |

## Licence notes checked on 18 Dec 2026

- **Pixabay** (images, video, music, SFX): commercial use inside a larger creative work; no attribution required; no redistribution of unaltered files; some music is registered with YouTube Content ID (shield icon) and can trigger claims even when licensed, so avoid those tracks for YouTube.
- **Mixkit**: "Free License" items allow commercial use including ads and YouTube; "Restricted License" items are personal/non-commercial only. Use Free License items only, and record which licence each item carried.
- **Fontshare** (ITF Free Font License): commercial and digital use allowed, no attribution; no editing or redistribution. Video use is not stated explicitly, so prefer the Google Fonts (OFL) choices.
- **Google Fonts** chosen typefaces: SIL Open Font License; free for video.
- **Poly Haven / ambientCG**: CC0.
- **Freesound**: licence per sound; use CC0 only (CC-BY needs credits; never CC-BY-NC).
- **Unsplash / Pexels**: free commercial use inside a larger work; people and brands in photos may need releases.
- **Sketchfab / CGTrader / Soundly / BOOM Library**: per-item or paid licences; nothing bought without approval.

Sources: [Pixabay FAQ](https://pixabay.com/service/faq/), [Mixkit licence information](https://mixkit.co/llm-info/), [Fontshare licence summary](https://licenseorg.com/guide/fonts/fontshare). Licences change: re-check on the day each asset is downloaded and keep a screenshot/PDF of the licence page in the asset folder.