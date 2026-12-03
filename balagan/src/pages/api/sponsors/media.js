import {bindings} from '../../../lib/hub.mjs';
export const prerender=false;
const gameOrigin=(origin)=>/^https:\/\/[a-z0-9-]+\.balagan\.live$/i.test(origin||'');
export async function GET({url,request}){
 const origin=request.headers.get('Origin')||'';
 const cors=gameOrigin(origin);
 const corsHeaders=cors?{'Access-Control-Allow-Origin':origin,Vary:'Origin'}:{};
 const row=await bindings.DB.prepare("SELECT assets FROM ad_campaigns WHERE id=? AND state='paid' AND starts<=unixepoch() AND ends>unixepoch()").bind(url.searchParams.get('id')).first();
 const a=row&&JSON.parse(row.assets)[Number(url.searchParams.get('n'))];if(!a)return new Response(null,{status:404});
 const obj=await bindings.PROMOS.get(a.key,{range:request.headers});if(!obj)return new Response(null,{status:404});
 const headers=new Headers({'Content-Type':a.type,'Cache-Control':'private, no-store','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff',...corsHeaders});
 if(obj.range&&'offset' in obj.range){const {offset,length}=obj.range;headers.set('Content-Range',`bytes ${offset}-${offset+length-1}/${obj.size}`);headers.set('Content-Length',String(length));return new Response(obj.body,{status:206,headers})}
 headers.set('Content-Length',String(obj.size));return new Response(obj.body,{headers});
}
