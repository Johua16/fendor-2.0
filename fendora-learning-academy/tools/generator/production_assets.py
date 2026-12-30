"""Build voice-over recording sheets and DRAFT subtitles from scripts/<id>.md.
Draft cue timing is estimated from the storyboard scene times; final timing comes from the recorded VO."""
import re, os, glob, textwrap
ROOT = '/home/user/fendor-2.0/fendora-learning-academy'
SCR = f'{ROOT}/scripts'
VO = f'{ROOT}/production/vo'; SUB = f'{ROOT}/production/subtitles'
os.makedirs(VO, exist_ok=True); os.makedirs(SUB, exist_ok=True)
PRON = 'Fendora (fen-DOR-ah) · Abuja (ah-BOO-jah) · Wuse (WOO-seh) · Maitama (my-TAH-mah) · Paystack (PAY-stack) · naira (NYE-rah) · Ifeoma (ee-FEH-oh-mah) · Chiamaka (chee-ah-MAH-kah) · adire (ah-DEE-ray)'

def sec(t): m, s = t.split(':'); return int(m) * 60 + int(s)
def ts(x, sep=','):
    ms = int(round(x * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}'

def sentences(t):
    return [x.strip() for x in re.split(r'(?<=[.!?])\s+', t) if x.strip()]

def cues_for(text, start, end):
    # group sentences into cues of <= 84 chars (2 lines x 42), split long sentences on commas
    parts = []
    for s in sentences(text):
        if len(s) <= 84: parts.append(s); continue
        chunk = ''
        for w in re.split(r'(?<=,)\s+', s):
            if len(chunk) + len(w) + 1 <= 84: chunk = (chunk + ' ' + w).strip()
            else:
                if chunk: parts.append(chunk)
                chunk = w
        if chunk: parts.append(chunk)
    final = []
    for p in parts:
        lines = textwrap.wrap(p, 42)
        for i in range(0, len(lines), 2):
            final.append('\n'.join(lines[i:i+2]))
    total = sum(len(p) for p in final) or 1
    t = start; out = []
    span = max(end - start, 0.5)
    for p in final:
        d = max(1.2, span * len(p) / total)
        out.append((t, min(t + d, end if end > t + 1.2 else t + d), p)); t += d
    return out

count = 0
for path in sorted(glob.glob(f'{SCR}/[ABC][0-9][0-9].md')):
    lid = os.path.basename(path)[:3]; md = open(path).read()
    title = md.splitlines()[0].lstrip('# ').strip()
    scenes = re.findall(r'\*\*(S\d+) · (\d+:\d\d)–(\d+:\d\d) · ([^*]+)\*\*(.*?)(?=\n\*\*S\d+ · |\n\*\*Production notes|\Z)', md, re.S)
    rows = []
    for sid, a, b, name, body in scenes:
        vo = ' '.join(re.findall(r'(?m)^VO: (.*)$', body))
        if vo: rows.append((sid, sec(a), sec(b), name.strip(), vo))
    if not rows:  # answer-card lessons
        qa = re.findall(r'(?m)^(\d+)\. \*\*(.+?)\*\* — (.*)$', md)
        runtime = float(re.search(r'\*\*Runtime:\*\* (\d+):(\d\d)', md).group(1)) * 60 + float(re.search(r'\*\*Runtime:\*\* (\d+):(\d\d)', md).group(2))
        per = runtime / max(len(qa), 1)
        for i, (n, q, a) in enumerate(qa):
            q = q.strip('"“”')
            line = (q if q.endswith('?') else f'If you see "{q}"') + ' ' + a
            rows.append((f'Q{n}', i * per, (i + 1) * per, f'Card {n}', line))
    restricted = lid.startswith('C'); awaiting = 'AWAITING RELEASE' in md
    words = sum(len(r[4].split()) for r in rows)
    sheet = [f'# Voice-over recording sheet — {title}', '',
             f'Voice: {"Programme voice 2 (calm, staff programme)" if restricted else "Programme voice 1 (warm, friendly)"} · Pace ≈140 words per minute · {words} words',
             f'Record each scene as its own file: `{lid}_<scene>.wav` (48 kHz, 24-bit, mono, room tone 3 s at the start).',
             f'Pronunciation: {PRON}', '']
    if restricted: sheet.append('**STAFF ONLY — do not share outside Fendora.**\n')
    if awaiting: sheet.append('**AWAITING RELEASE — record only when the founder confirms the feature is live; wording may change.**\n')
    for sid, a, b, name, vo in rows:
        sheet += [f'## {lid}_{sid} — {name} (target {int(b - a)} s)', '', vo, '']
    open(f'{VO}/{lid}-vo.md', 'w').write('\n'.join(sheet))
    cues = []
    for sid, a, b, name, vo in rows: cues += cues_for(vo, a, b)
    srt = []; vtt = ['WEBVTT', '', f'NOTE DRAFT — {lid}. Timing estimated from the storyboard; re-time to the recorded voice-over before release.', '']
    for i, (s, e, t) in enumerate(cues, 1):
        srt += [str(i), f'{ts(s)} --> {ts(e)}', t, '']
        vtt += [f'{ts(s, ".")} --> {ts(e, ".")}', t, '']
    open(f'{SUB}/{lid}.en.draft.srt', 'w').write('\n'.join(srt))
    open(f'{SUB}/{lid}.en.draft.vtt', 'w').write('\n'.join(vtt))
    count += 1
open(f'{SUB}/README.md', 'w').write('# Draft English subtitles\n\nOne `.srt` and one `.vtt` per lesson, generated from the scripts by `tools/generator/production_assets.py`. **These are drafts:** cue text matches the script; cue timing is estimated from the storyboard. After the voice-over is recorded, re-time every cue to the audio (or regenerate from the final transcript) and check: ≤42 characters per line, ≤2 lines, ≥1.2 s per cue. Translations: copy to `<id>.<lang>.srt` and translate the text only.\n')
open(f'{VO}/README.md', 'w').write('# Voice-over recording sheets\n\nOne sheet per lesson, scene by scene, with target durations and a pronunciation list. Read naturally; small wording changes that keep the meaning are fine, but **never change facts** (times, amounts, button names, statuses). Admin (C) sheets are staff-only. Awaiting-release sheets are recorded only after the founder confirms the feature is live.\n')
print(count)
