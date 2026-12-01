// Read ISO BMFF box headers and track timing only. Media payloads remain on disk/blob storage.
export async function videoDuration(file){
 const bad=()=>{throw new Error('Use a regular MP4 with a complete video timeline of at most three minutes.')};
 if(file.size<32)bad();
 const read=async(at,n,end)=>{if(at<0||at+n>end)bad();return new DataView(await file.slice(at,at+n).arrayBuffer())};
 let visited=0;
 async function boxes(start,end){
  const found=[];let at=start;
  while(at<end){
   if(++visited>6000)bad();
   const h=await read(at,8,end);
   let size=h.getUint32(0),header=8;
   if(size===1){const wide=await read(at+8,8,end);size=Number(wide.getBigUint64(0));header=16}
   if(size===0)size=end-at;
   if(!Number.isSafeInteger(size)||size<header||at+size>end)bad();
   found.push({type:String.fromCharCode(...new Uint8Array(h.buffer,4,4)),at:at+header,end:at+size});
   at+=size;
  }
  return found;
 }
 const get=(entries,type)=>entries.find(box=>box.type===type)??bad();
 const children=box=>boxes(box.at,box.end);
 async function clock(box,limit=true){
  const v=(await read(box.at,1,box.end)).getUint8(0);if(v>1)bad();
  const data=await read(box.at+(v?20:12),v?12:8,box.end);
  const scale=data.getUint32(0),duration=v?Number(data.getBigUint64(4)):data.getUint32(4);
  if(!scale||!duration||(limit&&duration/scale>180))bad();
  return {scale,seconds:duration/scale};
 }
 const top=await boxes(0,file.size);if(top.some(b=>b.type==='moof'))bad();
 const movie=await children(get(top,'moov'));if(movie.some(b=>b.type==='mvex'))bad();
 const movieClock=await clock(get(movie,'mvhd'));
 let longest=movieClock.seconds,hasVideo=false;
 for(const track of movie.filter(b=>b.type==='trak')){
  const trackBoxes=await children(track);
  const editBox=trackBoxes.find(b=>b.type==='edts');let editedSeconds=null;
  if(editBox){
   const list=get(await children(editBox),'elst'),head=await read(list.at,8,list.end);
   const v=head.getUint8(0),count=head.getUint32(4),width=v?20:12;
   if(v>1||!count||count>256)bad();
   const entries=await read(list.at+8,count*width,list.end);let sum=0;
   for(let i=0;i<count;i++)sum+=v?Number(entries.getBigUint64(i*width)):entries.getUint32(i*width);
   editedSeconds=sum/movieClock.scale;if(!editedSeconds||editedSeconds>180)bad();
  }
  const mdia=await children(get(trackBoxes,'mdia'));
  const handler=get(mdia,'hdlr'),data=await read(handler.at+8,4,handler.end);
  if(String.fromCharCode(...new Uint8Array(data.buffer))==='vide')hasVideo=true;
  const {scale,seconds}=await clock(get(mdia,'mdhd'),editedSeconds===null);
  const tables=await children(get(await children(get(mdia,'minf')),'stbl'));
  const timing=get(tables,'stts');const count=(await read(timing.at+4,4,timing.end)).getUint32(0);
  if(count===0||count>100000)bad();
  const entries=await read(timing.at+8,8*count,timing.end);let ticks=0;
  for(let i=0;i<count;i++){ticks+=entries.getUint32(i*8)*entries.getUint32(i*8+4);if(editedSeconds===null&&ticks/scale>180)bad()}
  if(!ticks)bad();longest=Math.max(longest,editedSeconds??Math.max(seconds,ticks/scale));
 }
 if(!hasVideo)bad();return longest;
}
