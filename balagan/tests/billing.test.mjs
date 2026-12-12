import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {refill,fulfillStripe,reconcileCheckout} from '../src/lib/fulfill.mjs';
import {checkoutParams,verifyWebhook} from '../src/lib/stripe.mjs';
import {offers} from '../src/lib/offers.mjs';
import {balance,pitchQuote,publishPitch,reserveEntry,settleRound} from '../src/lib/wallet.mjs';

function fixture(t){
 const sql=new DatabaseSync(':memory:');
 t.after(()=>sql.close());
 for(const file of ['0001_accounts_wallet','0003_stripe_lifecycle','0004_billing_cancellation','0006_thiskicks_wallet','0008_pitch_rewards','0009_thiskicks_categories','0017_pitch_target_game']){
  sql.exec(readFileSync(new URL('../migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 sql.exec("INSERT INTO users VALUES('u','fixture','fixture',0)");
 const db={prepare(query){return {bind(...p){return {
  first:async()=>sql.prepare(query).get(...p),run:async()=>{
   const prepared=sql.prepare(query);
   return prepared.columns().length ? {results:prepared.all(...p)} : {meta:prepared.run(...p)};
  },
  all:async()=>({results:sql.prepare(query).all(...p)})
 };}};},async batch(statements){
  sql.exec('BEGIN');
  try{const result=[];for(const s of statements)result.push(await s.run());sql.exec('COMMIT');return result;}catch(error){sql.exec('ROLLBACK');throw error;}
 }};
 return {db,sql};
}
const wrap=(type,object)=>({type,data:{object}});
test('one-time purchases are isolated, amount checked, fulfilled once and revoked on refund',async t=>{
 const {db,sql}=fixture(t);
 sql.exec("INSERT INTO checkout_orders(id,user_id,offer_id,amount_cents,stripe_session_id,state,created_at) VALUES('order','u','tokens-50',500,'cs_fixture','pending',0)");
 const session={id:'cs_fixture',mode:'payment',payment_status:'paid',payment_intent:'pi_fixture',currency:'usd',metadata:{app:'balagan',order_id:'order'},amount_total:500};
 const event='checkout.session.completed';
 await fulfillStripe({DB:db},wrap(event,{...session,metadata:{app:'other'}}));
 assert.equal(await balance(db,'u'),10);
 await assert.rejects(fulfillStripe({DB:db},wrap(event,{...session,amount_total:499})));
 await fulfillStripe({DB:db},wrap(event,session));
 await fulfillStripe({DB:db},wrap(event,session));
 assert.equal(await balance(db,'u'),60);
 await fulfillStripe({DB:db},wrap('charge.refunded',{refunded:true,payment_intent:'pi_fixture'}));
 await fulfillStripe({DB:db},wrap(event,session));
 assert.equal(await balance(db,'u'),10);
});
test('annual plans refill on a clamped monthly anniversary without rollover or duplicates',async t=>{
 const {db,sql}=fixture(t);
 const start=Date.UTC(2027,0,31)/1000,end=Date.UTC(2028,0,31)/1000;
 sql.prepare("INSERT INTO billing_entitlements(id,user_id,offer_id,paid_until,status,period_start) VALUES('sub_fixture','u','wallet-annual',?,'active',?)").run(end,start);
 const feb=Date.UTC(2027,1,28)/1000, march=Date.UTC(2027,2,31)/1000;
 await refill(db,'u',feb);await refill(db,'u',feb);
 assert.equal(await balance(db,'u',feb),610);
 await refill(db,'u',march);
 assert.equal(await balance(db,'u',march),610);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM token_grants').get().n,4);
});
test('verified tokens can be held, released and charged once with one free challenge per day',async t=>{
 const {db,sql}=fixture(t);
 sql.exec("INSERT INTO token_grants VALUES('pack','u',50,NULL,0)");
 const entry=game=>({userId:'u',game,roundId:crypto.randomUUID()});
 const now=1700000000;
 assert.equal((await reserveEntry(db,entry('wemember'),now)).cost,0);
 const bar=entry('barara');
 await reserveEntry(db,bar,now);await reserveEntry(db,bar,now);
 assert.equal(await balance(db,'u',now),30);
 assert.equal((await reserveEntry(db,entry('sorriest'),now)).cost,20);
 assert.equal(await reserveEntry(db,entry('wemember'),now),undefined);
 await settleRound(db,'barara',bar.roundId,'released','u');
 assert.equal(await balance(db,'u',now),40);
});
test('a Stripe signature covers the exact body and rejects stale timestamps',async()=>{
 const t=1700000000,body='{"fixture":true}',secret='whsec_fixture';
 const sig='t='+t+',v1='+createHmac('sha256',secret).update(t+'.'+body).digest('hex');
 assert.equal(await verifyWebhook(secret,body,sig,t),true);
 assert.equal(await verifyWebhook(secret,body+' ',sig,t),false);
 assert.equal(await verifyWebhook(secret,body,sig,t+301),false);
});

test('every offer creates Checkout with inline USD pricing and the intended recurrence',()=>{
 const terms={
  'tokens-50':[300,null], 'tokens-150':[700,null], 'tokens-500':[1500,null],
  'prepaid-year':[13400,null], 'prepaid-two-years':[32600,null],
 };
 assert.deepEqual(Object.keys(offers).sort(),Object.keys(terms).sort());
 for(const [id,[amount,interval,count]] of Object.entries(terms)){
  const form=checkoutParams({id:'fixture',offer:offers[id],origin:'https://balagan.live'});
  const base='line_items[0][price_data]';
  assert.equal(form.get(base+'[currency]'),'usd');
  assert.equal(form.get(base+'[product_data][tax_code]'),'txcd_10000000');
  assert.equal(form.get(base+'[tax_behavior]'),'inclusive');
  assert.equal(form.get(base+'[unit_amount]'),String(amount));
  assert.equal(form.get('mode'),interval?'subscription':'payment');
  assert.equal(form.get(base+'[recurring][interval]'),interval);
  assert.equal(form.get(base+'[recurring][interval_count]'),count?String(count):null);
  assert.equal(form.has('line_items[0][price]'),false);
  assert.equal(form.has('payment_method_types[0]'),false);
 }
});

test('Thiskicks first pitch is free and every later pitch costs 5 tokens atomically',async t=>{
 const {db,sql}=fixture(t),now=1700000000;
 const first={id:crypto.randomUUID(),userId:'u',title:'An idea',body:'Original pitch',image:null,maxCost:0,category:'balagan',targetGame:'mosslight-cove'};
 assert.deepEqual(await pitchQuote(db,'u',now),{cost:0,balance:10});
 assert.equal((await publishPitch(db,first,now)).id,first.id);
 const second={...first,id:crypto.randomUUID()};
 assert.equal(await publishPitch(db,second,now),undefined);
 assert.deepEqual(await pitchQuote(db,'u',now),{cost:5,balance:10});
 assert.equal((await publishPitch(db,{...second,maxCost:5},now)).id,second.id);
 assert.equal((await publishPitch(db,{...second,maxCost:5},now)).id,second.id);
 assert.equal(await balance(db,'u',now),5);
 const third={...first,id:crypto.randomUUID(),maxCost:5};
 assert.equal((await publishPitch(db,third,now)).id,third.id);
 assert.equal(await balance(db,'u',now),0);
 assert.equal(await publishPitch(db,{...third,id:crypto.randomUUID()},now),undefined);
 assert.equal(sql.prepare('SELECT target_game FROM thiskicks_pitches WHERE id=?').get(first.id).target_game,'mosslight-cove');
 assert.deepEqual(sql.prepare("SELECT cost FROM game_entries WHERE game='thiskicks' ORDER BY rowid").all().map(r=>r.cost),[0,5,5]);
});

test('wallet return checks ownership and confirmed Stripe payment before crediting once',async t=>{
 const {db,sql}=fixture(t);
 const id=crypto.randomUUID();
 sql.prepare("INSERT INTO checkout_orders(id,user_id,offer_id,amount_cents,stripe_session_id,state,created_at) VALUES(?,'u','tokens-50',500,'cs_return','pending',0)").run(id);
 let requests=0, payment='unpaid';
 t.mock.method(globalThis,'fetch',async url=>{
  requests++;
  assert.match(String(url),/checkout\/sessions\/cs_return$/);
  return Response.json({id:'cs_return',mode:'payment',status:'complete',payment_status:payment,
   amount_total:500,currency:'usd',metadata:{app:'balagan',order_id:id}});
 });
 const env={DB:db,STRIPE_SECRET_KEY:'fixture'};
 assert.equal(await reconcileCheckout(env,'other-user',id),null);
 assert.equal(requests,0);
 assert.equal(await reconcileCheckout(env,'u',id),'pending');
 assert.equal(await balance(db,'u'),10);
 payment='paid';
 assert.equal(await reconcileCheckout(env,'u',id),'paid');
 assert.equal(await reconcileCheckout(env,'u',id),'paid');
 assert.equal(await balance(db,'u'),60);
 assert.equal(requests,2);
});

test('a confirmed subscription return and repeated invoice cannot double-credit a refill',async t=>{
 const {db,sql}=fixture(t);
 const id=crypto.randomUUID(), start=Math.floor(Date.now()/1000)-60, end=start+86400*28;
 sql.prepare("INSERT INTO checkout_orders(id,user_id,offer_id,amount_cents,stripe_session_id,state,created_at) VALUES(?,'u','wallet-monthly',1200,'cs_monthly','pending',0)").run(id);
 const invoice={id:'in_monthly',status:'paid',currency:'usd',amount_paid:1200,parent:{subscription_details:{subscription:'sub_monthly'}},
  lines:{data:[{period:{start,end},parent:{subscription_item_details:{subscription:'sub_monthly'}}}]}};
 const session={id:'cs_monthly',mode:'subscription',status:'complete',payment_status:'paid',invoice:invoice.id,subscription:'sub_monthly',
  metadata:{app:'balagan',order_id:id}};
 const subscription={id:'sub_monthly',status:'active',metadata:session.metadata};
 t.mock.method(globalThis,'fetch',async url=>Response.json(
  String(url).includes('/checkout/sessions/')?session:String(url).includes('/invoices/')?invoice:subscription
 ));
 const env={DB:db,STRIPE_SECRET_KEY:'fixture'};
 assert.equal(await reconcileCheckout(env,'u',id),'paid');
 assert.equal(await balance(db,'u'),610);
 await fulfillStripe(env,wrap('invoice.paid',invoice));
 assert.equal(await balance(db,'u'),610);
});

test('signed webhook credits delayed paid checkout exactly once and rejects forged payloads',async t=>{
 const {handleStripeWebhook}=await import('../src/lib/stripe-webhook.mjs');
 const {db,sql}=fixture(t);
 const id=crypto.randomUUID(), secret='whsec_isolated_test', now=Math.floor(Date.now()/1000);
 sql.prepare("INSERT INTO checkout_orders(id,user_id,offer_id,amount_cents,stripe_session_id,state,created_at) VALUES(?,'u','tokens-50',500,'cs_webhook','pending',0)").run(id);
 const env={DB:db,STRIPE_WEBHOOK_SECRET:secret};
 const send=(type,paymentStatus,key=secret,app='balagan')=>{
  const body=JSON.stringify(wrap(type,{id:'cs_webhook',mode:'payment',payment_status:paymentStatus,currency:'usd',amount_total:500,
   metadata:{app,order_id:id}}));
  const signature='t='+now+',v1='+createHmac('sha256',key).update(now+'.'+body).digest('hex');
  return handleStripeWebhook(new Request('https://example.invalid/api/stripe-webhook',{
   method:'POST',headers:{'Stripe-Signature':signature},body
  }),env);
 };
 assert.equal((await send('checkout.session.completed','paid','wrong-secret')).status,400);
 assert.equal((await send('checkout.session.completed','paid',secret,'another-app')).status,200);
 assert.equal((await send('checkout.session.completed','unpaid')).status,200);
 assert.equal(await balance(db,'u'),10);
 assert.equal((await send('checkout.session.async_payment_succeeded','paid')).status,200);
 assert.equal((await send('checkout.session.async_payment_succeeded','paid')).status,200);
 assert.equal(await balance(db,'u'),60);
});


test('monthly pitch settlement credits eligible votes once',async t=>{
 const {settlePitchMonth,monthWindow}=await import('../src/lib/pitch-rewards.mjs');
 const {db,sql}=fixture(t);
 const now=Date.parse('2027-02-28T23:01:00Z'),period=monthWindow(now);
 sql.exec("INSERT INTO users VALUES('v','voter','fixture',0)");
 sql.prepare("INSERT INTO thiskicks_pitches(id,owner_id,title,body,image_key,created_at,category) VALUES('pitch','u','Lamp','A game with a lamp',NULL,?,'balagan')").run(period.start+1);
 sql.prepare("INSERT INTO thiskicks_monthly_votes VALUES('pitch','v',?)").run(period.start+2);
 await settlePitchMonth(db,now);
 await settlePitchMonth(db,now);
 assert.equal(await balance(db,'u',Math.floor(now/1000)),360);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM thiskicks_reward_months').get().n,1);
});

test('signup credit is one-time and daily credit first appears at 21:05 UTC without rollover',async t=>{
 const {signupCredit}=await import('../src/lib/free-credits.mjs');
 const {db,sql}=fixture(t);
 const midnight=Date.parse('2027-01-17T21:05:00Z')/1000;
 sql.prepare("UPDATE users SET created_at=? WHERE id='u'").run(midnight-10);
 await signupCredit(db,'u',midnight-10).run();
 await signupCredit(db,'u',midnight-10).run();
 assert.equal(await balance(db,'u',midnight-1),25);
 assert.equal(await balance(db,'u',midnight),35);
 assert.equal(await balance(db,'u',midnight),35);
 assert.equal(await balance(db,'u',midnight+86400),35);
});

test('the private arcade wallet charges once and grants only verified, distinct settlements',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t);
 const userId=crypto.randomUUID(),runId=crypto.randomUUID();
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'arcade','fixture',0);
 const call=(path,body)=>wallet.fetch(new Request('https://wallet.internal'+path,{method:'POST',body:JSON.stringify({game:'echo-deep',userId,runId,...body})}),{DB:db});
 assert.equal((await call('/reward',{milestone:1})).status,409);
 assert.deepEqual(await (await call('/entry')).json(),{balance:5,cost:5});
 assert.deepEqual(await (await call('/entry')).json(),{balance:5,cost:5});
 assert.deepEqual(await (await call('/reward',{milestone:1})).json(),{balance:10,amount:5});
 assert.deepEqual(await (await call('/reward',{milestone:1})).json(),{balance:10,amount:5});
 const airAward=await(await call('/reward',{game:'air-death',milestone:1})).json();
 assert.deepEqual(airAward,{balance:15,amount:5,dailyEarned:5,capped:false,newlyCredited:true});
 assert.deepEqual(await(await call('/reward',{game:'air-death',milestone:1})).json(),{balance:15,amount:5,dailyEarned:5,capped:false,newlyCredited:false});
});

test('Air Death caps milestone awards at twenty tokens and resets at 00:05 UTC+3',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t);
 let clock=Date.parse('2026-12-03T21:04:59Z');
 t.mock.method(Date,'now',()=>clock);
 const userId=crypto.randomUUID();
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'air-player','fixture',0);
 const call=(runId)=>wallet.fetch(new Request('https://wallet.internal/reward',{
  method:'POST',body:JSON.stringify({game:'air-death',userId,runId,milestone:1})
 }),{DB:db});
 const runs=Array.from({length:5},()=>crypto.randomUUID());
 for(let index=0;index<4;index++){
  const result=await(await call(runs[index])).json();
  assert.equal(result.amount,5);assert.equal(result.dailyEarned,(index+1)*5);assert.equal(result.newlyCredited,true);
 }
 const capped=await(await call(runs[4])).json();
 assert.equal(capped.amount,0);assert.equal(capped.dailyEarned,20);assert.equal(capped.capped,true);
 const retry=await(await call(runs[0])).json();
 assert.equal(retry.amount,5);assert.equal(retry.newlyCredited,false);
 clock=Date.parse('2026-12-03T21:05:00Z');
 const nextDay=await(await call(crypto.randomUUID())).json();
 assert.equal(nextDay.amount,5);assert.equal(nextDay.dailyEarned,5);assert.equal(nextDay.capped,false);
});

