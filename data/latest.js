// Run on https://profile.ib.cricket/profile/match-details/<matchId>?matchDetailsTabs=3 (ball-by-ball tab), after ~10 s.
// Returns JSON text: the rows of data/latest.json for this match (scorecard, bowling, partnerships, spin vs fast, ground zones).
(function(){
const PH='da1e',AH='e7e6',NAME={da1e:'Phoenix',e7e6:'Ahmed'};
const root=document.getElementById('root')||document.body.firstElementChild;const key=Object.keys(root).find(k=>/reactContainer|InternalInstance/.test(k));let M=null,seen=new Set();const q=[root[key]];let n=0;
while(q.length&&n<80000&&!M){const f=q.pop();n++;if(!f||seen.has(f))continue;seen.add(f);const p=f.memoizedProps;if(p&&typeof p==='object'){for(const k of Object.keys(p)){const v=p[k];if(v&&typeof v==='object'&&v.matchBallByBallDetails){M=v;break}}}if(f.child)q.push(f.child);if(f.sibling)q.push(f.sibling)}
if(!M)return 'ERR model not found';
const inn=String(M.matchBallByBallDetails.selfUserInningsNo);const bb=M.matchBallByBallDetails.overDetailsDict[inn].oversList;
const R=[];let pw=0;bb.forEach((o,oi)=>(o.ball_details||[]).forEach(b=>{let s={};try{s=JSON.parse(b.ball_summary)}catch(e){}const w=(s.current_state&&s.current_state.wickets)||0;R.push({u:(s.batsman_id||'').slice(0,4),st:(s.striker_bat_id||'').slice(0,4),ns:(s.non_striker_bat_id||'').slice(0,4),bw:(s.bowler_id||'').slice(0,4),run:b.ball_score,status:b.ball_status,ang:b.ball_hit_angle,ex:(s.score_details&&s.score_details.extras_score)||0,wb:pw,illegal:/WIDE|NO_BALL/.test(b.ball_status)});pw=w}));
const t=M.matchTeamDetails.teams[0],gs=t.gameStats,isc=gs.inningScoreCard,qp=M.quickPlayWithTargetMatchDetails||{};
const lines=document.body.innerText.split('\n');let i0=lines.findIndex(l=>/#\d+\s*$/.test(l))-1;const title=lines[i0+1]||M.title,date=lines[i0+2]||'',score=lines[i0+3]||(gs.score+'-'+gs.wickets),res=(lines[i0+4]||'').toUpperCase();
const cap=s=>String(s||'').toLowerCase().split('_').map(x=>x.charAt(0).toUpperCase()+x.slice(1)).join(' ');
const rows=[];rows.push({kind:'info',title:title,date:date,result:res==='WON'?'Won':res==='LOST'||res==='LOSS'?'Lost':cap(res),score:score,overs:String(gs.overs),target:qp.target,level:cap(qp.bowling_difficulty),shield:Math.round(100*(M.basicMatchDetails.batShieldFactor||0))+'%'});
const nm={};isc.battingStats.forEach(r=>{nm[r.batId.slice(0,4)]=r.name});
isc.battingStats.filter(r=>!r.isYetToBat).forEach((r,i)=>rows.push({kind:'bat',ord:i+1,player:NAME[r.userId.slice(0,4)]||'?',name:r.name,runs:r.runsScored,balls:r.ballsPlayed,fours:r.fours,sixes:r.sixes,out:r.battingStatus==='OUT'?(r.outReason==='CAUGHT'?'c':cap(r.outReason).toLowerCase())+', '+r.outByBowler:'not out'}));
Object.values(isc.bowlersDetailsDict).filter(r=>r.overs>0).forEach((r,i)=>rows.push({kind:'bowl',ord:i+1,name:r.name,overs:r.overs,runs:r.runsGiven,wkts:r.wicketsTaken,dots:r.dotBalls}));
const pws={};R.forEach(r=>{const p=pws[r.wb]=pws[r.wb]||{runs:0,balls:0,by:{}};p.runs+=r.illegal?r.ex:r.run;if(!r.illegal)p.balls++;const k=nm[r.st],k2=nm[r.ns];if(k2&&!(k2 in p.by))p.by[k2]=0;p.by[k]=(p.by[k]||0)+(r.illegal?0:r.run)});
Object.keys(pws).map(Number).sort((a,b)=>a-b).forEach(w=>{const p=pws[w],ks=Object.keys(p.by);rows.push({kind:'pship',wkt:w+1,pair:ks.join(' & '),runs:p.runs,balls:p.balls,a:ks[0]+' '+p.by[ks[0]],b:(ks[1]||'')+' '+(p.by[ks[1]]||0)})});
const sty={};Object.values(M.bowlersStyleDict).forEach(x=>sty[x.bowler_id.slice(0,4)]=cap(x.bowling_style_name_enum));
const kind=b=>/Spin|Chinaman|Orthodox/.test(sty[b]||'')?'Spin':'Fast';
const add=(o,k,r)=>{const a=o[k]=o[k]||{balls:0,runs:0,dots:0,fours:0,outs:0};a.balls++;a.runs+=r.run;if(r.run===0)a.dots++;if(r.run===4)a.fours++;if(/CAUGHT|BOWLED|LBW|STUMP|RUN_OUT|HIT_WICKET/.test(r.status))a.outs++};
const pace={},style={},zone={};const B=[0,30,90,180,270,330,360],sec=a=>{for(let i=0;i<6;i++)if(a>=B[i]&&a<B[i+1])return i;return 5};
R.forEach(r=>{if(r.illegal)return;const pl=NAME[r.u];if(!pl)return;add(pace,pl+'|'+kind(r.bw),r);add(style,pl+'|'+sty[r.bw],r);if(r.status!=='MISS'){const k=pl+'|'+sec((r.ang-180+360)%360);const z=zone[k]=zone[k]||{balls:0,runs:0,fours:0};z.balls++;z.runs+=r.run;if(r.run===4)z.fours++}});
Object.entries(pace).forEach(([k,v])=>{const [pl,ty]=k.split('|');rows.push(Object.assign({kind:'pace',player:pl,type:ty},v))});
Object.entries(style).forEach(([k,v])=>{const [pl,st]=k.split('|');rows.push(Object.assign({kind:'style',player:pl,style:st},v))});
const labels=['Straight to long-off','Cover','Point to third man','Fine leg','Square leg to midwicket','Long-on'];
['Phoenix','Ahmed'].forEach(pl=>{for(let i=0;i<6;i++){const z=zone[pl+'|'+i]||{balls:0,runs:0,fours:0};rows.push({kind:'zone',player:pl,zone:i,label:labels[i],balls:z.balls,runs:z.runs,fours:z.fours})}});
return JSON.stringify(rows);
})()
