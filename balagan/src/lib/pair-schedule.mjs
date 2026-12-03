export const games = {
 'pair-us': { name:'Pair Us', count:4, entry:5, color:'#337d77', text:'Wander into a match, then move together. Stay until the court finds all its pairs.' },
 'weight-crack': { name:'Pressure Pyramid', count:5, entry:0, min:150000, max:1800000, unit:'kg', color:'#ad6849', text:'Add your hidden weight to the pyramid. Stay until the crowd cracks it.' },
 'height-lego': { name:'Height Lego', count:3, entry:0, min:18000, max:674000, unit:'cm', color:'#6953a2', text:'Add your hidden height to a growing tower. Stay until it reaches the secret goal.' },
};
const day = 86400000, hour = 3600000, shift = 3 * hour;
export function rng(seed) {
 return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
}
export const integer = (lo,hi,r=Math.random) => lo+Math.floor(r()*(hi-lo+1));
export function daily(game, now, mode='human') {
 const date = Math.floor((now+shift)/day), start = date*day-shift;
 const animal=game==='pair-us'&&mode==='animal';
 const count=animal?10:games[game].count;
 const random = rng(date + game.length*917 + (animal?27183:0));
 let minute = integer(305,595,random);
 return Array.from({length:count},(_,i)=>{
  const seconds = animal ? integer(300,900,random) : game==='pair-us' ? integer(180,420,random) : integer(300,5400,random);
  const opens = start+minute*60000;
  const slots = Math.floor((1320-minute)/(count-i));
  minute += integer(Math.min(slots,100),Math.max(100,slots),random);
  return {id:(animal?'animal:':'')+String(opens), mode:animal?'animal':'human', opens, closes:opens+seconds*1000, seconds};
 });
}