test('Parcel Float gives one token per delivery milestone and caps rewards at ten per UTC+3 day',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t);
 const userId=crypto.randomUUID(),runId=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'parcel-player','fixture',0);
 sql.prepare('INSERT INTO token_grants VALUES(?,?,?,?,?)').run('parcel-test-pack',userId,50,null,now);
 const call=(path,body={})=>wallet.fetch(new Request('https://wallet.internal'+path,{
  method:'POST',body:JSON.stringify({game:'parcel-float',userId,runId,...body})
 }),{DB:db});
 assert.equal((await call('/entry')).status,200);
 for(let milestone=1;milestone<=10;milestone++){
  const result=await (await call('/reward',{milestone})).json();
  assert.equal(result.amount,1);
  assert.equal(result.newlyCredited,true);
 }
 const retry=await (await call('/reward',{milestone:1})).json();
 assert.equal(retry.amount,1);
 assert.equal(retry.newlyCredited,false);
 const capped=await (await call('/reward',{milestone:11})).json();
 assert.equal(capped.amount,0);
 assert.equal(capped.capped,true);
 assert.equal(sql.prepare("SELECT sum(amount) AS n FROM token_grants WHERE user_id=? AND id LIKE 'solo-reward:parcel-float:%'").get(userId).n,10);
});

