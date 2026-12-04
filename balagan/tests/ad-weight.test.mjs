import {test} from 'node:test';
import assert from 'node:assert/strict';
import {campaignWeight} from '../src/lib/ad-weight.mjs';
test('house campaign priority is capped and does not require a fictitious payment',()=>{
 assert.equal(campaignWeight({cents:0,assets:'[{"priorityWeight":1.3}]'}),1.3);
 assert.equal(campaignWeight({cents:0,assets:'[{"priorityWeight":99}]',bonus:.2}),1.5);
 assert(Math.abs(campaignWeight({cents:120000,assets:'[]',bonus:.1})-1.4)<1e-12);
 assert.equal(campaignWeight({cents:0,assets:'[]'}),1);
 assert.equal(campaignWeight({cents:0,assets:'not-json'}),1);
});
