import {videoDuration} from '../../../lib/video-duration.mjs';
import {bindings,signedIn} from '../../../lib/hub.mjs';
import {rates,now} from '../../../lib/sponsors.mjs';
export const prerender=false;
export async function POST({request,url,cookies}){
 if(request.headers.get('Origin')!==url.origin)return new Response(null,{status:403});
 const login=await signedIn(cookies);if(!login)return Response.redirect(url.origin+'/signin',303);
 if(Number(request.headers.get('Content-Length')||Infinity)>65*1024*1024)return new Response('Upload exceeds 64 MiB',{status:413});
 const form=await request.formData(),format=form.get('format'),hours=Number(form.get('hours')),cost=rates[format]?.[hours],starts=Math.floor(Date.parse(form.get('starts'))/1000);
 const sponsor=String(form.get('sponsor')||'').trim(),copy=String(form.get('copy')||'').trim(),link=String(form.get('link')||'');
 let validLink=false;try{validLink=new URL(link).protocol==='https:'}catch{}
 if(!cost||!validLink||!copy||copy.length>500||!sponsor||sponsor.length>80||!Number.isSafeInteger(starts)||starts<now()+3600)return new Response('Check campaign details. Start at least one hour from now.',{status:400});
 const files=form.getAll('media'),video=format==='video';
 if(!files.length||files.length>(video?1:5))return new Response('Choose one video or up to five images',{status:400});
 const id=crypto.randomUUID(),assets=[];
 for(const file of files){
  if(!(file instanceof File)||!file.size||file.size>(video?64*1024*1024:5000000))return new Response('Invalid media size',{status:400});
  const h=new Uint8Array(await file.slice(0,16).arrayBuffer()),ascii=String.fromCharCode(...h);
  const type=h[0]===255&&h[1]===216&&h[2]===255?'image/jpeg':ascii.startsWith('\x89PNG\r\n\x1a\n')?'image/png':ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP'?'image/webp':ascii.slice(4,8)==='ftyp'?'video/mp4':'';
  if(!type||video!==(type==='video/mp4'))return new Response('Use JPEG, PNG, WebP or MP4',{status:400});
  if(video){try{await videoDuration(file)}catch{return new Response('Upload a non-fragmented MP4 with a video track no longer than 180 seconds.',{status:400})}}
  assets.push({key:'sponsors/'+id+'/'+assets.length,type});
 }
 try{
  for(const [i,file] of files.entries())await bindings.PROMOS.put(assets[i].key,file.stream(),{httpMetadata:{contentType:assets[i].type}});
  await bindings.DB.prepare('INSERT INTO ad_campaigns(id,owner,format,sponsor,copy,link,hours,cents,starts,ends,assets) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,login.user.id,format,sponsor,copy,link,hours,cost*100,starts,starts+hours*3600,JSON.stringify(assets)).run();
 }catch(e){await bindings.PROMOS.delete(assets.map(a=>a.key));throw e}
 return Response.redirect(url.origin+'/sponsors',303);
}
