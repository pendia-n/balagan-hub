import {bindings,hub,signedIn} from '../../lib/hub.mjs';
import {newSession,validUsername} from '../../lib/accounts.mjs';
import {sessionCookie,signSession} from '../../lib/session.mjs';
import {allowRecoveryAttempt,changePassword,hashRecoveryCode,PASSWORD_COOLDOWN,RECOVERY_COOKIE,recoveryCookie,resetProof,securityFor,validRecoveryCode,verifyRecovery} from '../../lib/password-recovery.mjs';
export const prerender=false;
export async function POST({request,cookies,url}){
 if(request.headers.get('Origin')!==url.origin)return new Response('Invalid request origin',{status:403});
 if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type')||''))return new Response('Invalid form encoding',{status:415});
 const reader=request.body?.getReader();if(!reader)return new Response('Missing form',{status:400});
 let size=0,text='';const decoder=new TextDecoder();
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return new Response('Form too large',{status:413});}text+=decoder.decode(value,{stream:true});}
 const form=new URLSearchParams(text+decoder.decode()),mode=form.get('mode'),now=Math.floor(Date.now()/1000),db=bindings.DB;
 const redirect=(path,cookie)=>new Response(null,{status:303,headers:{Location:path,'Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})}});
 const current=await signedIn(cookies);
 const account=mode==='change'||mode==='set-code';
 if(account&&!current)return redirect('/signin');
 if(!account&&current)return redirect('/account');
 if(!['identify','verify','reset','change','set-code'].includes(mode))return new Response('Unknown action',{status:400});
 const username=form.get('username')?.trim()||'';
 const failure=code=>redirect(account?'/account?security='+code:'/recover?'+new URLSearchParams({error:code,...(validUsername(username)?{username,step:'code'}:{})}));
 const ip=request.headers.get('cf-connecting-ip')||'local';
 if(!await allowRecoveryAttempt(db,'ip',ip,20,now))return failure('rate');
 if(mode==='change'||mode==='set-code'){
  const security=await securityFor(db,current.user.id);
  if(mode==='set-code'){
   const code=form.get('code');if(!validRecoveryCode(code)||code===current.user.username.toLowerCase())return failure('code-format');
   const hash=await hashRecoveryCode(code,bindings.BALAGAN_PASSWORD_PEPPER);
   // Existing users can enroll their first recovery code without replacing a configured code.
   const result=await db.prepare('UPDATE account_security SET recovery_hash=? WHERE user_id=? AND recovery_hash IS NULL').bind(hash,current.user.id).run();
   return redirect('/account?security='+(result.meta.changes===1?'code-saved':'code-exists'));
  }
  const result=await changePassword(db,{userId:current.user.id,version:security.version,password:form.get('password'),pepper:bindings.BALAGAN_PASSWORD_PEPPER,now});
  if(result.error)return failure(result.error);
  const session=await newSession(db,current.user.id,now),token=await signSession(bindings.BALAGAN_JWT_SECRET,session,hub,now);
  return redirect('/account?security=changed',sessionCookie(token,session.expires_at,now));
 }
 if(mode==='reset'){
  const token=cookies.get(RECOVERY_COOKIE)?.value,proof=await resetProof(db,token,now);
  if(!proof)return redirect('/recover?error=expired',recoveryCookie());
  const result=await changePassword(db,{userId:proof.user_id,version:proof.version,password:form.get('password'),pepper:bindings.BALAGAN_PASSWORD_PEPPER,proofToken:token,now});
  if(result.error==='password')return redirect('/recover?step=password&error=password');
  if(result.error)return redirect('/recover?error='+result.error,recoveryCookie());
  return redirect('/signin?reset=success',recoveryCookie());
 }
 if(!validUsername(username))return redirect('/recover?error=unavailable');
 if(!await allowRecoveryAttempt(db,'user',username.toLowerCase(),8,now,3600))return failure('rate');
 if(mode==='identify'){
  const user=await db.prepare('SELECT u.id FROM users u JOIN account_security s ON s.user_id=u.id WHERE u.username=? AND s.recovery_hash IS NOT NULL').bind(username).first();
  return user?redirect('/recover?'+new URLSearchParams({step:'code',username})):redirect('/recover?error=unavailable');
 }
 const result=await verifyRecovery(db,username,form.get('code'),bindings.BALAGAN_PASSWORD_PEPPER,now);
 return result.error?failure(result.error):redirect('/recover?step=password',recoveryCookie(result.token));
}
