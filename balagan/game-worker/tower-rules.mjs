// Shared fixed-step parkour rules. The wallet replays controls with these same rules.
export const TICK=1/60;
export const platformAt=index=>({index,x:index===0?0:Math.sin(index*.85)*4.5,z:18-index*10.5,y:index===0?0:Math.sin(index*.7)*1.3,width:8+index%3,depth:9});
export const newRun=()=>({x:0,y:.15,z:18,vx:0,vy:0,vz:0,grounded:true,coyote:.12,jumpBuffer:0,dashLeft:0,dashCooldown:0,cleared:0,ticks:0,ended:false});
export function advance(s,bits){
 if(s.ended)return s;
 const dt=TICK;
 s.ticks++;s.dashCooldown=Math.max(0,s.dashCooldown-dt);s.coyote=s.grounded?.12:Math.max(0,s.coyote-dt);s.jumpBuffer=bits&128?.14:Math.max(0,s.jumpBuffer-dt);
 const sx=(bits&2?1:0)-(bits&1?1:0),forward=(bits&4?1:0)-(bits&8?1:0),len=Math.max(1,Math.hypot(sx,forward)),speed=bits&16?11:8.2;
 if(bits&64&&s.dashCooldown<=0){s.dashLeft=.16;s.dashCooldown=.9;s.vz=-22;s.vy=Math.max(0,s.vy)}
 if(s.jumpBuffer>0&&s.coyote>0){s.vy=11.5;s.grounded=false;s.coyote=0;s.jumpBuffer=0}
 if(s.dashLeft>0){s.dashLeft-=dt;s.vy=Math.max(s.vy,0)}else{const rate=1-Math.exp(-10*(s.grounded?1:.45)*dt);s.vx+=(sx/len*speed-s.vx)*rate;s.vz+=(-forward/len*speed-s.vz)*rate;s.vy=Math.max(-40,s.vy-(s.vy>0&&!(bits&32)?58:30)*dt)}
 const prevY=s.y;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;s.grounded=false;
 const near=Math.max(0,Math.round((18-s.z)/10.5));
 for(let i=Math.max(0,near-1);i<=near+1;i++){const p=platformAt(i);if(Math.abs(s.x-p.x)<p.width/2-.2&&Math.abs(s.z-p.z)<p.depth/2-.15&&prevY>=p.y+.1&&s.y<=p.y+.15&&s.vy<=0){s.y=p.y+.15;s.vy=0;s.grounded=true;s.cleared=Math.max(s.cleared,i);break}}
 if(s.y<-12)s.ended=true;
 return s;
}