test('Mosslight charges one pass and credits each eligible find once',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t);
 const userId=crypto.randomUUID(),runId=crypto.randomUUID();
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'cove','fixture',0);
 const call=(path,body={})=>wallet.fetch(new Request('https://wallet.internal'+path,{
  method:'POST',body:JSON.stringify({game:'mosslight-cove',userId,runId,...body})
 }),{DB:db});
 assert.equal((await call('/cove-reward',{loot:'coin'})).status,409);
 assert.deepEqual(await (await call('/entry')).json(),{balance:0,cost:10});
 assert.deepEqual(await (await call('/entry')).json(),{balance:0,cost:10});
 await call('/cove-reward',{loot:'coin'});
 await call('/cove-reward',{loot:'coin'});
 await call('/cove-reward',{loot:'silver'});
 assert.equal((await call('/cove-reward',{loot:'invalid'})).status,400);
 assert.deepEqual(await (await call('/cove-reward',{loot:'gold'})).json(),{amount:25});
 assert.deepEqual(await (await call('/balance')).json(),{balance:40});
});

test('scheduled arcade fees and rewards settle once',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t);
 const userId=crypto.randomUUID(),runId=crypto.randomUUID();
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'arcade3','fixture',0);
 const call=(path,body={})=>wallet.fetch(new Request('https://wallet.internal/'+path,{
  method:'POST',body:JSON.stringify({game:'pair-us',userId,runId,...body})
 }),{DB:db});
 assert.equal((await call('pair-hold')).status,200);
 assert.equal((await call('pair-hold')).status,200);
 assert.deepEqual(await (await call('balance')).json(),{balance:5});
 assert.equal((await call('pair-settle',{outcome:'spent'})).status,200);
 assert.deepEqual(await (await call('social-reward',{amount:25})).json(),{amount:25});
 assert.deepEqual(await (await call('social-reward',{amount:10})).json(),{amount:25});
 assert.equal((await call('social-reward',{game:'weight-crack',amount:25})).status,400);
 assert.deepEqual(await (await call('social-reward',{game:'height-lego',amount:15})).json(),{amount:15});
 assert.deepEqual(await (await call('balance')).json(),{balance:45});
});

