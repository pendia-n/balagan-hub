import {bindings,signedIn} from '../../lib/hub.mjs';
import {daily} from '../../lib/pair-schedule.mjs';
export const prerender=false;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const games={'curious-marvel':'https://curious-marvel.balagan.live','pair-us':'https://pair-us.balagan.live','weight-crack':'https://weight-crack.balagan.live','height-lego':'https://height-lego.balagan.live','mosslight-cove':'https://mosslight-cove.balagan.live'};
const landingHosts={'curious-marvel':'curious-marvel.balagan.live','pair-us':'pair-us.balagan.live','weight-crack':'weight-crack.balagan.live','height-lego':'height-lego.balagan.live','mosslight-cove':'mosslight-cove.balagan.live'};
async function prune(){await bindings.DB.prepare('DELETE FROM pair_invitations WHERE expires<=unixepoch() OR (shown=1 AND shown_until<=unixepoch())').run();}
export async function GET({url}){
 await prune();
 let current=await bindings.DB.prepare('SELECT id,username,message,target_game,shown_until FROM pair_invitations WHERE shown=1 AND shown_until>unixepoch() ORDER BY id LIMIT 1').first();
 if(!current){
  for(let attempt=0;attempt<10;attempt++){
   const queued=await bindings.DB.prepare('SELECT id,target_game,round FROM pair_invitations WHERE shown=0 AND expires>unixepoch() ORDER BY id LIMIT 1').first();
   if(!queued)break;
   let ended=false;
   if(queued.target_game==='curious-marvel'){try{const r=await fetch(games[queued.target_game]+'/api/room-status?room='+encodeURIComponent(queued.round));ended=!r.ok||!(await r.json()).open;}catch{}}
   else if(queued.target_game!=='mosslight-cove'&&games[queued.target_game])try{const response=await fetch(games[queued.target_game]+'/api/round-ended?round='+encodeURIComponent(queued.round));ended=response.ok&&(await response.json()).ended===true;}catch{}
   if(ended){await bindings.DB.prepare('DELETE FROM pair_invitations WHERE target_game=? AND round=?').bind(queued.target_game,queued.round).run();continue;}
   current=await bindings.DB.prepare(`UPDATE pair_invitations SET shown=1,shown_until=unixepoch()+30 WHERE id=? AND NOT EXISTS(SELECT 1 FROM pair_invitations WHERE shown=1 AND shown_until>unixepoch()) RETURNING id,username,message,target_game,shown_until`).bind(queued.id).first();
   if(!current)current=await bindings.DB.prepare('SELECT id,username,message,target_game,shown_until FROM pair_invitations WHERE shown=1 AND shown_until>unixepoch() ORDER BY id LIMIT 1').first();
   if(current)break;
  }
 }
 if(!current)current=await bindings.DB.prepare('SELECT id,username,message,target_game,shown_until FROM pair_invitations WHERE shown=1 AND shown_until>unixepoch() ORDER BY id LIMIT 1').first();
 return json({message:current?{...current,expiresAt:current.shown_until*1000}:null});}
export async function POST({request,url,cookies}){
 if(request.headers.get('Origin')!==url.origin)return json({error:'Invalid origin.'},403);
 const actor=await signedIn(cookies);if(!actor)return json({error:'Sign in to Balagan to invite players.'},401);
 const body=await request.json().catch(()=>({})),target=String(body.game||'');if(!games[target]||body.source!==landingHosts[target])return json({error:'Send invitations from that game’s landing page.'},403);const message=target==='curious-marvel'?'Paint together · Room '+String(body.room??'').toUpperCase():String(body.message??'').trim();
 if(!message||[...message].length>50)return json({error:'Use 1–50 characters.'},400);
 const now=Date.now();let rounds;if(target==='curious-marvel'){const code=String(body.room??'').toUpperCase();const response=await fetch(games[target]+'/api/room-status?room='+encodeURIComponent(code)).catch(()=>null);const status=response?.ok?await response.json():null;if(!status?.open)return json({error:'This room is full, started or expired.'},409);rounds=[{id:code,opens:now,closes:status.expires}];}else if(target==='mosslight-cove'){const response=await fetch(games[target]+'/api/status').catch(()=>null);const status=response?.ok?await response.json().catch(()=>null):null;if(!status||!status.id||!Number.isFinite(status.closes))return json({error:'Mosslight Cove’s round calendar is unavailable.'},503);rounds=[{id:String(status.id),opens:now,closes:status.closes}];}else rounds=target==='pair-us'?['human','animal'].flatMap(mode=>[...daily('pair-us',now,mode),...daily('pair-us',now+86400000,mode)]):[...daily(target,now),...daily(target,now+86400000)];
 rounds.splice(0,rounds.length,...rounds.filter(r=>r.closes>now).sort((a,b)=>a.opens-b.opens));
 const round=rounds.find(r=>r.opens<=now)??rounds[0];await prune();
 if(!round)return json({error:'There is no upcoming round.'},409);
 const result=await bindings.DB.prepare(`INSERT INTO pair_invitations(owner,username,message,round,expires,target_game) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM pair_invitations)<10 AND NOT EXISTS(SELECT 1 FROM pair_invitations WHERE owner=? AND created>unixepoch()-60)`).bind(actor.user.id,actor.user.username,message,round.id,Math.floor(round.closes/1000),target,actor.user.id).run();
 if(!result.meta.changes){const recent=await bindings.DB.prepare('SELECT 1 AS recent FROM pair_invitations WHERE owner=? AND created>unixepoch()-60 LIMIT 1').bind(actor.user.id).first();return json({error:recent?'Please wait one minute before sending another invitation.':'The invitation line is full. Please try again when a message expires.'},429);}
 return json({sent:true});
}
