import {digest,hashPassword,matchesPassword,validPassword} from './accounts.mjs';
export const PASSWORD_COOLDOWN=86400;
export const RECOVERY_COOKIE='__Host-balagan-recovery';
export const validRecoveryCode=code=>typeof code==='string'&&/^(?:[a-z0-9]{8}|[a-f0-9]{32})$/.test(code);
export const passwordChecks = value => [
  validPassword(value), /\p{L}/u.test(value), /[0-9]/.test(value),
  new Set(value).size >= 6, !!value && !/^(password|qwerty|123456)/i.test(value)
];
export const strongPassword = value => typeof value==='string' && passwordChecks(value).every(Boolean);
export function recoveryCookie(token=''){
 return `${RECOVERY_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${token?600:0}`;
}
export async function hashRecoveryCode(code,pepper){
 if(!validRecoveryCode(code))throw Error('Invalid recovery code.');
 return hashPassword('balagan-recovery:'+code,pepper);
}
export async function matchesRecoveryCode(code,saved,pepper){
 const match=await matchesPassword('balagan-recovery:'+(validRecoveryCode(code)?code:'invalid-code'),saved,pepper);
 return validRecoveryCode(code)&&match;
}
export async function allowRecoveryAttempt(db,kind,key,max,now=Math.floor(Date.now()/1000),window=900){
 const bucket=await digest('recovery:'+kind+':'+key+':'+Math.floor(now/window));
 const row=await db.prepare('INSERT INTO auth_attempts(bucket,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(bucket,now+window*2).first();
 return row.attempts<=max;
}
export async function securityFor(db,userId){
 await db.prepare('INSERT OR IGNORE INTO account_security(user_id) SELECT id FROM users WHERE id=?').bind(userId).run();
 return db.prepare('SELECT recovery_hash,password_changed_at,version FROM account_security WHERE user_id=?').bind(userId).first();
}
export async function verifyRecovery(db,username,code,pepper,now=Math.floor(Date.now()/1000)){
 const row=await db.prepare('SELECT u.id,s.recovery_hash,s.password_changed_at,s.version FROM users u LEFT JOIN account_security s ON s.user_id=u.id WHERE u.username=?').bind(username).first();
 if(!await matchesRecoveryCode(code,row?.recovery_hash,pepper))return {error:'credentials'};
 if(row.password_changed_at>now-PASSWORD_COOLDOWN)return {error:'cooldown'};
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
 await db.batch([
  db.prepare('DELETE FROM password_reset_challenges WHERE expires_at<=? OR user_id=?').bind(now,row.id),
  db.prepare('INSERT INTO password_reset_challenges(digest,user_id,version,expires_at) VALUES (?,?,?,?)').bind(await digest(token),row.id,row.version,now+600)
 ]);
 return {token};
}
export async function resetProof(db,token,now=Math.floor(Date.now()/1000)){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;
 return db.prepare('SELECT p.user_id,p.version FROM password_reset_challenges p JOIN account_security s ON s.user_id=p.user_id WHERE p.digest=? AND p.expires_at>? AND p.version=s.version').bind(await digest(token),now).first();
}
export async function changePassword(db,{userId,version,password,pepper,proofToken,now=Math.floor(Date.now()/1000)}){
 if(!strongPassword(password))return {error:'password'};
 const changeId=crypto.randomUUID(),hash=await hashPassword(password,pepper);
 const proof=proofToken?await digest(proofToken):null;
 const condition=proof?' AND EXISTS(SELECT 1 FROM password_reset_challenges p WHERE p.digest=? AND p.user_id=account_security.user_id AND p.version=account_security.version AND p.expires_at>?)':'';
 const values=[now,changeId,userId,version,now-PASSWORD_COOLDOWN,...(proof?[proof,now]:[])];
 const [changed]=await db.batch([
  db.prepare('UPDATE account_security SET password_changed_at=?,version=version+1,change_id=? WHERE user_id=? AND version=? AND password_changed_at<=?'+condition).bind(...values),
  db.prepare('UPDATE users SET password_hash=? WHERE id=? AND EXISTS(SELECT 1 FROM account_security WHERE user_id=? AND change_id=?)').bind(hash,userId,userId,changeId),
  db.prepare('DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM account_security WHERE user_id=? AND change_id=?)').bind(userId,userId,changeId),
  db.prepare('DELETE FROM password_reset_challenges WHERE user_id=? AND EXISTS(SELECT 1 FROM account_security WHERE user_id=? AND change_id=?)').bind(userId,userId,changeId)
 ]);
 return changed.meta.changes===1?{changed:true}:{error:'cooldown'};
}
