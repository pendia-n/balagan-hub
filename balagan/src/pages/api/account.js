import { bindings, handoff, handoffPath, hub, signedIn } from '../../lib/hub.mjs';
import { digest, hashPassword, matchesPassword, newSession, validUsername, validPassword } from '../../lib/accounts.mjs';
import { hashRecoveryCode, strongPassword, validRecoveryCode } from '../../lib/password-recovery.mjs';
import { signupCredit } from '../../lib/free-credits.mjs';
import { signSession, sessionCookie } from '../../lib/session.mjs';
export const prerender = false;

export async function POST({ request, cookies, url }) {
  if (request.headers.get('origin') !== url.origin) return new Response('Invalid request origin', { status: 403 });
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type') || '')) return new Response('Invalid form encoding', { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return new Response('Missing form', { status: 400 });
  const decoder = new TextDecoder();
  let body = '', bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 4096) {
      await reader.cancel();
      return new Response('Form too large', { status: 413 });
    }
    body += decoder.decode(value, {stream:true});
  }
  const form = new URLSearchParams(body + decoder.decode());
  const db = bindings.DB;
  const mode = form.get('mode');
  const info = handoff(form);
  const redirect = (path, cookie) => new Response(null, {
    status: 303, headers: { Location: path, 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) }
  });
  if (mode === 'logout') {
    const current = await signedIn(cookies);
    if (current) await db.prepare('DELETE FROM sessions WHERE id=?').bind(current.claims.sid).run();
    return redirect('/', sessionCookie('', 0));
  }
  if (mode !== 'register' && mode !== 'signin') return new Response('Unknown action', { status: 400 });
  if(await signedIn(cookies))return redirect(handoffPath(info));
  const error = code => redirect('/' + mode + '?' + new URLSearchParams({ ...info, error: code }));
  const username = form.get('username')?.trim();
  const password = form.get('password');
  if (!validUsername(username) || !validPassword(password)) return error('format');
  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const bucket = await digest(ip + ':' + Math.floor(now / 900));
  const limit = await db.prepare(
    'INSERT INTO auth_attempts VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts'
  ).bind(bucket, now + 1800).first();
  if (limit.attempts > 18) return error('rate');
  let user;
  let device;
  if (mode === 'register') {
    const code = form.get('recoveryCode');
    if (!strongPassword(password)) return error('strong-password');
    if (!validRecoveryCode(code) || code === username.toLowerCase()) return error('recovery-code');
    user = { id: crypto.randomUUID() };
    const createUser = db.prepare('INSERT INTO users(id,username,password_hash,created_at) VALUES (?,?,?,?) ON CONFLICT(username) DO NOTHING')
      .bind(user.id, username, await hashPassword(password, bindings.BALAGAN_PASSWORD_PEPPER), now);
    const security = db.prepare('INSERT INTO account_security(user_id,recovery_hash) SELECT id,? FROM users WHERE id=?').bind(await hashRecoveryCode(code, bindings.BALAGAN_PASSWORD_PEPPER), user.id);
    const priorDevice=cookies.get('__Host-balagan-welcome-device')?.value;
    device=/^[a-f0-9-]{36}$/.test(priorDevice??'')?priorDevice:crypto.randomUUID();
    const deviceKey='welcome-device:'+await digest(device);
    // A repeat on one browser is an abuse signal. Shared devices can still register.
    const recordDevice=db.prepare('INSERT INTO auth_attempts(bucket,attempts,expires_at) SELECT ?,1,? FROM users WHERE id=? ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1,expires_at=excluded.expires_at').bind(deviceKey,now+31536000,user.id);
    const [result] = await db.batch([createUser, security, signupCredit(db, user.id, now), recordDevice]);
    if (result.meta.changes !== 1) return error('username');
  } else {
    user = await db.prepare('SELECT id,password_hash FROM users WHERE username=?').bind(username).first();
    if (!await matchesPassword(password, user?.password_hash, bindings.BALAGAN_PASSWORD_PEPPER)) return error('credentials');
  }
  const session = await newSession(db, user.id, now);
  const token = await signSession(bindings.BALAGAN_JWT_SECRET, session, hub, now);
  const response=redirect(handoffPath(info), sessionCookie(token,session.expires_at,now));
  if(device)response.headers.append('Set-Cookie','__Host-balagan-welcome-device='+device+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000');
  return response;
}
