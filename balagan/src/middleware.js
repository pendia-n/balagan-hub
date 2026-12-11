export async function onRequest(context,next){
 const response=await next();
 if(/^\/(?:signin|register|signup|sign-up|login|sign-in|account|wallet|recover)(?:\/|$)/.test(context.url.pathname)||/^\/api\/(?:account|authorize|exchange|session|security)(?:\/|$)/.test(context.url.pathname)){
  response.headers.set('Cache-Control','private, no-store, max-age=0');response.headers.set('Cloudflare-CDN-Cache-Control','no-store');response.headers.set('Pragma','no-cache');response.headers.append('Vary','Cookie');
 }
 return response;
}
