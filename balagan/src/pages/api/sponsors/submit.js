import {videoDuration} from '../../../lib/video-duration.mjs';
import {bindings,signedIn} from '../../../lib/hub.mjs';
export const prerender=false;
export async function POST({request,url,cookies}){
 if(request.headers.get('Origin')!==url.origin)return new Response(null,{status:403});
 const login=await signedIn(cookies);if(!login)return Response.redirect(url.origin+'/signin',303);
 if(Number(request.headers.get('Content-Length')||Infinity)>65*1024*1024)return new Response('Upload exceeds 64 MiB',{status:413});
 const form=await request.formData(),format=form.get('format'),id=String(form.get('id')||'');
 const sponsor=String(form.get('sponsor')||'').trim(),copy=String(form.get('copy')||'').trim(),link=String(form.get('link')||'');
 let validLink=false;try{validLink=new URL(link).protocol==='https:'}catch{}
 const booked=await bindings.DB.prepare("SELECT id,format,assets FROM ad_campaigns WHERE id=? AND owner=? AND state IN ('paid_draft','changes')").bind(id,login.user.id).first();
 if(!booked||booked.format!==format)return new Response('Choose a paid slot from My Ads.',{status:409});
 if(!validLink||!copy||copy.length>500||!sponsor||Array.from(sponsor).length>35)return new Response('Check the title, message and destination link.',{status:400});
 const files=form.getAll('media'),video=format==='video';
 if(!files.length||files.length>(video?1:5))return new Response('Choose one video or up to five images',{status:400});
 const upload=crypto.randomUUID(),assets=[];
 for(const file of files){
  if(!(file instanceof File)||!file.size||file.size>(video?64*1024*1024:5000000))return new Response('Invalid media size',{status:400});
  const h=new Uint8Array(await file.slice(0,16).arrayBuffer()),ascii=String.fromCharCode(...h);
  const type=h[0]===255&&h[1]===216&&h[2]===255?'image/jpeg':ascii.startsWith('\x89PNG\r\n\x1a\n')?'image/png':ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP'?'image/webp':ascii.slice(4,8)==='ftyp'?'video/mp4':'';
  if(!type||video!==(type==='video/mp4'))return new Response('Use JPEG, PNG, WebP or MP4',{status:400});
  if(video){try{await videoDuration(file)}catch{return new Response('Upload a non-fragmented MP4 with a video track no longer than 180 seconds.',{status:400})}}
  assets.push({key:'sponsors/'+id+'/'+upload+'/'+assets.length,type});
 }
 try{
  for(const [i,file] of files.entries())await bindings.PROMOS.put(assets[i].key,file.stream(),{httpMetadata:{contentType:assets[i].type}});
  const changed=await bindings.DB.prepare("UPDATE ad_campaigns SET sponsor=?,copy=?,link=?,assets=?,state='paid_review',cleaned=0 WHERE id=? AND owner=? AND state IN ('paid_draft','changes')").bind(sponsor,copy,link,JSON.stringify(assets),id,login.user.id).run();
  if(!changed.meta.changes)throw Error('Ad already submitted');
 }catch(e){await bindings.PROMOS.delete(assets.map(a=>a.key));throw e}
 const oldAssets=JSON.parse(booked.assets);
 if(oldAssets.length)await bindings.PROMOS.delete(oldAssets.map(asset=>asset.key));
 return Response.redirect(url.origin+'/ads',303);
}
