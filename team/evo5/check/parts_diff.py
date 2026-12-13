import re,glob
from collections import defaultdict
def secs(path):
    out={};k=None;buf=[]
    for l in open(path):
        m=re.match(r'### W(\d+) (\w+) ?\|? ?(.*)',l)
        if m or l.startswith('## ') or l.startswith('# '):
            if k: out.setdefault(k,[]).append(''.join(buf))
            k=(int(m[1]),m[2],m[3].strip()) if m else None;buf=[]
        elif k: buf.append(l)
    if k: out.setdefault(k,[]).append(''.join(buf))
    return out
norm=lambda s:re.sub(r'\s+',' ',re.sub(r'Signed:.*','',s)).strip()
parts=defaultdict(list)
for f in sorted(glob.glob('weeks/parts/*.md')):
    for k,v in secs(f).items():
        for t in v: parts[(k[0],k[1])].append((f,k[2],norm(t)))
for f in sorted(glob.glob('weeks/week-*.md')):
    w=int(re.search(r'(\d+)',f.split('week-')[1])[1]); txt=open(f).read()
    n=norm(txt)
    day={}
    for d in re.split(r'\n## ',txt)[1:]: day[d[:3]]=norm(d)
    for (pw,pd),ps in parts.items():
        if pw!=w: continue
        for src,h,t in ps:
            blk=day.get(pd[:3],'')
            if t and t not in n:
                # sentence level
                miss=[s for s in re.split(r'(?<=[.!?:]) |(?= - )',t) if s.strip() and s.strip() not in n]
                print(f'W{w} {pd} {src} [{h}] missing sentences:'); [print('    -',m[:220]) for m in miss]
            elif t and t not in blk: print(f'W{w} {pd} {src} [{h}] text present but under other day')
# pieces in weeks with no part
for f in sorted(glob.glob('weeks/week-*.md')):
    w=int(f.split('week-')[1][:2]); txt=open(f).read()
    for d in re.split(r'\n## ',txt)[1:]:
        dn=d[:3]
        if dn=='Eve': continue
        ps=[norm(x) for x in re.split(r'\n### ',d)[1:]]
        for p in ps:
            au=re.search(r'\[(\w+)\]',p)
            body=p.split('] ',1)[-1]
            if not any(t and (t in body or body in t) for _,_,t in parts[(w,dn)]):
                print('NOPART? ',w,dn,p[:80])
