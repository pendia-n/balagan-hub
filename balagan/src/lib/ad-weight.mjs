// A house campaign may carry an explicit, capped priority without a fictitious purchase.
export function campaignWeight(row){
 const paid=1+.3*Math.min(1,Math.max(0,((Number(row.cents)||0)-13000)/107000));
 let priority=1;
 try{const value=JSON.parse(row.assets)[0]?.priorityWeight;if(typeof value==='number'&&Number.isFinite(value))priority=Math.min(1.3,Math.max(1,value));}catch{}
 return Math.max(paid,priority)+(Number(row.bonus)||0);
}
