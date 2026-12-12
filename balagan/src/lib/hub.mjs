import {welcomeVisit} from './free-credits.mjs';
import { env } from 'cloudflare:workers';
import { SESSION_COOKIE, findLiveSession, verifySession } from './session.mjs';
import { gameHost } from './accounts.mjs';

export const bindings = env;
export const hub = 'balagan';
export function handoff(query) {
  const ad=query.get('ad');
  const slot = Number(query.get('slot'));
  if(typeof ad==='string' && /^video-[0-9]{2,3}$/.test(ad))return {ad};
  if(typeof ad==='string' && /^image-[0-9]{2,3}$/.test(ad) && Number.isInteger(slot) && slot>=1 && slot<=323)return {ad,slot};
  const game = query.get('game');
  const challenge = query.get('challenge');
  const state = query.get('state');
  if (!gameHost(game) || !/^[0-9a-f]{64}$/.test(challenge ?? '') || !/^[0-9a-f]{32}$/.test(state ?? '')) return null;
  return { game, challenge, state, ...(query.get('prompt')==='none'?{prompt:'none'}:{}) };
}
export function handoffPath(info) {
  if(info?.ad)return '/ads?selected='+encodeURIComponent(info.ad)+(info.slot?'&pick=image&slot='+info.slot:'')+'#packages';
  return info ? '/api/authorize?' + new URLSearchParams(info) : '/account';
}
export async function signedIn(cookies) {
  const claims = await verifySession(bindings.BALAGAN_JWT_SECRET, cookies.get(SESSION_COOKIE)?.value, hub);
  const user = await findLiveSession(bindings.DB, claims);
  if(user) await welcomeVisit(bindings.DB,user.id,Math.floor(Date.now()/1000)).run();
  return user && { user, claims };
}
