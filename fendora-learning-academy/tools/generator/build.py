import json, csv, os, glob, sys, re
sys.path.insert(0, '/home/user/seed')
from data_features import F
from data_screens import SCREENS
from data_workflows import W
from data_curriculum import L
OUT = '/home/user/fendor-2.0/fendora-learning-academy'
META = {'audited_repository': 'Johua16/fendor-2.0', 'audited_branch': 'codex/cloudflare-aws-pilot', 'audited_commit': '0cd7d518853473b3d04f5c85bcd7e2c773441f7c', 'audit_date': '2026-12-17', 'environment': 'Local Next.js dev server + PostgreSQL 16 with fictional demo data; no production access'}
os.makedirs(OUT, exist_ok=True)
STATUS = {'VERIFIED_LOCAL': 'Implemented — runtime-verified locally (fictional data)', 'LIVE_REPORTED': 'Implemented — production use reported in project records', 'IMPLEMENTED': 'Implemented — not runtime-verified in this audit', 'FLAGGED_OFF': 'Feature-flagged — off / unconfirmed in production', 'DISABLED': 'Implemented but disabled', 'PARTIAL': 'Partially implemented', 'PLACEHOLDER': 'Placeholder / does nothing', 'IN_REVIEW': 'In an open pull request (not merged)', 'NOT_IMPLEMENTED': 'Not implemented', 'CONFIRM': 'Requires management confirmation'}
# captured page data
pages = {}
for fn in glob.glob('/home/user/seed/pages-*.json'):
    for p in json.load(open(fn)):
        pages[p['name']] = p
shotdir = '/home/user/shots'
def shots_for(names):
    out = []
    for n in names:
        for role in ['customer', 'vendor', 'admin']:
            for mode in ['desktop', 'phone']:
                fn = f'{shotdir}/{role}/{n}-{mode}.jpg'
                if os.path.exists(fn): out.append(f'screenshots/{role}/{n}-{mode}.jpg')
            fn = f'{shotdir}/{role}/{n}.jpg'
            if os.path.exists(fn): out.append(f'screenshots/{role}/{n}.jpg')
    return out
for s in SCREENS:
    s['screenshots'] = shots_for(s['captures'])
    ui = {'headings': [], 'buttons': [], 'inputs': []}
    for c in s['captures']:
        p = pages.get(c)
        if p:
            for k, src in [('headings', 'h'), ('buttons', 'buttons'), ('inputs', 'inputs')]:
                for x in p[src]:
                    x = re.sub(r'\b[0-9a-f]{8}-[0-9a-f-]{27}\b', '<id>', x)
                    if x not in ui[k] and x not in ('Switch to dark theme', 'Submit search', 'Search products', 'Log out', 'Search vendor workspace', 'Search admin operations'):
                        ui[k].append(x[:90])
    s['observed_ui'] = {k: v[:30] for k, v in ui.items()}
json.dump({'meta': META, 'status_legend': STATUS, 'features': F}, open(f'{OUT}/feature-inventory.json', 'w'), indent=1, ensure_ascii=False)
json.dump({'meta': META, 'screens': SCREENS}, open(f'{OUT}/screen-inventory.json', 'w'), indent=1, ensure_ascii=False)
json.dump({'meta': META, 'workflows': W}, open(f'{OUT}/workflow-inventory.json', 'w'), indent=1, ensure_ascii=False)
json.dump({'meta': META, 'lessons': L}, open(f'{OUT}/video-curriculum.json', 'w'), indent=1, ensure_ascii=False)
with open(f'{OUT}/feature-availability-matrix.csv', 'w', newline='') as fh:
    wr = csv.writer(fh); wr.writerow(['id', 'role', 'area', 'feature', 'status_code', 'status', 'production_availability', 'routes', 'api', 'code_evidence', 'tests', 'notes'])
    for x in F: wr.writerow([x['id'], x['role'], x['area'], x['name'], x['status'], STATUS[x['status']], x['production'], x['routes'], x['api'], x['code'], x['tests'], x['notes']])
