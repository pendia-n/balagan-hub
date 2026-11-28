import { activeMonth, monthlyPitches, settlePitchMonth } from './pitch-rewards.mjs';
import { brandAsset, brandCSS, brandLink, iconTag } from './brand.mjs';
import { gameAuth, gameUser } from './game-auth.mjs';
import { pitchPrice, pitchQuote, publishPitch } from './wallet.mjs';
import { refill } from './fulfill.mjs';

const game = 'thiskicks';
const art = 'https://balagan.live/media/thiskicks-wide.png';
const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link = (text, href) => '<a class="button" href="' + esc(href) + '">' + esc(text) + '</a>';
const pitchId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const categories = Object.freeze({balagan:'For Balagan', recreational:'For Recreational'});
const isCategory = value => Object.hasOwn(categories,value);
const badge = value => '<p class="pitch-category">'+categories[isCategory(value)?value:'recreational']+'</p>';
const options = value => Object.entries(categories).map(([key,label]) =>
  '<option value="'+key+'"'+(value===key?' selected':'')+'>'+label+'</option>').join('');
const route = id => '/pitch/' + encodeURIComponent(id);
const redirect = path => new Response(null,{status:303,headers:{Location:path}});
const css = `*{box-sizing:border-box}body{background:#edf3d8;color:#263219;margin:0;font:17px/1.55 system-ui,sans-serif}a{color:inherit}nav,main{width:min(1120px,calc(100% - 32px));margin:auto}nav{display:flex;justify-content:space-between;gap:12px;padding:20px 0;border-bottom:1px solid #a9b690}main{padding:30px 0}h1,h2{letter-spacing:-.05em;line-height:1}h1{font-size:clamp(35px,6vw,68px)}h2{font-size:32px}.hero{display:grid;grid-template-columns:1fr 1fr;background:#f8fbe9;border:1px solid #a9b690;border-radius:8px;overflow:hidden}.hero div,.panel{padding:clamp(16px,4vw,39px)}.hero img{width:100%;height:100%;object-fit:cover}.panel{background:#f8fbe9;border:1px solid #a9b690;border-radius:8px;margin-bottom:14px}.columns{display:grid;grid-template-columns:2fr 1fr;gap:18px}.button,button{display:inline-block;color:inherit;background:#dcf16d;border:1px solid #263219;border-radius:4px;padding:10px 14px;font:inherit;font-weight:750;text-decoration:none;cursor:pointer}label{display:block;font-weight:700;margin-top:14px}input,textarea{display:block;width:100%;padding:10px;border:1px solid #a9b690;border-radius:4px;font:inherit;margin:4px 0 14px}textarea{min-height:130px}.attachments{display:block;width:100%;max-height:520px;object-fit:contain}.copy{white-space:pre-wrap;overflow-wrap:anywhere}:focus-visible{outline:3px solid #263219;outline-offset:4px}@media(max-width:700px){.hero,.columns{grid-template-columns:1fr}}`;
const guideCSS = `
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
function page(title, content, status=200) {
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(title)+' · Thiskicks</title>'+iconTag+'<style>'+brandCSS+css+guideCSS+'</style><body><nav>'+brandLink('Thiskicks')+'<div class="nav-links"><a href="/board">Pitch board</a><a href="/leaderboard">Earn tokens</a><a href="https://balagan.live/wallet">Wallet</a><a href="https://balagan.live">Balagan</a></div></nav><main>'+content+'</main></body></html>',{
    status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff'}
  });
}
const error = (message,status) => page(message,'<h1>'+esc(message)+'</h1>'+link('Return to pitch board','/board'),status);
const voteId = request => (request.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-thiskicks-guest=([a-f0-9-]{36})(?=;|$)/)?.[1];
const form = (path, contents) => '<form method="post" action="'+path+'">'+contents+'</form>';
const fmt = text => '<p class="copy">'+esc(text)+'</p>';
async function actorKey(request,user) {
  if(user)return 'user:'+user.id;
  const bytes = new TextEncoder().encode(request.headers.get('CF-Connecting-IP') || 'local');
  const sum = await crypto.subtle.digest('SHA-256',bytes);
  return 'guest:'+Array.from(new Uint8Array(sum), n=>n.toString(16).padStart(2,'0')).join('');
}
async function requestForm(request, limit) {
  const reader=request.body?.getReader();
  if(!reader)return null;
  const chunks=[];
  let bytes=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    bytes+=value.length;
    if(bytes>limit){await reader.cancel();return null;}
    chunks.push(value);
  }
  return new Response(new Blob(chunks),{headers:{'Content-Type':request.headers.get('Content-Type')||'application/x-www-form-urlencoded'}}).formData();
}
async function saveImage(file,env,id) {
  const bytes=new Uint8Array(await file.arrayBuffer());
  const starts=signature=>signature.every((byte,i)=>bytes[i]===byte);
  const type=starts([137,80,78,71,13,10,26,10])?'image/png':starts([255,216,255])?'image/jpeg':
    starts([71,73,70,56])&&(bytes[4]===55||bytes[4]===57)&&bytes[5]===97?'image/gif':null;
  if(!type || file.type!==type)return null;
  const key='pitches/'+id+'/'+crypto.randomUUID();
  await env.PITCH_MEDIA.put(key,bytes,{httpMetadata:{contentType:type}});
  return key;
}

export default {async scheduled(_event,env,ctx){ctx.waitUntil(settlePitchMonth(env.DB));},async fetch(request,env){
  const url=new URL(request.url);
  const path=url.pathname;
  const brand=await brandAsset(request,env,game);
  if(brand)return brand;
  const auth=await gameAuth(request,env,game);
  if(auth)return auth;
  if(!['GET','HEAD','POST'].includes(request.method))return new Response(null,{status:405});
  if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return error('Invalid request origin',403);
  const db=env.DB;
  if(path==='/leaderboard'&&request.method==='GET'){
    const {start,end}=activeMonth();
    const rows=await monthlyPitches(db,{start,end});
    const last=await db.prepare('SELECT month,results_json FROM thiskicks_reward_months ORDER BY month DESC LIMIT 1').first();
    const leaders=last?JSON.parse(last.results_json).filter(row=>row.rank===1):[];
    const lastResults = last ? '<h2>Last period closed · '+esc(last.month)+'</h2>'+
      (leaders.length ? leaders.map(row=>'<article class="panel">'+badge(row.category)+'<h3><a href="'+route(row.id)+'">'+esc(row.title)+'</a></h3><p>First place · '+row.votes+' eligible votes</p>'+(row.category==='balagan'?'<p>Eligible for manual review as a Balagan game idea.</p>':'')+'</article>').join('')
      : '<p>No pitches qualified.</p>') : '';
    return page('Monthly pitch rewards','<h1>Pitch. Share. Earn.</h1><p>First pitch free, then 30 tokens to publish. Comments and voting are free.</p><p>Every month closes on the 1st at 02:00 UTC+3. Only pitches published and signed-in votes cast during that monthly period qualify. Self-votes and anonymous votes do not count toward rewards.</p><h2>Monthly token prizes</h2><p>1st: 350 · 2nd–3rd: 280 each · 4th–10th: 230 each · 11th–25th: 100 each · 26th–50th: 30 each.</p><p>One winning pitch per creator. Exact ties share the combined prizes of the tied positions, rounded down. Ties across 50th can produce more than 50 winners. Pitches need at least one eligible vote.</p><h2>Current standings</h2>'+
      (rows.length?rows.map(row=>'<article class="panel"><strong>'+row.rank+' · '+row.votes+' votes · '+row.amount+' tokens if standings hold</strong>'+badge(row.category)+'<h3><a href="'+route(row.id)+'">'+esc(row.title)+'</a></h3></article>').join(''):'<p>No qualifying votes yet. Publish and share your pitch.</p>')+
      '<p>Rewards are credited to your Balagan wallet after the deadline. First-place pitches in For Balagan are reviewed manually as possible games.</p>'+lastResults+link('Browse pitches','/board'));
  }
  if(path==='/board'&&request.method==='GET'){
    const count=20;
    const query=(url.searchParams.get('q')||'').trim().slice(0,120);
    const terms=query.match(/[\p{L}\p{N}]+/gu)?.slice(0,12) ?? [];
    const oldest=url.searchParams.get('sort')==='oldest';
    const category = url.searchParams.get('category');
    const withImage=url.searchParams.get('image')==='1';
    const before=url.searchParams.get('before');
    const token=before || url.searchParams.get('after') || '';
    const [time, id]=token.split('.');
    const valid=/^\d{1,15}$/.test(time) && pitchId.test(id);
    const reverse=Boolean(before && valid);
    const ascending=oldest!==reverse;
    const conditions=[], binds=[];
    if(terms.length){
      conditions.push('thiskicks_pitch_search MATCH ?');
      binds.push(terms.map(term=>'"'+term+'"*').join(' '));
    }
    if(isCategory(category)){ conditions.push('p.category=?'); binds.push(category); }
    if(withImage)conditions.push('p.image_key IS NOT NULL');
    if(valid){
      conditions.push('(p.created_at,p.id) '+(ascending?'>':'<')+' (?,?)');
      binds.push(Number(time),id);
    }
    const searchJoin=terms.length?' JOIN thiskicks_pitch_search ON thiskicks_pitch_search.rowid=p.rowid':'';
    const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
    const order=ascending?' ASC':' DESC';
    const {results}=await db.prepare('SELECT p.id,p.title,p.body,p.category,p.created_at FROM thiskicks_pitches p'+searchJoin+where+
      ' ORDER BY p.created_at'+order+',p.id'+order+' LIMIT ?').bind(...binds,count+1).all();
    const extra=results.length>count;
    const pitches=results.slice(0,count);
    if(reverse)pitches.reverse();
    const rows=pitches.map(p=>'<article class="panel">'+badge(p.category)+'<h3><a href="'+route(p.id)+'">'+esc(p.title)+'</a></h3>'+fmt(p.body.slice(0,180))+'</article>').join('');
    const pageUrl=(direction,pitch)=>{
      const params=new URLSearchParams({q:query,sort:oldest?'oldest':'newest'});
      if(isCategory(category))params.set('category',category);
      if(withImage)params.set('image','1');
      if(pitch)params.set(direction,pitch.created_at+'.'+pitch.id);
      return '/board?'+params;
    };
    return page('Pitch board',`
      <h1>Pitch board</h1>
      <p>Browse ideas, vote, and give feedback.</p>
      ${link('Write a pitch','/new')}
      <form class="panel board-filter" method="get" action="/board">
        <div><label for="q">Search pitches</label><input type="search" id="q" name="q" maxlength="120" value="${esc(query)}" placeholder="Product name or keyword"></div>
        <div><label for="sort">Sort by</label><select id="sort" name="sort"><option value="newest">Newest first</option><option value="oldest" ${oldest?'selected':''}>Oldest first</option></select></div>
        <div><label for="board-category">Category</label><select id="board-category" name="category"><option value="">All pitches</option>${options(category)}</select></div>
        <label class="check"><input type="checkbox" name="image" value="1" ${withImage?'checked':''}> With images</label>
        <div><button>Apply filters</button> <a href="/board">Clear</a></div>
      </form>
      <section id="board">${rows||(query||withImage||valid||isCategory(category)?'<p>No pitches match this view. <a href="/board">View all pitches</a>.</p>':'<p>No pitches have been published yet. <a href="/new">Publish the first pitch</a>.</p>')}</section>
      <div class="board-pages" aria-label="Pitch pages">
        ${pitches.length&&(reverse?extra:valid)?link('Previous page',pageUrl('before',pitches[0])):''}
        ${pitches.length&&(reverse?valid:extra)?link('Next page',pageUrl('after',pitches.at(-1))):''}
      </div>`);
  }
  if(path==='/'&&request.method==='GET'){
    return page('Thiskicks',`
      <section class="hero">
        <div>
          <h1>Would anyone buy this?</h1>
          <p>Suggest a game for Balagan or share a recreational pitch for your music, art, product or anything you’re making. Find out what people like and what they would change.</p>
          ${link('Write a pitch','/new')} <a href="/board">Browse pitches</a>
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
          ${link('Continue with draft','/new?draft=1')}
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
      </script>
      <div class="guide">
        <section>
          <h2>From idea to feedback</h2>
          <ol>
            <li><strong>Write.</strong> Choose a category and tell people what you’re proposing. Add one PNG, JPG or GIF if it helps.</li>
            <li><strong>Publish and share.</strong> Sign in with Balagan and send people the link to your pitch. Check your text and image first. A published pitch can’t be edited or deleted.</li>
            <li><strong>Hear what people think.</strong> Anyone can browse, vote, and comment for free. Comments from signed-out visitors appear as <strong>anon</strong>.</li>
          </ol>
        </section>
        <section class="panel" id="publishing">
          <h2>Publishing cost</h2>
          <p><strong>First pitch free.</strong> Every later pitch costs <strong>${pitchPrice} Balagan tokens</strong> when you publish.</p>
          <p>Use the tokens you buy in Balagan or earn in Wemember, Sorriest and Barara. Monthly top pitches earn 30–350 tokens. <a href="/leaderboard">See rewards and standings</a>.</p>
          <a href="https://balagan.live/wallet">Open Balagan wallet</a>
        </section>
      </div>`);
  }
  if(path==='/plans'&&request.method==='GET'){
    return redirect('/#publishing');
  }
  if(path==='/new'){
    const user=await gameUser(request,env,game);
    if(!user)return redirect('/auth/start?next='+encodeURIComponent(path+url.search));
    await refill(db,user.id);
    const renderForm = async (id, title='', body='', notice='', status=200, category='') => {
      const quote=await pitchQuote(db,user.id);
      const hasFunds=quote.balance>=quote.cost;
      const price=quote.cost===0?'free':quote.cost+' tokens';
      return page('Create a pitch',`
        <h1>Create a pitch</h1>
        <div class="panel">
          <p><strong>Price: ${price}.</strong> Wallet balance: ${quote.balance} tokens.</p>
          ${notice?'<p role="alert">'+esc(notice)+'</p>':''}
          ${hasFunds?'':'<p>You need '+(quote.cost-quote.balance)+' more tokens. <a href="https://balagan.live/wallet" target="_blank" rel="noopener">Open your wallet</a> and submit after adding tokens.</p>'}
          <form method="post" enctype="multipart/form-data">
            <input type="hidden" name="pitchId" value="${id}">
            <input type="hidden" name="maxCost" value="${quote.cost}">
            <label for="category">Category</label>
            <select id="category" name="category" required aria-describedby="category-help">
              <option value="">Choose a category</option>${options(category)}
            </select>
            <p id="category-help"><strong>For Balagan</strong> is for game ideas only. Describe what players do and how a round works. <strong>For Recreational</strong> is for any other pitch, including music, art and products.</p>
            <label for="title">Pitch title</label>
            <input id="title" name="title" maxlength="80" required value="${esc(title)}">
            <label for="body">Your pitch</label>
            <textarea id="body" name="body" maxlength="800" required>${esc(body)}</textarea>
            <label for="image">Optional image · PNG, JPG or GIF, up to 5 MB</label>
            <input id="image" name="image" type="file" accept="image/png,image/jpeg,image/gif">
            <label class="check"><input type="checkbox" name="confirmed" value="yes" required> I understand the pitch will be public and I can’t edit or delete it after publishing.</label>
            <button>Publish pitch · ${price}</button>
          </form>
          ${request.method==='GET'&&url.searchParams.get('draft')==='1'?'<script>try { document.getElementById("title").value=sessionStorage.getItem("thiskicks-draft-name")||""; document.getElementById("body").value=sessionStorage.getItem("thiskicks-draft-copy")||""; } catch {}</script>':''}
        </div>`,status);
    };
    if(request.method==='GET')return renderForm(crypto.randomUUID());
    if(request.method!=='POST')return new Response(null,{status:405});
    let data;
    try { data=await requestForm(request,5_300_000); }
    catch { return error('Invalid pitch form',400); }
    if(!data)return error('Upload too large',413);
    const title=String(data.get('title')||'').trim(), body=String(data.get('body')||'').trim(), file=data.get('image');
    const category=data.get('category');
    const id=String(data.get('pitchId')||''), quoted=data.get('maxCost');
    if(!pitchId.test(id)||!['0',String(pitchPrice)].includes(quoted))return error('Reload the pitch form and try again',400);
    const prior=await db.prepare('SELECT id FROM thiskicks_pitches WHERE id=? AND owner_id=?').bind(id,user.id).first();
    if(prior)return redirect(route(prior.id));
    if(!isCategory(category))return renderForm(id,title,body,'Choose a pitch category.',400);
    if(!title||title.length>80||!body||body.length>800)return renderForm(id,title,body,'Enter a title and a pitch of at most 800 characters.',400,category);
    if(data.get('confirmed')!=='yes')return renderForm(id,title,body,'Confirm that published pitches are permanent.',400,category);
    let image=null;
    if(file instanceof File&&file.size){
      if(file.size>5_242_880)return renderForm(id,title,body,'Choose an image no larger than 5 MB.',413,category);
      image=await saveImage(file,env,id);
      if(!image)return renderForm(id,title,body,'Choose a valid PNG, JPG or GIF.',415,category);
    }
    // A failed D1 response can be ambiguous. Keep the upload if its commit status is unknown.
    const saved=await publishPitch(db,{id,userId:user.id,title,body,image,category,maxCost:Number(quoted)});
    if(image&&saved?.image_key!==image)await env.PITCH_MEDIA.delete(image);
    if(saved)return redirect(route(id));
    const quote=await pitchQuote(db,user.id);
    const reattach=image?' Choose your image again before submitting.':'';
    if(quote.cost>Number(quoted))return renderForm(id,title,body,'Your first free pitch has already been published. Review the new price and confirm.'+reattach,409,category);
    return renderForm(id,title,body,'You don’t have enough tokens to publish. Add tokens and try again.'+reattach,402,category);
  }

  const match=/^\/pitch\/([a-z0-9-]+)(?:\/(image|comment|vote))?$/.exec(path);
  if(!match)return error('Page not found',404);
  const [,id,action]=match;
  const pitch=await db.prepare('SELECT * FROM thiskicks_pitches WHERE id=?').bind(id).first();
  if(!pitch)return error('Pitch not found',404);
  if(action==='image'&&pitch.image_key&&['GET','HEAD'].includes(request.method)){
    const object=await env.PITCH_MEDIA.get(pitch.image_key);
    if(!object)return new Response(null,{status:404});
    return new Response(request.method==='HEAD'?null:object.body,{headers:{'Content-Type':object.httpMetadata.contentType,'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=300'}});
  }
  if(['comment','vote'].includes(action)&&request.method==='POST'){
    const user=await gameUser(request,env,game);
    if(action==='comment'){
      const data=await requestForm(request,4096);
      const comment=String(data?.get('comment')||'').trim();
      if(!comment||comment.length>400)return error('Write a comment under 400 characters',400);
      const actor=await actorKey(request,user), now=Date.now();
      const inserted=await db.prepare('INSERT INTO thiskicks_comments SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM thiskicks_comments WHERE actor=? AND created_at>?)<10')
        .bind(crypto.randomUUID(),id,user?.username??'anon',actor,comment,now,actor,now-900_000).run();
      if(!inserted.meta.changes)return error('Too many comments. Try again in a few minutes.',429);
      return redirect(route(id));
    }
    const guest=voteId(request)||crypto.randomUUID();
    await db.prepare('INSERT OR IGNORE INTO thiskicks_votes VALUES (?,?)').bind(id,user?'user:'+user.id:'guest:'+guest).run();
    if(user&&user.id!==pitch.owner_id){
      await db.prepare(`INSERT OR IGNORE INTO thiskicks_monthly_votes
       SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM thiskicks_votes WHERE pitch_id=? AND voter=?)`)
       .bind(id,user.id,Math.floor(Date.now()/1000),id,'user:'+user.id).run();
    }
    const response=redirect(route(id));
    if(!user&&!voteId(request))response.headers.append('Set-Cookie','__Host-thiskicks-guest='+guest+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000');
    return response;
  }
  if(action||request.method!=='GET')return error('Page not found',404);
  const user=await gameUser(request,env,game);
  const comments=await db.prepare('SELECT author,body FROM thiskicks_comments WHERE pitch_id=? ORDER BY created_at DESC,id LIMIT 80').bind(id).all();
  const votes=await db.prepare('SELECT count(*) AS total FROM thiskicks_votes WHERE pitch_id=?').bind(id).first();
  return page(pitch.title,badge(pitch.category)+'<h1>'+esc(pitch.title)+'</h1><div class="columns"><section class="panel">'+(pitch.image_key?'<img class="attachments" src="'+route(id)+'/image" alt="Pitch illustration">':'')+fmt(pitch.body)+form(route(id)+'/vote','<button>Vote · '+votes.total+'</button>')+'</section><aside class="panel"><h2>Comments</h2>'+form(route(id)+'/comment','<label for="comment">Comment as '+esc(user?.username??'anon')+'</label><textarea id="comment" name="comment" maxlength="400" required></textarea><button>Post comment</button>')+comments.results.map(row=>'<div><strong>'+esc(row.author)+'</strong>'+fmt(row.body)+'</div>').join('')+'</aside></div>');
}};
