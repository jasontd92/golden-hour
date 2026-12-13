import re,glob,os,datetime as dt,sys
H=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0,H+'/check')
import resolve as R
DN=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
W={}
for f in sorted(glob.glob(H+'/weeks/week-*.md')):
    w=int(re.search(r'week-(\d+)',f)[1]); t=open(f).read(); W[w]=t
def days(t): return [(d.split('\n')[0],d) for d in re.split(r'\n## ',t)[1:] if not d.startswith('Every')]
print('== dates/labels/signed/6-day')
for w,t in W.items():
    mon=dt.date(2026,11,30)+dt.timedelta(days=7*(w-1)); h=t.split('\n')[0]
    if str(mon) not in h or str(mon+dt.timedelta(5)) not in h: print('HEADER',w,h)
    hard=[]
    for hd,d in days(t):
        m=re.match(r'(\w{3}) (\d\d)-(\d\d)',hd); i=DN.index(m[1]); dd=mon+dt.timedelta(i)
        if (dd.month,dd.day)!=(int(m[2]),int(m[3])) or i==6: print('DATE',w,hd)
        if 'HARD' in hd and 'not a hard' not in hd: hard.append(i)
        if not re.search(r'Signed: \w',d): print('NOSIGN',w,hd)
        au=set(re.findall(r'^### .*\[(\w+)\]',d,re.M)); sg=set(re.findall(r'\w+',re.search(r'Signed: (.*)',d)[1]))
        if au!=sg: print('SIGN MISMATCH',w,hd,au,sg)
    if any(b-a==1 for a,b in zip(hard,hard[1:])): print('ADJ',w,hard)
    print(' W',w,'hard',[DN[i] for i in hard],'n',len(days(t)))
for a,b in [(1,2)]: pass
print('== lift audit')
EXP={1:(65,75,85),2:(70,80,90),3:(75,85,95),4:(65,75,85),5:(70,80,90),6:(75,85,95),7:(70,80,90,100),8:(65,75,85),9:(70,80,90),10:(75,85,95),11:(40,50,60)}
FSL={(1,'Mon'):0,(1,'Tue'):3,(1,'Fri'):3,(2,'Mon'):3,(2,'Tue'):3,(2,'Fri'):5,(3,'Mon'):3,(3,'Tue'):5,(3,'Fri'):3,(4,'Mon'):3,(4,'Tue'):3,(4,'Fri'):3,(5,'Mon'):5,(5,'Tue'):5,(5,'Fri'):3,(6,'Mon'):3,(6,'Tue'):5,(6,'Fri'):0,(8,'Mon'):3,(8,'Tue'):3,(8,'Fri'):0,(9,'Mon'):3,(9,'Tue'):3,(9,'Fri'):0,(10,'Mon'):0,(10,'Tue'):3,(10,'Fri'):3}
for w in range(1,12):
    for hd,d in days(W[w]):
        dn=hd[:3]
        if dn not in('Mon','Tue','Fri'): continue
        lift={'Mon':'squat','Tue':'press','Fri':'dl'}[dn]
        mm=re.search(r'\*\*Main.*',d)[0]; fs=re.search(r'\*\*FSL:\*\* (\d)x5 @ \{\{MROUND\(([\d.]+)\*TM_(\w+)_c(\d)',d)
        sets=re.findall(r'MROUND\(([\d.]+)\*TM_(\w+)_c(\d),5\)\}\}',mm); sets=[s for s in sets]
        pct=tuple(dict.fromkeys(round(float(s[0])*100) for s in sets)); cyc={s[2] for s in sets}; lf={s[1] for s in sets}
        ec='1' if w<=3 else '2' if w<=7 else '3'
        load=[R.ev(f'MROUND({s[0]}*TM_{s[1]}_c{s[2]},5)',w) for s in sets]
        ok=pct==EXP[w] and cyc=={ec} and lf=={lift}
        fx=FSL.get((w,dn),0); fa=int(fs[1]) if fs else 0; fl=''
        if fs:
            fl=R.ev(f'MROUND({fs[2]}*TM_{fs[3]}_c{fs[4]},5)',w)
            if round(float(fs[2])*100)!=EXP[w][0] or fs[4]!=ec or fs[3]!=lift: ok=False
        fail=[R.MROUND(p/100*R.BR(lift,'fail'),5) for p in EXP[w]] if w>=8 else ''
        print(f' W{w} {dn} {lift} pct{pct} loads{load} FSL {fa}x5@{fl} {"" if fa==fx else "FSL EXPECT "+str(fx)} {"ok" if ok else "MISMATCH"} failbranch{fail}')
