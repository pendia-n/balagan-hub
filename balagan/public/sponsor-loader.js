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
 const invite=document.createElement('iframe');invite.src=hub+'/pair-invites';invite.title='Pair Us invitations';invite.style.cssText='position:fixed;right:16px;bottom:18px;width:290px;height:90px;border:0;z-index:90;display:none';document.body.append(invite);
 let hasInvite=false;
 const visible=element=>element&&!element.hidden&&element.getBoundingClientRect().height>0&&getComputedStyle(element).display!=='none';
 const playing=()=>document.body.dataset.playing==='true'||document.querySelector('[data-playing="true"]')||['#play','#game:not([hidden])','.flight-tools','.duel-play','.island-hud'].some(selector=>visible(document.querySelector(selector)));
 window.addEventListener('message',e=>{if(e.origin===hub&&e.source===invite.contentWindow&&e.data?.pairInvite==='visible')hasInvite=e.data.visible;});
 setInterval(()=>{invite.style.display=hasInvite&&!playing()?'block':'none'},500);
 const inviteGame={'pair-us.balagan.live':'pair-us','weight-crack.balagan.live':'weight-crack','height-lego.balagan.live':'height-lego','mosslight-cove.balagan.live':'mosslight-cove'}[location.hostname];
 const landing=inviteGame==='mosslight-cove'?(document.querySelector('#invite-slot')||document.querySelector('#arrival')):document.querySelector('#lobby');
 if(inviteGame&&landing){const composer=document.createElement('iframe');composer.src=hub+'/pair-invites#compose:'+inviteGame;composer.title='Invite players to '+inviteGame;composer.style.cssText='display:block;width:100%;height:155px;border:0;margin-top:18px';landing.append(composer);}
 frame('image');
 if(home)document.addEventListener('astro:page-load',()=>{if(!document.querySelector('[data-sponsor-frame=image]'))frame('image');});
 if(home&&location.pathname==='/'){
  try{const source=new URL(document.referrer);if(source.protocol==='https:'&&source.hostname.endsWith('.balagan.live')&&performance.getEntriesByType('navigation')[0]?.type==='navigate')frame('video')}catch{}
 }
}
})();
