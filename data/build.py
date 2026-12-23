import json,sys
from zoneinfo import ZoneInfo
from datetime import datetime,timezone
NY=ZoneInfo('America/New_York')
RAW='data/matches.txt'
ASOF=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
def load():
    ms=[]
    for ln in open(RAW).read().split('\n'):
        if not ln: continue
        f=ln.split('|')
        num,start,ty,r,tg,sc,wk,ov,b,sh,y,rows=f
        dt=datetime.strptime(start,'%Y-%m-%d %H:%M').replace(tzinfo=timezone.utc).astimezone(NY)
        bat=[]
        for tok in rows.split():
            u,ru,ba,fo,si,st=tok.split('.')
            bat.append((int(u),int(ru),int(ba),int(fo),int(si),st))
        yp=[int(x) for x in y.split(',')]
        ms.append(dict(num=num,start=start,dt=dt,ty=ty,r=r,tg=tg,sc=int(sc),wk=int(wk),ov=float(ov),b=b,sh=sh,yp=yp,bat=bat))
    ms.sort(key=lambda m:m['start'])
    return ms
def main():
    allm=load()
    ms=[m for m in allm if m['ty']=='T']
    for i,m in enumerate(ms): m['seq']=i+1
    def agg(group):
        n=len(group);w=sum(m['r']=='W' for m in group);l=sum(m['r']=='L' for m in group);tr=sum(m['sc'] for m in group)
        P=[]
        for u in (1,0):
            inn=runs=balls=f4=s6=outs=h=f5=f3=du=hs=0
            for m in group:
                for (uu,ru,ba,fo,si,st) in m['bat']:
                    if uu!=u: continue
                    inn+=1;runs+=ru;balls+=ba;f4+=fo;s6+=si
                    if st=='O':
                        outs+=1
                        if ru==0: du+=1
                    if ru>=100:h+=1
                    elif ru>=50:f5+=1
                    elif ru>=30:f3+=1
                    hs=max(hs,ru)
            P.append((inn,runs,balls,f4,s6,outs,h,f5,f3,du,hs))
        return n,w,l,tr,P[0],P[1]
    rows=[]
    def add(id,dim,key,g):
        if not g: return
        n,w,l,tr,AH,PH=agg(g)
        r=dict(id=id,dim=dim,key=key,matches=n,wins=w,losses=l,team_runs=tr,win_pct=round(100*w/(w+l),1) if w+l else None,asof=ASOF)
        for tag,p in(('ah',AH),('ph',PH)):
            inn,runs,balls,f,s,outs,h,f5,f3,du,hs=p
            r[tag+'_inn']=inn;r[tag+'_runs']=runs;r[tag+'_avg']=round(runs/outs,2) if outs else None
            r[tag+'_sr']=round(100*runs/balls,1) if balls else None
            r[tag+'_fours']=f;r[tag+'_sixes']=s;r[tag+'_outs']=outs;r[tag+'_100']=h;r[tag+'_50']=f5;r[tag+'_30']=f3;r[tag+'_ducks']=du;r[tag+'_hs']=hs
            r[tag+'_share']=round(100*runs/tr,1) if tr else None
            r[tag+'_win_share']=None
        rows.append(r)
    add('all','all','All matches',ms)
    months=sorted({m['dt'].strftime('%Y-%m') for m in ms})
    for k in months: add('month:'+k,'month',k,[m for m in ms if m['dt'].strftime('%Y-%m')==k])
    names={'0':'Shield off','0.1':'Shield 10%','0.3':'Shield 30%'}
    for k in ('0','0.1','0.3'): add('shield:'+k,'shield',names[k],[m for m in ms if m['sh']==k])
    bn={'I':'Insane','U':'Ultra Insane','H':'Hard'}
    for k in ('H','I','U'): add('bowl:'+k,'bowl',bn[k],[m for m in ms if m['b']==k])
    for b in ('I','U','H'):
        for s in ('0','0.1','0.3'):
            g=[m for m in ms if m['b']==b and m['sh']==s]
            if len(g)>=3: add('combo:%s|%s'%(b,s),'combo',bn[b]+' · '+names[s],g)
    for N in (10,30,100): add('last%d'%N,'window','Last %d'%N,ms[-N:])
    json.dump(rows,open('data/out/stats.json','w'))
    dec=[m for m in ms if m['r'] in('W','L')][-40:]
    json.dump([dict(n=i+1,result=1 if m['r']=='W' else 0,asof=ASOF) for i,m in enumerate(dec)],open('data/out/form.json','w'))
    top=[]
    for u,nm in((0,'Phoenix'),(1,'Ahmed')):
        inns=[(ru,ba,si,fo,m['dt'].strftime('%Y-%m-%d'),m['seq']) for m in ms for (uu,ru,ba,fo,si,st) in m['bat'] if uu==u]
        inns.sort(key=lambda t:(-t[0],t[1]))
        for i,t in enumerate(inns[:10]): top.append(dict(player=nm,rank=i+1,runs=t[0],balls=t[1],sixes=t[2],fours=t[3],date=t[4],match=t[5]))
    json.dump(top,open('data/out/top.json','w'))
    # wickets (last 50) with hidden-wicket attribution
    wk=[];amb=[]
    for m in ms[-50:]:
        ph=sum(1 for b in m['bat'] if b[0]==0 and b[5]=='O');ah=sum(1 for b in m['bat'] if b[0]==1 and b[5]=='O')
        d=m['wk']-(ph+ah)
        if d>0:
            yp,ya=m['yp'][0],m['yp'][1]
            if yp>0 and ya==0: ph+=d
            elif ya>0 and yp==0: ah+=d
            elif yp>0 and ya>0:
                amb.append((m['seq'],d,m['yp']))
                # best guess: side with more yet-to-bat
                if yp>=ya: ph+=d
                else: ah+=d
        wk.append(dict(seq=0,match=m['seq'],date=m['dt'].strftime('%Y-%m-%d'),result=1 if m['r']=='W' else 0,bowl=m['b'],shield=m['sh'],total=m['sc'],team_outs=m['wk'],ph_outs=ph,ah_outs=ah))
    for i,r in enumerate(wk): r['seq']=i+1  # oldest first
    json.dump(wk,open('data/out/wickets.json','w'))
    bad=[(r['match'],r['team_outs'],r['ph_outs']+r['ah_outs']) for r in wk if r['team_outs']!=r['ph_outs']+r['ah_outs']]
    # topscores last 20 finished
    fin=[m for m in ms if m['wk']>=10 or m['r']=='W' or m['ov']>=49.99 or m['ov']==20.0]
    ts=[]
    for m in reversed(fin):
        if len(ts)>=20:break
        g=lambda u:(max([b[1] for b in m['bat'] if b[0]==u and b[5]!='Y'],default=None))
        ts.append(dict(match=m['seq'],date=m['dt'].strftime('%Y-%m-%d'),result=m['r'],ph=g(0),ah=g(1)))
    for i,r in enumerate(ts): r['seq']=i+1
    json.dump(ts,open('data/out/topscores.json','w'))
    a=rows[0]
    print('all',a['matches'],a['wins'],a['losses'],a['win_pct'],'| AH',a['ah_inn'],a['ah_runs'],a['ah_avg'],a['ah_sr'],'| PH',a['ph_inn'],a['ph_runs'],a['ph_avg'],a['ph_sr'])
    print('first',ms[0]['dt'],'last',ms[-1]['dt'],'seq',ms[-1]['seq'])
    print('wicket mismatches',bad,'ambiguous',amb)
    print('stats rows',len(rows),[r['id'] for r in rows if r['dim'] in('combo','bowl','shield')])
    print('topscores',[(t['match'],t['ph'],t['ah']) for t in ts][:6])
main()