md = lambda s: str(s).replace('|', '\\|').replace('\n', ' ')
# 01 feature inventory
o = ['# 01 — Complete feature inventory', '', f"Audited commit `{META['audited_commit'][:7]}` on `{META['audited_branch']}` ({META['audit_date']}). Machine-readable copy: [feature-inventory.json](feature-inventory.json) and [feature-availability-matrix.csv](feature-availability-matrix.csv).", '', '## Status legend', '']
o += [f'- **{k}** — {v}' for k, v in STATUS.items()]
from collections import Counter
cnt = Counter((x['role'], x['status']) for x in F)
o += ['', '## Totals', '', '| Role | Features | ' + ' | '.join(STATUS) + ' |', '|---|---|' + '---|' * len(STATUS)]
for r in ['customer', 'vendor', 'admin', 'system']:
    o.append(f"| {r} | {sum(1 for x in F if x['role']==r)} | " + ' | '.join(str(cnt[(r, k)]) for k in STATUS) + ' |')
o.append(f"| **all** | **{len(F)}** | " + ' | '.join(str(sum(1 for x in F if x['status']==k)) for k in STATUS) + ' |')
for r, title in [('customer', 'Customer features'), ('vendor', 'Vendor features'), ('admin', 'Administrator features'), ('system', 'System and cross-cutting features')]:
    o += ['', f'## {title}', '', '| ID | Area | Feature | Status | Production | Routes / API | Evidence | Notes |', '|---|---|---|---|---|---|---|---|']
    for x in F:
        if x['role'] == r:
            o.append(f"| {x['id']} | {md(x['area'])} | {md(x['name'])} | {x['status']} | {md(x['production'])} | {md(x['routes'])} {('· `'+md(x['api'])+'`') if x['api'] else ''} | {md(x['code'])}{(' · tests: '+md(x['tests'])) if x['tests'] else ''} | {md(x['notes'])} |")
open(f'{OUT}/01_COMPLETE_FEATURE_INVENTORY.md', 'w').write('\n'.join(o) + '\n')
# 05 screens
o = ['# 05 — Screen-by-screen documentation', '', f'{len(SCREENS)} screens (routes) catalogued across public, customer, vendor and admin areas. Observed interface elements were captured automatically from the rendered pages with fictional data (desktop 1440×900; phone = iPhone 13 emulation). Machine-readable copy: [screen-inventory.json](screen-inventory.json).', '', 'Common to every shopper page: top bar ("PUBLIC BETA · Gifts delivered across Abuja · Stock confirmed before you pay", Help & Support, Sell on Fendora), header search, Account/Help/Messages/Cart, category menu, footer (Shopping, Selling, Customer care, Trust & policies, support email), theme switch, and on phones the bottom menu (Home, Shop, Saved, Cart, Account). Vendor pages share the vendor sidebar; admin pages share the admin sidebar (see 03 and 04).', '']
for role, title in [('public', 'Public and signed-out screens'), ('customer', 'Customer screens (signed in)'), ('vendor', 'Vendor screens'), ('admin', 'Administrator screens (restricted)')]:
    o += [f'## {title}', '']
    for s in SCREENS:
        if s['role'] != role: continue
        o += [f"### {s['id']} · {s['name']}", '', f"- **Route:** `{s['route']}`", f"- **Purpose:** {s['purpose']}", f"- **Navigation:** {s['navigation']}", f"- **Permission:** {s['permission']}", f"- **Status:** {s['status']} — {STATUS.get(s['status'], '')}", f"- **Features:** {s['features']}", f"- **Backend:** `{s['api']}`" if s['api'] else '- **Backend:** none']
        if s['states']: o.append(f"- **Important states:** {s['states']}")
        u = s['observed_ui']
        if u['headings']: o.append('- **Headings seen:** ' + '; '.join(md(x) for x in u['headings'][:14]))
        if u['buttons']: o.append('- **Buttons seen:** ' + '; '.join(md(x) for x in u['buttons'][:20]))
        if u['inputs']: o.append('- **Fields seen:** ' + '; '.join(md(x) for x in u['inputs'][:16]))
        if s['screenshots']: o.append('- **Screenshots:** ' + ', '.join(f'[{os.path.basename(x)}]({x})' for x in s['screenshots']))
        else: o.append('- **Screenshots:** not captured (see 14, limitations)')
        o.append('')
