import {bindings,signedIn} from '../../../lib/hub.mjs';
import {availableAdSlots,plan} from '../../../lib/sponsors.mjs';
export const prerender=false;
export async function GET({cookies,url}){
 const id=(await signedIn(cookies))?.user.id, db=bindings.DB, subscribed=Boolean(await plan(db,id));
 const hidden=subscribed&&Boolean((await db.prepare('SELECT hidden FROM ad_settings WHERE owner=?').bind(id).first())?.hidden);
 const format=url.searchParams.get('format')==='video'?'video':'image';
 const {results}=hidden&&format==='image'?{results:[]}:await db.prepare(`SELECT c.id,c.slot,c.sponsor,c.copy,c.link,c.cents,c.assets, (SELECT max(CASE offer_id WHEN 'wallet-two-year' THEN .2 WHEN 'wallet-annual' THEN .1 ELSE 0 END) FROM billing_entitlements b WHERE b.user_id=c.owner AND b.status='active' AND b.paid_until>unixepoch()) bonus FROM ad_campaigns c WHERE c.state='paid' AND c.format=? AND c.starts<=unixepoch() AND c.ends>unixepoch() ORDER BY CASE WHEN c.format='image' THEN COALESCE((SELECT sum(count) FROM ad_views WHERE campaign=c.id AND event='impression' AND day=date('now')),0) ELSE 0 END,random()`).bind(format).all();
 const rows=results.map(r=>({id:r.id,slot:r.slot,sponsor:r.sponsor,copy:r.copy,link:r.link,count:JSON.parse(r.assets).length,weight:1+.3*Math.min(1,Math.max(0,(r.cents-13000)/107000))+(r.bonus||0)}));
 const availableSlots=hidden||format!=='image'?[]:await availableAdSlots(db,'image');
 return Response.json({subscribed,hidden,rows,availableSlots},{headers:{'Cache-Control':'private, no-store'}});
}
