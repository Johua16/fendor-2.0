# Fendora legal and governance documents: where each one lives

Source: *Fendora Legal, Trust & Governance Framework, Draft Review Pack v0.9* (14 Dec 2026, 38 pages),
supplied by the founder. Every document in it is a **draft**: not approved, published or executed.
Nothing below is live on fendoraworld.com until the founder approves it.

| # | Document | Audience | Where it is in this repo | Live? |
|---|----------|----------|--------------------------|-------|
| 00 | Read Me, policy register and open decisions | Founder/board | This file; open decisions listed in the PR and in `apps/web/src/lib/legal/vendor-agreement-draft.ts` | n/a |
| 01 | Customer Terms of Service | Public | `apps/web/src/lib/legal/public-policies-dec-2026.ts` (`terms`) → `/policies/terms` | No: 7 Nov 2026 terms stay live |
| 02 | Privacy Policy | Public | same file (`privacy`) → `/policies/privacy` | No |
| 03 | Vendor Marketplace Agreement & Commission Schedule | Vendors | Public page: same file (`vendors`) → `/policies/vendor-agreement`. Accept-and-sign text: `vendor-marketplace-agreement-v1-DRAFT.md` / `vendor-agreement-draft.ts` | No |
| 04 | Returns, Refunds & Complaints Policy | Public | same file (`refunds`) → `/policies/refunds` | No |
| 05 | Logistics Partner Standards & Data-Sharing Addendum | Couriers | Not in the website: a contract template to negotiate with JAM-Forte and others | n/a |
| 06 | Corporate Governance Charter | Board | Not in the website (internal; adopt by board resolution) | n/a |
| 07 | Financial Controls, Vendor Settlement & Anti-Fraud | Finance | Already reflected in the payouts build (PR #94): maker/checker approval, verified bank accounts, no "paid" without a bank reference, logged reversals | Code live, payouts switched off |
| 08 | Internal Data Protection, Security & Retention | Engineering | Not in the website (internal) | n/a |
| 09 | Shareholder, Investor Relations & Capital Raising | Board | Not in the website (internal) | n/a |
| 10 | Code of Conduct, People, Third Parties & IP | Team | Not in the website (internal) | n/a |
| 11 | Vendor Clickwrap Acceptance & Evidence Specification | Engineering | Implemented: Settings → Getting paid (fee summary, unticked box, exact wording stored, version + SHA-256, downloadable copy and receipt); migration 028 | Code ready, agreement not published |
| 12 | Contracting, Procurement, Risk & Continuity | Management | Not in the website (internal) | n/a |

The founder's message also mentioned `14_CLAUDE_CODE_HANDOFF_INSTRUCTIONS.md` (in a `NEW DECISION`
folder) and a "latest vendor payout addendum". Neither was in the PDF received on 14 Dec 2026.

## Founder decisions, 16 Dec 2026

Commission jump at ₦100,000 kept; 10% for products below ₦1,000 (schedule version 2, migration 030);
Schedule 2 settlement terms approved; vendor disputes handled by the support team and settled on the
CEO's authority; go ahead before tax advice and counsel review (both still to come). The privacy
policy's provider list, retention periods and cookie statement were filled in from the live setup.

## Publishing, once approved

1. Customer policies: set the effective date in `POLICY_SETS['dec-2026']` and
   `PUBLISHED_POLICY_SET = 'dec-2026'` in `apps/web/src/lib/legal/policy-versions.ts`, then deploy.
   `apps/web/test/policies.test.ts` refuses the switch while any reviewer note remains.
2. Vendor agreement: apply migration 030, deploy, then publish from Admin → Vendor payouts → Agreement
   (a payout approver types `PUBLISH VERSION 1` and a reference such as "Founder approved 16 Dec 2026;
   counsel review pending").
3. Retention periods in the privacy policy are promises: nothing deletes old records automatically yet
   apart from the logistics evidence purge tool, so deletions after each period are done by hand until
   an automatic clean-up is built.
