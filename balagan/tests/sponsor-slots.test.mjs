import {test} from 'node:test';
import assert from 'node:assert/strict';
import {imageCarriages} from '../public/sponsor-slots.mjs';
test('323 ordered slots contain Neu only in 232, with 322 unique empty slots',()=>{
 const campaign={id:'neu',slot:232,sponsor:'Neu of New - Notepad',count:2};
 const empty=Array.from({length:323},(_,i)=>i+1).filter(slot=>slot!==232);
 const train=imageCarriages([campaign],empty);
 assert.equal(train.length,323);assert.equal(train[231],campaign);
 assert.equal(train.filter(row=>row.count>0).length,1);
 assert.equal(train.filter(row=>row.open).length,322);
 assert.deepEqual(train.map(row=>row.slot),Array.from({length:323},(_,i)=>i+1));
 assert.equal(new Set(train.map(row=>row.id)).size,323);
});
test('reserved slots stay numbered without being sold or showing unrelated ads',()=>{
 const rows=imageCarriages([], [1,3],3);
 assert.equal(rows[1].held,true);assert.equal(rows[1].open,false);assert.equal(rows[1].count,0);
});
