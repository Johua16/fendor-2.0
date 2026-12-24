# Fendora Learning Academy — knowledge base

Evidence-based description of the Fendora platform, written to plan instructional videos for customers, vendors and administrators. Audited commit: `0cd7d51` (`codex/cloudflare-aws-pilot`, 17 Dec 2026). Start with `00_EXECUTIVE_SUMMARY.md`, then `16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md`.

> **Restricted material:** `04_ADMIN_USER_GUIDE.md`, programme C of the curriculum, `scripts/C*.md` and `screenshots/admin/` describe internal operations. Share with authorised Fendora staff only.

## Contents

| File | What it is |
|---|---|
| `00_EXECUTIVE_SUMMARY.md` | Totals, statuses, key findings, decisions needed |
| `01_COMPLETE_FEATURE_INVENTORY.md` | 103 features with status, production availability and evidence (generated) |
| `02_CUSTOMER_USER_GUIDE.md` | How customers use Fendora |
| `03_VENDOR_USER_GUIDE.md` | How vendors use Fendora |
| `04_ADMIN_USER_GUIDE.md` | How administrators operate Fendora (restricted) |
| `05_SCREEN_BY_SCREEN_DOCUMENTATION.md` | 58 screens with purpose, access, actions, states, screenshots (generated) |
| `06_END_TO_END_WORKFLOWS.md` | 20 cross-role workflows with diagrams (generated) |
| `07_ORDER_LIFECYCLE_AND_STATUS_MAP.md` | Order, payment, remedy, earning and shipment states |
| `08_BUSINESS_RULES_AND_VALIDATIONS.md` | Rules enforced by code / operational / proposed / needing confirmation |
| `09_TROUBLESHOOTING_AND_FAQ.md` | Exact messages and the resolutions the platform supports |
| `10_VIDEO_LEARNING_CURRICULUM.md` | First draft (54 lessons), superseded by 16 |
| `11_BRAND_AND_ASSET_INVENTORY.md` | Colours, type, logo, assets, motion projects, rights warnings, missing assets |
| `12_FEATURE_AVAILABILITY_AND_GAPS.md` | Flags, gaps, inconsistencies, management confirmations |
| `13_PRODUCTION_RECOMMENDATIONS.md` | Production order, filming environment, motion ideas |
| `14_EVIDENCE_AND_SOURCE_REFERENCES.md` | Methods, source map, tests, limitations |
| `15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md` | Founder decisions (18 Dec), live configuration check, JAM-Forte gaps |
| `16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md` | **Final 48-lesson curriculum**, objectives, release status, production sequence |
| `production/` | Production pack: `config/` (brand, demo prices, policy, partner terms as editable JSON), `vo/` (48 narrator recording sheets), `subtitles/` (draft SRT + VTT, ≤2 lines × 42 chars; re-time after recording). Regenerate with `tools/generator/production_assets.py` |
| `17_MOTION_DESIGN_SYSTEM.md` | Reusable motion design system ("The Fendora Thread"), tokens, components |
| `18_VFX_SFX_PRODUCTION_PLAN.md` | Pipeline, VFX, 3D, voice, music, SFX, deliverables, QA |
| `19_ASSET_AND_LICENCE_MANIFEST.md` + `asset-licence-manifest.csv` | Every asset family with licence and status |
| `20_REMOTION_LICENSING_ASSESSMENT.md` | Licence requirement and cost |
| `21_SCREENS_AND_DEMO_DATA.md` | Demo-data bible, captures still needed, screens per lesson |
| `scripts/` | Voice-over script + scene-by-scene storyboard per lesson; `strings/` on-screen text for translation |
| `video-curriculum-v2.json`, `release-readiness-matrix.csv` | Machine-readable final curriculum and readiness |
| `feature-inventory.json`, `screen-inventory.json`, `workflow-inventory.json`, `video-curriculum.json` | Machine-readable data |
| `feature-availability-matrix.csv` | One row per feature: role, area, status, production, routes, API, code, tests |
| `diagrams/` | 23 Mermaid files: W01–W20, order state machine, payment attempt states, roles and surfaces |
| `screenshots/{customer,vendor,admin}/` | 182 compressed JPEG screenshots (desktop + phone), fictional data |
| `tools/` | Generator and local demo-data scripts (see `14_…` §5) |

## Status legend

| Code | Meaning |
|---|---|
| `VERIFIED_LOCAL` | Implemented and runtime-verified on a local build with fictional data; enabled in production config |
| `LIVE_REPORTED` | Verified operational in production by earlier founder-approved live tests |
| `IMPLEMENTED` | Implemented but not runtime-verified in this audit |
| `FLAGGED_OFF` | Feature-flagged, off in production |
| `DISABLED` | Implemented but disabled |
| `PARTIAL` | Partially implemented |
| `PLACEHOLDER` | UI without behaviour |
| `NOT_IMPLEMENTED` | Planned or requested; no code |
| `CONFIRM` | Needs management/configuration confirmation |
| `IN_REVIEW` | In an open, unmerged pull request |

Only `VERIFIED_LOCAL`, `LIVE_REPORTED` and (after a check) `IMPLEMENTED` features may be presented to users as available.

## Regenerating

1. Edit `tools/generator/data_*.py` (features, screens, workflows, lessons).
2. Adjust the paths at the top of `tools/generator/build.py`, `build_v2.py` and `split_scripts.py`, then run them in that order. `build.py` rewrites the v1 JSON/CSV and files 01, 05, 06, 10; `build_v2.py` rewrites 16, `video-curriculum-v2.json` and `release-readiness-matrix.csv` from `data_curriculum_v2.py`; `split_scripts.py` rebuilds `scripts/` from `scripts_A/B/C.md`. Files 00, 02–04, 07–09, 11–15 and 17–21 are hand-written.
3. Screenshots: run a local build with fictional data (see `13_…` §3) and `tools/demo-data/shots.mjs`. Never run these scripts against production.

## Data safety

All names, emails (`@demo.fendora.test`), stores, products, orders and images are fictional. No secrets, passwords, tokens or real customer data are included.
