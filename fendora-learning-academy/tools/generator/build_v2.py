import json, csv, sys, collections
sys.path.insert(0, '/home/user/seed')
from data_curriculum_v2 import L, READY, CHECK, AWAIT
OUT = '/home/user/fendor-2.0/fendora-learning-academy'
meta = {'version': 2, 'date': '2026-12-18', 'audited_commit': '0cd7d51', 'live_check': '2026-12-18 (see 15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md)',
        'supersedes': 'video-curriculum.json (v1, 54 lessons)', 'language': 'English (translation-ready)'}
json.dump({'meta': meta, 'lessons': L}, open(f'{OUT}/video-curriculum-v2.json', 'w'), ensure_ascii=False, indent=1)

with open(f'{OUT}/release-readiness-matrix.csv', 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['lesson', 'programme', 'title', 'minutes', 'release_status', 'production_wave', 'features', 'screens', 'blockers', 'cross_role', 'replaces_v1'])
    for x in L:
        w.writerow([x['id'], x['programme'], x['title'], x['duration_minutes'], x['release_status'], x['production_wave'], x['features'], x['screens'], x['blockers'], 'yes' if x['cross_role'] else '', x['replaces']])

by = collections.defaultdict(list)
for x in L: by[x['id'][0]].append(x)
md = ['# 16 — Final curriculum and release readiness', '',
      'Version 2 (18 Dec 2026), replacing the 54-lesson draft in `10_VIDEO_LEARNING_CURRICULUM.md`. Built from the audit (commit `0cd7d51`), the live check and the founder\'s decisions in `15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md`. Machine-readable: `video-curriculum-v2.json`, `release-readiness-matrix.csv`. Scripts and storyboards: `scripts/`.', '',
      '## Release status', '',
      f'- **{READY}**: the feature is verified and on in production. Script, storyboard and filming can go ahead.',
      f'- **{CHECK}**: on in production, but one live check is needed before filming (listed per lesson).',
      f'- **{AWAIT}**: prepare everything now; do **not** publish until the feature is operational and verified live.', '',
      '## Totals', '', '| Programme | Lessons | Runtime | Ready | Ready after check | Awaiting release |', '|---|---|---|---|---|---|']
for p in 'ABC':
    xs = by[p]; c = collections.Counter(x['release_status'] for x in xs)
    md.append(f"| {xs[0]['programme']} | {len(xs)} | {sum(x['duration_minutes'] for x in xs):g} min | {c[READY]} | {c[CHECK]} | {c[AWAIT]} |")
c = collections.Counter(x['release_status'] for x in L)
md.append(f"| **Total** | **{len(L)}** | **{sum(x['duration_minutes'] for x in L):g} min** | {c[READY]} | {c[CHECK]} | {c[AWAIT]} |")
md += ['', 'The draft had 54 lessons. Overlaps were merged (e.g. welcome + overview, workspace + settings, troubleshooting + FAQ, payments + exceptions) and three lessons were added for logistics handover (A16, B10, C15) because the founder asked for parcel preparation, pickup and handover to be taught. Six lessons are **awaiting release** (A16, B10, B14, C13, C14, C15): two more than the four in the draft, for the same reason.', '',
       '## Production sequence', '',
       '| Wave | Purpose | Lessons |', '|---|---|---|']
for wv, purpose in [(1, 'The first gift delivered, end to end, from all three sides'), (2, 'When things go wrong, and support'), (3, 'Growth, polish and reference'), (4, 'Awaiting release: prepare now, publish after live verification')]:
    md.append(f"| {wv} | {purpose} | {', '.join(x['id'] for x in L if x['production_wave'] == wv)} |")
md += ['', 'Inside wave 1, film in story order: A01 → B01 → C01 → A05 → B07 → A06 → A07 → A08 → C05 → B08 → A09 → C04 → B02 → B05 → A02. The same demo order (Ngozi → Bloom & Bow → Mama Ifeoma) runs through every wave-1 lesson so cross-role scenes reuse one set of captures.', '',
       '**Before any filming:** fix nothing in production for the video project, but agree with engineering that the product-page wording "Verified listing: reviewed before publication" and the "Fendor" spellings will be corrected, or crop them out. See `12_FEATURE_AVAILABILITY_AND_GAPS.md` §5.', '']
for p in 'ABC':
    xs = by[p]
    md += [f"## {xs[0]['programme']}", '', f"Audience: {xs[0]['audience']}." + (' **Restricted: staff-only hosting.**' if p == 'C' else ''), '']
    md += ['| # | Lesson | Min | Release | Wave | Cross-role |', '|---|---|---|---|---|---|']
    for x in xs:
        md.append(f"| {x['id']} | {x['title']} | {x['duration_minutes']:g} | {x['release_status']} | {x['production_wave']} | {'yes' if x['cross_role'] else ''} |")
    md.append('')
    for x in xs:
        md += [f"### {x['id']} · {x['title']}",
               f"- **Objective:** {x['objective']}",
               '- **By the end, the viewer can:** ' + '; '.join(x['outcomes']) + '.',
               f"- **Prerequisites:** {x['prerequisites']} · **Features:** {x['features']} · **Screens:** `{x['screens']}`",
               f"- **Demo data:** {x['demo_data']}",
               f"- **Release:** {x['release_status']}" + (f" — {x['blockers']}" if x['blockers'] else '') + f" · **Replaces v1:** {x['replaces']} · **Script:** [`scripts/{x['id']}.md`](scripts/{x['id']}.md)", '']
open(f'{OUT}/16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md', 'w').write('\n'.join(md))
print(len(L), dict(c), sum(x['duration_minutes'] for x in L))
