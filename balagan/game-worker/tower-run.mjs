import {newRun,advance} from './tower-rules.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export class TowerRewardRun {
 constructor(state,env){this.queue=Promise.resolve();this.storage=state.storage;this.env=env;this.ready=state.blockConcurrencyWhile(async()=>{this.run=await state.storage.get('run')||null})}
 fetch(request){const pending=this.queue.then(()=>this.handle(request));this.queue=pending.catch(()=>{});return pending}
 async handle(request){
  await this.ready;const data=await request.json();const now=Date.now();
  if(data.action==='start'){
   if(this.run)return this.run.userId===data.userId?reply({ok:true,seq:this.run.seq}):reply({error:'run-owner'},403);
   const entry=await this.env.DB.prepare("SELECT 1 FROM game_entries WHERE game='tower-jumper' AND user_id=? AND round_id=? AND state='spent' AND (cost=10 OR (cost=0 AND free_day LIKE 'pass:%'))").bind(data.userId,data.runId).first();
   if(!entry)return reply({error:'paid-entry-required'},409);
   this.run={userId:data.userId,runId:data.runId,started:now,seq:0,sim:newRun(),awarded:0};await this.storage.put('run',this.run);return reply({ok:true,seq:0});
  }
  const r=this.run;if(!r||r.userId!==data.userId||r.runId!==data.runId)return reply({error:'run-not-found'},404);
  if(data.action!=='advance')return reply({error:'action'},400);
  if(!Number.isSafeInteger(data.seq)||data.seq<1)return reply({error:'sequence'},400);
  if(data.seq<=r.seq)return reply({ok:true,duplicate:true,seq:r.seq,cleared:r.sim.cleared,earned:r.awarded*5,ended:r.sim.ended});
  if(data.seq!==r.seq+1)return reply({error:'sequence-gap',expected:r.seq+1},409);
  if(!Array.isArray(data.frames)||data.frames.length<1||data.frames.length>300||data.frames.some(b=>!Number.isSafeInteger(b)||b<0||b>1023))return reply({error:'controls'},400);
  if(r.sim.ticks+data.frames.length>Math.floor((now-r.started)/1000*60)+60)return reply({error:'run-too-fast'},409);
  for(const bits of data.frames)advance(r.sim,bits);
  // Only landings computed by the server can create grants. Client counts are ignored.
  const milestones=Math.floor(r.sim.cleared/25),nowSec=Math.floor(now/1000);
  for(let m=r.awarded+1;m<=milestones;m++){
   const key=`tower-reward:${r.runId}:${m}:${r.userId}`;
   await this.env.DB.prepare(`INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at)
    SELECT ?,user_id,5,NULL,? FROM game_entries WHERE game='tower-jumper' AND user_id=? AND round_id=? AND state='spent' AND (cost=10 OR (cost=0 AND free_day LIKE 'pass:%'))`).bind(key,nowSec,r.userId,r.runId).run();
   r.awarded=m;
  }
  r.seq=data.seq;await this.storage.put('run',r);
  return reply({ok:true,seq:r.seq,cleared:r.sim.cleared,earned:r.awarded*5,ended:r.sim.ended});
 }
}
