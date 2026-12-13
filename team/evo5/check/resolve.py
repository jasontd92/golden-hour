"""Resolve {{formulas}} in weeks/week-NN.md into resolved/week-NN.md. Originals are only read."""
import re,math,glob,os,sys
H=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def MROUND(x,m): return int(math.floor(x/m+0.5+1e-9)*m)
def FLOOR(x,m): return int(math.floor(x/m+1e-9)*m)
def ROUND(x,n): return int(math.floor(x+.5+1e-9)) if n==0 else round(x,n)
def ROUNDUP(x,n): return math.ceil(x-1e-9)
F=dict(MROUND=MROUND,FLOOR=FLOOR,ROUND=ROUND,ROUNDUP=ROUNDUP,MIN=min,MAX=max,ln=math.log)
T400,T10k=70,3183
B=dict(RM_squat=255,RM_press=160,RM_dl=335,T400=T400,T10k=T10k,P10k=T10k/6.2137,PU=13,GRACE=377,BIKE2=316,FGB=236)
INC=dict(squat=10,press=5,dl=10)
for l,i in INC.items():
    c1=FLOOR(.85*B['RM_'+l],5); B.update({f'TM_{l}_c1':c1,f'TM_{l}_c2':c1+i,f'TM_{l}_c3':c1+2*i})
FF0=math.log(T10k/T400)/math.log(25)-1
B['Tmile']=T400*(1609.34/400)**(1+FF0)
def BR(l,kind):
    c1=B[f'TM_{l}_c1'];i=INC[l]
    return dict(pass_=c1+2*i,ugly=c1+i,fail=FLOOR(.9*(c1+i),5))[kind]
# measured: var -> (label, week,day index after which it exists)
D=dict(Mon=0,Tue=1,Wed=2,Thu=3,Fri=4,Sat=5)
M=dict(CJ=('W1 Fri C&J',1,4),FP=('W1 Tue accessory + floor press rule',1,1),ROW=('W1 Tue accessory + row rule',1,1),
 HSPU=('W2 Tue HSPU test',2,1),DIP=('W2 Thu dip test',2,3),LSIT=('W2 Thu L-sit test',2,3),
 VPU=('W8 Tue accessory + rule',8,1),ROWH=('W8 Tue accessory + rule',8,1),E_x=('W9/W10 PR sets',10,4),
 Tmile_re=('W13 mile',13,3),T400_re=('W13 400',13,5))
PLAN={1:5,2:5.5,3:6,4:5,5:6.5,6:7,7:7.5,8:6,9:8,10:8.5,11:7}
import datetime as dt
d0=dt.date(2026,11,30)
hist=[(dt.date(2026,11,18),7.0)]
L30={}
for w,p in PLAN.items():
    d=d0+dt.timedelta(days=7*(w-1)+5)
    win=[x for dd,x in hist if (d-dd).days<=30]
    L30[w]=max(win); hist.append((d,min(p,1.1*L30[w])))
def mss(s): s=int(round(s)); return f'{s//60}:{s%60:02d}'
def num(x):
    if isinstance(x,int): return str(x)
    x=round(x,2); return str(int(x)) if x==int(x) else f'{x:g}'
log=[]
def measured(e,w,di):
    out=[]
    for v in M:
        if re.search(rf'\b{v}(_W\d+)?\b' if v in('ROW','VPU','ROWH','FP') else rf'\b{v}\b',e): out.append(v)
    return out
def ev(e,w,**o):
    ns={**F,**B,**o,'longest_30d':L30.get(w,7)}
    return eval(e,{'__builtins__':{}},ns)
