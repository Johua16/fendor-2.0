# 20 — Remotion licensing assessment

Checked 18 Dec 2026 against Remotion's published licence and pricing pages. **No purchase has been made. No rendering for the academy has started.**

## 0. Founder's position (18 Dec 2026, 00:30 Lagos) and open question

Joshua Dele-Matthews says he uses Remotion **in his individual capacity as a creative professional**. Fendora receives only exported MP4s. The other five team members never use Remotion, never access the project and never take part in production.

| Source | What it says | Effect |
|---|---|---|
| 4.0.548 `LICENSE.md` | Free for "an individual"; for-profit organisations need a Company License above 3 employees; "individual" is not defined; edge cases are referred to the licence FAQ | Supports a free licence for an individual, but doesn't settle it |
| FAQ, "agency making videos for a client" | If the client receives only the finished video and never has or runs the project, "Only your agency's headcount counts" | Supports Joshua's position **if** he is a genuinely independent creator |
| FAQ, "20 people, but only one uses Remotion" | Answer is "Yes", a licence is needed: eligibility depends on the **company's total headcount** | Against: Joshua is Fendora's founder, and Fendora is the commercial user |
| FAQ, contractors/freelancers | Their headcount aggregates with the company's when they operate Remotion on the company's project | Against, if Remotion treats Joshua as working on Fendora's project |
| Remotion 5.0 change (PR 3750) | Founders, contractors and freelancers count towards the threshold | Shows the direction of Remotion's terms; doesn't bind 4.x |

**Conclusion:** qualification for the free licence **cannot be confirmed** from the published terms. The founder-of-the-beneficiary position is the ambiguity. **Action:** Joshua asks Remotion in writing (contact page or hi@remotion.dev) and files the reply in `asset-licence-manifest.csv`. If the free licence is refused, the paid answer is **one Creators seat ($25/month)** for Joshua alone; the other five need no seat, and AI agents need no seat. No Automators licence is needed for manually started renders, but because the FAQ's automation definition mentions `npx remotion render`, include that point in the same question. **Until the answer arrives: source code only, no rendering.**

Proposed question:

> I'm the founder of a 6-person company. I personally create instructional videos with Remotion 4.0.548 on my own machine, in my individual capacity. The company receives only exported MP4s; no other staff member has the project or runs Remotion. Renders are started manually by me (Studio or CLI, sometimes with an AI coding assistant). Do I qualify for the Free License, or do I need one Creators seat? Is an Automators licence needed for manually started CLI renders?

## 1. Facts

| Item | Finding |
|---|---|
| Installed version (founder's Mac projects) | Remotion **4.0.548** |
| Free licence covers | Individuals; **for-profit organisations with up to 3 employees**; non-profits; evaluation without commercial use (Remotion `LICENSE.md`) |
| Fendora | For-profit, **6 team members** (founder, 18 Dec) |
| Result | Fendora as a company **does not qualify**. Whether Joshua can use the free licence as an **individual** producing MP4s for Fendora is **unresolved**: see §0. |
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
