import { bindings, signedIn } from '../../../lib/hub.mjs';
import { paidAd, plan, rates } from '../../../lib/sponsors.mjs';
import { checkoutParams, stripe } from '../../../lib/stripe.mjs';

export const prerender = false;
const checkoutLifetime = 1860;
const heldStates = "('paid_draft','paid_review','changes','queued')";

function ads(url, query, anchor = 'packages') {
 return Response.redirect(url.origin + '/ads' + (query ? '?' + new URLSearchParams(query) : '') + '#' + anchor, 303);
}

async function settle(session) {
 if (session.status === 'complete' && session.payment_status === 'paid') {
  await paidAd(bindings, { type: 'checkout.session.completed', data: { object: session } });
 }
}

export async function GET({ url, cookies }) {
 const id = url.searchParams.get('order');
 const cancel = url.searchParams.get('action') === 'cancel';
 const actor = await signedIn(cookies);
 if (!actor) return Response.redirect(url.origin + '/signin', 303);
 if (!id) return ads(url, undefined, 'bookings');
 const db = bindings.DB;
 const order = await db.prepare('SELECT id,format,hours,session,state FROM ad_campaigns WHERE owner=? AND id=?')
  .bind(actor.user.id, id).first();
 if (!order) return ads(url);
 if (order.state !== 'checkout' || !order.session) {
  return order.state === 'checkout_closed' ? ads(url) : ads(url, undefined, 'bookings');
 }
 const path = 'checkout/sessions/' + encodeURIComponent(order.session);
 try {
  let session = await stripe(bindings.STRIPE_SECRET_KEY, path);
  if (cancel && session.status === 'open') {
   try {
    session = await stripe(bindings.STRIPE_SECRET_KEY, path + '/expire', new URLSearchParams());
   } catch {
    session = await stripe(bindings.STRIPE_SECRET_KEY, path);
    if (session.status === 'open') return ads(url, { checkout: 'cancel-failed' });
   }
  }
  if (session.status === 'expired') {
   await paidAd(bindings, { type: 'checkout.session.expired', data: { object: session } });
   return ads(url, { selected: order.format + '-' + order.hours, ...(order.format === 'image' ? { pick: 'image' } : {}) });
  }
  await settle(session);
  return ads(url, { checkout: 'returned' }, 'bookings');
 } catch {
  return ads(url, { checkout: 'failed' });
 }
}

export async function POST({ request, url, cookies }) {
 if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
 const actor = await signedIn(cookies);
 if (!actor) return Response.redirect(url.origin + '/signin', 303);
 const form = await request.formData();
 const format = form.get('format');
 const hours = Number(form.get('hours'));
 if (!['image', 'video'].includes(format) || !Object.hasOwn(rates[format], hours)) {
  return new Response('Choose an ad package.', { status: 400 });
 }

 const db = bindings.DB;
 const owner = actor.user.id;
 const cents = rates[format][hours] * 100;
 if (format === 'video' && !await plan(db, owner)) {
  return new Response('Video ads require an active Balagan subscription.', { status: 403 });
 }

 const selected = await db.prepare("SELECT id FROM ad_campaigns WHERE owner=? AND format=? AND hours=? AND state IN " + heldStates)
  .bind(owner, format, hours).first();
 if (selected) return ads(url, undefined, 'bookings');

 const previous = await db.prepare("SELECT id,session FROM ad_campaigns WHERE owner=? AND format=? AND hours=? AND state='checkout' AND session IS NOT NULL ORDER BY created DESC LIMIT 1")
  .bind(owner, format, hours).first();
 if (previous) {
  try {
   const session = await stripe(bindings.STRIPE_SECRET_KEY, 'checkout/sessions/' + encodeURIComponent(previous.session));
   if (session.status === 'open' && session.url) return Response.redirect(session.url, 303);
   if (session.status === 'complete') {
    await settle(session);
    return ads(url, { checkout: 'returned' }, 'bookings');
   }
   if (session.status === 'expired') {
    await paidAd(bindings, { type: 'checkout.session.expired', data: { object: session } });
   }
  } catch {
   return ads(url, { checkout: 'failed' });
  }
 }

 const id = crypto.randomUUID();
 const claim = await db.prepare(`INSERT INTO ad_campaigns(id,owner,format,sponsor,copy,link,hours,cents,starts,ends,state,assets)
  SELECT ?,?,?,'','','',?,?,0,0,'checkout','[]'
  WHERE NOT EXISTS (SELECT 1 FROM ad_campaigns WHERE owner=? AND format=? AND hours=?
   AND (state IN ${heldStates} OR (state='checkout' AND (session IS NOT NULL OR created>unixepoch()-45))))`)
  .bind(id, owner, format, hours, cents, owner, format, hours).run();
 if (!claim.meta.changes) return ads(url, { checkout: 'opening' });

 const params = checkoutParams({ id, offer: { name: 'Balagan ' + format + ' ad · ' + hours + ' hours', cents }, origin: url.origin });
 params.set('metadata[app]', 'balagan-sponsor');
 params.set('payment_intent_data[metadata][app]', 'balagan-sponsor');
 params.set('expires_at', String(Math.floor(Date.now() / 1000) + checkoutLifetime));
 const returnUrl = url.origin + '/api/sponsors/checkout?order=' + encodeURIComponent(id);
 params.set('success_url', returnUrl);
 params.set('cancel_url', returnUrl + '&action=cancel');
 try {
  const session = await stripe(bindings.STRIPE_SECRET_KEY, 'checkout/sessions', params, 'ad-' + id);
  await db.prepare('UPDATE ad_campaigns SET session=? WHERE id=? AND session IS NULL').bind(session.id, id).run();
  return Response.redirect(session.url, 303);
 } catch {
  await db.prepare("UPDATE ad_campaigns SET state='checkout_closed' WHERE id=? AND session IS NULL AND state='checkout'").bind(id).run();
  return ads(url, { checkout: 'failed' });
 }
}
