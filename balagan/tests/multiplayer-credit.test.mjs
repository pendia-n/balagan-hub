import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {creditMatch} from '../game-worker/multiplayer.mjs'
function setup(t){
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 sql.exec(readFileSync(new URL('../migrations/0001_accounts_wallet.sql',import.meta.url),'utf8'))
 const users=Array.from({length:10},()=>crypto.randomUUID())
 users.forEach(id=>sql.prepare("INSERT INTO users VALUES(?,?,'test',0)").run(id,id))
 const db={prepare:q=>({bind:(...p)=>({first:()=>sql.prepare(q).get(...p),run:()=>sql.prepare(q).run(...p)})})}
 const now=86400*20000-10500
 const win=(game,i,match=crypto.randomUUID(),time=now,who=0)=>creditMatch(db,{game,userId:users[who],opponent:users[i],match,finished:time},time)
 return {win,sql,now}
}
test('wallet limits across games, partial final prize, UTC+3 reset',async t=>{
 const {win,now}=setup(t)
 for(const [game,n] of [['astroexpress',2],['clash-daemon',3],['battering',3],['unclasp-slime',2],['astroexpress',0]])
  assert.equal((await win(game,1)).amount,n)
 assert.equal((await win('unclasp-slime',1,crypto.randomUUID(),now+86400)).amount,4)
})
test('repeat opponents, duplicate callbacks, self matches and reversed pairs',async t=>{
 const {win,sql,now}=setup(t),id=crypto.randomUUID()
 await Promise.all(Array.from({length:8},()=>win('astroexpress',1,id)))
 assert.equal((await win('astroexpress',1)).amount,0)
 assert.equal((await win('astroexpress',0,crypto.randomUUID(),now,1)).amount,0)
 assert.equal((await win('astroexpress',0)).amount,0)
 assert.equal((await win('astroexpress',2,id)).amount,0)
 assert.equal(sql.prepare('SELECT count(*) n FROM token_grants').get().n,1)
})
for(const [game,limit] of [['astroexpress',3],['battering',2],['clash-daemon',2],['unclasp-slime',2]])
 test(game+' per-game cap',async t=>{
  const {win}=setup(t)
  for(let i=1;i<=limit+1;i++)assert.equal((await win(game,i)).amount>0,i<=limit)
 })
