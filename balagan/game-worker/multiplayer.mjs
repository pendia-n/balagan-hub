// Service binding only. Neither award amount nor settlement day comes from a browser.
const prizes=new Map([['astroexpress',[2,3]],['clash-daemon',[3,2]],['battering',[3,2]],['unclasp-slime',[4,2]]])
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
export async function creditMatch(db,{game,userId,opponent,match,finished},now){
 const terms=prizes.get(game)
 if(!terms||![userId,opponent,match].every(x=>typeof x==='string'&&uuid.test(x))||userId===opponent||
    !Number.isSafeInteger(finished)||finished>now+5||finished<now-120)return {amount:0,reason:'invalid'}
 const [amount,limit]=terms
 const day=Math.floor((finished+10500)/86400)
 const pair=[userId,opponent].sort().join(':')
 const prefix='mp:'+day+':', gamePrefix=prefix+game+':'
 const id=gamePrefix+match+':'+pair
 // One atomic statement, including partial last awards and repeat-pair checks.
 await db.prepare(`INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at)
 SELECT ?,?,MIN(?,10-total),NULL,? FROM (
   SELECT COALESCE(SUM(amount),0) total,COUNT(CASE WHEN id GLOB ? THEN 1 END) wins
   FROM token_grants WHERE user_id=? AND id GLOB ?
 ) WHERE total<10 AND wins<?
 AND (SELECT COUNT(*) FROM users WHERE id IN (?,?))=2
 AND NOT EXISTS(SELECT 1 FROM token_grants WHERE user_id IN (?,?) AND id GLOB ?)
 AND NOT EXISTS(SELECT 1 FROM token_grants WHERE id GLOB ?)`)
 .bind(id,userId,amount,now,gamePrefix+'*',userId,prefix+'*',limit,userId,opponent,
    userId,opponent,gamePrefix+'*:'+pair,gamePrefix+match+':*').run()
 const result=await db.prepare('SELECT amount FROM token_grants WHERE id=? AND user_id=?').bind(id,userId).first()
 return result?{amount:result.amount}:{amount:0,reason:'limit'}
}