def resolve(e,w,di,after,line):
    e0=e.strip()
    if 'rep1_pace' in e0: return '1.05 × your rep-1 pace'
    if re.search(r'\bd\*Tmile',e0):
        return f'd (m) × {B["Tmile"]/1609.34:.4f} s'+(' [estimate; after W4 mile use the measured mile]' if w>4 else ' [estimate]')
    if 'k_x' in e0:
        out=[]
        for l,k in(('squat',1.075),('press',1.05),('dl',1.05)):
            E=B['RM_'+l];A=MROUND(.97*E,5); out.append(str(max(FLOOR(k*A,5),E+5)))
        return '[after attempt 2; squat/press/dl '+'/'.join(out)+' if E_x = November max]'
    if 'fail_x' in e0: return '[after W7 and W9/W10: E_x; November max unless beaten by a PR set or the lift failed W7]'
    if e0.startswith('IF(ISBLANK(reps7_x)'): return '[after W7: 1 if tested under 3 reps, else 0]'
    m=re.match(r'IF\(ISBLANK\(reps7_(\w+)\)',e0)
    if m:
        l=m[1]; return f'[after W7: skipped {B["TM_"+l+"_c2"]}, under 3 reps {BR(l,"fail")}, held {BR(l,"ugly")}, passed {BR(l,"pass_")} lb]'
    if 'T10k_re' in e0: return '[after W12 10k]'
    if 'Tmile_re' in e0: return '[after W13 mile and 400]'
    mv=measured(e0,w,di)
    if mv:
        lab=' and '.join(dict.fromkeys(M[v][0] for v in mv))
        if mv==['E_x']:
            v='/'.join(str(ev(e0,w,E_x=B['RM_'+l])) for l in INC)
            v='/'.join(str(ev(e0,w,E_x=B['RM_'+l])) for l in('squat','press','dl'))
            return f'[after {lab}; squat/press/dl {v} if E_x = November max]'
        return f'[after {lab}: {e0}]'
    try: val=ev(e0,w)
    except Exception as ex:
        log.append(f'ERROR W{w} {e0}: {ex}'); return f'[ERROR {e0}]'
    # units
    if re.fullmatch(r'ln\(Tmile/T400\).*',e0): return '[after W4 mile]'
    if e0 in('GRACE','FGB','PU'): return str(B[e0])
    if e0=='T10k/6.2137': return '[after W12 10k]'
    if re.fullmatch(r'(\d\.\d+\*)?P10k',e0) and 0.9<=val/B['P10k']<=1.2:
        return mss(val)+('' if after.startswith('–') or after.startswith(' to ') or after.startswith('–') else ' per mile')
    if e0=='0.15*P10k': return f'{val:.1f}'
    if e0.startswith('3600/'): return f'{val:.1f}'+(' [estimate]' if 'Tmile' in e0 and w>4 else '')
    if 'Tmile' in e0:
        s=f'{val:.1f}'
        return s+(f' [estimate; recompute after W4 mile]' if w>4 else ' [estimate from 400 and 10k]')
    if re.match(r'T400',e0):
        return f'{val:g}'+(' [after W8 400 if clean]' if w>8 else '')
    if e0.startswith('MROUND') or e0.startswith('FLOOR(0.9*TM') or re.match(r'TM_',e0):
        if '_c3' in e0: pass
        return f'{val} lb' if not after.strip().startswith('lb') else f'{val}'
    if e0.startswith('FLOOR') or e0.startswith('MAX'): return str(val)
    return num(val)
def post(t):
    t=re.sub(r'(per mile)( to \d+:\d\d per mile)',r'to\2'.replace('to','',1),t) if 0 else t
    t=t.replace('per mile s/mi','per mile').replace('per mile` s/mi','per mile`').replace('per mile`**','per mile`**')
    t=re.sub(r'(\d:\d\d)(–\d+:\d\d per mile) s/mi',r'\1\2',t)
    t=re.sub(r' lb lb\b',' lb',t)
    return t
def table(w):
    rows=['> Resolved copy generated by check/resolve.py from weeks/week-%02d.md; that file is the source.'%w,
    '> Benchmarks: squat/press/DL 255/160/335, 400 70 s, 10k 53:03 (P10k %s per mile), pull-ups 13.'%mss(B['P10k'])]
    if w<=3: rows.append('> Loads use TM c1: squat %d, press %d, DL %d.'%tuple(B[f'TM_{l}_c1'] for l in('squat','press','dl')))
    elif w<=7:
        rows.append('> Loads assume TM c2 (Leader 1 reps all clean, W3 done): squat %d, press %d, DL %d. If not, that lift stays at c1 (%d/%d/%d).'%tuple([B[f'TM_{l}_c2'] for l in('squat','press','dl')]+[B[f'TM_{l}_c1'] for l in('squat','press','dl')]))
    elif w<=12:
        f=lambda k:'/'.join(str(BR(l,k)) for l in('squat','press','dl'))
        rows.append(f'> Loads assume the W7 TM test is passed after c2, TM c3 squat/press/DL {f("pass_")}. Held at c2: {f("ugly")}. Test failed (under 3 reps): {f("fail")}. After W7, recompute.')
    if w>=5 : rows.append('> Paces with Tmile use the estimate from the 400 and 10k (6:05 mile); replace with the W4 mile.')
    if w>=9: rows.append('> T400 shown as 70 (November); replace with the W8 400 if it was clean.')
    rows.append('> longest_30d is simulated as if every planned run was done (cap used: %s mi).'%num(round(1.1*L30.get(w,0),2)) if w in L30 else '>')
    return '\n'.join(rows)+'\n\n'
def main():
    os.makedirs(H+'/resolved',exist_ok=True); n=0
    for f in sorted(glob.glob(H+'/weeks/week-*.md')):
        w=int(re.search(r'week-(\d+)',f)[1]); di=0; out=[]
        for line in open(f):
            m=re.match(r'## (\w{3}) ',line)
            if m: di=D.get(m[1],0)
            def sub(mm):
                nonlocal n; n+=1
                after=line[mm.end():]
                after=re.sub(r'^`','',after)
                return resolve(mm[1],w,di,after,line)
            out.append(post(re.sub(r'\{\{(.*?)\}\}',sub,line)))
        head=out[0]; body=''.join(out[1:])
        open(f'{H}/resolved/week-{w:02d}.md','w').write(head+'\n'+table(w)+body.lstrip('\n'))
    print('formulas',n,'errors',log)
if __name__=='__main__': main()
