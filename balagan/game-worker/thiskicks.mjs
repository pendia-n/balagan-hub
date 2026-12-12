// Recovered from the deployed Thiskicks Worker before the SSO update; preserves live pricing and dynamic catalogue.
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/pitch-rewards.mjs
function monthWindow(now = Date.now()) {
  const local = new Date(now + 3 * 36e5);
  let end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 2) - 3 * 36e5;
  if (now < end) end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1, 2) - 3 * 36e5;
  const e = new Date(end + 3 * 36e5);
  const start = Date.UTC(e.getUTCFullYear(), e.getUTCMonth() - 1, 1, 2) - 3 * 36e5;
  return { start: Math.floor(start / 1e3), end: Math.floor(end / 1e3), key: e.toISOString().slice(0, 7) };
}
__name(monthWindow, "monthWindow");
function activeMonth(now = Date.now()) {
  const previous = monthWindow(now), date = new Date(previous.end * 1e3 + 3 * 36e5);
  return { start: previous.end, end: Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 2) - 3 * 36e5) / 1e3) };
}
__name(activeMonth, "activeMonth");
var prize = /* @__PURE__ */ __name((rank) => rank === 1 ? 150 : rank <= 3 ? 80 : rank <= 10 ? 30 : rank <= 25 ? 10 : rank <= 50 ? 5 : 0, "prize");
function rankPitches(rows) {
  const seen = /* @__PURE__ */ new Set();
  const eligible = rows.filter((row) => row.votes > 0 && !seen.has(row.owner_id) && seen.add(row.owner_id));
  const winners = [];
  for (let index = 0; index < eligible.length && index < 50; ) {
    let end = index + 1;
    while (end < eligible.length && eligible[end].votes === eligible[index].votes) end++;
    let pool = 0;
    for (let i = index; i < Math.min(end, 50); i++) pool += prize(i + 1);
    const amount = Math.floor(pool / (end - index));
    for (let i = index; i < end; i++) winners.push({ ...eligible[i], rank: index + 1, amount });
    index = end;
  }
  return winners;
}
__name(rankPitches, "rankPitches");
async function monthlyPitches(db, window) {
  const { results } = await db.prepare(`
  WITH totals AS (
   SELECT p.id,p.owner_id,p.title,p.category,p.target_game,p.created_at,count(v.voter) AS votes
   FROM thiskicks_pitches p LEFT JOIN thiskicks_monthly_votes v ON v.pitch_id=p.id AND v.created_at>=? AND v.created_at<?
   WHERE p.created_at>=? AND p.created_at<? GROUP BY p.id
  ), ranked AS (
   SELECT *,row_number() OVER(PARTITION BY owner_id ORDER BY votes DESC,created_at,id) AS creator_rank FROM totals
  ) SELECT * FROM ranked WHERE creator_rank=1 AND votes>0 ORDER BY votes DESC,created_at,id
 `).bind(window.start, window.end, window.start, window.end).all();
  return rankPitches(results);
}
__name(monthlyPitches, "monthlyPitches");
async function settlePitchMonth(db, now = Date.now()) {
  const window = monthWindow(now);
  if (await db.prepare("SELECT 1 FROM thiskicks_reward_months WHERE month=?").bind(window.key).first()) return;
  const winners = await monthlyPitches(db, window);
  const snapshot = JSON.stringify(winners);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO thiskicks_reward_months VALUES(?,?,?)").bind(window.key, snapshot, window.end),
    ...winners.filter((w) => w.amount > 0).map((w) => db.prepare(`
   INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at)
   SELECT ?,?,?,NULL,? FROM thiskicks_reward_months WHERE month=? AND results_json=?
  `).bind("pitch-month:" + window.key + ":" + w.owner_id, w.owner_id, w.amount, window.end, window.key, snapshot))
  ]);
}
__name(settlePitchMonth, "settlePitchMonth");

// worker/brand.mjs
var iconTag = '<link rel="icon" href="/favicon.ico?v=brand-1" type="image/x-icon">';
var brandCSS = "body{font-size:16px!important;line-height:1.65!important}main{padding-bottom:64px!important}button,.button{border-radius:8px!important;min-height:44px;transition:transform .15s}button:hover,.button:hover{transform:translateY(-2px)}input,textarea,select{border:1px solid #7778;border-radius:7px;background:#fff;color:#241c29}h1,h2,h3{letter-spacing:-.035em!important}.panel{border-radius:12px!important}nav{align-items:center;flex-wrap:wrap}a{ text-underline-offset:3px }@media(prefers-reduced-motion:reduce){button,.button{transition:none}}.site-brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none}.site-brand img{display:block;object-fit:contain}";
var brandLink = /* @__PURE__ */ __name((name) => '<a class="site-brand" href="/"><img src="/brand.svg" alt="" width="44" height="44"><strong>' + name + "</strong></a>", "brandLink");
async function brandAsset(request, env, game2) {
  const path = new URL(request.url).pathname;
  const suffix = path === "/favicon.ico" ? "-favicon.ico" : path === "/brand.svg" ? "-logo.svg" : null;
  if (!suffix) return null;
  if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
  const etag = request.headers.get("If-None-Match");
  return env.BALAGAN.fetch(new Request("https://balagan.live/media/" + game2 + suffix, {
    method: request.method,
    headers: etag ? { "If-None-Match": etag } : {}
  }));
}
__name(brandAsset, "brandAsset");

