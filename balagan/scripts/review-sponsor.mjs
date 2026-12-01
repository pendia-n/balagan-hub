// Run from balagan/: node scripts/review-sponsor.mjs UUID approve|reject
// Review the advertiser, destination, copy and files before choosing approve.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const [id,decision]=process.argv.slice(2);
if(!/^[a-f0-9-]{36}$/.test(id)||!['approve','reject'].includes(decision))throw Error('Expected campaign UUID and approve or reject');
const wr=(...args)=>execFileSync('wrangler',args,{encoding:'utf8',timeout:120000});
const sql=s=>JSON.parse(wr('d1','execute','balagan-auth','--remote','--json','--command',s))[0].results;
const [row]=sql(`SELECT * FROM ad_campaigns WHERE id='${id}' AND state IN ('review','paid_review')`);
if(!row)throw Error('No campaign awaiting review');
if(decision==='approve'){
 const dir=mkdtempSync(join(tmpdir(),'bal-review-'));
 try{for(const [i,a] of JSON.parse(row.assets).entries()){
  const file=join(dir,String(i));wr('r2','object','get','balagan-promos/'+a.key,'--remote','--file',file);
  const result=JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file','-show_streams','-show_format','-of','json',file],{encoding:'utf8',timeout:30000}));
  const visual=result.streams.find(s=>s.codec_type==='video');if(!visual)throw Error('No decodable visual stream');
  if(row.format==='video'){
   if(visual.codec_name!=='h264'||visual.disposition?.attached_pic)throw Error('Use an H.264 MP4 video');
   const duration=Number(result.format.duration);
   if(!(duration>0 && duration<=180)||result.streams.some(s=>Number(s.duration)>180))throw Error('Video must be three minutes or shorter');
   const timeline=execFileSync('ffprobe',['-v','error','-protocol_whitelist','file','-show_packets','-show_entries','packet=pts_time,duration_time','-of','csv=p=0',file],{encoding:'utf8',timeout:30000,maxBuffer:16000000});
   let first=Infinity,end=-Infinity;
   for(const line of timeline.trim().split('\n')){const [t,d]=line.split(',').map(Number);if(Number.isFinite(t)){first=Math.min(first,t);end=Math.max(end,t+(Number.isFinite(d)?d:0))}}
   if(!Number.isFinite(end-first)||end-first>180.001)throw Error('Media packet timeline exceeds three minutes or is invalid');
  }
 }}finally{rmSync(dir,{recursive:true,force:true})}
}
sql(`UPDATE ad_campaigns SET state='${row.state==='paid_review'?(decision==='approve'?'queued':'changes'):(decision==='approve'?'approved':'rejected')}' WHERE id='${id}' AND state='${row.state}'`);
console.log(id,decision);
