import { refill } from '../src/lib/fulfill.mjs';
import { balance, reserveEntry, settleRound } from '../src/lib/wallet.mjs';

const coveLoot=Object.freeze({coin:5,silver:10,gold:25});
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const response = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' }
});

export default {
  async fetch(request, { DB }) {
    if (request.method !== 'POST') return response({error:'method'}, 405);
    const path = new URL(request.url).pathname;
    if (!['/balance','/entry','/reward','/cove-reward','/social-reward','/pair-hold','/pair-settle','/word-reward','/cooking-reward','/delivery-reward'].includes(path)) return response({error:'route'}, 404);
    const info = await request.json().catch(() => null);
    if (!info || typeof info.userId !== 'string' || !uuid.test(info.userId)) return response({error:'user'}, 400);
    const { userId, game, runId, milestone } = info;
    const now = Math.floor(Date.now() / 1000);
    if (path === '/balance') {
      await refill(DB,userId,now);
      return response({balance:await balance(DB,userId,now)});
    }
    if (typeof runId !== 'string' || !uuid.test(runId)) return response({error:'run'}, 400);
    if (path === '/entry') {
      if (!['echo-deep','air-death','parcel-float','mosslight-cove','pair-us','word-magic','organic-telegram'].includes(game)) return response({error:'game'}, 400);
      await refill(DB,userId,now);
      const entry = await reserveEntry(DB,{userId,game,roundId:runId},now);
      if (!entry || entry.state === 'released') return response({balance:await balance(DB,userId,now)}, 402);
      await settleRound(DB,game,runId,'spent',userId);
      return response({balance:await balance(DB,userId,now),cost:entry.cost});
    }
    if (path === '/pair-hold' || path === '/pair-settle') {
      if (game !== 'pair-us') return response({error:'game'},400);
      if (path === '/pair-settle') {
        if (!['spent','released'].includes(info.outcome)) return response({error:'outcome'},400);
        await settleRound(DB,game,runId,info.outcome,userId);
        return response({ok:true});
      }
      await refill(DB,userId,now);
      const entry = await reserveEntry(DB,{userId,game,roundId:runId},now);
      return entry && entry.state !== 'released' ? response({cost:entry.cost}) : response({error:'balance'},402);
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
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND cost=10`)
        .bind(key,now,game,userId,runId).run();
      const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'entry'},409);
    }
    if (path === '/word-reward') {
      const awards = {20:5,60:15,80:30,100:80};
      if (game !== 'word-magic' || !Number.isInteger(milestone) || !Object.hasOwn(awards,milestone)) return response({error:'milestone'},400);
      const paid=await DB.prepare(`SELECT 1 FROM game_entries
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND cost=15`).bind(game,userId,runId).first();
      if(!paid)return response({error:'entry'},409);
      const key='word-reward:'+runId+':'+milestone+':'+userId;
      await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
        SELECT ?,id,?,NULL,? FROM users WHERE id=?`).bind(key,awards[milestone],now,userId).run();
      const grant=await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
      return grant ? response({amount:grant.amount}) : response({error:'grant'},409);
    }
    if (path === '/social-reward') {
      const amounts = {'pair-us':[10,25], 'weight-crack':[5,15], 'height-lego':[5,15]};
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
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND cost=10`).bind(game,userId,runId).first();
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
        WHERE game=? AND user_id=? AND round_id=? AND state='spent' AND cost=5`).bind(game,userId,runId).first();
      if (!paid) return response({error:'entry'}, 409);
    }
    const key = 'solo-reward:' + game + ':' + runId + ':' + milestone + ':' + userId;
    await DB.prepare(`INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
      SELECT ?,id,?,NULL,? FROM users WHERE id=?`).bind(key,5,now,userId).run();
    const grant = await DB.prepare('SELECT amount FROM token_grants WHERE id=?').bind(key).first();
    if (!grant) return response({error:'grant'}, 409);
    return response({balance:await balance(DB,userId,now),amount:grant.amount});
  }
};