// worker/session.mjs
var SESSION_SECONDS = 77 * 86400;
var SESSION_COOKIE = "__Host-balagan";
var issuer = "https://balagan.live";
var clock = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "clock");
var utf8 = new TextEncoder();
function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
__name(encode, "encode");
function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid encoding");
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
}
__name(decode, "decode");
var encodeJson = /* @__PURE__ */ __name((value) => encode(utf8.encode(JSON.stringify(value))), "encodeJson");
var decodeJson = /* @__PURE__ */ __name((value) => JSON.parse(new TextDecoder().decode(decode(value))), "decodeJson");
var jwtHeader = encodeJson({ alg: "HS256", typ: "JWT" });
async function keyFromHex(secret) {
  if (!/^[0-9a-f]{64}$/i.test(secret || "")) throw new Error("Invalid Balagan signing secret configuration");
  const bytes = Uint8Array.from(secret.match(/../g), (part) => parseInt(part, 16));
  return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
__name(keyFromHex, "keyFromHex");
async function verifySession(secret, token, audience, now = clock()) {
  if (typeof token !== "string" || token.length > 2048) return null;
  const [header, body, signature, extra] = token.split(".");
  if (extra !== void 0 || header !== jwtHeader || !body || !signature) return null;
  const key = await keyFromHex(secret);
  try {
    if (!await crypto.subtle.verify("HMAC", key, decode(signature), utf8.encode(header + "." + body))) return null;
    const claims = decodeJson(body);
    if (claims.iss !== issuer || claims.aud !== audience || typeof claims.sub !== "string" || typeof claims.sid !== "string" || !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) || claims.iat > now || claims.exp <= now || claims.exp > claims.iat + SESSION_SECONDS) return null;
    return claims;
  } catch {
    return null;
  }
}
__name(verifySession, "verifySession");
function sessionCookie(token, expiresAt, now = clock()) {
  const age = token ? Math.max(0, Math.min(expiresAt - now, SESSION_SECONDS)) : 0;
  return SESSION_COOKIE + "=" + token + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + age;
}
__name(sessionCookie, "sessionCookie");

// worker/game-auth.mjs
var hub = "https://balagan.live";
var pendingCookie = "__Host-balagan-handoff";
var attrs = "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=";
var hex = /* @__PURE__ */ __name((bytes) => Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join(""), "hex");
var random = /* @__PURE__ */ __name((length) => hex(crypto.getRandomValues(new Uint8Array(length))), "random");
var proof = /* @__PURE__ */ __name(async (value) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))), "proof");
function cookie(request, name) {
  return request.headers.get("Cookie")?.split(/;\s*/).find((c) => c.startsWith(name + "="))?.slice(name.length + 1);
}
__name(cookie, "cookie");
function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 303, headers });
}
__name(redirect, "redirect");
function safePath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(value)) return "/";
  const url = new URL(value, "https://game.invalid");
  return url.origin === "https://game.invalid" ? url.pathname + url.search + url.hash : "/";
}
__name(safePath, "safePath");
function hubFetch(env, path, init) {
  return env.BALAGAN.fetch(new Request(hub + path, init));
}
__name(hubFetch, "hubFetch");
async function gameAuth(request, env, game2) {
  const url = new URL(request.url);
  if (request.method !== "GET") return null;
  if (url.pathname === "/auth/start" || url.pathname === "/auth/restore") {
    if(await gameUser(request,env,game2))return redirect(safePath(url.searchParams.get("next")));
    const verifier = random(32), state = random(16);
    const next = safePath(url.searchParams.get("next"));
    const challenge = await proof(verifier);
    const target = url.pathname!=="/auth/restore" && url.searchParams.get("action") === "register" ? "/register" : "/api/authorize";
    const query = new URLSearchParams({ game: game2, challenge, state });
    if(url.pathname==="/auth/restore")query.set("prompt","none");
    return redirect(hub + target + "?" + query, [
      pendingCookie + "=" + encodeURIComponent(JSON.stringify({ verifier, state, next })) + attrs + "900"
    ]);
  }
  if (url.pathname !== "/auth/callback") return null;
  let pending;
  try {
    pending = JSON.parse(decodeURIComponent(cookie(request, pendingCookie) || "null"));
  } catch {
    pending = null;
  }
  const code = url.searchParams.get("code");
  if(pending&&pending.state===url.searchParams.get("state")&&url.searchParams.get("guest")==="1")return redirect(safePath(pending.next),[pendingCookie+"="+attrs+"0"]);
  if (!pending || !code || pending.state !== url.searchParams.get("state")) return new Response("Sign-in expired. Return to the game and sign in again.", { status: 400 });
  const result = await hubFetch(env, "/api/exchange", { method: "POST", headers: {
    "X-Balagan-Game": game2,
    "X-Balagan-Code": code,
    "X-Balagan-Proof": pending.verifier
  } });
  if (!result.ok) return new Response("Sign-in expired. Return to the game and sign in again.", { status: 401 });
  const { token, expiresAt } = await result.json();
  if (!await verifySession(env.BALAGAN_JWT_SECRET, token, game2)) return new Response("Could not verify sign-in.", { status: 502 });
  return redirect(safePath(pending.next), [
    pendingCookie + "=" + attrs + "0",
    sessionCookie(token, expiresAt)
  ]);
}
__name(gameAuth, "gameAuth");
async function gameUser(request, env, game2) {
  const token = cookie(request, SESSION_COOKIE);
  if (!await verifySession(env.BALAGAN_JWT_SECRET, token, game2)) return null;
  const result = await hubFetch(env, "/api/session", { headers: { "X-Balagan-Game": game2, Authorization: "Bearer " + token } });
  if (result.status === 401) return null;
  if (!result.ok) throw new Error("Balagan could not confirm the session.");
  return result.json();
}
__name(gameUser, "gameUser");

// worker/free-credits.mjs
var dailyAmount = 10;
var day = 86400;
var utcOffset = 21 * 3600 + 5 * 60;
function dailyWindow(now) {
  const start = Math.floor((now - utcOffset) / day) * day + utcOffset;
  return { start, end: start + day };
}
__name(dailyWindow, "dailyWindow");
function dailyCredit(db, userId, now) {
  const { start, end } = dailyWindow(now);
  return db.prepare(`
    INSERT OR IGNORE INTO token_grants (id,user_id,amount,expires_at,created_at)
    SELECT ?,id,?,?,? FROM users WHERE id=? AND created_at<?
  `).bind("promo:daily:" + start + ":" + userId, dailyAmount, end, start, userId, start);
}
__name(dailyCredit, "dailyCredit");

