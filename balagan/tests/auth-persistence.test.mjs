import {test} from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFile,mkdtemp,mkdir,writeFile,cp} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {onRequest} from '../src/middleware.js';
const dir=await mkdtemp(join(tmpdir(),'hub-auth-fixture-'));await mkdir(join(dir,'lib'));await mkdir(join(dir,'pages/api'),{recursive:true});
for(const f of ['hub','session','accounts','password-recovery','free-credits']){let s=await readFile(new URL('../src/lib/'+f+'.mjs',import.meta.url),'utf8');if(f==='hub')s=s.replace("import { env } from 'cloudflare:workers';","const env=globalThis.__hubAuthFixture;");await writeFile(join(dir,'lib',f+'.mjs'),s)}
for(const f of ['authorize','account'])await cp(new URL('../src/pages/api/'+f+'.js',import.meta.url),join(dir,'pages/api',f+'.mjs'));
const sql=new DatabaseSync(':memory:');for(const f of ['0001_accounts_wallet','0002_signin_proof','0016_password_recovery'])sql.exec(await readFile(new URL('../migrations/'+f+'.sql',import.meta.url),'utf8'));
const db={prepare(q){return {bind(...p){return {
 first:async()=>sql.prepare(q).get(...p),
 run:async()=>({meta:{changes:Number(sql.prepare(q).run(...p).changes)}})
 };}};}};
globalThis.__hubAuthFixture={DB:db,BALAGAN_JWT_SECRET:'ab'.repeat(32),BALAGAN_PASSWORD_PEPPER:'cd'.repeat(32)};
const {signSession,SESSION_SECONDS}=await import(pathToFileURL(join(dir,'lib/session.mjs'))),{GET}=await import(pathToFileURL(join(dir,'pages/api/authorize.mjs'))),{POST}=await import(pathToFileURL(join(dir,'pages/api/account.mjs'))),{newSession}=await import(pathToFileURL(join(dir,'lib/accounts.mjs')));
const userId=crypto.randomUUID();sql.prepare('INSERT INTO users VALUES(?,?,?,?)').run(userId,'fixture','fixture',0);const session=await newSession(db,userId),token=await signSession(globalThis.__hubAuthFixture.BALAGAN_JWT_SECRET,session,'balagan'),cookies={get:name=>name==='__Host-balagan'?{value:token}:undefined},guest={get:()=>undefined};
test('all three existing hub sessions authorize directly to game callback',async()=>{for(const [game,host]of [['astroexpress','astroexpress.balagan.live'],['deimp-totem','deimp-totem.balagan.live'],['unclasp-slime','unclasp-slime.balagan.live']]){const r=await GET({url:new URL('https://balagan.live/api/authorize?'+new URLSearchParams({game,challenge:'12'.repeat(32),state:'34'.repeat(16),prompt:'none'})),cookies});assert.equal(r.status,303);assert.equal(new URL(r.headers.get('Location')).host,host);assert.ok(new URL(r.headers.get('Location')).searchParams.has('code'));assert.ok(!r.headers.get('Location').includes('/signin'))}});
test('silent guest restoration returns to game without a credentials page; explicit sign-in still works',async()=>{const u=new URL('https://balagan.live/api/authorize?'+new URLSearchParams({game:'astroexpress',challenge:'12'.repeat(32),state:'34'.repeat(16),prompt:'none'}));const r=await GET({url:u,cookies:guest});assert.equal(new URL(r.headers.get('Location')).searchParams.get('guest'),'1');u.searchParams.delete('prompt');assert.ok((await GET({url:u,cookies:guest})).headers.get('Location').startsWith('/signin?'))});
test('signed-in signup/signin POST cannot replace the account or session',async()=>{for(const mode of ['signin','register']){const r=await POST({request:new Request('https://balagan.live/api/account',{method:'POST',headers:{Origin:'https://balagan.live','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({mode})}),cookies,url:new URL('https://balagan.live/api/account')});assert.equal(r.status,303);assert.equal(r.headers.get('Location'),'/account');assert.equal(r.headers.get('Set-Cookie'),null)}assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,1)});
test('auth and account responses including redirects are private and cannot be cached',async()=>{for(const path of ['/signin','/register','/signup','/account','/wallet','/api/authorize','/api/account']){const r=await onRequest({url:new URL('https://balagan.live'+path)},async()=>new Response(null,{status:303,headers:{Location:'/account'}}));assert.match(r.headers.get('Cache-Control'),/no-store/);assert.equal(r.headers.get('Cloudflare-CDN-Cache-Control'),'no-store');assert.match(r.headers.get('Vary'),/Cookie/)}});

test('signup, recovery, sign-in and seven distinct welcome windows',async()=>{
  db.batch=async statements=>{
    sql.exec('BEGIN');
    try{
      const result=[];
      for(const statement of statements)result.push(await statement.run());
      sql.exec('COMMIT');
      return result;
    }catch(error){sql.exec('ROLLBACK');throw error}
  };
  const url=new URL('https://balagan.live/api/account');
  const submit=(mode,password='Long unique phrase 123')=>POST({cookies:guest,url,request:new Request(url,{
    method:'POST', headers:{Origin:url.origin},body:new URLSearchParams({mode,username:'newvisitor',password})
  })});
  assert.match((await submit('register','password12345')).headers.get('location'),/strong-password/);
  const response=await submit('register');
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.ok(response.headers.has('set-cookie'));
  const code=(await response.text()).match(/<code id="secret">([a-f0-9]{32})<\/code>/)?.[1];
  assert.ok(code);
  const user=sql.prepare("SELECT * FROM users WHERE username='newvisitor'").get();
  const {verifyRecovery}=await import('../src/lib/password-recovery.mjs');
  assert.ok((await verifyRecovery(db,user.username,code,globalThis.__hubAuthFixture.BALAGAN_PASSWORD_PEPPER,user.created_at)).token);
  assert.match((await submit('register')).headers.get('location'),/error=username/);
  assert.match((await submit('signin','Wrong password 99')).headers.get('location'),/credentials/);
  const signin=await submit('signin');
  assert.equal(signin.headers.get('location'),'/account');
  const {dailyWindow,dailyCredit,welcomeVisit}=await import('../src/lib/free-credits.mjs');
  const start=dailyWindow(user.created_at).start;
  assert.equal(new Date(start*1000).toISOString().slice(11,19),'21:05:00');
  const grants=()=>sql.prepare("SELECT count(*) n,sum(amount) amount FROM token_grants WHERE user_id=? AND expires_at IS NULL").get(user.id);
  for(const [index,day] of [0,1,2,3,6,7,9,10,11].entries()){
    const now=start+day*86400;
    for(const time of [now,now,now+86399]){
      await welcomeVisit(db,user.id,time).run();
      await dailyCredit(db,user.id,time).run();
    }
    const expected=Math.min(7,index+1);
    assert.equal(grants().n,expected);
    assert.equal(grants().amount,expected*10);
    const daily=sql.prepare('SELECT coalesce(sum(amount),0) n FROM token_grants WHERE user_id=? AND expires_at>?').get(user.id,now);
    assert.equal(daily.n,day?10:0);
  }
});
