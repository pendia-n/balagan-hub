import {bindings,signedIn} from '../../../lib/hub.mjs';
import {plan} from '../../../lib/sponsors.mjs';
export const prerender=false;
const gameOrigin=(origin)=>/^https:\/\/[a-z0-9-]+\.balagan\.live$/i.test(origin||'');
export async function OPTIONS({request,url}){
 const origin=request.headers.get('Origin')||'';
 if(origin!==url.origin&&!gameOrigin(origin))return new Response(null,{status:403});
 return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'}});
}
export async function POST({request,url,cookies}){
 const origin=request.headers.get('Origin')||'',game=gameOrigin(origin);
 if(origin!==url.origin&&!game)return new Response(null,{status:403});
 const data=await request.formData(),event=data.get('event');
 if(event==='preference'){
  if(origin!==url.origin)return new Response(null,{status:403});
  const id=(await signedIn(cookies))?.user.id;if(!await plan(bindings.DB,id))return new Response(null,{status:403});
  await bindings.DB.prepare('INSERT OR REPLACE INTO ad_settings VALUES(?,?)').bind(id,data.get('hidden')==='on'?1:0).run();
  return Response.redirect(url.origin+'/sponsors',303);
 }
 if(!['impression','open','click','start','watched15','complete','skip'].includes(event))return new Response(null,{status:400});
 await bindings.DB.prepare("INSERT INTO ad_views SELECT id,date('now'),?,1 FROM ad_campaigns WHERE id=? AND state='paid' AND starts<=unixepoch() AND ends>unixepoch() ON CONFLICT(campaign,day,event) DO UPDATE SET count=count+1").bind(event,data.get('id')).run();
 return new Response(null,{status:204,headers:game?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{}});
}