test('Pair Us caps live entries at five per UTC+3 day and accepts animal awards',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t),userId=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'paircap','fixture',0);
 sql.prepare('INSERT INTO token_grants(id,user_id,amount,created_at) VALUES(?,?,?,?)').run('pair-cap-pack',userId,100,now);
 const call=(path,runId,body={})=>wallet.fetch(new Request('https://wallet.internal/'+path,{
  method:'POST',body:JSON.stringify({game:'pair-us',userId,runId,...body})
 }),{DB:db});
 for(let i=0;i<5;i++){
  const runId=crypto.randomUUID();
  assert.equal((await call('pair-hold',runId)).status,200);
  assert.equal((await call('pair-settle',runId,{outcome:'spent'})).status,200);
 }
 assert.equal((await call('pair-hold',crypto.randomUUID())).status,429);
 assert.deepEqual(await (await call('social-reward',crypto.randomUUID(),{amount:5})).json(),{amount:5});
 assert.deepEqual(await (await call('social-reward',crypto.randomUUID(),{amount:20})).json(),{amount:20});
});

test('Word Magic requires a paid run and settles each reward tier once',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t),userId=crypto.randomUUID(),runId=crypto.randomUUID();
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'mage','fixture',0);
 sql.prepare('INSERT INTO token_grants(id,user_id,amount,created_at) VALUES(?,?,?,?)').run('staff-test',userId,20,0);
 const call=(path,milestone)=>wallet.fetch(new Request('https://wallet.internal/'+path,{
  method:'POST',body:JSON.stringify({game:'word-magic',userId,runId,milestone})
 }),{DB:db});
 assert.equal((await call('word-reward',20)).status,409);
 assert.equal((await (await call('entry')).json()).cost,15);
 assert.equal((await (await call('entry')).json()).cost,15);
 for(const [level,amount] of [[20,5],[60,15],[80,30],[100,80],[120,5],[140,5]]){
  assert.deepEqual(await (await call('word-reward',level)).json(),{amount});
  assert.deepEqual(await (await call('word-reward',level)).json(),{amount});
 }
 assert.equal((await call('word-reward',99)).status,400);
 assert.equal((await call('word-reward',110)).status,400);
 assert.deepEqual(await (await call('balance')).json(),{balance:155});
});

