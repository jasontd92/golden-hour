import re,glob,os,collections as C
H=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pieces=[]
for f in sorted(glob.glob(H+'/weeks/week-*.md')):
    w=int(re.search(r'week-(\d+)',f)[1])
    for d in re.split(r'\n## ',open(f).read())[1:]:
        if d.startswith('Every'): continue
        for p in re.split(r'\n### ',d)[1:]:
            pieces.append((w,d[:3],p.split('\n')[0],p))
MV={'squat (main)':r'Lift: Squat','press (main)':r'Lift: Press','deadlift (main)':r'Lift: Deadlift','thruster':'thruster','power clean (bar)':r'power cleans? at|5 power cleans','hang power clean':'hang power clean','clean and jerk':'clean and jerk','shoulder-to-overhead':'shoulder-to-overhead','push press':'push press','SDHP':'SDHP','strict pull-ups':r'strict pull-ups|\}\} strict|x .*strict','any-style pull-ups (Fran)':r'and pull-ups|, pull-ups;','ring dips':'ring dips?','HSPU/handstand':r'HSPU|handstand','L-sit':r'L-sit','toes-to-bar':'toes-to-bar','sit-ups':'sit-ups','push-ups':r'push-ups(?! if)','burpees':'burpees','box jumps in metcon':'in box jumps, push','bike':r'mi bike|2 mi home assault','row (erg)':r'm row|row for time','run in metcon':r'0\.15 mi run|400 m run'}
body=lambda p:p.split('\n',1)[1]
for k,rx in MV.items():
    hit=[(w,d) for w,d,h,p in pieces if re.search(rx,(h+'\n'+re.split(r'Scale|Scaling',body(p))[0] if 'Lift' in h else h+'\n'+body(p)))]
    if k in('squat (main)','press (main)','deadlift (main)'): hit=[(w,d) for w,d,h,p in pieces if re.search(rx,h)]
    print(f'{k}: {len(set(hit))} days ->',' '.join(f'W{w}{d}' for w,d in sorted(set(hit),key=str)[:30]))
print('\nidentical piece bodies (digits and formulas stripped)')
g=C.defaultdict(list)
for w,d,h,p in pieces:
    key=re.sub(r'\{\{.*?\}\}|[\d./–-]+','#',body(p)); key=re.sub(r'\s+',' ',key); g[(h.split('[')[-1],key)].append(f'W{w}{d}')
for k,v in g.items():
    if len(v)>1: print(len(v),v,k[1][:70])
print('\nidentical exact'); g=C.defaultdict(list)
for w,d,h,p in pieces: g[re.sub(r'\s+',' ',re.sub(r'Signed.*','',body(p)))].append(f'W{w}{d}')
for k,v in g.items():
    if len(v)>1: print(len(v),v,k[:70])
