// Deterministic rules shared by the browser and wallet verifier. One unit = one metre.
export const TICK=1/60;
export const platformAt=index=>({index,x:index?Math.sin(index*.85)*9:0,z:18-index*76,y:index?Math.sin(index*.7)*4:0,width:20,depth:20});
export const crossingAt=index=>{const a=platformAt(index),b=platformAt(index+1),type=['ladder','steps','zip','wall','bounce'][index%5];return {a,b,type,start:{x:a.x,z:a.z-9,y:a.y+.15},end:{x:b.x,z:b.z+(type==='ladder'?10.7:9),y:b.y+.15}}};
export const newRun=()=>({x:0,y:.15,z:18,vx:0,vy:0,vz:0,grounded:true,coyote:.12,jumpBuffer:0,dashLeft:0,dashCooldown:0,cleared:0,ticks:0,ended:false,traversal:null,action:'Run',grip:100,slide:0});
const mix=(a,b,t)=>a+(b-a)*t;
export function routeSurfaces(index){const c=crossingAt(index);if(c.type!=='steps')return [];return Array.from({length:8},(_,j)=>{const t=(j+1)/9;return {x:mix(c.start.x,c.end.x,t),z:mix(c.start.z,c.end.z,t),y:mix(c.start.y,c.end.y,t)+Math.sin(t*Math.PI)*1.5-.15,width:7,depth:4.5,index}})}
export function advance(s,bits){
 if(s.ended)return s;
 const dt=TICK;s.ticks++;s.dashCooldown=Math.max(0,s.dashCooldown-dt);s.coyote=s.grounded?.14:Math.max(0,s.coyote-dt);s.jumpBuffer=bits&128?.16:Math.max(0,s.jumpBuffer-dt);s.slide=bits&256? .35:Math.max(0,s.slide-dt);
 const forward=(bits&4?1:0)-(bits&8?1:0),sx=(bits&2?1:0)-(bits&1?1:0),c=crossingAt(s.cleared);
 if(s.traversal){const t=s.traversal;
  if(t.phase==='climb'){
   if(forward>0||bits&512){s.y=Math.min(c.b.y+.15,s.y+3.5*dt);s.action='Climb';if(s.y>=c.b.y+.15){t.phase='mantle';s.action='Mantle'}}
   return s;
  }
  if(t.phase==='mantle'){s.action='Mantle';s.z=Math.max(c.b.z+8,s.z-3.5*dt);s.x=c.b.x;if(s.z<=c.b.z+8){s.grounded=true;s.cleared++;s.traversal=null;s.grip=100}return s;}
  const length=Math.hypot(c.end.x-c.start.x,c.end.z-c.start.z),speed=t.type==='zip'?16:t.type==='wall'?12:t.type==='bounce'?18:5.5;
  if(t.type==='wall'){s.grip=Math.max(0,s.grip-dt*10);if(!s.grip){s.traversal=null;s.vy=-5;s.action='Grip lost';return s;}}
  t.progress=Math.max(0,Math.min(1,t.progress+forward*speed/length*dt));
  s.x=mix(c.start.x,c.end.x,t.progress);s.z=mix(c.start.z,c.end.z,t.progress);
  const midY=c.b.y-11;
  s.y=t.type==='ladder'?mix(c.start.y,midY,t.progress):mix(c.start.y,c.end.y,t.progress)+(t.type==='bounce'?Math.sin(t.progress*Math.PI)*13:t.type==='zip'?0:Math.sin(t.progress*Math.PI)*1.5);
  s.action=t.type==='ladder'?'Ladder bridge':t.type==='zip'?'Zipline':t.type==='wall'?'Wall-run':'Bounce';
  s.vx=s.vz=s.vy=0;s.grounded=false;
  if(t.progress>=1){if(t.type==='ladder'){t.phase='climb';s.action='Climb'}else{s.x=c.b.x;s.z=c.b.z+8;s.y=c.b.y+.15;s.cleared++;s.grounded=true;s.traversal=null;s.grip=100}}
  return s;
 }
 // Interact at a route entrance. Long crossings have authored traversals, never impossible jumps.
 if(c.type!=='steps'&&Math.abs(s.x-c.start.x)<4&&Math.abs(s.z-c.start.z)<3&&forward>0&&(bits&(512|128|64)||c.type==='ladder')){
  s.traversal={type:c.type,progress:0,phase:'cross'};s.action='Traverse';return s;
 }
 const speed=s.slide?12:bits&16?11:8.2,len=Math.max(1,Math.hypot(sx,forward));
 if(bits&64&&s.dashCooldown<=0){s.dashLeft=.16;s.dashCooldown=.9;s.vz=-22;s.vy=Math.max(0,s.vy)}
 if(s.jumpBuffer>0&&s.coyote>0){s.vy=11.5;s.grounded=false;s.coyote=0;s.jumpBuffer=0;s.action='Jump'}
 if(s.dashLeft>0){s.dashLeft-=dt;s.vy=Math.max(s.vy,0)}else{const rate=1-Math.exp(-10*(s.grounded?1:.6)*dt);s.vx+=(sx/len*speed-s.vx)*rate;s.vz+=(-forward/len*speed-s.vz)*rate;s.vy=Math.max(-40,s.vy-(s.vy>0&&!(bits&32)?58:30)*dt)}
 const prevY=s.y;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;s.grounded=false;
 const near=Math.max(0,Math.round((18-s.z)/76));
 const surfaces=[];for(let i=Math.max(0,near-1);i<=near+1;i++)surfaces.push(platformAt(i),...routeSurfaces(i));
 for(const p of surfaces){
  const overlap=Math.abs(s.x-p.x)<=p.width/2+.24&&Math.abs(s.z-p.z)<=p.depth/2+.24;
  if(overlap&&prevY>=p.y+.05&&s.y<=p.y+.15&&s.vy<=0){const fall=s.vy;s.y=p.y+.15;s.vy=0;s.grounded=true;if(p.depth===20)s.cleared=Math.max(s.cleared,p.index);s.action=fall<-10?'Roll':s.slide?'Slide':'Run';break}
 }
 // Catch the next roof lip after a short landing, rather than fall through solid edges.
 const next=platformAt(s.cleared+1);
 if(!s.grounded&&s.vy<0&&s.y>next.y-2.8&&s.y<next.y+.15&&Math.abs(s.x-next.x)<next.width/2+.6&&Math.abs(s.z-next.z)<next.depth/2+.8){s.traversal={type:'ladder',phase:'climb',progress:1};s.action='Ledge catch';s.grip=80;return s}
 // Low roof obstacles: jump vaults them, slide clears the overhead beam.
 const roof=platformAt(s.cleared);
 if(Math.abs(s.x-roof.x)<2.4&&s.z<roof.z-1&&s.z>roof.z-3&&s.y<roof.y+1&&forward>0){if(s.jumpBuffer>0||bits&32){s.vy=Math.max(s.vy,6);s.action='Vault'}else{s.z=roof.z-1;s.vz=0;s.action='Jump to vault'}}
 if(Math.abs(s.x-roof.x)<3&&s.z<roof.z-5&&s.z>roof.z-6.5&&s.y-roof.y<2.35&&!s.slide){s.z=roof.z-5;s.vz=0;s.action='Slide under beam'}
 s.grip=Math.min(100,s.grip+dt*5);
 if(s.y<Math.min(roof.y,next.y)-25)s.ended=true;
 return s;
}
