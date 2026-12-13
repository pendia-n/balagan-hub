import { bindings, handoff, handoffPath, hub, signedIn } from '../../lib/hub.mjs';
import { digest, hashPassword, matchesPassword, newSession, validUsername, validPassword } from '../../lib/accounts.mjs';
import { hashRecoveryCode, strongPassword } from '../../lib/password-recovery.mjs';
import { signupCredit, welcomeVisit } from '../../lib/free-credits.mjs';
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
  let device, code;
  if (mode === 'register') {
    code = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
    if (!strongPassword(password)) return error('strong-password');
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
    await welcomeVisit(db,user.id,now).run();
  }
  const session = await newSession(db, user.id, now);
  const token = await signSession(bindings.BALAGAN_JWT_SECRET, session, hub, now);
  const cookie = sessionCookie(token, session.expires_at, now);
  const response = code ? recoveryPage(code, handoffPath(info), cookie) : redirect(handoffPath(info), cookie);
  if(device)response.headers.append('Set-Cookie','__Host-balagan-welcome-device='+device+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000');
  return response;
}

// Render directly after the successful insert. Never put the recovery secret in a URL or session.
function recoveryPage(code, next, cookie) {
  const nonce = crypto.randomUUID();
  const href = next.replaceAll('&','&amp;').replaceAll('"','&quot;');
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Save your recovery code · Balagan</title>
  <style nonce="${nonce}">
  body{background:#f5eaff;color:#321440;font:1rem/1.5 system-ui;margin:0;padding:6vh 5vw}
  main{max-width:31rem;background:#fff9ef;padding:clamp(16px,5vw,36px);border:1px solid #d5bdbe;border-radius:20px;margin:auto}
  h1{line-height:1.1}code{display:block;background:white;padding:14px;border:1px solid #ac8fa6;border-radius:8px;overflow-wrap:anywhere;user-select:all;font-size:1.1rem}
  button,a{display:inline-block;color:inherit;background:#fbd492;padding:11px 15px;border:1px solid;border-radius:9px;font:inherit;cursor:pointer;margin-top:12px}
  form{margin-top:24px}form button{display:block;background:#421c54;color:white}
  </style><main><strong>Balagan · Account created</strong><h1>Save your recovery code</h1>
  <p>Save this code privately with your username. You’ll need it to reset your password. We only show it once.</p>
  <code id="secret">${code}</code>
  <button id="copy">Copy code</button> <a download="Balagan-recovery.txt" href="data:text/plain,${code}">Download</a>
  <span role="status"></span>
  <form><label><input type="checkbox" required> I’ve saved my code</label>
  <button formaction="${href.split('?')[0]}" id="continue">Continue</button></form></main>
  <script nonce="${nonce}">
  const secret=document.querySelector('code');
  document.querySelector('#copy').onclick=async()=>{
    const status=document.querySelector('[role=status]');
    try{await navigator.clipboard.writeText(secret.textContent);status.textContent='Copied'}
    catch{status.textContent='Select the code to copy it manually.'}
  };
  document.querySelector('form').onsubmit=e=>{e.preventDefault();location.replace(${JSON.stringify(next)})};
  addEventListener('pagehide',()=>document.querySelector('main').replaceChildren());
  addEventListener('pageshow',e=>{if(e.persisted)location.replace('/account')});
  </script></html>`,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
    'Set-Cookie':cookie,'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`
  }});
}
