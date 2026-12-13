import { signedIn } from '../../lib/hub.mjs';
export const prerender=false;

export async function POST({request,url,cookies}) {
  if(request.headers.get('origin')!==url.origin) return new Response(null,{status:403});
  await signedIn(cookies);
  return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
}
