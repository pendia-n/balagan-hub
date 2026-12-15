import { dailyCredit, welcomeVisit } from './free-credits.mjs';

const prices = Object.freeze({ 'betilim-horse':15, 'betilim-motorcycle':35, 'astroexpress-solo':0, 'astroexpress-hvm':0, 'deimp-totem-solo':1, 'deimp-totem-hvm':2, 'unclasp-slime-solo':4, 'unclasp-slime-hvm':10, 'word-magic-refresh':3, 'snow-rescue-continue':3, wemember:15, sorriest:20, barara:30, 'echo-deep':5, 'air-death':5, 'parcel-float':5, 'drift-liner':10, 'mosslight-cove':10, 'pair-us':5, 'word-magic':15, 'organic-telegram':10, 'all-ways-luck':10, 'hydra-bit':15, 'hydra-bit-solo':0, 'tower-jumper':10, 'roamy-sofa':100, 'roamy-tv':90, 'roamy-bed':85, 'roamy-table':65, 'roamy-stove':90, 'roamy-basket':40, 'roamy-board':35, 'roamy-rug':45, 'roamy-lamp':50, 'roamy-plant':45, 'roamy-painting':45, 'roamy-vase':55, 'roamy-david':125 });
export const pitchPrice = 5;
const timestamp = () => Math.floor(Date.now() / 1000);
const availableGrants = `
  SELECT g.id, g.created_at, g.expires_at, g.amount - COALESCE((
    SELECT sum(a.amount) FROM token_allocations a JOIN game_entries e ON e.id=a.entry_id
    WHERE a.grant_id=g.id AND e.state IN ('reserved','spent')
  ),0) AS remaining FROM token_grants g WHERE g.user_id=? AND g.created_at<=? AND (g.expires_at IS NULL OR g.expires_at>?)
`;

export async function balance(db, userId, now=timestamp()) {
  const total = db.prepare('SELECT COALESCE(sum(remaining),0) AS total FROM ('+availableGrants+')').bind(userId,now,now);
  const [, result] = await db.batch([dailyCredit(db,userId,now),total]);
  return result.results[0].total;
}

export async function reserveEntry(db, {userId, game, roundId, dailyLimit=null}, now=timestamp()) {
  if (!Object.hasOwn(prices,game) || typeof roundId!=='string' || !/^[a-f0-9-]{36}$/.test(roundId)) throw new Error('Invalid game round');
  const id = crypto.randomUUID();
  const date = new Date(now*1000).toISOString().slice(0,10);
  const dayStart = Math.floor((now + 175 * 60) / 86400) * 86400 - 175 * 60;
  const free = game==='wemember' ? date : null;
  const passEligible = prices[game]>0 && !game.startsWith('betilim-') && !game.startsWith('roamy-') && !['word-magic-refresh','snow-rescue-continue'].includes(game);
  const reserve = db.prepare(`
    WITH free AS (
      SELECT ? AS day WHERE ? IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM game_entries WHERE user_id=? AND game=? AND free_day=? AND state!='released'
      )
    ), pass AS (
      SELECT ? AS marker WHERE ?=1 AND NOT EXISTS(SELECT 1 FROM free)
      AND EXISTS(SELECT 1 FROM token_grants WHERE user_id=? AND id LIKE 'welcome:%')
      AND (SELECT count(*) FROM game_entries WHERE user_id=? AND free_day LIKE 'pass:%' AND state!='released')<5
    ), eligible AS (
      SELECT coalesce((SELECT day FROM free),(SELECT marker FROM pass)) AS day,
        CASE WHEN EXISTS(SELECT 1 FROM free) OR EXISTS(SELECT 1 FROM pass) THEN 0 ELSE ? END AS cost
    )
    INSERT INTO game_entries (id,user_id,game,round_id,cost,free_day,state,created_at)
    SELECT ?,?,?,?,cost,day,'reserved',? FROM eligible
    WHERE (cost=0 OR ?<=(SELECT COALESCE(sum(remaining),0) FROM (`+availableGrants+`)))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM game_entries WHERE user_id=? AND game=? AND round_id=?)
        OR (SELECT count(*) FROM game_entries WHERE user_id=? AND game=? AND state!='released' AND created_at>=?) < ?)
    ON CONFLICT(user_id,game,round_id) DO NOTHING
  `).bind(free,free,userId,game,free,'pass:'+roundId,Number(passEligible),userId,userId,prices[game],
    id,userId,game,roundId,now,game==='all-ways-luck'?15:prices[game],userId,now,now,
    dailyLimit,userId,game,roundId,userId,game,dayStart,dailyLimit);
  await db.batch([welcomeVisit(db,userId,now),dailyCredit(db,userId,now),reserve,allocateTokens(db,userId,id,now)]);
  return db.prepare('SELECT id,state,cost,free_day FROM game_entries WHERE user_id=? AND game=? AND round_id=?')
    .bind(userId,game,roundId).first();
}

