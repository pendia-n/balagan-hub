import test from 'node:test'
import assert from 'node:assert/strict'
import {sessionCookie,signSession,verifySession,SESSION_SECONDS} from '../src/lib/session.mjs'
test('220 days and exact expiry, logout and audience isolation',async()=>{
 const now=1800000000, end=now+220*86400, fixture='aa'.repeat(32)
 assert.equal(SESSION_SECONDS,end-now)
 assert.match(sessionCookie('demo',end,now),/Max-Age=19008000$/)
 assert.match(sessionCookie('',end,now),/Max-Age=0$/)
 const token=await signSession(fixture,{id:'s',user_id:'u',expires_at:end},'balagan',now)
 assert.ok(await verifySession(fixture,token,'balagan',end-1))
 assert.equal(await verifySession(fixture,token,'balagan',end),null)
 assert.equal(await verifySession(fixture,token,'other',now),null)
 const legacy=await signSession(fixture,{id:'s',user_id:'u',expires_at:end},'thiskicks',now)
 const claims=await verifySession(fixture,legacy,'thiskicks',now)
 assert.equal(claims.exp,now+77*86400)
 assert.equal(claims.parentExp,end)
})
