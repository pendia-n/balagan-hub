import {campaignWeight} from '../../../lib/ad-weight.mjs';
import {bindings,signedIn} from '../../../lib/hub.mjs';
import {availableAdSlots,plan} from '../../../lib/sponsors.mjs';
export const prerender=false;
const gameOrigin=(origin)=>/^https:\/\/[a-z0-9-]+\.balagan\.live$/i.test(origin||'');
export async function GET({cookies,url,request}){
 const origin=request.headers.get('Origin')||'';
 const game=url.searchParams.get('scope')==='game'&&gameOrigin(origin);
 const id=(await signedIn(cookies))?.user.id, db=bindings.DB, subscribed=Boolean(await plan(db,id));
 const hidden=subscribed&&Boolean((await db.prepare('SELECT hidden FROM ad_settings WHERE owner=?').bind(id).first())?.hidden);
 const format=game?'image':url.searchParams.get('format')==='video'?'video':'image';
 const {results}=hidden&&format==='image'&&!game?{results:[]}:await db.prepare(`SELECT c.id,c.slot,c.sponsor,c.copy,c.link,c.cents,c.assets,c.ends, (SELECT max(CASE offer_id WHEN 'wallet-two-year' THEN .2 WHEN 'wallet-annual' THEN .1 ELSE 0 END) FROM billing_entitlements b WHERE b.user_id=c.owner AND b.status='active' AND b.paid_until>unixepoch()) bonus FROM ad_campaigns c WHERE c.state='paid' AND c.format=? AND c.starts<=unixepoch() AND c.ends>unixepoch() ORDER BY CASE WHEN c.format='image' THEN COALESCE((SELECT sum(count) FROM ad_views WHERE campaign=c.id AND event='impression' AND day=date('now')),0) ELSE 0 END,random()`).bind(format).all();
 const rows=results.map(r=>({id:r.id,slot:r.slot,sponsor:r.sponsor,copy:r.copy,link:r.link,count:JSON.parse(r.assets).length,ends:r.ends,weight:campaignWeight(r)}));
 const availableSlots=game||hidden||format!=='image'?[]:await availableAdSlots(db,'image');
 const headers={'Cache-Control':'private, no-store'};
 if(game){headers['Access-Control-Allow-Origin']=origin;headers.Vary='Origin';}
 return Response.json({subscribed,hidden,rows,availableSlots},{headers});
}
