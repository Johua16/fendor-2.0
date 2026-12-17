# 20 — Remotion licensing assessment

Checked 18 Dec 2026 against Remotion's published licence and pricing pages. **No purchase has been made. No rendering for the academy has started.**

## 1. Facts

| Item | Finding |
|---|---|
| Installed version (founder's Mac projects) | Remotion **4.0.548** |
| Free licence covers | Individuals; **for-profit organisations with up to 3 employees**; non-profits; evaluation without commercial use (Remotion `LICENSE.md`) |
| Fendora | For-profit, **6 team members** (founder, 18 Dec) |
| Result | Fendora **does not qualify** for the free licence. A **Company License** is required for commercial production such as the Learning Academy. |
| Remotion 5.0 change | 5.0 states that contractors, freelancers and founders count towards the 4-or-more threshold, and adds formal Company License terms. Staying on 4.0.x keeps the 4.x licence, but Fendora needs a company licence under either version. |

## 2. Prices (Remotion pricing page)

| Option | Price | Fits Fendora? |
|---|---|---|
| **Remotion for Creators** | **$25 per seat per month** (one seat per person who creates videos) | **Yes**: manual production of a video library on a Mac |
| Remotion for Automators | $0.01 per render, billed per 1,000 renders, **minimum $100/month** | No: only for automated/batch video products |
| Enterprise | from $500/month | No |

## 3. Estimate

| Scenario | Seats | Monthly | 12 months |
|---|---|---|---|
| Founder's Mac only (one operator; Claude sessions run on that machine) | 1 | **$25** | **$300** |
| Founder + one in-house editor | 2 | $50 | $600 |

Recommendation: **1 Creators seat** for the founder's account, reviewed if a second person starts editing. Ask Remotion in writing (a) whether renders run by an AI assistant on the licensed seat-holder's machine are covered by that seat, and (b) whether the existing `fendora-*` commercial projects need back-licensing for the period already in production.

## 4. What can proceed without a licence

Everything in this knowledge base: curriculum, scripts, storyboards, strings files, demo data, captures of the app, asset sourcing, VO casting, music commissioning, and evaluation prototypes that are not used commercially. **Final renders of academy videos wait for the licence.**

## 5. Alternatives (if the founder prefers not to license)

Motion Canvas and Revideo are MIT-licensed code-based animation tools, but the existing `GiftBox`, `LineArt` and other Remotion components would need rebuilding, and Remotion's React/three.js workflow is already in place. At $25/month, licensing Remotion is the cheaper path.

Sources: [Remotion pricing](https://www.remotion.dev/docs/license/pricing), [Remotion LICENSE.md](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md), [Remotion 5.0 licence changes](https://www.remotion.dev/docs/license/5-0-changes).
