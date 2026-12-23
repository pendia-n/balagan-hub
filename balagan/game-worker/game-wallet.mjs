import {creditMatch} from './multiplayer.mjs'
export {TowerRewardRun} from './tower-run.mjs';
import { refill } from '../src/lib/fulfill.mjs';
import { balance, reserveEntry, settleRound } from '../src/lib/wallet.mjs';

const coveLoot=Object.freeze({coin:5,silver:10,gold:25});
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const response = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' }
});

import {collectAds} from '../src/lib/sponsors.mjs';
export default {
 async scheduled(controller,env,ctx){ctx.waitUntil(collectAds(env))},
  async fetch(request, env) {
    const {DB}=env;
    if (request.method !== 'POST') return response({error:'method'}, 405);
    const path = new URL(request.url).pathname;
    if (!['/multiplayer','/betilim-entry','/betilim-grant','/habibi','/arcade-entry','/arcade-grant','/battering-grant','/clash-grant','/word-refresh','/balance','/entry','/reward','/cove-reward','/social-reward','/pair-hold','/pair-settle','/word-reward','/cooking-reward','/delivery-reward','/luck-hold','/luck-settle','/luck-reward','/roamy-reward','/roamy-furniture','/roamy-neighbor','/drift-reward','/hydra-reward','/hydra-solo-owner','/hydra-versus-reward','/tower-start','/tower-advance'].includes(path)) return response({error:'route'}, 404);
    const info = await request.json().catch(() => null);
    if (!info || typeof info.userId !== 'string' || !uuid.test(info.userId)) return response({error:'user'}, 400);
    const { userId, game, runId, milestone } = info;
    const now = Math.floor(Date.now() / 1000);
    if(path==='/multiplayer')return response(await creditMatch(DB,info,now));
    if(path==='/betilim-entry'){
      if(game!=='betilim'||!['horse','motorcycle'].includes(info.mode)||!uuid.test(runId||''))return response({error:'entry'},400);
      await refill(DB,userId,now);
      const item=game+'-'+info.mode;
      const entry=await reserveEntry(DB,{userId,game:item,roundId:runId},now);
      if(!entry||entry.state==='released')return response({error:'balance'},402);
      if(entry.state!=='spent')await settleRound(DB,item,runId,'spent',userId);
      return response({ok:true,cost:entry.cost});
    }
    if(path==='/betilim-grant'){
      const {key,amount}=info;
      const [period,owner]=String(key).split(':');
      const max={round:50,day:100,week:200}[period.split('-')[0]];
      if(game!=='betilim'||owner!==userId||!/^(round|day|week)-[0-9]{13}$/.test(period)||!Number.isInteger(amount)||amount<1||amount>max)return response({error:'grant'},400);
      const id='betilim:'+period+':'+userId;
      await DB.prepare('INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at) SELECT ?,id,?,NULL,? FROM users WHERE id=?').bind(id,amount,now,userId).run();
      return await DB.prepare('SELECT id FROM token_grants WHERE id=?').bind(id).first()?response({ok:true,amount}):response({error:'unknown'},404);
    }
    if(path==='/habibi'){
      const {tier,day}=info, amount=[1,1,2,3,5,8,10][tier];
      if(!Number.isInteger(tier)||!amount||day!==Math.floor((now+10500)/86400))return response({error:'tier'},400);
      const id='habibi:'+day+':'+tier+':'+userId;
      await DB.prepare('INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at) SELECT ?,id,?,NULL,? FROM users WHERE id=?').bind(id,amount,now,userId).run();
      return await DB.prepare('SELECT id FROM token_grants WHERE id=?').bind(id).first()?response({ok:true,amount}):response({error:'unknown'},404);
    }
    if(path==='/arcade-entry'){
      if(!['astroexpress','deimp-totem','unclasp-slime'].includes(game)||!['solo','hvm'].includes(info.mode)||!uuid.test(runId||''))return response({error:'entry'},400);
      await refill(DB,userId,now);const item=game+'-'+info.mode;
      const entry=await reserveEntry(DB,{userId,game:item,roundId:runId},now);
      if(!entry||entry.state==='released')return response({balance:await balance(DB,userId,now)},402);
      await settleRound(DB,item,runId,'spent',userId);return response({ok:true,cost:entry.cost,balance:await balance(DB,userId,now)});
    }
    if(path==='/arcade-grant'){
      const {key,amount}=info,settings={astroexpress:{every:50,milestone:10,win:0,max:50},'deimp-totem':{every:25,milestone:3,win:5,max:5},'unclasp-slime':{every:15,milestone:5,win:15,max:75}},cfg=settings[game];
      if(!cfg||typeof key!=='string'||!Number.isSafeInteger(amount)||amount<1||amount>cfg.max)return response({error:'grant'},400);
      const m=/^(milestone|win):([0-9a-f-]{36}):([1-9][0-9]*)$/.exec(key),rank=/^ranking:-?[0-9]+:[0-9a-f-]{36}$/.test(key);
      if(m){const count=Number(m[3]);if(m[1]==='milestone'&&(count%cfg.every||amount!==cfg.milestone)||m[1]==='win'&&(amount!==cfg.win||count!==(game==='deimp-totem'?10:1)))return response({error:'milestone'},400);
        const paid=await DB.prepare("SELECT 1 FROM game_entries WHERE game=? AND user_id=? AND round_id=? AND state='spent'").bind(game+'-'+(m[1]==='win'?'hvm':'solo'),userId,m[2]).first();if(!paid)return response({error:'entry-owner'},403);
      }else if(!rank||game==='deimp-totem'||!key.endsWith(':'+userId))return response({error:'grant-key'},400);
      const id='arcade:'+game+':'+key+':'+userId;await DB.prepare('INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at) SELECT ?,id,?,NULL,? FROM users WHERE id=?').bind(id,amount,now,userId).run();
      const g=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(id).first();return g?response({ok:true,amount:g.amount}):response({error:'user-not-found'},404);
    }
    if(path==='/battering-grant'){
      const {key,amount}=info;
      if(game!=='battering'||typeof key!=='string'||!Number.isSafeInteger(amount)||amount<1||amount>120||!(/^(?:milestone:[0-9a-f-]{36}:(?:20|40|60|80|100)|ranking:-?[0-9]+:[0-9a-f-]{36})$/.test(key)))return response({error:'grant'},400);
      if(key.startsWith('milestone:')&&amount!==5)return response({error:'amount'},400);
      const id='battering:'+key+':'+userId;
      await DB.prepare('INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at) SELECT ?,id,?,NULL,? FROM users WHERE id=?').bind(id,amount,now,userId).run();
      const grant=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(id).first();
      return grant?response({ok:true,amount:grant.amount}):response({error:'user-not-found'},404);
    }
    if(path==='/clash-grant'){
      const {key,amount}=info;
      if(game!=='clash-daemon'||typeof key!=='string'||!Number.isSafeInteger(amount)||amount<1||amount>100||!(/^(?:milestone:[0-9a-f-]{36}:(?:50|100)|ranking:-?[0-9]+:[0-9a-f-]{36})$/.test(key)))return response({error:'grant'},400);
      if(key.startsWith('milestone:')&&amount!==5)return response({error:'amount'},400);
      const id='clash-daemon:'+key+':'+userId;
      await DB.prepare('INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at) SELECT ?,id,?,NULL,? FROM users WHERE id=?').bind(id,amount,now,userId).run();
      const grant=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(id).first();
      return grant?response({ok:true,amount:grant.amount}):response({error:'user-not-found'},404);
    }
    if (path === '/balance') {
      await refill(DB,userId,now);
      return response({balance:await balance(DB,userId,now)});
    }
    if (path === '/roamy-neighbor') {
      if (game !== 'tiny-roamy') return response({error:'game'},400);
      const excluded = typeof info.current === 'string' && uuid.test(info.current) ? info.current : userId;
      const pivot = crypto.randomUUID();
      const neighbor = await DB.prepare('SELECT id,username FROM users WHERE id>=? AND id NOT IN (?,?) ORDER BY id LIMIT 1')
        .bind(pivot,userId,excluded).first() ??
        await DB.prepare('SELECT id,username FROM users WHERE id NOT IN (?,?) ORDER BY id LIMIT 1').bind(userId,excluded).first();
      return response({neighbor:neighbor??null});
    }
    if (path === '/roamy-reward') {
      const day = info.day;
      const today = new Date(Date.now() + 175 * 60_000).toISOString().slice(0,10);
      if (game !== 'tiny-roamy' || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) {
        return response({error:'day'},400);
      }
      const key = 'roamy-reward:' + day + ':' + userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,15,NULL,? FROM users WHERE id=?`).bind(key,now,userId).run();
      const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'grant'},409);
    }
    if (typeof runId !== 'string' || !uuid.test(runId)) return response({error:'run'}, 400);
    if(path==='/tower-start'||path==='/tower-advance'){
      if(game!=='tower-jumper')return response({error:'game'},400);
      const stub=env.TOWER_RUNS.get(env.TOWER_RUNS.idFromName(runId));
      return stub.fetch('https://tower.internal/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:path==='/tower-start'?'start':'advance',userId,runId,seq:info.seq,frames:info.frames})});
    }
    if (path === '/roamy-furniture') {
      if (game !== 'tiny-roamy' || !['sofa','tv','bed','table','stove','basket','board','rug','lamp','plant','painting','vase','david'].includes(info.slot)) {
        return response({error:'furniture'},400);
      }
      const item = 'roamy-' + info.slot;
      await refill(DB,userId,now);
      const entry = await reserveEntry(DB,{userId,game:item,roundId:runId},now);
      if (!entry || entry.state === 'released') return response({balance:await balance(DB,userId,now)},402);
      await settleRound(DB,item,runId,'spent',userId);
      return response({balance:await balance(DB,userId,now),cost:entry.cost});
    }
    if(path==='/word-refresh'){
      if(game!=='word-magic')return response({error:'game'},400);
      await refill(DB,userId,now);
      const entry=await reserveEntry(DB,{userId,game:'word-magic-refresh',roundId:runId},now);
      if(!entry||entry.state==='released')return response({balance:await balance(DB,userId,now)},402);
      await settleRound(DB,'word-magic-refresh',runId,'spent',userId);
      return response({cost:3,balance:await balance(DB,userId,now)});
    }
    if (path === '/entry') {
      if (!['echo-deep','air-death','parcel-float','drift-liner','mosslight-cove','pair-us','word-magic','organic-telegram','snow-rescue-continue','hydra-bit','hydra-bit-solo','tower-jumper'].includes(game)) return response({error:'game'}, 400);
      await refill(DB,userId,now);
      const entry = await reserveEntry(DB,{userId,game,roundId:runId},now);
      if (!entry || entry.state === 'released') return response({balance:await balance(DB,userId,now)}, 402);
      await settleRound(DB,game,runId,'spent',userId);
      return response({balance:await balance(DB,userId,now),cost:entry.cost});
    }
    if(path==='/hydra-solo-owner'){const entry=game==='hydra-bit'&&await DB.prepare("SELECT 1 FROM game_entries WHERE game='hydra-bit-solo' AND user_id=? AND round_id=? AND state='spent' AND cost=0").bind(userId,runId).first();return entry?response({ok:true}):response({error:'solo-entry-owner'},403);}
    if (path === '/hydra-reward') {
      if (game !== 'hydra-bit' || ![35,70,100].includes(milestone)) return response({error:'milestone'},400);
      const amount=milestone===100?15:10;
      const key='hydra-reward:'+runId+':'+milestone+':'+userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,?,NULL,? FROM users WHERE id=? AND EXISTS (
          SELECT 1 FROM game_entries WHERE game='hydra-bit-solo' AND user_id=? AND round_id=? AND state='spent' AND cost=0
        )`).bind(key,amount,now,userId,userId,runId).run();
      const grant=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'entry-or-milestone'},409);
    }
    if (path === '/hydra-versus-reward') {
      // The Hydra Worker calls this after its Durable Object derives the final rank.
      // The browser never supplies a rank or score to the wallet service.
      if (game !== 'hydra-bit' || !Number.isSafeInteger(info.rank) || info.rank < 1 || info.rank > 3) return response({error:'rank'},400);
      const amount=info.rank===1?20:15;
      const key='hydra-versus-reward:'+runId+':'+userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,?,NULL,? FROM users WHERE id=? AND EXISTS (
          SELECT 1 FROM game_entries WHERE game='hydra-bit' AND user_id=? AND round_id=? AND state='spent' AND (cost=15 OR (cost=0 AND free_day LIKE 'pass:%'))
        )`).bind(key,amount,now,userId,userId,runId).run();
      const grant=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'entry-or-rank'},409);
    }
    if (path === '/pair-hold' || path === '/pair-settle') {
      if (game !== 'pair-us') return response({error:'game'},400);
      if (path === '/pair-settle') {
        if (!['spent','released'].includes(info.outcome)) return response({error:'outcome'},400);
        await settleRound(DB,game,runId,info.outcome,userId);
        return response({ok:true});
      }
      await refill(DB,userId,now);
      const entry = await reserveEntry(DB,{userId,game,roundId:runId,dailyLimit:5},now);
      if(entry&&entry.state!=='released')return response({cost:entry.cost});
      const dayStart=Math.floor((now+175*60)/86400)*86400-175*60;
      const usage=await DB.prepare("SELECT count(*) AS count FROM game_entries WHERE user_id=? AND game='pair-us' AND state!='released' AND created_at>=?")
        .bind(userId,dayStart).first();
      return (usage?.count??0)>=5?response({error:'daily_limit'},429):response({error:'balance'},402);
    }
    if (path === '/cooking-reward') {
      if (game !== 'comfort-foods') return response({error:'game'},400);
      const key = 'cooking-reward:' + runId + ':' + userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,5,NULL,? FROM users WHERE id=?`).bind(key,now,userId).run();
      return await DB.prepare('SELECT 1 FROM token_grants WHERE id=?').bind(key).first()
        ? response({amount:5}) : response({error:'grant'},409);
    }
    if (path === '/delivery-reward') {
      if (game !== 'organic-telegram' || !Number.isSafeInteger(milestone) || milestone < 1) {
        return response({error:'milestone'},400);
      }
      const key = 'delivery-reward:' + runId + ':' + milestone + ':' + userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,user_id,10,NULL,? FROM game_entries
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND (cost=10 OR (cost=0 AND free_day LIKE 'pass:%'))`)
        .bind(key,now,game,userId,runId).run();
      const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'entry'},409);
    }
    if (path === '/drift-reward') {
      if (game !== 'drift-liner' || !Number.isSafeInteger(milestone) || milestone < 1 || milestone > 230) {
        return response({error:'milestone'},400);
      }
      const raceDay = new Date(Date.now() + 2 * 3600000 + 55 * 60000).toISOString().slice(0,10);
      const amount = info.cadence === 'half-hour' ? 3 : 1;
      const key = 'drift-reward:' + raceDay + ':' + (amount === 3 ? 'half-hour:' : '') + runId + ':' + milestone + ':' + userId;
      const prefix = 'drift-reward:' + raceDay + ':%:' + userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,?,NULL,? FROM users WHERE id=? AND EXISTS (
          SELECT 1 FROM game_entries WHERE game='drift-liner' AND user_id=? AND round_id=? AND state='spent' AND (cost=10 OR (cost=0 AND free_day LIKE 'pass:%'))
        ) AND (SELECT COALESCE(sum(amount),0) FROM token_grants WHERE id LIKE ?) <= ?`)
        .bind(key,amount,now,userId,userId,runId,prefix,230-amount).run();
      const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'entry-or-daily-cap'},409);
    }
    if (path.startsWith('/luck-')) {
      if (game !== 'all-ways-luck') return response({error:'game'},400);
      if (path === '/luck-hold') {
        const entry=await reserveEntry(DB,{userId,game,roundId:runId},now);
        return entry?.state==='reserved' ? response({ok:true}) : response({error:'balance'},402);
      }
      const entry=await DB.prepare('SELECT id,state,free_day FROM game_entries WHERE game=? AND user_id=? AND round_id=?')
        .bind(game,userId,runId).first();
      if(!entry)return response({error:'entry'},409);
      if(path==='/luck-reward'){
        if(entry.state!=='released'||!Number.isSafeInteger(milestone)||milestone<1)return response({error:'milestone'},409);
        await DB.prepare('INSERT OR IGNORE INTO token_grants VALUES (?,?,10,NULL,?)')
          .bind('luck:'+runId+':'+milestone+':'+userId,userId,now).run();
        return response({amount:10});
      }
      const charge=info.charge;
      if(![0,5,10].includes(charge))return response({error:'charge'},400);
      if(entry.state!=='reserved')return response({ok:true});
      if(charge && entry.free_day?.startsWith('pass:')){await settleRound(DB,game,runId,'spent',userId);return response({ok:true});}
      if(!charge){
        await settleRound(DB,game,runId,'released',userId);
        return response({ok:true});
      }
      const rank=`WITH ranked AS (
        SELECT a.grant_id, a.amount, COALESCE(sum(a.amount) OVER (ORDER BY a.grant_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS prior
        FROM token_allocations a JOIN game_entries e ON e.id=a.entry_id WHERE e.id=? AND e.state='reserved'
      )`;
      await DB.batch([
        DB.prepare(rank+` DELETE FROM token_allocations WHERE entry_id=? AND grant_id IN (SELECT grant_id FROM ranked WHERE prior>=?)`)
          .bind(entry.id,entry.id,charge),
        DB.prepare(rank+` UPDATE token_allocations SET amount=(SELECT min(amount,?-prior) FROM ranked WHERE grant_id=token_allocations.grant_id)
          WHERE entry_id=? AND grant_id IN (SELECT grant_id FROM ranked)`).bind(entry.id,charge,entry.id),
        DB.prepare("UPDATE game_entries SET cost=?,state='spent' WHERE id=? AND state='reserved'").bind(charge,entry.id),
      ]);
      return response({ok:true});
    }
    if (path === '/word-reward') {
      const awards = {20:5,60:15,80:30,100:80};
      const amount = awards[((milestone-1)%100)+1] ?? null;
      if (game !== 'word-magic' || !Number.isInteger(milestone) || amount === null) return response({error:'milestone'},400);
      const paid=await DB.prepare(`SELECT 1 FROM game_entries
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND (cost=15 OR (cost=0 AND free_day LIKE 'pass:%'))`).bind(game,userId,runId).first();
      if(!paid)return response({error:'entry'},409);
      const key='word-reward:'+runId+':'+milestone+':'+userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,?,NULL,? FROM users WHERE id=?`).bind(key,amount,now,userId).run();
      const grant=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'grant'},409);
    }
    if (path === '/social-reward') {
      const amounts = {'pair-us':[5,10,20,25], 'weight-crack':[5,15], 'height-lego':[5,15]};
      if (!Object.hasOwn(amounts,game) || !amounts[game].includes(info.amount)) return response({error:'reward'},400);
      const key = 'social-reward:' + game + ':' + runId + ':' + userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,?,NULL,? FROM users WHERE id=?`).bind(key,info.amount,now,userId).run();
      const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'grant'},409);
    }
    if (path === '/cove-reward') {
      const {loot}=info;
      if (game !== 'mosslight-cove' || !Object.hasOwn(coveLoot,loot)) return response({error:'loot'},400);
      const paid=await DB.prepare(`SELECT 1 FROM game_entries
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND (cost=10 OR (cost=0 AND free_day LIKE 'pass:%'))`).bind(game,userId,runId).first();
      if(!paid)return response({error:'entry'},409);
      const key='cove-reward:'+runId+':'+userId+':'+loot;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,?,NULL,? FROM users WHERE id=?`).bind(key,coveLoot[loot],now,userId).run();
      const grant=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'grant'},409);
    }
    if (!['echo-deep','air-death','parcel-float'].includes(game) || !Number.isSafeInteger(milestone) || milestone < 1
      || (game === 'air-death' && milestone !== 1)) return response({error:'milestone'}, 400);
    if (game === 'echo-deep' || game === 'parcel-float') {
      const paid = await DB.prepare(`SELECT 1 FROM game_entries
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND (cost=5 OR (cost=0 AND free_day LIKE 'pass:%'))`).bind(game,userId,runId).first();
      if (!paid) return response({error:'entry'}, 409);
    }
    const key = 'solo-reward:' + game + ':' + runId + ':' + milestone + ':' + userId;
    if (game === 'air-death') {
      const dayStart = Math.floor((now + 175 * 60) / 86400) * 86400 - 175 * 60;
      const inserted = await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,5,NULL,? FROM users WHERE id=? AND
        (SELECT COALESCE(sum(amount),0) FROM token_grants
          WHERE user_id=? AND id LIKE 'solo-reward:air-death:%' AND created_at>=?) < 20`)
        .bind(key,now,userId,userId,dayStart).run();
      const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      const daily = await DB.prepare(`SELECT COALESCE(sum(amount),0) AS total FROM token_grants
        WHERE user_id=? AND id LIKE 'solo-reward:air-death:%' AND created_at>=?`).bind(userId,dayStart).first();
      const dailyEarned = daily?.total ?? 0;
      if (!grant && dailyEarned < 20) return response({error:'grant'},409);
      if (!grant) return response({balance:await balance(DB,userId,now),amount:0,dailyEarned,capped:true,newlyCredited:false});
      const newlyCredited = (inserted.meta?.changes ?? inserted.changes ?? 0) > 0;
      return response({balance:await balance(DB,userId,now),amount:grant.amount,dailyEarned,capped:false,newlyCredited});
    }
    if (game === 'parcel-float') {
      const dayStart = Math.floor((now + 175 * 60) / 86400) * 86400 - 175 * 60;
      const inserted = await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,1,NULL,? FROM users WHERE id=? AND
        (SELECT COALESCE(sum(amount),0) FROM token_grants
          WHERE user_id=? AND id LIKE 'solo-reward:parcel-float:%' AND created_at>=?) < 10`)
        .bind(key,now,userId,userId,dayStart).run();
      const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      const newlyCredited = (inserted.meta?.changes ?? inserted.changes ?? 0) > 0;
      if (!grant) return response({balance:await balance(DB,userId,now),amount:0,capped:true,newlyCredited:false});
      return response({balance:await balance(DB,userId,now),amount:grant.amount,newlyCredited});
    }
    await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
      SELECT ?,id,?,NULL,? FROM users WHERE id=?`).bind(key,5,now,userId).run();
    const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
    if (!grant) return response({error:'grant'}, 409);
    return response({balance:await balance(DB,userId,now),amount:grant.amount});
  }
};
