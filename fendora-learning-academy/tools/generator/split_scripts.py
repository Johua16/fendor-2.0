import re, json, os, sys
sys.path.insert(0,'/home/user/seed')
from data_curriculum_v2 import L
meta={x['id']:x for x in L}
OUT='/home/user/fendor-2.0/fendora-learning-academy/scripts'
os.makedirs(OUT+'/strings',exist_ok=True)
def sec(t): m,s=t.split(':'); return int(m)*60+int(s)
def fmt(x): x=int(round(x)); return f"{x//60}:{x%60:02d}"
words={}
for p in 'ABC':
    txt=open(f'/home/user/seed/scripts_{p}.md').read()
    for part in re.split(r'(?m)^## (?=[ABC]\d\d · )',txt):
        part=part.strip().rstrip('-').strip()
        if not part: continue
        lid=part[:3]; m=meta[lid]; target=m['duration_minutes']*60
        ends=[sec(e) for e in re.findall(r'\*\*S\d+ · \d+:\d\d–(\d+:\d\d)',part)]
        if ends:
            f=target/max(ends)
            part=re.sub(r'(\*\*S\d+ · )(\d+:\d\d)–(\d+:\d\d)',lambda mm:mm.group(1)+fmt(sec(mm.group(2))*f)+'–'+fmt(sec(mm.group(3))*f),part)
        part=re.sub(r'\*\*Runtime:\*\* \d+:\d\d',f"**Runtime:** {fmt(target)} (target; final timing is set from the recorded voice-over)",part)
        hdr=f"# {part.splitlines()[0]}\n\n> {m['programme']} · {m['audience']} · Release: **{m['release_status']}** · Wave {m['production_wave']} · {m['duration_minutes']:g} min\n> Screens: `{m['screens']}` · Features: {m['features']} · Demo data: {m['demo_data']}\n> Narration: English, ~140 wpm, natural and warm; demo beats between lines carry the on-screen action. All on-screen text is in [`strings/{lid}.en.json`](strings/{lid}.en.json). Rules: `../17_MOTION_DESIGN_SYSTEM.md`, `../18_VFX_SFX_PRODUCTION_PLAN.md`.\n"
        if lid[0]=='C': hdr+="> **STAFF ONLY — confidential training material. Do not publish publicly.**\n"
        if m['release_status']=='Awaiting release': hdr+="> **AWAITING RELEASE — prepare only; do not publish until the feature is operational and verified live.**\n"
        open(f'{OUT}/{lid}.md','w').write(hdr+'\n'.join(part.splitlines()[1:])+'\n')
        strings={k:v for k,v in re.findall(r'(%s\.(?:T|Q|A)\d+) "([^"]+)"'%lid, part)}
        if not strings:
            for i,(q,a) in enumerate(re.findall(r'(?m)^\d+\. \*\*(.+?)\*\* — (.*)$',part),1): strings[f'{lid}.Q{i}']=q; strings[f'{lid}.A{i}']=a
        json.dump({'lesson':lid,'language':'en','strings':strings},open(f'{OUT}/strings/{lid}.en.json','w'),ensure_ascii=False,indent=1)
        vo=' '.join(re.findall(r'(?m)^VO: (.*)$',part)) or ' '.join(strings.values()); words[lid]=len(vo.split())
idx=['# Scripts and storyboards','','One file per lesson: scene-by-scene storyboard (visual, on-screen text keys, voice-over, sound) plus production notes. Quick-answer lessons (A15, B15, C16) are written as answer cards. All on-screen text is in `strings/<id>.en.json`, so a translation is a new `<id>.<lang>.json` file, not a new animation.','',
'Runtimes are targets worked out from the script length (≈140 words per minute plus demonstration beats). Final scene timing is set in the animatic from the recorded voice-over.','',
'**Script rules:** match the app at the filming commit; use only real statuses and labels; label demo prices; never say "reviewed before publication", "escrow" or 48-hour payouts, and never name Flutterwave, PayPal or bank-transfer checkout; logistics stays partner-neutral outside staff lessons.','',
'| Lesson | Title | Min | Release | Narration words |','|---|---|---|---|---|']
for x in L: idx.append(f"| [{x['id']}]({x['id']}.md) | {x['title']} | {x['duration_minutes']:g} | {x['release_status']} | {words[x['id']]} |")
open(f'{OUT}/README.md','w').write('\n'.join(idx)+'\n')
print(len(words), sum(words.values()))
