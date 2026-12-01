(async()=>{
 const hub='https://balagan.live',mount=document.querySelector('#mount');
 const message=(type,height)=>parent.postMessage({sponsor:type,height},'*');
 const video=location.hash==='#video';
 const preview=new URLSearchParams(location.search).has('sample');
 const {subscribed,hidden,rows}=preview?{subscribed:false,hidden:false,rows:[]}:await fetch('/api/sponsors/feed?format='+(video?'video':'image')).then(r=>r.json());
 const media=(r,n=0)=>['sample','buy'].includes(r.id)?['/arcade/tiny-roamy.jpg','/arcade/snow-rescue.webp'][n]:'/api/sponsors/media?'+new URLSearchParams({id:r.id,n});
 const log=(r,event)=>!['sample','buy'].includes(r.id)&&navigator.sendBeacon('/api/sponsors/event',new URLSearchParams({id:r.id,event}));
 const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
 const button=(label,fn)=>{const b=el('button',label);b.onclick=fn;return b};
 if(hidden||(!rows.length&&video))return message('close');
 const samples=!rows.length;
 if(samples)rows.push(
  {id:'sample',sponsor:'Preview an image ad',copy:'An example of how your cover, gallery and message appear to players.',link:hub+'/ads',count:2},
  {id:'buy',sponsor:'Buy an ad slot',link:hub+'/ads?pick=image#packages',count:1}
 );
 if(video){
  if(Date.now()-Number(localStorage.getItem('bal-ad-last')||0)<1800000)return message('close');
  let pool=rows.filter(r=>r.id!==localStorage.getItem('bal-ad-id'));if(!pool.length)pool=rows;
  let pick=Math.random()*pool.reduce((a,r)=>a+r.weight,0);const r=pool.find(row=>(pick-=row.weight)<=0)||pool.at(-1);
  const film=el('section');film.id='film';const v=el('video');v.muted=true;v.playsInline=true;v.src=media(r);
  const skip=button('Skip',()=>{log(r,'skip');message('close')});skip.disabled=!subscribed;
  const link=el('a',r.sponsor);link.href=r.link;link.target='_blank';link.rel='sponsored noopener';link.style.color='white';link.onclick=()=>log(r,'click');
  film.append(el('p','Sponsored'),link,el('p',r.copy),v,button('Sound',()=>v.muted=!v.muted),skip);mount.append(film);
  let watched=0,last=0,started=false,logged=false,stall;
  const watchdog=()=>{clearTimeout(stall);stall=setTimeout(()=>message('close'),7000)};
  v.onplaying=()=>{clearTimeout(stall);if(started)return;started=true;localStorage.setItem('bal-ad-last',Date.now());localStorage.setItem('bal-ad-id',r.id);log(r,'start')};
  v.ontimeupdate=()=>{if(!document.hidden&&!v.seeking)watched+=Math.max(0,Math.min(.6,v.currentTime-last));last=v.currentTime;if(watched>=15&&!logged){logged=true;log(r,'watched15')}skip.disabled=!subscribed&&!logged;skip.textContent=skip.disabled?'Skip in '+Math.ceil(15-watched)+'s':'Skip'};
  v.onended=()=>{log(r,'complete');message('close')};v.onerror=()=>message('close');v.onwaiting=watchdog;message('video');watchdog();await v.play().catch(()=>message('close'));return;
 }
 const rail=el('div');rail.id='rail';const track=el('div');track.className='track';
 let paused=matchMedia('(prefers-reduced-motion: reduce)').matches,offset=0,hover=false;
 const pause=button(paused?'Play':'Pause',()=>{paused=!paused;if(!paused)windowEl.scrollLeft=0;pause.textContent=paused?'Play':'Pause'});
 const windowEl=el('div');windowEl.className='rail-viewport';windowEl.append(track);
 windowEl.addEventListener('pointerdown',()=>{hover=true;});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])windowEl.addEventListener(type,()=>{hover=false;});
 const engine=el('span','Sponsored');engine.className='engine';rail.append(pause,engine,windowEl);mount.append(rail);
 let first=0,open=false,previewTimer;
 const display=r=>{
  if(open)return;open=true;log(r,'open');message('gallery');
  const box=el('dialog'),img=el('img');img.id='preview';let n=0;const slide=delta=>{n=(n+delta+r.count)%r.count;img.src=media(r,n)};slide(0);
  const link=el('a','Visit '+r.sponsor);link.href=r.link;link.rel='sponsored noopener';link.target='_blank';link.onclick=()=>log(r,'click');
  box.append(el('h2',r.sponsor),img,button('Previous',()=>slide(-1)),button('Next',()=>slide(1)),el('p',r.copy),link,button('Close',()=>box.close()));let touch;img.ontouchstart=e=>touch=e.touches[0].clientX;img.ontouchend=e=>{const d=e.changedTouches[0].clientX-touch;if(Math.abs(d)>30)slide(d<0?1:-1)};
  mount.append(box);box.onclose=()=>{box.remove();open=false;message('rail',60)};box.showModal();
 };
 const seen=new Set(),observer=new IntersectionObserver(es=>es.forEach(e=>{if(e.intersectionRatio>=.5&&!seen.has(e.target.dataset.id)){seen.add(e.target.dataset.id);log({id:e.target.dataset.id},'impression')}}),{threshold:.5});
 function append(){const r=rows[first++%rows.length],b=button(Array.from(r.sponsor).slice(0,35).join(''),()=>{if(r.id==='buy'){if(parent===window)location.href=r.link;else parent.postMessage({sponsor:'buy-image'},'*');}else display(r)});b.className='wagon';b.onpointerenter=e=>{if(e.pointerType==='mouse'&&r.id!=='buy')previewTimer=setTimeout(()=>display(r),600)};b.onpointerleave=()=>clearTimeout(previewTimer);b.dataset.id=r.id;const img=el('img');img.src=media(r);img.alt='';b.prepend(img);track.append(b);observer.observe(b)}
 const fill=()=>{
  const minimum=windowEl.clientWidth+offset+520;
  while((!track.firstChild||track.scrollWidth<minimum)&&track.children.length<40)append();
 };
 new ResizeObserver(fill).observe(windowEl);
 fill();
 rail.onmouseenter=()=>hover=true;rail.onmouseleave=()=>hover=false;
 windowEl.addEventListener('scroll',()=>{if(windowEl.scrollLeft>0){paused=true;pause.textContent='Play'}});
 let last=0;function frame(t){if(!paused&&!hover&&!open&&!document.hidden&&!rail.contains(document.activeElement)&&rows.length>0){offset+=Math.min(.05,(t-last)/1000)*30;const w=track.firstChild.getBoundingClientRect().width+8;if(offset>=w){observer.unobserve(track.firstChild);track.firstChild.remove();append();offset-=w;fill()}track.style.transform='translateX(-'+offset+'px)'}last=t;requestAnimationFrame(frame)}message('rail',60);requestAnimationFrame(frame);
})().catch(()=>parent.postMessage({sponsor:'close'},'*'));