// worker/wallet.mjs
var prices = Object.freeze({ wemember: 15, sorriest: 20, barara: 30, "echo-deep": 5 });
var pitchPrice = 5;
var timestamp = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "timestamp");
var availableGrants = `
  SELECT g.id, g.created_at, g.expires_at, g.amount - COALESCE((
    SELECT sum(a.amount) FROM token_allocations a JOIN game_entries e ON e.id=a.entry_id
    WHERE a.grant_id=g.id AND e.state IN ('reserved','spent')
  ),0) AS remaining FROM token_grants g WHERE g.user_id=? AND g.created_at<=? AND (g.expires_at IS NULL OR g.expires_at>?)
`;
async function balance(db, userId, now = timestamp()) {
  const total = db.prepare("SELECT COALESCE(sum(remaining),0) AS total FROM (" + availableGrants + ")").bind(userId, now, now);
  const [, result] = await db.batch([dailyCredit(db, userId, now), total]);
  return result.results[0].total;
}
__name(balance, "balance");
function allocateTokens(db, userId, id, now) {
  return db.prepare(`
    WITH grants AS (` + availableGrants + `), ranked AS (
      SELECT id,remaining,COALESCE(sum(remaining) OVER(
        ORDER BY expires_at IS NULL, expires_at, created_at,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ),0) AS used FROM grants WHERE remaining>0
    )
    INSERT INTO token_allocations(entry_id,grant_id,amount)
    SELECT e.id,r.id,min(r.remaining,e.cost-r.used)
    FROM game_entries e CROSS JOIN ranked r WHERE e.id=? AND r.used<e.cost
  `).bind(userId, now, now, id);
}
__name(allocateTokens, "allocateTokens");
async function pitchQuote(db, userId, now = timestamp()) {
  const prior = await db.prepare("SELECT 1 FROM thiskicks_pitches WHERE owner_id=? LIMIT 1").bind(userId).first();
  return { cost: prior ? pitchPrice : 0, balance: await balance(db, userId, now) };
}
__name(pitchQuote, "pitchQuote");
async function publishPitch(db, { id, userId, title, body, image, maxCost, category = "recreational", targetGame = "new" }, now = timestamp()) {
  const entryId = crypto.randomUUID();
  const charge = db.prepare(`
    WITH quote AS (
      SELECT CASE WHEN EXISTS(SELECT 1 FROM thiskicks_pitches WHERE owner_id=?)
        THEN ? ELSE 0 END AS cost
    )
    INSERT INTO game_entries(id,user_id,game,round_id,cost,state,created_at)
    SELECT ?,?,'thiskicks',?,cost,'spent',? FROM quote
    WHERE cost<=? AND (cost=0 OR cost<=(SELECT COALESCE(sum(remaining),0) FROM (` + availableGrants + `)))
    ON CONFLICT(user_id,game,round_id) DO NOTHING
  `).bind(userId, pitchPrice, entryId, userId, id, now, maxCost, userId, now, now);
  const publish = db.prepare(`
    INSERT INTO thiskicks_pitches(id,owner_id,title,body,image_key,created_at,category,target_game)
    SELECT ?,?,?,?,?,?,?,? FROM game_entries WHERE id=?
  `).bind(id, userId, title, body, image, now, category, targetGame, entryId);
  await db.batch([dailyCredit(db, userId, now), charge, allocateTokens(db, userId, entryId, now), publish]);
  return db.prepare("SELECT id,image_key FROM thiskicks_pitches WHERE id=? AND owner_id=?").bind(id, userId).first();
}
__name(publishPitch, "publishPitch");

// worker/offers.mjs
var offers = Object.freeze({
  "tokens-50": { name: "50 Balagan tokens", cents: 300, tokens: 50, group: "wallet" },
  "tokens-150": { name: "150 Balagan tokens", cents: 700, tokens: 150, group: "wallet" },
  "tokens-500": { name: "500 Balagan tokens", cents: 1500, tokens: 500, group: "wallet" },
  "wallet-monthly": { name: "Balagan 600 \xB7 monthly", cents: 1200, tokens: 600, interval: "month", count: 1, group: "wallet" },
  "wallet-annual": { name: "Balagan 600 \xB7 annual", cents: 13400, tokens: 600, interval: "year", count: 1, group: "wallet" },
  "wallet-two-year": { name: "Balagan 1500 \xB7 two years", cents: 32600, tokens: 1500, interval: "year", count: 2, group: "wallet" }
});
var retiredOffers = Object.freeze({
  "thiskicks-monthly": { name: "Thiskicks monthly", cents: 200, quota: 10, interval: "month", count: 1, group: "thiskicks" },
  "thiskicks-annual": { name: "Thiskicks annual", cents: 2e3, quota: 15, interval: "year", count: 1, group: "thiskicks" },
  "thiskicks-lifetime": { name: "Thiskicks lifetime", cents: 6e3, quota: 50, group: "thiskicks" }
});
var offerFor = /* @__PURE__ */ __name((id) => Object.hasOwn(offers, id) ? offers[id] : Object.hasOwn(retiredOffers, id) ? retiredOffers[id] : null, "offerFor");

// worker/stripe.mjs
var text = new TextEncoder();

// worker/fulfill.mjs
function addMonth(epoch, offset) {
  const date = new Date(epoch * 1e3), day2 = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day2, end.getUTCDate()));
  return Math.floor(date.getTime() / 1e3);
}
__name(addMonth, "addMonth");
async function refill(db, userId, now = Math.floor(Date.now() / 1e3)) {
  const { results } = await db.prepare("SELECT * FROM billing_entitlements WHERE user_id=? AND status='active' AND period_start IS NOT NULL AND paid_until>?").bind(userId, now).all();
  for (const item of results) {
    const offer = offerFor(item.offer_id);
    if (!offer?.tokens) continue;
    const months = offer.interval === "year" ? offer.count * 12 : 1;
    for (let i = 0; i < months; i++) {
      const start = addMonth(item.period_start, i), end = Math.min(addMonth(item.period_start, i + 1), item.paid_until);
      if (start > now || end <= now) continue;
      await db.prepare("INSERT OR IGNORE INTO token_grants VALUES (?,?,?,?,?)").bind(item.id + ":" + start, userId, offer.tokens, end, start).run();
    }
  }
}
__name(refill, "refill");