function allocateTokens(db, userId, id, now) {
  return db.prepare(`
    WITH grants AS (`+availableGrants+`), ranked AS (
      SELECT id,remaining,COALESCE(sum(remaining) OVER(
        ORDER BY expires_at IS NULL, expires_at, created_at,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ),0) AS used FROM grants WHERE remaining>0
    )
    INSERT INTO token_allocations(entry_id,grant_id,amount)
    SELECT e.id,r.id,min(r.remaining,e.cost-r.used)
    FROM game_entries e CROSS JOIN ranked r WHERE e.id=? AND r.used<e.cost
  `).bind(userId,now,now,id);
}

export async function pitchQuote(db, userId, now=timestamp()) {
  const prior = await db.prepare('SELECT 1 FROM thiskicks_pitches WHERE owner_id=? LIMIT 1').bind(userId).first();
  return {cost:prior ? pitchPrice : 0, balance:await balance(db,userId,now)};
}

export async function publishPitch(db, {id, userId, title, body, image, maxCost, category='recreational', targetGame='new'}, now=timestamp()) {
  const entryId = crypto.randomUUID();
  const charge = db.prepare(`
    WITH quote AS (
      SELECT CASE WHEN EXISTS(SELECT 1 FROM thiskicks_pitches WHERE owner_id=?)
        THEN ? ELSE 0 END AS cost
    )
    INSERT INTO game_entries(id,user_id,game,round_id,cost,state,created_at)
    SELECT ?,?,'thiskicks',?,cost,'spent',? FROM quote
    WHERE cost<=? AND (cost=0 OR cost<=(SELECT COALESCE(sum(remaining),0) FROM (`+availableGrants+`)))
    ON CONFLICT(user_id,game,round_id) DO NOTHING
  `).bind(userId,pitchPrice,entryId,userId,id,now,maxCost,userId,now,now);
  const publish = db.prepare(`
    INSERT INTO thiskicks_pitches(id,owner_id,title,body,image_key,created_at,category,target_game)
    SELECT ?,?,?,?,?,?,?,? FROM game_entries WHERE id=?
  `).bind(id,userId,title,body,image,now,category,targetGame,entryId);
  await db.batch([dailyCredit(db,userId,now),charge,allocateTokens(db,userId,entryId,now),publish]);
  return db.prepare('SELECT id,image_key FROM thiskicks_pitches WHERE id=? AND owner_id=?').bind(id,userId).first();
}

export async function settleRound(db, game, roundId, outcome, userId) {
  if (!Object.hasOwn(prices,game) || !['spent','released'].includes(outcome)) throw new Error('Invalid settlement');
  return db.prepare("UPDATE game_entries SET state=? WHERE game=? AND round_id=? AND state='reserved' AND (? IS NULL OR user_id=?)")
    .bind(outcome,game,roundId,userId ?? null,userId ?? null).run();
}
