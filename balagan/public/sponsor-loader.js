(()=>{
 if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',start,{once:true});return;}
 start();
 function start(){
 if(window.top!==window||document.querySelector('[data-sponsor-frame]'))return;
 const hub='https://balagan.live',home=location.origin===hub;
 function frame(kind){
  const f=document.createElement('iframe');f.dataset.sponsorFrame=kind;f.title=kind==='video'?'Return sponsor':'Sponsor train';f.src=hub+'/sponsor-frame.html#'+kind;f.allow='autoplay';f.style.cssText='display:block;width:100%;height:0;border:0;';
  const header=document.querySelector('header');
  const compact=false;
  if(compact&&header)header.append(f);else if(header)header.after(f);else document.body.prepend(f);
  const close=()=>{window.removeEventListener('message',onMessage);f.remove()};
  function onMessage(e){if(e.origin!==hub||e.source!==f.contentWindow)return;const type=e.data?.sponsor;
   if(type==='close')close();
   if(type==='buy-image'&&Number.isInteger(e.data.slot)&&e.data.slot>0&&e.data.slot<=323)location.assign(hub+'/ads?pick=image&slot='+e.data.slot+'#packages');
   if(type==='rail')f.style.cssText=compact?'display:block;flex:0 0 100%;width:100%;height:60px;border:0;position:relative;':'display:block;width:100%;height:60px;border:0;position:relative;';
   if(type==='rail'&&compact&&header)header.style.flexWrap='wrap';
   if(type==='gallery'||type==='video')f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483640;background:#201827;';
  }
  window.addEventListener('message',onMessage);
  document.addEventListener('astro:before-swap',close,{once:true});
 }
 frame('image');
 if(home)document.addEventListener('astro:page-load',()=>{if(!document.querySelector('[data-sponsor-frame=image]'))frame('image');});
 if(home&&location.pathname==='/'){
  try{const source=new URL(document.referrer);if(source.protocol==='https:'&&source.hostname.endsWith('.balagan.live')&&performance.getEntriesByType('navigation')[0]?.type==='navigate')frame('video')}catch{}
 }
}
})();
