(() => {
 const origin=new URL(document.currentScript.src).origin;
 const locales={en:'English','zh-Hant':'中文（繁體）',es:'Español',pt:'Português',fr:'Français',ko:'한국어',ja:'日本語',de:'Deutsch'};
 const exact=key=>Object.hasOwn(locales,key)?key:null;
 const preferred=()=>navigator.languages.map(tag=>tag.split('-')[0]).map(tag=>tag==='zh'?'zh-Hant':tag).find(exact);
 const cookie=()=>document.cookie.match(/(?:^|;\s*)balagan_locale=([\w-]+)/)?.[1];
 let locale=exact(cookie())??preferred()??'en', chosen=0, dictionary={};
 const elements=()=>document.querySelectorAll('[data-l10n], [data-l10n-placeholder], [data-l10n-label]');
 function apply(){
  document.documentElement.lang=locale;
  for(const element of elements()){
   for(const [attribute,key] of [['textContent',element.dataset.l10n],['placeholder',element.dataset.l10nPlaceholder],['aria-label',element.dataset.l10nLabel]]){
    if(!key)continue;
    const value=(dictionary[key]??key).replaceAll('{count}',()=>{
     const count=Number(element.dataset.l10nCount);
     return Number.isFinite(count)?new Intl.NumberFormat(locale).format(count):'{count}';
    });
    if(attribute==='textContent'){if(element.textContent!==value)element.textContent=value;}
    else if(element.getAttribute(attribute)!==value)element.setAttribute(attribute,value);
   }
  }
 }
 async function choose(next,persist){
  const serial=++chosen;
  locale=exact(next)??'en';
  if(persist){
   const domain=location.hostname==='balagan.live'||location.hostname.endsWith('.balagan.live')?'; Domain=balagan.live':'';
   document.cookie='balagan_locale='+locale+'; Path=/; SameSite=Lax; Secure; Max-Age=31536000'+domain;
  }
  const data=locale==='en'?{}:await fetch(origin+'/i18n/'+locale+'.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
  if(serial!==chosen)return;
  dictionary=data;
  apply();
  document.dispatchEvent(new CustomEvent('balagan-language',{detail:{locale}}));
 }
 const select=document.createElement('select');
 select.setAttribute('aria-label','Language');
 select.dataset.l10nLabel='Language';
 for(const [code,label] of Object.entries(locales)){
  const option=new Option(label,code);option.lang=code;select.add(option);
 }
 select.value=locale;
 select.style.cssText='max-width:100%;font:inherit;padding:.35rem .45rem;border:1px solid #8d7869;border-radius:.35rem;color:#30243b;background:#fff6e7';
 select.onchange=()=>void choose(select.value,true);
 function mount(){
  const target=document.querySelector('[data-language-switch]')??document.querySelector('header');
  if(target&&!select.isConnected)target.append(select);
  apply();
 }
 let frame=0;
 new MutationObserver(()=>{
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;mount();});
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-l10n','data-l10n-label','data-l10n-placeholder','data-l10n-count']});
 mount();
 window.balaganText=key=>dictionary[key]??key;
 void choose(locale,false);
})();
