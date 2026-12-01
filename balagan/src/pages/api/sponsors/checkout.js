import {bindings,signedIn} from '../../../lib/hub.mjs';
import {rates,plan} from '../../../lib/sponsors.mjs';
import {stripe,checkoutParams} from '../../../lib/stripe.mjs';
export const prerender=false;

export async function POST({request,url,cookies}){
 if(request.headers.get('Origin')!==url.origin)return new Response(null,{status:403});
 const actor=await signedIn(cookies);
 if(!actor)return Response.redirect(url.origin+'/signin',303);
 const form=await request.formData();
 const format=form.get('format'),hours=Number(form.get('hours'));
 if(!['image','video'].includes(format)||!Object.hasOwn(rates[format],hours))return new Response('Choose an ad package.',{status:400});
 const db=bindings.DB,owner=actor.user.id,cents=rates[format][hours]*100;
 if(format==='video'&&!await plan(db,owner))return new Response('Video ads require an active Balagan subscription.',{status:403});
 const id=crypto.randomUUID();
 await db.prepare(`INSERT INTO ad_campaigns(id,owner,format,sponsor,copy,link,hours,cents,starts,ends,state,assets)
 VALUES(?,?,?,'','','',?,?,0,0,'checkout','[]')`).bind(id,owner,format,hours,cents).run();
 const params=checkoutParams({id,offer:{name:'Balagan '+format+' ad · '+hours+' hours',cents},origin:url.origin});
 params.set('metadata[app]','balagan-sponsor');
 params.set('payment_intent_data[metadata][app]','balagan-sponsor');
 params.set('success_url',url.origin+'/ads?checkout=returned');
 params.set('cancel_url',url.origin+'/ads?format='+format+'&hours='+hours);
 try{
  const session=await stripe(bindings.STRIPE_SECRET_KEY,'checkout/sessions',params,'ad-'+id);
  await db.prepare('UPDATE ad_campaigns SET session=? WHERE id=? AND session IS NULL').bind(session.id,id).run();
  return Response.redirect(session.url,303);
 }catch{
  return Response.redirect(url.origin+'/ads?checkout=failed',303);
 }
}