test('Comfort Foods credits a qualifying receipt only once',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t),userId=crypto.randomUUID(),runId=crypto.randomUUID();
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'comfort-cook','fixture',0);
 const call=(game,path)=>wallet.fetch(new Request('https://wallet.internal/'+path,{
  method:'POST',body:JSON.stringify({game,userId,runId})
 }),{DB:db});
 assert.equal((await call('word-magic','cooking-reward')).status,400);
 assert.deepEqual(await(await call('comfort-foods','cooking-reward')).json(),{amount:5});
 assert.deepEqual(await(await call('comfort-foods','cooking-reward')).json(),{amount:5});
 assert.equal(sql.prepare('SELECT sum(amount) total FROM token_grants').get().total,5);
});

test('Word Magic deck refresh charges three tokens once for a retried receipt',async t=>{
 const {default:wallet}=await import('../game-worker/game-wallet.mjs');
 const {db,sql}=fixture(t),userId=crypto.randomUUID(),runId=crypto.randomUUID();
 sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'refresh-fixture','fixture',0);
 sql.prepare('INSERT INTO token_grants(id,user_id,amount,created_at) VALUES(?,?,?,?)').run('refresh-test',userId,100,0);
 const before=await balance(db,userId);
 const call=(game='word-magic')=>wallet.fetch(new Request('https://wallet.internal/word-refresh',{method:'POST',body:JSON.stringify({game,userId,runId})}),{DB:db});
 assert.equal((await call('pair-us')).status,400);
 assert.equal((await call()).status,200);assert.equal((await call()).status,200);
 assert.equal(await balance(db,userId),before-3);
 assert.equal(sql.prepare("SELECT count(*) n FROM game_entries WHERE game='word-magic-refresh' AND round_id=? AND state='spent'").get(runId).n,1);
});

