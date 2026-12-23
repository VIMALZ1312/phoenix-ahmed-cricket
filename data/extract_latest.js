// Run in the signed-in iB Cricket tab on a match-details page, ball-by-ball tab:
//   https://profile.ib.cricket/profile/match-details/<matchId>?matchDetailsTabs=3
// Finds the match model in React props, then builds per-ball rows (window.__R).
// From __R you can derive partnerships (wickets before the ball), spin vs fast (bowlersStyleDict),
// and wagon-wheel zones: screen angle = (ball_hit_angle - 180) mod 360, sector edges 0,30,90,180,270,330,360.
const root=document.getElementById('root')||document.body.firstElementChild;const key=Object.keys(root).find(k=>/reactContainer|InternalInstance/.test(k));let found=null,seen=new Set();const q=[root[key]];let n=0;
while(q.length&&n<80000&&!found){const f=q.pop();n++;if(!f||seen.has(f))continue;seen.add(f);const p=f.memoizedProps;if(p&&typeof p==='object'){for(const k of Object.keys(p)){const v=p[k];if(v&&typeof v==='object'&&v.matchBallByBallDetails){found=v;break}}}if(f.child)q.push(f.child);if(f.sibling)q.push(f.sibling)}
window.__M=found;const bb=found.matchBallByBallDetails.overDetailsDict['2'].oversList;const R=[];
bb.forEach((o,oi)=>(o.ball_details||[]).forEach(b=>{let s={};try{s=JSON.parse(b.ball_summary)}catch(e){}const sp=(b.ball_properties||[]).find(p=>p.property_name_enum==='SPEED');
R.push({ov:oi,bn:b.ball_no,u:(s.batsman_id||'').slice(0,4),st:(s.striker_bat_id||'').slice(0,4),ns:(s.non_striker_bat_id||'').slice(0,4),bw:(s.bowler_id||'').slice(0,4),run:b.ball_score,status:b.ball_status,ang:b.ball_hit_angle,hit:b.bat_hit_position,spd:sp?sp.value:0,ex:(s.score_details&&s.score_details.extras_score)||0,w:s.current_state&&s.current_state.wickets})}));
window.__R=R;
