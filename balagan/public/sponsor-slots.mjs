export function imageCarriages(campaigns,availableSlots,capacity=323){
 const paid=new Map(campaigns.filter(row=>Number.isInteger(row.slot)&&row.slot>=1&&row.slot<=capacity).map(row=>[row.slot,row]));
 const available=new Set(availableSlots);
 return Array.from({length:capacity},(_,index)=>{
  const slot=index+1;
  return paid.get(slot)??{id:'slot-'+slot,slot,open:available.has(slot),held:!available.has(slot),sponsor:'Carriage '+slot,link:'https://balagan.live/ads?pick=image&slot='+slot+'#packages',count:0};
 });
}
