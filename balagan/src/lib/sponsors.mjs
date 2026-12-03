import { stripe } from './stripe.mjs';

export const rates={image:{10:100,15:145,30:280,72:530,104:777,168:999},video:{10:130,25:180,50:320,120:650,240:1200}};
export const promotionEnds=Date.parse('2027-01-03T03:33:00+08:00');
export const promotionRates={image:{10:10,15:15,30:20,72:50,104:77,168:99},video:{10:30,25:80,50:120,120:150,240:200}};
export function adRates(at=Date.now()){return at<promotionEnds?promotionRates:rates;}
export const capacity={image:323,video:232};
const reservedStates="'checkout','paid_draft','paid_review','changes','queued','paid','held'";
export async function releaseUnusedSlots(db){
 await db.prepare(`UPDATE ad_campaigns SET slot=NULL
  WHERE slot IS NOT NULL AND ((state='paid' AND ends<=unixepoch()) OR (state='held' AND session IS NULL AND hold_until<=unixepoch()))`).run();
 await db.prepare(`UPDATE ad_campaigns SET state='checkout_closed'
  WHERE state='checkout' AND session IS NULL AND created<=unixepoch()-45`).run();
}
export async function availableAdSlots(db,format){
 const {results}=await db.prepare(`SELECT slot FROM ad_campaigns
  WHERE format=? AND state IN (${reservedStates}) AND (state!='paid' OR ends>unixepoch())
  AND (state!='checkout' OR session IS NOT NULL OR created>unixepoch()-45)
  AND (state!='held' OR session IS NOT NULL OR hold_until>unixepoch())`).bind(format).all();
 const occupied=new Set(results.map(row=>row.slot).filter(Boolean));
 const legacy=results.length-occupied.size;
 return Array.from({length:capacity[format]},(_,i)=>i+1).filter(slot=>!occupied.has(slot)).slice(legacy);
}
export async function reconcileExpiredAdCheckouts(env){
 if(!env.STRIPE_SECRET_KEY)return;
 const {results}=await env.DB.prepare(`UPDATE ad_campaigns SET hold_until=unixepoch()+120
  WHERE id IN (SELECT id FROM ad_campaigns WHERE state='checkout' AND session IS NOT NULL
   AND COALESCE(hold_until,created+1860)<=unixepoch() ORDER BY hold_until LIMIT 5)
  RETURNING session`).all();
 await Promise.allSettled(results.map(async ({session})=>{
  const checkout=await stripe(env.STRIPE_SECRET_KEY,'checkout/sessions/'+encodeURIComponent(session));
  if(checkout.status==='expired'||(checkout.status==='complete'&&checkout.payment_status==='paid')){
   const type=checkout.status==='expired'?'checkout.session.expired':'checkout.session.completed';
   await paidAd(env,{type,data:{object:checkout}});
  }
 }));
}
export const now=()=>Math.floor(Date.now()/1000);
export async function plan(db,id){
 if(!id)return null;
 return (await db.prepare("SELECT offer_id FROM billing_entitlements WHERE user_id=? AND offer_id LIKE 'wallet-%' AND status='active' AND paid_until>unixepoch() ORDER BY paid_until DESC LIMIT 1").bind(id).first())?.offer_id;
}
export async function collectAds(env){
 await releaseUnusedSlots(env.DB);
 for(const [format,limit] of Object.entries(capacity)){
  await env.DB.prepare(`UPDATE ad_campaigns SET state='paid',starts=unixepoch(),ends=unixepoch()+hours*3600 WHERE id IN
  (SELECT id FROM ad_campaigns WHERE state='queued' AND format=? ORDER BY created,id LIMIT
  (SELECT max(0,?-count(*)) FROM ad_campaigns WHERE format=? AND state='paid' AND ends>unixepoch()))`).bind(format,limit,format).run();
 }

 await env.DB.prepare("UPDATE ad_campaigns SET state='approved',hold_until=NULL WHERE state='held' AND session IS NULL AND hold_until<=unixepoch()").run();
 const {results}=await env.DB.prepare("SELECT id,assets FROM ad_campaigns WHERE cleaned=0 AND ((ends>0 AND ends<=unixepoch()) OR state='rejected') LIMIT 100").all();
 for(const row of results){
  const keys=JSON.parse(row.assets).map(asset=>asset.key);
  if(keys.length)await env.PROMOS.delete(keys);
  await env.DB.prepare('UPDATE ad_campaigns SET cleaned=1 WHERE id=?').bind(row.id).run();
 }
}
export async function paidAd(env,event){
 const s=event.data.object;
 if(s.metadata?.app!=='balagan-sponsor')return false;
 if(event.type==='checkout.session.expired'||event.type==='checkout.session.async_payment_failed'){
  await env.DB.prepare("UPDATE ad_campaigns SET state='checkout_closed' WHERE id=? AND (session=? OR session IS NULL) AND state='checkout'").bind(s.metadata.order_id,s.id).run();
  await env.DB.prepare("UPDATE ad_campaigns SET state='approved',session=NULL,hold_until=NULL WHERE id=? AND session=? AND state='held'").bind(s.metadata.order_id,s.id).run();
 }
 if(event.type==='checkout.session.completed' && s.payment_status!=='paid')await env.DB.prepare("UPDATE ad_campaigns SET hold_until=ends WHERE id=? AND session=? AND state='held'").bind(s.metadata.order_id,s.id).run();
 if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type) && s.payment_status==='paid'){
  if(s.mode!=='payment'||s.currency!=='usd')throw Error('Invalid ad payment');
  const delivery=await env.DB.prepare("UPDATE ad_campaigns SET state='paid_draft',session=? WHERE id=? AND cents=? AND (session IS NULL OR session=?) AND state='checkout'").bind(s.id,s.metadata.order_id,s.amount_total,s.id).run();
  if(delivery.meta.changes)return true;
  const existing=await env.DB.prepare("SELECT state FROM ad_campaigns WHERE id=? AND cents=? AND session=?").bind(s.metadata.order_id,s.amount_total,s.id).first();
  if(existing&&['paid_draft','paid_review','changes','queued'].includes(existing.state))return true;
  const result=await env.DB.prepare("UPDATE ad_campaigns SET state='paid' WHERE id=? AND cents=? AND session=? AND state IN ('held','paid')").bind(s.metadata.order_id,s.amount_total,s.id).run();
  if(!result.meta.changes)throw Error('Ad payment requires reconciliation');
 }
 return true;
}
