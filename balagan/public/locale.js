(() => {
 if(window.balaganText) return;
 if(window.top===window){const sponsor=document.createElement('script');sponsor.src='https://balagan.live/sponsor-loader.js';sponsor.defer=true;document.head.append(sponsor);const music=document.createElement('script');music.src='https://balagan.live/music.js';music.defer=true;document.head.append(music)}

 const origin = new URL(document.currentScript.src).origin;
 const embedded = null;
 const locales = {en:'English','zh-Hant':'中文（繁體）',es:'Español',pt:'Português',fr:'Français',ko:'한국어',ja:'日本語',de:'Deutsch'};
 const language = key => Object.hasOwn(locales,key) ? key : null;
 const preferred = () => (navigator.languages ?? []).map(tag => tag.split('-')[0]).map(tag => tag === 'zh' ? 'zh-Hant' : tag).find(language);
 const cookie = () => document.cookie.match(/(?:^|;\s*)balagan_locale=([\w-]+)/)?.[1];
 const keys = {textContent:'data-l10n',placeholder:'data-l10n-placeholder','aria-label':'data-l10n-label'};
 const explicitSelector = Object.values(keys).map(key => '[' + key + ']').join(',');
 const ignored = 'script,style,svg,noscript,textarea,code,pre,[contenteditable],[translate="no"],[data-no-l10n]';
 const autoAttributes = ['placeholder','aria-label','alt','title'];
 const dictionaryFor = name => fetch(origin + '/i18n/' + name + '.json').then(response => response.ok ? response.json() : {}).catch(() => ({}));
 const textSources = new WeakMap();
 const attributeSources = new WeakMap();
 const pending = new Set();
 let locale = language(cookie()) ?? preferred() ?? 'en';
 let dictionary = {}, serial = 0, frame = 0;
 const normalize = text => text.trim().replace(/\s+/g, ' ');
 let numericPatterns = new Map(), numberTemplates = new Map();
 const digits = /[0-9]+/g;
 const signature = text => text.replace(digits,'#');
 function localize(text) {
  if (Object.hasOwn(dictionary,text)) return dictionary[text];
  if (text.startsWith('· ')) return '· ' + localize(text.slice(2));
  if (text.includes(' · ')) return text.split(' · ').map(localize).join(' · ');
  if (!/[0-9]/.test(text)) return text;
  const shape = signature(text);
  const template = numberTemplates.get(shape);
  if (template) {
   const values = text.match(digits);
   if (template.fixed.every((value,index) => value == null || value === values[index])) {
    return template.translation.replace('{count}',new Intl.NumberFormat(locale).format(Number(values[template.index])));
   }
  }
  const source = numericPatterns.get(shape);
  if (!source) return text;
  const values = text.match(digits);
  const from = source.match(digits);
  const available = new Map(from.map((number,index) => [number,values[index]]));
  return dictionary[source].replace(digits,number => available.get(number) ?? number);
 }
 window.balaganText = (key, parameters = {}) => localize(normalize(key)).replace(/\{(\w+)\}/g,(full,name) =>
  Object.hasOwn(parameters,name) ? String(parameters[name]) : full
 );
 function explicit(element) {
  for (const [property,attribute] of Object.entries(keys)) {
   const key = element.getAttribute(attribute);
   if (!key) continue;
   const value = localize(key).replaceAll('{count}', () => {
    const count = element.dataset.l10nCount;
    return count != null && Number.isFinite(Number(count)) ? new Intl.NumberFormat(locale).format(Number(count)) : '{count}';
   });
   if (property === 'textContent') {
    if (element.textContent !== value) element.textContent = value;
   } else if (element.getAttribute(property) !== value) element.setAttribute(property,value);
  }
 }
 function render(source) {
  const normalized = normalize(source);
  if (!normalized) return source;
  const translated = localize(normalized);
  return translated === normalized ? source : source.replace(/\S[\s\S]*\S|\S/,() => translated);
 }
 function text(node) {
  const parent = node.parentElement;
  if (!parent || parent.closest(ignored) || parent.closest('[data-l10n]')) return;
  const current = node.data, previous = textSources.get(node);
  const source = previous?.rendered === current ? previous.source : current;
  const rendered = render(source);
  if (rendered !== current) node.data = rendered;
  if (rendered !== source) textSources.set(node,{source,rendered});
  else textSources.delete(node);
 }
 function attributes(element) {
  if (element.closest(ignored)) return;
  const sources = attributeSources.get(element) ?? new Map();
  for (const property of autoAttributes) {
   if (keys[property] && element.hasAttribute(keys[property])) continue;
   const value = element.getAttribute(property);
   if (!value) { sources.delete(property); continue; }
   const previous = sources.get(property);
   const source = previous?.rendered === value ? previous.source : value;
   const rendered = render(source);
   if (rendered !== value) element.setAttribute(property,rendered);
   if (rendered !== source) sources.set(property,{source,rendered});
   else sources.delete(property);
  }
  if (sources.size) attributeSources.set(element,sources);
  else attributeSources.delete(element);
 }
 function visit(root) {
  if (root.nodeType === Node.TEXT_NODE) { text(root); return; }
  if (root.nodeType !== Node.ELEMENT_NODE || root.closest(ignored)) return;
  const walker = document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,{
   acceptNode(node) {
    return node.nodeType === Node.ELEMENT_NODE && node.matches(ignored) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
   }
  });
  for (let node = root; node; node = walker.nextNode()) {
   if (node.nodeType === Node.TEXT_NODE) text(node);
   else {
    if (node.matches(explicitSelector)) explicit(node);
    attributes(node);
   }
  }
 }
 async function choose(next,persist) {
  const request = ++serial;
  const target = language(next) ?? 'en';
  if (persist) {
   const shared = location.hostname === 'balagan.live' || location.hostname.endsWith('.balagan.live');
   document.cookie = 'balagan_locale=' + target + '; Path=/; SameSite=Lax; Secure; Max-Age=31536000' + (shared ? '; Domain=balagan.live' : '');
  }
  const translated = target === 'en' ? {} : embedded?.[target] ?? await dictionaryFor(target);
  if (serial !== request) return;
  locale = target;
  dictionary = translated;
  numericPatterns = new Map();
  numberTemplates = new Map();
  if (target !== 'en') for (const [source,translation] of Object.entries(dictionary)) {
   if (source.includes('{count}')) {
    const tokens = source.match(/\{count\}|[0-9]+/g);
    const index = tokens.indexOf('{count}');
    numberTemplates.set(signature(source.replace('{count}','#')),{
     index, fixed:tokens.map(token=>token==='{count}'?null:token), translation
    });
    continue;
   }
   if (!/^[0-9]+(?:[.,][0-9]+)?\s+(?:tokens?|players?|votes?|points?|deliveries|rounds?|coins?|seconds?|minutes?|challenges?)\b/i.test(source)) continue;
   const sourceNumbers = source.match(digits), translatedNumbers = translation.match(digits);
   if (!translatedNumbers || sourceNumbers.length !== translatedNumbers.length || new Set(sourceNumbers).size !== sourceNumbers.length ||
    !sourceNumbers.every(number => translatedNumbers.includes(number))) continue;
   const key = signature(source);
   if (!numericPatterns.has(key)) numericPatterns.set(key,source);
  }
  document.documentElement.lang = locale;
  visit(document.head);
  visit(document.body);
  document.dispatchEvent(new CustomEvent('balagan-language',{detail:{locale}}));
 }
 const select = document.createElement('select');
 select.dataset.l10nLabel = 'Language';
 select.setAttribute('aria-label','Language');
 for (const [code, label] of Object.entries(locales)) {
  const option = new Option(label,code);
  option.lang = code;
  option.translate = false;
  select.add(option);
 }
 select.value = locale;
 select.style.cssText = 'max-width:100%;font:inherit;padding:.35rem .45rem;border:1px solid #8d7869;border-radius:.35rem;color:#30243b;background:#fff6e7';
 select.addEventListener('change',() => void choose(select.value,true));
 function mount() {
  const target = document.querySelector('[data-language-switch]') ?? document.querySelector('header') ?? document.querySelector('nav');
  if (target && !select.isConnected) target.append(select);
 }
 function flush() {
  frame = 0;
  mount();
  const nodes = [...pending];
  pending.clear();
  for (const node of nodes) {
   if (!node.isConnected) continue;
   if (node.nodeType === Node.TEXT_NODE) {
    const wrapper = node.parentElement?.closest('[data-l10n]');
    if (wrapper) explicit(wrapper);
    else text(node);
   } else visit(node);
  }
 }
 new MutationObserver(records => {
  for (const change of records) {
   if (change.type !== 'childList') pending.add(change.target);
   else {
    if (change.target.nodeType === Node.ELEMENT_NODE && change.target.hasAttribute('data-l10n')) pending.add(change.target);
    for (const node of change.addedNodes) pending.add(node);
   }
  }
  if (!frame && pending.size) frame = requestAnimationFrame(flush);
 }).observe(document.documentElement,{
  subtree:true,childList:true,characterData:true,attributes:true,
  attributeFilter:[...Object.values(keys),'data-l10n-count',...autoAttributes]
 });
 document.addEventListener('astro:after-swap', () => {
  document.documentElement.lang = locale;
  mount();
  visit(document.head);
  visit(document.body);
 });
 mount();
 void choose(locale,false);
})();