test('Clash milestone service credits 5 tokens once and rejects invalid amounts',async t=>{const {db,sql}=fixture(t),wallet=(await import('../game-worker/game-wallet.mjs')).default;const uid=crypto.randomUUID(),run=crypto.randomUUID();sql.prepare('INSERT INTO users VALUES(?,?,?,0)').run(uid,'clash-tester','fixture');const payload={userId:uid,game:'clash-daemon',key:'milestone:'+run+':50',amount:5};const send=body=>wallet.fetch(new Request('https://wallet.internal/clash-grant',{method:'POST',body:JSON.stringify(body)}),{DB:db});assert.equal((await send(payload)).status,200);assert.equal((await send(payload)).status,200);assert.equal(sql.prepare('SELECT sum(amount) AS total FROM token_grants WHERE user_id=?').get(uid).total,5);assert.equal((await send({...payload,amount:50})).status,400)});

// Existing $5 fixtures above deliberately verify that historic checkout amounts remain valid.
test('new 50-token pack is three dollars and fulfills fifty tokens exactly once',async t=>{
 const {db,sql}=fixture(t);
 const form=checkoutParams({id:'new-price',offer:offers['tokens-50'],origin:'https://balagan.live'});
 assert.equal(form.get('line_items[0][price_data][unit_amount]'),'300');
 sql.exec("INSERT INTO checkout_orders(id,user_id,offer_id,amount_cents,stripe_session_id,state,created_at) VALUES('new-price','u','tokens-50',300,'cs_new_price','pending',0)");
 const paid={id:'cs_new_price',mode:'payment',payment_status:'paid',currency:'usd',amount_total:300,metadata:{app:'balagan',order_id:'new-price'}};
 const before=await balance(db,'u');
 await fulfillStripe({DB:db},wrap('checkout.session.completed',paid));
 await fulfillStripe({DB:db},wrap('checkout.session.completed',paid));
 assert.equal(await balance(db,'u'),before+50);
});

test('welcome visits survive missed days and only five paid entries use passes',async t=>{
 const {db}=fixture(t), now=1700000000;
 const {signupCredit,welcomeVisit}=await import('../src/lib/free-credits.mjs');
 await signupCredit(db,'u',now).run();
 for(const day of [0,1,1,2,4,5,8,11,12])await welcomeVisit(db,'u',now+day*86400).run();
 assert.equal(await balance(db,'u',now+12*86400),80);
 for(let i=0;i<6;i++)assert.equal((await reserveEntry(db,{userId:'u',game:'tower-jumper',roundId:crypto.randomUUID()},now+12*86400)).cost,i<5?0:10);
});
