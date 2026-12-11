import {games} from '../../lib/games.mjs';
export const GET=()=>Response.json({games:games.map(({id,name,href})=>({id,name,href}))},{headers:{'Cache-Control':'public,max-age=60','Access-Control-Allow-Origin':'*'}});