open(f'{OUT}/05_SCREEN_BY_SCREEN_DOCUMENTATION.md', 'w').write('\n'.join(o) + '\n')
# 06 workflows
o = ['# 06 — End-to-end workflows', '', f'{len(W)} cross-role workflows. Each step lists the actor, action, screen, backend call, database change, notifications and the next step. Diagrams are also saved as separate files in [diagrams/](diagrams/). Machine-readable copy: [workflow-inventory.json](workflow-inventory.json).', '', '> Notifications are produced by the scheduled worker (every 5 minutes in production), so in-app and email updates can lag an action by up to about 5 minutes.', '']
for x in W:
    o += [f"## {x['id']} · {x['name']}", '', f"- **Initiator:** {x['initiator']}", f"- **Initial screen:** {x['initial_screen']}", f"- **Required information:** {x['required_information']}", f"- **Status:** {x['status']}", f"- **Where admins are involved:** {x['admin_involvement']}", '', '| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |', '|---|---|---|---|---|---|---|---|']
    for i, st in enumerate(x['steps'], 1):
        o.append(f"| {i} | {md(st['actor'])} | {md(st['action'])} | {md(st['screen'])} | `{md(st['backend'])}` | {md(st['db_change'])} | {md(st['notifications'])} | {md(st['next'])} |")
    o += ['', f"- **Success:** {x['success']}", f"- **Failure conditions:** {x['failure']}", f"- **Exceptions:** {x['exceptions']}", '']
    dfile = f"/home/user/seed/diagrams/{x['diagram']}.mmd"
    if os.path.exists(dfile):
        o += ['```mermaid', open(dfile).read().strip(), '```', '']
open(f'{OUT}/06_END_TO_END_WORKFLOWS.md', 'w').write('\n'.join(o) + '\n')
# 10 curriculum
o = ['# 10 — Video learning curriculum (proposal, superseded)', '', '> **Superseded on 18 Dec 2026 by `16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md` (48 lessons) and `scripts/`.** Kept for reference only.', '', f'{len(L)} proposed lessons in three programmes. No scripts are written and nothing is rendered in this phase. Availability is taken from the feature audit: lessons marked "Awaiting confirmation" must not be produced as customer-ready material until the feature is switched on and confirmed. Machine-readable copy: [video-curriculum.json](video-curriculum.json).', '']
for prog in dict.fromkeys(x['programme'] for x in L):
    ls = [x for x in L if x['programme'] == prog]
    o += [f'## Programme {prog}', '', f"{len(ls)} lessons, about {sum(float(x['duration_minutes']) for x in ls):.0f} minutes in total.", '', '| ID | Level | Title | Minutes | Availability |', '|---|---|---|---|---|']
    o += [f"| {x['id']} | {x['level']} | {md(x['title'])} | {x['duration_minutes']} | {md(x['availability'])} |" for x in ls]
    o.append('')
    for x in ls:
        o += [f"### {x['id']} · {x['title']}", '', f"- **Level:** {x['level']}", f"- **Audience:** {x['audience']}", f"- **Learning objective:** {x['objective']}", f"- **Prerequisites:** {x['prerequisites']}", f"- **Features covered:** {x['features']} (see 01)", f"- **Screens required:** {x['screens']} (see 05)", f"- **Demonstration scenario:** {x['scenario']}", f"- **Recommended duration:** {x['duration_minutes']} min", f"- **Narration topics:** {x['narration_topics']}", f"- **Important warnings:** {x['warnings']}", f"- **Related lessons:** {x['related']}", f"- **Feature availability:** {x['availability']}", f"- **Motion graphics opportunities:** {x['motion_ideas']}", '']
open(f'{OUT}/10_VIDEO_LEARNING_CURRICULUM.md', 'w').write('\n'.join(o) + '\n')
print(len(F), len(SCREENS), len(W), len(L), Counter(x['status'] for x in F), Counter(x['role'] for x in F), Counter(x['programme'][0] for x in L))
