(() => {
 const hub='https://balagan.live', host=location.hostname;
 if(!host.endsWith('.balagan.live') && host!=='balagan.live') return;
 if(['bar.ara','wemember','sorriest'].some(name=>host===name+'.balagan.live')) return;
 const aggressive=['allways-luck','word-spell','echo-deep','air-death','no-telegram','weight-crack','height-lego','pair-us'];
 const track=aggressive.some(name=>host===name+'.balagan.live')?'rock': /^(tiny-roamy|slow-vill|drift-in|parcel-fly|comfor-eat)\./.test(host)?'winning':'cove';
 const audio=new Audio(hub+'/api/music/'+track);audio.loop=true;audio.volume=.35;audio.preload='none';
 const cookie='balagan_music';
 const muted=()=>document.cookie.split('; ').includes(cookie+'=off');
 const existing=document.querySelector('button#music');
 const button=existing?.cloneNode(true)??document.createElement('button');
 button.type='button';button.dataset.balaganMusic='';
 if(existing)existing.replaceWith(button);
 else{
  button.style.cssText='display:block;margin:.4rem auto;font:inherit;min-height:36px;padding:4px 12px;';
  const header=document.querySelector('header');
  if(header?.classList.contains('mast')){
   button.style.cssText='font:inherit;border:1px solid currentColor;border-radius:.5rem;padding:.25rem .55rem;pointer-events:auto;';
   header.append(button);
  }else if(header)header.after(button);else document.body.prepend(button);
 }
 function sync(){button.removeAttribute('data-l10n');button.textContent=muted()?'Music off':'Music on';button.setAttribute('aria-pressed',String(!muted()));}
 function play(){if(!muted()&&!document.hidden)void audio.play().catch(()=>{});}
 button.addEventListener('click',()=>{document.cookie=cookie+'='+(muted()?'on':'off')+'; Path=/; Domain=balagan.live; Max-Age=31536000; SameSite=Lax; Secure';sync();if(muted())audio.pause();else play();});
 document.addEventListener('click',event=>{if(event.target!==button)play();},{once:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause();else {sync();play();}});
 window.addEventListener('pagehide',()=>audio.pause());
 sync();
})();
