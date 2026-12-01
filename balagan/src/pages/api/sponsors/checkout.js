import {bindings,signedIn} from '../../../lib/hub.mjs';
import {now} from '../../../lib/sponsors.mjs';
import {stripe,checkoutParams} from '../../../lib/stripe.mjs';
export const prerender=false;
export async function POST({request,url,cookies}){
 if(request.headers.get('Origin')!==url.origin)return new Response(null,{status:403});
 const actor=await signedIn(cookies);if(!actor)return Response.redirect(url.origin+'/signin',303);
 const id=(await request.formData()).get('id'),db=bindings.DB,t=now();
 const row=await db.prepare('SELECT * FROM ad_campaigns WHERE id=? AND owner=?').bind(id,actor.user.id).first();
 if(!row||row.starts<t+2100)return new Response('Booking window closed',{status:409});
 if(row.session&&row.state==='held'){const s=await stripe(bindings.STRIPE_SECRET_KEY,'checkout/sessions/'+row.session);if(s.status==='open')return Response.redirect(s.url,303)}
 const cap=row.format==='image'?323:232;
 const held=await db.prepare(`UPDATE ad_campaigns SET state='held',hold_until=? WHERE id=? AND state='approved' AND
 NOT EXISTS (WITH booked AS (SELECT starts,ends FROM ad_campaigns WHERE format=? AND (state='paid' OR (state='held' AND hold_until>unixepoch())) AND starts<? AND ends>?), times(t) AS (SELECT ? UNION SELECT starts FROM booked WHERE starts>=?) SELECT 1 FROM times WHERE (SELECT count(*) FROM booked WHERE starts<=t AND ends>t)>=?)`).bind(t+2100,id,row.format,row.ends,row.starts,row.starts,row.starts,cap).run();
 if(!held.meta.changes)return new Response('Interval unavailable or awaiting review',{status:409});
 const params=checkoutParams({id,offer:{name:'Balagan '+row.format+' sponsorship · '+row.hours+' hours',cents:row.cents},origin:url.origin});
 params.set('metadata[app]','balagan-sponsor');params.set('payment_intent_data[metadata][app]','balagan-sponsor');
 params.set('expires_at',String(t+1850));params.set('success_url',url.origin+'/sponsors');params.set('cancel_url',url.origin+'/sponsors');
 const s=await stripe(bindings.STRIPE_SECRET_KEY,'checkout/sessions',params,'ad-'+id+'-'+t);
 await db.prepare('UPDATE ad_campaigns SET session=? WHERE id=?').bind(s.id,id).run();
 return Response.redirect(s.url,303);
}
