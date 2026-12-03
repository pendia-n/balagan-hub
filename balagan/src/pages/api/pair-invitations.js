import {bindings,signedIn} from '../../lib/hub.mjs';
import {daily} from '../../lib/pair-schedule.mjs';
export const prerender=false;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const games={'pair-us':'https://pair-us.balagan.live','weight-crack':'https://weight-crack.balagan.live','height-lego':'https://height-lego.balagan.live'};
async function prune(){await bindings.DB.prepare('DELETE FROM pair_invitations WHERE expires<=unixepoch()').run();}
export async function GET({url}){
 const {results:active}=await bindings.DB.prepare('SELECT DISTINCT target_game,round FROM pair_invitations ORDER BY round LIMIT 10').all();
 await Promise.all(active.filter(row=>games[row.target_game]).map(async row=>{try{const response=await fetch(games[row.target_game]+'/api/round-ended?round='+encodeURIComponent(row.round));if(response.ok&&(await response.json()).ended)await bindings.DB.prepare('DELETE FROM pair_invitations WHERE target_game=? AND round=?').bind(row.target_game,row.round).run();}catch{}}));
 await prune();const {results}=await bindings.DB.prepare('SELECT id,username,message,target_game FROM pair_invitations ORDER BY id DESC LIMIT 10').all();return json({messages:results.reverse()});}
export async function POST({request,url,cookies}){
 if(request.headers.get('Origin')!==url.origin)return json({error:'Invalid origin.'},403);
 const actor=await signedIn(cookies);if(!actor)return json({error:'Sign in to Balagan to invite players.'},401);
 const body=await request.json().catch(()=>({})),target=String(body.game||'pair-us');if(!games[target])return json({error:'Choose a supported game.'},400);const message=String(body.message??'').trim();
 if(!message||[...message].length>50)return json({error:'Use 1–50 characters.'},400);
 const now=Date.now();const rounds=target==='pair-us'?['human','animal'].flatMap(mode=>[...daily('pair-us',now,mode),...daily('pair-us',now+86400000,mode)]):[...daily(target,now),...daily(target,now+86400000)];
 rounds.splice(0,rounds.length,...rounds.filter(r=>r.closes>now).sort((a,b)=>a.opens-b.opens));
 const round=rounds.find(r=>r.opens<=now)??rounds[0];await prune();
 if(!round)return json({error:'There is no upcoming round.'},409);
 const result=await bindings.DB.prepare(`INSERT INTO pair_invitations(owner,username,message,round,expires,target_game) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM pair_invitations WHERE owner=? AND created>unixepoch()-60)`).bind(actor.user.id,actor.user.username,message,round.id,Math.floor(round.closes/1000),target,actor.user.id).run();
 if(!result.meta.changes)return json({error:'Please wait one minute before sending another invitation.'},429);
 await bindings.DB.prepare('DELETE FROM pair_invitations WHERE id NOT IN (SELECT id FROM pair_invitations ORDER BY id DESC LIMIT 10)').run();
 return json({sent:true});
}
