import {bindings} from '../../../lib/hub.mjs';
export const prerender=false;
export async function GET({params,request}){
 if(!['cove','rock','winning'].includes(params.track))return new Response(null,{status:404});
 const obj=await bindings.PROMOS.get('music/'+params.track+'.mp3',{range:request.headers});
 if(!obj)return new Response(null,{status:404});
 const headers=new Headers({'Content-Type':'audio/mpeg','Cache-Control':'public, max-age=86400','Accept-Ranges':'bytes','ETag':obj.httpEtag});
 if(request.headers.has('Range')&&obj.range&&'offset' in obj.range){
  const {offset,length}=obj.range;
  headers.set('Content-Range',`bytes ${offset}-${offset+length-1}/${obj.size}`);
  headers.set('Content-Length',String(length));
  return new Response(obj.body,{status:206,headers});
 }
 headers.set('Content-Length',String(obj.size));
 return new Response(obj.body,{headers});
}
