import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {hashPassword,matchesPassword} from '../src/lib/accounts.mjs';
import {allowRecoveryAttempt,changePassword,hashRecoveryCode,matchesRecoveryCode,PASSWORD_COOLDOWN,resetProof,securityFor,strongPassword,verifyRecovery} from '../src/lib/password-recovery.mjs';
const pepper='ab'.repeat(32),first='First secure phrase 2026',second='Second secure phrase 2027';
function fixture(t){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');t.after(()=>sql.close());
 for(const name of ['0001_accounts_wallet','0002_signin_proof','0016_password_recovery'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:sql.prepare(q).run(...args)})}}}},async batch(statements){sql.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());sql.exec('COMMIT');return results;}catch(error){sql.exec('ROLLBACK');throw error;}}};
 return {sql,db,async user(){sql.prepare('INSERT INTO users VALUES (?,?,?,?)').run('u','fixture',await hashPassword(first,pepper),0);await securityFor(db,'u');sql.prepare('UPDATE account_security SET recovery_hash=? WHERE user_id=?').run(await hashRecoveryCode('garden24',pepper),'u');}};
}
test('recovery codes are hashed and wrong codes never produce reset permission',async t=>{
 const f=fixture(t);await f.user();const saved=f.sql.prepare('SELECT recovery_hash FROM account_security').get().recovery_hash;
 assert(!saved.includes('garden24'));assert(await matchesRecoveryCode('garden24',saved,pepper));assert(!await matchesRecoveryCode('wrong000',saved,pepper));
 assert.equal((await verifyRecovery(f.db,'fixture','wrong000',pepper,200000)).error,'credentials');
 assert.equal((await verifyRecovery(f.db,'missing','garden24',pepper,200000)).error,'credentials');
 assert.equal(f.sql.prepare('SELECT count(*) n FROM password_reset_challenges').get().n,0);
});
test('verified recovery resets once, expires proof, revokes game sessions, and shares the 24-hour limit',async t=>{
 const f=fixture(t);await f.user();f.sql.exec("INSERT INTO sessions VALUES('old','u',9999999); INSERT INTO signin_codes(digest,session_id,audience,expires_at,challenge) VALUES('old-proof','old','pair-us',9999999,'old-challenge')");
 const now=200000,{token}=await verifyRecovery(f.db,'fixture','garden24',pepper,now),proof=await resetProof(f.db,token,now);
 assert.equal(proof.user_id,'u');assert.equal(await resetProof(f.db,token,now+601),undefined);
 assert.deepEqual(await changePassword(f.db,{userId:'u',version:proof.version,password:second,pepper,proofToken:token,now}),{changed:true});
 const hash=f.sql.prepare('SELECT password_hash FROM users').get().password_hash;
 assert(await matchesPassword(second,hash,pepper));assert(!await matchesPassword(first,hash,pepper));
 assert.equal(f.sql.prepare('SELECT count(*) n FROM sessions').get().n,0);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM signin_codes').get().n,0);
 assert.equal(await resetProof(f.db,token,now),undefined);
 assert.equal((await verifyRecovery(f.db,'fixture','garden24',pepper,now+10)).error,'cooldown');
 const version=(await securityFor(f.db,'u')).version;
 assert.equal((await changePassword(f.db,{userId:'u',version,password:first,pepper,now:now+PASSWORD_COOLDOWN-1})).error,'cooldown');
 assert.deepEqual(await changePassword(f.db,{userId:'u',version,password:first,pepper,now:now+PASSWORD_COOLDOWN}),{changed:true});
});
test('stale versions and unverified reset tokens cannot change a password',async t=>{
 const f=fixture(t);await f.user();const now=200000;
 assert.equal((await changePassword(f.db,{userId:'u',version:0,password:second,pepper,proofToken:'a'.repeat(64),now})).error,'cooldown');
 const results=await Promise.all([changePassword(f.db,{userId:'u',version:0,password:second,pepper,now}),changePassword(f.db,{userId:'u',version:0,password:'Third secure phrase 2028',pepper,now})]);
 assert.equal(results.filter(r=>r.changed).length,1);
 assert.equal(f.sql.prepare('SELECT version FROM account_security').get().version,1);
});
test('server validates strength and rate limits attempts',async t=>{
 const f=fixture(t);assert(!strongPassword('password123456'));assert(!strongPassword('aaaaaaaaaa12'));assert(strongPassword(second));
 for(let i=0;i<8;i++)assert(await allowRecoveryAttempt(f.db,'user','fixture',8,200000,3600));
 assert(!await allowRecoveryAttempt(f.db,'user','fixture',8,200000,3600));
 assert(await allowRecoveryAttempt(f.db,'user','fixture',8,204000,3600));
});