// worker/index.mjs
const accountSessionSource="// Top-level SSO avoids third-party-cookie reliance. No credentials enter client storage.\nexport function createAccountSession({onUser,mayRestore=()=>true,onError=()=>{},environment=globalThis}){\n const doc=environment.document,win=environment.window||environment,key='balagan-sso-restored';let current=null,inflight=null;\n async function refresh({restore=false,force=false}={}){if(inflight)return inflight;inflight=(async()=>{const r=await environment.fetch('/api/me',{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('Account check unavailable');const d=await r.json();current=d.user||null;onUser(current);if(restore&&!current&&mayRestore()){let attempted=true;try{if(force)environment.sessionStorage.removeItem(key);attempted=environment.sessionStorage.getItem(key)==='1';environment.sessionStorage.setItem(key,'1')}catch{}if(!attempted)environment.location.replace('/auth/restore?next='+encodeURIComponent(environment.location.pathname+environment.location.search));}return d})().catch(error=>{onError(error);return null}).finally(()=>inflight=null);return inflight}\n const returned=()=>{if(mayRestore())void refresh({restore:true,force:true})},pageshow=e=>{if(e.persisted)returned()},visibility=()=>{if(!doc.hidden)returned()};\n return{refresh,start(){win.addEventListener?.('pageshow',pageshow);doc.addEventListener?.('visibilitychange',visibility);return refresh({restore:true})},stop(){win.removeEventListener?.('pageshow',pageshow);doc.removeEventListener?.('visibilitychange',visibility)}};\n}\n";
const accountClientSource="import {createAccountSession} from '/account-session.mjs';\nlet dirty=false;document.addEventListener('input',e=>{if(e.target.closest?.('form'))dirty=true});\nconst account=createAccountSession({mayRestore:()=>!dirty,onUser(user){for(const link of document.querySelectorAll('[data-account-link]')){link.textContent=user?'Signed in as '+user.username:'Sign in';link.href=user?'https://balagan.live/account':'/auth/start?next='+encodeURIComponent(location.pathname+location.search);}}});account.start();\n";
var game = "thiskicks";
var art = "https://balagan.live/media/thiskicks-wide.png";
var esc = /* @__PURE__ */ __name((text2) => String(text2 ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), "esc");
var link = /* @__PURE__ */ __name((text2, href) => '<a class="button" href="' + esc(href) + '">' + esc(text2) + "</a>", "link");
var pitchId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
var categories = Object.freeze({ balagan: "For Balagan", recreational: "For Recreational" });
var isCategory = /* @__PURE__ */ __name((value) => Object.hasOwn(categories, value), "isCategory");
var gameCatalogue = [];
async function refreshGames(env) {
  try {
    const r = await env.BALAGAN.fetch(new Request("https://balagan.live/api/games.json", { headers: { "Cache-Control": "no-cache" }, signal: AbortSignal.timeout(5e3) }));
    if (r.ok) {
      const d = await r.json();
      if (Array.isArray(d.games)) gameCatalogue = d.games.filter((g) => g && typeof g.id === "string" && typeof g.name === "string");
    }
  } catch {
  }
}
__name(refreshGames, "refreshGames");
var badge = /* @__PURE__ */ __name((value, target = "new") => '<p class="pitch-category">' + (value === "balagan" ? "For Balagan - " + esc(target === "new" ? "new" : gameCatalogue.find((g) => g.id === target)?.name || target) : "For Recreational") + "</p>", "badge");
var options = /* @__PURE__ */ __name((value) => Object.entries(categories).map(([key, label]) => '<option value="' + key + '"' + (value === key ? " selected" : "") + ">" + label + "</option>").join(""), "options");
var route = /* @__PURE__ */ __name((id) => "/pitch/" + encodeURIComponent(id), "route");
var redirect2 = /* @__PURE__ */ __name((path) => new Response(null, { status: 303, headers: { Location: path } }), "redirect");
var css = `*{box-sizing:border-box}body{background:#edf3d8;color:#263219;margin:0;font:17px/1.55 system-ui,sans-serif}a{color:inherit}nav,main{width:min(1120px,calc(100% - 32px));margin:auto}nav{display:flex;justify-content:space-between;gap:12px;padding:20px 0;border-bottom:1px solid #a9b690}main{padding:30px 0}h1,h2{letter-spacing:-.05em;line-height:1}h1{font-size:clamp(35px,6vw,68px)}h2{font-size:32px}.hero{display:grid;grid-template-columns:1fr 1fr;background:#f8fbe9;border:1px solid #a9b690;border-radius:8px;overflow:hidden}.hero div,.panel{padding:clamp(16px,4vw,39px)}.hero img{width:100%;height:100%;object-fit:cover}.panel{background:#f8fbe9;border:1px solid #a9b690;border-radius:8px;margin-bottom:14px}.columns{display:grid;grid-template-columns:2fr 1fr;gap:18px}.button,button{display:inline-block;color:inherit;background:#dcf16d;border:1px solid #263219;border-radius:4px;padding:10px 14px;font:inherit;font-weight:750;text-decoration:none;cursor:pointer}label{display:block;font-weight:700;margin-top:14px}input,textarea{display:block;width:100%;padding:10px;border:1px solid #a9b690;border-radius:4px;font:inherit;margin:4px 0 14px}textarea{min-height:130px}.attachments{display:block;width:100%;max-height:520px;object-fit:contain}.copy{white-space:pre-wrap;overflow-wrap:anywhere}:focus-visible{outline:3px solid #263219;outline-offset:4px}@media(max-width:700px){.hero,.columns{grid-template-columns:1fr}}`;
var guideCSS = `
.nav-links{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px}
.hero{grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);background:#263219;color:#f8fbe9}
.hero .button{color:#263219}
.hero h1{margin:.25em 0 .35em}
main h1{overflow-wrap:anywhere}
.columns{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
.hero p{max-width:42ch}
.guide{margin:48px 0;display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:24px}
.guide h2{margin-top:0}
.guide li+li{margin-top:12px}
.guide ol{padding-left:24px}
.guide .panel{margin:0}
.check{display:flex;align-items:baseline;gap:10px;font-weight:500}
.check input{width:auto;margin:0}
.board-filter{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:end;margin:20px 0}
.board-filter>div:first-child{flex:1 1 220px}
.board-filter label,.board-filter input{margin-top:0}
.board-filter input,select{margin-bottom:0}
select{font:inherit;padding:10px;border:1px solid #a9b690;border-radius:4px}
.pitch-category{font-size:.82rem;font-weight:750;color:#465237;margin:0 0 8px}
.board-filter .check{margin:0 0 10px}
.draft-workbench{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin:32px 0}
.draft-workbench h2{margin-top:0}
.draft-sample{background:#263219;color:#f8fbe9;overflow-wrap:anywhere}
.draft-sample .button{color:#263219}
@media(max-width:720px){.draft-workbench{grid-template-columns:minmax(0,1fr)}}
.board-pages{display:flex;flex-wrap:wrap;gap:12px}
#board article h3{margin-top:0;overflow-wrap:anywhere}
@media(max-width:720px){
 .hero,.guide,.columns{grid-template-columns:minmax(0,1fr)}
 .hero img{height:auto;aspect-ratio:16/9}
 .guide{margin:30px 0;gap:14px}
}
@media(max-width:440px){nav{flex-wrap:wrap;padding:12px 0}nav a{min-height:40px;display:inline-flex;align-items:center}}
`;
function page(title, content, status = 200, playerTitle = false) {
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title' + (playerTitle ? " data-no-l10n" : "") + ">" + esc(title) + " \xB7 Thiskicks</title>" + iconTag + "<style>" + brandCSS + css + guideCSS + "</style><body><nav data-language-switch>" + brandLink("Thiskicks") + '<div class="nav-links"><a href="/board">Pitch board</a><a href="/leaderboard" data-l10n="Earn tokens">Earn tokens</a><a href="https://balagan.live/wallet" data-l10n="Wallet">Wallet</a><a href="https://balagan.live">Balagan</a><a data-account-link href="/auth/start">Checking sign-in…</a></div></nav><main>' + content + '</main><script type="module" src="/account.js"></script><script src="https://balagan.live/locale.js" defer><\/script></body></html>', {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "same-origin", "X-Content-Type-Options": "nosniff" }
  });
}
__name(page, "page");
var error = /* @__PURE__ */ __name((message, status) => page(message, "<h1>" + esc(message) + "</h1>" + link("Return to pitch board", "/board"), status), "error");
var voteId = /* @__PURE__ */ __name((request) => (request.headers.get("Cookie") || "").match(/(?:^|;\s*)__Host-thiskicks-guest=([a-f0-9-]{36})(?=;|$)/)?.[1], "voteId");
var form = /* @__PURE__ */ __name((path, contents) => '<form method="post" action="' + path + '">' + contents + "</form>", "form");
var fmt = /* @__PURE__ */ __name((text2) => '<p class="copy" data-no-l10n>' + esc(text2) + "</p>", "fmt");
async function actorKey(request, user) {
  if (user) return "user:" + user.id;
  const bytes = new TextEncoder().encode(request.headers.get("CF-Connecting-IP") || "local");
  const sum = await crypto.subtle.digest("SHA-256", bytes);
  return "guest:" + Array.from(new Uint8Array(sum), (n) => n.toString(16).padStart(2, "0")).join("");
}
__name(actorKey, "actorKey");
async function requestForm(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Response(new Blob(chunks), { headers: { "Content-Type": request.headers.get("Content-Type") || "application/x-www-form-urlencoded" } }).formData();
}
__name(requestForm, "requestForm");
async function saveImage(file, env, id) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = /* @__PURE__ */ __name((signature) => signature.every((byte, i) => bytes[i] === byte), "starts");
  const type = starts([137, 80, 78, 71, 13, 10, 26, 10]) ? "image/png" : starts([255, 216, 255]) ? "image/jpeg" : starts([71, 73, 70, 56]) && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97 ? "image/gif" : null;
  if (!type || file.type !== type) return null;
  const key = "pitches/" + id + "/" + crypto.randomUUID();
  await env.PITCH_MEDIA.put(key, bytes, { httpMetadata: { contentType: type } });
  return key;
}
__name(saveImage, "saveImage");
var index_default = { async scheduled(_event, env, ctx) {
  ctx.waitUntil(settlePitchMonth(env.DB));
}, async fetch(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if(request.method==='GET'&&(path==='/account.js'||path==='/account-session.mjs'))return new Response(path==='/account.js'?accountClientSource:accountSessionSource,{headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}});
  if(path==='/api/me'&&request.method==='GET')return Response.json({user:await gameUser(request,env,game)},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});
  const brand = await brandAsset(request, env, game);
  if (brand) return brand;
  const auth = await gameAuth(request, env, game);
  if (auth) return auth;
  if (!["GET", "HEAD", "POST"].includes(request.method)) return new Response(null, { status: 405 });
  if (request.method === "POST" && request.headers.get("Origin") !== url.origin) return error("Invalid request origin", 403);
  const db = env.DB;
  await refreshGames(env);
  if (path === "/leaderboard" && request.method === "GET") {
    const { start, end } = activeMonth();
    const rows = await monthlyPitches(db, { start, end });
    const last = await db.prepare("SELECT month,results_json FROM thiskicks_reward_months ORDER BY month DESC LIMIT 1").first();
    const leaders = last ? JSON.parse(last.results_json).filter((row) => row.rank === 1) : [];
    const lastResults = last ? "<h2>Last period closed \xB7 " + esc(last.month) + "</h2>" + (leaders.length ? leaders.map((row) => '<article class="panel">' + badge(row.category, row.target_game) + '<h3><a data-no-l10n href="' + route(row.id) + '">' + esc(row.title) + "</a></h3><p>First place \xB7 " + row.votes + " eligible votes</p>" + (row.category === "balagan" ? "<p>Eligible for manual review as a Balagan game idea.</p>" : "") + "</article>").join("") : "<p>No pitches qualified.</p>") : "";
    return page("Monthly pitch rewards", "<h1>Pitch. Share. Earn.</h1><p>First pitch free, then 5 tokens to publish. Comments and voting are free.</p><p>Every month closes on the 1st at 02:00 UTC+3. Only pitches published and signed-in votes cast during that monthly period qualify. Self-votes and anonymous votes do not count toward rewards.</p><h2>Monthly token prizes</h2><p>1st: 150 \xB7 2nd\u20133rd: 80 each \xB7 4th\u201310th: 30 each \xB7 11th\u201325th: 10 each \xB7 26th\u201350th: 5 each.</p><p>One winning pitch per creator. Exact ties share the combined prizes of the tied positions, rounded down. Ties across 50th can produce more than 50 winners. Pitches need at least one eligible vote.</p><h2>Current standings</h2>" + (rows.length ? rows.map((row) => '<article class="panel"><strong>' + row.rank + " \xB7 " + row.votes + " votes \xB7 " + row.amount + " tokens if standings hold</strong>" + badge(row.category, row.target_game) + '<h3><a data-no-l10n href="' + route(row.id) + '">' + esc(row.title) + "</a></h3></article>").join("") : "<p>No qualifying votes yet. Publish and share your pitch.</p>") + "<p>Rewards are credited to your Balagan wallet after the deadline. First-place pitches in For Balagan are reviewed manually as possible games.</p>" + lastResults + link("Browse pitches", "/board"));
  }
  if (path === "/board" && request.method === "GET") {
    const count = 20;
    const query = (url.searchParams.get("q") || "").trim().slice(0, 120);
    const terms = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 12) ?? [];
    const oldest = url.searchParams.get("sort") === "oldest";
    const category = url.searchParams.get("category");
    const withImage = url.searchParams.get("image") === "1";
    const before = url.searchParams.get("before");
    const token = before || url.searchParams.get("after") || "";
    const [time, id2] = token.split(".");
    const valid = /^\d{1,15}$/.test(time) && pitchId.test(id2);
    const reverse = Boolean(before && valid);
    const ascending = oldest !== reverse;
    const conditions = [], binds = [];
    if (terms.length) {
      conditions.push("thiskicks_pitch_search MATCH ?");
      binds.push(terms.map((term) => '"' + term + '"*').join(" "));
    }
    if (isCategory(category)) {
      conditions.push("p.category=?");
      binds.push(category);
    }
    if (withImage) conditions.push("p.image_key IS NOT NULL");
    if (valid) {
      conditions.push("(p.created_at,p.id) " + (ascending ? ">" : "<") + " (?,?)");
      binds.push(Number(time), id2);
    }
    const searchJoin = terms.length ? " JOIN thiskicks_pitch_search ON thiskicks_pitch_search.rowid=p.rowid" : "";
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const order = ascending ? " ASC" : " DESC";
    const { results } = await db.prepare("SELECT p.id,p.title,p.body,p.category,p.target_game,p.created_at FROM thiskicks_pitches p" + searchJoin + where + " ORDER BY p.created_at" + order + ",p.id" + order + " LIMIT ?").bind(...binds, count + 1).all();
    const extra = results.length > count;
    const pitches = results.slice(0, count);
    if (reverse) pitches.reverse();
    const rows = pitches.map((p) => '<article class="panel">' + badge(p.category, p.target_game) + '<h3><a data-no-l10n href="' + route(p.id) + '">' + esc(p.title) + "</a></h3>" + fmt(p.body.slice(0, 180)) + "</article>").join("");
    const pageUrl = /* @__PURE__ */ __name((direction, pitch2) => {
      const params = new URLSearchParams({ q: query, sort: oldest ? "oldest" : "newest" });
      if (isCategory(category)) params.set("category", category);
      if (withImage) params.set("image", "1");
      if (pitch2) params.set(direction, pitch2.created_at + "." + pitch2.id);
      return "/board?" + params;
    }, "pageUrl");
    return page("Pitch board", `
      <h1>Pitch board</h1>
      <p>Browse ideas, vote, and give feedback.</p>
      ${link("Write a pitch", "/new")}
      <form class="panel board-filter" method="get" action="/board">
        <div><label for="q">Search pitches</label><input type="search" id="q" name="q" maxlength="120" value="${esc(query)}" placeholder="Product name or keyword"></div>
        <div><label for="sort">Sort by</label><select id="sort" name="sort"><option value="newest">Newest first</option><option value="oldest" ${oldest ? "selected" : ""}>Oldest first</option></select></div>
        <div><label for="board-category">Category</label><select id="board-category" name="category"><option value="">All pitches</option>${options(category)}</select></div>
        <label class="check"><input type="checkbox" name="image" value="1" ${withImage ? "checked" : ""}> With images</label>
        <div><button>Apply filters</button> <a href="/board">Clear</a></div>
      </form>
      <section id="board">${rows || (query || withImage || valid || isCategory(category) ? '<p>No pitches match this view. <a href="/board">View all pitches</a>.</p>' : '<p>No pitches have been published yet. <a href="/new">Publish the first pitch</a>.</p>')}</section>
      <div class="board-pages" aria-label="Pitch pages">
        ${pitches.length && (reverse ? extra : valid) ? link("Previous page", pageUrl("before", pitches[0])) : ""}
        ${pitches.length && (reverse ? valid : extra) ? link("Next page", pageUrl("after", pitches.at(-1))) : ""}
      </div>`);
  }
  if (path === "/" && request.method === "GET") {
    return page("Thiskicks", `
      <section class="hero">
        <div>
          <h1>Would anyone buy this?</h1>
          <p>Suggest a game for Balagan or share a recreational pitch for your music, art, product or anything you\u2019re making. Find out what people like and what they would change.</p>
          ${link("Write a pitch", "/new")} <a href="/board">Browse pitches</a>
        </div>
        <img src="${art}" alt="An inventor presents a tiny umbrella for a houseplant" width="1672" height="941">
      </section>
      <section class="draft-workbench" aria-label="Practice pitch">
        <div class="panel">
          <h2>Try a private draft</h2>
          <label for="draft-name">Product name</label><input id="draft-name" maxlength="80" placeholder="e.g. The plant umbrella">
          <label for="draft-copy">What does it do?</label><textarea id="draft-copy" maxlength="800" placeholder="Tell a reader who it helps and how."></textarea>
          <p>Your draft stays in this tab and carries over to the publish form.</p>
        </div>
        <section class="panel draft-sample" aria-label="Live pitch preview">
          <h2 id="sample-name">Your product name</h2>
          <p id="sample-copy" class="copy">Your pitch appears here as you type.</p>
          ${link("Continue with draft", "/new?draft=1")}
        </section>
      </section>
      <script>
        for(const [input,output,fallback] of [["draft-name","sample-name","Your product name"],["draft-copy","sample-copy","Your pitch appears here as you type."]]){
          const field=document.getElementById(input);
          try { field.value=sessionStorage.getItem("thiskicks-"+input)||""; } catch {}
          document.getElementById(output).textContent=field.value || fallback;
          field.oninput=()=>{
            document.getElementById(output).textContent=field.value || fallback;
            try { sessionStorage.setItem("thiskicks-"+input,field.value); } catch {}
          };
        }
      <\/script>
      <div class="guide">
        <section>
          <h2>From idea to feedback</h2>
          <ol>
            <li><strong>Write.</strong> Choose a category and tell people what you\u2019re proposing. Add one PNG, JPG or GIF if it helps.</li>
            <li><strong>Publish and share.</strong> Sign in with Balagan and send people the link to your pitch. Check your text and image first. A published pitch can\u2019t be edited or deleted.</li>
            <li><strong>Hear what people think.</strong> Anyone can browse, vote, and comment for free. Comments from signed-out visitors appear as <strong>anon</strong>.</li>
          </ol>
        </section>
        <section class="panel" id="publishing">
          <h2>Publishing cost</h2>
          <p><strong>First pitch is free.</strong> Every later pitch costs <strong>${pitchPrice} Balagan tokens</strong> when you publish.</p>
          <p>Use the tokens you buy in Balagan or earn in Wemember, Sorriest and Barara. Monthly top pitches earn 5\u2013150 tokens. <a href="/leaderboard">See rewards and standings</a>.</p>
          <a href="https://balagan.live/wallet">Open Balagan wallet</a>
        </section>
      </div>`);
  }
  if (path === "/plans" && request.method === "GET") {
    return redirect2("/#publishing");
  }
  if (path === "/new") {
    const user2 = await gameUser(request, env, game);
    if (!user2) return redirect2("/auth/start?next=" + encodeURIComponent(path + url.search));
    await refill(db, user2.id);
    let selectedTarget = "new";
    const renderForm = /* @__PURE__ */ __name(async (id3, title2 = "", body2 = "", notice = "", status = 200, category2 = "") => {
      const quote2 = await pitchQuote(db, user2.id);
      const hasFunds = quote2.balance >= quote2.cost;
      const price = quote2.cost === 0 ? "free" : quote2.cost + " tokens";
      return page("Create a pitch", `
        <h1>Create a pitch</h1>
        <div class="panel">
          <p><strong>Price: ${price}.</strong> Wallet balance: ${quote2.balance} tokens.</p>
          ${notice ? '<p role="alert">' + esc(notice) + "</p>" : ""}
          ${hasFunds ? "" : "<p>You need " + (quote2.cost - quote2.balance) + ' more tokens. <a href="https://balagan.live/wallet" target="_blank" rel="noopener">Open your wallet</a> and submit after adding tokens.</p>'}
          <form method="post" enctype="multipart/form-data">
            <input type="hidden" name="pitchId" value="${id3}">
            <input type="hidden" name="maxCost" value="${quote2.cost}">
            <label for="category">Category</label>
            <select id="category" name="category" required aria-describedby="category-help">
              <option value="">Choose a category</option>${options(category2)}
            </select>
            <p id="category-help"><strong>For Balagan</strong> is for game ideas only. Describe what players do and how a round works. <strong>For Recreational</strong> is for any other pitch, including music, art and products.</p>
            <div id="game-target"><label for="targetGame">For Balagan: new or current game (optional)</label><select id="targetGame" name="targetGame"><option value="new">new</option>${gameCatalogue.map((g) => '<option value="' + esc(g.id) + '"' + (selectedTarget === g.id ? " selected" : "") + ">" + esc(g.name) + "</option>").join("")}</select><p>Leave as new for a new game idea.</p></div>
            <script>const cat=document.getElementById('category'),target=document.getElementById('game-target');function showGameTarget(){target.hidden=cat.value!=='balagan'}cat.addEventListener('change',showGameTarget);showGameTarget();<\/script>
            <label for="title">Pitch title</label>
            <input id="title" name="title" maxlength="80" required value="${esc(title2)}">
            <label for="body">Your pitch</label>
            <textarea id="body" name="body" maxlength="800" required>${esc(body2)}</textarea>
            <label for="image">Optional image \xB7 PNG, JPG or GIF, up to 5 MB</label>
            <input id="image" name="image" type="file" accept="image/png,image/jpeg,image/gif">
            <label class="check"><input type="checkbox" name="confirmed" value="yes" required> I understand the pitch will be public and I can\u2019t edit or delete it after publishing.</label>
            <button>Publish pitch \xB7 ${price}</button>
          </form>
          ${request.method === "GET" && url.searchParams.get("draft") === "1" ? '<script>try { document.getElementById("title").value=sessionStorage.getItem("thiskicks-draft-name")||""; document.getElementById("body").value=sessionStorage.getItem("thiskicks-draft-copy")||""; } catch {}<\/script>' : ""}
        </div>`, status);
    }, "renderForm");
    if (request.method === "GET") return renderForm(crypto.randomUUID());
    if (request.method !== "POST") return new Response(null, { status: 405 });
    let data;
    try {
      data = await requestForm(request, 53e5);
    } catch {
      return error("Invalid pitch form", 400);
    }
    if (!data) return error("Upload too large", 413);
    const title = String(data.get("title") || "").trim(), body = String(data.get("body") || "").trim(), file = data.get("image");
    const category = data.get("category");
    selectedTarget = category === "balagan" ? String(data.get("targetGame") || "new") : "new";
    if (selectedTarget !== "new" && !gameCatalogue.some((g) => g.id === selectedTarget)) return renderForm(String(data.get("pitchId") || ""), title, body, "Choose a current game or new.", 400, category);
    const id2 = String(data.get("pitchId") || ""), quoted = data.get("maxCost");
    if (!pitchId.test(id2) || !["0", String(pitchPrice)].includes(quoted)) return error("Reload the pitch form and try again", 400);
    const prior = await db.prepare("SELECT id FROM thiskicks_pitches WHERE id=? AND owner_id=?").bind(id2, user2.id).first();
    if (prior) return redirect2(route(prior.id));
    if (!isCategory(category)) return renderForm(id2, title, body, "Choose a pitch category.", 400);
    if (!title || title.length > 80 || !body || body.length > 800) return renderForm(id2, title, body, "Enter a title and a pitch of at most 800 characters.", 400, category);
    if (data.get("confirmed") !== "yes") return renderForm(id2, title, body, "Confirm that published pitches are permanent.", 400, category);
    let image = null;
    if (file instanceof File && file.size) {
      if (file.size > 5242880) return renderForm(id2, title, body, "Choose an image no larger than 5 MB.", 413, category);
      image = await saveImage(file, env, id2);
      if (!image) return renderForm(id2, title, body, "Choose a valid PNG, JPG or GIF.", 415, category);
    }
    const saved = await publishPitch(db, { id: id2, userId: user2.id, title, body, image, category, targetGame: selectedTarget, maxCost: Number(quoted) });
    if (image && saved?.image_key !== image) await env.PITCH_MEDIA.delete(image);
    if (saved) return redirect2(route(id2));
    const quote = await pitchQuote(db, user2.id);
    const reattach = image ? " Choose your image again before submitting." : "";
    if (quote.cost > Number(quoted)) return renderForm(id2, title, body, "Your first free pitch has already been published. Review the new price and confirm." + reattach, 409, category);
    return renderForm(id2, title, body, "You don\u2019t have enough tokens to publish. Add tokens and try again." + reattach, 402, category);
  }
  const match = /^\/pitch\/([a-z0-9-]+)(?:\/(image|comment|vote))?$/.exec(path);
  if (!match) return error("Page not found", 404);
  const [, id, action] = match;
  const pitch = await db.prepare("SELECT * FROM thiskicks_pitches WHERE id=?").bind(id).first();
  if (!pitch) return error("Pitch not found", 404);
  if (action === "image" && pitch.image_key && ["GET", "HEAD"].includes(request.method)) {
    const object = await env.PITCH_MEDIA.get(pitch.image_key);
    if (!object) return new Response(null, { status: 404 });
    return new Response(request.method === "HEAD" ? null : object.body, { headers: { "Content-Type": object.httpMetadata.contentType, "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=300" } });
  }
  if (["comment", "vote"].includes(action) && request.method === "POST") {
    const user2 = await gameUser(request, env, game);
    if (action === "comment") {
      const data = await requestForm(request, 4096);
      const comment = String(data?.get("comment") || "").trim();
      if (!comment || comment.length > 400) return error("Write a comment under 400 characters", 400);
      const actor = await actorKey(request, user2), now = Date.now();
      const inserted = await db.prepare("INSERT INTO thiskicks_comments SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM thiskicks_comments WHERE actor=? AND created_at>?)<10").bind(crypto.randomUUID(), id, user2?.username ?? "anon", actor, comment, now, actor, now - 9e5).run();
      if (!inserted.meta.changes) return error("Too many comments. Try again in a few minutes.", 429);
      return redirect2(route(id));
    }
    const guest = voteId(request) || crypto.randomUUID();
    await db.prepare("INSERT OR IGNORE INTO thiskicks_votes VALUES (?,?)").bind(id, user2 ? "user:" + user2.id : "guest:" + guest).run();
    if (user2 && user2.id !== pitch.owner_id) {
      await db.prepare(`INSERT OR IGNORE INTO thiskicks_monthly_votes
       SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM thiskicks_votes WHERE pitch_id=? AND voter=?)`).bind(id, user2.id, Math.floor(Date.now() / 1e3), id, "user:" + user2.id).run();
    }
    const response = redirect2(route(id));
    if (!user2 && !voteId(request)) response.headers.append("Set-Cookie", "__Host-thiskicks-guest=" + guest + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000");
    return response;
  }
  if (action || request.method !== "GET") return error("Page not found", 404);
  const user = await gameUser(request, env, game);
  const comments = await db.prepare("SELECT author,body FROM thiskicks_comments WHERE pitch_id=? ORDER BY created_at DESC,id LIMIT 80").bind(id).all();
  const votes = await db.prepare("SELECT count(*) AS total FROM thiskicks_votes WHERE pitch_id=?").bind(id).first();
  return page(pitch.title, badge(pitch.category, pitch.target_game) + "<h1 data-no-l10n>" + esc(pitch.title) + '</h1><div class="columns"><section class="panel">' + (pitch.image_key ? '<img class="attachments" src="' + route(id) + '/image" alt="Pitch illustration">' : "") + fmt(pitch.body) + form(route(id) + "/vote", "<button>Vote \xB7 " + votes.total + "</button>") + '</section><aside class="panel"><h2>Comments</h2>' + form(route(id) + "/comment", '<label for="comment">Comment as ' + esc(user?.username ?? "anon") + '</label><textarea id="comment" name="comment" maxlength="400" required></textarea><button>Post comment</button>') + comments.results.map((row) => "<div><strong data-no-l10n>" + esc(row.author) + "</strong>" + fmt(row.body) + "</div>").join("") + "</aside></div>", 200, true);
} };
export {
  index_default as default
};

