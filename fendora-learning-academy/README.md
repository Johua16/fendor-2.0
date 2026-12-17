# Fendora Learning Academy — knowledge base

Evidence-based description of the Fendora platform, written to plan instructional videos for customers, vendors and administrators. Audited commit: `0cd7d51` (`codex/cloudflare-aws-pilot`, 17 Dec 2026). Start with `00_EXECUTIVE_SUMMARY.md`.

> **Restricted material:** `04_ADMIN_USER_GUIDE.md`, programme C of the curriculum and `screenshots/admin/` describe internal operations. Share with authorised Fendora staff only.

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
| `10_VIDEO_LEARNING_CURRICULUM.md` | 54 lessons in programmes A, B, C (generated) |
| `11_BRAND_AND_ASSET_INVENTORY.md` | Colours, type, logo, assets, motion projects, rights warnings, missing assets |
| `12_FEATURE_AVAILABILITY_AND_GAPS.md` | Flags, gaps, inconsistencies, management confirmations |
| `13_PRODUCTION_RECOMMENDATIONS.md` | Production order, filming environment, motion ideas |
| `14_EVIDENCE_AND_SOURCE_REFERENCES.md` | Methods, source map, tests, limitations |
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
2. Adjust the two paths at the top of `tools/generator/build.py`, then run `python3 build.py`. It rewrites the JSON, CSV and files 01, 05, 06 and 10. Files 00, 02–04, 07–09 and 11–14 are hand-written.
3. Screenshots: run a local build with fictional data (see `13_…` §3) and `tools/demo-data/shots.mjs`. Never run these scripts against production.

## Data safety

All names, emails (`@demo.fendora.test`), stores, products, orders and images are fictional. No secrets, passwords, tokens or real customer data are included.