print('== PR targets by branch')
for w,p,mn in((9,.9,3),(10,.95,1)):
    for l in('squat','press','dl'):
        for k in('pass_','ugly','fail'):
            x=R.MROUND(p*R.BR(l,k),5); t=min(8,max(mn,R.ROUNDUP(R.ROUND(30*(R.B['RM_'+l]/x-1),1),0)))
            print(f' W{w} {l} {k} {x}x{t} e1RM {x*t*.0333+x:.0f} (max {R.B["RM_"+l]})')
print('== e1RM of FULL rep (5@100% c2):',{l:round(R.B[f"TM_{l}_c2"]*(1+5*.0333)) for l in R.INC},'and 3 reps',{l:round(R.B[f"TM_{l}_c2"]*(1+3*.0333)) for l in R.INC})
print('== running')
T={1:(3.5,1.5,0,0,5,10),2:(3,2.5,0,0,5.5,11),3:(3.25,2.75,0,0,6,12),4:(2.5,2.5,0,0,5,10),5:(4.75,1.5,0,.45,6.5,13.2),6:(4.5,2.5,0,0,7,14),7:(3.5,2.5,1.5,0,7.5,15),8:(2.5,3.5,0,0,6,12),9:(5.5,2,0,.75,8,16.25),10:(3,3,0,1.0,8.5,15.5),11:(5.5,1.5,0,0,7,14)}
prev=None
for w,r in T.items():
    if abs(sum(r[:5])-r[5])>.011: print('SUM',w,sum(r[:5]),r[5])
    dd={h[:3]:b for h,b in days(W[w])}
    def mi(x):
        m=re.search(r'### Run \[first\].*?Prescription:\*\* `?(?:\{\{MIN\()?([\d.]+)',x,re.S); return float(m[1]) if m else None
    g=(mi(dd['Thu']),mi(dd['Tue']),mi(dd['Sat']))
    if g[0]!=r[1] or (g[1] or 0)!=r[2] or g[2]!=r[4]: print('MILES DIFF',w,g,r)
    easy=r[1]+r[2]+r[4]
    n=2+(r[2]>0)+1+(r[3]>0); ne=2+(r[2]>0)
    print(f' W{w} total {sum(r[:5]):.2f} jump {"" if not prev else f"{100*(r[5]/prev-1):+.0f}%"} long share {100*r[4]/r[5]:.0f}% easy runs {ne}/{n}={100*ne/n:.0f}% easy-run miles {100*easy/r[5]:.0f}% cap {1.1*R.L30[w]:.2f} long {r[4]} {"OVER" if r[4]>1.1*R.L30[w]+1e-9 else ""} prior30 {R.L30[w]}')
    prev=r[5]
print('== easy run minutes: stated lo vs miles at ceiling')
for w,t in W.items():
    for hd,d in days(t):
        for blk in re.findall(r'### Run \[first\].*?(?=\n### |\nSigned)',d,re.S):
            m=re.search(r'Prescription:\*\* `?(?:\{\{MIN\()?([\d.]+)',blk); mm=re.search(r'Minutes:\*\* about (\d+)-(\d+)',blk)
            if m and mm:
                x=float(m[1]); lo=x*604.46/60; print(f'  W{w} {hd[:3]} {x} mi {mm[1]}-{mm[2]} ceiling {lo:.1f} hi pace {R.mss(int(mm[2])*60/x)} {"LOW" if int(mm[1])<lo-0.7 else ""}')
print('== missing elements per piece (shape 9: purpose, prescription, minutes, scaling)')
for w,t in W.items():
    for hd,d in days(t):
        for p in re.split(r'\n### ',d)[1:]:
            h=p.split('\n')[0]; miss=[k for k,rx in dict(purpose='[Pp]urpose',minutes='[Mm]inutes| min|cap \d',scaling='[Ss]cal(e|ing)').items() if not re.search(rx,p)]
            if miss: print(f'  W{w} {hd[:3]} {h[:60]}: no {miss}')
print('== bodyweight mentions', [(w,len(re.findall('odyweight',t))) for w,t in W.items() if 'odyweight' in t])
