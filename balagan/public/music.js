(() => {
 const hub='https://balagan.live', host=location.hostname;
 if(!host.endsWith('.balagan.live') && host!=='balagan.live') return;
 if(['bar.ara','wemember','sorriest','comfor-eat'].some(name=>host===name+'.balagan.live')) return;
 const aggressive=['allways-luck','word-spell','echo-deep','air-death','no-telegram','weight-crack','height-lego','pair-us'];
 const track=aggressive.some(name=>host===name+'.balagan.live')?'rock': /^(tiny-roamy|slow-vill|drift-in|parcel-fly)\./.test(host)?'winning':'cove';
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
  if(header){
   button.style.cssText='flex:none;align-self:center;white-space:nowrap;font:inherit;min-height:32px;height:34px;padding:.2rem .55rem;pointer-events:auto;';
   (header.querySelector('nav')||header).append(button);
  }else{
   button.style.cssText='position:fixed;top:.35rem;right:.45rem;z-index:20;height:34px;padding:.2rem .55rem;';
   document.body.append(button);
  }
 }
 const positionKey='balagan:music:'+track;
 let resume=0;
 try { resume=Number(sessionStorage.getItem(positionKey)||0); } catch {}
 audio.addEventListener('loadedmetadata',()=>{if(resume>0&&Number.isFinite(audio.duration))audio.currentTime=resume%audio.duration;},{once:true});
 function sync(){
  const playing=!audio.paused&&audio.readyState>=HTMLMediaElement.HAVE_FUTURE_DATA;
  button.dataset.l10n=muted()?'Music off':playing?'Music on':'Play music';
  button.textContent=window.balaganText?.(button.dataset.l10n)??button.dataset.l10n;
  button.setAttribute('aria-pressed',String(playing));
 }
 function play(){if(!muted()&&!document.hidden)void audio.play().catch(sync);}
 button.addEventListener('click',()=>{
  const enable=muted()||audio.paused;
  document.cookie=cookie+'='+(enable?'on':'off')+'; Path=/; Domain=balagan.live; Max-Age=31536000; SameSite=Lax; Secure';
  if(enable)play();else audio.pause();
  sync();
 });
 function activate(event){
  if(event.target!==button)play();
 }
 document.addEventListener('pointerdown',activate,{passive:true});
 document.addEventListener('keydown',activate);
 audio.addEventListener('playing',sync);audio.addEventListener('pause',sync);audio.addEventListener('waiting',sync);audio.addEventListener('error',sync);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause();else play();});
 window.addEventListener('pagehide',()=>{try { sessionStorage.setItem(positionKey,String(audio.currentTime)); } catch {} audio.pause();});
 window.addEventListener('pageshow',play);
 sync();play();
})();
